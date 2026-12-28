'use client';
import { api, fullName } from '@/lib/client';
import { Area, Form, Input, Modal } from './ui';

export function VitalsForm({ patient, appointmentId, onClose, onSaved }: { patient: any; appointmentId?: string; onClose: () => void; onSaved: () => void }) {
  const f = (label: string, name: string, min: number, max: number, step = 1) => <Input label={label} name={name} type="number" inputMode="decimal" min={min} max={max} step={step} />;
  return <Modal wide title="Record vital signs" sub={`Confirm two identifiers: ${fullName(patient)}, born ${patient.birthDate.slice(0, 10)}, ${patient.patientNo}`} onClose={onClose}>
    <Form submit="Save vital signs" onCancel={onClose} onSubmit={async d => { await api('vitals', 'POST', { ...d, patientId: patient.id, appointmentId }); onSaved(); }}>
      {f('Systolic (mmHg)', 'systolic', 40, 300)}{f('Diastolic (mmHg)', 'diastolic', 20, 200)}{f('Pulse (per min)', 'heartRate', 20, 300)}{f('Respiratory rate (per min)', 'respRate', 4, 100)}{f('Temperature (°C)', 'temperature', 25, 45, 0.1)}{f('Oxygen saturation (%)', 'spo2', 30, 100)}{f('Weight (kg)', 'weightKg', 0.3, 500, 0.1)}{f('Height (cm)', 'heightCm', 20, 260, 0.1)}{f('Pain score (0 to 10)', 'painScore', 0, 10)}<Area label="Nursing notes" name="notes" /></Form></Modal>;
}
