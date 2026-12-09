// Shardlands client: connects to the server, predicts your movement, renders the shared world.
import { N, C, SPAWN, NPCS, NPC_RANGE, ZONE, LAIRS, SHRINES, WAYPOINTS, biomeAt, solid, blocksShot, inCamp, moveObj } from '../shared/world.js';
import { CLASSES, primaryShots, MONSTERS, TICK, SKILL2_LVL, SKILL3_LVL, SHRINE_TYPES, RARITY_COL } from '../shared/content.js';
import { SPR, buildMaps, itemIcon } from './art.js';
import * as UI from './ui.js';
import { SERVER_URL } from './config.js';
import { startLocal } from './local.js';
import { sfx, setMood, settings } from './audio.js';

const $ = (id) => document.getElementById(id);
const cv = $('game'), g = cv.getContext('2d');
const PI2 = Math.PI * 2, rnd = Math.random;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const { map: mapCv, mini: miniCv } = buildMaps();
const RCOL = RARITY_COL;

// ---------- shared client state (read by ui.js) ----------
export const G = {
  ws: null, online: false, inGame: false, id: 0,
  me: null,                // predicted local hero { x, y, ang, cls, name, dead }
  meArr: null,             // [hp, mhp, mp, mmp, xp, need, lvl, gold, cd1, cd2, buff]
  inv: null, stash: null, eq: {}, st: null,
  players: new Map(), enemies: new Map(), ground: [], ebs: new Map(), pbs: [], fx: [], aoes: [],
  auto: false, walkTo: null, hoverLoot: null, hoverNpc: null, hoverPlayer: null,
  party: [], who: [], tpCd: 0, seenGround: new Set(),
  buffs: [], shrineReady: SHRINES.map(() => 1), event: null, lb: [], hero: { attr: {}, wps: ['camp'], bounties: [], quests: { active: {}, done: [] }, unlocks: [] },
  send(o) { if (G.ws && G.ws.readyState === 1) G.ws.send(JSON.stringify(o)); },
};
let SC = 4, TS = 32, shake = 0, hurtFlash = 0;
const keys = {}, mouse = { x: 0, y: 0, down: false, right: false }, sticks = { move: null, aim: null };

// ---------- heroes saved in this browser ----------
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
function tokenFor(name) {
  const all = store.get('shard.heroes', {}), key = name.toLowerCase();
  if (!all[key]) {
    const b = new Uint8Array(24); crypto.getRandomValues(b);
    all[key] = { name, token: [...b].map((x) => x.toString(16).padStart(2, '0')).join('') };
    store.set('shard.heroes', all);
  }
  return all[key].token;
}
export function lastHero(mode) { const k = store.get('shard.last.' + mode, null); const all = store.get('shard.heroes', {}); return k && all[k] ? all[k].name : null; }

// ---------- networking ----------
// Online: a Shardlands server (same host, config.js, or ?server=). Solo: the engine runs in this tab.
const qs = new URLSearchParams(location.search);
const sameHost = /github\.io$/.test(location.hostname) || location.protocol === 'file:' ? '' : `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
const ONLINE_URL = qs.get('server') || sameHost || SERVER_URL;
let pendingJoin = null, onlineWs = null, localWs = null, retry = 3000;
G.mode = 'solo';
function connectOnline() {
  if (!ONLINE_URL) { UI.setOnline(false, 'Solo realm (no multiplayer server set)'); return; }
  let ws;
  try { ws = new WebSocket(ONLINE_URL); } catch { UI.setOnline(false, 'Server address is invalid'); return; }
  onlineWs = ws;
  ws.onopen = () => { G.online = true; retry = 3000; UI.setOnline(true, 'Online realm connected'); if (pendingJoin && G.mode === 'online') ws.send(JSON.stringify(pendingJoin)); };
  ws.onclose = () => {
    const was = G.online; G.online = false;
    if (G.inGame && G.mode === 'online') UI.dialog('Connection lost', 'The realm went quiet. Reconnect?', 'Reconnect', null).then(() => location.reload());
    else { UI.setOnline(false, was ? 'Online realm lost, retrying…' : 'Waking the online realm (free servers nap, up to a minute)…'); setTimeout(connectOnline, retry); retry = Math.min(30000, retry * 1.6); }
  };
  ws.onmessage = onRaw;
}
function onRaw(ev) { let m; try { m = JSON.parse(ev.data); } catch { return; } onMsg(m); }
export function join(name, cls, mode) {
  G.mode = mode;
  pendingJoin = { t: 'join', name, cls, token: tokenFor(name) };
  if (mode === 'online') { const bk = store.get('shard.bk.' + name.toLowerCase(), null); if (bk) pendingJoin.backup = bk; }
  store.set('shard.last.' + mode, name.toLowerCase());
  if (mode === 'solo') { if (!localWs) localWs = startLocal(onRaw); G.ws = localWs; G.send(pendingJoin); }
  else { G.ws = onlineWs; if (G.online) G.send(pendingJoin); }
}

function onMsg(m) {
  if (m.t === 'err') { pendingJoin = null; UI.dialog('Warning!', m.m, 'OK', null); return; }
  if (m.t === 'welcome') {
    pendingJoin = null; G.inGame = true; G.id = m.id;
    G.me = { x: m.x, y: m.y, ang: 0, cls: m.hero.cls, name: m.hero.name, dead: false, cd: 0, moving: false, face: 1 };
    UI.enterGame(m.hero);
    return;
  }
  if (m.t === 'pos') { if (G.me) { G.me.x = m.x; G.me.y = m.y; } if (m.respawn) { G.me.dead = false; UI.closeDialog(); } return; }
  if (m.t === 'dead') { sfx('death'); setTimeout(() => UI.tutorial('death'), 4500); G.me.dead = true; UI.dialog('You died', `Slain by ${m.by}. Lost ${m.lost} gold. Respawning at camp…`, null, null); return; }
  if (m.t === 'backup') { if (G.mode === 'online') store.set('shard.bk.' + m.key, { data: m.data, sig: m.sig }); return; }
  if (m.t === 's') return onSnap(m);
}

function onSnap(m) {
  const seen = new Set();
  for (const a of m.pl) {
    const [id, x, y, ang, cls, lvl, hp, name, dead, buff, pet, title] = a;
    seen.add(id);
    if (id === G.id) { G.me.lvl = lvl; G.me.buff = buff; G.me.pet = pet; G.me.title = title; continue; }
    let p = G.players.get(id);
    if (!p) { p = { x, y }; G.players.set(id, p); }
    Object.assign(p, { tx: x, ty: y, ang, cls, lvl, hp, name, dead, buff, pet, title });
  }
  for (const id of G.players.keys()) if (!seen.has(id)) G.players.delete(id);
  const seenE = new Set();
  for (const a of m.en) {
    const [id, type, x, y, hp, elite, lvl, stun, affName, ev] = a;
    seenE.add(id);
    let e = G.enemies.get(id);
    if (!e) { e = { x, y, flash: 0, ph: rnd() * 6, face: 1 }; G.enemies.set(id, e); }
    else if (Math.hypot(x - e.x, y - e.y) > 3) { e.x = x; e.y = y; } // teleports snap instead of sliding
    if (x !== e.tx) e.face = x < (e.tx ?? x) ? -1 : 1;
    Object.assign(e, { type, tx: x, ty: y, hp, elite, lvl, stun, affName, ev });
  }
  for (const id of G.enemies.keys()) if (!seenE.has(id)) G.enemies.delete(id);
  G.meArr = m.me;
  if (m.gr) {
    G.ground = m.gr.map(([id, x, y, r, name, slot, kind, tier, leg, set]) => ({ id, x, y, r, name, slot, kind, tier, leg, set }));
    let best = 0;
    for (const it of G.ground) if (!G.seenGround.has(it.id)) { G.seenGround.add(it.id); if (it.slot !== 'potion' && it.slot !== 'mat' && it.slot !== 'gem') best = Math.max(best, it.r); }
    if (best >= 1) sfx('drop' + Math.min(3, best));
  }
  if (m.pt) { G.party = m.pt.map(([id, name, cls, lvl, hp, x, y, dead]) => ({ id, name, cls, lvl, hp, x, y, dead })); G.tpCd = m.tp || 0; UI.renderParty(); }
  if (m.who) { G.who = m.who.map(([id, name, lvl, cls, b, party]) => ({ id, name, lvl, cls, zone: ZONE[b] || '', party })); UI.renderPlayers(); }
  if (m.inv) { const had = !!G.inv; G.inv = m.inv.inv; G.stash = m.inv.stash; G.eq = m.inv.eq; G.st = m.inv.st; Object.assign(G.hero, { attr: m.inv.attr, wps: m.inv.wps, bounties: m.inv.bounties, para: m.inv.para, riftMax: m.inv.riftMax, pets: m.inv.pets, pet: m.inv.pet, ach: m.inv.ach, title: m.inv.title, quests: m.inv.quests, unlocks: m.inv.unlocks || [] }); UI.renderInventory(); UI.renderPanels(); if (had) UI.invChanged(); }
  if (m.bf) G.buffs = m.bf;
  if (m.sh) G.shrineReady = m.sh;
  if ('evt' in m) G.event = m.evt ? { x: m.evt[0], y: m.evt[1], state: m.evt[2], wave: m.evt[3], waves: m.evt[4], left: m.evt[5], zone: m.evt[6], t: m.evt[7] } : null;
  if (m.lb) { G.lb = m.lb; UI.renderPlayers(); }
  if ('rift' in m) G.rift = m.rift ? { tier: m.rift[0], progress: m.rift[1], state: m.rift[2], left: m.rift[3], doneT: m.rift[4], members: m.rift[5] } : null;
  for (const e of m.ev) onEvent(e);
  tutorialTriggers();
}
let tutT = 0;
function tutorialTriggers() {
  if (++tutT % 10 || !G.me || !G.meArr) return;
  if (G.ground.some((it) => it.slot !== 'potion')) UI.tutorial('loot');
  for (const e of G.enemies.values()) { if (e.elite) UI.tutorial('champion'); if (MONSTERS[e.type].tgob) UI.tutorial('goblin'); if (MONSTERS[e.type].boss && !G.rift) UI.tutorial('boss'); }
  if (G.players.size) UI.tutorial('party');
  if (G.meArr[0] < G.meArr[1] * 0.4 && G.meArr[0] > 0) UI.tutorial('lowhp');
  if (G.rift) UI.tutorial('rift');
  if (G.event) UI.tutorial('meteor');
  if (SHRINES.some((sh) => Math.hypot(sh.x - G.me.x, sh.y - G.me.y) < 6)) UI.tutorial('shrine');
  if (WAYPOINTS.some((w) => w.id !== 'camp' && Math.hypot(w.x - G.me.x, w.y - G.me.y) < 5)) UI.tutorial('waypoint');
}

const LEGCODE = [null, 'multishot', 'pierce'];
function onEvent(e) {
  switch (e[0]) {
    case 'eb': { const [, id, x, y, a, bs, col, size, slow] = e; G.ebs.set(id, { id, x, y, vx: Math.cos(a) * bs, vy: Math.sin(a) * bs, a, t: 0, life: 9 / bs, col, size, slow }); break; }
    case 'pb': { const [, , x, y, a, cls, leg, wt] = e; spawnShots(x, y, a, primaryShots(cls, LEGCODE[leg], wt), true); break; }
    case 'sk': skillFx(e); break;
    case 'dm': { const [, x, y, d, crit, by] = e; const en = nearestEnemy(x, y); if (en) en.flash = 0.08; if (settings.nums) num(x, y - 0.6, crit ? `${d}!` : d, crit ? '#ffd23f' : by === G.id ? '#ffffff' : '#b8c6ff', crit ? 1.35 : 1); if (by === G.id) sfx(crit ? 'crit' : 'hit'); break; }
    case 'dmgp': { const [, pid, d] = e; const p = pid === G.id ? G.me : G.players.get(pid); if (p) num(p.x, p.y - 0.9, `-${d}`, '#ff5a5a', 1.1); if (pid === G.id) { hurtFlash = 0.25; shake = 0.15; sfx('hurt'); } break; }
    case 'die': { const en = G.enemies.get(e[1]); if (en) { const m = MONSTERS[en.type]; burst(en.x, en.y, m.sh ? m.sh.col : '#ffd23f', m.boss ? 40 : 12); if (m.boss) { sfx('bossdown'); shake = 0.5; } else sfx('kill'); G.enemies.delete(e[1]); } break; }
    case 'gold': num(e[1], e[2] - 1.1, `+${e[3]}g`, '#ffd23f', 0.9); sfx('coin'); break;
    case 'lv': { const p = e[1] === G.id ? G.me : G.players.get(e[1]); if (p) { ring(p.x, p.y, '#ffd23f', 2.5); num(p.x, p.y - 1.4, 'LEVEL UP!', '#ffd23f', 1.4); } if (e[1] === G.id) { sfx('levelup'); UI.tutorial('levelup'); } break; }
    case 'fx': {
      const [, k, x, y] = e, col = { blink: '#c58cff', hp: '#ff7a85', mp: '#8ac0ff', forge: '#ffb05a', summon: '#ff4a5a' }[k] || '#fff';
      ring(x, y, col, k === 'forge' ? 1.5 : k === 'summon' ? 2.5 : 1.2);
      if (k === 'forge') { burst(x, y, '#ffb05a', 14); sfx('forge'); }
      if ((k === 'hp' || k === 'mp') && G.me && Math.hypot(x - G.me.x, y - G.me.y) < 1) sfx('potion');
      if (k === 'blink' && G.me && Math.hypot(x - G.me.x, y - G.me.y) < 12) sfx('blink');
      if (k === 'boom') { burst(x, y, '#ff9a4a', 26); ring(x, y, '#ffd23f', e[4] || 2.5); ring(x, y, '#ff5a1a', (e[4] || 2.5) * 0.6); shake = 0.25; sfx('boom'); }
      if (k === 'spin') { ring(x, y, '#ffd27a', 2.6); if (G.me && Math.hypot(x - G.me.x, y - G.me.y) < 1) sfx('slash'); }
      if (k === 'gem') { burst(x, y, '#ffe08a', 10); sfx('gem'); }
      if (k === 'shrine') { burst(x, y, '#ffffff', 16); ring(x, y, '#ffffff', 2); }
      if (k === 'jackpot') { burst(x, y, '#ffd23f', 40); ring(x, y, '#ffd23f', 3); sfx('drop3'); }
      if (k === 'waypoint') { ring(x, y, '#4aa8ff', 1.6); burst(x, y, '#4aa8ff', 12); sfx('blink'); }
      break;
    }
    case 'meteor': sfx('meteor'); shake = 0.4; UI.addChat('', `A Shard Meteor crashed in the ${ZONE[biomeAt(e[1], e[2])] || 'wilds'}. It's marked on your minimap.`, false, true); break;
    case 'shrine': sfx('shrine'); break;
    case 'goblin': sfx('goblin'); break;
    case 'bounty': sfx('bounty'); break;
    case 'wpfound': sfx('waypoint'); break;
    case 'riftin': sfx('waypoint'); shake = 0.3; break;
    case 'ach': sfx('levelup'); break;
    case 'qaccept': sfx('pickup'); UI.tutorial('quest'); break;
    case 'qready': sfx('bounty'); break;
    case 'qdone': sfx('levelup'); break;
    case 'unlock': sfx('shrine'); UI.tutorial('unlock_' + e[1]); break;
    case 'roar': sfx('roar'); shake = 0.6; break;
    case 'pinv': sfx('bell'); UI.partyInvite(e[1], e[2]); break;
    case 'msg': UI.toast(e[1], e[2]); if (/^Picked up|^\+ /.test(e[1])) sfx('pickup'); if (/^Salvaged/.test(e[1])) sfx('salvage'); break;
    case 'chat': UI.addChat(e[2], e[3], e[1] === G.id, false, e[4]); if (e[1] !== G.id) sfx('chat'); break;
  }
}
function nearestEnemy(x, y) { let b = null, bd = 1.5; for (const en of G.enemies.values()) { const d = Math.hypot(en.x - x, en.y - y); if (d < bd) { bd = d; b = en; } } return b; }

// ---------- effects ----------
function num(x, y, t, col, s = 1) { G.fx.push({ k: 'n', x, y, t: String(t), col, s, life: 0.9 }); }
function ring(x, y, col, r) { G.fx.push({ k: 'r', x, y, col, r, life: 0.45, max: 0.45 }); }
function burst(x, y, col, n) { for (let i = 0; i < n; i++) G.fx.push({ k: 'p', x, y, vx: (rnd() - 0.5) * 7, vy: (rnd() - 0.5) * 7, col, life: 0.5 }); }
function spawnShots(x, y, a, shots, remote) {
  for (const s of shots) {
    const ang = a + s.da;
    G.pbs.push({ x, y, bx: x, by: y, a: ang, vx: Math.cos(ang) * s.bs, vy: Math.sin(ang) * s.bs, t: 0, life: s.rng / s.bs, w: s.w, h: s.h, r: s.r, col: s.col, look: s.look, wave: s.wave, pierce: s.pierce, remote });
  }
}
function skillFx(e) {
  const [, pid, k, cls, x, y, ang, tx, ty] = e, id = CLASSES[cls].id;
  if (G.me && Math.hypot(x - G.me.x, y - G.me.y) < 14) sfx({ wizard: ['nova', 'blink', 'meteor'], archer: ['volley', 'rain', 'bolt'], knight: ['bash', 'warcry', 'warcry'] }[id][k - 1]);
  if (id === 'wizard' && k === 1) { spawnShots(x, y, 0, Array.from({ length: 16 }, (_, i) => ({ da: (i * PI2) / 16, bs: 13, rng: 6.5, w: 4, h: 4, r: 0.25, col: '#ffe08a', look: 'bolt3', wave: 0, pierce: false })), pid !== G.id); ring(x, y, '#ffe08a', 3); }
  if (id === 'wizard' && k === 2) { ring(tx, ty, '#c58cff', 1.4); burst(tx, ty, '#c58cff', 10); }
  if (id === 'archer' && k === 1) spawnShots(x, y, ang, [-2, -1, 0, 1, 2].map((i) => ({ da: i * 0.12, bs: 19, rng: 12, w: 9, h: 3, r: 0.22, col: '#eaffc0', look: 'arrow', wave: 0, pierce: true })), pid !== G.id);
  if (id === 'archer' && k === 2) G.aoes.push({ x: tx, y: ty, r: 2.5, t: 0.6 });
  if (id === 'knight' && k === 1) { ring(x, y, '#ffd27a', 3.2); shake = 0.2; }
  if (id === 'knight' && k === 2) { ring(x, y, '#ff7a5a', 2); num(x, y - 1.3, 'WAR CRY!', '#ffb09a', 1.2); }
  if (id === 'wizard' && k === 3) G.aoes.push({ x: tx, y: ty, r: 3, t: 0.8, max: 0.8, col: '#ff7a1a', meteor: true });
  if (id === 'archer' && k === 3) spawnShots(x, y, ang, [{ da: 0, bs: 14, rng: 10, w: 10, h: 4, r: 0.3, col: '#ff9a4a', look: 'arrow', wave: 0, pierce: false }], pid !== G.id);
  if (id === 'knight' && k === 3) num(x, y - 1.3, 'WHIRLWIND!', '#ffd27a', 1.2);
}

// ---------- input ----------
// Block native image drags and text selection (inputs excepted)
addEventListener('dragstart', (e) => e.preventDefault());
addEventListener('selectstart', (e) => { if (!(e.target.closest && e.target.closest('input,textarea'))) e.preventDefault(); });
const typing = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); };
addEventListener('keydown', (e) => {
  if (!G.inGame) return;
  if (e.key === 'Enter' && !typing()) { e.preventDefault(); $('chatin').focus(); return; }
  if (e.key === 'Escape') { if (typing()) document.activeElement.blur(); else UI.closeAll(); return; }
  if (e.key === 'Tab') { e.preventDefault(); if (!typing()) UI.toggle('w-inv'); return; }
  if (typing()) return;
  keys[e.code] = true;
  if (e.code === 'Space') { e.preventDefault(); skill(1); }
  if (e.code === 'KeyQ') skill(2);
  if (e.code === 'KeyR') skill(3);
  if (e.code === 'KeyC') UI.toggle('w-char');
  if (e.code === 'KeyB') UI.toggle('w-bounty');
  if (e.code === 'KeyL') UI.toggle('w-qlog');
  if (e.code === 'Digit1') G.send({ t: 'pot', k: 'hp' });
  if (e.code === 'Digit2') G.send({ t: 'pot', k: 'mp' });

  if (e.code === 'KeyP') UI.toggle('w-players');
  if (e.code === 'KeyO') UI.toggle('w-settings');
  if (e.code === 'KeyH') UI.toggle('w-help');
  if (e.code === 'KeyE') useKey();
  if (e.code === 'KeyF') { G.auto = !G.auto; UI.toast(`Auto-attack ${G.auto ? 'on' : 'off'}`); }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; });
const toCanvas = (e) => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) * cv.width) / r.width, ((e.clientY - r.top) * cv.height) / r.height]; };
cv.addEventListener('pointerdown', (e) => {
  if (!G.inGame) return;
  if (typing()) document.activeElement.blur();
  try { cv.setPointerCapture(e.pointerId); } catch {}
  e.preventDefault();
  const [x, y] = toCanvas(e);
  if (e.pointerType === 'mouse') {
    mouse.x = x; mouse.y = y;
    if (e.button === 2) { skill(1); return; }
    if (e.button !== 0) return;
    if (G.hoverLoot) { G.walkTo = { id: G.hoverLoot.id, x: G.hoverLoot.x, y: G.hoverLoot.y }; return; }
    if (G.hoverNpc) { interact(G.hoverNpc); return; }
    if (G.hoverPlayer) { UI.offerInvite(G.hoverPlayer); return; }
    mouse.down = true; return;
  }
  const s = { id: e.pointerId, ox: x, oy: y, dx: 0, dy: 0 };
  if (x < cv.width / 2) sticks.move = s; else sticks.aim = s;
});
cv.addEventListener('pointermove', (e) => {
  const [x, y] = toCanvas(e);
  if (e.pointerType === 'mouse') { mouse.x = x; mouse.y = y; return; }
  for (const s of [sticks.move, sticks.aim]) if (s && s.id === e.pointerId) { s.dx = x - s.ox; s.dy = y - s.oy; }
});
const up = (e) => {
  if (e.pointerType === 'mouse') { if (e.button === 0) mouse.down = false; return; }
  if (sticks.move && sticks.move.id === e.pointerId) sticks.move = null;
  if (sticks.aim && sticks.aim.id === e.pointerId) sticks.aim = null;
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('contextmenu', (e) => e.preventDefault());

const worldMouse = () => ({ x: G.me.x + (mouse.x - cv.width / 2) / TS, y: G.me.y + (mouse.y - cv.height / 2) / TS });
export function skill(k) {
  if (!G.me || G.me.dead || !G.meArr) return;
  if (k === 2 && G.meArr[6] < SKILL2_LVL) return UI.toast(`${CLASSES[G.me.cls].s2.name} unlocks at level ${SKILL2_LVL}`, '#a89bc4');
  if (k === 3 && G.meArr[6] < SKILL3_LVL) return UI.toast(`${CLASSES[G.me.cls].s3.name} unlocks at level ${SKILL3_LVL}`, '#a89bc4');
  if ([0, G.meArr[8], G.meArr[9], G.meArr[11]][k] > 0) return;
  const w = worldMouse();
  G.send({ t: 'skill', k, ang: G.me.ang, tx: w.x, ty: w.y });
}
export function interact(which) {
  if (!G.me) return;
  const k = which || nearNpc();
  if (!k) return;
  if (Math.hypot(G.me.x - NPCS[k].x, G.me.y - NPCS[k].y) > NPC_RANGE) { G.walkTo = { npc: k, x: NPCS[k].x, y: NPCS[k].y + 1 }; return; }
  UI.openNpc(k);
}
// E: pick up the hovered or nearest item on the ground; with no loot around, talk to a camp NPC
function nearestLoot(range) {
  let best = null, bd = range;
  for (const it of G.ground) { const d = Math.hypot(it.x - G.me.x, it.y - G.me.y); if (d < bd) { bd = d; best = it; } }
  return best;
}
function useKey() {
  if (!G.me || G.me.dead) return;
  const it = (G.hoverLoot && Math.hypot(G.hoverLoot.x - G.me.x, G.hoverLoot.y - G.me.y) < 6 ? G.hoverLoot : null) || nearestLoot(2.2) || (nearNpc() ? null : nearestLoot(5));
  if (it) {
    if (Math.hypot(it.x - G.me.x, it.y - G.me.y) < 2.2) G.send({ t: 'pick', id: it.id });
    else G.walkTo = { id: it.id, x: it.x, y: it.y };
    return;
  }
  if (nearWaypoint()) return UI.isOpen('waypoints') ? UI.toggle('w-wp') : UI.lockedNotice('waypoints');
  interact();
}
export function nearWaypoint() { return WAYPOINTS.find((w) => Math.hypot(w.x - G.me.x, w.y - G.me.y) < 2.6) || null; }
export function nearNpc() { for (const k in NPCS) if (Math.hypot(G.me.x - NPCS[k].x, G.me.y - NPCS[k].y) < NPC_RANGE) return k; return null; }

// ---------- simulation ----------
let sendT = 0;
function update(dt) {
  if (!G.inGame || !G.me) return;
  const me = G.me, st = G.st;
  for (const p of G.players.values()) { const f = Math.min(1, dt * 12); p.x += (p.tx - p.x) * f; p.y += (p.ty - p.y) * f; }
  for (const e of G.enemies.values()) { const f = Math.min(1, dt * 12); e.x += (e.tx - e.x) * f; e.y += (e.ty - e.y) * f; e.flash -= dt; }

  if (!me.dead && st) {
    let mx = 0, my = 0;
    if (!typing()) { if (keys.KeyW || keys.ArrowUp) my--; if (keys.KeyS || keys.ArrowDown) my++; if (keys.KeyA || keys.ArrowLeft) mx--; if (keys.KeyD || keys.ArrowRight) mx++; }
    if (sticks.move) { const m = Math.hypot(sticks.move.dx, sticks.move.dy); if (m > 6) { mx = (sticks.move.dx / m) * Math.min(1, m / 45); my = (sticks.move.dy / m) * Math.min(1, m / 45); } }
    if (mx || my) G.walkTo = null;
    if (G.walkTo) {
      const w = G.walkTo, d = Math.hypot(w.x - me.x, w.y - me.y);
      if (d < (w.npc ? 1.6 : 1.4)) { if (w.npc) UI.openNpc(w.npc); else G.send({ t: 'pick', id: w.id }); G.walkTo = null; }
      else { mx = (w.x - me.x) / d; my = (w.y - me.y) / d; }
    }
    const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
    me.slowT = Math.max(0, (me.slowT || 0) - dt);
    const spd = st.spd * (me.slowT > 0 ? 0.55 : 1);
    moveObj(me, mx * spd * dt, my * spd * dt, 0.3, solid);
    me.moving = l > 0;
    if (sticks.aim && Math.hypot(sticks.aim.dx, sticks.aim.dy) > 10) me.ang = Math.atan2(sticks.aim.dy, sticks.aim.dx);
    else if (!sticks.move) me.ang = Math.atan2(mouse.y - cv.height / 2, mouse.x - cv.width / 2);
    else if (l > 0) me.ang = Math.atan2(my, mx);
    me.face = Math.cos(me.ang) < 0 ? -1 : 1;
    me.cd -= dt;
    const firing = (mouse.down || G.auto || !!sticks.aim) && !inCamp(me.x, me.y) && !UI.dragging();
    if (firing && me.cd <= 0) {
      me.cd = 1 / st.rof;
      const shots = primaryShots(me.cls, st.weaponLeg, st.wt);
      spawnShots(me.x, me.y, me.ang, shots, false); sfx(shots[0].look);
      G.send({ t: 'shoot', ang: +me.ang.toFixed(3) });
    }
    sendT -= dt;
    if (sendT <= 0) { sendT = 1 / TICK; G.send({ t: 'in', x: +me.x.toFixed(2), y: +me.y.toFixed(2), ang: +me.ang.toFixed(2) }); }
  }

  // enemy bullets: simulated locally, you report your own hits
  for (const [id, b] of G.ebs) {
    b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.t > b.life || blocksShot(b.x, b.y) || inCamp(b.x, b.y)) { G.ebs.delete(id); continue; }
    // small hitbox, like RotMG
    if (!me.dead && Math.hypot(b.x - me.x, b.y - me.y) < 0.2 + b.size * 0.03) { G.send({ t: 'hit', id }); if (b.slow) { me.slowT = 1.6; num(me.x, me.y - 1.6, 'SLOWED', '#d8d8ff', 0.8); } G.ebs.delete(id); }
  }
  // player projectiles (visual only, the server decides hits)
  for (let i = G.pbs.length - 1; i >= 0; i--) {
    const b = G.pbs[i]; b.t += dt; b.bx += b.vx * dt; b.by += b.vy * dt;
    if (b.wave) { const o = Math.sin(b.t * 22) * 0.28 * b.wave; b.x = b.bx - Math.sin(b.a) * o; b.y = b.by + Math.cos(b.a) * o; } else { b.x = b.bx; b.y = b.by; }
    let dead = b.t > b.life || blocksShot(b.x, b.y);
    if (!dead && !b.pierce) for (const e of G.enemies.values()) if (Math.hypot(e.x - b.x, e.y - b.y) < MONSTERS[e.type].r + b.r) { dead = true; break; }
    if (dead) G.pbs.splice(i, 1);
  }
  for (let i = G.aoes.length - 1; i >= 0; i--) { const a = G.aoes[i]; a.t -= dt; if (a.t <= 0) { G.aoes.splice(i, 1); if (!a.meteor) { burst(a.x, a.y, '#eaffc0', 18); ring(a.x, a.y, '#eaffc0', a.r); shake = 0.12; } } }
  for (let i = G.fx.length - 1; i >= 0; i--) { const f = G.fx[i]; f.life -= dt; if (f.k === 'n') f.y -= dt * 1.1; if (f.k === 'p') { f.x += f.vx * dt; f.y += f.vy * dt; } if (f.life <= 0) G.fx.splice(i, 1); }
  shake = Math.max(0, shake - dt); hurtFlash = Math.max(0, hurtFlash - dt);
  setMood([...G.enemies.values()].some((e) => MONSTERS[e.type].boss && Math.hypot(e.x - me.x, e.y - me.y) < 24) ? 'boss' : 'calm');
  UI.tick(dt);
}

// ---------- rendering ----------
function drawSpr(name, x, y, ox, oy, flip, bob, flash, scale = 1) {
  const s = SPR[name], w = s.width * SC * scale, h = s.height * SC * scale;
  const dx = Math.round(ox + x * TS - w / 2), dy = Math.round(oy + y * TS - h + SC * 3 - (bob || 0));
  g.fillStyle = '#0006'; g.beginPath(); g.ellipse(ox + x * TS, oy + y * TS + SC * 2, w * 0.32, SC * 1.6, 0, 0, PI2); g.fill();
  if (flash) g.filter = 'brightness(3)';
  if (flip) { g.save(); g.translate(dx + w, dy); g.scale(-1, 1); g.drawImage(s, 0, 0, w, h); g.restore(); } else g.drawImage(s, dx, dy, w, h);
  if (flash) g.filter = 'none';
  return dy;
}
function label(t, x, y, col, size) {
  g.font = `700 ${size || SC * 3}px Silkscreen, monospace`; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = '#000';
  g.strokeText(t, x, y); g.fillStyle = col || '#fff'; g.fillText(t, x, y);
}
function hpBar(x, y, w, f, col) { g.fillStyle = '#000'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, SC + 2); g.fillStyle = '#3a1018'; g.fillRect(x - w / 2, y, w, SC); g.fillStyle = col; g.fillRect(x - w / 2, y, w * clamp(f, 0, 1), SC); }

// Pets trail behind their owner; titles sit under the feet
function drawPet(o, ox, oy, now) {
  if (!o.pet || o.dead) return;
  const tx = o.x - (o.face || (Math.cos(o.ang || 0) < 0 ? -1 : 1)) * 0.9, ty = o.y + 0.35;
  if (o.px === undefined || Math.hypot(o.px - tx, o.py - ty) > 8) { o.px = tx; o.py = ty; }
  o.px += (tx - o.px) * 0.08; o.py += (ty - o.py) * 0.08;
  drawSpr(o.pet, o.px, o.py, ox, oy, tx < o.px, Math.abs(Math.sin(now / 150)) * SC * 0.7, false, 0.6);
}
function drawTitle(o, ox, oy) { if (o.title) label(o.title, ox + o.x * TS, oy + o.y * TS + SC * 9, '#ffb05a', SC * 2.4); }
let camT = 0;
function render(now) {
  const W = cv.width, H = cv.height; g.imageSmoothingEnabled = false;
  camT += 0.016;
  const cam = G.me || { x: C + Math.cos(camT * 0.05) * 60, y: C + Math.sin(camT * 0.05) * 60 };
  const sx0 = shake > 0 ? (rnd() - 0.5) * SC * 3 : 0, sy0 = shake > 0 ? (rnd() - 0.5) * SC * 3 : 0;
  const ox = Math.round(W / 2 - cam.x * TS + sx0), oy = Math.round(H / 2 - cam.y * TS + sy0);
  g.fillStyle = '#24508a'; g.fillRect(0, 0, W, H);
  const sx = Math.max(0, Math.floor(-ox / TS)), sy = Math.max(0, Math.floor(-oy / TS)), ex = Math.min(N, Math.ceil((W - ox) / TS)), ey = Math.min(N, Math.ceil((H - oy) / TS));
  if (ex > sx && ey > sy) g.drawImage(mapCv, sx * 8, sy * 8, (ex - sx) * 8, (ey - sy) * 8, ox + sx * TS, oy + sy * TS, (ex - sx) * TS, (ey - sy) * TS);

  // camp
  drawSpr('fountain', SPAWN.x, SPAWN.y, ox, oy); drawSpr('flag', SPAWN.x + 4, SPAWN.y + 2, ox, oy); drawSpr('flag', SPAWN.x - 4, SPAWN.y + 2, ox, oy, true);
  const wm = G.me ? worldMouse() : { x: -9, y: -9 };
  G.hoverNpc = null;
  for (const k in NPCS) {
    const n = NPCS[k], dy = drawSpr(k, n.x, n.y, ox, oy, k === 'smith', k === 'stash' ? 0 : Math.abs(Math.sin(now / 400)) * SC * 0.5);
    const hov = Math.hypot(wm.x - n.x, wm.y - (n.y - 0.4)) < 0.8;
    if (hov) G.hoverNpc = k;
    label(n.name, ox + n.x * TS, dy - SC * 1.5, hov ? '#ffd23f' : '#dfe7ff');
    const mark = UI.npcMark(k);
    if (mark) label(mark, ox + n.x * TS, dy - SC * (G.me && Math.hypot(G.me.x - n.x, G.me.y - n.y) < NPC_RANGE ? 9 : 5) + Math.sin(now / 200) * SC, mark === '?' ? '#7fe06a' : '#ffd23f', SC * 6);
    if (G.me && Math.hypot(G.me.x - n.x, G.me.y - n.y) < NPC_RANGE) label('[E]', ox + n.x * TS, dy - SC * 5, '#ffd23f');
  }

  // shrines, waypoints, the meteor
  SHRINES.forEach((sh, i) => {
    if (Math.abs(sh.x - cam.x) > W / TS || Math.abs(sh.y - cam.y) > H / TS) return;
    const ready = G.shrineReady[i], dy = drawSpr(ready ? 'shrine_' + sh.type : 'shrine_off', sh.x, sh.y, ox, oy, false, ready ? Math.sin(now / 300) * SC * 0.5 : 0);
    if (ready) { g.fillStyle = SHRINE_TYPES[sh.type].col + '33'; g.beginPath(); g.arc(ox + sh.x * TS, oy + sh.y * TS - SC * 6, TS * 0.7, 0, PI2); g.fill(); }
    if (G.me && Math.hypot(G.me.x - sh.x, G.me.y - sh.y) < 6) label(ready ? `${SHRINE_TYPES[sh.type].name}: ${SHRINE_TYPES[sh.type].desc}` : 'Shrine (recharging)', ox + sh.x * TS, dy - SC * 1.5, ready ? SHRINE_TYPES[sh.type].col : '#8a8aa0', SC * 2.6);
  });
  for (const w of WAYPOINTS) {
    if (Math.abs(w.x - cam.x) > W / TS || Math.abs(w.y - cam.y) > H / TS) continue;
    const on = G.hero.wps.includes(w.id), dy = drawSpr(on ? 'waypoint' : 'waypoint_off', w.x, w.y, ox, oy, false, 0, false, 1.3);
    if (on) { g.fillStyle = '#4aa8ff22'; g.beginPath(); g.arc(ox + w.x * TS, oy + w.y * TS - SC * 3, TS * (0.8 + Math.sin(now / 400) * 0.1), 0, PI2); g.fill(); }
    const nearW = G.me && Math.hypot(G.me.x - w.x, G.me.y - w.y) < 2.6;
    label(on ? w.name : `${w.name} (walk here to unlock)`, ox + w.x * TS, dy - SC * 1.5, on ? '#8fe8ff' : '#a0a8c0', SC * 2.6);
    if (nearW) label('[E] Travel', ox + w.x * TS, dy - SC * 5, '#ffd23f');
  }
  if (G.event) {
    const ev = G.event, x = ox + ev.x * TS, y = oy + ev.y * TS;
    g.fillStyle = `rgba(127,224,255,${0.15 + 0.1 * Math.sin(now / 200)})`; g.beginPath(); g.arc(x, y, TS * (ev.state === 'active' ? 7 : 2), 0, PI2); g.fill();
    const dy = drawSpr('meteor', ev.x, ev.y, ox, oy, false, Math.sin(now / 250) * SC, false, 1.6);
    label(ev.state === 'waiting' ? 'Shard Meteor: come close to start' : `Wave ${ev.wave}/${ev.waves} · ${ev.left} left`, x, dy - SC * 1.5, '#7fe0ff', SC * 3);
  }

  // ground loot: beams for magic+, icons, labels
  G.hoverLoot = null;
  const showAll = keys.AltLeft || keys.AltRight;
  for (const it of G.ground) {
    const x = ox + it.x * TS, y = oy + it.y * TS;
    if (it.r >= 1 && it.slot !== 'mat' && it.slot !== 'potion' && it.slot !== 'gem') {
      const grad = g.createLinearGradient(0, y - TS * 3, 0, y);
      grad.addColorStop(0, RCOL[it.r] + '00'); grad.addColorStop(1, RCOL[it.r] + (it.r >= 3 ? 'cc' : '88'));
      g.fillStyle = grad; const bw = SC * (it.r >= 3 ? 3 : 2) + Math.sin(now / 200) * SC * 0.4; g.fillRect(x - bw / 2, y - TS * 3, bw, TS * 3);
    }
    const ic = itemIcon({ slot: it.slot, kind: it.kind, wt: it.kind, tier: it.tier, leg: it.leg, set: it.set });
    const s = Math.min(1.6, (TS * 0.9) / Math.max(ic.width, ic.height) * 1.2), iw = ic.width * s, ih = ic.height * s;
    g.drawImage(ic, Math.round(x - iw / 2), Math.round(y - ih / 2 - SC * 2), iw, ih);
    const near = G.me && Math.hypot(G.me.x - it.x, G.me.y - it.y) < 7, inReach = G.me && it === nearestLoot(2.2);
    const hov = Math.hypot(wm.x - it.x, wm.y - it.y + 0.3) < 0.6;
    if (hov) G.hoverLoot = it;
    if (near || hov || showAll || it.r >= 2) {
      g.font = `700 ${SC * 3}px Silkscreen, monospace`;
      const tw = g.measureText(it.name).width + SC * 3, ty = y - ih / 2 - SC * 5;
      g.fillStyle = hov ? '#2a3570ee' : '#0b0f22d0'; g.fillRect(x - tw / 2, ty - SC * 3.2, tw, SC * 4.2);
      if (hov) { g.strokeStyle = RCOL[it.r]; g.lineWidth = 2; g.strokeRect(x - tw / 2, ty - SC * 3.2, tw, SC * 4.2); }
      g.fillStyle = RCOL[it.r]; g.textAlign = 'center'; g.fillText(it.name, x, ty);
      if (inReach) label('[E]', x, ty - SC * 4.5, '#ffd23f');
    }
  }


  // archer rain markers
  for (const a of G.aoes) {
    g.strokeStyle = a.col || '#eaffc0'; g.lineWidth = SC; g.globalAlpha = 0.5 + 0.5 * Math.sin(now / 60); g.beginPath(); g.arc(ox + a.x * TS, oy + a.y * TS, a.r * TS, 0, PI2); g.stroke(); g.globalAlpha = 1;
    if (a.meteor) { // a falling rock
      const f = a.t / a.max, mx = ox + (a.x + f * 4) * TS, my = oy + (a.y - f * 8) * TS, r = SC * 4;
      g.fillStyle = '#ff9a4a55'; g.beginPath(); g.arc(mx + f * TS, my - f * TS, r * 1.6, 0, PI2); g.fill();
      g.fillStyle = '#000'; g.beginPath(); g.arc(mx, my, r + SC, 0, PI2); g.fill(); g.fillStyle = '#7a3a1a'; g.beginPath(); g.arc(mx, my, r, 0, PI2); g.fill(); g.fillStyle = '#ffb05a'; g.fillRect(mx - SC, my - SC * 2, SC * 2, SC);
    }
  }

  // entities, y-sorted
  const ents = [];
  for (const e of G.enemies.values()) ents.push({ y: e.y, f: () => {
    const m = MONSTERS[e.type];
    if (m.tgob) { g.fillStyle = `rgba(255,210,63,${0.25 + 0.15 * Math.sin(now / 90)})`; g.beginPath(); g.arc(ox + e.x * TS, oy + e.y * TS - SC * 3, TS * 0.7, 0, PI2); g.fill(); if (rnd() < 0.3) G.fx.push({ k: 'p', x: e.x + (rnd() - 0.5), y: e.y - rnd(), vx: 0, vy: -1, col: '#ffd23f', life: 0.4 }); }
    if (e.ev) { g.fillStyle = '#7fe0ff33'; g.beginPath(); g.ellipse(ox + e.x * TS, oy + e.y * TS + SC * 2, TS * 0.5, TS * 0.22, 0, 0, PI2); g.fill(); }
    if (e.elite) { g.fillStyle = '#4f74e055'; g.beginPath(); g.ellipse(ox + e.x * TS, oy + e.y * TS + SC * 2, TS * 0.55, TS * 0.25, 0, 0, PI2); g.fill(); }
    const dy = drawSpr(e.type, e.x, e.y, ox, oy, e.face < 0, Math.abs(Math.sin(now / 180 + e.ph)) * SC, e.flash > 0, e.elite ? 1.2 : 1);
    if (!m.boss && (e.hp < 100 || e.elite)) hpBar(ox + e.x * TS, oy + e.y * TS + SC * 4, SC * 9, e.hp / 100, '#e8414b');
    if (e.elite) { label(`${m.name} ${e.lvl}`, ox + e.x * TS, dy - SC, '#8fb0ff', SC * 2.6); label(`${e.affName || ''} Champion`.trim(), ox + e.x * TS, dy - SC * 4, '#6f9dff', SC * 2.3); }
    if (m.tgob) label('Treasure Goblin', ox + e.x * TS, dy - SC, '#ffd23f', SC * 3);
    if (m.boss) label(m.name, ox + e.x * TS, dy - SC, '#ff9a4a', SC * 3);
    if (e.stun) label('* *', ox + e.x * TS, dy - SC * 4, '#ffd23f');
  } });
  G.hoverPlayer = null;
  for (const [pid, p] of G.players) { if (!p.dead && Math.hypot(wm.x - p.x, wm.y - (p.y - 0.4)) < 0.6) G.hoverPlayer = { id: pid, name: p.name }; }
  for (const p of G.players.values()) ents.push({ y: p.y, f: () => {
    if (p.dead) return;
    const mate = G.party.some((m) => m.name === p.name);
    const dy = drawSpr(CLASSES[p.cls].id, p.x, p.y, ox, oy, Math.cos(p.ang) < 0, Math.abs(Math.sin(now / 120)) * SC * 0.6);
    label(`${p.name} ${p.lvl}`, ox + p.x * TS, dy - SC * 1.5, mate ? '#7fe06a' : '#8fe8ff'); drawTitle(p, ox, oy);
    hpBar(ox + p.x * TS, oy + p.y * TS + SC * 4, SC * 10, p.hp / 100, '#7fe06a');
    if (p.buff) { g.strokeStyle = '#ff7a5a'; g.lineWidth = 2; g.beginPath(); g.arc(ox + p.x * TS, oy + p.y * TS - SC * 3, TS * 0.6, 0, PI2); g.stroke(); }
    const said = UI.bubbles.get(p.name); if (said && now - said.t < 6000) label(said.m.slice(0, 44), ox + p.x * TS, dy - SC * 5, '#fff', SC * 3);
  } });
  if (G.me && !G.me.dead) ents.push({ y: G.me.y, f: () => {
    const me = G.me, dy = drawSpr(CLASSES[me.cls].id, me.x, me.y, ox, oy, me.face < 0, me.moving ? Math.abs(Math.sin(now / 90)) * SC : 0);
    label(me.name, ox + me.x * TS, dy - SC * 1.5, '#ffd23f'); drawTitle(me, ox, oy);
    if (G.meArr && G.meArr[13]) { g.strokeStyle = '#ffd27a'; g.lineWidth = SC; g.beginPath(); g.arc(ox + me.x * TS, oy + me.y * TS - SC * 3, TS * 1.4, now / 60, now / 60 + 4); g.stroke(); }
    if (G.meArr) hpBar(ox + me.x * TS, oy + me.y * TS + SC * 4, SC * 10, G.meArr[0] / G.meArr[1], '#7fe06a');
    if (me.buff) { g.strokeStyle = '#ff7a5a'; g.lineWidth = 2; g.beginPath(); g.arc(ox + me.x * TS, oy + me.y * TS - SC * 3, TS * 0.6, 0, PI2); g.stroke(); }
    const said = UI.bubbles.get(me.name); if (said && now - said.t < 6000) label(said.m.slice(0, 44), ox + me.x * TS, dy - SC * 5, '#fff', SC * 3);
  } });
  for (const p of G.players.values()) ents.push({ y: (p.py ?? p.y) - 0.01, f: () => drawPet(p, ox, oy, now) });
  if (G.me) ents.push({ y: (G.me.py ?? G.me.y) - 0.01, f: () => drawPet(G.me, ox, oy, now) });
  ents.sort((a, b) => a.y - b.y); for (const e of ents) e.f();
  cv.style.cursor = G.hoverLoot || G.hoverNpc || G.hoverPlayer ? 'pointer' : 'crosshair';

  // projectiles
  for (const b of G.pbs) {
    const x = ox + b.x * TS, y = oy + b.y * TS, w = b.w * SC, h = b.h * SC;
    g.save(); g.translate(x, y); if (b.remote) g.globalAlpha = 0.7;
    if (b.look === 'orb') { g.fillStyle = '#000'; g.beginPath(); g.arc(0, 0, w / 2 + SC / 2, 0, PI2); g.fill(); g.fillStyle = b.col; g.beginPath(); g.arc(0, 0, w / 2, 0, PI2); g.fill(); g.fillStyle = '#fff'; g.fillRect(-SC, -SC, SC, SC); }
    else if (b.look === 'knife') { g.rotate(b.t * 20); g.fillStyle = '#000'; g.fillRect(-w / 2 - SC / 2, -SC, w + SC, SC * 2); g.fillRect(-SC, -w / 2 - SC / 2, SC * 2, w + SC); g.fillStyle = b.col; g.fillRect(-w / 2, -SC / 2, w, SC); g.fillRect(-SC / 2, -w / 2, SC, w); }
    else if (b.look === 'slash') { g.rotate(b.a); g.strokeStyle = '#000'; g.lineWidth = SC * 2.2; g.beginPath(); g.arc(-h / 3, 0, h / 2, -1.1, 1.1); g.stroke(); g.strokeStyle = b.col; g.lineWidth = SC * 1.2; g.beginPath(); g.arc(-h / 3, 0, h / 2, -1.1, 1.1); g.stroke(); }
    else if (b.look === 'wave') { g.rotate(b.a); g.strokeStyle = '#000'; g.lineWidth = SC * 2.4; g.beginPath(); g.arc(-h / 2, 0, h / 2, -1, 1); g.stroke(); g.strokeStyle = b.col; g.lineWidth = SC * 1.4; g.beginPath(); g.arc(-h / 2, 0, h / 2, -1, 1); g.stroke(); }
    else { g.rotate(b.a); g.fillStyle = '#000'; g.fillRect(-w / 2 - SC / 2, -h / 2 - SC / 2, w + SC, h + SC); g.fillStyle = b.col; g.fillRect(-w / 2, -h / 2, w, h); if (b.look === 'arrow' || b.look === 'bolt') { g.fillStyle = '#fff'; g.fillRect(w / 2 - SC, -h / 2, SC, h); } }
    g.restore();
  }
  for (const b of G.ebs.values()) {
    const x = ox + b.x * TS, y = oy + b.y * TS, s = b.size * SC;
    g.fillStyle = '#000'; g.fillRect(x - s / 2 - SC / 2, y - s / 2 - SC / 2, s + SC, s + SC);
    g.fillStyle = b.col; g.fillRect(x - s / 2, y - s / 2, s, s); g.fillStyle = b.slow ? '#8a8aa8' : '#fff';
    if (b.slow) { g.fillRect(x - s / 2, y - SC / 4, s, SC / 2); g.fillRect(x - SC / 4, y - s / 2, SC / 2, s); } else g.fillRect(x - SC / 2, y - SC / 2, SC, SC);
  }
  for (const f of G.fx) {
    const x = ox + f.x * TS, y = oy + f.y * TS;
    if (f.k === 'n') label(f.t, x, y, f.col, SC * 3 * f.s);
    else if (f.k === 'p') { g.fillStyle = f.col; g.fillRect(x - SC / 2, y - SC / 2, SC, SC); }
    else { g.strokeStyle = f.col; g.lineWidth = SC; g.globalAlpha = f.life / f.max; g.beginPath(); g.arc(x, y, f.r * TS * (1 - (f.life / f.max) * 0.6), 0, PI2); g.stroke(); g.globalAlpha = 1; }
  }
  for (const s of [sticks.move, sticks.aim]) if (s) { g.strokeStyle = '#ffffff55'; g.lineWidth = 3; g.beginPath(); g.arc(s.ox, s.oy, 46, 0, PI2); g.stroke(); g.fillStyle = '#ffffff44'; g.beginPath(); g.arc(s.ox + clamp(s.dx, -46, 46), s.oy + clamp(s.dy, -46, 46), 18, 0, PI2); g.fill(); }
  if (hurtFlash > 0) { g.fillStyle = `rgba(224,49,63,${hurtFlash * 0.8})`; g.fillRect(0, 0, W, H); }
  if (G.me) drawMini();
}
const mini = $('mini'), mg = mini.getContext('2d');
function drawMini() {
  mg.imageSmoothingEnabled = false; mg.drawImage(miniCv, 0, 0);
  mg.fillStyle = '#ff4a5a'; for (const e of G.enemies.values()) { const s = MONSTERS[e.type].boss ? 6 : 2; mg.fillRect(e.x - s / 2, e.y - s / 2, s, s); }
  mg.fillStyle = '#ffd23f'; for (const it of G.ground) if (it.r >= 2) mg.fillRect(it.x - 1, it.y - 1, 2, 2);
  for (const l of LAIRS) { const alive = [...G.enemies.values()].some((e) => e.type === l.boss); mg.fillStyle = '#000'; mg.fillRect(l.x - 3, l.y - 3, 7, 7); mg.fillStyle = alive ? '#ff4a5a' : '#ff9a4a'; mg.fillRect(l.x - 2, l.y - 2, 5, 5); mg.fillStyle = '#000'; mg.fillRect(l.x - 1, l.y - 1, 1, 1); mg.fillRect(l.x + 1, l.y - 1, 1, 1); }
  SHRINES.forEach((sh, i) => { mg.fillStyle = '#000'; mg.fillRect(sh.x - 2, sh.y - 2, 4, 4); mg.fillStyle = G.shrineReady[i] ? SHRINE_TYPES[sh.type].col : '#555'; mg.fillRect(sh.x - 1, sh.y - 1, 2, 2); });
  for (const w of WAYPOINTS) { mg.fillStyle = '#000'; mg.fillRect(w.x - 3, w.y - 3, 6, 6); mg.fillStyle = G.hero.wps.includes(w.id) ? '#4aa8ff' : '#2a3a5a'; mg.fillRect(w.x - 2, w.y - 2, 4, 4); }
  if (G.event) { const s = 4 + Math.sin(performance.now() / 150) * 2; mg.fillStyle = '#7fe0ff'; mg.fillRect(G.event.x - s / 2, G.event.y - 1, s, 2); mg.fillRect(G.event.x - 1, G.event.y - s / 2, 2, s); }
  mg.fillStyle = '#ffd23f'; for (const e of G.enemies.values()) if (MONSTERS[e.type].tgob) mg.fillRect(e.x - 2, e.y - 2, 4, 4);
  mg.fillStyle = '#8fe8ff'; for (const p of G.players.values()) mg.fillRect(p.x - 2, p.y - 2, 4, 4);
  mg.fillStyle = '#7fe06a'; for (const p of G.party) mg.fillRect(p.x - 2, p.y - 2, 4, 4);
  mg.fillStyle = '#000'; mg.fillRect(G.me.x - 3, G.me.y - 3, 6, 6); mg.fillStyle = '#fff'; mg.fillRect(G.me.x - 2, G.me.y - 2, 4, 4);
}

// ---------- loop ----------
function resize() { cv.width = Math.max(1, innerWidth); cv.height = Math.max(1, innerHeight); SC = innerWidth < 820 ? 3 : 4; TS = SC * 8; }
addEventListener('resize', resize); resize();
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  try { update(dt); render(now); } catch (err) { console.error(err); }
  requestAnimationFrame(loop);
}
UI.init(G, { join, skill, interact, lastHero, nearWaypoint, zoneAt: (x, y) => ZONE[biomeAt(x, y)] || '' });
if (qs.has('debug')) window.shard = { G, interact }; // test hook, only with ?debug in the URL
connectOnline();
requestAnimationFrame(loop);
