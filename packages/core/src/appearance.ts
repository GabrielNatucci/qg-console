import type { DatabaseSync } from 'node:sqlite';

/** Temas da interface, na ordem do modal Configurações. */
export const THEMES = ['estacao', 'obsidiana', 'mare', 'ambar'] as const;

/** Formatos dos cartões da grade. */
export const CARD_SHAPES = ['rectangular', 'square'] as const;

export type Theme = (typeof THEMES)[number];
export type CardShape = (typeof CARD_SHAPES)[number];

/** Aparência de um painel. */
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

/**
 * Salva a aparência de um painel. Devolve `false` se o painel não existir.
 * Lança um erro se os valores forem inválidos.
 */
export function updateDashboardAppearance(database: DatabaseSync, dashboardId: number, appearance: DashboardAppearance) {
  const result = validateAppearanceInput(appearance);
  if (!result.ok) throw new Error(Object.values(result.errors).join(' '));
  const { changes } = database
    .prepare('UPDATE dashboards SET theme = ?, card_shape = ? WHERE id = ?')
    .run(result.value.theme, result.value.cardShape, dashboardId);
  return changes > 0;
}
