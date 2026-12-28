import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROLES } from '../lib/roles.mjs';
import { login, person, raw } from './helpers.mjs';

const ENDPOINTS = {
  patients: 'patient.read', appointments: 'appointment.read', encounters: 'encounter.write', orders: ['lab.work', 'imaging.work'],
  prescriptions: 'rx.dispense', medications: 'inventory.write', charges: 'billing.write', invoices: 'billing.write', reports: 'report.read', audit: 'audit.read', admin: 'admin.manage',
  schedules: 'appointment.read', refunds: ['refund.approve', 'billing.write'], claims: 'claim.write', payers: 'claim.write', 'admin/interfaces': 'admin.manage',
};
const ROLE_OF = { admin: 'System administrator', reception: 'Reception', cardio: 'Physician', nurse: 'Nurse', lab: 'Laboratory staff', radiology: 'Radiology staff', pharmacy: 'Pharmacist', cashier: 'Cashier', records: 'Records officer', auditor: 'Auditor' };

test('every endpoint and page refuses visitors who are not signed in', async () => {
  for (const e of [...Object.keys(ENDPOINTS), 'dashboard', 'lookups', 'notifications', 'portal/me']) assert.equal((await raw(`/api/${e}`)).status, 401, e);
  assert.equal((await raw('/patients')).headers.get('location'), '/login');
});

test('each role reaches exactly the endpoints it should', async () => {
  await Promise.all(Object.entries(ROLE_OF).map(async ([name, role]) => {
    const s = await login(name);
    for (const [path, perm] of Object.entries(ENDPOINTS)) await s.get(path, [perm].flat().some(p => ROLES[role].permissions.includes(p)) ? 200 : 403);
  }));
});

test('clinical data is withheld from non-clinical roles', async () => {
  const [desk, cash, nurse] = await Promise.all(['reception', 'cashier', 'nurse'].map(n => login(n)));
  const { patients: [p] } = await desk.get('patients?q=maria%20cruz');
  for (const s of [desk, cash]) { const d = await s.get(`patients/${p.id}`); for (const k of ['allergies', 'encounters', 'vitals', 'documents']) assert.equal(d[k], null, k); }
  assert.equal((await nurse.get(`patients/${p.id}`)).allergies.length, 1);
});

test("a physician cannot change or read another physician's open note", async () => {
  const [desk, a, b, lab] = await Promise.all(['reception', 'physician', 'cardio', 'lab'].map(n => login(n)));
  const { id: patientId } = await desk.post('patients', person('Owner'));
  await a.post('encounters', { patientId }, 403);
  await a.put(`patients/${patientId}/care-team`, { reason: 'Collapsed at the front desk' });
  const { id } = await a.post('encounters', { patientId });
  await b.get(`encounters/${id}`, 403);
  await b.patch(`encounters/${id}`, { diagnoses: [] }, 403);
  await b.post(`encounters/${id}/sign`, undefined, 403);
  const img = (await a.get('lookups')).services.find(s => s.code === 'IMG-CXR').id;
  await a.post(`encounters/${id}/orders`, { serviceId: img });
  const { orders: [o] } = await a.get(`encounters/${id}`);
  await lab.patch(`orders/${o.id}`, { action: 'collect' }, 403);
  await b.patch(`orders/${o.id}`, { action: 'cancel' }, 403);
});

test('cross-site requests are blocked', async () => {
  const { cookie } = await login('reception');
  assert.equal((await raw('/api/patients', { cookie, method: 'POST', body: person('Csrf'), headers: { origin: 'https://evil.example' } })).status, 403);
});

test('five wrong passwords lock the account', async () => {
  const attempt = password => raw('/api/auth/login', { method: 'POST', body: { email: 'radiology2@vitals.example', password } });
  for (let i = 0; i < 5; i++) assert.equal((await attempt('wrong')).status, 401);
  assert.equal((await attempt(process.env.SEED_PASSWORD)).status, 401);
});

test('new staff must change their password, and disabling ends their session', async () => {
  const admin = await login('admin'), { users, roles } = await admin.get('admin');
  const roleId = roles.find(r => r.name === 'Reception').id;
  await admin.post('admin/users', { fullName: 'New Person', email: 'newbie@vitals.example', roleId, password: 'Temporary-1' });
  const u = await login('newbie', 'Temporary-1');
  await u.get('patients', 403);
  await u.post('auth/password', { current: 'Temporary-1', next: 'Permanent-22' });
  await u.get('patients');
  const { id } = (await admin.get('admin')).users.find(x => x.email.startsWith('newbie'));
  await admin.patch(`admin/users/${id}`, { fullName: 'New Person', roleId, status: 'DISABLED' });
  await u.get('patients', 401);
  const me = users.find(x => x.email.startsWith('admin@'));
  await admin.patch(`admin/users/${me.id}`, { fullName: 'Alex', roleId: me.roleId, status: 'DISABLED' }, 400);
});

test('signing out ends the session on the server', async () => {
  const s = await login('records'); await s.post('auth/logout'); await s.get('patients', 401);
});

test('the sign-in form cannot put a password in the URL before the page script loads', async () => {
  const html = await (await raw('/login')).text();
  assert.match(html, /<form method="post"/); assert.match(html, /<button class="primary" disabled=""/);
});
