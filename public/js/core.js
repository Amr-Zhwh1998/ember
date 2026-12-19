// App state, event bus, navigation, websocket.
import { api } from './api.js';
import { toast } from './ui.js';

export const S = { me: null, meta: null, counts: { messages: 0, notifications: 0, requests: 0 }, ws: null };

const listeners = new Map();
export const bus = {
  on(ev, fn) { (listeners.get(ev) || listeners.set(ev, new Set()).get(ev)).add(fn); return () => listeners.get(ev)?.delete(fn); },
  emit(ev, data) { listeners.get(ev)?.forEach((fn) => fn(data)); },
};

export function go(path, { replace = false } = {}) {
  if (location.pathname + location.search === path) return bus.emit('route');
  history[replace ? 'replaceState' : 'pushState']({}, '', path);
  bus.emit('route');
  window.scrollTo(0, 0);
}
window.addEventListener('popstate', () => bus.emit('route'));
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});

export function setCounts(c) {
  if (!c) return;
  S.counts = c;
  bus.emit('counts', c);
}
export const refreshCounts = () => api.get('/counts').then((r) => setCounts(r.counts)).catch(() => {});

// ---------- websocket ----------
let retry = 0, closing = false;
export function connectWS() {
  if (S.ws || !S.me) return;
  closing = false;
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  S.ws = ws;
  ws.onopen = () => { retry = 0; bus.emit('ws:open'); };
  ws.onmessage = (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.type === 'counts') setCounts(m.counts);
    else if (m.type === 'presence') {
      document.querySelectorAll(`[data-online-id="${m.id}"]`).forEach((d) => d.classList.toggle('on', m.online));
    }
    bus.emit(`ws:${m.type}`, m);
  };
  ws.onclose = () => {
    S.ws = null;
    if (closing || !S.me) return;
    setTimeout(connectWS, Math.min(15000, 800 * 2 ** retry++));
  };
}
export function disconnectWS() { closing = true; S.ws?.close(); S.ws = null; }
export const wsSend = (o) => S.ws?.readyState === 1 && S.ws.send(JSON.stringify(o));

export const isMobile = () => matchMedia('(max-width: 899px)').matches;

// ---------- theme ----------
export function initTheme() {
  const saved = localStorage.getItem('ember-theme');
  setTheme(saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
}
export function setTheme(t) {
  document.documentElement.dataset.theme = t;
  localStorage.setItem('ember-theme', t);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#0f0b14' : '#faf6f2');
  bus.emit('theme', t);
}
export const toggleTheme = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

export const errToast = (e) => toast(e?.message || 'Something went wrong.', { error: true });
