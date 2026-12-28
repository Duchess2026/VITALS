'use client';
import { api } from '@/lib/client';
import { Form, Input, Panel, useApp } from './ui';

export function ChangePassword({ forced }: { forced?: boolean }) {
  const { notify } = useApp();
  return <Panel className="workspace" title={forced ? 'Choose a new password' : 'Change password'} sub={forced ? 'Your temporary password must be replaced before you continue.' : 'Your other sessions will be signed out.'}>
    <Form submit="Change password" onSubmit={async d => {
      if (d.next !== d.repeat) throw new Error('The new passwords do not match.');
      await api('auth/password', 'POST', { current: d.current, next: d.next });
      if (forced) window.location.href = '/'; else notify('Password changed.');
    }}><Input full label="Current password" name="current" type="password" autoComplete="current-password" required />
      <Input label="New password" name="next" type="password" minLength={10} autoComplete="new-password" required /><Input label="Repeat new password" name="repeat" type="password" minLength={10} autoComplete="new-password" required /></Form></Panel>;
}
