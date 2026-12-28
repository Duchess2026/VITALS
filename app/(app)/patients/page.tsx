'use client';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Plus } from 'lucide-react';
import { PatientForm } from '@/components/patient-form';
import { Empty, ErrorBox, Heading, Pager, Panel, PatientCell, Table, Tag, useApp, useDebounced } from '@/components/ui';
import { fmtDate, fullName, useApi } from '@/lib/client';

function Directory() {
  const { can } = useApp(), router = useRouter(), initial = useSearchParams().get('q') ?? '';
  const [q, setQ] = useState(initial), [page, setPage] = useState(1), [add, setAdd] = useState(false);
  useEffect(() => { setQ(initial); setPage(1); }, [initial]);
  const { data, error } = useApi(`patients?q=${encodeURIComponent(useDebounced(q))}&page=${page}`);
  return <><Heading title="Patients" sub="Search and open patient profiles.">{can('patient.write') && <button className="primary" onClick={() => setAdd(true)}><Plus size={17} /> Register patient</button>}</Heading>
    <Panel title="Patient directory" sub="Name, patient number, phone or department" actions={data && <span className="tag blue">{data.total} records</span>}>
      <input className="filter" aria-label="Filter patients" placeholder="Search patients" value={q} onChange={e => { setQ(e.target.value); setPage(1); }} /><ErrorBox>{error}</ErrorBox>
      {data ? <><Table head={['Patient', 'Contact', 'Department', 'Last visit', 'Status', '']} empty="No matching patient records.">{data.patients.map((p: any) => <tr key={p.id}><PatientCell p={p} /><td>{p.phone ?? '—'}</td><td>{p.department?.name ?? '—'}</td><td>{fmtDate(p.appointments[0]?.startsAt)}</td><td><Tag s={p.status} /></td><td><Link className="text-btn" aria-label={`Open ${fullName(p)}`} href={`/patients/${p.id}`}>Open</Link></td></tr>)}</Table><Pager page={data.page} pages={data.pages} onPage={setPage} /></> : !error && <Empty>Loading…</Empty>}
    </Panel>{add && <PatientForm onClose={() => setAdd(false)} onSaved={id => router.push(`/patients/${id}`)} />}</>;
}
export default function Patients() { return <Suspense><Directory /></Suspense>; }
