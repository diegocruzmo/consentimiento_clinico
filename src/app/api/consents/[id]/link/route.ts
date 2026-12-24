import { NextResponse } from 'next/server';
import { db, type Consent } from '@/lib/db';
import { canWrite, clientContext, createToken, getDoctor, sameOrigin, tokenHash } from '@/lib/security';
import { appOrigin } from '@/lib/links';
import * as audit from '@/lib/audit';

export const runtime = 'nodejs';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Genera un enlace nuevo e invalida el anterior. Sustituye al antiguo
 * "guardar el enlace cifrado": la base de datos ya no contiene enlaces vivos.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const doctor = await getDoctor();
  if (!doctor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!(await sameOrigin(request))) return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: 'Registro no encontrado' }, { status: 404 });

  const found = await db.query<Consent>('SELECT id, doctor_id, status, expires_at FROM consents WHERE id=$1', [id]);
  const consent = found.rows[0];
  if (!consent) return NextResponse.json({ error: 'Registro no encontrado' }, { status: 404 });
  if (!canWrite(doctor, consent)) return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  if (consent.status !== 'PENDING') return NextResponse.json({ error: 'Este consentimiento ya fue enviado.' }, { status: 409 });

  const token = createToken();
  const extend = new Date(Math.max(Date.now() + 86400000, new Date(consent.expires_at).getTime()));
  const updated = await db.query(
    "UPDATE consents SET token_hash=$2, token_rotated_at=now(), expires_at=$3 WHERE id=$1 AND status='PENDING'",
    [id, tokenHash(token), extend]
  );
  if (!updated.rowCount) return NextResponse.json({ error: 'Este consentimiento ya fue enviado.' }, { status: 409 });

  const { ip, userAgent } = await clientContext();
  await audit.record({ actorType: 'doctor', actorId: doctor.id, actorLabel: doctor.full_name, action: 'consent.link_rotated', consentId: id, ip, userAgent });
  return NextResponse.json({ link: `${appOrigin(request)}/c/${token}`, expiresAt: extend });
}
