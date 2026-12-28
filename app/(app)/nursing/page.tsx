'use client';
import { useState } from 'react';
import Link from 'next/link';
import { VitalsForm } from '@/components/vitals-form';
import { Empty, ErrorBox, Heading, Panel, PatientCell, Table, useApp } from '@/components/ui';
import { fmtTime, useApi } from '@/lib/client';

export default function Nursing() {
  const { notify } = useApp(), { data, error, reload } = useApi('appointments', 30_000), [sel, setSel] = useState<any>(null);
  const waiting = (data?.appointments ?? []).filter((a: any) => a.status === 'CHECKED_IN');
  const table = (list: any[], empty: string) => <Table head={['Queue', 'Patient', 'Department', 'Reason', 'Checked in', '']} empty={empty}>{list.map(a => <tr key={a.id}><td><b>No. {a.queueNo}</b></td><PatientCell p={a.patient} /><td>{a.department.name}</td><td className="wrap">{a.reason ?? '—'}</td><td>{fmtTime(a.checkedInAt)}</td><td className="row-actions"><button className="text-btn" onClick={() => setSel(a)}>Record vitals</button><Link className="text-btn" href={`/patients/${a.patientId}`}>Chart</Link></td></tr>)}</Table>;
  return <><Heading title="Nursing" sub="Triage patients who have checked in today." /><ErrorBox>{error}</ErrorBox>{!data ? !error && <Empty>Loading…</Empty> : <>
    <Panel title="Awaiting triage">{table(waiting.filter((a: any) => !a.vitals.length), 'Everyone checked in has been triaged.')}</Panel><Panel title="Ready for the physician">{table(waiting.filter((a: any) => a.vitals.length), 'No one yet.')}</Panel></>}
    {sel && <VitalsForm patient={sel.patient} appointmentId={sel.id} onClose={() => setSel(null)} onSaved={() => { setSel(null); notify('Vital signs recorded.'); reload(); }} />}</>;
}
