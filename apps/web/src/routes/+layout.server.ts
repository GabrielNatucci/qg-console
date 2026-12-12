import { getAppTheme, getDatabase } from '@qg/core';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals, url }) => {
  // Lê o caminho para o load rodar de novo a cada navegação: uma página aberta
  // depois de outra (por exemplo, o login a partir de um painel) recebe o tema
  // atual da aplicação, mesmo que ele tenha mudado em outra aba.
  void url.pathname;
  const theme = getAppTheme(getDatabase());
  locals.theme ??= theme;
  return { admin: locals.admin, theme };
};
