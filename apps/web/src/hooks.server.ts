import { ensureAdmin, getDatabase, isValidSession } from '@qg/core';
import type { Handle, ServerInit } from '@sveltejs/kit';
import {
  clearSessionCookie,
  isSafeMethod,
  isSameOrigin,
  PUBLIC_WRITE_PATHS,
  SESSION_COOKIE
} from '$lib/server/security';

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
      return new Response('Origem não permitida', { status: 403 });
    }
    if (!event.locals.admin && !PUBLIC_WRITE_PATHS.has(event.url.pathname)) {
      return new Response('Login necessário', { status: 401 });
    }
  }

  return resolve(event);
};
