import { json } from '@sveltejs/kit';
import { loadDashboard } from '$lib/server/services';
import type { RequestHandler } from './$types';

/** Serviços do painel com o status atual, para o polling da grade. */
export const GET: RequestHandler = () =>
  json({ services: loadDashboard().services }, { headers: { 'cache-control': 'no-store' } });
