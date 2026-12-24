import { NextResponse } from 'next/server';
import { db, type Consent } from '@/lib/db';
import { canWrite, clientContext, getDoctor, sameOrigin } from '@/lib/security';
import { revokeSchema } from '@/lib/validation';
import * as audit from '@/lib/audit';

export const runtime = 'nodejs';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Registra la revocatoria del consentimiento. No borra nada: el documento
 * original se conserva porque hace parte de la historia clínica.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const doctor = await getDoctor();
  if (!doctor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (!(await sameOrigin(request))) return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 });
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: 'Registro no encontrado' }, { status: 404 });

  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 }); }
  const parsed = revokeSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: 'Describe el motivo de la revocatoria (mínimo 10 caracteres).' }, { status: 400 });

  const found = await db.query<Consent>('SELECT id, doctor_id, status FROM consents WHERE id=$1', [id]);
  const consent = found.rows[0];
  if (!consent) return NextResponse.json({ error: 'Registro no encontrado' }, { status: 404 });
  if (!canWrite(doctor, consent)) return NextResponse.json({ error: 'No autorizado' }, { status: 403 });

  const updated = await db.query(
    "UPDATE consents SET status='REVOKED', revoked_at=now(), revoked_by=$2, revoked_reason=$3 WHERE id=$1 AND status='SUBMITTED'",
    [id, doctor.id, parsed.data.reason]
  );
  if (!updated.rowCount) return NextResponse.json({ error: 'Solo se puede revocar un consentimiento ya enviado.' }, { status: 409 });

  const { ip, userAgent } = await clientContext();
  await audit.record({ actorType: 'doctor', actorId: doctor.id, actorLabel: doctor.full_name, action: 'consent.revoked', consentId: id, ip, userAgent, detail: { reason: parsed.data.reason } });
  return NextResponse.json({ ok: true });
}
