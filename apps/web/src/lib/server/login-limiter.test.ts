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

  it('bloqueia pela janela inteira a partir da última falha', () => {
    const limiter = new LoginLimiter(3, 1_000);
    limiter.registerFailure('a', 0);
    limiter.registerFailure('a', 100);
    limiter.registerFailure('a', 900);
    expect(limiter.isBlocked('a', 1_850)).toBe(true);
    expect(limiter.isBlocked('a', 1_900)).toBe(false);
  });

  it('recomeça a contagem quando as falhas ficam espaçadas', () => {
    const limiter = new LoginLimiter(2, 1_000);
    limiter.registerFailure('a', 0);
    limiter.registerFailure('a', 1_500);
    expect(limiter.isBlocked('a', 1_600)).toBe(false);
  });

  it('desfaz uma tentativa que não conferiu senha', () => {
    const limiter = new LoginLimiter(2, 1_000);
    limiter.registerFailure('a', 0);
    limiter.registerFailure('a', 10);
    limiter.undoFailure('a');
    expect(limiter.isBlocked('a', 20)).toBe(false);
    limiter.undoFailure('a');
    expect(limiter.size).toBe(0);
  });
});
