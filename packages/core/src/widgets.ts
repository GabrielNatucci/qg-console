import type { DatabaseSync } from 'node:sqlite';

/** Conteúdos da faixa de widgets acima da grade. */
export const WIDGET_CONTENTS = ['health', 'clock-weather'] as const;

export type WidgetContent = (typeof WIDGET_CONTENTS)[number];

/** Tamanho máximo do nome da cidade do clima, em caracteres. */
export const MAX_WEATHER_CITY_LENGTH = 80;

/** Widgets de um painel. */
export interface DashboardWidgets {
  content: WidgetContent;
  /** Fuso IANA do relógio, por exemplo `America/Sao_Paulo`. */
  timeZone: string;
  /** Cidade da previsão do tempo, como o admin digitou. */
  weatherCity: string;
}

export const DEFAULT_WIDGETS: DashboardWidgets = {
  content: 'health',
  timeZone: 'America/Sao_Paulo',
  weatherCity: 'São Paulo'
};

export type WidgetsField = 'content' | 'timeZone' | 'weatherCity';
export type WidgetsErrors = Partial<Record<WidgetsField, string>>;
export type WidgetsValidation = { ok: true; value: DashboardWidgets } | { ok: false; errors: WidgetsErrors };

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;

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
export function validateWidgetsInput(raw: { content?: unknown; timeZone?: unknown; weatherCity?: unknown }): WidgetsValidation {
  const errors: WidgetsErrors = {};
  if (!isWidgetContent(raw.content)) errors.content = 'Escolha Saúde da rede ou Relógio e clima.';
  if (!isTimeZone(raw.timeZone)) errors.timeZone = 'Escolha um fuso horário da lista.';
  const city = typeof raw.weatherCity === 'string' ? raw.weatherCity.trim().replace(/\s+/g, ' ') : '';
  if (city === '') errors.weatherCity = 'Informe a cidade do clima.';
  else if ([...city].length > MAX_WEATHER_CITY_LENGTH) {
    errors.weatherCity = `A cidade pode ter no máximo ${MAX_WEATHER_CITY_LENGTH} caracteres.`;
  } else if (CONTROL_CHARACTERS.test(city)) errors.weatherCity = 'A cidade não pode ter caracteres de controle.';
  if (errors.content || errors.timeZone || errors.weatherCity) return { ok: false, errors };
  return {
    ok: true,
    value: { content: raw.content as WidgetContent, timeZone: raw.timeZone as string, weatherCity: city }
  };
}

/**
 * Salva os widgets de um painel. Devolve `false` se o painel não existir.
 * Lança um erro se os valores forem inválidos.
 */
export function updateDashboardWidgets(database: DatabaseSync, dashboardId: number, widgets: DashboardWidgets) {
  const result = validateWidgetsInput(widgets);
  if (!result.ok) throw new Error(Object.values(result.errors).join(' '));
  const { content, timeZone, weatherCity } = result.value;
  const { changes } = database
    .prepare('UPDATE dashboards SET widgets = ?, time_zone = ?, weather_city = ? WHERE id = ?')
    .run(content, timeZone, weatherCity, dashboardId);
  return changes > 0;
}
