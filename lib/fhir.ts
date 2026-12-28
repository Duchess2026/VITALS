// Maps VITALS records to FHIR R4 resources.
const ref = (type: string, id: string, display?: string) => ({ reference: `${type}/${id}`, display });
const strip = (o: any): any => Array.isArray(o) ? o.map(strip) : o && typeof o === 'object' && !(o instanceof Date) ? Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && !(Array.isArray(v) && !v.length)).map(([k, v]) => [k, strip(v)])) : o;
const SYS = 'urn:vitals:', TERM = 'http://terminology.hl7.org/CodeSystem/';
const name = (p: any) => [p.firstName, p.middleName, p.lastName, p.suffix].filter(Boolean).join(' ');

export const patient = (p: any) => strip({ resourceType: 'Patient', id: p.id, meta: { lastUpdated: p.updatedAt }, active: p.status === 'ACTIVE',
  identifier: [{ system: SYS + 'patient-no', value: p.patientNo }, p.philHealthNo && { system: SYS + 'philhealth-no', value: p.philHealthNo }].filter(Boolean),
  name: [{ use: 'official', family: p.lastName, given: [p.firstName, p.middleName].filter(Boolean), suffix: p.suffix ? [p.suffix] : null }],
  gender: { Female: 'female', Male: 'male' }[p.sexAtBirth as string] ?? 'unknown', birthDate: p.birthDate.toISOString().slice(0, 10), deceasedBoolean: p.status === 'DECEASED' ? true : null,
  telecom: [p.phone && { system: 'phone', value: p.phone }, p.email && { system: 'email', value: p.email }].filter(Boolean), address: p.address ? [{ text: p.address }] : null });

export const allergy = (a: any) => strip({ resourceType: 'AllergyIntolerance', id: a.id, clinicalStatus: { coding: [{ system: TERM + 'allergyintolerance-clinical', code: 'active' }] }, code: { text: a.substance }, patient: ref('Patient', a.patientId), recordedDate: a.createdAt,
  reaction: a.reaction ? [{ manifestation: [{ text: a.reaction }], severity: ({ Mild: 'mild', Moderate: 'moderate', Severe: 'severe' } as any)[a.severity] }] : null });

export const appointment = (a: any) => strip({ resourceType: 'Appointment', id: a.id, status: { REQUESTED: 'proposed', CONFIRMED: 'booked', CHECKED_IN: 'checked-in', IN_CONSULTATION: 'arrived', COMPLETED: 'fulfilled', CANCELLED: 'cancelled', NO_SHOW: 'noshow' }[a.status as string],
  serviceType: [{ text: a.department.name }], start: a.startsAt, end: a.endsAt, participant: [{ actor: ref('Patient', a.patientId), status: 'accepted' }, a.provider && { actor: { display: a.provider.fullName }, status: 'accepted' }].filter(Boolean) });

export const encounter = (e: any) => strip({ resourceType: 'Encounter', id: e.id, status: 'finished', class: { system: TERM + 'v3-ActCode', code: 'AMB' }, subject: ref('Patient', e.patientId), serviceType: { text: e.department.name }, period: { start: e.startedAt, end: e.signedAt }, participant: [{ individual: { display: e.provider.fullName } }],
  reasonCode: e.diagnoses.map((d: any) => ({ coding: d.code ? [{ system: 'http://hl7.org/fhir/sid/icd-10', code: d.code }] : null, text: d.description })) });

const VITALS: [string, string, string, string, string][] = [['heartRate', '8867-4', 'Heart rate', '/min', '/min'], ['respRate', '9279-1', 'Respiratory rate', '/min', '/min'], ['temperature', '8310-5', 'Body temperature', '°C', 'Cel'], ['spo2', '59408-5', 'Oxygen saturation by pulse oximetry', '%', '%'],
  ['weightKg', '29463-7', 'Body weight', 'kg', 'kg'], ['heightCm', '8302-2', 'Body height', 'cm', 'cm'], ['systolic', '8480-6', 'Systolic blood pressure', 'mmHg', 'mm[Hg]'], ['diastolic', '8462-4', 'Diastolic blood pressure', 'mmHg', 'mm[Hg]']];
const loinc = (code: string, display: string) => ({ coding: [{ system: 'http://loinc.org', code, display }], text: display });
/** One set of vital signs becomes one panel with a component for each measurement. */
export const vitals = (v: any) => strip({ resourceType: 'Observation', id: v.id, status: 'final', category: [{ coding: [{ system: TERM + 'observation-category', code: 'vital-signs' }] }], code: loinc('85353-1', 'Vital signs panel'), subject: ref('Patient', v.patientId), effectiveDateTime: v.recordedAt,
  component: VITALS.filter(([k]) => v[k] != null).map(([k, code, text, unit, ucum]) => ({ code: loinc(code, text), valueQuantity: { value: Number(v[k]), unit, system: 'http://unitsofmeasure.org', code: ucum } })) });

export const report = (o: any) => { const r = o.results[0]; return strip({ resourceType: 'DiagnosticReport', id: o.id, status: 'final', identifier: o.accessionNo ? [{ system: SYS + 'accession', value: o.accessionNo }] : null, basedOn: [ref('ServiceRequest', o.id)], category: [{ text: o.type === 'IMAGING' ? 'Imaging' : 'Laboratory' }],
  code: { coding: [{ system: SYS + 'service', code: o.service.code }], text: o.description }, subject: ref('Patient', o.encounter.patientId), effectiveDateTime: r?.performedAt, issued: r?.verifiedAt, resultsInterpreter: r?.verifiedBy ? [{ display: r.verifiedBy.fullName }] : null,
  conclusion: r ? `${r.result}\nInterpretation: ${r.interpretation.toLowerCase()}` : null, imagingStudy: o.imagingStudies.map((s: any) => ({ identifier: { system: 'urn:dicom:uid', value: `urn:oid:${s.studyUid}` }, display: s.description ?? s.modality })) }); };

export const medicationRequest = (p: any) => strip({ resourceType: 'MedicationRequest', id: p.id, status: { PENDING: 'active', PARTIALLY_DISPENSED: 'active', DISPENSED: 'completed', CLOSED: 'stopped', REJECTED: 'cancelled', CANCELLED: 'cancelled' }[p.status as string], intent: 'order',
  medicationCodeableConcept: { text: [p.medication.genericName, p.medication.strength, p.medication.form].filter(Boolean).join(' ') }, subject: ref('Patient', p.encounter.patientId), encounter: ref('Encounter', p.encounterId), authoredOn: p.prescribedAt, requester: { display: p.encounter.provider.fullName },
  dosageInstruction: [{ text: [p.dose, p.route, p.frequency, p.duration, p.instructions].filter(Boolean).join(', ') }], dispenseRequest: { quantity: { value: p.quantity } } });

export const serviceRequest = (o: any) => strip({ resourceType: 'ServiceRequest', id: o.id, identifier: o.accessionNo ? [{ system: SYS + 'accession', value: o.accessionNo }] : null, status: o.status === 'CANCELLED' ? 'revoked' : o.status === 'VERIFIED' ? 'completed' : 'active', intent: 'order', category: [{ text: o.type === 'IMAGING' ? 'Imaging' : 'Laboratory' }],
  code: { coding: [{ system: SYS + 'service', code: o.service.code }], text: o.description }, subject: { ...ref('Patient', o.encounter.patientId, name(o.encounter.patient)), identifier: { system: SYS + 'patient-no', value: o.encounter.patient.patientNo } }, authoredOn: o.orderedAt, requester: { display: o.signedBy.fullName }, note: o.notes ? [{ text: o.notes }] : null });

export const capability = (resources: [string, string[]][]) => ({ resourceType: 'CapabilityStatement', status: 'active', date: '2026-12-28', kind: 'instance', software: { name: 'VITALS' }, implementation: { description: 'VITALS read-only FHIR API' }, fhirVersion: '4.0.1', format: ['json'],
  rest: [{ mode: 'server', security: { description: 'Send the interface key as a Bearer token.' }, resource: resources.map(([type, params]) => ({ type, interaction: [{ code: 'read' }, { code: 'search-type' }], searchParam: params.map(name => ({ name, type: name === 'patient' ? 'reference' : name === 'birthdate' ? 'date' : ['family', 'given'].includes(name) ? 'string' : 'token' })) })) }] });
