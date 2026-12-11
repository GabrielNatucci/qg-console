import http from 'node:http';
import https from 'node:https';
import type { LookupFunction, Socket } from 'node:net';
import { assertAllowedAddress, BlockedAddressError, guardedLookup, isBlockedAddress } from './network.js';

/** Redirecionamentos seguidos, no máximo, em uma checagem. */
export const MAX_REDIRECTS = 5;

export interface CheckOptions {
  timeoutMs: number;
  maxRedirects?: number;
  /** Cancela a checagem (por exemplo, quando o serviço muda durante ela). */
  signal?: AbortSignal;
  /** Resolução de nomes; nos testes, substitui o DNS. */
  lookup?: LookupFunction;
}

export interface CheckResult {
  online: boolean;
  /** Tempo até a resposta final, em milissegundos; `null` quando não houve resposta HTTP. */
  latencyMs: number | null;
  /** Status HTTP da resposta final, quando houve resposta. */
  statusCode?: number;
  /** Motivo de estar offline, para os logs. */
  reason?: string;
}

interface Response {
  statusCode: number;
  location?: string;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function request(url: URL, ignoreTlsErrors: boolean, signal: AbortSignal, lookup: LookupFunction) {
  return new Promise<Response>((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.request(
      url,
      {
        method: 'GET',
        // Uma conexão nova por checagem: cada uma passa pelas regras de rede.
        agent: false,
        lookup,
        signal,
        rejectUnauthorized: !ignoreTlsErrors,
        headers: { 'user-agent': 'QG-Console-Monitor', accept: '*/*' }
      },
      (res) => {
        resolve({ statusCode: res.statusCode ?? 0, location: res.headers.location });
        // O corpo não interessa: só a resposta.
        res.destroy();
      }
    );
    // Confere também o IP efetivamente conectado (por exemplo, IP literal na URL).
    req.on('socket', (socket: Socket) => {
      socket.once('connect', () => {
        if (socket.remoteAddress && isBlockedAddress(socket.remoteAddress)) {
          req.destroy(new BlockedAddressError(socket.remoteAddress));
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function describeError(error: unknown, signal: AbortSignal, timedOut: () => boolean): string {
  if (timedOut()) return 'tempo esgotado';
  if (signal.aborted) return 'cancelada';
  if (error instanceof BlockedAddressError) return error.message;
  const code = (error as NodeJS.ErrnoException | undefined)?.code ?? '';
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS/.test(code)) return `certificado inválido (${code})`;
  return code || (error instanceof Error ? error.message : String(error));
}

/**
 * Faz uma requisição GET ao serviço e diz se ele está online. Qualquer resposta
 * HTTP abaixo de 500 conta como online (inclusive 401 e 404: o serviço respondeu);
 * 5xx, erro de conexão, TLS inválido, endereço bloqueado e timeout contam como
 * offline. Redirecionamentos são seguidos até `maxRedirects`, só para http/https,
 * e cada salto passa de novo pelas regras de rede. Nunca lança erro.
 */
export async function checkService(
  target: { url: string; ignoreTlsErrors: boolean },
  options: CheckOptions
): Promise<CheckResult> {
  const { timeoutMs, maxRedirects = MAX_REDIRECTS } = options;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  const lookup = guardedLookup(options.lookup);
  const started = performance.now();
  const offline = (reason: string, statusCode?: number): CheckResult => ({
    online: false,
    latencyMs: null,
    reason,
    ...(statusCode === undefined ? {} : { statusCode })
  });

  let url: URL;
  try {
    url = new URL(target.url);
  } catch {
    return offline('URL inválida');
  }

  try {
    for (let redirects = 0; ; redirects += 1) {
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return offline(`esquema não permitido: ${url.protocol}`);
      }
      // IPs literais não passam pelo lookup: são conferidos aqui.
      assertAllowedAddress(url.hostname);

      const response = await request(url, target.ignoreTlsErrors, signal, lookup);
      if (REDIRECT_STATUSES.has(response.statusCode) && response.location) {
        if (redirects >= maxRedirects) return offline('redirecionamentos demais', response.statusCode);
        url = new URL(response.location, url);
        continue;
      }

      const latencyMs = Math.max(0, Math.round(performance.now() - started));
      if (response.statusCode >= 500 || response.statusCode < 100) {
        // O servidor respondeu (com erro): a latência da resposta vale.
        return { ...offline(`HTTP ${response.statusCode}`, response.statusCode), latencyMs };
      }
      return { online: true, latencyMs, statusCode: response.statusCode };
    }
  } catch (error) {
    return offline(describeError(error, signal, () => timeout.aborted));
  }
}
