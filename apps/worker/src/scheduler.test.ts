import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { createService, getService, openDatabase, recordCheck, updateService, type CheckTarget } from '@qg/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CheckOptions, CheckResult } from './check.js';
import { Scheduler } from './scheduler.js';

let directory: string;
let database: DatabaseSync;
let clock: number;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-scheduler-'));
  database = openDatabase(join(directory, 'qg.sqlite'));
  clock = 1_000_000;
});

afterEach(() => {
  database.close();
  rmSync(directory, { recursive: true, force: true });
});

/** Checagem controlada pelo teste: cada chamada fica pendente até `finish`. */
function controlledCheck() {
  const calls: { target: CheckTarget; options: CheckOptions; finish: (result: CheckResult) => void }[] = [];
  const check = (target: CheckTarget, options: CheckOptions) =>
    new Promise<CheckResult>((resolve) => {
      calls.push({ target, options, finish: resolve });
      options.signal?.addEventListener('abort', () => resolve({ online: false, latencyMs: null, reason: 'cancelada' }));
    });
  return { calls, check };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));
const online: CheckResult = { online: true, latencyMs: 7, statusCode: 200 };

function scheduler(check: ReturnType<typeof controlledCheck>['check'], concurrency = 2) {
  return new Scheduler({ database, intervalMs: 30_000, timeoutMs: 5_000, concurrency, check, now: () => clock });
}

function add(name: string, monitoring = true) {
  return createService(database, 1, { name, url: `http://${name.toLowerCase()}.lan`, monitoring });
}

describe('Scheduler', () => {
  it('checa os serviços monitorados respeitando a concorrência e o timeout', async () => {
    const { calls, check } = controlledCheck();
    const [a, b, c] = [add('A'), add('B'), add('C')];
    add('Desligado', false);
    const subject = scheduler(check, 2);

    subject.tick();
    expect(calls.map((call) => call.target.id)).toEqual([a.id, b.id]);
    expect(calls[0].options.timeoutMs).toBe(5_000);
    subject.tick();
    expect(calls).toHaveLength(2);

    calls[0].finish(online);
    await flush();
    expect(getService(database, a.id)).toMatchObject({ online: true, latencyMs: 7, checkedAt: clock });
    subject.tick();
    expect(calls.map((call) => call.target.id)).toEqual([a.id, b.id, c.id]);
    await subject.stop();
  });

  it('só checa de novo depois do intervalo', async () => {
    const { calls, check } = controlledCheck();
    const service = add('A');
    const subject = scheduler(check);
    subject.tick();
    calls[0].finish({ online: false, latencyMs: null, reason: 'ECONNREFUSED' });
    await flush();
    expect(getService(database, service.id)).toMatchObject({ online: false, latencyMs: null, checkedAt: clock });

    clock += 29_999;
    subject.tick();
    expect(calls).toHaveLength(1);
    clock += 1;
    subject.tick();
    expect(calls).toHaveLength(2);
    await subject.stop();
  });

  it('trocar a URL cancela a checagem em voo e descarta a resposta', async () => {
    const { calls, check } = controlledCheck();
    const service = add('A');
    const subject = scheduler(check);
    subject.tick();
    const first = calls[0];

    updateService(database, service.id, service.version, { name: 'A', url: 'http://a2.lan' });
    subject.tick();
    expect(first.options.signal?.aborted).toBe(true);
    first.finish(online);
    await flush();
    expect(getService(database, service.id)).toMatchObject({ online: null, checkedAt: null });

    // A URL nova entra na fila logo em seguida.
    subject.tick();
    expect(calls.at(-1)?.target).toMatchObject({ id: service.id, url: 'http://a2.lan/', generation: 1 });
    await subject.stop();
  });

  it('desativar o monitoramento cancela e não grava', async () => {
    const { calls, check } = controlledCheck();
    const service = add('A');
    const subject = scheduler(check);
    subject.tick();
    updateService(database, service.id, service.version, { name: 'A', url: 'http://a.lan', monitoring: false });
    subject.tick();
    expect(calls[0].options.signal?.aborted).toBe(true);
    await flush();
    expect(subject.inFlight).toBe(0);
    expect(getService(database, service.id)).toMatchObject({ monitoring: false, online: null });
    subject.tick();
    expect(calls).toHaveLength(1);
    await subject.stop();
  });

  it('resposta atrasada de uma geração antiga não sobrescreve a nova', async () => {
    const service = add('A');
    recordCheck(database, { id: service.id, generation: 0, online: true, latencyMs: 1, checkedAt: 1 });
    updateService(database, service.id, service.version, { name: 'A', url: 'http://a2.lan' });
    expect(recordCheck(database, { id: service.id, generation: 0, online: false, latencyMs: null, checkedAt: 2 })).toBe(false);
  });

  it('parar cancela as checagens em andamento sem gravar', async () => {
    const { calls, check } = controlledCheck();
    const service = add('A');
    const subject = scheduler(check);
    subject.tick();
    await subject.stop();
    expect(calls[0].options.signal?.aborted).toBe(true);
    expect(subject.inFlight).toBe(0);
    expect(getService(database, service.id)).toMatchObject({ online: null });
    subject.tick();
    expect(calls).toHaveLength(1);
  });
});
