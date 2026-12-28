import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import net from 'node:net';
import { after, before, test } from 'node:test';
import { BASE, day, login, person, raw } from './helpers.mjs';

const messages = [], studies = {};
let gatewayDown = false;
const mock = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/messages') {
    let body = ''; for await (const c of req) body += c;
    if (gatewayDown) return res.writeHead(500).end();
    messages.push({ ...JSON.parse(body), valid: req.headers['x-vitals-signature'] === createHmac('sha256', 'test-secret').update(body).digest('hex') });
    return res.end();
  }
  res.setHeader('content-type', 'application/dicom+json');
  res.end(JSON.stringify(studies[url.searchParams.get('AccessionNumber')] ?? []));
});
const S = {};
let look, dept;
before(async () => {
  await new Promise(r => mock.listen(3199, r));
  await Promise.all(['admin', 'manager', 'reception', 'nurse', 'physician', 'cardio', 'pedia', 'lab', 'radiology', 'pharmacy', 'cashier', 'auditor'].map(async n => { S[n] = await login(n); }));
  look = await S.reception.get('lookups'); dept = n => look.departments.find(d => d.name === n).id;
});
after(() => mock.close());

const register = async (name, extra) => S.reception.post('patients', person(name, extra));
/** Registers a patient, checks them in and opens a consultation. */
async function visit(name, extra) {
  const p = await register(name, extra), a = await S.reception.post('appointments', { patientId: p.id, departmentId: dept('General Medicine'), walkIn: true });
  return { ...p, enc: (await S.physician.post('encounters', { appointmentId: a.id })).id };
}
const sign = async enc => { await S.physician.patch(`encounters/${enc}`, { chiefComplaint: 'x', assessment: 'x', plan: 'x', diagnoses: [{ description: 'Checkup', primary: true }] }); await S.physician.post(`encounters/${enc}/sign`); };
const order = async (enc, code) => { await S.physician.post(`encounters/${enc}/orders`, { serviceId: look.services.find(s => s.code === code).id }); return (await S.physician.get(`encounters/${enc}`)).orders.at(-1); };
async function invoice(patientId) {
  const code = look.services.find(s => s.code === 'PRC-ECG');
  await S.cashier.post('charges', { patientId, serviceId: code.id, quantity: 1 });
  const { charges } = (await S.cashier.get('charges')).patients.find(p => p.id === patientId);
  return (await S.cashier.post('invoices', { patientId, chargeIds: charges.map(c => c.id) })).id; // 400.00
}

test('bookings respect working hours and leave', async () => {
  const doc = look.providers.find(p => p.fullName.includes('Mendoza')).id, d = day(10), weekday = new Date(d + 'T00:00Z').getUTCDay();
  const { id: patientId } = await register('Sched');
  await S.physician.put(`schedules/${doc}`, { shifts: [] }, 403);
  await S.manager.put(`schedules/${doc}`, { shifts: [{ weekday, startTime: '09:00', endTime: '11:00', slotMinutes: 30 }, { weekday, startTime: '10:00', endTime: '12:00', slotMinutes: 30 }] }, 400);
  await S.manager.put(`schedules/${doc}`, { shifts: [{ weekday, startTime: '09:00', endTime: '11:00', slotMinutes: 30 }] });
  assert.deepEqual((await S.reception.get(`schedules/${doc}?date=${d}`)).slots.map(s => s.time), ['09:00', '09:30', '10:00', '10:30']);
  const book = (time, status) => S.reception.post('appointments', { patientId, departmentId: dept('Pediatrics'), providerId: doc, date: d, time, minutes: 30 }, status);
  await book('08:45', 409); await book('10:45', 409); await book('09:30');
  assert.deepEqual((await S.reception.get(`schedules/${doc}?date=${d}`)).slots.map(s => s.time), ['09:00', '10:00', '10:30']);
  const off = await S.pedia.post(`schedules/${doc}/time-off`, { from: d, to: d });
  assert.equal(off.affected, 1);
  await book('10:00', 409);
  await S.pedia.del(`schedules/${doc}/time-off`, { timeOffId: off.id });
  await book('10:00');
});

test('charts open only for the care team, or in a logged emergency', async () => {
  const { id } = await register('Team'), doc = look.providers.find(p => p.fullName.includes('Aquino')).id;
  const locked = await S.cardio.get(`patients/${id}`);
  assert.equal(locked.chartLocked, true); assert.equal(locked.encounters, null); assert.equal(locked.allergies, null); assert.equal(locked.documents, null);
  await S.cardio.post(`patients/${id}/allergies`, { substance: 'x', severity: 'Mild' }, 403);
  await S.cardio.post('vitals', { patientId: id, heartRate: 80 }, 403);
  await S.cardio.post(`patients/${id}/care-team`, { userId: doc }, 403);
  await S.nurse.post('vitals', { patientId: id, heartRate: 80 }, 403);
  await S.manager.post(`patients/${id}/care-team`, { userId: doc });
  const open = await S.cardio.get(`patients/${id}`);
  assert.equal(open.chartLocked, false);
  await S.cardio.del(`patients/${id}/care-team`, { memberId: open.careTeam[0].id });
  assert.equal((await S.cardio.get(`patients/${id}`)).chartLocked, true);
  await S.cardio.put(`patients/${id}/care-team`, { reason: 'short' }, 400);
  await S.cardio.put(`patients/${id}/care-team`, { reason: 'Patient unconscious in ER' });
  assert.equal((await S.cardio.get(`patients/${id}`)).chartLocked, false);
  await S.cardio.post(`patients/${id}/care-team`, { userId: doc }, 403); // emergency access cannot be made permanent
  assert.ok((await S.auditor.get('notifications')).notifications.some(n => n.title.includes('Aquino')));
  assert.equal((await S.auditor.get(`audit?q=${id}`)).entries.filter(e => e.action === 'careteam.emergency').length, 1);
  await S.reception.put(`patients/${id}/care-team`, { reason: 'Just curious about it' }, 403);
});

test('a prescription can be dispensed in parts', async () => {
  const v = await visit('Partial'), med = look.medications.find(m => m.genericName === 'Metformin');
  const rx = q => S.physician.post(`encounters/${v.enc}/prescriptions`, { medicationId: med.id, dose: '1', route: 'Oral', frequency: 'Daily', quantity: q });
  await rx(30); await rx(20); await sign(v.enc);
  const [a, b] = (await S.pharmacy.get('prescriptions')).prescriptions.filter(p => p.encounterId === v.enc);
  await S.pharmacy.patch(`prescriptions/${a.id}`, { action: 'dispense', quantity: 10 });
  const race = await Promise.allSettled([1, 2].map(() => S.pharmacy.patch(`prescriptions/${a.id}`, { action: 'dispense', quantity: 15 })));
  assert.equal(race.filter(r => r.status === 'fulfilled').length, 1);
  await S.pharmacy.patch(`prescriptions/${a.id}`, { action: 'reject', reason: 'x' }, 409);
  await S.pharmacy.patch(`prescriptions/${a.id}`, { action: 'dispense' });
  await S.pharmacy.patch(`prescriptions/${b.id}`, { action: 'close', reason: 'x' }, 409);
  await S.pharmacy.patch(`prescriptions/${b.id}`, { action: 'dispense', quantity: 5 });
  await S.pharmacy.patch(`prescriptions/${b.id}`, { action: 'close', reason: 'Out of stock' });
  const e = await S.physician.get(`encounters/${v.enc}`);
  assert.deepEqual(e.prescriptions.map(p => [p.status, p.quantityDispensed]).sort(), [['CLOSED', 5], ['DISPENSED', 30]]);
  const { charges } = (await S.cashier.get('charges')).patients.find(p => p.id === v.id);
  assert.deepEqual(charges.filter(c => c.source.startsWith('dispense:')).map(c => c.quantity).sort((x, y) => x - y), [5, 5, 10, 15]);
  assert.ok((await S.physician.get('notifications')).notifications.some(n => n.body === 'Out of stock'));
});

test('refunds need a second person and cannot exceed the payment', async () => {
  const { id } = await register('Refund'), inv = await invoice(id);
  await S.cashier.post(`invoices/${inv}/payments`, { amount: 400, method: 'Cash' });
  const [pay] = (await S.cashier.get(`invoices/${inv}`)).payments, ask = (amount, s) => S.cashier.post(`payments/${pay.id}/refunds`, { amount, reason: 'Test not done' }, s);
  await ask(401, 409); await ask(150); await ask(251, 409); await ask(250);
  const mine = async () => (await S.manager.get('refunds')).refunds.filter(r => r.payment.invoice.id === inv && r.status === 'REQUESTED');
  const [r1, r2] = await mine();
  await S.cashier.patch(`refunds/${r1.id}`, { decision: 'APPROVED' }, 403);
  await S.manager.patch(`refunds/${r1.id}`, { decision: 'REJECTED' }, 400);
  await S.manager.patch(`refunds/${r1.id}`, { decision: 'APPROVED' });
  await S.manager.patch(`refunds/${r1.id}`, { decision: 'APPROVED' }, 409);
  assert.equal((await S.cashier.get(`invoices/${inv}`)).status, 'PAID');
  await S.manager.patch(`refunds/${r2.id}`, { decision: 'APPROVED' });
  assert.equal((await S.cashier.get(`invoices/${inv}`)).status, 'REFUNDED');
  assert.ok(Number((await S.auditor.get('reports')).refunded) >= 400);
});

test('a claim is filed, denied, refiled, approved and paid', async () => {
  const { id } = await register('Claim'), inv = await invoice(id);
  const ph = (await S.cashier.get('payers')).payers.find(p => p.name === 'PhilHealth').id;
  await S.cashier.post(`patients/${id}/coverages`, { payerId: ph, memberNo: 'OLD', relationship: 'Member', validUntil: '2020-01-01' });
  await S.cashier.post(`patients/${id}/coverages`, { payerId: ph, memberNo: '12-345', relationship: 'Member' });
  const cov = Object.fromEntries((await S.cashier.get(`patients/${id}`)).coverages.map(c => [c.memberNo, c.id]));
  const claim = (coverageId, amountClaimed, s) => S.cashier.post('claims', { invoiceId: inv, coverageId, amountClaimed }, s), step = (c, action, more, s) => S.cashier.patch(`claims/${c}`, { action, ...more }, s);
  await claim(cov.OLD, 100, 409); await claim(cov['12-345'], 401, 409);
  const { id: c } = await claim(cov['12-345'], 300);
  await claim(cov['12-345'], 200, 409);
  await S.cashier.post(`invoices/${inv}/void`, { reason: 'x' }, 409);
  await step(c, 'pay', { referenceNo: 'x' }, 409);
  await step(c, 'submit', { referenceNo: 'PH-1' }); await step(c, 'deny', { note: 'Missing form' }); await step(c, 'reopen', { note: 'Form attached' }); await step(c, 'submit');
  await step(c, 'approve', { amountApproved: 301 }, 400); await step(c, 'approve', { amountApproved: 250 });
  await step(c, 'pay', { referenceNo: 'VCH-9' }); await step(c, 'pay', { referenceNo: 'VCH-9' }, 409);
  const after = await S.cashier.get(`invoices/${inv}`);
  assert.equal(after.status, 'PARTIALLY_PAID'); assert.equal(Number(after.payments[0].amount), 250); assert.equal(after.payments[0].method, 'PhilHealth');
});

async function portalLogin(patientId, patientNo, email) {
  const { code } = await S.reception.post(`patients/${patientId}/portal`, {});
  const act = body => raw('/api/portal/auth/activate', { method: 'POST', body: { patientNo, email, password: 'Patient-Pass-1', ...body } });
  assert.equal((await act({ code: 'WRONGCODE1' })).status, 400);
  const res = await act({ code });
  assert.equal(res.status, 200); assert.equal((await act({ code })).status, 400, 'a code works once');
  const cookie = res.headers.getSetCookie().at(-1).split(';')[0];
  const call = async (path, method = 'GET', body, status = 200) => { const r = await raw('/api/portal/' + path, { cookie, method, body }), j = await r.json(); assert.equal(r.status, status, `${path} ${JSON.stringify(j)}`); return j; };
  return { cookie, call };
}

test('the portal shows a patient only their own shared information', async () => {
  const v = await visit('Portal'), other = await visit('Stranger'), o = await order(v.enc, 'LAB-FBS');
  await S.lab.patch(`orders/${o.id}`, { action: 'collect' }); await S.lab.patch(`orders/${o.id}`, { action: 'result', result: 'FBS 5.1', interpretation: 'NORMAL' });
  await (await login('lab2')).patch(`orders/${o.id}`, { action: 'verify' });
  await sign(v.enc);
  const { cookie, call } = await portalLogin(v.id, v.patientNo, 'portal@patient.example');
  let me = await call('me');
  assert.equal(me.patient.patientNo, v.patientNo); assert.equal(me.results.length, 0, 'verified is not the same as shared'); assert.equal(me.visits.length, 1);
  assert.equal(JSON.stringify(me).includes(other.patientNo), false);
  await S.cardio.patch(`orders/${o.id}`, { action: 'share' }, 403);
  await S.physician.patch(`orders/${o.id}`, { action: 'share' });
  me = await call('me');
  assert.equal(me.results[0].result, 'FBS 5.1'); assert.ok(me.notifications.length);
  for (const p of ['patients', `patients/${v.id}`, 'appointments', 'dashboard']) assert.equal((await raw('/api/' + p, { cookie })).status, 401, 'a portal session is not a staff session');
  assert.equal((await raw('/api/portal/me', { cookie: S.admin.cookie })).status, 401, 'a staff session is not a portal session');

  const doc = me.providers.find(p => p.fullName.includes('Santos')).id;
  let d, slots = []; for (let i = 20; !slots.length; i++) { d = day(i); ({ slots } = await call(`appointments?providerId=${doc}&date=${d}`)); }
  const req = (time, s) => call('appointments', 'POST', { providerId: doc, date: d, time }, s);
  await req('03:00', 409); await req(slots[0].time); await req(slots[0].time, 409);
  const [a] = (await call('me')).appointments.filter(x => x.status === 'REQUESTED');
  await S.reception.patch(`appointments/${a.id}`, { status: 'CONFIRMED' });
  assert.ok((await call('me')).notifications.some(n => n.title.includes('confirmed')));
  const foreign = await S.reception.post('appointments', { patientId: other.id, departmentId: dept('Dental'), date: d, time: '09:00' });
  await call(`appointments/${foreign.id}`, 'DELETE', undefined, 409);
  await call(`appointments/${a.id}`, 'DELETE');
  await S.reception.del(`patients/${v.id}/portal`);
  assert.equal((await raw('/api/portal/me', { cookie })).status, 401, 'turning access off ends the session');
});

test('reminders are sent once, only with consent, and retried when the gateway fails', async () => {
  const make = async (name, extra) => { const p = await register(name, extra), a = await S.reception.post('appointments', { patientId: p.id, departmentId: dept('Dental'), date: day(1), time: '15:00' }); await S.reception.patch(`appointments/${a.id}`, { status: 'CONFIRMED' }); };
  gatewayDown = true;
  await make('Yes', { messageConsent: true, email: 'yes@patient.example', phone: '0917' }); await make('No', { email: 'no@patient.example' });
  await S.admin.put('admin/interfaces', {});
  gatewayDown = false;
  assert.equal(messages.length, 0);
  const { PrismaClient } = await import('@prisma/client'), db = new PrismaClient();
  assert.ok(await db.outboxMessage.count({ where: { recipient: 'yes@patient.example', status: 'PENDING', attempts: 1 } }) >= 1, 'a failed message waits for a retry');
  await db.outboxMessage.updateMany({ data: { nextAttemptAt: new Date() } }); await db.$disconnect();
  await S.admin.put('admin/interfaces', {}); await S.admin.put('admin/interfaces', {});
  const mine = messages.filter(m => m.to === 'yes@patient.example' && m.subject === 'Appointment reminder');
  assert.equal(mine.length, 1); assert.ok(messages.every(m => m.valid)); assert.ok(!messages.some(m => m.to === 'no@patient.example'));
});

test('an analyser can send results over TCP, which a person must verify', async () => {
  const v = await visit('Analyser'), o = await order(v.enc, 'LAB-CBC');
  await S.lab.patch(`orders/${o.id}`, { action: 'collect' });
  const acc = (await S.lab.get('orders')).orders.find(x => x.id === o.id).accessionNo;
  const { key } = await S.admin.post('admin/interfaces', { name: 'Sysmex', scopes: ['lab.write'] });
  const msg = (id, { pid = v.patientNo, accession = acc, flag = 'LL', status = 'F' } = {}) => [`MSH|^~\\&|XN||VITALS||20261228||ORU^R01|${id}|P|2.5`, `PID|1||${pid}^^^VITALS`, `OBR|1|${accession}||CBC`, `OBX|1|NM|718-7^Hemoglobin^LN||6.1|g/dL|12-16|${flag}|||${status}`, `OBX|2|ST|1^Note\\T\\info||ok||||||F`].join('\r');
  const post = async (body, k = key) => { const r = await raw('/api/interfaces/hl7', { method: 'POST', headers: { authorization: `Bearer ${k}`, 'content-type': 'text/plain' } }); return r; };
  assert.equal((await post('', 'vtl_wrong')).status, 401);
  const send = async body => (await fetch(BASE + '/api/interfaces/hl7', { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'text/plain' }, body })).text();
  assert.match(await send('hello'), /MSA\|AR/);
  assert.match(await send(msg('1', { pid: 'VT-2026-99999' })), /MSA\|AE\|1\|The patient number does not match/);
  assert.match(await send(msg('2', { accession: 'NOPE' })), /MSA\|AE/); assert.match(await send(msg('3', { status: 'P' })), /MSA\|AE/);

  const mllp = spawn(process.execPath, ['scripts/mllp.mjs'], { env: { ...process.env, MLLP_API_KEY: key, MLLP_PORT: '3198', APP_BASE_URL: BASE }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise(r => mllp.stdout.once('data', r));
    const reply = await new Promise((ok, no) => { const s = net.connect(3198, '127.0.0.1', () => { const b = Buffer.from(`\x0b${msg('4')}\x1c\r`); s.write(b.subarray(0, 40)); setTimeout(() => s.write(b.subarray(40)), 50); }); s.once('data', d => { s.destroy(); ok(d.toString()); }); s.on('error', no); });
    assert.match(reply, /^\x0b[\s\S]*MSA\|AA\|4[\s\S]*\x1c\r$/);
  } finally { mllp.kill(); }
  assert.match(await send(msg('4')), /MSA\|AA/, 'a repeated message is acknowledged');
  const [r, ...rest] = (await S.lab.get('orders')).orders.find(x => x.id === o.id).results;
  assert.equal(rest.length, 0, 'but stored once'); assert.equal(r.interpretation, 'CRITICAL'); assert.match(r.result, /Hemoglobin: 6.1 g\/dL \(ref 12-16\) \[LL\]\nNote&info: ok/);
  assert.equal((await S.physician.get(`encounters/${v.enc}`)).orders[0].results.length, 0, 'the physician does not see it before verification');
  await S.lab.patch(`orders/${o.id}`, { action: 'verify' });
  assert.ok((await S.physician.get('notifications')).notifications.some(n => n.title.startsWith('CRITICAL')));
});

test('images are linked from the PACS only for the right patient', async () => {
  const v = await visit('Xray'), o = await order(v.enc, 'IMG-CXR');
  await S.radiology.post(`orders/${o.id}/images`, {}, 409);
  await S.radiology.patch(`orders/${o.id}`, { action: 'collect' });
  const acc = (await S.radiology.get('orders')).orders.find(x => x.id === o.id).accessionNo;
  const study = pid => [{ '0020000D': { Value: ['1.2.840.99'] }, '00080050': { Value: [acc] }, '00100020': { Value: [pid] }, '00080061': { Value: ['DX'] } }];
  assert.equal((await S.radiology.post(`orders/${o.id}/images`, {})).found, 0);
  studies[acc] = study('SOMEONE-ELSE'); await S.radiology.post(`orders/${o.id}/images`, {}, 409);
  studies[acc] = study(v.patientNo); await S.radiology.post(`orders/${o.id}/images`, {}); await S.radiology.post(`orders/${o.id}/images`, {});
  const { imagingStudies } = (await S.physician.get(`encounters/${v.enc}`)).orders[0];
  assert.equal(imagingStudies.length, 1); assert.equal(imagingStudies[0].viewerUrl, 'https://viewer.example/?s=1.2.840.99');
});

test('the FHIR API needs a key and answers with R4 resources', async () => {
  const { key } = await S.admin.post('admin/interfaces', { name: 'HIE', scopes: ['fhir.read'] });
  const get = async (path, status = 200, k = key) => { const r = await raw('/api/fhir/' + path, { headers: k ? { authorization: `Bearer ${k}` } : {} }); assert.equal(r.status, status, path); assert.match(r.headers.get('content-type'), /fhir\+json/); return r.json(); };
  assert.equal((await get('metadata', 200, null)).fhirVersion, '4.0.1');
  assert.equal((await get('Patient', 401, null)).resourceType, 'OperationOutcome');
  const v = await visit('Fhir'); await S.nurse.post('vitals', { patientId: v.id, systolic: 120, diastolic: 80 }); const o = await order(v.enc, 'IMG-CXR');
  const b = await get(`Patient?identifier=${v.patientNo}`);
  assert.equal(b.entry.length, 1); assert.equal(b.entry[0].resource.name[0].family, 'Testcase');
  assert.equal((await get(`Encounter?patient=${v.id}`)).entry.length, 0, 'open notes are not shared');
  await sign(v.enc);
  assert.equal((await get(`Encounter?patient=${v.id}`)).entry.length, 1);
  assert.equal((await get(`Observation?patient=Patient/${v.id}`)).entry[0].resource.component.length, 2);
  for (const t of ['AllergyIntolerance', 'Appointment', 'DiagnosticReport', 'MedicationRequest']) assert.equal((await get(`${t}?patient=${v.id}`)).type, 'searchset');
  assert.ok((await get('ServiceRequest?status=active&category=imaging&_count=100')).entry.some(e => e.resource.id === o.id), 'worklist');
  await get('Observation', 400); await get(`Patient?telecom=1`, 400); await get('Patient/nope', 404); await get('Practitioner', 404); await get('constructor', 404);
  assert.match((await get('Patient?_count=1')).link[1].url, /_page=2/);
  assert.equal((await raw('/api/interfaces/hl7', { method: 'POST', headers: { authorization: `Bearer ${key}` } })).status, 403);
  const c = (await S.admin.get('admin/interfaces')).clients.find(x => x.name === 'HIE'); await S.admin.patch(`admin/interfaces/${c.id}`, { active: false }); await get('Patient', 401);
});
