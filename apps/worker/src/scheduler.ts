import type { DatabaseSync } from 'node:sqlite';
import { isCheckCurrent, listDueChecks, recordCheck, type CheckTarget } from '@qg/core';
import { checkService, type CheckOptions, type CheckResult } from './check.js';

export interface SchedulerOptions {
  database: DatabaseSync;
  /** Intervalo entre o fim de uma checagem e o início da próxima, por serviço. */
  intervalMs: number;
  timeoutMs: number;
  /** Checagens simultâneas, no máximo. */
  concurrency: number;
  /** Função de checagem; nos testes, substitui a requisição HTTP. */
  check?: (target: CheckTarget, options: CheckOptions) => Promise<CheckResult>;
  now?: () => number;
  /** Recebe cada resultado (inclusive descartados), para logs. */
  onResult?: (target: CheckTarget, result: CheckResult, recorded: boolean) => void;
}

interface InFlight {
  generation: number;
  controller: AbortController;
  done: Promise<void>;
}

/**
 * Agenda as checagens. A cada `tick()`, cancela as checagens cujo serviço mudou
 * (URL, TLS, monitoramento desligado ou serviço removido) e inicia as que estão
 * vencidas, sem passar do limite de concorrência. Um resultado só é gravado se a
 * geração do serviço ainda for a mesma de quando a checagem começou.
 */
export class Scheduler {
  readonly #options: Required<Omit<SchedulerOptions, 'onResult'>> & Pick<SchedulerOptions, 'onResult'>;
  readonly #inFlight = new Map<number, InFlight>();
  #stopped = false;

  constructor(options: SchedulerOptions) {
    // `??` e não espalhamento: um `check: undefined` explícito usa a checagem real.
    this.#options = { ...options, check: options.check ?? checkService, now: options.now ?? Date.now };
  }

  get inFlight() {
    return this.#inFlight.size;
  }

  tick() {
    if (this.#stopped) return;
    const { database, intervalMs, concurrency, now } = this.#options;

    for (const [id, check] of this.#inFlight) {
      if (!isCheckCurrent(database, id, check.generation)) check.controller.abort();
    }

    const free = concurrency - this.#inFlight.size;
    const due = listDueChecks(database, now() - intervalMs, free, [...this.#inFlight.keys()]);
    for (const target of due) this.#start(target);
  }

  #start(target: CheckTarget) {
    const { database, timeoutMs, check, now, onResult } = this.#options;
    const controller = new AbortController();
    const done = check(target, { timeoutMs, signal: controller.signal })
      .then((result) => {
        // Cancelada porque o serviço mudou ou o worker parou: a resposta é descartada.
        const recorded =
          !controller.signal.aborted &&
          !this.#stopped &&
          recordCheck(database, {
            id: target.id,
            generation: target.generation,
            online: result.online,
            latencyMs: result.latencyMs,
            checkedAt: now()
          });
        onResult?.(target, result, recorded);
      })
      .catch((error: unknown) => {
        console.error(`[qg-worker] Falha ao checar o serviço ${target.id}:`, error);
      })
      .finally(() => {
        this.#inFlight.delete(target.id);
      });
    this.#inFlight.set(target.id, { generation: target.generation, controller, done });
  }

  /** Cancela as checagens em andamento e espera elas terminarem. */
  async stop() {
    this.#stopped = true;
    const pending = [...this.#inFlight.values()];
    for (const check of pending) check.controller.abort();
    await Promise.allSettled(pending.map((check) => check.done));
  }
}
