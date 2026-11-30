// Play engines. Each returns a Promise that resolves to { score, detail }.
import { $, $$, esc, sleep, sfx, speak, shuffle } from '../ui.js';
import { memoryDeck, wordRound } from './content.js';

const PRAISE = ['Well done!', 'Wonderful!', 'Brilliant!', 'Yes, that is right!', 'Super!', 'Shabash!'];
const praise = () => PRAISE[Math.floor(Math.random() * PRAISE.length)];

// ---------- generic multiple-choice (pictures, orientation, faces, custom quizzes) ----------
export function playQuiz(stage, questions) {
  return new Promise((resolve) => {
    let i = 0, correct = 0;
    const marks = [];
    const next = () => {
      if (i >= questions.length) return resolve({ score: Math.round((correct / questions.length) * 100), detail: { correct, total: questions.length } });
      const q = questions[i];
      stage.innerHTML = `
        <div class="progress-dots">${questions.map((_, k) => `<i class="${marks[k] || (k === i ? 'cur' : '')}"></i>`).join('')}</div>
        ${q.visual || ''}
        <div class="prompt">${esc(q.prompt)}</div>
        <div class="options">${q.options.map((o) => `<button class="opt" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>
        <p class="center" id="after" style="min-height:2em;font-weight:800;margin-top:16px"></p>`;
      if (q.say) speak(q.say);
      $$('.opt', stage).forEach((b) => b.addEventListener('click', async () => {
        $$('.opt', stage).forEach((x) => (x.disabled = true));
        const ok = b.dataset.o === q.answer;
        if (ok) { correct++; marks[i] = 'ok'; b.classList.add('right'); sfx.good(); $('#after', stage).textContent = '✅ ' + praise() + (q.after ? ' ' + q.after : ''); speak(praise() + (q.after ? ' ' + q.after : '')); }
        else {
          marks[i] = 'no'; b.classList.add('wrong'); sfx.bad();
          $$('.opt', stage).find((x) => x.dataset.o === q.answer)?.classList.add('right');
          const msg = q.after ? `That is ${q.after}.` : `It is ${q.answer}. Good try!`;
          $('#after', stage).textContent = '💛 ' + msg; speak(msg);
        }
        await sleep(ok ? 1300 : 2200);
        i++; next();
      }));
    };
    next();
  });
}

// ---------- memory match ----------
export function playMemory(stage, level) {
  return new Promise((resolve) => {
    const deck = memoryDeck(level);
    const pairs = deck.length / 2;
    const cols = deck.length === 10 ? 5 : 4;
    let moves = 0, found = 0, open = [], lock = true;
    stage.innerHTML = `
      <div class="prompt" id="mmPrompt">👀 Look carefully… remember where they are!</div>
      <div class="row" style="justify-content:center;margin-bottom:16px"><span class="pill info">Pairs found: <b id="found">0</b> / ${pairs}</span><span class="pill">Tries: <b id="moves">0</b></span></div>
      <div class="cards" style="--cols:${cols}">${deck.map((c, i) => `<button class="mcard up" data-i="${i}" aria-label="Card ${i + 1}"><div class="mcard-in"><div class="mcard-f">?</div><div class="mcard-b">${c.e}</div></div></button>`).join('')}</div>`;
    speak('Look carefully and remember where the pictures are.');
    const cards = $$('.mcard', stage);
    setTimeout(() => {
      cards.forEach((c) => c.classList.remove('up'));
      $('#mmPrompt', stage).textContent = 'Find the matching pairs 🃏';
      lock = false;
    }, level >= 4 ? 2000 : 3200);
    cards.forEach((el) => el.addEventListener('click', () => {
      const i = +el.dataset.i;
      if (lock || el.classList.contains('up') || el.classList.contains('matched')) return;
      sfx.flip(); el.classList.add('up'); open.push(i);
      if (open.length < 2) return;
      moves++; $('#moves', stage).textContent = moves; lock = true;
      const [a, b] = open;
      if (deck[a].p === deck[b].p) {
        setTimeout(() => {
          cards[a].classList.add('matched'); cards[b].classList.add('matched'); sfx.good();
          found++; $('#found', stage).textContent = found; open = []; lock = false;
          if (found === pairs) { speak('You found them all!'); setTimeout(() => resolve({ score: Math.min(100, Math.round((pairs / moves) * 100 * 1.25)), detail: { pairs, moves } }), 700); }
        }, 350);
      } else {
        setTimeout(() => { cards[a].classList.remove('up'); cards[b].classList.remove('up'); open = []; lock = false; }, 950);
      }
    }));
  });
}

// ---------- word recall ----------
export function playWords(stage, level) {
  return new Promise(async (resolve) => {
    const { shown, options } = wordRound(level);
    stage.innerHTML = `<div class="prompt">Remember these ${shown.length} words 🧠</div><div class="show-word" id="w"></div><div class="timerbar"><i id="tb"></i></div>`;
    speak(`Please remember these ${shown.length} words.`);
    await sleep(1800);
    for (let k = 0; k < shown.length; k++) {
      const w = $('#w', stage); if (!w) return;
      w.textContent = shown[k]; w.style.animation = 'none'; void w.offsetWidth; w.style.animation = '';
      $('#tb', stage).style.width = `${((k + 1) / shown.length) * 100}%`;
      sfx.pop(); speak(shown[k]);
      await sleep(level >= 4 ? 1700 : 2300);
    }
    const picked = new Set();
    stage.innerHTML = `<div class="prompt">Which words did you see? Tap them 👇</div>
      <div class="options">${options.map((o) => `<button class="opt" data-o="${o}">${o}</button>`).join('')}</div>
      <div class="center" style="margin-top:24px"><button class="btn btn-xl btn-primary" id="doneW">I'm done ✓</button></div>`;
    speak('Which words did you see? Tap them, then press I am done.');
    $$('.opt', stage).forEach((b) => b.addEventListener('click', () => {
      sfx.tap(); const o = b.dataset.o;
      if (picked.has(o)) { picked.delete(o); b.classList.remove('picked'); } else { picked.add(o); b.classList.add('picked'); }
    }));
    $('#doneW', stage).addEventListener('click', async () => {
      let good = 0, bad = 0;
      $$('.opt', stage).forEach((b) => {
        b.disabled = true; const o = b.dataset.o; const was = shown.includes(o);
        b.classList.remove('picked');
        if (was) { b.classList.add('right'); if (picked.has(o)) good++; else b.style.opacity = '.55'; }
        else if (picked.has(o)) { b.classList.add('wrong'); bad++; }
      });
      $('#doneW', stage).remove();
      good === shown.length && !bad ? sfx.win() : sfx.good();
      speak(`You remembered ${good} of ${shown.length} words.`);
      await sleep(2600);
      resolve({ score: Math.max(0, Math.round(((good - bad) / shown.length) * 100)), detail: { shown: shown.length, good, bad } });
    });
  });
}

// ---------- Simon-style colour sequence ----------
const PADS = [
  { c: '#ff5f57', s: '♥', n: 'red' }, { c: '#3fa9f5', s: '●', n: 'blue' }, { c: '#46b35b', s: '▲', n: 'green' },
  { c: '#ffc83d', s: '★', n: 'yellow' }, { c: '#7b5cff', s: '◆', n: 'purple' }, { c: '#ff9f43', s: '✿', n: 'orange' },
];
export function playSequence(stage, level) {
  return new Promise(async (resolve) => {
    const nPads = level >= 4 ? 6 : 4;
    const len = Math.min(2 + level, 7);
    const seq = Array.from({ length: len }, () => Math.floor(Math.random() * nPads));
    const speed = level >= 4 ? 560 : 760;
    let hintUsed = false;
    stage.innerHTML = `<div class="prompt" id="sp">Watch and listen 👀🎵</div>
      <div class="pads" style="--cols:${nPads === 6 ? 3 : 2}">${PADS.slice(0, nPads).map((p, i) => `<button class="pad" data-i="${i}" style="background:${p.c};color:${p.c}" aria-label="${p.n}" disabled><span style="color:#fff;text-shadow:0 2px 0 rgba(0,0,0,.25)">${p.s}</span></button>`).join('')}</div>
      <div class="center" style="margin-top:20px"><button class="btn btn-sm hidden" id="again">🔁 Show me again</button></div>`;
    const pads = $$('.pad', stage);
    const flash = async (i, ms = speed) => { pads[i].classList.add('lit'); sfx.pad(i); await sleep(ms * 0.65); pads[i].classList.remove('lit'); await sleep(ms * 0.35); };
    const playback = async () => {
      pads.forEach((p) => (p.disabled = true)); $('#sp', stage).textContent = 'Watch and listen 👀🎵';
      await sleep(700);
      for (const i of seq) { if (!stage.isConnected) return; await flash(i); }
      $('#sp', stage).textContent = `Now you! Tap the ${len} colours in the same order`;
      speak('Now your turn.');
      pads.forEach((p) => (p.disabled = false));
      if (!hintUsed) $('#again', stage).classList.remove('hidden');
    };
    let pos = 0;
    pads.forEach((p) => p.addEventListener('click', async () => {
      const i = +p.dataset.i;
      $('#again', stage).classList.add('hidden');
      p.classList.add('lit'); setTimeout(() => p.classList.remove('lit'), 220);
      if (i === seq[pos]) {
        sfx.pad(i); pos++;
        if (pos === len) {
          pads.forEach((x) => (x.disabled = true));
          $('#sp', stage).textContent = '🎉 Perfect memory!'; sfx.win(); speak('Perfect!');
          await sleep(1200);
          resolve({ score: hintUsed ? 90 : 100, detail: { length: len, correct: len, hint: hintUsed } });
        }
      } else {
        pads.forEach((x) => (x.disabled = true)); sfx.bad();
        $('#sp', stage).textContent = `Nice try! You got ${pos} of ${len} 💛`;
        speak(`Nice try. You got ${pos} out of ${len}.`);
        await sleep(600);
        for (const k of seq) { if (!stage.isConnected) return; await flash(k, 520); }
        await sleep(500);
        resolve({ score: Math.round((pos / len) * 100), detail: { length: len, correct: pos, hint: hintUsed } });
      }
    }));
    $('#again', stage).addEventListener('click', () => { hintUsed = true; pos = 0; $('#again', stage).classList.add('hidden'); playback(); });
    playback();
  });
}

export { shuffle };
