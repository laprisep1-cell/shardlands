// Fuzz the inventory: thousands of random drags, swaps, equips, merges. No two items may ever overlap.
import { Game } from '../server/game.js';
import { makeItem, makeStack, makeSetItem } from '../server/loot.js';
import { addItem } from '../server/inventory.js';
import { itemSize, EQ_SLOTS } from '../shared/content.js';
import { NPCS } from '../shared/world.js';
const store = { data: {}, hash: (t) => t, get(k) { return this.data[k] || null; }, put(k, v) { this.data[k] = v; }, save() {} };
const g = new Game(store);
const p = g.join({ readyState: 1, send() {} }, { name: 'Fuzz', token: 'f'.repeat(20), cls: 1 });
p.h.legacy = true; p.x = NPCS.stash.x; p.y = NPCS.stash.y;
for (const sl of ['weapon', 'armor', 'helm', 'amulet']) { const it = makeItem(sl, 12, 1, 2); it.sockets = 2; addItem(p.h.inv, it); }
const slots = ['weapon', 'armor', 'helm', 'gloves', 'boots', 'belt', 'amulet', 'ring'];
const fill = () => { for (let i = 0; i < 25; i++) addItem(Math.random() < 0.5 ? p.h.inv : p.h.stash, Math.random() < 0.3 ? makeStack(['hp', 'mp', 'dust', 'ruby1'][i % 4], 1 + (i % 9)) : Math.random() < 0.1 ? makeSetItem('oak', 'helm', 10, 1) : makeItem(slots[i % 8], 10, i % 3 === 0 ? 0 : 1, i % 4)); };
fill();
function check(step, op) {
  for (const c of [p.h.inv, p.h.stash]) {
    for (const it of c.items) {
      const [w, h] = itemSize(it);
      if (it.gx < 0 || it.gy < 0 || it.gx + w > c.w || it.gy + h > c.h || !Number.isInteger(it.gx)) throw new Error(`out of bounds after ${step} ${JSON.stringify(op)}: ${it.name}`);
    }
    for (let i = 0; i < c.items.length; i++) for (let j = i + 1; j < c.items.length; j++) {
      const a = c.items[i], b = c.items[j], [aw, ah] = itemSize(a), [bw, bh] = itemSize(b);
      if (a.gx < b.gx + bw && a.gx + aw > b.gx && a.gy < b.gy + bh && a.gy + ah > b.gy) throw new Error(`OVERLAP after step ${step} ${JSON.stringify(op)}: ${a.name}@${a.gx},${a.gy} ${aw}x${ah} vs ${b.name}@${b.gx},${b.gy} ${bw}x${bh}`);
    }
  }
  const ids = [...p.h.inv.items, ...p.h.stash.items, ...EQ_SLOTS.map((s) => p.h.eq[s]).filter(Boolean)].map((i) => i.id);
  if (new Set(ids).size !== ids.length) throw new Error(`duplicate item after ${step} ${JSON.stringify(op)}`);
}
for (let step = 0; step < 20000; step++) {
  const all = [...p.h.inv.items, ...p.h.stash.items, ...EQ_SLOTS.map((s) => p.h.eq[s]).filter(Boolean)];
  const it = all[(Math.random() * all.length) | 0]; if (!it) { fill(); continue; }
  const r = Math.random(); let op;
  if (r < 0.6) op = { t: 'mv', id: it.id, to: Math.random() < 0.6 ? 'inv' : 'stash', x: ((Math.random() * 12) | 0) - 1, y: ((Math.random() * 9) | 0) - 1 };
  else if (r < 0.75) op = { t: 'mv', id: it.id, to: 'eq', slot: EQ_SLOTS[(Math.random() * 9) | 0] };
  else if (r < 0.85) op = { t: 'equip', id: it.id };
  else if (r < 0.92) op = { t: 'unequip', slot: EQ_SLOTS[(Math.random() * 9) | 0] };
  else if (r < 0.97) op = { t: 'transfer', id: it.id };
  else if (r < 0.975) op = { t: 'sort', where: Math.random() < 0.5 ? 'inv' : 'stash' };
  else {
    const k = (Math.random() * 7) | 0;
    if (k === 0) { const gi = makeStack(['hp', 'ruby1', 'dust'][step % 3], 1 + (step % 4)); const gr = g.dropGround(p, gi, p.x, p.y, p.h.key); op = { t: 'pick', id: gr.id }; }
    else if (k === 1) { const gi = makeItem(slots[step % 8], 12, 1, 2); const gr = g.dropGround(p, gi, p.x, p.y, p.h.key); op = { t: 'pick', id: gr.id }; }
    else if (k === 2) { p.x = NPCS.merchant.x; p.y = NPCS.merchant.y; p.h.gold = 9999; op = { t: 'buy', k: 'hp', n: 5 }; }
    else if (k === 3) { op = { t: 'salvage', id: it.id }; }
    else if (k === 4) { const gem = p.h.inv.items.find((o) => o.slot === 'gem'); const tgt = all.find((o) => o.sockets); op = gem && tgt ? { t: 'socket', gem: gem.id, item: tgt.id } : { t: 'sort', where: 'inv' }; }
    else if (k === 5) { p.x = NPCS.smith.x; p.y = NPCS.smith.y; p.h.gold = 9999; op = Math.random() < 0.5 ? { t: 'combine', kind: 'ruby1' } : { t: 'unsocket', id: it.id }; }
    else { p.x = NPCS.merchant.x; p.y = NPCS.merchant.y; p.h.gold = 9999; op = { t: 'gamble', slot: slots[step % 8] }; }
  }
  if (op.t === 'mv' || op.t === 'transfer' || op.t === 'equip') { p.x = NPCS.stash.x; p.y = NPCS.stash.y; }
  p.msgs = 0; g.handle(p, op);
  check(step, op);
}
console.log('inventory fuzz: 20000 random operations, no overlaps');
