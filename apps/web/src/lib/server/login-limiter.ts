export const MAX_FAILED_LOGINS = 5;
export const FAILED_LOGIN_WINDOW_MS = 15 * 60 * 1000;

/**
 * Limita tentativas de login erradas por cliente, em memória. As falhas se
 * acumulam enquanto cada uma vier a menos de `windowMs` da anterior; ao chegar
 * em `max`, o cliente fica bloqueado por `windowMs` desde a última falha.
 */
export class LoginLimiter {
  #failures = new Map<string, { count: number; last: number }>();

  constructor(
    private readonly max = MAX_FAILED_LOGINS,
    private readonly windowMs = FAILED_LOGIN_WINDOW_MS
  ) {}

  isBlocked(client: string, now = Date.now()) {
    const entry = this.#failures.get(client);
    if (!entry) return false;
    if (this.#expired(entry, now)) {
      this.#failures.delete(client);
      return false;
    }
    return entry.count >= this.max;
  }

  registerFailure(client: string, now = Date.now()) {
    this.#prune(now);
    const entry = this.#failures.get(client);
    if (entry) {
      entry.count += 1;
      entry.last = now;
    } else {
      this.#failures.set(client, { count: 1, last: now });
    }
  }

  /** Devolve uma tentativa registrada que não chegou a conferir senha. */
  undoFailure(client: string) {
    const entry = this.#failures.get(client);
    if (!entry) return;
    entry.count -= 1;
    if (entry.count <= 0) this.#failures.delete(client);
  }

  reset(client: string) {
    this.#failures.delete(client);
  }

  get size() {
    return this.#failures.size;
  }

  #expired(entry: { last: number }, now: number) {
    return now - entry.last >= this.windowMs;
  }

  /** Remove as entradas cuja janela já expirou. */
  #prune(now: number) {
    for (const [client, entry] of this.#failures) {
      if (this.#expired(entry, now)) this.#failures.delete(client);
    }
  }
}

export const loginLimiter = new LoginLimiter();
