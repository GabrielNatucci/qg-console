<script lang="ts">
  import { onMount } from 'svelte';
  import AvailabilityChart from '$lib/components/AvailabilityChart.svelte';
  import type { Availability } from '$lib/availability';
  import { describeLastCheck, describeOthers, formatCount, summarizeHealth } from '$lib/network-health';
  import type { ServiceView } from '$lib/service-view';

  interface Props {
    /** Os mesmos serviços exibidos na grade, atualizados pelo polling. */
    services: ServiceView[];
    /** Disponibilidade do painel nas últimas 24 h, atualizada pelo mesmo polling. */
    availability: Availability;
  }

  let { services, availability }: Props = $props();

  const health = $derived(summarizeHealth(services));
  const others = $derived(describeOthers(health));

  // O horário usa o fuso do navegador, então só aparece depois de montar
  // (no servidor, o fuso é o do container).
  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });
  const lastCheck = $derived(mounted ? describeLastCheck(health.lastCheckedAt, Date.now()) : '');

  const counters = $derived([
    { key: 'online', label: 'Online', count: health.online },
    { key: 'offline', label: 'Offline', count: health.offline },
    { key: 'registered', label: 'Cadastrados', count: health.registered }
  ]);
</script>

<section class="health" aria-labelledby="health-heading">
  <div class="health__summary">
    <h2 id="health-heading" class="health__title">Saúde da rede</h2>
    <p class="health__checked">{lastCheck}</p>

    <dl class="health__counters">
      {#each counters as counter (counter.key)}
        <div class="counter counter--{counter.key}" data-count={counter.key}>
          <dt class="counter__label">{counter.label}</dt>
          <dd class="counter__value">
            <span aria-hidden="true">{formatCount(counter.count)}</span>
            <span class="visually-hidden">{counter.count}</span>
          </dd>
        </div>
      {/each}
    </dl>

    {#if others}
      <p class="health__others" data-others>
        Fora da contagem: {others}
      </p>
    {/if}
  </div>

  <span class="health__divider" aria-hidden="true"></span>

  <div class="health__chart">
    <AvailabilityChart {availability} />
  </div>
</section>

<style>
  .health {
    display: flex;
    gap: var(--qg-space-6) 2.5rem;
    margin-bottom: var(--qg-space-5);
    padding: 1.3125rem var(--qg-space-6) var(--qg-space-6);
    border-radius: 14px;
    background: var(--qg-color-band);
    color: var(--qg-color-on-band);
    /* Contorno de foco claro sobre a faixa escura (o padrão some em alguns temas). */
    --qg-color-focus: var(--qg-color-on-band);
  }

  .health__summary {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .health__divider {
    flex-shrink: 0;
    width: 1px;
    margin: 0.1875rem 0 0;
    background: var(--qg-color-band-divider);
  }

  .health__chart {
    flex: 0 1 32.25rem;
    min-width: 0;
    padding-top: 0.125rem;
  }

  .health__title {
    font-size: 1.375rem;
    font-weight: var(--qg-weight-bold);
    line-height: 1.3;
  }

  .health__checked {
    min-height: 1.25rem;
    margin-top: 0.125rem;
    color: var(--qg-color-on-band-muted);
    font-size: 0.8125rem;
  }

  .health__counters {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 11.625rem));
    gap: var(--qg-space-4);
    margin: 0.625rem 0 0;
  }

  .counter {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .counter__label {
    order: 1;
    margin-top: 0.1875rem;
    color: var(--qg-color-on-band-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-medium);
  }

  .counter__value {
    margin: 0;
    font-family: var(--qg-font-mono);
    font-size: 2.75rem;
    font-weight: var(--qg-weight-bold);
    line-height: 1.15;
  }

  .counter--offline .counter__value {
    color: var(--qg-color-band-offline);
  }

  .health__others {
    margin-top: var(--qg-space-3);
    color: var(--qg-color-on-band-muted);
    font-size: 0.8125rem;
    font-weight: var(--qg-weight-medium);
  }

  /* Em telas menores, o gráfico vai para baixo dos contadores. */
  @media (max-width: 60rem) {
    .health {
      flex-direction: column;
    }

    .health__divider {
      width: auto;
      height: 1px;
      margin: 0;
    }

    .health__chart {
      flex-basis: auto;
    }
  }

  @media (max-width: 40rem) {
    .health {
      padding: var(--qg-space-4);
    }

    .counter__value {
      font-size: 2.25rem;
    }
  }
</style>
