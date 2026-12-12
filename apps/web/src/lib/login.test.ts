import { describe, expect, it } from 'vitest';
import { loginHref, safeReturnPath } from './login';

describe('volta depois do login', () => {
  it('aceita só caminhos de painel', () => {
    expect(safeReturnPath('/painel/2')).toBe('/painel/2');
    for (const raw of ['https://evil.example', '//evil.example', '/painel/0', '/painel/2/../x', '/login', null, 3]) {
      expect(safeReturnPath(raw)).toBe('/');
    }
  });

  it('monta o link de entrar', () => {
    expect(loginHref('/painel/7')).toBe('/login?next=%2Fpainel%2F7');
    expect(loginHref('/')).toBe('/login');
  });
});
