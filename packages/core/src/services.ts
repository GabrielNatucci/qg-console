import type { DatabaseSync } from 'node:sqlite';
import { isServiceIcon, type ServiceIcon } from './icons.js';
import type { DashboardLayout, Density } from './layout.js';

/** Tamanho máximo do nome de um serviço, em caracteres. */
export const MAX_SERVICE_NAME_LENGTH = 60;

/** Tamanho máximo da URL de um serviço, em caracteres. */
export const MAX_SERVICE_URL_LENGTH = 2048;

/** Tamanho máximo do nome de um grupo, em caracteres. */
export const MAX_GROUP_NAME_LENGTH = 40;

// Rótulos das opções fixas do filtro e do campo Grupo ("Sem grupo", "Todos os
// grupos", "＋ Novo grupo…"): um grupo com esse nome ficaria igual à opção na lista.
const RESERVED_GROUP_NAMES = ['sem grupo', 'todos os grupos', 'novo grupo'];

function isReservedGroupName(group: string) {
  const key = group
    .toLocaleLowerCase('pt-BR')
    .replace(/^[+＋]\s*/, '')
    .replace(/(…|\.{3})$/, '')
    .trim();
  return RESERVED_GROUP_NAMES.includes(key);
}

export interface Dashboard {
  id: number;
  name: string;
  /** Colunas e densidade da grade. */
  layout: DashboardLayout;
}

export interface Service {
  id: number;
  dashboardId: number;
  /** Posição na grade do painel, a partir de 0. */
  position: number;
  name: string;
  url: string;
  /** O worker verifica a disponibilidade deste serviço. */
  monitoring: boolean;
  /** As checagens aceitam certificados TLS inválidos (por exemplo, autoassinados). */
  ignoreTlsErrors: boolean;
  /** Muda quando URL, monitoramento ou TLS mudam; invalida checagens em andamento. */
  checkGeneration: number;
  /** Resultado da última checagem; `null` enquanto não houver checagem. */
  online: boolean | null;
  latencyMs: number | null;
  /** Horário da última checagem, em milissegundos desde a época Unix. */
  checkedAt: number | null;
  /** Grupo do serviço no painel; `null` sem grupo. */
  group: string | null;
  /** Ícone do catálogo; `null` usa o ícone padrão. */
  icon: ServiceIcon | null;
}

/** Campos que o admin preenche no formulário de serviço. */
export interface ServiceInput {
  name: string;
  url: string;
  /** Verificar disponibilidade. No cadastro, o padrão é `true`; na edição, mantém o atual. */
  monitoring?: boolean;
  /** Ignorar erros de certificado. No cadastro, o padrão é `false`; na edição, mantém o atual. */
  ignoreTlsErrors?: boolean;
  /** Grupo (`null` = sem grupo). No cadastro, o padrão é sem grupo; na edição, mantém o atual. */
  group?: string | null;
  /** Ícone do catálogo (`null` = padrão). No cadastro, o padrão é `null`; na edição, mantém o atual. */
  icon?: ServiceIcon | null;
}

export type ServiceField = 'name' | 'url' | 'group' | 'icon';
export type ServiceErrors = Partial<Record<ServiceField, string>>;

export type ServiceValidation =
  | { ok: true; value: ServiceInput }
  | { ok: false; errors: ServiceErrors };

/** Dados recusados pela validação, com uma mensagem por campo. */
export class ServiceValidationError extends Error {
  constructor(readonly errors: ServiceErrors) {
    super(Object.values(errors).join(' '));
    this.name = 'ServiceValidationError';
  }
}

// Quebras de linha e outros caracteres de controle.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;
const HAS_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;
// Barras a mais depois do esquema (`http:///host`), que o parser corrigiria em silêncio.
const EXTRA_SLASHES = /^[a-z][a-z\d+.-]*:\/\/[/\\]/i;

function validateName(raw: unknown): string | { error: string } {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (name === '') return { error: 'Informe o nome do serviço.' };
  if ([...name].length > MAX_SERVICE_NAME_LENGTH) {
    return { error: `O nome pode ter no máximo ${MAX_SERVICE_NAME_LENGTH} caracteres.` };
  }
  if (CONTROL_CHARACTERS.test(name)) {
    return { error: 'O nome não pode ter quebras de linha nem caracteres de controle.' };
  }
  return name;
}

function validateUrl(raw: unknown): string | { error: string } {
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (url === '') return { error: 'Informe a URL do serviço.' };
  if (url.length > MAX_SERVICE_URL_LENGTH) {
    return { error: `A URL pode ter no máximo ${MAX_SERVICE_URL_LENGTH} caracteres.` };
  }
  if (!HAS_SCHEME.test(url)) {
    return { error: 'Comece a URL com http:// ou https://, por exemplo http://192.168.1.50:8096.' };
  }
  if (CONTROL_CHARACTERS.test(url)) {
    return { error: 'A URL não pode ter tabulações, quebras de linha nem caracteres de controle.' };
  }
  if (url.includes('\\')) {
    return { error: 'URL inválida: use / em vez de \\ no endereço.' };
  }
  if (EXTRA_SLASHES.test(url)) {
    return { error: 'URL inválida: há barras a mais depois de http:// ou https://.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { error: 'URL inválida. Confira o endereço, por exemplo http://192.168.1.50:8096.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: 'Use uma URL http:// ou https://.' };
  }
  if (parsed.hostname === '') {
    return { error: 'Informe o endereço do serviço depois de http:// ou https://.' };
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return { error: 'Não coloque usuário e senha na URL.' };
  }
  if (parsed.href.length > MAX_SERVICE_URL_LENGTH) {
    return { error: `A URL pode ter no máximo ${MAX_SERVICE_URL_LENGTH} caracteres.` };
  }
  return parsed.href;
}

function validateGroup(raw: unknown): string | null | { error: string } {
  if (raw === null) return null;
  if (typeof raw !== 'string') return { error: 'Grupo inválido.' };
  const group = raw.trim().replace(/\s+/g, ' ');
  if (group === '') return null;
  if ([...group].length > MAX_GROUP_NAME_LENGTH) {
    return { error: `O nome do grupo pode ter no máximo ${MAX_GROUP_NAME_LENGTH} caracteres.` };
  }
  if (CONTROL_CHARACTERS.test(group)) {
    return { error: 'O nome do grupo não pode ter caracteres de controle.' };
  }
  if (isReservedGroupName(group)) {
    return { error: `"${group}" é o nome de uma opção do filtro. Escolha outro nome para o grupo.` };
  }
  return group;
}

function validateIcon(raw: unknown): ServiceIcon | null | { error: string } {
  if (raw === null || raw === '') return null;
  if (isServiceIcon(raw)) return raw;
  return { error: 'Escolha um ícone do catálogo.' };
}

/**
 * Valida e normaliza os campos do formulário. O nome perde os espaços das pontas
 * e a URL é normalizada (por exemplo, `HTTP://Jellyfin.lan` vira `http://jellyfin.lan/`).
 */
export function validateServiceInput(raw: {
  name?: unknown;
  url?: unknown;
  monitoring?: unknown;
  ignoreTlsErrors?: unknown;
  group?: unknown;
  icon?: unknown;
}): ServiceValidation {
  const name = validateName(raw.name);
  const url = validateUrl(raw.url);
  // Ausentes (`undefined`): padrão no cadastro, valor atual na edição.
  const group = raw.group === undefined ? undefined : validateGroup(raw.group);
  const icon = raw.icon === undefined ? undefined : validateIcon(raw.icon);
  const errors: ServiceErrors = {};
  if (typeof name !== 'string') errors.name = name.error;
  if (typeof url !== 'string') errors.url = url.error;
  if (group !== null && typeof group === 'object') errors.group = group.error;
  if (icon !== null && typeof icon === 'object') errors.icon = icon.error;
  if (typeof name !== 'string' || typeof url !== 'string' || errors.group || errors.icon) {
    return { ok: false, errors };
  }
  const value: ServiceInput = { name, url };
  if (typeof raw.monitoring === 'boolean') value.monitoring = raw.monitoring;
  if (typeof raw.ignoreTlsErrors === 'boolean') value.ignoreTlsErrors = raw.ignoreTlsErrors;
  if (group !== undefined) value.group = group as string | null;
  if (icon !== undefined) value.icon = icon as ServiceIcon | null;
  return { ok: true, value };
}

function assertValid(input: ServiceInput) {
  const result = validateServiceInput(input);
  if (!result.ok) throw new ServiceValidationError(result.errors);
  return result.value;
}

interface ServiceRow {
  id: number;
  dashboard_id: number;
  position: number;
  name: string;
  url: string;
  monitoring: number;
  ignore_tls_errors: number;
  check_generation: number;
  online: number | null;
  latency_ms: number | null;
  checked_at: number | null;
  group_name: string | null;
  icon: string | null;
}

const SERVICE_COLUMNS =
  'id, dashboard_id, position, name, url, monitoring, ignore_tls_errors, check_generation, online, latency_ms, checked_at, group_name, icon';

function toService(row: ServiceRow): Service {
  return {
    id: row.id,
    dashboardId: row.dashboard_id,
    position: row.position,
    name: row.name,
    url: row.url,
    monitoring: row.monitoring === 1,
    ignoreTlsErrors: row.ignore_tls_errors === 1,
    checkGeneration: row.check_generation,
    online: row.online === null ? null : row.online === 1,
    latencyMs: row.latency_ms,
    checkedAt: row.checked_at,
    group: row.group_name,
    // Uma chave que saiu do catálogo volta ao ícone padrão.
    icon: isServiceIcon(row.icon) ? row.icon : null
  };
}

/** Painel aberto por padrão: o primeiro na ordem dos painéis. */
export function getDefaultDashboard(database: DatabaseSync): Dashboard | undefined {
  const row = database
    .prepare('SELECT id, name, grid_columns, density FROM dashboards ORDER BY position, id LIMIT 1')
    .get() as { id: number; name: string; grid_columns: number; density: Density } | undefined;
  return row && { id: row.id, name: row.name, layout: { columns: row.grid_columns, density: row.density } };
}

/** Serviços de um painel, na ordem da grade. */
export function listServices(database: DatabaseSync, dashboardId: number): Service[] {
  const rows = database
    .prepare(`SELECT ${SERVICE_COLUMNS} FROM services WHERE dashboard_id = ? ORDER BY position, id`)
    .all(dashboardId) as unknown as ServiceRow[];
  return rows.map(toService);
}

export function getService(database: DatabaseSync, id: number): Service | undefined {
  const row = database.prepare(`SELECT ${SERVICE_COLUMNS} FROM services WHERE id = ?`).get(id) as
    | ServiceRow
    | undefined;
  return row && toService(row);
}

/** Grupos usados pelos serviços de um painel, em ordem alfabética. */
export function listGroups(database: DatabaseSync, dashboardId: number): string[] {
  const rows = database
    .prepare('SELECT DISTINCT group_name FROM services WHERE dashboard_id = ? AND group_name IS NOT NULL')
    .all(dashboardId) as { group_name: string }[];
  return rows.map((row) => row.group_name).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/**
 * Grafia do grupo já usada no painel quando o nome difere só em maiúsculas e
 * minúsculas (por exemplo, "mídia" vira "Mídia"), para não duplicar o grupo.
 */
function canonicalGroup(database: DatabaseSync, dashboardId: number, group: string, exceptId?: number) {
  const key = group.toLocaleLowerCase('pt-BR');
  const rows = database
    .prepare(
      'SELECT group_name FROM services WHERE dashboard_id = ? AND group_name IS NOT NULL AND id IS NOT ? ORDER BY position, id'
    )
    .all(dashboardId, exceptId ?? null) as { group_name: string }[];
  return rows.find((row) => row.group_name.toLocaleLowerCase('pt-BR') === key)?.group_name ?? group;
}

/**
 * Cadastra um serviço no fim da grade do painel. Lança `ServiceValidationError`
 * se os campos forem inválidos.
 */
export function createService(database: DatabaseSync, dashboardId: number, input: ServiceInput): Service {
  const { name, url, monitoring = true, ignoreTlsErrors = false, group = null, icon = null } = assertValid(input);
  const groupName = group === null ? null : canonicalGroup(database, dashboardId, group);
  const row = database
    .prepare(
      `INSERT INTO services (dashboard_id, position, name, url, monitoring, ignore_tls_errors, group_name, icon)
       SELECT ?, coalesce(max(position) + 1, 0), ?, ?, ?, ?, ?, ? FROM services WHERE dashboard_id = ?
       RETURNING ${SERVICE_COLUMNS}`
    )
    .get(
      dashboardId,
      name,
      url,
      Number(monitoring),
      Number(ignoreTlsErrors),
      groupName,
      icon,
      dashboardId
    ) as unknown as ServiceRow;
  return toService(row);
}

// No UPDATE, as expressões leem os valores antigos da linha.
const CHECK_INVALIDATED =
  '(url IS NOT :url OR monitoring IS NOT coalesce(:monitoring, monitoring) OR ignore_tls_errors IS NOT coalesce(:tls, ignore_tls_errors))';

/**
 * Altera um serviço. Devolve o serviço atualizado ou `undefined` se ele não
 * existir. Lança `ServiceValidationError` se os campos forem inválidos.
 *
 * Mudar a URL, o monitoramento ou a opção de TLS apaga o último resultado e
 * avança a geração, para que respostas de checagens ainda em voo sejam descartadas.
 */
export function updateService(database: DatabaseSync, id: number, input: ServiceInput): Service | undefined {
  const { name, url, monitoring, ignoreTlsErrors, group, icon } = assertValid(input);
  let groupName = group;
  if (typeof group === 'string') {
    const current = database.prepare('SELECT dashboard_id FROM services WHERE id = ?').get(id) as
      | { dashboard_id: number }
      | undefined;
    if (!current) return undefined;
    groupName = canonicalGroup(database, current.dashboard_id, group, id);
  }
  const row = database
    .prepare(
      `UPDATE services SET
         name = :name,
         url = :url,
         monitoring = coalesce(:monitoring, monitoring),
         ignore_tls_errors = coalesce(:tls, ignore_tls_errors),
         group_name = iif(:setGroup, :group, group_name),
         icon = iif(:setIcon, :icon, icon),
         check_generation = check_generation + ${CHECK_INVALIDATED},
         online = iif(${CHECK_INVALIDATED}, NULL, online),
         latency_ms = iif(${CHECK_INVALIDATED}, NULL, latency_ms),
         checked_at = iif(${CHECK_INVALIDATED}, NULL, checked_at)
       WHERE id = :id
       RETURNING ${SERVICE_COLUMNS}`
    )
    .get({
      id,
      name,
      url,
      monitoring: monitoring === undefined ? null : Number(monitoring),
      tls: ignoreTlsErrors === undefined ? null : Number(ignoreTlsErrors),
      setGroup: Number(groupName !== undefined),
      group: groupName ?? null,
      setIcon: Number(icon !== undefined),
      icon: icon ?? null
    }) as ServiceRow | undefined;
  return row && toService(row);
}

/** Remove um serviço. Devolve `false` se ele já não existia. */
export function deleteService(database: DatabaseSync, id: number) {
  return database.prepare('DELETE FROM services WHERE id = ?').run(id).changes > 0;
}

/** Endereço curto exibido no cartão: host e caminho, sem esquema nem barra final. */
export function displayHost(url: string) {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/$/, '');
    return `${parsed.host}${path}`;
  } catch {
    return url;
  }
}
