'use client';
import { ChangePassword } from '@/components/change-password';
import { Heading, Info, Panel, useApp } from '@/components/ui';

export default function Account() {
  const { me } = useApp();
  return <><Heading title="Account" /><Panel title="Your details" sub="Ask a system administrator to change these." className="workspace"><div className="detail-grid"><Info label="Name" value={me.fullName} /><Info label="Role" value={me.role} /><Info label="Department" value={me.department} /></div></Panel><ChangePassword /></>;
}
