<script lang="ts">
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import type { SubmitFunction } from '@sveltejs/kit';
  import { tick } from 'svelte';

  interface Props {
    dashboardName: string;
    /** Quantos serviços saem junto com o painel. */
    serviceCount: number;
    /** Chamada ao cancelar, por exemplo para voltar ao Editar painel. */
    oncancel?: () => void;
    /** Link de Entrar, que volta para este painel depois do login. */
    loginHref?: string;
  }

  let { dashboardName, serviceCount, oncancel: onCancel, loginHref = '/login' }: Props = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let cancelButton: HTMLButtonElement | undefined = $state();
  let error = $state('');
  let sessionExpired = $state(false);
  let submitting = $state(false);
  let removed = false;

  const id = $props.id();

  export async function open() {
    if (!dialog || dialog.open) return;
    error = '';
    sessionExpired = false;
    submitting = false;
    removed = false;
    dialog.showModal();
    await tick();
    // Começa no botão seguro: Enter por engano não remove nada.
    cancelButton?.focus();
  }

  function onclose() {
    if (!removed) onCancel?.();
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
        removed = true;
        dialog?.close();
        // `/` abre o primeiro painel que sobrou.
        await goto('/', { invalidateAll: true, replaceState: true });
        return;
      }
      if (result.type === 'failure') {
        const data = result.data as { errors?: { form?: string } } | undefined;
        error = data?.errors?.form ?? 'Não foi possível remover o painel. Tente de novo.';
      } else if (result.type === 'error') {
        sessionExpired = result.status === 401;
        error = sessionExpired
          ? 'Sua sessão expirou. Entre de novo para remover.'
          : 'Não foi possível remover o painel. Tente de novo.';
      } else {
        await update();
        return;
      }
      await tick();
      dialog?.querySelector<HTMLElement>('[data-form-error]')?.focus();
    };
  };

  const servicesText = $derived(
    serviceCount === 0
      ? 'O painel está vazio.'
      : `${serviceCount === 1 ? 'O serviço dele também é removido' : `Os ${serviceCount} serviços dele também são removidos`}, com o histórico.`
  );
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
    <h2 id="{id}-title" class="qg-dialog__title">Remover painel?</h2>
    <p id="{id}-description" class="qg-dialog__text">
      O painel <strong>{dashboardName}</strong> sai do seletor. {servicesText} Esta ação não pode ser desfeita.
    </p>

    <form method="POST" action="?/deleteDashboard" use:enhance={submit}>
      {#if error}
        <p class="qg-dialog__error qg-dialog__error--spaced" role="alert" tabindex="-1" data-form-error>
          <span class="qg-field__error-mark" aria-hidden="true">!</span>
          <span>
            {error}
            {#if sessionExpired}
              <a href={loginHref}>Entrar</a>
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
          {submitting ? 'Removendo…' : 'Remover painel'}
        </button>
      </footer>
    </form>
  </div>
</dialog>
