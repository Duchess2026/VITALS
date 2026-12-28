'use client';
import { useRouter } from 'next/navigation';
import { Action, Empty, ErrorBox, Heading, Panel } from '@/components/ui';
import { api, fmtDateTime, useApi } from '@/lib/client';

export default function Notifications() {
  const router = useRouter(), { data, error, reload } = useApi('notifications', 30_000);
  const open = async (n: any) => { if (!n.readAt) await api('notifications', 'PATCH', { id: n.id }); if (n.link) router.push(n.link); else reload(); };
  return <><Heading title="Notifications">{data?.unread > 0 && <Action className="outline" run={async () => { await api('notifications', 'PATCH', {}); reload(); }}>Mark all as read</Action>}</Heading><ErrorBox>{error}</ErrorBox><Panel>{!data ? <Empty>Loading…</Empty> : !data.notifications.length ? <Empty>Nothing yet.</Empty> : data.notifications.map((n: any) => <button key={n.id} className={`note-row ${n.readAt ? '' : 'unread'}`} onClick={() => open(n)}><div><b>{n.title}</b>{n.body && <p>{n.body}</p>}</div><small>{fmtDateTime(n.createdAt)}</small></button>)}</Panel></>;
}
