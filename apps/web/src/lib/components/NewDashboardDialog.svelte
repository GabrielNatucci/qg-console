<script lang="ts">
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import type { SubmitFunction } from '@sveltejs/kit';
  import { tick } from 'svelte';

  interface Props {
    /** Para onde o foco vai ao fechar, se o botão que abriu o modal sumiu da página. */
    fallbackFocus?: () => HTMLElement | null;
    /** Link de Entrar, que volta para este painel depois do login. */
    loginHref?: string;
  }

  let { fallbackFocus, loginHref = '/login' }: Props = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let nameInput: HTMLInputElement | undefined = $state();
  let name = $state('');
  let errors: { name?: string; form?: string } = $state({});
  let submitting = $state(false);
  let sessionExpired = $state(false);
  let opener: HTMLElement | null = null;
  // Depois de criar, a página navega para o painel novo: o foco não volta ao botão.
  let skipFocusOnClose = false;

  const id = $props.id();

  export async function open() {
    if (!dialog || dialog.open) return;
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body ? active : null;
    name = '';
    errors = {};
    submitting = false;
    sessionExpired = false;
    dialog.showModal();
    await tick();
    nameInput?.focus();
  }

  function onclose() {
    if (skipFocusOnClose) {
      skipFocusOnClose = false;
      opener = null;
      return;
    }
    const target = opener?.isConnected ? opener : fallbackFocus?.();
    target?.focus();
    opener = null;
  }

  function onclick(event: MouseEvent) {
    if (event.target === dialog && !submitting) dialog.close();
  }

  function oncancel(event: Event) {
    if (submitting) event.preventDefault();
  }

  const submit: SubmitFunction = () => {
    submitting = true;
    errors = {};
    sessionExpired = false;
    return async ({ result, update }) => {
      submitting = false;
      if (result.type === 'success') {
        const created = result.data?.created;
        skipFocusOnClose = true;
        dialog?.close();
        if (typeof created === 'number') await goto(`/painel/${created}`, { invalidateAll: true });
        else await update();
        return;
      }
      if (result.type === 'failure') {
        errors = (result.data?.errors as typeof errors | undefined) ?? { form: 'Não foi possível criar o painel. Tente de novo.' };
      } else if (result.type === 'error') {
        sessionExpired = result.status === 401;
        errors = {
          form: sessionExpired
            ? 'Sua sessão expirou. Entre de novo para criar o painel.'
            : 'Não foi possível criar o painel. Tente de novo.'
        };
      } else {
        await update();
        return;
      }
      await tick();
      (errors.name ? nameInput : dialog?.querySelector<HTMLElement>('[data-form-error]'))?.focus();
    };
  };
</script>

<dialog
  bind:this={dialog}
  class="qg-dialog qg-dialog--narrow"
  aria-labelledby="{id}-title"
  aria-describedby="{id}-description"
  {onclose}
  {oncancel}
  {onclick}
>
  <div class="qg-dialog__content">
    <header class="qg-dialog__header">
      <div>
        <h2 id="{id}-title" class="qg-dialog__title">Novo painel</h2>
        <p id="{id}-description" class="qg-dialog__description">
          Cada painel tem seus próprios serviços e preferências.
        </p>
      </div>
      <button
        type="button"
        class="qg-dialog__close"
        aria-label="Fechar"
        disabled={submitting}
        onclick={() => dialog?.close()}
      >
        <span aria-hidden="true">×</span>
      </button>
    </header>

    <form method="POST" action="?/createDashboard" class="qg-dialog__form" novalidate use:enhance={submit}>
      <div class="qg-field">
        <label class="qg-field__label" for="{id}-name">Nome do painel</label>
        <input
          bind:this={nameInput}
          id="{id}-name"
          class="qg-field__input"
          name="name"
          type="text"
          placeholder="Ex. Escritório"
          autocomplete="off"
          required
          bind:value={name}
          readonly={submitting}
          aria-invalid={errors.name ? 'true' : undefined}
          aria-describedby={errors.name ? `${id}-name-error` : undefined}
        />
        {#if errors.name}
          <p id="{id}-name-error" class="qg-field__error">
            <span class="qg-field__error-mark" aria-hidden="true">!</span>
            {errors.name}
          </p>
        {/if}
      </div>

      {#if errors.form}
        <p class="qg-dialog__error" role="alert" tabindex="-1" data-form-error>
          <span class="qg-field__error-mark" aria-hidden="true">!</span>
          <span>
            {errors.form}
            {#if sessionExpired}
              <a href={loginHref}>Entrar</a>
            {/if}
          </span>
        </p>
      {/if}

      <p class="visually-hidden" aria-live="polite">{errors.name ?? ''}</p>

      <footer class="qg-dialog__footer">
        <button type="button" class="qg-button" disabled={submitting} onclick={() => dialog?.close()}>
          Cancelar
        </button>
        <button type="submit" class="qg-button qg-button--primary" disabled={submitting}>
          {submitting ? 'Criando…' : 'Criar painel'}
        </button>
      </footer>
    </form>
  </div>
</dialog>
