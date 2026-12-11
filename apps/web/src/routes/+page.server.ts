import { redirect } from '@sveltejs/kit';
import { dashboardPath, defaultDashboardId } from '$lib/server/services';
import type { PageServerLoad } from './$types';

/** `/` abre o primeiro painel, na rota dele. */
export const load: PageServerLoad = () => {
  redirect(307, dashboardPath(defaultDashboardId()));
};
