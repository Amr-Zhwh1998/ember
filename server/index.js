import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { q, now, UPLOAD_DIR } from './db.js';
import { parseCookies, userFromToken } from './auth.js';
import { sockets, broadcast, push, counts } from './core.js';
import { api, sweepExpired } from './routes.js';
import { seedReference, seedAdmin, seedDemo } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 3000;
const prod = process.env.NODE_ENV === 'production';

seedReference(); seedAdmin(); seedDemo();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy',
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src https://fonts.gstatic.com; connect-src 'self' ws: wss:; script-src 'self'; frame-ancestors 'none'; base-uri 'self'");
  if (prod && req.path !== '/healthz' && req.headers['x-forwarded-proto'] === 'http') return res.redirect(301, `https://${req.headers.host}${req.url}`);
  next();
});

app.get('/healthz', (req, res) => res.json({ ok: true }));
app.use('/uploads', express.static(UPLOAD_DIR, {
  maxAge: '30d', immutable: true, index: false,
  setHeaders: (res) => res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox"),
}));

app.use('/api', express.json({ limit: '100kb' }), (req, res, next) => {
  req.cookies = parseCookies(req.headers.cookie);
  req.user = userFromToken(req.cookies.ember_sid);
  // CSRF defence in depth: state-changing calls must carry a custom header (cross-site forms/fetches can't without CORS preflight)
  if (!['GET', 'HEAD'].includes(req.method) && req.headers['x-ember'] !== '1') return res.status(403).json({ error: 'Bad request origin.' });
  if (req.user && now() - req.user.last_seen > 30_000) q.run('UPDATE users SET last_seen = ? WHERE id = ?', now(), req.user.id);
  next();
}, api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

app.use(express.static(PUBLIC, { maxAge: prod ? '1h' : 0, index: false }));
app.get('*', (req, res) => res.sendFile(path.join(PUBLIC, 'index.html')));

app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That file is too large.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side.' });
});

// ---------- websocket ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
server.on('upgrade', (req, socket, head) => {
  if (!req.url.startsWith('/ws')) return socket.destroy();
  const user = userFromToken(parseCookies(req.headers.cookie).ember_sid);
  if (!user) { socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return socket.destroy(); }
  wss.handleUpgrade(req, socket, head, (ws) => { ws.userId = user.id; wss.emit('connection', ws, req); });
});
wss.on('connection', (ws) => {
  const id = ws.userId;
  const first = !sockets.get(id)?.size;
  (sockets.get(id) || sockets.set(id, new Set()).get(id)).add(ws);
  q.run('UPDATE users SET last_seen = ? WHERE id = ?', now(), id);
  if (first) broadcast({ type: 'presence', id, online: true }, id);
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.type === 'typing' && Number.isInteger(m.to)) push(m.to, { type: 'typing', from: id });
  });
  ws.on('close', () => {
    const set = sockets.get(id);
    set?.delete(ws);
    if (set && !set.size) {
      sockets.delete(id);
      q.run('UPDATE users SET last_seen = ? WHERE id = ?', now(), id);
      broadcast({ type: 'presence', id, online: false });
    }
  });
});
setInterval(() => {
  for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); }
}, 30_000);
setInterval(() => { for (const id of sockets.keys()) q.run('UPDATE users SET last_seen = ? WHERE id = ?', now(), id); }, 60_000);
setInterval(sweepExpired, 10 * 60_000);
sweepExpired();

server.listen(PORT, () => console.log(`  Ember is running → http://localhost:${PORT}`));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
