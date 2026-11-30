// App shell: hash router, top bar, session handling.
import { api, session, connectLive, disconnectLive } from './api.js';
import { $, esc, applyPrefs, getPref, setPref, toast, sfx } from './ui.js';
import * as landing from './views/landing.js';
import * as auth from './views/auth.js';
import * as patient from './views/patient.js';
import * as caregiver from './views/caregiver.js';
import * as doctor from './views/doctor.js';
import * as admin from './views/admin.js';

applyPrefs();
const app = $('#app');

import { HOME, homeFor } from './home.js';
const NAV = {
  patient: [['#/p', '🏡 Home'], ['#/p/games', '🎮 Games'], ['#/p/today', '📅 My Day'], ['#/p/memories', '📸 Memory Book'], ['#/p/badges', '🏅 Badges'], ['#/p/calm', '🌿 Calm']],
  caregiver: [['#/c', '📊 Dashboard']],
  doctor: [['#/d', '🩺 Patients']],
  admin: [['#/a', '🛠️ Admin']],
};

function logout() {
  api('/auth/logout', { method: 'POST' }).catch(() => {}); // revoke the token on the server too
  session.clear(); disconnectLive(); location.hash = '#/';
  toast('You are logged out. See you soon! 👋');
}

function topbar(user) {
  const nav = user ? NAV[user.role] : [];
  const h = location.hash || '#/';
  return `<header class="topbar">
    <a class="brand" href="${user ? homeFor(user.role) : '#/'}"><span class="brand-mark">🧠</span>CogniCare</a>
    <nav>${nav.map(([href, label]) => `<a href="${href}" class="${(h === href || (href !== HOME[user.role] && h.startsWith(href))) ? 'active' : ''}">${label}</a>`).join('')}</nav>
    <span class="spacer"></span>
    ${user ? `<span class="live-dot" title="Live connection">LIVE</span>` : ''}
    <button class="btn btn-ghost icon-btn" id="snd" title="Sound on/off" aria-label="Toggle sound">${getPref('sound') ? '🔊' : '🔇'}</button>
    <button class="btn btn-ghost icon-btn" id="bigtxt" title="Bigger text" aria-label="Toggle bigger text">🔠</button>
    ${user ? `<img class="avatar sm" src="${user.avatar || ''}" alt=""><span class="small topbar-name">${esc(user.name.split(' ')[0])}</span>
      <button class="btn btn-sm" id="logout">Log out</button>`
    : `<a class="btn btn-sm" href="#/login">Log in</a><a class="btn btn-sm btn-primary" href="#/register">Join free</a>`}
  </header>`;
}

function wireTopbar() {
  $('#snd')?.addEventListener('click', (e) => { setPref('sound', !getPref('sound')); e.currentTarget.textContent = getPref('sound') ? '🔊' : '🔇'; sfx.tap(); });
  $('#bigtxt')?.addEventListener('click', () => { setPref('big', !getPref('big')); toast(getPref('big') ? 'Bigger text is on' : 'Normal text size', { icon: '🔠' }); });
  $('#logout')?.addEventListener('click', logout);
}

let cleanup = null;
async function render() {
  const hash = location.hash || '#/';
  const s = session.get();
  const user = s?.user || null;
  const parts = hash.split('?')[0].replace(/^#\/?/, '').split('/').filter(Boolean);
  const section = parts[0] || '';

  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null;

  // Guards
  const area = { p: 'patient', c: 'caregiver', d: 'doctor', a: 'admin' }[section];
  if (area && (!user || user.role !== area)) { location.hash = user ? homeFor(user.role) : '#/login'; return; }
  if ((section === 'login' || section === 'register') && user) { location.hash = homeFor(user.role); return; }

  app.innerHTML = topbar(user) + `<main class="page" id="page"></main>`;
  wireTopbar();
  const page = $('#page');
  if (user) connectLive();

  const views = { '': landing, login: auth, register: auth, p: patient, c: caregiver, d: doctor, a: admin };
  const view = views[section] || landing;
  try {
    cleanup = await view.render(page, { parts, user, hash });
  } catch (e) {
    console.error(e);
    page.innerHTML = `<div class="card tint-coral center"><h2>Oops 😅</h2><p>${esc(e.message || 'Something went wrong.')}</p><a class="btn" href="#/">Go home</a></div>`;
  }
  page.focus?.();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

addEventListener('hashchange', render);
render();
