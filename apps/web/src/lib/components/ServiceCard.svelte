<script lang="ts">
  import { onMount } from 'svelte';
  import { STATUS_HINTS, STATUS_LABELS, type ServiceView } from '$lib/service-view';
  import ServiceIcon from './ServiceIcon.svelte';

  interface Props {
    service: ServiceView;
    /** Formato do cartão: retangular (padrão) ou quadrado. */
    shape?: 'rectangular' | 'square';
    /** Mostra o botão de edição (só para o admin). */
    onedit?: (service: ServiceView) => void;
  }

  let { service, shape = 'rectangular', onedit }: Props = $props();

  const tints = ['lavender', 'sky', 'mint'] as const;

  const statusLabel = $derived(STATUS_LABELS[service.status]);
  // O horário usa o fuso do navegador, então só entra na dica depois de montar
  // (no servidor, o fuso é o do container).
  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });

  const statusHint = $derived.by(() => {
    const hint = STATUS_HINTS[service.status];
    if (!mounted || service.checkedAt === null || service.status === 'pending' || service.status === 'disabled') {
      return hint;
    }
    const time = new Date(service.checkedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `${hint} Última verificação às ${time}.`;
  });
  const tint = $derived(tints[service.id % tints.length]);
  const square = $derived(shape === 'square');
  const squareHint = $derived(
    square ? [service.name, service.group, service.host].filter(Boolean).join(' · ') : undefined
  );
</script>

<article class="card" class:card--square={shape === 'square'} aria-labelledby="service-{service.id}">
  <div class="card__header">
    <span class="card__icon card__icon--{tint}" aria-hidden="true"><ServiceIcon icon={service.icon} /></span>
    <div class="card__title">
      <h3 id="service-{service.id}" class="card__name">{service.name}</h3>
      {#if service.group}
        <p class="card__group"><span class="visually-hidden">Grupo:</span> {service.group}</p>
      {/if}
    </div>
    <p class="status status--{service.status}" title={statusHint}>
      <span class="status__dot" aria-hidden="true"></span>
      <span class="visually-hidden">Status:</span>
      {statusLabel}
      <!-- O cartão quadrado não tem espaço para a latência (como no design). -->
      {#if service.latencyMs !== null && !square}
        <span class="status__latency">· {service.latencyMs} ms</span>
      {/if}
    </p>
    {#if onedit}
      <button
        type="button"
        class="card__edit"
        aria-label="Editar {service.name}"
        title="Editar serviço"
        aria-haspopup="dialog"
        onclick={() => onedit(service)}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M0 16 1.1 11.6 12.7 0 16 3.3 4.4 14.9Z M10.8 1.3 14.7 5.2" />
        </svg>
      </button>
    {/if}
  </div>

  <!-- No cartão quadrado, nome, grupo e endereço cortam em uma linha: a dica do
       link (que cobre o cartão) mostra o texto inteiro ao passar o mouse. -->
  <a class="card__link" href={service.url} target="_blank" rel="noopener noreferrer" title={squareHint}>
    <span class="card__host">{service.host}</span>
    <span class="card__arrow" aria-hidden="true">↗</span>
    <span class="visually-hidden">(abrir {service.name} em nova aba)</span>
  </a>
</article>

<style>
  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: var(--qg-card-padding);
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-lg);
    background: var(--qg-color-surface);
  }

  .card:hover {
    border-color: var(--qg-color-accent);
  }

  .card:has(.card__link:focus-visible) {
    outline: 2px solid var(--qg-color-focus);
    outline-offset: 2px;
  }

  .card__header {
    display: flex;
    align-items: center;
    gap: 0.5625rem;
    padding-bottom: 0.375rem;
    border-bottom: 1px solid var(--qg-color-border);
  }

  .card__icon {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: var(--qg-card-icon-size);
    height: var(--qg-card-icon-size);
    border-radius: var(--qg-radius-icon);
    color: var(--qg-color-accent);
    font-size: var(--qg-text-icon);
    line-height: 1;
  }

  .card__icon :global(svg) {
    width: 1em;
    height: 1em;
  }

  .card__icon--lavender {
    background: var(--qg-color-icon-lavender);
  }

  .card__icon--sky {
    background: var(--qg-color-icon-sky);
  }

  .card__icon--mint {
    background: var(--qg-color-icon-mint);
  }

  .card__title {
    flex: 1;
    min-width: 0;
  }

  .card__name {
    font-size: var(--qg-text-base);
    font-weight: var(--qg-weight-bold);
    line-height: 1.3;
  }

  .card__group {
    color: var(--qg-color-text-muted);
    font-size: var(--qg-text-xs);
    font-weight: var(--qg-weight-medium);
    line-height: 1.3;
  }

  /* Fica acima do link que cobre o cartão, para o hover mostrar a dica (title). */
  .status {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    gap: 0.3125rem;
    flex-shrink: 0;
    align-self: flex-start;
    margin-top: 0.1875rem;
    font-size: var(--qg-text-xs);
    font-weight: var(--qg-weight-bold);
  }

  .status--online {
    color: var(--qg-color-status-online);
  }

  .status--offline {
    color: var(--qg-color-status-offline);
  }

  .status--pending,
  .status--disabled {
    color: var(--qg-color-text-muted);
  }

  .status--stale {
    color: var(--qg-color-status-stale);
  }

  .status__latency {
    font-weight: var(--qg-weight-medium);
    white-space: nowrap;
  }

  .status__dot {
    width: 0.4375rem;
    height: 0.4375rem;
    border-radius: 50%;
    background: currentColor;
  }

  /* Formas diferentes além da cor: anel (sem resultado), traço (desligado), anel tracejado (antigo). */
  .status--pending .status__dot {
    border: 1.5px solid currentColor;
    background: none;
  }

  .status--disabled .status__dot {
    height: 2px;
    border-radius: 1px;
  }

  .status--stale .status__dot {
    border: 1.5px dashed currentColor;
    background: none;
  }

  /* Fica acima do link que cobre o cartão inteiro. */
  .card__edit {
    position: relative;
    z-index: 1;
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 2rem;
    height: 2rem;
    padding: 0;
    border: 1px solid var(--qg-color-border);
    border-radius: var(--qg-radius-md);
    background: var(--qg-color-surface);
    color: var(--qg-color-text-muted);
    cursor: pointer;
  }

  .card__edit:hover {
    border-color: var(--qg-color-accent);
    color: var(--qg-color-accent);
  }

  .card__edit svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
    overflow: visible;
  }

  .card__link {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--qg-space-2);
    padding-top: 0.375rem;
    color: var(--qg-color-text-muted);
    text-decoration: none;
  }

  /* Todo o cartão abre o serviço. */
  .card__link::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
  }

  .card__link:focus-visible {
    outline: none;
  }

  .card__host {
    min-width: 0;
    font-family: var(--qg-font-mono);
    font-size: var(--qg-text-xs);
    font-weight: var(--qg-weight-medium);
  }

  .card__arrow {
    flex-shrink: 0;
    color: var(--qg-color-accent);
    font-size: var(--qg-text-base);
    font-weight: var(--qg-weight-bold);
    line-height: 1;
  }

  /*
   * Cartão quadrado: ícone e editar no topo (a seta fica no canto); nome e grupo;
   * endereço; status embaixo. O cabeçalho vira parte da grade do cartão
   * (display: contents), sem mudar a ordem de leitura. O link continua com caixa
   * própria, para receber o foco do teclado.
   */
  .card--square {
    display: grid;
    grid-template-columns: auto 1fr auto;
    grid-template-rows: auto 1fr auto auto;
    grid-template-areas:
      'icon . edit'
      'title title title'
      'link link link'
      'status status status';
    align-items: start;
    /* Espaços verticais justos, como no design, para o conteúdo caber no quadrado. */
    gap: 0 0.375rem;
    /*
     * Quadrado na largura da coluna (a célula da grade é um container). Nome,
     * grupo e endereço ocupam uma linha cada, então o conteúdo sempre cabe.
     */
    flex: 1;
    min-width: 0;
    min-height: 100cqi;
    padding: 0.8125rem 0.875rem 0.5rem;
  }

  .card--square .card__header {
    display: contents;
  }

  .card--square .card__link {
    grid-area: link;
    min-width: 0;
    margin-top: 0.25rem;
    padding-top: 0.3125rem;
    border-top: 1px solid var(--qg-color-border);
  }

  .card--square .card__icon {
    grid-area: icon;
    width: 2.125rem;
    height: 2.125rem;
    font-size: 1.25rem;
  }

  .card--square .card__edit {
    grid-area: edit;
    width: 1.75rem;
    height: 1.75rem;
    /* Espaço para a seta, no canto superior direito. */
    margin-right: 1.25rem;
  }

  .card--square .card__arrow {
    position: absolute;
    top: 1.375rem;
    right: 0.875rem;
  }

  .card--square .card__title {
    grid-area: title;
    min-width: 0;
    margin-top: 0.125rem;
  }

  .card--square .card__name,
  .card--square .card__group {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Alturas de linha fixas: o conteúdo cabe no quadrado (--qg-square-card-size). */
  .card--square .card__name {
    font-size: 0.8125rem;
    line-height: 1.3;
  }

  .card--square .card__group {
    font-size: 0.6875rem;
    line-height: 1.35;
  }

  .card--square .card__host {
    min-width: 0;
    overflow: hidden;
    font-size: 0.625rem;
    line-height: 1.2;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card--square .status {
    grid-area: status;
    align-self: end;
    margin-top: 0.3125rem;
    font-size: 0.6875rem;
    line-height: 1.3;
    white-space: nowrap;
  }

  /* Na densidade compacta, o quadrado é menor: ícone e margens encolhem junto. */
  :global(.services--compact) .card--square {
    padding: 0.625rem 0.75rem 0.4375rem;
  }

  :global(.services--compact) .card--square .card__icon {
    width: 1.875rem;
    height: 1.875rem;
    font-size: 1.125rem;
  }
</style>
