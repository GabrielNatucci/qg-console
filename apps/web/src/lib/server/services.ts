import {
  displayHost,
  getAvailability,
  getDashboard,
  getDatabase,
  getDefaultDashboard,
  getWorkerStatus,
  listDashboards,
  listServices,
  serviceStatus,
  staleAfterMs,
  type Service
} from '@qg/core';
import { error } from '@sveltejs/kit';
import type { CurrentService, ServiceView } from '$lib/service-view';

/**
 * Prepara o serviço para o cartão. `staleAfter` é a idade, em milissegundos, a
 * partir da qual o último resultado aparece como Desatualizado.
 */
export function toServiceView(service: Service, now: number, staleAfter: number): ServiceView {
  const status = serviceStatus(service, now, staleAfter);
  return {
    id: service.id,
    name: service.name,
    url: service.url,
    host: displayHost(service.url),
    status,
    // Só resultados recentes mostram latência (offline com resposta 5xx também tem).
    latencyMs: status === 'online' || status === 'offline' ? service.latencyMs : null,
    checkedAt: service.checkedAt,
    monitoring: service.monitoring,
    ignoreTlsErrors: service.ignoreTlsErrors,
    version: service.version,
    icon: service.icon
  };
}

/** Prepara o serviço gravado para o aviso de conflito do formulário. */
export function toCurrentService(service: Service): CurrentService {
  return {
    name: service.name,
    url: service.url,
    monitoring: service.monitoring,
    ignoreTlsErrors: service.ignoreTlsErrors,
    icon: service.icon ?? '',
    version: service.version
  };
}

/** Lê um campo de texto do formulário; ausente ou arquivo vira texto vazio. */
export function formText(data: FormData, field: string) {
  const value = data.get(field);
  return typeof value === 'string' ? value : '';
}

/** Lê um campo com um inteiro a partir de `min` (por exemplo, o `id`), ou `undefined`. */
export function formInteger(data: FormData, field: string, min: 0 | 1 = 1) {
  const raw = formText(data, field);
  if (!/^(0|[1-9]\d{0,15})$/.test(raw)) return undefined;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= min ? value : undefined;
}

/**
 * Lê os campos do formulário de serviço. As opções são checkboxes, que não vão
 * no envio quando desmarcadas: o campo oculto `options` indica que o formulário
 * as tinha, e aí ausente vale `false`. Sem ele, as opções ficam de fora (padrão
 * no cadastro, valor atual na edição). O ícone ausente também fica de
 * fora; vazio vale o ícone padrão.
 */
export function serviceFormValues(data: FormData) {
  const values: {
    name: string;
    url: string;
    monitoring?: boolean;
    ignoreTlsErrors?: boolean;
    icon?: string;
  } = {
    name: formText(data, 'name'),
    url: formText(data, 'url')
  };
  if (data.has('options')) {
    values.monitoring = data.get('monitoring') === 'on';
    values.ignoreTlsErrors = data.get('ignoreTlsErrors') === 'on';
  }
  if (data.has('icon')) values.icon = formText(data, 'icon');
  return values;
}

/** Caminho de um painel, que pode ser favoritado. */
export const dashboardPath = (id: number) => `/painel/${id}`;

/** Painel aberto em `/`: o primeiro do seletor. */
export function defaultDashboardId() {
  const dashboard = getDefaultDashboard(getDatabase());
  if (!dashboard) error(500, 'Nenhum painel cadastrado.');
  return dashboard.id;
}

/** Lê o id do painel de um parâmetro de rota ou de busca; inválido vira `undefined`. */
export function parseDashboardId(raw: string | null | undefined) {
  if (!raw || !/^[1-9]\d{0,15}$/.test(raw)) return undefined;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : undefined;
}

/**
 * Um painel, a lista de painéis do seletor, os serviços prontos para a grade
 * (com o status calculado agora) e a disponibilidade das últimas 24 horas.
 * Responde 404 se o painel não existir.
 */
export function loadDashboard(dashboardId: number, now = Date.now()) {
  const database = getDatabase();
  const dashboard = getDashboard(database, dashboardId);
  if (!dashboard) error(404, 'Painel não encontrado.');
  const staleAfter = staleAfterMs(getWorkerStatus(database));
  return {
    dashboard,
    dashboards: listDashboards(database),
    services: listServices(database, dashboard.id).map((service) => toServiceView(service, now, staleAfter)),
    availability: getAvailability(database, dashboard.id, now)
  };
}
