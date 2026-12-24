import { NextResponse } from 'next/server';
import { db, type Consent, type Doctor } from '@/lib/db';
import { canRead, getDoctor } from '@/lib/security';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Carga un consentimiento verificando que el médico de la sesión pueda verlo.
 * Devuelve 404 y no 403 cuando no tiene acceso, para no confirmar que el
 * registro existe a quien no debería saberlo.
 */
export async function loadForDoctor(id: string): Promise<
  { ok: true; doctor: Doctor & { sessionId: string }; consent: Consent } | { ok: false; response: Response }
> {
  const doctor = await getDoctor();
  if (!doctor) return { ok: false, response: NextResponse.json({ error: 'No autorizado' }, { status: 401 }) };
  if (!UUID.test(id)) return { ok: false, response: NextResponse.json({ error: 'Registro no encontrado' }, { status: 404 }) };
  const result = await db.query<Consent>('SELECT * FROM consents WHERE id=$1', [id]);
  const consent = result.rows[0];
  if (!consent || !canRead(doctor, consent))
    return { ok: false, response: NextResponse.json({ error: 'Registro no encontrado' }, { status: 404 }) };
  return { ok: true, doctor, consent };
}

export const fileHeaders = (contentType: string, filename: string): ResponseInit => ({
  headers: {
    'Content-Type': contentType,
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  },
});
