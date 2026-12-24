<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { formatClock, formatDegrees, type WeatherKind, type WeatherResult } from '$lib/weather-view';

  interface Props {
    dashboardId: number;
    /** Fuso IANA do relógio (o salvo ou o da prévia de Configurações). */
    timeZone: string;
    /** Cidade do clima (a salva ou a da prévia). */
    city: string;
    /** Cidade salva no painel: é a que o servidor consulta. */
    savedCity: string;
    /**
     * O bloco fica numa coluna ao lado da grade (widgets à esquerda ou à direita).
     * Só vale em telas largas: nas estreitas, ele volta para cima da grade.
     */
    side?: boolean;
  }

  let { dashboardId, timeZone, city, savedCity, side = false }: Props = $props();

  /** Previsão nova a cada 10 minutos (o servidor guarda 15 em cache). */
  const REFRESH_MS = 10 * 60_000;
  /** Depois de uma falha, tenta de novo antes. */
  const RETRY_MS = 2 * 60_000;

  let now = $state(Date.now());
  const clock = $derived(formatClock(now, timeZone));

  let weather: WeatherResult | undefined = $state();
  let loading = $state(true);

  // O relógio anda sozinho, sem depender da rede.
  onMount(() => {
    now = Date.now();
    const timer = setInterval(() => (now = Date.now()), 1_000);
    return () => clearInterval(timer);
  });

  // Valores simples: o polling do painel recria os objetos do pai a cada 10 s, mas a
  // busca só recomeça quando o painel ou a cidade salva mudam de fato.
  const weatherKey = $derived(`${dashboardId}\n${savedCity}`);

  // Busca o clima depois de montar: sem internet, o painel abre e o relógio funciona.
  $effect(() => {
    void weatherKey;
    const id = untrack(() => dashboardId);
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    loading = true;
    weather = undefined;

    async function load() {
      let next: WeatherResult | undefined;
      try {
        const response = await fetch(`/api/weather?dashboard=${id}`, {
          cache: 'no-store',
          signal: AbortSignal.any([AbortSignal.timeout(15_000), controller.signal])
        });
        if (response.ok) next = (await response.json()) as WeatherResult;
      } catch {
        // Sem conexão com o painel: mostra o aviso e tenta de novo.
      }
      if (controller.signal.aborted) return;
      weather = next ?? { state: 'error', reason: 'unavailable', city: savedCity };
      loading = false;
      timer = setTimeout(load, weather.state === 'ok' ? REFRESH_MS : RETRY_MS);
    }

    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  });

  // Prévia com outra cidade: a previsão só muda depois de salvar.
  const pendingCity = $derived(city.trim() !== '' && city.trim() !== savedCity);
  const report = $derived(!pendingCity && weather?.state === 'ok' ? weather : undefined);
  const heading = $derived(report ? report.city : city.trim() || savedCity);

  const ICONS: Record<WeatherKind | 'night', string> = {
    clear: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M6.3 6.3 4.9 4.9M19.1 19.1l-1.4-1.4M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
    night: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
    partly:
      'M8 2v1.5M3.2 4.2l1 1M2 9h1.5M12.8 4.2l-1 1M5.3 11.2A3.5 3.5 0 1 1 11.6 8M8.5 20h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1A3 3 0 0 0 8.5 20Z',
    cloudy: 'M7 19h10.5a4.5 4.5 0 0 0 .6-9 6 6 0 0 0-11.6 1.6A3.8 3.8 0 0 0 7 19Z',
    fog: 'M6 13h11.5a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 6 13ZM3 17h18M5 21h14',
    drizzle: 'M7 14h10.5a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 14ZM8 18v.5M12 19v.5M16 18v.5M10 21.5v.5M14 21.5v.5',
    rain: 'M7 14h10.5a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 14ZM8 17l-1 3M12 17l-1 3M16 17l-1 3',
    snow: 'M7 14h10.5a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 14ZM8 18h.01M12 18h.01M16 18h.01M10 21h.01M14 21h.01',
    storm: 'M7 14h10.5a4 4 0 0 0 .5-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 14ZM13 15l-3 4h4l-3 4'
  };
  const icon = $derived(report ? ICONS[report.kind === 'clear' && !report.isDay ? 'night' : report.kind] : '');
</script>

<section class="widgets" class:widgets--side={side} aria-label="Relógio e clima" data-widgets="clock-weather">
  <div class="widget widget--clock">
    <h2 class="widget__title">Hora local</h2>
    <p class="clock__time" data-time-zone={timeZone}>
      <time datetime={clock.iso}>{clock.time}</time>
    </p>
    <p class="clock__date">{clock.date}</p>
  </div>

  <span class="widgets__divider" aria-hidden="true"></span>

  <div class="widget widget--weather" aria-live="polite" aria-busy={loading && !pendingCity}>
    <h2 class="widget__title">Clima em {heading}</h2>
    {#if pendingCity}
      <p class="weather__notice" data-weather="pending">Salve as configurações para ver o clima desta cidade.</p>
    {:else if report}
      <div class="weather" data-weather="ok" data-kind={report.kind}>
        <div class="weather__now">
          <svg class="weather__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d={icon} />
          </svg>
          <p class="weather__temperature">
            <span class="visually-hidden">Temperatura:</span>
            {formatDegrees(report.temperature)}
          </p>
          <div class="weather__summary">
            <p class="weather__condition">{report.condition}</p>
            <p class="weather__range">
              Máx. {formatDegrees(report.max)} <span aria-hidden="true">/</span> Mín. {formatDegrees(report.min)}
            </p>
          </div>
        </div>
        <dl class="weather__details">
          <div>
            <dt>Vento</dt>
            <dd>{Math.round(report.windKmh)} km/h</dd>
          </div>
          <div>
            <dt>Umidade</dt>
            <dd>{Math.round(report.humidity)}%</dd>
          </div>
        </dl>
      </div>
    {:else if weather?.state === 'error'}
      <p class="weather__notice" data-weather="error">
        <span class="weather__mark" aria-hidden="true">!</span>
        {weather.reason === 'not-found'
          ? 'Cidade não encontrada. Confira o nome em Configurações.'
          : 'Clima indisponível no momento. O painel tenta de novo em instantes.'}
      </p>
    {:else}
      <p class="weather__notice" data-weather="loading">Carregando o clima…</p>
    {/if}
  </div>
</section>

<style>
  .widgets {
    display: flex;
    gap: var(--qg-space-6) 2.5rem;
    margin-bottom: var(--qg-space-5);
    padding: 1.25rem var(--qg-space-6) var(--qg-space-6);
    border-radius: 14px;
    background: var(--qg-color-band);
    color: var(--qg-color-on-band);
  }

  .widget {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .widget--clock {
    flex: 0 0 auto;
  }

  .widget--weather {
    flex: 0 1 31rem;
  }

  .widgets__divider {
    flex-shrink: 0;
    width: 1px;
    background: var(--qg-color-band-divider);
  }

  .widget__title {
    color: var(--qg-color-on-band-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-bold);
    overflow-wrap: anywhere;
  }

  .clock__time {
    font-family: var(--qg-font-mono);
    font-size: 4.9375rem;
    font-weight: var(--qg-weight-bold);
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
  }

  .clock__date {
    margin-top: 0.25rem;
    color: var(--qg-color-on-band-muted);
    font-size: 0.9375rem;
    font-weight: var(--qg-weight-medium);
  }

  .weather {
    display: flex;
    flex-direction: column;
    gap: var(--qg-space-4);
    margin-top: 0.5rem;
  }

  .weather__now {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--qg-space-2) var(--qg-space-4);
  }

  .weather__icon {
    flex-shrink: 0;
    width: 3.25rem;
    height: 3.25rem;
    fill: none;
    stroke: var(--qg-color-band-bar);
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.6;
  }

  .weather__temperature {
    font-family: var(--qg-font-mono);
    font-size: 3.3125rem;
    font-weight: var(--qg-weight-bold);
    line-height: 1.1;
  }

  .weather__summary {
    min-width: 0;
  }

  .weather__condition {
    font-size: 1.0625rem;
    font-weight: var(--qg-weight-bold);
  }

  .weather__range {
    margin-top: 0.25rem;
    color: var(--qg-color-on-band-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-medium);
  }

  .weather__details {
    display: flex;
    flex-wrap: wrap;
    gap: var(--qg-space-2) 2.5rem;
    margin: 0;
    color: var(--qg-color-on-band-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-medium);
  }

  .weather__details div {
    display: flex;
    gap: 0.5rem;
  }

  .weather__details dd {
    margin: 0;
    color: var(--qg-color-on-band);
    font-weight: var(--qg-weight-bold);
  }

  .weather__notice {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    max-width: 26rem;
    margin-top: 0.75rem;
    color: var(--qg-color-on-band-muted);
    font-size: var(--qg-text-sm);
    font-weight: var(--qg-weight-medium);
  }

  .weather__mark {
    display: inline-grid;
    place-items: center;
    flex-shrink: 0;
    width: 1.125rem;
    height: 1.125rem;
    border: 1.5px solid currentColor;
    border-radius: 50%;
    font-size: 0.75rem;
    font-weight: var(--qg-weight-bold);
  }

  @media (max-width: 52rem) {
    .widgets {
      flex-direction: column;
    }

    .widgets__divider {
      width: auto;
      height: 1px;
    }

    .widget--weather {
      flex-basis: auto;
    }
  }

  @media (max-width: 40rem) {
    .widgets {
      padding: var(--qg-space-4);
    }

    .clock__time {
      font-size: 3.5rem;
    }

    .weather__temperature {
      font-size: 2.75rem;
    }
  }

  /*
   * Coluna ao lado da grade (a partir de 60rem, a largura em que o painel põe o
   * bloco ao lado): como nas telas "Widgets à esquerda/direita", relógio e clima
   * um embaixo do outro, e ícone, temperatura e máxima/mínima numa linha, com a
   * condição embaixo. Abaixo de 60rem o bloco volta para cima da grade e fica
   * igual ao Topo.
   */
  @media (min-width: 60rem) {
    .widgets--side {
      flex-direction: column;
    }

    .widgets--side .widgets__divider {
      width: auto;
      height: 1px;
    }

    .widgets--side .widget--weather {
      flex-basis: auto;
    }

    .widgets--side .clock__time {
      font-size: 4.125rem;
    }

    .widgets--side .clock__date {
      font-size: 0.8125rem;
    }

    .widgets--side .weather {
      gap: var(--qg-space-3);
    }

    /* A máxima/mínima não quebra: se não couber ao lado da temperatura, desce inteira. */
    .widgets--side .weather__now {
      gap: 0.25rem 0.5rem;
    }

    .widgets--side .weather__icon {
      width: 2.5rem;
      height: 2.5rem;
    }

    .widgets--side .weather__temperature {
      font-size: 2.75rem;
    }

    .widgets--side .weather__summary {
      display: contents;
    }

    .widgets--side .weather__condition {
      flex-basis: 100%;
      order: 1;
      font-size: var(--qg-text-base);
    }

    .widgets--side .weather__range {
      margin-top: 0;
      font-size: 0.8125rem;
      white-space: nowrap;
    }

    .widgets--side .weather__details {
      gap: var(--qg-space-2) 1.5rem;
      font-size: 0.8125rem;
    }
  }
</style>
