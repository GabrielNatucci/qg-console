import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from './index.js';
import {
  cpuPercentBetween,
  filesystemTypeAt,
  getServerResources,
  parseMeminfo,
  parseProcStat,
  recordServerResources
} from './resources.js';

describe('parseProcStat', () => {
  it('soma os tempos da linha cpu e trata idle e iowait como ociosos', () => {
    const text = 'cpu  100 5 50 800 40 1 2 3 7 0\ncpu0 50 2 25 400 20 0 1 1 3 0\nintr 1 2 3\n';
    // user+nice+system+idle+iowait+irq+softirq+steal; guest fica de fora.
    expect(parseProcStat(text)).toEqual({ busy: 161, total: 1001, cpus: '0' });
  });

  it('recusa conteúdo sem a linha cpu ou com números inválidos', () => {
    expect(parseProcStat('cpu0 1 2 3 4\n')).toBeUndefined();
    expect(parseProcStat('cpu  1 2 x 4\n')).toBeUndefined();
    expect(parseProcStat('')).toBeUndefined();
  });
});

describe('cpuPercentBetween', () => {
  it('é a fração ocupada do tempo entre as leituras', () => {
    expect(cpuPercentBetween({ busy: 100, total: 1000, cpus: '0,1' }, { busy: 134, total: 1100, cpus: '0,1' })).toBeCloseTo(34);
  });

  it('não compara leituras de conjuntos diferentes de CPUs', () => {
    expect(cpuPercentBetween({ busy: 100, total: 1000, cpus: '3' }, { busy: 134, total: 1100, cpus: '14' })).toBeUndefined();
  });

  it('sem tempo decorrido não há porcentagem, e o valor fica entre 0 e 100', () => {
    expect(cpuPercentBetween({ busy: 1, total: 10, cpus: '0' }, { busy: 1, total: 10, cpus: '0' })).toBeUndefined();
    expect(cpuPercentBetween({ busy: 10, total: 10, cpus: '0' }, { busy: 5, total: 20, cpus: '0' })).toBe(0);
    expect(cpuPercentBetween({ busy: 0, total: 10, cpus: '0' }, { busy: 30, total: 20, cpus: '0' })).toBe(100);
  });
});

describe('parseMeminfo', () => {
  it('em uso é o total menos o disponível, como no free', () => {
    const text = 'MemTotal:       16000000 kB\nMemFree:          800000 kB\nMemAvailable:    6000000 kB\nBuffers: 1 kB\n';
    expect(parseMeminfo(text)).toEqual({ usedBytes: 10_000_000 * 1024, totalBytes: 16_000_000 * 1024 });
  });

  it('recusa conteúdo sem MemAvailable ou incoerente', () => {
    expect(parseMeminfo('MemTotal: 100 kB\nMemFree: 50 kB\n')).toBeUndefined();
    expect(parseMeminfo('MemTotal: 100 kB\nMemAvailable: 200 kB\n')).toBeUndefined();
    expect(parseMeminfo('MemTotal: 0 kB\nMemAvailable: 0 kB\n')).toBeUndefined();
  });
});

describe('filesystemTypeAt', () => {
  const mountinfo = [
    '1764 1500 0:50 / / rw,relatime - overlay overlay rw',
    '1765 1764 0:52 / /proc rw,nosuid - proc proc rw',
    '1801 1764 0:46 /proc/stat /host/proc/stat ro,nosuid - fuse.lxcfs lxcfs rw',
    '1802 1764 0:46 /proc/meminfo /host/proc/meminfo ro,nosuid - fuse.lxcfs lxcfs rw',
    '1803 1764 0:60 / /host/other\\040dir ro - proc proc rw',
    ''
  ].join('\n');

  it('usa a montagem mais específica que contém o caminho', () => {
    expect(filesystemTypeAt(mountinfo, '/host/proc/meminfo')).toBe('fuse.lxcfs');
    expect(filesystemTypeAt(mountinfo, '/proc/meminfo')).toBe('proc');
    expect(filesystemTypeAt(mountinfo, '/host/proc/uptime')).toBe('overlay');
    expect(filesystemTypeAt(mountinfo, '/host/other dir/stat')).toBe('proc');
  });

  it('com o /proc inteiro montado, o arquivo do lxcfs montado por cima vence', () => {
    const whole = `${mountinfo}1900 1764 0:52 / /host/proc ro - proc proc rw\n1901 1900 0:46 /proc/meminfo /host/proc/meminfo ro - fuse.lxcfs lxcfs rw\n`;
    expect(filesystemTypeAt(whole, '/host/proc/meminfo')).toBe('fuse.lxcfs');
    expect(filesystemTypeAt(whole, '/host/proc/stat')).toBe('fuse.lxcfs');
    expect(filesystemTypeAt(whole, '/host/proc/uptime')).toBe('proc');
  });
});

describe('server_resources', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'qg-resources-'));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('guarda só a última leitura, com os motivos das métricas que faltam', () => {
    const database = openDatabase(join(directory, 'qg.sqlite'));
    try {
      expect(getServerResources(database)).toBeUndefined();
      recordServerResources(database, {
        sampledAt: 1_000,
        cpuPercent: 34.5,
        cpuIssue: null,
        memory: { usedBytes: 6, totalBytes: 10 },
        memoryIssue: null
      });
      expect(getServerResources(database)).toEqual({
        sampledAt: 1_000,
        cpuPercent: 34.5,
        cpuIssue: null,
        memory: { usedBytes: 6, totalBytes: 10 },
        memoryIssue: null
      });

      recordServerResources(database, {
        sampledAt: 2_000,
        cpuPercent: 12,
        cpuIssue: null,
        memory: null,
        memoryIssue: 'lxcfs'
      });
      expect(getServerResources(database)).toEqual({
        sampledAt: 2_000,
        cpuPercent: 12,
        cpuIssue: null,
        memory: null,
        memoryIssue: 'lxcfs'
      });
      const { count } = database.prepare('SELECT count(*) AS count FROM server_resources').get() as { count: number };
      expect(count).toBe(1);
    } finally {
      database.close();
    }
  });

  it('o banco recusa porcentagens fora de 0 a 100', () => {
    const database = openDatabase(join(directory, 'qg.sqlite'));
    try {
      expect(() =>
        recordServerResources(database, { sampledAt: 1, cpuPercent: 120, cpuIssue: null, memory: null, memoryIssue: 'missing' })
      ).toThrow();
    } finally {
      database.close();
    }
  });
});
