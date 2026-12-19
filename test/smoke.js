// API smoke test: boots the server on a temp DB and walks the core product flows.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ember-'));
const PORT = 3900 + Math.floor(Math.random() * 90);
const B = `http://localhost:${PORT}`;
const srv = spawn('node', ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  env: { ...process.env, PORT, DATA_DIR: dir, ADMIN_EMAIL: 'admin@t.io', ADMIN_PASSWORD: 'adminpass123' }, stdio: 'ignore',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function client() {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(B + '/api' + url, { method, headers: { 'X-Ember': '1', 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json().catch(() => null) };
  };
}
let passed = 0;
const ok = (name) => { passed++; console.log('  ✓', name); };
try {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(B + '/healthz')).ok) break; } catch { /* wait */ } await sleep(250); }
  const meta = (await (await fetch(B + '/api/meta')).json());
  assert.ok(meta.categories.length >= 5); ok('meta + seeded categories');

  const a = client(), b = client(), adm = client();
  const reg = (c, email, name, gender, city) => c('POST', '/auth/register', { email, password: 'password123', name, birthdate: '1994-04-04', gender, city });
  assert.equal((await reg(a, 'a@t.io', 'Alice', 'woman', 'London, United Kingdom')).status, 200);
  assert.equal((await reg(b, 'b@t.io', 'Bob', 'man', 'Paris, France')).status, 200); ok('register');
  assert.equal((await a('POST', '/auth/register', { email: 'x@t.io', password: 'password123', name: 'Kid', birthdate: new Date(Date.now() - 16 * 3.15e10).toISOString().slice(0, 10), gender: 'man', city: 'London, United Kingdom' })).status, 400); ok('under-18 rejected');
  assert.equal((await reg(client(), 'a@t.io', 'Dup', 'man', 'Paris, France')).status, 409); ok('duplicate email rejected');
  assert.equal((await client()('POST', '/auth/login', { email: 'a@t.io', password: 'nope' })).status, 401); ok('bad password rejected');
  assert.equal((await a('GET', '/me')).data.user.name, 'Alice'); ok('session cookie auth');
  assert.equal((await fetch(B + '/api/auth/logout', { method: 'POST' })).status, 403); ok('CSRF header required');

  const ints = meta.interests.slice(0, 3).map((i) => i.id);
  await a('PUT', '/me/interests', { ids: ints }); await b('PUT', '/me/interests', { ids: ints });
  const bobId = (await b('GET', '/me')).data.user.id, aliceId = (await a('GET', '/me')).data.user.id;
  const list = (await a('GET', '/people?gender=man&sort=match')).data;
  assert.ok(list.people.some((p) => p.id === bobId && p.shared.length === 3)); ok('discovery + shared interests');
  assert.ok((await a('GET', `/people?interests=${ints[0]}&radius=50&city=${encodeURIComponent('London, United Kingdom')}`)).data.people.every((p) => p.distance <= 50)); ok('interest + radius filters');

  assert.equal((await a('POST', `/friends/${bobId}`)).data.relation, 'sent');
  assert.equal((await b('GET', '/counts')).data.counts.requests, 1);
  assert.equal((await b('POST', `/friends/${aliceId}/accept`)).data.relation, 'friends');
  assert.equal((await a('GET', '/friends')).data.friends.length, 1); ok('friend request → accept');

  assert.equal((await a('POST', `/messages/${bobId}`, { body: 'hello 👋' })).status, 200);
  assert.equal((await b('GET', '/counts')).data.counts.messages, 1);
  assert.equal((await b('GET', `/messages/${aliceId}`)).data.messages[0].body, 'hello 👋');
  await b('POST', `/messages/${aliceId}/read`);
  assert.equal((await b('GET', '/counts')).data.counts.messages, 0); ok('chat + unread counts + read receipts');
  assert.ok((await b('GET', '/notifications')).data.notifications.length >= 1); ok('notifications');

  assert.equal((await a('POST', `/people/${bobId}/like`)).data.liked, true);
  assert.equal((await b('POST', `/people/${aliceId}/like`)).data.mutual, true); ok('likes → mutual match');

  assert.equal((await a('GET', '/admin/stats')).status, 403); ok('admin routes protected');
  await adm('POST', '/auth/login', { email: 'admin@t.io', password: 'adminpass123' });
  assert.ok((await adm('GET', '/admin/stats')).data.totals.users >= 2);
  await a('POST', '/report', { userId: bobId, reason: S0(meta), details: 'test' });
  const rep = (await adm('GET', '/admin/reports')).data.reports;
  assert.equal(rep.length, 1);
  await adm('PATCH', `/admin/reports/${rep[0].id}`, { action: 'ban' });
  assert.equal((await b('GET', '/me')).data.user, null);
  assert.equal((await client()('POST', '/auth/login', { email: 'b@t.io', password: 'password123' })).status, 403); ok('report → ban → session revoked');

  assert.equal((await a('POST', `/block/${aliceId + 5}`)).status, 404);
  console.log(`\n  ${passed} checks passed\n`);
} catch (e) {
  console.error('\n  FAILED:', e.message, '\n', e.stack?.split('\n').slice(1, 3).join('\n'));
  process.exitCode = 1;
} finally { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
function S0(m) { return m.reportReasons[0]; }
