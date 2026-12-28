'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Activity, Bell, Cable, CalendarClock, CalendarDays, FileCheck, Undo2, ChartNoAxesCombined, CreditCard, FlaskConical, HeartPulse, KeyRound, LayoutDashboard, LogOut, Menu, Pill, ScrollText, Search, Settings, ShieldCheck, Stethoscope, Users, X } from 'lucide-react';
import { api, useApi } from '@/lib/client';
import { AppContext, type Me } from './ui';
import { ChangePassword } from './change-password';

const NAV: [string, string, any, string[]][] = [
  ['/', 'Overview', LayoutDashboard, []], ['/patients', 'Patients', Users, ['patient.read']], ['/appointments', 'Appointments', CalendarDays, ['appointment.read']], ['/schedules', 'Schedules', CalendarClock, ['appointment.read']],
  ['/consultations', 'Consultations', Stethoscope, ['encounter.write']], ['/nursing', 'Nursing', HeartPulse, ['triage.write']], ['/diagnostics', 'Diagnostics', FlaskConical, ['lab.work', 'imaging.work']],
  ['/pharmacy', 'Pharmacy', Pill, ['rx.dispense']], ['/billing', 'Billing', CreditCard, ['billing.write']], ['/claims', 'Claims', FileCheck, ['claim.write']], ['/refunds', 'Refunds', Undo2, ['refund.approve', 'billing.write']], ['/reports', 'Reports', ChartNoAxesCombined, ['report.read']],
  ['/audit', 'Audit log', ScrollText, ['audit.read']], ['/administration', 'Administration', Settings, ['admin.manage']], ['/interfaces', 'Interfaces', Cable, ['admin.manage']],
];

export function Shell({ me, children }: { me: Me; children: React.ReactNode }) {
  const path = usePathname(), router = useRouter();
  const [mobile, setMobile] = useState(false), [notice, setNotice] = useState(''), [q, setQ] = useState('');
  const can = useCallback((p: string) => me.permissions.includes(p), [me]);
  const notify = useCallback((m: string) => setNotice(m), []);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(''), 8000); return () => clearTimeout(t); }, [notice]);
  const { data: bell, reload } = useApi(me.mustChangePassword ? null : 'notifications?count=1', 30_000);
  useEffect(() => { reload(); }, [path, reload]);
  const nav = NAV.filter(([, , , need]) => !need.length || need.some(can));
  const active = (href: string) => href === '/' ? path === '/' : path.startsWith(href);
  const signOut = async () => { try { await api('auth/logout', 'POST'); } catch { /* the session is already gone */ } window.location.href = '/login'; };
  const initials = me.fullName.replace(/^Dr\.\s*/, '').split(' ').map(s => s[0]).slice(0, 2).join('');
  return <AppContext.Provider value={{ me, can, notify }}><div className="shell">
    <aside className={`sidebar ${mobile ? 'open' : ''}`}>
      <div className="brand"><div className="brand-icon"><HeartPulse size={25} /></div><div><b>VITALS</b><small>HEALTH INSTITUTE</small></div><button className="close-mobile" aria-label="Close menu" onClick={() => setMobile(false)}><X /></button></div>
      <nav><div className="side-label">WORKSPACE</div>{nav.map(([href, text, Icon]) => <Link key={href} href={href} className={`nav-item ${active(href) ? 'active' : ''}`} onClick={() => setMobile(false)}><Icon size={18} /><span>{text}</span></Link>)}</nav>
      <div className="side-bottom"><div className="secure"><ShieldCheck size={17} /><div><b>{me.role}</b><small>Access is logged</small></div></div>
        <Link href="/account" className={`nav-item ${active('/account') ? 'active' : ''}`} onClick={() => setMobile(false)}><KeyRound size={18} /> Account</Link><button className="nav-item" onClick={signOut}><LogOut size={18} /> Sign out</button></div>
    </aside>
    <main className="main"><header className="topbar"><button className="mobile-menu" aria-label="Open menu" onClick={() => setMobile(true)}><Menu /></button>
      <div className="crumb">Health Institute <span>/</span> {NAV.find(([h]) => active(h))?.[1] ?? (path === '/notifications' ? 'Notifications' : 'Account')}</div>
      <div className="top-actions">{can('patient.read') && <form className="search" role="search" onSubmit={e => { e.preventDefault(); router.push(`/patients?q=${encodeURIComponent(q)}`); }}><Search size={16} /><input aria-label="Search patients" placeholder="Search patients, then press Enter" value={q} onChange={e => setQ(e.target.value)} /></form>}
        <Link className="bell" href="/notifications" aria-label={`Notifications, ${bell?.unread ?? 0} unread`}><Bell size={19} />{bell?.unread > 0 && <em>{bell.unread > 99 ? '99+' : bell.unread}</em>}</Link><span className="avatar">{initials}</span><div className="doctor"><b>{me.fullName}</b><small>{me.role}{me.department ? ` · ${me.department}` : ''}</small></div></div></header>
      <div className="content">{notice && <div className="notice" role="status"><Activity size={16} />{notice}<button aria-label="Dismiss" onClick={() => setNotice('')}><X size={15} /></button></div>}
        {me.mustChangePassword ? <ChangePassword forced /> : children}
        <footer>VITALS · Versatile Informatics and Triage-Accelerated Lifesaving System <span>Not validated for clinical use</span></footer></div></main>
  </div></AppContext.Provider>;
}
