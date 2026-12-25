// Para onde o login volta: só caminhos de painel, nunca outro site.
const RETURN_PATH = /^\/painel\/[1-9]\d{0,15}$/;

/** Caminho seguro para voltar depois de entrar; qualquer outro valor vira `/`. */
export function safeReturnPath(raw: unknown) {
  return typeof raw === 'string' && RETURN_PATH.test(raw) ? raw : '/';
}

/** Link para entrar que volta para `path` (um painel) depois do login. */
export function loginHref(path: string) {
  const next = safeReturnPath(path);
  return next === '/' ? '/login' : `/login?next=${encodeURIComponent(next)}`;
}
