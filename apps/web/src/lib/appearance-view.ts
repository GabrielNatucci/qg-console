// Subcaminho sem dependências do Node, que pode ir para o navegador.
import { CARD_SHAPES, THEMES, type CardShape, type DashboardAppearance, type Theme } from '@qg/core/appearance';
import {
  MAX_WEATHER_CITY_LENGTH,
  WIDGET_CONTENTS,
  type DashboardWidgets,
  type WidgetContent
} from '@qg/core/widgets';

export type { CardShape, DashboardAppearance, DashboardWidgets, Theme, WidgetContent };
export { MAX_WEATHER_CITY_LENGTH, WIDGET_CONTENTS };

/** Tudo o que o modal Configurações edita. */
export interface DashboardSettings {
  appearance: DashboardAppearance;
  widgets: DashboardWidgets;
}

export const WIDGET_CONTENT_LABELS: Record<WidgetContent, string> = {
  health: 'Saúde da rede',
  'clock-weather': 'Relógio e clima'
};

/** Temas do modal Configurações, com as cores da amostra (fundo do cartão e destaque). */
export const THEME_OPTIONS: { value: Theme; label: string; surface: string; accent: string }[] = [
  { value: 'estacao', label: 'Estação', surface: '#f9fbfe', accent: '#1555b7' },
  { value: 'obsidiana', label: 'Obsidiana', surface: '#191d25', accent: '#beb1ff' },
  { value: 'mare', label: 'Maré', surface: '#103d44', accent: '#b8f3dc' },
  { value: 'ambar', label: 'Âmbar', surface: '#faf5ec', accent: '#90371e' }
];

export const CARD_SHAPE_LABELS: Record<CardShape, string> = {
  rectangular: 'Retangulares',
  square: 'Quadrados'
};

export { CARD_SHAPES, THEMES };

/** Mensagens de erro do modal Configurações. */
export interface AppearanceFormErrors {
  theme?: string;
  cardShape?: string;
  content?: string;
  timeZone?: string;
  weatherCity?: string;
  form?: string;
}
