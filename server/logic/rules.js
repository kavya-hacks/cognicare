// Core, explainable "AI" rules of CogniCare (matches the SRS in the report).
// Pure functions only, so they are easy to unit test.

// ---------- FR-4: adaptive difficulty ----------
export const MIN_LEVEL = 1;
export const MAX_LEVEL = 5;
export function nextLevel(score, level, min = MIN_LEVEL, max = MAX_LEVEL) {
  if (score >= 80) return Math.min(level + 1, max); // doing well -> harder
  if (score < 40) return Math.max(level - 1, min);  // struggling -> easier
  return level;                                      // comfortable -> same
}

// ---------- FR-3: scoring ----------
export function clampScore(n) {
  const x = Math.round(Number(n));
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(100, x));
}
export function scoreRound(correct, total) {
  if (!total || total <= 0) return 0;
  return clampScore((correct / total) * 100);
}

// ---------- FR-9 / FR-10: progress + decline detection ----------
export const DECLINE_THRESHOLD_PCT = 20;

export function dayKey(d = new Date()) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export function avg7day(sessions, ref = new Date()) {
  const end = new Date(ref); end.setHours(23, 59, 59, 999);
  const start = new Date(ref); start.setDate(start.getDate() - 6); start.setHours(0, 0, 0, 0);
  const inWin = sessions.filter((s) => {
    const d = new Date(s.played_at);
    return d >= start && d <= end;
  });
  if (!inWin.length) return null;
  return Math.round((inWin.reduce((a, s) => a + s.score, 0) / inWin.length) * 10) / 10;
}

export function dropPct(baseline, avg) {
  if (!baseline || baseline <= 0 || avg == null) return 0;
  return Math.round(((baseline - avg) / baseline) * 1000) / 10;
}

export function isDecline(baseline, avg, threshold = DECLINE_THRESHOLD_PCT) {
  return dropPct(baseline, avg) > threshold;
}

export function distinctDays(sessions) {
  return new Set(sessions.map((s) => dayKey(s.played_at))).size;
}

export function analyse(patient, sessions, ref = new Date()) {
  const avg = avg7day(sessions, ref);
  const drop = dropPct(patient.baseline_score, avg);
  const enough = distinctDays(sessions) >= 7;
  const decline = enough && isDecline(patient.baseline_score, avg);
  let summary;
  if (avg == null) summary = `${patient.name} has not played any games in the last 7 days.`;
  else if (decline) summary = `${patient.name}'s 7-day average is ${avg}%, which is ${drop}% below the usual level of ${patient.baseline_score}%. This is not a diagnosis — consider mentioning it at the next doctor visit.`;
  else if (drop < 0) summary = `${patient.name}'s 7-day average is ${avg}%, ${Math.abs(drop)}% above the usual level. Lovely progress!`;
  else summary = `${patient.name}'s 7-day average is ${avg}%, close to the usual level of ${patient.baseline_score}%. Stable.`;
  return { avg7: avg, baseline: patient.baseline_score, dropPct: drop, enoughData: enough, decline, summary };
}

// Daily averages for charts (last n days, oldest first)
export function dailySeries(sessions, days = 14, ref = new Date()) {
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(ref); d.setDate(d.getDate() - i);
    const k = dayKey(d);
    const same = sessions.filter((s) => dayKey(s.played_at) === k);
    out.push({ date: k, avg: same.length ? Math.round(same.reduce((a, s) => a + s.score, 0) / same.length) : null, count: same.length });
  }
  return out;
}

// ---------- FR-6: reminder escalation ----------
export const REPEAT_MINUTES = 10;
export const MAX_ATTEMPTS = 3;
export const MISSED_AFTER_MINUTES = 30;

function dueAt(reminder, now) {
  const [hh, mm] = String(reminder.time || '00:00').split(':').map(Number);
  const d = new Date(now); d.setHours(hh, mm, 0, 0);
  return d;
}

// Returns 'notify' | 'missed' | null for one reminder at time `now`.
export function reminderTick(reminder, now = new Date()) {
  const today = dayKey(now);
  if (reminder.done_on === today || reminder.missed_on === today) return null;
  const due = dueAt(reminder, now);
  if (now < due) return null;
  const attempts = reminder.attempts_on === today ? reminder.attempts || 0 : 0;
  const late = (now - due) / 60000;
  if (attempts >= MAX_ATTEMPTS || late >= MISSED_AFTER_MINUTES) return 'missed';
  if (attempts === 0) return 'notify';
  const last = reminder.last_notified_at ? new Date(reminder.last_notified_at) : null;
  if (!last) return 'notify';
  return now - last >= REPEAT_MINUTES * 60000 ? 'notify' : null;
}

export function reminderStatus(reminder, now = new Date()) {
  const today = dayKey(now);
  if (reminder.done_on === today) return 'done';
  if (reminder.missed_on === today) return 'missed';
  if (now >= dueAt(reminder, now)) return 'due';
  return 'upcoming';
}

// ---------- FR-11: SOS state machine ----------
export const SOS_HOLD_MS = 2000;
export const SOS_COUNTDOWN_S = 5;
export function sosReducer(state, event) {
  const t = {
    idle: { press: 'holding' },
    holding: { release: 'idle', held: 'countdown' },
    countdown: { cancel: 'cancelled', timeout: 'sending' },
    sending: { ok: 'sent', error: 'failed' },
    sent: { reset: 'idle' }, cancelled: { reset: 'idle' }, failed: { reset: 'idle' },
  };
  return (t[state] && t[state][event]) || state;
}

// ---------- Gamification (new in 2.0) ----------
// XP: base points from the score + level bonus. Streak = consecutive days played.
export function xpFor(score, level) {
  return Math.round(clampScore(score) / 10) + level * 2 + 5;
}

export function levelFromXp(xp) {
  // 0,100,250,450,700,... gentle curve
  let lvl = 1, need = 100, acc = 0;
  while (xp >= acc + need) { acc += need; lvl++; need += 50; }
  return { level: lvl, into: xp - acc, need };
}

export function streak(sessions, ref = new Date()) {
  const days = new Set(sessions.map((s) => dayKey(s.played_at)));
  let n = 0;
  const d = new Date(ref);
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1); // today not played yet: count from yesterday
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export const BADGES = [
  { id: 'first', icon: '🌱', name: 'First Sprout', desc: 'Play your first game' },
  { id: 'ten', icon: '🌻', name: 'Sunflower', desc: 'Play 10 games' },
  { id: 'fifty', icon: '🌳', name: 'Mighty Tree', desc: 'Play 50 games' },
  { id: 'perfect', icon: '⭐', name: 'Perfect Round', desc: 'Score 100 in any game' },
  { id: 'streak3', icon: '🔥', name: 'Warm Streak', desc: 'Play 3 days in a row' },
  { id: 'streak7', icon: '🏆', name: 'Week Champion', desc: 'Play 7 days in a row' },
  { id: 'explorer', icon: '🧭', name: 'Explorer', desc: 'Try every type of game' },
  { id: 'max', icon: '🚀', name: 'Top Level', desc: 'Reach level 5 in a game' },
  { id: 'faces', icon: '💞', name: 'Family First', desc: 'Get all faces right in Family Faces' },
  { id: 'meds', icon: '💊', name: 'On Time', desc: 'Mark 5 reminders as done' },
];

export function earnedBadges({ sessions, levels = {}, gameTypes = [], remindersDone = 0, ref = new Date() }) {
  const got = new Set();
  if (sessions.length >= 1) got.add('first');
  if (sessions.length >= 10) got.add('ten');
  if (sessions.length >= 50) got.add('fifty');
  if (sessions.some((s) => s.score >= 100)) got.add('perfect');
  const st = streak(sessions, ref);
  if (st >= 3) got.add('streak3');
  if (st >= 7) got.add('streak7');
  const played = new Set(sessions.map((s) => s.game));
  if (gameTypes.length && gameTypes.every((g) => played.has(g))) got.add('explorer');
  if (Object.values(levels).some((l) => l >= MAX_LEVEL)) got.add('max');
  if (sessions.some((s) => s.game === 'faces' && s.score >= 100)) got.add('faces');
  if (remindersDone >= 5) got.add('meds');
  return [...got];
}
