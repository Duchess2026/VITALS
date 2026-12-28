import { route } from '@/lib/api';
import { db } from '@/lib/db';

export const GET = route('admin.manage', async () => {
  const [users, roles, departments, services] = await Promise.all([
    db.user.findMany({ orderBy: { fullName: 'asc' }, select: { id: true, email: true, fullName: true, roleId: true, departmentId: true, status: true, lastLoginAt: true, lockedUntil: true, role: { select: { name: true } }, department: { select: { name: true } } } }),
    db.role.findMany({ orderBy: { name: 'asc' }, include: { permissions: { select: { permission: { select: { key: true, description: true } } } } } }),
    db.department.findMany({ orderBy: { name: 'asc' } }),
    db.service.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }], include: { department: { select: { name: true } } } }),
  ]);
  return { users, roles, departments, services };
});
