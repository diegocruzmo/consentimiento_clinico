import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { clientContext, createToken, getDoctor, sameOrigin, tokenHash } from '@/lib/security';
import { newConsentSchema } from '@/lib/validation';
import * as audit from '@/lib/audit';
import { appOrigin } from '@/lib/links';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const doctor = await getDoctor();
  if (!doctor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (doctor.role === 'auditor') return NextResponse.json({ error: 'Tu rol es de solo lectura' }, { status: 403 });
  if (!(await sameOrigin(request))) return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 });

  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 }); }
  const data = newConsentSchema.safeParse(raw);
  if (!data.success) return NextResponse.json({ error: 'Revisa la plantilla o el texto, el procedimiento y la vigencia.' }, { status: 400 });

  let t: { id: string | null; title: string; procedure_type: string; body: string };
  if (data.data.mode === 'template') {
    const template = await db.query<{ id: string; title: string; procedure_type: string; body: string }>(
      'SELECT id, title, procedure_type, body FROM templates WHERE id=$1', [data.data.templateId]);
    if (!template.rows[0]) return NextResponse.json({ error: 'Plantilla no encontrada' }, { status: 404 });
    t = template.rows[0];
  } else {
    t = { id: null, title: data.data.title, procedure_type: data.data.procedureType, body: data.data.body };
  }

  const token = createToken();
  const expiry = new Date(Date.now() + data.data.daysValid * 86400000);
  const result = await db.query<{ id: string }>(
    `INSERT INTO consents(doctor_id, template_id, title, procedure_type, body_snapshot, token_hash, expires_at)
     VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [doctor.id, t.id, t.title, t.procedure_type, t.body, tokenHash(token), expiry]
  );
  const id = result.rows[0].id;
  const { ip, userAgent } = await clientContext();
  await audit.record({
    actorType: 'doctor', actorId: doctor.id, actorLabel: doctor.full_name, action: 'consent.created',
    consentId: id, ip, userAgent, detail: { mode: data.data.mode, daysValid: data.data.daysValid, templateId: t.id },
  });

  // El enlace se muestra una sola vez: no se guarda en la base de datos.
  return NextResponse.json({ id, link: `${appOrigin(request)}/c/${token}` }, { status: 201 });
}
