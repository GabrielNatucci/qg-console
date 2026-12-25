import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ServiceDialog from './ServiceDialog.svelte';

function renderDialog() {
  return render(ServiceDialog, {
    props: {
      action: '?/addService',
      heading: 'Adicionar serviço',
      description: 'Crie um atalho para um serviço da sua rede local.'
    }
  }).body;
}

describe('ServiceDialog', () => {
  it('é um dialog fechado, nomeado pelo título e com a descrição', () => {
    const html = renderDialog();
    const dialog = html.match(/<dialog[^>]*>/)?.[0] ?? '';
    expect(dialog).not.toMatch(/\sopen/);
    const title = dialog.match(/aria-labelledby="([^"]+)"/)?.[1];
    const description = dialog.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(html).toMatch(new RegExp(`<h2 id="${title}" class="qg-dialog__title[^"]*">Adicionar serviço</h2>`));
    expect(html).toContain(`id="${description}"`);
  });

  it('tem campos rotulados de nome e URL e envia para a action', () => {
    const html = renderDialog();
    expect(html).toMatch(/<form[^>]*method="POST"[^>]*action="\?\/addService"/);
    for (const [label, name] of [
      ['Nome do serviço', 'name'],
      ['URL local', 'url']
    ]) {
      const id = html.match(new RegExp(`<label[^>]*for="([^"]+)"[^>]*>${label}</label>`))?.[1];
      expect(id, label).toBeDefined();
      expect(html).toMatch(new RegExp(`<input[^>]*id="${id}"[^>]*name="${name}"`));
    }
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>\s*Salvar serviço/);
    expect(html).toMatch(/<button[^>]*aria-label="Fechar"/);
  });

  it('oferece o catálogo de ícones, sem campo de grupo', () => {
    const html = render(ServiceDialog, {
      props: { action: '?/addService', heading: 'Adicionar serviço', description: 'x' }
    }).body;
    expect(html).not.toMatch(/Grupo|name="group"|<select/);
    // Um rádio por ícone do catálogo, mais o padrão, já marcado.
    const radios = [...html.matchAll(/<input[^>]*type="radio"[^>]*name="icon"[^>]*>/g)].map((match) => match[0]);
    expect(radios.length).toBeGreaterThan(20);
    expect(radios[0]).toMatch(/value=""/);
    expect(html).toMatch(/aria-expanded="false"[^>]*aria-controls="[^"]+"/);
  });
});
