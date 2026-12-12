import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDashboard, getDashboard } from './dashboards.js';
import { openDatabase } from './index.js';
import { MAX_WEATHER_CITY_LENGTH, updateDashboardWidgets, validateWidgetsInput } from './widgets.js';

let directory: string;
let path: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-widgets-'));
  path = join(directory, 'qg.sqlite');
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

const valid = { content: 'clock-weather', timeZone: 'Europe/Lisbon', weatherCity: '  Porto   Alegre ' };

describe('validateWidgetsInput', () => {
  it('aceita os conteúdos, fusos IANA e normaliza a cidade', () => {
    expect(validateWidgetsInput(valid)).toEqual({
      ok: true,
      value: { content: 'clock-weather', timeZone: 'Europe/Lisbon', weatherCity: 'Porto Alegre' }
    });
    expect(validateWidgetsInput({ ...valid, content: 'health', timeZone: 'UTC' })).toMatchObject({ ok: true });
  });

  it('recusa conteúdo, fuso e cidade inválidos', () => {
    expect(validateWidgetsInput({ content: 'cpu', timeZone: 'Marte/Olympus', weatherCity: ' ' })).toEqual({
      ok: false,
      errors: {
        content: 'Escolha Saúde da rede ou Relógio e clima.',
        timeZone: 'Escolha um fuso horário da lista.',
        weatherCity: 'Informe a cidade do clima.'
      }
    });
    expect(validateWidgetsInput({ ...valid, weatherCity: 'x'.repeat(MAX_WEATHER_CITY_LENGTH + 1) })).toMatchObject({ ok: false });
    expect(validateWidgetsInput({ ...valid, weatherCity: 'a\u0007b' })).toMatchObject({ ok: false });
    expect(validateWidgetsInput({ ...valid, timeZone: '' })).toMatchObject({ ok: false });
  });
});

describe('updateDashboardWidgets', () => {
  it('salva por painel e persiste ao reabrir', () => {
    const database = openDatabase(path);
    const office = createDashboard(database, 'Escritório');
    const widgets = { content: 'clock-weather' as const, timeZone: 'Europe/Lisbon', weatherCity: 'Lisboa' };
    expect(updateDashboardWidgets(database, office.id, widgets)).toBe(true);
    expect(updateDashboardWidgets(database, 99, widgets)).toBe(false);
    expect(() => updateDashboardWidgets(database, office.id, { ...widgets, timeZone: 'x' })).toThrow();
    database.close();

    const reopened = openDatabase(path);
    try {
      expect(getDashboard(reopened, office.id)?.widgets).toEqual(widgets);
      expect(getDashboard(reopened, 1)?.widgets).toEqual({ content: 'health', timeZone: 'America/Sao_Paulo', weatherCity: 'São Paulo' });
    } finally {
      reopened.close();
    }
  });
});
