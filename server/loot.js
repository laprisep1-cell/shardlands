// Diablo-style item generation: rarity, affixes, legendary powers.
import { WEAPONS, weaponsFor, STARTER_WEAPON, GEAR, AFFIXES, RARE_WORDS_A, RARE_WORDS_B, LEGENDARIES, STACKS } from '../shared/content.js';

let seq = 1;
const rnd = Math.random;
const pick = (a) => a[(rnd() * a.length) | 0];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function rollRarity(boost = 0) {
  const leg = 0.012 * (1 + boost), rare = 0.07 * (1 + boost), magic = 0.3 * (1 + boost * 0.5);
  const x = rnd();
  if (x < leg) return 3;
  if (x < leg + rare) return 2;
  if (x < leg + rare + magic) return 1;
  return 0;
}

export function rollSlot() {
  const x = rnd();
  return x < 0.24 ? 'weapon' : x < 0.38 ? 'armor' : x < 0.5 ? 'helm' : x < 0.61 ? 'gloves' : x < 0.72 ? 'boots' : x < 0.81 ? 'belt' : x < 0.9 ? 'amulet' : 'ring';
}

export function makeItem(slot, ilvl, cls, rarity, wt) {
  if ((slot === 'ring' || slot === 'amulet') && rarity === 0) rarity = 1; // plain jewelry would be empty
  const tier = Math.min(3, Math.floor(ilvl / 8));
  if (slot === 'weapon' && !WEAPONS[wt]) wt = pick(weaponsFor(cls));
  if (slot !== 'weapon' && !(GEAR[slot] && GEAR[slot][wt])) wt = pick(Object.keys(GEAR[slot]));
  const baseName = slot === 'weapon' ? WEAPONS[wt].names[tier] : GEAR[slot][wt].names[tier];
  const jitter = () => 0.9 + rnd() * 0.2;
  const base = {};
  if (slot === 'weapon') { const v = (6 + ilvl * 2.2) * jitter(); base.dmg = [Math.round(v * 0.8), Math.round(v * 1.2)]; }
  if (slot !== 'weapon') {
    const b = GEAR[slot][wt].base(ilvl);
    for (const k in b) base[k] = ['ms', 'as', 'crit'].includes(k) ? b[k] : Math.max(1, Math.round(b[k] * jitter()));
  }
  const nAff = [0, 1 + (rnd() < 0.5 ? 1 : 0), 3 + (rnd() < 0.4 ? 1 : 0), 4][rarity];
  const keys = shuffle(Object.keys(AFFIXES)).slice(0, nAff);
  const aff = {};
  for (const k of keys) {
    const a = AFFIXES[k];
    let v = a.base(ilvl) * (rarity === 3 ? 0.8 + rnd() * 0.2 : 0.5 + rnd() * 0.5);
    if (a.cap) v = Math.min(v, a.cap);
    aff[k] = Math.max(1, Math.round(v));
  }

  let name = baseName, leg = null, legDesc = null;
  if (rarity === 1) name = `${AFFIXES[keys[0]].word} ${baseName}`;
  if (rarity === 2) name = `${pick(RARE_WORDS_A)} ${pick(RARE_WORDS_B)}`;
  if (rarity === 3) { const L = pick(LEGENDARIES[slot]); name = L.name; leg = L.key; legDesc = L.desc; }

  return { id: seq++, slot, rarity, name, baseName, ilvl, tier, base, aff, leg, legDesc, cls: slot === 'weapon' ? cls : null, wt };
}

export const starterWeapon = (cls) => makeItem('weapon', 1, cls, 0, STARTER_WEAPON[cls]);

// Loot is rolled separately for every hero who hit the monster (personal loot, no loot fights).
export function rollDrops(e, heroCls) {
  const out = [];
  const ilvl = e.lvl;
  if (e.def.boss) {
    const king = e.type === 'boss', n = king ? 3 : 2, legChance = king ? 0.3 : 0.15;
    for (let i = 0; i < n; i++) out.push(makeItem(rollSlot(), ilvl, heroCls, rnd() < legChance ? 3 : 2));
    return out;
  }
  const boost = e.elite ? 1.2 : 0;
  const n = e.elite ? 1 + (rnd() < 0.5 ? 1 : 0) : rnd() < 0.16 ? 1 : 0;
  for (let i = 0; i < n; i++) out.push(makeItem(rollSlot(), ilvl, heroCls, rollRarity(boost)));
  return out;
}

export const sellPrice = (it) => Math.round((5 + it.ilvl * 2) * [1, 3, 8, 20][it.rarity]);

export function makeStack(kind, n) {
  const S = STACKS[kind];
  return { id: seq++, slot: S.slot, kind, name: S.name, n: Math.min(n, S.max), rarity: S.rarity || 0 };
}
export const nextId = () => seq++;
