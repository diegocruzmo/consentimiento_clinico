import { db, type Consent } from '@/lib/db';
import { tokenHashes, TOKEN_PATTERN } from '@/lib/security';
import { PatientForm } from '@/components/PatientForm';
import { clinic, clinicalConsentLabel, dataAuthorizationLabel, privacyNotice } from '@/lib/clinic';

export const dynamic = 'force-dynamic';

export default async function PublicConsent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let c: Consent | undefined;
  if (TOKEN_PATTERN.test(token)) {
    const result = await db.query<Consent>(
      'SELECT title, procedure_type, body_snapshot, status, expires_at FROM consents WHERE token_hash = ANY($1::text[])',
      [tokenHashes(token)]
    );
    c = result.rows[0];
  }
  const active = c?.status === 'PENDING' && new Date(c.expires_at) > new Date();

  return (
    <main className="public-page">
      <header className="public-header">
        <div className="brand dark"><span className="brand-mark">✳</span> clara<span className="brand-dot">.</span></div>
        <span>CONSENTIMIENTO INFORMADO</span>
      </header>
      <div className="public-content">
        {active && c ? (
          <>
            <div className="public-intro">
              <span className="eyebrow">UN PASO IMPORTANTE PARA TU CUIDADO</span>
              <h1>{c.title}</h1>
              <p>Lee la información con calma y completa tus datos. Al enviar, el documento quedará cerrado y podrás descargar tu copia.</p>
            </div>
            <PatientForm
              token={token}
              title={c.title}
              procedure={c.procedure_type}
              body={c.body_snapshot}
              privacy={privacyNotice()}
              consentLabel={clinicalConsentLabel}
              dataLabel={dataAuthorizationLabel}
              policyVersion={clinic.policyVersion}
            />
          </>
        ) : (
          <div className="closed-panel">
            <span className="closed-icon">✳</span>
            <h1>Este enlace no está disponible</h1>
            <p>Puede haber vencido o el consentimiento ya fue enviado. Solicita un enlace nuevo a tu médico si lo necesitas.</p>
          </div>
        )}
      </div>
      <footer className="public-footer">{clinic.name} · Información de salud tratada con cuidado.</footer>
    </main>
  );
}
