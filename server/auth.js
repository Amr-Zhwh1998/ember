import crypto from 'node:crypto';
import { q, now } from './db.js';

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64, { N: 16384 });
  return `s1$${salt.toString('hex')}$${hash.toString('hex')}`;
}
export function verifyPassword(pw, stored) {
  const [v, saltHex, hashHex] = String(stored).split('$');
  if (v !== 's1') return false;
  const hash = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64, { N: 16384 });
  const want = Buffer.from(hashHex, 'hex');
  return want.length === hash.length && crypto.timingSafeEqual(hash, want);
}

const SESSION_MS = 1000 * 60 * 60 * 24 * 30;
export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  q.run('INSERT INTO sessions (token,user_id,created_at,expires_at) VALUES (?,?,?,?)', token, userId, now(), now() + SESSION_MS);
  return token;
}
export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
export function userFromToken(token) {
  if (!token) return null;
  const row = q.get(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?`, token, now());
  if (!row || row.banned) return null;
  return row;
}
export function setSessionCookie(res, token, secure) {
  res.setHeader('Set-Cookie', `ember_sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_MS / 1000}${secure ? '; Secure' : ''}`);
}
export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'ember_sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
}

// tiny in-memory rate limiter
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  const t = Date.now();
  const b = (buckets.get(key) || []).filter((x) => t - x < windowMs);
  if (b.length >= max) { buckets.set(key, b); return false; }
  b.push(t); buckets.set(key, b);
  if (buckets.size > 5000) for (const [k, v] of buckets) if (!v.length || t - v[v.length - 1] > windowMs) buckets.delete(k);
  return true;
}
