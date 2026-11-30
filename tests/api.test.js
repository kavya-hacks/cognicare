// Integration tests: boots the real server on a random port with in-memory data.
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createApp } from '../server/app.js';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-test-'));
const { server, tick } = createApp({ dataFile: ':memory:', dataDir, publicDir: path.resolve('public') });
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
  const body = { caregiverName: 'Test Person', email: 'test@x.com', password: 'longpassword', patientName: 'Grandpa T', patientAge: 80, pin: '9090' };
  const r = await call('/auth/register', { method: 'POST', body });
  assert.equal(r.status, 200);
  const list = (await call('/patients', { token: r.data.token })).data.patients;
  assert.equal(list[0].name, 'Grandpa T');
  const dup = await call('/auth/register', { method: 'POST', body: { ...body, email: 'other@x.com' } });
  assert.equal(dup.status, 409);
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
