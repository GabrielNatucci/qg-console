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
  name?: string;
  columns?: string;
  density?: string;
  form?: string;
}

/**
 * Prazo para o servidor responder ao Salvar painel. Passado o prazo, a requisição
 * é abortada e o modal volta a aceitar ações, sem afirmar se o layout foi gravado.
 */
export const SAVE_TIMEOUT_MS = 15_000;

const SAVE_FAILED = 'Não foi possível salvar o painel. Tente de novo.';
const SAVE_UNCERTAIN = 'Sem resposta do servidor: o painel pode ter sido salvo ou não. Salve de novo para garantir.';

/** O que o modal faz com a resposta (ou a falta dela) ao Salvar painel. */
export type LayoutSaveOutcome =
  | { kind: 'saved'; layout?: DashboardLayout }
  /** O servidor respondeu com erro ou recusou os dados. */
  | { kind: 'rejected'; errors: LayoutFormErrors; sessionExpired: boolean }
  /** Sem resposta (prazo esgotado ou rede): o layout pode ter sido gravado ou não. */
  | { kind: 'uncertain'; errors: LayoutFormErrors }
  | { kind: 'redirect' };

/** Resultado de uma action, no formato do `ActionResult` do SvelteKit. */
type SaveResult =
  | { type: 'success'; data?: Record<string, unknown> }
  | { type: 'failure'; data?: Record<string, unknown> }
  | { type: 'error'; status?: number }
  | { type: 'redirect' };

export function layoutSaveOutcome(result: 'timeout'): Extract<LayoutSaveOutcome, { kind: 'uncertain' }>;
export function layoutSaveOutcome(result: SaveResult): LayoutSaveOutcome;
export function layoutSaveOutcome(result: SaveResult | 'timeout'): LayoutSaveOutcome {
  if (result === 'timeout') return { kind: 'uncertain', errors: { form: SAVE_UNCERTAIN } };
  switch (result.type) {
    case 'success':
      return { kind: 'saved', layout: result.data?.layout as DashboardLayout | undefined };
    case 'failure': {
      const errors = result.data?.errors as LayoutFormErrors | undefined;
      return { kind: 'rejected', errors: errors ?? { form: SAVE_FAILED }, sessionExpired: false };
    }
    case 'error':
      // Sem status, o fetch falhou antes da resposta: a requisição pode ter chegado ao servidor.
      if (result.status === undefined) return { kind: 'uncertain', errors: { form: SAVE_UNCERTAIN } };
      if (result.status === 401) {
        return {
          kind: 'rejected',
          errors: { form: 'Sua sessão expirou. Entre de novo para salvar o painel.' },
          sessionExpired: true
        };
      }
      return { kind: 'rejected', errors: { form: SAVE_FAILED }, sessionExpired: false };
    case 'redirect':
      return { kind: 'redirect' };
  }
}

/**
 * Aborta `controller` se a resposta não chegar em `ms` e chama `ontimeout`.
 * Devolve a função que desarma o prazo quando a resposta chega.
 */
export function saveDeadline(controller: AbortController, ontimeout: () => void, ms = SAVE_TIMEOUT_MS) {
  const timer = setTimeout(() => {
    controller.abort();
    ontimeout();
  }, ms);
  return () => clearTimeout(timer);
}
