import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { Shell } from '@/components/shell';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await currentUser();
  if (!u) redirect('/login');
  const { fullName, role, department, permissions, mustChangePassword } = u;
  return <Shell me={{ fullName, role, department, permissions, mustChangePassword }}>{children}</Shell>;
}
