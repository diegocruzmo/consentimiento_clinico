import { NextResponse } from 'next/server';
import { db, type Consent } from '@/lib/db';
import { clientContext, readCopyToken } from '@/lib/security';
import { fileStore } from '@/lib/storage';
import { consumeAll } from '@/lib/rate-limit';
import * as audit from '@/lib/audit';

export const runtime = 'nodejs';

/** Copia para el titular, con un token de vida corta emitido al enviar el formulario. */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { ip, userAgent } = await clientContext();
  if (!(await consumeAll([{ bucket: `copy:ip:${ip ?? 'desconocida'}`, limit: 30, windowSeconds: 3600 }])))
    return NextResponse.json({ error: 'Demasiadas descargas. Espera unos minutos.' }, { status: 429 });

  const consentId = await readCopyToken(token);
  if (!consentId) return NextResponse.json({ error: 'Enlace de descarga vencido o inválido' }, { status: 404 });

  const result = await db.query<Consent>('SELECT id, pdf_path FROM consents WHERE id=$1 AND status IN ($2,$3)', [consentId, 'SUBMITTED', 'REVOKED']);
  const path = result.rows[0]?.pdf_path;
  if (!path) return NextResponse.json({ error: 'Documento no encontrado' }, { status: 404 });

  try {
    const bytes = await fileStore.get(path);
    await audit.record({ actorType: 'patient', action: 'consent.copy_downloaded', consentId, ip, userAgent });
    return new Response(Buffer.from(bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="consentimiento-${consentId}.pdf"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      },
    });
  } catch {
    return NextResponse.json({ error: 'No se pudo recuperar el documento' }, { status: 502 });
  }
}
