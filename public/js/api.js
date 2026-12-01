// API client + live event stream (Server-Sent Events).
const KEY = 'cc_session';

export const session = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  set(s) { localStorage.setItem(KEY, JSON.stringify(s)); },
  clear() { localStorage.removeItem(KEY); },
};

export class ApiError extends Error {
  constructor(status, data) { super(data?.error || 'Request failed'); this.status = status; this.data = data || {}; }
}

export async function api(path, { method = 'GET', body } = {}) {
  const s = session.get();
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(s?.token ? { Authorization: 'Bearer ' + s.token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => { throw new ApiError(0, { error: 'Cannot reach the server. Is it running?' }); });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && s && path !== '/auth/login') {
    session.clear();
    location.hash = '#/login';
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

// Live updates: one EventSource per login, handlers registered per event name.
let es = null;
const handlers = new Map();
export function onLive(event, fn) {
  if (!handlers.has(event)) handlers.set(event, new Set());
  handlers.get(event).add(fn);
  // Safe after disconnectLive() (logout) has cleared every handler: unsubscribing is then a no-op.
  return () => handlers.get(event)?.delete(fn);
}
export function connectLive() {
  const s = session.get();
  if (!s?.token || es) return;
  es = new EventSource('/api/events?token=' + encodeURIComponent(s.token));
  const events = ['alert', 'alert-ack', 'played', 'mood', 'reminder', 'reminder-done', 'cheer', 'sos-ack', 'refresh', 'hello'];
  for (const ev of events) {
    es.addEventListener(ev, (e) => {
      const data = JSON.parse(e.data);
      for (const fn of handlers.get(ev) || []) fn(data);
      for (const fn of handlers.get('*') || []) fn(ev, data);
    });
  }
  es.onopen = () => document.documentElement.dataset.live = 'on';
  es.onerror = () => document.documentElement.dataset.live = 'off';
}
export function disconnectLive() { es?.close(); es = null; handlers.clear(); }
