import Link from 'next/link';
import { requireDoctor } from '@/lib/security';
import { clinic } from '@/lib/clinic';
import { SidebarNav } from '@/components/SidebarNav';
import { LogoutButton } from '@/components/LogoutButton';
import type { Role } from '@/lib/db';

const ROLE_LABELS: Record<Role, string> = {
  medico: 'Médico',
  admin_clinica: 'Administrador',
  auditor: 'Auditor',
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const doctor = await requireDoctor();
  const initials = doctor.full_name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'U';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/dashboard" className="brand dark">
          <span className="brand-mark">✳</span> clara<span className="brand-dot">.</span>
        </Link>
        <div className="sidebar-caption">ESPACIO DE TRABAJO</div>
        <SidebarNav role={doctor.role} />
        <div className="sidebar-bottom">
          <div className="doctor-card">
            <div className="avatar">{initials}</div>
            <div className="doctor-meta">
              <strong title={doctor.full_name}>{doctor.full_name}</strong>
              <small>{ROLE_LABELS[doctor.role]} · Clínica</small>
            </div>
          </div>
          <LogoutButton />
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <span className="topbar-label">PLATAFORMA DE CONSENTIMIENTOS</span>
          <span className="topbar-date">{clinic.name} ✳</span>
        </header>
        <main className="content">{children}</main>
      </div>
    </div>
  );
}
