import { describe, expect, it } from 'vitest';
import { LoginLimiter } from './login-limiter';

describe('LoginLimiter', () => {
  it('bloqueia após o limite e libera quando a janela expira', () => {
    const limiter = new LoginLimiter(3, 1_000);
    for (let i = 0; i < 3; i += 1) limiter.registerFailure('a', 0);
    expect(limiter.isBlocked('a', 500)).toBe(true);
    expect(limiter.isBlocked('b', 500)).toBe(false);
    expect(limiter.isBlocked('a', 1_000)).toBe(false);
  });

  it('zera as falhas depois de um login certo', () => {
    const limiter = new LoginLimiter(2, 1_000);
    limiter.registerFailure('a', 0);
    limiter.reset('a');
    limiter.registerFailure('a', 10);
    expect(limiter.isBlocked('a', 20)).toBe(false);
  });

  it('descarta entradas expiradas de outros clientes', () => {
    const limiter = new LoginLimiter(3, 1_000);
    limiter.registerFailure('a', 0);
    limiter.registerFailure('b', 0);
    limiter.registerFailure('c', 2_000);
    expect(limiter.size).toBe(1);
  });
});
