export const MAX_FAILED_LOGINS = 5;
export const FAILED_LOGIN_WINDOW_MS = 15 * 60 * 1000;

/** Limita tentativas de login erradas por cliente, em memória. */
export class LoginLimiter {
  #failures = new Map<string, { count: number; since: number }>();

  constructor(
    private readonly max = MAX_FAILED_LOGINS,
    private readonly windowMs = FAILED_LOGIN_WINDOW_MS
  ) {}

  isBlocked(client: string, now = Date.now()) {
    const entry = this.#failures.get(client);
    if (!entry) return false;
    if (now - entry.since >= this.windowMs) {
      this.#failures.delete(client);
      return false;
    }
    return entry.count >= this.max;
  }

  registerFailure(client: string, now = Date.now()) {
    this.#prune(now);
    const entry = this.#failures.get(client);
    if (!entry || now - entry.since >= this.windowMs) {
      this.#failures.set(client, { count: 1, since: now });
    } else {
      entry.count += 1;
    }
  }

  reset(client: string) {
    this.#failures.delete(client);
  }

  get size() {
    return this.#failures.size;
  }

  /** Remove as entradas cuja janela já expirou. */
  #prune(now: number) {
    for (const [client, entry] of this.#failures) {
      if (now - entry.since >= this.windowMs) this.#failures.delete(client);
    }
  }
}

export const loginLimiter = new LoginLimiter();
