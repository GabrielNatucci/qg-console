<script lang="ts">
  import type { PageProps } from './$types';

  let { form }: PageProps = $props();

  let passwordInput: HTMLInputElement | undefined = $state();

  // Depois de um erro, devolve o foco ao campo para tentar de novo.
  $effect(() => {
    if (form?.error) passwordInput?.focus();
  });
</script>

<svelte:head>
  <title>Entrar · QG Console</title>
</svelte:head>

<main class="login">
  <div class="login__card">
    <a class="brand" href="/">
      <span class="brand__mark" aria-hidden="true">Q</span>
      <span class="brand__name">QGos</span>
    </a>

    <h1 class="login__title">Entrar</h1>
    <p class="login__subtitle">Acesso de administrador para editar o painel.</p>

    <form method="POST" class="login__form">
      <!-- Ajuda gerenciadores de senha a associar a credencial. -->
      <input type="text" name="username" value="admin" autocomplete="username" hidden readonly />

      <label class="field">
        <span class="field__label">Senha</span>
        <input
          class="field__input"
          type="password"
          name="password"
          bind:this={passwordInput}
          autocomplete="current-password"
          required
          aria-invalid={form?.error ? 'true' : undefined}
          aria-describedby={form?.error ? 'login-error' : undefined}
        />
      </label>

      {#if form?.error}
        <p id="login-error" class="login__error" role="alert">
          <span aria-hidden="true">!</span>
          {form.error}
        </p>
      {/if}

      <button type="submit" class="login__submit">Entrar</button>
    </form>

    <a class="login__back" href="/">
      <span aria-hidden="true">←</span> Voltar ao painel
    </a>
  </div>
</main>

<style>
  .login {
    display: grid;
    place-items: center;
    min-height: 100vh;
    padding: var(--qg-space-6) var(--qg-page-gutter);
  }

  .login__card {
    display: flex;
    flex-direction: column;
    width: min(100%, 24rem);
    padding: var(--qg-space-6);
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-lg);
    background: var(--qg-color-surface);
  }

  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.6875rem;
    align-self: flex-start;
    margin-bottom: var(--qg-space-6);
    color: var(--qg-color-text);
    text-decoration: none;
  }

  .brand__mark {
    display: grid;
    place-items: center;
    width: 2.25rem;
    height: 2.25rem;
    border-radius: var(--qg-radius-lg);
    background: var(--qg-color-accent);
    color: var(--qg-color-on-accent);
    font-size: 1.3125rem;
    font-weight: var(--qg-weight-heavy);
    line-height: 1;
  }

  .brand__name {
    font-size: var(--qg-text-brand);
    font-weight: var(--qg-weight-heavy);
    line-height: 1;
  }

  .login__title {
    font-size: 1.75rem;
    font-weight: var(--qg-weight-heavy);
    line-height: 1.2;
  }

  .login__subtitle {
    margin-top: var(--qg-space-1);
    color: var(--qg-color-text-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-medium);
  }

  .login__form {
    display: flex;
    flex-direction: column;
    gap: var(--qg-space-4);
    margin-top: var(--qg-space-6);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--qg-space-2);
  }

  .field__label {
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-bold);
  }

  .field__input {
    min-height: 2.75rem;
    padding: 0 var(--qg-space-3);
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-canvas);
    color: var(--qg-color-text);
    font: inherit;
  }

  .field__input:focus-visible {
    border-color: var(--qg-color-accent);
  }

  .field__input[aria-invalid='true'] {
    border-color: var(--qg-color-status-offline);
  }

  .login__error {
    display: flex;
    align-items: center;
    gap: var(--qg-space-2);
    color: var(--qg-color-status-offline);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-bold);
  }

  .login__error span {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 1.125rem;
    height: 1.125rem;
    border-radius: 50%;
    background: var(--qg-color-status-offline);
    color: var(--qg-color-on-accent);
    font-size: var(--qg-text-xs);
  }

  .login__submit {
    min-height: 2.75rem;
    border: 0;
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-accent);
    color: var(--qg-color-on-accent);
    font-weight: var(--qg-weight-bold);
    cursor: pointer;
  }

  .login__back {
    align-self: flex-start;
    margin-top: var(--qg-space-5);
    color: var(--qg-color-accent);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-semibold);
    text-decoration: none;
  }

  .login__back:hover {
    text-decoration: underline;
  }
</style>
