// Shared UI toolkit: tiny DOM helpers, toasts, modals, confetti, synth sounds, voice.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const GENDERS = [['female', 'Female'], ['male', 'Male'], ['other', 'Other'], ['unspecified', 'Prefer not to say']];
export const genderLabel = (g) => (g && g !== 'unspecified' ? Object.fromEntries(GENDERS)[g] || '' : '');
// "72 yrs · Male", or just "72 yrs" when gender is not set / not shared.
export const ageGender = (p) => [`${p.age} yrs`, genderLabel(p.gender)].filter(Boolean).join(' · ');
export const genderOptions = (current, placeholder) =>
  (placeholder ? `<option value="" ${current ? '' : 'selected'} disabled>${placeholder}</option>` : '') +
  GENDERS.map(([v, l]) => `<option value="${v}" ${v === current ? 'selected' : ''}>${l}</option>`).join('');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function html(strings, ...vals) {
  return strings.reduce((out, s, i) => out + s + (i < vals.length ? (Array.isArray(vals[i]) ? vals[i].join('') : vals[i] ?? '') : ''), '');
}

export function mount(el, markup) { el.innerHTML = markup; return el; }

// ---------- settings ----------
const prefs = JSON.parse(localStorage.getItem('cc_prefs') || '{"sound":true,"voice":true,"big":false}');
export const getPref = (k) => prefs[k];
export function setPref(k, v) { prefs[k] = v; localStorage.setItem('cc_prefs', JSON.stringify(prefs)); applyPrefs(); }
export function applyPrefs() { document.documentElement.classList.toggle('big-text', !!prefs.big); }

// ---------- toasts ----------
export function toast(msg, { type = 'info', icon = '', ms = 3800, action } = {}) {
  let root = $('#toasts');
  if (!root) { root = document.createElement('div'); root.id = 'toasts'; document.body.append(root); }
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.setAttribute('role', 'status');
  t.innerHTML = `${icon ? `<span class="toast-icon">${icon}</span>` : ''}<span>${msg}</span>`;
  if (action) {
    const b = document.createElement('button');
    b.className = 'btn btn-sm'; b.textContent = action.label;
    b.onclick = () => { action.onClick(); t.remove(); };
    t.append(b);
  }
  root.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, ms);
}

// ---------- modal ----------
export function modal(inner, { className = '', dismissable = true } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${className}" role="dialog" aria-modal="true">${inner}</div>`;
  const close = () => { wrap.classList.add('out'); setTimeout(() => wrap.remove(), 250); };
  if (dismissable) wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  document.body.append(wrap);
  return { el: wrap.firstElementChild, close };
}

// ---------- sound (Web Audio synth; no files needed) ----------
let ctx;
function ac() { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; }
export function tone(freq, dur = 0.15, { type = 'sine', vol = 0.18, delay = 0, slide } = {}) {
  if (!prefs.sound) return;
  try {
    const a = ac(), t = a.currentTime + delay;
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
  } catch { /* audio not available */ }
}
export const sfx = {
  tap: () => tone(660, 0.07, { type: 'triangle', vol: 0.1 }),
  flip: () => tone(420, 0.09, { type: 'triangle', vol: 0.12, slide: 620 }),
  good: () => { tone(660, 0.12, { type: 'triangle' }); tone(990, 0.18, { type: 'triangle', delay: 0.1 }); },
  bad: () => tone(220, 0.25, { type: 'sine', vol: 0.12, slide: 160 }),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: 'triangle', delay: i * 0.11 })),
  levelUp: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.16, { type: 'square', vol: 0.07, delay: i * 0.07 })),
  chime: () => { tone(880, 0.5, { vol: 0.15 }); tone(1320, 0.6, { vol: 0.1, delay: 0.15 }); },
  pad: (i) => tone([329.6, 392, 523.3, 659.3, 440, 587.3][i % 6], 0.35, { type: 'sine', vol: 0.2 }),
  siren: () => { for (let i = 0; i < 4; i++) tone(700, 0.35, { type: 'sawtooth', vol: 0.06, delay: i * 0.4, slide: 1100 }); },
  pop: () => tone(300 + Math.random() * 500, 0.08, { type: 'sine', vol: 0.12, slide: 900 }),
};

// ---------- voice (Web Speech API) ----------
export function speak(text, { rate = 0.9 } = {}) {
  if (!prefs.voice || !('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = rate; u.pitch = 1.05;
    const v = speechSynthesis.getVoices().find((x) => /en-IN/i.test(x.lang)) || speechSynthesis.getVoices().find((x) => /^en/i.test(x.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch { /* ignore */ }
}
export const stopSpeaking = () => { try { speechSynthesis.cancel(); } catch { /* ignore */ } };

// ---------- confetti ----------
export function confetti({ count = 140, emojis } = {}) {
  if (reducedMotion()) return;
  const c = document.createElement('canvas');
  c.className = 'confetti';
  c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio;
  document.body.append(c);
  const g = c.getContext('2d'); g.scale(devicePixelRatio, devicePixelRatio);
  const colors = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#c77dff', '#ff9f43'];
  const parts = Array.from({ length: count }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 200, y: innerHeight * 0.45,
    vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 16 - 6,
    r: Math.random() * 6 + 4, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
    col: colors[Math.floor(Math.random() * colors.length)],
    emo: emojis ? emojis[Math.floor(Math.random() * emojis.length)] : null,
  }));
  let frame = 0;
  (function draw() {
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.45; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.rot += p.vr;
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
      if (p.emo) { g.font = `${p.r * 4}px serif`; g.fillText(p.emo, 0, 0); }
      else { g.fillStyle = p.col; g.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 1.6); }
      g.restore();
    }
    if (++frame < 200) requestAnimationFrame(draw); else c.remove();
  })();
}

// ---------- misc ----------
export function countUp(el, to, { ms = 900, suffix = '' } = {}) {
  const from = 0, t0 = performance.now();
  if (reducedMotion()) { el.textContent = to + suffix; return; }
  (function step(t) {
    const k = Math.min(1, (t - t0) / ms);
    el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))) + suffix;
    if (k < 1) requestAnimationFrame(step);
  })(t0);
}

export function timeAgo(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export function fmtTime(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function resizeImage(file, max = 480) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Only image files are allowed.'));
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.85));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('Could not read that image.'));
    img.src = URL.createObjectURL(file);
  });
}

export function formData(form) { return Object.fromEntries(new FormData(form).entries()); }
// Removes only the messages it added itself (data-auto), so a form's own message box
// (e.g. the sign-up #msg, which shares the .field-error style) survives.
export function showErrors(form, errors = {}) {
  $$('.field-error[data-auto]', form).forEach((e) => e.remove());
  $$('.invalid', form).forEach((e) => e.classList.remove('invalid'));
  for (const [k, msg] of Object.entries(errors || {})) {
    const input = form.elements[k];
    if (!input) continue;
    input.classList.add('invalid');
    input.insertAdjacentHTML('afterend', `<div class="field-error" data-auto>${esc(msg)}</div>`);
  }
}
