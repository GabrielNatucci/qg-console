import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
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
  ignoreTlsErrors: false
});

const text = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function counter(html: string, key: string) {
  const match = html.match(new RegExp(`data-count="${key}"[\\s\\S]*?<dd[^>]*>([\\s\\S]*?)</dd>`));
  return match && text(match[1]).trim();
}

describe('NetworkHealth', () => {
  it('mostra os contadores com dois dígitos e o número para leitores de tela', () => {
    const html = render(NetworkHealth, {
      props: { services: ['online', 'online', 'offline', 'stale', 'pending', 'disabled'].map((s) => service(s as ServiceStatus)) }
    }).body;
    expect(html).toMatch(/<h2[^>]*>Saúde da rede<\/h2>/);
    expect(counter(html, 'online')).toBe('02 2');
    expect(counter(html, 'offline')).toBe('01 1');
    expect(counter(html, 'registered')).toBe('06 6');
    expect(text(html)).toContain('Fora da contagem: 1 pendente · 1 desatualizado · 1 desativado');
  });

  it('não mostra a linha de fora da contagem quando todos têm resultado recente', () => {
    const html = render(NetworkHealth, { props: { services: [service('online')] } }).body;
    expect(html).not.toContain('data-others');
  });
});
