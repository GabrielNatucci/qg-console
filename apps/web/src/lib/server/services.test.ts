import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { closeDatabase, createSession, getDatabase, listServices } from '@qg/core';
import { isActionFailure } from '@sveltejs/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handle } from '../../hooks.server';
import { actions, load } from '../../routes/+page.server';
import { SESSION_COOKIE } from './security';
import { fakeCookies, formRequest } from './test-helpers';

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-web-services-'));
  process.env.DATABASE_PATH = join(directory, 'qg.sqlite');
});

afterEach(() => {
  closeDatabase();
  delete process.env.DATABASE_PATH;
  rmSync(directory, { recursive: true, force: true });
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEvent = any;

function addService(fields: Record<string, string>, admin = true) {
  const request = formRequest('/?/addService', fields);
  return actions.addService({ request, url: new URL(request.url), locals: { admin } } as AnyEvent);
}

function loadPage() {
  return load({ locals: { admin: false } } as AnyEvent) as Exclude<ReturnType<typeof load>, Promise<unknown>>;
}

describe('load', () => {
  it('sem serviços devolve o painel padrão e a lista vazia', () => {
    expect(loadPage()).toEqual({ dashboard: { id: 1, name: 'Homelab' }, services: [] });
  });
});

describe('addService', () => {
  it('cadastra o serviço e ele aparece na grade, em ordem', async () => {
    expect(await addService({ name: 'Jellyfin', url: 'http://jellyfin.lan:8096' })).toEqual({ saved: 1 });
    await addService({ name: 'Pi-hole', url: 'http://pihole.lan/admin/' });
    expect(loadPage()!.services).toEqual([
      { id: 1, name: 'Jellyfin', url: 'http://jellyfin.lan:8096/', host: 'jellyfin.lan:8096', status: 'pending' },
      { id: 2, name: 'Pi-hole', url: 'http://pihole.lan/admin/', host: 'pihole.lan/admin', status: 'pending' }
    ]);
  });

  it('recusa URL sem http/https com mensagem e devolve o que foi digitado', async () => {
    const result = await addService({ name: 'NAS', url: 'nas.lan:5000' });
    expect(isActionFailure(result)).toBe(true);
    expect(result).toMatchObject({
      status: 400,
      data: {
        values: { name: 'NAS', url: 'nas.lan:5000' },
        errors: { url: expect.stringContaining('http:// ou https://') }
      }
    });
    expect(listServices(getDatabase(), 1)).toEqual([]);
  });

  it('recusa campos ausentes', async () => {
    const result = await addService({});
    expect(result).toMatchObject({ status: 400, data: { errors: { name: expect.any(String), url: expect.any(String) } } });
  });

  it('confere a sessão mesmo se a requisição passar do hook', async () => {
    const result = await addService({ name: 'NAS', url: 'http://nas.lan' }, false);
    expect(result).toMatchObject({ status: 401 });
    expect(listServices(getDatabase(), 1)).toEqual([]);
  });
});

describe('handle em actions de serviço', () => {
  async function runHandle(request: Request, cookies = fakeCookies()) {
    const event = { request, url: new URL(request.url), cookies, locals: {} } as AnyEvent;
    const resolve = vi.fn(async () => new Response('resolved'));
    return { response: await handle({ event, resolve }), resolve };
  }

  it('recusa sem sessão com resultado de action para formulários com use:enhance', async () => {
    const request = formRequest('/?/addService', { name: 'x' }, { 'x-sveltekit-action': 'true' });
    const { response, resolve } = await runHandle(request);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ type: 'error', error: { message: 'Login necessário' } });
    expect(resolve).not.toHaveBeenCalled();
  });

  it('deixa passar com sessão válida', async () => {
    const { token } = createSession(getDatabase());
    const request = formRequest('/?/addService', {}, { 'x-sveltekit-action': 'true' });
    const { response } = await runHandle(request, fakeCookies({ [SESSION_COOKIE]: token }));
    expect(response.status).toBe(200);
  });
});
