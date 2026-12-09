// Deterministic world generation shared by server and client.
// Both sides build the exact same map from SEED, so the map never travels over the network.

export const SEED = 48271;
export const N = 200;              // map is N x N tiles
export const C = N / 2;            // centre (the Hollow Throne)

export const WATER = 0, SAND = 1, GRASS = 2, FOREST = 3, GOD = 4, ARENA = 5, TREE = 6, ROCK = 7, CAMP = 8;

export const ZONE = { 0: 'Sea', 1: 'Beach', 2: 'Lowlands', 3: 'Midlands', 4: 'Godlands', 5: 'Hollow Throne', 8: 'Camp' };
// Monster level range per biome [min, max]
export const ZONE_LVL = { 1: [1, 2], 2: [3, 7], 3: [8, 14], 4: [15, 24], 5: [25, 27] };

export function hash(x, y) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(SEED, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vn(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), u0 = x - xi, v0 = y - yi;
  const u = u0 * u0 * (3 - 2 * u0), v = v0 * v0 * (3 - 2 * v0);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => vn(x, y) * 0.5 + vn(x * 2 + 9, y * 2) * 0.3 + vn(x * 4, y * 4 + 7) * 0.2;

export const tiles = new Uint8Array(N * N);
export const biome = new Uint8Array(N * N);
export const SPAWN = { x: C + 0.5, y: C + C * 0.87 + 0.5 };
// Camp NPCs: merchant (potions, selling), smith (salvage reforging), stash chest
export const NPCS = {
  merchant: { x: SPAWN.x - 3, y: SPAWN.y - 0.5, name: 'Pella the Merchant' },
  smith: { x: SPAWN.x + 3, y: SPAWN.y - 0.5, name: 'Borin the Smith' },
  stash: { x: SPAWN.x, y: SPAWN.y - 3, name: 'Stash' },
};
export const NPC_RANGE = 2.6;

(function generate() {
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.hypot((x - C) / C, (y - C) / C) + (fbm(x * 0.06, y * 0.06) - 0.5) * 0.22;
    let b = d > 0.93 ? WATER : d > 0.82 ? SAND : d > 0.56 ? GRASS : d > 0.3 ? FOREST : d > 0.1 ? GOD : ARENA;
    if (b === GRASS && fbm(x * 0.1 + 50, y * 0.1) > 0.7) b = WATER; // lakes
    let t = b;
    const r = hash(x + 999, y);
    if ((b === FOREST && r < 0.13) || (b === GRASS && r < 0.025)) t = TREE;
    if ((b === GOD && r < 0.07) || (b === SAND && r < 0.012)) t = ROCK;
    biome[y * N + x] = b;
    tiles[y * N + x] = t;
  }
  // Camp: a safe wooden clearing on the south beach
  const sx = SPAWN.x | 0, sy = SPAWN.y | 0;
  for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (x * x + y * y <= 21) {
    const i = (sy + y) * N + sx + x;
    tiles[i] = CAMP; biome[i] = CAMP;
  }
  // Guarantee a dry path north out of camp
  for (let y = sy - 6; y > sy - 30; y--) for (let x = -1; x <= 1; x++) {
    const i = y * N + sx + x;
    if (tiles[i] === WATER) { tiles[i] = SAND; biome[i] = SAND; }
  }
  // Clear the throne arena of rocks so the boss fight is open
  for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) {
    const i = (C + y) * N + C + x;
    if (biome[i] === ARENA) tiles[i] = ARENA;
  }
})();

export const tileAt = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? WATER : tiles[(y | 0) * N + (x | 0)]);
export const biomeAt = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? WATER : biome[(y | 0) * N + (x | 0)]);
export const solid = (x, y) => { const t = tileAt(x, y); return t === WATER || t === TREE || t === ROCK; };
export const blocksShot = (x, y) => { const t = tileAt(x, y); return t === TREE || t === ROCK; };
export const inCamp = (x, y) => tileAt(x, y) === CAMP;
export const solidForMonster = (x, y) => solid(x, y) || inCamp(x, y);

// Axis-separated circle-ish movement against a blocking test. Returns true if blocked.
export function moveObj(o, dx, dy, r, blk) {
  let hit = false;
  const nx = o.x + dx;
  if (!blk(nx - r, o.y - r) && !blk(nx + r, o.y - r) && !blk(nx - r, o.y + r) && !blk(nx + r, o.y + r)) o.x = nx; else hit = true;
  const ny = o.y + dy;
  if (!blk(o.x - r, ny - r) && !blk(o.x + r, ny - r) && !blk(o.x - r, ny + r) && !blk(o.x + r, ny + r)) o.y = ny; else hit = true;
  return hit;
}
