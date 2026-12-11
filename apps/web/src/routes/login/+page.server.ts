import { getDatabase, loginAdmin } from '@qg/core';
import { fail, redirect } from '@sveltejs/kit';
import { safeReturnPath } from '$lib/login';
import { loginLimiter } from '$lib/server/login-limiter';
import { setSessionCookie } from '$lib/server/security';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
  // Depois de entrar, volta para o painel de onde o admin veio (`?next=/painel/2`).
  const next = safeReturnPath(url.searchParams.get('next'));
  if (locals.admin) redirect(303, next);
  return { next };
};

export const actions: Actions = {
  default: async ({ request, cookies, url, getClientAddress }) => {
    const client = getClientAddress();
    if (loginLimiter.isBlocked(client)) {
      return fail(429, { error: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
    }
    // A tentativa conta antes de qualquer espera (leitura do corpo e scrypt), para
    // que requisições simultâneas não ultrapassem o limite. Um login certo zera a contagem.
    loginLimiter.registerFailure(client);

    const data = await request.formData();
    const password = data.get('password');
    if (typeof password !== 'string' || password === '') {
      // Sem senha não houve conferência: a tentativa não conta.
      loginLimiter.undoFailure(client);
      return fail(400, { error: 'Informe a senha.' });
    }

    const session = await loginAdmin(getDatabase(), password);
    if (!session) return fail(400, { error: 'Senha incorreta.' });

    loginLimiter.reset(client);
    setSessionCookie(cookies, url, session.token, session.expiresAt);
    redirect(303, safeReturnPath(data.get('next')));
  }
};
