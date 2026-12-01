# 🧠 CogniCare 2.0 - website

**AI-Based Cognitive Gaming and Memory Assistance Platform for Elderly Dementia Patients**
UCS503 Software Engineering — Group 2 · Kavya Singal (1024030470) · Ipshita Singla (1024030473) · Sneha (1024030476) · Khushi Gupta (1024030484)

A full-stack website: a **Node.js backend** (REST API, live events, reminder scheduler) and a **playful frontend** for patients, caregivers, doctors and admins.
It has **zero dependencies**, so there is nothing to `npm install`.

---

## ▶ Run it (2 commands)

You only need [Node.js 18+](https://nodejs.org).

```bash
cd cognicare
npm start
```

Open **http://localhost:3000**. The terminal also prints a link for your **phone on the same Wi-Fi**, so you can demo the patient on a phone and the caregiver on a laptop.

| Role | Login |
|---|---|
| 👵 Patient (Ram) | PIN **4821** |
| 👵 Patient (Kamla) | PIN **1357** |
| 🧑‍🍼 Caregiver | anita@mail.com / Pass@1234 |
| 🩺 Doctor | doctor@mail.com / Pass@1234 |
| 🛠️ Admin | admin@cognicare.app / Admin@123 |

`npm test` runs 18 automated tests. `npm run reset` (or the admin's **Reset demo data** button) restores the demo data.

---

## 🎬 The 2-minute demo script for your evaluation

1. Open **two windows** side by side: the caregiver (Anita) on the left and the patient (PIN 4821) on the right.
2. **Patient:** tap a mood face → it appears instantly in Anita's **Live activity** feed.
3. **Patient:** play **Simon Colours** or **Family Faces** → confetti, XP, level up or down, a flower grows in the garden. Anita gets a live toast.
4. **Caregiver → Send a cheer:** "Proud of you, Papa! 🌻" → it pops up on the patient's screen with confetti and is read aloud.
5. **Caregiver → Reminders → 🔔 Ring now** → the medicine reminder pops up on the patient's screen with a chime and voice. The patient taps **I did it**.
6. **Patient:** hold **SOS** for 2 seconds → 5-second cancel countdown → the caregiver's screen turns red with a siren and a map link → Anita taps **I'm on my way** → the patient sees "Anita is on the way 💚".
7. **Doctor:** Ram is flagged for a **possible decline** (7-day average is more than 20% below his baseline) → add a clinical note → **Printable report** → Save as PDF.
8. **Admin → Game library:** publish a new quiz ("Cricket memories"). It immediately appears in the patient's game list.

---

## ✨ What's in it

**Patient (large text, voice guidance, PIN login)**
- 🌻 **Garden home:** every game plants a flower (🌻 85+, 🌷 65+, 🌱 40+), the sun shows the 🔥 streak, plus XP levels and 10 badges
- 🎮 **6 adaptive games:** Memory Match (3D flip cards with a preview), Word Recall (spoken), Picture Names, **Simon Colours** (musical pads), Today Quiz (orientation), **Family Faces** (uses the real memory-book photos), plus admin-made quizzes
- ⭐ Daily challenge, mood check-in, "What day is it?" read aloud
- 📸 Memory book with flip cards that are read aloud
- 📅 My Day with reminders, 🌿 Calm corner breathing exercise, 🚨 SOS (2 s hold, 5 s cancel, geolocation)

**Caregiver:** live dashboard (decline banner, 7-day average vs baseline ring, 14-day trend with alert zone, scores by game, alerts, moods, live activity feed), reminders CRUD with **Ring now**, photo upload (resized in the browser), **Send a cheer**, baseline and stage settings, linking a doctor, printable report

**Doctor:** patient list sorted by risk, detailed trends, clinical notes, printable/PDF report

**Admin:** usage stats and charts, custom quiz builder, user management, demo reset

---

## 🧠 The "AI" rules (as in the SRS)

| Rule | Where | Logic |
|---|---|---|
| FR-4 Adaptive difficulty | `server/logic/rules.js → nextLevel` | score ≥ 80 → level up, < 40 → level down, otherwise same (levels 1–5) |
| FR-9/10 Decline detection | `analyse` | 7-day average vs the patient's **own** baseline; flag when the drop is **> 20%** and there are ≥ 7 days of data; plain-language summary |
| FR-6 Reminder escalation | `reminderTick` + scheduler every 30 s | ring → repeat every 10 min (max 3) → not confirmed in 30 min = missed + caregiver alert |
| FR-11 SOS | `sosReducer` + `/api/sos` | idle → holding (2 s) → countdown (5 s, cancellable) → sending → sent/failed |
| Gamification (new) | `xpFor`, `levelFromXp`, `streak`, `earnedBadges` | XP from score and level, streak of consecutive days, 10 badges |

---

## 🏗️ Architecture

```
Browser (vanilla JS SPA, ES modules)  ──REST (JSON)──▶  Node.js http server  ──▶  data/db.json
        ▲                                                │  (auth, roles, rules,
        └──────── Server-Sent Events (live) ◀────────────┘   scheduler every 30 s)
```

| Folder | Contents |
|---|---|
| `server/index.js` | Entry point; starts the server and the reminder scheduler |
| `server/app.js` | All API routes, role checks, live event hub (SSE) |
| `server/auth.js` | scrypt password/PIN hashing, HMAC-signed tokens, login lock |
| `server/db.js` | JSON-file database with atomic writes (tables D1–D6 + extras) |
| `server/logic/` | Pure, unit-tested rules and validation |
| `server/seed.js`, `avatar.js` | Demo data and generated cartoon family portraits |
| `public/js/views/` | Landing, login/register, patient, caregiver, doctor, admin |
| `public/js/games/` | Game content, engines and the intro → play → result runner |
| `public/js/ui.js` | Synth sound effects (Web Audio), voice (Web Speech), confetti, toasts |
| `public/js/charts.js` | Hand-made animated SVG charts |
| `tests/` | 9 rule tests + 9 API integration tests (`node:test`) |

### API summary
`POST /api/auth/login` · `POST /api/auth/register` · `GET /api/patient/home` · `GET /api/games` · `POST /api/games/:id/result` · `POST /api/reminders/:id/done` · `POST /api/mood` · `POST /api/sos` · `GET /api/patients` · `GET /api/patients/:id/overview` · `PUT /api/patients/:id` · `POST|DELETE /api/patients/:id/reminders[/:rid]` · `POST /api/patients/:id/reminders/:rid/ring` · `POST|DELETE /api/patients/:id/memories[/:mid]` · `POST /api/patients/:id/cheer` · `POST /api/patients/:id/notes` · `POST /api/patients/:id/link` · `POST /api/alerts/:id/ack` · `GET /api/admin/stats|users` · `POST|DELETE /api/admin/games` · `POST /api/admin/reset` · `GET /api/events` (live stream)

---

## 🌍 Put it online (free)

Any Node host works, because the whole website starts with one `npm start` command and has no build step:
- **Render.com:** New → Web Service → connect your GitHub repo → Build command *(leave empty)*, Start command `npm start`. Add a disk mounted at `/opt/render/project/src/data` if you want data to survive redeploys.
- **Railway / Fly.io / Glitch:** same idea, start command `npm start`; the port comes from `PORT` automatically.
- Environment variables:
  - `COGNICARE_SECRET`: **set this on any host.** It is a long random string that signs logins and PIN lookups. Make one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Without it, the key is kept in `data/.secret`. If the key changes, everyone is logged out once; patients' PINs keep working.
  - `TRUST_PROXY`: tells the server where the visitor's real address is, so the 3-wrong-tries lock applies to each visitor (not to the host's proxy, and not to a new address on every request).
    - **Railway: `x-real-ip`** (Railway's edge sets this header to the visitor's address on every request).
    - Render / Fly.io: `1` (the number of proxies in front of the app).
    - Leave it unset when people connect to the app directly (e.g. `npm start` on your own computer).
  - `PORT`, `DATA_DIR`: optional.
- Run **one** copy of the server only. The data file, login lock and live updates all live in that one process.

> Voice, sound and geolocation need a secure page: use `localhost` or `https://` (all the hosts above give you https).

## ⚠️ Notes and limitations
- Decline detection is a transparent rule, not a trained model; it is a support tool, **not a diagnosis**.
- The JSON-file database is right for a demo or a pilot. For production, swap `server/db.js` for PostgreSQL or Supabase (same table names as the report).
- Reminders ring while the patient has the CogniCare website open in their browser; push notifications when the website is closed (OneSignal) are listed under future scope.
- Fonts load from Google Fonts. Offline, the website falls back to system fonts.
