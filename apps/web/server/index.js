/**
 * Entrada do container web: o servidor do adapter-node, com a origem de cada
 * requisição derivada do endereço usado para abrir o painel (veja origin.js).
 */
import process from 'node:process';
import { applyRequestOrigin, readOriginHeaders } from './origin.js';

const headers = readOriginHeaders(process.env);
// O adapter-node lê esta variável ao ser importado, por isso o import vem depois.
process.env.PROTOCOL_HEADER = headers.protocol;

const { server } = await import('../build/index.js');
server.server.prependListener('request', (/** @type {import('node:http').IncomingMessage} */ req) =>
  applyRequestOrigin(req.headers, headers)
);
