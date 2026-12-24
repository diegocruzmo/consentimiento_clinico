import { NextResponse } from 'next/server';
import { clientContext, destroySession, getDoctor, sameOrigin } from '@/lib/security';
import * as audit from '@/lib/audit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!(await sameOrigin(request))) return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 });
  const doctor = await getDoctor();
  const { ip, userAgent } = await clientContext();
  const sessionId = await destroySession();
  if (doctor) await audit.record({ actorType: 'doctor', actorId: doctor.id, actorLabel: doctor.full_name, action: 'auth.logout', ip, userAgent, detail: { sessionId } });
  return NextResponse.json({ ok: true });
}
