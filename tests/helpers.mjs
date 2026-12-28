import assert from 'node:assert/strict';

export const BASE = process.env.BASE_URL;
export async function raw(path, { cookie, method = 'GET', body, headers = {} } = {}) {
  const form = body instanceof FormData;
  return fetch(BASE + path, { method, redirect: 'manual', headers: { ...(cookie && { cookie }), ...(body && !form && { 'content-type': 'application/json' }), ...headers }, body: body ? (form ? body : JSON.stringify(body)) : undefined });
}
export async function login(name, password = process.env.SEED_PASSWORD) {
  const res = await raw('/api/auth/login', { method: 'POST', body: { email: `${name}@vitals.example`, password } });
  assert.equal(res.status, 200, `sign in as ${name}`);
  const cookie = res.headers.getSetCookie().filter(c => !/=;/.test(c)).at(-1).split(';')[0];
  const call = async (path, method, body, expected = 200) => {
    const r = await raw('/api/' + path, { cookie, method, body }), data = await r.json().catch(() => null);
    assert.equal(r.status, expected, `${name} ${method} ${path}: ${JSON.stringify(data)}`);
    return data;
  };
  return { cookie, get: (p, s) => call(p, 'GET', undefined, s), post: (p, b, s) => call(p, 'POST', b, s), put: (p, b, s) => call(p, 'PUT', b, s), patch: (p, b, s) => call(p, 'PATCH', b, s), del: (p, b, s) => call(p, 'DELETE', b, s) };
}
export const person = (firstName, extra = {}) => ({ firstName, lastName: 'Testcase', birthDate: '1980-02-03', sexAtBirth: 'Female', privacyConsent: true, ...extra });
export const day = offset => new Date(Date.now() + 8 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);
