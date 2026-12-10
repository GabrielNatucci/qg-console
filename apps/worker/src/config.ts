import { DEFAULT_CHECK_INTERVAL_MS, DEFAULT_CHECK_TIMEOUT_MS } from '@qg/core';

export interface WorkerConfig {
  intervalMs: number;
  timeoutMs: number;
  concurrency: number;
}

export const DEFAULT_CONCURRENCY = 5;

function readNumber(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number,
  warn: (message: string) => void
) {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    warn(`[qg-worker] ${name}=${raw} é inválido (use um inteiro de ${min} a ${max}). Usando ${fallback}.`);
    return fallback;
  }
  return value;
}

/**
 * Lê a configuração das variáveis de ambiente:
 * `QG_CHECK_INTERVAL` (segundos, 5 a 3600, padrão 30),
 * `QG_CHECK_TIMEOUT` (segundos, 1 a 60, padrão 10, nunca maior que o intervalo) e
 * `QG_CHECK_CONCURRENCY` (1 a 50, padrão 5). Valores inválidos viram o padrão.
 */
export function readConfig(env: NodeJS.ProcessEnv = process.env, warn = console.warn): WorkerConfig {
  const interval = readNumber(env, 'QG_CHECK_INTERVAL', DEFAULT_CHECK_INTERVAL_MS / 1000, 5, 3600, warn);
  let timeout = readNumber(env, 'QG_CHECK_TIMEOUT', DEFAULT_CHECK_TIMEOUT_MS / 1000, 1, 60, warn);
  if (timeout > interval) {
    warn(`[qg-worker] QG_CHECK_TIMEOUT maior que o intervalo. Usando ${interval} s.`);
    timeout = interval;
  }
  const concurrency = readNumber(env, 'QG_CHECK_CONCURRENCY', DEFAULT_CONCURRENCY, 1, 50, warn);
  return { intervalMs: interval * 1000, timeoutMs: timeout * 1000, concurrency };
}
