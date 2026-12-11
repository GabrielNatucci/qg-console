import { describe, expect, it } from 'vitest';
import {
  axisTicks,
  bucketPercent,
  describeAvailability,
  describeBucket,
  formatPercent,
  overallPercent,
  type AvailabilityBucket
} from './availability';

const HALF_HOUR = 30 * 60_000;

describe('bucketPercent e overallPercent', () => {
  it('calcula a porcentagem de checagens online e trata intervalo vazio como lacuna', () => {
    expect(bucketPercent({ total: 4, online: 3 })).toBe(75);
    expect(bucketPercent({ total: 3, online: 0 })).toBe(0);
    expect(bucketPercent({ total: 0, online: 0 })).toBeNull();
    expect(overallPercent([{ total: 4, online: 3 }, { total: 0, online: 0 }, { total: 4, online: 4 }])).toBe(87.5);
    expect(overallPercent([{ total: 0, online: 0 }])).toBeNull();
  });
});

describe('formatPercent', () => {
  it('usa vírgula e arredonda para baixo, para uma falha nunca virar 100%', () => {
    expect(formatPercent(100)).toBe('100%');
    expect(formatPercent(99.99)).toBe('99,9%');
    expect(formatPercent(87.5)).toBe('87,5%');
    expect(formatPercent(0)).toBe('0%');
  });
});

describe('axisTicks', () => {
  it('posiciona 00:00, 06:00, 12:00 e 18:00 no horário real dentro da janela', () => {
    // Janela de 24 h terminando às 15:00 de São Paulo (18:00 UTC).
    const end = Date.UTC(2026, 11, 11, 18, 0);
    const ticks = axisTicks({ start: end - 48 * HALF_HOUR, end, bucketMs: HALF_HOUR }, 'America/Sao_Paulo');
    expect(ticks).toEqual([
      { label: '18:00', position: 3 / 24 },
      { label: '00:00', position: 9 / 24 },
      { label: '06:00', position: 15 / 24 },
      { label: '12:00', position: 21 / 24 }
    ]);
  });

  it('inclui a marca exatamente no início da janela', () => {
    const start = Date.UTC(2026, 11, 11, 0, 0);
    const ticks = axisTicks({ start, end: start + 48 * HALF_HOUR, bucketMs: HALF_HOUR }, 'UTC');
    expect(ticks.map((tick) => tick.label)).toEqual(['00:00', '06:00', '12:00', '18:00']);
    expect(ticks[0].position).toBe(0);
  });
});

describe('describeBucket', () => {
  const start = Date.UTC(2026, 11, 11, 17, 0);
  it('mostra o intervalo, a porcentagem e as checagens', () => {
    expect(describeBucket({ start, total: 20, online: 19 }, HALF_HOUR, 'America/Sao_Paulo')).toBe(
      '14:00–14:30: 95% online (19 de 20 checagens)'
    );
    expect(describeBucket({ start, total: 1, online: 1 }, HALF_HOUR, 'America/Sao_Paulo')).toBe(
      '14:00–14:30: 100% online (1 de 1 checagem)'
    );
  });

  it('marca intervalos sem amostras como sem dados', () => {
    expect(describeBucket({ start, total: 0, online: 0 }, HALF_HOUR, 'America/Sao_Paulo')).toBe('14:00–14:30: sem dados');
  });
});

describe('describeAvailability', () => {
  const bucket = (total: number, online: number): AvailabilityBucket => ({ start: 0, total, online });

  it('resume a disponibilidade, os intervalos com falhas e as lacunas', () => {
    expect(describeAvailability([bucket(4, 4), bucket(4, 2), bucket(0, 0), bucket(0, 0)])).toBe(
      'Disponibilidade nas últimas 24 h: 75% das checagens online. 1 intervalo de 30 min com falhas. 2 intervalos sem dados.'
    );
  });

  it('sem amostras diz que não há dados', () => {
    expect(describeAvailability([bucket(0, 0)])).toBe('Disponibilidade nas últimas 24 h: sem dados.');
  });
});
