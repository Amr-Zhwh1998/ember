// Ember — app shell, router, realtime notifications.
import { api } from './api.js';
import { S, bus, go, initTheme, toggleTheme, connectWS, disconnectWS, setCounts } from './core.js';
import { esc, icon, avatar, toast, $, $$ } from './ui.js';
import { initActions } from './components.js';
import { landing } from './auth.js';
import { discover, explore } from './discover.js';
import { profileView, editProfile, settings } from './profile.js';
import { friends, notifications } from './social.js';
import { messages } from './chat.js';
import { admin } from './admin.js';

const root = document.getElementById('app');
let cleanup = null, shellUp = false;

const LOGO = '<svg viewBox="0 0 24 24"><path d="M12 2c.5 3.2-1 4.6-2.4 6.2C8 10 7 11.6 7 14a5 5 0 0 0 10 0c0-1.6-.6-2.8-1.4-3.8-.3 1.2-1 2-2 2.3.5-3.4-.2-7.6-1.6-10.5z"/></svg>';
const NAV = [
  ['/', 'Discover', 'compass', null], ['/explore', 'Explore', 'grid', null], ['/friends', 'Friends', 'users', 'requests'],
  ['/messages', 'Messages', 'chat', 'messages'], ['/notifications', 'Activity', 'bell', 'notifications'], ['/me', 'My profile', 'user', null],
];
const TABS = [['/', 'Discover', 'compass'], ['/explore', 'Explore', 'grid'], ['/messages', 'Chat', 'chat', 'messages'], ['/friends', 'Friends', 'users', 'requests'], ['/me', 'Me', 'user']];

function shell() {
  const admin_ = S.me.role === 'admin';
  const badge = (k) => `<span class="badge hidden" data-badge="${k}"></span>`;
  root.innerHTML = `<div class="shell">
    <aside class="side" aria-label="Main"><a class="logo" href="/" data-link><span class="logo-mark">${LOGO}</span>Ember</a>
      ${NAV.map(([h, l, i, b]) => `<a class="nav-item" href="${h}" data-link data-nav="${h}">${icon(i)}<span>${l}</span>${b ? badge(b) : ''}</a>`).join('')}
      ${admin_ ? `<a class="nav-item" href="/admin" data-link data-nav="/admin">${icon('shield')}<span>Admin</span></a>` : ''}
      <div class="side-foot"><div class="row"><button class="btn btn-soft btn-sm grow" data-theme>${icon('moon')} Theme</button><a class="icon-btn" href="/settings" data-link aria-label="Settings">${icon('settings')}</a></div>
        <a class="me-card" href="/me" data-link><span data-me-av></span><div class="grow" style="min-width:0"><div class="t ellipsis" style="font-weight:700">${esc(S.me.name)}</div><div class="tiny muted">View profile</div></div></a></div></aside>
    <div style="min-width:0"><header class="topbar"><a class="logo" href="/" data-link><span class="logo-mark">${LOGO}</span>Ember</a><span class="grow"></span>
      <button class="icon-btn" data-theme aria-label="Toggle theme">${icon('moon')}</button>
      <a class="icon-btn" href="/notifications" data-link aria-label="Activity">${icon('bell')}${badge('notifications').replace('class="badge', 'style="position:absolute;top:-4px;right:-4px" class="badge')}</a>
      ${admin_ ? `<a class="icon-btn" href="/admin" data-link aria-label="Admin">${icon('shield')}</a>` : ''}</header>
      <main class="main" id="main" tabindex="-1"></main></div>
    <nav class="tabbar" aria-label="Main">${TABS.map(([h, l, i, b]) => `<a class="tab" href="${h}" data-link data-nav="${h}">${icon(i)}<span>${l}</span>${b ? badge(b) : ''}</a>`).join('')}</nav></div>`;
  $$('[data-theme]', root).forEach((b) => (b.onclick = toggleTheme));
  paintMe(); paintCounts(S.counts);
  shellUp = true;
}
function paintMe() {
  const h = $('[data-me-av]', root); if (h) h.innerHTML = avatar({ name: S.me.name, avatar: S.me.photos[0]?.file }, '');
}
function paintCounts(c) {
  $$('[data-badge]', root).forEach((b) => { const n = c?.[b.dataset.badge] || 0; b.textContent = n > 99 ? '99+' : n; b.classList.toggle('hidden', !n); });
  document.title = (c?.messages + c?.notifications + c?.requests ? `(${c.messages + c.notifications + c.requests}) ` : '') + 'Ember — meet people, not algorithms';
}
bus.on('counts', paintCounts);

function activeNav(path) {
  $$('[data-nav]', root).forEach((a) => {
    const h = a.dataset.nav;
    a.classList.toggle('active', h === '/' ? path === '/' || path.startsWith('/u/') && false : path === h || path.startsWith(`${h}/`));
  });
}

async function route() {
  if (!S.me) { cleanup?.(); cleanup = null; shellUp = false; return landing(root); }
  if (!shellUp) shell();
  const main = $('#main', root);
  const path = location.pathname.replace(/\/+$/, '') || '/';
  cleanup?.(); cleanup = null;
  const seg = path.split('/').filter(Boolean);
  const qs = new URLSearchParams(location.search);
  activeNav(path);
  let r;
  try {
    if (!seg.length) r = await discover(main);
    else if (seg[0] === 'explore') r = await explore(main, { slug: seg[1] });
    else if (seg[0] === 'friends') r = await friends(main, { tab: qs.get('tab') || 'friends' });
    else if (seg[0] === 'messages') r = await messages(main, { id: seg[1] });
    else if (seg[0] === 'notifications') r = await notifications(main);
    else if (seg[0] === 'me') r = await editProfile(main);
    else if (seg[0] === 'settings') r = await settings(main);
    else if (seg[0] === 'u' && seg[1]) r = await profileView(main, seg[1]);
    else if (seg[0] === 'admin' && S.me.role === 'admin') r = await admin(main, { tab: seg[1] || '' });
    else return go('/', { replace: true });
  } catch (e) { console.error(e); main.innerHTML = '<div class="empty"><div class="big">😵</div><h3>Something broke</h3><p>Please refresh and try again.</p></div>'; }
  cleanup = typeof r === 'function' ? r : null;
  paintMe();
}
bus.on('route', route);
bus.on('authed', () => { shellUp = false; });

async function signOut(callApi = true) {
  if (callApi) await api.post('/auth/logout').catch(() => {});
  S.me = null; disconnectWS(); shellUp = false;
  history.replaceState({}, '', '/'); document.title = 'Ember — meet people, not algorithms';
  route();
}
bus.on('logout', () => signOut(true));
bus.on('signedout', () => signOut(false));
window.addEventListener('ember:signedout', () => S.me && signOut(false));

// realtime toasts
bus.on('ws:message', (m) => {
  const inThread = location.pathname === `/messages/${m.message.from_id}`;
  if (inThread) return;
  toast(m.message.image && !m.message.body ? `${m.from.name} sent a photo` : `${m.from.name}: ${m.message.body.slice(0, 60)}`, { user: m.from, onClick: () => go(`/messages/${m.from.id}`) });
});
bus.on('ws:notification', (m) => {
  const n = m.notification;
  if (n.type === 'message' || location.pathname === '/notifications') return;
  toast(n.text, { onClick: () => go(n.type === 'system' ? '/settings' : n.actor ? `/u/${n.actor.id}` : '/') });
});

(async function boot() {
  initTheme(); initActions();
  root.innerHTML = `<div class="boot"><span class="logo-mark">${LOGO}</span></div>`;
  try {
    const [meta, me] = await Promise.all([api.get('/meta'), api.get('/me')]);
    S.meta = meta;
    if (me.user) { S.me = me.user; setCounts(me.counts); connectWS(); }
  } catch (e) { root.innerHTML = '<div class="boot"><p>Can’t reach Ember right now. Please refresh.</p></div>'; return; }
  route();
  setInterval(() => { if (S.me && document.visibilityState === 'visible') api.get('/counts').then((r) => setCounts(r.counts)).catch(() => {}); }, 45000);
})();
bus.on('ws:open', () => S.me && api.get('/counts').then((r) => setCounts(r.counts)).catch(() => {}));
