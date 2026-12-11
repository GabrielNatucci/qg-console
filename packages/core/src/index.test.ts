import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeDatabase, getDatabase, migrations, openDatabase } from './index.js';

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-core-'));
});

afterEach(() => {
  closeDatabase();
  delete process.env.DATABASE_PATH;
  rmSync(directory, { recursive: true, force: true });
});

function userVersion(database: DatabaseSync) {
  return (database.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
}

function tables(database: DatabaseSync) {
  return (
    database
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
  ).map((row) => row.name);
}

describe('openDatabase', () => {
  it('aplica todas as migrações em um banco novo, criando o diretório', () => {
    const database = openDatabase(join(directory, 'nested', 'qg.sqlite'));
    try {
      expect(userVersion(database)).toBe(migrations.length);
      expect(tables(database)).toContain('services');
    } finally {
      database.close();
    }
  });

  it('é idempotente: reabrir não reaplica migrações nem perde dados', () => {
    const path = join(directory, 'qg.sqlite');
    const first = openDatabase(path);
    first
      .prepare('INSERT INTO services (dashboard_id, position, name, url) VALUES (1, 0, ?, ?)')
      .run('Jellyfin', 'http://jellyfin.lan');
    first.close();

    const second = openDatabase(path);
    try {
      expect(userVersion(second)).toBe(migrations.length);
      expect(second.prepare('SELECT name FROM services').all()).toEqual([{ name: 'Jellyfin' }]);
    } finally {
      second.close();
    }
  });

  it('recusa um banco com versão maior que a conhecida', () => {
    const path = join(directory, 'qg.sqlite');
    const future = new DatabaseSync(path);
    future.exec(`PRAGMA user_version = ${migrations.length + 1}`);
    future.close();

    expect(() => openDatabase(path)).toThrow('Versão do banco incompatível');

    // O banco continua intacto e a conexão recusada não segura o bloqueio de escrita.
    const check = new DatabaseSync(path);
    try {
      expect(userVersion(check)).toBe(migrations.length + 1);
      expect(tables(check)).toEqual([]);
      expect(() => check.exec('BEGIN IMMEDIATE; ROLLBACK;')).not.toThrow();
    } finally {
      check.close();
    }
  });
});

describe('getDatabase', () => {
  it('usa DATABASE_PATH e reaproveita a mesma conexão', () => {
    process.env.DATABASE_PATH = join(directory, 'env.sqlite');
    const database = getDatabase();
    expect(getDatabase()).toBe(database);
    // Compara caminhos canônicos: o diretório temporário pode passar por um link simbólico.
    expect(realpathSync(database.location()!)).toBe(realpathSync(process.env.DATABASE_PATH));
  });
});
