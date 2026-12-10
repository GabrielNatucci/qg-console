import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { BlockList, isIP, type LookupFunction } from 'node:net';

/**
 * Endereços de serviços de metadados de nuvem, que expõem credenciais da máquina.
 * Loopback e redes locais continuam permitidos: o painel existe para checar a LAN.
 */
export const BLOCKED_ADDRESSES = [
  '169.254.169.254', // AWS, GCP, Azure, OCI, DigitalOcean e outros
  '169.254.170.2', // AWS ECS (credenciais da tarefa)
  '169.254.170.23', // AWS EKS Pod Identity
  '100.100.100.200', // Alibaba Cloud
  '168.63.129.16', // Azure (WireServer)
  '192.0.0.192', // Oracle Cloud (legado)
  'fd00:ec2::254', // AWS IPv6
  'fd00:ec2::23' // AWS EKS Pod Identity IPv6
];

const blockList = new BlockList();
for (const address of BLOCKED_ADDRESSES) blockList.addAddress(address, isIP(address) === 6 ? 'ipv6' : 'ipv4');

/** Erro de uma conexão recusada pelas regras de rede. */
export class BlockedAddressError extends Error {
  readonly code = 'QG_BLOCKED_ADDRESS';
  constructor(readonly address: string) {
    super(`Endereço bloqueado: ${address}`);
    this.name = 'BlockedAddressError';
  }
}

function hexToIpv4(high: string, low: string) {
  const value = (parseInt(high, 16) << 16) | parseInt(low, 16);
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join('.');
}

/**
 * Normaliza um endereço IP: tira colchetes e zona (`%eth0`), escreve o IPv6 na
 * forma canônica e converte IPv4 embutido em IPv6 (`::ffff:a.b.c.d`, NAT64
 * `64:ff9b::/96` e o formato compatível `::a.b.c.d`) para IPv4. Devolve
 * `undefined` se não for um IP.
 */
export function normalizeAddress(raw: string): string | undefined {
  const address = raw.replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const version = isIP(address);
  if (version === 4) return address;
  if (version !== 6) return undefined;
  // O parser de URL escreve o IPv6 na forma canônica, com IPv4 embutido em hexadecimal.
  const canonical = new URL(`http://[${address}]/`).hostname.slice(1, -1);
  const embedded = canonical.match(/^(?:::ffff:|64:ff9b::|::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  return embedded ? hexToIpv4(embedded[1], embedded[2]) : canonical;
}

/** Indica se as regras de rede proíbem conectar em `address`. */
export function isBlockedAddress(address: string) {
  const normalized = normalizeAddress(address);
  if (!normalized) return false;
  return blockList.check(normalized, isIP(normalized) === 6 ? 'ipv6' : 'ipv4');
}

/** Lança `BlockedAddressError` se `address` for um IP bloqueado. */
export function assertAllowedAddress(address: string) {
  if (isBlockedAddress(address)) throw new BlockedAddressError(address);
}

type LookupCallback = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;

/**
 * Envolve a resolução de nomes usada em cada conexão: se qualquer endereço
 * resolvido for bloqueado, a conexão falha antes de ser aberta. Como o Node
 * chama o `lookup` a cada conexão, a regra vale também depois de redirecionamentos.
 */
export function guardedLookup(base: LookupFunction = dnsLookup as LookupFunction): LookupFunction {
  return ((hostname: string, options: { all?: boolean } & Record<string, unknown>, callback: LookupCallback) => {
    base(hostname, { ...options, all: true }, ((error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => {
      if (error) return callback(error, options.all ? [] : '');
      const list = Array.isArray(addresses) ? addresses : [];
      const blocked = list.find((entry) => isBlockedAddress(entry.address));
      if (blocked) return callback(new BlockedAddressError(blocked.address), options.all ? [] : '');
      if (list.length === 0) {
        const notFound: NodeJS.ErrnoException = new Error(`getaddrinfo ENOTFOUND ${hostname}`);
        notFound.code = 'ENOTFOUND';
        return callback(notFound, options.all ? [] : '');
      }
      if (options.all) return callback(null, list);
      callback(null, list[0].address, list[0].family);
    }) as never);
  }) as LookupFunction;
}
