import { sfx } from '../ui.js';

export function render(page) {
  page.innerHTML = `
  <section class="hero">
    <div>
      <span class="pill info">UCS503 · Group 2 · Release 2.0</span>
      <h1 style="margin-top:14px">Play a little.<br><span class="hl">Remember</span> a lot.</h1>
      <p class="lead">CogniCare keeps grandparents living with dementia mentally active with joyful brain games, gentle reminders and a family memory book — while caregivers and doctors see how they're really doing.</p>
      <div class="row" style="margin-top:22px">
        <a class="btn btn-xl btn-primary" href="#/login" id="cta">▶ Start playing</a>
        <a class="btn btn-xl" href="#/register">I'm a caregiver</a>
      </div>
      <p class="muted small" style="margin-top:14px">Try it now: patient PIN <b>4821</b> · caregiver <b>anita@mail.com</b> / <b>Pass@1234</b></p>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="blob float" style="inset:12% 14% 14% 12%;border-radius:42% 58% 52% 48%/48% 42% 58% 52%;background:var(--sun);font-size:9rem">🧠</div>
      <div class="blob float d2" style="top:2%;left:4%;width:96px;height:96px;border-radius:26px;background:var(--plum);transform:rotate(-8deg)">🃏</div>
      <div class="blob float d3" style="top:6%;right:2%;width:84px;height:84px;border-radius:50%;background:var(--sky)">💊</div>
      <div class="blob float" style="bottom:4%;left:0;width:104px;height:104px;border-radius:30px;background:var(--leaf)">🌻</div>
      <div class="blob float d2" style="bottom:8%;right:6%;width:92px;height:92px;border-radius:50%;background:var(--coral)">📸</div>
      <div class="blob float d3" style="top:44%;right:-2%;width:70px;height:70px;border-radius:20px;background:#fff;font-size:2rem">🔥</div>
    </div>
  </section>

  <div class="marquee"><span>🃏 Memory Match · 🔤 Word Recall · 🍎 Picture Names · 🎵 Simon Says Colours · 📅 Today Quiz · 💞 Family Faces · 🌿 Calm Breathing · 🏅 Badges · 🔥 Streaks · 🚨 One-tap SOS · 🃏 Memory Match · 🔤 Word Recall · 🍎 Picture Names · 🎵 Simon Says Colours · 📅 Today Quiz · 💞 Family Faces · 🌿 Calm Breathing · 🏅 Badges · 🔥 Streaks · 🚨 One-tap SOS ·&nbsp;</span></div>

  <section class="grid g3" style="margin-top:10px">
    <div class="card tint-sun feature"><span class="emoji">🎮</span><h3>Games that adapt</h3><p>Score 80+ and the next round gets a little harder; under 40 and it gets easier. Everyone stays in their happy zone.</p></div>
    <div class="card tint-leaf feature"><span class="emoji">🌻</span><h3>A garden that grows</h3><p>Every game plants a flower. Streaks, XP and badges make coming back each day something to look forward to.</p></div>
    <div class="card tint-sky feature"><span class="emoji">🔔</span><h3>Gentle reminders</h3><p>Medicines and meals pop up with a picture and a friendly voice. Missed ones alert the caregiver automatically.</p></div>
    <div class="card tint-plum feature"><span class="emoji">💞</span><h3>Family memory book</h3><p>Flip photo cards of loved ones, hear their names read aloud, then play "Who is this?" with real family faces.</p></div>
    <div class="card tint-coral feature"><span class="emoji">📉</span><h3>Early decline alerts</h3><p>The 7-day average is compared with the person's own baseline. A drop of more than 20% raises a clear, explained alert.</p></div>
    <div class="card tint-teal feature"><span class="emoji">⚡</span><h3>Everything is live</h3><p>SOS, mood check-ins, finished games and cheer messages reach the family dashboard instantly — no refresh needed.</p></div>
  </section>

  <h2 style="margin:44px 0 16px">Who is it for?</h2>
  <section class="grid g4 role-cards">
    <a class="card" href="#/login?as=patient"><div style="font-size:2.6rem">👵</div><h3>Patients</h3><p class="muted">Big buttons, a 4-digit PIN, voice guidance.</p></a>
    <a class="card" href="#/login?as=caregiver"><div style="font-size:2.6rem">🧑‍🍼</div><h3>Caregivers</h3><p class="muted">Live dashboard, reminders, photos, cheers.</p></a>
    <a class="card" href="#/login?as=doctor"><div style="font-size:2.6rem">🩺</div><h3>Doctors</h3><p class="muted">Trends, decline flags, notes, printable reports.</p></a>
    <a class="card" href="#/login?as=admin"><div style="font-size:2.6rem">🛠️</div><h3>Admins</h3><p class="muted">Users, usage stats, custom quiz builder.</p></a>
  </section>
  <p class="center muted small" style="margin-top:50px">CogniCare is a support tool, not a medical diagnosis. Made with ❤️ by Kavya, Ipshita, Sneha &amp; Khushi · TIET Patiala</p>`;
  page.querySelectorAll('.btn, .card').forEach((b) => b.addEventListener('mouseenter', () => sfx.tap(), { once: true }));
}
