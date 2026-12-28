export class Hl7Error extends Error { constructor(message: string, public code: 'AE' | 'AR' = 'AE') { super(message); } }

export type LabResult = { accessions: string[]; lines: string[]; interpretation: string };
export type LabMessage = { controlId: string; version: string; sender: string; patientNo: string; results: LabResult[] };

const CRITICAL = ['HH', 'LL', 'AA'], ABNORMAL = ['H', 'L', 'A', '>', '<'];

/** Reads an HL7 v2 ORU^R01 message. Anything ambiguous is refused, because a guess could attach a result to the wrong patient. */
export function parseOru(raw: string): LabMessage {
  const segments = raw.trim().split(/\r\n|\r|\n/).filter(Boolean);
  if (!segments[0]?.startsWith('MSH') || segments[0].length < 9) throw new Hl7Error('The message must start with an MSH segment.', 'AR');
  const F = segments[0][3], [C, R, E] = segments[0].slice(4, 7);
  const un = (s = '') => s.split(E).reduce((out, part, i) => out + (i % 2 === 0 ? part : ({ F, S: C, T: '&', R, E, '.br': '\n' } as Record<string, string>)[part] ?? ''), '');
  const comp = (f = '', n = 1) => un(f.split(R)[0].split(C)[n - 1]).trim();
  const msh = segments[0].split(F), controlId = (msh[9] ?? '').trim();
  if (!controlId || controlId.length > 100) throw new Hl7Error('MSH-10 (message control ID) is missing.', 'AR');
  if (comp(msh[8], 1) !== 'ORU' || comp(msh[8], 2) !== 'R01') throw new Hl7Error('Only ORU^R01 messages are accepted.', 'AR');
  const pids = segments.filter(s => s.startsWith('PID' + F));
  if (pids.length !== 1) throw new Hl7Error('The message must contain exactly one PID segment.');
  const patientNo = comp(pids[0].split(F)[3]);
  if (!patientNo) throw new Hl7Error('PID-3 (patient number) is missing.');
  const results: (LabResult & { flags: string[] })[] = [];
  for (const s of segments) {
    const f = s.split(F);
    if (f[0] === 'OBR') results.push({ accessions: [comp(f[2]), comp(f[3])].filter(Boolean), lines: [], flags: [], interpretation: '' });
    else if (f[0] === 'OBX') {
      const r = results.at(-1);
      if (!r) throw new Hl7Error('An OBX segment came before any OBR segment.');
      if ((f[11] ?? '').trim() !== 'F') throw new Hl7Error('Only final results (OBX-11 = F) are accepted.');
      const name = comp(f[3], 2) || comp(f[3], 1), value = (f[5] ?? '').split(R).map(v => un(v.split(C).join(' ')).trim()).join(', ');
      if (!name || !value) throw new Hl7Error('An OBX segment has no name or value.');
      const flag = comp(f[8]).toUpperCase(), units = comp(f[6]), range = un(f[7]).trim();
      r.flags.push(flag);
      r.lines.push(`${name}: ${value}${units ? ' ' + units : ''}${range ? ` (ref ${range})` : ''}${flag && flag !== 'N' ? ` [${flag}]` : ''}`);
    }
  }
  if (!results.length || results.some(r => !r.lines.length || !r.accessions.length)) throw new Hl7Error('Each OBR segment needs an accession number and at least one OBX segment.');
  for (const r of results) r.interpretation = r.flags.some(x => CRITICAL.includes(x)) ? 'CRITICAL' : r.flags.some(x => ABNORMAL.includes(x)) ? 'ABNORMAL' : r.flags.every(x => x === 'N') ? 'NORMAL' : 'UNSPECIFIED';
  return { controlId, version: comp(msh[11]) || '2.5', sender: comp(msh[2]), patientNo, results };
}

export function ack(code: 'AA' | 'AE' | 'AR', controlId: string, error = '', to = '', version = '2.5') {
  const clean = (s: string) => s.replace(/[|^~\\&\r\n]/g, ' '), ts = new Date(Date.now() + 8 * 3600_000).toISOString().replace(/\D/g, '').slice(0, 14);
  return [`MSH|^~\\&|VITALS||${clean(to)}||${ts}||ACK^R01|ACK${Date.now()}|P|${clean(version)}`, `MSA|${code}|${clean(controlId)}|${clean(error)}`].join('\r') + '\r';
}
