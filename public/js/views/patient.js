// Patient experience: garden home, games, my day, memory book, badges, calm corner, SOS.
import { api, onLive } from '../api.js';
import { $, $$, esc, sfx, speak, stopSpeaking, toast, modal, confetti, sleep, fmtTime } from '../ui.js';
import { META, metaFor, runGame } from '../games/index.js';

const MOODS = [['happy', '😄', 'Happy'], ['calm', '😌', 'Calm'], ['tired', '😴', 'Tired'], ['sad', '😢', 'Sad'], ['worried', '😟', 'Worried']];
const plantFor = (s) => (s >= 85 ? '🌻' : s >= 65 ? '🌷' : s >= 40 ? '🌱' : '🌿');

let globalUnsubs = [];
let homeCache = null;

export async function render(page, { parts, user }) {
  setupGlobal(user);
  const sub = parts[1] || '';
  page.classList.add('patient');
  const unmount = await ({ '': home, games, play: playView, today, memories, badges, calm }[sub] || home)(page, { parts, user });
  return () => { page.classList.remove('patient'); stopSpeaking(); if (typeof unmount === 'function') unmount(); };
}

// ---------------- global: SOS button + live pop-ups ----------------
function setupGlobal(user) {
  globalUnsubs.forEach((u) => u()); globalUnsubs = [];
  document.querySelector('.sos-fab')?.remove();
  const fab = document.createElement('button');
  fab.className = 'sos-fab';
  fab.setAttribute('aria-label', 'SOS: hold for 2 seconds to call for help');
  fab.innerHTML = `<svg viewBox="0 0 112 112"><circle cx="56" cy="56" r="51"/></svg><span>SOS<small>hold 2s</small></span>`;
  document.body.append(fab);
  let holdTimer = null;
  const start = (e) => { e.preventDefault(); fab.classList.add('holding'); sfx.tap(); holdTimer = setTimeout(() => { fab.classList.remove('holding'); sosCountdown(user); }, 2000); };
  const stop = () => { fab.classList.remove('holding'); clearTimeout(holdTimer); };
  fab.addEventListener('pointerdown', start);
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => fab.addEventListener(ev, stop));
  fab.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start(e); });
  fab.addEventListener('keyup', stop);

  globalUnsubs.push(
    onLive('reminder', (r) => reminderPopup(r)),
    onLive('cheer', (c) => cheerPopup(c)),
    onLive('sos-ack', (d) => { sfx.chime(); toast(`${esc(d.by)} has seen your SOS and is on the way! 💚`, { icon: '🚗', type: 'success', ms: 9000 }); speak(`${d.by} is on the way. Please stay calm.`); }),
    onLive('refresh', (d) => toast(d.what === 'memories' ? 'A new photo was added to your memory book!' : 'Your day was updated by your family', { icon: d.what === 'memories' ? '📸' : '📅' })),
  );
  window.addEventListener('hashchange', function off() {
    if (!location.hash.startsWith('#/p')) { fab.remove(); globalUnsubs.forEach((u) => u()); globalUnsubs = []; window.removeEventListener('hashchange', off); }
  });
}

function sosCountdown(user) {
  let n = 5, cancelled = false;
  sfx.siren();
  const m = modal(`<div class="center"><h2>Calling for help…</h2><div class="sos-count" id="cd">5</div>
    <p style="font-size:1.2rem">Your family will be told where you are.</p>
    <button class="btn btn-xl btn-block" id="cancelSos" style="margin-top:12px">✋ Cancel — I'm OK</button></div>`, { dismissable: false });
  speak('Calling for help in 5 seconds. Press cancel if you are okay.');
  $('#cancelSos', m.el).onclick = () => { cancelled = true; m.close(); toast('Cancelled. Glad you are OK! 💛', { icon: '😊' }); };
  const iv = setInterval(async () => {
    if (cancelled) return clearInterval(iv);
    n--; const cd = $('#cd', m.el); if (cd) cd.textContent = n; sfx.tap();
    if (n > 0) return;
    clearInterval(iv);
    m.el.innerHTML = `<div class="center"><h2>Sending… 📡</h2><p>Finding your location</p></div>`;
    const loc = await new Promise((res) => {
      if (!navigator.geolocation) return res({});
      navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res({}), { timeout: 5000, maximumAge: 60000 });
    });
    try {
      const r = await api('/sos', { method: 'POST', body: loc });
      m.el.innerHTML = `<div class="center"><div style="font-size:5rem">💚</div><h2>Help is on the way</h2>
        <p style="font-size:1.2rem">Your family has been told${loc.lat ? ' with your location' : ''}. Please stay where you are.</p>
        <p class="muted">${r.notified} people notified</p><button class="btn btn-xl btn-primary" data-close>OK</button></div>`;
      speak('Help is on the way. Your family has been told. Please stay where you are.');
    } catch {
      m.el.innerHTML = `<div class="center"><div style="font-size:4rem">📞</div><h2>Could not send</h2><p>Please call your family now.</p>
        <a class="btn btn-xl btn-coral" href="tel:112">Call 112</a> <button class="btn btn-xl" data-close>Close</button></div>`;
    }
  }, 1000);
}

function reminderPopup(r) {
  sfx.chime(); setTimeout(sfx.chime, 900);
  const m = modal(`<div class="center"><div style="font-size:6rem;animation:beat 1s infinite">${r.emoji || '⏰'}</div>
    <h2>It's time: ${esc(r.title)}</h2><p style="font-size:1.25rem">${esc(r.note || '')}</p><p class="muted">${fmtTime(r.time)}</p>
    <div class="row" style="justify-content:center"><button class="btn btn-xl btn-leaf" id="did">✅ I did it</button><button class="btn btn-xl" data-close>Later</button></div></div>`);
  speak(`It is time for ${r.title}. ${r.note || ''}`);
  $('#did', m.el).onclick = async () => {
    try { await api(`/reminders/${r.id}/done`, { method: 'POST' }); sfx.win(); confetti({ emojis: ['✅', '💚'], count: 50 }); toast('Well done! Your family will be happy. 💚', { type: 'success', icon: '✅' }); } catch (e) { toast(e.message, { type: 'error' }); }
    m.close(); if (location.hash === '#/p' || location.hash === '#/p/today') window.dispatchEvent(new HashChangeEvent('hashchange'));
  };
}

function cheerPopup(c) {
  sfx.chime();
  const m = modal(`<div class="cheer-card"><div class="sticker">${esc(c.sticker || '💐')}</div>
    <div class="row" style="justify-content:center"><img class="avatar" src="${c.from_avatar || ''}" alt=""><b>Message from ${esc(c.from)}</b></div>
    <div class="msg">"${esc(c.text)}"</div><button class="btn btn-xl btn-primary" data-close>💛 Thank you!</button></div>`);
  confetti({ emojis: [c.sticker || '💐', '💛'], count: 40 });
  speak(`Message from ${c.from}. ${c.text}`);
  m.el.querySelector('[data-close]').addEventListener('click', () => api(`/cheers/${c.id}/seen`, { method: 'POST' }).catch(() => {}));
}

// ---------------- home ----------------
async function home(page, { user }) {
  const d = await api('/patient/home');
  homeCache = d;
  Object.assign(user, d.user);
  const p = d.progress;
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const challenge = META[d.challenge];
  const nextRem = d.reminders.filter((r) => r.status !== 'done').slice(0, 3);
  const pct = Math.round((p.into / p.need) * 100);

  page.innerHTML = `
  <section class="hello" style="margin-bottom:22px">
    <img class="avatar lg" src="${user.avatar}" alt="">
    <div style="flex:1;min-width:240px"><h1>${d.greeting}, ${esc(user.name.split(' ')[0])}! ☀️</h1>
      <div class="clock">${dateStr} · <span id="clk">${now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</span></div></div>
    <button class="btn" id="sayDay">🔊 What day is it?</button>
  </section>

  <section class="garden" aria-label="Your garden">
    <div class="garden-caption">🌼 ${d.garden.length ? `Your garden has ${d.garden.length} flowers!` : 'Play a game to plant your first flower!'} ${p.played_today ? '' : '<br><span class="small">Play today to grow a new one</span>'}</div>
    <div class="cloud" style="top:30px;animation-duration:55s">☁️</div><div class="cloud" style="top:70px;animation-duration:80s;animation-delay:-30s">☁️</div>
    <div class="sun" title="${p.streak}-day streak">🔥${p.streak}</div>
    <div class="plants">${d.garden.map((g, i) => `<span class="plant" style="--i:${i}" title="${esc(META[g.game]?.name || 'Quiz')}: ${g.score}">${plantFor(g.score)}</span>`).join('')}</div>
  </section>

  <section class="grid g3" style="margin:22px 0">
    <div class="card tint-sun"><div class="row between"><b style="font-family:var(--font-d);font-size:1.4rem">⭐ Level ${p.level}</b><span class="muted small">${p.into} / ${p.need} XP</span></div>
      <div class="xpbar" style="margin-top:10px"><i style="width:0" data-w="${pct}%"></i></div><p class="small" style="margin:8px 0 0">${p.need - p.into} XP to level ${p.level + 1}</p></div>
    <div class="card tint-coral"><div class="kpi"><span class="label">Streak</span><b>🔥 ${p.streak} day${p.streak === 1 ? '' : 's'}</b><span class="small">${p.played_today ? 'You played today. Lovely!' : 'Play today to keep it going!'}</span></div></div>
    <a class="card tint-plum" href="#/p/badges" style="text-decoration:none"><div class="kpi"><span class="label">Badges</span><b>🏅 ${p.badges.length} / ${d.allBadges.length}</b><span class="small">${p.badges.slice(-5).map((b) => d.allBadges.find((x) => x.id === b)?.icon).join(' ')}</span></div></a>
  </section>

  <section class="tiles">
    <a class="tile challenge" href="#/p/play/${d.challenge}"><span class="t-emoji">${challenge.emoji}</span><div><div class="t-title">${challenge.name}</div><div class="t-sub">Double the fun today!</div></div></a>
    <a class="tile" href="#/p/games" style="background:var(--sky-2)"><span class="t-emoji">🎮</span><div><div class="t-title">All games</div><div class="t-sub">6 games + quizzes</div></div></a>
    <a class="tile" href="#/p/memories" style="background:var(--leaf-2)"><span class="t-emoji">📸</span><div><div class="t-title">Memory Book</div><div class="t-sub">${d.memoriesCount} loved ones</div></div></a>
    <a class="tile" href="#/p/calm" style="background:var(--teal-2)"><span class="t-emoji">🌿</span><div><div class="t-title">Calm corner</div><div class="t-sub">Breathe slowly</div></div></a>
  </section>

  <section class="grid g2" style="margin-top:22px">
    <div class="card">
      <h3>How are you feeling today?</h3>
      <div class="moods">${MOODS.map(([k, e, l]) => `<button data-m="${k}" class="${d.mood === k ? 'on' : ''}" title="${l}" aria-label="${l}">${e}</button>`).join('')}</div>
      <p class="muted small" id="moodMsg" style="margin-top:10px">${d.mood ? 'Thank you for telling us 💛' : 'Tap a face. Your family will see it.'}</p>
    </div>
    <div class="card">
      <div class="row between"><h3>📅 Coming up</h3><a href="#/p/today" class="small"><b>See my day →</b></a></div>
      <div class="stack">${nextRem.length ? nextRem.map(remRow).join('') : '<p class="muted">All done for today! 🎉</p>'}</div>
    </div>
  </section>`;

  requestAnimationFrame(() => setTimeout(() => $$('[data-w]', page).forEach((el) => (el.style.width = el.dataset.w)), 100));
  const clk = setInterval(() => { const c = $('#clk'); if (c) c.textContent = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); }, 15000);
  $('#sayDay').onclick = () => speak(`Today is ${dateStr}. The time is ${new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.`);
  $$('.moods button', page).forEach((b) => b.addEventListener('click', async () => {
    sfx.pop(); $$('.moods button', page).forEach((x) => x.classList.toggle('on', x === b));
    await api('/mood', { method: 'POST', body: { mood: b.dataset.m } });
    const msg = { happy: 'Wonderful! Your smile makes everyone happy.', calm: 'Lovely. A calm day is a good day.', tired: 'Maybe have some rest and a cup of tea.', sad: 'I am sorry. Your family will call you soon. 💛', worried: 'It is okay. Try the calm corner to breathe slowly.' }[b.dataset.m];
    $('#moodMsg').textContent = msg; speak(msg);
  }));
  wireDone(page);
  if (d.cheers.length) setTimeout(() => cheerPopup(d.cheers.at(-1)), 900);
  return () => clearInterval(clk);
}

function remRow(r) {
  const label = { done: '✅ Done', due: '⏰ Now', missed: '⚠️ Missed', upcoming: fmtTime(r.time) }[r.status];
  return `<div class="reminder ${r.status}"><span class="r-emoji">${r.emoji || '⏰'}</span>
    <div style="flex:1"><div class="r-title">${esc(r.title)}</div><div class="r-time">${fmtTime(r.time)} ${r.note ? '· ' + esc(r.note) : ''}</div></div>
    ${r.status === 'done' ? `<span class="pill ok">${label}</span>` : `<button class="btn btn-leaf btn-sm" data-done="${r.id}">✓ Done</button>`}</div>`;
}
function wireDone(page) {
  $$('[data-done]', page).forEach((b) => b.addEventListener('click', async () => {
    await api(`/reminders/${b.dataset.done}/done`, { method: 'POST' });
    sfx.good(); confetti({ emojis: ['✅'], count: 30 }); speak('Well done!');
    const row = b.closest('.reminder'); row.className = 'reminder done'; b.outerHTML = '<span class="pill ok">✅ Done</span>';
  }));
}

// ---------------- games list ----------------
async function games(page, { user }) {
  const { builtin, custom } = await api('/games');
  const lv = user.levels || {};
  const tile = (id, m) => `<a class="tile" href="#/p/play/${id}" style="background:${m.color}"><span class="t-emoji">${m.emoji}</span>
    <div><div class="t-title">${esc(m.name)}</div><div class="t-sub">${esc(m.sub)}</div></div>
    <div class="t-level" title="Level ${lv[id] || 1}">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= (lv[id] || 1) ? 'on' : ''}"></i>`).join('')}</div></a>`;
  page.innerHTML = `<div class="page-head"><h1>Let's play! 🎮</h1><p class="muted">Games get a little harder when you do well, and easier when they feel tricky.</p></div>
    <section class="tiles">${builtin.map((id) => tile(id, META[id])).join('')}</section>
    ${custom.length ? `<h2 style="margin-top:34px">✨ Quizzes made for you</h2><section class="tiles">${custom.map((g) => tile(g.id, metaFor(g.id, custom))).join('')}</section>` : ''}`;
  $$('.tile', page).forEach((t) => t.addEventListener('mouseenter', () => sfx.pop()));
}

async function playView(page, { parts, user }) {
  return runGame(page, { gameId: parts[2], user });
}

// ---------------- my day ----------------
async function today(page) {
  const d = homeCache && Date.now() - (homeCache._t || 0) < 1000 ? homeCache : await api('/patient/home');
  const rem = d.reminders;
  const done = rem.filter((r) => r.status === 'done').length;
  page.innerHTML = `<div class="page-head"><div><h1>My day 📅</h1><p class="muted" style="font-size:1.2rem">${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
    <span class="pill ok" style="font-size:1.1rem">✅ ${done} of ${rem.length} done</span></div>
    <div class="card"><div class="stack">${rem.length ? rem.map(remRow).join('') : '<p>No reminders today. Enjoy your day! 🌞</p>'}</div></div>
    <div class="card tint-sky" style="margin-top:20px"><div class="row"><span style="font-size:2.4rem">🔊</span><div style="flex:1">Tap to hear your day read aloud.</div><button class="btn btn-primary" id="readDay">Read my day</button></div></div>`;
  wireDone(page);
  $('#readDay').onclick = () => speak(rem.length ? 'Here is your day. ' + rem.map((r) => `At ${fmtTime(r.time)}, ${r.title}${r.status === 'done' ? ', already done' : ''}.`).join(' ') : 'You have no reminders today.');
}

// ---------------- memory book ----------------
async function memories(page, { user }) {
  const { memories: list } = await api(`/patients/${user.id}/memories`);
  page.innerHTML = `<div class="page-head"><div><h1>My Memory Book 📸</h1><p class="muted" style="font-size:1.15rem">Tap a photo to turn it over.</p></div>
    <a class="btn btn-primary" href="#/p/play/faces">💞 Play "Who is this?"</a></div>
    ${list.length ? `<div class="book">${list.map((m) => `<div class="mem" tabindex="0" role="button" aria-label="${esc(m.person_name)}">
      <div class="mem-inner"><div class="mem-face"><img src="${m.image}" alt="${esc(m.person_name)}"><div class="who">${esc(m.person_name)}</div></div>
      <div class="mem-face mem-back"><div class="rel">${esc(m.person_name)} is your ${esc(m.relationship.toLowerCase())}</div><p>${esc(m.note || '')}</p><span class="btn btn-sm">🔊 Hear again</span></div></div></div>`).join('')}</div>`
    : '<div class="card center"><div style="font-size:4rem">📷</div><p>No photos yet. Ask your family to add some!</p></div>'}`;
  $$('.mem', page).forEach((el, i) => {
    const m = list[i];
    const flip = () => { el.classList.toggle('flipped'); sfx.flip(); if (el.classList.contains('flipped')) speak(`This is ${m.person_name}, your ${m.relationship}. ${m.note || ''}`); };
    el.addEventListener('click', flip);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); flip(); } });
  });
}

// ---------------- badges ----------------
async function badges(page) {
  const d = await api('/patient/home');
  const have = new Set(d.progress.badges);
  page.innerHTML = `<div class="page-head"><h1>My badges 🏅</h1><span class="pill warn" style="font-size:1.1rem">${have.size} of ${d.allBadges.length} collected</span></div>
    <div class="badge-grid">${d.allBadges.map((b) => `<div class="badge ${have.has(b.id) ? '' : 'locked'}"><span class="b-icon">${b.icon}</span><b>${esc(b.name)}</b><span class="small muted">${esc(b.desc)}</span>${have.has(b.id) ? '' : '<div class="small" style="margin-top:6px">🔒</div>'}</div>`).join('')}</div>
    <div class="card tint-sun" style="margin-top:24px"><div class="row"><span style="font-size:2.4rem">⭐</span><div><b>Level ${d.progress.level}</b> · ${d.progress.xp} XP total · ${d.progress.games_played} games played</div></div></div>`;
  $$('.badge:not(.locked)', page).forEach((b) => b.addEventListener('click', () => { sfx.chime(); confetti({ emojis: [b.querySelector('.b-icon').textContent], count: 30 }); }));
}

// ---------------- calm corner ----------------
async function calm(page) {
  page.innerHTML = `<div class="calm-wrap"><div>
    <h1>Calm corner 🌿</h1><p class="muted" style="font-size:1.2rem">Follow the circle. Breathe in as it grows, out as it shrinks.</p>
    <div class="breath" id="br" style="margin:40px auto">Breathe in</div>
    <div class="row" style="justify-content:center"><button class="btn btn-xl btn-primary" id="startCalm">▶ Start with sound</button><a class="btn btn-xl" href="#/p">I feel better</a></div>
  </div></div>`;
  let iv = null, running = false;
  const label = $('#br');
  const cycle = () => {
    label.textContent = 'Breathe in'; if (running) { speak('Breathe in', { rate: 0.7 }); sfx.pad(2); }
    setTimeout(() => { if (label.isConnected) label.textContent = 'Hold'; }, 4000);
    setTimeout(() => { if (!label.isConnected) return; label.textContent = 'Breathe out'; if (running) { speak('Breathe out', { rate: 0.7 }); sfx.pad(0); } }, 5000);
  };
  label.style.animationPlayState = 'running';
  cycle(); iv = setInterval(cycle, 10000);
  $('#startCalm').onclick = () => { running = !running; $('#startCalm').textContent = running ? '⏸ Quiet mode' : '▶ Start with sound'; };
  return () => clearInterval(iv);
}

export { sleep };
