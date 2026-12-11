import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { ServiceView } from '$lib/service-view';
import ServiceCard from './ServiceCard.svelte';

const base: ServiceView = {
  id: 1,
  name: 'Jellyfin',
  status: 'online',
  host: 'jellyfin.lan:8096',
  url: 'http://jellyfin.lan:8096/',
  latencyMs: null,
  checkedAt: null,
  monitoring: true,
  ignoreTlsErrors: false,
  group: null,
  icon: null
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

  it('usa o ícone padrão quando o serviço não tem ícone', () => {
    expect(renderCard(base)).toMatch(/card__icon[^>]*aria-hidden="true"><svg[^>]*data-icon="default"/);
    expect(renderCard({ ...base, icon: 'antigo' })).toMatch(/data-icon="default"/);
  });

  it('mostra o ícone escolhido e o grupo', () => {
    const html = renderCard({ ...base, icon: 'media', group: 'Mídia' });
    expect(html).toMatch(/card__icon[^>]*aria-hidden="true"><svg[^>]*data-icon="media"/);
    expect(text(html)).toContain('Grupo: Mídia');
  });

  it('sem grupo, não mostra a linha do grupo', () => {
    expect(renderCard(base)).not.toContain('card__group');
  });

  it.each([
    ['online', 'Online'],
    ['offline', 'Offline'],
    ['pending', 'Pendente'],
    ['disabled', 'Desativado'],
    ['stale', 'Desatualizado']
  ] as const)('escreve o status %s em texto, não só na cor', (status, label) => {
    const html = renderCard({ ...base, status });
    expect(html).toContain(`status--${status}`);
    expect(text(html)).toContain(`Status: ${label}`);
  });

  it('mostra a latência junto do status online', () => {
    const html = renderCard({ ...base, status: 'online', latencyMs: 12, checkedAt: 1_000 });
    expect(text(html)).toContain('Status: Online · 12 ms');
    expect(html).toMatch(/class="status status--online[^"]*" title="Respondeu na última verificação\."/);
  });

  it('mostra a latência de um offline com resposta HTTP', () => {
    const html = renderCard({ ...base, status: 'offline', latencyMs: 85, checkedAt: 1_000 });
    expect(text(html)).toContain('Status: Offline · 85 ms');
    // Um HTTP 503 respondeu: a dica não pode dizer que o serviço não respondeu.
    expect(html).toMatch(/class="status status--offline[^"]*" title="Falhou na última verificação\."/);
    expect(html).not.toContain('Não respondeu');
  });

  it('explica o status desatualizado na dica', () => {
    expect(renderCard({ ...base, status: 'stale', checkedAt: 1_000 })).toContain('O worker pode estar parado.');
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

  it('no formato quadrado mantém nome, grupo, endereço, status e link', () => {
    const html = render(ServiceCard, { props: { service: { ...base, group: 'Mídia' }, shape: 'square' } }).body;
    expect(html).toMatch(/<article class="card[^"]*card--square/);
    expect(text(html)).toContain('Grupo: Mídia');
    expect(text(html)).toContain('Status: Online');
    expect(html).toMatch(/href="http:\/\/jellyfin\.lan:8096\/"[^>]*target="_blank"/);
    expect(renderCard(base)).not.toContain('card--square');
  });

  it('no formato quadrado, a dica do link mostra o texto inteiro e a latência fica de fora', () => {
    const service = { ...base, group: 'Mídia', latencyMs: 1500 };
    const square = render(ServiceCard, { props: { service, shape: 'square' } }).body;
    expect(square).toMatch(/<a class="card__link[^"]*"[^>]*title="Jellyfin · Mídia · jellyfin\.lan:8096"/);
    expect(text(square)).not.toContain('1500 ms');
    const rectangular = renderCard(service);
    expect(text(rectangular)).toContain('1500 ms');
    expect(rectangular).not.toMatch(/<a class="card__link[^"]*"[^>]*title=/);
  });
});
