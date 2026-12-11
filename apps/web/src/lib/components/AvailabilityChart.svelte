<script lang="ts">
  import { onMount } from 'svelte';
  import {
    axisTicks,
    bucketPercent,
    describeAvailability,
    describeBucket,
    formatPercent,
    overallPercent,
    type Availability
  } from '$lib/availability';

  interface Props {
    availability: Availability;
  }

  let { availability }: Props = $props();

  // Horários no fuso do navegador: só depois de montar (no servidor, o fuso é o do container).
  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });

  const total = $derived(overallPercent(availability.buckets));
  const summary = $derived(describeAvailability(availability.buckets));
  // Marcas muito perto de "Agora" saem para os rótulos não se sobreporem.
  const ticks = $derived(mounted ? axisTicks(availability).filter((tick) => tick.position < 0.9) : []);
  const bars = $derived(
    availability.buckets.map((bucket) => ({
      start: bucket.start,
      percent: bucketPercent(bucket),
      hint: mounted ? describeBucket(bucket, availability.bucketMs) : undefined
    }))
  );
</script>

<div class="chart">
  <div class="chart__header">
    <h3 class="chart__title">Disponibilidade nas últimas 24 h</h3>
    <span class="chart__total" data-availability-total>{total === null ? 'Sem dados' : formatPercent(total)}</span>
  </div>

  <div class="chart__plot" role="img" aria-label={summary}>
    {#each ticks as tick (tick.label)}
      <span class="chart__vline" style:left="{tick.position * 100}%"></span>
    {/each}
    <div class="chart__bars">
      {#each bars as bar (bar.start)}
        <div class="chart__slot" title={bar.hint} data-percent={bar.percent ?? 'gap'}>
          {#if bar.percent !== null}
            <span
              class="chart__bar"
              class:chart__bar--alert={bar.percent < 100}
              style:--value="{bar.percent}%"
            ></span>
          {/if}
        </div>
      {/each}
    </div>
  </div>

  <div class="chart__axis" aria-hidden="true">
    {#each ticks as tick (tick.label)}
      <span class="chart__tick" class:chart__tick--start={tick.position < 0.04} style:left="{tick.position * 100}%">
        {tick.label}
      </span>
    {/each}
    <span class="chart__tick chart__tick--now">Agora</span>
  </div>
</div>

<style>
  .chart {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .chart__header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--qg-space-3);
  }

  .chart__title {
    font-size: 0.8125rem;
    font-weight: var(--qg-weight-semibold);
  }

  .chart__total {
    flex-shrink: 0;
    font-family: var(--qg-font-mono);
    font-size: 0.8125rem;
    font-weight: var(--qg-weight-bold);
  }

  /* Linhas de referência em 0%, 33%, 67% e 100%. */
  .chart__plot {
    position: relative;
    height: 5.125rem;
    margin-top: 1.125rem;
    border-top: 1px solid var(--qg-color-band-divider);
    border-bottom: 1px solid var(--qg-color-band-divider);
    background: linear-gradient(var(--qg-color-band-divider), var(--qg-color-band-divider)) 0 33.33% / 100% 1px
        no-repeat,
      linear-gradient(var(--qg-color-band-divider), var(--qg-color-band-divider)) 0 66.67% / 100% 1px no-repeat;
  }

  .chart__vline {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--qg-color-band-divider);
  }

  .chart__bars {
    position: relative;
    display: grid;
    grid-template-columns: repeat(48, minmax(0, 1fr));
    gap: 2px;
    height: 100%;
  }

  .chart__slot {
    display: flex;
    align-items: flex-end;
    min-width: 0;
  }

  /* Altura proporcional às checagens online; 0% ainda aparece como um traço. */
  .chart__bar {
    width: 100%;
    height: max(3px, var(--value));
    border-radius: 2px 2px 0 0;
    background: var(--qg-color-band-bar);
  }

  .chart__bar--alert {
    background: var(--qg-color-band-bar-alert);
  }

  .chart__axis {
    position: relative;
    height: 1rem;
    margin-top: 0.5625rem;
    color: var(--qg-color-on-band-muted);
    font-family: var(--qg-font-mono);
    font-size: 0.6875rem;
    font-weight: var(--qg-weight-medium);
  }

  .chart__tick {
    position: absolute;
    top: 0;
    transform: translateX(-50%);
    white-space: nowrap;
  }

  .chart__tick--start {
    transform: none;
  }

  .chart__tick--now {
    right: 0;
    transform: none;
  }
</style>
