import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { mockServices, type Service } from '$lib/mock-services';
import ServiceCard from './ServiceCard.svelte';

const base: Service = {
  id: 'jellyfin',
  name: 'Jellyfin',
  group: 'Mídia',
  icon: '▶',
  iconTint: 'lavender',
  status: 'online',
  host: 'jellyfin.lan:8096',
  url: 'http://jellyfin.lan:8096'
};

function renderCard(service: Service) {
  return render(ServiceCard, { props: { service } }).body;
}

describe('ServiceCard', () => {
  it('mostra nome, grupo, host e abre o serviço em nova aba', () => {
    const html = renderCard(base);
    expect(html).toMatch(/<h3[^>]*>Jellyfin<\/h3>/);
    expect(html).toContain('>Mídia</p>');
    expect(html).toMatch(/<span class="card__host[^"]*">jellyfin\.lan:8096<\/span>/);
    expect(html).toMatch(/href="http:\/\/jellyfin\.lan:8096"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
  });

  it.each([
    ['online', 'Online'],
    ['offline', 'Offline']
  ] as const)('escreve o status %s em texto, não só na cor', (status, label) => {
    const html = renderCard({ ...base, status });
    expect(html).toContain(`status--${status}`);
    expect(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toContain(`Status: ${label}`);
  });
});

describe('mockServices', () => {
  it('tem os 9 serviços do design, com ids únicos e URLs http/https', () => {
    expect(mockServices).toHaveLength(9);
    expect(new Set(mockServices.map((service) => service.id)).size).toBe(9);
    for (const service of mockServices) {
      expect(new URL(service.url).protocol).toMatch(/^https?:$/);
    }
  });
});
