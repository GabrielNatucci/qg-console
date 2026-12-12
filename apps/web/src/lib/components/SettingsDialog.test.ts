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
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const label of ['Tema', 'Estação', 'Obsidiana', 'Maré', 'Âmbar', 'Formato dos cartões', 'Retangulares', 'Quadrados']) {
      expect(text).toContain(label);
    }
  });
});
