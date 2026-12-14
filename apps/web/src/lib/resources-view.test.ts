import { RESOURCES_STALE_MS } from '@qg/core/resources';
import { describe, expect, it } from 'vitest';
import { ageResourcesView, formatGibibytes, formatPercent, toResourcesView } from './resources-view';

const GiB = 1024 ** 3;
const reading = {
  sampledAt: 10_000,
  cpuPercent: 34.4,
  cpuIssue: null,
  memory: { usedBytes: 6 * GiB, totalBytes: 16 * GiB },
  memoryIssue: null
};

describe('toResourcesView', () => {
  it('sem leitura, espera o worker; com leitura antiga, não mostra números', () => {
    expect(toResourcesView(undefined, 0)).toEqual({ state: 'waiting' });
    expect(toResourcesView(reading, 10_000 + RESOURCES_STALE_MS + 1)).toEqual({ state: 'stale' });
  });

  it('mostra CPU e a RAM em uso como porcentagem do total', () => {
    expect(toResourcesView(reading, 12_000)).toEqual({
      state: 'ok',
      ageMs: 2_000,
      cpu: { state: 'ok', percent: 34.4 },
      memory: { state: 'ok', percent: 37.5 },
      memoryBytes: { used: 6 * GiB, total: 16 * GiB }
    });
  });

  it('sem o /proc do host montado, indica a limitação', () => {
    const missing = { ...reading, cpuPercent: null, cpuIssue: 'missing', memory: null, memoryIssue: 'missing' } as const;
    expect(toResourcesView(missing, 10_000)).toEqual({ state: 'missing' });
  });

  it('cada métrica sem valor traz o motivo, e a CPU recém-iniciada aparece medindo', () => {
    const lxcfs = { ...reading, cpuPercent: null, memory: null, memoryIssue: 'lxcfs' } as const;
    expect(toResourcesView(lxcfs, 10_000)).toEqual({
      state: 'ok',
      ageMs: 0,
      cpu: { state: 'measuring' },
      memory: { state: 'issue', issue: 'lxcfs' },
      memoryBytes: null
    });
  });
});

describe('ageResourcesView', () => {
  it('a leitura envelhece no navegador mesmo sem novas respostas do servidor', () => {
    const view = toResourcesView(reading, 15_000);
    expect(ageResourcesView(view, 100_000, 100_000 + RESOURCES_STALE_MS - 5_000)).toBe(view);
    expect(ageResourcesView(view, 100_000, 100_000 + RESOURCES_STALE_MS - 4_999)).toEqual({ state: 'stale' });
    expect(ageResourcesView({ state: 'missing' }, 0, 10 ** 9)).toEqual({ state: 'missing' });
  });
});

describe('formatação', () => {
  it('arredonda a porcentagem e limita de 0 a 100', () => {
    expect(formatPercent(34.4)).toBe('34%');
    expect(formatPercent(99.6)).toBe('100%');
    expect(formatPercent(-1)).toBe('0%');
  });

  it('mostra GiB com uma casa decimal', () => {
    expect(formatGibibytes(9.84 * GiB)).toBe('9,8');
    expect(formatGibibytes(16 * GiB)).toBe('16,0');
  });
});
