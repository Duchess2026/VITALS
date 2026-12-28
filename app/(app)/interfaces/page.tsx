'use client';
import { useState } from 'react';
import { Action, Empty, ErrorBox, Form, Heading, Input, Modal, Panel, Table, Tag, useApp } from '@/components/ui';
import { api, fmtDateTime, label, useApi } from '@/lib/client';

const SCOPES: Record<string, string> = { 'fhir.read': 'Read records over FHIR', 'lab.write': 'Send laboratory results' };

export default function Interfaces() {
  const { notify } = useApp(), { data, error, reload } = useApi('admin/interfaces'), [add, setAdd] = useState(false), [key, setKey] = useState('');
  if (!data) return error ? <ErrorBox>{error}</ErrorBox> : <Empty>Loading…</Empty>;
  const state = (on: boolean) => <Tag s={on ? 'ACTIVE' : 'DISABLED'}>{on ? 'Configured' : 'Not configured'}</Tag>;
  return <><Heading title="Interfaces" sub="Connections to other systems."><button className="primary" onClick={() => setAdd(true)}>Add connection</button></Heading>
    <Panel title="Connected systems" sub="Each key reaches every patient's data for its permissions, so give each system its own."><Table head={['Name', 'Permissions', 'Last used', 'Status', '']} empty="No connections.">{data.clients.map((c: any) => <tr key={c.id}><td><b>{c.name}</b></td><td>{c.scopes.map((s: string) => SCOPES[s]).join(', ')}</td><td>{fmtDateTime(c.lastUsedAt)}</td><td><Tag s={c.active ? 'ACTIVE' : 'DISABLED'} /></td><td><Action run={async () => { await api(`admin/interfaces/${c.id}`, 'PATCH', { active: !c.active }); reload(); }}>{c.active ? 'Disable' : 'Enable'}</Action></td></tr>)}</Table></Panel>
    <Panel title="Services" sub="Set these in the .env file, then restart" actions={<Action className="outline" run={async () => { const r = await api('admin/interfaces', 'PUT', {}); notify(`${r.reminders} reminders created, ${r.sent} messages sent.`); reload(); }}>Send reminders now</Action>}>
      <div className="dept-row"><div><b>Email and SMS gateway</b><small>{data.outbox.map((o: any) => `${o.count} ${label(o.status).toLowerCase()}`).join(', ') || 'No messages yet'}</small></div>{state(data.configured.messaging)}</div><div className="dept-row"><div><b>PACS search (DICOMweb)</b><small>Links images to orders by accession number</small></div>{state(data.configured.pacs)}</div><div className="dept-row"><div><b>Image viewer</b><small>Opens linked studies</small></div>{state(data.configured.viewer)}</div></Panel>
    <Panel title="Laboratory messages" sub="The last 50 HL7 messages"><Table head={['Received', 'From', 'Message ID', 'Status', 'Problem']} empty="No messages.">{data.messages.map((m: any) => <tr key={m.id}><td>{fmtDateTime(m.receivedAt)}</td><td>{m.client.name}</td><td>{m.controlId}</td><td><Tag s={m.status} /></td><td className="wrap">{m.error ?? '—'}</td></tr>)}</Table></Panel>
    {add && <Modal title="Add connection" onClose={() => setAdd(false)}><Form submit="Create key" onCancel={() => setAdd(false)} onSubmit={async (d, raw) => { const r = await api('admin/interfaces', 'POST', { name: d.name, scopes: raw.getAll('scope') }); setAdd(false); setKey(r.key); reload(); }}><Input full label="System name" name="name" required placeholder="Hematology analyser" /><div className="full">{Object.entries(SCOPES).map(([k, t]) => <label className="check charge" key={k}><input type="checkbox" name="scope" value={k} /> {t}</label>)}</div></Form></Modal>}
    {key && <Modal title="Interface key" sub="Copy it now. It cannot be shown again." onClose={() => setKey('')}><div className="code small">{key}</div></Modal>}</>;
}
