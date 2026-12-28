'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  constructor(message: string, public status: number, public data: any) { super(message); }
}

export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, { method, cache: 'no-store', headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined, body: isForm ? body : body ? JSON.stringify(body) : undefined });
  } catch { throw new ApiError('Cannot reach the server. Check your connection and try again.', 0, {}); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith('auth/') && !path.startsWith('portal/auth/')) { window.location.href = path.startsWith('portal/') ? '/portal/login' : '/login'; }
  if (!res.ok) throw new ApiError(data.error || 'The request failed.', res.status, data);
  return data;
}

/** Loads a path and reloads on demand. A null path loads nothing. Late replies to old requests are ignored. */
export function useApi<T = any>(path: string | null, refreshMs?: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const seq = useRef(0);
  const reload = useCallback(async () => {
    if (!path) { setData(null); return; }
    const n = ++seq.current;
    try { const d = await api<T>(path); if (n === seq.current) { setData(d); setError(''); } }
    catch (e: any) { if (n === seq.current) setError(e.message); }
  }, [path]);
  useEffect(() => {
    reload();
    const timer = refreshMs ? setInterval(() => { if (!document.hidden) reload(); }, refreshMs) : undefined;
    return () => { seq.current++; clearInterval(timer); };
  }, [reload, refreshMs]);
  return { data, error, reload };
}

const TZ = 'Asia/Manila';
export const fmtDate = (d?: string | null) => d ? new Date(d).toLocaleDateString('en-PH', { timeZone: TZ, year: 'numeric', month: 'short', day: 'numeric' }) : '—';
export const fmtTime = (d?: string | null) => d ? new Date(d).toLocaleTimeString('en-PH', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }) : '—';
export const fmtDateTime = (d?: string | null) => d ? `${fmtDate(d)}, ${fmtTime(d)}` : '—';
export const todayStr = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
export const clock = (t: string) => { const [h, m] = t.split(':'); return `${Number(h) % 12 || 12}:${m} ${Number(h) < 12 ? 'AM' : 'PM'}`; };
export const peso = (v: string | number) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Number(v));
export const label = (s: string) => { const t = s.replace(/_/g, ' ').toLowerCase(); return t[0].toUpperCase() + t.slice(1); };
export const fullName = (p: any) => [p.firstName, p.middleName, p.lastName, p.suffix].filter(Boolean).join(' ');
export function age(birth: string) {
  const [y, m, d] = birth.slice(0, 10).split('-').map(Number), [ty, tm, td] = todayStr().split('-').map(Number);
  const months = (ty - y) * 12 + tm - m - (td < d ? 1 : 0);
  return months < 24 ? `${months} mo` : `${Math.floor(months / 12)} yrs`;
}
export const bp = (v: any) => v.systolic ? `${v.systolic}/${v.diastolic}` : '—';
