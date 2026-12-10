import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import TopBar from './TopBar.svelte';

function renderBar(admin: boolean) {
  return render(TopBar, { props: { dashboardName: 'Homelab', admin } }).body;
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
});
