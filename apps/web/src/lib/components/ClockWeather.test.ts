import { render } from 'svelte/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ClockWeather from './ClockWeather.svelte';

afterEach(() => {
  vi.useRealTimers();
});

describe('ClockWeather', () => {
  it('mostra a hora no fuso do painel e o clima carregando', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 10, 17, 32) });
    const html = render(ClockWeather, {
      props: { dashboardId: 1, timeZone: 'America/Sao_Paulo', city: 'São Paulo', savedCity: 'São Paulo' }
    }).body;
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(html).toContain('data-widgets="clock-weather"');
    expect(text).toContain('Hora local 14:32 Quinta-feira, 10 de dezembro');
    expect(text).toContain('Clima em São Paulo');
    expect(html).toContain('data-weather="loading"');
  });

  it('avisa que a cidade da prévia só vale depois de salvar', () => {
    const html = render(ClockWeather, {
      props: { dashboardId: 1, timeZone: 'UTC', city: 'Recife', savedCity: 'São Paulo' }
    }).body;
    expect(html).toContain('data-weather="pending"');
    expect(html).toContain('Clima em Recife');
  });
});
