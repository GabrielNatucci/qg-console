import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AVAILABILITY_BUCKET_MS,
  AVAILABILITY_WINDOW_MS,
  getAvailability,
  pruneCheckSamples
} from './history.js';
import { openDatabase } from './index.js';
import { recordCheck } from './monitoring.js';
import { createService, deleteService, updateService } from './services.js';

let directory: string;
let database: DatabaseSync;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-history-'));
  database = openDatabase(join(directory, 'qg.sqlite'));
});

afterEach(() => {
  database.close();
  rmSync(directory, { recursive: true, force: true });
});

const HOUR = 60 * 60_000;
// 11/12/2026 14:40 UTC: o intervalo atual vai de 14:30 a 15:00.
const now = Date.UTC(2026, 11, 11, 14, 40);

function add(name: string, dashboardId = 1) {
  return createService(database, dashboardId, { name, url: `http://${name.toLowerCase()}.lan` });
}

function record(id: number, online: boolean, checkedAt: number, generation = 0) {
  return recordCheck(database, { id, generation, online, latencyMs: online ? 5 : null, checkedAt });
}

function sampleCount() {
  return (database.prepare('SELECT count(*) AS count FROM check_samples').get() as { count: number }).count;
}

describe('recordCheck e o histórico', () => {
  it('guarda uma amostra por checagem gravada', () => {
    const service = add('NAS');
    expect(record(service.id, true, now)).toBe(true);
    expect(record(service.id, false, now + 1_000)).toBe(true);
    expect(sampleCount()).toBe(2);
  });

  it('não guarda amostra de checagem descartada', () => {
    const service = add('NAS');
    updateService(database, service.id, service.version, { name: 'NAS', url: 'http://outro.lan' });
    expect(record(service.id, true, now, 0)).toBe(false);
    expect(sampleCount()).toBe(0);
  });

  it('apaga as amostras junto com o serviço', () => {
    const service = add('NAS');
    record(service.id, true, now);
    deleteService(database, service.id);
    expect(sampleCount()).toBe(0);
  });
});

describe('getAvailability', () => {
  it('cobre exatamente as últimas 24 h em intervalos de 30 min alinhados ao relógio', () => {
    const availability = getAvailability(database, 1, now);
    expect(availability.bucketMs).toBe(AVAILABILITY_BUCKET_MS);
    expect(availability.end).toBe(now);
    expect(availability.start).toBe(now - AVAILABILITY_WINDOW_MS);
    // 14:40 de ontem a 14:40 de hoje: 14:40–15:00 parcial, 47 inteiros e 14:30–14:40 parcial.
    expect(availability.buckets).toHaveLength(49);
    expect(availability.buckets[0]).toMatchObject({ start: Date.UTC(2026, 11, 10, 14, 40), end: Date.UTC(2026, 11, 10, 15, 0) });
    expect(availability.buckets[1]).toMatchObject({ start: Date.UTC(2026, 11, 10, 15, 0), end: Date.UTC(2026, 11, 10, 15, 30) });
    expect(availability.buckets.at(-1)).toMatchObject({ start: Date.UTC(2026, 11, 11, 14, 30), end: now });
  });

  it('com o horário num limite, usa 48 intervalos inteiros', () => {
    const aligned = Date.UTC(2026, 11, 11, 14, 30);
    const { buckets } = getAvailability(database, 1, aligned);
    expect(buckets).toHaveLength(48);
    expect(buckets[0].start).toBe(aligned - AVAILABILITY_WINDOW_MS);
    expect(buckets.at(-1)).toMatchObject({ start: aligned - AVAILABILITY_BUCKET_MS, end: aligned });
  });

  it('inclui uma queda de 23 h 55 min atrás e a checagem feita agora', () => {
    const service = add('NAS');
    record(service.id, false, Date.UTC(2026, 11, 10, 14, 45));
    record(service.id, true, now);
    const { buckets } = getAvailability(database, 1, now);
    expect(buckets[0]).toMatchObject({ total: 1, online: 0 });
    expect(buckets.at(-1)).toMatchObject({ total: 1, online: 1 });
  });

  it('agrega a porcentagem do painel e deixa intervalos sem amostras como lacuna', () => {
    const a = add('A');
    const b = add('B');
    const current = Date.UTC(2026, 11, 11, 14, 30);
    // Intervalo atual: 3 de 4 checagens online.
    record(a.id, true, current + 1_000);
    record(a.id, true, current + 2_000);
    record(b.id, true, current + 1_000);
    record(b.id, false, current + 2_000);
    // Queda simulada duas horas antes: tudo offline.
    record(a.id, false, current - 2 * HOUR + 5_000);
    record(b.id, false, current - 2 * HOUR + 6_000);

    const { buckets } = getAvailability(database, 1, now);
    expect(buckets.at(-1)).toMatchObject({ total: 4, online: 3 });
    expect(buckets.at(-5)).toMatchObject({ start: current - 2 * HOUR, total: 2, online: 0 });
    // Worker parado no resto do tempo: sem amostras, não é 0% nem 100%.
    expect(buckets.filter((bucket) => bucket.total === 0)).toHaveLength(47);
  });

  it('ignora amostras fora da janela e de outros painéis', () => {
    database.exec("INSERT INTO dashboards (id, name, position) VALUES (2, 'Outro', 1)");
    const a = add('A');
    const other = add('Outro', 2);
    const start = getAvailability(database, 1, now).start;
    record(a.id, true, start - 1);
    record(a.id, true, now + 1);
    record(other.id, true, now);
    expect(getAvailability(database, 1, now).buckets.every((bucket) => bucket.total === 0)).toBe(true);
    expect(getAvailability(database, 2, now).buckets.at(-1)).toMatchObject({ total: 1, online: 1 });
  });
});

describe('pruneCheckSamples', () => {
  it('apaga só as amostras anteriores ao corte', () => {
    const service = add('NAS');
    record(service.id, true, now - 8 * 24 * HOUR);
    record(service.id, true, now - 7 * 24 * HOUR);
    record(service.id, false, now);
    expect(pruneCheckSamples(database, now - 7 * 24 * HOUR)).toBe(1);
    expect(sampleCount()).toBe(2);
    expect(pruneCheckSamples(database, now - 7 * 24 * HOUR)).toBe(0);
  });
});
