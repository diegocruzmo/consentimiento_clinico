import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { clientContext, getDoctor, sameOrigin } from '@/lib/security';
import { templateSchema } from '@/lib/validation';
import * as audit from '@/lib/audit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const doctor = await getDoctor();
  if (!doctor) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  if (doctor.role === 'auditor') return NextResponse.json({ error: 'Tu rol es de solo lectura' }, { status: 403 });
  if (!(await sameOrigin(request))) return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 });

  let raw: unknown;
  try { raw = await request.json(); } catch { return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 }); }
  const data = templateSchema.safeParse(raw);
  if (!data.success) return NextResponse.json({ error: 'Revisa el título, el procedimiento y el texto (mínimo 40 caracteres).' }, { status: 400 });

  const result = await db.query<{ id: string }>(
    'INSERT INTO templates(title, procedure_type, body, created_by) VALUES($1,$2,$3,$4) RETURNING id',
    [data.data.title, data.data.procedureType, data.data.body, doctor.id]
  );
  const { ip, userAgent } = await clientContext();
  await audit.record({ actorType: 'doctor', actorId: doctor.id, actorLabel: doctor.full_name, action: 'template.created', ip, userAgent, detail: { templateId: result.rows[0].id, title: data.data.title } });
  return NextResponse.json({ id: result.rows[0].id }, { status: 201 });
}
