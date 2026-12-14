import { render } from 'svelte/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ResourcesView } from '$lib/resources-view';
import ClockWeather from './ClockWeather.svelte';

const waiting: ResourcesView = { state: 'waiting' };
const GiB = 1024 ** 3;
const text = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const renderResources = (resources: ResourcesView) =>
  render(ClockWeather, {
    props: { dashboardId: 1, timeZone: 'UTC', city: 'São Paulo', savedCity: 'São Paulo', resources }
  }).body;

afterEach(() => {
  vi.useRealTimers();
});

describe('ClockWeather', () => {
  it('mostra a hora no fuso do painel e o clima carregando', () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 10, 17, 32) });
    const html = render(ClockWeather, {
      props: { dashboardId: 1, timeZone: 'America/Sao_Paulo', city: 'São Paulo', savedCity: 'São Paulo', resources: waiting }
    }).body;
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(html).toContain('data-widgets="clock-weather"');
    expect(text).toContain('Hora local 14:32 Quinta-feira, 10 de dezembro');
    expect(text).toContain('Clima em São Paulo');
    expect(html).toContain('data-weather="loading"');
  });

  it('avisa que a cidade da prévia só vale depois de salvar', () => {
    const html = render(ClockWeather, {
      props: { dashboardId: 1, timeZone: 'UTC', city: 'Recife', savedCity: 'São Paulo', resources: waiting }
    }).body;
    expect(html).toContain('data-weather="pending"');
    expect(html).toContain('Clima em Recife');
  });

  it('mostra CPU e RAM do host com barra e porcentagem em texto', () => {
    const html = renderResources({
      state: 'ok',
      ageMs: 0,
      cpu: { state: 'ok', percent: 34.2 },
      memory: { state: 'ok', percent: 62.5 },
      memoryBytes: { used: 10 * GiB, total: 16 * GiB }
    });
    expect(html).toContain('data-resources="ok"');
    expect(text(html)).toContain('Recursos do servidor CPU 34% RAM 63% Medido no host · RAM 10,0 de 16,0 GiB em uso');
    expect(html).toMatch(/class="resource__bar[^"]*" style="width: 34.2%;"/);
  });

  it('indica a limitação em vez de mostrar números errados', () => {
    const missing = text(renderResources({ state: 'missing' }));
    expect(missing).toContain('o /proc do host não está montado no worker');
    expect(missing).not.toMatch(/\d+%/);

    const lxcfs = renderResources({
      state: 'ok',
      ageMs: 0,
      cpu: { state: 'measuring' },
      memory: { state: 'issue', issue: 'lxcfs' },
      memoryBytes: null
    });
    expect(text(lxcfs)).toContain('CPU Medindo… RAM Indisponível');
    expect(text(lxcfs)).toContain('RAM indisponível: num LXC com lxcfs');
    expect(lxcfs).not.toContain('resource__bar');

    expect(text(renderResources({ state: 'stale' }))).toContain('Sem leitura recente de CPU e RAM');
    expect(text(renderResources(waiting))).toContain('Aguardando a primeira leitura de CPU e RAM.');
  });

  it('a leitura recebida há mais de 30 s aparece como antiga', () => {
    vi.useFakeTimers({ now: 100_000 });
    const html = render(ClockWeather, {
      props: {
        dashboardId: 1,
        timeZone: 'UTC',
        city: 'São Paulo',
        savedCity: 'São Paulo',
        resources: { state: 'ok', ageMs: 5_000, cpu: { state: 'ok', percent: 14 }, memory: { state: 'measuring' }, memoryBytes: null },
        resourcesReceivedAt: 70_000
      }
    }).body;
    expect(html).toContain('data-resources="stale"');
    expect(text(html)).not.toContain('14%');
  });
});
