import { json } from '@sveltejs/kit';
import { loadDashboard } from '$lib/server/services';
import type { RequestHandler } from './$types';

/** Serviços do painel com o status atual e a disponibilidade em 24 h, para o polling da grade. */
export const GET: RequestHandler = () => {
  const { services, availability } = loadDashboard();
  return json({ services, availability }, { headers: { 'cache-control': 'no-store' } });
};
