'use client';
import { useRouter } from 'next/navigation';

export function LogoutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="nav-link logout"
      onClick={async () => {
        await fetch('/api/auth/logout', { method: 'POST' });
        router.replace('/login');
        router.refresh();
      }}
    >
      <span className="nav-icon" aria-hidden="true">↪</span>
      <span className="nav-text">Cerrar sesión</span>
    </button>
  );
}
