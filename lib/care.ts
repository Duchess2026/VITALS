import type { SessionUser } from './auth';
import { HttpError } from './api';
import { db } from './db';

const DAY = 86400_000;

/** Why this clinician may open this chart, or null. Roles without chart.read never get here. */
export async function chartAccess(user: SessionUser, patientId: string): Promise<string | null> {
  if (!user.permissions.includes('chart.read')) return null;
  const now = new Date(), physician = user.permissions.includes('encounter.write');
  const [member, encounter, booked, queued] = await Promise.all([
    db.careTeamMember.findFirst({ where: { patientId, userId: user.id, endedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, orderBy: { emergency: 'asc' } }),
    db.encounter.findFirst({ where: { patientId, providerId: user.id }, select: { id: true } }),
    db.appointment.findFirst({ where: { patientId, providerId: user.id, status: { notIn: ['CANCELLED', 'NO_SHOW'] }, startsAt: { gte: new Date(now.getTime() - 30 * DAY) } }, select: { id: true } }),
    // Patients in the building today: nurses triage every department, physicians cover their own unassigned queue.
    db.appointment.findFirst({ where: { patientId, status: { in: ['CHECKED_IN', 'IN_CONSULTATION'] }, checkedInAt: { gte: new Date(now.getTime() - DAY) }, ...(physician ? { providerId: null, departmentId: user.departmentId ?? '' } : {}) }, select: { id: true } }),
  ]);
  return member ? (member.emergency ? 'emergency' : 'care team') : encounter ? 'treating physician' : booked ? 'appointment' : queued ? 'checked in' : null;
}

export async function requireChart(user: SessionUser, patientId: string) {
  if (!await chartAccess(user, patientId)) throw new HttpError(403, 'You are not on this patient\'s care team. Open their chart to request emergency access.', { careTeam: true });
}
