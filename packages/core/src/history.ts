import type { DatabaseSync } from 'node:sqlite';

/** Duração de cada intervalo do gráfico de disponibilidade: 30 minutos. */
export const AVAILABILITY_BUCKET_MS = 30 * 60_000;

/** Janela do gráfico de disponibilidade: 24 horas. */
export const AVAILABILITY_WINDOW_MS = 24 * 60 * 60_000;

/** Por quanto tempo as amostras de checagem ficam guardadas: 7 dias. */
export const CHECK_HISTORY_RETENTION_MS = 7 * 24 * 60 * 60_000;

/** Checagens concluídas em um intervalo do gráfico. */
export interface AvailabilityBucket {
  /** Início do intervalo, em milissegundos desde a época Unix. */
  start: number;
  /** Fim do intervalo (exclusivo, exceto no último, que termina agora). */
  end: number;
  /** Checagens concluídas no intervalo; 0 é uma lacuna (sem amostras). */
  total: number;
  /** Quantas dessas checagens tiveram resultado online. */
  online: number;
}

/** Disponibilidade agregada de um painel nas últimas 24 horas. */
export interface Availability {
  /** Início da janela: exatamente 24 horas antes de `end`. */
  start: number;
  /** Fim da janela: o momento da consulta. */
  end: number;
  bucketMs: number;
  /** Os intervalos em ordem, do mais antigo ao atual, inclusive os vazios. */
  buckets: AvailabilityBucket[];
}

/**
 * Agrega as checagens dos serviços do painel nas últimas 24 horas, em intervalos
 * de 30 minutos alinhados ao relógio (`:00` e `:30`). O primeiro e o último
 * intervalos são parciais quando `now` não cai num limite: a janela cobre
 * exatamente de `now - 24 h` até `now`.
 */
export function getAvailability(database: DatabaseSync, dashboardId: number, now: number): Availability {
  const bucketMs = AVAILABILITY_BUCKET_MS;
  const end = now;
  const start = end - AVAILABILITY_WINDOW_MS;
  const aligned = Math.floor(start / bucketMs) * bucketMs;
  const buckets: AvailabilityBucket[] = [];
  for (let bucketStart = aligned; bucketStart <= end; bucketStart += bucketMs) {
    const bucketEnd = Math.min(bucketStart + bucketMs, end);
    // Um limite exatamente em `now` não abre um intervalo vazio.
    if (bucketStart === end && buckets.length > 0) break;
    buckets.push({ start: Math.max(bucketStart, start), end: bucketEnd, total: 0, online: 0 });
  }
  const rows = database
    .prepare(
      `SELECT CAST((sample.checked_at - :aligned) / :bucket AS INTEGER) AS bucket,
         count(*) AS total, sum(sample.online) AS online
       FROM services
       JOIN check_samples AS sample ON sample.service_id = services.id
         AND sample.checked_at >= :start AND sample.checked_at <= :end
       WHERE services.dashboard_id = :dashboard
       GROUP BY bucket`
    )
    .all({ aligned, start, end, bucket: bucketMs, dashboard: dashboardId }) as {
    bucket: number;
    total: number;
    online: number;
  }[];
  for (const row of rows) {
    // Uma amostra exatamente em `now`, num limite, entra no último intervalo.
    const bucket = buckets[Math.min(row.bucket, buckets.length - 1)];
    bucket.total += row.total;
    bucket.online += row.online;
  }
  return { start, end, bucketMs, buckets };
}

/** Apaga as amostras de checagem anteriores a `before`. Devolve quantas apagou. */
export function pruneCheckSamples(database: DatabaseSync, before: number) {
  return Number(database.prepare('DELETE FROM check_samples WHERE checked_at < ?').run(before).changes);
}
