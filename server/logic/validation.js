// Input validation (FR-1, FR-5, FR-7). Shared by the API.
export const isEmail = (v) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
export const isPassword = (v) => typeof v === 'string' && v.length >= 8;
export const isPin = (v) => typeof v === 'string' && /^\d{4}$/.test(v);
export const isName = (v) => typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= 60;
export const isAge = (v) => Number.isInteger(Number(v)) && Number(v) >= 40 && Number(v) <= 120;
export const isTime = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const isPhone = (v) => !v || (typeof v === 'string' && /^\+?[0-9\s-]{7,15}$/.test(v.trim()));
// 'unspecified' = "Prefer not to say". All wording in the app stays neutral (they/their) either way.
export const GENDERS = ['female', 'male', 'other', 'unspecified'];
export const isGender = (v) => GENDERS.includes(v);

export const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024; // after client-side resize

export function validateRegister(b) {
  const e = {};
  if (!isName(b.caregiverName)) e.caregiverName = 'Please enter your full name.';
  if (!isEmail(b.email)) e.email = 'Please enter a valid email address.';
  if (!isPassword(b.password)) e.password = 'Password must be at least 8 characters.';
  if (!isName(b.patientName)) e.patientName = "Please enter the patient's name.";
  if (!isAge(b.patientAge)) e.patientAge = 'Age must be between 40 and 120.';
  if (!isGender(b.patientGender)) e.patientGender = 'Please choose an option (or "Prefer not to say").';
  if (!isPin(b.pin)) e.pin = 'PIN must be exactly 4 digits.';
  if (!isPhone(b.phone)) e.phone = 'Please enter a valid phone number.';
  return e;
}

export function validateReminder(b) {
  const e = {};
  if (!b.title || !String(b.title).trim()) e.title = 'Please give the reminder a name.';
  if (!isTime(b.time)) e.time = 'Please pick a time (HH:MM).';
  if (!['medicine', 'meal', 'appointment', 'activity'].includes(b.type)) e.type = 'Please choose a type.';
  return e;
}

export function validatePhoto(b) {
  const e = {};
  if (!isName(b.person_name || '')) e.person_name = 'Please add the name of the person.';
  if (!b.relationship || !String(b.relationship).trim()) e.relationship = 'Please add the relationship.';
  if (b.image) {
    if (!/^data:image\/(png|jpe?g|webp|gif);base64,/.test(b.image)) e.image = 'Only image files are allowed.';
    else if (b.image.length * 0.75 > MAX_IMAGE_BYTES) e.image = 'Photo is too large.';
  }
  return e;
}

// "Question | correct | wrong1, wrong2, wrong3" per line
export function parseCustomQuiz(text) {
  const rows = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!rows.length) return { error: 'Add at least one question.' };
  const questions = [];
  for (const row of rows) {
    const p = row.split('|').map((x) => x.trim());
    if (p.length < 3 || !p[0] || !p[1] || !p[2]) return { error: `Line "${row.slice(0, 40)}" needs: Question | correct answer | wrong answers` };
    const wrong = p[2].split(',').map((w) => w.trim()).filter(Boolean);
    if (!wrong.length) return { error: `Line "${p[0].slice(0, 40)}" has no wrong answers.` };
    questions.push({ q: p[0], answer: p[1], wrong: wrong.slice(0, 3) });
  }
  return { questions };
}
