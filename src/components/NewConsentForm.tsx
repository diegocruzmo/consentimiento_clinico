'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
export function NewConsentForm({templates}:{templates:{id:string;title:string;procedure_type:string}[]}) {
  const [created,setCreated]=useState<{id:string;link:string}|null>(null);
  const [mode,setMode]=useState<'template'|'custom'>(templates.length?'template':'custom');
  const [error,setError]=useState(''),[loading,setLoading]=useState(false),[copied,setCopied]=useState(false);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setLoading(true);setError('');const f=new FormData(e.currentTarget);
    const payload=mode==='template'
      ? {mode,templateId:f.get('templateId'),daysValid:Number(f.get('daysValid'))}
      : {mode,title:f.get('title'),procedureType:f.get('procedureType'),body:f.get('body'),daysValid:Number(f.get('daysValid'))};
    try {
      const res=await fetch('/api/consents',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const data=await res.json();if(!res.ok)throw new Error(data.error);setCreated(data);
    } catch(e){setError(e instanceof Error?e.message:'No se pudo crear');}finally{setLoading(false)}
  }
  if(created)return <div className="success-box"><div className="success-icon">✓</div><h2>Enlace listo para compartir</h2><p>La persona podrá abrirlo sin iniciar sesión. Dejará de funcionar tras el envío o al vencer.</p><p className="small muted"><strong>Cópialo ahora.</strong> El enlace no se guarda en la base de datos y no volverá a mostrarse; si lo pierdes tendrás que generar uno nuevo desde el detalle.</p><div className="link-field"><input readOnly value={created.link} aria-label="Enlace del consentimiento"/><button className="btn btn-primary" onClick={async()=>{await navigator.clipboard.writeText(created.link);setCopied(true)}}>{copied?'Copiado ✓':'Copiar enlace'}</button></div><Link className="text-link" href={`/dashboard/consents/${created.id}`}>Ver detalle del consentimiento →</Link></div>;
  return <form className="stack" onSubmit={submit}>
    <div className="mode-tabs" role="group" aria-label="Forma de crear el consentimiento"><button type="button" className={mode==='template'?'selected':''} onClick={()=>setMode('template')} disabled={!templates.length}>Usar plantilla</button><button type="button" className={mode==='custom'?'selected':''} onClick={()=>setMode('custom')}>Escribir texto nuevo</button></div>
    {mode==='template'?<label>Plantilla del consentimiento<select name="templateId" required defaultValue=""><option value="" disabled>Selecciona una plantilla</option>{templates.map(t=><option value={t.id} key={t.id}>{t.title} · {t.procedure_type}</option>)}</select></label>:<><label>Título<input name="title" required minLength={4} maxLength={160} placeholder="Ej. Consentimiento para cirugía menor"/></label><label>Tipo de procedimiento<input name="procedureType" required minLength={3} maxLength={160} placeholder="Ej. Cirugía menor"/></label><label>Texto del consentimiento<textarea name="body" required minLength={40} maxLength={20000} rows={12} placeholder="Escribe la información del procedimiento, riesgos, alternativas y demás aspectos pertinentes…"/></label><p className="small muted">Este texto será exclusivo de este consentimiento. Para reutilizarlo, crea una plantilla en la <Link className="text-link" href="/dashboard/templates">biblioteca</Link>.</p></>}
    <label>Vigencia del enlace<select name="daysValid" defaultValue="7"><option value="1">1 día</option><option value="3">3 días</option><option value="7">7 días</option><option value="14">14 días</option><option value="30">30 días</option></select></label>
    <div className="notice">✳ &nbsp; El texto quedará guardado en este consentimiento tal como aparece al crear el enlace.</div>
    {error&&<p className="error" role="alert">{error}</p>}
    <button className="btn btn-primary" disabled={loading}>{loading?'Generando…':'Generar enlace único'} <span>→</span></button>
  </form>;
}
