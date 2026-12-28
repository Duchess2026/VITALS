import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PrismaClient } from '@prisma/client';
import { day, login, person, raw } from './helpers.mjs';

test('a provider cannot be double-booked, even by simultaneous requests', async () => {
  const desk = await login('reception'), look = await desk.get('lookups'), prov = look.providers.find(p => p.fullName.includes('Aquino'));
  const { id: patientId } = await desk.post('patients', person('Slot'));
  const book = (time, expected) => desk.post('appointments', { patientId, departmentId: prov.departmentId, providerId: prov.id, date: day(3), time, minutes: 30 }, expected);
  const r = await Promise.allSettled([book('09:00'), book('09:00'), book('09:15')]);
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 1);
  const later = await book('13:00');
  await desk.patch(`appointments/${later.id}`, { date: day(3), time: '09:05', providerId: prov.id }, 409);
  await desk.patch(`appointments/${later.id}`, { status: 'CHECKED_IN' }, 400);
  await desk.patch(`appointments/${later.id}`, { status: 'CANCELLED' });
  await desk.patch(`appointments/${later.id}`, { status: 'CONFIRMED' }, 409);
  await desk.post('appointments', { patientId, departmentId: prov.departmentId, date: day(-1), time: '09:00' }, 400);
});

test('simultaneous registrations get different numbers', async () => {
  const desk = await login('reception');
  const made = await Promise.all(Array.from({ length: 8 }, (_, i) => desk.post('patients', person(`Num${i}`))));
  assert.equal(new Set(made.map(m => m.patientNo)).size, 8);
});

test('invalid patient details are rejected', async () => {
  const desk = await login('reception');
  for (const bad of [{ birthDate: '2999-01-01' }, { birthDate: '2020-02-31' }, { firstName: ' ' }, { privacyConsent: false }, { email: 'nope' }]) await desk.post('patients', person('Bad', bad), 400);
  const { id } = await desk.post('patients', person('Edit'));
  await desk.patch(`patients/${id}`, { phone: '0917', status: 'INACTIVE' });
  const { patient } = await desk.get(`patients/${id}`);
  assert.equal(patient.phone, '0917'); assert.equal(patient.lastName, 'Testcase');
});

test('documents are checked, stored and returned intact', async () => {
  const rec = await login('records'), { patients: [p] } = await rec.get('patients?q=maria%20cruz');
  const form = (bytes, name) => { const f = new FormData(); f.set('title', 'Referral ñ'); f.set('type', 'REFERRAL'); f.set('file', new Blob([bytes]), name); return f; };
  await rec.post(`patients/${p.id}/documents`, form('<script>', 'x.pdf'), 400);
  await rec.post(`patients/${p.id}/documents`, form('%PDF-1.4 test', 'x.pdf'));
  const { documents: [d] } = await rec.get(`patients/${p.id}`);
  const res = await raw(`/api/documents/${d.id}`, { cookie: rec.cookie });
  assert.equal(await res.text(), '%PDF-1.4 test'); assert.match(res.headers.get('content-disposition'), /^attachment/);
  await (await login('cashier')).get(`documents/${d.id}`, 403);
});

test('stock cannot go negative', async () => {
  const ph = await login('pharmacy'), m = (await ph.get('medications')).medications.find(x => x.genericName === 'Cetirizine');
  await ph.post(`medications/${m.id}/stock`, { delta: -(m.stockOnHand + 1), reason: 'x' }, 409);
  await ph.post(`medications/${m.id}/stock`, { delta: 5, reason: 'Delivery' });
});

test('an encounter opened by mistake returns the patient to the queue', async () => {
  const [desk, doc] = await Promise.all([login('reception'), login('pedia')]), look = await desk.get('lookups');
  const { id: patientId } = await desk.post('patients', person('Discard'));
  const a = await desk.post('appointments', { patientId, departmentId: look.departments.find(d => d.name === 'Pediatrics').id, walkIn: true });
  const { id } = await doc.post('encounters', { appointmentId: a.id });
  await doc.del(`encounters/${id}`);
  assert.ok((await doc.get('encounters')).waiting.some(x => x.id === a.id));
});

test('the database itself protects the audit log', async () => {
  const db = new PrismaClient();
  try { await assert.rejects(db.auditLog.deleteMany({}), /append-only/); await assert.rejects(db.auditLog.updateMany({ data: { action: 'x' } }), /append-only/); } finally { await db.$disconnect(); }
});

test('reports export as CSV', async () => {
  const s = await login('auditor'), res = await raw(`/api/reports?from=${day(-1)}&to=${day(0)}&format=csv`, { cookie: s.cookie });
  assert.match(await res.text(), /New patients/); await s.get(`reports?from=${day(1)}&to=${day(0)}`, 400);
});
