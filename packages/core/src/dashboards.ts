import type { DatabaseSync } from 'node:sqlite';
import { getAppTheme, type CardShape, type DashboardAppearance, type Theme } from './appearance.js';
import type { DashboardLayout, Density } from './layout.js';
import type { DashboardWidgets, WidgetContent, WidgetPosition } from './widgets.js';

export interface Dashboard {
  id: number;
  name: string;
  /** Colunas e densidade da grade. */
  layout: DashboardLayout;
  /** Tema (o da aplicação, igual em todos os painéis) e formato dos cartões. */
  appearance: DashboardAppearance;
  /** Conteúdo da faixa de widgets, fuso do relógio e cidade do clima. */
  widgets: DashboardWidgets;
}

/** Tamanho máximo do nome de um painel, em caracteres. */
export const MAX_DASHBOARD_NAME_LENGTH = 40;

/** Painel na lista do seletor. */
export interface DashboardSummary {
  id: number;
  name: string;
}

export type DashboardNameValidation = { ok: true; value: string } | { ok: false; error: string };

// Quebras de linha e outros caracteres de controle.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;

/** Valida o nome de um painel: tira os espaços das pontas e junta os repetidos. */
export function validateDashboardName(raw: unknown): DashboardNameValidation {
  const name = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (name === '') return { ok: false, error: 'Informe o nome do painel.' };
  if ([...name].length > MAX_DASHBOARD_NAME_LENGTH) {
    return { ok: false, error: `O nome pode ter no máximo ${MAX_DASHBOARD_NAME_LENGTH} caracteres.` };
  }
  if (CONTROL_CHARACTERS.test(name)) {
    return { ok: false, error: 'O nome não pode ter caracteres de controle.' };
  }
  return { ok: true, value: name };
}

function assertName(raw: string) {
  const result = validateDashboardName(raw);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

interface DashboardRow {
  id: number;
  name: string;
  grid_columns: number;
  density: Density;
  card_shape: CardShape;
  widgets: WidgetContent;
  time_zone: string;
  weather_city: string;
  widgets_position: WidgetPosition;
}

const DASHBOARD_COLUMNS =
  'id, name, grid_columns, density, card_shape, widgets, time_zone, weather_city, widgets_position';

function toDashboard(row: DashboardRow, theme: Theme): Dashboard {
  return {
    id: row.id,
    name: row.name,
    layout: { columns: row.grid_columns, density: row.density },
    appearance: { theme, cardShape: row.card_shape },
    widgets: {
      content: row.widgets,
      timeZone: row.time_zone,
      weatherCity: row.weather_city,
      position: row.widgets_position
    }
  };
}

/** Painel aberto por padrão: o primeiro na ordem dos painéis. */
export function getDefaultDashboard(database: DatabaseSync): Dashboard | undefined {
  const row = database.prepare(`SELECT ${DASHBOARD_COLUMNS} FROM dashboards ORDER BY position, id LIMIT 1`).get() as
    | DashboardRow
    | undefined;
  return row && toDashboard(row, getAppTheme(database));
}

/** Painéis na ordem do seletor (ordem de criação). */
export function listDashboards(database: DatabaseSync): DashboardSummary[] {
  return database.prepare('SELECT id, name FROM dashboards ORDER BY position, id').all() as unknown as DashboardSummary[];
}

export function getDashboard(database: DatabaseSync, id: number): Dashboard | undefined {
  const row = database.prepare(`SELECT ${DASHBOARD_COLUMNS} FROM dashboards WHERE id = ?`).get(id) as
    | DashboardRow
    | undefined;
  return row && toDashboard(row, getAppTheme(database));
}

/** Cria um painel vazio, no fim do seletor, com o layout padrão. Lança um erro se o nome for inválido. */
export function createDashboard(database: DatabaseSync, name: string): Dashboard {
  const row = database
    .prepare(
      `INSERT INTO dashboards (name, position)
       SELECT ?, coalesce(max(position) + 1, 0) FROM dashboards
       RETURNING ${DASHBOARD_COLUMNS}`
    )
    .get(assertName(name)) as unknown as DashboardRow;
  return toDashboard(row, getAppTheme(database));
}

/** Renomeia um painel. Devolve `false` se ele não existir. Lança um erro se o nome for inválido. */
export function renameDashboard(database: DatabaseSync, id: number, name: string) {
  return database.prepare('UPDATE dashboards SET name = ? WHERE id = ?').run(assertName(name), id).changes > 0;
}

export type DeleteDashboardResult = 'deleted' | 'missing' | 'last';

/**
 * Remove um painel com seus serviços (e o histórico deles). O último painel não
 * pode ser removido: devolve `'last'` sem alterar nada.
 */
export function deleteDashboard(database: DatabaseSync, id: number): DeleteDashboardResult {
  database.exec('BEGIN IMMEDIATE');
  try {
    const exists = database.prepare('SELECT 1 FROM dashboards WHERE id = ?').get(id);
    const { total } = database.prepare('SELECT count(*) AS total FROM dashboards').get() as { total: number };
    let result: DeleteDashboardResult = 'deleted';
    if (!exists) result = 'missing';
    else if (total <= 1) result = 'last';
    else database.prepare('DELETE FROM dashboards WHERE id = ?').run(id);
    database.exec('COMMIT');
    return result;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
