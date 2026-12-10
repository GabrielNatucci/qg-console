import { createSession, getDatabase, verifyAdminPassword } from '@qg/core';
import { fail, redirect } from '@sveltejs/kit';
import { loginLimiter } from '$lib/server/login-limiter';
import { setSessionCookie } from '$lib/server/security';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
  if (locals.admin) redirect(303, '/');
};

export const actions: Actions = {
  default: async ({ request, cookies, url, getClientAddress }) => {
    const client = getClientAddress();
    if (loginLimiter.isBlocked(client)) {
      return fail(429, { error: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
    }

    const password = (await request.formData()).get('password');
    if (typeof password !== 'string' || password === '') {
      return fail(400, { error: 'Informe a senha.' });
    }

    const database = getDatabase();
    if (!(await verifyAdminPassword(database, password))) {
      loginLimiter.registerFailure(client);
      return fail(400, { error: 'Senha incorreta.' });
    }

    loginLimiter.reset(client);
    const session = createSession(database);
    setSessionCookie(cookies, url, session.token, session.expiresAt);
    redirect(303, '/');
  }
};
