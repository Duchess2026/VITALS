'use client';
import { useState } from 'react';
import { HeartPulse } from 'lucide-react';
import { api } from '@/lib/client';
import { Form, Input } from './ui';

export function PortalLogin() {
  const [activate, setActivate] = useState(false);
  return <main className="login"><div className="panel"><div className="login-brand"><div className="brand-icon"><HeartPulse size={25} /></div><div><h1>VITALS</h1><p>Patient portal</p></div></div>
    <Form key={String(activate)} submit={activate ? 'Activate access' : 'Sign in'} onSubmit={async d => {
      if (activate && d.password !== d.repeat) throw new Error('The passwords do not match.');
      await api(`portal/auth/${activate ? 'activate' : 'login'}`, 'POST', d); window.location.href = '/portal';
    }}>{activate && <><Input full label="Patient number" name="patientNo" placeholder="VT-2026-00001" required /><Input full label="Activation code from the front desk" name="code" autoComplete="one-time-code" required /></>}
      <Input full label="Email" name="email" type="email" autoComplete="username" required /><Input full label={activate ? 'Choose a password (at least 10 characters)' : 'Password'} name="password" type="password" minLength={activate ? 10 : undefined} autoComplete={activate ? 'new-password' : 'current-password'} required />{activate && <Input full label="Repeat password" name="repeat" type="password" autoComplete="new-password" required />}</Form>
    <button className="text-btn switch" onClick={() => setActivate(!activate)}>{activate ? 'I already have access' : 'Activate access with a code'}</button><p className="hint">Forgot your password? Ask the front desk for a new code. In an emergency, call your local emergency number.</p></div></main>;
}
