import { ensureAdmin, getDashboard, getDatabase, getDefaultDashboard, isValidSession } from '@qg/core';
import { json, type Handle, type RequestEvent, type ServerInit } from '@sveltejs/kit';
import {
  clearSessionCookie,
  isSafeMethod,
  isSameOrigin,
  PUBLIC_WRITE_PATHS,
  SESSION_COOKIE
} from '$lib/server/security';
import { safeReturnPath } from '$lib/login';

export const init: ServerInit = async () => {
  const password = process.env.QG_ADMIN_PASSWORD || undefined;
  const result = await ensureAdmin(getDatabase(), password);
  if (result.generatedPassword) {
    console.log(
      `[qg-console] Admin criado. Senha inicial: ${result.generatedPassword}\n` +
        '[qg-console] Guarde esta senha. Para gerar outra, consulte "Acesso de administrador" no README.'
    );
  } else if (result.created) {
    console.log('[qg-console] Admin criado com a senha de QG_ADMIN_PASSWORD.');
  }
};

export const handle: Handle = async ({ event, resolve }) => {
  const token = event.cookies.get(SESSION_COOKIE);
  event.locals.admin = token ? isValidSession(getDatabase(), token) : false;
  if (token && !event.locals.admin) clearSessionCookie(event.cookies, event.url);

  if (!isSafeMethod(event.request.method)) {
    if (!isSameOrigin(event.request, event.url)) {
      return deny(event, 403, 'Origem não permitida');
    }
    if (!event.locals.admin && !PUBLIC_WRITE_PATHS.has(event.url.pathname)) {
      return deny(event, 401, 'Login necessário');
    }
  }

  // O tema vem do painel aberto (a página define `locals.theme` no load). O login
  // usa o do painel de onde o admin veio; as demais páginas, o do primeiro painel.
  let theme: string | undefined;
  return resolve(event, {
    transformPageChunk: ({ html }) => {
      theme ??= event.locals.theme ?? fallbackTheme(event.url);
      return html.replace('%qg.theme%', theme);
    }
  });
};

/** Tema das páginas que não são de um painel. */
function fallbackTheme(url: URL) {
  const database = getDatabase();
  const next = url.pathname === '/login' ? /^\/painel\/(\d+)$/.exec(safeReturnPath(url.searchParams.get('next'))) : null;
  const dashboard = (next && getDashboard(database, Number(next[1]))) || getDefaultDashboard(database);
  return dashboard?.appearance.theme ?? 'estacao';
}

/**
 * Recusa uma escrita. Formulários com `use:enhance` esperam a resposta no formato
 * de resultado de action; os demais recebem texto puro.
 */
function deny(event: RequestEvent, status: number, message: string) {
  if (event.request.headers.get('x-sveltekit-action') === 'true') {
    return json({ type: 'error', error: { message } }, { status });
  }
  return new Response(message, { status });
}
