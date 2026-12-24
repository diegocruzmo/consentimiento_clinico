'use client';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { SignaturePad, type SignatureMethod } from './SignaturePad';

function today() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
}

type Props = {
  token: string;
  title: string;
  procedure: string;
  body: string;
  privacy: string[];
  consentLabel: string;
  dataLabel: string;
  policyVersion: string;
};

export function PatientForm({ token, title, procedure, body, privacy, consentLabel, dataLabel, policyVersion }: Props) {
  const [signature, setSignature] = useState('');
  const [signatureMethod, setSignatureMethod] = useState<SignatureMethod>('drawn');
  const [photo, setPhoto] = useState<string | undefined>();
  const [photoName, setPhotoName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<{ reference: string; copyToken: string; copyMinutes: number } | null>(null);

  async function image(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20_000_000) {
      setError('Usa una imagen JPG, PNG o WebP de máximo 20 MB.');
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const maxBytes = 2_000_000;
      const attempts: Array<{ maxSide: number; quality: number }> = [
        { maxSide: 1400, quality: 0.80 },
        { maxSide: 1400, quality: 0.68 },
        { maxSide: 1200, quality: 0.58 },
        { maxSide: 960, quality: 0.55 },
      ];
      let result = '';
      let byteSize = Infinity;
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas');
        for (const { maxSide, quality } of attempts) {
          const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          result = canvas.toDataURL('image/jpeg', quality);
          const base64 = result.slice(result.indexOf(',') + 1);
          byteSize = Math.floor((base64.length * 3) / 4);
          if (byteSize <= maxBytes) break;
        }
      } finally {
        bitmap.close();
      }
      if (!result || byteSize > maxBytes) {
        setError('La foto sigue superando 2 MB tras comprimirla. Intenta con otra imagen.');
        return;
      }
      const kb = Math.max(1, Math.round(byteSize / 1024));
      setPhoto(result);
      setPhotoName(`${file.name} (${kb} KB)`);
    } catch {
      setError('No pudimos procesar la foto. Prueba con otra imagen.');
    }
  }

  async function send(form: HTMLFormElement) {
    const f = new FormData(form);
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/public/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientName: f.get('patientName'),
          patientDocument: f.get('patientDocument'),
          authorizerName: f.get('authorizerName'),
          authorizerDocument: f.get('authorizerDocument'),
          relationship: f.get('relationship'),
          consentDate: f.get('consentDate'),
          signature,
          signatureMethod,
          photo,
          accepted: f.get('accepted') === 'on',
          dataAuthorization: f.get('dataAuthorization') === 'on',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setDone({ reference: data.reference, copyToken: data.copyToken, copyMinutes: data.copyMinutes });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ocurrió un error.');
      setConfirming(false);
    } finally {
      setLoading(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!signature) {
      setError(signatureMethod === 'typed' ? 'Escribe tu nombre como firma antes de enviar.' : 'Dibuja tu firma antes de enviar.');
      return;
    }
    // Confirmación dentro de la página, no con window.confirm: se puede leer
    // con lector de pantalla y no bloquea el navegador.
    if (!confirming) {
      setConfirming(true);
      return;
    }
    void send(event.currentTarget);
  }

  if (done) {
    return (
      <section className="patient-card success-patient">
        <span className="success-icon">✓</span>
        <h2>Consentimiento enviado</h2>
        <p>Tu respuesta se guardó y ya no puede modificarse desde este enlace.</p>
        <p className="reference">Referencia: {done.reference}</p>
        <a className="btn btn-primary" href={`/api/public/copy/${done.copyToken}`}>Descargar mi copia en PDF ↓</a>
        <p className="small muted">
          Este botón funciona durante {done.copyMinutes} minutos. Después puedes pedir una copia a la clínica: el documento se conserva como parte de tu historia clínica.
        </p>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="patient-flow">
      <section className="patient-card">
        <div className="card-title">
          <span className="step-index">01</span>
          <div><span className="eyebrow">ANTES DE CONTINUAR</span><h2>Información del procedimiento</h2></div>
        </div>
        <div className="procedure-pill">✳ &nbsp; {procedure}</div>
        <div className="consent-text">
          <h3>{title}</h3>
          {body.split('\n').map((line, i) => <p key={i}>{line || '\u00a0'}</p>)}
        </div>
      </section>

      <section className="patient-card">
        <div className="card-title">
          <span className="step-index">02</span>
          <div><span className="eyebrow">IDENTIFICACIÓN</span><h2>Datos del paciente</h2></div>
        </div>
        <div className="field-grid">
          <label>Nombre completo del paciente<input name="patientName" autoComplete="name" required minLength={3} maxLength={160} placeholder="Como aparece en su documento" /></label>
          <label>Cédula del paciente<input name="patientDocument" inputMode="text" required minLength={4} maxLength={30} pattern="[0-9A-Za-z.\-]{4,30}" placeholder="Número de documento" /></label>
        </div>
        <div className="field-grid">
          <label>Nombre completo de quien autoriza<input name="authorizerName" required minLength={3} maxLength={160} placeholder="Nombre de quien firma" /></label>
          <label>Cédula de quien autoriza<input name="authorizerDocument" required minLength={4} maxLength={30} pattern="[0-9A-Za-z.\-]{4,30}" placeholder="Número de documento" /></label>
        </div>
        <div className="field-grid">
          <label>Parentesco con el paciente<input name="relationship" required minLength={2} maxLength={90} placeholder="Ej. paciente, madre, padre" /></label>
          <label>Fecha<input type="date" name="consentDate" defaultValue={today()} max={today()} required /></label>
        </div>
      </section>

      <section className="patient-card">
        <div className="card-title">
          <span className="step-index">03</span>
          <div><span className="eyebrow">TUS DATOS</span><h2>Tratamiento de datos personales</h2></div>
        </div>
        <div className="legal-block">
          {privacy.map((line, i) => <p key={i}>{line}</p>)}
          <p className="small muted">Versión del aviso: {policyVersion}</p>
        </div>
        <label className="check-line">
          <input type="checkbox" name="dataAuthorization" required />
          <span>{dataLabel}</span>
        </label>
      </section>

      <section className="patient-card">
        <div className="card-title">
          <span className="step-index">04</span>
          <div><span className="eyebrow">CONFIRMACIÓN</span><h2>Firma y fotografía</h2></div>
        </div>
        <label className="signature-label">Firma de quien autoriza <span className="required">*</span></label>
        <SignaturePad onChange={(value, method) => { setSignature(value); setSignatureMethod(method); }} />

        <label className="photo-upload">
          <span className="photo-icon">▧</span>
          <span><strong>{photoName || 'Tomar fotografía (opcional)'}</strong><small>Usa la cámara de tu dispositivo</small></span>
          <input type="file" accept="image/jpeg,image/png,image/webp" capture="user" onChange={image} />
        </label>
        <label className="file-alternative">O seleccionar una foto guardada <input type="file" accept="image/jpeg,image/png,image/webp" onChange={image} /></label>
        {photo && <button type="button" className="text-link" onClick={() => { setPhoto(undefined); setPhotoName(''); }}>Quitar fotografía</button>}

        <label className="check-line">
          <input type="checkbox" name="accepted" required />
          <span>{consentLabel}</span>
        </label>

        {error && <p className="error" role="alert">{error}</p>}

        {confirming && (
          <div className="confirm-box" role="alert">
            <strong>¿Confirmas el envío?</strong>
            <p>Después no podrás editar este consentimiento desde el enlace. Podrás descargar tu copia enseguida.</p>
            <button type="button" className="text-link" onClick={() => setConfirming(false)}>Volver a revisar</button>
          </div>
        )}

        <div className="submit-row">
          <span>Revisa todo antes de enviar.</span>
          <button className="btn btn-primary" type="submit" disabled={loading}>
            {loading ? 'Guardando documento…' : confirming ? 'Sí, enviar consentimiento →' : 'Enviar consentimiento →'}
          </button>
        </div>
      </section>
    </form>
  );
}
