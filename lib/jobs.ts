import { createHmac } from 'node:crypto';
import { db } from './db';
import { notifyPatient } from './notify';
import { dayOf, dayRange, timeOf } from './time';

const MAX_ATTEMPTS = 5;

/** Reminds patients about tomorrow's confirmed appointments, once each. */
async function reminders() {
  const due = await db.appointment.findMany({ where: { status: 'CONFIRMED', reminderSentAt: null, startsAt: dayRange(dayOf(new Date(Date.now() + 86400_000))) }, take: 200 });
  for (const a of due) await db.$transaction(async tx => {
    const { count } = await tx.appointment.updateMany({ where: { id: a.id, status: 'CONFIRMED', reminderSentAt: null }, data: { reminderSentAt: new Date() } });
    if (count) await notifyPatient(tx, a.patientId, { title: 'Appointment reminder', body: `You have an appointment tomorrow at ${timeOf(a.startsAt)}.`, link: '/portal' });
  });
  return due.length;
}

/** Sends queued messages to the gateway. Claiming a row first keeps two servers from sending it twice. */
async function deliver() {
  const url = process.env.NOTIFY_WEBHOOK_URL;
  if (!url) return 0;
  let sent = 0;
  for (const m of await db.outboxMessage.findMany({ where: { status: 'PENDING', nextAttemptAt: { lte: new Date() } }, orderBy: { createdAt: 'asc' }, take: 50 })) {
    const { count } = await db.outboxMessage.updateMany({ where: { id: m.id, status: 'PENDING', attempts: m.attempts }, data: { attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + 60_000 * 4 ** m.attempts) } });
    if (!count) continue;
    try {
      const body = JSON.stringify({ id: m.id, channel: m.channel, to: m.recipient, subject: m.subject, text: m.text });
      const signature = createHmac('sha256', process.env.NOTIFY_WEBHOOK_SECRET || '').update(body).digest('hex');
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Vitals-Signature': signature }, body, signal: AbortSignal.timeout(10_000), redirect: 'error' });
      if (!res.ok) throw new Error(`Gateway answered ${res.status}`);
      await db.outboxMessage.update({ where: { id: m.id }, data: { status: 'SENT', sentAt: new Date(), lastError: null } });
      sent++;
    } catch (e: any) {
      await db.outboxMessage.update({ where: { id: m.id }, data: { lastError: String(e.message).slice(0, 300), ...(m.attempts + 1 >= MAX_ATTEMPTS ? { status: 'FAILED' as const } : {}) } });
    }
  }
  return sent;
}

export async function runJobs() { return { reminders: await reminders(), sent: await deliver() }; }

const g = globalThis as unknown as { vitalsJobs?: NodeJS.Timeout };
export function startJobs() {
  let busy = false;
  g.vitalsJobs ??= setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await runJobs(); } catch (e) { console.error('Background jobs failed', e); } finally { busy = false; }
  }, 60_000);
}
