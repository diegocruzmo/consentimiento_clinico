import { db } from '@/lib/db';
import { requireDoctor } from '@/lib/security';
import { TemplateForm } from '@/components/TemplateForm';

export default async function Templates() {
  const doctor = await requireDoctor();
  const templates = await db.query<{ id: string; title: string; procedure_type: string; created_at: Date; body: string; author: string }>(
    `SELECT t.id, t.title, t.procedure_type, t.created_at, t.body, d.full_name AS author
       FROM templates t JOIN doctors d ON d.id = t.created_by
      ORDER BY t.created_at DESC`
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">BIBLIOTECA CLÍNICA</span>
          <h1>Plantillas</h1>
          <p>Biblioteca compartida por la clínica. No contiene datos de pacientes.</p>
        </div>
      </div>
      <div className="two-col">
        <section className="panel padded">
          <span className="eyebrow">NUEVA PLANTILLA</span>
          <h2>Redacta un consentimiento</h2>
          <p className="muted">Este texto se copia al generar cada enlace y conserva su versión original en el documento firmado.</p>
          <div className="notice">
            ✳ &nbsp; El contenido clínico y legal de la plantilla es responsabilidad de la clínica: describe el procedimiento, sus riesgos, las alternativas y el derecho a revocar el consentimiento.
          </div>
          {doctor.role === 'auditor' ? <p className="small muted">Tu rol es de solo lectura.</p> : <TemplateForm />}
        </section>
        <section className="panel padded">
          <span className="eyebrow">GUARDADAS</span>
          <h2>Biblioteca <span className="count">{templates.rowCount}</span></h2>
          <div className="template-list">
            {templates.rows.map((t) => (
              <article className="template-item" key={t.id}>
                <div className="template-symbol">▤</div>
                <div>
                  <h3>{t.title}</h3>
                  <p>{t.procedure_type}</p>
                  <small>{t.body.slice(0, 115)}{t.body.length > 115 ? '…' : ''}</small>
                  <small className="muted">Redactada por {t.author}</small>
                </div>
              </article>
            ))}
            {!templates.rows.length && <div className="empty"><div className="empty-icon">✎</div><p>Tu primera plantilla aparecerá aquí.</p></div>}
          </div>
        </section>
      </div>
    </>
  );
}
