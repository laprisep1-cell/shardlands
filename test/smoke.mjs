// Smoke test: starts the server, joins two bots, walks north, fights, checks XP/loot/inventory flow.
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import fs from 'node:fs';
import { SPAWN, solid } from '../shared/world.js';

const PORT = 18000 + ((Math.random() * 1000) | 0);
const DATA = `/tmp/shard-test-${PORT}.json`;
const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, DATA_FILE: DATA }, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => srv.stdout.once('data', r));
const fail = (m) => { console.error('FAIL:', m); srv.kill(); process.exit(1); };

function bot(name, cls) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const b = { ws, name, x: 0, y: 0, snaps: 0, inv: null, me: null, en: [], gr: [], dmg: 0, others: new Set(), chats: [], send: (o) => ws.send(JSON.stringify(o)) };
  ws.on('open', () => b.send({ t: 'join', name, token: 'tok-' + name + '-0123456789abcdef', cls }));
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.t === 'err') fail(name + ': ' + m.m);
    if (m.t === 'welcome') { b.id = m.id; b.x = m.x; b.y = m.y; }
    if (m.t === 'pos') { b.x = m.x; b.y = m.y; }
    if (m.t === 's') {
      b.snaps++; b.me = m.me; b.en = m.en; if (m.gr) b.gr = m.gr; if (m.inv) b.inv = m.inv;
      for (const p of m.pl) if (p[0] !== b.id) b.others.add(p[7]);
      for (const e of m.ev) { if (e[0] === 'dm' && e[5] === b.id) b.dmg += e[3]; if (e[0] === 'chat') b.chats.push(e[3]); }
    }
  });
  return b;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const a = bot('Alice', 0), c = bot('Corwin', 2);
await wait(800);
if (!a.id || !c.id) fail('join');
if (!a.others.has('Corwin')) fail('players do not see each other');
a.send({ t: 'chat', m: 'hello realm' }); await wait(300);
if (!c.chats.includes('hello realm')) fail('chat');
if (!a.inv || a.inv.eq.weapon.wt !== 'staff') fail('starter weapon');

// Walk north out of camp at legal speed
for (let i = 0; i < 60; i++) {
  for (const b of [a, c]) { const ny = b.y - 0.25; if (!solid(b.x, ny)) b.y = ny; b.send({ t: 'in', x: b.x, y: b.y, ang: -1.57 }); }
  await wait(60);
}
console.log('positions', a.x.toFixed(1), a.y.toFixed(1), 'enemies seen', a.en.length);
// Fight: shoot at nearest enemy for a while
const t0 = Date.now();
while (Date.now() - t0 < 12000) {
  for (const b of [a, c]) {
    const e = b.en.slice().sort((p, q) => Math.hypot(p[2] - b.x, p[3] - b.y) - Math.hypot(q[2] - b.x, q[3] - b.y))[0];
    if (e) {
      const d = Math.hypot(e[2] - b.x, e[3] - b.y);
      if (d > 4) { const ang = Math.atan2(e[3] - b.y, e[2] - b.x), nx = b.x + Math.cos(ang) * 0.2, ny = b.y + Math.sin(ang) * 0.2; if (!solid(nx, ny)) { b.x = nx; b.y = ny; } }
      b.send({ t: 'in', x: b.x, y: b.y }); b.send({ t: 'shoot', ang: Math.atan2(e[3] - b.y, e[2] - b.x) });
    }
  }
  await wait(60);
}
console.log('Alice dmg', a.dmg, 'xp', a.me[4], 'lvl', a.me[6], 'gold', a.me[7], 'ground', a.gr.length);
console.log('Corwin dmg', c.dmg, 'xp', c.me[4], 'lvl', c.me[6], 'gold', c.me[7], 'ground', c.gr.length);
if (a.dmg <= 0 || c.dmg <= 0) fail('no damage dealt');
if (a.me[4] <= 0 && a.me[6] <= 1) fail('no xp gained');

// Inventory: pick up anything nearby by walking to it
for (const g of a.gr.slice(0, 3)) {
  for (let i = 0; i < 40 && Math.hypot(g[1] - a.x, g[2] - a.y) > 1.5; i++) {
    const ang = Math.atan2(g[2] - a.y, g[1] - a.x), nx = a.x + Math.cos(ang) * 0.25, ny = a.y + Math.sin(ang) * 0.25;
    if (!solid(nx, ny)) { a.x = nx; a.y = ny; } a.send({ t: 'in', x: a.x, y: a.y }); await wait(55);
  }
  a.send({ t: 'pick', id: g[0] }); await wait(150);
}
const items = a.inv.inv.items;
console.log('Alice backpack:', items.map((i) => `${i.name}${i.n ? ' x' + i.n : ''} @${i.gx},${i.gy}`).join(' | '));
// Move a potion stack to a new cell
const pot = items.find((i) => i.kind === 'hp');
a.send({ t: 'mv', id: pot.id, to: 'inv', x: 9, y: 5 }); await wait(250);
const moved = a.inv.inv.items.find((i) => i.id === pot.id);
if (!moved || moved.gx !== 9 || moved.gy !== 5) fail('drag move');
a.send({ t: 'sort', where: 'inv' }); await wait(250);
const gear = a.inv.inv.items.find((i) => i.slot !== 'potion' && i.slot !== 'mat');
if (gear) { a.send({ t: 'salvage', id: gear.id }); await wait(250); console.log('after salvage:', a.inv.inv.items.map((i) => i.name + (i.n ? ' x' + i.n : '')).join(', ')); }
a.ws.close(); c.ws.close(); await wait(300);
srv.kill('SIGTERM'); await wait(300);
const saved = JSON.parse(fs.readFileSync(DATA, 'utf8'));
if (!saved.alice || !saved.corwin) fail('persistence');
console.log('PASS');
process.exit(0);
