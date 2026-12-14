import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CARD_SHAPES,
  getAppTheme,
  THEMES,
  updateAppTheme,
  updateDashboardAppearance,
  validateAppearanceInput
} from './appearance.js';
import { createDashboard, getDashboard, getDefaultDashboard } from './dashboards.js';
import { migrations, openDatabase } from './index.js';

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
  it('salva o formato por painel e o tema da aplicação toda, e persiste ao reabrir', () => {
    const database = openDatabase(path);
    const office = createDashboard(database, 'Escritório');
    expect(updateDashboardAppearance(database, office.id, { theme: 'mare', cardShape: 'square' })).toBe(true);
    // Painel inexistente: nada muda, nem o tema.
    expect(updateDashboardAppearance(database, 99, { theme: 'ambar', cardShape: 'square' })).toBe(false);
    expect(getAppTheme(database)).toBe('mare');
    expect(() =>
      updateDashboardAppearance(database, 1, { theme: 'neon' as 'mare', cardShape: 'square' })
    ).toThrow();
    database.close();

    const reopened = openDatabase(path);
    try {
      expect(getDashboard(reopened, office.id)?.appearance).toEqual({ theme: 'mare', cardShape: 'square' });
      // O outro painel usa o mesmo tema e mantém o próprio formato.
      expect(getDashboard(reopened, 1)?.appearance).toEqual({ theme: 'mare', cardShape: 'rectangular' });
      // Um painel criado depois também usa o tema da aplicação.
      expect(createDashboard(reopened, 'Novo').appearance.theme).toBe('mare');
    } finally {
      reopened.close();
    }
  });
});

describe('tema da aplicação', () => {
  it('começa em Estação e recusa temas fora das opções', () => {
    const database = openDatabase(path);
    try {
      expect(getAppTheme(database)).toBe('estacao');
      updateAppTheme(database, 'obsidiana');
      expect(getAppTheme(database)).toBe('obsidiana');
      expect(() => updateAppTheme(database, 'neon' as 'mare')).toThrow();
      expect(getAppTheme(database)).toBe('obsidiana');
    } finally {
      database.close();
    }
  });

  it('a migração 011 usa o tema do primeiro painel e mantém os formatos', () => {
    const old = new DatabaseSync(path);
    for (const migration of migrations.slice(0, 10)) {
      old.exec(readFileSync(new URL(`../migrations/${migration}`, import.meta.url), 'utf8'));
    }
    old.exec('PRAGMA user_version = 10');
    // O primeiro na ordem do seletor é o de menor posição, não o de menor id.
    old.exec("UPDATE dashboards SET position = 1, theme = 'obsidiana', card_shape = 'square' WHERE id = 1");
    old.exec("INSERT INTO dashboards (id, name, position, theme) VALUES (2, 'Primeiro', 0, 'ambar')");
    old.close();

    const database = openDatabase(path);
    try {
      expect(getAppTheme(database)).toBe('ambar');
      expect(getDefaultDashboard(database)?.appearance).toEqual({ theme: 'ambar', cardShape: 'rectangular' });
      expect(getDashboard(database, 1)?.appearance).toEqual({ theme: 'ambar', cardShape: 'square' });
      const columns = (database.prepare('PRAGMA table_info(dashboards)').all() as { name: string }[]).map((column) => column.name);
      expect(columns).not.toContain('theme');
    } finally {
      database.close();
    }
  });
});
