import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { Writable } from 'node:stream';
import pg from 'pg';
import { hashPassword } from '../src/lib/crypto.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required. Load .env.local first.');
if (!stdin.isTTY) throw new Error('Ejecuta este comando en una terminal interactiva.');

async function secret(prompt) {
  // Readline handles editing, but never echoes the password to the terminal.
  const muted = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const rl = createInterface({ input: stdin, output: muted, terminal: true });
  stdout.write(prompt);
  try { return await rl.question(''); }
  finally { rl.close(); muted.end(); stdout.write('\n'); }
}

const rl = createInterface({ input: stdin, output: stdout });
let username;
try { username = (await rl.question('Usuario al que cambiar la contraseña: ')).trim().toLowerCase(); }
finally { rl.close(); }
if (!/^[a-z0-9._-]{3,50}$/.test(username)) throw new Error('Usuario inválido');

const password = await secret('Nueva contraseña (mínimo 12 caracteres): ');
const repeat = await secret('Repite la nueva contraseña: ');
if (password.length < 12 || password.length > 1024) throw new Error('La contraseña debe tener entre 12 y 1024 caracteres');
if (password !== repeat) throw new Error('Las contraseñas no coinciden');
const passwordHash = hashPassword(password);

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
await client.connect();
try {
  await client.query('BEGIN');
  const result = await client.query(
    'UPDATE doctors SET password_hash=$2 WHERE username=$1 RETURNING id',
    [username, passwordHash]
  );
  if (!result.rowCount) throw new Error('El usuario no existe; no se realizó ningún cambio');
  await client.query('UPDATE sessions SET revoked_at=now() WHERE doctor_id=$1 AND revoked_at IS NULL', [result.rows[0].id]);
  await client.query('COMMIT');
  console.log(`Contraseña actualizada y sesiones cerradas: ${username}`);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally { await client.end(); }
