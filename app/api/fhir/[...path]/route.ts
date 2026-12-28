import type { Prisma } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { audit, HttpError } from '@/lib/api';
import { db } from '@/lib/db';
import * as map from '@/lib/fhir';
import { apiClient } from '@/lib/interfaces';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Content-Type': 'application/fhir+json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (status: number, text: string) => json({ resourceType: 'OperationOutcome', issue: [{ severity: 'error', code: status === 404 ? 'not-found' : status === 401 ? 'login' : status === 403 ? 'forbidden' : status >= 500 ? 'exception' : 'invalid', diagnostics: text }] }, status);

const signed = { signedAt: { not: null } };
const verified = { where: { verifiedAt: { not: null } }, include: { verifiedBy: { select: { fullName: true } } } } as const;
type Page = { skip: number; take: number };
type Search = { list: (q: URLSearchParams, p: Page, id?: string) => Promise<object[]>; params: string[] };
/** Everything except Patient and ServiceRequest must be asked for one patient at a time. */
const patientOf = (q: URLSearchParams, id?: string) => {
  const p = q.get('patient')?.replace(/^Patient\//, '');
  if (!p && !id) throw new HttpError(400, 'The patient parameter is required.');
  return p || undefined;
};
const like = (v: string | null) => (v ? { startsWith: v, mode: 'insensitive' as const } : undefined);

const RESOURCES: Record<string, Search> = {
  Patient: { params: ['_id', 'identifier', 'family', 'given', 'birthdate'], list: async (q, p, id) => {
    const birth = q.get('birthdate');
    if (birth && !/^\d{4}-\d{2}-\d{2}$/.test(birth)) throw new HttpError(400, 'birthdate must be YYYY-MM-DD.');
    return (await db.patient.findMany({ where: { id: id ?? q.get('_id') ?? undefined, patientNo: q.get('identifier')?.split('|').at(-1), lastName: like(q.get('family')), firstName: like(q.get('given')), birthDate: birth ? new Date(birth) : undefined }, orderBy: { id: 'asc' }, ...p })).map(map.patient);
  } },
  AllergyIntolerance: { params: ['patient'], list: async (q, p, id) => (await db.allergy.findMany({ where: { id, patientId: patientOf(q, id), active: true }, orderBy: { id: 'asc' }, ...p })).map(map.allergy) },
  Appointment: { params: ['patient'], list: async (q, p, id) => (await db.appointment.findMany({ where: { id, patientId: patientOf(q, id) }, include: { provider: true, department: true }, orderBy: { id: 'asc' }, ...p })).map(map.appointment) },
  Encounter: { params: ['patient'], list: async (q, p, id) => (await db.encounter.findMany({ where: { id, patientId: patientOf(q, id), ...signed }, include: { provider: true, department: true, diagnoses: true }, orderBy: { id: 'asc' }, ...p })).map(map.encounter) },
  Observation: { params: ['patient'], list: async (q, p, id) => (await db.vitalSign.findMany({ where: { id, patientId: patientOf(q, id) }, orderBy: { id: 'asc' }, ...p })).map(map.vitals) },
  DiagnosticReport: { params: ['patient'], list: async (q, p, id) => (await db.clinicalOrder.findMany({ where: { id, status: 'VERIFIED', encounter: { patientId: patientOf(q, id) } }, include: { service: true, encounter: true, results: verified, imagingStudies: true }, orderBy: { id: 'asc' }, ...p })).map(map.report) },
  MedicationRequest: { params: ['patient'], list: async (q, p, id) => (await db.prescription.findMany({ where: { id, encounter: { patientId: patientOf(q, id), ...signed } }, include: { medication: true, encounter: { include: { provider: true } } }, orderBy: { id: 'asc' }, ...p })).map(map.medicationRequest) },
  ServiceRequest: { params: ['patient', 'status', 'identifier', 'category'], list: async (q, p, id) => {
    const status = q.get('status'), cat = q.get('category')?.toUpperCase();
    if (status && status !== 'active') throw new HttpError(400, 'Only status=active is supported.');
    if (cat && cat !== 'LABORATORY' && cat !== 'IMAGING') throw new HttpError(400, 'category must be laboratory or imaging.');
    if (!id && !status && !q.get('identifier')) patientOf(q);
    const where: Prisma.ClinicalOrderWhereInput = { id, type: cat as 'LABORATORY' | 'IMAGING' | undefined, accessionNo: q.get('identifier')?.split('|').at(-1), status: status ? { in: ['ORDERED', 'COLLECTED'] } : undefined, encounter: q.get('patient') ? { patientId: patientOf(q) } : undefined };
    return (await db.clinicalOrder.findMany({ where, include: { service: true, signedBy: true, encounter: { include: { patient: true } } }, orderBy: { id: 'asc' }, ...p })).map(map.serviceRequest);
  } },
};

export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  try {
    const [type, id, extra] = (await ctx.params).path;
    if (type === 'metadata' && !id) return json(map.capability(Object.entries(RESOURCES).map(([k, r]) => [k, r.params])));
    const client = await apiClient(req, 'fhir.read');
    const r = Object.hasOwn(RESOURCES, type) ? RESOURCES[type] : null;
    if (!r || extra) return fail(404, 'This resource is not supported.');
    const q = req.nextUrl.searchParams, via = { apiClientName: client.name };
    if (id) {
      const [one] = await r.list(new URLSearchParams(), { skip: 0, take: 1 }, id);
      await audit(req, null, 'fhir.read', type, id, undefined, one ? 'SUCCESS' : 'FAILED', db, via);
      return one ? json(one) : fail(404, `${type}/${id} was not found.`);
    }
    // Ignoring an unknown filter would return more patients than the caller asked for.
    const unknown = [...q.keys()].find(k => !['_count', '_page', '_format', ...r.params].includes(k));
    if (unknown) return fail(400, `Unsupported search parameter: ${unknown}`);
    const count = Math.min(100, Math.max(1, Number(q.get('_count')) || 50)), page = Math.max(1, Math.floor(Number(q.get('_page'))) || 1);
    const rows = await r.list(q, { skip: (page - 1) * count, take: count + 1 }), list = rows.slice(0, count) as { id: string }[];
    await audit(req, null, 'fhir.search', type, q.get('patient'), { query: q.toString().slice(0, 300), returned: list.length }, 'SUCCESS', db, via);
    const base = `${process.env.APP_BASE_URL || req.nextUrl.origin}/api/fhir`, url = (n: number) => { const u = new URLSearchParams(q); u.set('_page', String(n)); return `${base}/${type}?${u}`; };
    return json({ resourceType: 'Bundle', type: 'searchset', link: [{ relation: 'self', url: url(page) }, ...(rows.length > count ? [{ relation: 'next', url: url(page + 1) }] : [])], entry: list.map(x => ({ fullUrl: `${base}/${type}/${x.id}`, resource: x, search: { mode: 'match' } })) });
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message);
    console.error(e);
    return fail(500, 'The request failed.');
  }
}
