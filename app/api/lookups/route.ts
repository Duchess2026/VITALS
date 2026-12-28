import { route } from '@/lib/api';
import { db } from '@/lib/db';

export const GET = route(null, async () => {
  const [departments, providers, services, medications] = await Promise.all([
    db.department.findMany({ where: { active: true }, orderBy: { name: 'asc' }, select: { id: true, name: true, isClinical: true } }),
    db.user.findMany({ where: { status: 'ACTIVE', role: { permissions: { some: { permission: { key: 'encounter.write' } } } } }, orderBy: { fullName: 'asc' }, select: { id: true, fullName: true, departmentId: true } }),
    db.service.findMany({ where: { active: true }, orderBy: { name: 'asc' }, select: { id: true, code: true, name: true, category: true, price: true } }),
    db.medication.findMany({ where: { active: true }, orderBy: { genericName: 'asc' }, select: { id: true, genericName: true, brandName: true, strength: true, form: true, stockOnHand: true } }),
  ]);
  return { departments, providers, services, medications };
});
