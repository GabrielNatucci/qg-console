import { describe, expect, it } from 'vitest';
import {
  axisTicks,
  bucketPercent,
  bucketRanges,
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
    expect(formatPercent((29 / 100) * 100)).toBe('29%');
    expect(formatPercent((57 / 100) * 100)).toBe('57%');
  });
});

describe('axisTicks', () => {
  it('posiciona 00:00, 06:00, 12:00 e 18:00 no horário real dentro da janela', () => {
    // Janela de 24 h terminando às 15:00 de São Paulo (18:00 UTC).
    const end = Date.UTC(2026, 11, 11, 18, 0);
    const ticks = axisTicks({ start: end - 48 * HALF_HOUR, end }, 'America/Sao_Paulo');
    expect(ticks.map(({ label, position }) => ({ label, position }))).toEqual([
      { label: '18:00', position: 3 / 24 },
      { label: '00:00', position: 9 / 24 },
      { label: '06:00', position: 15 / 24 },
      { label: '12:00', position: 21 / 24 }
    ]);
    expect(ticks[0].time).toBe(Date.UTC(2026, 11, 10, 21, 0));
  });

  it('inclui a marca exatamente no início da janela', () => {
    const start = Date.UTC(2026, 11, 11, 0, 0);
    const ticks = axisTicks({ start, end: start + 48 * HALF_HOUR }, 'UTC');
    expect(ticks.map((tick) => tick.label)).toEqual(['00:00', '06:00', '12:00', '18:00']);
    expect(ticks[0].position).toBe(0);
  });

  it('encontra as marcas em fusos com deslocamento de 45 minutos', () => {
    const end = Date.UTC(2026, 11, 11, 14, 40);
    const ticks = axisTicks({ start: end - 48 * HALF_HOUR, end }, 'Asia/Kathmandu');
    expect(ticks.map((tick) => tick.label).sort()).toEqual(['00:00', '06:00', '12:00', '18:00']);
  });

  it('dá horários distintos a uma meia-noite repetida (fim do horário de verão)', () => {
    // Em Cuba, o relógio volta de 01:00 para 00:00 em 1º/11/2026.
    const end = Date.UTC(2026, 10, 1, 16, 0);
    const ticks = axisTicks({ start: end - 48 * HALF_HOUR, end }, 'America/Havana');
    const midnights = ticks.filter((tick) => tick.label === '00:00');
    expect(midnights).toHaveLength(2);
    expect(new Set(ticks.map((tick) => tick.time)).size).toBe(ticks.length);
  });
});

describe('describeBucket', () => {
  const start = Date.UTC(2026, 11, 11, 17, 0);
  const end = start + HALF_HOUR;
  it('mostra o intervalo, a porcentagem e as checagens', () => {
    expect(describeBucket({ start, end, total: 20, online: 19 }, 'America/Sao_Paulo')).toBe(
      '14:00–14:30: 95% online (19 de 20 checagens online)'
    );
    expect(describeBucket({ start, end, total: 1, online: 1 }, 'America/Sao_Paulo')).toBe(
      '14:00–14:30: 100% online (1 de 1 checagem online)'
    );
  });

  it('usa o fim real de um intervalo parcial', () => {
    expect(describeBucket({ start, end: start + 10 * 60_000, total: 0, online: 0 }, 'America/Sao_Paulo')).toBe(
      '14:00–14:10: sem dados'
    );
  });
});

describe('bucketRanges', () => {
  it('mostra o deslocamento só nos horários repetidos do fim do horário de verão', () => {
    // Em Cuba, 00:00–01:00 acontece duas vezes em 1º/11/2026 (04:00 e 05:00 UTC).
    const starts = [Date.UTC(2026, 10, 1, 3, 30), Date.UTC(2026, 10, 1, 4, 0), Date.UTC(2026, 10, 1, 5, 0)];
    const ranges = bucketRanges(
      starts.map((start) => ({ start, end: start + HALF_HOUR })),
      'America/Havana'
    );
    expect(ranges[0]).toBe('23:30–00:00');
    expect(ranges[1]).toMatch(/^00:00–00:30 \(GMT-4\)$/);
    expect(ranges[2]).toMatch(/^00:00–00:30 \(GMT-5\)$/);
  });

  it('sem repetição, mostra só o horário', () => {
    const start = Date.UTC(2026, 11, 11, 17, 0);
    expect(bucketRanges([{ start, end: start + HALF_HOUR }], 'America/Sao_Paulo')).toEqual(['14:00–14:30']);
  });
});

describe('describeAvailability', () => {
  const bucket = (total: number, online: number): AvailabilityBucket => ({ start: 0, end: HALF_HOUR, total, online });

  it('resume a disponibilidade, os intervalos com falhas e as lacunas', () => {
    expect(describeAvailability([bucket(4, 4), bucket(4, 2), bucket(0, 0), bucket(0, 0)])).toBe(
      'Disponibilidade nas últimas 24 h: 75% das checagens online. 1 intervalo com falhas. 2 intervalos sem dados.'
    );
  });

  it('sem amostras diz que não há dados', () => {
    expect(describeAvailability([bucket(0, 0)])).toBe('Disponibilidade nas últimas 24 h: sem dados.');
  });
});
