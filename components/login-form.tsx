'use client';
import { HeartPulse } from 'lucide-react';
import { api } from '@/lib/client';
import { Form, Input } from './ui';

export function LoginForm() {
  return <main className="login"><div className="panel"><div className="login-brand"><div className="brand-icon"><HeartPulse size={25} /></div><div><h1>VITALS</h1><p>Versatile Informatics and Triage-Accelerated Lifesaving System</p></div></div>
    <Form submit="Sign in" onSubmit={async d => { await api('auth/login', 'POST', d); window.location.href = '/'; }}>
      <Input full label="Email" name="email" type="email" autoComplete="username" required autoFocus /><Input full label="Password" name="password" type="password" autoComplete="current-password" required /></Form></div></main>;
}
