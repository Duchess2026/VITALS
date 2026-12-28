'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Empty, ErrorBox, Heading, Input, Pager, Panel, Select, Table, Tag, useDebounced } from '@/components/ui';
import { fmtDateTime, useApi } from '@/lib/client';

export default function Audit() {
  const [q, setQ] = useState(useSearchParams().get('q') || ''), [date, setDate] = useState(''), [outcome, setOutcome] = useState(''), [page, setPage] = useState(1);
  const { data, error } = useApi(`audit?q=${encodeURIComponent(useDebounced(q))}&date=${date}&outcome=${outcome}&page=${page}`);
  const on = (f: (v: string) => void) => (e: any) => { f(e.target.value); setPage(1); };
  return <><Heading title="Audit log" sub="Entries cannot be changed or deleted." /><div className="filters"><Input label="Person, action or record ID" value={q} onChange={on(setQ)} /><Input label="Date" type="date" value={date} onChange={on(setDate)} /><Select label="Outcome" blank="Any" value={outcome} onChange={on(setOutcome)} options={[['SUCCESS', 'Success'], ['DENIED', 'Denied'], ['FAILED', 'Failed'], ['LOCKED', 'Locked']]} /></div><ErrorBox>{error}</ErrorBox>
    <Panel>{!data ? <Empty>Loading…</Empty> : <><Table head={['When', 'Who', 'Action', 'Record', 'Outcome', 'Details']} empty="No matching entries.">{data.entries.map((e: any) => <tr key={e.id}><td>{fmtDateTime(e.createdAt)}</td><td>{e.actor?.fullName ?? (e.apiClientName ? `Interface: ${e.apiClientName}` : e.portalAccountId ? 'Patient portal' : 'Unknown')}</td><td><b>{e.action}</b></td><td>{e.resourceType}<small>{e.resourceId}</small></td><td><Tag s={e.outcome} /></td><td className="wrap"><small>{e.metadata ? JSON.stringify(e.metadata) : ''}</small></td></tr>)}</Table><Pager page={data.page} pages={data.pages} onPage={setPage} /></>}</Panel></>;
}
