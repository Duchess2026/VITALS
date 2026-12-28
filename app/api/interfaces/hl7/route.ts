import { NextRequest } from 'next/server';
import { audit, errorResponse, HttpError, lockRow } from '@/lib/api';
import { db } from '@/lib/db';
import { ack, Hl7Error, parseOru } from '@/lib/hl7';
import { apiClient } from '@/lib/interfaces';
import { notifyPermission } from '@/lib/notify';

const reply = (s: string) => new Response(s, { headers: { 'Content-Type': 'x-application/hl7-v2+er7; charset=utf-8' } });

/** Receives laboratory results. They wait for a person to verify them, like results typed by hand. */
export async function POST(req: NextRequest) {
  try {
    const client = await apiClient(req, 'lab.write');
    if (Number(req.headers.get('content-length')) > 1_000_000) throw new HttpError(413, 'The message is too large.');
    const raw = await req.text();
    if (raw.length > 1_000_000) throw new HttpError(413, 'The message is too large.');
    let msg: ReturnType<typeof parseOru>;
    try { msg = parseOru(raw); } catch (e) {
      if (!(e instanceof Hl7Error)) throw e;
      return reply(ack(e.code, raw.split(/[\r\n]/)[0].split('|')[9] ?? '', e.message));
    }
    const key = { clientId_controlId: { clientId: client.id, controlId: msg.controlId } }, base = { type: 'ORU^R01', raw, receivedAt: new Date() };
    // A device that missed our reply sends the same message again.
    if ((await db.interfaceMessage.findUnique({ where: key }))?.status === 'ACCEPTED') return reply(ack('AA', msg.controlId, '', msg.sender, msg.version));
    try {
      await db.$transaction(async tx => {
        for (const r of msg.results) {
          const matches = await tx.clinicalOrder.findMany({ where: { accessionNo: { in: r.accessions } }, include: { encounter: { include: { patient: true } } } });
          if (matches.length !== 1) throw new Hl7Error(`No single order matches accession ${r.accessions.join(' or ')}.`);
          await lockRow(tx, 'ClinicalOrder', matches[0].id);
          const { status } = await tx.clinicalOrder.findUniqueOrThrow({ where: { id: matches[0].id } }), o = matches[0];
          if (o.encounter.patient.patientNo !== msg.patientNo) throw new Hl7Error('The patient number does not match the order.');
          if (o.type !== 'LABORATORY') throw new Hl7Error('That order is not a laboratory order.');
          if (status !== 'COLLECTED') throw new Hl7Error(`The order is ${status.toLowerCase()} and cannot take a result.`);
          const res = await tx.diagnosticResult.create({ data: { orderId: o.id, result: r.lines.join('\n'), interpretation: r.interpretation, sourceName: client.name } });
          await tx.clinicalOrder.update({ where: { id: o.id }, data: { status: 'RESULTED' } });
          await audit(req, null, 'order.result', 'ClinicalOrder', o.id, { patientId: o.encounter.patientId, resultId: res.id }, 'SUCCESS', tx, { apiClientName: client.name });
        }
        await tx.interfaceMessage.upsert({ where: key, create: { clientId: client.id, controlId: msg.controlId, status: 'ACCEPTED', ...base }, update: { status: 'ACCEPTED', error: null, ...base } });
        await notifyPermission(tx, 'lab.work', { title: 'Analyser results are waiting for verification', link: '/diagnostics' });
      });
    } catch (e) {
      if (!(e instanceof Hl7Error)) throw e;
      await db.interfaceMessage.upsert({ where: key, create: { clientId: client.id, controlId: msg.controlId, status: 'REJECTED', error: e.message, ...base }, update: { status: 'REJECTED', error: e.message, ...base } });
      return reply(ack(e.code, msg.controlId, e.message, msg.sender, msg.version));
    }
    return reply(ack('AA', msg.controlId, '', msg.sender, msg.version));
  } catch (e) { return errorResponse(e); }
}
