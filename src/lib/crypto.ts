import { createHash, hkdfSync, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

/**
 * Módulo sin dependencias de Next, para poder probarlo con `npm test`.
 * Cada uso criptográfico recibe una clave derivada distinta del mismo AUTH_SECRET,
 * en vez de reutilizar una sola clave para firmar sesiones y para cifrar.
 */

export type KeyPurpose = 'session' | 'patient-copy' | 'link-lookup';

export function requireSecret(value = process.env.AUTH_SECRET) {
  if (!value || value.length < 32) throw new Error('AUTH_SECRET must contain at least 32 characters');
  return value;
}

const keys = new Map<string, Uint8Array>();

export function deriveKey(purpose: KeyPurpose, secret = requireSecret()): Uint8Array {
  // La caché se indexa por el secreto en sí (resumido), no por su longitud:
  // dos secretos distintos del mismo largo devolvían la misma clave.
  const id = `${purpose}:${createHash('sha256').update(secret, 'utf8').digest('base64url')}`;
  const cached = keys.get(id);
  if (cached) return cached;
  const key = new Uint8Array(hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.alloc(0), `clara:${purpose}:v1`, 32));
  keys.set(id, key);
  return key;
}

/** Identificador aleatorio de 256 bits en base64url (43 caracteres). */
export const createToken = () => randomBytes(32).toString('base64url');
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Hash del enlace con clave (pepper). Sin AUTH_SECRET, un volcado de la tabla
 * no permite verificar enlaces por fuerza bruta ni reconstruirlos.
 */
export function tokenHash(token: string, secret = requireSecret()) {
  return createHash('sha256').update(Buffer.from(deriveKey('link-lookup', secret))).update(':').update(token, 'utf8').digest('hex');
}

/** Esquema de 001_init.sql. Se sigue aceptando para no invalidar enlaces ya entregados. */
export const legacyTokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

/** Valores a buscar en `consents.token_hash`: el actual y el heredado. */
export const tokenHashes = (token: string, secret = requireSecret()) => [tokenHash(token, secret), legacyTokenHash(token)];

export const sha256Hex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

// --- Contraseñas -------------------------------------------------------------
// Formato actual: scrypt$N$r$p$salt$hash     Formato de 001_init: scrypt:salt:hash
const SCRYPT = { N: 32768, r: 8, p: 1, keylen: 64, maxmem: 96 * 1024 * 1024 };

export function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  const digest = scryptSync(password, salt, SCRYPT.keylen, SCRYPT).toString('hex');
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${digest}`;
}

export function verifyPassword(password: string, stored: string) {
  if (typeof stored !== 'string' || password.length > 1024) return false;
  let salt: string, expected: string;
  let cost = { N: 16384, r: 8, p: 1 };
  if (stored.includes('$')) {
    const [scheme, n, r, p, storedSalt, hash] = stored.split('$');
    if (scheme !== 'scrypt' || !storedSalt || !hash) return false;
    cost = { N: Number(n), r: Number(r), p: Number(p) };
    if (![cost.N, cost.r, cost.p].every((value) => Number.isInteger(value) && value > 0)) return false;
    salt = storedSalt;
    expected = hash;
  } else {
    const [scheme, storedSalt, hash] = stored.split(':');
    if (scheme !== 'scrypt' || !storedSalt || !hash) return false;
    salt = storedSalt;
    expected = hash;
  }
  const expectedBytes = Buffer.from(expected, 'hex');
  if (expectedBytes.length !== SCRYPT.keylen) return false;
  try {
    return timingSafeEqual(expectedBytes, scryptSync(password, salt, SCRYPT.keylen, { ...cost, maxmem: SCRYPT.maxmem }));
  } catch {
    return false;
  }
}

/** Un hash con parámetros antiguos conviene regenerarlo en el siguiente inicio de sesión. */
export const needsRehash = (stored: string) => !stored.startsWith(`scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$`);

/**
 * Trabajo equivalente a una verificación real, para que un usuario inexistente
 * no se distinga de uno existente por el tiempo de respuesta.
 */
let dummy: string | undefined;
export function dummyVerify() {
  dummy ??= hashPassword('clara-dummy-password-do-not-use');
  return verifyPassword('clara-dummy-password-mismatch', dummy);
}
