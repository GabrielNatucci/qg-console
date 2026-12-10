import type { Cookies } from '@sveltejs/kit';

export const SESSION_COOKIE = 'qg_session';

/** Caminhos que aceitam escrita sem sessão: entrar e sair. */
export const PUBLIC_WRITE_PATHS = new Set(['/login', '/logout']);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function isSafeMethod(method: string) {
  return SAFE_METHODS.has(method);
}

/**
 * Verificação explícita de CSRF, além da checagem de origem do SvelteKit (que
 * só cobre formulários): toda escrita precisa trazer o cabeçalho `Origin` igual
 * ao do painel. Os navegadores sempre o enviam em requisições POST.
 */
export function isSameOrigin(request: Request, url: URL) {
  return request.headers.get('origin') === url.origin;
}

export function setSessionCookie(cookies: Cookies, url: URL, token: string, expiresAt: number) {
  cookies.set(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: url.protocol === 'https:',
    expires: new Date(expiresAt)
  });
}

export function clearSessionCookie(cookies: Cookies, url: URL) {
  cookies.delete(SESSION_COOKIE, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: url.protocol === 'https:'
  });
}
