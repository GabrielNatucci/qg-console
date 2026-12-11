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

  it('leva os deslocamentos quando o relógio volta no meio do intervalo', () => {
    const transition = Date.UTC(2026, 10, 1, 5, 30);
    expect(describeBucket({ start: transition, end: transition + HALF_HOUR, total: 2, online: 2 }, 'America/New_York')).toBe(
      '01:30 (GMT-4)–01:00 (GMT-5): 100% online (2 de 2 checagens online)'
    );
  });
});

describe('bucketRanges', () => {
  const ranges = (starts: number[], timeZone: string, length = HALF_HOUR) =>
    bucketRanges(
      starts.map((start) => ({ start, end: start + length })),
      timeZone
    );

  it('mostra o deslocamento nos horários repetidos do fim do horário de verão', () => {
    // Em Cuba, 00:00–01:00 acontece duas vezes em 1º/11/2026 (04:00 e 05:00 UTC).
    const result = ranges(
      [Date.UTC(2026, 10, 1, 3, 0), Date.UTC(2026, 10, 1, 3, 30), Date.UTC(2026, 10, 1, 4, 0), Date.UTC(2026, 10, 1, 5, 0)],
      'America/Havana'
    );
    expect(result[0]).toBe('23:00–23:30');
    // O fim, 00:00, também se repete.
    expect(result[1]).toBe('23:30–00:00 (GMT-4)');
    expect(result[2]).toBe('00:00–00:30 (GMT-4)');
    expect(result[3]).toBe('00:00–00:30 (GMT-5)');
  });

  it('marca os extremos ambíguos e a volta do relógio em Nova York', () => {
    // O relógio volta de 02:00 (GMT-4) para 01:00 (GMT-5) às 06:00 UTC de 1º/11/2026.
    const starts = [4, 4.5, 5, 5.5, 6, 6.5, 7].map((hour) => Date.UTC(2026, 10, 1, 0, hour * 60));
    expect(ranges(starts, 'America/New_York')).toEqual([
      '00:00–00:30',
      '00:30–01:00 (GMT-4)',
      '01:00–01:30 (GMT-4)',
      '01:30 (GMT-4)–01:00 (GMT-5)',
      '01:00–01:30 (GMT-5)',
      '01:30–02:00 (GMT-5)',
      '02:00–02:30'
    ]);
  });

  it('marca o salto do relógio no início do horário de verão', () => {
    // Em Nova York, 02:00 (GMT-5) vira 03:00 (GMT-4) às 07:00 UTC de 8/3/2026.
    const starts = [6, 6.5, 7].map((hour) => Date.UTC(2026, 2, 8, 0, hour * 60));
    expect(ranges(starts, 'America/New_York')).toEqual(['01:00–01:30', '01:30 (GMT-5)–03:00 (GMT-4)', '03:00–03:30']);
  });

  it('distingue o mesmo horário em dias com deslocamentos diferentes', () => {
    // A janela de 24 h que atravessa o início do horário de verão cobre 25 h no relógio.
    const result = ranges([Date.UTC(2026, 2, 7, 20, 0), Date.UTC(2026, 2, 8, 19, 0)], 'America/New_York');
    expect(result).toEqual(['15:00–15:30 (GMT-5)', '15:00–15:30 (GMT-4)']);
  });

  it('distingue pelo dia quando o horário e o deslocamento se repetem', () => {
    const start = Date.UTC(2026, 11, 10, 17, 0);
    const result = ranges([start, start + 24 * 60 * 60_000], 'America/Sao_Paulo', 10 * 60_000);
    expect(result).toEqual(['10/12 14:00–14:10', '11/12 14:00–14:10']);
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
