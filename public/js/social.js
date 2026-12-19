// Friends and notifications.
import { api } from './api.js';
import { S, go, bus, errToast, refreshCounts } from './core.js';
import { esc, icon, avatar, timeAgo, toast, confirmSheet, $ } from './ui.js';
import { personCard, emptyState } from './components.js';

export async function friends(el, { tab = 'friends' } = {}) {
  let data = { friends: [], incoming: [], outgoing: [] }, sugg = [];
  el.innerHTML = '<div class="view"><div class="spin"></div></div>';
  const load = async () => {
    [data, { people: sugg }] = await Promise.all([api.get('/friends'), api.get('/friends/suggestions')]);
    S.counts.requests = data.incoming.length; bus.emit('counts', S.counts);
  };
  try { await load(); } catch (e) { return errToast(e); }
  const row = (u, actions, i) => `<div class="li click" data-open="${u.id}" style="--i:${Math.min(i, 10)}">${avatar(u, 'lg', true)}<div class="grow"><div class="t ellipsis">${esc(u.name)}, ${u.age}</div>
    <div class="s ellipsis">${u.mutual ? `${u.mutual} mutual friend${u.mutual > 1 ? 's' : ''}` : esc(u.city || '')}</div></div><div class="row" style="gap:8px">${actions}</div></div>`;
  const draw = () => {
    const tabs = [['friends', 'Friends', data.friends.length], ['requests', 'Requests', data.incoming.length], ['sent', 'Sent', data.outgoing.length], ['suggested', 'Suggested', 0]];
    let body = '';
    if (tab === 'friends') body = data.friends.length ? `<div class="list cols">${data.friends.map((u, i) => row(u, `<button class="icon-btn" data-msg="${u.id}" aria-label="Message ${esc(u.name)}">${icon('chat')}</button><button class="icon-btn plain" data-unf="${u.id}" aria-label="Remove friend">${icon('x')}</button>`, i)).join('')}</div>`
      : emptyState('🤝', 'No friends yet', 'Add people you click with — you can see mutual friends on every profile.', '<button class="btn btn-primary" data-tab="suggested">See suggestions</button>');
    if (tab === 'requests') body = data.incoming.length ? `<div class="list cols">${data.incoming.map((u, i) => row(u, `<button class="btn btn-primary btn-sm" data-acc="${u.id}">Accept</button><button class="btn btn-soft btn-sm" data-dec="${u.id}">Decline</button>`, i)).join('')}</div>` : emptyState('📭', 'No pending requests', 'When someone adds you, it will show up here.');
    if (tab === 'sent') body = data.outgoing.length ? `<div class="list cols">${data.outgoing.map((u, i) => row(u, `<button class="btn btn-soft btn-sm" data-dec="${u.id}">Cancel</button>`, i)).join('')}</div>` : emptyState('📤', 'No sent requests', 'Requests you send will wait here until they are answered.');
    if (tab === 'suggested') body = sugg.length ? `<div class="grid">${sugg.map((p, i) => personCard(p, i)).join('')}</div>` : emptyState('✨', 'No suggestions right now', 'Check back soon — new people join every day.');
    el.innerHTML = `<div class="view"><div class="page-head"><div><p class="muted small">${data.friends.length} connection${data.friends.length === 1 ? '' : 's'}</p><h1 class="display">Your <em>circle</em></h1></div></div>
      <div class="tabs" role="tablist">${tabs.map(([k, l, n]) => `<button role="tab" class="${tab === k ? 'on' : ''}" data-tab="${k}">${l}${n ? ` <span class="badge" ${k !== 'requests' ? 'style="background:var(--muted)"' : ''}>${n}</span>` : ''}</button>`).join('')}</div>
      <div style="margin-top:20px">${body}</div></div>`;
  };
  draw();
  el.onclick = async (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) { tab = t.dataset.tab; history.replaceState({}, '', tab === 'friends' ? '/friends' : `/friends?tab=${tab}`); return draw(); }
    const act = async (sel, fn, msg) => { const b = e.target.closest(sel); if (!b) return false; e.stopPropagation(); try { await fn(b.dataset[sel.slice(6, -1)]); if (msg) toast(msg); await load(); draw(); } catch (x) { errToast(x); } return true; };
    if (await act('[data-acc]', (id) => api.post(`/friends/${id}/accept`), 'Friend added 🎉')) return;
    if (await act('[data-dec]', (id) => api.del(`/friends/${id}`))) return;
    const u = e.target.closest('[data-unf]');
    if (u) { e.stopPropagation(); if (await confirmSheet({ title: 'Remove friend?', text: 'You can always add them again later.', ok: 'Remove', danger: true })) { await api.del(`/friends/${u.dataset.unf}`).catch(errToast); await load(); draw(); } }
  };
  const off = bus.on('ws:notification', async (m) => { if (['friend_request', 'friend_accept'].includes(m.notification.type)) { await load().catch(() => {}); draw(); } });
  return off;
}

const NICON = { friend_request: ['userPlus', 'friend'], friend_accept: ['userCheck', 'friend'], like: ['heart', 'like'], match: ['flame', 'match'], system: ['shield', 'system'], message: ['chat', 'friend'] };
const href = (n) => (n.type === 'system' ? '/settings' : n.actor ? (n.type === 'message' ? `/messages/${n.actor.id}` : `/u/${n.actor.id}`) : '/');

export async function notifications(el) {
  el.innerHTML = '<div class="view"><div class="spin"></div></div>';
  let items = [];
  try { ({ notifications: items } = await api.get('/notifications')); } catch (e) { return errToast(e); }
  const draw = () => {
    el.innerHTML = `<div class="view"><div class="page-head"><div><p class="muted small">${items.filter((n) => !n.read).length} new</p><h1 class="display"><em>Activity</em></h1></div>${items.some((n) => !n.read) ? '<button class="btn btn-soft btn-sm" id="all">Mark all read</button>' : ''}</div>
      ${items.length ? `<div class="list" style="max-width:720px">${items.map((n, i) => { const [ic, cls] = NICON[n.type] || NICON.system;
        return `<div class="li click ${n.read ? '' : 'unread'}" data-n="${n.id}" style="--i:${Math.min(i, 10)}"><span class="nicon ${cls}">${icon(ic)}</span><div class="grow"><div class="t" style="font-weight:${n.read ? 600 : 750}">${esc(n.text)}</div><div class="s">${timeAgo(n.created_at)}</div></div>
        ${n.type === 'friend_request' && n.relation === 'received' ? `<button class="btn btn-primary btn-sm" data-acc="${n.actor.id}">Accept</button>` : n.actor ? avatar(n.actor) : ''}</div>`; }).join('')}</div>`
        : emptyState('🔔', "You're all caught up", 'Friend requests, likes and matches will appear here.')}</div>`;
  };
  draw();
  el.onclick = async (e) => {
    const acc = e.target.closest('[data-acc]');
    if (acc) { e.stopPropagation(); try { await api.post(`/friends/${acc.dataset.acc}/accept`); toast('Friend added 🎉'); const n = items.find((x) => x.actor?.id == acc.dataset.acc && x.type === 'friend_request'); if (n) n.relation = 'friends'; draw(); refreshCounts(); } catch (x) { errToast(x); } return; }
    if (e.target.closest('#all')) { await api.post('/notifications/read').catch(errToast); items.forEach((n) => (n.read = true)); draw(); refreshCounts(); return; }
    const li = e.target.closest('[data-n]');
    if (li) { const n = items.find((x) => x.id == li.dataset.n); go(href(n)); }
  };
  api.post('/notifications/read').then((r) => bus.emit('counts', (S.counts = r.counts))).catch(() => {});
  return bus.on('ws:notification', (m) => { if (m.notification.type === 'message') return; items.unshift({ ...m.notification, read: true, actor: m.notification.actor ? { ...m.notification.actor } : null }); draw(); api.post('/notifications/read').catch(() => {}); });
}
