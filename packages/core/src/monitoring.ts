import type { DatabaseSync } from 'node:sqlite';
import type { Service } from './services.js';

/** Intervalo padrão entre checagens de um serviço: 30 segundos. */
export const DEFAULT_CHECK_INTERVAL_MS = 30_000;

/** Tempo máximo padrão de uma checagem: 10 segundos. */
export const DEFAULT_CHECK_TIMEOUT_MS = 10_000;

/** Status exibido no cartão. */
export type ServiceStatus = 'online' | 'offline' | 'pending' | 'disabled' | 'stale';

/** Serviço na fila do worker. */
export interface CheckTarget {
  id: number;
  url: string;
  ignoreTlsErrors: boolean;
  /** Geração do serviço quando a checagem começou. */
  generation: number;
}

export interface CheckRecord {
  id: number;
  generation: number;
  online: boolean;
  latencyMs: number | null;
  checkedAt: number;
}

export interface WorkerStatus {
  intervalMs: number;
  timeoutMs: number;
  startedAt: number;
}

/**
 * Idade a partir da qual um resultado é considerado antigo: três intervalos mais
 * o timeout, o que tolera duas checagens perdidas ou atrasadas.
 */
export function staleAfterMs(status: Pick<WorkerStatus, 'intervalMs' | 'timeoutMs'> | undefined) {
  const intervalMs = status?.intervalMs ?? DEFAULT_CHECK_INTERVAL_MS;
  const timeoutMs = status?.timeoutMs ?? DEFAULT_CHECK_TIMEOUT_MS;
  return 3 * intervalMs + timeoutMs;
}

/** Status do cartão a partir do último resultado salvo. */
export function serviceStatus(
  service: Pick<Service, 'monitoring' | 'online' | 'checkedAt'>,
  now: number,
  staleAfter: number
): ServiceStatus {
  if (!service.monitoring) return 'disabled';
  if (service.online === null || service.checkedAt === null) return 'pending';
  if (now - service.checkedAt > staleAfter) return 'stale';
  return service.online ? 'online' : 'offline';
}

/**
 * Serviços monitorados cuja última checagem terminou antes de `checkedBefore`
 * (ou que nunca foram checados), dos mais atrasados para os mais recentes.
 * `exclude` são os ids que já estão em checagem.
 */
export function listDueChecks(
  database: DatabaseSync,
  checkedBefore: number,
  limit: number,
  exclude: number[] = []
): CheckTarget[] {
  if (limit <= 0) return [];
  const rows = database
    .prepare(
      `SELECT id, url, ignore_tls_errors, check_generation FROM services
       WHERE monitoring = 1
         AND (checked_at IS NULL OR checked_at <= ?)
         AND id NOT IN (SELECT value FROM json_each(?))
       ORDER BY checked_at IS NOT NULL, checked_at, id
       LIMIT ?`
    )
    .all(checkedBefore, JSON.stringify(exclude), limit) as {
    id: number;
    url: string;
    ignore_tls_errors: number;
    check_generation: number;
  }[];
  return rows.map((row) => ({
    id: row.id,
    url: row.url,
    ignoreTlsErrors: row.ignore_tls_errors === 1,
    generation: row.check_generation
  }));
}

/**
 * Indica se uma checagem iniciada na geração `generation` ainda vale: o serviço
 * existe, continua monitorado e não mudou de URL nem de opção de TLS.
 */
export function isCheckCurrent(database: DatabaseSync, id: number, generation: number) {
  return (
    database
      .prepare('SELECT 1 FROM services WHERE id = ? AND check_generation = ? AND monitoring = 1')
      .get(id, generation) !== undefined
  );
}

/**
 * Grava o resultado de uma checagem, se ela ainda valer (veja `isCheckCurrent`),
 * e guarda uma amostra no histórico de disponibilidade. Devolve `false` quando o
 * resultado foi descartado.
 */
export function recordCheck(database: DatabaseSync, record: CheckRecord) {
  database.exec('BEGIN IMMEDIATE');
  try {
    const { changes } = database
      .prepare(
        `UPDATE services SET online = ?, latency_ms = ?, checked_at = ?
         WHERE id = ? AND check_generation = ? AND monitoring = 1`
      )
      .run(Number(record.online), record.latencyMs, record.checkedAt, record.id, record.generation);
    if (changes > 0) {
      database
        .prepare('INSERT INTO check_samples (service_id, checked_at, online) VALUES (?, ?, ?)')
        .run(record.id, record.checkedAt, Number(record.online));
    }
    database.exec('COMMIT');
    return changes > 0;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

/** Registra a configuração do worker que acabou de iniciar. */
export function setWorkerStatus(database: DatabaseSync, status: WorkerStatus) {
  database
    .prepare(
      `INSERT INTO worker_status (id, interval_ms, timeout_ms, started_at) VALUES (1, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET interval_ms = excluded.interval_ms,
         timeout_ms = excluded.timeout_ms, started_at = excluded.started_at`
    )
    .run(status.intervalMs, status.timeoutMs, status.startedAt);
}

export function getWorkerStatus(database: DatabaseSync): WorkerStatus | undefined {
  const row = database.prepare('SELECT interval_ms, timeout_ms, started_at FROM worker_status WHERE id = 1').get() as
    | { interval_ms: number; timeout_ms: number; started_at: number }
    | undefined;
  return row && { intervalMs: row.interval_ms, timeoutMs: row.timeout_ms, startedAt: row.started_at };
}
