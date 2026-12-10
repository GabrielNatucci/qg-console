import { addService, CHECK_INTERVAL_MS, listServices } from '@qg/core';
import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => ({
  services: listServices(),
  staleBefore: Date.now() - 3 * CHECK_INTERVAL_MS
});

export const actions: Actions = {
  default: async ({ request }) => {
    const form = await request.formData();
    const name = form.get('name')?.toString().trim() ?? '';
    const url = URL.parse(form.get('url')?.toString().trim() ?? '');
    if (!name || name.length > 100 || !url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      return fail(400, { message: 'Informe um nome e uma URL HTTP ou HTTPS válida, sem credenciais.' });
    }

    addService(name, url.href, form.has('monitoring'));
    return { message: 'Serviço cadastrado.' };
  }
};
