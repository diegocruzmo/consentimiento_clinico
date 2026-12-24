'use client';
import { useRouter } from 'next/navigation';
export function LogoutButton(){const router=useRouter();return <button className="nav-link logout" onClick={async()=>{await fetch('/api/auth/logout',{method:'POST'});router.replace('/login');router.refresh();}}>↪ <span>Cerrar sesión</span></button>}
