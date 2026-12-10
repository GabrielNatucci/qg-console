import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createSession,
  deleteSession,
  ensureAdmin,
  hashPassword,
  hasAdmin,
  isValidSession,
  loginAdmin,
  SESSION_TTL_MS,
  setAdminPassword,
  verifyAdminPassword,
  verifyPassword
} from './auth.js';
import { openDatabase } from './index.js';

let directory: string;
let database: DatabaseSync;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'qg-auth-'));
  database = openDatabase(join(directory, 'qg.sqlite'));
});

afterEach(() => {
  database.close();
  rmSync(directory, { recursive: true, force: true });
});

function sessionCount() {
  return (database.prepare('SELECT count(*) AS n FROM sessions').get() as { n: number }).n;
}

describe('hashPassword', () => {
  it('gera hashes scrypt com sal e confere a senha', async () => {
    const first = await hashPassword('correct horse');
    const second = await hashPassword('correct horse');
    expect(first).toMatch(/^scrypt\$32768\$8\$1\$[\w-]+\$[\w-]+$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword('correct horse', first)).toBe(true);
    expect(await verifyPassword('wrong horse', first)).toBe(false);
  });

  it('recusa hashes em formato desconhecido', async () => {
    expect(await verifyPassword('x', 'plain$text')).toBe(false);
    expect(await verifyPassword('x', '')).toBe(false);
  });
});

describe('ensureAdmin', () => {
  it('usa a senha informada no primeiro acesso', async () => {
    expect(await ensureAdmin(database, 'senha-do-env')).toEqual({ created: true });
    expect(await verifyAdminPassword(database, 'senha-do-env')).toBe(true);
    const { password_hash } = database.prepare('SELECT password_hash FROM admin').get() as {
      password_hash: string;
    };
    expect(password_hash).not.toContain('senha-do-env');
  });

  it('gera uma senha aleatória quando nenhuma é informada', async () => {
    const result = await ensureAdmin(database);
    expect(result.created).toBe(true);
    expect(result.generatedPassword).toMatch(/^[\w-]{24}$/);
    expect(await verifyAdminPassword(database, result.generatedPassword!)).toBe(true);
  });

  it('não altera um admin existente', async () => {
    await ensureAdmin(database, 'primeira-senha');
    expect(await ensureAdmin(database, 'outra-senha')).toEqual({ created: false });
    expect(await verifyAdminPassword(database, 'primeira-senha')).toBe(true);
    expect(await verifyAdminPassword(database, 'outra-senha')).toBe(false);
  });

  it('recusa senha curta', async () => {
    await expect(ensureAdmin(database, 'curta')).rejects.toThrow('pelo menos 8 caracteres');
    expect(hasAdmin(database)).toBe(false);
  });
});

describe('setAdminPassword', () => {
  it('troca a senha e encerra todas as sessões', async () => {
    await ensureAdmin(database, 'senha-antiga');
    const session = createSession(database);
    await setAdminPassword(database, 'senha-nova-123');
    expect(await verifyAdminPassword(database, 'senha-antiga')).toBe(false);
    expect(await verifyAdminPassword(database, 'senha-nova-123')).toBe(true);
    expect(isValidSession(database, session.token)).toBe(false);
    expect(sessionCount()).toBe(0);
  });
});

describe('loginAdmin', () => {
  it('abre uma sessão com a senha certa e recusa a errada', async () => {
    await ensureAdmin(database, 'senha-certa-1');
    const session = await loginAdmin(database, 'senha-certa-1');
    expect(session && isValidSession(database, session.token)).toBe(true);
    expect(await loginAdmin(database, 'senha-errada')).toBeUndefined();
    expect(sessionCount()).toBe(1);
  });

  it('não abre sessão se a senha for trocada durante a verificação', async () => {
    await ensureAdmin(database, 'senha-antiga');
    const newHash = await hashPassword('senha-nova-1');
    const pending = loginAdmin(database, 'senha-antiga');
    // A recuperação conclui enquanto o scrypt do login ainda roda.
    database.prepare('UPDATE admin SET password_hash = ? WHERE id = 1').run(newHash);
    expect(await pending).toBeUndefined();
    expect(sessionCount()).toBe(0);
  });
});

describe('sessões', () => {
  it('guarda só o hash do token e valida a sessão', () => {
    const session = createSession(database, 1_000);
    expect(session.expiresAt).toBe(1_000 + SESSION_TTL_MS);
    const { token_hash } = database.prepare('SELECT token_hash FROM sessions').get() as {
      token_hash: string;
    };
    expect(token_hash).not.toBe(session.token);
    expect(isValidSession(database, session.token, 2_000)).toBe(true);
    expect(isValidSession(database, 'token-inventado', 2_000)).toBe(false);
  });

  it('expira a sessão e apaga o registro', () => {
    const session = createSession(database, 0);
    expect(isValidSession(database, session.token, SESSION_TTL_MS)).toBe(false);
    expect(sessionCount()).toBe(0);
  });

  it('logout apaga a sessão', () => {
    const session = createSession(database);
    deleteSession(database, session.token);
    expect(isValidSession(database, session.token)).toBe(false);
  });

  it('remove sessões expiradas ao criar uma nova', () => {
    createSession(database, 0);
    createSession(database, SESSION_TTL_MS + 1);
    expect(sessionCount()).toBe(1);
  });
});
