import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CARD_SHAPES, THEMES, updateDashboardAppearance, validateAppearanceInput } from './appearance.js';
import { createDashboard, getDashboard } from './dashboards.js';
import { openDatabase } from './index.js';

let directory: string;
let path: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-appearance-'));
  path = join(directory, 'qg.sqlite');
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe('validateAppearanceInput', () => {
  it('aceita os 4 temas e os 2 formatos', () => {
    for (const theme of THEMES) {
      for (const cardShape of CARD_SHAPES) {
        expect(validateAppearanceInput({ theme, cardShape })).toEqual({ ok: true, value: { theme, cardShape } });
      }
    }
  });

  it('recusa valores fora das opções', () => {
    expect(validateAppearanceInput({ theme: 'neon', cardShape: 'round' })).toEqual({
      ok: false,
      errors: { theme: 'Escolha um dos temas.', cardShape: 'Escolha cartões retangulares ou quadrados.' }
    });
    expect(validateAppearanceInput({})).toMatchObject({ ok: false });
  });
});

describe('updateDashboardAppearance', () => {
  it('salva por painel e persiste ao reabrir', () => {
    const database = openDatabase(path);
    const office = createDashboard(database, 'Escritório');
    expect(updateDashboardAppearance(database, office.id, { theme: 'mare', cardShape: 'square' })).toBe(true);
    expect(updateDashboardAppearance(database, 99, { theme: 'mare', cardShape: 'square' })).toBe(false);
    expect(() =>
      updateDashboardAppearance(database, 1, { theme: 'neon' as 'mare', cardShape: 'square' })
    ).toThrow();
    database.close();

    const reopened = openDatabase(path);
    try {
      expect(getDashboard(reopened, office.id)?.appearance).toEqual({ theme: 'mare', cardShape: 'square' });
      // O outro painel continua com o padrão.
      expect(getDashboard(reopened, 1)?.appearance).toEqual({ theme: 'estacao', cardShape: 'rectangular' });
    } finally {
      reopened.close();
    }
  });
});
