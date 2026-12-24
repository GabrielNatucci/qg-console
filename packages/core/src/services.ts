import type { DatabaseSync } from 'node:sqlite';
import { isServiceIcon, type ServiceIcon } from './icons.js';

/** Tamanho máximo do nome de um serviço, em caracteres. */
export const MAX_SERVICE_NAME_LENGTH = 60;

/** Tamanho máximo da URL de um serviço, em caracteres. */
export const MAX_SERVICE_URL_LENGTH = 2048;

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
  /** Aumenta a cada edição do admin (checagens não contam); detecta edições desatualizadas. */
  version: number;
  /** Resultado da última checagem; `null` enquanto não houver checagem. */
  online: boolean | null;
  latencyMs: number | null;
  /** Horário da última checagem, em milissegundos desde a época Unix. */
  checkedAt: number | null;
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
  /** Ícone do catálogo (`null` = padrão). No cadastro, o padrão é `null`; na edição, mantém o atual. */
  icon?: ServiceIcon | null;
}

export type ServiceField = 'name' | 'url' | 'icon';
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

/** Edição recusada: o serviço mudou depois da versão em que ela se baseou. */
export class ServiceConflictError extends Error {
  /** `current` é o serviço como está gravado agora. */
  constructor(readonly current: Service) {
    super('O serviço foi alterado por outra edição.');
    this.name = 'ServiceConflictError';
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
  icon?: unknown;
}): ServiceValidation {
  const name = validateName(raw.name);
  const url = validateUrl(raw.url);
  // Ausentes (`undefined`): padrão no cadastro, valor atual na edição.
  const icon = raw.icon === undefined ? undefined : validateIcon(raw.icon);
  const errors: ServiceErrors = {};
  if (typeof name !== 'string') errors.name = name.error;
  if (typeof url !== 'string') errors.url = url.error;
  if (icon !== null && typeof icon === 'object') errors.icon = icon.error;
  if (typeof name !== 'string' || typeof url !== 'string' || errors.icon) {
    return { ok: false, errors };
  }
  const value: ServiceInput = { name, url };
  if (typeof raw.monitoring === 'boolean') value.monitoring = raw.monitoring;
  if (typeof raw.ignoreTlsErrors === 'boolean') value.ignoreTlsErrors = raw.ignoreTlsErrors;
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
  version: number;
  online: number | null;
  latency_ms: number | null;
  checked_at: number | null;
  icon: string | null;
}

const SERVICE_COLUMNS =
  'id, dashboard_id, position, name, url, monitoring, ignore_tls_errors, check_generation, version, online, latency_ms, checked_at, icon';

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
    version: row.version,
    online: row.online === null ? null : row.online === 1,
    latencyMs: row.latency_ms,
    checkedAt: row.checked_at,
    // Uma chave que saiu do catálogo volta ao ícone padrão.
    icon: isServiceIcon(row.icon) ? row.icon : null
  };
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

/**
 * Cadastra um serviço no fim da grade do painel. Lança `ServiceValidationError`
 * se os campos forem inválidos.
 */
export function createService(database: DatabaseSync, dashboardId: number, input: ServiceInput): Service {
  const { name, url, monitoring = true, ignoreTlsErrors = false, icon = null } = assertValid(input);
  const row = database
    .prepare(
      `INSERT INTO services (dashboard_id, position, name, url, monitoring, ignore_tls_errors, icon)
       SELECT ?, coalesce(max(position) + 1, 0), ?, ?, ?, ?, ? FROM services WHERE dashboard_id = ?
       RETURNING ${SERVICE_COLUMNS}`
    )
    .get(dashboardId, name, url, Number(monitoring), Number(ignoreTlsErrors), icon, dashboardId) as unknown as ServiceRow;
  return toService(row);
}

// No UPDATE, as expressões leem os valores antigos da linha.
const CHECK_INVALIDATED =
  '(url IS NOT :url OR monitoring IS NOT coalesce(:monitoring, monitoring) OR ignore_tls_errors IS NOT coalesce(:tls, ignore_tls_errors))';

/**
 * Altera um serviço. Devolve o serviço atualizado ou `undefined` se ele não
 * existir. Lança `ServiceValidationError` se os campos forem inválidos.
 *
 * `version` é a versão em que a edição se baseou. Se o serviço já estiver em
 * outra, nada é gravado e a função lança `ServiceConflictError`.
 *
 * Mudar a URL, o monitoramento ou a opção de TLS apaga o último resultado e
 * avança a geração, para que respostas de checagens ainda em voo sejam descartadas.
 */
export function updateService(
  database: DatabaseSync,
  id: number,
  version: number,
  input: ServiceInput
): Service | undefined {
  const { name, url, monitoring, ignoreTlsErrors, icon } = assertValid(input);
  const row = database
    .prepare(
      `UPDATE services SET
         name = :name,
         url = :url,
         monitoring = coalesce(:monitoring, monitoring),
         ignore_tls_errors = coalesce(:tls, ignore_tls_errors),
         icon = iif(:setIcon, :icon, icon),
         version = version + 1,
         check_generation = check_generation + ${CHECK_INVALIDATED},
         online = iif(${CHECK_INVALIDATED}, NULL, online),
         latency_ms = iif(${CHECK_INVALIDATED}, NULL, latency_ms),
         checked_at = iif(${CHECK_INVALIDATED}, NULL, checked_at)
       WHERE id = :id AND version = :version
       RETURNING ${SERVICE_COLUMNS}`
    )
    .get({
      id,
      version,
      name,
      url,
      monitoring: monitoring === undefined ? null : Number(monitoring),
      tls: ignoreTlsErrors === undefined ? null : Number(ignoreTlsErrors),
      setIcon: Number(icon !== undefined),
      icon: icon ?? null
    }) as ServiceRow | undefined;
  if (row) return toService(row);
  const current = getService(database, id);
  if (current) throw new ServiceConflictError(current);
  return undefined;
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
