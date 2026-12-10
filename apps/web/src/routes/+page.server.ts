import {
  createService,
  deleteService,
  getDatabase,
  getDefaultDashboard,
  listServices,
  updateService,
  validateServiceInput
} from '@qg/core';
import { error, fail } from '@sveltejs/kit';
import { formId, formText, toServiceView } from '$lib/server/services';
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
  },

  updateService: async ({ request, locals }) => {
    if (!locals.admin) return fail(401, { errors: { form: 'Entre como admin para editar serviços.' } });

    const data = await request.formData();
    const id = formId(data);
    const values = { name: formText(data, 'name'), url: formText(data, 'url') };
    if (id === undefined) return fail(400, { values, errors: { form: 'Serviço inválido.' } });

    const result = validateServiceInput(values);
    if (!result.ok) return fail(400, { values, errors: result.errors });

    const service = updateService(getDatabase(), id, result.value);
    if (!service) return fail(404, { values, errors: { form: notFound } });
    return { saved: service.id };
  },

  deleteService: async ({ request, locals }) => {
    if (!locals.admin) return fail(401, { errors: { form: 'Entre como admin para remover serviços.' } });

    const id = formId(await request.formData());
    if (id === undefined) return fail(400, { errors: { form: 'Serviço inválido.' } });
    // Remover um serviço que já não existe deixa a grade no estado pedido: não é erro.
    deleteService(getDatabase(), id);
    return { removed: id };
  }
};

const notFound = 'Este serviço não existe mais. Ele pode ter sido removido em outra aba.';
