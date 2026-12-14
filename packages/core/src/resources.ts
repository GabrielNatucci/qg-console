import type { DatabaseSync } from 'node:sqlite';

/** Intervalo entre leituras de CPU e RAM no worker. */
export const RESOURCES_INTERVAL_MS = 5_000;

/** Uma leitura mais antiga que isso não aparece no painel: o worker pode estar parado. */
export const RESOURCES_STALE_MS = 30_000;

/**
 * Por que uma métrica do host não foi lida:
 * - `missing`: o arquivo do `/proc` do host não está montado no worker;
 * - `lxcfs`: o arquivo vem do lxcfs (por exemplo, Docker num LXC do Proxmox), que
 *   responde com os números do container que lê, e não os do host;
 * - `unreadable`: o arquivo existe, mas não deu para ler ou entender o conteúdo.
 */
export const RESOURCE_ISSUES = ['missing', 'lxcfs', 'unreadable'] as const;

export type ResourceIssue = (typeof RESOURCE_ISSUES)[number];

export interface MemoryUsage {
  /** Memória em uso, como o `free`: total menos a disponível. */
  usedBytes: number;
  totalBytes: number;
}

/** Última leitura de CPU e RAM do host, gravada pelo worker. */
export interface ServerResources {
  sampledAt: number;
  /** Uso de CPU desde a leitura anterior, de 0 a 100. `null` na primeira leitura ou com `cpuIssue`. */
  cpuPercent: number | null;
  cpuIssue: ResourceIssue | null;
  /** `null` quando há `memoryIssue`. */
  memory: MemoryUsage | null;
  memoryIssue: ResourceIssue | null;
}

/** Tempos acumulados de CPU (todas as CPUs), em unidades do `/proc/stat`. */
export interface CpuTimes {
  busy: number;
  total: number;
  /** CPUs somadas (as linhas `cpuN`), por exemplo `0,1,2,3`. */
  cpus: string;
}

/**
 * Lê a linha `cpu` do `/proc/stat`. Ocioso é `idle` mais `iowait`; `guest` e
 * `guest_nice` já estão somados em `user` e `nice` e ficam de fora do total.
 */
export function parseProcStat(text: string): CpuTimes | undefined {
  const line = text.split('\n').find((item) => /^cpu\s/.test(item));
  if (!line) return undefined;
  const fields = line.trim().split(/\s+/).slice(1, 9).map(Number);
  if (fields.length < 4 || fields.some((value) => !Number.isFinite(value) || value < 0)) return undefined;
  const [, , , idle, iowait = 0] = fields;
  const total = fields.reduce((sum, value) => sum + value, 0);
  const cpus = [...text.matchAll(/^cpu(\d+)\s/gm)].map((match) => match[1]).join(',');
  return { busy: total - idle - iowait, total, cpus };
}

/**
 * Uso de CPU entre duas leituras do `/proc/stat`, de 0 a 100, ou `undefined` sem
 * intervalo ou se as CPUs mudaram entre as leituras (por exemplo, o lxcfs passou
 * a mostrar outro conjunto): os totais acumulados não são comparáveis.
 */
export function cpuPercentBetween(previous: CpuTimes, next: CpuTimes): number | undefined {
  if (previous.cpus !== next.cpus) return undefined;
  const total = next.total - previous.total;
  const busy = next.busy - previous.busy;
  if (total <= 0) return undefined;
  return Math.min(100, Math.max(0, (busy / total) * 100));
}

/** Lê `MemTotal` e `MemAvailable` do `/proc/meminfo` (em kB). */
export function parseMeminfo(text: string): MemoryUsage | undefined {
  const value = (key: string) => {
    const match = text.match(new RegExp(`^${key}:\\s+(\\d+)\\s*kB$`, 'm'));
    return match ? Number(match[1]) * 1024 : undefined;
  };
  const total = value('MemTotal');
  const available = value('MemAvailable');
  if (total === undefined || available === undefined || total <= 0 || available > total) return undefined;
  return { usedBytes: total - available, totalBytes: total };
}

/** Desfaz os escapes octais (`\040` para espaço) dos caminhos do `mountinfo`. */
function unescapeMountPath(path: string) {
  return path.replace(/\\([0-7]{3})/g, (_, code: string) => String.fromCharCode(parseInt(code, 8)));
}

/**
 * Tipo do sistema de arquivos em que `path` está, segundo o `/proc/self/mountinfo`:
 * o da montagem mais específica que contém o caminho (a última, se houver várias
 * no mesmo ponto).
 */
export function filesystemTypeAt(mountinfo: string, path: string): string | undefined {
  let best: { point: string; type: string } | undefined;
  for (const line of mountinfo.split('\n')) {
    const [left, right] = line.split(' - ');
    if (!left || !right) continue;
    const point = unescapeMountPath(left.split(' ')[4] ?? '');
    const type = right.split(' ')[0];
    if (!point || !type) continue;
    const contains = point === '/' || path === point || path.startsWith(`${point}/`);
    if (contains && (!best || point.length >= best.point.length)) best = { point, type };
  }
  return best?.type;
}

const isIssue = (value: unknown): value is ResourceIssue =>
  typeof value === 'string' && (RESOURCE_ISSUES as readonly string[]).includes(value);

/** Grava a última leitura de CPU e RAM (só existe uma). */
export function recordServerResources(database: DatabaseSync, resources: ServerResources) {
  database
    .prepare(
      `INSERT INTO server_resources
         (id, sampled_at, cpu_percent, cpu_issue, memory_used_bytes, memory_total_bytes, memory_issue)
       VALUES (1, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         sampled_at = excluded.sampled_at,
         cpu_percent = excluded.cpu_percent,
         cpu_issue = excluded.cpu_issue,
         memory_used_bytes = excluded.memory_used_bytes,
         memory_total_bytes = excluded.memory_total_bytes,
         memory_issue = excluded.memory_issue`
    )
    .run(
      resources.sampledAt,
      resources.cpuIssue ? null : resources.cpuPercent,
      resources.cpuIssue,
      resources.memoryIssue ? null : (resources.memory?.usedBytes ?? null),
      resources.memoryIssue ? null : (resources.memory?.totalBytes ?? null),
      resources.memoryIssue
    );
}

/** Última leitura de CPU e RAM, ou `undefined` se o worker ainda não gravou nenhuma. */
export function getServerResources(database: DatabaseSync): ServerResources | undefined {
  const row = database
    .prepare(
      `SELECT sampled_at, cpu_percent, cpu_issue, memory_used_bytes, memory_total_bytes, memory_issue
       FROM server_resources WHERE id = 1`
    )
    .get() as
    | {
        sampled_at: number;
        cpu_percent: number | null;
        cpu_issue: string | null;
        memory_used_bytes: number | null;
        memory_total_bytes: number | null;
        memory_issue: string | null;
      }
    | undefined;
  if (!row) return undefined;
  const memoryIssue = isIssue(row.memory_issue) ? row.memory_issue : null;
  const memory =
    !memoryIssue && row.memory_used_bytes !== null && row.memory_total_bytes !== null
      ? { usedBytes: row.memory_used_bytes, totalBytes: row.memory_total_bytes }
      : null;
  return {
    sampledAt: row.sampled_at,
    cpuPercent: row.cpu_percent,
    cpuIssue: isIssue(row.cpu_issue) ? row.cpu_issue : null,
    memory,
    memoryIssue: memoryIssue ?? (memory ? null : 'unreadable')
  };
}
