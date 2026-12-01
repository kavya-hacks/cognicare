// Caregiver dashboard: live overview, reminders, memory book, cheers, settings, report.
import { api } from '../api.js';
import { $, $$, esc, sfx, toast, timeAgo, fmtTime, formData, showErrors, resizeImage, confetti, ageGender, genderOptions } from '../ui.js';
import * as S from './staff.js';

const TABS = [['overview', '📊 Overview'], ['reminders', '💊 Reminders'], ['memories', '📸 Memory book'], ['cheer', '💌 Send a cheer'], ['settings', '⚙️ Settings'], ['report', '🖨️ Report']];

export async function render(page, { parts }) {
  const { patients } = await api('/patients');
  if (!patients.length) { page.innerHTML = '<div class="card center"><h2>No patients linked yet</h2></div>'; return; }
  const pid = parts[1] && patients.some((p) => p.id === parts[1]) ? parts[1] : patients[0].id;
  const tab = parts[2] || 'overview';
  const base = `#/c/${pid}`;
  const feed = [];

  async function draw() {
    const o = await api(`/patients/${pid}/overview`);
    if (tab === 'report') return S.renderReport(page, o, base);
    const p = o.patient;
    page.innerHTML = `
      ${S.patientSwitch(patients, pid, '#/c')}
      <div class="page-head"><div class="row"><img class="avatar lg" src="${p.avatar}" alt=""><div><h1>${esc(p.name)}</h1>
        <div class="muted">${ageGender(p)} · ${esc(p.stage)} stage · patient PIN login</div></div></div>
        <div class="row"><a class="btn btn-coral" href="${base}/cheer">💌 Send a cheer</a></div></div>
      <nav class="dash-tabs">${TABS.map(([k, l]) => `<a href="${base}/${k}" class="${k === tab ? 'on' : ''}">${l}</a>`).join('')}</nav>
      <div id="tab"></div>`;
    const el = $('#tab');
    ({ overview, reminders, memories, cheer, settings }[tab] || overview)(el, o);
  }

  function overview(el, o) {
    el.innerHTML = `${S.declineBanner(o)}${S.kpis(o)}
      <section class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)">${S.trendCard(o)}
        <div class="card tint-sun"><div class="row between"><h3>⚡ Live activity</h3><span class="live-dot">LIVE</span></div>
          <ul class="feed" id="feed">${feed.length ? feed.map(feedItem).join('') : `<li><span class="f-ico">👀</span><div class="small">Waiting for ${esc(o.patient.name.split(' ')[0])} to play… Open another window, log in with PIN 4821 and watch events appear here.</div></li>`}</ul></div>
      </section>
      <section class="grid g2" style="margin-top:18px">${S.perGameCard(o)}${S.alertsCard(o)}</section>
      <section class="grid g2" style="margin-top:18px">${S.moodStrip(o)}${S.recentTable(o)}</section>`;
    S.wireAlerts(el, draw);
  }

  function reminders(el, o) {
    el.innerHTML = `<section class="grid" style="grid-template-columns:minmax(0,1.4fr) minmax(0,1fr)">
      <div class="card"><h3>Today's schedule</h3><div class="stack">${o.reminders.map((r) => `<div class="reminder ${r.status}"><span class="r-emoji">${r.emoji}</span>
        <div style="flex:1"><div class="r-title">${esc(r.title)}</div><div class="r-time">${fmtTime(r.time)} · ${r.type}${r.note ? ' · ' + esc(r.note) : ''}</div></div>
        <span class="pill ${r.status === 'done' ? 'ok' : r.status === 'missed' ? 'bad' : r.status === 'due' ? 'warn' : 'info'}">${r.status}</span>
        <button class="btn btn-sm btn-sun" data-ring="${r.id}" title="Pop this reminder on their screen now">🔔 Ring now</button>
        <button class="btn btn-sm btn-ghost" data-del="${r.id}" aria-label="Delete">🗑️</button></div>`).join('') || '<p class="muted">No reminders yet.</p>'}</div>
        <p class="small muted" style="margin-top:14px">Rules: repeats every 10 min (max 3 times). Not confirmed within 30 min → marked missed and you get an alert.</p></div>
      <form class="card tint-sky" id="rf" novalidate><h3>➕ New reminder</h3>
        <div class="field"><label>What?</label><input type="text" name="title" placeholder="e.g. BP tablet"></div>
        <div class="grid g2" style="gap:0 12px;grid-template-columns:1fr 1fr"><div class="field"><label>Time</label><input type="time" name="time" value="09:00"></div>
        <div class="field"><label>Type</label><select name="type"><option value="medicine">💊 Medicine</option><option value="meal">🍛 Meal</option><option value="appointment">🩺 Appointment</option><option value="activity">🚶 Activity</option></select></div></div>
        <div class="field"><label>Friendly note (read aloud)</label><input type="text" name="note" placeholder="One white tablet with water"></div>
        <button class="btn btn-primary btn-block">Add reminder</button></form></section>`;
    const f = $('#rf');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await api(`/patients/${pid}/reminders`, { method: 'POST', body: formData(f) }); sfx.good(); toast('Reminder added', { icon: '💊', type: 'success' }); draw(); }
      catch (err) { showErrors(f, err.data.errors); }
    });
    $$('[data-del]', el).forEach((b) => b.addEventListener('click', async () => { if (!confirm('Delete this reminder?')) return; await api(`/patients/${pid}/reminders/${b.dataset.del}`, { method: 'DELETE' }); draw(); }));
    $$('[data-ring]', el).forEach((b) => b.addEventListener('click', async () => {
      const r = await api(`/patients/${pid}/reminders/${b.dataset.ring}/ring`, { method: 'POST' });
      r.delivered ? toast('Reminder popped up on their screen 🔔', { type: 'success' }) : toast('They are not online right now — it will ring at the scheduled time.', { type: 'warn' });
    }));
  }

  function memories(el, o) {
    el.innerHTML = `<section class="grid" style="grid-template-columns:minmax(0,1.5fr) minmax(0,1fr)">
      <div class="card"><h3>📸 Family photos (${o.memories.length})</h3><p class="muted small">These appear in the memory book and in the "Family Faces" game.</p>
        <div class="photo-mgr">${o.memories.map((m) => `<div class="ph"><img src="${m.image}" alt=""><div><b>${esc(m.person_name)}</b><div class="small muted">${esc(m.relationship)}</div>
        <button class="btn btn-sm btn-ghost" data-delm="${m.id}">🗑️ Remove</button></div></div>`).join('')}</div></div>
      <form class="card tint-leaf" id="mf" novalidate><h3>➕ Add a loved one</h3>
        <div class="field"><label>Photo (optional — we'll draw a cartoon if empty)</label><input type="file" name="file" accept="image/*" class="input" style="padding:10px"></div>
        <img id="prev" class="hidden" style="width:120px;border-radius:14px;border:3px solid var(--line);margin-bottom:12px" alt="">
        <div class="field"><label>Name</label><input type="text" name="person_name" placeholder="Riya"></div>
        <div class="field"><label>Relationship</label><input type="text" name="relationship" placeholder="Granddaughter"></div>
        <div class="field"><label>A happy memory (read aloud)</label><textarea name="note" placeholder="Riya visits every Sunday and loves your aloo parathas."></textarea></div>
        <button class="btn btn-primary btn-block">Add to memory book</button></form></section>`;
    const f = $('#mf'); let img = null;
    f.file.addEventListener('change', async () => {
      try { img = await resizeImage(f.file.files[0]); $('#prev').src = img; $('#prev').classList.remove('hidden'); }
      catch (e) { toast(e.message, { type: 'error' }); f.file.value = ''; }
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = formData(f); delete b.file; if (img) b.image = img;
      try { await api(`/patients/${pid}/memories`, { method: 'POST', body: b }); sfx.good(); confetti({ emojis: ['📸', '💞'], count: 40 }); toast('Added to the memory book', { type: 'success', icon: '📸' }); draw(); }
      catch (err) { showErrors(f, err.data.errors); if (!err.data.errors) toast(err.message, { type: 'error' }); }
    });
    $$('[data-delm]', el).forEach((b) => b.addEventListener('click', async () => { if (!confirm('Remove this photo?')) return; await api(`/patients/${pid}/memories/${b.dataset.delm}`, { method: 'DELETE' }); draw(); }));
  }

  function cheer(el, o) {
    const first = o.patient.name.split(' ')[0];
    const ideas = [`Proud of you, ${first}! Keep playing 🌻`, `Good morning ${first}! Have you had your tea?`, `I'll come by this evening. Love you!`, `You did great in your games today ⭐`];
    el.innerHTML = `<section class="grid g2"><form class="card tint-plum" id="cf"><h3>💌 Send a cheer to ${esc(first)}</h3>
      <p class="muted">It pops up on their screen with confetti and is read aloud — instantly.</p>
      <div class="field"><label>Message</label><textarea name="text" maxlength="160" placeholder="Proud of you!"></textarea></div>
      <label>Sticker</label><div class="stickers" style="margin-bottom:16px">${['💐', '🌻', '⭐', '❤️', '🤗', '☕', '🎉', '🙏'].map((s, i) => `<label><input type="radio" name="sticker" value="${s}" ${i ? '' : 'checked'}><span>${s}</span></label>`).join('')}</div>
      <button class="btn btn-plum btn-xl btn-block">Send 🚀</button></form>
      <div class="card"><h3>💡 Quick ideas</h3><div class="stack">${ideas.map((t) => `<button class="btn btn-block" data-idea="${esc(t)}" style="justify-content:flex-start">${esc(t)}</button>`).join('')}</div></div></section>`;
    const f = $('#cf');
    $$('[data-idea]', el).forEach((b) => b.addEventListener('click', () => { f.text.value = b.dataset.idea; sfx.tap(); }));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await api(`/patients/${pid}/cheer`, { method: 'POST', body: formData(f) });
        sfx.win(); confetti({ emojis: [r.cheer.sticker], count: 40 });
        toast(r.delivered ? `Delivered! ${first} is seeing it now 💛` : `Saved — ${first} will see it next time they open CogniCare`, { type: 'success', icon: '💌' });
        f.text.value = '';
      } catch (err) { toast(err.message, { type: 'error' }); }
    });
  }

  function settings(el, o) {
    const p = o.patient;
    el.innerHTML = `<section class="grid g2"><form class="card" id="sf"><h3>⚙️ ${esc(p.name.split(' ')[0])}'s settings</h3>
      <div class="field"><label>Usual level (baseline score, %)</label><input type="number" name="baseline_score" min="10" max="100" value="${p.baseline_score}">
        <p class="small muted">Decline alert fires when the 7-day average falls more than 20% below this.</p></div>
      <div class="field"><label>Stage</label><select name="stage">${['mild', 'moderate', 'severe'].map((s) => `<option ${s === p.stage ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="field"><label for="sgender">Gender</label><select id="sgender" name="gender">${genderOptions(p.gender, p.gender ? '' : 'Not set yet')}</select></div>
      <button class="btn btn-primary">Save</button></form>
      <div class="stack"><form class="card tint-sky" id="lf"><h3>🩺 Link a doctor or another caregiver</h3>
        <div class="field"><label>Their email</label><input type="email" name="email" placeholder="doctor@mail.com"></div><button class="btn">Link</button></form>
        <form class="card tint-sun" id="pf" novalidate><h3>🔢 Change ${esc(p.name.split(' ')[0])}'s PIN</h3>
          <div class="field"><label for="newpin">New 4-digit PIN</label><input type="text" id="newpin" name="pin" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="e.g. 2580"></div>
          <p class="small muted">Use this if the PIN is forgotten or someone else may know it. ${esc(p.name.split(' ')[0])} is signed out on every device and logs in again with the new PIN.</p>
          <button class="btn">Change PIN</button></form>
        <div class="card"><h3>👥 Care team</h3>${o.team.map((t) => `<div class="row" style="margin-bottom:8px"><img class="avatar sm" src="${t.avatar}" alt=""><b>${esc(t.name)}</b><span class="pill">${t.kind}</span></div>`).join('')}</div></div></section>`;
    $('#sf').addEventListener('submit', async (e) => { e.preventDefault(); try { await api(`/patients/${pid}`, { method: 'PUT', body: formData(e.target) }); toast('Saved', { type: 'success', icon: '💾' }); draw(); } catch (err) { toast(err.message, { type: 'error' }); } });
    $('#pf').addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target;
      try { await api(`/patients/${pid}/pin`, { method: 'POST', body: formData(f) }); f.reset(); showErrors(f, {}); toast('PIN changed. Old logins are signed out.', { type: 'success', icon: '🔢' }); }
      catch (err) { if (err.data.errors) showErrors(f, err.data.errors); else toast(err.message, { type: 'error' }); }
    });
    $('#lf').addEventListener('submit', async (e) => { e.preventDefault(); try { const r = await api(`/patients/${pid}/link`, { method: 'POST', body: formData(e.target) }); toast(`${esc(r.linked.name)} linked`, { type: 'success' }); draw(); } catch (err) { toast(err.message, { type: 'error' }); } });
  }

  const icons = { played: '🎮', mood: '💬', 'reminder-done': '✅', alert: '🔔', 'alert-ack': '👍' };
  function feedItem(f) { return `<li><span class="f-ico">${icons[f.ev] || '•'}</span><div><div>${f.text}</div><div class="small muted">${timeAgo(f.at)}</div></div></li>`; }
  function addFeed(ev, d) {
    if (d.patient_id && d.patient_id !== pid) return;
    const make = { played: () => `${esc(d.patient_name)} scored <b>${d.score}</b> in ${S.gameEmoji(d.game)} ${esc(S.gameName(d.game))}`, mood: () => `${esc(d.patient_name)} feels <b>${d.mood}</b>`, 'reminder-done': () => `${esc(d.patient_name)} did <b>${esc(d.title)}</b>`, alert: () => `<b>${esc(d.title)}</b> — ${esc(d.message)}` }[ev];
    const text = make && make();
    if (!text) return;
    feed.unshift({ ev, text, at: new Date().toISOString() });
    const ul = $('#feed'); if (ul) ul.innerHTML = feed.slice(0, 30).map(feedItem).join('');
    if (ev === 'played' && tab === 'overview') clearTimeout(addFeed.t), (addFeed.t = setTimeout(draw, 1500));
  }

  const off = S.setupStaffLive({ onAny: addFeed });
  await draw();
  return off;
}
