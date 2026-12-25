import { DENSITIES, GRID_COLUMN_OPTIONS } from '@qg/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  COLUMN_OPTIONS,
  columnsLabel,
  DENSITY_LABELS,
  layoutSaveOutcome,
  SAVE_TIMEOUT_MS,
  saveDeadline
} from './layout-view';

describe('layout-view', () => {
  it('oferece as mesmas opções que o core aceita', () => {
    expect([...COLUMN_OPTIONS]).toEqual([...GRID_COLUMN_OPTIONS]);
    expect(Object.keys(DENSITY_LABELS)).toEqual([...DENSITIES]);
  });

  it('escreve as colunas no singular e no plural', () => {
    expect(columnsLabel(1)).toBe('1 coluna');
    expect(columnsLabel(3)).toBe('3 colunas');
  });
});

describe('salvar layout', () => {
  afterEach(() => vi.useRealTimers());

  it('aborta a requisição presa e devolve o controle sem afirmar falha', () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const ontimeout = vi.fn();
    saveDeadline(controller, ontimeout);
    vi.advanceTimersByTime(SAVE_TIMEOUT_MS - 1);
    expect(controller.signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(controller.signal.aborted).toBe(true);
    expect(ontimeout).toHaveBeenCalledOnce();

    const outcome = layoutSaveOutcome('timeout');
    expect(outcome.kind).toBe('uncertain');
    expect(outcome.kind === 'uncertain' && outcome.errors.form).toMatch(/pode ter sido salvo ou não/);
  });

  it('desarma o prazo quando a resposta chega', () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const ontimeout = vi.fn();
    const disarm = saveDeadline(controller, ontimeout);
    disarm();
    vi.advanceTimersByTime(SAVE_TIMEOUT_MS * 2);
    expect(controller.signal.aborted).toBe(false);
    expect(ontimeout).not.toHaveBeenCalled();
  });

  it('separa resposta definitiva de resposta incerta', () => {
    expect(layoutSaveOutcome({ type: 'success', data: { layout: { columns: 2, density: 'compact' } } })).toEqual({
      kind: 'saved',
      layout: { columns: 2, density: 'compact' }
    });
    expect(layoutSaveOutcome({ type: 'failure', data: { errors: { columns: 'x' } } })).toEqual({
      kind: 'rejected',
      errors: { columns: 'x' },
      sessionExpired: false
    });
    expect(layoutSaveOutcome({ type: 'error', status: 401 })).toMatchObject({ kind: 'rejected', sessionExpired: true });
    expect(layoutSaveOutcome({ type: 'error', status: 500 })).toMatchObject({ kind: 'rejected', sessionExpired: false });
    // Fetch que falhou sem resposta: a requisição pode ter chegado ao servidor.
    expect(layoutSaveOutcome({ type: 'error' }).kind).toBe('uncertain');
    expect(layoutSaveOutcome({ type: 'redirect' }).kind).toBe('redirect');
  });
});
