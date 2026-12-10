import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const CHECK_INTERVAL_MS = 60_000;

interface Service {
  id: number;
  name: string;
  url: string;
  monitoring: 0 | 1;
  online: 0 | 1 | null;
  latency_ms: number | null;
  checked_at: number | null;
}

const migrations = ['001_services.sql'];
let database: DatabaseSync | undefined;

export function getDatabase() {
  if (database) return database;

  const path = process.env.DATABASE_PATH ?? 'data/qg-console.sqlite';
  mkdirSync(dirname(path), { recursive: true });
  const connection = new DatabaseSync(path);
  try {
    connection.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; BEGIN IMMEDIATE;');
    const { user_version: version } = connection.prepare('PRAGMA user_version').get() as {
      user_version: number;
    };
    if (version > migrations.length) throw new Error('Versão do banco incompatível');
    for (const migration of migrations.slice(version)) {
      connection.exec(readFileSync(new URL(`../migrations/${migration}`, import.meta.url), 'utf8'));
    }
    connection.exec(`PRAGMA user_version = ${migrations.length}; COMMIT;`);
  } catch (error) {
    connection.close();
    throw error;
  }
  database = connection;
  return database;
}

export function listServices() {
  return getDatabase().prepare('SELECT * FROM services ORDER BY name, id').all() as unknown as Service[];
}

export function addService(name: string, url: string, monitoring: boolean) {
  getDatabase()
    .prepare('INSERT INTO services (name, url, monitoring) VALUES (?, ?, ?)')
    .run(name, url, Number(monitoring));
}

export function getMonitoredService(id: number) {
  return getDatabase()
    .prepare('SELECT id, url FROM services WHERE id = ? AND monitoring = 1')
    .get(id) as { id: number; url: string } | undefined;
}

export function saveCheck(id: number, online: boolean, latencyMs: number, checkedAt: number) {
  getDatabase()
    .prepare(`UPDATE services SET online = ?, latency_ms = ?, checked_at = ?
              WHERE id = ? AND monitoring = 1 AND (checked_at IS NULL OR checked_at <= ?)`)
    .run(Number(online), latencyMs, checkedAt, id, checkedAt);
}
