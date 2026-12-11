import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { ServiceView } from '$lib/service-view';
import ServiceCard from './ServiceCard.svelte';

const base: ServiceView = {
  id: 1,
  name: 'Jellyfin',
  status: 'online',
  host: 'jellyfin.lan:8096',
  url: 'http://jellyfin.lan:8096/'
};

function renderCard(service: ServiceView, onedit?: (service: ServiceView) => void) {
  return render(ServiceCard, { props: { service, onedit } }).body;
}

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('ServiceCard', () => {
  it('mostra nome, host e abre o serviço em nova aba', () => {
    const html = renderCard(base);
    expect(html).toMatch(/<h3[^>]*>Jellyfin<\/h3>/);
    expect(html).toMatch(/<span class="card__host[^"]*">jellyfin\.lan:8096<\/span>/);
    expect(html).toMatch(/href="http:\/\/jellyfin\.lan:8096\/"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
  });

  it('usa a inicial do nome como ícone', () => {
    expect(renderCard({ ...base, name: 'ônibus' })).toMatch(/card__icon[^>]*aria-hidden="true">Ô<\/span>/);
  });

  it.each([
    ['online', 'Online'],
    ['offline', 'Offline'],
    ['pending', 'Pendente']
  ] as const)('escreve o status %s em texto, não só na cor', (status, label) => {
    const html = renderCard({ ...base, status });
    expect(html).toContain(`status--${status}`);
    expect(text(html)).toContain(`Status: ${label}`);
  });

  it('escapa o nome digitado pelo admin', () => {
    const html = renderCard({ ...base, name: '<img src=x onerror=alert(1)>' });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });

  it('só mostra o botão de edição quando o painel permite editar', () => {
    expect(renderCard(base)).not.toContain('card__edit');
    const html = renderCard(base, () => {});
    expect(html).toMatch(/<button[^>]*class="card__edit[^"]*"[^>]*aria-label="Editar Jellyfin"/);
  });
});
