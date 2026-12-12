import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { Availability, AvailabilityBucket } from '$lib/availability';
import type { ServiceStatus, ServiceView } from '$lib/service-view';
import NetworkHealth from './NetworkHealth.svelte';

let nextId = 1;
const service = (status: ServiceStatus): ServiceView => ({
  id: nextId++,
  name: `Serviço ${nextId}`,
  url: 'http://servico.lan/',
  host: 'servico.lan',
  status,
  latencyMs: null,
  checkedAt: status === 'pending' || status === 'disabled' ? null : 1_000,
  monitoring: status !== 'disabled',
  ignoreTlsErrors: false,
  group: null,
  icon: null
});

const HALF_HOUR = 30 * 60_000;
const end = Date.UTC(2026, 11, 11, 15, 0);
const buckets: AvailabilityBucket[] = Array.from({ length: 48 }, (_, index) => ({
  start: end - (48 - index) * HALF_HOUR,
  end: end - (47 - index) * HALF_HOUR,
  total: 0,
  online: 0
}));
// Intervalo anterior ao atual com uma queda; o atual todo online; o resto é lacuna.
buckets[46] = { ...buckets[46], total: 4, online: 1 };
buckets[47] = { ...buckets[47], total: 4, online: 4 };
const availability: Availability = { start: end - 48 * HALF_HOUR, end, bucketMs: HALF_HOUR, buckets };

const text = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function counter(html: string, key: string) {
  const match = html.match(new RegExp(`data-count="${key}"[\\s\\S]*?<dd[^>]*>([\\s\\S]*?)</dd>`));
  return match && text(match[1]).trim();
}

describe('NetworkHealth', () => {
  it('mostra os contadores com dois dígitos e o número para leitores de tela', () => {
    const html = render(NetworkHealth, {
      props: {
        services: ['online', 'online', 'offline', 'stale', 'pending', 'disabled'].map((s) => service(s as ServiceStatus)),
        availability
      }
    }).body;
    expect(html).toMatch(/<h2[^>]*>Saúde da rede<\/h2>/);
    expect(counter(html, 'online')).toBe('02 2');
    expect(counter(html, 'offline')).toBe('01 1');
    expect(counter(html, 'registered')).toBe('06 6');
    expect(text(html)).toContain('Fora da contagem: 1 pendente · 1 desatualizado · 1 desativado');
  });

  it('não mostra a linha de fora da contagem quando todos têm resultado recente', () => {
    const html = render(NetworkHealth, { props: { services: [service('online')], availability } }).body;
    expect(html).not.toContain('data-others');
  });

  it('mostra o gráfico de 24 h com barras proporcionais, lacunas e o resumo acessível', () => {
    const html = render(NetworkHealth, { props: { services: [service('online')], availability } }).body;
    expect(html).toMatch(/<h3[^>]*>Disponibilidade nas últimas 24 h<\/h3>/);
    expect(html).toMatch(/data-availability-total[^>]*>62,5%</);
    expect(html).toContain(
      'aria-label="Disponibilidade nas últimas 24 h: 62,5% das checagens online. 1 intervalo com falhas. 46 intervalos sem dados."'
    );
    expect(html.match(/data-percent="gap"/g)).toHaveLength(46);
    const bar = (percent: string) => html.match(new RegExp(`data-percent="${percent}"[^>]*>(?:<!--[^>]*-->)?(<span[^>]*>)`))?.[1];
    expect(bar('25')).toMatch(/chart__bar--alert/);
    expect(bar('25')).toContain('--value: 25%;');
    expect(bar('100')).not.toMatch(/chart__bar--alert/);
    expect(bar('100')).toContain('--value: 100%;');
    expect(html).toMatch(/>\s*Agora\s*</);
  });
});
