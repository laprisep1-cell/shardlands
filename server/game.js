// Authoritative game simulation: one shared world, shared monsters, personal loot.
import { N, C, SPAWN, NPCS, NPC_RANGE, ZONE, ZONE_LVL, LAIRS, SHRINES, WAYPOINTS, RIFTS, inRift, biomeAt, solid, blocksShot, inCamp, solidForMonster, moveObj } from '../shared/world.js';
import {
  TICK, MAX_LVL, POT_PRICE, SKILL2_LVL, SKILL3_LVL, need, CLASSES, primaryShots, MONSTERS, SPAWNS, PACKS, monsterScale,
  heroStats, armorReduce, EQ_SLOTS, slotsFor, isStack, STACKS, FORGE, SALVAGE, INV_W, INV_H, STASH_W, STASH_H,
  ATTRS, pointsLeft, respecCost, ELITE_AFFIXES, SHRINE_TYPES, BUFF_TIME, RARITY_COL, SELL_MULT, combineCost, unsocketCost,
  GAMBLE_SLOTS, gamblePrice, QUESTS, QUEST_BY_ID, UNLOCKS, isUnlocked, unlockList, PARA_XP, RIFT_TIME, riftLevel, riftHpMul, riftCost, PETS, MAX_SOCKETS, punchCost, ACHIEVEMENTS,
} from '../shared/content.js';
import { rollDrops, starterWeapon, makeItem, makeStack, sellPrice, rollCache, rollSetItem, rollGem, rollRarity, rollSlot } from './loot.js';
import { addItem, findItem, removeItem, blockers, inBounds, fits, findSpot, countKind, takeKind, sortContainer } from './inventory.js';

const DT = 1 / TICK;
const PI2 = Math.PI * 2;
const rnd = Math.random;
const pick = (a) => a[(rnd() * a.length) | 0];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const r2 = (v) => Math.round(v * 100) / 100;
const NAME_RE = /^[A-Za-z0-9 _-]{2,16}$/;
const VIEW = 26, BULLET_VIEW = 30;
const GROUND_LIFE = 180, DROPPED_LIFE = 300;
// 0 at a zone's outer edge, 1 at its inner edge: monsters get tougher as you push toward the centre
const ZONE_RING = { 1: [0.93, 0.82], 2: [0.82, 0.56], 3: [0.56, 0.3], 4: [0.3, 0.1], 5: [0.1, 0] };
function zoneDepth(x, y, b) { const [o, i] = ZONE_RING[b] || [1, 0], d = Math.hypot(x - C, y - C) / C; return Math.max(0, Math.min(1, (o - d) / (o - i))); }

export class Game {
  constructor(store, opts = {}) {
    this.store = store;
    this.opts = opts;       // opts.sign / opts.verify: signed hero backups (online server only)
    this.players = new Map();
    this.enemies = new Map();
    this.eb = new Map();     // enemy bullets by id
    this.pb = [];            // player projectiles
    this.aoe = [];           // delayed area attacks
    this.ground = new Map(); // ground items
    this.parties = new Map();
    this.lairCd = {};        // boss type -> seconds until it can respawn
    this.shrines = SHRINES.map((sh) => ({ ...sh, cd: 0 }));
    this.event = null;       // the current Shard Meteor event
    this.eventT = opts.eventDelay || 90; // seconds until the next one
    this.lb = [];            // Hall of Heroes
    this.rifts = new Map();  // arena id -> running rift
    this.nid = 1;
    this.tickN = 0;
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
    // The server lost this hero (e.g. a redeploy wiped the disk): restore it from the browser's signed backup
    if (!h && m.backup && this.opts.verify) {
      try {
        const { data, sig } = m.backup;
        if (typeof data === 'string' && this.opts.verify(data, sig)) {
          const bh = JSON.parse(data);
          if (bh.key === key && bh.tokenHash === this.store.hash(token)) { h = bh; this.store.put(key, h); this.restored = key; }
        }
      } catch {}
    }
    if (h) {
      if (h.tokenHash !== this.store.hash(token)) return this.err(ws, 'That name belongs to another hero. Pick a new name, or use Continue on the browser that created it.');
    } else {
      if (cls < 0 || cls > 2) return this.err(ws, 'Pick a class.');
      h = {
        quests: { active: {}, done: [] },
        name, key, tokenHash: this.store.hash(token), cls, lvl: 1, xp: 0, gold: 25, kills: 0, deaths: 0, created: Date.now(),
        eq: { weapon: starterWeapon(cls) },
        inv: { w: INV_W, h: INV_H, items: [] },
        stash: { w: STASH_W, h: STASH_H, items: [] },
      };
      addItem(h.inv, makeStack('hp', 8));
      addItem(h.inv, makeStack('mp', 3));
      this.store.put(key, h);
    }
    for (const o of this.players.values()) if (o.h.key === key) return this.err(ws, 'That hero is already in the world.');
    this.splitStacks(h);
    h.attr ||= { might: 0, agi: 0, vit: 0, spirit: 0 };
    h.wps ||= ['camp'];
    h.bounties ||= [];
    h.stats ||= {}; h.stats.bosses ||= {}; for (const k of ['goblins', 'events', 'gambles', 'socketed']) h.stats[k] ||= 0;
    h.ach ||= []; h.para ||= 0; h.pets ||= []; h.riftMax ||= 0;
    if (!h.quests) { h.quests = { active: {}, done: [] }; h.legacy = true; } // made before quests existed: keep every feature
    while (h.bounties.length < 3) h.bounties.push(this.genBounty(h));
    const p = {
      id: this.id(), ws, h, x: SPAWN.x + (rnd() - 0.5) * 2, y: SPAWN.y + 2, ang: 0, hp: 1, mp: 1, st: null,
      lastShot: 0, cd1: 0, cd2: 0, buff: 0, dead: false, deadT: 0, lastPosT: Date.now(), ev: [], invDirty: true,
      chatT: 0, fullT: 0, msgs: 0, msgWindow: Date.now(), party: null, invites: new Map(), tpCd: 0,
      cd3: 0, spin: 0, spinT: 0, buffs: {}, nearWp: null, rift: null,
    };
    this.refresh(p);
    p.hp = p.st.mhp; p.mp = p.st.mmp;
    this.players.set(p.id, p);
    ws.player = p;
    this.send(p, { t: 'welcome', id: p.id, x: p.x, y: p.y, hero: this.publicHero(h) });
    this.broadcastMsg(`${h.name} entered the realm.`, '#8fe8ff');
    if (this.restored === key) { this.toast(p, 'Your hero was restored from this browser\'s backup.', '#7fe06a'); this.restored = null; }
    this.backup(p);
    return p;
  }
  leave(p) {
    if (!this.players.has(p.id)) return;
    this.leaveParty(p);
    if (p.rift) this.leaveRift(p, true);
    this.players.delete(p.id);
    this.store.put(p.h.key, p.h);
    this.store.save();
    this.broadcastMsg(`${p.h.name} left.`, '#a89bc4');
  }
  // Older saves may hold stacks above the current max: split them into extra stacks where they fit
  splitStacks(h) {
    for (const c of [h.inv, h.stash]) {
      for (const it of c.items.filter((o) => isStack(o) && o.n > STACKS[o.kind].max)) {
        const max = STACKS[it.kind].max;
        while (it.n > max) {
          const extra = makeStack(it.kind, Math.min(max, it.n - max)), n = extra.n;
          const spot = findSpot(c, extra);
          if (!spot) break;
          extra.gx = spot.x; extra.gy = spot.y; c.items.push(extra); it.n -= n;
        }
      }
    }
  }
  // Send the browser a signed copy of the hero. Only the server knows the key, so it can't be edited.
  backup(p) {
    if (!this.opts.sign) return;
    const data = JSON.stringify(p.h);
    this.send(p, { t: 'backup', key: p.h.key, data, sig: this.opts.sign(data) });
  }
  publicHero(h) { const { tokenHash, ...rest } = h; return rest; }
  err(ws, m) { try { ws.send(JSON.stringify({ t: 'err', m })); } catch {} return null; }
  send(p, o) { if (p.ws.readyState === 1) p.ws.send(JSON.stringify(o)); }
  toast(p, text, col) { p.ev.push(['msg', text, col || '#fff']); }
  broadcastMsg(text, col) { for (const p of this.players.values()) this.toast(p, text, col); }
  near(x, y, r) { const out = []; for (const p of this.players.values()) if (Math.hypot(p.x - x, p.y - y) < r) out.push(p); return out; }
  evNear(x, y, r, e) { for (const p of this.near(x, y, r)) p.ev.push(e); }
  refresh(p) {
    p.st = heroStats(p.h, p.buffs || {});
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
  addPb(owner, x, y, a, bs, rng, mult, r, pierce, wave, explode = null) {
    this.pb.push({ owner, x, y, bx: x, by: y, a, vx: Math.cos(a) * bs, vy: Math.sin(a) * bs, t: 0, life: rng / bs, mult, r, pierce, wave, hit: null, explode });
  }
  explode(owner, x, y, ex) {
    for (const e of [...this.enemies.values()]) if (Math.hypot(e.x - x, e.y - y) < ex.r + e.def.r) this.hurtEnemy(e, owner, ex.mult);
    this.evNear(x, y, VIEW, ['fx', 'boom', r2(x), r2(y), ex.r]);
  }

  m_skill(p, m, now) {
    if (p.dead) return;
    const k = m.k === 3 ? 3 : m.k === 2 ? 2 : 1, cls = CLASSES[p.h.cls], sk = cls['s' + k];
    if (k === 2 && p.h.lvl < SKILL2_LVL) return this.toast(p, `${sk.name} unlocks at level ${SKILL2_LVL}`, '#a89bc4');
    if (k === 3 && p.h.lvl < SKILL3_LVL) return this.toast(p, `${sk.name} unlocks at level ${SKILL3_LVL}`, '#a89bc4');
    if (inCamp(p.x, p.y)) return this.toast(p, 'No fighting in camp', '#a89bc4');
    const cdKey = 'cd' + k;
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
    if (k === 3 && (id === 'wizard')) {
      const d = Math.min(9, Math.hypot((+m.tx || p.x) - p.x, (+m.ty || p.y) - p.y));
      tx = p.x + Math.cos(ang) * d; ty = p.y + Math.sin(ang) * d;
      this.aoe.push({ owner: p, x: tx, y: ty, r: 3, t: 0.8, mult: 6, fx: 'meteor' });
    }
    if (k === 3 && id === 'archer') this.addPb(p, p.x, p.y, ang, 14, 10, 2.5, 0.3, false, 0, { r: 2.6, mult: 4 });
    if (k === 3 && id === 'knight') { p.spin = 3; p.spinT = 0; }
    this.evNear(p.x, p.y, BULLET_VIEW, ['sk', p.id, k, p.h.cls, r2(p.x), r2(p.y), r2(ang), r2(tx), r2(ty)]);
  }

  m_hit(p, m) {
    const b = this.eb.get(m.id | 0);
    if (!b || p.dead || inCamp(p.x, p.y)) return;
    if (Math.hypot(b.x - p.x, b.y - p.y) > 2.5) return; // too far from where the server thinks it is
    this.eb.delete(b.id);
    let d = b.dmg * (1 - armorReduce(p.st.def, p.h.lvl));
    if (p.buff > 0) d *= 0.5;
    d *= 1 - (p.st.dr || 0);
    d = Math.max(1, Math.round(d));
    const src = this.enemies.get(b.eid);
    if (src && src.aff && src.aff.includes('vampiric')) src.hp = Math.min(src.mhp, src.hp + d * 3);
    p.hp -= d; p.hurtAt = Date.now();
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
    if (t.startsWith('/p ')) {
      if (!p.party) return this.toast(p, 'You are not in a party', '#a89bc4');
      for (const id of p.party.members) { const o = this.players.get(id); if (o) o.ev.push(['chat', p.id, p.h.name, t.slice(3), 'p']); }
      return;
    }
    if (t.startsWith('/w ')) {
      const rest = t.slice(3), o = [...this.players.values()].filter((x) => rest.toLowerCase().startsWith(x.h.key + ' ')).sort((a, b) => b.h.key.length - a.h.key.length)[0];
      if (!o) return this.toast(p, 'Whisper who? /w Name message', '#a89bc4');
      const msg = rest.slice(o.h.key.length + 1);
      o.ev.push(['chat', p.id, p.h.name, msg, 'w']); if (o !== p) p.ev.push(['chat', p.id, `to ${o.h.name}`, msg, 'w']);
      return;
    }
    for (const o of this.players.values()) o.ev.push(['chat', p.id, p.h.name, t]);
  }

  // ---------- parties (up to 4; shared XP and loot rolls nearby; teleport to members) ----------
  findByName(n) { n = String(n || '').trim().toLowerCase(); for (const o of this.players.values()) if (o.h.key === n) return o; return null; }
  partyMsg(party, text, col) { for (const id of party.members) { const o = this.players.get(id); if (o) this.toast(o, text, col); } }
  m_pinv(p, m) {
    const t = m.id ? this.players.get(m.id | 0) : this.findByName(m.name);
    if (!t) return this.toast(p, 'No hero by that name is online', '#a89bc4');
    if (t === p) return;
    if (p.party && p.party === t.party) return this.toast(p, `${t.h.name} is already in your party`, '#a89bc4');
    if (p.party && p.party.members.size >= 4) return this.toast(p, 'Your party is full (4)', '#ff7a85');
    t.invites.set(p.id, Date.now());
    t.ev.push(['pinv', p.id, p.h.name]);
    this.toast(p, `Invited ${t.h.name} to your party`, '#7fe06a');
  }
  m_pacc(p, m) {
    const from = this.players.get(m.id | 0), at = p.invites.get(m.id | 0);
    p.invites.delete(m.id | 0);
    if (!from || !at || Date.now() - at > 60000) return this.toast(p, 'That invite expired', '#a89bc4');
    let party = from.party;
    if (!party) { party = { id: this.id(), members: new Set([from.id]) }; from.party = party; this.parties.set(party.id, party); }
    if (party.members.size >= 4) return this.toast(p, 'That party is full', '#ff7a85');
    if (p.party === party) return;
    this.leaveParty(p);
    party.members.add(p.id); p.party = party;
    this.partyMsg(party, `${p.h.name} joined the party`, '#7fe06a');
  }
  m_pdec(p, m) { const from = this.players.get(m.id | 0); p.invites.delete(m.id | 0); if (from) this.toast(from, `${p.h.name} declined your invite`, '#a89bc4'); }
  m_pleave(p) { if (p.party) { this.toast(p, 'You left the party', '#a89bc4'); this.leaveParty(p); } }
  leaveParty(p) {
    const party = p.party; if (!party) return;
    party.members.delete(p.id); p.party = null;
    this.partyMsg(party, `${p.h.name} left the party`, '#a89bc4');
    if (party.members.size <= 1) { for (const id of party.members) { const o = this.players.get(id); if (o) o.party = null; } this.parties.delete(party.id); }
  }
  m_tp(p, m) {
    const t = this.players.get(m.id | 0);
    if (!t || !p.party || t.party !== p.party || t === p) return;
    if (p.dead || t.dead) return;
    if (p.tpCd > 0) return this.toast(p, `Teleport ready in ${Math.ceil(p.tpCd)}s`, '#a89bc4');
    this.evNear(p.x, p.y, VIEW, ['fx', 'blink', r2(p.x), r2(p.y), 1]);
    p.x = t.x; p.y = t.y; p.lastPosT = Date.now(); p.tpCd = 20;
    this.send(p, { t: 'pos', x: p.x, y: p.y });
    this.evNear(p.x, p.y, VIEW, ['fx', 'blink', r2(p.x), r2(p.y), 1]);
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
    if ((loc.where === 'stash' || to === 'stash') && this.locked(p, 'stash')) return false;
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
      const old = p.h.eq[slot], sx = it.gx, sy = it.gy;
      this.detach(p, loc);
      p.h.eq[slot] = it; delete it.gx; delete it.gy;
      if (old) {
        if (loc.where === 'eq') p.h.eq[loc.slot] = old; // ring1 <-> ring2
        else if (!this.placeBack(loc.c, old, sx, sy) && addItem(loc.c, old) !== 0 && addItem(p.h.inv, old) !== 0) {
          p.h.eq[slot] = old; it.gx = sx; it.gy = sy; loc.c.items.push(it);
          return this.toast(p, 'No room for the swapped item', '#ff7a85');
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
    if (this.locked(p, 'stash')) return;
    if (!this.nearNpc(p, 'stash')) return this.toast(p, 'Walk to the stash chest in camp', '#a89bc4');
    const dest = loc.where === 'inv' ? p.h.stash : p.h.inv;
    const it = loc.it; removeItem(loc.c, it);
    const left = addItem(dest, it);
    if (left) { if (isStack(it)) it.n = left; loc.c.items.push(it); this.toast(p, 'No room', '#ff7a85'); }
    p.invDirty = true;
  }
  m_sort(p, m) {
    const c = m.where === 'stash' ? p.h.stash : p.h.inv;
    if (m.where === 'stash' && (!this.nearNpc(p, 'stash') || this.locked(p, 'stash'))) return;
    if (!sortContainer(c)) this.toast(p, "Couldn't pack tighter, kept your layout", '#a89bc4');
    p.invDirty = true;
  }
  m_salvage(p, m) {
    const loc = this.locate(p, m.id); if (!loc || loc.where === 'eq' || isStack(loc.it)) return;
    if (this.locked(p, 'smith') || !this.stashGuard(p, loc)) return;
    const it = loc.it, [mat, lo, hi] = SALVAGE[it.rarity];
    removeItem(loc.c, it);
    const n = lo + ((rnd() * (hi - lo + 1)) | 0);
    const left = addItem(loc.c, makeStack(mat, n));
    if (left) { this.dropGround(p, makeStack(mat, left), p.x, p.y, p.h.key); }
    this.toast(p, `Salvaged ${it.name}: +${n} ${STACKS[mat].name}`, '#ffd23f');
    this.questProgress(p, 'salvage');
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
    const it = loc.it, price = isStack(it) ? (it.slot === 'potion' ? 5 : it.slot === 'gem' ? 10 * (STACKS[it.kind].tier ** 2) : [2, 6, 15, 40][it.rarity]) * it.n : sellPrice(it);
    removeItem(loc.c, it); p.h.gold += price;
    this.toast(p, `Sold ${it.name} for ${price} gold`, '#ffd23f'); p.invDirty = true;
  }
  m_buy(p, m) {
    if (!this.nearNpc(p, 'merchant')) return this.toast(p, 'Walk to Pella the Merchant', '#a89bc4');
    const kind = m.k === 'mp' ? 'mp' : 'hp', qty = Math.max(1, Math.min(STACKS[kind].max, m.n | 0 || 1)), cost = POT_PRICE * qty;
    if (p.h.gold < cost) return this.toast(p, 'Not enough gold', '#ff7a85');
    const left = addItem(p.h.inv, makeStack(kind, qty));
    const bought = qty - left;
    if (!bought) return this.toast(p, 'Backpack is full', '#ff7a85');
    p.h.gold -= POT_PRICE * bought; p.invDirty = true;
    this.toast(p, `Bought ${bought} ${STACKS[kind].name}${bought > 1 ? 's' : ''}`, '#ffd23f');
  }
  m_reforge(p, m) {
    if (this.locked(p, 'smith')) return;
    if (!this.nearNpc(p, 'smith')) return this.toast(p, 'Walk to Borin the Smith', '#a89bc4');
    const loc = this.locate(p, m.id); if (!loc || loc.where === 'stash' || isStack(loc.it)) return;
    const it = loc.it, rec = FORGE[it.rarity], gold = rec.gold(it.ilvl);
    if (countKind(p.h.inv, rec.mat) < rec.n) return this.toast(p, `Needs ${rec.n} ${STACKS[rec.mat].name}`, '#ff7a85');
    if (p.h.gold < gold) return this.toast(p, `Needs ${gold} gold`, '#ff7a85');
    takeKind(p.h.inv, rec.mat, rec.n); p.h.gold -= gold;
    const rar = Math.max(1, it.rarity);
    const n = makeItem(it.slot, it.ilvl, it.cls ?? p.h.cls, rar, it.wt);
    if (it.rarity >= 3) { n.leg = it.leg; n.legDesc = it.legDesc; n.name = it.name; }
    Object.assign(it, { rarity: rar, name: n.name, base: n.base, aff: n.aff, leg: n.leg, legDesc: n.legDesc });
    if (it.rarity !== 2 && it.rarity !== 3 && rar === 1) it.name = n.name;
    this.evNear(p.x, p.y, VIEW, ['fx', 'forge', r2(NPCS.smith.x), r2(NPCS.smith.y), 1]);
    this.toast(p, `${rec.verb}d: ${it.name}`, RARITY_COL[rar]);
    this.refresh(p);
  }

  // ---------- attributes ----------
  m_attr(p, m) {
    if (this.locked(p, 'attr')) return;
    const k = String(m.k), n = Math.max(1, Math.min(50, m.n | 0 || 1));
    if (!ATTRS[k]) return;
    const left = pointsLeft(p.h); if (left <= 0) return;
    p.h.attr[k] += Math.min(n, left);
    this.refresh(p);
  }
  m_respec(p) {
    if (this.locked(p, 'smith')) return;
    if (!this.nearNpc(p, 'smith')) return this.toast(p, 'Borin the Smith can reset attributes', '#a89bc4');
    const cost = respecCost(p.h.lvl);
    if (p.h.gold < cost) return this.toast(p, `Needs ${cost} gold`, '#ff7a85');
    p.h.gold -= cost; p.h.attr = { might: 0, agi: 0, vit: 0, spirit: 0 };
    this.toast(p, 'Attributes reset', '#ffd23f'); this.refresh(p);
  }

  // ---------- gems ----------
  // Drag a gem onto a socketed item in the backpack or on the doll
  m_socket(p, m) {
    if (this.locked(p, 'smith')) return;
    const gl = this.locate(p, m.gem), il = this.locate(p, m.item);
    if (!gl || !il || gl.where !== 'inv' || il.where === 'stash' || gl.it.slot !== 'gem') return;
    const it = il.it; it.gems ||= [];
    if (isStack(it)) return;
    if (!it.sockets || it.gems.length >= it.sockets) return this.toast(p, 'No free socket on that item', '#ff7a85');
    it.gems.push(gl.it.kind); p.h.stats.socketed++; this.questProgress(p, 'socket');
    gl.it.n--; if (gl.it.n <= 0) removeItem(p.h.inv, gl.it);
    this.toast(p, `Socketed ${STACKS[gl.it.kind].name} into ${it.name}`, '#ffd23f');
    this.evNear(p.x, p.y, VIEW, ['fx', 'gem', r2(p.x), r2(p.y), 1]);
    this.refresh(p);
  }
  m_unsocket(p, m) {
    if (this.locked(p, 'smith')) return;
    if (!this.nearNpc(p, 'smith')) return this.toast(p, 'Walk to Borin the Smith', '#a89bc4');
    const loc = this.locate(p, m.id); if (!loc || loc.where === 'stash' || !loc.it.gems || !loc.it.gems.length) return;
    const cost = unsocketCost * loc.it.gems.length;
    if (p.h.gold < cost) return this.toast(p, `Needs ${cost} gold`, '#ff7a85');
    const back = loc.it.gems.map((k) => makeStack(k, 1));
    const trial = { w: p.h.inv.w, h: p.h.inv.h, items: p.h.inv.items.map((o) => ({ ...o })) };
    if (back.some((g) => addItem(trial, { ...g }) !== 0)) return this.toast(p, 'Backpack is full', '#ff7a85');
    for (const g of back) addItem(p.h.inv, g);
    p.h.gold -= cost; loc.it.gems = [];
    this.toast(p, `Gems removed from ${loc.it.name}`, '#ffd23f'); this.refresh(p);
  }
  m_combine(p, m) {
    if (this.locked(p, 'smith')) return;
    if (!this.nearNpc(p, 'smith')) return this.toast(p, 'Walk to Borin the Smith', '#a89bc4');
    const kind = String(m.kind), S = STACKS[kind];
    if (!S || S.slot !== 'gem' || S.tier >= 3) return;
    const cost = combineCost(S.tier);
    if (countKind(p.h.inv, kind) < 3) return this.toast(p, 'Needs 3 matching gems', '#ff7a85');
    if (p.h.gold < cost) return this.toast(p, `Needs ${cost} gold`, '#ff7a85');
    takeKind(p.h.inv, kind, 3); p.h.gold -= cost;
    const up = makeStack(S.gem + (S.tier + 1), 1);
    if (addItem(p.h.inv, up)) this.dropGround(p, up, p.x, p.y, p.h.key);
    this.toast(p, `Created ${up.name}`, '#ffd23f');
    this.evNear(p.x, p.y, VIEW, ['fx', 'forge', r2(NPCS.smith.x), r2(NPCS.smith.y), 1]);
    p.invDirty = true;
  }

  // ---------- gambling: mystery items from Pella ----------
  m_gamble(p, m) {
    if (this.locked(p, 'gamble')) return;
    if (!this.nearNpc(p, 'merchant')) return this.toast(p, 'Walk to Pella the Merchant', '#a89bc4');
    const slot = GAMBLE_SLOTS.includes(m.slot) ? m.slot : null; if (!slot) return;
    const price = gamblePrice(slot, p.h.lvl);
    if (p.h.gold < price) return this.toast(p, 'Not enough gold', '#ff7a85');
    const it = rnd() < 0.02 ? rollSetItem(p.h.lvl, p.h.cls) : makeItem(slot, p.h.lvl, p.h.cls, rollRarity(1.5 + p.st.mf / 100));
    if (addItem(p.h.inv, it) !== 0) return this.toast(p, 'Backpack is full', '#ff7a85');
    p.h.gold -= price; p.h.stats.gambles++; this.questProgress(p, 'gamble');
    this.toast(p, `Mystery ${slot}: ${it.name}!`, RARITY_COL[it.rarity]);
    if (it.rarity >= 3) this.evNear(p.x, p.y, VIEW, ['fx', 'jackpot', r2(p.x), r2(p.y), 1]);
    p.invDirty = true;
  }

  // ---------- waypoints ----------
  m_wp(p, m) {
    if (this.locked(p, 'waypoints')) return;
    const to = WAYPOINTS.find((w) => w.id === m.id);
    if (!to || p.dead || !p.h.wps.includes(to.id)) return;
    const at = WAYPOINTS.find((w) => Math.hypot(w.x - p.x, w.y - p.y) < 3) || (inCamp(p.x, p.y) ? WAYPOINTS[0] : null);
    if (!at) return this.toast(p, 'Stand at a waypoint to travel', '#a89bc4');
    this.evNear(p.x, p.y, VIEW, ['fx', 'blink', r2(p.x), r2(p.y), 1]);
    p.x = to.x; p.y = to.y + 1.2; p.lastPosT = Date.now();
    this.send(p, { t: 'pos', x: p.x, y: p.y });
    this.evNear(p.x, p.y, VIEW, ['fx', 'waypoint', r2(p.x), r2(p.y), 1]);
  }

  // ---------- bounties ----------
  // A new bounty that isn't a duplicate of one already on the board
  genBounty(h) {
    for (let i = 0; i < 12; i++) { const b = this.rollBounty(h); if (!(h.bounties || []).some((o) => o.kind === b.kind && o.target === b.target)) return b; }
    return this.rollBounty(h);
  }
  rollBounty(h) {
    const zone = h.lvl < 4 ? 1 : h.lvl < 9 ? 2 : h.lvl < 16 ? 3 : 4;
    const x = rnd(), id = this.id();
    const reward = { gold: 40 + h.lvl * 25, xp: Math.round(need(h.lvl) * 0.25) };
    const lair = LAIRS.filter((l) => l.lvl <= h.lvl + 4).pop();
    if (x < 0.12 && lair) return { id, kind: 'boss', target: lair.boss, n: 1, have: 0, reward: { gold: reward.gold * 3, xp: reward.xp * 2 }, text: `Slay ${MONSTERS[lair.boss].name}` };
    if (x < 0.25) return { id, kind: 'event', n: 1, have: 0, reward: { gold: reward.gold * 2, xp: reward.xp * 2 }, text: 'Clear a Shard Meteor event' };
    if (x < 0.42) return { id, kind: 'elite', n: 2, have: 0, reward: { gold: reward.gold * 2, xp: reward.xp }, text: 'Slay 2 champion monsters' };
    const type = pick(SPAWNS[zone].filter((t) => t !== 'tgoblin')), n = 8 + ((rnd() * 9) | 0);
    return { id, kind: 'kill', target: type, n, have: 0, reward, text: `Slay ${n} ${MONSTERS[type].name}${n > 1 ? 's' : ''} (${ZONE[zone]})` };
  }
  bountyProgress(p, kind, target) {
    let changed = false;
    for (const b of p.h.bounties) {
      if (b.kind !== kind || (b.target && b.target !== target) || b.have >= b.n) continue;
      b.have++; changed = true;
      if (b.have >= b.n) this.completeBounty(p, b);
    }
    if (changed) p.invDirty = true;
  }
  completeBounty(p, b) {
    p.h.gold += Math.round(b.reward.gold);
    this.gainXp(p, b.reward.xp);
    for (const it of rollCache(p.h.lvl, p.h.cls, 2, 1.5)) this.dropGround(p, it, p.x + (rnd() - 0.5) * 2, p.y + (rnd() - 0.5) * 2, p.h.key);
    this.toast(p, `Bounty complete: ${b.text}! +${b.reward.gold} gold`, '#ffd23f');
    p.ev.push(['bounty']);
    p.h.bounties = p.h.bounties.filter((x) => x !== b);
    p.h.bounties.push(this.genBounty(p.h));
  }
  m_reroll(p, m) {
    if (this.locked(p, 'bounties')) return;
    const i = p.h.bounties.findIndex((b) => b.id === (m.id | 0)); if (i < 0) return;
    if (p.h.gold < 50) return this.toast(p, 'Rerolling costs 50 gold', '#ff7a85');
    p.h.gold -= 50; p.h.bounties[i] = this.genBounty(p.h); p.invDirty = true;
  }

  // ---------- Shard Meteor events ----------
  manageEvent() {
    const ev = this.event, plist = [...this.players.values()].filter((p) => !p.dead);
    if (!ev) {
      if (--this.eventT > 0) return;
      const anchor = plist.filter((p) => !inCamp(p.x, p.y) && !p.rift && biomeAt(p.x, p.y) !== 8)[0];
      if (!anchor) { this.eventT = 20; return; }
      for (let tries = 0; tries < 30; tries++) {
        const a = rnd() * PI2, r = 14 + rnd() * 14, x = anchor.x + Math.cos(a) * r, y = anchor.y + Math.sin(a) * r, b = biomeAt(x, y);
        if (solidForMonster(x, y) || !SPAWNS[b] || Math.hypot(x - SPAWN.x, y - SPAWN.y) < 18) continue;
        const [lo, hi] = ZONE_LVL[b];
        this.event = { x, y, b, lvl: Math.round(lo + (hi - lo) * zoneDepth(x, y, b)), state: 'waiting', wave: 0, waves: 3, mobs: new Set(), t: 180, idle: 0, hits: new Set(), pause: 0 };
        this.broadcastMsg(`A Shard Meteor crashed in the ${ZONE[b]}! Defend it for rewards.`, '#7fe0ff');
        for (const p of this.players.values()) p.ev.push(['meteor', r2(x), r2(y)]);
        return;
      }
      this.eventT = 20; return;
    }
    const near = plist.filter((p) => Math.hypot(p.x - ev.x, p.y - ev.y) < 30);
    if (ev.state === 'waiting') {
      if (--ev.t <= 0) { this.event = null; this.eventT = 120; this.broadcastMsg('The Shard Meteor faded away.', '#a89bc4'); return; }
      if (plist.some((p) => Math.hypot(p.x - ev.x, p.y - ev.y) < 7)) { ev.state = 'active'; this.eventWave(); }
      return;
    }
    if (ev.state === 'active') {
      ev.idle = near.length ? 0 : ev.idle + 1;
      if (ev.idle > 30) { for (const id of ev.mobs) this.enemies.delete(id); this.event = null; this.eventT = 180; this.broadcastMsg('The Shard Meteor event failed.', '#ff7a85'); return; }
      for (const id of [...ev.mobs]) if (!this.enemies.has(id)) ev.mobs.delete(id);
      if (ev.mobs.size === 0) {
        if (ev.pause > 0) { ev.pause--; return; }
        if (ev.wave < ev.waves) { ev.pause = 2; this.eventWave(); } else this.finishEvent();
      }
    }
  }
  eventWave() {
    const ev = this.event; ev.wave++;
    const types = SPAWNS[ev.b], n = 5 + ev.wave * 2;
    for (let i = 0; i < n; i++) {
      const a = rnd() * PI2, r = 3 + rnd() * 4, x = ev.x + Math.cos(a) * r, y = ev.y + Math.sin(a) * r;
      if (solidForMonster(x, y)) continue;
      const e = this.spawnEnemy(pick(types), x, y, ev.lvl, ev.wave === ev.waves && i < 3, 1, { x: ev.x, y: ev.y });
      e.event = true; ev.mobs.add(e.id);
    }
    this.evNear(ev.x, ev.y, 40, ['fx', 'summon', r2(ev.x), r2(ev.y), 1]);
    for (const p of this.near(ev.x, ev.y, 40)) this.toast(p, `Meteor wave ${ev.wave} of ${ev.waves}!`, '#7fe0ff');
    ev.pause = 0;
  }
  finishEvent() {
    const ev = this.event;
    const winners = new Set([...ev.hits]);
    for (const p of this.near(ev.x, ev.y, 30)) winners.add(p.id);
    for (const pid of winners) {
      const p = this.players.get(pid); if (!p) continue;
      p.h.gold += 100 + ev.lvl * 20; this.gainXp(p, Math.round(need(Math.max(1, ev.lvl)) * 0.35));
      for (const it of rollCache(ev.lvl, p.h.cls, 3, 2)) this.dropGround(p, it, ev.x + (rnd() - 0.5) * 3, ev.y + (rnd() - 0.5) * 3, p.h.key);
      this.toast(p, 'Shard Meteor cleansed! A cache of loot spills out.', '#ffd23f');
      p.ev.push(['bounty']);
      if (isUnlocked(p.h, 'bounties')) this.bountyProgress(p, 'event');
      this.questProgress(p, 'event');
      p.h.stats.events++;
    }
    this.evNear(ev.x, ev.y, 40, ['fx', 'jackpot', r2(ev.x), r2(ev.y), 1]);
    this.event = null; this.eventT = 240;
  }

  // ---------- shrines & buffs ----------
  touchShrines() {
    for (const sh of this.shrines) {
      if (sh.cd > 0) { sh.cd -= DT; continue; }
      const p = [...this.players.values()].find((o) => !o.dead && Math.hypot(o.x - sh.x, o.y - sh.y) < 1.3);
      if (!p) continue;
      sh.cd = 120;
      const T = SHRINE_TYPES[sh.type];
      const who = new Set([p]);
      if (p.party) for (const id of p.party.members) { const o = this.players.get(id); if (o && dist(o, p) < 20) who.add(o); }
      for (const o of who) { if (o === p) this.questProgress(o, 'shrine'); o.buffs[sh.type] = BUFF_TIME; this.refresh(o); this.toast(o, `${T.name}: ${T.desc} for ${BUFF_TIME}s`, T.col); o.ev.push(['shrine', sh.type]); }
      this.evNear(sh.x, sh.y, VIEW, ['fx', 'shrine', r2(sh.x), r2(sh.y), 1]);
    }
  }

  // ---------- Shard Rifts ----------
  m_rift(p, m) {
    if (this.locked(p, 'rift')) return;
    if (!this.nearNpc(p, 'rift')) return this.toast(p, 'Walk to the Rift Obelisk in camp', '#a89bc4');
    if (p.rift) return;
    const tier = Math.max(1, Math.min(p.h.riftMax + 1, m.tier | 0 || 1)), cost = riftCost(tier);
    if (p.h.gold < cost) return this.toast(p, `Opening tier ${tier} costs ${cost} gold`, '#ff7a85');
    const arena = RIFTS.find((a) => !this.rifts.has(a.id));
    if (!arena) return this.toast(p, 'All rifts are in use. Try again soon.', '#ff7a85');
    p.h.gold -= cost;
    const r = { arena, tier, lvl: riftLevel(tier), members: new Set(), progress: 0, state: 'run', start: Date.now(), guardian: null, doneT: 0 };
    this.rifts.set(arena.id, r);
    const who = [p];
    if (p.party) for (const id of p.party.members) { const o = this.players.get(id); if (o && o !== p && !o.dead && !o.rift && this.nearNpc(o, 'rift')) who.push(o); }
    for (const o of who) {
      r.members.add(o.id); o.rift = r;
      o.x = arena.x + (rnd() - 0.5) * 2; o.y = arena.y + (rnd() - 0.5) * 2; o.lastPosT = Date.now();
      this.send(o, { t: 'pos', x: o.x, y: o.y });
      this.toast(o, `Shard Rift tier ${tier} opened! Fill the bar, then slay the Guardian within ${RIFT_TIME / 60} minutes.`, '#c58cff');
      o.ev.push(['riftin']);
    }
  }
  m_riftleave(p) { if (p.rift) this.leaveRift(p, true); }
  leaveRift(p, teleport) {
    const r = p.rift; if (!r) return;
    r.members.delete(p.id); p.rift = null;
    if (teleport) { p.x = SPAWN.x; p.y = SPAWN.y + 2; p.lastPosT = Date.now(); this.send(p, { t: 'pos', x: p.x, y: p.y }); }
    if (!r.members.size) this.closeRift(r);
  }
  closeRift(r) {
    for (const e of [...this.enemies.values()]) if (e.rift === r) this.enemies.delete(e.id);
    for (const id of r.members) { const p = this.players.get(id); if (p) { p.rift = null; p.x = SPAWN.x; p.y = SPAWN.y + 2; p.lastPosT = Date.now(); this.send(p, { t: 'pos', x: p.x, y: p.y }); } }
    this.rifts.delete(r.arena.id);
  }
  riftKill(e) {
    const r = e.rift;
    if (r.state === 'run') {
      r.progress += (e.elite ? 4 : 2.2) / Math.max(1, r.members.size * 0.6);
      if (r.progress >= 100) {
        r.progress = 100; r.state = 'guardian';
        const g = this.spawnEnemy(pick(['warchief', 'treant', 'lich', 'boss']), r.arena.x, r.arena.y, r.lvl, false, riftHpMul(r.tier) * (1 + 0.5 * (r.members.size - 1)), r.arena);
        g.rift = r; r.guardian = g.id;
        for (const id of r.members) { const p = this.players.get(id); if (p) { this.toast(p, `The Rift Guardian ${MONSTERS[g.type].name} appears!`, '#ff4a5a'); p.ev.push(['roar', g.type]); } }
      }
    } else if (r.state === 'guardian' && e.id === r.guardian) this.completeRift(r);
  }
  completeRift(r) {
    r.state = 'done'; r.doneT = 30;
    const secs = (Date.now() - r.start) / 1000, inTime = secs <= RIFT_TIME;
    for (const e of [...this.enemies.values()]) if (e.rift === r) this.enemies.delete(e.id);
    for (const id of r.members) {
      const p = this.players.get(id); if (!p) continue;
      p.h.gold += 150 * r.tier; this.gainXp(p, Math.round(need(Math.min(29, r.lvl)) * 0.3));
      for (const it of rollCache(r.lvl, p.h.cls, 3 + Math.floor(r.tier / 3), 2 + r.tier * 0.25)) this.dropGround(p, it, r.arena.x + (rnd() - 0.5) * 4, r.arena.y + (rnd() - 0.5) * 4, p.h.key);
      this.questProgress(p, 'rift');
      const up = inTime && r.tier > p.h.riftMax;
      if (up) p.h.riftMax = r.tier;
      this.toast(p, `Rift tier ${r.tier} cleared in ${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}${inTime ? (up ? ` · tier ${r.tier + 1} unlocked!` : '') : ' · too slow to unlock the next tier'}`, '#ffd23f');
      p.ev.push(['bounty']); p.invDirty = true;
    }
    this.evNear(r.arena.x, r.arena.y, 30, ['fx', 'jackpot', r2(r.arena.x), r2(r.arena.y), 1]);
  }
  manageRifts() {
    for (const r of [...this.rifts.values()]) {
      for (const id of [...r.members]) { const p = this.players.get(id); if (!p || !inRift(p.x, p.y)) { r.members.delete(id); if (p) p.rift = null; } }
      if (!r.members.size) { this.closeRift(r); continue; }
      if (r.state === 'done') { if (--r.doneT <= 0) this.closeRift(r); continue; }
      if (r.state !== 'run') continue;
      let n = 0; for (const e of this.enemies.values()) if (e.rift === r) n++;
      // Density grows with party size; Watchers (bullet spirals) only join from tier 6
      const pool = (r.tier < 3 ? [...SPAWNS[2], ...SPAWNS[3]] : [...SPAWNS[3], ...SPAWNS[4]]).filter((t) => r.tier >= 6 || t !== 'eye');
      const cap = 8 + 3 * (r.members.size - 1);
      for (let tries = 0; n < cap && tries < 6; tries++) {
        const a = rnd() * PI2, d = 4 + rnd() * 8, x = r.arena.x + Math.cos(a) * d, y = r.arena.y + Math.sin(a) * d;
        if (!inRift(x, y) || solidForMonster(x, y)) continue;
        if ([...r.members].some((id) => { const p = this.players.get(id); return p && Math.hypot(p.x - x, p.y - y) < 7; })) continue;
        const type = pick(pool), elite = rnd() < 0.12, pk = PACKS[type], cnt = elite ? 3 : pk ? pk[0] : 1;
        for (let k = 0; k < cnt; k++) {
          const sx = x + (rnd() - 0.5) * 2, sy = y + (rnd() - 0.5) * 2;
          if (!inRift(sx, sy) || solidForMonster(sx, sy)) continue;
          const e = this.spawnEnemy(type, sx, sy, r.lvl, elite, riftHpMul(r.tier), r.arena); e.rift = r; n++;
        }
      }
    }
  }

  // ---------- pets ----------
  m_buypet(p, m) {
    if (this.locked(p, 'pets')) return;
    const P = PETS[m.k]; if (!P) return;
    if (p.h.pets.includes(m.k)) { p.h.pet = m.k; p.invDirty = true; return; }
    if (!this.nearNpc(p, 'merchant')) return this.toast(p, 'Walk to Pella the Merchant', '#a89bc4');
    if (p.h.gold < P.price) return this.toast(p, `${P.name} costs ${P.price} gold`, '#ff7a85');
    p.h.gold -= P.price; p.h.pets.push(m.k); p.h.pet = m.k; p.invDirty = true;
    this.toast(p, `${P.name} joins you! It picks up potions, gems and materials.`, '#ffd23f');
  }
  m_pet(p, m) { p.h.pet = m.k && p.h.pets.includes(m.k) ? m.k : null; p.invDirty = true; }
  petLoot(p) {
    const P = PETS[p.h.pet]; if (!P || p.dead) return;
    const range = P.range || 4;
    for (const g of [...this.ground.values()]) if (g.owner === p.h.key && isStack(g.it) && Math.hypot(g.x - p.x, g.y - p.y) < range) this.pickup(p, g, false);
  }

  // ---------- socket punching at the smith ----------
  m_punch(p, m) {
    if (this.locked(p, 'smith')) return;
    if (!this.nearNpc(p, 'smith')) return this.toast(p, 'Walk to Borin the Smith', '#a89bc4');
    const loc = this.locate(p, m.id); if (!loc || loc.where === 'stash' || isStack(loc.it)) return;
    const it = loc.it, max = MAX_SOCKETS[it.slot] || 0, n = it.sockets || 0;
    if (n >= max) return this.toast(p, max ? 'That item has all the sockets it can hold' : "That item can't hold sockets", '#ff7a85');
    const c = punchCost(n);
    if (countKind(p.h.inv, 'ember') < c.ember) return this.toast(p, `Needs ${c.ember} Hollow Ember`, '#ff7a85');
    if (p.h.gold < c.gold) return this.toast(p, `Needs ${c.gold} gold`, '#ff7a85');
    takeKind(p.h.inv, 'ember', c.ember); p.h.gold -= c.gold;
    it.sockets = n + 1; it.gems ||= [];
    this.toast(p, `${it.name} now has ${it.sockets} socket${it.sockets > 1 ? 's' : ''}`, '#ffd23f');
    this.evNear(p.x, p.y, VIEW, ['fx', 'forge', r2(NPCS.smith.x), r2(NPCS.smith.y), 1]);
    this.refresh(p);
  }

  // ---------- achievements & titles ----------
  checkAch(p) {
    for (const a of ACHIEVEMENTS) {
      if (p.h.ach.includes(a.id)) continue;
      let ok = false; try { ok = !!a.test(p.h); } catch {}
      if (!ok) continue;
      p.h.ach.push(a.id); p.h.gold += 250; p.invDirty = true;
      this.toast(p, `Achievement: ${a.name}! Title unlocked: "${a.title}" · +250 gold`, '#ffd23f');
      p.ev.push(['ach']);
    }
  }
  m_title(p, m) {
    const a = ACHIEVEMENTS.find((x) => x.id === m.id);
    p.h.title = a && p.h.ach.includes(a.id) ? a.title : null; p.invDirty = true;
  }

  // ---------- feature unlocks ----------
  locked(p, feat) {
    if (isUnlocked(p.h, feat)) return false;
    const q = QUEST_BY_ID[UNLOCKS[feat].quest];
    this.toast(p, `Locked: complete "${q.title}" from Elder Maren`, '#a89bc4');
    return true;
  }

  // ---------- quests ----------
  questAvailable(h, q) { return !h.quests.done.includes(q.id) && !(q.id in h.quests.active) && (!q.req || h.quests.done.includes(q.req)); }
  m_qaccept(p, m) {
    const q = QUEST_BY_ID[m.id]; if (!q || !this.questAvailable(p.h, q)) return;
    if (!this.nearNpc(p, q.giver)) return this.toast(p, `Talk to ${NPCS[q.giver].name}`, '#a89bc4');
    p.h.quests.active[q.id] = 0;
    // reach objectives you already met count right away
    if (q.obj.kind === 'reach' && p.h.wps.includes(q.obj.target)) p.h.quests.active[q.id] = 1;
    if (q.obj.kind === 'rift' && p.h.riftMax >= 1) p.h.quests.active[q.id] = 1;
    this.toast(p, `Quest accepted: ${q.title}`, '#ffd23f'); p.ev.push(['qaccept']); p.invDirty = true;
  }
  m_qabandon(p, m) { if (m.id in p.h.quests.active) { delete p.h.quests.active[m.id]; p.invDirty = true; } }
  m_qturnin(p, m) {
    const q = QUEST_BY_ID[m.id]; if (!q || !(q.id in p.h.quests.active) || p.h.quests.active[q.id] < q.obj.n) return;
    if (!this.nearNpc(p, q.giver)) return this.toast(p, `Return to ${NPCS[q.giver].name}`, '#a89bc4');
    delete p.h.quests.active[q.id]; p.h.quests.done.push(q.id);
    const R = q.reward, lvl = p.h.lvl;
    p.h.gold += R.gold;
    this.gainXp(p, Math.round((lvl >= MAX_LVL ? PARA_XP * 0.2 : need(lvl)) * R.xp));
    let it = null;
    if (R.item === 'magic' || R.item === 'rare' || R.item === 'legendary') it = makeItem(rollSlot(), Math.max(lvl, q.lvl), p.h.cls, { magic: 1, rare: 2, legendary: 3 }[R.item]);
    if (R.item === 'set') it = rollSetItem(Math.max(lvl, q.lvl), p.h.cls);
    if (R.item === 'gem') it = rollGem(Math.max(lvl, q.lvl + 4));
    if (it && addItem(p.h.inv, it) !== 0) this.dropGround(p, it, p.x, p.y + 0.6, p.h.key);
    this.toast(p, `Quest complete: ${q.title}! +${R.gold} gold${it ? `, ${it.name}` : ''}`, '#ffd23f');
    p.ev.push(['qdone', q.id]);
    for (const f in UNLOCKS) if (UNLOCKS[f].quest === q.id && !p.h.legacy) { this.toast(p, `Unlocked: ${UNLOCKS[f].name}!`, '#7fe06a'); p.ev.push(['unlock', f]); }
    this.refresh(p);
  }
  questProgress(p, kind, target) {
    for (const id in p.h.quests.active) {
      const q = QUEST_BY_ID[id]; if (!q) continue;
      const o = q.obj, have = p.h.quests.active[id];
      if (o.kind !== kind || (o.target && o.target !== target) || have >= o.n) continue;
      if (kind === 'collect' && rnd() > o.chance) continue;
      p.h.quests.active[id] = have + 1; p.invDirty = true;
      if (kind === 'collect') this.toast(p, `+ ${o.item} (${have + 1}/${o.n})`, '#ffe08a');
      if (have + 1 >= o.n) { this.toast(p, `Quest ready: ${q.title}. Return to ${NPCS[q.giver].name}.`, '#ffd23f'); p.ev.push(['qready']); }
    }
  }

  // ---------- leaderboard ----------
  updateLeaderboard() {
    const all = Object.values(this.store.data || {});
    for (const p of this.players.values()) { const i = all.findIndex((h) => h.key === p.h.key); if (i >= 0) all[i] = p.h; }
    this.lb = all.filter((h) => h && h.name).sort((a, b) => b.lvl - a.lvl || (b.para || 0) - (a.para || 0) || (b.riftMax || 0) - (a.riftMax || 0) || b.xp - a.xp || (b.kills || 0) - (a.kills || 0)).slice(0, 10).map((h) => [h.name, h.lvl, h.cls, h.kills || 0, h.para || 0, h.riftMax || 0]);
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
    if (!isStack(it) || !left) this.toast(p, isStack(it) ? `+ ${it.name}` : `Picked up ${it.name}`, RARITY_COL[it.rarity || 0]);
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
    let { d, crit } = this.roll(p, mult);
    if (e.aff && e.aff.includes('armored')) d = Math.max(1, Math.round(d * 0.6));
    e.hp -= d;
    if (e.event && this.event) this.event.hits.add(p.id);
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
    if (e.aff && e.aff.includes('explosive')) this.eRing(e, 16, 5, '#ff7a1a', rnd());
    if (e.def.tgob) this.broadcastMsg('A Treasure Goblin was slain! Riches spill everywhere.', '#ffd23f');
    if (e.rift) this.riftKill(e);
    const rewarded = new Set(e.hitBy);
    for (const pid of e.hitBy) { const p = this.players.get(pid); if (p && p.party) for (const id of p.party.members) rewarded.add(id); }
    for (const pid of rewarded) {
      const p = this.players.get(pid);
      if (!p || p.dead || dist(p, e) > 40) continue;
      p.h.kills++;
      this.gainXp(p, Math.round(e.xp * (1 + p.st.xp / 100)));
      const gold = Math.round(e.def.gold * (1 + e.lvl * 0.3) * (0.6 + rnd() * 0.8) * (e.elite ? 3 : 1) * (p.st.legs.includes('greed') ? 2 : 1) * (1 + p.st.gf / 100));
      p.h.gold += gold;
      p.ev.push(['gold', r2(e.x), r2(e.y), gold]);
      const drops = rollDrops(e, p.h.cls, p.st.mf);
      if (rnd() < 0.1 || e.def.boss) drops.push(makeStack('hp', e.def.boss ? 3 : 1));
      if (rnd() < 0.05) drops.push(makeStack('mp', 1));
      for (const it of drops) this.dropGround(p, it, e.x + (rnd() - 0.5) * 1.6, e.y + (rnd() - 0.5) * 1.6, p.h.key);
      p.invDirty = true;
      if (isUnlocked(p.h, 'bounties')) this.bountyProgress(p, 'kill', e.type);
      this.questProgress(p, 'kill', e.type); this.questProgress(p, 'collect', e.type);
      if (e.elite && isUnlocked(p.h, 'bounties')) this.bountyProgress(p, 'elite');
      if (e.def.boss) { if (isUnlocked(p.h, 'bounties')) this.bountyProgress(p, 'boss', e.type); this.questProgress(p, 'boss', e.type); p.h.stats.bosses[e.type] = (p.h.stats.bosses[e.type] || 0) + 1; }
      if (e.def.tgob) p.h.stats.goblins++;
    }
    if (e.def.boss && !e.rift) { this.lairCd[e.type] = e.type === 'boss' ? 90 : 120; this.broadcastMsg(`${e.def.name} has fallen!`, '#ffd23f'); }
  }
  gainXp(p, n) {
    if (p.h.lvl >= MAX_LVL) { // Paragon: endless levels, +1 attribute point each
      p.h.xp += n; let up = false;
      while (p.h.xp >= PARA_XP) { p.h.xp -= PARA_XP; p.h.para++; up = true; }
      if (up) { this.evNear(p.x, p.y, VIEW, ['lv', p.id]); this.toast(p, `Paragon ${p.h.para}! +1 attribute point`, '#ffd23f'); p.invDirty = true; }
      return;
    }
    p.h.xp += n;
    let up = false;
    while (p.h.lvl < MAX_LVL && p.h.xp >= need(p.h.lvl)) { p.h.xp -= need(p.h.lvl); p.h.lvl++; up = true; }
    if (up) {
      this.refresh(p); p.hp = p.st.mhp; p.mp = p.st.mmp;
      this.evNear(p.x, p.y, VIEW, ['lv', p.id]);
      const k = CLASSES[p.h.cls];
      this.toast(p, `Level ${p.h.lvl}! +3 attribute points (C)${p.h.lvl === SKILL2_LVL ? ` · ${k.s2.name} unlocked (Q)` : ''}${p.h.lvl === SKILL3_LVL ? ` · ${k.s3.name} unlocked (R)` : ''}`, '#ffd23f');
    }
  }
  killPlayer(p, src) {
    if (p.rift) this.leaveRift(p, false);
    p.dead = true; p.deadT = 4; p.hp = 0; p.h.deaths++;
    const lost = Math.floor(p.h.gold * 0.1); p.h.gold -= lost;
    this.send(p, { t: 'dead', by: src || 'something', lost });
    this.broadcastMsg(`${p.h.name} was slain by ${src || 'something'}.`, '#ff7a85');
  }

  // ---------- monsters ----------
  spawnEnemy(type, x, y, lvl, elite, hpMul = 1, lair = null) {
    const def = MONSTERS[type], sc = monsterScale(type, lvl, elite);
    sc.hp = Math.round(sc.hp * hpMul);
    const e = { id: this.id(), type, def, x, y, lvl, elite, lair, hp: sc.hp, mhp: sc.hp, dmg: sc.dmg, xp: sc.xp, t: rnd() * 1.5, wt: 0, dir: rnd() * PI2, ph: rnd() * PI2, stun: 0, t1: 1, t2: 2, hitBy: new Set() };
    if (elite) {
      e.aff = Object.keys(ELITE_AFFIXES).sort(() => rnd() - 0.5).slice(0, rnd() < 0.4 ? 2 : 1);
      e.affName = e.aff.map((a) => ELITE_AFFIXES[a]).join(' ');
    }
    if (def.tgob) e.life = 30;
    this.enemies.set(e.id, e);
    return e;
  }
  // Champion packs share their modifiers so the whole pack reads as one threat
  spawnPack(type, x, y, lvl, elite, n) {
    let aff = null;
    for (let k = 0; k < n; k++) {
      const sx = x + (rnd() - 0.5) * 2, sy = y + (rnd() - 0.5) * 2;
      if (solidForMonster(sx, sy)) continue;
      const e = this.spawnEnemy(type, sx, sy, lvl, elite);
      if (elite) { if (aff) { e.aff = aff.aff; e.affName = aff.affName; } else aff = e; }
    }
  }
  manageSpawns() {
    const plist = [...this.players.values()].filter((p) => !p.dead);
    for (const e of this.enemies.values()) {
      const anchor = e.lair || e;
      if (!plist.some((p) => dist(p, anchor) < (e.lair ? 50 : 40)) && !e.event) this.enemies.delete(e.id);
    }
    for (const k in this.lairCd) if (this.lairCd[k] > 0) this.lairCd[k] -= 1;
    // Bosses wake when a hero comes near their lair; more heroes nearby means more boss HP
    for (const l of LAIRS) {
      if ((this.lairCd[l.boss] || 0) > 0) continue;
      if ([...this.enemies.values()].some((e) => e.type === l.boss && !e.rift)) continue;
      const near = plist.filter((p) => dist(p, l) < 22).length;
      if (!near) continue;
      this.spawnEnemy(l.boss, l.x, l.y, l.lvl, false, 1 + 0.5 * (near - 1), l);
      this.broadcastMsg(`${MONSTERS[l.boss].name} awakens…`, '#ff4a5a');
      this.evNear(l.x, l.y, 40, ['roar', l.boss]);
    }
    if (this.enemies.size > 500) return;
    for (const p of plist) {
      if (p.rift) continue;
      let near = 0;
      for (const e of this.enemies.values()) if (dist(e, p) < 22) near++;
      if (near >= 11) continue;
      for (let tries = 0; tries < 6; tries++) {
        const a = rnd() * PI2, r = 14 + rnd() * 8, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r, b = biomeAt(x, y);
        if (solidForMonster(x, y) || !SPAWNS[b] || Math.hypot(x - SPAWN.x, y - SPAWN.y) < 14) continue;
        const type = pick(SPAWNS[b]), [lo, hi] = ZONE_LVL[b], depth = zoneDepth(x, y, b);
        const lvl = Math.max(lo, Math.min(hi, Math.round(lo + (hi - lo) * depth + (rnd() - 0.5))));
        const elite = rnd() < 0.05;
        const pk = PACKS[type], n = elite ? 3 : pk ? pk[0] + ((rnd() * (pk[1] - pk[0] + 1)) | 0) : 1;
        this.spawnPack(type, x, y, lvl, elite, n);
        // Rarely, a Treasure Goblin scurries out nearby
        if (rnd() < 0.012 && ![...this.enemies.values()].some((e) => e.def.tgob)) {
          this.spawnEnemy('tgoblin', x, y, lvl, false);
          this.broadcastMsg('A Treasure Goblin appeared! Catch it before it escapes.', '#ffd23f');
          for (const o of this.near(x, y, 40)) o.ev.push(['goblin']);
        }
        break;
      }
    }
  }
  eShot(e, a, bs, col, dmgMul = 1, size = 4, slow = 0) {
    if (e.aff && e.aff.includes('frozen')) slow = 1;
    const b = { id: this.id(), eid: e.id, x: e.x, y: e.y, vx: Math.cos(a) * bs, vy: Math.sin(a) * bs, t: 0, life: 9 / bs, dmg: Math.round(e.dmg * dmgMul), src: (e.elite ? 'Champion ' : '') + e.def.name };
    this.eb.set(b.id, b);
    this.evNear(e.x, e.y, BULLET_VIEW, ['eb', b.id, r2(e.x), r2(e.y), r2(a), bs, col, size, slow]);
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
    const P = this.target(e, d.boss ? 22 : 12);
    if (d.boss) return this.bossAI(e, P);
    if (d.tgob) return this.goblinAI(e);
    let mx = 0, my = 0, dx = 0, dy = 0, dd = 99, ap = 0;
    if (P) { dx = P.x - e.x; dy = P.y - e.y; dd = Math.hypot(dx, dy) || 0.01; ap = Math.atan2(dy, dx); }
    if (!P || d.ai === 'wander') {
      e.wt -= DT; if (e.wt <= 0) { e.wt = 1 + rnd() * 2; e.dir = rnd() * PI2; }
      mx = Math.cos(e.dir) * 0.6; my = Math.sin(e.dir) * 0.6;
      if (P && dd > 3) { mx += (dx / dd) * 0.6; my += (dy / dd) * 0.6; }
    } else if (d.ai === 'chase') { if (dd > 2.5) { mx = dx / dd; my = dy / dd; } }
    else if (d.ai === 'orbit') { const o = ap + (Math.PI / 2) * (e.ph > Math.PI ? 1 : -1); mx = Math.cos(o) + (dx / dd) * (dd - 4) * 0.4; my = Math.sin(o) + (dy / dd) * (dd - 4) * 0.4; }
    else if (d.ai === 'blink') {
      e.wt -= DT;
      if (e.wt <= 0) { e.wt = 3 + rnd() * 2; const a = rnd() * PI2, nx = P.x + Math.cos(a) * 4, ny = P.y + Math.sin(a) * 4; if (!solidForMonster(nx, ny)) { this.evNear(e.x, e.y, VIEW, ['fx', 'blink', r2(e.x), r2(e.y), 1]); e.x = nx; e.y = ny; } }
      mx = Math.cos(ap + 1.57); my = Math.sin(ap + 1.57);
    }
    else if (d.ai === 'charge') {
      // walk in, then periodically charge in a straight line at triple speed
      e.wt -= DT;
      if (e.charge > 0) { e.charge -= DT; mx = Math.cos(e.dir) * 3; my = Math.sin(e.dir) * 3; }
      else { if (dd > 3) { mx = dx / dd; my = dy / dd; } if (e.wt <= 0) { e.wt = 3 + rnd() * 2; e.charge = 0.7; e.dir = ap; } }
    }
    else if (d.ai === 'kite') { const s = dd < 5.5 ? -1 : dd > 7 ? 1 : 0; mx = (dx / dd) * s + Math.cos(ap + 1.57) * 0.4; my = (dy / dd) * s + Math.sin(ap + 1.57) * 0.4; }
    const l = Math.max(1, Math.hypot(mx, my)) / (e.charge > 0 ? 3 : 1), sp = d.spd * (e.elite ? 1.15 : 1) * (e.aff && e.aff.includes('fast') ? 1.4 : 1);
    if (moveObj(e, (mx / l) * sp * DT, (my / l) * sp * DT, d.r * 0.8, solidForMonster)) e.dir = rnd() * PI2;
    if (!P || dd > 9.5) return;
    e.t -= DT; if (e.t > 0) return;
    const s = d.sh; e.t = s.t * (0.85 + rnd() * 0.3) * (e.elite ? 0.8 : 1);
    const extra = e.aff && e.aff.includes('multishot') ? 2 : 0, n = s.n + extra, spread = s.sp || 0.22;
    if (s.k === 'aim') for (let i = 0; i < n; i++) this.eShot(e, ap + (i - (n - 1) / 2) * spread, s.bs * (1 + (n > 3 ? i * 0.03 : 0)), s.col, 1, s.slow ? 5 : 4, s.slow ? 1 : 0);
    else if (s.k === 'ring') this.eRing(e, s.n, s.bs, s.col, (e.ph += 0.3));
    else { e.ph += 0.42; for (let i = 0; i < s.n; i++) this.eShot(e, e.ph + (i * PI2) / s.n, s.bs, s.col); }
  }
  // Treasure goblins flee from the nearest hero and escape after 30s
  goblinAI(e) {
    e.life -= DT;
    if (e.life <= 0) {
      this.enemies.delete(e.id);
      this.evNear(e.x, e.y, VIEW, ['fx', 'blink', r2(e.x), r2(e.y), 1]);
      for (const p of this.near(e.x, e.y, 40)) this.toast(p, 'The Treasure Goblin escaped through a portal!', '#a89bc4');
      return;
    }
    let near = null, bd = 14;
    for (const p of this.players.values()) { const d = dist(p, e); if (!p.dead && d < bd) { bd = d; near = p; } }
    e.wt -= DT; if (e.wt <= 0) { e.wt = 0.6 + rnd(); e.dir = near ? Math.atan2(e.y - near.y, e.x - near.x) + (rnd() - 0.5) * 1.2 : rnd() * PI2; }
    const sp = near ? e.def.spd : e.def.spd * 0.4;
    if (moveObj(e, Math.cos(e.dir) * sp * DT, Math.sin(e.dir) * sp * DT, 0.3, solidForMonster)) e.dir += 1.5 + rnd();
  }
  // Each boss has its own phases. f = remaining HP fraction.
  bossAI(e, P) {
    const f = e.hp / e.mhp; e.t1 -= DT; e.t2 -= DT; e.t3 = (e.t3 ?? 6) - DT;
    const home = e.lair || { x: C, y: C };
    if (Math.hypot(e.x - home.x, e.y - home.y) > 9) { e.x += (home.x - e.x) * DT; e.y += (home.y - e.y) * DT; }
    if (!P) return;
    const dx = P.x - e.x, dy = P.y - e.y, dd = Math.hypot(dx, dy), ap = Math.atan2(dy, dx);
    this['ai_' + e.type](e, P, f, ap, dd);
  }
  chase(e, ap, dd, want, mul = 1) { const s = dd > want ? 1 : -0.5; moveObj(e, Math.cos(ap) * s * e.def.spd * mul * DT, Math.sin(ap) * s * e.def.spd * mul * DT, 0.6, solidForMonster); }
  summon(e, type, n) {
    for (let i = 0; i < n; i++) { const a = rnd() * PI2, x = e.x + Math.cos(a) * 2, y = e.y + Math.sin(a) * 2; if (!solidForMonster(x, y)) this.spawnEnemy(type, x, y, e.lvl, false, 1, e.lair); }
    this.evNear(e.x, e.y, VIEW, ['fx', 'summon', r2(e.x), r2(e.y), 1]);
  }
  ai_warchief(e, P, f, ap, dd) {
    if (f > 0.5) {
      this.chase(e, ap, dd, 4);
      if (e.t1 <= 0) { e.t1 = 1; for (let k = -2; k <= 2; k++) this.eShot(e, ap + k * 0.16, 8, '#ffcf4a'); }
      if (e.t3 <= 0) { e.t3 = 8; this.summon(e, 'goblin', 2); }
    } else {
      this.chase(e, ap, dd, 1, 1.9); // enraged charge
      if (e.t1 <= 0) { e.t1 = 0.6; this.eRing(e, 12, 6, '#ff7a3a', (e.ph += 0.3)); }
      if (e.t2 <= 0) { e.t2 = 1.4; for (let k = -1; k <= 1; k++) this.eShot(e, ap + k * 0.2, 10, '#ffcf4a', 1.2); }
      if (e.t3 <= 0) { e.t3 = 10; this.summon(e, 'wolf', 3); }
    }
  }
  ai_treant(e, P, f, ap, dd) {
    this.chase(e, ap, dd, 5);
    if (e.t1 <= 0) { e.t1 = 1.6; this.eRing(e, 18, 4.5, '#b6ff6a', (e.ph += 0.17)); }
    if (e.t2 <= 0) { e.t2 = 0.22; e.ph2 = (e.ph2 || 0) + 0.38; for (let k = 0; k < 2; k++) this.eShot(e, e.ph2 + k * Math.PI, 3.5, '#5fb34f', 0.8, 5); }
    if (f < 0.6 && e.t3 <= 0) { e.t3 = 3; for (let k = -1; k <= 1; k++) this.eShot(e, ap + k * 0.25, 5, '#f0f0ff', 0.6, 6, 1); }
    if (f < 0.4 && (e.t4 = (e.t4 ?? 10) - DT) <= 0) { e.t4 = 12; this.summon(e, 'ent', 2); }
  }
  ai_lich(e, P, f, ap, dd) {
    this.chase(e, ap, dd, 6);
    if (e.t1 <= 0) { e.t1 = 0.1; e.ph += 0.21; for (let k = 0; k < 4; k++) this.eShot(e, e.ph + (k * Math.PI) / 2, 5.5, '#b04aff', 0.7); }
    if (e.t3 <= 0) {
      e.t3 = 4.5;
      const a = rnd() * PI2, nx = P.x + Math.cos(a) * 5, ny = P.y + Math.sin(a) * 5;
      if (!solidForMonster(nx, ny) && Math.hypot(nx - e.lair.x, ny - e.lair.y) < 9) { this.evNear(e.x, e.y, VIEW, ['fx', 'blink', r2(e.x), r2(e.y), 1]); e.x = nx; e.y = ny; }
    }
    if (f < 0.4 && e.t2 <= 0) { e.t2 = 1.4; this.eRing(e, 28, 4, '#7fe0ff'); for (let k = -2; k <= 2; k++) this.eShot(e, ap + k * 0.1, 9, '#ffffff', 1.1); }
    if (f < 0.6 && (e.t4 = (e.t4 ?? 8) - DT) <= 0) { e.t4 = 14; this.summon(e, 'wraith', 2); }
  }
  ai_boss(e, P, f, ap, dd) {
    this.chase(e, ap, dd, f > 0.33 ? 5 : 1.5, f < 0.33 ? 1.6 : 1);
    if (dd > 16) return;
    if (f > 0.66) {
      if (e.t1 <= 0) { e.t1 = 1.5; this.eRing(e, 24, 4.5, '#c58cff', (e.ph += 0.13)); }
      if (e.t2 <= 0) { e.t2 = 0.9; for (let k = -1; k <= 1; k++) this.eShot(e, ap + k * 0.18, 8, '#ffd23f'); }
    } else if (f > 0.33) {
      if (e.t1 <= 0) { e.t1 = 0.1; e.ph += 0.23; for (let k = 0; k < 4; k++) this.eShot(e, e.ph + (k * Math.PI) / 2, 5.5, '#ff4a8a', 0.8); }
      if (e.t2 <= 0) { e.t2 = 2.2; this.eRing(e, 32, 3.6, '#7fe0ff'); }
      if (e.t3 <= 0) { e.t3 = 12; this.summon(e, 'eye', 2); }
    } else {
      if (e.t1 <= 0) { e.t1 = 0.08; e.ph += 0.31; for (let k = 0; k < 3; k++) { this.eShot(e, e.ph + (k * PI2) / 3, 6, '#ff4a5a', 0.8); this.eShot(e, -e.ph + (k * PI2) / 3, 4.5, '#ffd23f', 0.7); } }
      if (e.t2 <= 0) { e.t2 = 1.2; for (let k = -2; k <= 2; k++) this.eShot(e, ap + k * 0.14, 10, '#ffffff', 1.2); }
    }
  }

  // ---------- tick ----------
  tick() {
    this.tickN++;
    if (++this.spawnT >= TICK) { this.spawnT = 0; this.manageSpawns(); this.manageEvent(); this.manageRifts(); }
    if (this.tickN % 10 === 5) for (const p of this.players.values()) if (p.h.pet) this.petLoot(p);
    if (this.tickN % (TICK * 5) === 3) for (const p of this.players.values()) this.checkAch(p);
    if (this.tickN % (TICK * 10) === 1) this.updateLeaderboard();
    this.touchShrines();

    for (const p of this.players.values()) {
      if (p.dead) {
        p.deadT -= DT;
        p.tpCd = Math.max(0, p.tpCd - DT);
        if (p.deadT <= 0) { p.dead = false; p.hp = p.st.mhp; p.mp = p.st.mmp; p.x = SPAWN.x; p.y = SPAWN.y + 2; p.lastPosT = Date.now(); this.send(p, { t: 'pos', x: p.x, y: p.y, respawn: 1 }); }
        continue;
      }
      const camp = inCamp(p.x, p.y);
      const calm = Date.now() - (p.hurtAt || 0) > 4000; // out of combat for 4s: regenerate 4% per second
      p.hp = Math.min(p.st.mhp, p.hp + (2 + p.h.lvl * 0.3 + (calm ? p.st.mhp * 0.04 : 0) + (p.st.legs.includes('regen') ? p.st.mhp * 0.02 : 0) + (camp ? p.st.mhp * 0.25 : 0)) * DT);
      p.mp = Math.min(p.st.mmp, p.mp + (p.st.mpr + p.h.lvl * 0.1 + (camp ? 20 : 0)) * DT);
      p.cd1 = Math.max(0, p.cd1 - DT); p.cd2 = Math.max(0, p.cd2 - DT); p.cd3 = Math.max(0, p.cd3 - DT); p.buff = Math.max(0, p.buff - DT); p.tpCd = Math.max(0, p.tpCd - DT);
      // shrine buffs tick down
      let buffChanged = false;
      for (const k in p.buffs) { p.buffs[k] -= DT; if (p.buffs[k] <= 0) { delete p.buffs[k]; buffChanged = true; } }
      if (buffChanged) this.refresh(p);
      // whirlwind pulses
      if (p.spin > 0) {
        p.spin -= DT; p.spinT -= DT;
        if (p.spinT <= 0) { p.spinT = 0.25; for (const e of [...this.enemies.values()]) if (dist(e, p) < 2.6 + e.def.r) this.hurtEnemy(e, p, 0.8); this.evNear(p.x, p.y, VIEW, ['fx', 'spin', r2(p.x), r2(p.y), 1]); }
      }
      // discover waypoints by walking past them
      for (const w of WAYPOINTS) if (!p.h.wps.includes(w.id) && Math.hypot(w.x - p.x, w.y - p.y) < 3) {
        p.h.wps.push(w.id); p.invDirty = true; this.questProgress(p, 'reach', w.id);
        this.toast(p, `Waypoint discovered: ${w.name}`, '#7fe0ff'); p.ev.push(['wpfound']);
      }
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
        if (b.t > b.life || blocksShot(b.x, b.y) || !this.players.has(b.owner.id)) { dead = true; if (b.explode && this.players.has(b.owner.id)) this.explode(b.owner, b.x, b.y, b.explode); break; }
        for (const e of this.enemies.values()) {
          if (Math.hypot(b.x - e.x, b.y - e.y) > e.def.r + b.r) continue;
          if (b.hit && b.hit.has(e.id)) continue;
          this.hurtEnemy(e, b.owner, b.mult);
          if (b.pierce) (b.hit || (b.hit = new Set())).add(e.id); else { dead = true; if (b.explode) this.explode(b.owner, b.x, b.y, b.explode); break; }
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
      if (a.fx) this.evNear(a.x, a.y, VIEW, ['fx', 'boom', r2(a.x), r2(a.y), a.r]);
    }

    for (const [id, g] of this.ground) {
      g.exp -= DT;
      if (g.exp <= 0) { this.ground.delete(id); continue; }
      // Potions and materials that are yours are picked up just by walking over them
      if (g.owner && isStack(g.it)) for (const p of this.players.values()) if (!p.dead && p.h.key === g.owner && Math.hypot(p.x - g.x, p.y - g.y) < 0.9) this.pickup(p, g, false);
    }

    this.snapshot();
    if (this.tickN % (TICK * 30) === 0) { this.saveAll(); for (const p of this.players.values()) this.backup(p); }
  }

  snapshot() {
    const sendGround = this.tickN % 4 === 0;
    for (const p of this.players.values()) {
      const pl = [];
      for (const o of this.players.values()) if (Math.hypot(o.x - p.x, o.y - p.y) < 40) {
        pl.push([o.id, r2(o.x), r2(o.y), r2(o.ang), o.h.cls, o.h.lvl, Math.round((o.hp / o.st.mhp) * 100), o.h.name, o.dead ? 1 : 0, o.buff > 0 ? 1 : 0, o.h.pet || '', o.h.title || '']);
      }
      const en = [];
      for (const e of this.enemies.values()) if (Math.abs(e.x - p.x) < VIEW && Math.abs(e.y - p.y) < VIEW) {
        en.push([e.id, e.type, r2(e.x), r2(e.y), Math.round((e.hp / e.mhp) * 100), e.elite ? 1 : 0, e.lvl, e.stun > 0 ? 1 : 0, e.affName || '', e.event ? 1 : 0]);
      }
      const msg = { t: 's', pl, en, ev: p.ev, me: [Math.ceil(p.hp), p.st.mhp, Math.floor(p.mp), p.st.mmp, p.h.xp, p.h.lvl >= MAX_LVL ? PARA_XP : need(p.h.lvl), p.h.lvl, p.h.gold, r2(p.cd1), r2(p.cd2), r2(p.buff), r2(p.cd3), pointsLeft(p.h), p.spin > 0 ? 1 : 0, p.h.para] };
      if (sendGround) {
        const gr = [];
        for (const g of this.ground.values()) if (this.canSee(p, g) && Math.abs(g.x - p.x) < 20 && Math.abs(g.y - p.y) < 20) {
          gr.push([g.id, r2(g.x), r2(g.y), g.it.rarity || 0, g.it.n ? `${g.it.name} x${g.it.n}` : g.it.name, g.it.slot, g.it.kind || g.it.wt || '', g.it.tier || 0, g.it.leg || '', g.it.set || '']);
        }
        msg.gr = gr;
        msg.pt = p.party ? [...p.party.members].filter((id) => id !== p.id).map((id) => this.players.get(id)).filter(Boolean)
          .map((o) => [o.id, o.h.name, o.h.cls, o.h.lvl, Math.round((o.hp / o.st.mhp) * 100), r2(o.x), r2(o.y), o.dead ? 1 : 0]) : [];
        msg.tp = Math.ceil(p.tpCd);
        msg.bf = Object.entries(p.buffs).map(([k, t]) => [k, Math.ceil(t)]);
        msg.sh = this.shrines.map((sh) => (sh.cd > 0 ? 0 : 1));
        const ev = this.event;
        const rf = p.rift;
        msg.rift = rf ? [rf.tier, Math.round(rf.progress), rf.state, Math.max(0, Math.ceil(RIFT_TIME - (Date.now() - rf.start) / 1000)), rf.doneT, rf.members.size] : null;
        msg.evt = ev ? [r2(ev.x), r2(ev.y), ev.state, ev.wave, ev.waves, ev.mobs.size, ZONE[ev.b], Math.ceil(ev.t)] : null;
      }
      if (this.tickN % (TICK * 10) === 2) msg.lb = this.lb;
      if (this.tickN % (TICK * 2) === 0) msg.who = [...this.players.values()].map((o) => [o.id, o.h.name, o.h.lvl, o.h.cls, biomeAt(o.x, o.y), o.party && o.party === p.party ? 1 : 0]);
      if (p.invDirty) {
        p.invDirty = false;
        msg.inv = { inv: p.h.inv, stash: p.h.stash, eq: p.h.eq, st: p.st, attr: p.h.attr, wps: p.h.wps, bounties: p.h.bounties, para: p.h.para, riftMax: p.h.riftMax, pets: p.h.pets, pet: p.h.pet || null, ach: p.h.ach, title: p.h.title || null, quests: p.h.quests, unlocks: unlockList(p.h) };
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
