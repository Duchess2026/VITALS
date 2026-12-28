'use client';
import { useState } from 'react';
import { CreditCard, Pill, Stethoscope, Users } from 'lucide-react';
import { Empty, ErrorBox, Heading, Input, Panel, Stat } from '@/components/ui';
import { label, peso, todayStr, useApi } from '@/lib/client';

const Bars = ({ rows, raw }: { rows: any[]; raw?: boolean }) => { const max = Math.max(1, ...rows.map(r => r.count)); return rows.length ? <>{rows.map(r => <div className="hbar" key={r.label}><span>{raw ? r.label : label(r.label)}</span><div><i style={{ width: `${r.count / max * 100}%` }} /></div><b>{r.count}{r.amount != null && ` · ${peso(r.amount)}`}</b></div>)}</> : <Empty>No data in this period.</Empty>; };

export default function Reports() {
  const [from, setFrom] = useState(todayStr().slice(0, 8) + '01'), [to, setTo] = useState(todayStr());
  const qs = `from=${from}&to=${to}`, { data: r, error } = useApi(from && to ? `reports?${qs}` : null);
  return <><Heading title="Reports" sub="Counts and collections, with no patient names."><a className="outline" href={`/api/reports?${qs}&format=csv`}>Export CSV</a></Heading><div className="filters"><Input label="From" type="date" value={from} onChange={e => setFrom(e.target.value)} /><Input label="To" type="date" value={to} onChange={e => setTo(e.target.value)} /></div><ErrorBox>{error}</ErrorBox>
    {!r ? !error && <Empty>Loading…</Empty> : <><div className="stats"><Stat icon={<Users />} label="New patients" value={r.newPatients} /><Stat icon={<Stethoscope />} label="Signed consultations" value={r.consultations} /><Stat icon={<Pill />} label="Medicines dispensed" value={r.dispensed} /><Stat icon={<CreditCard />} label="Collected" value={peso(r.collected)} hint={`${peso(r.invoiced)} invoiced, ${peso(r.refunded)} refunded`} /></div>
      <div className="two-col even"><Panel title="Appointments by status"><Bars rows={r.appointments} /></Panel><Panel title="Consultations by department"><Bars raw rows={r.byDepartment} /></Panel><Panel title="Top diagnoses"><Bars raw rows={r.diagnoses} /></Panel><Panel title="Tests ordered"><Bars rows={r.orders} /></Panel><Panel title="Claims"><Bars rows={r.claims} /></Panel><Panel title="Payments by method"><Bars raw rows={r.payments} /></Panel></div></>}</>;
}
