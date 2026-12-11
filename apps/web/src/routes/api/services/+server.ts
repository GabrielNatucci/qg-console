import { json } from '@sveltejs/kit';
import { defaultDashboardId, loadDashboard, parseDashboardId } from '$lib/server/services';
import type { RequestHandler } from './$types';

/**
 * Serviços de um painel (`?dashboard=<id>`, ou o primeiro) com o status atual e a
 * disponibilidade em 24 h, para o polling da grade.
 */
export const GET: RequestHandler = ({ url }) => {
  const param = url.searchParams.get('dashboard');
  const id = param === null ? defaultDashboardId() : parseDashboardId(param);
  if (id === undefined) return json({ message: 'Painel inválido.' }, { status: 400 });
  const { services, availability } = loadDashboard(id);
  return json({ services, availability }, { headers: { 'cache-control': 'no-store' } });
};
