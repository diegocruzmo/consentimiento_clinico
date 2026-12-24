import Link from 'next/link';
import { requireDoctor } from '@/lib/security';
import { LogoutButton } from '@/components/LogoutButton';
export default async function DashboardLayout({children}:{children:React.ReactNode}) {
  const doctor=await requireDoctor();
  return <div className="app-shell"><aside className="sidebar"><Link href="/dashboard" className="brand dark"><span className="brand-mark">✳</span> clara<span className="brand-dot">.</span></Link><div className="sidebar-caption">ESPACIO DE TRABAJO</div><nav aria-label="Navegación principal" className="nav"><Link className="nav-link" href="/dashboard"><span>▦</span> Resumen</Link><Link className="nav-link" href="/dashboard/new"><span>✚</span> Nuevo consentimiento</Link><Link className="nav-link" href="/dashboard/templates"><span>▤</span> Plantillas</Link></nav><div className="sidebar-bottom"><div className="doctor-card"><div className="avatar">{doctor.full_name.slice(0,1).toUpperCase()}</div><div><strong>{doctor.full_name}</strong><small>Médico · Clínica</small></div></div><LogoutButton/></div></aside><div className="app-main"><header className="topbar"><span className="topbar-label">PLATAFORMA DE CONSENTIMIENTOS</span><span className="topbar-date">Un espacio para cuidar mejor ✳</span></header><main className="content">{children}</main></div></div>;
}
