import { Prisma } from '@prisma/client';
import { dateStr, HttpError, route } from '@/lib/api';
import { db } from '@/lib/db';
import { dayRange, today } from '@/lib/time';

export const GET = route('report.read', async ({ query, log }) => {
  const from = dateStr.parse(query.get('from') || today().slice(0, 8) + '01'), to = dateStr.parse(query.get('to') || today());
  if (from > to) throw new HttpError(400, 'The start date is after the end date.');
  const range = dayRange(from, to);
  const [newPatients, appts, consults, orders, dispensed, diagnoses, payments, invoiced, departments, refunds, claims] = await Promise.all([
    db.patient.count({ where: { createdAt: range } }),
    db.appointment.groupBy({ by: ['status'], where: { startsAt: range }, _count: true }),
    db.encounter.groupBy({ by: ['departmentId'], where: { signedAt: range }, _count: true }),
    db.clinicalOrder.groupBy({ by: ['type'], where: { orderedAt: range, status: { not: 'CANCELLED' } }, _count: true }),
    db.dispense.count({ where: { dispensedAt: range } }),
    db.diagnosis.groupBy({ by: ['description'], where: { encounter: { signedAt: range } }, _count: { description: true }, orderBy: { _count: { description: 'desc' } }, take: 10 }),
    db.payment.groupBy({ by: ['method'], where: { receivedAt: range }, _sum: { amount: true }, _count: true }),
    db.invoice.aggregate({ where: { issuedAt: range, status: { not: 'VOID' } }, _sum: { total: true } }),
    db.department.findMany({ select: { id: true, name: true } }),
    db.refund.aggregate({ where: { status: 'APPROVED', decidedAt: range }, _sum: { amount: true } }),
    db.claim.groupBy({ by: ['status'], where: { createdAt: range }, _count: true, _sum: { amountClaimed: true } }),
  ]);
  const report = {
    from, to, newPatients, dispensed, refunded: refunds._sum.amount ?? new Prisma.Decimal(0),
    claims: claims.map(c => ({ label: c.status, count: c._count, amount: c._sum.amountClaimed })),
    consultations: consults.reduce((n, c) => n + c._count, 0),
    invoiced: invoiced._sum.total ?? new Prisma.Decimal(0),
    collected: payments.reduce((s, p) => s.add(p._sum.amount ?? 0), new Prisma.Decimal(0)),
    appointments: appts.map(a => ({ label: a.status, count: a._count })),
    byDepartment: consults.map(c => ({ label: departments.find(d => d.id === c.departmentId)?.name ?? '', count: c._count })).sort((a, b) => b.count - a.count),
    orders: orders.map(o => ({ label: o.type, count: o._count })),
    diagnoses: diagnoses.map(d => ({ label: d.description, count: d._count.description })),
    payments: payments.map(p => ({ label: p.method, count: p._count, amount: p._sum.amount })),
  };
  if (query.get('format') !== 'csv') return report;
  await log('report.export', 'Report', null, { from, to });
  // A leading apostrophe stops spreadsheets from running user-entered text as a formula.
  const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const rows: unknown[][] = [['Section', 'Item', 'Count', 'Amount (PHP)'], ['Period', `${from} to ${to}`], ['Summary', 'New patients', newPatients], ['Summary', 'Signed consultations', report.consultations],
    ['Summary', 'Prescriptions dispensed', dispensed], ['Summary', 'Invoiced', '', report.invoiced.toFixed(2)], ['Summary', 'Collected', '', report.collected.toFixed(2)], ['Summary', 'Refunded', '', report.refunded.toFixed(2)]];
  for (const [name, list] of [['Appointments', report.appointments], ['Consultations by department', report.byDepartment], ['Orders', report.orders], ['Diagnoses', report.diagnoses]] as const) for (const r of list) rows.push([name, r.label, r.count]);
  for (const c of report.claims) rows.push(['Claims', c.label, c.count, c.amount?.toFixed(2)]);
  for (const p of report.payments) rows.push(['Payments', p.label, p.count, p.amount?.toFixed(2)]);
  return new Response('\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="vitals-report-${from}-to-${to}.csv"` } });
});
