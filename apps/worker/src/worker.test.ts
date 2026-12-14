import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  CHECK_HISTORY_RETENTION_MS,
  createService,
  getDatabase,
  getService,
  getWorkerStatus,
  migrations
} from '@qg/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from './config.js';
import { PRUNE_INTERVAL_MS, startWorker, TICK_MS } from './worker.js';

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-worker-'));
  process.env.DATABASE_PATH = join(directory, 'qg.sqlite');
});

afterEach(() => {
  vi.useRealTimers();
  delete process.env.DATABASE_PATH;
  rmSync(directory, { recursive: true, force: true });
});

const quiet = { log: false, resources: false as const, check: async () => ({ online: true, latencyMs: 3 }) };

describe('startWorker', () => {
  it('abre o banco em DATABASE_PATH com as migrações e registra a configuração', async () => {
    const worker = startWorker({ ...quiet, intervalMs: 5_000, timeoutMs: 2_000 });
    expect(getWorkerStatus(getDatabase())).toMatchObject({ intervalMs: 5_000, timeoutMs: 2_000 });
    await worker.stop();

    expect(existsSync(process.env.DATABASE_PATH!)).toBe(true);
    const database = new DatabaseSync(process.env.DATABASE_PATH!);
    try {
      const { user_version } = database.prepare('PRAGMA user_version').get() as { user_version: number };
      expect(user_version).toBe(migrations.length);
    } finally {
      database.close();
    }
  });

  it('checa os serviços em segundo plano e grava o resultado', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const database = getDatabase();
    const worker = startWorker(quiet);
    const service = createService(database, 1, { name: 'NAS', url: 'http://nas.lan' });
    vi.advanceTimersByTime(TICK_MS);
    await vi.waitFor(() => expect(getService(database, service.id)).toMatchObject({ online: true, latencyMs: 3 }));
    await worker.stop();
  });

  it('sem check injetado, faz a requisição HTTP real', async () => {
    const server = createServer((_, res) => res.end('ok'));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const database = getDatabase();
      const service = createService(database, 1, { name: 'Local', url: `http://127.0.0.1:${port}/` });
      const worker = startWorker({ log: false, resources: false });
      await vi.waitFor(() => expect(getService(database, service.id)).toMatchObject({ online: true }), {
        timeout: 5_000
      });
      await worker.stop();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('apaga amostras mais antigas que a retenção ao iniciar e a cada hora', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const database = getDatabase();
    const service = createService(database, 1, { name: 'NAS', url: 'http://nas.lan', monitoring: false });
    const sample = database.prepare('INSERT INTO check_samples (service_id, checked_at, online) VALUES (?, ?, 1)');
    const old = () => Date.now() - CHECK_HISTORY_RETENTION_MS - 60_000;
    const count = () => (database.prepare('SELECT count(*) AS n FROM check_samples').get() as { n: number }).n;
    sample.run(service.id, old());
    sample.run(service.id, Date.now());

    const worker = startWorker(quiet);
    expect(count()).toBe(1);

    sample.run(service.id, old());
    expect(count()).toBe(2);
    vi.advanceTimersByTime(PRUNE_INTERVAL_MS);
    expect(count()).toBe(1);
    await worker.stop();
  });

  it('libera o timer e fecha o banco ao parar, e parar de novo não falha', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const worker = startWorker(quiet);
    const database = getDatabase();
    // Loop de checagens e limpeza do histórico.
    expect(vi.getTimerCount()).toBe(2);
    await worker.stop();
    expect(vi.getTimerCount()).toBe(0);
    expect(database.isOpen).toBe(false);
    await expect(worker.stop()).resolves.toBeUndefined();
  });
});

describe('readConfig', () => {
  it('usa os padrões', () => {
    expect(readConfig({})).toEqual({ intervalMs: 30_000, timeoutMs: 10_000, concurrency: 5 });
  });

  it('lê as variáveis em segundos', () => {
    expect(readConfig({ QG_CHECK_INTERVAL: '10', QG_CHECK_TIMEOUT: '3', QG_CHECK_CONCURRENCY: '2' })).toEqual({
      intervalMs: 10_000,
      timeoutMs: 3_000,
      concurrency: 2
    });
  });

  it('troca valores inválidos pelo padrão e avisa', () => {
    const warn = vi.fn();
    expect(readConfig({ QG_CHECK_INTERVAL: '1', QG_CHECK_TIMEOUT: 'x', QG_CHECK_CONCURRENCY: '0' }, warn)).toEqual({
      intervalMs: 30_000,
      timeoutMs: 10_000,
      concurrency: 5
    });
    expect(warn).toHaveBeenCalledTimes(3);
  });

  it('limita o timeout ao intervalo', () => {
    const warn = vi.fn();
    expect(readConfig({ QG_CHECK_INTERVAL: '5', QG_CHECK_TIMEOUT: '30' }, warn)).toMatchObject({
      intervalMs: 5_000,
      timeoutMs: 5_000
    });
    expect(warn).toHaveBeenCalledOnce();
  });
});
