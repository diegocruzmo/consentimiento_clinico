'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Role } from '@/lib/db';

const items = [
  { href: '/dashboard', label: 'Resumen', icon: '▦', exact: true, roles: ['medico', 'admin_clinica', 'auditor'] as Role[] },
  { href: '/dashboard/new', label: 'Nuevo consentimiento', icon: '✚', exact: false, roles: ['medico', 'admin_clinica'] as Role[] },
  { href: '/dashboard/templates', label: 'Plantillas', icon: '▤', exact: false, roles: ['medico', 'admin_clinica', 'auditor'] as Role[] },
];

export function SidebarNav({ role }: { role: Role }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navegación principal" className="nav">
      {items
        .filter((item) => item.roles.includes(role))
        .map((item) => {
          const active = item.exact
            ? pathname === item.href || pathname.startsWith('/dashboard/consents/')
            : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              className={`nav-link${active ? ' active' : ''}`}
              href={item.href}
              aria-current={active ? 'page' : undefined}
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              <span className="nav-text">{item.label}</span>
            </Link>
          );
        })}
    </nav>
  );
}
