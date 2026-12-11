import { createService, getDatabase, getDefaultDashboard, listServices, validateServiceInput } from '@qg/core';
import { error, fail } from '@sveltejs/kit';
import { formText, toServiceView } from '$lib/server/services';
import type { Actions, PageServerLoad } from './$types';

function defaultDashboard() {
  const dashboard = getDefaultDashboard(getDatabase());
  if (!dashboard) error(500, 'Nenhum painel cadastrado.');
  return dashboard;
}

export const load: PageServerLoad = () => {
  const dashboard = defaultDashboard();
  return {
    dashboard,
    services: listServices(getDatabase(), dashboard.id).map(toServiceView)
  };
};

export const actions: Actions = {
  addService: async ({ request, locals }) => {
    // O hook já recusa escritas sem sessão; a action confere de novo.
    if (!locals.admin) return fail(401, { errors: { form: 'Entre como admin para cadastrar serviços.' } });

    const data = await request.formData();
    const values = { name: formText(data, 'name'), url: formText(data, 'url') };
    const result = validateServiceInput(values);
    if (!result.ok) return fail(400, { values, errors: result.errors });

    const service = createService(getDatabase(), defaultDashboard().id, result.value);
    return { saved: service.id };
  }
};
