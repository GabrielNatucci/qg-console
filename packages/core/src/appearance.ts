import type { DatabaseSync } from 'node:sqlite';

/** Temas da interface, na ordem do modal Configurações. */
export const THEMES = ['estacao', 'obsidiana', 'mare', 'ambar'] as const;

/** Formatos dos cartões da grade. */
export const CARD_SHAPES = ['rectangular', 'square'] as const;

export type Theme = (typeof THEMES)[number];
export type CardShape = (typeof CARD_SHAPES)[number];

/**
 * Aparência de um painel. O tema é da aplicação toda (o mesmo em todos os
 * painéis); o formato dos cartões é de cada painel.
 */
export interface DashboardAppearance {
  theme: Theme;
  cardShape: CardShape;
}

export const DEFAULT_APPEARANCE: DashboardAppearance = { theme: 'estacao', cardShape: 'rectangular' };

export type AppearanceField = 'theme' | 'cardShape';
export type AppearanceErrors = Partial<Record<AppearanceField, string>>;
export type AppearanceValidation =
  | { ok: true; value: DashboardAppearance }
  | { ok: false; errors: AppearanceErrors };

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

export function isCardShape(value: unknown): value is CardShape {
  return typeof value === 'string' && (CARD_SHAPES as readonly string[]).includes(value);
}

/** Valida os campos do modal Configurações. */
export function validateAppearanceInput(raw: { theme?: unknown; cardShape?: unknown }): AppearanceValidation {
  const errors: AppearanceErrors = {};
  if (!isTheme(raw.theme)) errors.theme = 'Escolha um dos temas.';
  if (!isCardShape(raw.cardShape)) errors.cardShape = 'Escolha cartões retangulares ou quadrados.';
  if (errors.theme || errors.cardShape) return { ok: false, errors };
  return { ok: true, value: { theme: raw.theme as Theme, cardShape: raw.cardShape as CardShape } };
}

/** Tema da aplicação, usado em todos os painéis, no login e nas páginas de erro. */
export function getAppTheme(database: DatabaseSync): Theme {
  const row = database.prepare('SELECT theme FROM app_settings WHERE id = 1').get() as { theme: string } | undefined;
  return isTheme(row?.theme) ? row.theme : DEFAULT_APPEARANCE.theme;
}

/** Salva o tema da aplicação. Lança um erro se o tema for inválido. */
export function updateAppTheme(database: DatabaseSync, theme: Theme) {
  if (!isTheme(theme)) throw new Error('Escolha um dos temas.');
  database
    .prepare('INSERT INTO app_settings (id, theme) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET theme = excluded.theme')
    .run(theme);
}

/**
 * Salva o formato dos cartões do painel e o tema da aplicação (que vale para
 * todos os painéis). Devolve `false`, sem alterar nada, se o painel não existir.
 * Lança um erro se os valores forem inválidos.
 */
export function updateDashboardAppearance(database: DatabaseSync, dashboardId: number, appearance: DashboardAppearance) {
  const result = validateAppearanceInput(appearance);
  if (!result.ok) throw new Error(Object.values(result.errors).join(' '));
  const { changes } = database
    .prepare('UPDATE dashboards SET card_shape = ? WHERE id = ?')
    .run(result.value.cardShape, dashboardId);
  if (changes === 0) return false;
  updateAppTheme(database, result.value.theme);
  return true;
}
