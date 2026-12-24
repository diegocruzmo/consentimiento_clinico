import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import pg from 'pg';
import { hashPassword } from '../src/lib/crypto.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

const ROLES = ['medico', 'admin_clinica', 'auditor'];

/** Lee una contraseña sin mostrarla en pantalla. */
async function secret(prompt) {
  const rl = createInterface({ input: stdin, output: stdout, terminal: true });
  const hide = (char) => { if (char !== '\r' && char !== '\n') stdout.write('\u001b[2K\u001b[200D' + prompt + '*'.repeat(rl.line.length)); };
  stdin.on('data', hide);
  try {
    return await rl.question(prompt);
  } finally {
    stdin.off('data', hide);
    rl.close();
    stdout.write('\n');
  }
}

const rl = createInterface({ input: stdin, output: stdout });
let username, fullName, role;
try {
  username = (await rl.question('Usuario: ')).trim().toLowerCase();
  fullName = (await rl.question('Nombre completo: ')).trim();
  role = (await rl.question(`Rol (${ROLES.join(' / ')}) [medico]: `)).trim() || 'medico';
} finally {
  rl.close();
}
const password = await secret('Contraseña (mínimo 12 caracteres): ');
const repeat = await secret('Repite la contraseña: ');

if (!/^[a-z0-9._-]{3,50}$/.test(username)) throw new Error('El usuario debe tener entre 3 y 50 caracteres [a-z0-9._-]');
if (fullName.length < 3) throw new Error('El nombre completo es obligatorio');
if (!ROLES.includes(role)) throw new Error(`Rol inválido. Usa uno de: ${ROLES.join(', ')}`);
if (password.length < 12) throw new Error('La contraseña debe tener al menos 12 caracteres');
if (password !== repeat) throw new Error('Las contraseñas no coinciden');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query('INSERT INTO doctors(username, full_name, password_hash, role) VALUES($1,$2,$3,$4)', [
    username, fullName, hashPassword(password), role,
  ]);
  console.log(`Usuario creado: ${username} (${role})`);
} finally {
  await client.end();
}
