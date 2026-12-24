'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

export function RevokeForm({ id }: { id: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '');
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/consents/${id}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar la revocatoria');
    } finally {
      setLoading(false);
    }
  }

  if (!confirming) {
    return <button type="button" className="btn btn-danger" onClick={() => setConfirming(true)}>Registrar revocatoria</button>;
  }

  return (
    <form className="stack" onSubmit={submit}>
      <label>
        Motivo y forma en que el titular manifestó la revocatoria
        <textarea name="reason" required minLength={10} maxLength={500} rows={3} placeholder="Ej. la paciente lo solicitó por escrito el 12 de marzo en consulta" />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="submit-row">
        <button type="button" className="text-link" onClick={() => setConfirming(false)}>Cancelar</button>
        <button className="btn btn-danger" disabled={loading}>{loading ? 'Registrando…' : 'Confirmar revocatoria'}</button>
      </div>
    </form>
  );
}
