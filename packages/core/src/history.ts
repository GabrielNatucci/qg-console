import type { DatabaseSync } from 'node:sqlite';

/** Duração de cada intervalo do gráfico de disponibilidade: 30 minutos. */
export const AVAILABILITY_BUCKET_MS = 30 * 60_000;

/** Intervalos no gráfico: 48 de 30 minutos, ou 24 horas. */
export const AVAILABILITY_BUCKETS = 48;

/** Por quanto tempo as amostras de checagem ficam guardadas: 7 dias. */
export const CHECK_HISTORY_RETENTION_MS = 7 * 24 * 60 * 60_000;

/** Checagens concluídas em um intervalo do gráfico. */
export interface AvailabilityBucket {
  /** Início do intervalo, em milissegundos desde a época Unix. */
  start: number;
  /** Checagens concluídas no intervalo; 0 é uma lacuna (sem amostras). */
  total: number;
  /** Quantas dessas checagens tiveram resultado online. */
  online: number;
}

/** Disponibilidade agregada de um painel nas últimas 24 horas. */
export interface Availability {
  /** Início do primeiro intervalo. */
  start: number;
  /** Fim do último intervalo (o intervalo atual, ainda em andamento). */
  end: number;
  bucketMs: number;
  /** Os intervalos em ordem, do mais antigo ao atual, inclusive os vazios. */
  buckets: AvailabilityBucket[];
}

/**
 * Agrega as checagens dos serviços do painel em intervalos de 30 minutos
 * alinhados ao relógio (`:00` e `:30`), terminando no intervalo atual.
 */
export function getAvailability(database: DatabaseSync, dashboardId: number, now: number): Availability {
  const bucketMs = AVAILABILITY_BUCKET_MS;
  const end = Math.floor(now / bucketMs) * bucketMs + bucketMs;
  const start = end - AVAILABILITY_BUCKETS * bucketMs;
  const rows = database
    .prepare(
      `SELECT CAST((sample.checked_at - :start) / :bucket AS INTEGER) AS bucket, count(*) AS total, sum(sample.online) AS online
       FROM services
       JOIN check_samples AS sample ON sample.service_id = services.id
         AND sample.checked_at >= :start AND sample.checked_at < :end
       WHERE services.dashboard_id = :dashboard
       GROUP BY bucket`
    )
    .all({ start, end, bucket: bucketMs, dashboard: dashboardId }) as {
    bucket: number;
    total: number;
    online: number;
  }[];
  const buckets: AvailabilityBucket[] = Array.from({ length: AVAILABILITY_BUCKETS }, (_, index) => ({
    start: start + index * bucketMs,
    total: 0,
    online: 0
  }));
  for (const row of rows) {
    const bucket = buckets[row.bucket];
    if (!bucket) continue;
    bucket.total = row.total;
    bucket.online = row.online;
  }
  return { start, end, bucketMs, buckets };
}

/** Apaga as amostras de checagem anteriores a `before`. Devolve quantas apagou. */
export function pruneCheckSamples(database: DatabaseSync, before: number) {
  return Number(database.prepare('DELETE FROM check_samples WHERE checked_at < ?').run(before).changes);
}
