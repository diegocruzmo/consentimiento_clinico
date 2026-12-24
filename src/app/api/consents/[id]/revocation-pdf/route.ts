import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { clientContext } from '@/lib/security';
import { makeRevocationPdf } from '@/lib/pdf';
import { fileHeaders, loadForDoctor } from '@/lib/consent-access';
import * as audit from '@/lib/audit';

export const runtime = 'nodejs';

/** Constancia de revocatoria, generada a demanda a partir de lo registrado. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await loadForDoctor(id);
  if (!access.ok) return access.response;
  const { doctor, consent } = access;
  if (consent.status !== 'REVOKED' || !consent.revoked_at || !consent.submitted_at)
    return NextResponse.json({ error: 'Este consentimiento no está revocado' }, { status: 404 });

  const author = consent.revoked_by
    ? (await db.query<{ full_name: string }>('SELECT full_name FROM doctors WHERE id=$1', [consent.revoked_by])).rows[0]?.full_name
    : undefined;

  const pdf = await makeRevocationPdf({
    id: consent.id, title: consent.title, procedureType: consent.procedure_type,
    patientName: consent.patient_name ?? '—', patientDocument: consent.patient_document ?? '—',
    submittedAt: new Date(consent.submitted_at), revokedAt: new Date(consent.revoked_at),
    revokedBy: author ?? 'Registro no disponible', reason: consent.revoked_reason ?? '—',
    originalSha256: consent.pdf_sha256,
  });
  const { ip, userAgent } = await clientContext();
  await audit.record({ actorType: 'doctor', actorId: doctor.id, actorLabel: doctor.full_name, action: 'consent.revocation_downloaded', consentId: id, ip, userAgent });
  return new Response(Buffer.from(pdf), fileHeaders('application/pdf', `revocatoria-${id}.pdf`));
}
