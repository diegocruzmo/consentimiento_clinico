import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { clientContext, createSession, dummyVerify, hashPassword, needsRehash, sameOrigin, verifyPassword } from '@/lib/security';
import { consume, reset } from '@/lib/rate-limit';
import * as audit from '@/lib/audit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!(await sameOrigin(request))) return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 });
  let body: { username?: string; password?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Solicitud inválida' }, { status: 400 }); }

  const username = (body.username ?? '').trim().toLowerCase();
  const password = body.password ?? '';
  const { ip, userAgent } = await clientContext();

  // Dos cubos: por IP (frena el rociado entre usuarios) y por usuario (frena la
  // fuerza bruta sobre una cuenta). El de usuario es corto para que nadie pueda
  // dejar bloqueado a un médico durante horas de forma deliberada.
  const perIp = await consume(`login:ip:${ip ?? 'desconocida'}`, 25, 15 * 60);
  const perUser = await consume(`login:user:${username || 'vacio'}`, 8, 10 * 60);
  if (!perIp.allowed || !perUser.allowed) {
    await audit.record({ actorType: 'system', action: 'auth.rate_limited', ip, userAgent, detail: { username } });
    return NextResponse.json({ error: 'Demasiados intentos. Prueba de nuevo en unos minutos.' }, { status: 429 });
  }

  const valid = /^[a-z0-9._-]{3,50}$/.test(username) && password.length <= 1024;
  const result = valid
    ? await db.query<{ id: string; password_hash: string; full_name: string }>(
        'SELECT id, password_hash, full_name FROM doctors WHERE username=$1 AND active=true', [username])
    : { rows: [] as { id: string; password_hash: string; full_name: string }[] };
  const doctor = result.rows[0];

  // Sin usuario se ejecuta igual un scrypt, para que el tiempo de respuesta no
  // revele qué nombres de usuario existen.
  const ok = doctor ? verifyPassword(password, doctor.password_hash) : (dummyVerify(), false);
  if (!ok) {
    await audit.record({ actorType: 'system', action: 'auth.failed', ip, userAgent, detail: { username } });
    return NextResponse.json({ error: 'Credenciales inválidas' }, { status: 401 });
  }

  if (needsRehash(doctor.password_hash)) {
    try { await db.query('UPDATE doctors SET password_hash=$2 WHERE id=$1', [doctor.id, hashPassword(password)]); }
    catch (error) { console.error('password rehash failed', error); }
  }

  await reset(`login:user:${username}`);
  const sessionId = await createSession(doctor.id);
  await audit.record({ actorType: 'doctor', actorId: doctor.id, actorLabel: doctor.full_name, action: 'auth.login', ip, userAgent, detail: { sessionId } });
  return NextResponse.json({ ok: true });
}
