import Link from 'next/link';
import { notFound } from 'next/navigation';
import { db, type Consent } from '@/lib/db';
import { canRead, canWrite, requireDoctor } from '@/lib/security';
import * as audit from '@/lib/audit';
import { RotateLink } from '@/components/RotateLink';
import { RevokeForm } from '@/components/RevokeForm';
import { UUID } from '@/lib/consent-access';

const bogota = (value: Date | string) =>
  new Date(value).toLocaleString('es-CO', { timeZone: 'America/Bogota' });

const formatDateOnly = (value: Date | string | null) => {
  if (!value) return '—';
  if (typeof value === 'string') return value.slice(0, 10);
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, '0');
  const d = String(value.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export default async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const doctor = await requireDoctor();
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const result = await db.query<Consent>('SELECT * FROM consents WHERE id=$1', [id]);
  const c = result.rows[0];
  // Un registro de otro médico se comporta como inexistente.
  if (!c || !canRead(doctor, c)) notFound();

  const writable = canWrite(doctor, c);
  const active = c.status === 'PENDING' && new Date(c.expires_at) > new Date();
  const trail = await audit.forConsent(id);

  const badge = c.status === 'REVOKED' ? 'revoked' : c.status === 'SUBMITTED' ? 'done' : active ? 'pending' : 'expired';
  const label = c.status === 'REVOKED' ? 'Revocado' : c.status === 'SUBMITTED' ? 'Completado' : active ? 'Pendiente' : 'Vencido';

  return (
    <>
      <Link href="/dashboard" className="back-link">← Volver al registro</Link>
      <div className="page-heading">
        <div>
          <span className="eyebrow">DETALLE DEL CONSENTIMIENTO</span>
          <h1>{c.title}</h1>
          <p>{c.procedure_type} · Creado el {bogota(c.created_at)}</p>
        </div>
        <span className={`badge ${badge}`}>{label}</span>
      </div>

      {c.status === 'REVOKED' && (
        <div className="notice danger">
          ⚠ &nbsp; Autorización revocada el {c.revoked_at ? bogota(c.revoked_at) : '—'}. Motivo registrado: {c.revoked_reason}
        </div>
      )}

      <div className="two-col">
        <section className="panel padded">
          <span className="eyebrow">INFORMACIÓN</span>
          <h2>Datos del registro</h2>
          <dl className="detail-list">
            <div><dt>Paciente</dt><dd>{c.patient_name ?? 'Pendiente'}</dd></div>
            <div><dt>Cédula del paciente</dt><dd>{c.patient_document ?? '—'}</dd></div>
            <div><dt>Autoriza</dt><dd>{c.authorizer_name ?? '—'}</dd></div>
            <div><dt>Cédula de quien autoriza</dt><dd>{c.authorizer_document ?? '—'}</dd></div>
            <div><dt>Parentesco</dt><dd>{c.relationship ?? '—'}</dd></div>
            <div><dt>Fecha indicada</dt><dd>{formatDateOnly(c.consent_date)}</dd></div>
            <div><dt>Enviado</dt><dd>{c.submitted_at ? bogota(c.submitted_at) : '—'}</dd></div>
            <div><dt>Firma</dt><dd>{c.signature_method === 'typed' ? 'Electrónica escrita' : c.signature_method === 'drawn' ? 'Manuscrita digitalizada' : '—'}</dd></div>
            <div><dt>Origen del envío</dt><dd>{c.submitted_ip ?? '—'}</dd></div>
            <div><dt>Aviso de privacidad</dt><dd>{c.data_policy_version ? `versión ${c.data_policy_version}` : '—'}</dd></div>
            <div><dt>Conservar hasta</dt><dd>{c.retention_until ? bogota(c.retention_until) : '—'}</dd></div>
          </dl>
          {c.pdf_sha256 && (
            <>
              <p className="small muted">Resumen SHA-256 registrado al firmar. Si el archivo almacenado deja de coincidir, la descarga se bloquea.</p>
              <code className="hash">{c.pdf_sha256}</code>
            </>
          )}
        </section>

        <section className="panel padded">
          <span className="eyebrow">DOCUMENTOS</span>
          <h2>Acceso y archivos</h2>

          {active && writable && (
            <>
              <p>El enlace solo se muestra en el momento de generarlo. Si lo perdiste, genera uno nuevo: el anterior deja de funcionar.</p>
              <RotateLink id={c.id} />
              <p className="small muted">Vence el {bogota(c.expires_at)}.</p>
            </>
          )}
          {active && !writable && <p className="small muted">Enlace vigente hasta el {bogota(c.expires_at)}. Tu rol no permite regenerarlo.</p>}

          {c.pdf_path && (
            <div className="download-box">
              <span>▤</span>
              <div><strong>Consentimiento final</strong><small>PDF privado · versión enviada</small></div>
              <a className="btn btn-primary" href={`/api/consents/${c.id}/pdf`}>Descargar PDF ↓</a>
            </div>
          )}
          {c.photo_path && <p><a className="text-link" href={`/api/consents/${c.id}/photo`}>Descargar fotografía adjunta ↓</a></p>}
          {c.status === 'REVOKED' && <p><a className="text-link" href={`/api/consents/${c.id}/revocation-pdf`}>Descargar constancia de revocatoria ↓</a></p>}
          {!active && !c.pdf_path && <p>Este enlace venció sin recibir una respuesta. Puedes crear otro consentimiento.</p>}

          {c.status === 'SUBMITTED' && writable && (
            <>
              <h3 className="section-title">Revocatoria</h3>
              <p className="small muted">Registra que el titular retiró su autorización. El documento original se conserva porque hace parte de la historia clínica.</p>
              <RevokeForm id={c.id} />
            </>
          )}
        </section>
      </div>

      <section className="panel padded">
        <span className="eyebrow">TRAZABILIDAD</span>
        <h2>Registro de auditoría</h2>
        <p className="small muted">Últimos {trail.length} eventos. Este historial no se puede editar desde la aplicación.</p>
        <ul className="audit-list">
          {trail.map((entry) => (
            <li key={entry.id} className="audit-item">
              <code>{entry.action}</code>
              <span>{bogota(entry.occurred_at)}</span>
              <span>{entry.actor_label ?? entry.actor_type}</span>
              <span className="muted">{entry.ip ?? '—'}</span>
            </li>
          ))}
          {!trail.length && <li className="audit-item muted">Sin eventos registrados todavía.</li>}
        </ul>
      </section>
    </>
  );
}
