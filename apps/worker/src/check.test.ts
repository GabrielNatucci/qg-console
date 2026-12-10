import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { AddressInfo, LookupFunction } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { checkService } from './check.js';

const servers: Server[] = [];

async function listen(server: Server) {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
}

async function serve(handler: RequestListener) {
  const port = await listen(createServer(handler));
  return `http://127.0.0.1:${port}`;
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections?.();
          server.close(() => resolve());
        })
    )
  );
});

const check = (url: string, options: Partial<Parameters<typeof checkService>[1]> & { ignoreTlsErrors?: boolean } = {}) =>
  checkService({ url, ignoreTlsErrors: options.ignoreTlsErrors ?? false }, { timeoutMs: 2_000, ...options });

describe('checkService', () => {
  it('fica online com resposta 2xx e mede a latência', async () => {
    const url = await serve((_, res) => res.end('ok'));
    const result = await check(url);
    expect(result).toMatchObject({ online: true, statusCode: 200 });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it.each([
    [401, true],
    [404, true],
    [500, false],
    [502, false],
    [503, false]
  ])('status %i → online %s', async (status, online) => {
    const url = await serve((_, res) => {
      res.statusCode = status;
      res.end();
    });
    const result = await check(url);
    expect(result).toMatchObject({ online, statusCode: status });
    // Houve resposta HTTP: a latência é medida também quando offline.
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('fica offline com conexão recusada', async () => {
    const url = await serve((_, res) => res.end());
    const port = new URL(url).port;
    await new Promise<void>((resolve) => servers.pop()!.close(() => resolve()));
    expect(await check(`http://127.0.0.1:${port}/`)).toMatchObject({ online: false, latencyMs: null, reason: 'ECONNREFUSED' });
  });

  it('respeita o timeout quando o serviço não responde', async () => {
    const url = await serve(() => {
      // Nunca responde.
    });
    const started = Date.now();
    const result = await check(url, { timeoutMs: 200 });
    expect(result).toMatchObject({ online: false, reason: 'tempo esgotado' });
    expect(Date.now() - started).toBeLessThan(1_500);
  });

  it('cancela pelo sinal externo', async () => {
    const url = await serve(() => {});
    const controller = new AbortController();
    const pending = check(url, { signal: controller.signal });
    setTimeout(() => controller.abort(), 50);
    expect(await pending).toMatchObject({ online: false, reason: 'cancelada' });
  });

  describe('redirecionamentos', () => {
    it('segue até a resposta final', async () => {
      const final = await serve((_, res) => res.end('ok'));
      const url = await serve((req, res) => {
        res.writeHead(302, { location: req.url === '/' ? '/meio' : `${final}/fim` });
        res.end();
      });
      expect(await check(url)).toMatchObject({ online: true, statusCode: 200 });
    });

    it('para depois do limite', async () => {
      let hops = 0;
      const url = await serve((_, res) => {
        hops += 1;
        res.writeHead(301, { location: `/salto-${hops}` });
        res.end();
      });
      expect(await check(url, { maxRedirects: 3 })).toMatchObject({ online: false, reason: 'redirecionamentos demais' });
      expect(hops).toBe(4);
    });

    it('não segue para outros esquemas', async () => {
      const url = await serve((_, res) => {
        res.writeHead(302, { location: 'ftp://nas.lan/' });
        res.end();
      });
      expect(await check(url)).toMatchObject({ online: false, reason: 'esquema não permitido: ftp:' });
    });
  });

  describe('bloqueio de metadados de nuvem', () => {
    it.each(['http://169.254.169.254/latest/meta-data/', 'http://[fd00:ec2::254]/', 'http://[::ffff:169.254.169.254]/', 'http://2852039166/'])(
      'recusa %s sem conectar',
      async (url) => {
        const started = Date.now();
        const result = await check(url);
        expect(result.online).toBe(false);
        expect(result.reason).toMatch(/^Endereço bloqueado/);
        expect(Date.now() - started).toBeLessThan(500);
      }
    );

    it('recusa um nome que resolve para o endereço de metadados', async () => {
      const lookup = ((_host: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
        const address = { address: '169.254.169.254', family: 4 };
        if (options.all) callback(null, [address]);
        else callback(null, address.address, address.family);
      }) as unknown as LookupFunction;
      const result = await check('http://metadata.google.internal/', { lookup });
      expect(result).toMatchObject({ online: false, reason: 'Endereço bloqueado: 169.254.169.254' });
    });

    it('recusa um redirecionamento para o endereço de metadados', async () => {
      let requests = 0;
      const url = await serve((_, res) => {
        requests += 1;
        res.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' });
        res.end();
      });
      const result = await check(url);
      expect(result).toMatchObject({ online: false, reason: 'Endereço bloqueado: 169.254.169.254' });
      expect(requests).toBe(1);
    });

    it('recusa um redirecionamento para um nome que resolve para metadados', async () => {
      const lookup = ((host: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
        const address = { address: host === 'localhost' ? '127.0.0.1' : '169.254.169.254', family: 4 };
        if (options.all) callback(null, [address]);
        else callback(null, address.address, address.family);
      }) as unknown as LookupFunction;
      const port = new URL(
        await serve((_, res) => {
          res.writeHead(302, { location: 'http://metadata.test/' });
          res.end();
        })
      ).port;
      const result = await check(`http://localhost:${port}/`, { lookup });
      expect(result).toMatchObject({ online: false, reason: 'Endereço bloqueado: 169.254.169.254' });
    });

    it('permite loopback e nomes que resolvem para a LAN', async () => {
      const url = await serve((_, res) => res.end());
      const lookup = ((_host: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
        if (options.all) callback(null, [{ address: '127.0.0.1', family: 4 }]);
        else callback(null, '127.0.0.1', 4);
      }) as unknown as LookupFunction;
      expect(await check(url.replace('127.0.0.1', 'servico.lan'), { lookup })).toMatchObject({ online: true });
    });
  });

  describe('TLS', () => {
    let directory: string | undefined;
    let tls: { key: Buffer; cert: Buffer } | undefined;

    beforeAll(() => {
      try {
        directory = mkdtempSync(join(tmpdir(), 'qg-tls-'));
        const key = join(directory, 'key.pem');
        const cert = join(directory, 'cert.pem');
        execFileSync(
          'openssl',
          ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=localhost'],
          { stdio: 'ignore' }
        );
        tls = { key: readFileSync(key), cert: readFileSync(cert) };
      } catch {
        tls = undefined;
      }
    });

    afterAll(() => {
      if (directory) rmSync(directory, { recursive: true, force: true });
    });

    async function selfSigned() {
      if (!tls) throw new Error('openssl indisponível para gerar o certificado de teste');
      const port = await listen(createHttpsServer(tls, (_, res) => res.end('ok')));
      return `https://localhost:${port}/`;
    }

    it('certificado autoassinado fica offline por padrão', async () => {
      const result = await check(await selfSigned());
      expect(result.online).toBe(false);
      expect(result.reason).toMatch(/^certificado inválido/);
    });

    it('certificado autoassinado fica online com "Ignorar erros de certificado"', async () => {
      expect(await check(await selfSigned(), { ignoreTlsErrors: true })).toMatchObject({ online: true, statusCode: 200 });
    });
  });
});
