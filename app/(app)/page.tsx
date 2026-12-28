'use client';
import Link from 'next/link';
import { CalendarDays, CreditCard, FlaskConical, Pill, Stethoscope, Users } from 'lucide-react';
import { Empty, ErrorBox, Heading, Panel, PatientCell, Stat, Table, Tag, useApp } from '@/components/ui';
import { fmtDateTime, fullName, useApi } from '@/lib/client';

const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

export default function Overview() {
  const { me, can } = useApp();
  const { data, error } = useApi('dashboard', 30_000);
  const now = new Date(), hour = Number(now.toLocaleString('en-GB', { timeZone: 'Asia/Manila', hour: '2-digit', hour12: false }));
  const s = data?.stats, max = Math.max(1, ...(data?.flow ?? []).flatMap((f: any) => [f.checkedIn, f.completed]));
  return <>
    <Heading eyebrow={now.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).toUpperCase()}
      title={`Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${me.fullName}`} sub="Here is what is happening at your health institute today." />
    <ErrorBox>{error}</ErrorBox>
    {!data ? !error && <Empty>Loading…</Empty> : <>
      <div className="stats">
        <Stat icon={<Users />} label="Registered patients" value={s.patients} hint="All patient profiles" />
        <Stat icon={<CalendarDays />} label="Today's appointments" value={s.appointments} hint={`${s.unconfirmed} awaiting confirmation`} />
        <Stat icon={<Stethoscope />} label="Consultations today" value={s.consultations} hint={`${s.inProgress} in progress`} />
        <Stat icon={<FlaskConical />} label="Pending lab orders" value={s.lab} hint={`${s.labToVerify} to verify`} />
        <Stat icon={<FlaskConical />} label="Pending imaging" value={s.imaging} hint="Not yet released" />
        <Stat icon={<Pill />} label="To dispense" value={s.rx} hint="Signed prescriptions" />
        <Stat icon={<CreditCard />} label="Open invoices" value={s.unpaid} hint="Unpaid or partly paid" />
      </div>
      <div className="two-col">
        <Panel title="Patient activity" sub="Check-ins and completed visits by hour, today"><div className="chart">{data.flow.map((f: any) => <div className="bar-group" key={f.hour} title={`${hourLabel(f.hour)}: ${f.checkedIn} checked in, ${f.completed} completed`}><div className="bars"><i style={{ height: `${f.checkedIn / max * 100}%` }} /><i style={{ height: `${f.completed / max * 100}%` }} /></div><small>{hourLabel(f.hour)}</small></div>)}</div>
          <div className="legend"><span><i className="dot blue-dot" /> Checked in</span><span><i className="dot teal-dot" /> Completed</span></div></Panel>
        <Panel title="Department queues" sub="Patients here now">{data.departments.map((d: any) => <div className="dept-row" key={d.id}><div><b>{d.name}</b><small>{d.inConsultation} in consultation</small></div><span className={`tag ${d.waiting ? 'orange' : 'green'}`}>{d.waiting} waiting</span></div>)}</Panel>
      </div>
      {data.results && <Panel title="Your released results" sub="Tests you ordered, verified in the last 7 days"><Table head={['Patient', 'Test', 'Released', 'Result', '']} empty="No results yet.">{data.results.map((o: any) => <tr key={o.id}><PatientCell p={o.encounter.patient} /><td>{o.description}</td><td>{fmtDateTime(o.results[0]?.verifiedAt)}</td><td><Tag s={o.results[0]?.interpretation} /></td><td><Link className="text-btn" href={`/consultations/${o.encounterId}`}>Open note</Link></td></tr>)}</Table></Panel>}
      {data.recent && <Panel title="Recent patients" sub="Latest registrations and profile updates" actions={<Link className="text-btn" href="/patients">View all patients</Link>}><Table head={['Patient', 'Department', 'Updated', '']} empty="No patients yet.">{data.recent.map((p: any) => <tr key={p.id}><PatientCell p={p} /><td>{p.department?.name ?? '—'}</td><td>{fmtDateTime(p.updatedAt)}</td><td>{can('patient.read') && <Link className="text-btn" aria-label={`Open ${fullName(p)}`} href={`/patients/${p.id}`}>Open</Link>}</td></tr>)}</Table></Panel>}
    </>}
  </>;
}
