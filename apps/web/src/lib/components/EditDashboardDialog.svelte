<script lang="ts">
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import type { SubmitFunction } from '@sveltejs/kit';
  import { tick } from 'svelte';
  import {
    COLUMN_OPTIONS,
    columnsLabel,
    DENSITY_LABELS,
    type DashboardLayout,
    type Density,
    type LayoutFormErrors,
    type LayoutSaveOutcome,
    layoutSaveOutcome,
    saveDeadline
  } from '$lib/layout-view';

  interface Props {
    dashboardName: string;
    /**
     * Recebe o layout em edição a cada mudança, para a grade mostrar a prévia, e
     * `undefined` quando o modal fecha (a grade volta ao layout salvo).
     */
    onpreview: (layout: DashboardLayout | undefined) => void;
    /** Recebe o layout que o servidor confirmou ter salvo, antes da recarga dos dados. */
    onsaved: (layout: DashboardLayout) => void;
    /** Para onde o foco vai ao fechar, se o botão que abriu o modal sumiu da página. */
    fallbackFocus?: () => HTMLElement | null;
  }

  let { dashboardName, onpreview, onsaved, fallbackFocus }: Props = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let columnsSelect: HTMLSelectElement | undefined = $state();
  let values: DashboardLayout = $state({ columns: 3, density: 'comfortable' });
  let errors: LayoutFormErrors = $state({});
  let submitting = $state(false);
  let sessionExpired = $state(false);
  let opener: HTMLElement | null = null;

  const id = $props.id();
  const densities = Object.entries(DENSITY_LABELS) as [Density, string][];

  /** Abre o modal com o layout salvo do painel. */
  export async function open(layout: DashboardLayout) {
    if (!dialog || dialog.open) return;
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body ? active : null;
    values = { ...layout };
    errors = {};
    submitting = false;
    sessionExpired = false;
    dialog.showModal();
    await tick();
    columnsSelect?.focus();
  }

  function preview() {
    onpreview({ ...values });
  }

  // Fechar sem salvar (Cancelar, ×, Esc ou clique fora) descarta a prévia.
  function onclose() {
    onpreview(undefined);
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

  // Os campos ficam bloqueados durante o envio (o FormData já foi montado), para
  // nenhuma mudança feita nesse meio-tempo ser descartada em silêncio. Se o servidor
  // não responder no prazo, a requisição é abortada e o modal volta a aceitar ações.
  const submit: SubmitFunction = ({ controller }) => {
    submitting = true;
    errors = {};
    sessionExpired = false;
    const sent = { ...values };
    let expired = false;
    const disarm = saveDeadline(controller, () => {
      expired = true;
      void showError(layoutSaveOutcome('timeout'));
    });
    return async ({ result, update }) => {
      disarm();
      if (expired) return;
      const outcome = layoutSaveOutcome(result);
      if (outcome.kind === 'saved') {
        // A grade passa a usar o layout salvo já, sem esperar a recarga dos dados:
        // assim ela não pisca no antigo e uma recarga lenta não prende o modal.
        onsaved(outcome.layout ?? sent);
        submitting = false;
        dialog?.close();
        invalidateAll().catch(() => {});
        return;
      }
      if (outcome.kind === 'redirect') {
        submitting = false;
        await update();
        return;
      }
      await showError(outcome);
    };
  };

  async function showError(outcome: Extract<LayoutSaveOutcome, { errors: LayoutFormErrors }>) {
    submitting = false;
    errors = outcome.errors;
    sessionExpired = outcome.kind === 'rejected' && outcome.sessionExpired;
    // Sem resposta, o layout pode ter sido gravado: recarrega os dados em segundo
    // plano para Cancelar mostrar o que está salvo. A prévia continua até lá.
    if (outcome.kind === 'uncertain') invalidateAll().catch(() => {});
    await tick();
    dialog?.querySelector<HTMLElement>('[data-form-error], [aria-invalid="true"]')?.focus();
  }
</script>

<dialog
  bind:this={dialog}
  class="qg-dialog"
  aria-labelledby="{id}-title"
  aria-describedby="{id}-description"
  {onclose}
  {oncancel}
  {onclick}
>
  <div class="qg-dialog__content">
    <header class="qg-dialog__header">
      <div>
        <h2 id="{id}-title" class="qg-dialog__title">Editar painel</h2>
        <p id="{id}-description" class="qg-dialog__description">
          Personalize a grade de serviços do {dashboardName}.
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

    <form method="POST" action="?/saveLayout" class="qg-dialog__form" novalidate use:enhance={submit}>
      <div class="layout-fields">
        <div class="qg-field">
          <label class="qg-field__label" for="{id}-columns">Colunas</label>
          <select
            bind:this={columnsSelect}
            id="{id}-columns"
            class="qg-field__input qg-field__select"
            name="columns"
            bind:value={values.columns}
            onchange={preview}
            disabled={submitting}
            aria-invalid={errors.columns ? 'true' : undefined}
            aria-describedby={errors.columns ? `${id}-columns-error` : `${id}-columns-hint`}
          >
            {#each COLUMN_OPTIONS as option (option)}
              <option value={option}>{columnsLabel(option)}</option>
            {/each}
          </select>
          {#if errors.columns}
            <p id="{id}-columns-error" class="qg-field__error">
              <span class="qg-field__error-mark" aria-hidden="true">!</span>
              {errors.columns}
            </p>
          {:else}
            <p id="{id}-columns-hint" class="qg-field__hint">Em telas estreitas, a grade usa menos colunas.</p>
          {/if}
        </div>

        <div class="qg-field">
          <label class="qg-field__label" for="{id}-density">Densidade</label>
          <select
            id="{id}-density"
            class="qg-field__input qg-field__select"
            name="density"
            bind:value={values.density}
            onchange={preview}
            disabled={submitting}
            aria-invalid={errors.density ? 'true' : undefined}
            aria-describedby={errors.density ? `${id}-density-error` : undefined}
          >
            {#each densities as [value, label] (value)}
              <option {value}>{label}</option>
            {/each}
          </select>
          {#if errors.density}
            <p id="{id}-density-error" class="qg-field__error">
              <span class="qg-field__error-mark" aria-hidden="true">!</span>
              {errors.density}
            </p>
          {/if}
        </div>
      </div>

      {#if errors.form}
        <p class="qg-dialog__error" role="alert" tabindex="-1" data-form-error>
          <span class="qg-field__error-mark" aria-hidden="true">!</span>
          <span>
            {errors.form}
            {#if sessionExpired}
              <a href="/login">Entrar</a>
            {/if}
          </span>
        </p>
      {/if}

      <footer class="qg-dialog__footer">
        <button type="button" class="qg-button" disabled={submitting} onclick={() => dialog?.close()}>
          Cancelar
        </button>
        <button type="submit" class="qg-button qg-button--primary" disabled={submitting}>
          {submitting ? 'Salvando…' : 'Salvar layout'}
        </button>
      </footer>
    </form>
  </div>
</dialog>

<style>
  .layout-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
    gap: var(--qg-space-4) 1.125rem;
  }
</style>
