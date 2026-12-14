<script lang="ts">
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import type { SubmitFunction } from '@sveltejs/kit';
  import { tick, untrack } from 'svelte';
  import {
    CARD_SHAPE_LABELS,
    CARD_SHAPES,
    MAX_WEATHER_CITY_LENGTH,
    THEME_OPTIONS,
    WIDGET_CONTENT_LABELS,
    WIDGET_CONTENTS,
    WIDGET_POSITION_LABELS,
    WIDGET_POSITIONS,
    type AppearanceFormErrors,
    type Theme,
    type DashboardSettings,
    type WidgetContent,
    type WidgetPosition
  } from '$lib/appearance-view';
  import { saveDeadline } from '$lib/layout-view';
  import { timeZoneOptions } from '$lib/weather-view';

  interface Props {
    dashboardName: string;
    /**
     * Recebe as configurações em edição a cada mudança, para o painel mostrar a
     * prévia, e `undefined` quando o modal fecha sem salvar (volta às salvas).
     */
    onpreview: (settings: DashboardSettings | undefined) => void;
    /** Recebe as configurações que o servidor confirmou ter salvo, antes da recarga dos dados. */
    onsaved: (settings: DashboardSettings) => void;
    /** Para onde o foco vai ao fechar, se o botão que abriu o modal sumiu da página. */
    fallbackFocus?: () => HTMLElement | null;
    /** Link de Entrar, que volta para este painel depois do login. */
    loginHref?: string;
    /**
     * Tema atual da aplicação (o painel o atualiza pelo polling). Enquanto o admin
     * não mexe no tema, o modal acompanha este valor, inclusive na prévia.
     */
    appTheme?: Theme;
  }

  let { dashboardName, onpreview, onsaved, fallbackFocus, loginHref = '/login', appTheme }: Props = $props();

  let dialog: HTMLDialogElement | undefined = $state();
  let values = $state({
    theme: 'estacao' as DashboardSettings['appearance']['theme'],
    cardShape: 'rectangular' as DashboardSettings['appearance']['cardShape'],
    widgets: 'health' as WidgetContent,
    timeZone: 'America/Sao_Paulo',
    weatherCity: 'São Paulo',
    position: 'top' as WidgetPosition
  });
  // O admin escolheu um tema neste modal. Sem escolha, o envio pede ao servidor
  // para manter o tema atual (que pode ter mudado em outra aba).
  let themeChanged = $state(false);
  let isOpen = $state(false);
  // A página está mostrando a prévia deste modal.
  let previewing = false;

  // Tema marcado no modal: o escolhido pelo admin ou, sem escolha, o atual da
  // aplicação (que pode mudar em outra aba com o modal aberto).
  const shownTheme = $derived(themeChanged || !appTheme ? values.theme : appTheme);

  // Tema trocado em outra aba com o modal aberto e sem escolha do admin: a prévia,
  // se houver, passa ao tema novo em vez de voltar ao antigo.
  $effect(() => {
    void shownTheme;
    if (isOpen && !themeChanged) untrack(() => previewing && preview());
  });
  const timeZones = $derived(timeZoneOptions(values.timeZone));
  let errors: AppearanceFormErrors = $state({});
  let submitting = $state(false);
  let sessionExpired = $state(false);
  let opener: HTMLElement | null = null;
  let saved = false;

  const id = $props.id();

  const FAILED = 'Não foi possível salvar as configurações. Tente de novo.';
  const UNCERTAIN = 'Sem resposta do servidor: as configurações podem ter sido salvas ou não. Salve de novo para garantir.';

  /** Abre o modal com as configurações salvas do painel. */
  export async function open({ appearance, widgets }: DashboardSettings) {
    if (!dialog || dialog.open) return;
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body ? active : null;
    themeChanged = false;
    previewing = false;
    values = {
      ...appearance,
      widgets: widgets.content,
      timeZone: widgets.timeZone,
      weatherCity: widgets.weatherCity,
      position: widgets.position
    };
    errors = {};
    submitting = false;
    sessionExpired = false;
    saved = false;
    dialog.showModal();
    isOpen = true;
    await tick();
    dialog.querySelector<HTMLElement>('input[name="theme"]:checked')?.focus();
  }

  function current(): DashboardSettings {
    return {
      appearance: { theme: shownTheme, cardShape: values.cardShape },
      widgets: {
        content: values.widgets,
        timeZone: values.timeZone,
        weatherCity: values.weatherCity.trim(),
        position: values.position
      }
    };
  }

  function preview() {
    previewing = true;
    onpreview(current());
  }

  function chooseTheme(theme: Theme) {
    values.theme = theme;
    themeChanged = true;
    preview();
  }

  // Ao fechar, a prévia sai: sem salvar (Cancelar, ×, Esc ou clique fora) volta à
  // aparência salva; depois de salvar, a página usa a confirmada pelo servidor e,
  // quando os dados recarregarem, a mais recente (inclusive de outra aba).
  function onclose() {
    isOpen = false;
    previewing = false;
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

  async function showError(next: AppearanceFormErrors, uncertain = false) {
    submitting = false;
    errors = next;
    // Sem resposta, a escolha pode ter sido gravada: recarrega os dados em segundo plano.
    if (uncertain) invalidateAll().catch(() => {});
    await tick();
    // Foco no primeiro campo com erro (o erro é a descrição dele) ou no aviso geral.
    dialog?.querySelector<HTMLElement>('[aria-invalid="true"], [data-form-error]')?.focus();
  }

  const submit: SubmitFunction = ({ controller }) => {
    submitting = true;
    errors = {};
    sessionExpired = false;
    const sent = current();
    let expired = false;
    const disarm = saveDeadline(controller, () => {
      expired = true;
      void showError({ form: UNCERTAIN }, true);
    });
    return async ({ result, update }) => {
      disarm();
      if (expired) return;
      if (result.type === 'success') {
        // A página passa a usar a aparência salva já, sem esperar a recarga dos dados.
        const data = result.data as Partial<DashboardSettings> | undefined;
        onsaved({ appearance: data?.appearance ?? sent.appearance, widgets: data?.widgets ?? sent.widgets });
        saved = true;
        submitting = false;
        dialog?.close();
        invalidateAll().catch(() => {});
        return;
      }
      if (result.type === 'redirect') {
        submitting = false;
        await update();
        return;
      }
      if (result.type === 'failure') {
        await showError((result.data?.errors as AppearanceFormErrors | undefined) ?? { form: FAILED });
        return;
      }
      if (result.status === undefined) {
        await showError({ form: UNCERTAIN }, true);
        return;
      }
      sessionExpired = result.status === 401;
      await showError({
        form: sessionExpired ? 'Sua sessão expirou. Entre de novo para salvar as configurações.' : FAILED
      });
    };
  };
</script>

<dialog
  bind:this={dialog}
  class="qg-dialog settings"
  aria-labelledby="{id}-title"
  aria-describedby="{id}-description"
  {onclose}
  {oncancel}
  {onclick}
>
  <div class="qg-dialog__content">
    <header class="qg-dialog__header">
      <div>
        <h2 id="{id}-title" class="qg-dialog__title">Configurações</h2>
        <p id="{id}-description" class="qg-dialog__description">Aparência e widgets do {dashboardName}.</p>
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

    <form method="POST" action="?/saveAppearance" class="qg-dialog__form" novalidate use:enhance={submit}>
      <input type="hidden" name="themeChanged" value={themeChanged ? '1' : '0'} />
      <fieldset class="choices" disabled={submitting} aria-describedby="{id}-theme-hint">
        <legend class="choices__legend">Tema</legend>
        <p id="{id}-theme-hint" class="qg-field__hint choices__hint">Vale para todos os painéis.</p>
        <div class="choices__grid">
          {#each THEME_OPTIONS as option (option.value)}
            <label class="choice">
              <input
                class="visually-hidden"
                type="radio"
                name="theme"
                value={option.value}
                checked={option.value === shownTheme}
                onchange={() => chooseTheme(option.value)}
              />
              <span
                class="choice__swatch"
                style:--swatch-surface={option.surface}
                style:--swatch-accent={option.accent}
                aria-hidden="true"
              ></span>
              <span class="choice__label">{option.label}</span>
              <span class="choice__check" aria-hidden="true">✓</span>
            </label>
          {/each}
        </div>
        {#if errors.theme}
          <p class="qg-field__error">
            <span class="qg-field__error-mark" aria-hidden="true">!</span>
            {errors.theme}
          </p>
        {/if}
      </fieldset>

      <hr class="settings__divider" />

      <fieldset class="choices" disabled={submitting}>
        <legend class="choices__legend">Formato dos cartões</legend>
        <div class="choices__grid">
          {#each CARD_SHAPES as shape (shape)}
            <label class="choice">
              <input
                class="visually-hidden"
                type="radio"
                name="cardShape"
                value={shape}
                bind:group={values.cardShape}
                onchange={preview}
              />
              <span class="choice__label">{CARD_SHAPE_LABELS[shape]}</span>
              <span class="choice__check" aria-hidden="true">✓</span>
            </label>
          {/each}
        </div>
        {#if errors.cardShape}
          <p class="qg-field__error">
            <span class="qg-field__error-mark" aria-hidden="true">!</span>
            {errors.cardShape}
          </p>
        {/if}
      </fieldset>

      <hr class="settings__divider" />

      <fieldset class="choices" disabled={submitting}>
        <legend class="choices__legend">Conteúdo dos widgets</legend>
        <div class="choices__grid">
          {#each WIDGET_CONTENTS as content (content)}
            <label class="choice">
              <input
                class="visually-hidden"
                type="radio"
                name="widgets"
                value={content}
                bind:group={values.widgets}
                onchange={preview}
              />
              <span class="choice__label">{WIDGET_CONTENT_LABELS[content]}</span>
              <span class="choice__check" aria-hidden="true">✓</span>
            </label>
          {/each}
        </div>
        {#if errors.content}
          <p class="qg-field__error">
            <span class="qg-field__error-mark" aria-hidden="true">!</span>
            {errors.content}
          </p>
        {/if}
      </fieldset>

      {#if values.widgets === 'clock-weather'}
        <fieldset class="choices" disabled={submitting} aria-describedby="{id}-position-hint">
          <legend class="choices__legend">Posição dos widgets</legend>
          <p id="{id}-position-hint" class="qg-field__hint choices__hint">Em telas estreitas, os widgets ficam acima da grade.</p>
          <div class="choices__grid choices__grid--three">
            {#each WIDGET_POSITIONS as position (position)}
              <label class="choice">
                <input
                  class="visually-hidden"
                  type="radio"
                  name="widgetsPosition"
                  value={position}
                  bind:group={values.position}
                  onchange={preview}
                />
                <span class="choice__label">{WIDGET_POSITION_LABELS[position]}</span>
                <span class="choice__check" aria-hidden="true">✓</span>
              </label>
            {/each}
          </div>
          {#if errors.position}
            <p class="qg-field__error">
              <span class="qg-field__error-mark" aria-hidden="true">!</span>
              {errors.position}
            </p>
          {/if}
        </fieldset>

        <div class="settings__fields">
          <div class="qg-field">
            <label class="qg-field__label" for="{id}-time-zone">Fuso horário</label>
            <select
              id="{id}-time-zone"
              class="qg-field__input qg-field__select"
              name="timeZone"
              disabled={submitting}
              bind:value={values.timeZone}
              onchange={preview}
              aria-invalid={errors.timeZone ? 'true' : undefined}
              aria-describedby={errors.timeZone ? `${id}-time-zone-error` : undefined}
            >
              {#each timeZones as zone (zone.value)}
                <option value={zone.value}>{zone.label}</option>
              {/each}
            </select>
            {#if errors.timeZone}
              <p id="{id}-time-zone-error" class="qg-field__error">
                <span class="qg-field__error-mark" aria-hidden="true">!</span>
                {errors.timeZone}
              </p>
            {/if}
          </div>
          <div class="qg-field">
            <label class="qg-field__label" for="{id}-city">Cidade do clima</label>
            <input
              id="{id}-city"
              class="qg-field__input"
              name="weatherCity"
              type="text"
              autocomplete="address-level2"
              maxlength={MAX_WEATHER_CITY_LENGTH}
              disabled={submitting}
              bind:value={values.weatherCity}
              onchange={preview}
              aria-invalid={errors.weatherCity ? 'true' : undefined}
              aria-describedby="{id}-city-hint{errors.weatherCity ? ` ${id}-city-error` : ''}"
            />
            <p id="{id}-city-hint" class="qg-field__hint">
              Para cidades com o mesmo nome, use "Cidade, Estado". Ex.: Valinhos, São Paulo.
            </p>
            {#if errors.weatherCity}
              <p id="{id}-city-error" class="qg-field__error">
                <span class="qg-field__error-mark" aria-hidden="true">!</span>
                {errors.weatherCity}
              </p>
            {/if}
          </div>
        </div>
      {/if}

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

      <footer class="qg-dialog__footer">
        <button type="button" class="qg-button" disabled={submitting} onclick={() => dialog?.close()}>
          Cancelar
        </button>
        <button type="submit" class="qg-button qg-button--primary" disabled={submitting}>
          {submitting ? 'Salvando…' : 'Salvar configurações'}
        </button>
      </footer>
    </form>
  </div>
</dialog>

<style>
  .settings {
    width: min(calc(100% - 2rem), 30.5rem);
  }

  .choices {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .choices__legend {
    margin-bottom: 0.625rem;
    padding: 0;
    color: var(--qg-color-text-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-bold);
  }

  /* A legenda já tem margem embaixo: a dica fica entre ela e as opções. */
  .choices__hint {
    margin: -0.375rem 0 0.625rem;
  }

  .choices__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 9.5rem), 1fr));
    gap: 0.5rem;
  }

  /* Posição dos widgets: as três opções sempre lado a lado, mais justas no celular. */
  .choices__grid--three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.375rem;
  }

  .choices__grid--three .choice {
    gap: 0.375rem;
    padding: 0 0.5rem;
  }

  /*
   * No celular, o ✓ vai para o canto do botão e o rótulo fica com a largura toda,
   * para "Esquerda" caber numa linha.
   */
  @media (max-width: 30rem) {
    .choices__grid--three .choice {
      position: relative;
      padding: 0 0.375rem;
      text-align: center;
    }

    .choices__grid--three .choice__check {
      position: absolute;
      top: 0.125rem;
      right: 0.3125rem;
      font-size: 0.75rem;
      line-height: 1;
    }
  }

  .choice {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 2.625rem;
    padding: 0 0.75rem;
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-surface);
    color: var(--qg-color-text);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-medium);
    cursor: pointer;
  }

  .choice:hover {
    border-color: var(--qg-color-accent);
  }

  /* Escolhido: fundo, negrito e marca ✓, além da cor da borda. */
  .choice:has(input:checked) {
    border-color: var(--qg-color-accent);
    background: var(--qg-color-surface-selected);
    font-weight: var(--qg-weight-bold);
  }

  .choice:has(input:focus-visible) {
    outline: 2px solid var(--qg-color-focus);
    outline-offset: 2px;
  }

  fieldset:disabled .choice {
    cursor: not-allowed;
    opacity: 0.7;
  }

  .choice__swatch {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 1.25rem;
    height: 1.25rem;
    border: 1px solid var(--qg-color-border);
    border-radius: 5px;
    background: var(--swatch-surface);
  }

  .choice__swatch::after {
    content: '';
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--swatch-accent);
  }

  .choice__label {
    flex: 1;
    min-width: 0;
  }

  .choice__check {
    visibility: hidden;
    color: var(--qg-color-accent);
    font-weight: var(--qg-weight-bold);
  }

  .choice:has(input:checked) .choice__check {
    visibility: visible;
  }

  .settings__fields {
    display: flex;
    flex-direction: column;
    gap: var(--qg-space-4);
  }

  .settings__divider {
    width: 100%;
    margin: 0;
    border: 0;
    border-top: 1px solid var(--qg-color-border);
  }
</style>
