import { describe, expect, it } from 'vitest';
import { isBlockedAddress, normalizeAddress } from './network.js';

describe('normalizeAddress', () => {
  it.each([
    ['169.254.169.254', '169.254.169.254'],
    ['[fd00:ec2::254]', 'fd00:ec2::254'],
    ['FD00:EC2:0:0:0:0:0:254', 'fd00:ec2::254'],
    ['::ffff:169.254.169.254', '169.254.169.254'],
    ['::ffff:a9fe:a9fe', '169.254.169.254'],
    ['64:ff9b::169.254.169.254', '169.254.169.254'],
    ['fe80::1%eth0', 'fe80::1'],
    ['::1', '::1'],
    ['jellyfin.lan', undefined]
  ])('%s → %s', (raw, normalized) => {
    expect(normalizeAddress(raw)).toBe(normalized);
  });
});

describe('isBlockedAddress', () => {
  it.each([
    '169.254.169.254',
    '169.254.170.2',
    '100.100.100.200',
    '168.63.129.16',
    'fd00:ec2::254',
    '[fd00:ec2::254]',
    '::ffff:169.254.169.254',
    '::ffff:a9fe:a9fe',
    '64:ff9b::a9fe:a9fe'
  ])('bloqueia o endereço de metadados %s', (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(['127.0.0.1', '::1', '192.168.1.50', '10.0.0.2', '172.17.0.1', '169.254.1.1', 'fd00::1', 'nas.lan'])(
    'permite loopback, LAN e nomes: %s',
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    }
  );
});
