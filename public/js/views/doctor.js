// Doctor view: patient list with risk flags, detailed trends, clinical notes, printable report.
import { api } from '../api.js';
import { $, esc, sfx, toast, timeAgo, ageGender } from '../ui.js';
import { ring } from '../charts.js';
import * as S from './staff.js';

export async function render(page, { parts }) {
  const off = S.setupStaffLive({ onAny: (ev) => { if (ev === 'alert' || ev === 'played') clearTimeout(t), (t = setTimeout(draw, 1500)); } });
  let t;
  async function draw() {
    if (!parts[1]) return list(page);
    const o = await api(`/patients/${parts[1]}/overview`);
    if (parts[2] === 'report') return S.renderReport(page, o, `#/d/${parts[1]}`);
    detail(page, o);
  }
  await draw();
  return () => { off(); clearTimeout(t); };
}

async function list(page) {
  const { patients } = await api('/patients');
  const flagged = patients.filter((p) => p.analysis.decline).length;
  page.innerHTML = `<div class="page-head"><div><h1>My patients 🩺</h1><p class="muted">${patients.length} patients · ${flagged} flagged for possible decline</p></div></div>
    <section class="grid g2">${patients.sort((a, b) => b.analysis.decline - a.analysis.decline).map((p) => {
      const a = p.analysis;
      return `<a class="card ${a.decline ? 'tint-coral' : ''}" href="#/d/${p.id}" style="text-decoration:none">
        <div class="row" style="gap:18px">${ring(a.avg7 ?? 0, { size: 100, stroke: 11, color: a.decline ? 'var(--coral)' : 'var(--leaf)', label: a.avg7 ?? '—', sub: '7-DAY' })}
        <div style="flex:1"><div class="row"><img class="avatar sm" src="${p.avatar}" alt=""><h3 style="margin:0">${esc(p.name)}</h3></div>
          <p class="small muted" style="margin:6px 0">${ageGender(p)} · ${p.stage} · baseline ${a.baseline}% · ${p.progress.games_played} games</p>
          ${a.decline ? `<span class="pill bad">📉 ${a.dropPct}% below baseline</span>` : `<span class="pill ok">💚 ${a.dropPct > 0 ? '−' + a.dropPct : '+' + Math.abs(a.dropPct)}% vs baseline</span>`}
          ${p.openAlerts ? ` <span class="pill warn">🔔 ${p.openAlerts} open</span>` : ''}</div></div></a>`;
    }).join('')}</section>`;
}

function detail(page, o) {
  const p = o.patient;
  page.innerHTML = `<div class="row no-print" style="margin-bottom:14px"><a class="btn btn-sm" href="#/d">← All patients</a></div>
    <div class="page-head"><div class="row"><img class="avatar lg" src="${p.avatar}" alt=""><div><h1>${esc(p.name)}</h1><div class="muted">${ageGender(p)} · ${esc(p.stage)} · care team: ${o.team.map((x) => esc(x.name)).join(', ')}</div></div></div>
      <div class="row"><a class="btn btn-primary" href="#/d/${p.id}/report">🖨️ Printable report</a></div></div>
    ${S.declineBanner(o)}${S.kpis(o)}
    <section class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)">${S.trendCard(o)}
      <form class="card tint-sky" id="nf"><h3>📝 Clinical notes</h3>
        <textarea name="text" placeholder="Observations, medication changes, advice for the family…"></textarea>
        <button class="btn btn-primary" style="margin-top:10px">Save note</button>
        <div class="stack" style="margin-top:16px;max-height:260px;overflow:auto">${o.notes.map((n) => `<div class="card flat" style="padding:12px"><div class="small muted">${esc(n.author)} · ${timeAgo(n.created_at)}</div>${esc(n.text)}</div>`).join('') || '<p class="muted small">No notes yet.</p>'}</div></form>
    </section>
    <section class="grid g2" style="margin-top:18px">${S.perGameCard(o)}${S.alertsCard(o)}</section>
    <section class="grid g2" style="margin-top:18px">${S.moodStrip(o)}${S.recentTable(o)}</section>`;
  S.wireAlerts(page, () => window.dispatchEvent(new HashChangeEvent('hashchange')));
  $('#nf').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api(`/patients/${p.id}/notes`, { method: 'POST', body: { text: e.target.text.value } }); sfx.good(); toast('Note saved', { type: 'success', icon: '📝' }); window.dispatchEvent(new HashChangeEvent('hashchange')); }
    catch (err) { toast(err.message, { type: 'error' }); }
  });
}
