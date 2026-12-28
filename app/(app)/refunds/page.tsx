'use client';
import { useState } from 'react';
import { Action, Empty, ErrorBox, Heading, Panel, PatientCell, ReasonModal, Table, Tag, useApp } from '@/components/ui';
import { api, fmtDateTime, peso, useApi } from '@/lib/client';

export default function Refunds() {
  const { can, notify } = useApp(), { data, error, reload } = useApi('refunds', 30_000), [rej, setRej] = useState<any>(null);
  const decide = async (r: any, body: object, msg: string) => { await api(`refunds/${r.id}`, 'PATCH', body); notify(msg); reload(); };
  return <><Heading title="Refunds" sub="Requested by the cashier, decided by an institute administrator." /><ErrorBox>{error}</ErrorBox><Panel>{!data ? <Empty>Loading…</Empty> : <Table head={['Requested', 'Patient', 'Payment', 'Refund', 'Reason', 'Status', '']} empty="No refunds.">{data.refunds.map((r: any) => <tr key={r.id}><td>{fmtDateTime(r.requestedAt)}<small>{r.requestedBy.fullName}</small></td><PatientCell p={r.payment.invoice.patient} /><td>{r.payment.invoice.invoiceNo}<small>{r.payment.method}, {peso(r.payment.amount)}</small></td><td><b>{peso(r.amount)}</b></td><td className="wrap">{r.reason}</td><td><Tag s={r.status} /><small>{r.decidedBy?.fullName}</small><small>{r.decisionNote}</small></td><td className="row-actions">{can('refund.approve') && r.status === 'REQUESTED' && <><Action confirm={`Approve a refund of ${peso(r.amount)}?`} run={() => decide(r, { decision: 'APPROVED' }, 'Refund approved. The cashier can return the money.')}>Approve</Action><button className="text-btn" onClick={() => setRej(r)}>Reject</button></>}</td></tr>)}</Table>}</Panel>
    {rej && <ReasonModal title="Reject refund" submit="Reject" onClose={() => setRej(null)} onSubmit={note => decide(rej, { decision: 'REJECTED', note }, 'Refund rejected.')} />}</>;
}
