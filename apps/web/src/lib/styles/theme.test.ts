import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./theme.css', import.meta.url), 'utf8');

/** Cores de cada tema: o padrão (Estação) mais o que cada bloco [data-theme] redefine. */
function themeColors() {
  const blocks = [...css.matchAll(/((?::root,\s*)?\[data-theme='(\w+)'\])\s*\{([^}]*)\}/g)];
  const parse = (body: string) =>
    Object.fromEntries([...body.matchAll(/--(qg-color-[\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
  const base = parse(blocks.find((block) => block[2] === 'estacao')![3]);
  return Object.fromEntries(blocks.map((block) => [block[2], { ...base, ...parse(block[3]) }]));
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

const themes = themeColors();

// Texto (WCAG AA, 4,5:1) sobre os fundos em que ele aparece.
const textPairs: [string, string][] = [];
for (const fg of ['text', 'text-muted', 'accent', 'status-online', 'status-offline', 'status-stale']) {
  for (const bg of ['surface', 'canvas', 'surface-selected']) textPairs.push([fg, bg]);
}
textPairs.push(['on-accent', 'accent']);
for (const fg of ['on-band', 'on-band-muted', 'band-offline']) textPairs.push([fg, 'band']);

// Elementos gráficos (ícones, barras e foco): 3:1.
const graphicPairs: [string, string][] = [
  ['accent', 'icon-lavender'],
  ['accent', 'icon-sky'],
  ['accent', 'icon-mint'],
  ['band-bar', 'band'],
  ['band-bar-alert', 'band'],
  ['focus', 'canvas'],
  ['focus', 'surface']
];

describe('temas', () => {
  it('tem os 4 temas com todas as cores do padrão', () => {
    expect(Object.keys(themes).sort()).toEqual(['ambar', 'estacao', 'mare', 'obsidiana']);
    // Cada tema redefine as cores de fundo e texto.
    for (const name of ['obsidiana', 'mare', 'ambar']) {
      expect(themes[name]['qg-color-surface'], name).not.toBe(themes.estacao['qg-color-surface']);
      expect(themes[name]['qg-color-text'], name).not.toBe(themes.estacao['qg-color-text']);
    }
    for (const [name, colors] of Object.entries(themes)) {
      expect(Object.keys(colors).sort(), name).toEqual(Object.keys(themes.estacao).sort());
    }
  });

  it.each(Object.keys(themes))('%s: texto com contraste de pelo menos 4,5:1', (name) => {
    const colors = themes[name] as Record<string, string>;
    for (const [fg, bg] of textPairs) {
      const ratio = contrast(colors[`qg-color-${fg}`], colors[`qg-color-${bg}`]);
      expect(ratio, `${fg} sobre ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(Object.keys(themes))('%s: ícones, barras e foco com contraste de pelo menos 3:1', (name) => {
    const colors = themes[name] as Record<string, string>;
    for (const [fg, bg] of graphicPairs) {
      const ratio = contrast(colors[`qg-color-${fg}`], colors[`qg-color-${bg}`]);
      expect(ratio, `${fg} sobre ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });
});
