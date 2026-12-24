import { NextResponse } from 'next/server';
import { clientContext, sha256Hex } from '@/lib/security';
import { fileStore } from '@/lib/storage';
import { fileHeaders, loadForDoctor } from '@/lib/consent-access';
import * as audit from '@/lib/audit';

export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await loadForDoctor(id);
  if (!access.ok) return access.response;
  const { doctor, consent } = access;
  if (!consent.pdf_path) return NextResponse.json({ error: 'Documento no encontrado' }, { status: 404 });

  const { ip, userAgent } = await clientContext();
  try {
    const bytes = await fileStore.get(consent.pdf_path);
    // Se compara el resumen guardado al firmar con el del archivo recuperado.
    const actual = sha256Hex(bytes);
    const intact = !consent.pdf_sha256 || consent.pdf_sha256 === actual;
    await audit.record({
      actorType: 'doctor', actorId: doctor.id, actorLabel: doctor.full_name,
      action: intact ? 'consent.pdf_downloaded' : 'consent.pdf_integrity_mismatch',
      consentId: id, ip, userAgent, detail: { expected: consent.pdf_sha256, actual },
    });
    if (!intact) {
      console.error('PDF integrity mismatch', { consentId: id, expected: consent.pdf_sha256, actual });
      return NextResponse.json({ error: 'El archivo almacenado no coincide con el registrado al firmar. Avisa al responsable del sistema.' }, { status: 409 });
    }
    return new Response(Buffer.from(bytes), fileHeaders('application/pdf', `consentimiento-${id}.pdf`));
  } catch {
    return NextResponse.json({ error: 'No se pudo recuperar el documento' }, { status: 502 });
  }
}
