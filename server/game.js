// Authoritative game simulation: one shared world, shared monsters, personal loot.
import { N, C, SPAWN, NPCS, NPC_RANGE, ZONE_LVL, biomeAt, solid, blocksShot, inCamp, solidForMonster, moveObj } from '../shared/world.js';
import {
  TICK, MAX_LVL, POT_PRICE, SKILL2_LVL, need, CLASSES, primaryShots, MONSTERS, SPAWNS, BOSS_LVL, monsterScale,
  heroStats, armorReduce, EQ_SLOTS, slotsFor, isStack, STACKS, FORGE, SALVAGE, INV_W, INV_H, STASH_W, STASH_H,
} from '../shared/content.js';
import { rollDrops, starterWeapon, makeItem, makeStack, sellPrice } from './loot.js';
import { addItem, findItem, removeItem, blockers, inBounds, fits, findSpot, countKind, takeKind, sortContainer } from './inventory.js';
import { Store } from './store.js';

const DT = 1 / TICK;
const PI2 = Math.PI * 2;
const rnd = Math.random;
const pick = (a) => a[(rnd() * a.length) | 0];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const r2 = (v) => Math.round(v * 100) / 100;
const NAME_RE = /^[A-Za-z0-9 _-]{2,16}$/;
const VIEW = 26, BULLET_VIEW = 30;
const GROUND_LIFE = 180, DROPPED_LIFE = 300;

export class Game {
  constructor(store) {
    this.store = store;
    this.players = new Map();
    this.enemies = new Map();
    this.eb = new Map();     // enemy bullets by id
    this.pb = [];            // player projectiles
    this.aoe = [];           // delayed area attacks
    this.ground = new Map(); // ground items
    this.nid = 1;
    this.tickN = 0;
    this.bossCd = 0;
    this.spawnT = 0;
  }
  id() { return this.nid++; }

  // ---------- connection ----------
  join(ws, m) {
    const name = String(m.name || '').trim();
    const token = String(m.token || '');
    const cls = m.cls | 0;
    if (!NAME_RE.test(name)) return this.err(ws, 'Names are 2-16 letters, numbers, spaces, - or _.');
    if (token.length < 16 || token.length > 80) return this.err(ws, 'Bad session token. Reload the page.');
    const key = name.toLowerCase();
    let h = this.store.get(key);
    if (h) {
      if (h.tokenHash !== Store.hashToken(token)) return this.err(ws, 'That name belongs to another hero. Pick a new name, or use Continue on the browser that created it.');
    } else {
      if (cls < 0 || cls > 2) return this.err(ws, 'Pick a class.');
      h = {
        name, key, tokenHash: Store.hashToken(token), cls, lvl: 1, xp: 0, gold: 25, kills: 0, deaths: 0, created: Date.now(),
        eq: { weapon: starterWeapon(cls) },
        inv: { w: INV_W, h: INV_H, items: [] },
        stash: { w: STASH_W, h: STASH_H, items: [] },
      };
      addItem(h.inv, makeStack('hp', 5));
      addItem(h.inv, makeStack('mp', 3));
      this.store.put(key, h);
    }
    for (const o of this.players.values()) if (o.h.key === key) return this.err(ws, 'That hero is already in the world.');
    const p = {
      id: this.id(), ws, h, x: SPAWN.x + (rnd() - 0.5) * 2, y: SPAWN.y + 2, ang: 0, hp: 1, mp: 1, st: null,
      lastShot: 0, cd1: 0, cd2: 0, buff: 0, dead: false, deadT: 0, lastPosT: Date.now(), ev: [], invDirty: true,
      chatT: 0, fullT: 0, msgs: 0, msgWindow: Date.now(),
    };
    this.refresh(p);
    p.hp = p.st.mhp; p.mp = p.st.mmp;
    this.players.set(p.id, p);
    ws.player = p;
    this.send(p, { t: 'welcome', id: p.id, x: p.x, y: p.y, hero: this.publicHero(h) });
    this.broadcastMsg(`${h.name} entered the realm.`, '#8fe8ff');
    return p;
  }
  leave(p) {
    if (!this.players.has(p.id)) return;
    this.players.delete(p.id);
    this.store.put(p.h.key, p.h);
    this.store.save();
    this.broadcastMsg(`${p.h.name} left.`, '#a89bc4');
  }
  publicHero(h) { const { tokenHash, ...rest } = h; return rest; }
  err(ws, m) { try { ws.send(JSON.stringify({ t: 'err', m })); } catch {} return null; }
  send(p, o) { if (p.ws.readyState === 1) p.ws.send(JSON.stringify(o)); }
  toast(p, text, col) { p.ev.push(['msg', text, col || '#fff']); }
  broadcastMsg(text, col) { for (const p of this.players.values()) this.toast(p, text, col); }
  near(x, y, r) { const out = []; for (const p of this.players.values()) if (Math.hypot(p.x - x, p.y - y) < r) out.push(p); return out; }
  evNear(x, y, r, e) { for (const p of this.near(x, y, r)) p.ev.push(e); }
  refresh(p) {
    p.st = heroStats(p.h);
    p.hp = Math.min(p.hp, p.st.mhp); p.mp = Math.min(p.mp, p.st.mmp);
    p.invDirty = true;
  }
  nearNpc(p, k) { return dist(p, NPCS[k]) < NPC_RANGE; }

  // ---------- messages ----------
  handle(p, m) {
    const now = Date.now();
    if (now - p.msgWindow > 1000) { p.msgWindow = now; p.msgs = 0; }
    if (++p.msgs > 80) return; // flood guard
    if (!m || typeof m.t !== 'string') return;
    const f = this['m_' + m.t];
    if (f) f.call(this, p, m, now);
  }

  m_in(p, m, now) {
    if (p.dead) return;
    const x = +m.x, y = +m.y;
    if (Number.isFinite(+m.ang)) p.ang = +m.ang;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const elapsed = Math.min(1, (now - p.lastPosT) / 1000);
    const allowed = p.st.spd * elapsed * 1.6 + 0.35;
    if (Math.hypot(x - p.x, y - p.y) > allowed || solid(x, y)) { this.send(p, { t: 'pos', x: p.x, y: p.y }); p.lastPosT = now; return; }
    p.x = x; p.y = y; p.lastPosT = now;
  }

  m_shoot(p, m, now) {
    if (p.dead || inCamp(p.x, p.y)) return;
    const ang = +m.ang; if (!Number.isFinite(ang)) return;
    if (now - p.lastShot < (1000 / p.st.rof) * 0.75) return;
    p.lastShot = now; p.ang = ang;
    for (const s of primaryShots(p.h.cls, p.st.weaponLeg, p.st.wt)) this.addPb(p, p.x, p.y, ang + s.da, s.bs, s.rng, s.mult, s.r, s.pierce, s.wave);
    const leg = p.st.weaponLeg === 'multishot' ? 1 : p.st.weaponLeg === 'pierce' ? 2 : 0;
    for (const o of this.near(p.x, p.y, BULLET_VIEW)) if (o !== p) o.ev.push(['pb', p.id, r2(p.x), r2(p.y), r2(ang), p.h.cls, leg, p.st.wt]);
  }
  addPb(owner, x, y, a, bs, rng, mult, r, pierce, wave) {
    this.pb.push({ owner, x, y, bx: x, by: y, a, vx: Math.cos(a) * bs, vy: Math.sin(a) * bs, t: 0, life: rng / bs, mult, r, pierce, wave, hit: null });
  }

  m_skill(p, m, now) {
    if (p.dead) return;
    const k = m.k === 2 ? 2 : 1, cls = CLASSES[p.h.cls], sk = k === 1 ? cls.s1 : cls.s2;
    if (k === 2 && p.h.lvl < SKILL2_LVL) return this.toast(p, `${sk.name} unlocks at level ${SKILL2_LVL}`, '#a89bc4');
    if (inCamp(p.x, p.y)) return this.toast(p, 'No fighting in camp', '#a89bc4');
    const cdKey = k === 1 ? 'cd1' : 'cd2';
    if (p[cdKey] > 0) return;
    const cost = Math.round(sk.cost * (p.st.legs.includes('focus') ? 0.6 : 1));
    if (p.mp < cost) return this.toast(p, 'Not enough mana', '#6f9dff');
    const ang = Number.isFinite(+m.ang) ? +m.ang : p.ang;
    p.mp -= cost;
    p[cdKey] = sk.cd * (p.st.legs.includes('echo') ? 0.6 : 1);
    let tx = p.x, ty = p.y;
    const id = cls.id;
    if (id === 'wizard' && k === 1) for (let i = 0; i < 16; i++) this.addPb(p, p.x, p.y, (i * PI2) / 16, 13, 6.5, 1.2, 0.25, false, 0);
    if (id === 'wizard' && k === 2) {
      const o = { x: p.x, y: p.y };
      for (let d = 0; d < 6; d += 0.25) { const nx = p.x + Math.cos(ang) * d, ny = p.y + Math.sin(ang) * d; if (solid(nx, ny)) break; o.x = nx; o.y = ny; }
      this.evNear(p.x, p.y, VIEW, ['fx', 'blink', r2(p.x), r2(p.y), 1]);
      p.x = o.x; p.y = o.y; p.lastPosT = now; tx = p.x; ty = p.y;
      this.send(p, { t: 'pos', x: p.x, y: p.y });
    }
    if (id === 'archer' && k === 1) for (let i = -2; i <= 2; i++) this.addPb(p, p.x, p.y, ang + i * 0.12, 19, 12, 1.6, 0.22, true, 0);
    if (id === 'archer' && k === 2) {
      const d = Math.min(9, Math.hypot((+m.tx || p.x) - p.x, (+m.ty || p.y) - p.y));
      tx = p.x + Math.cos(ang) * d; ty = p.y + Math.sin(ang) * d;
      this.aoe.push({ owner: p, x: tx, y: ty, r: 2.5, t: 0.6, mult: 4 });
    }
    if (id === 'knight' && k === 1) for (const e of this.enemies.values()) if (dist(e, p) < 3.2 + e.def.r) { e.stun = 2; this.hurtEnemy(e, p, 2.2); }
    if (id === 'knight' && k === 2) { p.hp = Math.min(p.st.mhp, p.hp + p.st.mhp * 0.25); p.buff = 5; }
    this.evNear(p.x, p.y, BULLET_VIEW, ['sk', p.id, k, p.h.cls, r2(p.x), r2(p.y), r2(ang), r2(tx), r2(ty)]);
  }

  m_hit(p, m) {
    const b = this.eb.get(m.id | 0);
    if (!b || p.dead || inCamp(p.x, p.y)) return;
    if (Math.hypot(b.x - p.x, b.y - p.y) > 2.5) return; // too far from where the server thinks it is
    this.eb.delete(b.id);
    let d = b.dmg * (1 - armorReduce(p.st.def, p.h.lvl));
    if (p.buff > 0) d *= 0.5;
    d = Math.max(1, Math.round(d));
    p.hp -= d;
    this.evNear(p.x, p.y, VIEW, ['dmgp', p.id, d]);
    if (p.hp <= 0) this.killPlayer(p, b.src);
  }

  m_pot(p, m) { this.drink(p, m.k === 'mp' ? 'mp' : 'hp'); }
  drink(p, kind, stack) {
    if (p.dead) return;
    const full = kind === 'hp' ? p.hp >= p.st.mhp : p.mp >= p.st.mmp;
    if (full) return;
    const s = stack || p.h.inv.items.filter((o) => o.kind === kind).sort((a, b) => a.n - b.n)[0];
    if (!s) return this.toast(p, kind === 'hp' ? 'No healing potions' : 'No mana potions', '#a89bc4');
    s.n--; if (s.n <= 0) removeItem(p.h.inv, s);
    const mul = p.st.legs.includes('alchemist') ? 2 : 1;
    if (kind === 'hp') p.hp = Math.min(p.st.mhp, p.hp + p.st.mhp * 0.4 * mul); else p.mp = Math.min(p.st.mmp, p.mp + p.st.mmp * 0.5 * mul);
    this.evNear(p.x, p.y, VIEW, ['fx', kind, r2(p.x), r2(p.y), 1]);
    p.invDirty = true;
  }

  m_chat(p, m, now) {
    const t = String(m.m || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 100);
    if (!t || now - p.chatT < 700) return;
    p.chatT = now;
    for (const o of this.players.values()) o.ev.push(['chat', p.id, p.h.name, t]);
  }

  // ---------- inventory ----------
  locate(p, id) {
    id = id | 0;
    let it = findItem(p.h.inv, id); if (it) return { where: 'inv', c: p.h.inv, it };
    it = findItem(p.h.stash, id); if (it) return { where: 'stash', c: p.h.stash, it };
    for (const s of EQ_SLOTS) if (p.h.eq[s] && p.h.eq[s].id === id) return { where: 'eq', slot: s, it: p.h.eq[s] };
    return null;
  }
  canEquip(p, it, slot) {
    if (!slotsFor(it.slot).includes(slot)) return false;
    if (it.slot === 'weapon' && it.cls !== p.h.cls) return false;
    return true;
  }
  stashGuard(p, loc, to) {
    if ((loc.where === 'stash' || to === 'stash') && !this.nearNpc(p, 'stash')) { this.toast(p, 'Walk to the stash chest in camp', '#a89bc4'); return false; }
    return true;
  }
  detach(p, loc) { if (loc.where === 'eq') delete p.h.eq[loc.slot]; else removeItem(loc.c, loc.it); }

  // Drag and drop: move an item to a grid cell or an equipment slot, swapping with one blocker
  m_mv(p, m) {
    const loc = this.locate(p, m.id); if (!loc) return;
    const to = m.to; const it = loc.it;
    if (!this.stashGuard(p, loc, to)) return;
    if (to === 'eq') {
      const slot = String(m.slot);
      if (!this.canEquip(p, it, slot)) return this.toast(p, it.slot === 'weapon' && it.cls !== p.h.cls ? `Only a ${CLASSES[it.cls].name} can use that` : "That doesn't go there", '#ff7a85');
      if (loc.where === 'eq' && loc.slot === slot) return;
      const old = p.h.eq[slot];
      this.detach(p, loc);
      p.h.eq[slot] = it; delete it.gx; delete it.gy;
      if (old) {
        if (loc.where === 'eq') p.h.eq[loc.slot] = old;
        else if (fits(loc.c, old, it.gxOld ?? loc.it.gx ?? -1, loc.it.gy ?? -1)) {}
        else if (!this.placeBack(loc.c, old, m._fromX, m._fromY) && addItem(p.h.inv, old) !== 0) {
          // revert
          p.h.eq[slot] = old; addItem(loc.c, it); this.refresh(p); return this.toast(p, 'No room for the swapped item', '#ff7a85');
        }
      }
      return this.refresh(p);
    }
    if (to !== 'inv' && to !== 'stash') return;
    const c = to === 'inv' ? p.h.inv : p.h.stash;
    const x = m.x | 0, y = m.y | 0;
    if (!inBounds(c, it, x, y)) return;
    const bl = blockers(c, it, x, y);
    // Merge stacks dropped on the same kind
    if (bl.length === 1 && isStack(it) && bl[0].kind === it.kind && bl[0] !== it) {
      const max = STACKS[it.kind].max, mv = Math.min(max - bl[0].n, it.n);
      if (mv <= 0) return;
      bl[0].n += mv; it.n -= mv;
      if (it.n <= 0) this.detach(p, loc);
      p.invDirty = true; return;
    }
    const srcX = it.gx, srcY = it.gy;
    if (bl.length === 0) {
      this.detach(p, loc);
      it.gx = x; it.gy = y; c.items.push(it);
      return this.refresh(p);
    }
    if (bl.length !== 1) return this.toast(p, 'Not enough room there', '#ff7a85');
    const other = bl[0];
    // Swap: the blocker goes where the dragged item came from
    if (loc.where === 'eq') {
      if (!this.canEquip(p, other, loc.slot)) return this.toast(p, "Can't swap those", '#ff7a85');
      removeItem(c, other); delete p.h.eq[loc.slot];
      it.gx = x; it.gy = y; c.items.push(it);
      p.h.eq[loc.slot] = other; delete other.gx; delete other.gy;
      return this.refresh(p);
    }
    const oldOX = other.gx, oldOY = other.gy;
    this.detach(p, loc); removeItem(c, other);
    it.gx = x; it.gy = y; c.items.push(it);
    if (fits(loc.c, other, srcX, srcY)) { other.gx = srcX; other.gy = srcY; loc.c.items.push(other); return this.refresh(p); }
    const spot = findSpot(loc.c, other);
    if (spot) { other.gx = spot.x; other.gy = spot.y; loc.c.items.push(other); return this.refresh(p); }
    // revert
    removeItem(c, it); it.gx = srcX; it.gy = srcY; loc.c.items.push(it); other.gx = oldOX; other.gy = oldOY; c.items.push(other);
    this.toast(p, 'Not enough room to swap', '#ff7a85');
  }
  placeBack(c, it, x, y) { if (Number.isInteger(x) && fits(c, it, x, y)) { it.gx = x; it.gy = y; c.items.push(it); return true; } return false; }

  // Right-click equip from backpack or stash. The replaced item drops into the freed space.
  m_equip(p, m) {
    const loc = this.locate(p, m.id); if (!loc || loc.where === 'eq') return;
    if (!this.stashGuard(p, loc)) return;
    const it = loc.it;
    if (it.slot === 'potion') return this.drink(p, it.kind, loc.where === 'inv' ? it : null);
    const slots = slotsFor(it.slot); if (!slots.length) return;
    if (it.slot === 'weapon' && it.cls !== p.h.cls) return this.toast(p, `Only a ${CLASSES[it.cls].name} can use that`, '#ff7a85');
    const slot = slots.find((s) => !p.h.eq[s]) || slots[0];
    const old = p.h.eq[slot], sx = it.gx, sy = it.gy;
    removeItem(loc.c, it); delete it.gx; delete it.gy;
    p.h.eq[slot] = it;
    if (old && !this.placeBack(loc.c, old, sx, sy) && addItem(loc.c, old) !== 0 && addItem(p.h.inv, old) !== 0) {
      p.h.eq[slot] = old; it.gx = sx; it.gy = sy; loc.c.items.push(it);
      return this.toast(p, 'No room for the swapped item', '#ff7a85');
    }
    this.refresh(p);
  }
  m_unequip(p, m) {
    const slot = String(m.slot); const it = p.h.eq[slot]; if (!it) return;
    if (addItem(p.h.inv, it) !== 0) return this.toast(p, 'Backpack is full', '#ff7a85');
    delete p.h.eq[slot]; this.refresh(p);
  }
  // Ctrl-click: send between backpack and stash
  m_transfer(p, m) {
    const loc = this.locate(p, m.id); if (!loc || loc.where === 'eq') return;
    if (!this.nearNpc(p, 'stash')) return this.toast(p, 'Walk to the stash chest in camp', '#a89bc4');
    const dest = loc.where === 'inv' ? p.h.stash : p.h.inv;
    const it = loc.it; removeItem(loc.c, it);
    const left = addItem(dest, it);
    if (left) { if (isStack(it)) it.n = left; loc.c.items.push(it); this.toast(p, 'No room', '#ff7a85'); }
    p.invDirty = true;
  }
  m_sort(p, m) {
    const c = m.where === 'stash' ? p.h.stash : p.h.inv;
    if (m.where === 'stash' && !this.nearNpc(p, 'stash')) return;
    if (!sortContainer(c)) this.toast(p, "Couldn't pack tighter, kept your layout", '#a89bc4');
    p.invDirty = true;
  }
  m_salvage(p, m) {
    const loc = this.locate(p, m.id); if (!loc || loc.where === 'eq' || isStack(loc.it)) return;
    if (!this.stashGuard(p, loc)) return;
    const it = loc.it, [mat, lo, hi] = SALVAGE[it.rarity];
    removeItem(loc.c, it);
    const n = lo + ((rnd() * (hi - lo + 1)) | 0);
    const left = addItem(loc.c, makeStack(mat, n));
    if (left) { this.dropGround(p, makeStack(mat, left), p.x, p.y, p.h.key); }
    this.toast(p, `Salvaged ${it.name}: +${n} ${STACKS[mat].name}`, '#ffd23f');
    p.invDirty = true;
  }
  m_drop(p, m) {
    const loc = this.locate(p, m.id); if (!loc || loc.where === 'eq') return;
    if (!this.stashGuard(p, loc)) return;
    removeItem(loc.c, loc.it);
    const g = this.dropGround(p, loc.it, p.x + (rnd() - 0.5), p.y + 0.6, null);
    g.by = p.h.key; g.exp = DROPPED_LIFE;
    p.invDirty = true;
  }
  m_pick(p, m) {
    const g = this.ground.get(m.id | 0);
    if (!g || p.dead || !this.canSee(p, g) || Math.hypot(g.x - p.x, g.y - p.y) > 2.4) return;
    this.pickup(p, g, true);
  }
  m_sell(p, m) {
    if (!this.nearNpc(p, 'merchant')) return this.toast(p, 'Walk to Pella the Merchant', '#a89bc4');
    const loc = this.locate(p, m.id); if (!loc || loc.where !== 'inv') return;
    const it = loc.it, price = isStack(it) ? (it.slot === 'potion' ? 5 : [2, 6, 15, 40][it.rarity]) * it.n : sellPrice(it);
    removeItem(loc.c, it); p.h.gold += price;
    this.toast(p, `Sold ${it.name} for ${price} gold`, '#ffd23f'); p.invDirty = true;
  }
  m_buy(p, m) {
    if (!this.nearNpc(p, 'merchant')) return this.toast(p, 'Walk to Pella the Merchant', '#a89bc4');
    const kind = m.k === 'mp' ? 'mp' : 'hp', qty = Math.max(1, Math.min(10, m.n | 0 || 1)), cost = POT_PRICE * qty;
    if (p.h.gold < cost) return this.toast(p, 'Not enough gold', '#ff7a85');
    const left = addItem(p.h.inv, makeStack(kind, qty));
    const bought = qty - left;
    if (!bought) return this.toast(p, 'Backpack is full', '#ff7a85');
    p.h.gold -= POT_PRICE * bought; p.invDirty = true;
    this.toast(p, `Bought ${bought} ${STACKS[kind].name}${bought > 1 ? 's' : ''}`, '#ffd23f');
  }
  m_reforge(p, m) {
    if (!this.nearNpc(p, 'smith')) return this.toast(p, 'Walk to Borin the Smith', '#a89bc4');
    const loc = this.locate(p, m.id); if (!loc || loc.where === 'stash' || isStack(loc.it)) return;
    const it = loc.it, rec = FORGE[it.rarity], gold = rec.gold(it.ilvl);
    if (countKind(p.h.inv, rec.mat) < rec.n) return this.toast(p, `Needs ${rec.n} ${STACKS[rec.mat].name}`, '#ff7a85');
    if (p.h.gold < gold) return this.toast(p, `Needs ${gold} gold`, '#ff7a85');
    takeKind(p.h.inv, rec.mat, rec.n); p.h.gold -= gold;
    const rar = Math.max(1, it.rarity);
    const n = makeItem(it.slot, it.ilvl, it.cls ?? p.h.cls, rar, it.wt);
    if (it.rarity === 3) { n.leg = it.leg; n.legDesc = it.legDesc; n.name = it.name; }
    Object.assign(it, { rarity: rar, name: n.name, base: n.base, aff: n.aff, leg: n.leg, legDesc: n.legDesc });
    if (it.rarity !== 2 && it.rarity !== 3 && rar === 1) it.name = n.name;
    this.evNear(p.x, p.y, VIEW, ['fx', 'forge', r2(NPCS.smith.x), r2(NPCS.smith.y), 1]);
    this.toast(p, `${rec.verb}d: ${it.name}`, ['#f2f2f2', '#6f9dff', '#ffd23f', '#ff8a2a'][rar]);
    this.refresh(p);
  }

  // ---------- ground loot ----------
  dropGround(p, it, x, y, owner) {
    const g = { id: this.id(), it, x, y, owner, by: null, exp: GROUND_LIFE };
    this.ground.set(g.id, g);
    return g;
  }
  canSee(p, g) { return g.owner === null || g.owner === p.h.key; }
  pickup(p, g, manual) {
    const it = g.it;
    const left = addItem(p.h.inv, it);
    if (left && (!isStack(it) || left === it.n)) {
      if (manual || Date.now() - p.fullT > 4000) { p.fullT = Date.now(); this.toast(p, 'Backpack is full', '#ff7a85'); }
      return;
    }
    if (left) { it.n = left; } else this.ground.delete(g.id);
    if (!isStack(it) || !left) this.toast(p, isStack(it) ? `+ ${it.name}` : `Picked up ${it.name}`, ['#f2f2f2', '#6f9dff', '#ffd23f', '#ff8a2a'][it.rarity || 0]);
    p.invDirty = true;
  }

  // ---------- combat ----------
  roll(p, mult) {
    const s = p.st;
    let d = (s.dmgMin + rnd() * (s.dmgMax - s.dmgMin)) * (1 + s.dmg / 100) * s.lvlMult * mult;
    const crit = rnd() < s.crit / 100;
    if (crit) d *= 1.75;
    return { d: Math.max(1, Math.round(d)), crit };
  }
  hurtEnemy(e, p, mult) {
    if (e.dead) return;
    const { d, crit } = this.roll(p, mult);
    e.hp -= d;
    e.hitBy.add(p.id);
    if (p.st.loh) p.hp = Math.min(p.st.mhp, p.hp + p.st.loh);
    if (p.st.legs.includes('vamp')) p.hp = Math.min(p.st.mhp, p.hp + d * 0.03);
    this.evNear(e.x, e.y, VIEW, ['dm', r2(e.x), r2(e.y), d, crit ? 1 : 0, p.id]);
    if (e.hp <= 0) this.killEnemy(e);
  }
  killEnemy(e) {
    e.dead = true;
    this.enemies.delete(e.id);
    this.evNear(e.x, e.y, VIEW, ['die', e.id]);
    for (const pid of e.hitBy) {
      const p = this.players.get(pid);
      if (!p || p.dead || dist(p, e) > 40) continue;
      p.h.kills++;
      this.gainXp(p, Math.round(e.xp * (1 + p.st.xp / 100)));
      const gold = Math.round(e.def.gold * (1 + e.lvl * 0.3) * (0.6 + rnd() * 0.8) * (e.elite ? 3 : 1) * (p.st.legs.includes('greed') ? 2 : 1));
      p.h.gold += gold;
      p.ev.push(['gold', r2(e.x), r2(e.y), gold]);
      const drops = rollDrops(e, p.h.cls);
      if (rnd() < 0.07 || e.def.boss) drops.push(makeStack('hp', e.def.boss ? 3 : 1));
      if (rnd() < 0.05) drops.push(makeStack('mp', 1));
      for (const it of drops) this.dropGround(p, it, e.x + (rnd() - 0.5) * 1.6, e.y + (rnd() - 0.5) * 1.6, p.h.key);
      p.invDirty = true;
    }
    if (e.def.boss) { this.bossCd = 90; this.broadcastMsg('The Hollow King has fallen!', '#ffd23f'); }
  }
  gainXp(p, n) {
    if (p.h.lvl >= MAX_LVL) return;
    p.h.xp += n;
    let up = false;
    while (p.h.lvl < MAX_LVL && p.h.xp >= need(p.h.lvl)) { p.h.xp -= need(p.h.lvl); p.h.lvl++; up = true; }
    if (p.h.lvl >= MAX_LVL) p.h.xp = 0;
    if (up) {
      this.refresh(p); p.hp = p.st.mhp; p.mp = p.st.mmp;
      this.evNear(p.x, p.y, VIEW, ['lv', p.id]);
      this.toast(p, `Level ${p.h.lvl}!${p.h.lvl === SKILL2_LVL ? ` ${CLASSES[p.h.cls].s2.name} unlocked (Q)` : ''}`, '#ffd23f');
    }
  }
  killPlayer(p, src) {
    p.dead = true; p.deadT = 4; p.hp = 0; p.h.deaths++;
    const lost = Math.floor(p.h.gold * 0.1); p.h.gold -= lost;
    this.send(p, { t: 'dead', by: src || 'something', lost });
    this.broadcastMsg(`${p.h.name} was slain by ${src || 'something'}.`, '#ff7a85');
  }

  // ---------- monsters ----------
  spawnEnemy(type, x, y, lvl, elite) {
    const def = MONSTERS[type], sc = monsterScale(type, lvl, elite);
    const e = { id: this.id(), type, def, x, y, lvl, elite, hp: sc.hp, mhp: sc.hp, dmg: sc.dmg, xp: sc.xp, t: rnd() * 1.5, wt: 0, dir: rnd() * PI2, ph: rnd() * PI2, stun: 0, t1: 1, t2: 2, hitBy: new Set() };
    this.enemies.set(e.id, e);
    return e;
  }
  manageSpawns() {
    const plist = [...this.players.values()].filter((p) => !p.dead);
    for (const e of this.enemies.values()) {
      if (e.def.boss) { if (!plist.some((p) => Math.hypot(p.x - C, p.y - C) < 50)) this.enemies.delete(e.id); continue; }
      if (!plist.some((p) => dist(p, e) < 40)) this.enemies.delete(e.id);
    }
    if (this.bossCd > 0) this.bossCd -= 1;
    const hasBoss = [...this.enemies.values()].some((e) => e.def.boss);
    if (!hasBoss && this.bossCd <= 0 && plist.some((p) => Math.hypot(p.x - C, p.y - C) < 24)) {
      this.spawnEnemy('boss', C + 0.5, C + 0.5, BOSS_LVL, false);
      this.broadcastMsg('The Hollow King awakens…', '#ff4a5a');
    }
    if (this.enemies.size > 500) return;
    for (const p of plist) {
      let near = 0;
      for (const e of this.enemies.values()) if (dist(e, p) < 22) near++;
      if (near >= 16) continue;
      for (let tries = 0; tries < 6; tries++) {
        const a = rnd() * PI2, r = 14 + rnd() * 8, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r, b = biomeAt(x, y);
        if (solidForMonster(x, y) || !SPAWNS[b]) continue;
        const type = pick(SPAWNS[b]), [lo, hi] = ZONE_LVL[b], lvl = lo + ((rnd() * (hi - lo + 1)) | 0);
        const elite = rnd() < 0.08;
        const n = elite ? 3 : type === 'slime' || type === 'bat' ? 2 + ((rnd() * 2) | 0) : 1;
        for (let k = 0; k < n; k++) {
          const sx = x + (rnd() - 0.5) * 2, sy = y + (rnd() - 0.5) * 2;
          if (!solidForMonster(sx, sy)) this.spawnEnemy(type, sx, sy, lvl, elite);
        }
        break;
      }
    }
  }
  eShot(e, a, bs, col, dmgMul = 1, size = 4) {
    const b = { id: this.id(), x: e.x, y: e.y, vx: Math.cos(a) * bs, vy: Math.sin(a) * bs, t: 0, life: 9 / bs, dmg: Math.round(e.dmg * dmgMul), src: (e.elite ? 'Champion ' : '') + e.def.name };
    this.eb.set(b.id, b);
    this.evNear(e.x, e.y, BULLET_VIEW, ['eb', b.id, r2(e.x), r2(e.y), r2(a), bs, col, size]);
  }
  eRing(e, n, bs, col, off = 0, mul = 1) { for (let k = 0; k < n; k++) this.eShot(e, off + (k * PI2) / n, bs, col, mul); }
  target(e, range) {
    let best = null, bd = range;
    for (const p of this.players.values()) {
      if (p.dead || inCamp(p.x, p.y)) continue;
      const d = dist(p, e); if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  updEnemy(e) {
    const d = e.def;
    if (e.stun > 0) { e.stun -= DT; return; }
    const P = this.target(e, d.boss ? 22 : 13);
    if (d.boss) return this.bossAI(e, P);
    let mx = 0, my = 0, dx = 0, dy = 0, dd = 99, ap = 0;
    if (P) { dx = P.x - e.x; dy = P.y - e.y; dd = Math.hypot(dx, dy) || 0.01; ap = Math.atan2(dy, dx); }
    if (!P || d.ai === 'wander') {
      e.wt -= DT; if (e.wt <= 0) { e.wt = 1 + rnd() * 2; e.dir = rnd() * PI2; }
      mx = Math.cos(e.dir) * 0.6; my = Math.sin(e.dir) * 0.6;
      if (P && dd > 3) { mx += (dx / dd) * 0.6; my += (dy / dd) * 0.6; }
    } else if (d.ai === 'chase') { if (dd > 2.5) { mx = dx / dd; my = dy / dd; } }
    else if (d.ai === 'orbit') { const o = ap + (Math.PI / 2) * (e.ph > Math.PI ? 1 : -1); mx = Math.cos(o) + (dx / dd) * (dd - 4) * 0.4; my = Math.sin(o) + (dy / dd) * (dd - 4) * 0.4; }
    else if (d.ai === 'kite') { const s = dd < 5.5 ? -1 : dd > 7 ? 1 : 0; mx = (dx / dd) * s + Math.cos(ap + 1.57) * 0.4; my = (dy / dd) * s + Math.sin(ap + 1.57) * 0.4; }
    const l = Math.max(1, Math.hypot(mx, my)), sp = d.spd * (e.elite ? 1.15 : 1);
    if (moveObj(e, (mx / l) * sp * DT, (my / l) * sp * DT, d.r * 0.8, solidForMonster)) e.dir = rnd() * PI2;
    if (!P || dd > 11) return;
    e.t -= DT; if (e.t > 0) return;
    const s = d.sh; e.t = s.t * (0.85 + rnd() * 0.3) * (e.elite ? 0.8 : 1);
    if (s.k === 'aim') for (let i = 0; i < s.n; i++) this.eShot(e, ap + (i - (s.n - 1) / 2) * s.sp, s.bs * (1 + (s.n > 3 ? i * 0.04 : 0)), s.col);
    else if (s.k === 'ring') this.eRing(e, s.n, s.bs, s.col, (e.ph += 0.3));
    else { e.ph += 0.42; for (let i = 0; i < s.n; i++) this.eShot(e, e.ph + (i * PI2) / s.n, s.bs, s.col); }
  }
  bossAI(e, P) {
    const f = e.hp / e.mhp; e.t1 -= DT; e.t2 -= DT;
    if (Math.hypot(e.x - C, e.y - C) > 9) { e.x += (C - e.x) * DT; e.y += (C - e.y) * DT; }
    if (!P) return;
    const dx = P.x - e.x, dy = P.y - e.y, dd = Math.hypot(dx, dy), ap = Math.atan2(dy, dx), want = f > 0.33 ? 5 : 1.5;
    const s = dd > want ? 1 : -0.5, sp = e.def.spd * (f < 0.33 ? 1.6 : 1);
    moveObj(e, Math.cos(ap) * s * sp * DT, Math.sin(ap) * s * sp * DT, 0.8, solidForMonster);
    if (dd > 16) return;
    if (f > 0.66) {
      if (e.t1 <= 0) { e.t1 = 1.5; this.eRing(e, 24, 4.5, '#c58cff', (e.ph += 0.13)); }
      if (e.t2 <= 0) { e.t2 = 0.9; for (let k = -1; k <= 1; k++) this.eShot(e, ap + k * 0.18, 8, '#ffd23f'); }
    } else if (f > 0.33) {
      if (e.t1 <= 0) { e.t1 = 0.1; e.ph += 0.23; for (let k = 0; k < 4; k++) this.eShot(e, e.ph + (k * Math.PI) / 2, 5.5, '#ff4a8a', 0.8); }
      if (e.t2 <= 0) { e.t2 = 2.2; this.eRing(e, 32, 3.6, '#7fe0ff'); }
    } else {
      if (e.t1 <= 0) { e.t1 = 0.08; e.ph += 0.31; for (let k = 0; k < 3; k++) { this.eShot(e, e.ph + (k * PI2) / 3, 6, '#ff4a5a', 0.8); this.eShot(e, -e.ph + (k * PI2) / 3, 4.5, '#ffd23f', 0.7); } }
      if (e.t2 <= 0) { e.t2 = 1.2; for (let k = -2; k <= 2; k++) this.eShot(e, ap + k * 0.14, 10, '#ffffff', 1.2); }
    }
  }

  // ---------- tick ----------
  tick() {
    this.tickN++;
    if (++this.spawnT >= TICK) { this.spawnT = 0; this.manageSpawns(); }

    for (const p of this.players.values()) {
      if (p.dead) {
        p.deadT -= DT;
        if (p.deadT <= 0) { p.dead = false; p.hp = p.st.mhp; p.mp = p.st.mmp; p.x = SPAWN.x; p.y = SPAWN.y + 2; p.lastPosT = Date.now(); this.send(p, { t: 'pos', x: p.x, y: p.y, respawn: 1 }); }
        continue;
      }
      const camp = inCamp(p.x, p.y);
      p.hp = Math.min(p.st.mhp, p.hp + (1 + p.h.lvl * 0.2 + (p.st.legs.includes('regen') ? p.st.mhp * 0.02 : 0) + (camp ? p.st.mhp * 0.25 : 0)) * DT);
      p.mp = Math.min(p.st.mmp, p.mp + (p.st.mpr + p.h.lvl * 0.1 + (camp ? 20 : 0)) * DT);
      p.cd1 = Math.max(0, p.cd1 - DT); p.cd2 = Math.max(0, p.cd2 - DT); p.buff = Math.max(0, p.buff - DT);
    }

    for (const e of this.enemies.values()) this.updEnemy(e);

    for (const [id, b] of this.eb) {
      b.t += DT; b.x += b.vx * DT; b.y += b.vy * DT;
      if (b.t > b.life || blocksShot(b.x, b.y) || inCamp(b.x, b.y)) this.eb.delete(id);
    }

    for (let i = this.pb.length - 1; i >= 0; i--) {
      const b = this.pb[i]; let dead = false;
      for (let sub = 0; sub < 2 && !dead; sub++) {
        b.t += DT / 2; b.bx += (b.vx * DT) / 2; b.by += (b.vy * DT) / 2;
        if (b.wave) { const o = Math.sin(b.t * 22) * 0.28 * b.wave; b.x = b.bx - Math.sin(b.a) * o; b.y = b.by + Math.cos(b.a) * o; } else { b.x = b.bx; b.y = b.by; }
        if (b.t > b.life || blocksShot(b.x, b.y) || !this.players.has(b.owner.id)) { dead = true; break; }
        for (const e of this.enemies.values()) {
          if (Math.hypot(b.x - e.x, b.y - e.y) > e.def.r + b.r) continue;
          if (b.hit && b.hit.has(e.id)) continue;
          this.hurtEnemy(e, b.owner, b.mult);
          if (b.pierce) (b.hit || (b.hit = new Set())).add(e.id); else { dead = true; break; }
        }
      }
      if (dead) this.pb.splice(i, 1);
    }

    for (let i = this.aoe.length - 1; i >= 0; i--) {
      const a = this.aoe[i]; a.t -= DT;
      if (a.t > 0) continue;
      this.aoe.splice(i, 1);
      if (!this.players.has(a.owner.id)) continue;
      for (const e of [...this.enemies.values()]) if (Math.hypot(e.x - a.x, e.y - a.y) < a.r + e.def.r) this.hurtEnemy(e, a.owner, a.mult);
    }

    for (const [id, g] of this.ground) {
      g.exp -= DT;
      if (g.exp <= 0) { this.ground.delete(id); continue; }
      // Potions and materials that are yours are picked up just by walking over them
      if (g.owner && isStack(g.it)) for (const p of this.players.values()) if (!p.dead && p.h.key === g.owner && Math.hypot(p.x - g.x, p.y - g.y) < 0.9) this.pickup(p, g, false);
    }

    this.snapshot();
    if (this.tickN % (TICK * 30) === 0) this.saveAll();
  }

  snapshot() {
    const sendGround = this.tickN % 4 === 0;
    for (const p of this.players.values()) {
      const pl = [];
      for (const o of this.players.values()) if (Math.hypot(o.x - p.x, o.y - p.y) < 40) {
        pl.push([o.id, r2(o.x), r2(o.y), r2(o.ang), o.h.cls, o.h.lvl, Math.round((o.hp / o.st.mhp) * 100), o.h.name, o.dead ? 1 : 0, o.buff > 0 ? 1 : 0]);
      }
      const en = [];
      for (const e of this.enemies.values()) if (Math.abs(e.x - p.x) < VIEW && Math.abs(e.y - p.y) < VIEW) {
        en.push([e.id, e.type, r2(e.x), r2(e.y), Math.round((e.hp / e.mhp) * 100), e.elite ? 1 : 0, e.lvl, e.stun > 0 ? 1 : 0]);
      }
      const msg = { t: 's', pl, en, ev: p.ev, me: [Math.ceil(p.hp), p.st.mhp, Math.floor(p.mp), p.st.mmp, p.h.xp, need(p.h.lvl), p.h.lvl, p.h.gold, r2(p.cd1), r2(p.cd2), r2(p.buff)] };
      if (sendGround) {
        const gr = [];
        for (const g of this.ground.values()) if (this.canSee(p, g) && Math.abs(g.x - p.x) < 20 && Math.abs(g.y - p.y) < 20) {
          gr.push([g.id, r2(g.x), r2(g.y), g.it.rarity || 0, g.it.n ? `${g.it.name} x${g.it.n}` : g.it.name, g.it.slot, g.it.kind || g.it.wt || '', g.it.tier || 0, g.it.leg || '']);
        }
        msg.gr = gr;
      }
      if (p.invDirty) {
        p.invDirty = false;
        msg.inv = { inv: p.h.inv, stash: p.h.stash, eq: p.h.eq, st: p.st };
      }
      this.send(p, msg);
      p.ev = [];
    }
  }

  saveAll() {
    for (const p of this.players.values()) this.store.put(p.h.key, p.h);
    this.store.save();
  }
}
