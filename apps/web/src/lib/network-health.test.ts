import { describe, expect, it } from 'vitest';
import { describeLastCheck, describeOthers, formatCount, summarizeHealth } from './network-health';
import type { ServiceStatus } from './service-view';

const service = (status: ServiceStatus, checkedAt: number | null = null, monitoring = status !== 'disabled') => ({
  status,
  checkedAt,
  monitoring
});

describe('summarizeHealth', () => {
  it('conta só resultados recentes como online e offline', () => {
    const health = summarizeHealth([
      service('online', 1_000),
      service('online', 3_000),
      service('offline', 2_000),
      service('stale', 500),
      service('pending'),
      service('disabled')
    ]);
    expect(health).toEqual({
      online: 2,
      offline: 1,
      registered: 6,
      pending: 1,
      disabled: 1,
      stale: 1,
      lastCheckedAt: 3_000
    });
  });

  it('um serviço desatualizado não conta como online', () => {
    expect(summarizeHealth([service('stale', 1_000)])).toMatchObject({ online: 0, offline: 0, stale: 1, registered: 1 });
  });

  it('sem checagens não tem última verificação', () => {
    expect(summarizeHealth([service('pending'), service('disabled')]).lastCheckedAt).toBeNull();
    expect(summarizeHealth([])).toMatchObject({ registered: 0, lastCheckedAt: null });
  });

  it('ignora o horário de serviços com a verificação desligada', () => {
    expect(summarizeHealth([service('disabled', 9_000, false), service('online', 1_000)]).lastCheckedAt).toBe(1_000);
  });
});

describe('formatCount', () => {
  it('usa dois dígitos', () => {
    expect(formatCount(0)).toBe('00');
    expect(formatCount(8)).toBe('08');
    expect(formatCount(12)).toBe('12');
    expect(formatCount(120)).toBe('120');
  });
});

describe('describeOthers', () => {
  it('lista só os status presentes, no singular ou no plural', () => {
    expect(describeOthers({ pending: 0, disabled: 0, stale: 0 })).toBe('');
    expect(describeOthers({ pending: 1, disabled: 2, stale: 3 })).toBe('1 pendente · 3 desatualizados · 2 desativados');
    expect(describeOthers({ pending: 2, disabled: 1, stale: 0 })).toBe('2 pendentes · 1 desativado');
  });
});

describe('describeLastCheck', () => {
  const now = Date.UTC(2026, 11, 11, 17, 40);

  it('mostra o horário no fuso informado', () => {
    expect(describeLastCheck(Date.UTC(2026, 11, 11, 17, 32), now, 'America/Sao_Paulo')).toBe(
      'Última verificação às 14:32'
    );
  });

  it('mostra a data quando a verificação não é de hoje', () => {
    expect(describeLastCheck(Date.UTC(2026, 11, 10, 12, 5), now, 'America/Sao_Paulo')).toBe(
      'Última verificação em 10/12 às 09:05'
    );
  });

  it('mostra o ano quando a verificação é do mesmo dia de outro ano', () => {
    expect(describeLastCheck(Date.UTC(2025, 11, 11, 17, 32), now, 'America/Sao_Paulo')).toBe(
      'Última verificação em 11/12/2025 às 14:32'
    );
  });

  it('avisa quando ainda não houve verificação', () => {
    expect(describeLastCheck(null, now)).toBe('Nenhuma verificação ainda');
  });
});
