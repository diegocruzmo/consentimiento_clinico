import { db } from './db';

/**
 * Ventana fija en base de datos. Se aplica por IP y por identificador,
 * para que ni el rociado de contraseñas entre usuarios ni el bloqueo
 * intencionado de un médico concreto pasen desapercibidos.
 */
export async function consume(bucket: string, limit: number, windowSeconds: number) {
  const result = await db.query<{ hits: number }>(
    `INSERT INTO rate_limits(bucket, hits, window_start) VALUES($1, 1, now())
     ON CONFLICT(bucket) DO UPDATE SET
       hits = CASE WHEN rate_limits.window_start < now() - make_interval(secs => $2) THEN 1 ELSE rate_limits.hits + 1 END,
       window_start = CASE WHEN rate_limits.window_start < now() - make_interval(secs => $2) THEN now() ELSE rate_limits.window_start END
     RETURNING hits`,
    [bucket, windowSeconds]
  );
  const hits = result.rows[0]?.hits ?? 1;
  return { allowed: hits <= limit, hits };
}

/** Se llama tras un inicio de sesión correcto para no penalizar a quien sí acierta. */
export async function reset(bucket: string) {
  await db.query('DELETE FROM rate_limits WHERE bucket=$1', [bucket]);
}

/** Aplica varios cubos y devuelve false si alguno se excede (los evalúa todos). */
export async function consumeAll(entries: { bucket: string; limit: number; windowSeconds: number }[]) {
  const results = await Promise.all(entries.map((e) => consume(e.bucket, e.limit, e.windowSeconds)));
  return results.every((r) => r.allowed);
}
