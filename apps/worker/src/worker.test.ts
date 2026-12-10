import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getDatabase, migrations } from '@qg/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startWorker } from './worker.js';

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

describe('startWorker', () => {
  it('abre o banco em DATABASE_PATH com as migrações aplicadas', () => {
    const worker = startWorker();
    worker.stop();

    expect(existsSync(process.env.DATABASE_PATH!)).toBe(true);
    const database = new DatabaseSync(process.env.DATABASE_PATH!);
    try {
      const { user_version } = database.prepare('PRAGMA user_version').get() as {
        user_version: number;
      };
      expect(user_version).toBe(migrations.length);
    } finally {
      database.close();
    }
  });

  it('libera o timer e fecha o banco ao parar, e parar de novo não falha', () => {
    vi.useFakeTimers();
    const worker = startWorker();
    const database = getDatabase();
    expect(vi.getTimerCount()).toBe(1);
    expect(database.isOpen).toBe(true);

    worker.stop();
    expect(vi.getTimerCount()).toBe(0);
    expect(database.isOpen).toBe(false);
    expect(() => worker.stop()).not.toThrow();
  });
});
