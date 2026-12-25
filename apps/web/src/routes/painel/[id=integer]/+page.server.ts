import {
  createDashboard,
  createService,
  deleteDashboard,
  deleteService,
  getAppTheme,
  getDashboard,
  getDatabase,
  getService,
  renameDashboard,
  ServiceConflictError,
  updateDashboardAppearance,
  updateDashboardLayout,
  updateDashboardWidgets,
  updateService,
  validateAppearanceInput,
  validateDashboardName,
  validateLayoutInput,
  validateServiceInput,
  validateWidgetsInput
} from '@qg/core';
import { fail } from '@sveltejs/kit';
import {
  formInteger,
  formText,
  loadDashboard,
  parseDashboardId,
  serviceFormValues,
  toCurrentService
} from '$lib/server/services';
import type { Actions, PageServerLoad } from './$types';

/** Id do painel da rota (o matcher `integer` já garante o formato). */
function routeDashboardId(params: { id: string }) {
  return parseDashboardId(params.id) as number;
}

/** O serviço existe e pertence ao painel da rota. */
function serviceInDashboard(id: number, dashboardId: number) {
  return getService(getDatabase(), id)?.dashboardId === dashboardId;
}

export const load: PageServerLoad = ({ params, locals }) => {
  const data = loadDashboard(routeDashboardId(params));
  locals.theme = data.dashboard.appearance.theme;
  return data;
};

const missingDashboard = 'Este painel não existe mais. Ele pode ter sido removido em outra aba.';

export const actions: Actions = {
  addService: async ({ request, locals, params }) => {
    // O hook já recusa escritas sem sessão; a action confere de novo.
    if (!locals.admin) return fail(401, { errors: { form: 'Entre como admin para cadastrar serviços.' } });

    const data = await request.formData();
    const values = serviceFormValues(data);
    const result = validateServiceInput(values);
    if (!result.ok) return fail(400, { values, errors: result.errors });

    const dashboardId = routeDashboardId(params);
    if (!getDashboard(getDatabase(), dashboardId)) return fail(404, { values, errors: { form: missingDashboard } });
    const service = createService(getDatabase(), dashboardId, result.value);
    return { saved: service.id };
  },

  updateService: async ({ request, locals, params }) => {
    if (!locals.admin) return fail(401, { errors: { form: 'Entre como admin para editar serviços.' } });

    const data = await request.formData();
    const id = formInteger(data, 'id');
    const values = serviceFormValues(data);
    if (id === undefined) return fail(400, { values, errors: { form: 'Serviço inválido.' } });

    const result = validateServiceInput(values);
    if (!result.ok) return fail(400, { values, errors: result.errors });

    // Um serviço de outro painel não é editado por esta rota.
    if (!serviceInDashboard(id, routeDashboardId(params))) return fail(404, { values, errors: { form: notFound } });
    // Sem a versão não dá para saber em que estado a edição se baseou (por exemplo,
    // uma página aberta antes da atualização do QG Console): nada é gravado.
    // A versão 0 vem de um rascunho antigo e sempre dá conflito.
    const version = formInteger(data, 'version', 0);
    if (version === undefined) return fail(400, { values, errors: { form: missingVersion } });
    try {
      const service = updateService(getDatabase(), id, version, result.value);
      if (!service) return fail(404, { values, errors: { form: notFound } });
      return { saved: service.id };
    } catch (cause) {
      if (!(cause instanceof ServiceConflictError)) throw cause;
      return fail(409, { values, errors: { form: conflict }, current: toCurrentService(cause.current) });
    }
  },

  deleteService: async ({ request, locals, params }) => {
    if (!locals.admin) return fail(401, { errors: { form: 'Entre como admin para remover serviços.' } });

    const id = formInteger(await request.formData(), 'id');
    if (id === undefined) return fail(400, { errors: { form: 'Serviço inválido.' } });
    // Remover um serviço que já não existe deixa a grade no estado pedido: não é erro.
    // Um serviço de outro painel não é removido por esta rota.
    if (serviceInDashboard(id, routeDashboardId(params))) deleteService(getDatabase(), id);
    return { removed: id };
  },

  saveLayout: async ({ request, locals, params }) => {
    if (!locals.admin) return fail(401, { errors: { form: 'Entre como admin para salvar o painel.' } });

    const data = await request.formData();
    const values = { name: formText(data, 'name'), columns: formText(data, 'columns'), density: formText(data, 'density') };
    const result = validateLayoutInput(values);
    // O nome é opcional: sem o campo, o painel mantém o nome atual.
    const name = data.has('name') ? validateDashboardName(values.name) : undefined;
    if (!result.ok || (name && !name.ok)) {
      return fail(400, {
        values,
        errors: { ...(result.ok ? {} : result.errors), ...(name && !name.ok ? { name: name.error } : {}) }
      });
    }

    const database = getDatabase();
    const dashboardId = routeDashboardId(params);
    let saved = false;
    database.exec('BEGIN IMMEDIATE');
    try {
      saved = updateDashboardLayout(database, dashboardId, result.value);
      if (saved && name?.ok) renameDashboard(database, dashboardId, name.value);
      database.exec('COMMIT');
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
    if (!saved) return fail(404, { values, errors: { form: missingDashboard } });
    return { layout: result.value, name: name?.ok ? name.value : undefined };
  },

  saveAppearance: async ({ request, locals, params }) => {
    if (!locals.admin) return fail(401, { errors: { form: 'Entre como admin para salvar as configurações.' } });

    const data = await request.formData();
    const values = { theme: formText(data, 'theme'), cardShape: formText(data, 'cardShape') };
    const result = validateAppearanceInput(values);
    const database = getDatabase();
    // O tema é da aplicação toda. Se o admin não escolheu um tema no modal
    // (`themeChanged=0`), fica o tema atual, que pode ter mudado em outra aba.
    const keepTheme = formText(data, 'themeChanged') === '0';
    const dashboardId = routeDashboardId(params);
    const dashboard = getDashboard(database, dashboardId);

    // Widgets são opcionais no envio. Com "Saúde da rede", o fuso, a cidade e a
    // posição (campos ocultos nesse caso) ficam como estavam; sem o campo de
    // posição, também.
    let widgets = dashboard?.widgets;
    let widgetErrors = {};
    if (data.has('widgets') && dashboard) {
      const content = formText(data, 'widgets');
      const clock = content === 'clock-weather';
      const checked = validateWidgetsInput({
        content,
        timeZone: clock ? formText(data, 'timeZone') : dashboard.widgets.timeZone,
        weatherCity: clock ? formText(data, 'weatherCity') : dashboard.widgets.weatherCity,
        position: clock && data.has('widgetsPosition') ? formText(data, 'widgetsPosition') : dashboard.widgets.position
      });
      if (checked.ok) widgets = checked.value;
      else widgetErrors = checked.errors;
    }
    if (!result.ok || Object.keys(widgetErrors).length > 0) {
      return fail(400, { values, errors: { ...(result.ok ? {} : result.errors), ...widgetErrors } });
    }
    if (!dashboard || !widgets) return fail(404, { values, errors: { form: missingDashboard } });

    let appearance = result.value;
    database.exec('BEGIN IMMEDIATE');
    try {
      if (keepTheme) appearance = { ...appearance, theme: getAppTheme(database) };
      const found =
        updateDashboardAppearance(database, dashboardId, appearance) &&
        updateDashboardWidgets(database, dashboardId, widgets);
      database.exec(found ? 'COMMIT' : 'ROLLBACK');
      if (!found) return fail(404, { values, errors: { form: missingDashboard } });
    } catch (cause) {
      database.exec('ROLLBACK');
      throw cause;
    }
    return { appearance, widgets };
  },

  createDashboard: async ({ request, locals }) => {
    if (!locals.admin) return fail(401, { errors: { form: 'Entre como admin para criar painéis.' } });

    const values = { name: formText(await request.formData(), 'name') };
    const name = validateDashboardName(values.name);
    if (!name.ok) return fail(400, { values, errors: { name: name.error } });
    return { created: createDashboard(getDatabase(), name.value).id };
  },

  deleteDashboard: async ({ locals, params }) => {
    if (!locals.admin) return fail(401, { errors: { form: 'Entre como admin para remover painéis.' } });

    const result = deleteDashboard(getDatabase(), routeDashboardId(params));
    if (result === 'last') return fail(400, { errors: { form: 'O último painel não pode ser removido.' } });
    // Já removido (por exemplo, em outra aba): o estado pedido já vale.
    return { removed: true };
  }
};

const conflict = 'Este serviço foi alterado em outra aba ou dispositivo. Suas mudanças não foram salvas.';
const missingVersion = 'Esta página está desatualizada. Recarregue-a e edite o serviço de novo.';
const notFound = 'Este serviço não existe mais. Ele pode ter sido removido em outra aba.';
