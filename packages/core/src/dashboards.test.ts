import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createDashboard,
  deleteDashboard,
  getDashboard,
  getDefaultDashboard,
  listDashboards,
  MAX_DASHBOARD_NAME_LENGTH,
  renameDashboard,
  validateDashboardName
} from './dashboards.js';
import { getAvailability } from './history.js';
import { openDatabase } from './index.js';
import { updateDashboardLayout } from './layout.js';
import { createService, listServices } from './services.js';

let directory: string;
let path: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-dashboards-'));
  path = join(directory, 'qg.sqlite');
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe('validateDashboardName', () => {
  it('normaliza espaços e recusa vazio, longo demais ou com controle', () => {
    expect(validateDashboardName('  Casa   da praia ')).toEqual({ ok: true, value: 'Casa da praia' });
    expect(validateDashboardName('   ')).toEqual({ ok: false, error: 'Informe o nome do painel.' });
    expect(validateDashboardName(undefined)).toMatchObject({ ok: false });
    expect(validateDashboardName('x'.repeat(MAX_DASHBOARD_NAME_LENGTH))).toMatchObject({ ok: true });
    expect(validateDashboardName('x'.repeat(MAX_DASHBOARD_NAME_LENGTH + 1))).toMatchObject({ ok: false });
    expect(validateDashboardName('a\u0000b')).toMatchObject({ ok: false });
  });
});

describe('painéis', () => {
  it('cria no fim do seletor, com layout padrão, e persiste ao reabrir', () => {
    const database = openDatabase(path);
    const created = createDashboard(database, ' Escritório ');
    expect(created).toEqual({ id: 2, name: 'Escritório', layout: { columns: 3, density: 'comfortable' }, appearance: { theme: 'estacao', cardShape: 'rectangular' }, widgets: { content: 'health', timeZone: 'America/Sao_Paulo', weatherCity: 'São Paulo', position: 'top' } });
    expect(() => createDashboard(database, '')).toThrow();
    database.close();

    const reopened = openDatabase(path);
    try {
      expect(listDashboards(reopened)).toEqual([
        { id: 1, name: 'Homelab' },
        { id: 2, name: 'Escritório' }
      ]);
      expect(getDashboard(reopened, 2)).toEqual(created);
      expect(getDashboard(reopened, 99)).toBeUndefined();
      // O padrão continua sendo o primeiro.
      expect(getDefaultDashboard(reopened)?.id).toBe(1);
    } finally {
      reopened.close();
    }
  });

  it('renomeia sem mexer no layout', () => {
    const database = openDatabase(path);
    try {
      updateDashboardLayout(database, 1, { columns: 2, density: 'compact' });
      expect(renameDashboard(database, 1, 'Casa')).toBe(true);
      expect(getDashboard(database, 1)).toEqual({ id: 1, name: 'Casa', layout: { columns: 2, density: 'compact' }, appearance: { theme: 'estacao', cardShape: 'rectangular' }, widgets: { content: 'health', timeZone: 'America/Sao_Paulo', weatherCity: 'São Paulo', position: 'top' } });
      expect(renameDashboard(database, 99, 'X')).toBe(false);
      expect(() => renameDashboard(database, 1, ' ')).toThrow();
      expect(getDashboard(database, 1)?.name).toBe('Casa');
    } finally {
      database.close();
    }
  });

  it('isola serviços e layout de cada painel', () => {
    const database = openDatabase(path);
    try {
      const office = createDashboard(database, 'Escritório');
      createService(database, 1, { name: 'Jellyfin', url: 'http://jellyfin.lan' });
      createService(database, office.id, { name: 'Impressora', url: 'http://printer.lan' });
      updateDashboardLayout(database, office.id, { columns: 1, density: 'compact' });
      expect(listServices(database, 1).map((service) => service.name)).toEqual(['Jellyfin']);
      expect(listServices(database, office.id).map((service) => service.name)).toEqual(['Impressora']);
      expect(getDashboard(database, 1)?.layout).toEqual({ columns: 3, density: 'comfortable' });
    } finally {
      database.close();
    }
  });

  it('remove o painel com os serviços e o histórico deles, mas nunca o último', () => {
    const database = openDatabase(path);
    try {
      const office = createDashboard(database, 'Escritório');
      const printer = createService(database, office.id, { name: 'Impressora', url: 'http://printer.lan' });
      const jellyfin = createService(database, 1, { name: 'Jellyfin', url: 'http://jellyfin.lan' });
      const sample = database.prepare('INSERT INTO check_samples (service_id, checked_at, online) VALUES (?, 1000, 1)');
      sample.run(printer.id);
      sample.run(jellyfin.id);

      expect(deleteDashboard(database, office.id)).toBe('deleted');
      expect(deleteDashboard(database, office.id)).toBe('missing');
      expect(listDashboards(database)).toEqual([{ id: 1, name: 'Homelab' }]);
      expect(listServices(database, office.id)).toEqual([]);
      const samples = database.prepare('SELECT service_id FROM check_samples').all() as { service_id: number }[];
      expect(samples.map((sample) => sample.service_id)).toEqual([jellyfin.id]);

      expect(deleteDashboard(database, 1)).toBe('last');
      expect(listDashboards(database)).toEqual([{ id: 1, name: 'Homelab' }]);
      expect(listServices(database, 1)).toHaveLength(1);
      expect(getAvailability(database, 1, 2_000).buckets.length).toBeGreaterThan(0);
    } finally {
      database.close();
    }
  });
});
