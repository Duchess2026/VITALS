import { redirect } from 'next/navigation';
import { PortalLogin } from '@/components/portal-login';
import { currentPatient } from '@/lib/portal';

export const metadata = { title: 'VITALS patient portal' };
export default async function Page() {
  if (await currentPatient()) redirect('/portal');
  return <PortalLogin />;
}
