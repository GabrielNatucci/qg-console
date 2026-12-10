declare global {
  namespace App {
    interface Locals {
      /** Há uma sessão de admin válida nesta requisição. */
      admin: boolean;
    }
  }
}

export {};
