// Integration tests: boots the real server on a random port with in-memory data.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../server/app.js';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-test-'));
// trustProxy so each test can act as a different client via X-Forwarded-For.
const { server, tick } = createApp({ dataFile: ':memory:', dataDir, publicDir: path.resolve('public'), trustProxy: true });
let base;
test.before(() => new Promise((r) => server.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); })));
test.after(() => server.close());

async function call(p, { method = 'GET', body, token, ip } = {}) {
  const res = await fetch(base + '/api' + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(ip ? { 'X-Forwarded-For': ip } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json() };
}
const login = async (body) => (await call('/auth/login', { method: 'POST', body, ip: Math.random().toString() })).data.token;

test('patient logs in with PIN, plays a game and levels up', async () => {
  const t = await login({ pin: '4821' });
  assert.ok(t);
  const home = await call('/patient/home', { token: t });
  assert.equal(home.data.user.name, 'Ram Gupta');
  assert.equal(home.data.user.pin_hash, undefined, 'secrets never leave the server');
  const before = home.data.user.levels.memory;
  const r = await call('/games/memory/result', { method: 'POST', token: t, body: { score: 95 } });
  assert.equal(r.status, 200);
  assert.equal(r.data.level, Math.min(before + 1, 5));
  assert.equal(r.data.change, before < 5 ? 'up' : 'same');
});

test('FR-2: three wrong logins lock for 60 seconds', async () => {
  const ip = '10.9.9.9';
  for (let i = 0; i < 2; i++) assert.equal((await call('/auth/login', { method: 'POST', ip, body: { pin: '0000' } })).status, 401);
  const third = await call('/auth/login', { method: 'POST', ip, body: { pin: '0000' } });
  assert.match(third.data.error, /wait/);
  const locked = await call('/auth/login', { method: 'POST', ip, body: { pin: '4821' } });
  assert.equal(locked.status, 429);
});

test('role checks: patient cannot open caregiver endpoints, caregiver cannot see unlinked patient', async () => {
  const p = await login({ pin: '4821' });
  assert.equal((await call('/patients', { token: p })).status, 403);
  const anita = await login({ email: 'anita@mail.com', password: 'Pass@1234' });
  assert.equal((await call('/patients/p-kamla/overview', { token: anita })).status, 403);
  assert.equal((await call('/patients/p-ram/overview', { token: anita })).status, 200);
  assert.equal((await call('/patients')).status, 401);
});

test('caregiver overview shows the seeded decline flag', async () => {
  const anita = await login({ email: 'anita@mail.com', password: 'Pass@1234' });
  const o = (await call('/patients/p-ram/overview', { token: anita })).data;
  assert.equal(o.analysis.decline, true);
  assert.equal(o.series.length, 14);
});

test('reminder CRUD + patient marks it done', async () => {
  const anita = await login({ email: 'anita@mail.com', password: 'Pass@1234' });
  const bad = await call('/patients/p-ram/reminders', { method: 'POST', token: anita, body: { title: '', time: '99:99', type: 'x' } });
  assert.equal(bad.status, 400);
  assert.deepEqual(Object.keys(bad.data.errors).sort(), ['time', 'title', 'type']);
  const r = (await call('/patients/p-ram/reminders', { method: 'POST', token: anita, body: { title: 'Vitamin D', time: '00:00', type: 'medicine' } })).data.reminder;
  const p = await login({ pin: '4821' });
  const done = await call(`/reminders/${r.id}/done`, { method: 'POST', token: p });
  assert.equal(done.data.reminders.find((x) => x.id === r.id).status, 'done');
});

test('SOS raises an alert the caregiver can acknowledge', async () => {
  const p = await login({ pin: '4821' });
  const s = await call('/sos', { method: 'POST', token: p, body: { lat: 30.35, lng: 76.37 } });
  assert.equal(s.status, 200);
  assert.match(s.data.alert.location, /maps\.google\.com/);
  const anita = await login({ email: 'anita@mail.com', password: 'Pass@1234' });
  assert.equal((await call(`/alerts/${s.data.alert.id}/ack`, { method: 'POST', token: anita })).status, 200);
});

test('register creates a linked caregiver + patient and rejects duplicate PINs', async () => {
  const body = { caregiverName: 'Test Person', email: 'test@x.com', password: 'longpassword', patientName: 'Grandpa T', patientAge: 80, patientGender: 'male', pin: '9090' };
  const r = await call('/auth/register', { method: 'POST', body });
  assert.equal(r.status, 200);
  const list = (await call('/patients', { token: r.data.token })).data.patients;
  assert.equal(list[0].name, 'Grandpa T');
  const dup = await call('/auth/register', { method: 'POST', body: { ...body, email: 'other@x.com' } });
  assert.equal(dup.status, 409);
});

test('gender: required at sign-up, stored, and editable by the caregiver', async () => {
  const base = { caregiverName: 'Gen Tester', email: 'gen@x.com', password: 'longpassword', patientName: 'Nani G', patientAge: 77, pin: '3141' };
  const missing = await call('/auth/register', { method: 'POST', body: base });
  assert.equal(missing.status, 400);
  assert.ok(missing.data.errors.patientGender);
  assert.equal((await call('/auth/register', { method: 'POST', body: { ...base, patientGender: 'robot' } })).status, 400);
  const r = await call('/auth/register', { method: 'POST', body: { ...base, patientGender: 'female' } });
  assert.equal(r.status, 200);
  const cg = r.data.token;
  const p = (await call('/patients', { token: cg })).data.patients[0];
  const before = (await call(`/patients/${p.id}/overview`, { token: cg })).data.patient;
  assert.equal(before.gender, 'female');
  const upd = await call(`/patients/${p.id}`, { method: 'PUT', token: cg, body: { gender: 'unspecified' } });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.patient.gender, 'unspecified');
  assert.notEqual(upd.data.patient.avatar, before.avatar, 'cartoon redrawn to match');
  assert.equal((await call(`/patients/${p.id}`, { method: 'PUT', token: cg, body: { gender: 'x' } })).status, 400);
  // Saving other settings without changing gender leaves it alone.
  const same = await call(`/patients/${p.id}`, { method: 'PUT', token: cg, body: { stage: 'moderate', gender: 'unspecified' } });
  assert.equal(same.data.patient.avatar, upd.data.patient.avatar);
});

test('"PIN taken" at registration counts as a wrong PIN try (no free PIN guessing)', async () => {
  const ip = '10.7.7.7';
  const reg = (n) => call('/auth/register', { method: 'POST', ip, body: { caregiverName: 'Probe Person', email: `probe${n}@x.com`, password: 'longpassword', patientName: 'Probe P', patientAge: 80, patientGender: 'unspecified', pin: '4821' } });
  for (let i = 0; i < 3; i++) assert.equal((await reg(i)).status, 409);
  assert.equal((await reg(9)).status, 429, 'locked after 3 "taken" answers');
  assert.equal((await call('/auth/login', { method: 'POST', ip, body: { pin: '4821' } })).status, 429, 'same lock as the PIN login');
});

test('email lock is per account: one caregiver\'s typos do not lock others on the same network', async () => {
  const ip = '10.6.6.6';
  for (let i = 0; i < 3; i++) await call('/auth/login', { method: 'POST', ip, body: { email: 'doctor@mail.com', password: 'nope' } });
  assert.equal((await call('/auth/login', { method: 'POST', ip, body: { email: 'doctor@mail.com', password: 'Pass@1234' } })).status, 429);
  assert.equal((await call('/auth/login', { method: 'POST', ip, body: { email: 'anita@mail.com', password: 'Pass@1234' } })).status, 200);
  assert.equal((await call('/auth/login', { method: 'POST', ip, body: { pin: '4821' } })).status, 200);
});

test('logout revokes the token on the server', async () => {
  const t = await login({ pin: '4821' });
  assert.equal((await call('/me', { token: t })).status, 200);
  assert.equal((await call('/auth/logout', { method: 'POST', token: t })).status, 200);
  assert.equal((await call('/me', { token: t })).status, 401);
  assert.equal((await call('/me', { token: await login({ pin: '4821' }) })).status, 200, 'a fresh login still works');
});

test('caregiver changes a PIN: old PIN and old sessions stop working', async () => {
  const cg = await login({ email: 'test@x.com', password: 'longpassword' });
  const pid = (await call('/patients', { token: cg })).data.patients[0].id;
  const oldTok = await login({ pin: '9090' });
  assert.ok(oldTok);
  assert.equal((await call(`/patients/${pid}/pin`, { method: 'POST', token: cg, ip: '10.5.5.1', body: { pin: '12a4' } })).status, 400);
  assert.equal((await call(`/patients/${pid}/pin`, { method: 'POST', token: cg, ip: '10.5.5.1', body: { pin: '1357' } })).status, 409, "can't take another patient's PIN");
  assert.equal((await call(`/patients/${pid}/pin`, { method: 'POST', token: cg, ip: '10.5.5.1', body: { pin: '2468' } })).status, 200);
  assert.equal((await call('/me', { token: oldTok })).status, 401, 'old session signed out');
  assert.equal((await call('/auth/login', { method: 'POST', ip: '10.5.5.2', body: { pin: '9090' } })).status, 401, 'old PIN rejected');
  const fresh = await login({ pin: '2468' });
  assert.equal((await call('/patient/home', { token: fresh })).data.user.name, 'Grandpa T');
  assert.equal((await call('/patient/home', { token: fresh })).data.user.pin_tag, undefined, 'lookup tag never leaves the server');
  // Only linked caregivers / admins may do this.
  const anita = await login({ email: 'anita@mail.com', password: 'Pass@1234' });
  assert.equal((await call(`/patients/${pid}/pin`, { method: 'POST', token: anita, body: { pin: '1111' } })).status, 403);
  assert.equal((await call(`/patients/${pid}/pin`, { method: 'POST', token: fresh, body: { pin: '1111' } })).status, 403);
});

test('admin publishes a custom quiz that patients can play', async () => {
  const a = await login({ email: 'admin@cognicare.app', password: 'Admin@123' });
  const g = await call('/admin/games', { method: 'POST', token: a, body: { name: 'Test Quiz', content: 'Q | A | B, C' } });
  assert.equal(g.status, 200);
  const p = await login({ pin: '1357' });
  assert.equal((await call(`/games/${g.data.game.id}/result`, { method: 'POST', token: p, body: { score: 50 } })).status, 200);
  assert.equal((await call('/admin/stats', { token: p })).status, 403);
});

test('scheduler tick runs without errors', () => { tick(); tick(); });

test('static files revalidate: no-cache + ETag, 304 when unchanged', async () => {
  for (const p of ['/js/app.js', '/css/app.css', '/', '/some/spa/route']) {
    const first = await fetch(base + p);
    await first.arrayBuffer();
    assert.equal(first.status, 200, p);
    assert.equal(first.headers.get('cache-control'), 'no-cache', p);
    const tag = first.headers.get('etag');
    assert.match(tag, /^"[\w-]+"$/, p);
    const again = await fetch(base + p, { headers: { 'If-None-Match': tag } });
    assert.equal(again.status, 304, p);
    const stale = await fetch(base + p, { headers: { 'If-None-Match': '"old-version"' } });
    assert.equal(stale.status, 200, `${p} re-downloads when the file changed`);
    await stale.arrayBuffer();
  }
});

// Boots a second, separate server; returns a PIN-login helper and a close function.
async function bootApp(opts) {
  const app = createApp({ dataFile: ':memory:', dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'cc-test-')), publicDir: path.resolve('public'), ...opts });
  await new Promise((r) => app.server.listen(0, r));
  const url = `http://localhost:${app.server.address().port}/api/auth/login`;
  const tryPin = async (pin, xff) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(xff ? { 'X-Forwarded-For': xff } : {}) }, body: JSON.stringify({ pin }) })).status;
  return { app, tryPin, close: () => new Promise((r) => app.server.close(r)) };
}

test('without trustProxy, a fake X-Forwarded-For cannot dodge the lock', async () => {
  const { tryPin, close } = await bootApp({ trustProxy: 0 });
  try {
    for (let i = 0; i < 3; i++) assert.equal(await tryPin('0000', `1.2.3.${i}`), 401);
    assert.equal(await tryPin('4821', '1.2.3.99'), 429, 'new fake IP, still locked');
  } finally { await close(); }
});

test('behind one proxy, the lock uses the address the proxy added, not ones the client faked', async () => {
  const { tryPin, close } = await bootApp({ trustProxy: 1 });
  try {
    // Client fakes a new first entry each time; the proxy appends the real address last.
    for (let i = 0; i < 3; i++) assert.equal(await tryPin('0000', `6.6.6.${i}, 203.0.113.5`), 401);
    assert.equal(await tryPin('4821', '6.6.6.99, 203.0.113.5'), 429, 'faked first entry does not help');
    assert.equal(await tryPin('4821', '203.0.113.6'), 200, 'other visitors are not locked out');
  } finally { await close(); }
});

test('TRUST_PROXY=x-real-ip (Railway): the lock follows X-Real-IP, set by the platform edge', async () => {
  const { app, close } = await bootApp({ trustProxy: 'x-real-ip' });
  const url = `http://localhost:${app.server.address().port}/api/auth/login`;
  const tryPin = async (pin, realIp, xff) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Real-IP': realIp, 'X-Forwarded-For': xff }, body: JSON.stringify({ pin }) })).status;
  try {
    // X-Forwarded-For changes on every request (as seen on Railway); X-Real-IP stays the visitor's.
    for (let i = 0; i < 3; i++) assert.equal(await tryPin('0000', '203.0.113.9', `10.0.0.${i}`), 401);
    assert.equal(await tryPin('4821', '203.0.113.9', '10.0.0.99'), 429, 'locked even though XFF changed');
    assert.equal(await tryPin('4821', '198.51.100.7', '10.0.0.1'), 200, 'other visitors are not locked out');
  } finally { await close(); }
});

test('TRUST_PROXY values are parsed safely', async () => {
  const { parseTrustProxy } = await import('../server/app.js');
  assert.deepEqual(parseTrustProxy(undefined), { hops: 0 });
  assert.deepEqual(parseTrustProxy('1'), { hops: 1 });
  assert.deepEqual(parseTrustProxy(true), { hops: 1 });
  assert.deepEqual(parseTrustProxy('X-Real-IP'), { header: 'x-real-ip' });
  assert.deepEqual(parseTrustProxy('false'), { hops: 0 });
  assert.deepEqual(parseTrustProxy('bad header!'), { hops: 0 });
});

test('PIN logins keep working after the secret key changes', async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-test-'));
  const dataFile = path.join(work, 'db.json');
  const dirWithKey = (k) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-key-')); fs.writeFileSync(path.join(d, '.secret'), k); return d; };
  const one = await bootApp({ dataFile, dataDir: dirWithKey('first-key'), trustProxy: 1 });
  assert.equal(await one.tryPin('4821', '198.51.100.1'), 200); // tags Ram's PIN with the first key
  one.app.db.flush(); await one.close();
  const two = await bootApp({ dataFile, dataDir: dirWithKey('second-key'), trustProxy: 1 });
  try {
    assert.equal(await two.tryPin('4821', '198.51.100.2'), 200, 'found again and re-tagged with the new key');
    assert.equal(await two.tryPin('4821', '198.51.100.3'), 200, 'fast path works with the new tag');
    assert.equal(await two.tryPin('0000', '198.51.100.4'), 401);
  } finally { await two.close(); }
});
