import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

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
