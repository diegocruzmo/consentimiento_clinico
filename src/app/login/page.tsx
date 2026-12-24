import { redirect } from 'next/navigation';
import { getDoctor } from '@/lib/security';
import { LoginForm } from '@/components/LoginForm';
export default async function Login() {
  if (await getDoctor()) redirect('/dashboard');
  return <main className="auth-page"><div className="auth-visual"><div className="brand"><span className="brand-mark">✳</span> clara<span className="brand-dot">.</span></div><div><span className="eyebrow light">ESPACIO CLÍNICO</span><h1>Un cuidado que<br/><em>empieza con claridad.</em></h1><p>Consentimientos informados, organizados con la atención que merece cada paciente.</p></div><div className="visual-footer">Una experiencia más humana, desde el primer paso.</div></div><section className="auth-form-panel"><div className="auth-form-inner"><div className="mobile-brand brand"><span className="brand-mark">✳</span> clara<span className="brand-dot">.</span></div><span className="eyebrow">ACCESO MÉDICO</span><h2>Bienvenido de nuevo</h2><p className="muted">Ingresa a tu espacio de trabajo para continuar.</p><LoginForm/><p className="small muted center">Acceso exclusivo para profesionales autorizados de la clínica.</p></div></section></main>;
}
