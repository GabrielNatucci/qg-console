declare global {
  namespace App {
    interface Locals {
      /** Há uma sessão de admin válida nesta requisição. */
      admin: boolean;
      /** Tema da aplicação lido pela página, aplicado no `data-theme` do HTML. */
      theme?: import('@qg/core').Theme;
    }
  }
}

export {};
