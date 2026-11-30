// Game catalogue + the intro → play → result flow.
import { api } from '../api.js';
import { $, esc, sfx, speak, stopSpeaking, confetti, countUp, sleep } from '../ui.js';
import { ring } from '../charts.js';
import { pictureRound, orientationRound, facesRound, customRound } from './content.js';
import { playQuiz, playMemory, playWords, playSequence } from './engines.js';

export const META = {
  memory: { emoji: '🃏', name: 'Memory Match', sub: 'Find the matching pairs', how: 'First, look at all the cards. Then they turn over. Tap two cards to find pictures that match.', color: 'var(--plum-2)' },
  words: { emoji: '🔤', name: 'Word Recall', sub: 'Remember the words', how: 'Some words will appear one by one. Remember them! Then tap the words you saw.', color: 'var(--sky-2)' },
  pictures: { emoji: '🍎', name: 'Picture Names', sub: 'Name what you see', how: 'Look at the picture and tap its name.', color: 'var(--coral-2)' },
  sequence: { emoji: '🎵', name: 'Simon Colours', sub: 'Repeat the pattern', how: 'Colours light up and play a sound. Watch, then tap them in the same order.', color: 'var(--sun-2)' },
  orientation: { emoji: '📅', name: 'Today Quiz', sub: 'Day, date & time', how: 'A few easy questions about today. Take your time.', color: 'var(--leaf-2)' },
  faces: { emoji: '💞', name: 'Family Faces', sub: 'Who is this?', how: 'Photos from your memory book. Tap the name of the person you see.', color: 'var(--teal-2)' },
};

export function metaFor(id, custom = []) {
  if (META[id]) return META[id];
  const g = custom.find((x) => x.id === id);
  return g ? { emoji: g.emoji || '🧩', name: g.name, sub: g.description || 'Quiz', how: 'Read each question and tap the right answer.', color: 'var(--plum-2)', custom: g } : null;
}

export async function runGame(page, { gameId, user, onExit }) {
  const { custom } = await api('/games');
  const meta = metaFor(gameId, custom);
  if (!meta) { page.innerHTML = '<div class="card">Game not found.</div>'; return; }
  let faces = [];
  if (gameId === 'faces') faces = (await api(`/patients/${user.id}/faces`)).faces;
  let level = user.levels?.[gameId] || 1;
  let started = 0;

  page.innerHTML = `<div class="game-shell patient">
    <div class="game-top">
      <a class="btn btn-sm" href="#/p/games">← All games</a>
      <span class="pill" id="lvlPill">Level ${level} / 5</span>
    </div>
    <div class="card game-stage" id="stage" style="background:${meta.color}"></div>
  </div>`;
  const stage = $('#stage');

  function intro() {
    stage.innerHTML = `<div class="game-intro">
      <span class="big-emoji">${meta.emoji}</span>
      <h1>${esc(meta.name)}</h1>
      <p style="font-size:1.3rem;max-width:30ch;margin:0 auto 18px">${esc(meta.how)}</p>
      <div class="t-level row" style="justify-content:center;margin-bottom:22px">${[1, 2, 3, 4, 5].map((n) => `<span style="font-size:1.6rem">${n <= level ? '⭐' : '☆'}</span>`).join('')}</div>
      <div class="row" style="justify-content:center">
        <button class="btn btn-xl btn-primary" id="go">▶ Let's play!</button>
        <button class="btn btn-xl" id="hear">🔊 Hear it</button>
      </div></div>`;
    speak(`${meta.name}. ${meta.how}`);
    $('#hear').onclick = () => speak(meta.how);
    $('#go').onclick = () => { sfx.tap(); play(); };
  }

  async function play() {
    stopSpeaking();
    started = Date.now();
    if (gameId === 'faces' && faces.length < 2) {
      stage.innerHTML = `<div class="game-intro"><span class="big-emoji">📸</span><h2>Not enough photos yet</h2><p>Ask your family to add at least 2 photos to your memory book.</p><a class="btn" href="#/p">Home</a></div>`;
      return;
    }
    let result;
    if (gameId === 'memory') result = await playMemory(stage, level);
    else if (gameId === 'words') result = await playWords(stage, level);
    else if (gameId === 'sequence') result = await playSequence(stage, level);
    else {
      const qs = gameId === 'pictures' ? pictureRound(level) : gameId === 'orientation' ? orientationRound(level) : gameId === 'faces' ? facesRound(level, faces) : customRound(meta.custom, level);
      result = await playQuiz(stage, qs);
    }
    if (!stage.isConnected) return;
    stage.innerHTML = `<div class="game-intro"><span class="big-emoji">⏳</span><h2>Counting your points…</h2></div>`;
    try {
      const res = await api(`/games/${gameId}/result`, { method: 'POST', body: { score: result.score, detail: result.detail, duration_s: Math.round((Date.now() - started) / 1000) } });
      user.levels = { ...(user.levels || {}), [gameId]: res.level };
      showResult(result, res);
    } catch (e) {
      stage.innerHTML = `<div class="game-intro"><h2>Could not save 😕</h2><p>${esc(e.message)}</p><button class="btn" id="retry">Try again</button></div>`;
      $('#retry').onclick = intro;
    }
  }

  async function showResult(result, res) {
    const s = result.score;
    const stars = s >= 85 ? 3 : s >= 65 ? 2 : s >= 40 ? 1 : 0;
    const msg = s >= 85 ? 'Amazing! 🌟' : s >= 65 ? 'Great job! 😊' : s >= 40 ? 'Good effort! 👍' : 'Nice try — practice makes perfect! 💛';
    const lvlText = res.change === 'up' ? `🚀 Level up! Now level ${res.level}` : res.change === 'down' ? `🌱 Next round will be a little easier (level ${res.level})` : `🎯 Staying at level ${res.level}`;
    stage.innerHTML = `<div class="result">
      <h1>${msg}</h1>
      <div class="stars">${[0, 1, 2].map((k) => `<span class="${k < stars ? '' : 'off'}" style="animation-delay:${0.3 + k * 0.25}s">⭐</span>`).join('')}</div>
      <div class="row" style="justify-content:center;gap:30px;margin:10px 0">
        ${ring(s, { size: 150, stroke: 16, color: s >= 65 ? 'var(--leaf)' : s >= 40 ? 'var(--sun)' : 'var(--coral)', label: `<span id="sc">0</span>`, sub: 'SCORE' })}
        <div class="kpi" style="text-align:left"><span class="label">You earned</span><b>+<span id="xpn">0</span> XP</b><span class="label">🔥 ${res.progress.streak}-day streak</span></div>
      </div>
      <div class="level-banner ${res.change}">${lvlText}</div>
      <div id="nb">${res.newBadges.map((b, i) => `<div class="new-badge" style="animation-delay:${1 + i * 0.3}s"><span class="b-icon">${b.icon}</span><div style="text-align:left"><b>New badge: ${esc(b.name)}</b><div class="small">${esc(b.desc)}</div></div></div>`).join('')}</div>
      <div class="row" style="justify-content:center;margin-top:22px">
        <button class="btn btn-xl btn-primary" id="again">🔁 Play again</button>
        <a class="btn btn-xl" href="#/p/games">🎮 Other games</a>
        <a class="btn btn-xl btn-sun" href="#/p">🏡 Home</a>
      </div></div>`;
    $('#lvlPill').textContent = `Level ${res.level} / 5`;
    countUp($('#sc'), s); countUp($('#xpn'), res.xp);
    await sleep(250);
    if (stars >= 2 || res.change === 'up') { sfx.win(); confetti({ emojis: stars === 3 ? ['⭐', '🌸', '🎉'] : null }); }
    if (res.change === 'up') setTimeout(sfx.levelUp, 700);
    if (res.newBadges.length) setTimeout(() => { sfx.chime(); confetti({ emojis: res.newBadges.map((b) => b.icon), count: 60 }); }, 1200);
    speak(`${msg.replace(/[^\w\s!—'-]/g, '')} You scored ${s}. ${lvlText.replace(/[^\w\s!()]/g, '')}`);
    level = res.level;
    $('#again').onclick = () => { sfx.tap(); intro(); };
  }

  intro();
  return () => { stopSpeaking(); onExit?.(); };
}
