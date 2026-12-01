import { api, session } from '../api.js';
import { $, $$, esc, toast, sfx, speak, formData, showErrors, genderOptions } from '../ui.js';
import { homeFor } from '../home.js';

const DEMO = {
  caregiver: ['anita@mail.com', 'Pass@1234'],
  doctor: ['doctor@mail.com', 'Pass@1234'],
  admin: ['admin@cognicare.app', 'Admin@123'],
};

function done(res) {
  session.set(res);
  sfx.win();
  toast(`Welcome, ${esc(res.user.name.split(' ')[0])}!`, { icon: '👋', type: 'success' });
  location.hash = homeFor(res.user.role);
}

export function render(page, { parts, hash }) {
  if (parts[0] === 'register') return renderRegister(page);
  const as = new URLSearchParams(hash.split('?')[1] || '').get('as') || 'patient';
  let mode = as === 'patient' ? 'patient' : 'staff';

  page.innerHTML = `
  <div class="center" style="margin-bottom:18px"><div class="tabs" role="tablist">
    <button data-mode="patient" role="tab">👵 I'm here to play</button>
    <button data-mode="staff" role="tab">🧑‍⚕️ Family &amp; doctors</button>
  </div></div>
  <div id="authBody"></div>`;

  const body = $('#authBody');
  // One keyboard listener for the whole login page. It only drives the keypad while the
  // patient tab is showing, so typing a password on the staff tab never sends PIN tries,
  // and switching tabs back and forth never doubles keypresses.
  let pinPress = null;
  const onKey = (e) => {
    if (mode !== 'patient' || !pinPress || e.target.closest?.('input, textarea, select')) return;
    if (/^\d$/.test(e.key)) pinPress(e.key); else if (e.key === 'Backspace') pinPress('del'); else if (e.key === 'Enter') pinPress('go');
  };
  document.addEventListener('keydown', onKey);
  function draw() {
    $$('.tabs button', page).forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    pinPress = mode === 'patient' ? drawPin(body) : (drawStaff(body, as), null);
  }
  $$('.tabs button', page).forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; sfx.tap(); draw(); }));
  draw();
  return () => document.removeEventListener('keydown', onKey); // app.js calls this on navigation
}

function drawPin(body) {
  let pin = '';
  body.innerHTML = `
  <div class="auth-wrap" style="grid-template-columns:1fr;max-width:480px">
    <div class="card center">
      <h2>Hello! 👋</h2>
      <p class="muted">Type your 4-digit secret number</p>
      <div class="pin-dots" id="dots">${'<span></span>'.repeat(4)}</div>
      <div id="pinMsg" class="field-error" style="min-height:1.4em"></div>
      <div class="pinpad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-n="${n}">${n}</button>`).join('')}
        <button data-n="del" aria-label="Delete">⌫</button><button data-n="0">0</button><button data-n="go" aria-label="Enter" style="background:var(--teal);color:#fff">✓</button></div>
      <p class="small muted" style="margin-top:18px">Demo: Ram <b>4821</b> · Kamla <b>1357</b></p>
    </div>
  </div>`;
  const dots = $('#dots'), msg = $('#pinMsg');
  const paint = () => $$('span', dots).forEach((d, i) => d.classList.toggle('on', i < pin.length));
  let busy = false, timer = null;
  async function submit() {
    clearTimeout(timer);
    if (pin.length !== 4 || busy) return; // one request per PIN, even if ✓ is pressed during auto-submit
    busy = true;
    try { done(await api('/auth/login', { method: 'POST', body: { pin } })); }
    catch (e) {
      sfx.bad(); dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake');
      msg.textContent = e.message; speak(e.message); pin = ''; paint();
    } finally { busy = false; }
  }
  const press = (n) => {
    if (busy) return;
    sfx.tap();
    if (n === 'del') pin = pin.slice(0, -1);
    else if (n === 'go') return submit();
    else if (pin.length < 4) pin += n;
    msg.textContent = ''; paint();
    clearTimeout(timer);
    if (pin.length === 4) timer = setTimeout(submit, 220);
  };
  $$('.pinpad button', body).forEach((b) => b.addEventListener('click', () => press(b.dataset.n)));
  return press;
}

function drawStaff(body, as) {
  const preset = DEMO[as] || ['', ''];
  body.innerHTML = `
  <div class="auth-wrap">
    <form class="card" id="f" novalidate>
      <h2>Log in</h2>
      <div class="field"><label for="email">Email</label><input type="email" id="email" name="email" autocomplete="username" value="${preset[0]}"></div>
      <div class="field"><label for="password">Password</label><input type="password" id="password" name="password" autocomplete="current-password" value="${preset[1]}"></div>
      <div id="msg" class="field-error"></div>
      <button class="btn btn-primary btn-block" style="margin-top:8px">Log in →</button>
      <p class="small center" style="margin-top:14px">New here? <a href="#/register"><b>Create a family account</b></a></p>
    </form>
    <div class="card tint-sun demo-box">
      <h3>🎟️ One-click demo</h3>
      <p>Open the caregiver dashboard in one window and the patient (PIN 4821) in another — try SOS, a cheer message or "Ring now" and watch it arrive live.</p>
      ${Object.entries(DEMO).map(([role, [e, p]]) => `<button class="btn btn-sm" data-e="${e}" data-p="${p}">${{ caregiver: '🧑‍🍼', doctor: '🩺', admin: '🛠️' }[role]} ${role}</button>`).join('')}
      <hr style="border:0;border-top:2px dashed rgba(0,0,0,.15);margin:16px 0">
      <p class="small muted">Wrong password 3 times locks login for 60 seconds (FR-2).</p>
    </div>
  </div>`;
  const f = $('#f');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { done(await api('/auth/login', { method: 'POST', body: formData(f) })); }
    catch (err) { sfx.bad(); $('#msg').textContent = err.message; }
  });
  $$('[data-e]', body).forEach((b) => b.addEventListener('click', () => { f.email.value = b.dataset.e; f.password.value = b.dataset.p; f.requestSubmit(); }));
}

function renderRegister(page) {
  page.innerHTML = `
  <div class="auth-wrap reg">
    <form class="card" id="reg" novalidate>
      <h2>Create a family account 🌱</h2>
      <p class="muted">You (the caregiver) and your loved one, set up together.</p>
      <h3 style="margin-top:18px">About you</h3>
      <div class="grid g2" style="gap:0 16px">
        <div class="field"><label>Your name</label><input type="text" name="caregiverName" autocomplete="name"></div>
        <div class="field"><label>Phone (optional)</label><input type="text" name="phone" placeholder="+91 98xxx xxxxx"></div>
        <div class="field"><label>Email</label><input type="email" name="email" autocomplete="email"></div>
        <div class="field"><label>Password</label><input type="password" name="password" autocomplete="new-password" placeholder="8+ characters"></div>
      </div>
      <h3>About your loved one</h3>
      <div class="grid g2" style="gap:0 16px">
        <div class="field"><label>Their name</label><input type="text" name="patientName"></div>
        <div class="field"><label>Age</label><input type="number" name="patientAge" min="40" max="120"></div>
        <div class="field"><label for="patientGender">Gender</label><select id="patientGender" name="patientGender">${genderOptions('', 'Choose…')}</select></div>
        <div class="field"><label>4-digit PIN they'll use</label><input type="text" name="pin" inputmode="numeric" maxlength="4" placeholder="e.g. 2580"></div>
      </div>
      <div id="msg" class="field-error"></div>
      <button class="btn btn-primary btn-block">Create account ✨</button>
    </form>
    <div class="card tint-leaf">
      <h3>What happens next?</h3>
      <ol style="padding-left:20px;line-height:1.8">
        <li>Add family photos to the memory book</li>
        <li>Set medicine &amp; meal reminders</li>
        <li>Your loved one logs in with their PIN and starts playing</li>
        <li>Watch their garden grow on your dashboard 🌻</li>
      </ol>
      <p class="small muted">Passwords and PINs are stored as salted scrypt hashes.</p>
    </div>
  </div>`;
  const f = $('#reg');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { done(await api('/auth/register', { method: 'POST', body: formData(f) })); }
    catch (err) { sfx.bad(); showErrors(f, err.data.errors); $('#msg').textContent = err.data.errors ? '' : err.message; }
  });
}
