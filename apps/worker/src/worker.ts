import {
  CHECK_HISTORY_RETENTION_MS,
  closeDatabase,
  getDatabase,
  pruneCheckSamples,
  recordServerResources,
  RESOURCES_INTERVAL_MS,
  setWorkerStatus,
  type ServerResources
} from '@qg/core';
import { readConfig, type WorkerConfig } from './config.js';
import { DEFAULT_HOST_PROC, ResourceSampler, type ResourceSamplerOptions } from './resources.js';
import { Scheduler, type SchedulerOptions } from './scheduler.js';

/** Frequência com que o agendador procura checagens vencidas. */
export const TICK_MS = 1_000;

/** Frequência da limpeza do histórico de checagens. */
export const PRUNE_INTERVAL_MS = 60 * 60_000;

export interface Worker {
  /** Cancela as checagens em andamento, para o loop e fecha o banco. */
  stop(): Promise<void>;
}

export interface StartOptions extends Partial<WorkerConfig> {
  check?: SchedulerOptions['check'];
  log?: boolean;
  /**
   * De onde ler CPU e RAM do host; `false` desliga a leitura. Padrão: a pasta de
   * `QG_HOST_PROC` ou `/host/proc`.
   */
  resources?: ResourceSamplerOptions | false;
}

/** Mensagem de log para cada motivo de uma métrica do host ficar de fora. */
const RESOURCE_ISSUE_LOGS = {
  missing: 'arquivo do /proc do host não montado',
  lxcfs: 'arquivo do lxcfs, que mostra o container e não o host',
  unreadable: 'não foi possível ler'
} as const;

/** Abre o banco, registra a configuração e inicia o loop de checagens. */
export function startWorker(options: StartOptions = {}): Worker {
  const config = { ...readConfig(), ...options };
  const database = getDatabase();
  setWorkerStatus(database, { intervalMs: config.intervalMs, timeoutMs: config.timeoutMs, startedAt: Date.now() });

  // Loga só quando um serviço muda de estado, para não repetir a cada ciclo.
  const lastOnline = new Map<number, boolean>();
  const scheduler = new Scheduler({
    database,
    intervalMs: config.intervalMs,
    timeoutMs: config.timeoutMs,
    concurrency: config.concurrency,
    check: options.check,
    onResult:
      options.log === false
        ? undefined
        : (target, result, recorded) => {
            if (!recorded || lastOnline.get(target.id) === result.online) return;
            lastOnline.set(target.id, result.online);
            console.log(
              result.online
                ? `[qg-worker] Serviço ${target.id} online (${result.latencyMs} ms)`
                : `[qg-worker] Serviço ${target.id} offline: ${result.reason ?? 'sem resposta'}`
            );
          }
  });

  const tick = () => {
    try {
      scheduler.tick();
    } catch (error) {
      console.error('[qg-worker] Falha no loop de checagens:', error);
    }
  };
  tick();
  const timer = setInterval(tick, TICK_MS);

  // Apaga as amostras mais antigas que a retenção, para o banco não crescer sem limite.
  const prune = () => {
    try {
      const removed = pruneCheckSamples(database, Date.now() - CHECK_HISTORY_RETENTION_MS);
      if (removed > 0 && options.log !== false) {
        console.log(`[qg-worker] Histórico: ${removed} amostras antigas apagadas.`);
      }
    } catch (error) {
      console.error('[qg-worker] Falha ao limpar o histórico:', error);
    }
  };
  prune();
  const pruneTimer = setInterval(prune, PRUNE_INTERVAL_MS);

  // CPU e RAM do host para o widget Recursos do servidor.
  const resourcesOptions = options.resources ?? { root: process.env.QG_HOST_PROC || DEFAULT_HOST_PROC };
  let resourcesTimer: ReturnType<typeof setInterval> | undefined;
  let sampling: Promise<void> | undefined;
  if (resourcesOptions) {
    const sampler = new ResourceSampler(resourcesOptions);
    let lastIssues = '';
    const logIssues = (resources: ServerResources) => {
      if (options.log === false) return;
      const issues = [
        resources.cpuIssue && `CPU (${RESOURCE_ISSUE_LOGS[resources.cpuIssue]})`,
        resources.memoryIssue && `RAM (${RESOURCE_ISSUE_LOGS[resources.memoryIssue]})`
      ]
        .filter(Boolean)
        .join(', ');
      if (issues === lastIssues) return;
      lastIssues = issues;
      console.log(
        issues
          ? `[qg-worker] Recursos do servidor em ${resourcesOptions.root} indisponíveis: ${issues}.`
          : `[qg-worker] Lendo CPU e RAM do host em ${resourcesOptions.root}.`
      );
    };
    const sample = () => {
      if (sampling) return;
      sampling = sampler
        .sample()
        .then((resources) => {
          recordServerResources(database, resources);
          logIssues(resources);
        })
        .catch((error) => console.error('[qg-worker] Falha ao ler CPU e RAM:', error))
        .finally(() => (sampling = undefined));
    };
    sample();
    resourcesTimer = setInterval(sample, RESOURCES_INTERVAL_MS);
  }

  if (options.log !== false) {
    console.log(
      `[qg-worker] Checando a cada ${config.intervalMs / 1000} s, timeout de ${config.timeoutMs / 1000} s, ` +
        `até ${config.concurrency} ao mesmo tempo.`
    );
  }

  let stopping: Promise<void> | undefined;
  return {
    stop() {
      stopping ??= (async () => {
        clearInterval(timer);
        clearInterval(pruneTimer);
        clearInterval(resourcesTimer);
        await scheduler.stop();
        await sampling;
        closeDatabase();
      })();
      return stopping;
    }
  };
}
