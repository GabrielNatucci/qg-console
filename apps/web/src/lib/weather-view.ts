// Tipos e textos do widget de clima, usados no servidor e no navegador.

/** Grupo visual da condição, que escolhe o ícone. */
export type WeatherKind = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';

export interface WeatherReport {
  state: 'ok';
  /** Nome da cidade encontrada, por exemplo `São Paulo`. */
  city: string;
  /** Estado ou país da cidade encontrada, para desambiguar (`São Paulo, Brasil`). */
  region: string | null;
  temperature: number;
  max: number;
  min: number;
  /** Vento a 10 m, em km/h. */
  windKmh: number;
  /** Umidade relativa, em %. */
  humidity: number;
  condition: string;
  kind: WeatherKind;
  isDay: boolean;
  /** Quando a previsão foi buscada no Open-Meteo (ISO 8601). */
  fetchedAt: string;
}

export interface WeatherFailure {
  state: 'error';
  /** `not-found`: a cidade não existe no Open-Meteo; `unavailable`: sem resposta ou resposta inválida. */
  reason: 'not-found' | 'unavailable';
  /** Cidade configurada no painel. */
  city: string;
}

export type WeatherResult = WeatherReport | WeatherFailure;

/** Condição em pt-BR e grupo do ícone para cada código WMO do Open-Meteo. */
const WEATHER_CODES: Record<number, [string, WeatherKind]> = {
  0: ['Céu limpo', 'clear'],
  1: ['Predominantemente limpo', 'clear'],
  2: ['Parcialmente nublado', 'partly'],
  3: ['Nublado', 'cloudy'],
  45: ['Neblina', 'fog'],
  48: ['Neblina com geada', 'fog'],
  51: ['Garoa fraca', 'drizzle'],
  53: ['Garoa', 'drizzle'],
  55: ['Garoa forte', 'drizzle'],
  56: ['Garoa congelante', 'drizzle'],
  57: ['Garoa congelante forte', 'drizzle'],
  61: ['Chuva fraca', 'rain'],
  63: ['Chuva', 'rain'],
  65: ['Chuva forte', 'rain'],
  66: ['Chuva congelante', 'rain'],
  67: ['Chuva congelante forte', 'rain'],
  71: ['Neve fraca', 'snow'],
  73: ['Neve', 'snow'],
  75: ['Neve forte', 'snow'],
  77: ['Grãos de neve', 'snow'],
  80: ['Pancadas de chuva', 'rain'],
  81: ['Pancadas de chuva fortes', 'rain'],
  82: ['Pancadas de chuva violentas', 'rain'],
  85: ['Pancadas de neve', 'snow'],
  86: ['Pancadas de neve fortes', 'snow'],
  95: ['Trovoada', 'storm'],
  96: ['Trovoada com granizo', 'storm'],
  99: ['Trovoada com granizo forte', 'storm']
};

export function describeWeatherCode(code: number): { condition: string; kind: WeatherKind } {
  const known = WEATHER_CODES[code];
  return known ? { condition: known[0], kind: known[1] } : { condition: 'Condição desconhecida', kind: 'cloudy' };
}

/** Graus arredondados, com sinal de menos tipográfico: `24°`, `−3°`. */
export function formatDegrees(value: number) {
  const rounded = Math.round(value);
  return `${rounded < 0 ? '−' : ''}${Math.abs(rounded === 0 ? 0 : rounded)}°`;
}

/** Hora (`14:32`) e data por extenso (`Quinta-feira, 10 de dezembro`) num fuso IANA. */
export function formatClock(now: number, timeZone: string) {
  const date = new Date(now);
  const time = new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  const day = new Intl.DateTimeFormat('pt-BR', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(date);
  return { time, date: day.charAt(0).toLocaleUpperCase('pt-BR') + day.slice(1), iso: date.toISOString() };
}

/** Fusos para o seletor, com o fuso atual incluído se o navegador não o listar. */
export function timeZoneOptions(current: string) {
  let zones: string[];
  try {
    zones = Intl.supportedValuesOf('timeZone');
  } catch {
    zones = [];
  }
  if (!zones.includes('UTC')) zones = [...zones, 'UTC'];
  if (current && !zones.includes(current)) zones = [current, ...zones];
  return zones.map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') }));
}
