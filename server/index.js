// Shardlands server: serves the client files and runs the shared world over WebSockets.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import crypto from 'node:crypto';
import { Game } from './game.js';
import { Store } from './store.js';
import { TICK } from '../shared/content.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8080;
const DATA = process.env.DATA_FILE || path.join(ROOT, 'data', 'players.json');
const ENGINE = new Set(['game.js', 'loot.js', 'inventory.js']);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };

// Static files: /shared/* from shared/, everything else from public/
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (url === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end(`ok ${game.players.size} online`); }
  // The browser also loads the (Node-free) game engine for solo play: /server/{game,loot,inventory}.js
  if (url.startsWith('/server/') && !ENGINE.has(url.slice('/server/'.length))) { res.writeHead(404); return res.end(); }
  const dir = url.startsWith('/shared/') ? 'shared' : url.startsWith('/server/') ? 'server' : null;
  const base = dir ? path.join(ROOT, dir) : path.join(ROOT, 'public');
  const rel = dir ? url.slice(dir.length + 2) : url === '/' ? 'index.html' : url.slice(1);
  const file = path.resolve(base, rel);
  if (!file.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
});

const store = new Store(DATA);
// HERO_SECRET signs hero backups kept in players' browsers. Keep it stable across deploys
// (render.yaml generates one). Without it, backups are disabled.
const SECRET = process.env.HERO_SECRET || '';
const sign = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('hex');
const verify = (data, sig) => typeof sig === 'string' && sig.length === 64 && crypto.timingSafeEqual(Buffer.from(sign(data), 'hex'), Buffer.from(sig, 'hex'));
const game = new Game(store, { eventDelay: Number(process.env.EVENT_DELAY) || 0, ...(SECRET ? { sign, verify } : {}) });
if (!SECRET) console.log('HERO_SECRET not set: browser backups disabled');
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 512 * 1024 });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!ws.player) { if (m && m.t === 'join') game.join(ws, m); return; }
    try { game.handle(ws.player, m); } catch (e) { console.error('handler error', e); }
  });
  ws.on('close', () => { if (ws.player) game.leave(ws.player); });
});

// Drop dead connections
setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); } }, 15000);

let last = Date.now(), acc = 0;
setInterval(() => {
  const now = Date.now(); acc += now - last; last = now;
  let steps = 0;
  while (acc >= 1000 / TICK && steps < 4) {
    acc -= 1000 / TICK; steps++;
    try { game.tick(); } catch (e) { console.error('tick error', e); }
  }
  if (steps === 4) acc = 0;
}, 1000 / TICK / 2);

const shutdown = () => { game.saveAll(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, () => console.log(`Shardlands running on http://localhost:${PORT}`));
