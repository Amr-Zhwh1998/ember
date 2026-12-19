import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { q, now, tx, logActivity, UPLOAD_DIR } from './db.js';
import { hashPassword, verifyPassword, createSession, setSessionCookie, clearSessionCookie, rateLimit } from './auth.js';
import {
  push, broadcast, isOnline, isConnected, ageOf, km, clean, friendIds, relationMap, blockedSet, interestsOf,
  matchScore, notify, counts, cover, miniUser, activeStoryUsers,
} from './core.js';
import { CITIES, GOALS, PROMPTS, REPORT_REASONS } from './data.js';

export const api = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res, next)).catch(next);
const fail = (res, code, msg) => res.status(code).json({ error: msg });
const auth = (req, res, next) => (req.user ? next() : fail(res, 401, 'Please sign in.'));
const admin = (req, res, next) => (req.user?.role === 'admin' ? next() : fail(res, 403, 'Admins only.'));
const GENDERS = ['man', 'woman', 'nonbinary', 'other'];
const SHOW = ['men', 'women', 'everyone'];

// ---------- meta ----------
api.get('/meta', (req, res) => {
  res.json({
    cities: CITIES, goals: GOALS, prompts: PROMPTS, reportReasons: REPORT_REASONS,
    categories: q.all('SELECT id,slug,name,emoji,hue,description FROM categories WHERE active = 1 ORDER BY pos, id'),
    interests: q.all('SELECT i.id,i.name,i.emoji,i.category_id FROM interests i JOIN categories c ON c.id = i.category_id WHERE c.active = 1 ORDER BY i.name'),
  });
});

api.get('/public/preview', (req, res) => {
  const rows = q.all(`SELECT u.id,u.name,u.birthdate,u.city,u.verified,(SELECT file FROM photos WHERE user_id=u.id ORDER BY pos LIMIT 1) cover FROM users u
    WHERE u.banned = 0 AND u.role = 'user' AND u.verified = 1 ORDER BY u.id LIMIT 3`);
  res.json({
    people: rows.map((u) => ({ id: u.id, name: u.name, age: ageOf(u.birthdate), city: u.city, cover: u.cover, verified: !!u.verified, match: 80 + (u.id * 7) % 18, shared: [], interests: [] })),
    members: q.get("SELECT COUNT(*) c FROM users WHERE role = 'user'").c,
  });
});

// ---------- auth ----------
function me(u) {
  const photos = q.all('SELECT id,file,pos FROM photos WHERE user_id = ? ORDER BY pos,id', u.id);
  return {
    id: u.id, email: u.email, name: u.name, birthdate: u.birthdate, age: ageOf(u.birthdate), gender: u.gender, show_me: u.show_me,
    city: u.city, bio: u.bio, job: u.job, education: u.education, height: u.height, goal: u.goal, smoking: u.smoking, drinking: u.drinking,
    prompt_q: u.prompt_q, prompt_a: u.prompt_a, verified: !!u.verified, role: u.role, photos,
    interests: interestsOf(u.id).map((i) => i.id), created_at: u.created_at,
  };
}
function cityByLabel(label) { return CITIES.find((c) => c.label === label) || null; }

api.post('/auth/register', wrap((req, res) => {
  if (!rateLimit(`reg:${req.ip}`, 10, 3600_000)) return fail(res, 429, 'Too many sign-ups from this network. Try again later.');
  const { email, password, name, birthdate, gender, city } = req.body || {};
  const em = clean(email, 120).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return fail(res, 400, 'Enter a valid email address.');
  if (String(password || '').length < 8) return fail(res, 400, 'Password must be at least 8 characters.');
  const nm = clean(name, 40);
  if (nm.length < 2) return fail(res, 400, 'Please enter your first name.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdate || '') || isNaN(new Date(birthdate))) return fail(res, 400, 'Enter your date of birth.');
  if (ageOf(birthdate) < 18) return fail(res, 400, 'You must be 18 or older to join Ember.');
  if (ageOf(birthdate) > 100) return fail(res, 400, 'Enter a valid date of birth.');
  if (!GENDERS.includes(gender)) return fail(res, 400, 'Pick a gender.');
  const c = cityByLabel(city);
  if (!c) return fail(res, 400, 'Pick your city from the list.');
  if (q.get('SELECT id FROM users WHERE email = ?', em)) return fail(res, 409, 'An account with this email already exists.');
  const { lastInsertRowid: id } = q.run(
    `INSERT INTO users (email,password_hash,name,birthdate,gender,show_me,city,lat,lng,created_at,last_seen)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    em, hashPassword(password), nm, birthdate, gender, gender === 'woman' ? 'men' : gender === 'man' ? 'women' : 'everyone', c.label, c.lat, c.lng, now(), now());
  logActivity('signup', id, `${nm} joined from ${c.label}`);
  setSessionCookie(res, createSession(id), req.secure);
  res.json({ user: me(q.get('SELECT * FROM users WHERE id = ?', id)) });
}));

api.post('/auth/login', wrap((req, res) => {
  const em = clean(req.body?.email, 120).toLowerCase();
  if (!rateLimit(`login:${req.ip}:${em}`, 8, 10 * 60_000)) return fail(res, 429, 'Too many attempts. Wait a few minutes and try again.');
  const u = q.get('SELECT * FROM users WHERE email = ?', em);
  if (!u || !verifyPassword(String(req.body?.password || ''), u.password_hash)) return fail(res, 401, 'Email or password is incorrect.');
  if (u.banned) return fail(res, 403, 'This account has been suspended.');
  setSessionCookie(res, createSession(u.id), req.secure);
  res.json({ user: me(u) });
}));

api.post('/auth/logout', (req, res) => {
  const t = req.cookies?.ember_sid;
  if (t) q.run('DELETE FROM sessions WHERE token = ?', t);
  clearSessionCookie(res);
  res.json({ ok: true });
});

api.get('/me', (req, res) => res.json({ user: req.user ? me(req.user) : null, counts: req.user ? counts(req.user.id) : null }));

api.patch('/me', auth, wrap((req, res) => {
  const b = req.body || {}, u = req.user;
  const set = {};
  if ('name' in b) { const v = clean(b.name, 40); if (v.length < 2) return fail(res, 400, 'Name is too short.'); set.name = v; }
  if ('bio' in b) set.bio = clean(b.bio, 500);
  if ('job' in b) set.job = clean(b.job, 60);
  if ('education' in b) set.education = clean(b.education, 60);
  if ('height' in b) { const h = b.height === '' || b.height == null ? null : Number(b.height); if (h != null && (h < 120 || h > 230)) return fail(res, 400, 'Height must be between 120 and 230 cm.'); set.height = h; }
  if ('goal' in b) { if (!GOALS[b.goal]) return fail(res, 400, 'Invalid goal.'); set.goal = b.goal; }
  if ('smoking' in b) set.smoking = clean(b.smoking, 20);
  if ('drinking' in b) set.drinking = clean(b.drinking, 20);
  if ('prompt_q' in b) set.prompt_q = clean(b.prompt_q, 80);
  if ('prompt_a' in b) set.prompt_a = clean(b.prompt_a, 200);
  if ('gender' in b) { if (!GENDERS.includes(b.gender)) return fail(res, 400, 'Invalid gender.'); set.gender = b.gender; }
  if ('show_me' in b) { if (!SHOW.includes(b.show_me)) return fail(res, 400, 'Invalid preference.'); set.show_me = b.show_me; }
  if ('birthdate' in b) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.birthdate) || ageOf(b.birthdate) < 18 || ageOf(b.birthdate) > 100) return fail(res, 400, 'Invalid date of birth.');
    set.birthdate = b.birthdate;
  }
  if ('city' in b) { const c = cityByLabel(b.city); if (!c) return fail(res, 400, 'Pick your city from the list.'); set.city = c.label; set.lat = c.lat; set.lng = c.lng; }
  const keys = Object.keys(set);
  if (keys.length) q.run(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => set[k]), u.id);
  res.json({ user: me(q.get('SELECT * FROM users WHERE id = ?', u.id)) });
}));

api.put('/me/interests', auth, wrap((req, res) => {
  const ids = [...new Set((req.body?.ids || []).map(Number))].filter(Number.isInteger).slice(0, 12);
  const valid = ids.filter((id) => q.get('SELECT id FROM interests WHERE id = ?', id));
  tx(() => {
    q.run('DELETE FROM user_interests WHERE user_id = ?', req.user.id);
    valid.forEach((id) => q.run('INSERT INTO user_interests VALUES (?,?)', req.user.id, id));
  });
  res.json({ interests: valid });
}));

api.post('/me/password', auth, wrap((req, res) => {
  const { current, next } = req.body || {};
  if (!verifyPassword(String(current || ''), req.user.password_hash)) return fail(res, 400, 'Current password is incorrect.');
  if (String(next || '').length < 8) return fail(res, 400, 'New password must be at least 8 characters.');
  q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(next), req.user.id);
  q.run('DELETE FROM sessions WHERE user_id = ? AND token != ?', req.user.id, req.cookies.ember_sid);
  res.json({ ok: true });
}));

api.delete('/me', auth, wrap((req, res) => {
  if (!verifyPassword(String(req.body?.password || ''), req.user.password_hash)) return fail(res, 400, 'Password is incorrect.');
  if (req.user.role === 'admin') return fail(res, 400, 'Admin accounts cannot be self-deleted.');
  removeUser(req.user.id);
  clearSessionCookie(res);
  res.json({ ok: true });
}));

function removeUser(id) {
  const files = [
    ...q.all('SELECT file FROM photos WHERE user_id = ?', id), ...q.all('SELECT file FROM stories WHERE user_id = ?', id),
    ...q.all('SELECT image AS file FROM messages WHERE from_id = ? AND image IS NOT NULL', id),
  ].map((r) => r.file).filter((f) => f && !f.startsWith('demo-'));
  q.run('DELETE FROM users WHERE id = ?', id);
  for (const f of files) fs.rm(path.join(UPLOAD_DIR, path.basename(f)), () => {});
}

// ---------- uploads & photos ----------
const MAGIC = [
  [[0xff, 0xd8, 0xff], 'jpg'], [[0x89, 0x50, 0x4e, 0x47], 'png'], [[0x47, 0x49, 0x46, 0x38], 'gif'],
];
function sniff(buf) {
  for (const [sig, ext] of MAGIC) if (sig.every((b, i) => buf[i] === b)) return ext;
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}
api.post('/upload', auth, express.raw({ type: () => true, limit: '8mb' }), wrap((req, res) => {
  if (!rateLimit(`up:${req.user.id}`, 80, 3600_000)) return fail(res, 429, 'Upload limit reached. Try again later.');
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length < 100) return fail(res, 400, 'No image received.');
  const ext = sniff(buf);
  if (!ext) return fail(res, 415, 'Only JPG, PNG, WebP or GIF images are supported.');
  const file = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), buf);
  res.json({ file });
}));
const validFile = (f) => typeof f === 'string' && /^[a-f0-9]{24}\.(jpg|png|gif|webp)$/.test(f) && fs.existsSync(path.join(UPLOAD_DIR, f));

api.post('/me/photos', auth, wrap((req, res) => {
  const { file } = req.body || {};
  if (!validFile(file)) return fail(res, 400, 'Invalid image.');
  if (q.get('SELECT COUNT(*) c FROM photos WHERE user_id = ?', req.user.id).c >= 6) return fail(res, 400, 'You can have up to 6 photos.');
  const pos = (q.get('SELECT MAX(pos) m FROM photos WHERE user_id = ?', req.user.id).m ?? -1) + 1;
  q.run('INSERT INTO photos (user_id,file,pos,created_at) VALUES (?,?,?,?)', req.user.id, file, pos, now());
  res.json({ user: me(q.get('SELECT * FROM users WHERE id = ?', req.user.id)) });
}));
api.post('/me/photos/:id/primary', auth, wrap((req, res) => {
  const ph = q.get('SELECT * FROM photos WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
  if (!ph) return fail(res, 404, 'Photo not found.');
  tx(() => {
    const rest = q.all('SELECT id FROM photos WHERE user_id = ? AND id != ? ORDER BY pos,id', req.user.id, ph.id);
    q.run('UPDATE photos SET pos = 0 WHERE id = ?', ph.id);
    rest.forEach((r, i) => q.run('UPDATE photos SET pos = ? WHERE id = ?', i + 1, r.id));
  });
  res.json({ user: me(q.get('SELECT * FROM users WHERE id = ?', req.user.id)) });
}));
api.delete('/me/photos/:id', auth, wrap((req, res) => {
  const ph = q.get('SELECT * FROM photos WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
  if (!ph) return fail(res, 404, 'Photo not found.');
  q.run('DELETE FROM photos WHERE id = ?', ph.id);
  if (!ph.file.startsWith('demo-')) fs.rm(path.join(UPLOAD_DIR, ph.file), () => {});
  res.json({ user: me(q.get('SELECT * FROM users WHERE id = ?', req.user.id)) });
}));

// ---------- discovery ----------
function card(u, ctx) {
  const ints = ctx.intsOf(u.id);
  const { score, shared } = matchScore(ctx.me, ctx.myInts, u, ints.map((i) => i.id));
  const sharedSet = new Set(shared);
  const rel = ctx.rel.get(u.id) || null;
  let mutual = 0;
  if (ctx.myFriends.size) for (const f of friendIds(u.id)) if (ctx.myFriends.has(f)) mutual++;
  return {
    id: u.id, name: u.name, age: ageOf(u.birthdate), city: u.city, job: u.job, goal: u.goal, bio: u.bio,
    distance: km(ctx.me, u), cover: u.cover, verified: !!u.verified, online: isOnline(u), last_seen: u.last_seen,
    match: score, shared: ints.filter((i) => sharedSet.has(i.id)).map((i) => i.name),
    interests: ints.slice(0, 4).map((i) => ({ name: i.name, emoji: i.emoji })), mutual, relation: rel,
    story: ctx.stories.has(u.id), liked: ctx.liked.has(u.id), created_at: u.created_at,
  };
}
function makeCtx(user) {
  const allInts = q.all('SELECT ui.user_id, i.id, i.name, i.emoji, i.category_id FROM user_interests ui JOIN interests i ON i.id = ui.interest_id');
  const map = new Map();
  for (const r of allInts) (map.get(r.user_id) || map.set(r.user_id, []).get(r.user_id)).push(r);
  return {
    me: user, intsOf: (id) => map.get(id) || [], myInts: new Set((map.get(user.id) || []).map((i) => i.id)),
    rel: relationMap(user.id), myFriends: friendIds(user.id), stories: activeStoryUsers(),
    liked: new Set(q.all('SELECT to_id FROM likes WHERE from_id = ?', user.id).map((r) => r.to_id)), catOf: map,
  };
}
const CAND = `SELECT u.*, (SELECT file FROM photos WHERE user_id = u.id ORDER BY pos,id LIMIT 1) AS cover FROM users u
  WHERE u.banned = 0 AND u.role = 'user' AND u.id != ?`;

api.get('/people', auth, wrap((req, res) => {
  const f = req.query, me_ = req.user, ctx = makeCtx(me_), blocked = blockedSet(me_.id);
  const search = clean(f.q, 60).toLowerCase();
  const minAge = Number(f.minAge) || 18, maxAge = Number(f.maxAge) || 100;
  const want = new Set(String(f.interests || '').split(',').map(Number).filter(Boolean));
  let catIds = null;
  if (f.category) {
    const c = q.get('SELECT id FROM categories WHERE slug = ?', String(f.category));
    catIds = new Set(q.all('SELECT id FROM interests WHERE category_id = ?', c?.id ?? -1).map((r) => r.id));
  }
  const radius = Number(f.radius) || 0;
  const origin = f.city && cityByLabel(f.city) ? cityByLabel(f.city) : me_;
  let rows = q.all(CAND, me_.id).filter((u) => !blocked.has(u.id));
  rows = rows.filter((u) => {
    const a = ageOf(u.birthdate);
    if (a < minAge || a > maxAge) return false;
    if (f.gender && f.gender !== 'any' && u.gender !== f.gender) return false;
    if (f.goal && f.goal !== 'any' && u.goal !== f.goal) return false;
    if (f.online === '1' && !isOnline(u)) return false;
    if (f.verified === '1' && !u.verified) return false;
    if (f.story === '1' && !ctx.stories.has(u.id)) return false;
    if (f.city && !radius && !cityByLabel(f.city)) { if (!(u.city || '').toLowerCase().includes(String(f.city).toLowerCase())) return false; }
    if (f.city && !radius && cityByLabel(f.city) && u.city !== f.city) return false;
    if (radius) { const d = km(origin, u); if (d == null || d > radius) return false; }
    const ints = ctx.intsOf(u.id).map((i) => i.id);
    if (want.size && !ints.some((i) => want.has(i))) return false;
    if (catIds && !ints.some((i) => catIds.has(i))) return false;
    if (search) {
      const hay = `${u.name} ${u.job} ${u.bio} ${u.city} ${ctx.intsOf(u.id).map((i) => i.name).join(' ')}`.toLowerCase();
      if (!search.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    return true;
  });
  let cards = rows.map((u) => card(u, ctx));
  const sort = f.sort || 'match';
  const by = {
    match: (a, b) => b.match - a.match || b.last_seen - a.last_seen,
    new: (a, b) => b.created_at - a.created_at,
    active: (a, b) => Number(b.online) - Number(a.online) || b.last_seen - a.last_seen,
    distance: (a, b) => (a.distance ?? 1e9) - (b.distance ?? 1e9),
  };
  cards.sort(by[sort] || by.match);
  const page = Math.max(1, Number(f.page) || 1), size = 24;
  res.json({ total: cards.length, page, hasMore: page * size < cards.length, people: cards.slice((page - 1) * size, page * size) });
}));

api.get('/people/:id', auth, wrap((req, res) => {
  const id = Number(req.params.id);
  const u = q.get(CAND.replace('AND u.id != ?', 'AND u.id = ?'), id);
  const selfView = id === req.user.id;
  const target = selfView ? q.get('SELECT u.*, (SELECT file FROM photos WHERE user_id = u.id ORDER BY pos,id LIMIT 1) AS cover FROM users u WHERE id = ?', id) : u;
  if (!target || blockedSet(req.user.id).has(id)) return fail(res, 404, 'Profile not found.');
  const ctx = makeCtx(req.user);
  const c = card(target, ctx);
  const myF = ctx.myFriends;
  const mutualFriends = selfView ? [] : [...friendIds(id)].filter((f) => myF.has(f)).slice(0, 12).map((fid) => miniUser(q.get('SELECT * FROM users WHERE id = ?', fid)));
  const theyLikeMe = !!q.get('SELECT 1 x FROM likes WHERE from_id = ? AND to_id = ?', id, req.user.id);
  res.json({
    person: {
      ...c, height: target.height, education: target.education, smoking: target.smoking, drinking: target.drinking,
      prompt_q: target.prompt_q, prompt_a: target.prompt_a, gender: target.gender, goal_label: GOALS[target.goal],
      photos: q.all('SELECT id,file FROM photos WHERE user_id = ? ORDER BY pos,id', id),
      interests: interestsOf(id), mutualFriends, friendCount: friendIds(id).size, theyLikeMe,
      blocked: !!q.get('SELECT 1 x FROM blocks WHERE blocker_id = ? AND blocked_id = ?', req.user.id, id),
    },
  });
}));

api.post('/people/:id/like', auth, wrap((req, res) => {
  const id = Number(req.params.id);
  const t = q.get("SELECT * FROM users WHERE id = ? AND banned = 0 AND role = 'user'", id);
  if (!t || id === req.user.id || blockedSet(req.user.id).has(id)) return fail(res, 404, 'Profile not found.');
  const had = q.get('SELECT 1 x FROM likes WHERE from_id = ? AND to_id = ?', req.user.id, id);
  if (had) { q.run('DELETE FROM likes WHERE from_id = ? AND to_id = ?', req.user.id, id); return res.json({ liked: false }); }
  q.run('INSERT INTO likes VALUES (?,?,?)', req.user.id, id, now());
  const mutual = !!q.get('SELECT 1 x FROM likes WHERE from_id = ? AND to_id = ?', id, req.user.id);
  if (mutual) {
    notify(id, 'match', req.user.id, `You and ${req.user.name} both liked each other`);
    notify(req.user.id, 'match', id, `You and ${t.name} both liked each other`);
  } else notify(id, 'like', req.user.id, `${req.user.name} liked your profile`);
  res.json({ liked: true, mutual });
}));

api.get('/likes/received', auth, (req, res) => {
  const ctx = makeCtx(req.user), blocked = blockedSet(req.user.id);
  const rows = q.all(`SELECT u.*, (SELECT file FROM photos WHERE user_id = u.id ORDER BY pos,id LIMIT 1) AS cover FROM likes l JOIN users u ON u.id = l.from_id
    WHERE l.to_id = ? AND u.banned = 0 ORDER BY l.created_at DESC LIMIT 60`, req.user.id).filter((u) => !blocked.has(u.id));
  res.json({ people: rows.map((u) => card(u, ctx)) });
});

// ---------- stories ----------
const ownedStoryUsers = (uid) => q.all('SELECT id, file, caption, created_at, expires_at FROM stories WHERE user_id = ? AND expires_at > ? ORDER BY created_at', uid, now());
api.get('/stories', auth, wrap((req, res) => {
  const blocked = blockedSet(req.user.id), friends = friendIds(req.user.id);
  const seen = new Set(q.all('SELECT story_id FROM story_views WHERE viewer_id = ?', req.user.id).map((r) => r.story_id));
  const rows = q.all(
    `SELECT s.id, s.user_id, s.file, s.caption, s.created_at, s.expires_at FROM stories s JOIN users u ON u.id = s.user_id
     WHERE s.expires_at > ? AND u.banned = 0 ORDER BY s.created_at`, now());
  const groups = new Map();
  for (const s of rows) {
    if (blocked.has(s.user_id)) continue;
    if (!groups.has(s.user_id)) groups.set(s.user_id, []);
    groups.get(s.user_id).push({ id: s.id, file: s.file, caption: s.caption, created_at: s.created_at, expires_at: s.expires_at, seen: seen.has(s.id) || s.user_id === req.user.id });
  }
  const out = [...groups].map(([uid, items]) => {
    const u = q.get('SELECT * FROM users WHERE id = ?', uid);
    return { user: miniUser(u), items, allSeen: items.every((i) => i.seen), friend: friends.has(uid), mine: uid === req.user.id };
  });
  out.sort((a, b) => Number(b.mine) - Number(a.mine) || Number(a.allSeen) - Number(b.allSeen) || Number(b.friend) - Number(a.friend) || b.items.at(-1).created_at - a.items.at(-1).created_at);
  res.json({ stories: out.slice(0, 60) });
}));
api.post('/stories', auth, wrap((req, res) => {
  if (!validFile(req.body?.file)) return fail(res, 400, 'Invalid image.');
  if (q.get('SELECT COUNT(*) c FROM stories WHERE user_id = ? AND expires_at > ?', req.user.id, now()).c >= 10) return fail(res, 400, 'You can have up to 10 active stories.');
  q.run('INSERT INTO stories (user_id,file,caption,created_at,expires_at) VALUES (?,?,?,?,?)', req.user.id, req.body.file, clean(req.body.caption, 140), now(), now() + 24 * 3600_000);
  logActivity('story', req.user.id, `${req.user.name} posted a story`);
  res.json({ ok: true });
}));
api.post('/stories/:id/view', auth, wrap((req, res) => {
  const s = q.get('SELECT * FROM stories WHERE id = ? AND expires_at > ?', req.params.id, now());
  if (s && s.user_id !== req.user.id) q.run('INSERT OR IGNORE INTO story_views VALUES (?,?,?)', s.id, req.user.id, now());
  res.json({ ok: true });
}));
api.get('/stories/:id/viewers', auth, wrap((req, res) => {
  const s = q.get('SELECT * FROM stories WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
  if (!s) return fail(res, 404, 'Story not found.');
  const rows = q.all('SELECT u.*, v.created_at vt FROM story_views v JOIN users u ON u.id = v.viewer_id WHERE v.story_id = ? ORDER BY v.created_at DESC', s.id);
  res.json({ viewers: rows.map((u) => ({ ...miniUser(u), at: u.vt })) });
}));
api.delete('/stories/:id', auth, wrap((req, res) => {
  const s = q.get('SELECT * FROM stories WHERE id = ? AND user_id = ?', req.params.id, req.user.id);
  if (!s) return fail(res, 404, 'Story not found.');
  q.run('DELETE FROM stories WHERE id = ?', s.id);
  res.json({ ok: true });
}));

// ---------- friends ----------
function sendFriendList(req, res) {
  const uid = req.user.id, blocked = blockedSet(uid);
  const rows = q.all('SELECT * FROM friendships WHERE requester_id = ? OR addressee_id = ? ORDER BY created_at DESC', uid, uid);
  const myF = friendIds(uid);
  const out = { friends: [], incoming: [], outgoing: [] };
  for (const r of rows) {
    const oid = r.requester_id === uid ? r.addressee_id : r.requester_id;
    if (blocked.has(oid)) continue;
    const u = q.get('SELECT * FROM users WHERE id = ? AND banned = 0', oid);
    if (!u) continue;
    let mutual = 0;
    for (const f of friendIds(oid)) if (myF.has(f)) mutual++;
    const item = { ...miniUser(u), mutual, since: r.created_at, job: u.job };
    if (r.status === 'accepted') out.friends.push(item);
    else if (r.addressee_id === uid) out.incoming.push(item);
    else out.outgoing.push(item);
  }
  res.json(out);
}
api.get('/friends', auth, wrap(sendFriendList));

api.get('/friends/suggestions', auth, wrap((req, res) => {
  const ctx = makeCtx(req.user), blocked = blockedSet(req.user.id);
  const rows = q.all(CAND, req.user.id).filter((u) => !blocked.has(u.id) && !ctx.rel.has(u.id));
  const cards = rows.map((u) => card(u, ctx));
  cards.sort((a, b) => b.mutual * 12 + b.match - (a.mutual * 12 + a.match));
  res.json({ people: cards.slice(0, 12) });
}));

api.post('/friends/:id', auth, wrap((req, res) => {
  const id = Number(req.params.id), me_ = req.user.id;
  const t = q.get('SELECT * FROM users WHERE id = ? AND banned = 0', id);
  if (!t || id === me_ || blockedSet(me_).has(id)) return fail(res, 404, 'Profile not found.');
  const ex = q.get('SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)', me_, id, id, me_);
  if (ex) {
    if (ex.status === 'pending' && ex.addressee_id === me_) return acceptFriend(req, res, ex);
    return res.json({ relation: ex.status === 'accepted' ? 'friends' : 'sent' });
  }
  if (!rateLimit(`fr:${me_}`, 60, 3600_000)) return fail(res, 429, 'Slow down a little — too many requests.');
  q.run('INSERT INTO friendships (requester_id,addressee_id,status,created_at) VALUES (?,?,?,?)', me_, id, 'pending', now());
  notify(id, 'friend_request', me_, `${req.user.name} sent you a friend request`);
  push(id, { type: 'counts', counts: counts(id) });
  res.json({ relation: 'sent' });
}));
function acceptFriend(req, res, row) {
  q.run("UPDATE friendships SET status = 'accepted' WHERE id = ?", row.id);
  notify(row.requester_id, 'friend_accept', req.user.id, `${req.user.name} accepted your friend request`);
  push(row.requester_id, { type: 'counts', counts: counts(row.requester_id) });
  res.json({ relation: 'friends' });
}
api.post('/friends/:id/accept', auth, wrap((req, res) => {
  const row = q.get("SELECT * FROM friendships WHERE requester_id = ? AND addressee_id = ? AND status = 'pending'", req.params.id, req.user.id);
  if (!row) return fail(res, 404, 'No pending request.');
  acceptFriend(req, res, row);
}));
// decline / cancel / unfriend
api.delete('/friends/:id', auth, wrap((req, res) => {
  const id = Number(req.params.id);
  q.run('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)', req.user.id, id, id, req.user.id);
  res.json({ relation: null });
}));

// ---------- chat ----------
api.get('/conversations', auth, wrap((req, res) => {
  const uid = req.user.id, blocked = blockedSet(uid);
  const rows = q.all(
    `SELECT m.* FROM messages m WHERE m.id IN (
       SELECT MAX(id) FROM messages WHERE from_id = ? OR to_id = ? GROUP BY CASE WHEN from_id = ? THEN to_id ELSE from_id END
     ) ORDER BY m.id DESC`, uid, uid, uid);
  const out = [];
  for (const m of rows) {
    const oid = m.from_id === uid ? m.to_id : m.from_id;
    if (blocked.has(oid)) continue;
    const u = q.get('SELECT * FROM users WHERE id = ? AND banned = 0', oid);
    if (!u) continue;
    out.push({
      user: miniUser(u), last: { body: m.body, image: !!m.image, mine: m.from_id === uid, at: m.created_at },
      unread: q.get('SELECT COUNT(*) c FROM messages WHERE from_id = ? AND to_id = ? AND read_at IS NULL', oid, uid).c,
    });
  }
  res.json({ conversations: out });
}));
api.get('/messages/:id', auth, wrap((req, res) => {
  const uid = req.user.id, oid = Number(req.params.id);
  const u = q.get('SELECT * FROM users WHERE id = ? AND banned = 0', oid);
  if (!u || blockedSet(uid).has(oid)) return fail(res, 404, 'User not found.');
  const before = Number(req.query.before) || 9e15;
  const msgs = q.all(
    `SELECT * FROM messages WHERE ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) AND id < ? ORDER BY id DESC LIMIT 40`, uid, oid, oid, uid, before).reverse();
  res.json({ user: miniUser(u), messages: msgs, more: msgs.length === 40, relation: relationMap(uid).get(oid) || null, last_seen: u.last_seen });
}));
api.post('/messages/:id', auth, wrap((req, res) => {
  const uid = req.user.id, oid = Number(req.params.id);
  const u = q.get('SELECT * FROM users WHERE id = ? AND banned = 0', oid);
  if (!u || oid === uid || blockedSet(uid).has(oid)) return fail(res, 404, 'User not found.');
  if (!rateLimit(`msg:${uid}`, 90, 60_000)) return fail(res, 429, 'You are sending messages too fast.');
  const body = clean(req.body?.body, 2000), image = req.body?.image;
  if (!body && !image) return fail(res, 400, 'Write something first.');
  if (image && !validFile(image)) return fail(res, 400, 'Invalid image.');
  const { lastInsertRowid: id } = q.run('INSERT INTO messages (from_id,to_id,body,image,created_at) VALUES (?,?,?,?,?)', uid, oid, body, image || null, now());
  const m = q.get('SELECT * FROM messages WHERE id = ?', id);
  push(oid, { type: 'message', message: m, from: miniUser(req.user) });
  push(uid, { type: 'message_sent', message: m });
  notify(oid, 'message', uid, `${req.user.name} sent you a message`);
  push(oid, { type: 'counts', counts: counts(oid) });
  res.json({ message: m });
}));
api.post('/messages/:id/read', auth, wrap((req, res) => {
  const oid = Number(req.params.id);
  q.run('UPDATE messages SET read_at = ? WHERE from_id = ? AND to_id = ? AND read_at IS NULL', now(), oid, req.user.id);
  q.run("UPDATE notifications SET read = 1 WHERE user_id = ? AND type = 'message' AND actor_id = ?", req.user.id, oid);
  push(oid, { type: 'read', by: req.user.id });
  res.json({ counts: counts(req.user.id) });
}));

// ---------- notifications ----------
api.get('/notifications', auth, wrap((req, res) => {
  const rows = q.all("SELECT * FROM notifications WHERE user_id = ? AND type != 'message' ORDER BY id DESC LIMIT 60", req.user.id);
  const relMap = relationMap(req.user.id);
  res.json({
    notifications: rows.map((n) => {
      const a = n.actor_id ? q.get('SELECT * FROM users WHERE id = ?', n.actor_id) : null;
      return { id: n.id, type: n.type, text: n.text, read: !!n.read, created_at: n.created_at, actor: a ? miniUser(a) : null, relation: a ? relMap.get(a.id) || null : null };
    }),
  });
}));
api.post('/notifications/read', auth, wrap((req, res) => {
  q.run("UPDATE notifications SET read = 1 WHERE user_id = ? AND type != 'message'", req.user.id);
  res.json({ counts: counts(req.user.id) });
}));
api.get('/counts', auth, (req, res) => res.json({ counts: counts(req.user.id) }));

// ---------- safety ----------
api.post('/block/:id', auth, wrap((req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id || !q.get('SELECT id FROM users WHERE id = ?', id)) return fail(res, 404, 'User not found.');
  const has = q.get('SELECT 1 x FROM blocks WHERE blocker_id = ? AND blocked_id = ?', req.user.id, id);
  if (has) { q.run('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?', req.user.id, id); return res.json({ blocked: false }); }
  q.run('INSERT INTO blocks VALUES (?,?,?)', req.user.id, id, now());
  q.run('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)', req.user.id, id, id, req.user.id);
  res.json({ blocked: true });
}));
api.get('/blocks', auth, (req, res) => {
  const rows = q.all('SELECT u.* FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ?', req.user.id);
  res.json({ blocked: rows.map((u) => miniUser(u)) });
});
api.post('/report', auth, wrap((req, res) => {
  const id = Number(req.body?.userId);
  if (!q.get('SELECT id FROM users WHERE id = ?', id) || id === req.user.id) return fail(res, 404, 'User not found.');
  const reason = clean(req.body?.reason, 80);
  if (!REPORT_REASONS.includes(reason)) return fail(res, 400, 'Pick a reason.');
  if (!rateLimit(`rep:${req.user.id}`, 20, 3600_000)) return fail(res, 429, 'Too many reports. Our team is reviewing them.');
  q.run('INSERT INTO reports (reporter_id,target_id,reason,details,created_at) VALUES (?,?,?,?,?)', req.user.id, id, reason, clean(req.body?.details, 600), now());
  logActivity('report', req.user.id, `Report filed: ${reason}`);
  res.json({ ok: true });
}));

// ---------- admin ----------
const adminApi = express.Router();
api.use('/admin', auth, admin, adminApi);
const day = 86400000;
adminApi.get('/stats', (req, res) => {
  const t = now(), start = new Date(); start.setHours(0, 0, 0, 0);
  const series = (sql, col) => {
    const out = [];
    for (let i = 13; i >= 0; i--) {
      const a = start.getTime() - i * day, b = a + day;
      out.push({ day: new Date(a).toISOString().slice(5, 10), n: q.get(sql, a, b).c });
    }
    return out;
  };
  res.json({
    totals: {
      users: q.get("SELECT COUNT(*) c FROM users WHERE role = 'user' AND is_demo = 0").c,
      demo: q.get('SELECT COUNT(*) c FROM users WHERE is_demo = 1').c,
      online: q.get("SELECT COUNT(*) c FROM users WHERE last_seen > ? AND role = 'user'", t - 90_000).c + 0,
      active24: q.get('SELECT COUNT(*) c FROM users WHERE last_seen > ?', t - day).c,
      messages: q.get('SELECT COUNT(*) c FROM messages').c,
      friendships: q.get("SELECT COUNT(*) c FROM friendships WHERE status = 'accepted'").c,
      stories: q.get('SELECT COUNT(*) c FROM stories WHERE expires_at > ?', t).c,
      openReports: q.get("SELECT COUNT(*) c FROM reports WHERE status = 'open'").c,
      banned: q.get('SELECT COUNT(*) c FROM users WHERE banned = 1').c,
    },
    signups: series('SELECT COUNT(*) c FROM users WHERE created_at >= ? AND created_at < ? AND is_demo = 0'),
    messages: series('SELECT COUNT(*) c FROM messages WHERE created_at >= ? AND created_at < ?'),
    activity: q.all('SELECT a.*, u.name FROM activity a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 25'),
  });
});
adminApi.get('/users', (req, res) => {
  const s = `%${clean(req.query.q, 60)}%`, page = Math.max(1, Number(req.query.page) || 1);
  const filter = req.query.filter;
  let where = '(u.name LIKE ? OR u.email LIKE ? OR u.city LIKE ?)';
  if (filter === 'banned') where += ' AND u.banned = 1';
  if (filter === 'verified') where += ' AND u.verified = 1';
  if (filter === 'demo') where += ' AND u.is_demo = 1';
  if (filter === 'real') where += ' AND u.is_demo = 0';
  const total = q.get(`SELECT COUNT(*) c FROM users u WHERE ${where}`, s, s, s).c;
  const rows = q.all(
    `SELECT u.*, (SELECT file FROM photos WHERE user_id = u.id ORDER BY pos LIMIT 1) cover,
       (SELECT COUNT(*) FROM reports r WHERE r.target_id = u.id) reports FROM users u WHERE ${where} ORDER BY u.id DESC LIMIT 25 OFFSET ?`, s, s, s, (page - 1) * 25);
  res.json({
    total, users: rows.map((u) => ({
      id: u.id, name: u.name, email: u.email, city: u.city, age: ageOf(u.birthdate), role: u.role, verified: !!u.verified, banned: !!u.banned,
      demo: !!u.is_demo, cover: u.cover, reports: u.reports, created_at: u.created_at, last_seen: u.last_seen,
    })),
  });
});
adminApi.patch('/users/:id', (req, res) => {
  const u = q.get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) return fail(res, 404, 'User not found.');
  if (u.id === req.user.id && ('banned' in req.body || 'role' in req.body)) return fail(res, 400, "You can't change your own access.");
  if ('banned' in req.body) {
    q.run('UPDATE users SET banned = ? WHERE id = ?', req.body.banned ? 1 : 0, u.id);
    if (req.body.banned) q.run('DELETE FROM sessions WHERE user_id = ?', u.id);
    logActivity(req.body.banned ? 'ban' : 'unban', req.user.id, `${u.name} was ${req.body.banned ? 'suspended' : 'reinstated'}`);
  }
  if ('verified' in req.body) q.run('UPDATE users SET verified = ? WHERE id = ?', req.body.verified ? 1 : 0, u.id);
  if ('role' in req.body && ['user', 'admin'].includes(req.body.role)) q.run('UPDATE users SET role = ? WHERE id = ?', req.body.role, u.id);
  res.json({ ok: true });
});
adminApi.delete('/users/:id', (req, res) => {
  const u = q.get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u || u.id === req.user.id || u.role === 'admin') return fail(res, 400, "That account can't be deleted.");
  removeUser(u.id);
  logActivity('delete', req.user.id, `${u.name} was deleted`);
  res.json({ ok: true });
});
adminApi.get('/reports', (req, res) => {
  const st = req.query.status === 'closed' ? "status != 'open'" : "status = 'open'";
  const rows = q.all(`SELECT * FROM reports WHERE ${st} ORDER BY id DESC LIMIT 100`);
  res.json({
    reports: rows.map((r) => ({
      ...r, reporter: miniUser(q.get('SELECT * FROM users WHERE id = ?', r.reporter_id)), target: miniUser(q.get('SELECT * FROM users WHERE id = ?', r.target_id)),
      targetBanned: !!q.get('SELECT banned FROM users WHERE id = ?', r.target_id).banned,
    })),
  });
});
adminApi.patch('/reports/:id', (req, res) => {
  const r = q.get('SELECT * FROM reports WHERE id = ?', req.params.id);
  if (!r) return fail(res, 404, 'Report not found.');
  const action = req.body?.action;
  if (action === 'ban') { q.run('UPDATE users SET banned = 1 WHERE id = ?', r.target_id); q.run('DELETE FROM sessions WHERE user_id = ?', r.target_id); }
  q.run('UPDATE reports SET status = ?, resolution = ? WHERE id = ?', action === 'dismiss' ? 'dismissed' : 'resolved', action === 'ban' ? 'User suspended' : action === 'warn' ? 'Warning sent' : 'No action', r.id);
  if (action === 'warn') notify(r.target_id, 'system', null, 'Our team reviewed a report about your profile. Please keep Ember respectful.');
  logActivity('moderation', req.user.id, `Report #${r.id} ${action}`);
  res.json({ ok: true });
});
adminApi.get('/categories', (req, res) => {
  res.json({
    categories: q.all(`SELECT c.*, (SELECT COUNT(*) FROM interests i WHERE i.category_id = c.id) interest_count,
      (SELECT COUNT(DISTINCT ui.user_id) FROM user_interests ui JOIN interests i ON i.id = ui.interest_id WHERE i.category_id = c.id) members FROM categories c ORDER BY pos, id`),
    interests: q.all('SELECT * FROM interests ORDER BY name'),
  });
});
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'category';
adminApi.post('/categories', (req, res) => {
  const name = clean(req.body?.name, 40);
  if (name.length < 2) return fail(res, 400, 'Name is required.');
  let slug = slugify(name), n = 1;
  while (q.get('SELECT id FROM categories WHERE slug = ?', slug)) slug = `${slugify(name)}-${++n}`;
  q.run('INSERT INTO categories (slug,name,emoji,hue,description,pos) VALUES (?,?,?,?,?,?)', slug, name, clean(req.body?.emoji, 8) || '✨', Number(req.body?.hue) || 20, clean(req.body?.description, 100), 99);
  res.json({ ok: true });
});
adminApi.patch('/categories/:id', (req, res) => {
  const b = req.body || {};
  if (!q.get('SELECT id FROM categories WHERE id = ?', req.params.id)) return fail(res, 404, 'Not found.');
  if ('name' in b) q.run('UPDATE categories SET name = ? WHERE id = ?', clean(b.name, 40), req.params.id);
  if ('emoji' in b) q.run('UPDATE categories SET emoji = ? WHERE id = ?', clean(b.emoji, 8), req.params.id);
  if ('description' in b) q.run('UPDATE categories SET description = ? WHERE id = ?', clean(b.description, 100), req.params.id);
  if ('hue' in b) q.run('UPDATE categories SET hue = ? WHERE id = ?', Number(b.hue) || 0, req.params.id);
  if ('active' in b) q.run('UPDATE categories SET active = ? WHERE id = ?', b.active ? 1 : 0, req.params.id);
  res.json({ ok: true });
});
adminApi.delete('/categories/:id', (req, res) => { q.run('DELETE FROM categories WHERE id = ?', req.params.id); res.json({ ok: true }); });
adminApi.post('/interests', (req, res) => {
  const name = clean(req.body?.name, 30), cid = Number(req.body?.category_id);
  if (!name || !q.get('SELECT id FROM categories WHERE id = ?', cid)) return fail(res, 400, 'Name and category are required.');
  if (q.get('SELECT id FROM interests WHERE name = ?', name)) return fail(res, 409, 'That interest already exists.');
  q.run('INSERT INTO interests (name,emoji,category_id) VALUES (?,?,?)', name, clean(req.body?.emoji, 8), cid);
  res.json({ ok: true });
});
adminApi.delete('/interests/:id', (req, res) => { q.run('DELETE FROM interests WHERE id = ?', req.params.id); res.json({ ok: true }); });

// ---------- housekeeping ----------
export function sweepExpired() {
  const old = q.all('SELECT file FROM stories WHERE expires_at < ?', now() - 3600_000);
  q.run('DELETE FROM stories WHERE expires_at < ?', now() - 3600_000);
  for (const { file } of old) {
    if (file.startsWith('demo-')) continue;
    // keep the file if it's still referenced (e.g. reused as a chat image)
    if (!q.get('SELECT 1 x FROM photos WHERE file = ? UNION SELECT 1 FROM stories WHERE file = ? UNION SELECT 1 FROM messages WHERE image = ?', file, file, file))
      fs.rm(path.join(UPLOAD_DIR, path.basename(file)), () => {});
  }
  q.run('DELETE FROM sessions WHERE expires_at < ?', now());
}
