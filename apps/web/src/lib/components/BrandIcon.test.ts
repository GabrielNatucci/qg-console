import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { THEMES, type Theme } from '$lib/appearance-view';
import { SHOWN_THEME } from '$lib/theme-state.svelte';
import BrandIcon from './BrandIcon.svelte';

function renderIcon(theme?: Theme) {
  const context = theme ? new Map([[SHOWN_THEME, () => theme]]) : undefined;
  return render(BrandIcon, { context }).body;
}

describe('BrandIcon', () => {
  it.each(THEMES)('usa o ícone do tema %s em 36 e 72 px', (theme) => {
    const html = renderIcon(theme);
    expect(html).toMatch(new RegExp(`src="[^"]*/icons/qg-terminal-${theme}-36\\.png"`));
    expect(html).toMatch(
      new RegExp(`srcset="[^"]*/icons/qg-terminal-${theme}-36\\.png 1x, [^"]*/icons/qg-terminal-${theme}-72\\.png 2x"`)
    );
    for (const other of THEMES.filter((t) => t !== theme)) expect(html).not.toContain(`qg-terminal-${other}-`);
  });

  it('fora do layout usa Estação', () => {
    expect(renderIcon()).toContain('/icons/qg-terminal-estacao-36.png');
  });
});
