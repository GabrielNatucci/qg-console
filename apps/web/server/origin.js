/**
 * Sem `ORIGIN`, o adapter-node monta a URL de cada requisição com o `Host`, mas
 * supõe `https` quando nenhum cabeçalho informa o protocolo. O container só fala
 * HTTP, então o acesso direto pela porta seria sempre recusado como outra origem.
 * Aqui o protocolo efetivo é gravado no cabeçalho que o adapter-node lê.
 */

/** Cabeçalho interno, usado quando nenhum proxy foi configurado. */
export const INTERNAL_PROTOCOL_HEADER = 'x-qg-protocol';

/**
 * @typedef {object} OriginHeaders
 * @property {string} protocol Cabeçalho com o protocolo efetivo
 * @property {string | undefined} host Cabeçalho do proxy com o host original
 * @property {boolean} trustProtocol Se `protocol` vem de um proxy configurado
 */

/**
 * @param {Record<string, string | undefined>} env
 * @returns {OriginHeaders}
 */
export function readOriginHeaders(env) {
  const protocol = env.PROTOCOL_HEADER?.toLowerCase();
  return {
    protocol: protocol || INTERNAL_PROTOCOL_HEADER,
    host: env.HOST_HEADER?.toLowerCase() || undefined,
    trustProtocol: Boolean(protocol)
  };
}

/**
 * Ajusta os cabeçalhos da requisição. O protocolo é `http`, a menos que o proxy
 * configurado diga `https`; sem proxy configurado, o que o cliente enviar é ignorado.
 *
 * @param {import('node:http').IncomingHttpHeaders} headers
 * @param {OriginHeaders} origin
 */
export function applyRequestOrigin(headers, origin) {
  const forwarded = origin.trustProtocol ? firstValue(headers[origin.protocol]) : undefined;
  headers[origin.protocol] = forwarded?.toLowerCase() === 'https' ? 'https' : 'http';
  if (origin.host && headers[origin.host] !== undefined) {
    headers[origin.host] = firstValue(headers[origin.host]);
  }
}

/**
 * Com proxies em cadeia o cabeçalho vira uma lista; o primeiro valor é o do navegador.
 *
 * @param {string | string[] | undefined} value
 */
function firstValue(value) {
  return String(value ?? '').split(',')[0].trim();
}
