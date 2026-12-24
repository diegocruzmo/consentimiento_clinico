'use client';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
export function LoginForm() {
  const router = useRouter(); const [error,setError]=useState(''),[loading,setLoading]=useState(false);
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault(); setLoading(true);setError('');
    const form=new FormData(e.currentTarget);
    try { const res=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:form.get('username'),password:form.get('password')})});
      const data=await res.json(); if (!res.ok) throw new Error(data.error); router.replace('/dashboard');router.refresh(); }
    catch (e) {setError(e instanceof Error?e.message:'No se pudo iniciar sesión');} finally {setLoading(false);}
  }
  return <form method="post" action="/api/auth/login" onSubmit={submit} className="stack form-login"><label>Usuario<input name="username" autoComplete="username" placeholder="Tu usuario" required/></label><label>Contraseña<input name="password" type="password" autoComplete="current-password" placeholder="Tu contraseña" required/></label>{error&&<p role="alert" className="error">{error}</p>}<noscript><p className="error">Activa JavaScript para iniciar sesión.</p></noscript><button className="btn btn-primary btn-wide" disabled={loading}>{loading?'Ingresando…':'Ingresar a mi espacio'} <span aria-hidden>→</span></button></form>;
}
