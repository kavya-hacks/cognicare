// Unit tests for the explainable "AI" rules. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../server/logic/rules.js';
import * as V from '../server/logic/validation.js';

const daysAgo = (n, h = 10) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, 0, 0, 0); return d.toISOString(); };

test('FR-4 difficulty: >=80 up, <40 down, otherwise same, clamped 1..5', () => {
  assert.equal(R.nextLevel(80, 2), 3);
  assert.equal(R.nextLevel(100, 5), 5);
  assert.equal(R.nextLevel(39, 2), 1);
  assert.equal(R.nextLevel(0, 1), 1);
  assert.equal(R.nextLevel(40, 3), 3);
  assert.equal(R.nextLevel(79, 3), 3);
});

test('FR-3 scoring is a 0-100 percentage', () => {
  assert.equal(R.scoreRound(3, 4), 75);
  assert.equal(R.scoreRound(0, 0), 0);
  assert.equal(R.clampScore(140), 100);
  assert.equal(R.clampScore(-3), 0);
  assert.equal(R.clampScore('abc'), 0);
});

test('FR-9 7-day average ignores older sessions', () => {
  const s = [{ played_at: daysAgo(1), score: 60 }, { played_at: daysAgo(3), score: 80 }, { played_at: daysAgo(10), score: 10 }];
  assert.equal(R.avg7day(s), 70);
  assert.equal(R.avg7day([]), null);
});

test('FR-10 decline only when drop is MORE than 20%', () => {
  assert.equal(R.dropPct(70, 56), 20);
  assert.equal(R.isDecline(70, 56), false); // exactly 20% -> no flag
  assert.equal(R.isDecline(70, 55), true);
  assert.equal(R.isDecline(70, null), false);
});

test('FR-10 analyse needs 7 distinct days before flagging', () => {
  const few = [1, 2, 3].map((d) => ({ played_at: daysAgo(d), score: 20 }));
  assert.equal(R.analyse({ name: 'X', baseline_score: 70 }, few).decline, false);
  const many = Array.from({ length: 8 }, (_, d) => ({ played_at: daysAgo(d + 1), score: 30 }));
  const a = R.analyse({ name: 'X', baseline_score: 70 }, many);
  assert.equal(a.decline, true);
  assert.match(a.summary, /not a diagnosis/);
});

test('FR-6 reminders: notify, repeat after 10 min, missed after 30 min / 3 tries', () => {
  const now = new Date(); now.setHours(9, 5, 0, 0);
  const r = { time: '09:00' };
  assert.equal(R.reminderTick({ time: '10:00' }, now), null); // not yet due
  assert.equal(R.reminderTick(r, now), 'notify');
  const today = R.dayKey(now);
  const recent = { ...r, attempts: 1, attempts_on: today, last_notified_at: new Date(now - 5 * 60000).toISOString() };
  assert.equal(R.reminderTick(recent, now), null);
  const older = { ...recent, last_notified_at: new Date(now - 11 * 60000).toISOString() };
  assert.equal(R.reminderTick(older, now), 'notify');
  assert.equal(R.reminderTick({ ...r, attempts: 3, attempts_on: today }, now), 'missed');
  const late = new Date(now); late.setHours(9, 31);
  assert.equal(R.reminderTick({ ...r, attempts: 1, attempts_on: today, last_notified_at: now.toISOString() }, late), 'missed');
  assert.equal(R.reminderTick({ ...r, done_on: today }, now), null);
});

test('FR-11 SOS state machine', () => {
  let s = 'idle';
  s = R.sosReducer(s, 'press'); assert.equal(s, 'holding');
  assert.equal(R.sosReducer(s, 'release'), 'idle');
  s = R.sosReducer(s, 'held'); assert.equal(s, 'countdown');
  assert.equal(R.sosReducer(s, 'cancel'), 'cancelled');
  s = R.sosReducer(s, 'timeout'); assert.equal(s, 'sending');
  assert.equal(R.sosReducer(s, 'ok'), 'sent');
  assert.equal(R.sosReducer(s, 'error'), 'failed');
  assert.equal(R.sosReducer('sent', 'reset'), 'idle');
});

test('Gamification: streak, XP levels and badges', () => {
  const s = [0, 1, 2].map((d) => ({ played_at: daysAgo(d), score: 100, game: 'memory' }));
  assert.equal(R.streak(s), 3);
  assert.equal(R.streak([{ played_at: daysAgo(1) }, { played_at: daysAgo(2) }]), 2); // today not yet played
  assert.equal(R.streak([{ played_at: daysAgo(3) }]), 0);
  assert.deepEqual(R.levelFromXp(0), { level: 1, into: 0, need: 100 });
  assert.equal(R.levelFromXp(260).level, 3);
  const b = R.earnedBadges({ sessions: s, gameTypes: ['memory'] });
  for (const id of ['first', 'perfect', 'streak3', 'explorer']) assert.ok(b.includes(id), id);
});

test('Validation helpers', () => {
  assert.ok(V.isPin('0042')); assert.ok(!V.isPin('42')); assert.ok(!V.isPin('12a4'));
  assert.ok(V.isEmail('a@b.co')); assert.ok(!V.isEmail('a@b'));
  assert.ok(V.isAge(72)); assert.ok(!V.isAge(30));
  assert.ok(V.isTime('08:30')); assert.ok(!V.isTime('25:00'));
  assert.deepEqual(Object.keys(V.validateRegister({})).sort(), ['caregiverName', 'email', 'password', 'patientAge', 'patientGender', 'patientName', 'pin']);
  assert.ok(V.validatePhoto({ person_name: 'Riya', relationship: 'x', image: 'data:text/html;base64,AAAA' }).image);
  const q = V.parseCustomQuiz('Q1 | A | B, C\nQ2 | D | E');
  assert.equal(q.questions.length, 2);
  assert.ok(V.parseCustomQuiz('bad line').error);
});
