import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

/** Tamanho mínimo da senha do admin. */
export const MIN_PASSWORD_LENGTH = 8;

/** Duração de uma sessão de admin: 30 dias. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// scrypt com N = 2^15, r = 8 e p = 1 (cerca de 32 MiB de memória por hash).
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, keyLength: 64, saltLength: 16 };
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

function deriveKey(password: string, salt: Buffer, keyLength: number, options: ScryptOptions) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, keyLength, options, (error, key) =>
      error ? reject(error) : resolve(key)
    );
  });
}

/** Gera o hash de uma senha no formato `scrypt$N$r$p$salt$hash` (base64url). */
export async function hashPassword(password: string) {
  const { N, r, p, keyLength, saltLength } = SCRYPT;
  const salt = randomBytes(saltLength);
  const key = await deriveKey(password, salt, keyLength, { N, r, p, maxmem: SCRYPT_MAXMEM });
  return ['scrypt', N, r, p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

/** Compara uma senha com um hash gerado por `hashPassword`, em tempo constante. */
export async function verifyPassword(password: string, stored: string) {
  const [algorithm, n, r, p, salt, hash] = stored.split('$');
  if (algorithm !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const key = await deriveKey(password, Buffer.from(salt, 'base64url'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT_MAXMEM
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Senha aleatória para o primeiro acesso e para a recuperação (24 caracteres). */
export function generatePassword() {
  return randomBytes(18).toString('base64url');
}

export function validatePassword(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`A senha do admin precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres`);
  }
}

function getAdminPasswordHash(database: DatabaseSync) {
  const row = database.prepare('SELECT password_hash FROM admin WHERE id = 1').get() as
    | { password_hash: string }
    | undefined;
  return row?.password_hash;
}

export function hasAdmin(database: DatabaseSync) {
  return getAdminPasswordHash(database) !== undefined;
}

/** Define a senha do admin e encerra todas as sessões abertas. */
export async function setAdminPassword(database: DatabaseSync, password: string, now = Date.now()) {
  validatePassword(password);
  const hash = await hashPassword(password);
  database.exec('BEGIN IMMEDIATE');
  try {
    database
      .prepare(
        `INSERT INTO admin (id, password_hash, updated_at) VALUES (1, ?, ?)
         ON CONFLICT (id) DO UPDATE SET password_hash = excluded.password_hash, updated_at = excluded.updated_at`
      )
      .run(hash, now);
    database.exec('DELETE FROM sessions');
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

export interface EnsureAdminResult {
  created: boolean;
  /** Senha gerada quando nenhuma foi informada. Só existe na criação. */
  generatedPassword?: string;
}

/**
 * Cria o admin no primeiro acesso. Usa `password` quando informada (variável
 * `QG_ADMIN_PASSWORD`) ou gera uma senha aleatória. Se o admin já existe, não
 * faz nada: a senha só muda pela recuperação.
 */
export async function ensureAdmin(
  database: DatabaseSync,
  password?: string
): Promise<EnsureAdminResult> {
  if (hasAdmin(database)) return { created: false };
  if (password !== undefined) validatePassword(password);
  const chosen = password ?? generatePassword();
  const hash = await hashPassword(chosen);
  // Insere só se outro processo não criou o admin enquanto o hash era gerado.
  const { changes } = database
    .prepare('INSERT INTO admin (id, password_hash, updated_at) VALUES (1, ?, ?) ON CONFLICT (id) DO NOTHING')
    .run(hash, Date.now());
  if (changes === 0) return { created: false };
  return password === undefined ? { created: true, generatedPassword: chosen } : { created: true };
}

export async function verifyAdminPassword(database: DatabaseSync, password: string) {
  const stored = getAdminPasswordHash(database);
  if (!stored) return false;
  return verifyPassword(password, stored);
}

/**
 * Confere a senha e abre uma sessão. A sessão só é criada se a senha conferida
 * ainda for a vigente: uma recuperação concluída durante o scrypt invalida o login.
 */
export async function loginAdmin(
  database: DatabaseSync,
  password: string,
  now = Date.now()
): Promise<Session | undefined> {
  const stored = getAdminPasswordHash(database);
  if (!stored || !(await verifyPassword(password, stored))) return undefined;

  database.exec('BEGIN IMMEDIATE');
  try {
    if (getAdminPasswordHash(database) !== stored) {
      database.exec('ROLLBACK');
      return undefined;
    }
    const session = createSession(database, now);
    database.exec('COMMIT');
    return session;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('base64url');
}

export interface Session {
  token: string;
  expiresAt: number;
}

/** Abre uma sessão de admin. Só o hash do token fica no banco. */
export function createSession(database: DatabaseSync, now = Date.now()): Session {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = now + SESSION_TTL_MS;
  database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  database
    .prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)')
    .run(hashToken(token), now, expiresAt);
  return { token, expiresAt };
}

/** Indica se o token pertence a uma sessão válida. */
export function isValidSession(database: DatabaseSync, token: string, now = Date.now()) {
  const row = database
    .prepare('SELECT expires_at FROM sessions WHERE token_hash = ?')
    .get(hashToken(token)) as { expires_at: number } | undefined;
  if (!row) return false;
  if (row.expires_at <= now) {
    deleteSession(database, token);
    return false;
  }
  return true;
}

export function deleteSession(database: DatabaseSync, token: string) {
  database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}
