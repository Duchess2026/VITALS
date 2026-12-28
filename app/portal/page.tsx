import { redirect } from 'next/navigation';
import { Portal } from '@/components/portal';
import { currentPatient } from '@/lib/portal';

export const metadata = { title: 'VITALS patient portal' };
export default async function Page() {
  if (!await currentPatient()) redirect('/portal/login');
  return <Portal />;
}
