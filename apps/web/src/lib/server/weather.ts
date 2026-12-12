import { describeWeatherCode, type WeatherResult } from '$lib/weather-view';

const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

/** Tempo máximo de cada chamada ao Open-Meteo. */
const REQUEST_TIMEOUT_MS = 5_000;
/** Validade da previsão em cache. */
export const FORECAST_TTL_MS = 15 * 60_000;
/** Validade da cidade encontrada (ou não encontrada) em cache. */
const GEOCODE_TTL_MS = 24 * 60 * 60_000;
/** Depois de uma falha de rede, espera este tempo antes de tentar de novo. */
export const FAILURE_TTL_MS = 60_000;
/** Limite de entradas em cada cache, para uma lista de cidades não crescer sem fim. */
const MAX_ENTRIES = 100;

type Fetch = typeof fetch;

interface Place {
  name: string;
  region: string | null;
  latitude: number;
  longitude: number;
}

interface Entry<T> {
  value: T;
  expiresAt: number;
}

class UnavailableError extends Error {}

/** Cache com validade por entrada e limite de tamanho (sai a mais antiga). */
class TtlCache<T> {
  #entries = new Map<string, Entry<T>>();

  get(key: string, now: number) {
    const entry = this.#entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      this.#entries.delete(key);
      return undefined;
    }
    return entry;
  }

  set(key: string, value: T, expiresAt: number) {
    this.#entries.delete(key);
    this.#entries.set(key, { value, expiresAt });
    if (this.#entries.size > MAX_ENTRIES) this.#entries.delete(this.#entries.keys().next().value as string);
  }

  clear() {
    this.#entries.clear();
  }
}

/** Compara textos sem caixa e sem acentos (`sao paulo` = `São Paulo`). */
function fold(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

async function getJson(fetcher: Fetch, url: URL): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
  } catch {
    throw new UnavailableError();
  }
  if (!response.ok) throw new UnavailableError();
  try {
    return await response.json();
  } catch {
    throw new UnavailableError();
  }
}

/**
 * Procura a cidade no geocoding do Open-Meteo. Aceita `Cidade` ou `Cidade, Estado/País`
 * (o que vem depois da vírgula escolhe entre cidades com o mesmo nome).
 */
async function geocode(fetcher: Fetch, city: string): Promise<Place | null> {
  const [name, ...rest] = city.split(',');
  const qualifier = fold(rest.join(','));
  const url = new URL(GEOCODING_URL);
  url.searchParams.set('name', name.trim());
  url.searchParams.set('count', qualifier ? '10' : '1');
  url.searchParams.set('language', 'pt');
  url.searchParams.set('format', 'json');
  const body = (await getJson(fetcher, url)) as { results?: unknown };
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new UnavailableError();
  // Sem resultados, o Open-Meteo omite `results`; qualquer outra coisa é resposta inválida.
  if (body.results !== undefined && !Array.isArray(body.results)) throw new UnavailableError();
  const results = (body.results ?? []) as Record<string, unknown>[];
  const valid = results.filter(
    (result) => typeof result?.name === 'string' && isNumber(result.latitude) && isNumber(result.longitude)
  );
  // Resultados sem nenhuma cidade utilizável são resposta inválida, não "cidade não encontrada".
  if (results.length > 0 && valid.length === 0) throw new UnavailableError();
  const match = qualifier
    ? valid.find((result) =>
        [result.admin1, result.country, result.country_code].some(
          (value) => typeof value === 'string' && fold(value).startsWith(qualifier)
        )
      )
    : valid[0];
  if (!match) return null;
  const region = [match.admin1, match.country].find((value) => typeof value === 'string' && value !== match.name);
  return {
    name: match.name as string,
    region: typeof region === 'string' ? region : null,
    latitude: match.latitude as number,
    longitude: match.longitude as number
  };
}

async function forecast(fetcher: Fetch, place: Place, now: number) {
  const url = new URL(FORECAST_URL);
  url.searchParams.set('latitude', String(place.latitude));
  url.searchParams.set('longitude', String(place.longitude));
  url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,is_day');
  url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min');
  url.searchParams.set('timezone', 'auto');
  url.searchParams.set('forecast_days', '1');
  const body = (await getJson(fetcher, url)) as {
    current?: Record<string, unknown>;
    daily?: Record<string, unknown>;
  } | null;
  const current = body?.current;
  const max = Array.isArray(body?.daily?.temperature_2m_max) ? body.daily.temperature_2m_max[0] : undefined;
  const min = Array.isArray(body?.daily?.temperature_2m_min) ? body.daily.temperature_2m_min[0] : undefined;
  if (
    !current ||
    !isNumber(current.temperature_2m) ||
    !isNumber(current.relative_humidity_2m) ||
    !isNumber(current.weather_code) ||
    !isNumber(current.wind_speed_10m) ||
    !isNumber(max) ||
    !isNumber(min)
  ) {
    throw new UnavailableError();
  }
  const { condition, kind } = describeWeatherCode(current.weather_code);
  return {
    state: 'ok' as const,
    city: place.name,
    region: place.region,
    temperature: current.temperature_2m,
    max,
    min,
    windKmh: current.wind_speed_10m,
    humidity: current.relative_humidity_2m,
    condition,
    kind,
    isDay: current.is_day !== 0,
    fetchedAt: new Date(now).toISOString()
  };
}

/**
 * Previsão do tempo do Open-Meteo (sem chave de API) com cache em memória:
 * a cidade fica guardada por um dia, a previsão por 15 minutos e uma falha por
 * 1 minuto, para um Open-Meteo fora do ar não ser chamado a cada polling.
 * Pedidos simultâneos para a mesma cidade compartilham a mesma busca.
 */
export function createWeatherService(fetcher: Fetch = fetch, clock: () => number = Date.now) {
  const places = new TtlCache<Place | null>();
  const results = new TtlCache<WeatherResult>();
  const pending = new Map<string, Promise<WeatherResult>>();

  async function load(city: string, key: string): Promise<WeatherResult> {
    const now = clock();
    try {
      let place = places.get(key, now)?.value;
      if (place === undefined) {
        place = await geocode(fetcher, city);
        places.set(key, place, now + GEOCODE_TTL_MS);
      }
      if (place === null) {
        const missing: WeatherResult = { state: 'error', reason: 'not-found', city };
        results.set(key, missing, now + FAILURE_TTL_MS);
        return missing;
      }
      const report = await forecast(fetcher, place, now);
      results.set(key, report, now + FORECAST_TTL_MS);
      return report;
    } catch (cause) {
      if (!(cause instanceof UnavailableError)) console.error('Falha ao buscar o clima:', cause);
      const failure: WeatherResult = { state: 'error', reason: 'unavailable', city };
      results.set(key, failure, now + FAILURE_TTL_MS);
      return failure;
    }
  }

  return {
    /** Previsão atual da cidade. Nunca lança: falhas viram `{ state: 'error' }`. */
    get(city: string): Promise<WeatherResult> {
      const key = fold(city).replace(/\s+/g, ' ');
      const cached = results.get(key, clock());
      if (cached) return Promise.resolve(cached.value.state === 'error' ? { ...cached.value, city } : cached.value);
      let request = pending.get(key);
      if (!request) {
        request = load(city, key).finally(() => pending.delete(key));
        pending.set(key, request);
      }
      return request;
    },
    clear() {
      places.clear();
      results.clear();
    }
  };
}

/** Serviço usado pelo app. */
export const weather = createWeatherService();
