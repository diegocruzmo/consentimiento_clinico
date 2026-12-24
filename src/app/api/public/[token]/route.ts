import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { db, type Consent } from '@/lib/db';
import { clientContext, createCopyToken, sameOrigin, sha256Hex, tokenHashes, TOKEN_PATTERN, copyMinutes } from '@/lib/security';
import { submissionSchema, decodeImage, consentDateInRange } from '@/lib/validation';
import { makePdf } from '@/lib/pdf';
import { fileStore } from '@/lib/storage';
import { consumeAll } from '@/lib/rate-limit';
import * as audit from '@/lib/audit';
import { clinic } from '@/lib/clinic';

export const runtime = 'nodejs';
type Ctx = { params: Promise<{ token: string }> };

const MAX_BODY = 4_000_000;

export async function POST(request: Request, { params }: Ctx) {
  if (!(await sameOrigin(request))) return NextResponse.json({ error: 'Origen no permitido' }, { status: 403 });
  const { token } = await params;
  if (!TOKEN_PATTERN.test(token)) return NextResponse.json({ error: 'Enlace inválido' }, { status: 404 });

  const { ip, userAgent } = await clientContext();
  const allowed = await consumeAll([
    { bucket: `submit:ip:${ip ?? 'desconocida'}`, limit: 20, windowSeconds: 3600 },
    { bucket: `submit:token:${tokenHashes(token)[0]}`, limit: 6, windowSeconds: 3600 },
  ]);
  if (!allowed) return NextResponse.json({ error: 'Demasiados intentos. Espera unos minutos.' }, { status: 429 });

  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY)
    return NextResponse.json({ error: 'Archivo demasiado grande' }, { status: 413 });

  let raw: unknown;
  try {
    const body = await request.text();
    if (body.length > MAX_BODY) throw new Error('large');
    raw = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: 'Datos inválidos o archivo demasiado grande' }, { status: 400 });
  }

  const parsed = submissionSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: 'Revisa todos los campos, la firma y las dos autorizaciones.' }, { status: 400 });
  const data = parsed.data;

  let signature: ReturnType<typeof decodeImage>, photo: ReturnType<typeof decodeImage> | undefined;
  try {
    signature = decodeImage(data.signature, 600_000);
    if (data.photo) photo = decodeImage(data.photo, 2_000_000);
  } catch {
    return NextResponse.json({ error: 'La firma o la foto tiene un formato inválido o es demasiado grande.' }, { status: 400 });
  }

  const hashes = tokenHashes(token);
  const found = await db.query<Consent>(
    'SELECT * FROM consents WHERE token_hash = ANY($1::text[])',
    [hashes]
  );
  const consent = found.rows[0];
  if (!consent) return NextResponse.json({ error: 'Enlace inválido' }, { status: 404 });
  if (consent.status !== 'PENDING' || new Date(consent.expires_at).getTime() < Date.now())
    return NextResponse.json({ error: 'Este enlace ya no permite envíos.' }, { status: 410 });
  if (!consentDateInRange(data.consentDate, new Date(consent.created_at)))
    return NextResponse.json({ error: 'La fecha debe estar entre la creación del enlace y hoy.' }, { status: 400 });

  // El PDF y la subida ocurren FUERA de la transacción: así no se retiene un
  // bloqueo de fila ni una conexión del pool durante la entrada/salida de red.
  const submittedAt = new Date();
  const suffix = randomUUID();
  const pdfPath = `${consent.id}/${suffix}-consentimiento.pdf`;
  const photoPath = photo ? `${consent.id}/${suffix}-foto.${photo.type === 'image/png' ? 'png' : 'jpg'}` : null;
  const uploaded: string[] = [];

  try {
    const pdf = await makePdf({
      id: consent.id, title: consent.title, procedureType: consent.procedure_type, body: consent.body_snapshot,
      patientName: data.patientName, patientDocument: data.patientDocument,
      authorizerName: data.authorizerName, authorizerDocument: data.authorizerDocument,
      relationship: data.relationship, consentDate: data.consentDate, submittedAt,
      signature, signatureMethod: data.signatureMethod, photo, ip, policyVersion: clinic.policyVersion,
    });
    const pdfSha = sha256Hex(pdf);
    await fileStore.put(pdfPath, pdf, 'application/pdf');
    uploaded.push(pdfPath);
    let photoSha: string | null = null;
    if (photo && photoPath) {
      photoSha = sha256Hex(photo.bytes);
      await fileStore.put(photoPath, photo.bytes, photo.type);
      uploaded.push(photoPath);
    }

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query<Consent>(
        'SELECT id, status, expires_at FROM consents WHERE token_hash = ANY($1::text[]) FOR UPDATE',
        [hashes]
      );
      const row = locked.rows[0];
      if (!row) { await client.query('ROLLBACK'); throw Object.assign(new Error('gone'), { http: 404, msg: 'Enlace inválido' }); }
      if (row.status !== 'PENDING' || new Date(row.expires_at).getTime() < Date.now()) {
        await client.query('ROLLBACK');
        throw Object.assign(new Error('gone'), { http: 410, msg: 'Este enlace ya no permite envíos.' });
      }
      const retentionUntil = new Date(submittedAt);
      retentionUntil.setFullYear(retentionUntil.getFullYear() + clinic.retentionYears);
      await client.query(
        `UPDATE consents SET status='SUBMITTED', patient_name=$2, patient_document=$3, authorizer_name=$4,
           authorizer_document=$5, relationship=$6, consent_date=$7, submitted_at=$8, pdf_path=$9, photo_path=$10,
           pdf_sha256=$11, photo_sha256=$12, signature_method=$13, submitted_ip=$14, submitted_user_agent=$15,
           data_policy_version=$16, data_authorization_at=$8, retention_until=$17
         WHERE id=$1`,
        [row.id, data.patientName, data.patientDocument, data.authorizerName, data.authorizerDocument,
          data.relationship, data.consentDate, submittedAt, pdfPath, photoPath, pdfSha, photoSha,
          data.signatureMethod, ip, userAgent?.slice(0, 400) ?? null, clinic.policyVersion, retentionUntil]
      );
      await audit.record({
        actorType: 'patient', actorLabel: data.authorizerName, action: 'consent.submitted', consentId: row.id,
        ip, userAgent,
        detail: { pdfSha256: pdfSha, photoSha256: photoSha, signatureMethod: data.signatureMethod, policyVersion: clinic.policyVersion, consentDate: data.consentDate },
      }, client);
      await client.query('COMMIT');
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { /* la conexión puede estar cerrada */ }
      throw error;
    } finally {
      client.release();
    }

    return NextResponse.json({
      ok: true,
      reference: consent.id,
      copyToken: await createCopyToken(consent.id),
      copyMinutes,
    });
  } catch (error) {
    for (const path of uploaded) {
      try { await fileStore.remove(path); } catch { console.error('orphan file left in storage', path); }
    }
    const known = error as { http?: number; msg?: string };
    if (known.http) return NextResponse.json({ error: known.msg }, { status: known.http });
    console.error('Consent submission failed', error);
    return NextResponse.json({ error: 'No se pudo guardar el consentimiento. Intenta de nuevo.' }, { status: 500 });
  }
}
