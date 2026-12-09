// HUD, windows, grid inventory with drag and drop, tooltips with comparisons, menus.
import {
  CLASSES, WEAPONS, GEAR, weaponsFor, affixText, BASE_LABEL, RARITY, itemSize, heroStats, primaryShots, slotsFor,
  EQ_SLOTS, STACKS, FORGE, SALVAGE, isStack, SKILL2_LVL, SKILL3_LVL, armorReduce, RARITY_COL, SELL_MULT, ATTRS, pointsLeft, respecCost,
  GEMS, gemText, combineCost, unsocketCost, SETS, SHRINE_TYPES, GAMBLE_SLOTS, gamblePrice,
  RIFT_TIME, riftLevel, riftCost, PETS, MAX_SOCKETS, punchCost, ACHIEVEMENTS, QUESTS, QUEST_BY_ID, questObjText, UNLOCKS,
} from '../shared/content.js';
import { NPCS, NPC_RANGE, WAYPOINTS } from '../shared/world.js';
import { SPR, itemIcon, iconURL, hudIcon } from './art.js';
import { sfx, settings, saveSettings } from './audio.js';
import { MONSTERS } from '../shared/content.js';

const $ = (id) => document.getElementById(id);
const RCOL = RARITY_COL;
const SLOT_NAME = { weapon: 'Weapon', helm: 'Helm', armor: 'Armor', gloves: 'Gloves', boots: 'Boots', belt: 'Belt', amulet: 'Amulet', ring: 'Ring' };
const FAMILY_NAME = { staff: 'Staff', wand: 'Wand', orb: 'Orb', bow: 'Bow', crossbow: 'Crossbow', knives: 'Throwing Knives', sword: 'Sword', axe: 'Axe', hammer: 'Hammer', robe: 'Robe', leathers: 'Leathers', plate: 'Plate', hood: 'Hood', circlet: 'Circlet', greathelm: 'Helm', wraps: 'Wraps', gauntlets: 'Gauntlets', bracers: 'Bracers', sandals: 'Sandals', lboots: 'Boots', greaves: 'Greaves', sash: 'Sash', belt: 'Belt', girdle: 'Girdle', charm: 'Charm', pendant: 'Pendant', talisman: 'Talisman', band: 'Band', signet: 'Signet', gemring: 'Gem Ring' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cell = () => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--cellsz')) || 36;

let G, api, chosen = 0, forgeId = 0, hudT = 0, mode = 'solo', userPicked = false, riftTier = 1;
export const bubbles = new Map();

// ---------- setup ----------
export function init(game, fns) {
  G = game; api = fns;
  for (const img of document.querySelectorAll('img[data-ico]')) img.src = hudIcon(img.dataset.ico);
  for (const img of document.querySelectorAll('img[data-pot]')) img.src = iconURL({ slot: 'potion', kind: img.dataset.pot });
  $('sk3').querySelector('img').src = iconURL({ slot: 'potion', kind: 'hp' });
  $('sk4').querySelector('img').src = iconURL({ slot: 'potion', kind: 'mp' });
  buildClasses();
  for (const b of document.querySelectorAll('.mode')) b.onclick = () => { userPicked = true; setMode(b.dataset.mode); };
  setMode('solo');
  $('m-cont').onclick = () => { const last = api.lastHero(mode); if (last) api.join(last, 0, mode); };
  $('m-new').onclick = () => { $('title').hidden = true; $('newhero').hidden = false; $('nick').focus(); };
  $('m-back').onclick = () => { $('newhero').hidden = true; $('title').hidden = false; };
  $('m-help').onclick = () => toggle('w-help');
  $('m-start').onclick = () => { const n = $('nick').value.trim(); if (!/^[A-Za-z0-9 _-]{2,16}$/.test(n)) return dialog('Warning!', 'Names are 2-16 letters, numbers, spaces, - or _.', 'OK', null); api.join(n, chosen, mode); };
  $('nick').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('m-start').click(); });
  for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => close(b.dataset.close);
  $('b-inv').onclick = () => toggle('w-inv'); $('b-help').onclick = () => toggle('w-help');
  $('sort-inv').onclick = () => G.send({ t: 'sort', where: 'inv' }); $('sort-stash').onclick = () => G.send({ t: 'sort', where: 'stash' });
  for (const b of document.querySelectorAll('[data-buy]')) b.onclick = () => G.send({ t: 'buy', k: b.dataset.buy, n: +b.dataset.n });
  $('sk1').onclick = () => api.skill(1); $('sk2').onclick = () => api.skill(2); $('sk5').onclick = () => api.skill(3);
  $('b-char').onclick = () => toggle('w-char'); $('b-bounty').onclick = () => toggle('w-bounty');
  $('b-respec').onclick = async () => { if (await dialog('Reset attributes?', `Refund all attribute points for ${respecCost(G.meArr ? G.meArr[6] : 1)} gold?`, 'Yes', 'No')) G.send({ t: 'respec' }); };
  $('b-unsocket').onclick = () => forgeId && G.send({ t: 'unsocket', id: forgeId });
  $('b-punch').onclick = () => forgeId && G.send({ t: 'punch', id: forgeId });
  $('rt-down').onclick = () => { riftTier = Math.max(1, riftTier - 1); renderPanels(); };
  $('rt-up').onclick = () => { riftTier = Math.min((G.hero.riftMax || 0) + 1, riftTier + 1); renderPanels(); };
  $('b-riftgo').onclick = () => { G.send({ t: 'rift', tier: riftTier }); close('w-rift'); };
  $('b-riftleave').onclick = async () => { if (!G.rift || G.rift.state === 'done' || await dialog('Leave rift?', 'Leave the Shard Rift and return to camp?', 'Leave', 'Stay')) G.send({ t: 'riftleave' }); };
  $('gamble').innerHTML = GAMBLE_SLOTS.map((sl) => `<button class="gbtn" data-g="${sl}"><img alt="" src="${iconURL({ slot: sl, wt: { weapon: 'sword', armor: 'plate', helm: 'greathelm', gloves: 'gauntlets', boots: 'lboots', belt: 'belt', amulet: 'pendant', ring: 'band' }[sl], tier: 1 })}"><span>${sl}</span><span class="gp"></span></button>`).join('');
  for (const b of document.querySelectorAll('[data-g]')) b.onclick = () => G.send({ t: 'gamble', slot: b.dataset.g });
  $('sk3').onclick = () => G.send({ t: 'pot', k: 'hp' }); $('sk4').onclick = () => G.send({ t: 'pot', k: 'mp' });
  $('sk0').onclick = () => { G.auto = !G.auto; toast(`Auto-attack ${G.auto ? 'on' : 'off'}`); };
  $('b-reforge').onclick = () => forgeId && G.send({ t: 'reforge', id: forgeId });
  $('b-salvage').onclick = async () => { const it = findItem(forgeId); if (!it) return; if (it.rarity >= 2 && !(await dialog('Salvage?', `Destroy ${it.name} for materials?`, 'Yes', 'No'))) return; G.send({ t: 'salvage', id: forgeId }); forgeId = 0; renderForge(); };
  $('chatform').addEventListener('submit', (e) => {
    e.preventDefault(); const t = $('chatin').value.trim(); $('chatin').value = ''; $('chatin').blur();
    if (!t) return;
    if (/^\/(invite|party) /i.test(t)) return G.send({ t: 'pinv', name: t.replace(/^\/\w+ /, '') });
    if (/^\/leave$/i.test(t)) return G.send({ t: 'pleave' });
    if (/^\/help$/i.test(t)) return addChat('', 'Commands: /p message · /w name message · /invite name · /leave', false, true);
    G.send({ t: 'chat', m: t });
  });
  initDrag();
  initWindowDrag();
  $('b-qlog').onclick = () => toggle('w-qlog');
  $('tut-ok').onclick = nextTutorial;
  $('tut-skip').onclick = () => { settings.tut = false; saveSettings(); $('set-tut').checked = false; tutQueue.length = 0; $('tut').hidden = true; };
  $('b-resetwin').onclick = () => { winPos = {}; try { localStorage.removeItem('shard.winpos'); } catch {} for (const w of document.querySelectorAll('.window')) { w.style.left = w.style.top = w.style.right = w.style.transform = ''; } toast('Window positions reset'); };
  $('b-resettut').onclick = () => { tutSeen = {}; saveTut(); settings.tut = true; saveSettings(); $('set-tut').checked = true; toast('Tutorial tips will show again'); };
  // settings menu
  const bind = (id, key) => { const el = $(id); el.checked = settings[key]; el.onchange = () => { settings[key] = el.checked; saveSettings(); sfx('click'); }; };
  if (settings.tut === undefined) settings.tut = true;
  bind('set-music', 'music'); bind('set-sfx', 'sfx'); bind('set-nums', 'nums'); bind('set-tut', 'tut');
  $('set-vol').value = Math.round(settings.vol * 100);
  $('set-vol').oninput = () => { settings.vol = $('set-vol').value / 100; saveSettings(); };
  $('m-settings').onclick = () => toggle('w-settings'); $('b-settings').onclick = () => toggle('w-settings');
  $('b-players').onclick = () => toggle('w-players'); $('online').onclick = () => toggle('w-players');
  $('b-leave').onclick = () => G.send({ t: 'pleave' });
  document.addEventListener('click', (e) => { if (e.target.closest('.btn, .close, .mode, .skill')) sfx('click'); });
}
export function setStatus(t) { $('m-status').textContent = t; }
function setMode(m) {
  mode = m;
  for (const b of document.querySelectorAll('.mode')) b.setAttribute('aria-pressed', b.dataset.mode === m);
  const last = api.lastHero(m);
  $('m-cont').hidden = !last; if (last) $('m-cont').textContent = `Continue ${last}`;
}
// Online button follows the server connection; solo always works
export function setOnline(ok, text) {
  setStatus(text);
  const b = document.querySelector('.mode[data-mode=online]');
  b.disabled = !ok;
  if (ok && !userPicked) setMode('online');
  if (!ok && mode === 'online') setMode('solo');
}
function buildClasses() {
  $('classes').innerHTML = CLASSES.map((k, i) => `<button class="cls" aria-pressed="${i === chosen}"><canvas width="10" height="11"></canvas><b>${k.name}</b><span>${k.desc}</span><span class="wps"></span><span>${k.s1.name} · ${k.s2.name}</span></button>`).join('');
  [...$('classes').children].forEach((b, i) => {
    b.querySelector('canvas').getContext('2d').drawImage(SPR[CLASSES[i].id], 0, 0);
    b.querySelector('.wps').innerHTML = weaponsFor(i).map((wt) => `<img src="${iconURL({ slot: 'weapon', wt, tier: 2 })}" alt="${FAMILY_NAME[wt]}" title="${FAMILY_NAME[wt]}">`).join('');
    b.onclick = () => { chosen = i; [...$('classes').children].forEach((x, j) => x.setAttribute('aria-pressed', j === i)); };
  });
}
export function enterGame(hero) {
  $('title').hidden = true; $('newhero').hidden = true; $('hud').hidden = false; closeDialog();
  $('pname').textContent = hero.name;
  const k = CLASSES[hero.cls];
  const sk = [[{ slot: 'weapon', wt: 'orb', tier: 3 }, { slot: 'mat', kind: 'arcane' }], [{ slot: 'weapon', wt: 'knives', tier: 1 }, { slot: 'weapon', wt: 'bow', tier: 3 }], [{ slot: 'weapon', wt: 'hammer', tier: 1 }, { slot: 'helm', wt: 'greathelm', tier: 3 }]][hero.cls];
  $('sk1').querySelector('img').src = iconURL(sk[0]); $('sk1').title = `${k.s1.name}: ${k.s1.desc} (${k.s1.cost} MP)`;
  $('sk2').querySelector('img').src = iconURL(sk[1]); $('sk2').title = `${k.s2.name}: ${k.s2.desc} (${k.s2.cost} MP, level ${SKILL2_LVL})`;
  const s3 = [{ slot: 'mat', kind: 'ember' }, { slot: 'weapon', wt: 'crossbow', tier: 3 }, { slot: 'weapon', wt: 'axe', tier: 3 }][hero.cls];
  $('sk5').querySelector('img').src = iconURL(s3); $('sk5').title = `${k.s3.name}: ${k.s3.desc} (${k.s3.cost} MP, level ${SKILL3_LVL})`;
  addChat('', `Welcome to Shardlands, ${hero.name}. Talk to Elder Maren in camp to begin your journey.`, false, true);
  setTimeout(() => tutorial('welcome'), 800);
}

// ---------- toasts, chat, dialogs ----------
export function toast(text, col) {
  const d = document.createElement('div'); d.textContent = text; d.style.color = col || '#fff';
  $('toasts').append(d); setTimeout(() => d.remove(), 3200);
  while ($('toasts').children.length > 5) $('toasts').firstChild.remove();
}
export function addChat(name, text, mine, sys, kind) {
  const p = document.createElement('p');
  if (sys) { p.className = 'sys'; p.textContent = text; }
  else { if (kind) p.className = kind; const b = document.createElement('b'); b.textContent = `${kind === 'p' ? '[Party] ' : kind === 'w' ? '[Whisper] ' : ''}${name}${mine && kind !== 'w' ? ' (you)' : ''}: `; p.append(b, document.createTextNode(text)); bubbles.set(name, { m: text, t: performance.now() }); }
  const log = $('chatlog'); log.append(p); while (log.children.length > 60) log.firstChild.remove(); log.scrollTop = log.scrollHeight;
}
let dlgResolve = null;
export function dialog(title, text, yes = 'Yes', no = 'No') {
  $('d-title').textContent = title; $('d-text').textContent = text;
  $('d-yes').hidden = !yes; $('d-no').hidden = !no;
  if (yes) $('d-yes').textContent = yes; if (no) $('d-no').textContent = no;
  $('dialog').hidden = false;
  if (dlgResolve) dlgResolve(false);
  return new Promise((r) => { dlgResolve = r; $('d-yes').onclick = () => { closeDialog(); r(true); }; $('d-no').onclick = () => { closeDialog(); r(false); }; });
}
export function closeDialog() { $('dialog').hidden = true; dlgResolve = null; }

// ---------- windows ----------
const WINS = ['w-inv', 'w-stash', 'w-shop', 'w-forge', 'w-help', 'w-players', 'w-settings', 'w-char', 'w-bounty', 'w-wp', 'w-rift', 'w-elder', 'w-qlog'];
export function open(id) {
  if (id === 'w-bounty' && !isOpen('bounties')) return lockedNotice('bounties');
  if (id === 'w-inv') tutorial('inventory');
  if (id === 'w-char') tutorial('character');
  $(id).hidden = false; placeWindow(id); if (['w-elder', 'w-qlog'].includes(id)) setTimeout(renderQuests); if (['w-char', 'w-bounty', 'w-wp', 'w-shop', 'w-rift'].includes(id)) setTimeout(renderPanels); if (id === 'w-players') setTimeout(renderPlayers); if (id === 'w-stash' || id === 'w-shop' || id === 'w-forge') $('w-inv').hidden = false; renderInventory(); }
export function close(id) { $(id).hidden = true; if (id === 'w-forge') { forgeId = 0; } hideTip(); }
export function toggle(id) { if ($(id).hidden) open(id); else close(id); }
export function closeAll() { for (const w of WINS) close(w); }
export function openNpc(k) {
  for (const w of ['w-stash', 'w-shop', 'w-forge', 'w-rift', 'w-elder']) close(w);
  const feat = { stash: 'stash', smith: 'smith', rift: 'rift' }[k];
  if (k === 'smith' && !isOpen('smith')) { open('w-forge'); renderQuests(); return; } // Borin still gives quests
  if (feat && !isOpen(feat)) return lockedNotice(feat);
  if (k === 'elder') { open('w-elder'); return; }
  if (k === 'rift') { riftTier = (G.hero.riftMax || 0) + 1; open('w-rift'); return; }
  open({ stash: 'w-stash', merchant: 'w-shop', smith: 'w-forge' }[k]);
  if (k === 'smith') renderForge();
}

// ---------- per-frame / HUD ----------
export function tick(dt) {
  hudT -= dt; if (hudT > 0 || !G.meArr) return; hudT = 0.1;
  const [hp, mhp, mp, mmp, xp, need, lvl, gold, cd1, cd2, , cd3, pts] = G.meArr;
  const bar = (k, v, m, t) => { $('b' + k).style.width = `${Math.max(0, Math.min(100, (v / m) * 100))}%`; $('t' + k).textContent = t; };
  bar('hp', hp, mhp, `${Math.max(0, hp)}/${mhp}`); bar('mp', mp, mmp, `${mp}/${mmp}`); bar('xp', xp, need || 1, lvl >= 30 ? `P${G.meArr[14] || 0} · ${xp}/${need}` : `${xp}/${need}`);
  $('plvl').textContent = lvl >= 30 ? `${lvl} (P${G.meArr[14] || 0})` : lvl; $('pgold').textContent = gold; $('igold').textContent = gold;
  const cnt = (k) => (G.inv ? G.inv.items.reduce((n, o) => n + (o.kind === k ? o.n : 0), 0) : 0);
  $('nhp').textContent = cnt('hp'); $('nmp').textContent = cnt('mp');
  const k = CLASSES[G.me.cls], focus = G.st && G.st.legs.includes('focus') ? 0.6 : 1, echo = G.st && G.st.legs.includes('echo') ? 0.6 : 1;
  $('sk1').querySelector('.cd').style.transform = `scaleY(${Math.min(1, cd1 / (k.s1.cd * echo))})`;
  $('sk2').querySelector('.cd').style.transform = `scaleY(${Math.min(1, cd2 / (k.s2.cd * echo))})`;
  $('sk1').classList.toggle('nomana', mp < k.s1.cost * focus); $('sk2').classList.toggle('nomana', mp < k.s2.cost * focus);
  $('sk2').classList.toggle('locked', lvl < SKILL2_LVL);
  $('sk5').querySelector('.cd').style.transform = `scaleY(${Math.min(1, cd3 / (k.s3.cd * echo))})`;
  $('sk5').classList.toggle('nomana', mp < k.s3.cost * focus); $('sk5').classList.toggle('locked', lvl < SKILL3_LVL);
  $('b-char').classList.toggle('alert', pts > 0); $('b-char').title = pts > 0 ? `${pts} attribute points to spend` : 'Character';
  // buffs
  $('buffs').innerHTML = G.buffs.map(([b, t]) => `<div class="buff" style="background:${SHRINE_TYPES[b].col}" title="${SHRINE_TYPES[b].name}: ${SHRINE_TYPES[b].desc}">${b.slice(0, 3).toUpperCase()}<small>${t}s</small></div>`).join('');
  // meteor event tracker
  const rf = G.rift; $('rifttrack').hidden = !rf;
  if (rf) {
    const mm = `${Math.floor(rf.left / 60)}:${String(rf.left % 60).padStart(2, '0')}`;
    $('rifttitle').textContent = `Shard Rift · Tier ${rf.tier}`;
    $('rifttext').textContent = rf.state === 'run' ? `Slay monsters to summon the Guardian · ${mm} left` : rf.state === 'guardian' ? `Defeat the Rift Guardian! · ${mm} left` : `Rift cleared! Grab your loot · closing in ${rf.doneT}s`;
    $('riftbar').style.width = `${rf.progress}%`;
    $('b-riftleave').textContent = rf.state === 'done' ? 'Return to camp' : 'Leave rift';
  }
  const ev = G.event; $('evtrack').hidden = !ev || !!rf || ($('bossbar').hidden === false);
  if (ev) {
    const d = Math.round(Math.hypot(ev.x - G.me.x, ev.y - G.me.y));
    $('evtitle').textContent = `Shard Meteor · ${ev.zone}`;
    $('evtext').textContent = ev.state === 'waiting' ? `${d} tiles away · get close to start (${ev.t}s)` : `Wave ${ev.wave} of ${ev.waves}: ${ev.left} monsters left`;
    $('evbar').style.width = `${ev.state === 'waiting' ? 0 : ((ev.wave - 1) / ev.waves) * 100 + (ev.left ? 0 : 100 / ev.waves)}%`;
  }
  if (!$('w-wp').hidden && !api.nearWaypoint() && Math.hypot(G.me.x - WAYPOINTS[0].x, G.me.y - WAYPOINTS[0].y) > 8) close('w-wp');
  if (!$('w-shop').hidden) for (const b of document.querySelectorAll('[data-g]')) { const pr = gamblePrice(b.dataset.g, lvl); b.querySelector('.gp').textContent = `${pr}g`; b.disabled = gold < pr; }
  $('zone').textContent = api.zoneAt(G.me.x, G.me.y);
  $('online').textContent = `${G.players.size + 1} online`;
  const boss = [...G.enemies.values()].filter((e) => MONSTERS[e.type].boss).sort((a, b) => Math.hypot(a.x - G.me.x, a.y - G.me.y) - Math.hypot(b.x - G.me.x, b.y - G.me.y))[0];
  $('bossbar').hidden = !boss; if (boss) { $('bboss').style.width = `${boss.hp}%`; $('bossname').textContent = `${MONSTERS[boss.type].name} · Lv ${boss.lvl}`; }
  // NPC windows close when you walk away
  const far = (k) => Math.hypot(G.me.x - NPCS[k].x, G.me.y - NPCS[k].y) > NPC_RANGE + 1;
  if (!$('w-stash').hidden && far('stash')) close('w-stash');
  if (!$('w-shop').hidden && far('merchant')) close('w-shop');
  if (!$('w-forge').hidden && far('smith')) close('w-forge');
  if (!$('w-rift').hidden && far('rift')) close('w-rift');
  if (!$('w-elder').hidden && far('elder')) close('w-elder');
  for (const [b, f] of [['b-bounty', 'bounties']]) $(b).classList.toggle('locked', !isOpen(f));
  renderTracker();
  const smithOff = !isOpen('smith');
  for (const el of $('w-forge').querySelectorAll('.forgebox, .go, #gemlist, .sect')) el.classList.toggle('lockedsec', smithOff);
}

// ---------- inventory rendering ----------
export function findItem(id) {
  if (!G.inv) return null;
  for (const c of [G.inv, G.stash]) for (const o of c.items) if (o.id === id) return o;
  for (const s of EQ_SLOTS) if (G.eq[s] && G.eq[s].id === id) return G.eq[s];
  return null;
}
function whereIs(id) {
  if (G.inv.items.some((o) => o.id === id)) return 'inv';
  if (G.stash.items.some((o) => o.id === id)) return 'stash';
  return 'eq';
}
function renderGrid(el, c) {
  const cs = cell();
  el.querySelectorAll('.item').forEach((n) => n.remove());
  for (const it of c.items) {
    const [w, h] = itemSize(it), d = document.createElement('div');
    d.className = `item${!isStack(it) && it.rarity ? ' rb' + it.rarity : ''}`;
    d.dataset.id = it.id;
    Object.assign(d.style, { left: `${it.gx * cs}px`, top: `${it.gy * cs}px`, width: `${w * cs}px`, height: `${h * cs}px` });
    d.innerHTML = `<img src="${iconURL(it)}" alt="">${isStack(it) ? `<em>${it.n}</em>` : ''}${it.sockets ? `<span class="sock">${Array.from({ length: it.sockets }, (_, i) => `<i style="${it.gems && it.gems[i] ? `background:${GEMS[STACKS[it.gems[i]].gem].col}` : ''}"></i>`).join('')}</span>` : ''}`;
    el.append(d);
  }
}
export function renderInventory() {
  if (!G.inv) return;
  renderGrid($('g-inv'), G.inv);
  if (!$('w-stash').hidden) renderGrid($('g-stash'), G.stash);
  for (const el of document.querySelectorAll('#doll .eq')) {
    const it = G.eq[el.dataset.slot];
    el.querySelector('img')?.remove();
    el.className = `eq${it && it.rarity ? ' rb' + it.rarity : ''}`;
    el.querySelector('span').hidden = !!it;
    if (it) { const img = document.createElement('img'); img.src = iconURL(it); img.alt = ''; el.append(img); el.dataset.id = it.id; } else delete el.dataset.id;
  }
  if (G.eq.weapon) $('sk0').querySelector('img').src = iconURL(G.eq.weapon);
  renderStats();
  if (!$('w-forge').hidden) renderForge();
  renderPanels();
  renderQuests();
}
function dps(st, cls) {
  const shots = primaryShots(cls, st.weaponLeg, st.wt);
  const mult = shots.reduce((n, s) => n + s.mult, 0) / (st.weaponLeg === 'multishot' ? 3 : 1);
  return ((st.dmgMin + st.dmgMax) / 2) * (1 + st.dmg / 100) * st.lvlMult * (1 + (st.crit / 100) * 0.75) * st.rof * mult;
}
function renderStats() {
  const st = G.st; if (!st) return;
  const lvl = G.meArr ? G.meArr[6] : 1;
  const rows = [
    ['Damage/sec', Math.round(dps(st, G.me.cls))], ['Hit', `${Math.round(st.dmgMin * st.lvlMult)}-${Math.round(st.dmgMax * st.lvlMult)}`], ['Attacks/sec', st.rof.toFixed(1)],
    ['Life', st.mhp], ['Mana', st.mmp], ['Armor', `${Math.round(st.def)} (${Math.round(armorReduce(st.def, lvl) * 100)}%)`],
    ['Crit', `${st.crit}%`], ['Move', `+${Math.round(st.ms)}%`], ['Life on hit', st.loh], ['Mana/sec', st.mpr], ['Bonus XP', `${st.xp}%`], ['Magic find', `${st.mf}%`], ['Gold find', `${st.gf}%`],
  ];
  $('stats').innerHTML = rows.map(([a, b]) => `<div><span>${a}</span><b>${esc(b)}</b></div>`).join('');
}

// ---------- tooltips ----------
const tip = $('tooltip');
function hideTip() { tip.hidden = true; }
function statsWith(slot, it) {
  const eq = { ...G.eq }; if (it) eq[slot] = it; else delete eq[slot];
  return heroStats({ cls: G.me.cls, lvl: G.meArr ? G.meArr[6] : 1, eq, attr: G.hero.attr });
}
function tipHTML(it, where) {
  const L = [];
  if (isStack(it)) {
    const S = STACKS[it.kind];
    L.push(`<h4 style="color:${it.slot === 'gem' ? GEMS[S.gem].col : it.slot === 'mat' ? RCOL[S.rarity] : '#fff'}">${esc(it.name)}</h4><div class="sub">${it.slot === 'mat' ? 'Crafting material' : it.slot === 'gem' ? 'Gem' : 'Potion'} · ${it.n} / ${S.max}</div><div>${esc(S.desc)}</div>`);
    L.push(`<div class="keys">${it.slot === 'potion' ? 'Right-click: drink · ' : it.slot === 'gem' ? 'Drag onto socketed gear to socket · ' : ''}Drag onto a matching stack to merge</div>`);
    return L.join('');
  }
  const fam = FAMILY_NAME[it.wt] || SLOT_NAME[it.slot];
  L.push(`<h4 style="color:${RCOL[it.rarity]}">${esc(it.name)}</h4>`);
  L.push(`<div class="sub">${RARITY[it.rarity]} ${fam}${it.rarity >= 2 ? ` · ${esc(it.baseName)}` : ''} · Item level ${it.ilvl}</div>`);
  if (it.slot === 'weapon') {
    const W = WEAPONS[it.wt];
    L.push(`<div class="base">Damage ${it.base.dmg[0]}-${it.base.dmg[1]}</div><div class="base">Attack speed ${(CLASSES[it.cls].rof * W.rof).toFixed(1)}/s · Range ${(CLASSES[it.cls].rng * W.rng).toFixed(1)}</div><div class="sub">${W.desc}</div>`);
    if (it.cls !== G.me.cls) L.push(`<div class="bad">${CLASSES[it.cls].name} only</div>`);
  } else {
    for (const k in it.base) L.push(`<div class="base">${['ms', 'as', 'crit'].includes(k) ? '+' : ''}${it.base[k]}${BASE_LABEL[k].startsWith('%') ? '' : ' '}${BASE_LABEL[k]}</div>`);
    const g = GEAR[it.slot] && GEAR[it.slot][it.wt]; if (g) L.push(`<div class="sub">${g.desc}</div>`);
  }
  for (const k in it.aff) L.push(`<div class="aff">${affixText(k, it.aff[k])}</div>`);
  if (it.leg) L.push(`<div class="leg">★ ${esc(it.legDesc)}</div>`);
  if (it.sockets) for (let i = 0; i < it.sockets; i++) L.push(it.gems && it.gems[i] ? `<div class="gem">◆ ${esc(gemText(it.gems[i]))}</div>` : '<div class="sub">◇ Empty socket</div>');
  if (it.set) {
    const S = SETS[it.set], have = Object.values(G.eq).filter((o) => o && o.set === it.set).length;
    L.push(`<hr><div class="set">${esc(S.name)} (${have}/4)</div>`);
    for (const sl in S.names) L.push(`<div class="${Object.values(G.eq).some((o) => o && o.set === it.set && o.slot === sl) ? 'set' : 'setoff'}">· ${esc(S.names[sl])}</div>`);
    for (const n of [2, 4]) L.push(`<div class="${have >= n ? 'set' : 'setoff'}">(${n}) ${esc(S.bonus[n].desc)}</div>`);
  }
  // comparison against what you are wearing
  if (where !== 'eq' && (it.slot !== 'weapon' || it.cls === G.me.cls)) {
    const slots = slotsFor(it.slot), slot = slots.find((s) => !G.eq[s]) || slots[0], cur = G.eq[slot];
    const a = heroStats({ cls: G.me.cls, lvl: G.meArr ? G.meArr[6] : 1, eq: G.eq, attr: G.hero.attr }), b = statsWith(slot, it);
    const diffs = [['Damage/sec', dps(b, G.me.cls) - dps(a, G.me.cls)], ['Life', b.mhp - a.mhp], ['Mana', b.mmp - a.mmp], ['Armor', b.def - a.def], ['Move %', b.ms - a.ms], ['Crit %', b.crit - a.crit], ['Attacks/sec', b.rof - a.rof]]
      .filter(([, d]) => Math.abs(d) >= 0.05).map(([n, d]) => `<div class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲ +' : '▼ '}${Math.abs(d) < 10 && n === 'Attacks/sec' ? d.toFixed(1) : Math.round(d)} ${n}</div>`);
    L.push(`<hr><div class="cmp">${cur ? `Compared to <span style="color:${RCOL[cur.rarity]}">${esc(cur.name)}</span>` : 'Slot is empty'}</div>${diffs.join('') || '<div class="cmp">No change</div>'}`);
  }
  if (!$('w-shop').hidden && where === 'inv') L.push(`<div class="keys">Sells for ${Math.round((5 + it.ilvl * 2) * SELL_MULT[it.rarity])} gold</div>`);
  L.push(`<div class="keys">${where === 'eq' ? 'Right-click: unequip' : 'Right-click: equip · Shift+right-click: salvage'}</div>`);
  return L.join('');
}
function showTip(el, x, y) {
  const it = findItem(+el.dataset.id); if (!it) return hideTip();
  tip.innerHTML = tipHTML(it, el.classList.contains('eq') ? 'eq' : whereIs(it.id));
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.max(4, Math.min(innerWidth - r.width - 4, x + 16))}px`;
  tip.style.top = `${Math.max(4, Math.min(innerHeight - r.height - 4, y + 16))}px`;
}

// ---------- drag and drop ----------
let drag = null;
export const dragging = () => !!(drag && drag.active);
const preview = document.createElement('div'); preview.id = 'preview';
// What a drop at (x, y) in container c would do. Mirrors the server's rules exactly:
// 'ok' (empty space), 'merge' (same stack), 'swap' (one item that fits back where yours came from), 'bad'.
function dropResult(it, c, x, y) {
  const [w, h] = itemSize(it);
  if (x < 0 || y < 0 || x + w > c.w || y + h > c.h) return 'bad';
  const bl = c.items.filter((o) => o.id !== it.id && overlapsAt(it, x, y, o));
  if (!bl.length) return 'ok';
  if (bl.length > 1) return 'bad';
  const other = bl[0];
  if (isStack(it) && other.kind === it.kind) return other.n < STACKS[it.kind].max ? 'merge' : 'bad';
  const src = G.inv.items.includes(it) ? G.inv : G.stash.items.includes(it) ? G.stash : null;
  if (!src) { // dragged from the doll: the other item must be wearable in that slot
    const slot = EQ_SLOTS.find((sl) => G.eq[sl] === it);
    return slot && slotsFor(other.slot).includes(slot) && (other.slot !== 'weapon' || other.cls === G.me.cls) ? 'swap' : 'bad';
  }
  // place the dragged item, then check the other fits exactly into the spot it left
  const [ow, oh] = itemSize(other), sx = it.gx, sy = it.gy;
  if (sx + ow > src.w || sy + oh > src.h) return 'bad';
  const after = src.items.filter((o) => o !== it && o !== other);
  if (src === c) after.push({ ...it, gx: x, gy: y });
  return after.some((o) => overlapsAt(other, sx, sy, o)) ? 'bad' : 'swap';
}
function overlapsAt(it, x, y, o) { const [w, h] = itemSize(it), [ow, oh] = itemSize(o); return x < o.gx + ow && x + w > o.gx && y < o.gy + oh && y + h > o.gy; }
function dropTarget(e, drag) {
  const el = document.elementFromPoint(e.clientX, e.clientY); if (!el) return null;
  const target = el.closest('[data-id]');
  if (drag.it.slot === 'gem' && target && +target.dataset.id !== drag.it.id && (target.classList.contains('item') || target.closest('#doll'))) {
    const t = findItem(+target.dataset.id);
    if (t && !isStack(t)) return { kind: 'socket', el: target, id: t.id, ok: t.sockets > (t.gems || []).length };
  }
  const grid = el.closest('.grid'), eq = el.closest('#doll .eq'), forge = el.closest('#forgeslot');
  if (grid) {
    const c = grid.dataset.c === 'inv' ? G.inv : G.stash, r = grid.getBoundingClientRect(), cs = cell();
    const x = Math.floor((e.clientX - r.left - 3) / cs) - drag.gx, y = Math.floor((e.clientY - r.top - 3) / cs) - drag.gy;
    return { kind: 'grid', el: grid, c, to: grid.dataset.c, x, y };
  }
  if (eq) return { kind: 'eq', el: eq, slot: eq.dataset.slot };
  if (forge) return { kind: 'forge' };
  if (el.id === 'game') return { kind: 'world' };
  return null;
}
function initDrag() {
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('[data-id]');
    if (!el || e.button !== 0 || !el.closest('.window')) return;
    const it = findItem(+el.dataset.id); if (!it) return;
    e.preventDefault();
    const [w, h] = itemSize(it), r = el.getBoundingClientRect(), cs = cell();
    const fromGrid = el.classList.contains('item');
    drag = { it, el, sx: e.clientX, sy: e.clientY, active: false, w, h,
      gx: fromGrid ? Math.min(w - 1, Math.floor((e.clientX - r.left) / cs)) : Math.floor(w / 2), gy: fromGrid ? Math.min(h - 1, Math.floor((e.clientY - r.top) / cs)) : Math.floor(h / 2), mods: { ctrl: e.ctrlKey || e.metaKey } };
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag) {
      const el = e.target.closest && e.target.closest('[data-id]');
      if (el && el.closest('.window')) showTip(el, e.clientX, e.clientY); else hideTip();
      return;
    }
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
      drag.active = true; hideTip(); drag.el.classList.add('dragging'); sfx('drag');
      const cs = cell(); Object.assign($('ghost').style, { width: `${drag.w * cs}px`, height: `${drag.h * cs}px` });
      $('ghost').querySelector('img').src = iconURL(drag.it); $('ghost').hidden = false;
    }
    const cs = cell();
    $('ghost').style.left = `${e.clientX - (drag.gx + 0.5) * cs}px`; $('ghost').style.top = `${e.clientY - (drag.gy + 0.5) * cs}px`;
    document.querySelectorAll('.drop-ok,.drop-bad').forEach((n) => n.classList.remove('drop-ok', 'drop-bad'));
    preview.remove();
    const t = dropTarget(e, drag); if (!t) return;
    if (t.kind === 'grid') {
      const res = dropResult(drag.it, t.c, t.x, t.y);
      preview.className = res === 'bad' ? 'bad' : res === 'swap' ? 'swap' : 'ok';
      Object.assign(preview.style, { left: `${Math.max(0, t.x) * cs}px`, top: `${Math.max(0, t.y) * cs}px`, width: `${drag.w * cs}px`, height: `${drag.h * cs}px` });
      t.el.append(preview);
    }
    if (t.kind === 'socket') t.el.classList.add(t.ok ? 'drop-ok' : 'drop-bad');
    if (t.kind === 'eq') { const ok = slotsFor(drag.it.slot).includes(t.slot) && (drag.it.slot !== 'weapon' || drag.it.cls === G.me.cls); t.el.classList.add(ok ? 'drop-ok' : 'drop-bad'); }
  });
  document.addEventListener('pointerup', async (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    $('ghost').hidden = true; d.el.classList.remove('dragging'); preview.remove();
    document.querySelectorAll('.drop-ok,.drop-bad').forEach((n) => n.classList.remove('drop-ok', 'drop-bad'));
    const it = d.it, where = whereIs(it.id);
    if (!d.active) { // plain click
      if (d.mods.ctrl && where !== 'eq') {
        if (!$('w-stash').hidden) G.send({ t: 'transfer', id: it.id });
        else if (!$('w-shop').hidden && where === 'inv') sell(it);
      }
      return;
    }
    const t = dropTarget(e, d); if (!t) return;
    if (t.kind === 'socket') return G.send({ t: 'socket', gem: it.id, item: t.id });
    if (t.kind === 'grid') { if (dropResult(it, t.c, t.x, t.y) === 'bad') { sfx('error'); return toast("That doesn't fit there", '#ff7a85'); } G.send({ t: 'mv', id: it.id, to: t.to, x: t.x, y: t.y }); }
    if (t.kind === 'eq') G.send({ t: 'mv', id: it.id, to: 'eq', slot: t.slot });
    if (t.kind === 'forge') { if (isStack(it)) return toast('Only gear can be forged'); if (where === 'stash') return toast('Take it out of the stash first'); forgeId = it.id; renderForge(); }
    if (t.kind === 'world') {
      if (where === 'eq') return toast('Unequip it first');
      if (!isStack(it) && it.rarity >= 2 && !(await dialog('Drop item?', `Drop ${it.name} on the ground? Anyone can pick it up.`, 'Yes', 'No'))) return;
      G.send({ t: 'drop', id: it.id });
    }
  });
  document.addEventListener('contextmenu', async (e) => {
    const el = e.target.closest('[data-id]'); if (!el || !el.closest('.window')) return;
    e.preventDefault();
    const it = findItem(+el.dataset.id); if (!it) return;
    const where = el.classList.contains('eq') && el.closest('#doll') ? 'eq' : whereIs(it.id);
    if (where === 'eq') return G.send({ t: 'unequip', slot: el.dataset.slot });
    if (e.shiftKey && !isStack(it)) {
      if (it.rarity >= 2 && !(await dialog('Salvage?', `Destroy ${it.name} for materials?`, 'Yes', 'No'))) return;
      return G.send({ t: 'salvage', id: it.id });
    }
    if (!$('w-shop').hidden && where === 'inv' && !(it.slot === 'potion')) return sell(it);
    G.send({ t: 'equip', id: it.id });
  });
}
async function sell(it) {
  if (!isStack(it) && it.rarity >= 2 && !(await dialog('Sell?', `Sell ${it.name}?`, 'Yes', 'No'))) return;
  G.send({ t: 'sell', id: it.id });
}

// ---------- forge ----------
function renderForge() {
  const slot = $('forgeslot'), info = $('forgeinfo');
  slot.querySelector('img')?.remove();
  const it = forgeId ? findItem(forgeId) : null;
  if (!it || isStack(it) || G.stash.items.includes(it)) {
    forgeId = 0; slot.className = 'eq'; slot.querySelector('span').hidden = false;
    info.innerHTML = '<p class="hint">Drag an item from your backpack or doll into the slot.</p>';
    $('b-reforge').disabled = true; $('b-salvage').disabled = true; $('b-reforge').textContent = 'Reforge'; $('b-unsocket').hidden = true; $('b-punch').hidden = true; renderGems(); return;
  }
  slot.className = `eq${it.rarity ? ' rb' + it.rarity : ''}`; slot.querySelector('span').hidden = true;
  const img = document.createElement('img'); img.src = iconURL(it); img.alt = ''; slot.append(img); slot.dataset.id = it.id;
  const rec = FORGE[it.rarity], have = G.inv.items.reduce((n, o) => n + (o.kind === rec.mat ? o.n : 0), 0), gold = rec.gold(it.ilvl), myGold = G.meArr ? G.meArr[7] : 0;
  const [sm, lo, hi] = SALVAGE[it.rarity];
  const pmax = MAX_SOCKETS[it.slot] || 0, pc = punchCost(it.sockets || 0);
  $('b-punch').hidden = !(pmax && (it.sockets || 0) < pmax); $('b-punch').textContent = `Add socket (${pc.ember} Ember + ${pc.gold}g)`;
  $('b-unsocket').hidden = !(it.gems && it.gems.length); $('b-unsocket').textContent = `Unsocket (${unsocketCost * (it.gems ? it.gems.length : 0)}g)`;
  info.innerHTML = `<p style="color:${['#4b4b4b', '#3d6be0', '#9a7800', '#c85a08', '#1f9a4a'][it.rarity]}"><b>${esc(it.name)}</b></p>
    <p>${rec.verb} cost: <b>${rec.n} ${STACKS[rec.mat].name}</b> (you have ${have}) + <b>${gold} gold</b></p>
    <p class="hint">${it.rarity === 0 ? 'Turns it Magic with fresh affixes.' : 'Rerolls base stats and affixes, keeps rarity' + (it.rarity === 3 ? ' and the legendary power.' : '.')}</p>
    <p class="hint">Salvage gives ${lo === hi ? lo : lo + '-' + hi} ${STACKS[sm].name}.</p>`;
  $('b-reforge').textContent = rec.verb;
  $('b-reforge').disabled = have < rec.n || myGold < gold || G.eq.weapon === it && false;
  $('b-salvage').disabled = Object.values(G.eq).includes(it);
  renderGems();
}
function renderGems() {
  const box = $('gemlist'), counts = {};
  for (const o of G.inv.items) if (o.slot === 'gem') counts[o.kind] = (counts[o.kind] || 0) + o.n;
  const rows = Object.keys(counts).filter((k) => STACKS[k].tier < 3).sort();
  box.innerHTML = rows.length ? rows.map((k) => `<div class="gemrow"><img alt="" src="${iconURL({ slot: 'gem', kind: k })}"><span>${STACKS[k].name} ×${counts[k]}</span><button class="btn small" data-comb="${k}" ${counts[k] < 3 ? 'disabled' : ''}>3 → 1 (${combineCost(STACKS[k].tier)}g)</button></div>`).join('') : '<p class="hint">Bring 3 matching gems to combine them into a better one.</p>';
  for (const b of box.querySelectorAll('[data-comb]')) b.onclick = () => G.send({ t: 'combine', kind: b.dataset.comb });
  $('b-respec').textContent = `Reset attributes (${respecCost(G.meArr ? G.meArr[6] : 1)}g)`;
}

// ---------- character, bounties, waypoints ----------
export function renderPanels() {
  if (!G.meArr || !G.st) return;
  if (!$('w-char').hidden) {
    const pts = pointsLeft({ lvl: G.meArr[6], attr: G.hero.attr, para: G.hero.para });
    const pts2 = pointsLeft({ lvl: G.meArr[6], attr: G.hero.attr, para: G.hero.para });
    $('charpts').textContent = `${pts2 ? `${pts2} point${pts2 > 1 ? 's' : ''} to spend` : 'No points to spend'}${G.hero.para ? ` · Paragon ${G.hero.para}` : ''}${G.hero.riftMax ? ` · Best rift: tier ${G.hero.riftMax}` : ''}`;
    $('attrs').innerHTML = Object.entries(ATTRS).map(([k, a]) => `<div class="attr"><div><b>${a.name}</b><small>${a.desc}</small></div><em>${G.hero.attr[k] || 0}</em><button class="btn small" data-attr="${k}" ${pts ? '' : 'disabled'} aria-label="Add a point to ${a.name}">+</button></div>`).join('');
    for (const b of $('attrs').querySelectorAll('[data-attr]')) b.onclick = (e) => G.send({ t: 'attr', k: b.dataset.attr, n: e.shiftKey ? 5 : 1 });
    const st = G.st;
    $('charstats').innerHTML = [['Life', st.mhp], ['Mana', st.mmp], ['Damage', `+${st.dmg}%`], ['Attack speed', `+${Math.round(st.as)}%`], ['Move speed', `+${Math.round(st.ms)}%`], ['Crit', `${st.crit}%`], ['Armor', Math.round(st.def)], ['Magic find', `${st.mf}%`]]
      .map(([a, b]) => `<div><span>${a}</span><b>${esc(b)}</b></div>`).join('');
    const got = G.hero.ach || [];
    $('achlist').innerHTML = `<p class="hint">${got.length} of ${ACHIEVEMENTS.length} unlocked${G.hero.title ? ` · Title: <b>${esc(G.hero.title)}</b>` : ''}</p>` + ACHIEVEMENTS.map((a) => {
      const on = got.includes(a.id), worn = G.hero.title === a.title;
      return `<div class="ach${on ? '' : ' off'}"><span>${on ? '★' : '☆'}</span><div><b>${a.name}</b><small>${a.desc} · title "${a.title}"</small></div>${on ? `<button class="btn small" data-title="${worn ? '' : a.id}">${worn ? 'Remove' : 'Wear'}</button>` : ''}</div>`;
    }).join('');
    for (const b of $('achlist').querySelectorAll('[data-title]')) b.onclick = () => G.send({ t: 'title', id: b.dataset.title || null });
  }
  if (!$('w-rift').hidden) {
    const best = G.hero.riftMax || 0; riftTier = Math.max(1, Math.min(best + 1, riftTier));
    $('rt-tier').textContent = `Tier ${riftTier}`;
    $('rt-info').textContent = `Monster level ${riftLevel(riftTier)} · ${riftCost(riftTier)} gold · beat it in ${RIFT_TIME / 60} min · best cleared: ${best || 'none'}`;
    $('rt-down').disabled = riftTier <= 1; $('rt-up').disabled = riftTier >= best + 1;
    $('b-riftgo').disabled = (G.meArr ? G.meArr[7] : 0) < riftCost(riftTier);
  }
  if (!$('w-shop').hidden) {
    $('gamble').classList.toggle('lockedsec', !isOpen('gamble')); $('pets').classList.toggle('lockedsec', !isOpen('pets'));
    const owned = G.hero.pets || [];
    $('pets').innerHTML = Object.entries(PETS).map(([k, P]) => `<div class="petrow"><canvas width="10" height="9" data-pet="${k}"></canvas><div><b>${P.name}</b><small>${P.desc}</small></div><button class="btn small" data-buypet="${k}">${G.hero.pet === k ? 'Following' : owned.includes(k) ? 'Summon' : `${P.price}g`}</button></div>`).join('');
    for (const c of $('pets').querySelectorAll('[data-pet]')) c.getContext('2d').drawImage(SPR[c.dataset.pet], 0, 0);
    for (const b of $('pets').querySelectorAll('[data-buypet]')) b.onclick = () => G.send(G.hero.pet === b.dataset.buypet ? { t: 'pet', k: null } : { t: 'buypet', k: b.dataset.buypet });
  }
  if (!$('w-bounty').hidden) {
    $('blist').innerHTML = (G.hero.bounties || []).map((b) => `<div class="bty"><b>${esc(b.text)}</b><div class="bar xp"><i style="width:${(b.have / b.n) * 100}%"></i><b>${b.have}/${b.n}</b></div><footer><span>Reward: ${b.reward.gold} gold, ${b.reward.xp} XP and a loot cache</span><button class="btn small" data-rr="${b.id}">Reroll 50g</button></footer></div>`).join('');
    for (const b of $('blist').querySelectorAll('[data-rr]')) b.onclick = () => G.send({ t: 'reroll', id: +b.dataset.rr });
  }
  if (!$('w-wp').hidden) {
    $('wplist').innerHTML = WAYPOINTS.map((w) => { const on = (G.hero.wps || []).includes(w.id); return `<div class="wprow${on ? '' : ' locked'}"><span>${w.name}</span>${on ? `<button class="btn small" data-wp="${w.id}">Travel</button>` : '<span class="hint">Not found yet</span>'}</div>`; }).join('');
    for (const b of $('wplist').querySelectorAll('[data-wp]')) b.onclick = () => { G.send({ t: 'wp', id: b.dataset.wp }); close('w-wp'); };
  }
}

// ---------- party & players ----------
let expectInv = false;
export function invChanged() { if (expectInv) { sfx('dropin'); expectInv = false; } }
document.addEventListener('pointerup', () => { expectInv = true; setTimeout(() => { expectInv = false; }, 600); }, true);
document.addEventListener('contextmenu', () => { expectInv = true; setTimeout(() => { expectInv = false; }, 600); }, true);
const spriteCanvas = (cls) => { const c = document.createElement('canvas'); c.width = 10; c.height = 11; c.getContext('2d').drawImage(SPR[CLASSES[cls].id], 0, 0); return c; };
export function renderParty() {
  const box = $('party'); box.textContent = '';
  for (const m of G.party) {
    const d = document.createElement('div'); d.className = `panel mate${m.dead ? ' dead' : ''}`;
    const info = document.createElement('div'), b = document.createElement('b'), bar = document.createElement('div'), fill = document.createElement('i');
    b.textContent = `${m.name} · ${m.lvl}`; bar.className = 'bar hp'; fill.style.width = `${m.hp}%`; bar.append(fill); info.append(b, bar);
    const tp = document.createElement('button'); tp.className = 'btn small'; tp.textContent = G.tpCd > 0 ? `${G.tpCd}s` : 'TP'; tp.title = `Teleport to ${m.name}`; tp.disabled = G.tpCd > 0 || m.dead;
    tp.onclick = () => G.send({ t: 'tp', id: m.id });
    d.append(spriteCanvas(m.cls), info, tp); box.append(d);
  }
  $('b-leave').disabled = !G.party.length;
}
export function renderPlayers() {
  if ($('w-players').hidden) return;
  const list = $('plist'); list.textContent = '';
  for (const p of G.who) {
    const row = document.createElement('div'); row.className = 'prow';
    const t = document.createElement('div'), n = document.createElement('b'), sm = document.createElement('small');
    n.textContent = p.id === G.id ? `${p.name} (you)` : p.name; sm.textContent = `Level ${p.lvl} ${CLASSES[p.cls].name} · ${p.zone}`; t.append(n, sm);
    row.append(spriteCanvas(p.cls), t);
    if (p.id !== G.id) {
      const b = document.createElement('button'); b.className = 'btn small';
      if (p.party) { b.textContent = 'In party'; b.disabled = true; } else { b.textContent = 'Invite'; b.onclick = () => G.send({ t: 'pinv', id: p.id }); }
      row.append(b);
    }
    list.append(row);
  }
  if (!G.who.length) list.textContent = 'Loading…';
  $('lb').innerHTML = G.lb.map(([n, l, c, k, pa, rt]) => `<li><b>${esc(n)}</b> <small>Level ${l}${pa ? ` · P${pa}` : ''} ${CLASSES[c].name}${rt ? ` · Rift ${rt}` : ''} · ${k} kills</small></li>`).join('') || '<li>No heroes yet</li>';
}
export async function offerInvite(p) {
  if (G.party.some((m) => m.id === p.id)) return toast(`${p.name} is in your party`);
  if (await dialog('Party', `Invite ${p.name} to your party?`, 'Invite', 'Cancel')) G.send({ t: 'pinv', id: p.id });
}
export async function partyInvite(id, name) {
  const ok = await dialog('Party invite', `${name} invites you to their party.`, 'Accept', 'Decline');
  G.send({ t: ok ? 'pacc' : 'pdec', id });
}

// ---------- feature locks ----------
export const isOpen = (feat) => (G.hero.unlocks || []).includes(feat);
export function lockedNotice(feat) {
  const q = QUEST_BY_ID[UNLOCKS[feat].quest];
  dialog('Locked', `${UNLOCKS[feat].name} unlocks when you complete "${q.title}" for Elder Maren.`, 'OK', null);
}

// ---------- quests ----------
const qState = (q) => {
  const h = G.hero.quests || { active: {}, done: [] };
  if (h.done.includes(q.id)) return 'done';
  if (q.id in h.active) return h.active[q.id] >= q.obj.n ? 'ready' : 'active';
  if (!q.req || h.done.includes(q.req)) return 'avail';
  return 'hidden';
};
// '!' = a quest to pick up here, '?' = a quest ready to hand in
export function npcMark(k) {
  if (!G.hero.quests) return '';
  let mark = '';
  for (const q of QUESTS) if (q.giver === k) { const st = qState(q); if (st === 'ready') return '?'; if (st === 'avail') mark = '!'; }
  return mark;
}
const unlockText = (q) => Object.values(UNLOCKS).filter((u) => u.quest === q.id).map((u) => u.name).join(', ');
const rewardText = (q) => `${q.reward.gold} gold${q.reward.item ? ` + ${q.reward.item === 'gem' ? 'a gem' : `a ${q.reward.item} item`}` : ''}`;
function questCard(q, st) {
  const h = G.hero.quests, have = h.active[q.id] || 0, un = unlockText(q);
  const lvlWarn = G.meArr && G.meArr[6] < q.lvl ? ` · recommended level ${q.lvl}` : '';
  return `<div class="qcard ${st}"><b>${esc(q.title)}</b><p>${esc(q.text)}</p>
    <div>${esc(questObjText(q))}${lvlWarn}</div>
    ${st !== 'avail' ? `<div class="bar xp"><i style="width:${(Math.min(have, q.obj.n) / q.obj.n) * 100}%"></i><b>${Math.min(have, q.obj.n)}/${q.obj.n}</b></div>` : ''}
    <footer><span>Reward: ${rewardText(q)}${un ? ` · <b>Unlocks ${esc(un)}</b>` : ''}</span>
    ${st === 'avail' ? `<button class="btn small" data-qa="${q.id}">Accept</button>` : st === 'ready' ? `<button class="btn small" data-qt="${q.id}">Complete</button>` : ''}</footer></div>`;
}
export function renderQuests() {
  if (!G.hero.quests) return;
  for (const box of document.querySelectorAll('.qoffer')) {
    if (box.closest('.window').hidden) continue;
    const giver = box.dataset.giver, list = QUESTS.filter((q) => q.giver === giver).map((q) => [q, qState(q)]).filter(([, st]) => st === 'avail' || st === 'ready' || st === 'active');
    list.sort((a, b) => ['ready', 'avail', 'active'].indexOf(a[1]) - ['ready', 'avail', 'active'].indexOf(b[1]));
    box.innerHTML = list.map(([q, st]) => questCard(q, st)).join('');
    if (giver === 'elder') $('eldersay').textContent = G.hero.quests.done.includes('q15') ? 'You saved us, hero. The rifts still call to the brave.' : list.length ? 'The Shards fell, and the island went mad. I need someone brave.' : 'Come back when you are stronger. There is more to do.';
  }
  if (!$('w-qlog').hidden) {
    const act = QUESTS.filter((q) => ['active', 'ready'].includes(qState(q)));
    $('qlog').innerHTML = act.map((q) => questCard(q, qState(q)).replace(/<button[^>]*>[^<]*<\/button>/, `<span>${qState(q) === 'ready' ? `Return to ${NPCS[q.giver].name}` : `From ${NPCS[q.giver].name}`}</span>`)).join('') || `<p class="hint">No active quests. Look for <b>!</b> over Elder Maren, Pella and Borin in camp.</p>`;
    $('unlocks').innerHTML = Object.entries(UNLOCKS).map(([f, u]) => `<span class="${isOpen(f) ? '' : 'off'}">${isOpen(f) ? '✓' : '🔒'} ${esc(u.name.split(' (')[0])}</span>`).join('');
  }
  for (const b of document.querySelectorAll('[data-qa]')) b.onclick = () => G.send({ t: 'qaccept', id: b.dataset.qa });
  for (const b of document.querySelectorAll('[data-qt]')) b.onclick = () => G.send({ t: 'qturnin', id: b.dataset.qt });
}
function renderTracker() {
  const act = QUESTS.filter((q) => ['active', 'ready'].includes(qState(q))).slice(0, 4);
  const box = $('qtrack'); box.hidden = !act.length;
  const html = act.map((q) => { const n = Math.min(G.hero.quests.active[q.id], q.obj.n); return `<div><b>${esc(q.title)}</b>${n >= q.obj.n ? `<span class="ready">Return to ${esc(NPCS[q.giver].name)}</span>` : `${esc(questObjText(q))} (${n}/${q.obj.n})`}</div>`; }).join('');
  if (box.innerHTML !== html) box.innerHTML = html;
}

// ---------- tutorials: one-time tips, queued so they never stack ----------
const TUTS = {
  welcome: ['Welcome, hero!', 'Move with WASD and hold the left mouse button to attack. Talk to Elder Maren in camp (the "!" marker) with E to start your quests.'],
  loot: ['Loot!', 'Monsters dropped items. Press E or click an item to pick it up. Colours show rarity: blue Magic, yellow Rare, orange Legendary, green Set.'],
  inventory: ['Your inventory', 'Drag items to move them. Right-click to equip or drink potions. Hover an item to compare it with what you wear.'],
  lowhp: ['Low health!', 'Press 1 to drink a healing potion (2 for mana). Step out of combat for a few seconds and you regenerate quickly. Camp heals you fully.'],
  levelup: ['Level up!', 'You grow stronger every level. Your second skill unlocks at level 5 (Q) and your third at level 12 (R).'],
  character: ['Character', 'Spend attribute points here: Might for damage, Agility for speed, Vitality for life, Spirit for mana.'],
  champion: ['Champions', 'Blue-named champion packs are tougher and carry modifiers like Fast or Vampiric, but they drop much better loot.'],
  goblin: ['Treasure Goblin!', 'A Treasure Goblin is fleeing! Catch it within 30 seconds for a pile of loot.'],
  boss: ['Boss fight', 'Bosses have attack phases. Watch the bullet patterns, keep moving, and drink potions early.'],
  party: ['Other heroes', 'Other players share this world. Click a hero to invite them to a party: you share XP and each get your own loot.'],
  shrine: ['Shrines', 'Walk into a glowing shrine for a 60-second buff. Each shrine recharges after use.'],
  waypoint: ['Waypoints', 'Walk past a waypoint stone to unlock it. Once waypoints are unlocked by quest, press E at a stone to travel.'],
  meteor: ['Shard Meteor!', 'A meteor crashed nearby (marked on the minimap). Go to it and defend it through 3 waves for a loot cache.'],
  rift: ['Shard Rift', 'Kill monsters to fill the bar, then defeat the Rift Guardian before the timer ends to unlock the next tier.'],
  death: ['You fell', 'You respawn in camp and lose 10% of your gold. Buy potions from Pella and upgrade your gear before heading back.'],
  quest: ['Quests', 'Your active quests show on the left. Press L for the quest log. Return to the quest giver when the bar is full.'],
  unlock_stash: ['Stash unlocked', 'The chest in camp stores items safely. Ctrl+click items to move them between your backpack and stash.'],
  unlock_attr: ['Attributes unlocked', 'Press C to spend your attribute points. You get 3 points every level.'],
  unlock_smith: ['Blacksmith unlocked', 'Borin salvages items into materials (Shift+right-click), reforges stats, adds sockets and combines gems.'],
  unlock_waypoints: ['Waypoint travel unlocked', 'Press E at any waypoint stone you have found to travel between them.'],
  unlock_bounties: ['Bounties unlocked', 'Press B for 3 bounties at a time. They pay gold, XP and a loot cache.'],
  unlock_gamble: ['Mystery items unlocked', 'Pella sells mystery items for any slot, with better odds of Rare, Legendary and Set gear.'],
  unlock_pets: ['Pets unlocked', 'Pella sells pets that follow you and pick up potions, gems and materials.'],
  unlock_rift: ['Shard Rifts unlocked', 'Use the Rift Obelisk in camp to open timed dungeons. Clear them fast to climb tiers.'],
};
let tutSeen = (() => { try { return JSON.parse(localStorage.getItem('shard.tut')) || {}; } catch { return {}; } })();
const saveTut = () => { try { localStorage.setItem('shard.tut', JSON.stringify(tutSeen)); } catch {} };
const tutQueue = [];
export function tutorial(id) {
  if (!TUTS[id] || tutSeen[id] || settings.tut === false || tutQueue.includes(id)) return;
  tutQueue.push(id);
  if ($('tut').hidden) nextTutorial(true);
}
function nextTutorial(first) {
  if (first !== true && tutQueue.length) { tutSeen[tutQueue.shift()] = 1; saveTut(); }
  if (!tutQueue.length) { $('tut').hidden = true; return; }
  const [title, text] = TUTS[tutQueue[0]];
  $('tut-title').textContent = title; $('tut-text').textContent = text; $('tut').hidden = false;
}

// ---------- draggable windows (positions remembered) ----------
let winPos = (() => { try { return JSON.parse(localStorage.getItem('shard.winpos')) || {}; } catch { return {}; } })();
function placeWindow(id) {
  const p = winPos[id], w = $(id); if (!p) return;
  const r = w.getBoundingClientRect();
  Object.assign(w.style, { left: `${Math.max(0, Math.min(innerWidth - 80, p.x))}px`, top: `${Math.max(0, Math.min(innerHeight - 40, p.y))}px`, right: 'auto', transform: 'none' });
}
function initWindowDrag() {
  for (const w of document.querySelectorAll('.window')) {
    const head = w.querySelector('header'); if (!head) continue;
    head.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      const r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      Object.assign(w.style, { left: `${r.left}px`, top: `${r.top}px`, right: 'auto', transform: 'none' });
      w.classList.add('moving'); head.setPointerCapture(e.pointerId);
      const move = (ev) => { w.style.left = `${Math.max(-r.width + 80, Math.min(innerWidth - 80, ev.clientX - dx))}px`; w.style.top = `${Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy))}px`; };
      const up = () => {
        head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); w.classList.remove('moving');
        winPos[w.id] = { x: parseFloat(w.style.left), y: parseFloat(w.style.top) };
        try { localStorage.setItem('shard.winpos', JSON.stringify(winPos)); } catch {}
      };
      head.addEventListener('pointermove', move); head.addEventListener('pointerup', up);
    });
    head.addEventListener('dblclick', () => { delete winPos[w.id]; w.style.left = w.style.top = w.style.right = w.style.transform = ''; try { localStorage.setItem('shard.winpos', JSON.stringify(winPos)); } catch {} });
  }
}
