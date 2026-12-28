'use client';
import { useState } from 'react';
import { ApiError, api, fullName, todayStr, useApi } from '@/lib/client';
import { Form, Input, Modal, Select } from './ui';

/** Registers a patient, or edits one when `patient` is given. */
export function PatientForm({ patient, onClose, onSaved }: { patient?: any; onClose: () => void; onSaved: (id: string) => void }) {
  const { data: look } = useApi('lookups');
  const [dups, setDups] = useState<any[]>([]);
  const p = patient ?? {};
  return <Modal wide title={patient ? 'Edit patient details' : 'Register new patient'} sub={patient ? patient.patientNo : 'Search first, so the same person is not registered twice.'} onClose={onClose}>
    {!look ? <p className="muted">Loading…</p> : <Form submit={patient ? 'Save changes' : dups.length ? 'Register as a different person' : 'Register patient'} onCancel={onClose} onSubmit={async raw => {
      const d = { ...raw, messageConsent: raw.messageConsent === 'on' } as Record<string, any>;
      if (patient) { await api(`patients/${patient.id}`, 'PATCH', d); onSaved(patient.id); return; }
      try { onSaved((await api('patients', 'POST', { ...d, privacyConsent: d.privacyConsent === 'on', confirmDuplicate: dups.length > 0 })).id); }
      catch (e) { if (e instanceof ApiError && e.data.duplicates) setDups(e.data.duplicates); throw e; }
    }}>
      <Input label="First name" name="firstName" defaultValue={p.firstName} required onChange={() => setDups([])} /><Input label="Middle name" name="middleName" defaultValue={p.middleName} />
      <Input label="Last name" name="lastName" defaultValue={p.lastName} required onChange={() => setDups([])} /><Input label="Suffix" name="suffix" defaultValue={p.suffix} placeholder="Jr., III" />
      <Input label="Birth date" name="birthDate" type="date" min="1900-01-01" max={todayStr()} defaultValue={p.birthDate?.slice(0, 10)} required onChange={() => setDups([])} /><Select label="Sex at birth" name="sexAtBirth" required blank="Choose" defaultValue={p.sexAtBirth ?? ''} options={['Female', 'Male', 'Not stated']} />
      <Input label="Contact number" name="phone" type="tel" defaultValue={p.phone} placeholder="09XX XXX XXXX" /><Input label="Email" name="email" type="email" defaultValue={p.email} />
      <Input full label="Address" name="address" defaultValue={p.address} />
      <Select label="Department" name="departmentId" blank="Not assigned" defaultValue={p.departmentId ?? ''} options={look.departments.filter((d: any) => d.isClinical).map((d: any) => [d.id, d.name])} /><Select label="Civil status" name="civilStatus" blank="Not stated" defaultValue={p.civilStatus ?? ''} options={['Single', 'Married', 'Widowed', 'Separated']} />
      <Select label="Blood type" name="bloodType" blank="Not recorded" defaultValue={p.bloodType ?? ''} options={['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']} /><Input label="PhilHealth number" name="philHealthNo" defaultValue={p.philHealthNo} />
      <Input full label="Emergency contact" name="emergencyContact" defaultValue={p.emergencyContact} placeholder="Name, relationship and phone" />
      <label className="full check"><input type="checkbox" name="messageConsent" defaultChecked={p.messageConsent} /> The patient agrees to receive appointment messages by email or SMS.</label>
      {patient ? <Select label="Record status" name="status" defaultValue={p.status} options={[['ACTIVE', 'Active'], ['INACTIVE', 'Inactive'], ['DECEASED', 'Deceased']]} />
        : <label className="full check"><input type="checkbox" name="privacyConsent" required /> The patient has received the privacy notice and agrees to registration.</label>}
      {dups.length > 0 && <div className="full picked"><div>{dups.map(x => <a key={x.id} className="text-btn" href={`/patients/${x.id}`}>Open existing: {fullName(x)}, {x.patientNo}</a>)}</div></div>}
    </Form>}</Modal>;
}
