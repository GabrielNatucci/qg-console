import type { Availability, AvailabilityBucket } from '@qg/core';

export type { Availability, AvailabilityBucket };

/** Porcentagem de checagens online no intervalo, ou `null` se não houve checagens (lacuna). */
export function bucketPercent(bucket: Pick<AvailabilityBucket, 'total' | 'online'>) {
  return bucket.total === 0 ? null : (bucket.online / bucket.total) * 100;
}

/** Disponibilidade de todas as checagens da janela, ou `null` se não houve nenhuma. */
export function overallPercent(buckets: Pick<AvailabilityBucket, 'total' | 'online'>[]) {
  let total = 0;
  let online = 0;
  for (const bucket of buckets) {
    total += bucket.total;
    online += bucket.online;
  }
  return bucketPercent({ total, online });
}

/**
 * Porcentagem com no máximo uma casa decimal, arredondada para baixo para que
 * uma única falha nunca apareça como 100%: `99,9%`, `100%`.
 */
export function formatPercent(percent: number) {
  const value = Math.floor(percent * 10) / 10;
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value)}%`;
}

const timeFormat = (timeZone?: string) =>
  new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone });

/** Rótulo do eixo do gráfico, em fração da largura (0 = início, 1 = fim). */
export interface AxisTick {
  label: string;
  position: number;
}

/**
 * Marcas de 00:00, 06:00, 12:00 e 18:00 (no fuso de `timeZone`, o do navegador por
 * padrão) que caem dentro da janela, na posição real de cada horário.
 */
export function axisTicks(availability: Pick<Availability, 'start' | 'end' | 'bucketMs'>, timeZone?: string) {
  const { start, end, bucketMs } = availability;
  const format = timeFormat(timeZone);
  const ticks: AxisTick[] = [];
  // Os intervalos começam em :00 ou :30, então toda hora cheia é um limite de intervalo.
  for (let time = start; time < end; time += bucketMs) {
    const label = format.format(time);
    if (['00:00', '06:00', '12:00', '18:00'].includes(label)) {
      ticks.push({ label, position: (time - start) / (end - start) });
    }
  }
  return ticks;
}

const plural = (count: number, singular: string, pluralForm: string) =>
  `${count} ${count === 1 ? singular : pluralForm}`;

/** Dica de um intervalo do gráfico: `14:00–14:30: 95% online (19 de 20 checagens)`. */
export function describeBucket(bucket: AvailabilityBucket, bucketMs: number, timeZone?: string) {
  const format = timeFormat(timeZone);
  const range = `${format.format(bucket.start)}–${format.format(bucket.start + bucketMs)}`;
  const percent = bucketPercent(bucket);
  if (percent === null) return `${range}: sem dados`;
  return `${range}: ${formatPercent(percent)} online (${bucket.online} de ${plural(bucket.total, 'checagem', 'checagens')})`;
}

/** Resumo do gráfico para leitores de tela. */
export function describeAvailability(buckets: AvailabilityBucket[]) {
  const percent = overallPercent(buckets);
  if (percent === null) return 'Disponibilidade nas últimas 24 h: sem dados.';
  const gaps = buckets.filter((bucket) => bucket.total === 0).length;
  const failing = buckets.filter((bucket) => bucket.total > 0 && bucket.online < bucket.total).length;
  const parts = [`Disponibilidade nas últimas 24 h: ${formatPercent(percent)} das checagens online.`];
  if (failing > 0) parts.push(`${plural(failing, 'intervalo', 'intervalos')} de 30 min com falhas.`);
  if (gaps > 0) parts.push(`${plural(gaps, 'intervalo', 'intervalos')} sem dados.`);
  return parts.join(' ');
}
