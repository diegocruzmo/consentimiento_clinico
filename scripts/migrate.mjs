import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import pg from 'pg';

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL (or DATABASE_URL_UNPOOLED) is required. Load .env.local first.');

const dir = fileURLToPath(new URL('../db/', import.meta.url));
const files = readdirSync(dir).filter((name) => name.endsWith('.sql')).sort();
if (!files.length) throw new Error('No migrations found in db/');

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('CREATE TABLE IF NOT EXISTS app_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const applied = new Set((await client.query('SELECT name FROM app_migrations')).rows.map((row) => row.name));
  let count = 0;
  for (const name of files) {
    if (applied.has(name)) continue;
    await client.query('BEGIN');
    try {
      await client.query(readFileSync(join(dir, name), 'utf8'));
      await client.query('INSERT INTO app_migrations(name) VALUES($1)', [name]);
      await client.query('COMMIT');
      console.log('Migration applied:', name);
      count += 1;
    } catch (error) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${name} failed: ${error.message}`, { cause: error });
    }
  }
  if (!count) console.log('Database is up to date');
} finally {
  await client.end();
}
