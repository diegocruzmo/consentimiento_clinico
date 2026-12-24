import pg from 'pg';

/** Tarea periódica (cron diario): purga sesiones vencidas y ventanas de intentos. */
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const sessions = await client.query("DELETE FROM sessions WHERE expires_at < now() - interval '30 days'");
  const limits = await client.query("DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'");
  console.log(`Sesiones eliminadas: ${sessions.rowCount}. Ventanas de intentos eliminadas: ${limits.rowCount}.`);
  console.log('audit_log y consents no se tocan: su conservación está sujeta al plazo legal.');
} finally {
  await client.end();
}
