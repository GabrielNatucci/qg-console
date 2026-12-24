import type { Cookies } from '@sveltejs/kit';

export const SESSION_COOKIE = 'qg_session_http';
export const SECURE_SESSION_COOKIE = '__Host-qg_session';

/**
 * Cookies não são separados por esquema nem por porta, e o navegador não deixa uma
 * página HTTP substituir um cookie `Secure`. Com nomes diferentes, dá para entrar por
 * `https://qg.lan` (proxy) e por `http://qg.lan:3000` (direto) no mesmo navegador.
 * O nome `qg_session`, de versões anteriores, não pode voltar: ele pode ter ficado no
 * navegador como `Secure`, e aí o login por HTTP não conseguiria gravar o cookie.
 */
export function sessionCookieName(url: URL) {
  return url.protocol === 'https:' ? SECURE_SESSION_COOKIE : SESSION_COOKIE;
}

/** Caminhos que aceitam escrita sem sessão: entrar e sair. */
export const PUBLIC_WRITE_PATHS = new Set(['/login', '/logout']);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function isSafeMethod(method: string) {
  return SAFE_METHODS.has(method);
}

/**
 * Verificação explícita de CSRF, além da checagem de origem do SvelteKit (que
 * só cobre formulários): toda escrita precisa trazer o cabeçalho `Origin` igual à
 * origem da própria requisição (esquema, host e porta), seja qual for o endereço
 * usado para abrir o painel. Os navegadores sempre o enviam em requisições POST.
 */
export function isSameOrigin(request: Request, url: URL) {
  return request.headers.get('origin') === url.origin;
}

export function setSessionCookie(cookies: Cookies, url: URL, token: string, expiresAt: number) {
  cookies.set(sessionCookieName(url), token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: url.protocol === 'https:',
    expires: new Date(expiresAt)
  });
}

export function clearSessionCookie(cookies: Cookies, url: URL) {
  cookies.delete(sessionCookieName(url), {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: url.protocol === 'https:'
  });
}
