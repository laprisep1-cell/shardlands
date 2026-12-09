// Grid inventory helpers (backpack and stash). A container is { w, h, items: [{..., gx, gy}] }.
import { itemSize, isStack, STACKS } from '../shared/content.js';

export function overlaps(a, ax, ay, b) {
  const [aw, ah] = itemSize(a), [bw, bh] = itemSize(b);
  return ax < b.gx + bw && ax + aw > b.gx && ay < b.gy + bh && ay + ah > b.gy;
}

// Items in `c` that the item would cover if placed at (x, y)
export function blockers(c, it, x, y) {
  return c.items.filter((o) => o.id !== it.id && overlaps(it, x, y, o));
}

export function inBounds(c, it, x, y) {
  const [w, h] = itemSize(it);
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x + w <= c.w && y + h <= c.h;
}

export const fits = (c, it, x, y) => inBounds(c, it, x, y) && blockers(c, it, x, y).length === 0;

// First free spot, filling column by column from the top-left like Diablo II
export function findSpot(c, it) {
  for (let x = 0; x < c.w; x++) for (let y = 0; y < c.h; y++) if (fits(c, it, x, y)) return { x, y };
  return null;
}

// Add an item, merging stacks first. Returns the amount that did not fit (0 = all added).
export function addItem(c, it) {
  if (isStack(it)) {
    const max = STACKS[it.kind].max;
    for (const o of c.items) {
      if (it.n <= 0) break;
      if (o.kind === it.kind && o.n < max) { const m = Math.min(max - o.n, it.n); o.n += m; it.n -= m; }
    }
    if (it.n <= 0) return 0;
  }
  const spot = findSpot(c, it);
  if (!spot) return isStack(it) ? it.n : 1;
  it.gx = spot.x; it.gy = spot.y;
  c.items.push(it);
  return 0;
}

export const findItem = (c, id) => c.items.find((o) => o.id === id) || null;
export function removeItem(c, it) { const i = c.items.indexOf(it); if (i >= 0) c.items.splice(i, 1); }

export const countKind = (c, kind) => c.items.reduce((n, o) => n + (o.kind === kind ? o.n : 0), 0);

// Remove n of a stackable kind, emptying the smallest stacks first. Returns true on success.
export function takeKind(c, kind, n) {
  if (countKind(c, kind) < n) return false;
  const stacks = c.items.filter((o) => o.kind === kind).sort((a, b) => a.n - b.n);
  for (const s of stacks) {
    const m = Math.min(s.n, n); s.n -= m; n -= m;
    if (s.n <= 0) removeItem(c, s);
    if (n <= 0) break;
  }
  return true;
}

// Auto-arrange: merge stacks, then place big items first, grouped by type and rarity
export function sortContainer(c) {
  const all = c.items.slice();
  const saved = all.map((o) => [o, o.gx, o.gy, o.n]);
  c.items = [];
  const order = ['weapon', 'armor', 'helm', 'gloves', 'boots', 'belt', 'amulet', 'ring', 'potion', 'gem', 'mat'];
  all.sort((a, b) => {
    const [aw, ah] = itemSize(a), [bw, bh] = itemSize(b);
    return bw * bh - aw * ah || order.indexOf(a.slot) - order.indexOf(b.slot) || b.rarity - a.rarity || (b.ilvl || 0) - (a.ilvl || 0) || String(a.kind).localeCompare(String(b.kind));
  });
  const leftovers = [];
  for (const it of all) if (addItem(c, it) !== 0) leftovers.push(it);
  // Packing can fail where the old layout fit: then keep the old layout untouched
  if (leftovers.length) { c.items = all; for (const [o, x, y, n] of saved) { o.gx = x; o.gy = y; o.n = n; } c.items = c.items.filter((o) => o.n === undefined || o.n > 0); return false; }
  return true;
}
