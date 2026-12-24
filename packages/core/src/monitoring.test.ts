import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from './index.js';
import {
  getWorkerStatus,
  isCheckCurrent,
  listDueChecks,
  recordCheck,
  serviceStatus,
  setWorkerStatus,
  staleAfterMs
} from './monitoring.js';
import { createService, deleteService, getService, updateService } from './services.js';

let directory: string;
let database: DatabaseSync;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-monitoring-'));
  database = openDatabase(join(directory, 'qg.sqlite'));
});

afterEach(() => {
  database.close();
  rmSync(directory, { recursive: true, force: true });
});

function add(name: string, options: { monitoring?: boolean; ignoreTlsErrors?: boolean } = {}) {
  return createService(database, 1, { name, url: `http://${name.toLowerCase()}.lan`, ...options });
}

function record(id: number, generation: number, online: boolean, checkedAt: number) {
  return recordCheck(database, { id, generation, online, latencyMs: online ? 12 : null, checkedAt });
}

describe('serviceStatus', () => {
  const staleAfter = 100_000;
  it.each([
    [{ monitoring: false, online: true, checkedAt: 1_000 }, 'disabled'],
    [{ monitoring: true, online: null, checkedAt: null }, 'pending'],
    [{ monitoring: true, online: true, checkedAt: 1_000 }, 'online'],
    [{ monitoring: true, online: false, checkedAt: 1_000 }, 'offline'],
    [{ monitoring: true, online: true, checkedAt: 1_000 - staleAfter - 1 }, 'stale'],
    [{ monitoring: true, online: false, checkedAt: 1_000 - staleAfter - 1 }, 'stale']
  ] as const)('%o → %s', (service, status) => {
    expect(serviceStatus(service, 1_000, staleAfter)).toBe(status);
  });

  it('considera antigo depois de três intervalos mais o timeout', () => {
    expect(staleAfterMs({ intervalMs: 30_000, timeoutMs: 10_000 })).toBe(100_000);
    expect(staleAfterMs(undefined)).toBe(100_000);
  });
});

describe('createService', () => {
  it('monitora por padrão e respeita as opções', () => {
    expect(add('A')).toMatchObject({ monitoring: true, ignoreTlsErrors: false, checkGeneration: 0 });
    expect(add('B', { monitoring: false, ignoreTlsErrors: true })).toMatchObject({
      monitoring: false,
      ignoreTlsErrors: true
    });
  });
});

describe('listDueChecks', () => {
  it('lista só os monitorados, pendentes primeiro e depois os mais antigos', () => {
    const a = add('A');
    const b = add('B');
    const c = add('C');
    add('Desligado', { monitoring: false });
    record(a.id, 0, true, 5_000);
    record(b.id, 0, true, 1_000);

    expect(listDueChecks(database, 10_000, 10).map((target) => target.id)).toEqual([c.id, b.id, a.id]);
    // Só entram os que terminaram a última checagem antes do limite.
    expect(listDueChecks(database, 2_000, 10).map((target) => target.id)).toEqual([c.id, b.id]);
  });

  it('respeita o limite e ignora os que já estão em checagem', () => {
    const a = add('A');
    const b = add('B');
    const c = add('C');
    expect(listDueChecks(database, 0, 2).map((target) => target.id)).toEqual([a.id, b.id]);
    expect(listDueChecks(database, 0, 5, [a.id, b.id]).map((target) => target.id)).toEqual([c.id]);
    expect(listDueChecks(database, 0, 0)).toEqual([]);
  });

  it('informa URL, opção de TLS e geração', () => {
    const service = add('NAS', { ignoreTlsErrors: true });
    expect(listDueChecks(database, 0, 1)).toEqual([
      { id: service.id, url: 'http://nas.lan/', ignoreTlsErrors: true, generation: 0 }
    ]);
  });
});

describe('recordCheck e invalidação', () => {
  it('grava online/offline, latência e horário', () => {
    const service = add('NAS');
    expect(record(service.id, 0, true, 1_000)).toBe(true);
    expect(getService(database, service.id)).toMatchObject({ online: true, latencyMs: 12, checkedAt: 1_000 });
    expect(record(service.id, 0, false, 2_000)).toBe(true);
    expect(getService(database, service.id)).toMatchObject({ online: false, latencyMs: null, checkedAt: 2_000 });
  });

  it.each([
    ['trocar a URL', { url: 'http://nas2.lan' }],
    ['desativar o monitoramento', { monitoring: false }],
    ['mudar a opção de TLS', { ignoreTlsErrors: true }]
  ])('%s apaga o resultado e descarta a resposta em voo', (_, change) => {
    const service = add('NAS');
    record(service.id, 0, true, 1_000);
    const [inFlight] = listDueChecks(database, 5_000, 1);

    const updated = updateService(database, service.id, service.version, { name: 'NAS', url: 'http://nas.lan', ...change });
    expect(updated).toMatchObject({ checkGeneration: 1, online: null, latencyMs: null, checkedAt: null });
    expect(isCheckCurrent(database, service.id, inFlight.generation)).toBe(false);
    expect(record(service.id, inFlight.generation, true, 6_000)).toBe(false);
    expect(getService(database, service.id)).toMatchObject({ online: null, checkedAt: null });
  });

  it('renomear não invalida o resultado', () => {
    const service = add('NAS');
    record(service.id, 0, true, 1_000);
    const updated = updateService(database, service.id, service.version, { name: 'NAS da sala', url: 'http://nas.lan/' });
    expect(updated).toMatchObject({ checkGeneration: 0, online: true, checkedAt: 1_000 });
    expect(isCheckCurrent(database, service.id, 0)).toBe(true);
  });

  it('editar sem informar as opções mantém as atuais', () => {
    const service = add('NAS', { monitoring: false, ignoreTlsErrors: true });
    expect(updateService(database, service.id, service.version, { name: 'NAS', url: 'http://nas.lan/' })).toMatchObject({
      monitoring: false,
      ignoreTlsErrors: true,
      checkGeneration: 0
    });
  });

  it('descarta a resposta de um serviço removido', () => {
    const service = add('NAS');
    deleteService(database, service.id);
    expect(isCheckCurrent(database, service.id, 0)).toBe(false);
    expect(record(service.id, 0, true, 1_000)).toBe(false);
  });
});

describe('worker_status', () => {
  it('guarda a configuração do último worker iniciado', () => {
    expect(getWorkerStatus(database)).toBeUndefined();
    setWorkerStatus(database, { intervalMs: 30_000, timeoutMs: 10_000, startedAt: 1 });
    setWorkerStatus(database, { intervalMs: 5_000, timeoutMs: 2_000, startedAt: 2 });
    expect(getWorkerStatus(database)).toEqual({ intervalMs: 5_000, timeoutMs: 2_000, startedAt: 2 });
  });
});
