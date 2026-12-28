// Syncs roles and permissions every time. Adds fictional demo data only when there are no users yet.
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../lib/password.mjs';
import { PERMISSIONS, ROLES } from '../lib/roles.mjs';

const db = new PrismaClient();

async function syncRoles() {
  for (const [key, description] of Object.entries(PERMISSIONS))
    await db.permission.upsert({ where: { key }, create: { key, description }, update: { description } });
  for (const [name, r] of Object.entries(ROLES)) {
    const role = await db.role.upsert({ where: { name }, create: { name, description: r.description }, update: { description: r.description } });
    const perms = await db.permission.findMany({ where: { key: { in: r.permissions } } });
    await db.$transaction([
      db.rolePermission.deleteMany({ where: { roleId: role.id } }),
      db.rolePermission.createMany({ data: perms.map(p => ({ roleId: role.id, permissionId: p.id })) }),
    ]);
  }
}

async function reference() {
  await db.payer.upsert({ where: { name: 'PhilHealth' }, create: { name: 'PhilHealth', type: 'PHILHEALTH' }, update: {} });
}

async function demo() {
  const pw = process.env.SEED_PASSWORD;
  if (!pw) { console.log('SEED_PASSWORD is not set, so no demo data was added.'); return; }
  const passwordHash = await hashPassword(pw);

  const dept = {};
  for (const [code, name, isClinical] of [['GEN', 'General Medicine', true], ['PED', 'Pediatrics', true], ['OBG', 'OB-GYN', true], ['CAR', 'Cardiology', true],
    ['DER', 'Dermatology', true], ['DEN', 'Dental', true], ['RAD', 'Radiology', false], ['LAB', 'Laboratory', false], ['PHA', 'Pharmacy', false], ['ADM', 'Administration', false]])
    dept[code] = (await db.department.create({ data: { code, name, isClinical } })).id;

  const roles = Object.fromEntries((await db.role.findMany()).map(r => [r.name, r.id]));
  const user = {};
  for (const [key, fullName, role, d] of [
    ['admin', 'Alex Navarro', 'System administrator', 'ADM'], ['manager', 'Grace Lim', 'Institute administrator', 'ADM'],
    ['reception', 'Jose Ramos', 'Reception', 'ADM'], ['physician', 'Dr. Maria Santos', 'Physician', 'GEN'],
    ['cardio', 'Dr. Paolo Aquino', 'Physician', 'CAR'], ['pedia', 'Dr. Liza Mendoza', 'Physician', 'PED'], ['nurse', 'Ella Torres', 'Nurse', 'GEN'],
    ['lab', 'Ben Castillo', 'Laboratory staff', 'LAB'], ['lab2', 'Nina Flores', 'Laboratory staff', 'LAB'],
    ['radiology', 'Omar Diaz', 'Radiology staff', 'RAD'], ['radiology2', 'Tess Villanueva', 'Radiology staff', 'RAD'],
    ['pharmacy', 'Rina Bautista', 'Pharmacist', 'PHA'], ['cashier', 'Leo Domingo', 'Cashier', 'ADM'],
    ['records', 'Ivy Salazar', 'Records officer', 'ADM'], ['auditor', 'Sam Ortega', 'Auditor', 'ADM']])
    user[key] = (await db.user.create({ data: { email: `${key}@vitals.example`, fullName, roleId: roles[role], departmentId: dept[d], passwordHash } })).id;

  for (const p of ['physician', 'pedia']) for (const weekday of [1, 2, 3, 4, 5, 6])
    await db.providerSchedule.create({ data: { providerId: user[p], weekday, startTime: '08:00', endTime: '17:00', slotMinutes: 30 } });

  const svc = [['CON-GEN', 'General consultation', 'CONSULTATION', 500], ['CON-CAR', 'Cardiology consultation', 'CONSULTATION', 900, 'CAR'], ['CON-PED', 'Pediatric consultation', 'CONSULTATION', 600, 'PED'],
    ['LAB-CBC', 'Complete blood count', 'LABORATORY', 250], ['LAB-FBS', 'Fasting blood sugar', 'LABORATORY', 180], ['LAB-UA', 'Urinalysis', 'LABORATORY', 120], ['LAB-LIP', 'Lipid profile', 'LABORATORY', 650], ['LAB-CRE', 'Serum creatinine', 'LABORATORY', 220],
    ['IMG-CXR', 'Chest X-ray, PA view', 'IMAGING', 450], ['IMG-UTZ', 'Whole abdomen ultrasound', 'IMAGING', 1500], ['PRC-ECG', '12-lead ECG', 'PROCEDURE', 400], ['PRC-NEB', 'Nebulization', 'PROCEDURE', 200], ['OTH-MC', 'Medical certificate', 'OTHER', 150]];
  await db.service.createMany({ data: svc.map(([code, name, category, price, d]) => ({ code, name, category, price, departmentId: d ? dept[d] : null })) });

  for (const [code, genericName, brandName, strength, form, unitPrice, stockOnHand, reorderLevel] of [
    ['MED-001', 'Paracetamol', 'Biogesic', '500 mg', 'tablet', 4.5, 800, 200], ['MED-002', 'Amoxicillin', 'Amoxil', '500 mg', 'capsule', 9, 300, 100],
    ['MED-003', 'Amlodipine', 'Norvasc', '5 mg', 'tablet', 12.75, 240, 60], ['MED-004', 'Metformin', 'Glucophage', '500 mg', 'tablet', 7.25, 400, 100],
    ['MED-005', 'Losartan', 'Cozaar', '50 mg', 'tablet', 14, 45, 60], ['MED-006', 'Cetirizine', 'Zyrtec', '10 mg', 'tablet', 8.5, 150, 50], ['MED-007', 'Ibuprofen', 'Advil', '200 mg', 'tablet', 7, 200, 50]])
    await db.medication.create({ data: { code, genericName, brandName, strength, form, unitPrice, stockOnHand, reorderLevel,
      movements: { create: { delta: stockOnHand, reason: 'Opening stock', userId: user.pharmacy } } } });

  const now = Date.now(), min = 60_000;
  const manila = new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
  const year = manila.slice(0, 4);
  const pts = [];
  for (const [i, [firstName, middleName, lastName, birth, sexAtBirth, phone, d]] of [
    ['Maria', 'Reyes', 'Cruz', '1990-03-14', 'Female', '0917 123 4567', 'GEN'], ['Carlos', null, 'Dela Peña', '1984-07-02', 'Male', '0918 222 1100', 'CAR'],
    ['Ana', null, 'Santos', '1998-01-25', 'Female', '0920 555 0166', 'OBG'], ['Miguel', null, 'Garcia', '2018-05-09', 'Male', '0916 444 9088', 'PED']].entries())
    pts.push(await db.patient.create({ data: { patientNo: `VT-${year}-${String(i + 1).padStart(5, '0')}`, firstName, middleName, lastName, birthDate: new Date(birth), sexAtBirth, phone, departmentId: dept[d], privacyConsentAt: new Date() } }));
  await db.counter.create({ data: { key: `patient-${year}`, value: pts.length } });
  await db.allergy.create({ data: { patientId: pts[0].id, substance: 'Amoxicillin', reaction: 'Rash', severity: 'Moderate', recordedById: user.nurse } });

  const appt = (p, d, prov, start, reason, extra) => db.appointment.create({ data: { patientId: pts[p].id, departmentId: dept[d], providerId: prov, startsAt: new Date(start), endsAt: new Date(start + 30 * min), reason, ...extra } });
  const first = await appt(0, 'GEN', user.physician, now - 40 * min, 'Fever and cough', { status: 'CHECKED_IN', queueNo: 1, checkedInAt: new Date(now - 30 * min) });
  await appt(1, 'CAR', user.cardio, now - 20 * min, 'Blood pressure follow-up', { status: 'CHECKED_IN', queueNo: 1, checkedInAt: new Date(now - 15 * min) });
  await appt(3, 'PED', user.pedia, now + 24 * 60 * min, 'Well-child visit', { status: 'REQUESTED' });
  await db.counter.createMany({ data: ['GEN', 'CAR'].map(c => ({ key: `queue-${dept[c]}-${manila}`, value: 1 })) });
  await db.vitalSign.create({ data: { patientId: pts[0].id, appointmentId: first.id, systolic: 118, diastolic: 76, heartRate: 92, respRate: 18, temperature: 38.1, spo2: 98, weightKg: 58, heightCm: 160, recordedById: user.nurse } });
  console.log('Added fictional demo data.');
}

try {
  await syncRoles();
  await reference();
  if (await db.user.count() === 0) await demo();
  console.log('Seed complete.');
} finally { await db.$disconnect(); }
