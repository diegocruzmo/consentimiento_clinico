'use client';
import { useState } from 'react';

export function RotateLink({ id }: { id: string }) {
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function rotate() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/consents/${id}/link`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setLink(data.link);
      setCopied(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo generar el enlace');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="stack">
      {link ? (
        <div className="link-field">
          <input readOnly value={link} aria-label="Enlace del consentimiento" />
          <button type="button" className="btn btn-primary" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>
            {copied ? 'Copiado ✓' : 'Copiar'}
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-outline" onClick={rotate} disabled={loading}>
          {loading ? 'Generando…' : 'Generar enlace nuevo'}
        </button>
      )}
      {link && <p className="small muted">Guarda este enlace ahora. No se almacena y no volverá a mostrarse.</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
