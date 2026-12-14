import { json } from '@sveltejs/kit';
import { defaultDashboardId, loadDashboard, parseDashboardId } from '$lib/server/services';
import type { RequestHandler } from './$types';

/**
 * Serviços de um painel (`?dashboard=<id>`, ou o primeiro) com o status atual, a
 * disponibilidade em 24 h, o próprio painel (nome e layout), a lista de painéis
 * do seletor e os recursos do servidor, para o polling.
 */
export const GET: RequestHandler = ({ url }) => {
  const param = url.searchParams.get('dashboard');
  const id = param === null ? defaultDashboardId() : parseDashboardId(param);
  if (id === undefined) return json({ message: 'Painel inválido.' }, { status: 400 });
  const { services, availability, dashboards, dashboard, resources } = loadDashboard(id);
  return json({ services, availability, dashboards, dashboard, resources }, { headers: { 'cache-control': 'no-store' } });
};
