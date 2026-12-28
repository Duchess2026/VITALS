import assert from 'node:assert/strict';
import { test } from 'node:test';
import { login, person } from './helpers.mjs';

test('a patient goes from registration to a paid invoice', async () => {
  const [desk, nurse, doc, lab, lab2, pharm, cash, auditor] = await Promise.all(['reception', 'nurse', 'physician', 'lab', 'lab2', 'pharmacy', 'cashier', 'auditor'].map(n => login(n)));
  const look = await desk.get('lookups'), gen = look.departments.find(d => d.name === 'General Medicine').id;
  const { id: patientId, patientNo } = await desk.post('patients', person('Flow'));
  assert.match(patientNo, /^VT-\d{4}-\d{5}$/);
  assert.equal((await desk.post('patients', person('flow'), 409)).duplicates[0].id, patientId, 'duplicates are detected ignoring case');
  assert.equal((await desk.get('patients?q=flow%20testcase')).total, 1);

  const appt = await desk.post('appointments', { patientId, departmentId: gen, walkIn: true, reason: 'Cough' });
  assert.ok(appt.queueNo >= 1);
  await nurse.post('vitals', { patientId, appointmentId: appt.id, systolic: 120, diastolic: 80, temperature: '37.2' });
  await nurse.post('vitals', { patientId, systolic: 80, diastolic: 120 }, 400);
  await nurse.post(`patients/${patientId}/allergies`, { substance: 'Ibuprofen', severity: 'Severe' });

  assert.ok((await doc.get('encounters')).waiting.some(a => a.id === appt.id));
  const { id: enc } = await doc.post('encounters', { appointmentId: appt.id });
  await doc.post('encounters', { appointmentId: appt.id }, 409);
  await doc.post(`encounters/${enc}/sign`, undefined, 400);
  await doc.post(`encounters/${enc}/orders`, { serviceId: look.services.find(s => s.code === 'LAB-CBC').id });
  const med = n => look.medications.find(m => m.genericName === n).id, rx = { dose: '1 tablet', route: 'Oral', frequency: 'Every 8 hours', quantity: 10 };
  assert.equal((await doc.post(`encounters/${enc}/prescriptions`, { ...rx, medicationId: med('Ibuprofen') }, 409)).allergy, true, 'allergy blocks prescribing');
  await doc.post(`encounters/${enc}/prescriptions`, { ...rx, medicationId: med('Paracetamol') });
  const mine = async () => (await pharm.get('prescriptions')).prescriptions.find(p => p.encounterId === enc);
  assert.equal(await mine(), undefined, 'the pharmacy does not see unsigned prescriptions');

  const order = (await lab.get('orders')).orders.find(o => o.encounterId === enc);
  await lab.patch(`orders/${order.id}`, { action: 'result', result: 'x', interpretation: 'NORMAL' }, 409);
  await lab.patch(`orders/${order.id}`, { action: 'collect' });
  await lab.patch(`orders/${order.id}`, { action: 'result', result: 'Hgb 13', interpretation: 'NORMAL' });
  await lab.patch(`orders/${order.id}`, { action: 'verify' }, 403);
  assert.equal((await doc.get(`encounters/${enc}`)).orders[0].results.length, 0, 'unverified results are hidden');
  await lab2.patch(`orders/${order.id}`, { action: 'return', reason: 'Add units' });
  await lab.patch(`orders/${order.id}`, { action: 'result', result: 'Hgb 13 g/dL', interpretation: 'NORMAL' });
  await lab2.patch(`orders/${order.id}`, { action: 'verify' });
  assert.equal((await doc.get(`encounters/${enc}`)).orders[0].results[0].result, 'Hgb 13 g/dL');

  const note = { chiefComplaint: 'Cough', assessment: 'Viral URTI', plan: 'Rest', diagnoses: [{ code: 'J06.9', description: 'Acute URTI', primary: true }] };
  await doc.patch(`encounters/${enc}`, note);
  await doc.post(`encounters/${enc}/sign`);
  await doc.patch(`encounters/${enc}`, note, 409);
  await doc.post(`encounters/${enc}/addenda`, { reason: 'Clarify', text: 'Return in 3 days' });
  const signed = await doc.get(`encounters/${enc}`);
  assert.equal(signed.status, 'AMENDED'); assert.equal(signed.assessment, 'Viral URTI');

  const p = await mine();
  const results = await Promise.allSettled([1, 2].map(() => pharm.patch(`prescriptions/${p.id}`, { action: 'dispense' })));
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1, 'simultaneous dispensing happens once');
  assert.equal((await pharm.get('medications')).medications.find(m => m.genericName === 'Paracetamol').stockOnHand, p.medication.stockOnHand - 10);

  const { charges } = (await cash.get('charges')).patients.find(x => x.id === patientId);
  assert.equal(charges.length, 3, 'consultation, test and medicine are each charged once');
  const chargeIds = charges.map(c => c.id);
  await cash.post('invoices', { patientId, chargeIds, discount: 45 }, 400);
  const first = await cash.post('invoices', { patientId, chargeIds });
  await cash.post('invoices', { patientId, chargeIds }, 409);
  await cash.post(`invoices/${first.id}/void`, { reason: 'Forgot discount' });
  const { id: inv } = await cash.post('invoices', { patientId, chargeIds, discount: 45, discountReason: 'PWD' });
  assert.equal(Number((await cash.get(`invoices/${inv}`)).total), 500 + 250 + 45 - 45);
  await cash.post(`invoices/${inv}/payments`, { amount: 751, method: 'Cash' }, 409);
  await cash.post(`invoices/${inv}/payments`, { amount: 100, method: 'GCash' }, 400);
  const pays = await Promise.allSettled([1, 2].map(() => cash.post(`invoices/${inv}/payments`, { amount: 500, method: 'Cash' })));
  assert.equal(pays.filter(r => r.status === 'fulfilled').length, 1, 'simultaneous payments cannot exceed the balance');
  await cash.post(`invoices/${inv}/void`, { reason: 'x' }, 409);
  await cash.post(`invoices/${inv}/payments`, { amount: 250, method: 'GCash', referenceNo: 'G1' });
  assert.equal((await cash.get(`invoices/${inv}`)).status, 'PAID');

  const report = await auditor.get('reports');
  assert.ok(Number(report.collected) >= 750); assert.ok(report.diagnoses.some(d => d.label === 'Acute URTI'));
  assert.ok((await auditor.get(`audit?q=${enc}`)).entries.some(e => e.action === 'encounter.sign'));
});
