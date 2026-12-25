import { describe, expect, it } from 'vitest';
import { describeWeatherCode, formatClock, formatDegrees, timeZoneOptions } from './weather-view';

describe('formatClock', () => {
  const instant = Date.UTC(2026, 11, 10, 17, 32, 45);

  it('mostra hora e data por extenso no fuso escolhido', () => {
    expect(formatClock(instant, 'America/Sao_Paulo')).toMatchObject({ time: '14:32', date: 'Quinta-feira, 10 de dezembro' });
    expect(formatClock(instant, 'Asia/Tokyo')).toMatchObject({ time: '02:32', date: 'Sexta-feira, 11 de dezembro' });
    expect(formatClock(Date.UTC(2026, 0, 1, 0, 5), 'UTC').time).toBe('00:05');
  });
});

describe('describeWeatherCode', () => {
  it('traduz os códigos WMO e cai num padrão para os desconhecidos', () => {
    expect(describeWeatherCode(2)).toEqual({ condition: 'Parcialmente nublado', kind: 'partly' });
    expect(describeWeatherCode(95)).toEqual({ condition: 'Trovoada', kind: 'storm' });
    expect(describeWeatherCode(42)).toEqual({ condition: 'Condição desconhecida', kind: 'cloudy' });
  });
});

describe('formatDegrees', () => {
  it('arredonda e usa o sinal de menos tipográfico', () => {
    expect(formatDegrees(23.6)).toBe('24°');
    expect(formatDegrees(-2.6)).toBe('−3°');
    expect(formatDegrees(-0.2)).toBe('0°');
  });
});

describe('timeZoneOptions', () => {
  it('lista os fusos IANA com rótulo legível e inclui o atual', () => {
    const options = timeZoneOptions('America/Sao_Paulo');
    expect(options).toContainEqual({ value: 'America/Sao_Paulo', label: 'America/Sao Paulo' });
    expect(options.some((option) => option.value === 'UTC')).toBe(true);
    expect(timeZoneOptions('Etc/GMT+3')[0].value).toBe('Etc/GMT+3');
  });
});
