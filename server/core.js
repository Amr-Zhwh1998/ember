import { q, now } from './db.js';

// ---------- realtime registry ----------
export const sockets = new Map(); // userId -> Set<ws>
export const isConnected = (id) => (sockets.get(id)?.size || 0) > 0;
export function push(userId, payload) {
  const set = sockets.get(userId);
  if (!set) return;
  const msg = JSON.stringify(payload);
  for (const ws of set) if (ws.readyState === 1) ws.send(msg);
}
export function broadcast(payload, exceptId) {
  const msg = JSON.stringify(payload);
  for (const [id, set] of sockets) if (id !== exceptId) for (const ws of set) if (ws.readyState === 1) ws.send(msg);
}
export const isOnline = (u) => isConnected(u.id) || now() - (u.last_seen || 0) < 90_000;

// ---------- helpers ----------
export const ageOf = (birthdate) => {
  const b = new Date(birthdate), t = new Date();
  let a = t.getFullYear() - b.getFullYear();
  if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) a--;
  return a;
};
export function km(a, b) {
  if (a.lat == null || b.lat == null) return null;
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
export const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

export function friendIds(uid) {
  const rows = q.all(
    "SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS fid FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)", uid, uid, uid);
  return new Set(rows.map((r) => r.fid));
}
export function relationMap(uid) {
  const m = new Map();
  for (const r of q.all('SELECT * FROM friendships WHERE requester_id = ? OR addressee_id = ?', uid, uid)) {
    const other = r.requester_id === uid ? r.addressee_id : r.requester_id;
    m.set(other, r.status === 'accepted' ? 'friends' : r.requester_id === uid ? 'sent' : 'received');
  }
  return m;
}
export function blockedSet(uid) {
  const s = new Set();
  for (const r of q.all('SELECT blocker_id a, blocked_id b FROM blocks WHERE blocker_id = ? OR blocked_id = ?', uid, uid)) s.add(r.a === uid ? r.b : r.a);
  return s;
}
export const interestsOf = (uid) => q.all(
  `SELECT i.id, i.name, i.emoji, i.category_id FROM user_interests ui JOIN interests i ON i.id = ui.interest_id WHERE ui.user_id = ? ORDER BY i.name`, uid);

export function matchScore(me, meInts, them, themInts) {
  const shared = themInts.filter((i) => meInts.has(i));
  let s = 0;
  s += 55 * Math.min(1, shared.length / Math.max(3, Math.min(meInts.size || 3, themInts.length || 3)));
  s += me.goal === them.goal ? 20 : me.goal === 'open' || them.goal === 'open' ? 11 : 0;
  s += Math.max(0, 1 - Math.abs(ageOf(me.birthdate) - ageOf(them.birthdate)) / 12) * 10;
  const d = km(me, them);
  s += d == null ? 7 : Math.max(0, 1 - d / 600) * 15;
  return { score: Math.max(20, Math.min(99, Math.round(30 + s * 0.68))), shared };
}

export function notify(userId, type, actorId, text = '') {
  if (type === 'message') {
    // collapse: only one unread message-notification per sender
    const ex = q.get("SELECT id FROM notifications WHERE user_id = ? AND type = 'message' AND actor_id = ? AND read = 0", userId, actorId);
    if (ex) return;
  }
  const { lastInsertRowid: id } = q.run('INSERT INTO notifications (user_id,type,actor_id,text,created_at) VALUES (?,?,?,?,?)', userId, type, actorId, text, now());
  const actor = actorId ? q.get('SELECT id,name FROM users WHERE id = ?', actorId) : null;
  push(userId, { type: 'notification', notification: { id, type, text, actor, created_at: now(), read: 0 } });
}

export function counts(uid) {
  return {
    messages: q.get('SELECT COUNT(*) c FROM messages WHERE to_id = ? AND read_at IS NULL', uid).c,
    notifications: q.get("SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read = 0 AND type != 'message'", uid).c,
    requests: q.get("SELECT COUNT(*) c FROM friendships WHERE addressee_id = ? AND status = 'pending'", uid).c,
  };
}

export const cover = (uid) => q.get('SELECT file FROM photos WHERE user_id = ? ORDER BY pos, id LIMIT 1', uid)?.file || null;

export function miniUser(u, viewerId) {
  return {
    id: u.id, name: u.name, avatar: u.cover ?? cover(u.id), verified: !!u.verified, online: isOnline(u),
    age: ageOf(u.birthdate), city: u.city, role: u.role,
  };
}

export function activeStoryUsers() {
  return new Set(q.all('SELECT DISTINCT user_id FROM stories WHERE expires_at > ?', now()).map((r) => r.user_id));
}
