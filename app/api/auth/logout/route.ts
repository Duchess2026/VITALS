import { route } from '@/lib/api';
import { destroySession } from '@/lib/auth';

export const POST = route(null, async ({ user, log }) => {
  await destroySession();
  await log('auth.logout', 'User', user.id);
}, { allowPasswordChange: true });
