// Demo data so every screen works the moment the server starts.
import { hashSecret } from './auth.js';
import { avatarSvg } from './avatar.js';
import { dayKey } from './logic/rules.js';

export const GAME_TYPES = ['memory', 'words', 'pictures', 'sequence', 'orientation', 'faces'];

function rng(seedNum) {
  let s = seedNum >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function makeSessions(patientId, { base, recent, days = 14, rand }) {
  const out = [];
  for (let d = days; d >= 1; d--) {
    const perDay = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < perDay; k++) {
      const when = new Date();
      when.setDate(when.getDate() - d);
      when.setHours(9 + Math.floor(rand() * 10), Math.floor(rand() * 60), 0, 0);
      const centre = d <= 7 ? recent : base;
      const score = Math.max(10, Math.min(100, Math.round(centre + (rand() - 0.5) * 24)));
      const game = GAME_TYPES[Math.floor(rand() * GAME_TYPES.length)];
      const level = score >= 75 ? 3 : score >= 55 ? 2 : 1;
      out.push({ id: `ses_${patientId}_${d}_${k}`, patient_id: patientId, game, level, score, xp: Math.round(score / 10) + level * 2 + 5, played_at: when.toISOString(), duration_s: 40 + Math.floor(rand() * 120) });
    }
  }
  return out;
}

export function seed() {
  const rand = rng(42);
  const users = [
    { id: 'p-ram', role: 'patient', name: 'Ram Gupta', age: 72, gender: 'male', stage: 'mild', pin_hash: hashSecret('4821'), baseline_score: 70, levels: { memory: 2, words: 2, pictures: 3, sequence: 2, orientation: 3, faces: 2 }, voice_on: true, avatar: avatarSvg('Ram Gupta', { grey: true, glasses: true, style: 0 }) },
    { id: 'p-kamla', role: 'patient', name: 'Kamla Devi', age: 68, gender: 'female', stage: 'mild', pin_hash: hashSecret('1357'), baseline_score: 72, levels: { memory: 3, words: 2, pictures: 3, sequence: 3, orientation: 4, faces: 3 }, voice_on: true, avatar: avatarSvg('Kamla Devi', { grey: true, style: 2 }) },
    { id: 'c-anita', role: 'caregiver', name: 'Anita Gupta', email: 'anita@mail.com', pass_hash: hashSecret('Pass@1234'), phone: '+91 98123 45678', avatar: avatarSvg('Anita Gupta', { style: 1 }) },
    { id: 'c-vikram', role: 'caregiver', name: 'Vikram Rao', email: 'vikram@mail.com', pass_hash: hashSecret('Pass@1234'), phone: '+91 98765 11111', avatar: avatarSvg('Vikram Rao', { style: 0 }) },
    { id: 'd-mehta', role: 'doctor', name: 'Dr. Mehta', email: 'doctor@mail.com', pass_hash: hashSecret('Pass@1234'), avatar: avatarSvg('Dr. Mehta', { glasses: true, style: 0 }) },
    { id: 'a-admin', role: 'admin', name: 'Admin', email: 'admin@cognicare.app', pass_hash: hashSecret('Admin@123'), avatar: avatarSvg('Admin') },
  ];
  const links = [
    { id: 'l1', patient_id: 'p-ram', user_id: 'c-anita', kind: 'caregiver' },
    { id: 'l2', patient_id: 'p-ram', user_id: 'd-mehta', kind: 'doctor' },
    { id: 'l3', patient_id: 'p-kamla', user_id: 'c-vikram', kind: 'caregiver' },
    { id: 'l4', patient_id: 'p-kamla', user_id: 'd-mehta', kind: 'doctor' },
  ];
  // Ram: usual level 70, last week ~54 -> decline flag (demo of FR-10). Kamla: stable.
  const sessions = [
    ...makeSessions('p-ram', { base: 71, recent: 50, rand }),
    ...makeSessions('p-kamla', { base: 72, recent: 75, rand }),
  ];
  const reminders = [
    { id: 'rem-bp', patient_id: 'p-ram', title: 'BP tablet', type: 'medicine', time: '08:00', note: 'One white tablet with water', emoji: '💊' },
    { id: 'rem-lunch', patient_id: 'p-ram', title: 'Lunch', type: 'meal', time: '13:00', note: 'Dal, rice and sabzi on the table', emoji: '🍛' },
    { id: 'rem-walk', patient_id: 'p-ram', title: 'Evening walk', type: 'activity', time: '18:00', note: 'Walk to the park with Anita', emoji: '🚶' },
    { id: 'rem-sugar', patient_id: 'p-ram', title: 'Sugar tablet', type: 'medicine', time: '21:00', note: 'After dinner', emoji: '💊' },
    { id: 'rem-k1', patient_id: 'p-kamla', title: 'Thyroid tablet', type: 'medicine', time: '07:30', note: 'Empty stomach', emoji: '💊' },
    { id: 'rem-k2', patient_id: 'p-kamla', title: 'Doctor visit', type: 'appointment', time: '16:00', note: 'Dr. Mehta, City Clinic', emoji: '🩺' },
  ].map((r) => ({ ...r, created_at: new Date().toISOString(), attempts: 0 }));

  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  const reminder_log = [];
  for (let d = 1; d <= 10; d++) {
    const day = new Date(); day.setDate(day.getDate() - d);
    reminder_log.push({ id: `rl_${d}`, reminder_id: 'rem-bp', patient_id: 'p-ram', day: dayKey(day), outcome: d === 3 || d === 6 ? 'missed' : 'done', at: day.toISOString() });
  }
  const mem = (patient_id, person_name, relationship, note, o) => ({ id: `mem_${person_name.toLowerCase()}`, patient_id, person_name, relationship, note, image: avatarSvg(person_name, o), created_at: new Date().toISOString() });
  const memories = [
    mem('p-ram', 'Riya', 'Granddaughter', 'Riya visits every Sunday. She loves your aloo parathas.', { style: 1 }),
    mem('p-ram', 'Arjun', 'Son', 'Arjun calls every evening at 7 from Bengaluru.', { style: 0 }),
    mem('p-ram', 'Sunita', 'Daughter-in-law', 'Sunita makes your morning tea with ginger.', { style: 2 }),
    mem('p-ram', 'Anita', 'Daughter', 'Anita takes care of you every day. She lives with you.', { style: 1 }),
    mem('p-ram', 'Mohan', 'Old friend', 'Mohan played chess with you at the park for 30 years.', { grey: true, glasses: true, style: 0 }),
    mem('p-kamla', 'Vikram', 'Son', 'Vikram looks after you and brings jalebis on Fridays.', { style: 0 }),
    mem('p-kamla', 'Meera', 'Granddaughter', 'Meera is learning to sing your old songs.', { style: 1 }),
    mem('p-kamla', 'Lata', 'Sister', 'Lata lives in Jaipur and calls on Sundays.', { grey: true, style: 2 }),
  ];
  const moods = [];
  for (let d = 1; d <= 10; d++) {
    const at = new Date(); at.setDate(at.getDate() - d); at.setHours(10, 0, 0, 0);
    moods.push({ id: `mood_${d}`, patient_id: 'p-ram', mood: ['happy', 'calm', 'happy', 'tired', 'calm', 'sad', 'happy', 'calm', 'happy', 'happy'][d - 1], day: dayKey(at), created_at: at.toISOString() });
  }
  const alerts = [
    { id: 'al_seed0', patient_id: 'p-ram', type: 'decline', title: 'Possible decline', message: "Ram Gupta's 7-day average has dropped more than 20% below the usual level of 70%. This is not a diagnosis — consider mentioning it at the next doctor visit.", created_at: new Date(Date.now() - 5 * 3600e3).toISOString(), ack: false },
    { id: 'al_seed1', patient_id: 'p-ram', type: 'missed', title: 'Missed reminder', message: 'Ram did not confirm "BP tablet" (08:00).', created_at: new Date(Date.now() - 3 * 86400e3).toISOString(), ack: true },
  ];
  const notes = [
    { id: 'note1', patient_id: 'p-ram', author_id: 'd-mehta', author: 'Dr. Mehta', text: 'Mild cognitive impairment, stable on current medication. Encourage daily games and evening walks.', created_at: new Date(Date.now() - 20 * 86400e3).toISOString() },
  ];
  const games = [
    { id: 'custom_festivals', type: 'quiz', name: 'Festivals of India', emoji: '🪔', description: 'Remember our favourite festivals', questions: [
      { q: 'Which festival is called the festival of lights?', answer: 'Diwali', wrong: ['Holi', 'Lohri', 'Onam'] },
      { q: 'On which festival do we play with colours?', answer: 'Holi', wrong: ['Diwali', 'Eid', 'Pongal'] },
      { q: 'Which festival celebrates the bond of brother and sister?', answer: 'Raksha Bandhan', wrong: ['Navratri', 'Baisakhi', 'Christmas'] },
      { q: 'Which festival is celebrated with a bonfire in January in Punjab?', answer: 'Lohri', wrong: ['Onam', 'Diwali', 'Durga Puja'] },
      { q: 'During which festival do people fly kites in Gujarat?', answer: 'Makar Sankranti', wrong: ['Holi', 'Ganesh Chaturthi', 'Eid'] },
    ], created_at: new Date().toISOString() },
    { id: 'custom_songs', type: 'quiz', name: 'Old Film Melodies', emoji: '🎬', description: 'Golden era of Hindi cinema', questions: [
      { q: 'Who was known as the "Nightingale of India"?', answer: 'Lata Mangeshkar', wrong: ['Asha Bhosle', 'Shreya Ghoshal', 'Geeta Dutt'] },
      { q: 'Which actor was called the "Tragedy King"?', answer: 'Dilip Kumar', wrong: ['Raj Kapoor', 'Dev Anand', 'Rajesh Khanna'] },
      { q: 'Which film is famous for the song "Mere Sapno Ki Rani"?', answer: 'Aradhana', wrong: ['Sholay', 'Anand', 'Guide'] },
      { q: 'Which singer was also famous for comedy films like "Chalti Ka Naam Gaadi"?', answer: 'Kishore Kumar', wrong: ['Mukesh', 'Manna Dey', 'Talat Mahmood'] },
    ], created_at: new Date().toISOString() },
  ];
  return { users, links, sessions, reminders, reminder_log, memories, alerts, moods, notes, games, cheers: [], meta: { seeded_at: new Date().toISOString(), yesterday: dayKey(yesterday) } };
}
