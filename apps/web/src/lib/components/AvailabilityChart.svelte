<script lang="ts">
  import { onMount } from 'svelte';
  import {
    axisTicks,
    bucketPercent,
    bucketRanges,
    describeAvailability,
    describeBucket,
    describeChecks,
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

  /** Largura aproximada de um rótulo do eixo (5 caracteres monoespaçados de 11 px) e folga entre rótulos. */
  const LABEL_WIDTH = 32;
  const LABEL_GAP = 6;
  let axisWidth = $state(0);

  const total = $derived(overallPercent(availability.buckets));
  const summary = $derived(describeAvailability(availability.buckets));
  const allTicks = $derived(mounted ? axisTicks(availability) : []);
  // Rótulos que colidiriam com "Agora" ou com o rótulo anterior (por exemplo, a
  // meia-noite repetida no fim do horário de verão) saem; a linha vertical continua.
  const labeledTicks = $derived.by(() => {
    const kept: typeof allTicks = [];
    let previousCenter = -Infinity;
    for (const tick of allTicks) {
      const center = Math.max(tick.position * axisWidth, LABEL_WIDTH / 2);
      if (center + LABEL_WIDTH / 2 + LABEL_GAP > axisWidth - LABEL_WIDTH) continue;
      if (center - previousCenter < LABEL_WIDTH + LABEL_GAP) continue;
      kept.push(tick);
      previousCenter = center;
    }
    return kept;
  });
  const ranges = $derived(mounted ? bucketRanges(availability.buckets) : []);
  // O primeiro e o último intervalos podem ser parciais: a largura acompanha a duração.
  const columns = $derived(
    availability.buckets.map((bucket) => `${(bucket.end - bucket.start) / availability.bucketMs}fr`).join(' ')
  );
  const bars = $derived(
    availability.buckets.map((bucket, index) => ({
      start: bucket.start,
      percent: bucketPercent(bucket),
      hint: mounted ? describeBucket(bucket, undefined, ranges[index]) : undefined
    }))
  );
  // Do mais recente ao mais antigo, para a tabela de detalhes.
  const rows = $derived(
    mounted
      ? availability.buckets
          .map((bucket, index) => ({
            start: bucket.start,
            range: ranges[index],
            percent: bucketPercent(bucket),
            checks: describeChecks(bucket)
          }))
          .reverse()
      : []
  );
</script>

<div class="chart">
  <div class="chart__header">
    <h3 class="chart__title">Disponibilidade nas últimas 24 h</h3>
    <span class="chart__total" data-availability-total>{total === null ? 'Sem dados' : formatPercent(total)}</span>
  </div>

  <div class="chart__plot" role="img" aria-label={summary}>
    {#each allTicks as tick (tick.time)}
      <span class="chart__vline" style:left="{tick.position * 100}%"></span>
    {/each}
    <div class="chart__bars" style:grid-template-columns={columns}>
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

  <div class="chart__axis" aria-hidden="true" bind:clientWidth={axisWidth}>
    {#each labeledTicks as tick (tick.time)}
      <span class="chart__tick" class:chart__tick--start={tick.position * axisWidth < LABEL_WIDTH / 2} style:left="{tick.position * 100}%">
        {tick.label}
      </span>
    {/each}
    <span class="chart__tick chart__tick--now">Agora</span>
  </div>

  {#if mounted}
    <details class="chart__details">
      <summary>Detalhes por intervalo</summary>
      <!-- Rolável pelo teclado: o contêiner recebe foco. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="chart__table-wrap" tabindex="0" role="region" aria-label="Detalhes por intervalo">
        <table class="chart__table">
          <thead>
            <tr>
              <th scope="col">Horário</th>
              <th scope="col">Online</th>
              <th scope="col">Checagens</th>
            </tr>
          </thead>
          <tbody>
            {#each rows as row (row.start)}
              <tr>
                <th scope="row">{row.range}</th>
                <td>{row.percent === null ? '—' : formatPercent(row.percent)}</td>
                <td>{row.checks}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    </details>
  {/if}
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
    column-gap: 2px;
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

  .chart__details {
    margin-top: var(--qg-space-2);
    color: var(--qg-color-on-band-muted);
    font-size: var(--qg-text-xs);
  }

  .chart__details summary {
    width: fit-content;
    cursor: pointer;
    font-weight: var(--qg-weight-semibold);
  }

  .chart__table-wrap {
    max-height: 12rem;
    margin-top: var(--qg-space-2);
    overflow: auto;
    border-top: 1px solid var(--qg-color-band-divider);
  }

  .chart__table {
    width: 100%;
    border-collapse: collapse;
    color: var(--qg-color-on-band);
    font-variant-numeric: tabular-nums;
  }

  .chart__table th,
  .chart__table td {
    padding: 0.25rem var(--qg-space-2) 0.25rem 0;
    border-bottom: 1px solid var(--qg-color-band-divider);
    text-align: left;
    font-weight: var(--qg-weight-medium);
  }

  .chart__table thead th {
    position: sticky;
    top: 0;
    background: var(--qg-color-band);
    color: var(--qg-color-on-band-muted);
    font-weight: var(--qg-weight-semibold);
  }
</style>
