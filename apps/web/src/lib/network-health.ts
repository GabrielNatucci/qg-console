import type { ServiceView } from '$lib/service-view';

/** Contagem dos cartões da grade por status, para a faixa Saúde da rede. */
export interface NetworkHealth {
  /** Resultado recente e online. */
  online: number;
  /** Resultado recente e offline. */
  offline: number;
  /** Todos os serviços do painel. */
  registered: number;
  /** Sem resultado ainda; não contam como online nem offline. */
  pending: number;
  /** Com a verificação desligada. */
  disabled: number;
  /** Com o último resultado antigo; não contam como online nem offline. */
  stale: number;
  /** Horário da checagem mais recente entre os serviços monitorados, ou `null`. */
  lastCheckedAt: number | null;
}

/**
 * Resume os serviços exibidos na grade. Usa o status já calculado para cada
 * cartão, então os contadores sempre batem com a grade.
 */
export function summarizeHealth(services: Pick<ServiceView, 'status' | 'checkedAt' | 'monitoring'>[]): NetworkHealth {
  const health: NetworkHealth = {
    online: 0,
    offline: 0,
    registered: services.length,
    pending: 0,
    disabled: 0,
    stale: 0,
    lastCheckedAt: null
  };
  for (const service of services) {
    health[service.status] += 1;
    if (service.monitoring && service.checkedAt !== null) {
      health.lastCheckedAt = Math.max(health.lastCheckedAt ?? 0, service.checkedAt);
    }
  }
  return health;
}

/** Contador com dois dígitos, como no design (`08`). */
export function formatCount(count: number) {
  return String(count).padStart(2, '0');
}

const plural = (count: number, singular: string, pluralForm: string) =>
  `${count} ${count === 1 ? singular : pluralForm}`;

/**
 * Serviços que ficam fora de Online e Offline, por exemplo
 * `1 pendente · 2 desatualizados`. Vazio quando não há nenhum.
 */
export function describeOthers(health: Pick<NetworkHealth, 'pending' | 'disabled' | 'stale'>) {
  return [
    health.pending > 0 && plural(health.pending, 'pendente', 'pendentes'),
    health.stale > 0 && plural(health.stale, 'desatualizado', 'desatualizados'),
    health.disabled > 0 && plural(health.disabled, 'desativado', 'desativados')
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Texto da última verificação no fuso de `timeZone` (o do navegador, por padrão):
 * `Última verificação às 14:32`, com a data quando não for hoje.
 */
export function describeLastCheck(lastCheckedAt: number | null, now: number, timeZone?: string) {
  if (lastCheckedAt === null) return 'Nenhuma verificação ainda';
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone }).format(
    lastCheckedAt
  );
  const date = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone });
  if (date.format(lastCheckedAt) === date.format(now)) return `Última verificação às ${time}`;
  // O ano só aparece quando não é o atual.
  const sameYear = date.format(lastCheckedAt).slice(-4) === date.format(now).slice(-4);
  const day = sameYear
    ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone }).format(lastCheckedAt)
    : date.format(lastCheckedAt);
  return `Última verificação em ${day} às ${time}`;
}
