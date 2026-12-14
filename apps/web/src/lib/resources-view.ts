// Recursos do servidor (CPU e RAM do host), prontos para o widget. Sem
// dependências do Node: o tipo vai para o navegador junto com o polling.
import { RESOURCES_STALE_MS, type ResourceIssue, type ServerResources } from '@qg/core/resources';

export type ResourceMetric =
  | { state: 'ok'; percent: number }
  /** CPU logo depois de o worker iniciar: falta a segunda leitura para a média. */
  | { state: 'measuring' }
  | { state: 'issue'; issue: ResourceIssue };

export type ResourcesView =
  /** O worker ainda não gravou nenhuma leitura. */
  | { state: 'waiting' }
  /** A última leitura é antiga: o worker pode estar parado. */
  | { state: 'stale' }
  /** Nenhum arquivo do `/proc` do host montado no worker. */
  | { state: 'missing' }
  | {
      state: 'ok';
      cpu: ResourceMetric;
      memory: ResourceMetric;
      /** Memória em uso e total, em bytes, quando a RAM foi lida. */
      memoryBytes: { used: number; total: number } | null;
    };

/** Prepara a última leitura do worker para o widget, considerando a idade dela em `now`. */
export function toResourcesView(resources: ServerResources | undefined, now: number): ResourcesView {
  if (!resources) return { state: 'waiting' };
  if (now - resources.sampledAt > RESOURCES_STALE_MS) return { state: 'stale' };
  if (resources.cpuIssue === 'missing' && resources.memoryIssue === 'missing') return { state: 'missing' };
  const memory = resources.memory;
  return {
    state: 'ok',
    cpu: resources.cpuIssue
      ? { state: 'issue', issue: resources.cpuIssue }
      : resources.cpuPercent === null
        ? { state: 'measuring' }
        : { state: 'ok', percent: resources.cpuPercent },
    memory:
      resources.memoryIssue || !memory
        ? { state: 'issue', issue: resources.memoryIssue ?? 'unreadable' }
        : { state: 'ok', percent: (memory.usedBytes / memory.totalBytes) * 100 },
    memoryBytes: memory && !resources.memoryIssue ? { used: memory.usedBytes, total: memory.totalBytes } : null
  };
}

/** Porcentagem inteira, entre 0 e 100: `34%`. */
export function formatPercent(percent: number) {
  return `${Math.round(Math.min(100, Math.max(0, percent)))}%`;
}

/** Bytes em GiB, com uma casa decimal, como o `free -h`: `9,8`. */
export function formatGibibytes(bytes: number) {
  return (bytes / 1024 ** 3).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Por que uma métrica não aparece, em uma frase. */
export const RESOURCE_ISSUE_TEXT: Record<ResourceIssue, string> = {
  missing: 'o arquivo do /proc do host não está montado no worker.',
  lxcfs: 'num LXC com lxcfs, o container só enxerga a própria memória, não a do host.',
  unreadable: 'não foi possível ler o /proc do host.'
};
