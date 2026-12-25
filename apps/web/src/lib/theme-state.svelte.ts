import { getContext, setContext } from 'svelte';
import { DEFAULT_APPEARANCE, type Theme } from '@qg/core/appearance';

/**
 * Tema que a página aberta impõe por cima do tema da aplicação (o do layout):
 * o painel usa o da prévia do modal Configurações ou o que chegou pelo polling.
 * Só é alterado no navegador (efeitos e onDestroy), nunca no servidor.
 */
export const themeOverride: { current: Theme | undefined } = $state({ current: undefined });

/** Chave do contexto com o tema mostrado, definido pelo layout raiz. */
export const SHOWN_THEME = Symbol('shown-theme');

/** Layout raiz: expõe o tema mostrado na página (o da aplicação ou o imposto). */
export function provideShownTheme(get: () => Theme) {
  setContext(SHOWN_THEME, get);
}

/**
 * Tema mostrado na página, para escolher a variante da marca. Lido do contexto
 * do layout, funciona também no HTML do servidor. Fora do layout, vale o padrão.
 */
export function useShownTheme(): () => Theme {
  return getContext<(() => Theme) | undefined>(SHOWN_THEME) ?? (() => DEFAULT_APPEARANCE.theme);
}

/** Caminho do ícone QG Terminal do tema, no tamanho dado em pixels. */
export function brandIconPath(theme: Theme, size: 32 | 36 | 72 | 192) {
  return `/icons/qg-terminal-${theme}-${size}.png` as const;
}
