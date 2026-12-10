import { closeDatabase, getDatabase } from '@qg/core';

export interface Worker {
  stop(): void;
}

/** Abre o banco e mantém o processo ativo até o loop de checagens ser implementado. */
export function startWorker(): Worker {
  getDatabase();
  const timer = setInterval(() => {}, 30_000);

  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      closeDatabase();
    }
  };
}
