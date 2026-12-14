import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export * from './appearance.js';
export * from './auth.js';
export * from './dashboards.js';
export * from './history.js';
export * from './icons.js';
export * from './layout.js';
export * from './monitoring.js';
export * from './resources.js';
export * from './services.js';
export * from './widgets.js';

export const migrations = [
  '001_services.sql',
  '002_admin_sessions.sql',
  '003_dashboards.sql',
  '004_monitoring.sql',
  '005_check_history.sql',
  '006_dashboard_layout.sql',
  '007_service_groups_icons.sql',
  '008_dashboard_appearance.sql',
  '009_dashboard_widgets.sql',
  '010_drop_service_groups.sql',
  '011_app_theme.sql',
  '012_server_resources.sql'
];

let database: DatabaseSync | undefined;

/** Abre o banco em `path`, aplicando as migrações pendentes. */
export function openDatabase(path: string) {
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
    // Fora da transação: o SQLite ignora a mudança dentro dela. As migrações rodam
    // sem a checagem, o que permite recriar tabelas referenciadas.
    connection.exec('PRAGMA foreign_keys = ON;');
  } catch (error) {
    connection.close();
    throw error;
  }
  return connection;
}

/** Conexão compartilhada do processo, no caminho de `DATABASE_PATH`. */
export function getDatabase() {
  database ??= openDatabase(process.env.DATABASE_PATH ?? 'data/qg-console.sqlite');
  return database;
}

/** Fecha a conexão compartilhada, se estiver aberta. */
export function closeDatabase() {
  database?.close();
  database = undefined;
}
