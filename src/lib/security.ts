import { SignJWT, jwtVerify } from 'jose';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { db, type Consent, type Doctor, type Role } from './db';
import { deriveKey } from './crypto';

export { createToken, TOKEN_PATTERN, tokenHash, tokenHashes, sha256Hex, verifyPassword, hashPassword, needsRehash, dummyVerify } from './crypto';

const SESSION_HOURS = Number(process.env.SESSION_HOURS ?? 8);
const isProd = () => process.env.NODE_ENV === 'production';
/** El prefijo __Host- obliga a secure, path=/ y sin dominio; el navegador lo verifica. */
const cookieName = () => (isProd() ? '__Host-clara_session' : 'clara_session');

// --- Contexto de la petición -------------------------------------------------

/**
 * IP del cliente. Solo es confiable si la aplicación está detrás de un proxy
 * que sobrescriba X-Forwarded-For (ver README). Se usa para limitar intentos
 * y como evidencia del envío, no como control de acceso.
 */
export async function clientContext() {
  const h = await headers();
  const forwarded = h.get('x-forwarded-for')?.split(',')[0]?.trim();
  return { ip: forwarded || h.get('x-real-ip') || null, userAgent: h.get('user-agent') };
}

/**
 * Protección CSRF. Si APP_URL está configurada se compara contra ella, que no
 * depende de cabeceras que el cliente pueda proponer.
 */
export async function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  let candidate: URL;
  try {
    candidate = new URL(origin);
  } catch {
    return false;
  }
  if (process.env.APP_URL) {
    try {
      const expected = new URL(process.env.APP_URL);
      return candidate.host === expected.host && candidate.protocol === expected.protocol;
    } catch {
      return false;
    }
  }
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const protocol = h.get('x-forwarded-proto') ?? (isProd() ? 'https' : 'http');
  return candidate.host === host && candidate.protocol === `${protocol}:`;
}

// --- Sesiones ----------------------------------------------------------------

/** Crea una fila de sesión revocable y la cookie que la referencia. */
export async function createSession(doctorId: string) {
  const { ip, userAgent } = await clientContext();
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 3600_000);
  const row = await db.query<{ id: string }>(
    'INSERT INTO sessions(doctor_id, expires_at, ip, user_agent) VALUES($1,$2,$3,$4) RETURNING id',
    [doctorId, expiresAt, ip, userAgent?.slice(0, 400) ?? null]
  );
  const sessionId = row.rows[0].id;
  const jwt = await new SignJWT({ sid: sessionId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(doctorId)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(deriveKey('session'));
  (await cookies()).set(cookieName(), jwt, {
    httpOnly: true,
    secure: isProd(),
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_HOURS * 3600,
  });
  return sessionId;
}

export async function currentSessionId() {
  const value = (await cookies()).get(cookieName())?.value;
  if (!value) return null;
  try {
    const { payload } = await jwtVerify(value, deriveKey('session'), { algorithms: ['HS256'] });
    return typeof payload.sid === 'string' ? payload.sid : null;
  } catch {
    return null;
  }
}

/** Revoca la sesión en base de datos: el JWT deja de servir aunque no haya expirado. */
export async function destroySession() {
  const sid = await currentSessionId();
  if (sid) await db.query('UPDATE sessions SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL', [sid]);
  (await cookies()).delete(cookieName());
  return sid;
}

export async function getDoctor(): Promise<(Doctor & { sessionId: string }) | null> {
  const sid = await currentSessionId();
  if (!sid) return null;
  const result = await db.query<Doctor & { sessionId: string }>(
    `SELECT d.id, d.full_name, d.username, d.role, s.id AS "sessionId"
       FROM sessions s JOIN doctors d ON d.id = s.doctor_id
      WHERE s.id=$1 AND s.revoked_at IS NULL AND s.expires_at > now() AND d.active = true`,
    [sid]
  );
  return result.rows[0] ?? null;
}

export async function requireDoctor(roles?: Role[]) {
  const doctor = await getDoctor();
  if (!doctor) redirect('/login');
  if (roles && !roles.includes(doctor.role)) redirect('/dashboard');
  return doctor;
}

// --- Autorización sobre un consentimiento ------------------------------------

/** Ve el registro su médico tratante; admin_clinica y auditor acceden a toda la clínica. */
export const canRead = (doctor: Doctor, consent: Pick<Consent, 'doctor_id'>) =>
  doctor.id === consent.doctor_id || doctor.role === 'admin_clinica' || doctor.role === 'auditor';

/** Escribir (rotar enlace, revocar) queda en el tratante y en la administración. */
export const canWrite = (doctor: Doctor, consent: Pick<Consent, 'doctor_id'>) =>
  doctor.id === consent.doctor_id || doctor.role === 'admin_clinica';

/** Cláusula SQL de alcance: los auditores y administradores ven todo, el médico lo suyo. */
export const scopeClause = (doctor: Doctor, param: number) =>
  doctor.role === 'medico' ? ` AND doctor_id = $${param}` : '';
export const scopeParams = (doctor: Doctor) => (doctor.role === 'medico' ? [doctor.id] : []);

// --- Copia del paciente ------------------------------------------------------

const COPY_MINUTES = Number(process.env.PATIENT_COPY_MINUTES ?? 30);

/** Token corto y de un solo propósito para que el titular descargue lo que firmó. */
export async function createCopyToken(consentId: string) {
  return new SignJWT({ scope: 'patient-copy' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(consentId)
    .setIssuedAt()
    .setExpirationTime(`${COPY_MINUTES}m`)
    .sign(deriveKey('patient-copy'));
}

export async function readCopyToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, deriveKey('patient-copy'), { algorithms: ['HS256'] });
    return payload.scope === 'patient-copy' && typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

export const copyMinutes = COPY_MINUTES;
