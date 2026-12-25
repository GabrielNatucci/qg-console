import {
  CHECK_HISTORY_RETENTION_MS,
  closeDatabase,
  getDatabase,
  pruneCheckSamples,
  setWorkerStatus
} from '@qg/core';
import { readConfig, type WorkerConfig } from './config.js';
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
}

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
        await scheduler.stop();
        closeDatabase();
      })();
      return stopping;
    }
  };
}
