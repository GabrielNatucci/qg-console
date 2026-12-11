import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import TopBar from './TopBar.svelte';

function renderBar(admin: boolean, onAddService?: () => void, onEditDashboard?: () => void) {
  return render(TopBar, { props: { dashboardName: 'Homelab', admin, onAddService, onEditDashboard } }).body;
}

function addButton(html: string) {
  return html.match(/<button[^>]*aria-label="Adicionar serviço"[^>]*>/)?.[0];
}

const editLabels = ['Editar painel', 'Adicionar serviço', 'Configurações'];

describe('TopBar', () => {
  it('sem sessão mostra só o link Entrar, sem ações de edição', () => {
    const html = renderBar(false);
    expect(html).toMatch(/<a[^>]*href="\/login"[^>]*>Entrar<\/a>/);
    for (const label of editLabels) expect(html).not.toContain(`aria-label="${label}"`);
    expect(html).not.toContain('Novo painel');
    expect(html).not.toContain('action="/logout"');
  });

  it('com sessão mostra as ações de edição e o botão Sair', () => {
    const html = renderBar(true);
    for (const label of editLabels) expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain('Novo painel');
    expect(html).toMatch(/<form[^>]*method="POST"[^>]*action="\/logout"/);
    expect(html).not.toContain('href="/login"');
  });

  it('habilita Adicionar serviço quando o painel trata o clique', () => {
    expect(addButton(renderBar(true))).toContain('disabled');
    const button = addButton(renderBar(true, () => {}));
    expect(button).toBeDefined();
    expect(button).not.toContain('disabled');
    expect(button).toContain('aria-haspopup="dialog"');
  });

  it('habilita Editar painel quando o painel trata o clique', () => {
    const editButton = (html: string) => html.match(/<button[^>]*aria-label="Editar painel"[^>]*>/)?.[0];
    expect(editButton(renderBar(true))).toContain('disabled');
    const button = editButton(renderBar(true, undefined, () => {}));
    expect(button).not.toContain('disabled');
    expect(button).toContain('aria-haspopup="dialog"');
  });

  it('Configurações fica habilitado quando a página passa a ação', () => {
    const settings = (html: string) => html.match(/<button[^>]*aria-label="Configurações"[^>]*>/)?.[0];
    expect(settings(renderBar(true))).toContain('disabled');
    const html = render(TopBar, { props: { dashboardName: 'Homelab', admin: true, onSettings: () => {} } }).body;
    expect(settings(html)).not.toContain('disabled');
  });
});
