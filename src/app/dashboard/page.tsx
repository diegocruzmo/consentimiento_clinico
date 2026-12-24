import Link from 'next/link';
import { db, type Consent } from '@/lib/db';
import { requireDoctor } from '@/lib/security';

const PAGE_SIZE = 25;
const normalizeDocument = (value: string) => value.toLowerCase().replace(/[^0-9a-z]/g, '');

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const doctor = await requireDoctor();
  const params = await searchParams;

  const document = (params.document ?? '').trim().slice(0, 40);
  const documentKey = normalizeDocument(document);
  const procedure = (params.procedure ?? '').trim().slice(0, 100);
  const date = (params.date ?? '').trim();
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
  const page = Math.max(1, Math.min(200, Number(params.page ?? 1) || 1));

  // Un médico solo ve sus propios registros. La administración y la auditoría
  // ven toda la clínica, y cada acceso a un documento queda en audit_log.
  const scoped = doctor.role === 'medico';
  const values: unknown[] = [documentKey, procedure, validDate];
  const scope = scoped ? ` AND doctor_id = $${values.push(doctor.id)}` : '';
  const filters = `WHERE ($1 = '' OR patient_document_key LIKE '%' || $1 || '%' OR authorizer_document_key LIKE '%' || $1 || '%')
      AND ($2 = '' OR procedure_type ILIKE '%' || $2 || '%')
      AND ($3 = '' OR consent_date = NULLIF($3,'')::date OR (status = 'PENDING' AND created_at::date = NULLIF($3,'')::date))${scope}`;

  const [records, totals] = await Promise.all([
    db.query<Consent>(
      `SELECT id, title, procedure_type, status, patient_name, patient_document, submitted_at, created_at, expires_at, revoked_at
         FROM consents ${filters}
        ORDER BY created_at DESC LIMIT ${PAGE_SIZE + 1} OFFSET ${(page - 1) * PAGE_SIZE}`,
      values
    ),
    db.query<{ total: string; submitted: string; pending: string; revoked: string }>(
      `SELECT COUNT(*)::text total,
              COUNT(*) FILTER (WHERE status='SUBMITTED')::text submitted,
              COUNT(*) FILTER (WHERE status='PENDING' AND expires_at > now())::text pending,
              COUNT(*) FILTER (WHERE status='REVOKED')::text revoked
         FROM consents ${scoped ? 'WHERE doctor_id = $1' : ''}`,
      scoped ? [doctor.id] : []
    ),
  ]);

  const rows = records.rows.slice(0, PAGE_SIZE);
  const hasNext = records.rows.length > PAGE_SIZE;
  const counts = totals.rows[0];
  const query = (next: number) =>
    `/dashboard?${new URLSearchParams({ document, procedure, date: validDate, page: String(next) }).toString()}`;

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">TU ESPACIO DE TRABAJO</span>
          <h1>Consentimientos</h1>
          <p>{scoped ? 'Ves únicamente los consentimientos que tú creaste.' : `Alcance ampliado por tu rol (${doctor.role}). Cada documento que abras queda registrado.`}</p>
        </div>
        {doctor.role !== 'auditor' && <Link className="btn btn-primary" href="/dashboard/new">✚ &nbsp; Nuevo consentimiento</Link>}
      </div>

      <div className="stats">
        <div className="stat"><span>Total</span><strong>{counts.total}</strong><small>Registros creados</small></div>
        <div className="stat"><span>Completados</span><strong>{counts.submitted}</strong><small>Documentos finalizados</small></div>
        <div className="stat"><span>Pendientes</span><strong>{counts.pending}</strong><small>Enlaces vigentes</small></div>
        <div className="stat"><span>Revocados</span><strong>{counts.revoked}</strong><small>Autorización retirada</small></div>
      </div>

      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">REGISTRO</span><h2>Consentimientos</h2></div></div>
        <form className="filters" action="/dashboard">
          <label><span>Buscar por cédula</span><input name="document" defaultValue={document} placeholder="Con o sin puntos" /></label>
          <label><span>Procedimiento</span><input name="procedure" defaultValue={procedure} placeholder="Ej. cirugía" /></label>
          <label><span>Fecha</span><input type="date" name="date" defaultValue={validDate} /></label>
          <button className="btn btn-outline" type="submit">Buscar</button>
          <Link href="/dashboard" className="text-link">Limpiar</Link>
        </form>

        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Consentimiento</th><th>Paciente / cédula</th><th>Fecha</th><th>Estado</th><th><span className="sr-only">Detalle</span></th></tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const expired = c.status === 'PENDING' && new Date(c.expires_at) < new Date();
                const badge = c.status === 'REVOKED' ? 'revoked' : c.status === 'SUBMITTED' ? 'done' : expired ? 'expired' : 'pending';
                const label = c.status === 'REVOKED' ? 'Revocado' : c.status === 'SUBMITTED' ? 'Completado' : expired ? 'Vencido' : 'Pendiente';
                return (
                  <tr key={c.id}>
                    <td><strong>{c.title}</strong><small>{c.procedure_type}</small></td>
                    <td>{c.patient_name ?? 'Pendiente de diligenciar'}<small>{c.patient_document ?? '—'}</small></td>
                    <td>{new Date(c.submitted_at ?? c.created_at).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}</td>
                    <td><span className={`badge ${badge}`}>{label}</span></td>
                    <td><Link className="row-link" href={`/dashboard/consents/${c.id}`} aria-label={`Ver ${c.title}`}>↗</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && (
            <div className="empty"><div className="empty-icon">▤</div><h3>No encontramos consentimientos</h3><p>Crea uno nuevo o cambia los filtros de búsqueda.</p></div>
          )}
        </div>

        {(page > 1 || hasNext) && (
          <nav className="pager" aria-label="Paginación">
            {page > 1 ? <Link className="text-link" href={query(page - 1)}>← Anterior</Link> : <span />}
            <span className="small muted">Página {page}</span>
            {hasNext ? <Link className="text-link" href={query(page + 1)}>Siguiente →</Link> : <span />}
          </nav>
        )}
      </section>
    </>
  );
}
