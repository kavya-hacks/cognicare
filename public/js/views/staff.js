// Shared pieces for caregiver / doctor / admin dashboards.
import { api, onLive } from '../api.js';
import { $, $$, esc, sfx, toast, modal, timeAgo, fmtTime, genderLabel } from '../ui.js';
import { lineChart, barChart, ring } from '../charts.js';
import { META } from '../games/index.js';

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const MOOD_E = { happy: '😄', calm: '😌', tired: '😴', sad: '😢', worried: '😟' };
export const gameName = (id) => META[id]?.name || String(id || 'game').replace('custom_', '').replace(/_/g, ' ');
export const gameEmoji = (id) => META[id]?.emoji || '🧩';

// ---------- live events (SOS siren, alerts, activity feed) ----------
let sirenTimer = null;
export function setupStaffLive({ onAny } = {}) {
  const offs = [
    onLive('alert', (a) => {
      if (a.type === 'sos') return sosModal(a);
      sfx.chime();
      toast(`<b>${esc(a.title)}</b><br>${esc(a.message)}`, { icon: a.type === 'decline' ? '📉' : '⚠️', type: 'warn', ms: 8000 });
    }),
    onLive('played', (d) => toast(`${esc(d.patient_name)} scored <b>${d.score}</b> in ${esc(gameName(d.game))}`, { icon: gameEmoji(d.game), ms: 4000 })),
    onLive('mood', (d) => toast(`${esc(d.patient_name)} is feeling ${d.mood} ${MOOD_E[d.mood]}`, { icon: '💬' })),
    onLive('reminder-done', (d) => toast(`${esc(d.patient_name)} completed "${esc(d.title)}"`, { icon: '✅', type: 'success' })),
    onLive('*', (ev, d) => onAny?.(ev, d)),
  ];
  return () => offs.forEach((f) => f());
}

function sosModal(a) {
  sfx.siren(); clearInterval(sirenTimer); sirenTimer = setInterval(sfx.siren, 1800);
  const m = modal(`<div class="center">
    <div style="font-size:5rem">🚨</div><h2>${esc(a.patient_name || 'Patient')} needs help!</h2>
    <p style="font-size:1.15rem">${esc(a.message)}</p><p>${new Date(a.created_at).toLocaleTimeString('en-IN')}</p>
    ${a.location ? `<a class="btn btn-xl btn-sun" href="${a.location}" target="_blank" rel="noopener">📍 Open location on map</a>` : '<p><b>Location not available</b></p>'}
    <div class="row" style="justify-content:center;margin-top:14px"><button class="btn btn-xl" id="ack">🚗 I'm on my way</button></div></div>`, { className: 'sos-screen', dismissable: false });
  $('#ack', m.el).onclick = async () => {
    clearInterval(sirenTimer);
    await api(`/alerts/${a.id}/ack`, { method: 'POST' }).catch(() => {});
    m.close(); toast('Patient has been told you are on the way 💚', { type: 'success', icon: '🚗' });
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  };
}

// ---------- shared overview blocks ----------
export function patientSwitch(patients, current, base) {
  if (patients.length < 2) return '';
  return `<div class="patient-switch" style="margin-bottom:18px">${patients.map((p) => `<a class="patient-chip ${p.id === current ? 'on' : ''}" href="${base}/${p.id}"><img class="avatar sm" src="${p.avatar}" alt="">${esc(p.name)}${p.openAlerts ? ` <span class="pill bad">${p.openAlerts}</span>` : ''}</a>`).join('')}</div>`;
}

export function declineBanner(o) {
  const a = o.analysis;
  if (!a.enoughData) return `<div class="banner" style="background:var(--sky-2)"><span class="b-emoji">🌱</span><div><b>Getting to know ${esc(o.patient.name.split(' ')[0])}</b><div>Decline detection starts after 7 days of play. ${esc(a.summary)}</div></div></div>`;
  return a.decline
    ? `<div class="banner bad"><span class="b-emoji">📉</span><div><b>Possible decline detected</b><div>${esc(a.summary)}</div></div></div>`
    : `<div class="banner ok"><span class="b-emoji">💚</span><div><b>${a.dropPct < 0 ? 'Improving!' : 'Stable'}</b><div>${esc(a.summary)}</div></div></div>`;
}

export function kpis(o) {
  const a = o.analysis, p = o.progress;
  const week = o.series.slice(-7).reduce((s, d) => s + d.count, 0);
  const mood = o.moods[0];
  const col = a.decline ? 'var(--coral)' : 'var(--leaf)';
  return `<section class="grid g4" style="margin-bottom:20px">
    <div class="card row" style="gap:16px">${ring(a.avg7 ?? 0, { size: 104, stroke: 12, color: col, label: a.avg7 ?? '—', sub: '7-DAY AVG' })}
      <div class="kpi"><span class="label">vs usual ${a.baseline}%</span><b style="font-size:1.6rem;color:${col}">${a.dropPct > 0 ? '▼' : '▲'} ${Math.abs(a.dropPct)}%</b><span class="small muted">alert if &gt; 20% drop</span></div></div>
    <div class="card tint-coral"><div class="kpi"><span class="label">Streak</span><b>🔥 ${p.streak}</b><span class="small">days in a row · Lv ${p.level}</span></div></div>
    <div class="card tint-sky"><div class="kpi"><span class="label">Games this week</span><b>🎮 ${week}</b><span class="small">${p.games_played} in total · ${p.played_today} today</span></div></div>
    <div class="card tint-leaf"><div class="kpi"><span class="label">Reminders kept</span><b>💊 ${o.adherence ?? '—'}${o.adherence != null ? '%' : ''}</b><span class="small">Mood: ${mood ? `${MOOD_E[mood.mood]} ${mood.mood} (${mood.day === localDay() ? 'today' : new Date(mood.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})` : 'not shared yet'}</span></div></div>
  </section>`;
}

export function trendCard(o) {
  return `<div class="card"><div class="row between"><h3>📈 Daily average score (14 days)</h3><span class="pill info">Baseline ${o.analysis.baseline}%</span></div>
    ${lineChart(o.series, { baseline: o.analysis.baseline, color: o.analysis.decline ? 'var(--coral)' : 'var(--teal)' })}</div>`;
}

export function perGameCard(o) {
  const ids = Object.keys(o.perGame);
  return `<div class="card"><h3>🎯 By game</h3>${ids.length ? ids.map((id) => {
    const g = o.perGame[id];
    return `<div class="game-row"><span style="font-size:1.6rem">${gameEmoji(id)}</span><div style="width:130px"><b>${esc(gameName(id))}</b><div class="small muted">${g.count} plays · Lv ${g.level}</div></div>
      <div class="bar-mini"><i style="width:${g.avg}%;background:${g.avg >= 65 ? 'var(--leaf)' : g.avg >= 40 ? 'var(--sun)' : 'var(--coral)'}"></i></div><b style="width:42px;text-align:right">${g.avg}</b></div>`;
  }).join('') : '<p class="muted">No games played yet.</p>'}</div>`;
}

export function alertsCard(o, canAck = true) {
  const icon = { sos: '🚨', decline: '📉', missed: '⏰' };
  return `<div class="card"><h3>🔔 Alerts</h3>${o.alerts.length ? o.alerts.slice(0, 8).map((a) => `<div class="alert-item ${a.type} ${a.ack ? 'acked' : ''}">
    <span style="font-size:1.6rem">${icon[a.type] || '⚠️'}</span><div style="flex:1"><b>${esc(a.title)}</b> <span class="small muted">· ${timeAgo(a.created_at)}</span><div class="small">${esc(a.message)}</div>
    ${a.location ? `<a class="small" href="${a.location}" target="_blank" rel="noopener"><b>📍 Location</b></a>` : ''}${a.ack ? `<div class="small muted">✓ Seen by ${esc(a.ack_by || 'team')}</div>` : ''}</div>
    ${!a.ack && canAck ? `<button class="btn btn-sm" data-ack="${a.id}">Mark seen</button>` : ''}</div>`).join('') : '<p class="muted">No alerts. All calm 🌤️</p>'}</div>`;
}

export function wireAlerts(root, reload) {
  $$('[data-ack]', root).forEach((b) => b.addEventListener('click', async () => { await api(`/alerts/${b.dataset.ack}/ack`, { method: 'POST' }); sfx.tap(); reload(); }));
}

export function recentTable(o) {
  return `<div class="card"><h3>🕑 Recent games</h3><div style="overflow:auto"><table class="tbl"><thead><tr><th>Game</th><th>Score</th><th>Level</th><th>When</th></tr></thead><tbody>
    ${o.recent.map((s) => `<tr><td>${gameEmoji(s.game)} ${esc(gameName(s.game))}</td><td><b>${s.score}</b></td><td>${s.level}</td><td class="muted">${timeAgo(s.played_at)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">No games yet</td></tr>'}
    </tbody></table></div></div>`;
}

export function moodStrip(o) {
  return `<div class="card"><h3>💬 Mood check-ins</h3><div class="row">${o.moods.slice(0, 10).reverse().map((m) => `<div class="center" title="${m.day}: ${m.mood}"><div style="font-size:2rem">${MOOD_E[m.mood]}</div><div class="small muted">${new Date(m.day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div></div>`).join('') || '<p class="muted">No check-ins yet</p>'}</div></div>`;
}

// ---------- printable report (FR-13) ----------
export function renderReport(page, o, back) {
  const a = o.analysis;
  const ids = Object.keys(o.perGame);
  page.innerHTML = `<div class="row no-print" style="margin-bottom:16px"><a class="btn btn-sm" href="${back}">← Back</a><button class="btn btn-primary" id="pr">🖨️ Print / Save as PDF</button></div>
  <article class="report">
    <div class="row between"><div><h1>🧠 CogniCare progress report</h1><p class="muted">Generated ${new Date().toLocaleString('en-IN')}</p></div><img class="avatar lg" src="${o.patient.avatar}" alt=""></div>
    <table class="tbl" style="margin:10px 0 20px"><tr><th>Patient</th><td>${esc(o.patient.name)}</td><th>Age</th><td>${o.patient.age}</td></tr>
      <tr><th>Gender</th><td>${genderLabel(o.patient.gender) || (o.patient.gender ? 'Prefer not to say' : '—')}</td><th>Stage</th><td>${esc(o.patient.stage)}</td></tr>
      <tr><th>Care team</th><td colspan="3">${o.team.map((t) => esc(t.name)).join(', ')}</td></tr></table>
    <h3>Summary</h3><p>${esc(a.summary)}</p>
    <table class="tbl"><tr><th>7-day average</th><td>${a.avg7 ?? '—'}%</td><th>Personal baseline</th><td>${a.baseline}%</td></tr>
      <tr><th>Change</th><td>${a.dropPct > 0 ? '−' : '+'}${Math.abs(a.dropPct)}%</td><th>Decline flag (&gt;20%)</th><td><b>${a.decline ? 'YES' : 'No'}</b></td></tr>
      <tr><th>Games played</th><td>${o.progress.games_played}</td><th>Reminder adherence</th><td>${o.adherence ?? '—'}%</td></tr></table>
    <h3 style="margin-top:20px">Daily average (14 days)</h3>${lineChart(o.series, { baseline: a.baseline })}
    <h3 style="margin-top:20px">Average score by game</h3>${barChart(ids.map((id) => ({ label: gameName(id), icon: gameEmoji(id), value: o.perGame[id].avg })), { max: 100 })}
    ${o.notes.length ? `<h3 style="margin-top:20px">Doctor's notes</h3>${o.notes.map((n) => `<p><b>${esc(n.author)}</b> (${new Date(n.created_at).toLocaleDateString('en-IN')}): ${esc(n.text)}</p>`).join('')}` : ''}
    <h3>Today's reminders</h3><p>${o.reminders.map((r) => `${r.emoji} ${esc(r.title)} at ${fmtTime(r.time)} — ${r.status}`).join('<br>') || 'None'}</p>
    <p class="small muted" style="margin-top:24px;border-top:2px dashed #ccc;padding-top:10px">CogniCare is a support tool and does not provide a medical diagnosis. Decline rule: 7-day average compared with the patient's own baseline; flag when the drop exceeds 20%.</p>
  </article>`;
  $('#pr').onclick = () => print();
}
