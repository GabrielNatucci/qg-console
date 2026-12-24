/** Atualizações que nunca se sobrepõem: só a mais recente pode aplicar a resposta. */
export interface Refresher {
  /** Atualiza, a menos que já haja uma atualização em andamento (ciclo do polling). */
  poll(): Promise<void>;
  /**
   * Atualiza já, cancelando a que estiver em andamento: ela pode ter lido os
   * dados antes da mudança que se quer mostrar.
   */
  now(): Promise<void>;
  /** Cancela a atualização em andamento e ignora os próximos pedidos. */
  stop(): void;
}

/**
 * Cria um atualizador em torno de `load`, que busca e aplica os dados. `load`
 * deve conferir `signal.aborted` antes de aplicar a resposta. Uma busca que falha
 * ou passa de `timeoutMs` é ignorada: a próxima tenta de novo.
 */
export function createRefresher(load: (signal: AbortSignal) => Promise<void>, timeoutMs: number): Refresher {
  let current: AbortController | undefined;
  let stopped = false;

  async function start() {
    if (stopped) return;
    current?.abort();
    const controller = new AbortController();
    current = controller;
    try {
      await load(AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]));
    } catch {
      // Sem conexão, prazo esgotado ou cancelada: ficam os últimos dados.
    } finally {
      if (current === controller) current = undefined;
    }
  }

  return {
    poll: async () => {
      if (!current) await start();
    },
    now: start,
    stop() {
      stopped = true;
      current?.abort();
    }
  };
}
