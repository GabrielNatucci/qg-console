<script lang="ts">
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import type { SubmitFunction } from '@sveltejs/kit';
  import { tick } from 'svelte';
  import { ICON_OPTIONS, iconLabel } from '$lib/icons';
  import { clearServiceDraft, saveServiceDraft } from '$lib/service-draft';
  import type { EditedService, ServiceFormErrors, ServiceFormValues } from '$lib/service-view';
  import ServiceIcon from './ServiceIcon.svelte';

  interface Props {
    /** Action do formulário, por exemplo `?/addService`. */
    action: string;
    heading: string;
    description: string;
    submitLabel?: string;
    /** Para onde o foco vai ao fechar, se o botão que abriu o modal sumiu da página. */
    fallbackFocus?: () => HTMLElement | null;
    /**
     * Mostra o botão Remover no modo de edição. Recebe o serviço e o elemento
     * que deve receber o foco depois da remoção. Para voltar à edição quando a
     * confirmação for cancelada, chame `resume()`.
     */
    onremove?: (service: EditedService, returnFocusTo: HTMLElement | null) => void;
    /**
     * Guarda o que foi digitado quando a sessão expira, para o painel reabrir o
     * modal preenchido depois do login (veja `$lib/service-draft`).
     */
    keepDraft?: boolean;
    /** Grupos já usados no painel, oferecidos no campo Grupo. */
    groups?: string[];
    /** Link de Entrar, que volta para este painel depois do login. */
    loginHref?: string;
    /** Painel do formulário, guardado no rascunho para retomá-lo só nele. */
    dashboardId?: number;
  }

  let {
    action,
    heading,
    description,
    submitLabel = 'Salvar serviço',
    fallbackFocus,
    onremove,
    keepDraft = false,
    groups = [],
    loginHref = '/login',
    dashboardId
  }: Props = $props();

  const emptyValues: ServiceFormValues = {
    name: '',
    url: '',
    monitoring: true,
    ignoreTlsErrors: false,
    group: '',
    icon: ''
  };

  // Opção "Novo grupo" do seletor. Começa com espaço, que nenhum grupo salvo tem
  // (o servidor tira os espaços das pontas), então não se confunde com um grupo.
  const NEW_GROUP = ' new';

  let dialog: HTMLDialogElement | undefined = $state();
  let form: HTMLFormElement | undefined = $state();
  let values: ServiceFormValues = $state({ ...emptyValues });
  let errors: ServiceFormErrors = $state({});
  let edited: EditedService | undefined = $state();
  let submitting = $state(false);
  let sessionExpired = $state(false);
  // Aviso informativo (não é erro), por exemplo ao retomar um rascunho.
  let notice = $state('');
  let opener: HTMLElement | null = null;
  // Fechamentos em que o foco não volta logo ao botão que abriu o modal: depois de
  // salvar (volta quando a grade atualizar) e ao passar para a confirmação de remoção.
  let skipFocusOnClose = false;
  // Botão que abriu a edição, guardado enquanto a confirmação de remoção está aberta.
  let openerBeforeRemove: HTMLElement | null = null;
  let removeButton: HTMLButtonElement | undefined = $state();
  // Grupo escolhido no seletor (vazio = sem grupo) e o nome digitado para um grupo novo.
  let groupChoice = $state('');
  let newGroup = $state('');
  let newGroupInput: HTMLInputElement | undefined = $state();
  let iconsOpen = $state(false);
  let iconToggle: HTMLButtonElement | undefined = $state();
  // Grupo enviado: o escolhido na lista ou o digitado.
  const groupValue = $derived(groupChoice === NEW_GROUP ? newGroup : groupChoice);

  // O grupo escolhido sumiu da lista com o modal aberto (por exemplo, o último
  // serviço dele foi removido em outra aba): passa para "Novo grupo" com o nome
  // à vista, em vez de o seletor ficar em branco e enviar um grupo escondido.
  $effect(() => {
    if (groupChoice !== '' && groupChoice !== NEW_GROUP && !groups.includes(groupChoice)) {
      newGroup = groupChoice;
      groupChoice = NEW_GROUP;
    }
  });

  const id = $props.id();

  interface OpenOptions {
    errors?: ServiceFormErrors;
    /** Serviço editado; sem ele, o modal cadastra um serviço novo. */
    service?: EditedService;
    notice?: string;
  }

  /** Abre o modal com os valores informados (vazio por padrão). */
  export async function open(initial: ServiceFormValues = emptyValues, options: OpenOptions = {}) {
    if (!dialog || dialog.open) return;
    // Sem um controle focado (por exemplo, ao retomar um rascunho), o foco vai para `fallbackFocus`.
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body ? active : null;
    values = { ...initial };
    // Um grupo que não está na lista (por exemplo, digitado num rascunho) abre como grupo novo.
    const group = initial.group.trim();
    groupChoice = group === '' ? '' : groups.includes(group) ? group : NEW_GROUP;
    newGroup = groupChoice === NEW_GROUP ? initial.group : '';
    iconsOpen = false;
    errors = { ...options.errors };
    edited = options.service && { ...options.service };
    notice = options.notice ?? '';
    submitting = false;
    sessionExpired = false;
    dialog.showModal();
    await tick();
    focusFirstField();
  }

  /**
   * Volta à edição depois de a confirmação de remoção ser cancelada, com o que
   * já tinha sido digitado e o foco em Remover serviço.
   */
  export async function resume() {
    if (!dialog || dialog.open || !edited) return;
    opener = openerBeforeRemove;
    openerBeforeRemove = null;
    dialog.showModal();
    await tick();
    removeButton?.focus();
  }

  /**
   * Guarda a edição em andamento como rascunho, para retomá-la depois do login
   * (usado quando a sessão expira na confirmação de remoção).
   */
  export function keepDraftForLogin() {
    saveDraft();
  }

  function saveDraft() {
    if (!keepDraft) return;
    saveServiceDraft({
      values: { ...$state.snapshot(values), group: groupValue },
      service: $state.snapshot(edited),
      dashboardId
    });
  }

  function focusFirstField() {
    if (!errors.name && !errors.url && errors.group) {
      (groupChoice === NEW_GROUP ? newGroupInput : form?.querySelector<HTMLElement>('[data-group-select]'))?.focus();
      return;
    }
    if (!errors.name && !errors.url && errors.icon) {
      iconsOpen = true;
      iconToggle?.focus();
      return;
    }
    const field = errors.name ? 'name' : errors.url ? 'url' : errors.form ? undefined : 'name';
    const target = field ? form?.elements.namedItem(field) : form?.querySelector('[data-form-error]');
    if (target instanceof HTMLElement) target.focus();
  }

  async function onGroupChange() {
    if (groupChoice !== NEW_GROUP) return;
    await tick();
    newGroupInput?.focus();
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

  function onclose() {
    // Fechar (cancelar, salvar ou passar para a remoção) encerra o formulário:
    // um rascunho guardado por este modal não vale mais.
    if (keepDraft && !leavingForLogin) clearServiceDraft();
    if (skipFocusOnClose) skipFocusOnClose = false;
    else restoreFocus();
  }

  // Clicar fora do conteúdo (no fundo escurecido) fecha o modal.
  function onclick(event: MouseEvent) {
    if (event.target === dialog && !submitting) dialog.close();
  }

  function oncancel(event: Event) {
    // Esc não fecha enquanto o envio está em andamento.
    if (submitting) event.preventDefault();
  }

  function remove() {
    if (!edited || !onremove) return;
    const service = edited;
    const returnFocusTo = opener;
    openerBeforeRemove = opener;
    opener = null;
    skipFocusOnClose = true;
    dialog?.close();
    onremove(service, returnFocusTo);
  }

  const submit: SubmitFunction = () => {
    submitting = true;
    errors = {};
    notice = '';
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
        const data = result.data as { errors?: ServiceFormErrors } | undefined;
        errors = data?.errors ?? { form: 'Não foi possível salvar o serviço. Tente de novo.' };
        // O serviço sumiu (removido em outra aba): atualiza a grade atrás do modal.
        if (result.status === 404) await invalidateAll();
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
        <h2 id="{id}-title" class="qg-dialog__title">{heading}</h2>
        <p id="{id}-description" class="qg-dialog__description">{description}</p>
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

    <form bind:this={form} method="POST" {action} class="qg-dialog__form" novalidate use:enhance={submit}>
      {#if edited}
        <input type="hidden" name="id" value={edited.id} />
      {/if}
      <!-- Indica ao servidor que as opções abaixo estavam no formulário (checkbox desmarcado não é enviado). -->
      <input type="hidden" name="options" value="1" />
      <div class="qg-field">
        <label class="qg-field__label" for="{id}-name">Nome do serviço</label>
        <input
          id="{id}-name"
          class="qg-field__input"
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
          <p id="{id}-name-error" class="qg-field__error">
            <span class="qg-field__error-mark" aria-hidden="true">!</span>
            {errors.name}
          </p>
        {/if}
      </div>

      <div class="qg-field">
        <label class="qg-field__label" for="{id}-url">URL local</label>
        <input
          id="{id}-url"
          class="qg-field__input qg-field__input--mono"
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
          <p id="{id}-url-error" class="qg-field__error">
            <span class="qg-field__error-mark" aria-hidden="true">!</span>
            {errors.url}
          </p>
        {:else}
          <p id="{id}-url-hint" class="qg-field__hint">Endereço com http:// ou https://.</p>
        {/if}
      </div>

      <div class="qg-field-row">
        <div class="qg-field">
          <label class="qg-field__label" for="{id}-group">Grupo</label>
          <select
            id="{id}-group"
            class="qg-field__input qg-field__select"
            data-group-select
            bind:value={groupChoice}
            onchange={onGroupChange}
            aria-invalid={errors.group && groupChoice !== NEW_GROUP ? 'true' : undefined}
            aria-describedby={errors.group && groupChoice !== NEW_GROUP ? `${id}-group-error` : undefined}
          >
            <option value="">Sem grupo</option>
            {#each groups as group (group)}
              <option value={group}>{group}</option>
            {/each}
            <option value={NEW_GROUP}>＋ Novo grupo…</option>
          </select>
          {#if groupChoice === NEW_GROUP}
            <label class="visually-hidden" for="{id}-new-group">Nome do novo grupo</label>
            <input
              bind:this={newGroupInput}
              id="{id}-new-group"
              class="qg-field__input"
              name="group"
              type="text"
              placeholder="Nome do grupo, ex. Mídia"
              autocomplete="off"
              bind:value={newGroup}
              aria-invalid={errors.group ? 'true' : undefined}
              aria-describedby={errors.group ? `${id}-group-error` : undefined}
            />
          {:else}
            <input type="hidden" name="group" value={groupChoice} />
          {/if}
          {#if errors.group}
            <p id="{id}-group-error" class="qg-field__error">
              <span class="qg-field__error-mark" aria-hidden="true">!</span>
              {errors.group}
            </p>
          {/if}
        </div>

        <div class="qg-field">
          <span class="qg-field__label" id="{id}-icon-label">Ícone</span>
          <button
            bind:this={iconToggle}
            type="button"
            class="qg-field__input qg-field__select icon-toggle"
            aria-expanded={iconsOpen}
            aria-controls="{id}-icons"
            aria-labelledby="{id}-icon-label {id}-icon-current"
            aria-describedby={errors.icon ? `${id}-icon-error` : undefined}
            onclick={() => (iconsOpen = !iconsOpen)}
          >
            <span class="icon-toggle__preview" aria-hidden="true"><ServiceIcon icon={values.icon} size={18} /></span>
            <span id="{id}-icon-current" class="icon-toggle__label">{iconLabel(values.icon)}</span>
            <span class="icon-toggle__caret" aria-hidden="true">▾</span>
          </button>
          {#if errors.icon}
            <p id="{id}-icon-error" class="qg-field__error">
              <span class="qg-field__error-mark" aria-hidden="true">!</span>
              {errors.icon}
            </p>
          {/if}
        </div>
      </div>

      <!-- Os rádios ficam no formulário mesmo com a lista recolhida, para o ícone ir no envio. -->
      <fieldset id="{id}-icons" class="icon-picker" hidden={!iconsOpen}>
        <legend class="visually-hidden">Escolha o ícone</legend>
        <label class="icon-picker__option" title="Padrão">
          <input class="visually-hidden" type="radio" name="icon" value="" bind:group={values.icon} />
          <ServiceIcon icon={null} />
          <span class="visually-hidden">Padrão</span>
        </label>
        {#each ICON_OPTIONS as option (option.key)}
          <label class="icon-picker__option" title={option.label}>
            <input class="visually-hidden" type="radio" name="icon" value={option.key} bind:group={values.icon} />
            <ServiceIcon icon={option.key} />
            <span class="visually-hidden">{option.label}</span>
          </label>
        {/each}
      </fieldset>

      <fieldset class="qg-options">
        <legend class="visually-hidden">Monitoramento</legend>
        <label class="qg-option qg-option--switch">
          <span class="qg-option__text">
            <span class="qg-option__title">Verificar disponibilidade</span>
            <span class="qg-option__hint">Exibe o status online ou offline no cartão.</span>
          </span>
          <input
            class="qg-switch"
            type="checkbox"
            role="switch"
            name="monitoring"
            bind:checked={values.monitoring}
          />
        </label>
        <label class="qg-option">
          <input class="qg-checkbox" type="checkbox" name="ignoreTlsErrors" bind:checked={values.ignoreTlsErrors} />
          <span class="qg-option__text">
            <span class="qg-option__title qg-option__title--small">Ignorar erros de certificado</span>
            <span class="qg-option__hint">
              Para serviços HTTPS com certificado autoassinado. A identidade do servidor deixa de ser conferida.
            </span>
          </span>
        </label>
      </fieldset>

      {#if notice}
        <p class="qg-dialog__notice" role="status">{notice}</p>
      {/if}

      {#if errors.form}
        <p class="qg-dialog__error" role="alert" tabindex="-1" data-form-error>
          <span class="qg-field__error-mark" aria-hidden="true">!</span>
          <span>
            {errors.form}
            {#if sessionExpired}
              <!-- Guarda também o que foi alterado depois do aviso. -->
              <a href={loginHref} onclick={goToLogin}>Entrar</a>
            {/if}
          </span>
        </p>
      {/if}

      <!-- Anuncia os erros dos campos para leitores de tela. -->
      <p class="visually-hidden" aria-live="polite">
        {[errors.name, errors.url, errors.group, errors.icon].filter(Boolean).join(' ')}
      </p>

      <footer class="qg-dialog__footer">
        {#if edited && onremove}
          <button
            bind:this={removeButton}
            type="button"
            class="qg-button qg-button--danger qg-dialog__footer-start"
            disabled={submitting}
            aria-haspopup="dialog"
            onclick={remove}
          >
            Remover serviço
          </button>
        {/if}
        <button type="button" class="qg-button" disabled={submitting} onclick={() => dialog?.close()}>
          Cancelar
        </button>
        <button type="submit" class="qg-button qg-button--primary" disabled={submitting}>
          {submitting ? 'Salvando…' : submitLabel}
        </button>
      </footer>
    </form>
  </div>
</dialog>

<style>
  .icon-toggle {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: var(--qg-space-2);
    text-align: left;
  }

  .icon-toggle__preview {
    flex-shrink: 0;
    color: var(--qg-color-accent);
  }

  .icon-toggle__label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .icon-toggle__caret {
    flex-shrink: 0;
  }

  .icon-picker {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(2.625rem, 1fr));
    gap: var(--qg-space-2);
    margin: calc(-1 * var(--qg-space-2)) 0 0;
    padding: var(--qg-space-3);
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-canvas);
  }

  .icon-picker[hidden] {
    display: none;
  }

  .icon-picker__option {
    display: grid;
    place-items: center;
    height: 2.625rem;
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-sm);
    background: var(--qg-color-surface);
    color: var(--qg-color-accent);
    cursor: pointer;
  }

  .icon-picker__option:hover {
    border-color: var(--qg-color-accent);
  }

  /* Selecionado: borda mais grossa e fundo, além da cor. */
  .icon-picker__option:has(input:checked) {
    border-color: var(--qg-color-accent);
    box-shadow: inset 0 0 0 1px var(--qg-color-accent);
    background: var(--qg-color-surface-selected);
  }

  .icon-picker__option:has(input:focus-visible) {
    outline: 2px solid var(--qg-color-focus);
    outline-offset: 2px;
  }
</style>
