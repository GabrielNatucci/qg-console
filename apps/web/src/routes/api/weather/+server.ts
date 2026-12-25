import { getDashboard, getDatabase } from '@qg/core';
import { json } from '@sveltejs/kit';
import { parseDashboardId } from '$lib/server/services';
import { weather } from '$lib/server/weather';
import type { RequestHandler } from './$types';

/**
 * Previsão do tempo da cidade configurada no painel (`?dashboard=<id>`). Responde
 * 200 mesmo se o Open-Meteo falhar, com `{ state: 'error' }`, para o widget
 * mostrar um aviso discreto.
 */
export const GET: RequestHandler = async ({ url }) => {
  const id = parseDashboardId(url.searchParams.get('dashboard'));
  if (id === undefined) return json({ message: 'Painel inválido.' }, { status: 400 });
  const dashboard = getDashboard(getDatabase(), id);
  if (!dashboard) return json({ message: 'Painel não encontrado.' }, { status: 404 });
  const result = await weather.get(dashboard.widgets.weatherCity);
  return json(result, { headers: { 'cache-control': 'no-store' } });
};
