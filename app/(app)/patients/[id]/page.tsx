'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { PatientForm } from '@/components/patient-form';
import { VitalsForm } from '@/components/vitals-form';
import { CareTeam, Coverages, EmergencyAccess, PortalAccess } from '@/components/patient-panels';
import { BookingForm } from '@/components/booking-form';
import { Allergies, Empty, ErrorBox, Form, Heading, Info, Input, Modal, Panel, ReasonModal, Select, Table, Tag, useApp } from '@/components/ui';
import { age, api, bp, fmtDate, fmtDateTime, fullName, label, useApi } from '@/lib/client';

const DOC_TYPES = ['CONSENT', 'MEDICAL_CERTIFICATE', 'LAB_RESULT', 'IMAGING_REPORT', 'REFERRAL', 'APPOINTMENT_DOCUMENT', 'OTHER'];

export default function PatientPage() {
  const { id } = useParams<{ id: string }>(), { can, notify } = useApp();
  const { data, error, reload } = useApi(`patients/${id}`);
  const [tab, setTab] = useState('Summary'), [modal, setModal] = useState(''), [retire, setRetire] = useState<any>(null);
  if (!data) return error ? <ErrorBox>{error}</ErrorBox> : <Empty>Loading…</Empty>;
  const { patient: p, allergies, encounters, vitals, documents, appointments } = data;
  const tabs = ['Summary', appointments && 'Appointments', encounters && 'Consultations', encounters && 'Results', encounters && 'Medications', vitals && 'Vital signs', documents && 'Documents', data.careTeam && 'Care team', data.coverages && 'Insurance', can('patient.write') && 'Portal'].filter(Boolean);
  const done = (msg: string) => { setModal(''); notify(msg); reload(); };
  const results = encounters?.flatMap((e: any) => e.orders) ?? [], meds = encounters?.flatMap((e: any) => e.prescriptions) ?? [];
  return <><Heading title={fullName(p)} sub={`${p.patientNo} · ${age(p.birthDate)} · ${p.sexAtBirth} · born ${p.birthDate.slice(0, 10)}`}>
    {can('appointment.write') && <button className="outline" onClick={() => setModal('book')}>Book appointment</button>}{can('triage.write') && !data.chartLocked && <button className="outline" onClick={() => setModal('vitals')}>Record vitals</button>}
    {can('patient.write') && <button className="outline" onClick={() => setModal('edit')}>Edit details</button>}<button className="outline" onClick={() => window.print()}>Print</button></Heading>
    {data.chartLocked && <EmergencyAccess patientId={id} onDone={() => done('Emergency access granted for 8 hours. The auditors were notified.')} />}
    {allergies && <Allergies list={allergies} />}
    <Panel><div className="tabs" role="tablist">{tabs.map((t: any) => <button role="tab" aria-selected={tab === t} className={tab === t ? 'selected' : ''} onClick={() => setTab(t)} key={t}>{t}</button>)}</div>
      {tab === 'Summary' && <><div className="detail-grid"><Info label="Status" value={<Tag s={p.status} />} /><Info label="Contact number" value={p.phone} /><Info label="Email" value={p.email} /><Info label="Address" value={p.address} /><Info label="Department" value={p.department?.name} /><Info label="Civil status" value={p.civilStatus} /><Info label="Blood type" value={p.bloodType} /><Info label="PhilHealth" value={p.philHealthNo} /><Info label="Emergency contact" value={p.emergencyContact} /><Info label="Registered" value={fmtDate(p.createdAt)} /><Info label="Privacy notice accepted" value={p.privacyConsentAt && fmtDate(p.privacyConsentAt)} /></div>
        {allergies && <><div className="panel-head"><h2>Allergies</h2>{can('allergy.write') && <button className="outline" onClick={() => setModal('allergy')}>Add allergy</button>}</div><Table head={['Substance', 'Reaction', 'Severity', 'Recorded', '']} empty="No allergies recorded.">{allergies.map((a: any) => <tr key={a.id}><td><b>{a.substance}</b></td><td>{a.reaction ?? '—'}</td><td>{a.severity ?? '—'}</td><td>{fmtDate(a.createdAt)}</td><td>{can('allergy.write') && <button className="text-btn" onClick={() => setRetire(a)}>Remove</button>}</td></tr>)}</Table></>}</>}
      {tab === 'Appointments' && <Table head={['Date', 'Department', 'Provider', 'Status']} empty="No appointments.">{appointments.map((a: any) => <tr key={a.id}><td>{fmtDateTime(a.startsAt)}</td><td>{a.department.name}</td><td>{a.provider?.fullName ?? 'Any'}</td><td><Tag s={a.status} /></td></tr>)}</Table>}
      {tab === 'Consultations' && <Table head={['Date', 'Provider', 'Diagnoses', 'Status', '']} empty="No consultations.">{encounters.map((e: any) => <tr key={e.id}><td>{fmtDateTime(e.startedAt)}</td><td><b>{e.provider.fullName}</b><small>{e.department.name}</small></td><td className="wrap">{e.diagnoses.map((d: any) => d.description).join('; ') || '—'}</td><td><Tag s={e.status} /></td><td><Link className="text-btn" href={`/consultations/${e.id}`}>Open</Link></td></tr>)}</Table>}
      {tab === 'Results' && <Table head={['Ordered', 'Test', 'Result', 'Status']} empty="No tests ordered.">{results.map((o: any) => <tr key={o.id}><td>{fmtDate(o.orderedAt)}</td><td><b>{o.description}</b></td><td className="wrap pre">{o.results[0] ? <>{o.results[0].result} <Tag s={o.results[0].interpretation} /></> : 'Not released'}</td><td><Tag s={o.status} /></td></tr>)}</Table>}
      {tab === 'Medications' && <Table head={['Prescribed', 'Medicine', 'Directions', 'Quantity', 'Status']} empty="No medicines prescribed.">{meds.map((m: any) => <tr key={m.id}><td>{fmtDate(m.prescribedAt)}</td><td><b>{m.medication.genericName} {m.medication.strength}</b></td><td className="wrap">{[m.dose, m.route, m.frequency, m.duration].filter(Boolean).join(', ')}</td><td>{m.quantityDispensed > 0 ? `${m.quantityDispensed} of ${m.quantity}` : m.quantity}</td><td><Tag s={m.status} /></td></tr>)}</Table>}
      {tab === 'Vital signs' && <Table head={['Recorded', 'BP', 'Pulse', 'Resp', 'Temp °C', 'SpO₂ %', 'Weight kg', 'Pain', 'By']} empty="No vital signs.">{vitals.map((v: any) => <tr key={v.id}><td>{fmtDateTime(v.recordedAt)}</td><td>{bp(v)}</td><td>{v.heartRate ?? '—'}</td><td>{v.respRate ?? '—'}</td><td>{v.temperature ?? '—'}</td><td>{v.spo2 ?? '—'}</td><td>{v.weightKg ?? '—'}</td><td>{v.painScore ?? '—'}</td><td>{v.recordedBy.fullName}</td></tr>)}</Table>}
      {tab === 'Care team' && <CareTeam patientId={id} team={data.careTeam} canManage={data.canManageTeam} onDone={done} />}
      {tab === 'Insurance' && <Coverages patientId={id} list={data.coverages} onDone={done} />}
      {tab === 'Portal' && <PortalAccess patientId={id} portal={data.portal} onDone={reload} />}
      {tab === 'Documents' && <>{can('document.write') && <div className="right"><button className="outline" onClick={() => setModal('doc')}>Upload document</button></div>}<Table head={['Title', 'Type', 'Uploaded', 'Size', '']} empty="No documents.">{documents.map((d: any) => <tr key={d.id}><td><b>{d.title}</b></td><td>{label(d.type)}</td><td>{fmtDate(d.createdAt)}<small>{d.uploadedBy.fullName}</small></td><td>{Math.ceil(d.sizeBytes / 1024)} KB</td><td><a className="text-btn" href={`/api/documents/${d.id}`}>Download</a></td></tr>)}</Table></>}
    </Panel>
    {modal === 'edit' && <PatientForm patient={p} onClose={() => setModal('')} onSaved={() => done('Patient details saved.')} />}
    {modal === 'vitals' && <VitalsForm patient={p} onClose={() => setModal('')} onSaved={() => done('Vital signs recorded.')} />}
    {modal === 'book' && <BookingForm patient={p} onClose={() => setModal('')} onSaved={done} />}
    {modal === 'allergy' && <Modal title="Add allergy" onClose={() => setModal('')}><Form submit="Add allergy" onCancel={() => setModal('')} onSubmit={async d => { await api(`patients/${id}/allergies`, 'POST', d); done('Allergy recorded.'); }}><Input full label="Substance" name="substance" required placeholder="Use the generic name for medicines" /><Input label="Reaction" name="reaction" /><Select label="Severity" name="severity" options={['Unknown', 'Mild', 'Moderate', 'Severe']} /></Form></Modal>}
    {modal === 'doc' && <Modal title="Upload document" sub="PDF, PNG or JPEG, up to 10 MB" onClose={() => setModal('')}><Form submit="Upload" onCancel={() => setModal('')} onSubmit={async (_, raw) => { await api(`patients/${id}/documents`, 'POST', raw); done('Document uploaded.'); }}><Input full label="Title" name="title" required /><Select label="Type" name="type" options={DOC_TYPES.map(t => [t, label(t)])} /><Input label="File" name="file" type="file" accept=".pdf,.png,.jpg,.jpeg" required /></Form></Modal>}
    {retire && <ReasonModal title={`Remove ${retire.substance} allergy`} submit="Remove allergy" onClose={() => setRetire(null)} onSubmit={async reason => { await api(`allergies/${retire.id}`, 'DELETE', { reason }); done('Allergy removed.'); }} />}
  </>;
}
