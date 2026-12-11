<script lang="ts">
  import { enhance } from '$app/forms';
  import type { SubmitFunction } from '@sveltejs/kit';
  import { tick } from 'svelte';
  import type { ServiceFormErrors, ServiceFormValues } from '$lib/service-view';

  interface Props {
    /** Action do formulário, por exemplo `?/addService`. */
    action: string;
    heading: string;
    description: string;
    submitLabel?: string;
    /** Para onde o foco vai ao fechar, se o botão que abriu o modal sumiu da página. */
    fallbackFocus?: () => HTMLElement | null;
    /**
     * Chave no `sessionStorage` para guardar o que foi digitado quando a sessão
     * expira, até o admin entrar de novo (veja `restoreDraft`).
     */
    draftKey?: string;
  }

  let {
    action,
    heading,
    description,
    submitLabel = 'Salvar serviço',
    fallbackFocus,
    draftKey
  }: Props = $props();

  const emptyValues: ServiceFormValues = { name: '', url: '' };

  let dialog: HTMLDialogElement | undefined = $state();
  let form: HTMLFormElement | undefined = $state();
  let values: ServiceFormValues = $state({ ...emptyValues });
  let errors: ServiceFormErrors = $state({});
  let submitting = $state(false);
  let sessionExpired = $state(false);
  // Aviso informativo (não é erro), por exemplo ao retomar um rascunho.
  let notice = $state('');
  let opener: HTMLElement | null = null;
  // Fechamento depois de salvar: o foco volta só depois de a grade atualizar.
  let closingAfterSave = false;

  const id = $props.id();

  /** Abre o modal com os valores, erros e aviso informados (vazio por padrão). */
  export async function open(
    initial: ServiceFormValues = emptyValues,
    initialErrors: ServiceFormErrors = {},
    initialNotice = ''
  ) {
    if (!dialog || dialog.open) return;
    notice = initialNotice;
    // Sem um controle focado (por exemplo, ao retomar um rascunho), o foco vai para `fallbackFocus`.
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body ? active : null;
    values = { ...initial };
    errors = { ...initialErrors };
    submitting = false;
    sessionExpired = false;
    dialog.showModal();
    await tick();
    focusFirstField();
  }

  function saveDraft() {
    if (!draftKey) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ values: $state.snapshot(values) }));
    } catch {
      // Sem armazenamento disponível (modo privado, bloqueio): o rascunho se perde.
    }
  }

  /**
   * Reabre o modal com o rascunho guardado quando a sessão expirou, se houver.
   * O rascunho é apagado ao ser lido.
   */
  export function restoreDraft() {
    if (!draftKey) return;
    let draft: { values?: Partial<ServiceFormValues> } | undefined;
    try {
      const raw = sessionStorage.getItem(draftKey);
      sessionStorage.removeItem(draftKey);
      draft = raw ? JSON.parse(raw) : undefined;
    } catch {
      return;
    }
    const name = draft?.values?.name;
    const url = draft?.values?.url;
    if (typeof name !== 'string' || typeof url !== 'string') return;
    open({ name, url }, {}, 'Você entrou de novo. Confira os dados e salve o serviço.');
  }

  function focusFirstField() {
    const field = errors.name ? 'name' : errors.url ? 'url' : errors.form ? undefined : 'name';
    const target = field ? form?.elements.namedItem(field) : form?.querySelector('[data-form-error]');
    if (target instanceof HTMLElement) target.focus();
  }

  function restoreFocus() {
    const target = opener?.isConnected ? opener : fallbackFocus?.();
    target?.focus();
    opener = null;
  }

  // O admin clicou em Entrar: o rascunho precisa sobreviver até a volta ao painel.
  let leavingForLogin = false;

  function goToLogin() {
    saveDraft();
    leavingForLogin = true;
  }

  function clearDraft() {
    if (!draftKey) return;
    try {
      sessionStorage.removeItem(draftKey);
    } catch {
      // Sem armazenamento disponível: não há rascunho.
    }
  }

  function onclose() {
    // Fechar (cancelar ou salvar) encerra o formulário: o rascunho guardado não vale mais.
    if (!leavingForLogin) clearDraft();
    if (!closingAfterSave) restoreFocus();
  }

  // Clicar fora do conteúdo (no fundo escurecido) fecha o modal.
  function onclick(event: MouseEvent) {
    if (event.target === dialog && !submitting) dialog.close();
  }

  function oncancel(event: Event) {
    // Esc não fecha enquanto o envio está em andamento.
    if (submitting) event.preventDefault();
  }

  const submit: SubmitFunction = () => {
    submitting = true;
    errors = {};
    notice = '';
    sessionExpired = false;
    return async ({ result, update }) => {
      submitting = false;
      if (result.type === 'success') {
        closingAfterSave = true;
        dialog?.close();
        await update();
        closingAfterSave = false;
        restoreFocus();
        return;
      }
      if (result.type === 'failure') {
        const data = result.data as { errors?: ServiceFormErrors } | undefined;
        errors = data?.errors ?? { form: 'Não foi possível salvar o serviço. Tente de novo.' };
      } else if (result.type === 'error') {
        sessionExpired = result.status === 401;
        if (sessionExpired) saveDraft();
        errors = {
          form: sessionExpired
            ? 'Sua sessão expirou. Entre de novo para salvar; o que você digitou fica guardado.'
            : 'Não foi possível salvar o serviço. Tente de novo.'
        };
      } else {
        await update();
        return;
      }
      await tick();
      focusFirstField();
    };
  };
</script>

<dialog
  bind:this={dialog}
  class="dialog"
  aria-labelledby="{id}-title"
  aria-describedby="{id}-description"
  {onclose}
  {oncancel}
  {onclick}
>
  <div class="dialog__content">
    <header class="dialog__header">
      <div>
        <h2 id="{id}-title" class="dialog__title">{heading}</h2>
        <p id="{id}-description" class="dialog__description">{description}</p>
      </div>
      <button
        type="button"
        class="dialog__close"
        aria-label="Fechar"
        disabled={submitting}
        onclick={() => dialog?.close()}
      >
        <span aria-hidden="true">×</span>
      </button>
    </header>

    <form bind:this={form} method="POST" {action} class="dialog__form" novalidate use:enhance={submit}>
      <div class="field">
        <label class="field__label" for="{id}-name">Nome do serviço</label>
        <input
          id="{id}-name"
          class="field__input"
          name="name"
          type="text"
          placeholder="Ex. Jellyfin"
          autocomplete="off"
          required
          bind:value={values.name}
          aria-invalid={errors.name ? 'true' : undefined}
          aria-describedby={errors.name ? `${id}-name-error` : undefined}
        />
        {#if errors.name}
          <p id="{id}-name-error" class="field__error">
            <span class="field__error-mark" aria-hidden="true">!</span>
            {errors.name}
          </p>
        {/if}
      </div>

      <div class="field">
        <label class="field__label" for="{id}-url">URL local</label>
        <input
          id="{id}-url"
          class="field__input field__input--mono"
          name="url"
          type="url"
          inputmode="url"
          placeholder="http://192.168.1.50:8096"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          required
          bind:value={values.url}
          aria-invalid={errors.url ? 'true' : undefined}
          aria-describedby={errors.url ? `${id}-url-error` : `${id}-url-hint`}
        />
        {#if errors.url}
          <p id="{id}-url-error" class="field__error">
            <span class="field__error-mark" aria-hidden="true">!</span>
            {errors.url}
          </p>
        {:else}
          <p id="{id}-url-hint" class="field__hint">Endereço com http:// ou https://.</p>
        {/if}
      </div>

      {#if notice}
        <p class="dialog__notice" role="status">{notice}</p>
      {/if}

      {#if errors.form}
        <p class="dialog__error" role="alert" tabindex="-1" data-form-error>
          <span class="field__error-mark" aria-hidden="true">!</span>
          <span>
            {errors.form}
            {#if sessionExpired}
              <!-- Guarda também o que foi alterado depois do aviso. -->
              <a href="/login" onclick={goToLogin}>Entrar</a>
            {/if}
          </span>
        </p>
      {/if}

      <!-- Anuncia os erros dos campos para leitores de tela. -->
      <p class="visually-hidden" aria-live="polite">
        {[errors.name, errors.url].filter(Boolean).join(' ')}
      </p>

      <footer class="dialog__footer">
        <button type="button" class="button" disabled={submitting} onclick={() => dialog?.close()}>
          Cancelar
        </button>
        <button type="submit" class="button button--primary" disabled={submitting}>
          {submitting ? 'Salvando…' : submitLabel}
        </button>
      </footer>
    </form>
  </div>
</dialog>

<style>
  .dialog {
    width: min(calc(100% - 2rem), 31.375rem);
    max-height: calc(100dvh - 2rem);
    padding: 0;
    border: 1px solid var(--qg-color-border);
    border-radius: 15px;
    background: var(--qg-color-surface);
    color: var(--qg-color-text);
    overflow: auto;
    overscroll-behavior: contain;
  }

  .dialog::backdrop {
    background: rgb(21 38 60 / 0.45);
  }

  .dialog__content {
    padding: 1.25rem var(--qg-space-6) var(--qg-space-6);
  }

  .dialog__header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--qg-space-4);
  }

  .dialog__title {
    font-size: 1.75rem;
    font-weight: var(--qg-weight-bold);
    line-height: 1.3;
  }

  .dialog__description {
    margin-top: 0.1875rem;
    color: var(--qg-color-text-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-medium);
  }

  .dialog__close {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 2.25rem;
    height: 2.625rem;
    padding: 0;
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-surface);
    color: var(--qg-color-text);
    font-size: 1.25rem;
    font-weight: var(--qg-weight-bold);
    line-height: 1;
    cursor: pointer;
  }

  .dialog__close:hover:not(:disabled) {
    border-color: var(--qg-color-accent);
    color: var(--qg-color-accent);
  }

  .dialog__form {
    display: flex;
    flex-direction: column;
    gap: var(--qg-space-4);
    margin-top: var(--qg-space-6);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.4375rem;
  }

  .field__label {
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-bold);
  }

  .field__input {
    min-width: 0;
    min-height: 2.625rem;
    padding: 0 0.6875rem;
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-sm);
    background: var(--qg-color-canvas);
    color: var(--qg-color-text);
    font: inherit;
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-medium);
  }

  .field__input--mono {
    font-family: var(--qg-font-mono);
  }

  .field__input::placeholder {
    color: var(--qg-color-text-muted);
    opacity: 1;
  }

  .field__input:focus-visible {
    border-color: var(--qg-color-accent);
  }

  .field__input[aria-invalid='true'] {
    border-color: var(--qg-color-status-offline);
  }

  .field__hint {
    color: var(--qg-color-text-muted);
    font-size: var(--qg-text-xs);
    font-weight: var(--qg-weight-medium);
  }

  .field__error,
  .dialog__error {
    display: flex;
    align-items: flex-start;
    gap: var(--qg-space-2);
    color: var(--qg-color-status-offline);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-bold);
  }

  .dialog__notice {
    padding: var(--qg-space-3);
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-surface-selected);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-semibold);
  }

  .dialog__error a {
    color: var(--qg-color-accent);
  }

  .field__error-mark {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 1.125rem;
    height: 1.125rem;
    margin-top: 0.0625rem;
    border-radius: 50%;
    background: var(--qg-color-status-offline);
    color: var(--qg-color-on-accent);
    font-size: var(--qg-text-xs);
    line-height: 1;
  }

  .dialog__footer {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: var(--qg-space-3);
    margin-top: var(--qg-space-2);
    padding-top: 1.25rem;
    border-top: 1px solid var(--qg-color-border);
  }

  .button {
    min-height: 2.625rem;
    padding: 0 0.8125rem;
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-surface);
    color: var(--qg-color-text);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-bold);
    cursor: pointer;
  }

  .button:hover:not(:disabled) {
    border-color: var(--qg-color-accent);
  }

  .button--primary {
    border-color: var(--qg-color-accent);
    background: var(--qg-color-accent);
    color: var(--qg-color-on-accent);
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.6;
  }

  @media (max-width: 22.5rem) {
    .dialog__content {
      padding: var(--qg-space-4);
    }

    .dialog__title {
      font-size: 1.5rem;
    }
  }
</style>
