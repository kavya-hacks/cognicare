// Admin panel: usage stats, user management, custom quiz builder, demo reset.
import { api } from '../api.js';
import { $, $$, esc, sfx, toast, confetti, formData, showErrors } from '../ui.js';
import { barChart } from '../charts.js';
import * as S from './staff.js';

const TABS = [['stats', '📊 Usage'], ['games', '🧩 Game library'], ['users', '👥 Users']];

export async function render(page, { parts }) {
  const tab = parts[1] || 'stats';
  const off = S.setupStaffLive();
  page.innerHTML = `<div class="page-head"><h1>Admin 🛠️</h1><button class="btn btn-sm btn-coral" id="reset">♻️ Reset demo data</button></div>
    <nav class="dash-tabs">${TABS.map(([k, l]) => `<a href="#/a/${k}" class="${k === tab ? 'on' : ''}">${l}</a>`).join('')}</nav><div id="tab"></div>`;
  $('#reset').onclick = async () => {
    if (!confirm('Reset all demo data? Everything created will be lost.')) return;
    await api('/admin/reset', { method: 'POST' }); toast('Demo data restored', { type: 'success', icon: '♻️' });
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  };
  const el = $('#tab');
  await ({ stats, games, users }[tab] || stats)(el);
  return off;
}

async function stats(el) {
  const s = await api('/admin/stats');
  const colors = ['var(--plum)', 'var(--sky)', 'var(--coral)', 'var(--sun)', 'var(--leaf)', 'var(--teal)'];
  el.innerHTML = `<section class="grid g4">
    ${[['👵', 'Patients', s.users.patient, 'tint-sun'], ['🧑‍🍼', 'Caregivers', s.users.caregiver, 'tint-leaf'], ['🩺', 'Doctors', s.users.doctor, 'tint-sky'], ['🎮', 'Games played', s.sessions, 'tint-plum'], ['📅', 'Played today', s.sessionsToday, 'tint-teal'], ['🔔', 'Open alerts', s.alertsOpen, 'tint-coral'], ['⚡', 'Live connections', s.live, '']]
      .map(([i, l, v, c]) => `<div class="card ${c}"><div class="kpi"><span class="label">${l}</span><b>${i} ${v}</b></div></div>`).join('')}</section>
    <section class="grid g2" style="margin-top:20px">
      <div class="card"><h3>🎮 Plays per game</h3>${barChart(Object.entries(s.byGame).map(([g, v], i) => ({ label: S.gameName(g).split(' ')[0], icon: S.gameEmoji(g), value: v, color: colors[i % 6] })))}</div>
      <div class="card"><h3>📆 Games per day (14 days)</h3>${barChart(s.series.map((d) => ({ label: d.date.slice(8), value: d.count, color: 'var(--teal)' })), { height: 220 })}</div>
    </section>`;
}

async function games(el) {
  const { custom } = await api('/games');
  el.innerHTML = `<section class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,1.2fr)">
    <div class="card"><h3>✨ Custom quizzes (${custom.length})</h3><p class="muted small">Built-in: Memory Match, Word Recall, Picture Names, Simon Colours, Today Quiz, Family Faces.</p>
      <div class="stack">${custom.map((g) => `<div class="reminder"><span class="r-emoji" style="background:var(--plum-2)">${esc(g.emoji)}</span><div style="flex:1"><div class="r-title">${esc(g.name)}</div><div class="small muted">${g.questions.length} questions · ${esc(g.description || '')}</div></div>
        <button class="btn btn-sm btn-ghost" data-delg="${g.id}">🗑️</button></div>`).join('') || '<p class="muted">None yet.</p>'}</div></div>
    <form class="card tint-plum" id="gf" novalidate><h3>➕ Build a new quiz game</h3>
      <div class="grid" style="grid-template-columns:90px 1fr;gap:0 12px"><div class="field"><label>Icon</label><input type="text" name="emoji" value="🏏" maxlength="4" style="text-align:center;font-size:1.5rem"></div>
      <div class="field"><label>Name</label><input type="text" name="name" placeholder="Cricket memories"></div></div>
      <div class="field"><label>Short description</label><input type="text" name="description" placeholder="Our favourite sport"></div>
      <div class="field"><label>Questions — one per line: <code>Question | correct | wrong1, wrong2, wrong3</code></label>
        <textarea name="content" style="min-height:160px;font-family:ui-monospace,monospace;font-size:.95rem">Who is called the God of Cricket? | Sachin Tendulkar | Kapil Dev, Sunil Gavaskar, MS Dhoni
In which year did India first win the Cricket World Cup? | 1983 | 1975, 1992, 2011
How many players are in a cricket team on the field? | 11 | 9, 10, 12</textarea></div>
      <button class="btn btn-plum btn-block">Publish to all patients 🚀</button></form></section>`;
  const f = $('#gf');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/admin/games', { method: 'POST', body: formData(f) }); sfx.win(); confetti({ emojis: [f.emoji.value || '🧩'] }); toast('Quiz published! Patients can play it now.', { type: 'success', icon: '🚀' }); games(el); }
    catch (err) { showErrors(f, err.data.errors); if (!err.data.errors) toast(err.message, { type: 'error' }); }
  });
  $$('[data-delg]', el).forEach((b) => b.addEventListener('click', async () => { if (!confirm('Delete this quiz?')) return; await api(`/admin/games/${b.dataset.delg}`, { method: 'DELETE' }); games(el); }));
}

async function users(el) {
  const { users: list } = await api('/admin/users');
  const roleE = { patient: '👵', caregiver: '🧑‍🍼', doctor: '🩺', admin: '🛠️' };
  el.innerHTML = `<div class="card"><h3>👥 All users (${list.length})</h3><div style="overflow:auto"><table class="tbl"><thead><tr><th></th><th>Name</th><th>Role</th><th>Login</th><th>Joined</th><th></th></tr></thead><tbody>
    ${list.map((u) => `<tr><td><img class="avatar sm" src="${u.avatar || ''}" alt=""></td><td><b>${esc(u.name)}</b>${u.age ? ` <span class="muted small">(${u.age})</span>` : ''}</td><td>${roleE[u.role]} ${u.role}</td>
      <td class="small">${u.email ? esc(u.email) : '4-digit PIN'}</td><td class="small muted">${u.created_at ? new Date(u.created_at).toLocaleDateString('en-IN') : 'seed'}</td>
      <td>${u.role === 'admin' ? '' : `<button class="btn btn-sm btn-ghost" data-delu="${u.id}">🗑️</button>`}</td></tr>`).join('')}</tbody></table></div></div>`;
  $$('[data-delu]', el).forEach((b) => b.addEventListener('click', async () => { if (!confirm('Delete this user and their data?')) return; await api(`/admin/users/${b.dataset.delu}`, { method: 'DELETE' }); toast('User deleted'); users(el); }));
}
