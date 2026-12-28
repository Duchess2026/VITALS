'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import { BookingForm } from '@/components/booking-form';
import { Action, Empty, ErrorBox, Form, Heading, Input, Modal, Panel, PatientCell, Select, Table, Tag, useApp } from '@/components/ui';
import { api, fmtTime, fullName, todayStr, useApi } from '@/lib/client';

const toInput = (iso: string) => new Date(new Date(iso).getTime() + 8 * 3600_000).toISOString();

export default function Appointments() {
  const { can, notify } = useApp();
  const [date, setDate] = useState(useSearchParams().get('date') || todayStr()), [dept, setDept] = useState(''), [add, setAdd] = useState(false), [move, setMove] = useState<any>(null);
  const { data: look } = useApi('lookups'), { data, error, reload } = useApi(date ? `appointments?date=${date}&departmentId=${dept}` : null, 30_000);
  const set = (a: any, status: string, msg: string) => async () => { await api(`appointments/${a.id}`, 'PATCH', { status }); notify(`${fullName(a.patient)} ${msg}.`); reload(); };
  const queue = (data?.appointments ?? []).filter((a: any) => ['CHECKED_IN', 'IN_CONSULTATION'].includes(a.status)).sort((a: any, b: any) => a.department.name.localeCompare(b.department.name) || a.queueNo - b.queueNo);
  const isToday = date === todayStr();
  return <><Heading title="Appointments" sub="Book visits, check patients in and follow the queue.">{can('appointment.write') && <button className="primary" onClick={() => setAdd(true)}><Plus size={17} /> New appointment</button>}</Heading>
    <div className="filters"><Input label="Date" type="date" value={date} onChange={e => setDate(e.target.value)} />{look && <Select label="Department" value={dept} blank="All departments" onChange={e => setDept(e.target.value)} options={look.departments.filter((d: any) => d.isClinical).map((d: any) => [d.id, d.name])} />}</div><ErrorBox>{error}</ErrorBox>
    <Panel title="Schedule">{!data ? <Empty>{date ? 'Loading…' : 'Choose a date.'}</Empty> : <Table head={['Time', 'Patient', 'Department', 'Reason', 'Status', '']} empty="No appointments on this day.">{data.appointments.map((a: any) => <tr key={a.id}><td><b>{fmtTime(a.startsAt)}</b>{a.walkIn && <small>Walk-in</small>}{a.requestedOnline && <small>Online request</small>}</td><PatientCell p={a.patient} /><td>{a.department.name}<small>{a.provider?.fullName ?? 'Any provider'}</small></td><td className="wrap">{a.reason ?? '—'}</td><td><Tag s={a.status} /></td><td className="row-actions">{can('appointment.write') && <>
      {a.status === 'REQUESTED' && <Action run={set(a, 'CONFIRMED', 'confirmed')}>Confirm</Action>}{isToday && ['REQUESTED', 'CONFIRMED'].includes(a.status) && <Action run={set(a, 'CHECKED_IN', 'checked in')}>Check in</Action>}
      {['REQUESTED', 'CONFIRMED'].includes(a.status) && <button className="text-btn" onClick={() => setMove(a)}>Reschedule</button>}{a.status === 'CONFIRMED' && <Action run={set(a, 'NO_SHOW', 'marked as no-show')} confirm="Mark this patient as a no-show?">No-show</Action>}
      {['REQUESTED', 'CONFIRMED', 'CHECKED_IN'].includes(a.status) && <Action run={set(a, 'CANCELLED', 'cancelled')} confirm={`Cancel the appointment for ${fullName(a.patient)}?`}>Cancel</Action>}</>}</td></tr>)}</Table>}</Panel>
    {isToday && <Panel title="Queue" sub="Patients who have checked in">{queue.length ? queue.map((a: any) => <div className="appointment" key={a.id}><div className="time">No. {a.queueNo}</div><div><b>{fullName(a.patient)}</b><small>{a.department.name} · {a.provider?.fullName ?? 'Any provider'} · {a.vitals.length ? 'Triage done' : 'Awaiting triage'}</small></div><Tag s={a.status} /></div>) : <Empty>No one is waiting.</Empty>}</Panel>}
    {add && <BookingForm onClose={() => setAdd(false)} onSaved={m => { setAdd(false); notify(m); reload(); }} />}
    {move && look && <Modal title="Reschedule" sub={fullName(move.patient)} onClose={() => setMove(null)}><Form submit="Save new time" onCancel={() => setMove(null)} onSubmit={async d => { await api(`appointments/${move.id}`, 'PATCH', d); setMove(null); notify('Appointment rescheduled.'); reload(); }}><Input label="Date" name="date" type="date" min={todayStr()} defaultValue={toInput(move.startsAt).slice(0, 10)} required /><Input label="Time" name="time" type="time" defaultValue={toInput(move.startsAt).slice(11, 16)} required /><Select full label="Provider" name="providerId" blank="Any available" defaultValue={move.providerId ?? ''} options={look.providers.filter((p: any) => p.departmentId === move.departmentId || p.id === move.providerId).map((p: any) => [p.id, p.fullName])} /></Form></Modal>}
  </>;
}
