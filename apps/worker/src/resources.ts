import { readFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
  cpuPercentBetween,
  filesystemTypeAt,
  parseMeminfo,
  parseProcStat,
  type CpuTimes,
  type ResourceIssue,
  type ServerResources
} from '@qg/core';

/** Onde o `compose.yaml` monta os arquivos do `/proc` do host no worker. */
export const DEFAULT_HOST_PROC = '/host/proc';

export interface ResourceSamplerOptions {
  /** Pasta com os arquivos `stat` e `meminfo` do `/proc` do host. */
  root: string;
  /** Montagens do próprio worker, para reconhecer arquivos do lxcfs. */
  mountinfoPath?: string;
}

type Read<T> = { ok: true; value: T } | { ok: false; issue: ResourceIssue };

/**
 * Lê CPU e RAM do host a partir do `/proc` montado no worker. A CPU é a média
 * desde a leitura anterior, por isso a primeira leitura ainda não tem CPU.
 */
export class ResourceSampler {
  #root: string;
  #mountinfoPath: string;
  #previous: CpuTimes | undefined;

  constructor({ root, mountinfoPath = '/proc/self/mountinfo' }: ResourceSamplerOptions) {
    this.#root = root;
    this.#mountinfoPath = mountinfoPath;
  }

  async sample(now = Date.now()): Promise<ServerResources> {
    const mountinfo = await readFile(this.#mountinfoPath, 'utf8').catch(() => '');
    const root = resolve(this.#root);
    const [stat, meminfo] = await Promise.all([
      this.#read(root, 'stat', parseProcStat, mountinfo, false),
      // Num LXC com lxcfs, o meminfo lido por um container traz a memória do
      // container, não a do host: melhor avisar do que mostrar um número errado.
      this.#read(root, 'meminfo', parseMeminfo, mountinfo, true)
    ]);

    let cpuPercent: number | null = null;
    if (stat.ok) {
      const previous = this.#previous;
      this.#previous = stat.value;
      cpuPercent = previous ? (cpuPercentBetween(previous, stat.value) ?? null) : null;
    } else {
      this.#previous = undefined;
    }

    return {
      sampledAt: now,
      cpuPercent,
      cpuIssue: stat.ok ? null : stat.issue,
      memory: meminfo.ok ? meminfo.value : null,
      memoryIssue: meminfo.ok ? null : meminfo.issue
    };
  }

  async #read<T>(
    root: string,
    name: string,
    parse: (text: string) => T | undefined,
    mountinfo: string,
    refuseLxcfs: boolean
  ): Promise<Read<T>> {
    const path = join(root, name);
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      return { ok: false, issue: code === 'ENOENT' || code === 'ENOTDIR' ? 'missing' : 'unreadable' };
    }
    if (refuseLxcfs) {
      // O mountinfo traz caminhos absolutos, sem links: compara com o caminho real
      // do arquivo (a pasta ou o próprio arquivo podem ser links).
      const real = await realpath(path).catch(() => path);
      if (filesystemTypeAt(mountinfo, real) === 'fuse.lxcfs') return { ok: false, issue: 'lxcfs' };
    }
    const value = parse(text);
    return value === undefined ? { ok: false, issue: 'unreadable' } : { ok: true, value };
  }
}
