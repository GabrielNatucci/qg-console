<script lang="ts">
  import { enhance } from '$app/forms';
  import type { SubmitFunction } from '@sveltejs/kit';
  import { flushSync, tick } from 'svelte';
  import type { EditedService } from '$lib/service-view';

  interface Props {
    /** Serviços da grade, de onde vem o nome atual enquanto a confirmação está aberta. */
    services: { id: number; name: string }[];
    /** Para onde o foco vai depois de remover, quando o cartão já saiu da grade. */
    fallbackFocus?: () => HTMLElement | null;
    /** Link de Entrar, que volta para este painel depois do login. */
    loginHref?: string;
  }

  let { services, fallbackFocus, loginHref = '/login' }: Props = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let cancelButton: HTMLButtonElement | undefined = $state();
  let service: EditedService | undefined = $state();
  // O serviço saiu da grade com a confirmação aberta (ou já tinha saído ao abrir).
  let missing = $state(false);
  let error = $state('');
  let sessionExpired = $state(false);
  let submitting = $state(false);
  let returnFocusTo: HTMLElement | null = null;
  let onCancel: (() => void) | undefined;
  let onLogin: (() => void) | undefined;
  let skipFocusOnClose = false;

  const id = $props.id();

  interface OpenOptions {
    /** Recebe o foco depois de remover (ou ao cancelar, sem `oncancel`). */
    focusAfter?: HTMLElement | null;
    /** Chamada ao cancelar, por exemplo para voltar à edição. */
    oncancel?: () => void;
    /** Chamada ao clicar em Entrar no aviso de sessão expirada, por exemplo para guardar a edição. */
    onlogin?: () => void;
  }

  // Acompanha a grade: mostra o nome novo de um serviço renomeado em outra aba e avisa
  // se ele foi removido. Durante o envio, sair da grade é efeito desta remoção.
  $effect(() => {
    if (!service || submitting) return;
    const { id } = service;
    const current = services.find((item) => item.id === id);
    missing = !current;
    if (current) service.name = current.name;
  });

  /**
   * Pede confirmação para remover `target`. Depois de remover, o foco vai para
   * `focusAfter` ou, se ele sumiu, para `fallbackFocus`.
   */
  export async function open(target: EditedService, options: OpenOptions = {}) {
    if (!dialog || dialog.open) return;
    service = { ...target };
    returnFocusTo = options.focusAfter ?? null;
    onCancel = options.oncancel;
    onLogin = options.onlogin;
    error = '';
    sessionExpired = false;
    submitting = false;
    // O modal dá foco a um botão ao abrir, e leitores de tela leem a descrição nessa
    // hora: o texto deste serviço já precisa estar na página.
    flushSync();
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

  const submit: SubmitFunction = ({ cancel }) => {
    // Já removido em outra aba, e a grade já mostra isso: nada a pedir ao servidor.
    if (missing) {
      cancel();
      skipFocusOnClose = true;
      dialog?.close();
      restoreFocus();
      return;
    }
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
    <!-- Uma mudança com a confirmação aberta também é anunciada para leitores de tela. -->
    <p id="{id}-description" class="qg-dialog__text remove-text" aria-live="polite" aria-atomic="true">
      {#if missing}
        O atalho <strong>{service?.name}</strong> já foi removido em outra aba ou dispositivo.
        <strong>Remover</strong> só encerra a edição.
      {:else}
        O atalho <strong>{service?.name}</strong> sai da grade. Esta ação não pode ser desfeita.
      {/if}
    </p>

    <form method="POST" action="?/deleteService" use:enhance={submit}>
      <input type="hidden" name="id" value={service?.id ?? ''} />

      {#if error}
        <p class="qg-dialog__error qg-dialog__error--spaced" role="alert" tabindex="-1" data-form-error>
          <span class="qg-field__error-mark" aria-hidden="true">!</span>
          <span>
            {error}
            {#if sessionExpired}
              <a href={loginHref} onclick={() => onLogin?.()}>Entrar</a>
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

<style>
  .remove-text {
    overflow-wrap: anywhere;
  }
</style>
