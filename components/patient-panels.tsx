'use client';
import { useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import { api, fmtDateTime, fmtDate, useApi } from '@/lib/client';
import { Action, Area, Form, Info, Input, Modal, Panel, Select, Table, Tag } from './ui';

export function EmergencyAccess({ patientId, onDone }: { patientId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  return <Panel className="locked"><LockKeyhole /><div><h2>You are not on this patient&apos;s care team</h2><p className="muted">Clinical records are hidden. Ask a care team physician or the institute administrator to add you.</p></div><button className="danger" onClick={() => setOpen(true)}>Emergency access</button>
    {open && <Modal title="Emergency access" sub="Opens the chart for 8 hours. Your name and reason go to the auditors." onClose={() => setOpen(false)}><Form danger submit="Open the chart" onCancel={() => setOpen(false)} onSubmit={async d => { await api(`patients/${patientId}/care-team`, 'PUT', d); setOpen(false); onDone(); }}><Area label="What is the emergency?" name="reason" minLength={10} required /></Form></Modal>}</Panel>;
}

export function CareTeam({ patientId, team, canManage, onDone }: { patientId: string; team: any[]; canManage: boolean; onDone: (m: string) => void }) {
  const [open, setOpen] = useState(false), { data } = useApi(open ? `patients/${patientId}/care-team` : null);
  return <><div className="panel-head"><p>The treating physician, booked providers and today&apos;s nurses have access without being listed here.</p>{canManage && <button className="outline" onClick={() => setOpen(true)}>Add member</button>}</div>
    <Table head={['Name', 'Role', 'Added', 'Reason', '']} empty="No one has been added.">{team.map(m => <tr key={m.id}><td><b>{m.user.fullName}</b>{m.emergency && <small className="warn">Emergency, until {fmtDateTime(m.expiresAt)}</small>}</td><td>{m.user.role.name}</td><td>{fmtDate(m.createdAt)}</td><td className="wrap">{m.reason ?? '—'}</td><td>{canManage && <Action confirm={`Remove ${m.user.fullName} from the care team?`} run={async () => { await api(`patients/${patientId}/care-team`, 'DELETE', { memberId: m.id }); onDone('Care team updated.'); }}>Remove</Action>}</td></tr>)}</Table>
    {open && data && <Modal title="Add to care team" onClose={() => setOpen(false)}><Form submit="Add" onCancel={() => setOpen(false)} onSubmit={async d => { await api(`patients/${patientId}/care-team`, 'POST', d); setOpen(false); onDone('Care team updated.'); }}><Select full label="Staff member" name="userId" required blank="Choose" options={data.staff.map((s: any) => [s.id, `${s.fullName} (${s.role.name})`])} /><Input full label="Reason" name="reason" placeholder="Referral, shared care" /></Form></Modal>}</>;
}

export function Coverages({ patientId, list, onDone }: { patientId: string; list: any[]; onDone: (m: string) => void }) {
  const [open, setOpen] = useState(false), { data } = useApi(open ? 'payers' : null);
  return <><div className="right"><button className="outline" onClick={() => setOpen(true)}>Add coverage</button></div>
    <Table head={['Payer', 'Member number', 'Relationship', 'Valid until', '']} empty="No coverage on file.">{list.map(c => <tr key={c.id}><td><b>{c.payer.name}</b></td><td>{c.memberNo}</td><td>{c.relationship}</td><td>{c.validUntil?.slice(0, 10) ?? 'No end date'}</td><td><Action confirm="Remove this coverage?" run={async () => { await api(`patients/${patientId}/coverages`, 'DELETE', { coverageId: c.id }); onDone('Coverage removed.'); }}>Remove</Action></td></tr>)}</Table>
    {open && data && <Modal title="Add coverage" onClose={() => setOpen(false)}><Form submit="Save" onCancel={() => setOpen(false)} onSubmit={async d => { await api(`patients/${patientId}/coverages`, 'POST', d); setOpen(false); onDone('Coverage added.'); }}><Select full label="Payer" name="payerId" required blank="Choose" options={data.payers.filter((p: any) => p.active).map((p: any) => [p.id, p.name])} /><Input label="Member number" name="memberNo" required /><Select label="Patient is the" name="relationship" options={['Member', 'Dependent']} /><Input label="Valid until" name="validUntil" type="date" /></Form></Modal>}</>;
}

export function PortalAccess({ patientId, portal, onDone }: { patientId: string; portal: any; onDone: () => void }) {
  const [code, setCode] = useState<any>(null), on = portal?.active && portal.email;
  const waiting = portal?.active && portal.activationExpires && new Date(portal.activationExpires) > new Date();
  return <><div className="detail-grid"><Info label="Status" value={<Tag s={on || waiting ? 'ACTIVE' : 'DISABLED'}>{waiting ? 'Code issued' : on ? 'Active' : 'No access'}</Tag>} /><Info label="Portal email" value={portal?.email} /><Info label="Last sign-in" value={portal?.lastLoginAt && fmtDateTime(portal.lastLoginAt)} /></div>
    <p className="hint">Check the patient&apos;s ID before giving them a code. A new code replaces the old password and signs the patient out.</p>
    <div className="actions start"><Action className="outline" confirm={on ? 'Reset this patient\'s portal access and issue a new code?' : 'Issue a code? Check the patient\'s ID first.'} run={async () => { setCode(await api(`patients/${patientId}/portal`, 'POST', {})); onDone(); }}>{on ? 'Reset access' : 'Issue activation code'}</Action>{portal?.active && <Action confirm="Turn off portal access?" run={async () => { await api(`patients/${patientId}/portal`, 'DELETE'); setCode(null); onDone(); }}>Turn off access</Action>}</div>
    {code && <Modal title="Activation code" sub="Shown once. Valid for 72 hours." onClose={() => setCode(null)}><div className="code">{code.code}</div><p>The patient opens <b>{window.location.origin}/portal/login</b>, chooses &quot;Activate access&quot;, and enters patient number <b>{code.patientNo}</b> with this code.</p></Modal>}</>;
}
