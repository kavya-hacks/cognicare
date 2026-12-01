// CogniCare 2.0 — HTTP API + static file server + live events (SSE).
// Built on Node's standard library only: no npm install needed.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createDb } from './db.js';
import { hashSecret, checkSecret, signToken, verifyToken, loadSecret, createLimiter, pinTag, pinKeyId } from './auth.js';
import { avatarSvg } from './avatar.js';
import { GAME_TYPES } from './seed.js';
import * as R from './logic/rules.js';
import * as V from './logic/validation.js';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const fail = (status, msg, extra) => { throw new HttpError(status, msg, extra); };

// trustProxy tells the server where the visitor's real address is when it runs behind a proxy:
//  - a header name (TRUST_PROXY=x-real-ip on Railway): the platform's edge overwrites that header
//    with the visitor's address on every request, so it can be used as is;
//  - a number of proxies (TRUST_PROXY=1 on Render/Fly): each proxy appends the address it saw to
//    X-Forwarded-For, so the visitor is the entry that many places from the RIGHT;
//  - unset / 0 (default): forwarding headers are ignored, so a fake one can't dodge the login lock.
export function parseTrustProxy(v) {
  if (v === true) return { hops: 1 };
  const s = String(v ?? '').trim().toLowerCase();
  if (/^\d+$/.test(s)) return { hops: Number(s) };
  if (/^[a-z0-9-]+$/.test(s) && s !== 'false') return { header: s };
  return { hops: 0 };
}
export function createApp({ dataFile, dataDir, publicDir, now = () => new Date(), trustProxy = process.env.TRUST_PROXY }) {
  const { hops: proxyHops = 0, header: ipHeader } = parseTrustProxy(trustProxy);
  const db = createDb(dataFile);
  const SECRET = loadSecret(dataDir);
  const limiter = createLimiter();

  // If the secret changed (new COGNICARE_SECRET, lost data/.secret), old PIN tags no longer
  // match anything. Drop them: those patients are found by the one-time scan at their next
  // login and tagged again with the current key. The scrypt PIN hashes don't depend on the secret.
  const PIN_KID = pinKeyId(SECRET);
  const dropStaleTags = () => {
    for (const u of db.all('users')) if (u.pin_tag && u.pin_kid !== PIN_KID) db.update('users', u.id, { pin_tag: undefined, pin_kid: undefined });
  };
  dropStaleTags();

  // ---------------- live events hub (SSE) ----------------
  const clients = new Map(); // userId -> Set<res>
  function push(userId, event, payload) {
    const set = clients.get(userId);
    if (!set) return 0;
    for (const res of set) res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    return set.size;
  }
  function watchersOf(patientId) {
    const ids = db.filter('links', (l) => l.patient_id === patientId).map((l) => l.user_id);
    return [...ids, ...db.filter('users', (u) => u.role === 'admin').map((u) => u.id)];
  }
  function raiseAlert(patientId, type, title, message, extra = {}) {
    const a = db.insert('alerts', { patient_id: patientId, type, title, message, ack: false, ...extra });
    const p = db.byId('users', patientId);
    for (const id of watchersOf(patientId)) push(id, 'alert', { ...a, patient_name: p?.name });
    return a;
  }

  // ---------------- helpers ----------------
  const publicUser = (u) => {
    if (!u) return null;
    const { pass_hash, pin_hash, pin_tag, pin_kid, token_v, ...rest } = u;
    return rest;
  };
  // One HMAC lookup + one scrypt check, instead of scrypt against every patient.
  // Patients created before pin_tag existed are found by the old scan once, then tagged.
  function findPatientByPin(pin) {
    const tag = pinTag(pin, SECRET);
    const hit = db.find('users', (u) => u.role === 'patient' && u.pin_tag === tag && u.pin_kid === PIN_KID);
    if (hit) return checkSecret(pin, hit.pin_hash) ? hit : null;
    const legacy = db.find('users', (u) => u.role === 'patient' && (!u.pin_tag || u.pin_kid !== PIN_KID) && checkSecret(pin, u.pin_hash));
    if (legacy) db.update('users', legacy.id, { pin_tag: tag, pin_kid: PIN_KID });
    return legacy || null;
  }
  const issueToken = (u) => signToken({ uid: u.id, role: u.role, tv: u.token_v || 0 }, SECRET);
  function canAccess(user, patientId) {
    if (user.role === 'admin') return true;
    if (user.role === 'patient') return user.id === patientId;
    return db.data.links.some((l) => l.user_id === user.id && l.patient_id === patientId);
  }
  function patientOr404(user, id) {
    const p = db.byId('users', id);
    if (!p || p.role !== 'patient') fail(404, 'Patient not found.');
    if (!canAccess(user, id)) fail(403, 'You are not linked to this patient.');
    return p;
  }
  const sessionsOf = (pid) => db.filter('sessions', (s) => s.patient_id === pid);
  const allGameIds = () => [...GAME_TYPES, ...db.all('games').map((g) => g.id)];
  const remindersDone = (pid) => db.filter('reminder_log', (l) => l.patient_id === pid && l.outcome === 'done').length;

  function progressFor(p) {
    const ses = sessionsOf(p.id);
    const xp = ses.reduce((a, s) => a + (s.xp || 0), 0);
    return {
      xp, ...R.levelFromXp(xp),
      streak: R.streak(ses, now()),
      games_played: ses.length,
      played_today: ses.filter((s) => R.dayKey(s.played_at) === R.dayKey(now())).length,
      badges: R.earnedBadges({ sessions: ses, levels: p.levels, gameTypes: GAME_TYPES, remindersDone: remindersDone(p.id), ref: now() }),
    };
  }

  function remindersToday(pid) {
    return db.filter('reminders', (r) => r.patient_id === pid)
      .sort((a, b) => a.time.localeCompare(b.time))
      .map((r) => ({ ...r, status: R.reminderStatus(r, now()) }));
  }

  function overview(p) {
    const ses = sessionsOf(p.id).sort((a, b) => a.played_at.localeCompare(b.played_at));
    const perGame = {};
    for (const g of allGameIds()) {
      const list = ses.filter((s) => s.game === g);
      if (!list.length) continue;
      perGame[g] = { count: list.length, avg: Math.round(list.reduce((a, s) => a + s.score, 0) / list.length), level: p.levels?.[g] || 1, last: list.at(-1).score };
    }
    const log = db.filter('reminder_log', (l) => l.patient_id === p.id);
    const adherence = log.length ? Math.round((log.filter((l) => l.outcome === 'done').length / log.length) * 100) : null;
    return {
      patient: publicUser(p),
      analysis: R.analyse(p, ses, now()),
      series: R.dailySeries(ses, 14, now()),
      perGame,
      progress: progressFor(p),
      recent: ses.slice(-12).reverse(),
      reminders: remindersToday(p.id),
      adherence,
      alerts: db.filter('alerts', (a) => a.patient_id === p.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 20),
      moods: db.filter('moods', (m) => m.patient_id === p.id).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 14),
      notes: db.filter('notes', (n) => n.patient_id === p.id).sort((a, b) => b.created_at.localeCompare(a.created_at)),
      memories: db.filter('memories', (m) => m.patient_id === p.id),
      team: db.filter('links', (l) => l.patient_id === p.id).map((l) => ({ kind: l.kind, ...publicUser(db.byId('users', l.user_id)) })),
    };
  }

  // ---------------- reminder scheduler (FR-6) ----------------
  function tick() {
    const t = now();
    const today = R.dayKey(t);
    for (const r of db.all('reminders')) {
      const action = R.reminderTick(r, t);
      if (action === 'notify') {
        const attempts = (r.attempts_on === today ? r.attempts || 0 : 0) + 1;
        db.update('reminders', r.id, { attempts, attempts_on: today, last_notified_at: t.toISOString() });
        push(r.patient_id, 'reminder', { ...r, attempts });
      } else if (action === 'missed') {
        // Only escalate reminders that actually rang today (e.g. not ones already past when the server started).
        if (r.attempts_on !== today) continue;
        db.update('reminders', r.id, { missed_on: today });
        db.insert('reminder_log', { reminder_id: r.id, patient_id: r.patient_id, day: today, outcome: 'missed', at: t.toISOString() });
        const p = db.byId('users', r.patient_id);
        raiseAlert(r.patient_id, 'missed', 'Missed reminder', `${p?.name || 'Patient'} did not confirm "${r.title}" (${r.time}).`);
      }
    }
  }

  // ---------------- routes ----------------
  const routes = [];
  const on = (method, pattern, roles, handler) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, roles, handler });
  };

  // --- auth ---
  on('POST', '/api/auth/login', null, ({ body, ip }) => {
    const isPinLogin = body.pin != null;
    const email = String(body.email || '').trim().toLowerCase();
    // PIN tries are locked per device/IP. Email tries are locked per IP + account, so one
    // family member's typos don't lock everyone else on the same home or care-home network.
    const key = isPinLogin ? `pin:${ip}` : `email:${ip}:${email}`;
    const wait = limiter.check(key);
    if (wait) fail(429, `Too many tries. Please wait ${wait} seconds.`, { wait });
    let user;
    if (isPinLogin) {
      if (!V.isPin(String(body.pin))) fail(400, 'PIN must be 4 digits.');
      user = findPatientByPin(String(body.pin));
    } else {
      const u = db.find('users', (x) => x.email && x.email.toLowerCase() === email);
      if (u && checkSecret(String(body.password || ''), u.pass_hash)) user = u;
    }
    if (!user) {
      limiter.fail(key);
      const w = limiter.check(key);
      fail(401, w ? `Too many tries. Please wait ${w} seconds.` : isPinLogin ? 'That PIN did not match. Please try again.' : 'Email or password is incorrect.', { wait: w });
    }
    limiter.ok(key);
    return { token: issueToken(user), user: publicUser(user) };
  });

  // "PIN taken" tells the caller that PIN belongs to a real patient, so every such answer
  // (at registration or PIN change) counts as a wrong PIN try for that IP. That way these
  // endpoints are no faster for guessing PINs than the login screen.
  function claimPin(pin, ip, selfId = null) {
    const key = `pin:${ip}`;
    const wait = limiter.check(key);
    if (wait) fail(429, `Too many tries. Please wait ${wait} seconds.`, { wait });
    const owner = findPatientByPin(pin);
    if (owner && owner.id !== selfId) {
      limiter.fail(key);
      fail(409, 'PIN already in use.', { errors: { pin: 'This PIN is taken — please choose another one.' } });
    }
    return { pin_hash: hashSecret(pin), pin_tag: pinTag(pin, SECRET), pin_kid: PIN_KID };
  }

  on('POST', '/api/auth/register', null, ({ body, ip }) => {
    const e = V.validateRegister(body);
    if (Object.keys(e).length) fail(400, 'Please fix the highlighted fields.', { errors: e });
    if (db.find('users', (u) => u.email && u.email.toLowerCase() === body.email.trim().toLowerCase())) fail(409, 'This email is already registered.', { errors: { email: 'This email is already registered. Please log in.' } });
    const pinFields = claimPin(body.pin, ip);
    const cg = db.insert('users', { role: 'caregiver', name: body.caregiverName.trim(), email: body.email.trim(), pass_hash: hashSecret(body.password), phone: body.phone || '', avatar: avatarSvg(body.caregiverName) });
    const levels = Object.fromEntries(GAME_TYPES.map((g) => [g, 1]));
    const pt = db.insert('users', { role: 'patient', name: body.patientName.trim(), age: Number(body.patientAge), gender: body.patientGender, stage: 'mild', ...pinFields, baseline_score: 70, levels, voice_on: true, avatar: avatarSvg(body.patientName, { grey: true, gender: body.patientGender }) });
    db.insert('links', { patient_id: pt.id, user_id: cg.id, kind: 'caregiver' });
    return { token: issueToken(cg), user: publicUser(cg) };
  });

  // Server-side logout: this token stops working at once, not 12 hours later.
  on('POST', '/api/auth/logout', '*', ({ token }) => {
    const t = Date.now();
    db.remove('revoked', (r) => r.exp <= t);
    if (token?.jti) db.insert('revoked', { jti: token.jti, exp: token.exp });
    return { ok: true };
  });

  on('GET', '/api/me', '*', ({ user }) => ({ user: publicUser(user) }));

  // Caregiver/admin sets a new PIN (forgotten or leaked). Every device the patient is
  // logged in on is signed out, so an old PIN or stolen token can't be used any more.
  on('POST', '/api/patients/:id/pin', ['caregiver', 'admin'], ({ user, params, body, ip }) => {
    const p = patientOr404(user, params.id);
    const pin = String(body.pin ?? '');
    if (!V.isPin(pin)) fail(400, 'PIN must be exactly 4 digits.', { errors: { pin: 'PIN must be exactly 4 digits.' } });
    const pinFields = claimPin(pin, ip, p.id);
    db.update('users', p.id, { ...pinFields, token_v: (p.token_v || 0) + 1 });
    for (const res of clients.get(p.id) || []) res.end();
    clients.delete(p.id);
    return { ok: true };
  });

  // --- patient side ---
  on('GET', '/api/patient/home', ['patient'], ({ user }) => {
    const hour = now().getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const mood = db.find('moods', (m) => m.patient_id === user.id && m.day === R.dayKey(now()));
    const gameIdx = Math.floor(now().getTime() / 86400e3) % GAME_TYPES.length;
    const cheers = db.filter('cheers', (c) => c.patient_id === user.id && !c.seen);
    const garden = sessionsOf(user.id).sort((a, b) => a.played_at.localeCompare(b.played_at)).slice(-36).map((s) => ({ score: s.score, game: s.game }));
    const team = db.filter('links', (l) => l.patient_id === user.id && l.kind === 'caregiver').map((l) => db.byId('users', l.user_id)?.name).filter(Boolean);
    return { user: publicUser(user), greeting, progress: progressFor(user), allBadges: R.BADGES, garden, team, reminders: remindersToday(user.id), mood: mood?.mood || null, challenge: GAME_TYPES[gameIdx], cheers, memoriesCount: db.filter('memories', (m) => m.patient_id === user.id).length };
  });

  on('GET', '/api/games', '*', () => ({ builtin: GAME_TYPES, custom: db.all('games') }));

  on('GET', '/api/patients/:id/faces', '*', ({ user, params }) => {
    patientOr404(user, params.id);
    return { faces: db.filter('memories', (m) => m.patient_id === params.id).map(({ id, person_name, relationship, image }) => ({ id, person_name, relationship, image })) };
  });

  on('POST', '/api/games/:game/result', ['patient'], ({ user, params, body }) => {
    const game = params.game;
    if (!allGameIds().includes(game)) fail(404, 'Unknown game.');
    const score = R.clampScore(body.score);
    const level = user.levels?.[game] || 1;
    const newLevel = R.nextLevel(score, level);
    const before = new Set(progressFor(user).badges);
    const xp = R.xpFor(score, level);
    const s = db.insert('sessions', { patient_id: user.id, game, level, score, xp, played_at: now().toISOString(), duration_s: Math.max(0, Math.round(Number(body.duration_s) || 0)), detail: typeof body.detail === 'object' ? body.detail : undefined });
    db.update('users', user.id, { levels: { ...(user.levels || {}), [game]: newLevel } });
    const prog = progressFor(user);
    const newBadges = prog.badges.filter((b) => !before.has(b)).map((id) => R.BADGES.find((b) => b.id === id));
    const change = newLevel > level ? 'up' : newLevel < level ? 'down' : 'same';
    for (const id of watchersOf(user.id)) push(id, 'played', { patient_id: user.id, patient_name: user.name, game, score });
    // Re-check decline after every game (FR-10) — alert once per day at most.
    const a = R.analyse(user, sessionsOf(user.id), now());
    if (a.decline && !db.find('alerts', (x) => x.patient_id === user.id && x.type === 'decline' && R.dayKey(x.created_at) === R.dayKey(now()))) {
      raiseAlert(user.id, 'decline', 'Possible decline', a.summary);
    }
    return { session: s, level: newLevel, previousLevel: level, change, xp, progress: prog, newBadges };
  });

  on('POST', '/api/reminders/:id/done', ['patient'], ({ user, params }) => {
    const r = db.byId('reminders', params.id);
    if (!r || r.patient_id !== user.id) fail(404, 'Reminder not found.');
    const today = R.dayKey(now());
    if (r.done_on !== today) {
      db.update('reminders', r.id, { done_on: today });
      db.insert('reminder_log', { reminder_id: r.id, patient_id: user.id, day: today, outcome: 'done', at: now().toISOString() });
      for (const id of watchersOf(user.id)) push(id, 'reminder-done', { patient_id: user.id, patient_name: user.name, title: r.title });
    }
    return { ok: true, reminders: remindersToday(user.id) };
  });

  on('POST', '/api/mood', ['patient'], ({ user, body }) => {
    const moods = ['happy', 'calm', 'tired', 'sad', 'worried'];
    if (!moods.includes(body.mood)) fail(400, 'Unknown mood.');
    const day = R.dayKey(now());
    db.remove('moods', (m) => m.patient_id === user.id && m.day === day);
    const m = db.insert('moods', { patient_id: user.id, mood: body.mood, day });
    for (const id of watchersOf(user.id)) push(id, 'mood', { patient_id: user.id, patient_name: user.name, mood: body.mood });
    return { mood: m };
  });

  on('POST', '/api/sos', ['patient'], ({ user, body }) => {
    const lat = Number(body.lat), lng = Number(body.lng);
    const hasLoc = Number.isFinite(lat) && Number.isFinite(lng);
    const where = hasLoc ? `https://maps.google.com/?q=${lat.toFixed(5)},${lng.toFixed(5)}` : null;
    const a = raiseAlert(user.id, 'sos', '🚨 SOS — needs help now', `${user.name} pressed the SOS button.${hasLoc ? '' : ' Location was not available.'}`, { location: where });
    const notified = watchersOf(user.id).length;
    return { ok: true, alert: a, notified };
  });

  on('POST', '/api/cheers/:id/seen', ['patient'], ({ user, params }) => {
    const c = db.byId('cheers', params.id);
    if (c && c.patient_id === user.id) db.update('cheers', c.id, { seen: true });
    return { ok: true };
  });

  // --- memories (memory book) ---
  on('GET', '/api/patients/:id/memories', '*', ({ user, params }) => {
    patientOr404(user, params.id);
    return { memories: db.filter('memories', (m) => m.patient_id === params.id) };
  });
  on('POST', '/api/patients/:id/memories', ['caregiver', 'admin'], ({ user, params, body }) => {
    patientOr404(user, params.id);
    const e = V.validatePhoto(body);
    if (Object.keys(e).length) fail(400, 'Please fix the highlighted fields.', { errors: e });
    const m = db.insert('memories', { patient_id: params.id, person_name: body.person_name.trim(), relationship: body.relationship.trim(), note: String(body.note || '').slice(0, 300), image: body.image || avatarSvg(body.person_name) });
    push(params.id, 'refresh', { what: 'memories' });
    return { memory: m };
  });
  on('DELETE', '/api/patients/:id/memories/:mid', ['caregiver', 'admin'], ({ user, params }) => {
    patientOr404(user, params.id);
    db.remove('memories', (m) => m.id === params.mid && m.patient_id === params.id);
    return { ok: true };
  });

  // --- caregiver / doctor ---
  on('GET', '/api/patients', ['caregiver', 'doctor', 'admin'], ({ user }) => {
    const ids = user.role === 'admin' ? db.filter('users', (u) => u.role === 'patient').map((u) => u.id) : db.filter('links', (l) => l.user_id === user.id).map((l) => l.patient_id);
    return {
      patients: ids.map((id) => db.byId('users', id)).filter(Boolean).map((p) => ({
        ...publicUser(p),
        analysis: R.analyse(p, sessionsOf(p.id), now()),
        progress: progressFor(p),
        openAlerts: db.filter('alerts', (a) => a.patient_id === p.id && !a.ack).length,
      })),
    };
  });
  on('GET', '/api/patients/:id/overview', ['caregiver', 'doctor', 'admin'], ({ user, params }) => overview(patientOr404(user, params.id)));

  on('PUT', '/api/patients/:id', ['caregiver', 'doctor', 'admin'], ({ user, params, body }) => {
    const p = patientOr404(user, params.id);
    const patch = {};
    if (body.baseline_score != null) { const b = R.clampScore(body.baseline_score); if (b < 10) fail(400, 'Baseline must be 10–100.'); patch.baseline_score = b; }
    if (body.stage && ['mild', 'moderate', 'severe'].includes(body.stage)) patch.stage = body.stage;
    if (body.voice_on != null) patch.voice_on = !!body.voice_on;
    if (body.name && V.isName(body.name)) patch.name = body.name.trim();
    if (body.gender != null) {
      if (!V.isGender(body.gender)) fail(400, 'Please choose a valid option.', { errors: { gender: 'Please choose a valid option.' } });
      if (body.gender !== p.gender) {
        patch.gender = body.gender;
        patch.avatar = avatarSvg(patch.name || p.name, { grey: true, gender: body.gender }); // redraw the cartoon to match
      }
    }
    return { patient: publicUser(db.update('users', p.id, patch)) };
  });

  on('POST', '/api/patients/:id/reminders', ['caregiver', 'admin'], ({ user, params, body }) => {
    patientOr404(user, params.id);
    const e = V.validateReminder(body);
    if (Object.keys(e).length) fail(400, 'Please fix the highlighted fields.', { errors: e });
    const emoji = { medicine: '💊', meal: '🍛', appointment: '🩺', activity: '🚶' }[body.type];
    const r = db.insert('reminders', { patient_id: params.id, title: body.title.trim(), type: body.type, time: body.time, note: String(body.note || '').slice(0, 140), emoji, attempts: 0 });
    push(params.id, 'refresh', { what: 'reminders' });
    return { reminder: r };
  });
  on('DELETE', '/api/patients/:id/reminders/:rid', ['caregiver', 'admin'], ({ user, params }) => {
    patientOr404(user, params.id);
    db.remove('reminders', (r) => r.id === params.rid && r.patient_id === params.id);
    push(params.id, 'refresh', { what: 'reminders' });
    return { ok: true };
  });
  on('POST', '/api/patients/:id/reminders/:rid/ring', ['caregiver', 'admin'], ({ user, params }) => {
    patientOr404(user, params.id);
    const r = db.byId('reminders', params.rid);
    if (!r) fail(404, 'Reminder not found.');
    const n = push(params.id, 'reminder', { ...r, manual: true });
    return { ok: true, delivered: n > 0 };
  });

  on('POST', '/api/patients/:id/cheer', ['caregiver', 'doctor', 'admin'], ({ user, params, body }) => {
    patientOr404(user, params.id);
    const text = String(body.text || '').trim().slice(0, 160);
    if (!text) fail(400, 'Write a short message first.');
    const c = db.insert('cheers', { patient_id: params.id, from: user.name, from_avatar: user.avatar, text, sticker: String(body.sticker || '💐').slice(0, 4), seen: false });
    const n = push(params.id, 'cheer', c);
    return { cheer: c, delivered: n > 0 };
  });

  on('POST', '/api/patients/:id/notes', ['doctor'], ({ user, params, body }) => {
    patientOr404(user, params.id);
    const text = String(body.text || '').trim();
    if (text.length < 3) fail(400, 'Note is too short.');
    return { note: db.insert('notes', { patient_id: params.id, author_id: user.id, author: user.name, text: text.slice(0, 1000) }) };
  });

  on('POST', '/api/patients/:id/link', ['caregiver', 'admin'], ({ user, params, body }) => {
    patientOr404(user, params.id);
    const email = String(body.email || '').trim().toLowerCase();
    const other = db.find('users', (u) => u.email?.toLowerCase() === email && ['doctor', 'caregiver'].includes(u.role));
    if (!other) fail(404, 'No doctor or caregiver with that email.');
    if (db.find('links', (l) => l.patient_id === params.id && l.user_id === other.id)) fail(409, 'Already linked.');
    db.insert('links', { patient_id: params.id, user_id: other.id, kind: other.role });
    return { ok: true, linked: publicUser(other) };
  });

  on('POST', '/api/alerts/:id/ack', ['caregiver', 'doctor', 'admin'], ({ user, params }) => {
    const a = db.byId('alerts', params.id);
    if (!a || !canAccess(user, a.patient_id)) fail(404, 'Alert not found.');
    db.update('alerts', a.id, { ack: true, ack_by: user.name, ack_at: now().toISOString() });
    for (const id of watchersOf(a.patient_id)) push(id, 'alert-ack', { id: a.id, by: user.name });
    if (a.type === 'sos') push(a.patient_id, 'sos-ack', { by: user.name });
    return { ok: true };
  });

  // --- admin ---
  on('GET', '/api/admin/stats', ['admin'], () => {
    const ses = db.all('sessions');
    const byGame = {};
    for (const s of ses) byGame[s.game] = (byGame[s.game] || 0) + 1;
    const today = R.dayKey(now());
    return {
      users: Object.fromEntries(['patient', 'caregiver', 'doctor', 'admin'].map((r) => [r, db.filter('users', (u) => u.role === r).length])),
      sessions: ses.length, sessionsToday: ses.filter((s) => R.dayKey(s.played_at) === today).length,
      alertsOpen: db.filter('alerts', (a) => !a.ack).length, byGame,
      series: R.dailySeries(ses, 14, now()).map((d) => ({ date: d.date, count: d.count })),
      live: [...clients.values()].reduce((a, s) => a + s.size, 0),
    };
  });
  on('GET', '/api/admin/users', ['admin'], () => ({ users: db.all('users').map(publicUser).map(({ avatar, ...u }) => ({ ...u, avatar })) }));
  on('DELETE', '/api/admin/users/:id', ['admin'], ({ user, params }) => {
    if (params.id === user.id) fail(400, 'You cannot delete yourself.');
    const u = db.byId('users', params.id);
    if (!u) fail(404, 'User not found.');
    db.remove('users', (x) => x.id === u.id);
    db.remove('links', (l) => l.user_id === u.id || l.patient_id === u.id);
    if (u.role === 'patient') for (const t of ['sessions', 'reminders', 'reminder_log', 'memories', 'alerts', 'moods', 'notes', 'cheers']) db.remove(t, (r) => r.patient_id === u.id);
    return { ok: true };
  });
  on('POST', '/api/admin/games', ['admin'], ({ body }) => {
    if (!V.isName(body.name || '')) fail(400, 'Give the game a name.', { errors: { name: 'Give the game a name.' } });
    const parsed = V.parseCustomQuiz(body.content);
    if (parsed.error) fail(400, parsed.error, { errors: { content: parsed.error } });
    const g = db.insert('games', { id: 'custom_' + Math.random().toString(36).slice(2, 8), type: 'quiz', name: body.name.trim(), emoji: String(body.emoji || '🧩').slice(0, 4), description: String(body.description || '').slice(0, 80), questions: parsed.questions });
    return { game: g };
  });
  on('DELETE', '/api/admin/games/:id', ['admin'], ({ params }) => { db.remove('games', (g) => g.id === params.id); return { ok: true }; });
  on('POST', '/api/admin/reset', ['admin'], () => { db.reset(); return { ok: true }; });

  // ---------------- HTTP plumbing ----------------
  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0; const chunks = [];
      req.on('data', (c) => { size += c.length; if (size > 3e6) { reject(new HttpError(413, 'Request too large.')); req.destroy(); } else chunks.push(c); });
      req.on('end', () => {
        if (!chunks.length) return resolve({});
        try { resolve(JSON.parse(Buffer.concat(chunks).toString())); } catch { reject(new HttpError(400, 'Invalid JSON.')); }
      });
      req.on('error', reject);
    });
  }
  function authUser(req, url) {
    const h = req.headers.authorization || '';
    const tok = h.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('token');
    const p = verifyToken(tok, SECRET);
    if (!p) return null;
    const u = db.byId('users', p.uid);
    if (!u || (p.tv || 0) !== (u.token_v || 0)) return null; // PIN reset signs old sessions out
    if (p.jti && db.find('revoked', (r) => r.jti === p.jti)) return null; // logged out
    return { user: u, token: p };
  }
  function clientIp(req) {
    const direct = req.socket.remoteAddress || 'local';
    if (ipHeader) return String(req.headers[ipHeader] || '').split(',')[0].trim() || direct;
    if (!proxyHops) return direct;
    const chain = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
    // Fewer entries than proxies means the request didn't come through all of them: use the socket.
    return chain.length >= proxyHops ? chain[chain.length - proxyHops] : direct;
  }
  const send = (res, status, obj) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
  };

  // Static files: "no-cache" + a content-hash ETag. Browsers keep their copy but ask the
  // server each time ("still the same?"), and get a tiny 304 reply if nothing changed. After a
  // deploy they fetch the new files at once, so a page never mixes old and new scripts.
  const etags = new Map(); // file -> { key, tag }, rebuilt when size/mtime change (and on every deploy)
  function etagFor(file, st) {
    const key = `${st.size}:${st.mtimeMs}`;
    const hit = etags.get(file);
    if (hit && hit.key === key) return hit.tag;
    const tag = '"' + crypto.createHash('sha1').update(fs.readFileSync(file)).digest('base64url').slice(0, 20) + '"';
    etags.set(file, { key, tag });
    return tag;
  }
  function serveStatic(req, res, url) {
    let p = decodeURIComponent(url.pathname);
    if (p === '/') p = '/index.html';
    const file = path.normalize(path.join(publicDir, p));
    if (!file.startsWith(publicDir)) { res.writeHead(403); return res.end(); }
    fs.stat(file, (err, st) => {
      let target = file;
      try {
        if (err || !st.isFile()) { target = path.join(publicDir, 'index.html'); st = fs.statSync(target); } // SPA fallback
        const tag = etagFor(target, st);
        const headers = { 'Content-Type': MIME[path.extname(target)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: tag };
        const inm = String(req.headers['if-none-match'] || '').split(',').map((s) => s.trim().replace(/^W\//, ''));
        if (inm.includes(tag)) { res.writeHead(304, headers); return res.end(); }
        res.writeHead(200, headers);
        if (req.method === 'HEAD') return res.end();
        fs.createReadStream(target).pipe(res);
      } catch {
        res.writeHead(404); res.end();
      }
    });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url);

    // Live events stream
    if (url.pathname === '/api/events' && req.method === 'GET') {
      const user = authUser(req, url)?.user;
      if (!user) return send(res, 401, { error: 'Please log in.' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(`event: hello\ndata: ${JSON.stringify({ name: user.name })}\n\n`);
      if (!clients.has(user.id)) clients.set(user.id, new Set());
      clients.get(user.id).add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 25000);
      req.on('close', () => { clearInterval(ping); clients.get(user.id)?.delete(res); });
      return;
    }

    try {
      const route = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
      if (!route) return send(res, 404, { error: 'Not found.' });
      const m = url.pathname.match(route.re);
      const params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      let user = null, token = null;
      if (route.roles) {
        ({ user, token } = authUser(req, url) || {});
        if (!user) return send(res, 401, { error: 'Please log in again.' });
        if (route.roles !== '*' && !route.roles.includes(user.role)) return send(res, 403, { error: 'Not allowed for your role.' });
      }
      const body = ['POST', 'PUT', 'PATCH'].includes(req.method) ? await readBody(req) : {};
      const ip = clientIp(req);
      const out = await route.handler({ req, url, params, body, user, token, ip });
      send(res, 200, out);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message, ...(e.extra || {}) });
      console.error(e);
      send(res, 500, { error: 'Something went wrong on the server.' });
    }
  });

  return { server, db, tick, push };
}
