// Game content shared by server and client: classes, skills, monsters, items, stat math.

export const TICK = 20;          // server ticks per second
export const MAX_LVL = 30;
export const POT_PRICE = 20;
export const SKILL2_LVL = 5;
export const SKILL3_LVL = 12;
export const ATTR_PER_LVL = 3;
export const BUFF_TIME = 60;

// ---------- attributes (3 points per level) ----------
export const ATTRS = {
  might: { name: 'Might', desc: '+2% Damage per point' },
  agi: { name: 'Agility', desc: '+0.8% Attack Speed and +0.4% Move Speed per point' },
  vit: { name: 'Vitality', desc: '+10 Life per point' },
  spirit: { name: 'Spirit', desc: '+6 Mana and +0.2 Mana/sec per point' },
};
export const pointsLeft = (h) => Math.max(0, (h.lvl - 1) * ATTR_PER_LVL + (h.para || 0) - Object.values(h.attr || {}).reduce((a, b) => a + b, 0));
// Past level 30, XP fills Paragon levels: +1 attribute point each
export const PARA_XP = 30000;

// ---------- Shard Rifts: timed dungeons with climbing tiers ----------
export const RIFT_TIME = 300; // seconds to beat the rift to unlock the next tier
export const riftLevel = (tier) => Math.min(60, 6 + tier * 3);
export const riftHpMul = (tier) => 1 + tier * 0.12;
export const riftCost = (tier) => 50 * tier;

// ---------- pets: follow you and pick up potions, gems and materials ----------
export const PETS = {
  cat: { name: 'Shard Cat', price: 400, desc: 'A curious cat. Picks up loot within 4 tiles.' },
  owl: { name: 'Lantern Owl', price: 900, desc: 'A wise owl. Picks up loot within 6 tiles.', range: 6 },
  slimey: { name: 'Pet Slime', price: 1500, desc: 'A loyal slime. Picks up loot within 8 tiles.', range: 8 },
};

// ---------- socket punching ----------
export const MAX_SOCKETS = { weapon: 2, armor: 3, helm: 1, amulet: 1 };
export const punchCost = (n) => ({ ember: n + 1, gold: 200 * (n + 1) });

// ---------- achievements & titles ----------
export const ACHIEVEMENTS = [
  { id: 'first', name: 'First Blood', desc: 'Slay a monster', title: 'the Fresh', test: (h) => h.kills >= 1 },
  { id: 'slayer', name: 'Slayer', desc: 'Slay 500 monsters', title: 'the Slayer', test: (h) => h.kills >= 500 },
  { id: 'butcher', name: 'Butcher', desc: 'Slay 5,000 monsters', title: 'the Butcher', test: (h) => h.kills >= 5000 },
  { id: 'grukk', name: 'Goblin Bane', desc: 'Defeat Grukk the Warchief', title: 'Goblin Bane', test: (h) => h.stats.bosses.warchief },
  { id: 'treant', name: 'Woodcutter', desc: 'Defeat the Elder Treant', title: 'the Woodcutter', test: (h) => h.stats.bosses.treant },
  { id: 'lich', name: 'Lichbreaker', desc: 'Defeat the Lich of Ash', title: 'Lichbreaker', test: (h) => h.stats.bosses.lich },
  { id: 'king', name: 'Kingslayer', desc: 'Defeat the Hollow King', title: 'Kingslayer', test: (h) => h.stats.bosses.boss },
  { id: 'goblin', name: 'Lucky Catch', desc: 'Slay a Treasure Goblin', title: 'the Lucky', test: (h) => h.stats.goblins >= 1 },
  { id: 'meteor', name: 'Starwarden', desc: 'Clear 5 Shard Meteors', title: 'Starwarden', test: (h) => h.stats.events >= 5 },
  { id: 'rift1', name: 'Riftborn', desc: 'Clear a Shard Rift', title: 'Riftborn', test: (h) => (h.riftMax || 0) >= 1 },
  { id: 'rift5', name: 'Riftwalker', desc: 'Clear rift tier 5 in time', title: 'the Riftwalker', test: (h) => (h.riftMax || 0) >= 5 },
  { id: 'rift10', name: 'Rift Lord', desc: 'Clear rift tier 10 in time', title: 'Rift Lord', test: (h) => (h.riftMax || 0) >= 10 },
  { id: 'gambler', name: 'Gambler', desc: 'Buy 20 mystery items', title: 'the Gambler', test: (h) => h.stats.gambles >= 20 },
  { id: 'jeweler', name: 'Jeweler', desc: 'Socket 10 gems', title: 'the Jeweler', test: (h) => h.stats.socketed >= 10 },
  { id: 'max', name: 'Ascended', desc: 'Reach level 30', title: 'the Ascended', test: (h) => h.lvl >= 30 },
  { id: 'para10', name: 'Eternal', desc: 'Reach Paragon 10', title: 'the Eternal', test: (h) => (h.para || 0) >= 10 },
];
export const respecCost = (lvl) => 25 * lvl;

export const need = (l) => Math.floor(60 * Math.pow(l, 1.8));

// ---------- classes ----------
export const CLASSES = [
  {
    id: 'wizard', name: 'Wizard', hp: 140, hpL: 14, mp: 120, mpL: 6, def: 0, spd: 5.4, rof: 5, bs: 15, rng: 8.5, col: '#c58cff',
    desc: 'Twin waving bolts from afar.',
    s1: { name: 'Nova', cost: 30, cd: 1, desc: 'Burst of 16 bolts all around you.' },
    s2: { name: 'Blink', cost: 25, cd: 3, desc: 'Teleport up to 6 tiles toward the cursor.' },
    s3: { name: 'Meteor', cost: 45, cd: 7, desc: 'Call down a meteor on the cursor for huge area damage.' },
  },
  {
    id: 'archer', name: 'Archer', hp: 160, hpL: 16, mp: 90, mpL: 5, def: 3, spd: 5.2, rof: 3.2, bs: 17, rng: 10.5, col: '#a5f07a',
    desc: 'Long piercing arrows.',
    s1: { name: 'Volley', cost: 25, cd: 0.8, desc: 'Five piercing arrows in a fan.' },
    s2: { name: 'Arrow Rain', cost: 40, cd: 4, desc: 'Arrows crash down on the cursor area.' },
    s3: { name: 'Explosive Arrow', cost: 35, cd: 5, desc: 'A heavy arrow that explodes on impact.' },
  },
  {
    id: 'knight', name: 'Knight', hp: 220, hpL: 22, mp: 80, mpL: 4, def: 10, spd: 4.8, rof: 4.2, bs: 12, rng: 4.6, col: '#ffd27a',
    desc: 'Tough, short heavy slashes.',
    s1: { name: 'Shield Bash', cost: 30, cd: 1.5, desc: 'Stun and smash everything near you.' },
    s2: { name: 'War Cry', cost: 40, cd: 10, desc: 'Heal 25% and take half damage for 5s.' },
    s3: { name: 'Whirlwind', cost: 40, cd: 8, desc: 'Spin for 3s, shredding everything around you.' },
  },
];

// Weapon families. Each class has three, each with its own feel and icon.
// dmg/rof/rng are multipliers on the class baseline; shot sets the projectile look.
export const WEAPONS = {
  staff: { cls: 0, size: [1, 3], dmg: 1, rof: 1, rng: 1, names: ['Twig Staff', 'Oak Staff', 'Runed Staff', 'Astral Staff'], desc: 'Twin waving bolts' },
  wand: { cls: 0, size: [1, 2], dmg: 0.62, rof: 1.5, rng: 0.85, names: ['Bone Wand', 'Crystal Wand', 'Hex Wand', 'Void Wand'], desc: 'Fast, light sparks' },
  orb: { cls: 0, size: [2, 2], dmg: 1.45, rof: 0.7, rng: 1.1, names: ['Glass Orb', 'Storm Orb', 'Ember Orb', 'Star Orb'], desc: 'Slow, heavy spheres that pierce' },
  bow: { cls: 1, size: [2, 3], dmg: 1, rof: 1, rng: 1, names: ['Short Bow', 'Hunter Bow', 'War Bow', 'Star Bow'], desc: 'Long piercing arrows' },
  crossbow: { cls: 1, size: [2, 2], dmg: 1.7, rof: 0.6, rng: 1.15, names: ['Light Crossbow', 'Arbalest', 'Siege Crossbow', 'Star Repeater'], desc: 'Slow, brutal bolts' },
  knives: { cls: 1, size: [1, 2], dmg: 0.45, rof: 1.6, rng: 0.75, names: ['Iron Darts', 'Steel Knives', 'Shadow Fangs', 'Star Shards'], desc: 'Fans of three spinning blades' },
  sword: { cls: 2, size: [1, 3], dmg: 1, rof: 1, rng: 1, names: ['Rusty Blade', 'Broadsword', 'Knight Blade', 'Kingsword'], desc: 'Balanced slashes' },
  axe: { cls: 2, size: [2, 3], dmg: 1.55, rof: 0.7, rng: 0.9, names: ['Hatchet', 'Battle Axe', 'Great Axe', 'Star Cleaver'], desc: 'Slow cleaves that pierce' },
  hammer: { cls: 2, size: [2, 3], dmg: 1.3, rof: 0.8, rng: 1, names: ['Club', 'War Hammer', 'Maul', 'Star Hammer'], desc: 'Huge shockwaves' },
};
export const WEAPON_KEYS = Object.keys(WEAPONS);
export const weaponsFor = (cls) => WEAPON_KEYS.filter((k) => WEAPONS[k].cls === cls);
export const STARTER_WEAPON = ['staff', 'bow', 'sword'];

// Projectiles fired by one primary attack. Server and client both use this so visuals match hits.
export function primaryShots(cls, leg, wt) {
  const k = CLASSES[cls];
  const W = WEAPONS[wt] || WEAPONS[STARTER_WEAPON[cls]];
  const multi = leg === 'multishot';
  const pierceAll = leg === 'pierce';
  const angles = multi ? [-0.2, 0, 0.2] : [0];
  const rng = k.rng * W.rng;
  const out = [];
  for (const da of angles) {
    switch (wt) {
      case 'wand': out.push({ da, bs: 19, rng, mult: 1, w: 2, h: 2, r: 0.18, wave: 0, pierce: pierceAll, col: '#e9c8ff', look: 'spark' }); break;
      case 'orb': out.push({ da, bs: 9, rng, mult: 1, w: 5, h: 5, r: 0.38, wave: 0, pierce: true, col: '#7fd8ff', look: 'orb' }); break;
      case 'crossbow': out.push({ da, bs: 22, rng, mult: 1, w: 8, h: 2, r: 0.2, wave: 0, pierce: true, col: '#ffe7a8', look: 'bolt' }); break;
      case 'knives': for (const s of [-0.16, 0, 0.16]) out.push({ da: da + s, bs: 16, rng, mult: 1, w: 3, h: 3, r: 0.2, wave: 0, pierce: pierceAll, col: '#d8e4ef', look: 'knife' }); break;
      case 'axe': out.push({ da, bs: 10, rng, mult: 1, w: 4, h: 10, r: 0.42, wave: 0, pierce: true, col: '#ff9a6a', look: 'slash' }); break;
      case 'hammer': out.push({ da, bs: 9, rng, mult: 1, w: 5, h: 12, r: 0.55, wave: 0, pierce: pierceAll, col: '#ffd27a', look: 'wave' }); break;
      case 'bow': out.push({ da, bs: k.bs, rng, mult: 1, w: 7, h: 2, r: 0.2, wave: 0, pierce: true, col: k.col, look: 'arrow' }); break;
      case 'sword': out.push({ da, bs: k.bs, rng, mult: 1, w: 3, h: 8, r: 0.35, wave: 0, pierce: pierceAll, col: k.col, look: 'slash' }); break;
      default: for (const w of [-1, 1]) out.push({ da, bs: k.bs, rng, mult: 0.6, w: 3, h: 3, r: 0.2, wave: w, pierce: pierceAll, col: k.col, look: 'bolt3' });
    }
  }
  // class baseline multipliers keep each class's primary roughly balanced
  const base = [1, 1.75, 1.6][cls]; // archer fires slower single shots, so each hits harder
  for (const o of out) o.mult *= base * W.dmg;
  return out;
}

// ---------- monsters ----------
export const MONSTERS = {
  slime: { name: 'Bog Slime', hp: 40, spd: 1.4, xp: 8, r: 0.4, dmg: 9, ai: 'wander', gold: 2, sh: { t: 2, k: 'aim', n: 1, sp: 0, bs: 5, col: '#7dff6a' } },
  goblin: { name: 'Goblin Raider', hp: 70, spd: 2.2, xp: 14, r: 0.4, dmg: 12, ai: 'chase', gold: 4, sh: { t: 1.6, k: 'aim', n: 3, sp: 0.25, bs: 6.5, col: '#ffcf4a' } },
  bat: { name: 'Dusk Bat', hp: 55, spd: 3.6, xp: 18, r: 0.35, dmg: 13, ai: 'orbit', gold: 4, sh: { t: 1.2, k: 'aim', n: 1, sp: 0, bs: 9, col: '#ff5fd2' } },
  ent: { name: 'Old Ent', hp: 220, spd: 0.9, xp: 40, r: 0.45, dmg: 18, ai: 'chase', gold: 9, sh: { t: 2, k: 'ring', n: 10, bs: 5, col: '#b6ff6a' } },
  skel: { name: 'Bone Mage', hp: 150, spd: 2, xp: 40, r: 0.4, dmg: 20, ai: 'kite', gold: 8, sh: { t: 1.6, k: 'aim', n: 5, sp: 0.1, bs: 8, col: '#e8f0ff' } },
  eye: { name: 'Watcher', hp: 300, spd: 1.6, xp: 70, r: 0.45, dmg: 22, ai: 'orbit', gold: 14, sh: { t: 0.13, k: 'spiral', n: 3, bs: 6, col: '#ff4a5a' } },
  crab: { name: 'Sand Crab', hp: 45, spd: 1.6, xp: 8, r: 0.4, dmg: 8, ai: 'wander', gold: 2, sh: { t: 1.9, k: 'aim', n: 2, sp: 0.35, bs: 5.5, col: '#ff8a5a' } },
  wolf: { name: 'Dire Wolf', hp: 60, spd: 3.2, xp: 15, r: 0.4, dmg: 10, ai: 'chase', gold: 4, sh: { t: 1.5, k: 'aim', n: 1, sp: 0, bs: 8, col: '#d8d8e8' } },
  spider: { name: 'Webspinner', hp: 110, spd: 2.6, xp: 30, r: 0.4, dmg: 15, ai: 'kite', gold: 7, sh: { t: 1.5, k: 'aim', n: 3, sp: 0.3, bs: 5, col: '#f0f0ff', slow: 1 } },
  wraith: { name: 'Wraith', hp: 220, spd: 2.2, xp: 60, r: 0.4, dmg: 22, ai: 'blink', gold: 12, sh: { t: 1.2, k: 'ring', n: 6, bs: 6.5, col: '#9a7aff' } },
  golem: { name: 'Rune Golem', hp: 520, spd: 1, xp: 90, r: 0.5, dmg: 26, ai: 'chase', gold: 18, sh: { t: 2.2, k: 'ring', n: 16, bs: 4.5, col: '#7fe0ff' } },
  boar: { name: 'Tusked Boar', hp: 90, spd: 2, xp: 16, r: 0.45, dmg: 12, ai: 'charge', gold: 5, sh: { t: 2.4, k: 'ring', n: 6, bs: 4.5, col: '#c88a5a' } },
  harpy: { name: 'Harpy', hp: 90, spd: 3.4, xp: 34, r: 0.4, dmg: 15, ai: 'orbit', gold: 7, sh: { t: 1.2, k: 'aim', n: 2, sp: 0.2, bs: 9, col: '#ffd0f0' } },
  imp: { name: 'Fire Imp', hp: 180, spd: 3.2, xp: 55, r: 0.35, dmg: 19, ai: 'kite', gold: 10, sh: { t: 1, k: 'aim', n: 3, sp: 0.18, bs: 8.5, col: '#ff7a1a' } },
  tgoblin: { name: 'Treasure Goblin', hp: 500, spd: 4.4, xp: 150, r: 0.4, dmg: 0, ai: 'flee', gold: 300, tgob: true },
  // Zone bosses live in lairs (see LAIRS in world.js); the Hollow King holds the throne.
  warchief: { name: 'Grukk the Warchief', hp: 1400, spd: 1.8, xp: 300, r: 0.7, dmg: 14, ai: 'boss', gold: 120, boss: true },
  treant: { name: 'Elder Treant', hp: 2400, spd: 0.8, xp: 500, r: 0.8, dmg: 17, ai: 'boss', gold: 200, boss: true },
  lich: { name: 'Lich of Ash', hp: 3200, spd: 1.6, xp: 800, r: 0.7, dmg: 21, ai: 'boss', gold: 300, boss: true },
  boss: { name: 'The Hollow King', hp: 4500, spd: 1.3, xp: 1500, r: 1, dmg: 26, ai: 'boss', gold: 500, boss: true },
};
export const SPAWNS = {
  1: ['slime', 'crab', 'crab'],
  2: ['slime', 'goblin', 'goblin', 'wolf', 'wolf', 'boar'],
  3: ['bat', 'ent', 'goblin', 'skel', 'spider', 'spider', 'harpy', 'harpy'],
  4: ['eye', 'skel', 'eye', 'wraith', 'golem', 'imp', 'imp'],
  5: ['eye', 'skel', 'wraith', 'golem', 'imp'],
};
export const PACKS = { slime: [2, 3], crab: [2, 2], bat: [2, 3], wolf: [2, 3], spider: [1, 2], harpy: [2, 3], imp: [2, 2] };
// Champion packs roll one or two of these modifiers
export const ELITE_AFFIXES = { fast: 'Fast', vampiric: 'Vampiric', armored: 'Armored', explosive: 'Explosive', frozen: 'Frozen', multishot: 'Multishot' };
export const BOSS_LVL = 28;

export function monsterScale(type, lvl, elite) {
  const m = MONSTERS[type];
  const e = elite ? 1 : 0;
  return {
    hp: Math.round(m.hp * (1 + (lvl - 1) * 0.28) * (1 + e * 1.5)),
    dmg: Math.round(m.dmg * 0.8 * (1 + (lvl - 1) * 0.09) * (1 + e * 0.2)),
    xp: Math.round(m.xp * (1 + (lvl - 1) * 0.3) * (1 + e * 1.5)),
  };
}

// ---------- items ----------
// Equipment slots on the hero doll. Rings fit either ring slot.
export const EQ_SLOTS = ['weapon', 'helm', 'armor', 'gloves', 'boots', 'belt', 'amulet', 'ring1', 'ring2'];
export const GEAR_TYPES = ['weapon', 'helm', 'armor', 'gloves', 'boots', 'belt', 'amulet', 'ring'];
export const slotsFor = (type) => (type === 'ring' ? ['ring1', 'ring2'] : EQ_SLOTS.includes(type) ? [type] : []);
export const RARITY = ['Normal', 'Magic', 'Rare', 'Legendary', 'Set'];
export const RARITY_COL = ['#f2f2f2', '#6f9dff', '#ffd23f', '#ff8a2a', '#4fe07a'];

export const INV_W = 10, INV_H = 6;     // backpack grid
export const STASH_W = 10, STASH_H = 8; // camp stash grid

// Grid footprint [w, h] of an item in cells (Diablo II style tetris inventory)
export function itemSize(it) {
  switch (it.slot) {
    case 'weapon': return (WEAPONS[it.wt] || WEAPONS.sword).size;
    default: {
      const g = GEAR[it.slot] && GEAR[it.slot][it.wt];
      if (g) return g.size;
      return it.slot === 'armor' ? [2, 3] : it.slot === 'belt' ? [2, 1] : ['helm', 'gloves', 'boots'].includes(it.slot) ? [2, 2] : [1, 1];
    }
  }
}

// Stackable goods: potions and crafting materials
export const STACK_MAX = 9; // every stackable (potions, materials) stacks to 9
export const STACKS = {
  hp: { slot: 'potion', name: 'Healing Potion', max: STACK_MAX, desc: 'Restores 40% Life. Hotkey 1.' },
  mp: { slot: 'potion', name: 'Mana Potion', max: STACK_MAX, desc: 'Restores 50% Mana. Hotkey 2.' },
  dust: { slot: 'mat', name: 'Shard Dust', max: STACK_MAX, rarity: 0, desc: 'Salvaged from Normal items. Imbues Normal items into Magic.' },
  arcane: { slot: 'mat', name: 'Arcane Essence', max: STACK_MAX, rarity: 1, desc: 'Salvaged from Magic items. Reforges Magic items.' },
  crystal: { slot: 'mat', name: 'Rare Crystal', max: STACK_MAX, rarity: 2, desc: 'Salvaged from Rare items. Reforges Rare items.' },
  ember: { slot: 'mat', name: 'Hollow Ember', max: STACK_MAX, rarity: 3, desc: 'Salvaged from Legendary items. Reforges Legendary items.' },
};
// Gems: socket them into gear. Three of a kind combine into the next tier at the smith.
export const GEMS = {
  ruby: { name: 'Ruby', stat: 'dmg', vals: [5, 10, 18], col: '#e0313f', label: '+{v}% Damage' },
  sapphire: { name: 'Sapphire', stat: 'mp', vals: [20, 45, 90], col: '#3f6fe0', label: '+{v} Mana' },
  emerald: { name: 'Emerald', stat: 'crit', vals: [2, 4, 7], col: '#2fbf5a', label: '+{v}% Crit Chance' },
  topaz: { name: 'Topaz', stat: 'hp', vals: [25, 60, 120], col: '#ffb020', label: '+{v} Life' },
  amethyst: { name: 'Amethyst', stat: 'def', vals: [8, 18, 35], col: '#a04ae0', label: '+{v} Armor' },
  diamond: { name: 'Diamond', stat: 'mf', vals: [6, 12, 20], col: '#e8f4ff', label: '+{v}% Magic Find' },
};
export const GEM_TIERS = ['Chipped', '', 'Flawless'];
for (const g in GEMS) for (let t = 1; t <= 3; t++) {
  const G = GEMS[g];
  STACKS[g + t] = { slot: 'gem', gem: g, tier: t, name: `${GEM_TIERS[t - 1]} ${G.name}`.trim(), max: STACK_MAX, rarity: t - 1, desc: `Socket into gear: ${G.label.replace('{v}', G.vals[t - 1])}. Combine 3 at the smith for a better gem.` };
}
export const gemBonus = (kind) => { const S = STACKS[kind]; return S && S.gem ? [GEMS[S.gem].stat, GEMS[S.gem].vals[S.tier - 1]] : null; };
export const gemText = (kind) => { const S = STACKS[kind], G = GEMS[S.gem]; return `${S.name}: ${G.label.replace('{v}', G.vals[S.tier - 1])}`; };
export const combineCost = (tier) => [0, 40, 150][tier] || 0;
export const unsocketCost = 30;
export const isStack = (it) => it.slot === 'potion' || it.slot === 'mat' || it.slot === 'gem';

// Forge recipes: rarity -> cost to reforge (Normal items get imbued into Magic)
export const FORGE = [
  { mat: 'dust', n: 5, gold: (l) => 10 + l * 3, verb: 'Imbue' },
  { mat: 'arcane', n: 3, gold: (l) => 20 + l * 5, verb: 'Reforge' },
  { mat: 'crystal', n: 2, gold: (l) => 40 + l * 10, verb: 'Reforge' },
  { mat: 'ember', n: 1, gold: (l) => 100 + l * 20, verb: 'Reforge' },
  { mat: 'ember', n: 2, gold: (l) => 150 + l * 25, verb: 'Reforge' },
];
// Salvage yields: rarity -> [material, min, max]
export const SALVAGE = [['dust', 1, 3], ['arcane', 1, 2], ['crystal', 1, 2], ['ember', 1, 1], ['ember', 1, 2]];
export const SELL_MULT = [1, 3, 8, 20, 25];

// Non-weapon gear families. base(l) gives the implicit stats before a ±10% roll.
export const GEAR = {
  armor: {
    robe: { size: [2, 3], names: ['Linen Robe', 'Silk Robe', 'Runed Robe', 'Astral Robe'], base: (l) => ({ def: 2 + l * 0.8, mp: 10 + l * 3 }), desc: 'Light armor, more Mana' },
    leathers: { size: [2, 3], names: ['Padded Tunic', 'Leather Vest', 'Studded Coat', 'Shadow Hide'], base: (l) => ({ def: 4 + l * 1.3, ms: 3 }), desc: 'Medium armor, quicker feet' },
    plate: { size: [2, 3], names: ['Scrap Mail', 'Chain Mail', 'Plate Armor', 'Star Plate'], base: (l) => ({ def: 7 + l * 2.1 }), desc: 'Heavy armor' },
  },
  helm: {
    hood: { size: [2, 2], names: ['Cloth Hood', 'Ranger Hood', 'Night Cowl', 'Star Cowl'], base: (l) => ({ def: 1 + l * 0.5, crit: 2 }), desc: 'Light, sharper eyes' },
    circlet: { size: [2, 2], names: ['Tin Circlet', 'Silver Circlet', 'Jeweled Tiara', 'Star Diadem'], base: (l) => ({ def: 1 + l * 0.3, mp: 8 + l * 2 }), desc: 'Barely armor, more Mana' },
    greathelm: { size: [2, 2], names: ['Iron Cap', 'Iron Helm', 'Great Helm', 'Star Helm'], base: (l) => ({ def: 3 + l * 1, hp: 5 + l * 2 }), desc: 'Heavy helm, more Life' },
  },
  gloves: {
    wraps: { size: [2, 2], names: ['Wraps', 'Silk Wraps', 'Spirit Wraps', 'Star Wraps'], base: (l) => ({ def: 1 + l * 0.3, as: 5 }), desc: 'Faster attacks' },
    gauntlets: { size: [2, 2], names: ['Work Gloves', 'Chain Gauntlets', 'War Gauntlets', 'Star Gauntlets'], base: (l) => ({ def: 2 + l * 0.8 }), desc: 'Heavy hand armor' },
    bracers: { size: [2, 2], names: ['Leather Bracers', 'Hunter Bracers', 'Fang Bracers', 'Star Bracers'], base: (l) => ({ def: 1 + l * 0.5, crit: 3 }), desc: 'Higher crit chance' },
  },
  boots: {
    sandals: { size: [2, 2], names: ['Sandals', 'Swift Sandals', 'Wind Sandals', 'Star Sandals'], base: (l) => ({ def: 1 + l * 0.3, ms: 8 }), desc: 'Fastest feet' },
    lboots: { size: [2, 2], names: ['Shoes', 'Leather Boots', 'Ranger Boots', 'Star Boots'], base: (l) => ({ def: 1 + l * 0.6, ms: 5 }), desc: 'All-rounders' },
    greaves: { size: [2, 2], names: ['Iron Shoes', 'Greaves', 'Warboots', 'Star Greaves'], base: (l) => ({ def: 2 + l * 1, ms: 2 }), desc: 'Heavy, tough boots' },
  },
  belt: {
    sash: { size: [2, 1], names: ['Rope Sash', 'Silk Sash', 'Mystic Sash', 'Star Sash'], base: (l) => ({ mp: 8 + l * 3 }), desc: 'More Mana' },
    belt: { size: [2, 1], names: ['Leather Belt', 'Heavy Belt', 'Plated Belt', 'Star Belt'], base: (l) => ({ hp: 8 + l * 3 }), desc: 'More Life' },
    girdle: { size: [2, 1], names: ['Cord Girdle', 'Iron Girdle', 'Titan Girdle', 'Star Girdle'], base: (l) => ({ hp: 5 + l * 2, def: 1 + l * 0.5 }), desc: 'Life and Armor' },
  },
  amulet: {
    charm: { size: [1, 1], names: ['Bone Charm', 'Wolf Charm', 'Dragon Charm', 'Star Charm'], base: () => ({}), desc: 'Jewelry' },
    pendant: { size: [1, 1], names: ['Jade Pendant', 'Moon Pendant', 'Sun Pendant', 'Star Pendant'], base: () => ({}), desc: 'Jewelry' },
    talisman: { size: [1, 1], names: ['Wood Talisman', 'Rune Talisman', 'Eye Talisman', 'Star Talisman'], base: () => ({}), desc: 'Jewelry' },
  },
  ring: {
    band: { size: [1, 1], names: ['Copper Band', 'Silver Band', 'Gold Band', 'Star Band'], base: () => ({}), desc: 'Jewelry' },
    signet: { size: [1, 1], names: ['Iron Signet', 'Silver Signet', 'Royal Signet', 'Star Signet'], base: () => ({}), desc: 'Jewelry' },
    gemring: { size: [1, 1], names: ['Glass Ring', 'Sapphire Ring', 'Amethyst Ring', 'Star Ring'], base: () => ({}), desc: 'Jewelry' },
  },
};
// Set items (green): wear 2 or 4 pieces of the same set for bonuses.
export const SETS = {
  oak: {
    name: "Warden's Oak", pieces: { helm: 'greathelm', armor: 'plate', gloves: 'gauntlets', boots: 'greaves' },
    names: { helm: "Warden's Visage", armor: "Warden's Bark", gloves: "Warden's Grip", boots: "Warden's Roots" },
    bonus: { 2: { desc: '+20% Life', fn: (s) => { s.mhpMul += 0.2; } }, 4: { desc: '+40 Armor and regenerate 2% Life per second', fn: (s) => { s.def += 40; s.legs.push('regen'); } } },
  },
  storm: {
    name: "Stormcaller's Regalia", pieces: { weapon: null, amulet: 'pendant', ring: 'gemring', belt: 'sash' },
    names: { weapon: "Stormcaller's Focus", amulet: "Stormcaller's Eye", ring: "Stormcaller's Band", belt: "Stormcaller's Cord" },
    bonus: { 2: { desc: '+15% Attack Speed', fn: (s) => { s.as += 15; } }, 4: { desc: '+40% Damage and skills cost 40% less Mana', fn: (s) => { s.dmg += 40; s.legs.push('focus'); } } },
  },
  shadow: {
    name: 'Shadowstep', pieces: { helm: 'hood', gloves: 'wraps', boots: 'sandals', ring: 'signet' },
    names: { helm: 'Shadowstep Cowl', gloves: 'Shadowstep Wraps', boots: 'Shadowstep Treads', ring: 'Shadowstep Seal' },
    bonus: { 2: { desc: '+12% Move Speed', fn: (s) => { s.ms += 12; } }, 4: { desc: '+15% Crit Chance and skill cooldowns 40% shorter', fn: (s) => { s.crit += 15; s.legs.push('echo'); } } },
  },
};
export const setCount = (eq, key) => Object.values(eq || {}).filter((it) => it && it.set === key).length;

// Shrines grant a 60s buff to whoever touches them (and their party nearby)
export const SHRINE_TYPES = {
  power: { name: 'Shrine of Power', desc: '+50% Damage', col: '#ff5a3a' },
  swift: { name: 'Shrine of Haste', desc: '+25% Attack and Move Speed', col: '#7fe0ff' },
  fortune: { name: 'Shrine of Fortune', desc: '+100% Gold and +75% Magic Find', col: '#ffd23f' },
  wisdom: { name: 'Shrine of Wisdom', desc: '+50% Experience', col: '#c58cff' },
  guard: { name: 'Shrine of Protection', desc: 'Take 40% less damage', col: '#7fe06a' },
};
export const GAMBLE_SLOTS = ['weapon', 'armor', 'helm', 'gloves', 'boots', 'belt', 'amulet', 'ring'];
export const gamblePrice = (slot, lvl) => Math.round((30 + lvl * 12) * (slot === 'weapon' || slot === 'armor' ? 1.5 : 1));

export const BASE_LABEL = { def: 'Armor', hp: 'Life', mp: 'Mana', ms: '% Move Speed', as: '% Attack Speed', crit: '% Crit Chance' };

// Affix: label, value(ilvl) before randomisation, optional cap, magic prefix word
export const AFFIXES = {
  dmg: { label: '+{v}% Damage', base: (l) => 6 + l * 1.2, word: 'Savage' },
  as: { label: '+{v}% Attack Speed', base: (l) => 4 + l * 0.4, cap: 30, word: 'Swift' },
  hp: { label: '+{v} Life', base: (l) => 10 + l * 5, word: 'Stout' },
  mp: { label: '+{v} Mana', base: (l) => 8 + l * 3, word: 'Arcane' },
  def: { label: '+{v} Armor', base: (l) => 3 + l * 1.3, word: 'Warded' },
  ms: { label: '+{v}% Move Speed', base: (l) => 3 + l * 0.25, cap: 15, word: 'Fleet' },
  crit: { label: '+{v}% Crit Chance', base: (l) => 2 + l * 0.25, cap: 15, word: 'Keen' },
  loh: { label: '+{v} Life on Hit', base: (l) => 1 + l * 0.4, word: 'Leeching' },
  mpr: { label: '+{v} Mana / sec', base: (l) => 1 + l * 0.15, word: 'Focused' },
  xp: { label: '+{v}% Experience', base: (l) => 4 + l * 0.5, cap: 30, word: 'Wise' },
  mf: { label: '+{v}% Magic Find', base: (l) => 5 + l * 0.8, cap: 40, word: 'Lucky' },
  gf: { label: '+{v}% Gold Find', base: (l) => 8 + l, cap: 60, word: 'Gilded' },
};
export const RARE_WORDS_A = ['Grim', 'Storm', 'Dusk', 'Bone', 'Ember', 'Frost', 'Hollow', 'Rune', 'Blood', 'Star', 'Raven', 'Doom'];
export const RARE_WORDS_B = ['Bite', 'Song', 'Ward', 'Fang', 'Veil', 'Spire', 'Coil', 'Mark', 'Brand', 'Shard', 'Call', 'Gaze'];

export const LEGENDARIES = {
  weapon: [
    { key: 'multishot', name: 'Starfall', desc: 'Primary attack fires 3 times in a fan.' },
    { key: 'pierce', name: 'Wyrmspine', desc: 'Primary attack pierces all enemies.' },
  ],
  armor: [{ key: 'regen', name: 'Heart of the Oak', desc: 'Regenerate 2% Life per second.' }],
  helm: [{ key: 'focus', name: 'Crown of Whispers', desc: 'Skills cost 40% less Mana.' }],
  gloves: [{ key: 'frenzy', name: 'Fists of Fury', desc: '+25% Attack Speed.' }],
  boots: [{ key: 'windwalk', name: 'Windwalkers', desc: '+20% Move Speed.' }],
  belt: [{ key: 'alchemist', name: "Alchemist's Cord", desc: 'Potions restore twice as much.' }],
  amulet: [{ key: 'echo', name: 'Echoing Sigil', desc: 'Skill cooldowns 40% shorter.' }],
  ring: [
    { key: 'greed', name: 'Midas Coil', desc: 'Monsters drop double gold.' },
    { key: 'vamp', name: 'Bloodknot', desc: 'Heal 3% of damage dealt.' },
  ],
};

export const affixText = (k, v) => AFFIXES[k].label.replace('{v}', v);

// Computed hero stats from class, level and equipment. Used by the server for rules
// and by the client for display and movement prediction.
export function heroStats(h, buffs = {}) {
  const k = CLASSES[h.cls], at = h.attr || {};
  const s = { mhp: k.hp + (h.lvl - 1) * k.hpL, mmp: k.mp + (h.lvl - 1) * k.mpL, def: k.def + h.lvl, dmgMin: 4, dmgMax: 7, dmg: 0, as: 0, ms: 0, crit: 5, loh: 0, mpr: 3, xp: 0, mf: 0, gf: 0, dr: 0, mhpMul: 1, legs: [], sets: {} };
  const add = (a, v) => { if (a === 'hp') s.mhp += v; else if (a === 'mp') s.mmp += v; else s[a] = (s[a] || 0) + v; };
  for (const slot of EQ_SLOTS) {
    const it = h.eq && h.eq[slot];
    if (!it) continue;
    if (it.base.dmg) { s.dmgMin = it.base.dmg[0]; s.dmgMax = it.base.dmg[1]; }
    for (const a in it.base) if (a !== 'dmg') add(a, it.base[a]);
    for (const a in it.aff) add(a, it.aff[a]);
    for (const g of it.gems || []) { const b = gemBonus(g); if (b) add(b[0], b[1]); }
    if (it.leg) s.legs.push(it.leg);
    if (it.set) s.sets[it.set] = (s.sets[it.set] || 0) + 1;
  }
  // attributes
  s.dmg += (at.might || 0) * 2; s.as += (at.agi || 0) * 0.8; s.ms += (at.agi || 0) * 0.4;
  s.mhp += (at.vit || 0) * 10; s.mmp += (at.spirit || 0) * 6; s.mpr += (at.spirit || 0) * 0.2;
  // set bonuses
  for (const key in s.sets) for (const n of [2, 4]) if (s.sets[key] >= n) SETS[key].bonus[n].fn(s);
  s.mhp = Math.round(s.mhp * s.mhpMul);
  if (s.legs.includes('frenzy')) s.as += 25;
  if (s.legs.includes('windwalk')) s.ms += 20;
  s.as = Math.min(s.as, 60); s.ms = Math.min(s.ms, 30); s.crit = Math.min(s.crit, 50); s.mf = Math.min(s.mf, 200);
  // shrine buffs stack on top of the caps
  if (buffs.power) s.dmg += 50;
  if (buffs.swift) { s.as += 25; s.ms += 25; }
  if (buffs.fortune) { s.gf += 100; s.mf += 75; }
  if (buffs.wisdom) s.xp += 50;
  if (buffs.guard) s.dr = 0.4;
  s.spd = k.spd * (1 + s.ms / 100);
  s.rof = k.rof * (1 + s.as / 100);
  s.lvlMult = 1 + (h.lvl - 1) * 0.05;
  s.weaponLeg = (h.eq && h.eq.weapon && h.eq.weapon.leg) || null;
  s.wt = (h.eq && h.eq.weapon && h.eq.weapon.wt) || STARTER_WEAPON[h.cls];
  s.rof *= WEAPONS[s.wt].rof;
  s.mpr = Math.round(s.mpr * 10) / 10;
  return s;
}

// Damage reduction from armor (Diablo-style diminishing returns)
export const armorReduce = (def, lvl) => def / (def + 40 + lvl * 6);

// ---------- quests ----------
// obj.kind: kill (monster type), collect (quest item dropped by a monster type, chance per kill),
// boss, reach (zone biome or waypoint id), gamble, salvage, socket, shrine, event, rift.
// Story quests come from Elder Maren in order; side quests come from Pella and Borin.
export const QUESTS = [
  { id: 'q1', giver: 'elder', lvl: 1, title: 'A Shard in the Sand', text: 'Crabs swarm the beach since the Shards fell. Thin them out.', obj: { kind: 'kill', target: 'crab', n: 6 }, reward: { gold: 60, xp: 0.6 } },
  { id: 'q2', giver: 'elder', lvl: 2, req: 'q1', title: 'Slime Trail', text: 'Bog Slimes carry glowing cores. Bring me five so I can study them.', obj: { kind: 'collect', target: 'slime', item: 'Slime Core', n: 5, chance: 0.5 }, reward: { gold: 80, xp: 0.7, item: 'magic' } },
  { id: 'q3', giver: 'elder', lvl: 3, req: 'q2', title: 'Into the Lowlands', text: 'Head north to the Lowland Crossing and wake its waypoint stone.', obj: { kind: 'reach', target: 'low', n: 1 }, reward: { gold: 100, xp: 0.6 } },
  { id: 'q4', giver: 'elder', lvl: 4, req: 'q3', title: 'Goblin Raiders', text: 'Goblins raid our supply carts. Show them we bite back.', obj: { kind: 'kill', target: 'goblin', n: 12 }, reward: { gold: 140, xp: 0.8 } },
  { id: 'q5', giver: 'elder', lvl: 5, req: 'q4', title: 'Totems of Grukk', text: 'The goblins carry war totems carved for their chief. Take six.', obj: { kind: 'collect', target: 'goblin', item: 'War Totem', n: 6, chance: 0.4 }, reward: { gold: 160, xp: 0.8, item: 'rare' } },
  { id: 'q6', giver: 'elder', lvl: 7, req: 'q5', title: 'The Warchief', text: 'Grukk the Warchief lairs in the western Lowlands. End him.', obj: { kind: 'boss', target: 'warchief', n: 1 }, reward: { gold: 300, xp: 1.2, item: 'rare' } },
  { id: 'q7', giver: 'elder', lvl: 8, req: 'q6', title: 'The Whispering Wood', text: 'Find the Midland Grove waypoint deep in the forest.', obj: { kind: 'reach', target: 'mid', n: 1 }, reward: { gold: 200, xp: 0.6 } },
  { id: 'q8', giver: 'elder', lvl: 9, req: 'q7', title: 'Bones in the Dark', text: 'Bone Mages chant among the trees. Silence ten of them.', obj: { kind: 'kill', target: 'skel', n: 10 }, reward: { gold: 260, xp: 0.9 } },
  { id: 'q9', giver: 'elder', lvl: 11, req: 'q8', title: 'Heartwood', text: 'The Old Ents hold heartwood shards. I need five for a ward.', obj: { kind: 'collect', target: 'ent', item: 'Heartwood Shard', n: 5, chance: 0.5 }, reward: { gold: 300, xp: 1, item: 'gem' } },
  { id: 'q10', giver: 'elder', lvl: 14, req: 'q9', title: 'The Elder Treant', text: 'The Elder Treant has gone mad with shard-light. Fell it.', obj: { kind: 'boss', target: 'treant', n: 1 }, reward: { gold: 500, xp: 1.3, item: 'legendary' } },
  { id: 'q11', giver: 'elder', lvl: 15, req: 'q10', title: 'The Spire', text: 'Climb into the Godlands and reach the Spire waypoint.', obj: { kind: 'reach', target: 'god', n: 1 }, reward: { gold: 350, xp: 0.6 } },
  { id: 'q12', giver: 'elder', lvl: 17, req: 'q11', title: 'Eyes in the Dark', text: 'Watchers spy for the Hollow King. Blind twelve of them.', obj: { kind: 'kill', target: 'eye', n: 12 }, reward: { gold: 450, xp: 1 } },
  { id: 'q13', giver: 'elder', lvl: 19, req: 'q12', title: 'Soul Ashes', text: 'Wraiths leave soul ashes behind. Six will light the way.', obj: { kind: 'collect', target: 'wraith', item: 'Soul Ash', n: 6, chance: 0.45 }, reward: { gold: 500, xp: 1, item: 'set' } },
  { id: 'q14', giver: 'elder', lvl: 23, req: 'q13', title: 'The Lich of Ash', text: 'The Lich guards the road to the throne. Break it.', obj: { kind: 'boss', target: 'lich', n: 1 }, reward: { gold: 800, xp: 1.4, item: 'legendary' } },
  { id: 'q15', giver: 'elder', lvl: 26, req: 'q14', title: 'The Hollow King', text: 'It is time. Walk to the throne and end the Hollow King.', obj: { kind: 'boss', target: 'boss', n: 1 }, reward: { gold: 1500, xp: 2, item: 'legendary' } },
  { id: 'q16', giver: 'elder', lvl: 26, req: 'q15', title: 'Beyond the Veil', text: 'The Shards still bleed. Step through the Rift Obelisk and clear a rift.', obj: { kind: 'rift', n: 1 }, reward: { gold: 1000, xp: 1.5, item: 'set' } },
  // side quests
  { id: 's1', giver: 'elder', lvl: 3, req: 'q2', title: 'Pray at the Shrines', text: 'Touch three shrines and feel their blessing.', obj: { kind: 'shrine', n: 3 }, reward: { gold: 150, xp: 0.6, item: 'gem' } },
  { id: 's2', giver: 'elder', lvl: 6, req: 'q4', title: 'Meteor Watch', text: 'When a Shard Meteor falls, defend it until it is cleansed.', obj: { kind: 'event', n: 1 }, reward: { gold: 250, xp: 1, item: 'rare' } },
  { id: 's3', giver: 'merchant', lvl: 4, req: 'q3', title: 'Supply Run', text: 'Dire Wolf pelts sell well. Bring me eight and I will make it worth your while.', obj: { kind: 'collect', target: 'wolf', item: 'Wolf Pelt', n: 8, chance: 0.5 }, reward: { gold: 350, xp: 0.6 } },
  { id: 's4', giver: 'merchant', lvl: 5, req: 'q5', title: 'Feeling Lucky', text: 'Try your luck! Buy three mystery items from me.', obj: { kind: 'gamble', n: 3 }, reward: { gold: 200, xp: 0.3, item: 'rare' } },
  { id: 's5', giver: 'smith', lvl: 3, req: 'q2', title: 'Raw Materials', text: 'Salvage five pieces of gear and I will show you what scrap can do.', obj: { kind: 'salvage', n: 5 }, reward: { gold: 150, xp: 0.5, item: 'magic' } },
  { id: 's6', giver: 'smith', lvl: 8, req: 's5', title: 'Gem Cutter', text: 'Socket two gems into your gear. A blade without gems is half a blade.', obj: { kind: 'socket', n: 2 }, reward: { gold: 300, xp: 0.6, item: 'gem' } },
  { id: 's7', giver: 'smith', lvl: 18, req: 's6', title: 'Rune Golems', text: 'Rune Golems are made of the finest stone. Smash six and I will forge you something special.', obj: { kind: 'kill', target: 'golem', n: 6 }, reward: { gold: 600, xp: 1, item: 'set' } },
];
export const QUEST_BY_ID = Object.fromEntries(QUESTS.map((q) => [q.id, q]));
export const questObjText = (q) => {
  const o = q.obj;
  switch (o.kind) {
    case 'kill': return `Slay ${o.n} ${MONSTERS[o.target].name}${o.n > 1 ? 's' : ''}`;
    case 'collect': return `Collect ${o.n} ${o.item}${o.n > 1 ? 's' : ''} from ${MONSTERS[o.target].name}s`;
    case 'boss': return `Defeat ${MONSTERS[o.target].name}`;
    case 'reach': return `Reach the waypoint`;
    case 'gamble': return `Buy ${o.n} mystery items`;
    case 'salvage': return `Salvage ${o.n} items`;
    case 'socket': return `Socket ${o.n} gems`;
    case 'shrine': return `Touch ${o.n} shrines`;
    case 'event': return 'Clear a Shard Meteor';
    case 'rift': return 'Clear a Shard Rift';
  }
  return '';
};

// Features unlock as you complete story quests (heroes made before quests keep everything)
export const UNLOCKS = {
  stash: { quest: 'q1', name: 'Stash' },
  attr: { quest: 'q1', name: 'Attribute points' },
  smith: { quest: 'q2', name: 'Blacksmith (salvage, reforge, gems, sockets)' },
  waypoints: { quest: 'q3', name: 'Waypoint travel' },
  bounties: { quest: 'q4', name: 'Bounties' },
  gamble: { quest: 'q5', name: 'Mystery items' },
  pets: { quest: 'q6', name: 'Pets' },
  rift: { quest: 'q10', name: 'Shard Rifts' },
};
export const isUnlocked = (h, feat) => !!(h.legacy || !UNLOCKS[feat] || (h.quests && h.quests.done.includes(UNLOCKS[feat].quest)));
export const unlockList = (h) => Object.keys(UNLOCKS).filter((f) => isUnlocked(h, f));
