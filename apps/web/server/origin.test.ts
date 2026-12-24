import { mkdtempSync, rmSync } from 'node:fs';
import type { IncomingHttpHeaders } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { closeDatabase, getDatabase } from '@qg/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handle } from '../src/hooks.server';
import { fakeCookies } from '../src/lib/server/test-helpers';
import { applyRequestOrigin, INTERNAL_PROTOCOL_HEADER, readOriginHeaders } from './origin.js';

const PROXY_ENV = { PROTOCOL_HEADER: 'X-Forwarded-Proto', HOST_HEADER: 'X-Forwarded-Host' };

/** Origem que o adapter-node monta com os cabeçalhos ajustados (mesma regra do `get_origin`). */
function requestOrigin(headers: IncomingHttpHeaders, env: Record<string, string> = {}) {
  const names = readOriginHeaders(env);
  const adjusted = { ...headers };
  applyRequestOrigin(adjusted, names);
  const host = (names.host && adjusted[names.host]) || adjusted.host;
  return new URL(`${adjusted[names.protocol]}://${host}`).origin;
}

describe('origem da requisição sem proxy', () => {
  it('usa http e o Host de cada requisição', () => {
    for (const host of ['localhost:3000', '192.168.0.10:3000', '[fd00::10]:3000', 'qg.lan']) {
      expect(requestOrigin({ host })).toBe(`http://${host}`);
    }
  });

  it('ignora cabeçalhos de proxy não configurados e o cabeçalho interno enviado pelo cliente', () => {
    const headers = {
      host: 'qg.lan:3000',
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'evil.example',
      [INTERNAL_PROTOCOL_HEADER]: 'https'
    };
    expect(requestOrigin(headers)).toBe('http://qg.lan:3000');
  });

  it('trata variáveis vazias, como o Compose as envia, como não definidas', () => {
    const headers = { host: 'qg.lan:3000', 'x-forwarded-proto': 'https' };
    expect(requestOrigin(headers, { PROTOCOL_HEADER: '', HOST_HEADER: '' })).toBe('http://qg.lan:3000');
  });
});

describe('origem da requisição com proxy configurado', () => {
  it('usa o protocolo e o host informados pelo proxy', () => {
    const headers = { host: 'web:3000', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'qg.example' };
    expect(requestOrigin(headers, PROXY_ENV)).toBe('https://qg.example');
  });

  it('usa o primeiro valor quando há proxies em cadeia', () => {
    const headers = { host: 'web:3000', 'x-forwarded-proto': 'HTTPS, http', 'x-forwarded-host': 'qg.example, interno' };
    expect(requestOrigin(headers, PROXY_ENV)).toBe('https://qg.example');
  });

  it('continua aceitando o acesso direto pela porta, sem os cabeçalhos', () => {
    expect(requestOrigin({ host: '192.168.0.10:3000' }, PROXY_ENV)).toBe('http://192.168.0.10:3000');
  });

  it('cai para http com um protocolo desconhecido', () => {
    const headers = { host: 'qg.lan', 'x-forwarded-proto': 'javascript:' };
    expect(requestOrigin(headers, PROXY_ENV)).toBe('http://qg.lan');
  });
});

describe('escrita conforme a origem da requisição', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'qg-web-origin-'));
    process.env.DATABASE_PATH = join(directory, 'qg.sqlite');
    getDatabase();
  });

  afterEach(() => {
    closeDatabase();
    delete process.env.DATABASE_PATH;
    rmSync(directory, { recursive: true, force: true });
  });

  async function write(headers: IncomingHttpHeaders, origin: string | undefined, env = {}) {
    const url = new URL('/login', requestOrigin(headers, env));
    const request = new Request(url, { method: 'POST', headers: origin ? { origin } : {} });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const event = { request, url, cookies: fakeCookies(), locals: {} } as any;
    return (await handle({ event, resolve: async () => new Response('ok') })).status;
  }

  it('aceita qualquer endereço do painel, desde que o Origin seja o mesmo', async () => {
    for (const host of ['localhost:3000', '192.168.0.10:3000', 'qg.lan']) {
      expect(await write({ host }, `http://${host}`)).toBe(200);
    }
  });

  it('recusa Origin ausente, nulo ou com esquema, host ou porta diferentes', async () => {
    const others = [undefined, 'null', 'https://qg.lan:3000', 'http://evil.example', 'http://qg.lan', 'http://qg.lan:3001'];
    for (const origin of others) {
      expect(await write({ host: 'qg.lan:3000' }, origin), String(origin)).toBe(403);
    }
  });

  it('atrás de um proxy HTTPS aceita só a origem pública', async () => {
    const headers = { host: 'web:3000', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'qg.example' };
    expect(await write(headers, 'https://qg.example', PROXY_ENV)).toBe(200);
    expect(await write(headers, 'http://qg.example', PROXY_ENV)).toBe(403);
    expect(await write(headers, 'http://web:3000', PROXY_ENV)).toBe(403);
    expect(await write(headers, 'https://evil.example', PROXY_ENV)).toBe(403);
  });
});
