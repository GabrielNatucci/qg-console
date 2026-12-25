import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import SettingsDialog from './SettingsDialog.svelte';

describe('SettingsDialog', () => {
  it('oferece os 4 temas e os 2 formatos de cartão e envia para a action', () => {
    const html = render(SettingsDialog, {
      props: { dashboardName: 'Homelab', onpreview: () => {}, onsaved: () => {} }
    }).body;
    expect(html).toMatch(/<form[^>]*action="\?\/saveAppearance"/);
    const radios = (name: string) =>
      [...html.matchAll(new RegExp(`<input[^>]*name="${name}"[^>]*value="([^"]+)"`, 'g'))].map((match) => match[1]);
    expect(radios('theme')).toEqual(['estacao', 'obsidiana', 'mare', 'ambar']);
    expect(radios('cardShape')).toEqual(['rectangular', 'square']);
    expect(radios('widgets')).toEqual(['health', 'clock-weather']);
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const label of ['Tema', 'Estação', 'Obsidiana', 'Maré', 'Âmbar', 'Formato dos cartões', 'Retangulares', 'Quadrados', 'Conteúdo dos widgets', 'Saúde da rede', 'Relógio e clima']) {
      expect(text).toContain(label);
    }
    // Sem escolha de tema no modal, o servidor mantém o tema atual.
    expect(html).toMatch(/<input type="hidden" name="themeChanged" value="0"/);
    // O tema é da aplicação toda; formato e widgets, do painel.
    expect(html).toMatch(/<fieldset[^>]*aria-describedby="([^"]+)"[^>]*>\s*<legend[^>]*>Tema<\/legend>\s*<p id="\1"[^>]*>Vale para todos os painéis\.<\/p>/);
    // Fuso, cidade e posição só aparecem com Relógio e clima escolhido.
    expect(html).not.toContain('name="widgetsPosition"');
    expect(html).not.toContain('name="timeZone"');
    expect(html).not.toContain('name="weatherCity"');
  });
});
