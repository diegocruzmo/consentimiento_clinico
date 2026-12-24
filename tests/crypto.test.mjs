import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createToken, TOKEN_PATTERN, tokenHash, legacyTokenHash, tokenHashes,
  hashPassword, verifyPassword, needsRehash, deriveKey, requireSecret, sha256Hex,
} from '../src/lib/crypto.ts';

const SECRET = 'a'.repeat(48);

test('requireSecret rechaza secretos cortos o ausentes', () => {
  assert.throws(() => requireSecret(undefined));
  assert.throws(() => requireSecret('corto'));
  assert.equal(requireSecret(SECRET), SECRET);
});

test('cada propósito recibe una clave distinta', () => {
  const session = Buffer.from(deriveKey('session', SECRET)).toString('hex');
  const copy = Buffer.from(deriveKey('patient-copy', SECRET)).toString('hex');
  const lookup = Buffer.from(deriveKey('link-lookup', SECRET)).toString('hex');
  assert.equal(new Set([session, copy, lookup]).size, 3);
  assert.equal(session.length, 64);
});

test('los tokens tienen 256 bits y el formato esperado', () => {
  const tokens = new Set(Array.from({ length: 200 }, createToken));
  assert.equal(tokens.size, 200);
  for (const token of tokens) assert.ok(TOKEN_PATTERN.test(token));
});

test('el hash del enlace depende del secreto y no coincide con sha256 simple', () => {
  const token = createToken();
  assert.notEqual(tokenHash(token, SECRET), legacyTokenHash(token));
  assert.notEqual(tokenHash(token, SECRET), tokenHash(token, 'b'.repeat(48)));
  assert.equal(tokenHash(token, SECRET), tokenHash(token, SECRET));
});

test('se siguen aceptando los enlaces con el esquema anterior', () => {
  const token = createToken();
  assert.deepEqual(tokenHashes(token, SECRET), [tokenHash(token, SECRET), legacyTokenHash(token)]);
});

test('verifyPassword acepta la contraseña correcta y rechaza el resto', () => {
  const stored = hashPassword('una-contrasena-larga-123');
  assert.equal(verifyPassword('una-contrasena-larga-123', stored), true);
  assert.equal(verifyPassword('una-contrasena-larga-124', stored), false);
  assert.equal(verifyPassword('', stored), false);
  assert.equal(verifyPassword('x'.repeat(2000), stored), false);
});

test('verifyPassword sigue validando el formato de 001_init (scrypt:salt:hash)', async () => {
  const { scryptSync } = await import('node:crypto');
  const salt = 'ab'.repeat(16);
  const legacy = `scrypt:${salt}:${scryptSync('clave-heredada-123', salt, 64).toString('hex')}`;
  assert.equal(verifyPassword('clave-heredada-123', legacy), true);
  assert.equal(verifyPassword('otra', legacy), false);
  assert.equal(needsRehash(legacy), true);
  assert.equal(needsRehash(hashPassword('clave-heredada-123')), false);
});

test('verifyPassword no lanza ante datos corruptos', () => {
  for (const bad of ['', 'x', 'scrypt$a$b$c$d$e', 'scrypt:solo', 'bcrypt$1$2$3$4$5', 'scrypt$0$0$0$aa$bb'])
    assert.equal(verifyPassword('algo', bad), false);
});

test('sha256Hex es estable', () => {
  assert.equal(sha256Hex(new Uint8Array([1, 2, 3])), sha256Hex(new Uint8Array([1, 2, 3])));
  assert.notEqual(sha256Hex(new Uint8Array([1, 2, 3])), sha256Hex(new Uint8Array([1, 2, 4])));
});
