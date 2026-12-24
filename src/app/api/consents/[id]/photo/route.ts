import { NextResponse } from 'next/server';
import { clientContext } from '@/lib/security';
import { fileStore } from '@/lib/storage';
import { fileHeaders, loadForDoctor } from '@/lib/consent-access';
import * as audit from '@/lib/audit';

export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await loadForDoctor(id);
  if (!access.ok) return access.response;
  const { doctor, consent } = access;
  if (!consent.photo_path) return NextResponse.json({ error: 'Fotografía no encontrada' }, { status: 404 });

  const png = consent.photo_path.endsWith('.png');
  const { ip, userAgent } = await clientContext();
  try {
    const bytes = await fileStore.get(consent.photo_path);
    await audit.record({ actorType: 'doctor', actorId: doctor.id, actorLabel: doctor.full_name, action: 'consent.photo_downloaded', consentId: id, ip, userAgent });
    return new Response(Buffer.from(bytes), fileHeaders(png ? 'image/png' : 'image/jpeg', `foto-${id}.${png ? 'png' : 'jpg'}`));
  } catch {
    return NextResponse.json({ error: 'No se pudo recuperar la fotografía' }, { status: 502 });
  }
}
