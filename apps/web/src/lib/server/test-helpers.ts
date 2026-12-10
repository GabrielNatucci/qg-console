import type { Cookies } from '@sveltejs/kit';

type CookieOptions = Parameters<Cookies['set']>[2];

export const ORIGIN = 'http://qg.test';

export interface FakeCookies extends Cookies {
  jar: Map<string, string>;
  options: Map<string, CookieOptions & { deleted?: boolean }>;
}

/** Cookies em memória com a mesma interface usada pelo SvelteKit. */
export function fakeCookies(initial: Record<string, string> = {}): FakeCookies {
  const jar = new Map(Object.entries(initial));
  const options: FakeCookies['options'] = new Map();
  return {
    jar,
    options,
    get: (name) => jar.get(name),
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name, value, opts) => {
      jar.set(name, value);
      options.set(name, opts);
    },
    delete: (name, opts) => {
      jar.delete(name);
      options.set(name, { ...opts, deleted: true });
    },
    serialize: () => ''
  };
}

export function formRequest(path: string, fields: Record<string, string>, headers: HeadersInit = {}) {
  return new Request(new URL(path, ORIGIN), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN, ...headers },
    body: new URLSearchParams(fields)
  });
}
