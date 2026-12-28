import type { Tx } from './api';

type Message = { title: string; body?: string; link?: string };

export async function notifyUsers(tx: Tx, userIds: string[], m: Message) {
  await tx.notification.createMany({ data: [...new Set(userIds)].map(userId => ({ userId, ...m })) });
}

export async function notifyPermission(tx: Tx, permission: string, m: Message, exceptId?: string) {
  const users = await tx.user.findMany({ where: { id: { not: exceptId }, status: 'ACTIVE', role: { permissions: { some: { permission: { key: permission } } } } }, select: { id: true } });
  await notifyUsers(tx, users.map(u => u.id), m);
}

/** Portal message, plus email or SMS when a gateway is configured and the patient agreed.
 *  Outside messages never contain clinical details. */
export async function notifyPatient(tx: Tx, patientId: string, m: Message) {
  const p = await tx.patient.findUniqueOrThrow({ where: { id: patientId }, include: { portalAccount: true } });
  if (p.portalAccount?.active) await tx.notification.create({ data: { portalAccountId: p.portalAccount.id, ...m } });
  if (!p.messageConsent || !process.env.NOTIFY_WEBHOOK_URL) return;
  const text = `${m.title}. ${m.body ? m.body + ' ' : ''}Sign in to the patient portal or call the clinic for details.`;
  for (const [channel, recipient] of [['EMAIL', p.email], ['SMS', p.phone]] as const)
    if (recipient) await tx.outboxMessage.create({ data: { patientId, channel, recipient, subject: m.title, text } });
}
