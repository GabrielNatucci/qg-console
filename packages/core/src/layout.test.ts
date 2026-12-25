import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from './index.js';
import { DEFAULT_LAYOUT, getDashboardLayout, updateDashboardLayout, validateLayoutInput } from './layout.js';
import { getDefaultDashboard } from './dashboards.js';

let directory: string;
let database: DatabaseSync;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-layout-'));
  database = openDatabase(join(directory, 'qg.sqlite'));
});

afterEach(() => {
  database.close();
  rmSync(directory, { recursive: true, force: true });
});

describe('validateLayoutInput', () => {
  it('aceita os valores do formulário', () => {
    expect(validateLayoutInput({ columns: '2', density: 'compact' })).toEqual({
      ok: true,
      value: { columns: 2, density: 'compact' }
    });
    expect(validateLayoutInput({ columns: 4, density: 'comfortable' })).toMatchObject({ ok: true });
  });

  it.each([
    [{ columns: '0', density: 'compact' }, ['columns']],
    [{ columns: '5', density: 'compact' }, ['columns']],
    [{ columns: '2.5', density: 'compact' }, ['columns']],
    [{ columns: ' 2', density: 'compact' }, ['columns']],
    [{ columns: '3', density: 'apertada' }, ['density']],
    [{}, ['columns', 'density']]
  ])('recusa %o', (raw, fields) => {
    const result = validateLayoutInput(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(fields);
  });
});

describe('layout do painel', () => {
  it('começa com 3 colunas confortáveis', () => {
    expect(getDashboardLayout(database, 1)).toEqual(DEFAULT_LAYOUT);
    expect(getDefaultDashboard(database)?.layout).toEqual({ columns: 3, density: 'comfortable' });
  });

  it('salva por painel e persiste ao reabrir o banco', () => {
    database.exec("INSERT INTO dashboards (id, name, position) VALUES (2, 'Outro', 1)");
    expect(updateDashboardLayout(database, 1, { columns: 2, density: 'compact' })).toBe(true);
    database.close();
    database = openDatabase(join(directory, 'qg.sqlite'));
    expect(getDashboardLayout(database, 1)).toEqual({ columns: 2, density: 'compact' });
    expect(getDashboardLayout(database, 2)).toEqual(DEFAULT_LAYOUT);
  });

  it('devolve false para painel inexistente e recusa layout inválido', () => {
    expect(updateDashboardLayout(database, 99, DEFAULT_LAYOUT)).toBe(false);
    expect(() => updateDashboardLayout(database, 1, { columns: 9, density: 'compact' })).toThrow();
    expect(getDashboardLayout(database, 99)).toBeUndefined();
  });

  it('o banco também recusa valores fora das opções', () => {
    expect(() => database.exec('UPDATE dashboards SET grid_columns = 7 WHERE id = 1')).toThrow();
    expect(() => database.exec("UPDATE dashboards SET density = 'x' WHERE id = 1")).toThrow();
  });
});
