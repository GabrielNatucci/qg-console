<script lang="ts">
  import { enhance } from '$app/forms';
  import type { SubmitFunction } from '@sveltejs/kit';
  import { tick } from 'svelte';
  import type { EditedService } from '$lib/service-view';

  interface Props {
    /** Para onde o foco vai depois de remover, quando o cartão já saiu da grade. */
    fallbackFocus?: () => HTMLElement | null;
  }

  let { fallbackFocus }: Props = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let cancelButton: HTMLButtonElement | undefined = $state();
  let service: EditedService | undefined = $state();
  let error = $state('');
  let sessionExpired = $state(false);
  let submitting = $state(false);
  let returnFocusTo: HTMLElement | null = null;
  let onCancel: (() => void) | undefined;
  let skipFocusOnClose = false;

  const id = $props.id();

  /**
   * Pede confirmação para remover `target`. Ao cancelar, chama `cancelled` (por
   * exemplo, para voltar à edição) ou, sem ele, devolve o foco a `focusAfter`.
   * Depois de remover, o foco vai para `focusAfter` ou para `fallbackFocus`.
   */
  export async function open(target: EditedService, focusAfter: HTMLElement | null, cancelled?: () => void) {
    if (!dialog || dialog.open) return;
    service = { ...target };
    returnFocusTo = focusAfter;
    onCancel = cancelled;
    error = '';
    sessionExpired = false;
    submitting = false;
    dialog.showModal();
    await tick();
    // Começa no botão seguro: Enter por engano não remove nada.
    cancelButton?.focus();
  }

  function restoreFocus() {
    const target = returnFocusTo?.isConnected ? returnFocusTo : fallbackFocus?.();
    target?.focus();
    returnFocusTo = null;
  }

  function onclose() {
    const cancelled = onCancel;
    onCancel = undefined;
    if (skipFocusOnClose) skipFocusOnClose = false;
    else if (cancelled) cancelled();
    else restoreFocus();
  }

  function onclick(event: MouseEvent) {
    if (event.target === dialog && !submitting) dialog.close();
  }

  function oncancel(event: Event) {
    if (submitting) event.preventDefault();
  }

  const submit: SubmitFunction = () => {
    submitting = true;
    error = '';
    sessionExpired = false;
    return async ({ result, update }) => {
      submitting = false;
      if (result.type === 'success') {
        skipFocusOnClose = true;
        dialog?.close();
        await update();
        restoreFocus();
        return;
      }
      if (result.type === 'failure') {
        const data = result.data as { errors?: { form?: string } } | undefined;
        error = data?.errors?.form ?? 'Não foi possível remover o serviço. Tente de novo.';
      } else if (result.type === 'error') {
        sessionExpired = result.status === 401;
        error = sessionExpired
          ? 'Sua sessão expirou. Entre de novo para remover.'
          : 'Não foi possível remover o serviço. Tente de novo.';
      } else {
        await update();
        return;
      }
      await tick();
      dialog?.querySelector<HTMLElement>('[data-form-error]')?.focus();
    };
  };
</script>

<dialog
  bind:this={dialog}
  class="qg-dialog qg-dialog--narrow"
  role="alertdialog"
  aria-labelledby="{id}-title"
  aria-describedby="{id}-description"
  {onclose}
  {oncancel}
  {onclick}
>
  <div class="qg-dialog__content">
    <h2 id="{id}-title" class="qg-dialog__title">Remover serviço?</h2>
    <p id="{id}-description" class="qg-dialog__text">
      O atalho <strong>{service?.name}</strong> sai da grade. Esta ação não pode ser desfeita.
    </p>

    <form method="POST" action="?/deleteService" use:enhance={submit}>
      <input type="hidden" name="id" value={service?.id ?? ''} />

      {#if error}
        <p class="qg-dialog__error qg-dialog__error--spaced" role="alert" tabindex="-1" data-form-error>
          <span class="qg-field__error-mark" aria-hidden="true">!</span>
          <span>
            {error}
            {#if sessionExpired}
              <a href="/login">Entrar</a>
            {/if}
          </span>
        </p>
      {/if}

      <footer class="qg-dialog__footer">
        <button
          bind:this={cancelButton}
          type="button"
          class="qg-button"
          disabled={submitting}
          onclick={() => dialog?.close()}
        >
          Cancelar
        </button>
        <button type="submit" class="qg-button qg-button--danger-solid" disabled={submitting}>
          {submitting ? 'Removendo…' : 'Remover'}
        </button>
      </footer>
    </form>
  </div>
</dialog>
