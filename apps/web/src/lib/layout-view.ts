import type { DashboardLayout, Density } from '@qg/core';

export type { DashboardLayout, Density };

// Mesmas opções do `@qg/core` (que não pode ir para o navegador); um teste confere.
/** Colunas que o modal Editar painel oferece. */
export const COLUMN_OPTIONS = [1, 2, 3, 4] as const;

/** Densidades da grade, com o texto exibido no modal. */
export const DENSITY_LABELS: Record<Density, string> = {
  comfortable: 'Confortável',
  compact: 'Compacta'
};

export const columnsLabel = (columns: number) => `${columns} ${columns === 1 ? 'coluna' : 'colunas'}`;

/** Mensagens de erro do formulário Editar painel. */
export interface LayoutFormErrors {
  columns?: string;
  density?: string;
  form?: string;
}
