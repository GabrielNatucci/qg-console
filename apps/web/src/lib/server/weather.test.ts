import { describe, expect, it, vi } from 'vitest';
import { createWeatherService, FAILURE_TTL_MS, FORECAST_TTL_MS } from './weather';

const SAO_PAULO = { name: 'São Paulo', latitude: -23.5, longitude: -46.6, admin1: 'São Paulo', country: 'Brasil', country_code: 'BR' };
const FORECAST = {
  current: { temperature_2m: 23.6, relative_humidity_2m: 68, weather_code: 2, wind_speed_10m: 12.4, is_day: 1 },
  daily: { temperature_2m_max: [27.2], temperature_2m_min: [18.1] }
};

function fakeOpenMeteo(geocoding: unknown = { results: [SAO_PAULO] }, forecast: unknown = FORECAST) {
  return vi.fn(async (input: URL | RequestInfo) => {
    const url = new URL(String(input));
    const body = url.hostname.startsWith('geocoding') ? geocoding : forecast;
    if (body instanceof Error) throw body;
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  });
}

describe('createWeatherService', () => {
  it('busca a cidade e a previsão e monta o relatório', async () => {
    const fetcher = fakeOpenMeteo();
    const service = createWeatherService(fetcher as typeof fetch, () => Date.UTC(2026, 11, 10));
    expect(await service.get('São Paulo')).toEqual({
      state: 'ok',
      city: 'São Paulo',
      region: 'Brasil',
      temperature: 23.6,
      max: 27.2,
      min: 18.1,
      windKmh: 12.4,
      humidity: 68,
      condition: 'Parcialmente nublado',
      kind: 'partly',
      isDay: true,
      fetchedAt: '2026-12-10T00:00:00.000Z'
    });
    const forecastUrl = new URL(String(fetcher.mock.calls[1][0]));
    expect(forecastUrl.searchParams.get('latitude')).toBe('-23.5');
    expect(forecastUrl.searchParams.get('timezone')).toBe('auto');
  });

  it('guarda a previsão em cache e compartilha buscas simultâneas', async () => {
    let now = 0;
    const fetcher = fakeOpenMeteo();
    const service = createWeatherService(fetcher as typeof fetch, () => now);
    await Promise.all([service.get('São Paulo'), service.get('sao  paulo')]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    now = FORECAST_TTL_MS - 1;
    await service.get('São Paulo');
    expect(fetcher).toHaveBeenCalledTimes(2);
    now = FORECAST_TTL_MS;
    await service.get('São Paulo');
    // A cidade continua em cache: só a previsão é buscada de novo.
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('usa o texto depois da vírgula para escolher entre cidades com o mesmo nome', async () => {
    const valinhosSp = { ...SAO_PAULO, name: 'Valinhos', admin1: 'São Paulo' };
    const valinhosOther = { ...SAO_PAULO, name: 'Valinhos', admin1: 'Paraná' };
    const fetcher = fakeOpenMeteo({ results: [valinhosOther, valinhosSp] });
    const service = createWeatherService(fetcher as typeof fetch);
    const report = await service.get('Valinhos, sao paulo');
    expect(report).toMatchObject({ state: 'ok', region: 'São Paulo' });
    const geocodingUrl = new URL(String(fetcher.mock.calls[0][0]));
    expect(geocodingUrl.searchParams.get('name')).toBe('Valinhos');
    expect(geocodingUrl.searchParams.get('count')).toBe('10');
  });

  it('cidade inexistente vira not-found', async () => {
    const service = createWeatherService(fakeOpenMeteo({}) as typeof fetch);
    expect(await service.get('Atlântida')).toEqual({ state: 'error', reason: 'not-found', city: 'Atlântida' });
  });

  it('sem rede ou com resposta inválida vira unavailable, guardado por um minuto', async () => {
    let now = 0;
    const fetcher = fakeOpenMeteo(new TypeError('fetch failed'));
    const service = createWeatherService(fetcher as typeof fetch, () => now);
    expect(await service.get('Recife')).toEqual({ state: 'error', reason: 'unavailable', city: 'Recife' });
    await service.get('Recife');
    expect(fetcher).toHaveBeenCalledTimes(1);
    now = FAILURE_TTL_MS;
    await service.get('Recife');
    expect(fetcher).toHaveBeenCalledTimes(2);

    let geocoding: unknown = { results: 'inválido' };
    let clock = 0;
    const flaky = createWeatherService(
      vi.fn(async (input: URL | RequestInfo) =>
        Response.json(new URL(String(input)).hostname.startsWith('geocoding') ? geocoding : FORECAST)
      ) as typeof fetch,
      () => clock
    );
    expect(await flaky.get('Recife')).toMatchObject({ state: 'error', reason: 'unavailable' });
    geocoding = { results: [{ ...SAO_PAULO, name: 'Recife' }] };
    clock = FAILURE_TTL_MS;
    expect(await flaky.get('Recife')).toMatchObject({ state: 'ok', city: 'Recife' });

    const empty = createWeatherService(fakeOpenMeteo({ results: [{}] }) as typeof fetch);
    expect(await empty.get('Recife')).toMatchObject({ state: 'error', reason: 'unavailable' });
    const list = createWeatherService(fakeOpenMeteo([]) as typeof fetch);
    expect(await list.get('Recife')).toMatchObject({ state: 'error', reason: 'unavailable' });

    const broken = createWeatherService(fakeOpenMeteo(undefined, { current: {} }) as typeof fetch);
    expect(await broken.get('Recife')).toMatchObject({ state: 'error', reason: 'unavailable' });

    const status = createWeatherService((async () => new Response('', { status: 502 })) as typeof fetch);
    expect(await status.get('Recife')).toMatchObject({ state: 'error', reason: 'unavailable' });
  });
});
