import type { DatabaseSync } from 'node:sqlite';

/** Conteúdos da faixa de widgets acima da grade. */
export const WIDGET_CONTENTS = ['health', 'clock-weather'] as const;

export type WidgetContent = (typeof WIDGET_CONTENTS)[number];

/** Onde o bloco de widgets aparece: acima da grade, à esquerda ou à direita dela. */
export const WIDGET_POSITIONS = ['top', 'left', 'right'] as const;

export type WidgetPosition = (typeof WIDGET_POSITIONS)[number];

/** Tamanho máximo do nome da cidade do clima, em caracteres. */
export const MAX_WEATHER_CITY_LENGTH = 80;

/** Widgets de um painel. */
export interface DashboardWidgets {
  content: WidgetContent;
  /** Fuso IANA do relógio, por exemplo `America/Sao_Paulo`. */
  timeZone: string;
  /** Cidade da previsão do tempo, como o admin digitou. */
  weatherCity: string;
  /** Posição do bloco Relógio e clima (Saúde da rede fica sempre no topo). */
  position: WidgetPosition;
}

export const DEFAULT_WIDGETS: DashboardWidgets = {
  content: 'health',
  timeZone: 'America/Sao_Paulo',
  weatherCity: 'São Paulo',
  position: 'top'
};

export type WidgetsField = 'content' | 'timeZone' | 'weatherCity' | 'position';
export type WidgetsErrors = Partial<Record<WidgetsField, string>>;
export type WidgetsValidation = { ok: true; value: DashboardWidgets } | { ok: false; errors: WidgetsErrors };

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;

export function isWidgetPosition(value: unknown): value is WidgetPosition {
  return typeof value === 'string' && (WIDGET_POSITIONS as readonly string[]).includes(value);
}

export function isWidgetContent(value: unknown): value is WidgetContent {
  return typeof value === 'string' && (WIDGET_CONTENTS as readonly string[]).includes(value);
}

/** O fuso existe no banco de fusos do Node (IANA). */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value === '' || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Valida os campos de widgets do modal Configurações. */
export function validateWidgetsInput(raw: {
  content?: unknown;
  timeZone?: unknown;
  weatherCity?: unknown;
  position?: unknown;
}): WidgetsValidation {
  const errors: WidgetsErrors = {};
  if (!isWidgetContent(raw.content)) errors.content = 'Escolha Saúde da rede ou Relógio e clima.';
  if (!isWidgetPosition(raw.position)) errors.position = 'Escolha Topo, Esquerda ou Direita.';
  if (!isTimeZone(raw.timeZone)) errors.timeZone = 'Escolha um fuso horário da lista.';
  const city = typeof raw.weatherCity === 'string' ? raw.weatherCity.trim().replace(/\s+/g, ' ') : '';
  if (city === '') errors.weatherCity = 'Informe a cidade do clima.';
  else if ([...city].length > MAX_WEATHER_CITY_LENGTH) {
    errors.weatherCity = `A cidade pode ter no máximo ${MAX_WEATHER_CITY_LENGTH} caracteres.`;
  } else if (CONTROL_CHARACTERS.test(city)) errors.weatherCity = 'A cidade não pode ter caracteres de controle.';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      content: raw.content as WidgetContent,
      timeZone: raw.timeZone as string,
      weatherCity: city,
      position: raw.position as WidgetPosition
    }
  };
}

/**
 * Salva os widgets de um painel. Devolve `false` se o painel não existir.
 * Lança um erro se os valores forem inválidos.
 */
export function updateDashboardWidgets(database: DatabaseSync, dashboardId: number, widgets: DashboardWidgets) {
  const result = validateWidgetsInput(widgets);
  if (!result.ok) throw new Error(Object.values(result.errors).join(' '));
  const { content, timeZone, weatherCity, position } = result.value;
  const { changes } = database
    .prepare('UPDATE dashboards SET widgets = ?, time_zone = ?, weather_city = ?, widgets_position = ? WHERE id = ?')
    .run(content, timeZone, weatherCity, position, dashboardId);
  return changes > 0;
}
