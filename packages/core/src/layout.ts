import type { DatabaseSync } from 'node:sqlite';

/** Quantidades de colunas que o admin pode escolher para a grade. */
export const GRID_COLUMN_OPTIONS = [1, 2, 3, 4] as const;

/** Densidades da grade: cartões com mais ou menos espaço interno. */
export const DENSITIES = ['comfortable', 'compact'] as const;

export type Density = (typeof DENSITIES)[number];

/** Layout da grade de um painel. */
export interface DashboardLayout {
  /** Colunas em telas largas; em telas estreitas a grade usa menos. */
  columns: number;
  density: Density;
}

export const DEFAULT_LAYOUT: DashboardLayout = { columns: 3, density: 'comfortable' };

export type LayoutField = 'columns' | 'density';
export type LayoutErrors = Partial<Record<LayoutField, string>>;

export type LayoutValidation = { ok: true; value: DashboardLayout } | { ok: false; errors: LayoutErrors };

/** Valida os campos do formulário Editar painel (texto, como vêm do formulário, ou já convertidos). */
export function validateLayoutInput(raw: { columns?: unknown; density?: unknown }): LayoutValidation {
  const errors: LayoutErrors = {};
  const columns = typeof raw.columns === 'string' && /^\d+$/.test(raw.columns) ? Number(raw.columns) : raw.columns;
  if (typeof columns !== 'number' || !(GRID_COLUMN_OPTIONS as readonly number[]).includes(columns)) {
    errors.columns = `Escolha de ${GRID_COLUMN_OPTIONS[0]} a ${GRID_COLUMN_OPTIONS.at(-1)} colunas.`;
  }
  if (typeof raw.density !== 'string' || !(DENSITIES as readonly string[]).includes(raw.density)) {
    errors.density = 'Escolha a densidade Confortável ou Compacta.';
  }
  if (errors.columns || errors.density) return { ok: false, errors };
  return { ok: true, value: { columns: columns as number, density: raw.density as Density } };
}

/** Layout salvo de um painel, ou `undefined` se o painel não existir. */
export function getDashboardLayout(database: DatabaseSync, dashboardId: number): DashboardLayout | undefined {
  const row = database.prepare('SELECT grid_columns, density FROM dashboards WHERE id = ?').get(dashboardId) as
    | { grid_columns: number; density: Density }
    | undefined;
  return row && { columns: row.grid_columns, density: row.density };
}

/**
 * Salva o layout da grade de um painel. Devolve `false` se o painel não existir.
 * Lança um erro se o layout for inválido.
 */
export function updateDashboardLayout(database: DatabaseSync, dashboardId: number, layout: DashboardLayout) {
  const result = validateLayoutInput(layout);
  if (!result.ok) throw new Error(Object.values(result.errors).join(' '));
  const { changes } = database
    .prepare('UPDATE dashboards SET grid_columns = ?, density = ? WHERE id = ?')
    .run(result.value.columns, result.value.density, dashboardId);
  return changes > 0;
}
