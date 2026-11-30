// Game content and round generators (difficulty scales with level 1–5).
import { shuffle } from '../ui.js';

export const MEMORY_EMOJIS = ['🌹', '🍎', '🐘', '🚗', '🌙', '☀️', '🏠', '🐟', '🌳', '☕', '🎈', '🐦', '🍊', '⭐', '🪔', '🦚', '🥭'];
export function memoryDeck(level) {
  const pairs = Math.min(3 + level, 8); // L1: 4 pairs … L5: 8 pairs
  const chosen = shuffle(MEMORY_EMOJIS).slice(0, pairs);
  return shuffle(chosen.flatMap((e, i) => [{ k: `${i}a`, e, p: i }, { k: `${i}b`, e, p: i }]));
}

export const WORD_POOL = ['Apple', 'River', 'Chair', 'Mango', 'Temple', 'Bicycle', 'Doctor', 'Garden', 'Monkey', 'Bottle', 'Farmer', 'School', 'Cloud', 'Train', 'Mother', 'Bread', 'Tiger', 'Lamp', 'Diwali', 'Market', 'Kite', 'Saree', 'Radio', 'Peacock'];
export function wordRound(level) {
  const n = Math.min(2 + level, 7); // L1: 3 words … L5: 7
  const pool = shuffle(WORD_POOL);
  const shown = pool.slice(0, n);
  const decoys = pool.slice(n, n * 2);
  return { shown, options: shuffle([...shown, ...decoys]) };
}

export const PICTURES = [
  ['🍎', 'Apple'], ['🐘', 'Elephant'], ['🚗', 'Car'], ['🌹', 'Rose'], ['☕', 'Tea'], ['🏠', 'House'], ['🐟', 'Fish'], ['🌳', 'Tree'],
  ['🪔', 'Diya'], ['🥭', 'Mango'], ['🦚', 'Peacock'], ['🚂', 'Train'], ['🐄', 'Cow'], ['🌂', 'Umbrella'], ['🍌', 'Banana'], ['🕰️', 'Clock'],
  ['📻', 'Radio'], ['🪁', 'Kite'], ['🥛', 'Milk'], ['🐒', 'Monkey'],
];
export function pictureRound(level) {
  const n = Math.min(2 + level, 7);
  const items = shuffle(PICTURES).slice(0, n);
  const optCount = level <= 2 ? 3 : 4;
  return items.map(([emoji, name]) => ({
    prompt: 'What is this?', visual: `<div class="big-pic">${emoji}</div>`, say: 'What is this?', answer: name,
    options: shuffle([name, ...shuffle(PICTURES.filter((p) => p[1] !== name)).slice(0, optCount - 1).map((p) => p[1])]),
  }));
}

export function dayPart(d = new Date()) {
  const h = d.getHours();
  return h >= 5 && h < 12 ? 'Morning' : h < 17 && h >= 12 ? 'Afternoon' : h >= 17 && h < 21 ? 'Evening' : 'Night';
}
export function orientationRound(level, now = new Date()) {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const seasons = { 0: 'Winter', 1: 'Winter', 2: 'Spring', 3: 'Summer', 4: 'Summer', 5: 'Monsoon', 6: 'Monsoon', 7: 'Monsoon', 8: 'Monsoon', 9: 'Autumn', 10: 'Autumn', 11: 'Winter' };
  const day = days[now.getDay()], month = months[now.getMonth()], year = String(now.getFullYear());
  const y = now.getFullYear();
  const all = [
    { prompt: 'What day is it today?', visual: '<div class="big-pic">📅</div>', answer: day, options: shuffle([day, ...shuffle(days.filter((d) => d !== day)).slice(0, 3)]) },
    { prompt: 'Which month are we in?', visual: '<div class="big-pic">🗓️</div>', answer: month, options: shuffle([month, ...shuffle(months.filter((m) => m !== month)).slice(0, 3)]) },
    { prompt: 'Is it morning, afternoon, evening or night?', visual: '<div class="big-pic">🕰️</div>', answer: dayPart(now), options: ['Morning', 'Afternoon', 'Evening', 'Night'] },
    { prompt: 'Which year is it?', visual: '<div class="big-pic">✨</div>', answer: year, options: shuffle([year, String(y - 1), String(y + 1), String(y - 2)]) },
    { prompt: 'Which season is it now in India?', visual: '<div class="big-pic">🌤️</div>', answer: seasons[now.getMonth()], options: shuffle([...new Set([seasons[now.getMonth()], 'Summer', 'Winter', 'Monsoon', 'Spring'])].slice(0, 4)) },
    { prompt: 'Which meal do we eat first in the day?', visual: '<div class="big-pic">🍳</div>', answer: 'Breakfast', options: shuffle(['Breakfast', 'Lunch', 'Dinner', 'Snack']) },
    { prompt: 'What comes after ' + day + '?', visual: '<div class="big-pic">➡️</div>', answer: days[(now.getDay() + 1) % 7], options: shuffle([days[(now.getDay() + 1) % 7], ...shuffle(days.filter((d, i) => i !== (now.getDay() + 1) % 7)).slice(0, 3)]) },
  ];
  for (const q of all) { q.say = q.prompt; if (!q.options.includes(q.answer)) q.options[0] = q.answer; }
  return all.slice(0, Math.min(2 + level, all.length));
}

export function facesRound(level, faces) {
  const extra = ['Meena', 'Raju', 'Pooja', 'Suresh', 'Kiran', 'Deepak', 'Asha', 'Gopal'];
  const n = Math.min(1 + level, faces.length);
  return shuffle(faces).slice(0, n).map((f) => {
    const others = shuffle([...faces.filter((x) => x.person_name !== f.person_name).map((x) => x.person_name), ...extra.filter((x) => x !== f.person_name)]);
    const opts = shuffle([f.person_name, ...[...new Set(others)].slice(0, level <= 2 ? 2 : 3)]);
    return { prompt: 'Who is this?', visual: `<img class="face-pic" src="${f.image}" alt="A family member">`, say: 'Who is this?', answer: f.person_name, options: opts, after: `${f.person_name} — your ${f.relationship.toLowerCase()}` };
  });
}

export function customRound(game, level) {
  const n = Math.min(2 + level, game.questions.length);
  return shuffle(game.questions).slice(0, n).map((q) => ({ prompt: q.q, say: q.q, visual: `<div class="big-pic" style="font-size:4.5rem">${game.emoji || '🧩'}</div>`, answer: q.answer, options: shuffle([q.answer, ...q.wrong]) }));
}
