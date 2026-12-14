import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative as relativePath } from 'node:path';
import { getDatabase, getServerResources } from '@qg/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResourceSampler } from './resources.js';
import { startWorker } from './worker.js';

let directory: string;
let root: string;
let mountinfoPath: string;

const MEMINFO = 'MemTotal:       16000000 kB\nMemFree:          800000 kB\nMemAvailable:    6000000 kB\n';
const stat = (busy: number, idle: number) => `cpu  ${busy} 0 0 ${idle} 0 0 0 0 0 0\ncpu0 1 0 0 1 0 0 0 0 0 0\n`;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-resources-'));
  root = join(directory, 'host', 'proc');
  mkdirSync(root, { recursive: true });
  mountinfoPath = join(directory, 'mountinfo');
  writeFileSync(mountinfoPath, '1 0 0:1 / / rw - overlay overlay rw\n');
});

afterEach(() => {
  vi.useRealTimers();
  delete process.env.DATABASE_PATH;
  rmSync(directory, { recursive: true, force: true });
});

describe('ResourceSampler', () => {
  it('a CPU é a média desde a leitura anterior e a RAM vem do meminfo', async () => {
    writeFileSync(join(root, 'stat'), stat(100, 900));
    writeFileSync(join(root, 'meminfo'), MEMINFO);
    const sampler = new ResourceSampler({ root, mountinfoPath });

    const first = await sampler.sample(1_000);
    expect(first).toEqual({
      sampledAt: 1_000,
      cpuPercent: null,
      cpuIssue: null,
      memory: { usedBytes: 10_000_000 * 1024, totalBytes: 16_000_000 * 1024 },
      memoryIssue: null
    });

    writeFileSync(join(root, 'stat'), stat(125, 975));
    expect((await sampler.sample(6_000)).cpuPercent).toBeCloseTo(25);
  });

  it('recomeça a medir quando o conjunto de CPUs muda entre as leituras', async () => {
    writeFileSync(join(root, 'meminfo'), MEMINFO);
    writeFileSync(join(root, 'stat'), 'cpu  100 0 0 900 0 0 0 0 0 0\ncpu3 100 0 0 900 0 0 0 0 0 0\n');
    const sampler = new ResourceSampler({ root, mountinfoPath });
    await sampler.sample(1);
    writeFileSync(join(root, 'stat'), 'cpu  101 0 0 2000 0 0 0 0 0 0\ncpu14 101 0 0 2000 0 0 0 0 0 0\n');
    expect((await sampler.sample(2)).cpuPercent).toBeNull();
    writeFileSync(join(root, 'stat'), 'cpu  191 0 0 2010 0 0 0 0 0 0\ncpu14 191 0 0 2010 0 0 0 0 0 0\n');
    expect((await sampler.sample(3)).cpuPercent).toBeCloseTo(90);
  });

  it('sem os arquivos montados, as duas métricas ficam como ausentes', async () => {
    const sampler = new ResourceSampler({ root: join(directory, 'nada'), mountinfoPath });
    expect(await sampler.sample(1)).toEqual({
      sampledAt: 1,
      cpuPercent: null,
      cpuIssue: 'missing',
      memory: null,
      memoryIssue: 'missing'
    });
  });

  it('recusa o meminfo do lxcfs, que mostra o container e não o host', async () => {
    writeFileSync(join(root, 'stat'), stat(1, 1));
    writeFileSync(join(root, 'meminfo'), MEMINFO);
    writeFileSync(
      mountinfoPath,
      `1 0 0:1 / / rw - overlay overlay rw\n2 1 0:46 /proc/meminfo ${root}/meminfo ro - fuse.lxcfs lxcfs rw\n` +
        `3 1 0:46 /proc/stat ${root}/stat ro - fuse.lxcfs lxcfs rw\n`
    );
    const result = await new ResourceSampler({ root, mountinfoPath }).sample(1);
    expect(result).toMatchObject({ cpuIssue: null, memory: null, memoryIssue: 'lxcfs' });
  });

  it('reconhece o lxcfs também com a pasta dada por caminho relativo ou por link', async () => {
    writeFileSync(join(root, 'stat'), stat(1, 1));
    writeFileSync(join(root, 'meminfo'), MEMINFO);
    writeFileSync(mountinfoPath, `1 0 0:1 / / rw - overlay overlay rw\n2 1 0:46 /proc/meminfo ${root}/meminfo ro - fuse.lxcfs lxcfs rw\n`);
    const relative = relativePath(process.cwd(), root);
    expect(await new ResourceSampler({ root: relative, mountinfoPath }).sample(1)).toMatchObject({ memoryIssue: 'lxcfs' });
    const link = join(directory, 'link');
    symlinkSync(root, link);
    expect(await new ResourceSampler({ root: link, mountinfoPath }).sample(1)).toMatchObject({ memoryIssue: 'lxcfs' });
    // Links para os próprios arquivos, numa pasta comum.
    const links = join(directory, 'links');
    mkdirSync(links);
    symlinkSync(join(root, 'stat'), join(links, 'stat'));
    symlinkSync(join(root, 'meminfo'), join(links, 'meminfo'));
    expect(await new ResourceSampler({ root: links, mountinfoPath }).sample(1)).toMatchObject({ memoryIssue: 'lxcfs' });
  });

  it('conteúdo que não dá para entender fica como ilegível', async () => {
    writeFileSync(join(root, 'stat'), 'intr 1 2 3\n');
    writeFileSync(join(root, 'meminfo'), 'MemTotal: 10 kB\n');
    const result = await new ResourceSampler({ root, mountinfoPath }).sample(1);
    expect(result).toMatchObject({ cpuIssue: 'unreadable', memoryIssue: 'unreadable' });
  });
});

describe('startWorker e os recursos do servidor', () => {
  it('grava uma leitura ao iniciar e outra a cada intervalo', async () => {
    process.env.DATABASE_PATH = join(directory, 'qg.sqlite');
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    writeFileSync(join(root, 'stat'), stat(100, 900));
    writeFileSync(join(root, 'meminfo'), MEMINFO);
    const worker = startWorker({ log: false, check: async () => ({ online: true, latencyMs: 1 }), resources: { root, mountinfoPath } });
    const database = getDatabase();
    await vi.waitFor(() => expect(getServerResources(database)).toMatchObject({ cpuPercent: null, memoryIssue: null }));

    writeFileSync(join(root, 'stat'), stat(150, 950));
    vi.advanceTimersByTime(5_000);
    await vi.waitFor(() => expect(getServerResources(database)?.cpuPercent).toBeCloseTo(50));
    await worker.stop();
  });
});
