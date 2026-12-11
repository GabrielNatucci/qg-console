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
  // A margem evita que erros de ponto flutuante (29 / 100 * 100 = 28,999…) caiam uma casa.
  const value = Math.floor(percent * 10 + 1e-9) / 10;
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value)}%`;
}

const timeFormat = (timeZone?: string) =>
  new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone });

/** Rótulo do eixo do gráfico, em fração da largura (0 = início, 1 = fim). */
export interface AxisTick {
  /** Horário da marca, em milissegundos desde a época Unix (único, serve de chave). */
  time: number;
  label: string;
  position: number;
}

/** Passo da busca pelas marcas: todo fuso horário em uso tem deslocamento múltiplo de 15 min. */
const TICK_STEP_MS = 15 * 60_000;

/**
 * Marcas de 00:00, 06:00, 12:00 e 18:00 (no fuso de `timeZone`, o do navegador por
 * padrão) que caem dentro da janela, na posição real de cada horário.
 */
export function axisTicks(availability: Pick<Availability, 'start' | 'end'>, timeZone?: string) {
  const { start, end } = availability;
  const format = timeFormat(timeZone);
  const ticks: AxisTick[] = [];
  for (let time = Math.ceil(start / TICK_STEP_MS) * TICK_STEP_MS; time < end; time += TICK_STEP_MS) {
    const label = format.format(time);
    if (['00:00', '06:00', '12:00', '18:00'].includes(label)) {
      ticks.push({ time, label, position: (time - start) / (end - start) });
    }
  }
  return ticks;
}

const plural = (count: number, singular: string, pluralForm: string) =>
  `${count} ${count === 1 ? singular : pluralForm}`;

/** Formatos de um fuso, reaproveitados entre chamadas (`undefined` é o fuso do navegador). */
interface ZoneFormats {
  time: Intl.DateTimeFormat;
  date: Intl.DateTimeFormat;
  offsetName: Intl.DateTimeFormat;
  wallClock: Intl.DateTimeFormat;
}

const zoneFormats = new Map<string | undefined, ZoneFormats>();

function formatsFor(timeZone?: string): ZoneFormats {
  let formats = zoneFormats.get(timeZone);
  if (!formats) {
    formats = {
      time: timeFormat(timeZone),
      date: new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone }),
      offsetName: new Intl.DateTimeFormat('pt-BR', { timeZoneName: 'shortOffset', timeZone }),
      wallClock: new Intl.DateTimeFormat('en-US', {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
        hourCycle: 'h23',
        timeZone
      })
    };
    zoneFormats.set(timeZone, formats);
  }
  return formats;
}

/** Deslocamento do fuso em `time`, em milissegundos (horário local − UTC). */
function zoneOffset(formats: ZoneFormats, time: number) {
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(formats.wallClock.formatToParts(time).find((item) => item.type === type)?.value);
  const second = Math.floor(time / 1000) * 1000;
  const wall = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'));
  return wall - second;
}

/** Nome curto do deslocamento: `GMT-4`, `GMT+5:45`. */
function offsetName(formats: ZoneFormats, time: number) {
  return formats.offsetName.formatToParts(time).find((part) => part.type === 'timeZoneName')?.value ?? '';
}

/** Distância maior que qualquer mudança de deslocamento em uso (a maior é de 2 h). */
const TRANSITION_SEARCH_MS = 3 * 60 * 60_000;

/**
 * O horário local de `time` acontece duas vezes (o relógio volta no fim do
 * horário de verão)? Procura o outro instante com o mesmo horário local usando
 * o deslocamento de antes e de depois.
 */
function isRepeatedWallTime(formats: ZoneFormats, time: number) {
  const offset = zoneOffset(formats, time);
  for (const probe of [time - TRANSITION_SEARCH_MS, time + TRANSITION_SEARCH_MS]) {
    const other = zoneOffset(formats, probe);
    if (other === offset) continue;
    const twin = time + offset - other;
    if (twin !== time && zoneOffset(formats, twin) === other) return true;
  }
  return false;
}

interface RangeParts {
  start: string;
  end: string;
  startOffset: string;
  endOffset: string;
  /** Algum extremo é um horário repetido ou o deslocamento muda dentro do intervalo. */
  ambiguous: boolean;
  date: string;
}

function rangeParts(bucket: Pick<AvailabilityBucket, 'start' | 'end'>, formats: ZoneFormats): RangeParts {
  const startOffset = offsetName(formats, bucket.start);
  const endOffset = offsetName(formats, bucket.end);
  return {
    start: formats.time.format(bucket.start),
    end: formats.time.format(bucket.end),
    startOffset,
    endOffset,
    ambiguous:
      startOffset !== endOffset || isRepeatedWallTime(formats, bucket.start) || isRepeatedWallTime(formats, bucket.end),
    date: formats.date.format(bucket.start)
  };
}

function joinRange(parts: RangeParts, { offset = parts.ambiguous, date = false } = {}) {
  let range = `${parts.start}–${parts.end}`;
  if (parts.startOffset !== parts.endOffset) {
    range = `${parts.start} (${parts.startOffset})–${parts.end} (${parts.endOffset})`;
  } else if (offset) {
    range = `${range} (${parts.startOffset})`;
  }
  return date ? `${parts.date} ${range}` : range;
}

/**
 * Horário de um intervalo: `14:00–14:30`. Quando um extremo é um horário que se
 * repete (fim do horário de verão) ou o deslocamento muda no meio do intervalo,
 * o rótulo leva o deslocamento: `01:00–01:30 (GMT-4)`, `01:30 (GMT-4)–01:00 (GMT-5)`.
 */
export function bucketRange(bucket: Pick<AvailabilityBucket, 'start' | 'end'>, timeZone?: string) {
  return joinRange(rangeParts(bucket, formatsFor(timeZone)));
}

/** Índices dos rótulos que aparecem mais de uma vez. */
function repeated(labels: string[]) {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return new Set(labels.flatMap((label, index) => ((counts.get(label) ?? 0) > 1 ? [index] : [])));
}

/**
 * Horários dos intervalos, como `bucketRange`, sem rótulos repetidos: o mesmo
 * horário em dias com deslocamentos diferentes leva o deslocamento e, se ainda
 * assim repetir, o dia (`01/11 14:00–14:30`).
 */
export function bucketRanges(buckets: Pick<AvailabilityBucket, 'start' | 'end'>[], timeZone?: string) {
  const formats = formatsFor(timeZone);
  const parts = buckets.map((bucket) => rangeParts(bucket, formats));
  let ranges = parts.map((part) => joinRange(part));
  let clashes = repeated(ranges);
  ranges = ranges.map((range, index) => (clashes.has(index) ? joinRange(parts[index], { offset: true }) : range));
  clashes = repeated(ranges);
  return ranges.map((range, index) => (clashes.has(index) ? joinRange(parts[index], { date: true }) : range));
}

/** Checagens de um intervalo: `19 de 20 checagens online`, ou `sem dados`. */
export function describeChecks(bucket: Pick<AvailabilityBucket, 'total' | 'online'>) {
  if (bucket.total === 0) return 'sem dados';
  return `${bucket.online} de ${plural(bucket.total, 'checagem online', 'checagens online')}`;
}

/** Dica de um intervalo do gráfico: `14:00–14:30: 95% online (19 de 20 checagens online)`. */
export function describeBucket(bucket: AvailabilityBucket, timeZone?: string, range = bucketRange(bucket, timeZone)) {
  const percent = bucketPercent(bucket);
  if (percent === null) return `${range}: sem dados`;
  return `${range}: ${formatPercent(percent)} online (${describeChecks(bucket)})`;
}

/** Resumo do gráfico para leitores de tela. */
export function describeAvailability(buckets: AvailabilityBucket[]) {
  const percent = overallPercent(buckets);
  if (percent === null) return 'Disponibilidade nas últimas 24 h: sem dados.';
  const gaps = buckets.filter((bucket) => bucket.total === 0).length;
  const failing = buckets.filter((bucket) => bucket.total > 0 && bucket.online < bucket.total).length;
  const parts = [`Disponibilidade nas últimas 24 h: ${formatPercent(percent)} das checagens online.`];
  if (failing > 0) parts.push(`${plural(failing, 'intervalo', 'intervalos')} com falhas.`);
  if (gaps > 0) parts.push(`${plural(gaps, 'intervalo', 'intervalos')} sem dados.`);
  return parts.join(' ');
}
