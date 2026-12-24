import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  closeDatabase,
  createSession,
  ensureAdmin,
  getDatabase,
  isValidSession,
  setAdminPassword
} from '@qg/core';
import { isActionFailure, isRedirect } from '@sveltejs/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handle } from '../../hooks.server';
import { POST as logout } from '../../routes/logout/+server';
import { actions } from '../../routes/login/+page.server';
import { loginLimiter, MAX_FAILED_LOGINS } from './login-limiter';
import { SECURE_SESSION_COOKIE, SESSION_COOKIE } from './security';
import { fakeCookies, formRequest, ORIGIN } from './test-helpers';

const PASSWORD = 'senha-de-teste-123';
let directory: string;

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'qg-web-auth-'));
  process.env.DATABASE_PATH = join(directory, 'qg.sqlite');
  await ensureAdmin(getDatabase(), PASSWORD);
  loginLimiter.reset('127.0.0.1');
});

afterEach(() => {
  closeDatabase();
  delete process.env.DATABASE_PATH;
  rmSync(directory, { recursive: true, force: true });
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyEvent = any;

function hookEvent(request: Request, cookies = fakeCookies()) {
  return { request, url: new URL(request.url), cookies, locals: {} } as AnyEvent;
}

async function runHandle(request: Request, cookies = fakeCookies()) {
  const event = hookEvent(request, cookies);
  const resolve = vi.fn(async () => new Response('resolved'));
  const response = await handle({ event, resolve });
  return { event, resolve, response };
}

async function login(password: string, cookies = fakeCookies(), extra: Record<string, string> = {}) {
  const request = formRequest('/login', { password, ...extra });
  const event = {
    request,
    url: new URL(request.url),
    cookies,
    getClientAddress: () => '127.0.0.1'
  } as AnyEvent;
  try {
    return { result: await actions.default(event), cookies };
  } catch (thrown) {
    return { thrown, cookies };
  }
}

describe('handle', () => {
  it('recusa uma action de escrita sem sessão', async () => {
    const { response, resolve } = await runHandle(formRequest('/?/addService', { name: 'x' }));
    expect(response.status).toBe(401);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('recusa escrita de outra origem, mesmo com sessão (CSRF)', async () => {
    const { token } = createSession(getDatabase());
    const cookies = fakeCookies({ [SESSION_COOKIE]: token });
    const request = formRequest('/?/addService', {}, { origin: 'http://evil.test' });
    const { response, resolve } = await runHandle(request, cookies);
    expect(response.status).toBe(403);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('recusa escrita sem Origin, mesmo com Sec-Fetch-Site same-origin', async () => {
    const request = new Request(`${ORIGIN}/login`, {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin' },
      body: 'password=x'
    });
    const { response } = await runHandle(request);
    expect(response.status).toBe(403);
  });

  it('deixa entrar e sair sem sessão, se a origem for a mesma', async () => {
    for (const path of ['/login', '/logout']) {
      const { response } = await runHandle(formRequest(path, {}));
      expect(response.status).toBe(200);
    }
  });

  it('deixa a escrita passar com sessão válida da mesma origem', async () => {
    const { token } = createSession(getDatabase());
    const cookies = fakeCookies({ [SESSION_COOKIE]: token });
    const { response, event } = await runHandle(formRequest('/?/addService', {}), cookies);
    expect(response.status).toBe(200);
    expect(event.locals.admin).toBe(true);
  });

  it('libera leitura sem sessão e apaga cookie de sessão inválida', async () => {
    const cookies = fakeCookies({ [SESSION_COOKIE]: 'token-invalido' });
    const { response, event } = await runHandle(new Request(`${ORIGIN}/`), cookies);
    expect(response.status).toBe(200);
    expect(event.locals.admin).toBe(false);
    expect(cookies.jar.has(SESSION_COOKIE)).toBe(false);
  });

  it('não usa o nome de cookie antigo, que pode ter ficado como Secure no navegador', () => {
    expect([SESSION_COOKIE, SECURE_SESSION_COOKIE]).not.toContain('qg_session');
  });

  it('separa a sessão de HTTPS da de HTTP no mesmo host', async () => {
    const { token } = createSession(getDatabase());
    const jar = { [SECURE_SESSION_COOKIE]: token, [SESSION_COOKIE]: 'token-invalido' };
    const secure = await runHandle(new Request('https://qg.test/'), fakeCookies(jar));
    expect(secure.event.locals.admin).toBe(true);
    const cookies = fakeCookies(jar);
    const plain = await runHandle(new Request('http://qg.test/'), cookies);
    expect(plain.event.locals.admin).toBe(false);
    expect(cookies.jar.has(SESSION_COOKIE)).toBe(false);
    expect(cookies.jar.has(SECURE_SESSION_COOKIE)).toBe(true);
  });
});

describe('login', () => {
  it('com a senha certa cria a sessão e grava o cookie protegido', async () => {
    const { thrown, cookies } = await login(PASSWORD);
    expect(isRedirect(thrown)).toBe(true);
    const token = cookies.jar.get(SESSION_COOKIE)!;
    expect(isValidSession(getDatabase(), token)).toBe(true);
    expect(cookies.options.get(SESSION_COOKIE)).toMatchObject({
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: false
    });
  });

  it('volta para o painel de onde veio, nunca para outro site', async () => {
    const back = await login(PASSWORD, fakeCookies(), { next: '/painel/2' });
    expect(back.thrown).toMatchObject({ status: 303, location: '/painel/2' });
    const evil = await login(PASSWORD, fakeCookies(), { next: '//evil.example' });
    expect(evil.thrown).toMatchObject({ status: 303, location: '/' });
  });

  it('com a senha errada recusa sem criar sessão', async () => {
    const { result, cookies } = await login('senha-errada');
    expect(isActionFailure(result)).toBe(true);
    expect(result).toMatchObject({ status: 400, data: { error: 'Senha incorreta.' } });
    expect(cookies.jar.has(SESSION_COOKIE)).toBe(false);
  });

  it('sem senha pede a senha, sem gastar tentativas', async () => {
    for (let attempt = 0; attempt < MAX_FAILED_LOGINS + 2; attempt += 1) {
      const { result } = await login('');
      expect(result).toMatchObject({ status: 400, data: { error: 'Informe a senha.' } });
    }
    expect(isRedirect((await login(PASSWORD)).thrown)).toBe(true);
  });

  it('bloqueia depois de muitas tentativas erradas, mesmo com a senha certa', async () => {
    for (let attempt = 0; attempt < MAX_FAILED_LOGINS; attempt += 1) await login('senha-errada');
    const { result } = await login(PASSWORD);
    expect(result).toMatchObject({ status: 429 });
  });

  it('usa cookie Secure quando a origem é HTTPS', async () => {
    const request = new Request('https://qg.test/login', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ password: PASSWORD })
    });
    const cookies = fakeCookies();
    const event = { request, url: new URL(request.url), cookies, getClientAddress: () => '10.0.0.9' } as AnyEvent;
    await expect(actions.default(event)).rejects.toSatisfy(isRedirect);
    expect(cookies.options.get(SECURE_SESSION_COOKIE)).toMatchObject({ secure: true, path: '/' });
    expect(cookies.jar.has(SESSION_COOKIE)).toBe(false);
  });

  it('conta tentativas simultâneas antes de verificar a senha', async () => {
    const attempts = Array.from({ length: MAX_FAILED_LOGINS + 3 }, () => login('senha-errada'));
    const statuses = (await Promise.all(attempts)).map(({ result }) => (result as { status: number }).status);
    expect(statuses.filter((status) => status === 400)).toHaveLength(MAX_FAILED_LOGINS);
    expect(statuses.filter((status) => status === 429)).toHaveLength(3);
  });

  it('não aceita mais a senha antiga depois da recuperação', async () => {
    await setAdminPassword(getDatabase(), 'senha-recuperada-1');
    expect((await login(PASSWORD)).result).toMatchObject({ status: 400 });
  });
});

describe('logout', () => {
  it('encerra a sessão e apaga o cookie', async () => {
    const { token } = createSession(getDatabase());
    const cookies = fakeCookies({ [SESSION_COOKIE]: token });
    const request = new Request(`${ORIGIN}/logout`, { method: 'POST' });
    expect(() => logout({ cookies, url: new URL(request.url), request } as AnyEvent)).toThrow();
    expect(isValidSession(getDatabase(), token)).toBe(false);
    expect(cookies.jar.has(SESSION_COOKIE)).toBe(false);
    expect(cookies.options.get(SESSION_COOKIE)).toMatchObject({ deleted: true, path: '/' });
  });
});
