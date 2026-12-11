import { DENSITIES, GRID_COLUMN_OPTIONS } from '@qg/core';
import { describe, expect, it } from 'vitest';
import { COLUMN_OPTIONS, columnsLabel, DENSITY_LABELS } from './layout-view';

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
