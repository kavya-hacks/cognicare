// Tiny JSON-file database. Zero dependencies, survives restarts.
// Data lives in data/db.json. Writes are debounced and atomic (tmp file + rename).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { seed } from './seed.js';

const TABLES = ['users', 'links', 'sessions', 'reminders', 'reminder_log', 'memories', 'alerts', 'moods', 'notes', 'games', 'cheers', 'revoked'];

export function createDb(file) {
  let data;
  let timer = null;
  const memoryOnly = file === ':memory:';

  function load() {
    if (!memoryOnly && fs.existsSync(file)) {
      try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { data = null; }
    }
    if (!data) { data = seed(); flush(); }
    for (const t of TABLES) data[t] ||= [];
  }

  function flush() {
    if (memoryOnly) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
  }

  function save() {
    if (memoryOnly) return;
    clearTimeout(timer);
    timer = setTimeout(flush, 150);
  }

  load();

  return {
    get data() { return data; },
    all: (t) => data[t],
    find: (t, fn) => data[t].find(fn),
    filter: (t, fn) => data[t].filter(fn),
    byId: (t, id) => data[t].find((r) => r.id === id),
    insert(t, row) {
      const r = { id: row.id || `${t.slice(0, 3)}_${crypto.randomUUID().slice(0, 8)}`, created_at: new Date().toISOString(), ...row };
      data[t].push(r); save(); return r;
    },
    update(t, id, patch) {
      const r = data[t].find((x) => x.id === id);
      if (!r) return null;
      Object.assign(r, patch); save(); return r;
    },
    remove(t, fn) {
      const before = data[t].length;
      data[t] = data[t].filter((r) => !fn(r));
      save(); return before - data[t].length;
    },
    reset() { data = seed(); for (const t of TABLES) data[t] ||= []; flush(); },
    flush,
  };
}
