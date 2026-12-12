import type { Theme } from '@qg/core/appearance';

/**
 * Tema que a página aberta impõe por cima do tema da aplicação (o do layout):
 * o painel usa o da prévia do modal Configurações ou o que chegou pelo polling.
 * Só é alterado no navegador (efeitos e onDestroy), nunca no servidor.
 */
export const themeOverride: { current: Theme | undefined } = $state({ current: undefined });
