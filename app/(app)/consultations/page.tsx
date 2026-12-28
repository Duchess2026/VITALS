'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Action, Empty, ErrorBox, Form, Heading, Modal, Panel, PatientCell, PatientPicker, Table, Tag } from '@/components/ui';
import { api, fmtDateTime, fmtTime, useApi } from '@/lib/client';

export default function Consultations() {
  const router = useRouter(), { data, error } = useApi('encounters', 30_000), [pick, setPick] = useState(false), [who, setWho] = useState<any>(null);
  const start = async (body: object) => router.push(`/consultations/${(await api('encounters', 'POST', body)).id}`);
  const notes = (list: any[], empty: string) => <Table head={['Patient', 'Department', 'Started', 'Status', '']} empty={empty}>{list.map(e => <tr key={e.id}><PatientCell p={e.patient} /><td>{e.department.name}</td><td>{fmtDateTime(e.startedAt)}</td><td><Tag s={e.status} /></td><td><Link className="text-btn" href={`/consultations/${e.id}`}>{e.signedAt ? 'Open' : 'Continue'}</Link></td></tr>)}</Table>;
  return <><Heading title="Consultations" sub="Your waiting patients and notes."><button className="outline" onClick={() => setPick(true)}>Start without appointment</button></Heading><ErrorBox>{error}</ErrorBox>{!data ? !error && <Empty>Loading…</Empty> : <>
    <Panel title="Waiting for you"><Table head={['Queue', 'Patient', 'Reason', 'Checked in', 'Triage', '']} empty="No one is waiting.">{data.waiting.map((a: any) => <tr key={a.id}><td><b>No. {a.queueNo}</b></td><PatientCell p={a.patient} /><td className="wrap">{a.reason ?? '—'}</td><td>{fmtTime(a.checkedInAt)}</td><td>{a.vitals.length ? 'Done' : 'Not yet'}</td><td><Action className="primary" run={() => start({ appointmentId: a.id })}>Start</Action></td></tr>)}</Table></Panel>
    <Panel title="Open notes" sub="Not signed yet">{notes(data.open, 'No open notes.')}</Panel><Panel title="Recently signed">{notes(data.signed, 'No signed notes yet.')}</Panel></>}
    {pick && <Modal title="Start a consultation" onClose={() => setPick(false)}><Form submit="Start" onCancel={() => setPick(false)} onSubmit={async () => { if (!who) throw new Error('Choose a patient.'); await start({ patientId: who.id }); }}><PatientPicker value={who} onChange={setWho} /></Form></Modal>}</>;
}
