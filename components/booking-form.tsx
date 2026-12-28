'use client';
import { useState } from 'react';
import { api, clock, todayStr, useApi } from '@/lib/client';
import { Form, Input, Modal, PatientPicker, Select } from './ui';

export function BookingForm({ patient, onClose, onSaved }: { patient?: any; onClose: () => void; onSaved: (msg: string) => void }) {
  const { data: look } = useApi('lookups');
  const [prov, setProv] = useState(''), [date, setDate] = useState(todayStr());
  const [who, setWho] = useState<any>(patient ?? null), [walkIn, setWalkIn] = useState(false), [dept, setDept] = useState('');
  const { data: free } = useApi(prov && date && !walkIn ? `schedules/${prov}?date=${date}` : null);
  return <Modal title="New appointment" sub="Walk-ins join the queue right away." onClose={onClose}>{!look ? <p className="muted">Loading…</p> :
    <Form submit={walkIn ? 'Add to queue' : 'Book appointment'} onCancel={onClose} onSubmit={async d => {
      if (!who) throw new Error('Choose a patient.');
      const r = await api('appointments', 'POST', { ...d, patientId: who.id, walkIn });
      onSaved(walkIn ? `Added to the queue as number ${r.queueNo}.` : 'Appointment booked.');
    }}><PatientPicker value={who} onChange={setWho} /><label className="full check"><input type="checkbox" checked={walkIn} onChange={e => setWalkIn(e.target.checked)} /> Walk-in, the patient is here now</label>
      <Select label="Department" name="departmentId" required blank="Choose" value={dept} onChange={e => { setDept(e.target.value); setProv(''); }} options={look.departments.filter((d: any) => d.isClinical).map((d: any) => [d.id, d.name])} />
      <Select label="Provider" name="providerId" blank="Any available" value={prov} onChange={e => setProv(e.target.value)} options={look.providers.filter((p: any) => !dept || p.departmentId === dept).map((p: any) => [p.id, p.fullName])} />
      {!walkIn && <><Input label="Date" name="date" type="date" min={todayStr()} value={date} onChange={e => setDate(e.target.value)} required />
        {free?.scheduled ? <><Select key={date} label="Free times" name="time" required blank={free.slots.length ? 'Choose' : 'No free times on this day'} options={free.slots.map((s: any) => [s.time, clock(s.time)])} /><input type="hidden" name="minutes" value={free.slots[0]?.minutes ?? 30} /></>
          : <><Input label="Time" name="time" type="time" required /><Select label="Length" name="minutes" defaultValue="30" options={['15', '30', '45', '60'].map(m => [m, `${m} minutes`])} /></>}</>}
      <Input full label="Reason for visit" name="reason" /></Form>}</Modal>;
}
