'use client';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { TriangleAlert, X } from 'lucide-react';
import { age, api, ApiError, fullName, label, useApi } from '@/lib/client';

export type Me = { fullName: string; role: string; department: string | null; permissions: string[]; mustChangePassword: boolean };
export const AppContext = createContext<{ me: Me; can: (p: string) => boolean; notify: (msg: string) => void }>(null!);
export const useApp = () => useContext(AppContext);

export function Heading({ title, sub, eyebrow, children }: { title: string; sub?: string; eyebrow?: string; children?: React.ReactNode }) {
  return <div className="page-heading"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div><div className="actions">{children}</div></div>;
}
export function Panel({ title, sub, actions, children, className = '' }: { title?: string; sub?: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>{title && <div className="panel-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{actions}</div>}{children}</section>;
}
export function Stat({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: React.ReactNode; hint?: string }) {
  return <div className="stat"><div className="stat-icon">{icon}</div><div><small>{label}</small><strong>{value}</strong><span>{hint}</span></div></div>;
}
export const Info = ({ label, value }: { label: string; value?: React.ReactNode }) => <div className="info"><small>{label}</small><b>{value || 'Not recorded'}</b></div>;
export const Empty = ({ children }: { children: React.ReactNode }) => <div className="empty-state">{children}</div>;
export const ErrorBox = ({ children }: { children: React.ReactNode }) => children ? <div className="error-box" role="alert"><TriangleAlert size={16} /><span>{children}</span></div> : null;

const COLORS: Record<string, string> = {
  green: 'COMPLETED VERIFIED SIGNED PAID DISPENSED ACTIVE NORMAL SUCCESS CONFIRMED APPROVED ACCEPTED SENT', orange: 'REQUESTED RESULTED PARTIALLY_PAID UNPAID PENDING ABNORMAL AMENDED COLLECTED PARTIALLY_DISPENSED UNSPECIFIED REFUNDED DRAFT',
  red: 'CANCELLED NO_SHOW VOID REJECTED DISABLED CRITICAL DENIED FAILED LOCKED DECEASED ',
};
export function Tag({ s, children }: { s: string; children?: React.ReactNode }) {
  const color = Object.keys(COLORS).find(c => COLORS[c].split(' ').includes(s)) ?? 'blue';
  return <span className={`tag ${color}`}>{children ?? label(s)}</span>;
}

export function Table({ head, children, empty }: { head: string[]; children: React.ReactNode[]; empty: string }) {
  if (!children.length) return <Empty>{empty}</Empty>;
  return <div className="table-wrap"><table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
export const PatientCell = ({ p }: { p: any }) => <td><b>{fullName(p)}</b><small>{p.patientNo} · {age(p.birthDate)} · {p.sexAtBirth}</small></td>;

export function Modal({ title, sub, onClose, children, wide }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className={`modal ${wide ? 'wide' : ''}`} onCancel={e => { e.preventDefault(); onClose(); }}>
    <div className="modal-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X /></button></div>{children}
  </dialog>;
}

/** Collects named inputs, submits them, and shows the server's error next to the button. */
export function Form({ onSubmit, submit, onCancel, children, danger }: { onSubmit: (data: Record<string, any>, raw: FormData) => Promise<unknown>; submit: string; onCancel?: () => void; children?: React.ReactNode; danger?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [ready, setReady] = useState(false);
  // Until the script is running, a submit would be a plain browser submit that could put passwords in the URL.
  useEffect(() => setReady(true), []);
  return <form method="post" onSubmit={async e => {
    e.preventDefault();
    const raw = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try { await onSubmit(Object.fromEntries(raw), raw); } catch (err: any) { setError(err.message); } finally { setBusy(false); }
  }}><div className="form-grid">{children}</div><ErrorBox>{error}</ErrorBox>
    <div className="modal-actions">{onCancel && <button type="button" className="outline" onClick={onCancel}>Cancel</button>}<button className={danger ? 'danger' : 'primary'} disabled={busy || !ready}>{busy ? 'Saving…' : submit}</button></div></form>;
}
type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { label: string; full?: boolean };
export const Input = ({ label, full, ...p }: InputProps) => <label className={full ? 'full' : ''}><span>{label}{p.required && <i className="req"> *</i>}</span><input {...p} /></label>;
export const Area = ({ label, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) => <label className="full"><span>{label}{p.required && <i className="req"> *</i>}</span><textarea rows={3} {...p} /></label>;
export const Select = ({ label, full, options, blank, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string; full?: boolean; blank?: string; options: (string | [string, string])[] }) =>
  <label className={full ? 'full' : ''}><span>{label}{p.required && <i className="req"> *</i>}</span><select {...p}>{blank !== undefined && <option value="">{blank}</option>}{options.map(o => { const [v, t] = typeof o === 'string' ? [o, o] : o; return <option key={v} value={v}>{t}</option>; })}</select></label>;

/** A button that runs a request once and reports the outcome. */
export function Action({ run, children, className = 'text-btn', confirm }: { run: () => Promise<unknown>; children: React.ReactNode; className?: string; confirm?: string }) {
  const [busy, setBusy] = useState(false); const { notify } = useApp();
  return <button type="button" className={className} disabled={busy} onClick={async () => {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true); try { await run(); } catch (e: any) { notify(e.message); } finally { setBusy(false); }
  }}>{children}</button>;
}

/** Asks for a reason, then runs the request. */
export function ReasonModal({ title, submit, onSubmit, onClose }: { title: string; submit: string; onSubmit: (reason: string) => Promise<unknown>; onClose: () => void }) {
  return <Modal title={title} onClose={onClose}><Form submit={submit} danger onCancel={onClose} onSubmit={async d => { await onSubmit(d.reason); onClose(); }}><Area label="Reason" name="reason" required /></Form></Modal>;
}

export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function PatientPicker({ value, onChange }: { value: any; onChange: (p: any) => void }) {
  const [q, setQ] = useState(''); const term = useDebounced(q);
  const { data } = useApi(!value && term.trim().length > 1 ? `patients?q=${encodeURIComponent(term)}` : null);
  if (value) return <div className="full picked"><div><b>{fullName(value)}</b><small>{value.patientNo} · born {value.birthDate.slice(0, 10)}</small></div><button type="button" className="text-btn" onClick={() => onChange(null)}>Change</button></div>;
  return <div className="full picker"><Input label="Patient" required value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name, number or phone" autoComplete="off" />
    {data && <ul>{data.patients.slice(0, 6).map((p: any) => <li key={p.id}><button type="button" onClick={() => { onChange(p); setQ(''); }}><b>{fullName(p)}</b><small>{p.patientNo} · born {p.birthDate.slice(0, 10)}</small></button></li>)}{!data.patients.length && <li className="muted">No matching patients.</li>}</ul>}</div>;
}
export const Allergies = ({ list }: { list: any[] }) => <div className={`allergy ${list.length ? 'alert' : ''}`}><TriangleAlert size={15} />{list.length ? <span><b>Allergies:</b> {list.map(a => `${a.substance}${a.reaction ? ` (${a.reaction})` : ''}${a.severity ? `, ${a.severity.toLowerCase()}` : ''}`).join('; ')}</span> : <span>No allergies recorded. Confirm with the patient.</span>}</div>;
export const Pager = ({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) => pages > 1 ? <div className="pager"><button className="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button><span>Page {page} of {pages}</span><button className="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button></div> : null;
export { api, ApiError };
