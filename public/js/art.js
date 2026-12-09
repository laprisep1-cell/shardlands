// All pixel art is drawn in code: sprites from tiny string maps, item icons from shape recipes.
import { N, tiles, biome, hash, WATER, SAND, GRASS, FOREST, GOD, ARENA, TREE, ROCK, CAMP, RIFT } from '../shared/world.js';

const OUTLINE = '#100c1e';

// ---------- character sprites (8px art, auto outline) ----------
const PAL = { H: '#6b7280', h: '#9aa3ad', P: '#6a34b8', p: '#9d6ae0', S: '#f2c79b', E: '#1b1b2a', Y: '#ffd23f', B: '#4a2f1f', G: '#3f9e48', g: '#86dd6a', L: '#8a5a33', M: '#b9c2d0', m: '#e6ecf5', K: '#2a2f3a', R: '#d9363e', N: '#7a9a3a', W: '#f4f1e8', V: '#4b3a63', v: '#6d5a8a', T: '#3c8a3c', t: '#5fb355', D: '#6b4a2b', I: '#8a2be2', C: '#cfc6dc', w: '#ffffff', b: '#4aa8ff', F: '#dff4ff', O: '#e07a2a' };
const ART = {
  wizard: ['...pp...', '..pPPp..', '.pPPPPp.', 'PPPPPPPP', '..SESE..', '..SSSS..', '.PpYYpP.', '.PPPPPP.', '..B..B..'],
  archer: ['..GGGG..', '.GgGGGG.', 'GGGGGGGG', '.GSESEG.', '..SSSS..', '.LGGGGL.', '.LGYYGL.', '..GGGG..', '..B..B..'],
  knight: ['...RR...', '..MMMM..', '.MmMMMM.', '.MKKKKM.', '.MMMMMM.', 'RMMMMMMR', 'RmMYYMmR', '..MMMM..', '..B..B..'],
  slime: ['..gggg..', '.gGGGGg.', 'gGwGGGGg', 'GGEGGEGG', 'GGGGGGGG', 'GGGGGGGG', '.GGGGGG.'],
  goblin: ['........', 'N.NNNN.N', '.NNNNNN.', '.NRNNRN.', '..NWWN..', '.LLLLLL.', 'N.LLLL.N', '..B..B..'],
  bat: ['V......V', 'VV.vv.VV', 'VVVvvVVV', '.VRVVRV.', '..VVVV..', '...WW...'],
  ent: ['..TTTT..', '.TtTTTT.', 'TTTTTTtT', 'TTTTTTTT', '.TYTTYT.', '..DDDD..', '..DDDD..', '.DD..DD.'],
  skel: ['..WWWW..', '.WWWWWW.', '.WKWWKW.', '.WWWWWW.', '..WKKW..', '...WW...', '.WWWWWW.', 'W.WWWW.W', '..W..W..'],
  eye: ['..RRRR..', '.RWWWWR.', 'RWWIIWWR', 'RWIKKIWR', 'RWIKKIWR', 'RWWIIWWR', '.RWWWWR.', '..RRRR..'],
  boss: ['...Y...YY...Y...', '...YY.YYYY.YY...', '...YYYYYYYYYY...', '..CCCCCCCCCCCC..', '.CCCCCCCCCCCCCC.', '.CCKKCCCCCCKKCC.', '.CCKRKCCCCKRKCC.', '.CCCKCCCCCCKCCC.', '..CCCCKKKKCCCC..', '..CCCKWKWKCCCC..', '...CCCCCCCCCC...', '.PPPCCCCCCCCPPP.', 'PPPPPPPPPPPPPPPP', 'PPP.PPPPPPPP.PPP', 'PP..PPPPPPPP..PP', 'P...PP....PP...P'],
  crab: ['R......R', 'RR....RR', '.R.EE.R.', '..RRRR..', '.ROROOR.', 'RRRRRRRR', 'R.R..R.R'],
  wolf: ['.H....H.', '.HH..HH.', '.HhhhhH.', 'HHYHHYHH', '.HHWWHH.', '..HHHH..', '.HH..HH.'],
  spider: ['V.V..V.V', '.V.VV.V.', 'VVVVVVVV', '.VRVVRV.', 'VVVVVVVV', '.V.VV.V.', 'V.V..V.V'],
  wraith: ['..CCCC..', '.CCCCCC.', 'CCbCCbCC', 'CCCCCCCC', 'CCCKKCCC', 'CCCCCCCC', 'C.CC.CC.', '.C..C..C'],
  golem: ['..HHHH..', '.HbHHbH.', 'HHHHHHHH', 'HhHbbHhH', 'HH.HH.HH', 'HH.HH.HH', '.HH..HH.'],
  warchief: ['..M..........M..', '..MM........MM..', '...MMMMMMMMMM...', '..NNMMMMMMMMNN..', '.NNNNNNNNNNNNNN.', 'NNNRRNNNNNNRRNNN', '.NNNNNNNNNNNNNN.', '..NNNWNWWNWNNN..', '...NNNNNNNNNN...', '.LLLLLLLLLLLLLL.', 'LLLYLLLLLLLLYLLL', 'LLLLLLLLLLLLLLLL', 'NN.LLLLLLLLLL.NN', 'N..LLLLLLLLLL..N', '...LLL....LLL...', '..BBB......BBB..'],
  treant: ['...TTTTTTTTTT...', '..TTtTTTTTTtTT..', '.TTTTTTTTTTTTTT.', 'TTtTTTTTTTTTTtTT', 'TTTTTTTTTTTTTTTT', '.TTTDDDDDDDDTTT.', '...DDYDDDDYDDD..', '...DDDDDDDDDDD..', '...DDDKKKKDDDD..', '..DDDDDDDDDDDD..', '.DDDDDDDDDDDDDD.', 'DD.DDDDDDDDDD.DD', 'D..DDDDDDDDDD..D', '...DDD....DDD...', '..DDDD....DDDD..', '.DD..D....D..DD.'],
  lich: ['....Y..YY..Y....', '....YYYYYYYY....', '...WWWWWWWWWW...', '..WWWWWWWWWWWW..', '..WWKKWWWWKKWW..', '..WWKbWWWWKbWW..', '..WWWWWKKWWWWW..', '...WWKWKWKWW....', '....WWWWWWWW....', '..PPPPPPPPPPPP..', '.PPPPPpPPpPPPPP.', 'PPPPPPPPPPPPPPPP', 'W.PPPPPPPPPPPP.W', '..PPPPPPPPPPPP..', '..PPPPPPPPPPPP..', '.PPPP.PPPP.PPPP.'],
  boar: ['..DDDD..', '.DDDDDD.', 'DDYDDYDD', 'DDDLLDDD', 'WDLKKLDW', '.DDDDDD.', '.DD..DD.'],
  harpy: ['v......v', 'vv.SS.vv', 'vvvSSvvv', '.vSESEv.', '..SSSS..', '..vvvv..', '..Y..Y..'],
  imp: ['R......R', 'RR.RR.RR', '.RRRRRR.', '.RYRRYR.', '..RWWR..', '.RRRRRR.', 'R.RRRR.R', '..R..R..'],
  tgoblin: ['N.NNNN..', '.NNNNNN.', '.NYNNYN.', '..NWWN.Y', '..LLLLYY', '..LLLYYY', '.NLLLYYY', '..B..YY.'],
  waypoint: ['..MMMM..', '.MbbbbM.', 'MbMbbMbM', 'MbbbbbbM', 'MbMbbMbM', '.MbbbbM.', '..MMMM..'],
  waypoint_off: ['..HHHH..', '.HKKKKH.', 'HKHKKHKH', 'HKKKKKKH', 'HKHKKHKH', '.HKKKKH.', '..HHHH..'],
  meteor: ['....b.....', '...bFb....', '...bFbb...', '..bFFbb...', '..bbFFbb..', '.bbbFFbbb.', '.bbbbFbbb.', 'bbbbbbbbbb', 'HHHHHHHHHH'],
  rift: ['...II...', '..IppI..', '..IppI..', '..IpPI..', '.IpPPpI.', '.IPPPPI.', 'MMMMMMMM', '.MMMMMM.'],
  cat: ['H.....H.', 'HH...HH.', 'HHHHHH..', 'HYHHYH..', '.HHHHH..', '..HHHHH.', '..H.H.HH'],
  owl: ['.L....L.', '.LLLLLL.', 'LWYLLWYL', 'LLLOOLLL', '.LLDDLL.', '.LDDDDL.', '..Y..Y..'],
  elder: ['..WWWW..', '.WWWWWW.', '..SESE..', '..SWWS..', '.PPPPPP.', 'PPPPPPPP', '.PPYPPP.', '..B..B..'],
  merchant: ['..YYYY..', '.YYYYYY.', '..SESE..', '..SSSS..', '.LLLLLL.', 'LLGGGGLL', '.LLLLLL.', '..B..B..'],
  smith: ['..DDDD..', '.DDDDDD.', '.DSESED.', '..SSSS..', '.KSSSSK.', '.KKKKKK.', '.KKKKKK.', '..B..B..'],
  stash: ['........', '.DDDDDD.', 'DYDDDDYD', 'DDDDDDDD', 'YYYKYYYY', 'DDDDDDDD', 'DYDDDDYD', '.DDDDDD.'],
  fountain: ['...FF...', '..FbbF..', '...bb...', '.MMbbMM.', 'MbbbbbbM', 'MMMMMMMM', '.MMMMMM.'],
  flag: ['..KRRRR.', '..KRRRR.', '..KRRR..', '..K.....', '..K.....', '..K.....', '.KKK....'],
};
function outline(c) {
  const g = c.getContext('2d'), { width: w, height: h } = c, d = g.getImageData(0, 0, w, h), a = d.data;
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && a[(y * w + x) * 4 + 3] > 0;
  const pts = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) pts.push([x, y]);
  g.fillStyle = OUTLINE; for (const [x, y] of pts) g.fillRect(x, y, 1, 1);
  return c;
}
function mk(rows) {
  const h = rows.length, w = rows[0].length, c = document.createElement('canvas');
  c.width = w + 2; c.height = h + 2;
  const g = c.getContext('2d');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const ch = rows[y][x]; if (ch !== '.') { g.fillStyle = PAL[ch] || '#f0f'; g.fillRect(x + 1, y + 1, 1, 1); } }
  return outline(c);
}
export const SPR = {};
for (const k in ART) SPR[k] = mk(ART[k]);
// Shrines: a stone pillar holding a glowing orb in the shrine's colour; grey once used
const SHRINE_ROWS = ['...oo...', '..oOOo..', '...oo...', '..MMMM..', '...MM...', '...MM...', '..MMMM..', '.MMMMMM.'];
const SHRINE_COL = { power: ['#ff5a3a', '#ffb09a'], swift: ['#7fe0ff', '#e0fbff'], fortune: ['#ffd23f', '#fff2b0'], wisdom: ['#c58cff', '#ecdcff'], guard: ['#7fe06a', '#d8ffcc'], off: ['#4a4a5a', '#6a6a7a'] };
function mkPal(rows, extra) { const save = { ...PAL }; Object.assign(PAL, extra); const c = mk(rows); for (const k in extra) PAL[k] = save[k]; return c; }
for (const k in SHRINE_COL) SPR['shrine_' + k] = mkPal(SHRINE_ROWS, { O: SHRINE_COL[k][0], o: SHRINE_COL[k][1] });
SPR.slimey = mkPal(ART.slime, { G: '#4aa8ff', g: '#8ac0ff' });

// ---------- world map (pre-rendered, 8px per tile) ----------
const COLS = { 0: [0x2b5c9c, 0x4a86cc, 0x24508a], 1: [0xe6cc8a, 0xd6b66e, 0xf3e0a8], 2: [0x5c9e3f, 0x4c8a34, 0x74b850], 3: [0x3a7337, 0x2e612d, 0x478743], 4: [0x4a4559, 0x3b3648, 0x5b566c], 5: [0x2a2132, 0x342840, 0x8a2b3a], 8: [0x9a6a3d, 0x7d532d, 0xab7a4a], 9: [0x2a1640, 0x3a2058, 0xb07aff] };
const TREEP = ['..gGGg..', '.gGGGGg.', 'gGGhGGGg', 'gGhGGGGg', '.gGGGGg.', '..gddg..', '...dd...', '...dd...'], TREEC = { g: 0x1d4f20, G: 0x2e7a2d, h: 0x55a347, d: 0x6b4a2b };
const ROCKP = ['........', '..kkkk..', '.kRRrRk.', 'kRRRRRrk', 'kRrRRRRk', 'kRRRRRRk', '.kkkkkk.', '........'], ROCKC = { R: 0x8a8698, r: 0xb3afc2, k: 0x26232e };
function basePix(b, x, y, i, j) {
  const c = COLS[b], h = hash(x * 8 + i, y * 8 + j);
  if (b === WATER) return j === ((x * 3 + y) & 7) && ((i + x * 5) & 7) < 3 ? c[1] : h < 0.05 ? c[2] : c[0];
  if (b === CAMP) return j === 0 || j === 4 || ((i + (j < 4 ? x * 3 : x * 5 + 4)) & 7) === 0 ? c[1] : h < 0.12 ? c[2] : c[0];
  if (b === RIFT) { if (((i + x * 3) & 7) === 0 && ((j + y * 5) & 7) === 0) return 0xe0c8ff; return h < 0.1 ? c[2] : ((i ^ j ^ x ^ y) & 3) === 0 ? c[1] : c[0]; }
  if (b === ARENA) return ((i >> 2) ^ (j >> 2) ^ ((x + y) & 1)) & 1 ? c[1] : hash(x, y) < 0.08 && i > 2 && i < 5 && j > 2 && j < 5 ? c[2] : c[0];
  if (b === GRASS && i === 3 && j === 3 && hash(x, y) < 0.05) return hash(y, x) < 0.5 ? 0xffe066 : 0xff8fb0;
  if (b === GOD && (i + j * 2 + x) % 11 === 0 && hash(x, y) < 0.3) return c[1];
  return h < 0.12 ? c[1] : h > 0.9 ? c[2] : c[0];
}
export function buildMaps() {
  const map = document.createElement('canvas'); map.width = map.height = N * 8;
  const mini = document.createElement('canvas'); mini.width = mini.height = N;
  const mc = map.getContext('2d'), id = mc.createImageData(N * 8, N * 8), d32 = new Uint32Array(id.data.buffer);
  const mm = mini.getContext('2d'), mi = mm.createImageData(N, N), m32 = new Uint32Array(mi.data.buffer);
  const px = (c) => 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = tiles[y * N + x], b = biome[y * N + x];
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
      let c = basePix(b, x, y, i, j);
      if (t === TREE) { const ch = TREEP[j][i]; if (ch !== '.') c = TREEC[ch]; } else if (t === ROCK) { const ch = ROCKP[j][i]; if (ch !== '.') c = ROCKC[ch]; }
      d32[(y * 8 + j) * N * 8 + x * 8 + i] = px(c);
    }
    m32[y * N + x] = px(t === TREE ? 0x1d4f20 : t === ROCK ? 0x8a8698 : COLS[b][0]);
  }
  mc.putImageData(id, 0, 0); mm.putImageData(mi, 0, 0);
  return { map, mini };
}

// ---------- item icons ----------
// 12 art pixels per inventory cell. Each family has a recipe; tier picks materials,
// legendary powers swap in their own colors so every legendary looks unique.
export const U = 12;
const METAL = [['#6e4f32', '#a07a52', '#c9a77c'], ['#6f7884', '#aab3be', '#e4e9ee'], ['#4f6290', '#8ea6d6', '#d6e4ff'], ['#a77e1e', '#e2bf52', '#fff2b0']];
const WOOD = [['#6e5434', '#9a7a4c'], ['#5a3b22', '#875a3a'], ['#38281f', '#5e4433'], ['#b9ad94', '#ebe3cd']];
const GEM = ['#8fa3b5', '#4aa8ff', '#b04aff', '#7ff0ff'];
const CLOTH = [['#86775c', '#b6a581'], ['#36598a', '#6c93c8'], ['#57307a', '#8f58b8'], ['#d9d2ee', '#ffffff']];
const LEATHER = [['#5a3a22', '#8a5a33'], ['#6b4428', '#a06c3e'], ['#3c2c3e', '#5e4560'], ['#27324e', '#46598e']];
const LEG = {
  multishot: { m: ['#3e6aa8', '#8cc4ff', '#ffffff'], g: '#ffffff', w: ['#1f2f5a', '#3e6aa8'] },
  pierce: { m: ['#6b8a4a', '#bfe09a', '#f2ffdc'], g: '#3cff8a', w: ['#40502e', '#7a9a5a'] },
  regen: { m: ['#2f6a2a', '#5fb34f', '#b6ff9a'], c: ['#2f6a2a', '#5fb34f'], l: ['#2f5a24', '#4c8a3a'], g: '#b6ff9a' },
  focus: { m: ['#4a2a7a', '#9b6be0', '#e6d2ff'], c: ['#3a1f66', '#7a4ac4'], l: ['#3a1f66', '#7a4ac4'], g: '#ff7af0' },
  frenzy: { m: ['#8a1f1a', '#e04a3a', '#ffb09a'], c: ['#7a1a16', '#c43a2e'], l: ['#6a1a16', '#a8342a'], g: '#ffd23f' },
  windwalk: { m: ['#2a7a8a', '#7fe0ff', '#e6fbff'], c: ['#2a6a7a', '#6fc8e0'], l: ['#2a5a6a', '#5aaac4'], g: '#ffffff' },
  alchemist: { m: ['#1f7a64', '#3ad0a8', '#c8fff0'], c: ['#1f6a58', '#36b894'], l: ['#1f5a4a', '#2e9a7e'], g: '#ff5a7a' },
  echo: { m: ['#3a2a8a', '#8a6aff', '#e0d8ff'], g: '#ffffff' },
  greed: { m: ['#a07a10', '#ffd23f', '#fff6c0'], g: '#ff8a2a' },
  vamp: { m: ['#6a0f1f', '#c4223a', '#ff8a9a'], g: '#ff2a4a' },
};
const SETP = {
  oak: { m: ['#3d5a2a', '#6f9a4a', '#c8e6a0'], g: '#b6ff6a', c: ['#3a5a2a', '#5f8a3a'], l: ['#4a3a22', '#6b5a32'], w: ['#4a3a22', '#6b5a32'] },
  storm: { m: ['#2a3a7a', '#5a7ae0', '#c8d8ff'], g: '#7fe0ff', c: ['#2a2a6a', '#4a5ab0'], l: ['#2a2a5a', '#3a4a8a'], w: ['#2a2a5a', '#4a5ab0'] },
  shadow: { m: ['#1f1a2a', '#4a3a5a', '#9a7ac0'], g: '#c58cff', c: ['#1a1426', '#3a2a4a'], l: ['#1a1426', '#3a2a4a'], w: ['#1a1426', '#3a2a4a'] },
};
function palette(it) {
  const t = Math.max(0, Math.min(3, it.tier | 0)), L = (it.leg && LEG[it.leg]) || (it.set && SETP[it.set]);
  return {
    m: (L && L.m) || METAL[t], w: (L && L.w) || WOOD[t], g: (L && L.g) || GEM[t],
    c: (L && L.c) || CLOTH[t], l: (L && L.l) || LEATHER[t], t, leg: !!L,
  };
}
function painter(g) {
  const P = {
    px: (x, y, c) => { g.fillStyle = c; g.fillRect(x | 0, y | 0, 1, 1); },
    rect: (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); },
    line: (x0, y0, x1, y1, c, wd = 1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1; g.fillStyle = c; for (let i = 0; i <= n; i++) g.fillRect(Math.round(x0 + ((x1 - x0) * i) / n - (wd - 1) / 2), Math.round(y0 + ((y1 - y0) * i) / n - (wd - 1) / 2), wd, wd); },
    disk: (cx, cy, r, c) => { g.fillStyle = c; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1); },
    ring: (cx, cy, r, c, th = 1) => { g.fillStyle = c; for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) { const d = Math.sqrt(x * x + y * y); if (d <= r + 0.5 && d > r - th + 0.5 - 0.5) g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1); } },
  };
  return P;
}
const RECIPES = {
  // ----- weapons -----
  staff(P, c) {
    P.line(6, 11, 6, 34, c.w[0], 2); P.line(5, 11, 5, 34, c.w[1]);
    P.ring(6, 6, 4, c.m[1], 2); P.px(6, 1, c.m[2]); P.disk(6, 6, 2, c.g); P.px(5, 5, '#fff');
    if (c.t >= 2) { P.px(1, 6, c.m[2]); P.px(11, 6, c.m[2]); }
    P.rect(4, 22, 4, 2, c.m[0]);
  },
  wand(P, c) {
    P.line(6, 9, 6, 22, c.w[0], 2); P.line(5, 9, 5, 22, c.w[1]);
    P.line(6, 1, 6, 8, c.m[1]); P.line(2, 4, 10, 4, c.m[1]); P.disk(6, 4, 2, c.g); P.px(5, 3, '#fff');
    P.rect(4, 19, 4, 2, c.m[0]);
  },
  orb(P, c) {
    P.rect(7, 18, 10, 3, c.m[0]); P.rect(5, 21, 14, 2, c.m[1]); P.line(7, 16, 5, 13, c.m[1], 2); P.line(16, 16, 18, 13, c.m[1], 2);
    P.disk(12, 10, 7, c.g); P.disk(10, 8, 3, '#ffffff66'); P.px(9, 7, '#fff'); P.px(15, 13, '#ffffff99');
  },
  bow(P, c) {
    for (let y = 3; y <= 33; y++) { const x = 15 - Math.round(10 * Math.sin((Math.PI * (y - 3)) / 30)); P.rect(x, y, 2, 1, c.w[0]); P.px(x, y, c.w[1]); }
    P.line(16, 4, 16, 32, '#efe6cf'); P.rect(4, 15, 3, 6, c.m[1]); P.px(5, 16, c.m[2]);
    if (c.t >= 2) { P.px(14, 3, c.g); P.px(14, 33, c.g); }
  },
  crossbow(P, c) {
    P.rect(10, 7, 4, 16, c.w[0]); P.rect(10, 7, 1, 16, c.w[1]);
    for (let x = 2; x <= 21; x++) { const y = 9 - Math.round(4 * Math.sin((Math.PI * (x - 2)) / 19)); P.rect(x, y, 1, 2, c.m[1]); }
    P.line(2, 9, 21, 9, '#efe6cf'); P.line(12, 1, 12, 12, c.m[2]); P.px(12, 0, c.m[2]); P.rect(11, 15, 2, 3, c.m[0]); P.px(12, 20, c.g);
  },
  knives(P, c) {
    const dag = (ox) => { P.line(ox, 2, ox, 13, c.m[1], 2); P.line(ox - 1, 3, ox - 1, 12, c.m[2]); P.rect(ox - 3, 13, 6, 2, c.m[0]); P.rect(ox - 1, 15, 2, 5, c.l[0]); P.px(ox - 1, 20, c.g); };
    dag(4); dag(9);
  },
  sword(P, c) {
    P.rect(5, 3, 3, 21, c.m[1]); P.rect(5, 3, 1, 21, c.m[2]); P.px(6, 2, c.m[1]); P.px(6, 1, c.m[2]);
    if (c.t >= 2) P.line(6, 6, 6, 20, c.g);
    P.rect(1, 24, 11, 2, c.m[0]); P.px(1, 23, c.m[0]); P.px(11, 23, c.m[0]);
    P.rect(5, 26, 3, 6, c.l[0]); P.px(6, 27, c.l[1]); P.px(6, 29, c.l[1]); P.disk(6, 33, 1, c.g);
  },
  axe(P, c) {
    P.line(11, 4, 11, 34, c.w[0], 2); P.line(10, 4, 10, 34, c.w[1]);
    for (let y = 2; y <= 17; y++) { const w = Math.round(9 * Math.sin((Math.PI * (y - 2)) / 15)); if (w > 0) { P.rect(12, y, w + 1, 1, c.m[1]); P.px(12 + w, y, c.m[2]); } }
    if (c.t >= 2) for (let y = 5; y <= 14; y++) { const w = Math.round(5 * Math.sin((Math.PI * (y - 5)) / 9)); if (w > 0) { P.rect(10 - w, y, w, 1, c.m[1]); P.px(10 - w, y, c.m[2]); } }
    P.rect(9, 30, 4, 2, c.m[0]);
  },
  hammer(P, c) {
    P.line(12, 10, 12, 34, c.w[0], 2); P.line(11, 10, 11, 34, c.w[1]);
    P.rect(3, 3, 18, 9, c.m[1]); P.rect(3, 3, 18, 1, c.m[2]); P.rect(3, 11, 18, 1, c.m[0]);
    P.rect(10, 3, 4, 9, c.t >= 1 ? c.g : c.m[0]); if (c.t >= 3) { P.px(4, 7, c.g); P.px(19, 7, c.g); }
  },
  // ----- armor -----
  robe(P, c) {
    P.rect(4, 4, 16, 6, c.c[1]); P.rect(1, 6, 4, 12, c.c[0]); P.rect(19, 6, 4, 12, c.c[0]);
    for (let y = 10; y <= 34; y++) { const s = Math.round((y - 10) / 5); P.rect(5 - s, y, 14 + s * 2, 1, c.c[1]); P.px(5 - s, y, c.c[0]); P.px(18 + s, y, c.c[0]); }
    P.line(12, 6, 12, 34, c.m[1]); P.rect(9, 3, 6, 3, OUTLINE); P.rect(6, 17, 12, 2, c.m[1]); P.px(12, 18, c.g);
  },
  leathers(P, c) {
    P.rect(4, 3, 16, 6, c.l[1]); P.rect(1, 5, 4, 13, c.l[0]); P.rect(19, 5, 4, 13, c.l[0]);
    P.rect(5, 8, 14, 22, c.l[1]); P.rect(5, 8, 1, 22, c.l[0]); P.rect(18, 8, 1, 22, c.l[0]); P.rect(9, 3, 6, 3, OUTLINE);
    for (let y = 11; y < 29; y += 4) { P.px(8, y, c.m[2]); P.px(15, y, c.m[2]); }
    P.rect(5, 25, 14, 2, c.m[0]); P.rect(11, 25, 2, 2, c.m[2]);
  },
  plate(P, c) {
    P.disk(5, 7, 4, c.m[1]); P.disk(18, 7, 4, c.m[1]); P.px(4, 5, c.m[2]); P.px(17, 5, c.m[2]);
    P.rect(5, 5, 14, 25, c.m[1]); P.rect(5, 5, 14, 1, c.m[2]); P.rect(9, 3, 6, 3, OUTLINE);
    P.line(12, 7, 12, 28, c.m[0]); P.rect(7, 9, 4, 3, c.m[2]); P.rect(13, 9, 4, 3, c.m[2]);
    for (let y = 19; y < 30; y += 3) P.rect(5, y, 14, 1, c.m[0]);
    if (c.t >= 2) P.disk(12, 15, 1, c.g);
  },
  // ----- helms -----
  hood(P, c) { P.disk(12, 12, 9, c.c[1]); P.rect(3, 12, 18, 9, c.c[1]); P.disk(12, 14, 5, '#1b1530'); P.rect(7, 14, 10, 7, '#1b1530'); P.px(10, 14, c.g); P.px(14, 14, c.g); P.line(4, 20, 20, 20, c.c[0]); },
  circlet(P, c) {
    for (let x = 2; x <= 21; x++) { const y = 14 + Math.round(3 * Math.sin((Math.PI * (x - 2)) / 19)); P.rect(x, y, 1, 3, c.m[1]); P.px(x, y, c.m[2]); }
    P.line(12, 9, 12, 14, c.m[1]); P.line(8, 11, 16, 11, c.m[1]); P.disk(12, 11, 2, c.g); P.px(11, 10, '#fff');
  },
  greathelm(P, c) {
    P.disk(12, 11, 9, c.m[1]); P.rect(3, 11, 18, 10, c.m[1]); P.disk(10, 8, 2, c.m[2]);
    P.rect(5, 12, 14, 2, '#141022'); P.rect(11, 12, 2, 7, '#141022'); P.rect(3, 20, 18, 1, c.m[0]);
    if (c.t >= 2) { P.line(12, 2, 12, 9, c.g); }
  },
  // ----- gloves -----
  wraps(P, c) { glove(P, c.c); for (let y = 10; y < 20; y += 3) P.line(6, y, 16, y + 1, c.c[0]); },
  gauntlets(P, c) { glove(P, c.m); P.rect(6, 6, 10, 1, c.m[2]); P.rect(5, 18, 13, 3, c.m[0]); },
  bracers(P, c) { glove(P, c.l); P.rect(5, 15, 13, 5, c.m[1]); P.rect(5, 15, 13, 1, c.m[2]); P.px(11, 17, c.g); },
  // ----- boots -----
  sandals(P, c) { boot(P, c.l, false); for (let y = 6; y < 18; y += 4) P.line(6, y, 14, y, c.m[1]); },
  lboots(P, c) { boot(P, c.l, true); P.rect(6, 4, 9, 2, c.l[0]); P.px(13, 10, c.m[2]); },
  greaves(P, c) { boot(P, c.m, true); P.rect(6, 3, 9, 1, c.m[2]); P.rect(6, 9, 9, 1, c.m[0]); if (c.t >= 2) P.px(10, 6, c.g); },
  // ----- belts -----
  sash(P, c) { P.rect(1, 3, 22, 5, c.c[1]); P.rect(1, 7, 22, 1, c.c[0]); P.line(16, 7, 19, 11, c.c[0], 2); P.disk(10, 5, 2, c.g); },
  belt(P, c) { P.rect(1, 3, 22, 5, c.l[1]); P.rect(1, 3, 22, 1, c.l[0]); P.rect(8, 2, 7, 7, c.m[1]); P.rect(10, 4, 3, 3, c.l[0]); P.px(11, 5, c.m[2]); },
  girdle(P, c) { P.rect(1, 2, 22, 7, c.l[1]); for (let x = 2; x < 22; x += 5) { P.rect(x, 3, 3, 5, c.m[1]); P.px(x, 3, c.m[2]); } P.disk(12, 5, 2, c.g); },
  // ----- jewelry -----
  charm(P, c) { P.line(2, 1, 6, 4, c.m[1]); P.line(10, 1, 6, 4, c.m[1]); P.line(6, 4, 6, 10, '#efe6cf', 2); P.px(5, 4, c.g); P.px(7, 4, c.g); P.px(6, 10, c.m[1]); },
  pendant(P, c) { P.line(2, 1, 6, 4, c.m[1]); P.line(10, 1, 6, 4, c.m[1]); P.disk(6, 7, 3, c.m[1]); P.disk(6, 7, 2, c.g); P.px(5, 6, '#fff'); },
  talisman(P, c) { P.line(2, 1, 6, 3, c.m[1]); P.line(10, 1, 6, 3, c.m[1]); P.rect(3, 4, 7, 7, c.m[1]); P.rect(4, 5, 5, 5, c.m[0]); P.line(6, 5, 6, 9, c.g); P.line(4, 7, 8, 7, c.g); },
  band(P, c) { P.ring(6, 7, 4, c.m[1], 2); P.px(4, 4, c.m[2]); P.px(3, 5, c.m[2]); },
  signet(P, c) { P.ring(6, 8, 3, c.m[1], 2); P.rect(3, 2, 7, 3, c.m[1]); P.rect(4, 3, 5, 1, c.g); },
  gemring(P, c) { P.ring(6, 8, 3, c.m[1], 2); P.disk(6, 3, 2, c.g); P.px(5, 2, '#fff'); },
  // ----- consumables & materials -----
  hp(P) { flask(P, '#e0313f', '#ff8a95'); },
  mp(P) { flask(P, '#2f6fe0', '#8ac0ff'); },
  dust(P) { for (const [x, y] of [[3, 9], [5, 8], [7, 9], [9, 8], [4, 7], [6, 6], [8, 7], [6, 9], [5, 10], [8, 10]]) P.px(x, y, '#d8d4e6'); P.px(6, 6, '#fff'); P.px(4, 9, '#a9a4bd'); },
  arcane(P) { P.disk(6, 6, 4, '#2f6fe0'); P.disk(6, 6, 2, '#8ac0ff'); P.px(5, 5, '#fff'); P.px(9, 3, '#8ac0ff'); P.px(2, 9, '#8ac0ff'); },
  crystal(P) { for (let y = 1; y <= 10; y++) { const w = y < 5 ? y : 11 - y; P.rect(6 - Math.floor(w / 2), y, w, 1, '#ffd23f'); } P.line(5, 3, 5, 7, '#fff6c0'); },
  ember(P) { P.disk(6, 8, 3, '#e04a1a'); P.disk(6, 7, 2, '#ff8a2a'); P.line(6, 1, 6, 6, '#ff8a2a'); P.px(4, 4, '#ffd23f'); P.px(8, 3, '#ffd23f'); P.px(6, 8, '#fff2b0'); },
};
function glove(P, col) {
  P.rect(6, 8, 11, 10, col[1]); P.rect(6, 8, 1, 10, col[0]);
  for (let i = 0; i < 4; i++) P.rect(6 + i * 3, 3 + (i === 0 || i === 3 ? 2 : 0), 2, 6, col[1]);
  P.rect(2, 11, 4, 3, col[1]); P.rect(5, 17, 13, 4, col[0]);
}
function boot(P, col, tall) {
  P.rect(6, tall ? 2 : 6, 9, tall ? 14 : 10, col[1]); P.rect(6, tall ? 2 : 6, 1, tall ? 14 : 10, col[0]);
  P.rect(6, 15, 14, 5, col[1]); P.disk(19, 17, 2, col[1]); P.rect(6, 20, 15, 2, '#2a1f18');
}
const GEMC = { ruby: ['#8a0f1f', '#e0313f', '#ff9aa4'], sapphire: ['#1a2f8a', '#3f6fe0', '#a8c8ff'], emerald: ['#0f6a2a', '#2fbf5a', '#a8ffc0'], topaz: ['#a06a00', '#ffb020', '#fff0a8'], amethyst: ['#4a1a7a', '#a04ae0', '#e0b8ff'], diamond: ['#8aa0b8', '#e8f4ff', '#ffffff'] };
function gemRecipe(P, gem, tier) {
  const [d, m, l] = GEMC[gem], r = tier + 1;
  for (let y = -r; y <= r; y++) { const w = r - Math.abs(y); P.rect(6 - w, 6 + y, w * 2 + 1, 1, y < 0 ? m : d); }
  P.px(6, 6 - r + 1, l); P.px(5, 6 - r + 2, l);
  if (tier === 3) { P.px(1, 2, '#fff'); P.px(10, 9, '#fff'); }
}
function flask(P, liquid, hi) { P.rect(5, 1, 2, 2, '#8a5a33'); P.rect(5, 3, 2, 2, '#cfe3f0'); P.disk(6, 7, 4, '#cfe3f0'); P.disk(6, 8, 3, liquid); P.px(4, 6, hi); P.px(5, 6, '#fff'); }

const iconCache = new Map();
function iconSize(it) {
  if (it.slot === 'potion' || it.slot === 'mat') return [1, 1];
  const W = { staff: [1, 3], wand: [1, 2], orb: [2, 2], bow: [2, 3], crossbow: [2, 2], knives: [1, 2], sword: [1, 3], axe: [2, 3], hammer: [2, 3] };
  if (it.slot === 'weapon') return W[it.wt] || [1, 3];
  return it.slot === 'armor' ? [2, 3] : it.slot === 'belt' ? [2, 1] : ['helm', 'gloves', 'boots'].includes(it.slot) ? [2, 2] : [1, 1];
}
// Returns a canvas for the item's icon (cached by look)
export function itemIcon(it) {
  const recipe = it.slot === 'potion' || it.slot === 'mat' || it.slot === 'gem' ? it.kind : it.wt;
  const key = `${recipe}|${it.tier | 0}|${it.leg || ''}|${it.set || ''}`;
  let c = iconCache.get(key);
  if (c) return c;
  const [w, h] = iconSize(it);
  c = document.createElement('canvas'); c.width = w * U; c.height = h * U;
  const gm = /^(ruby|sapphire|emerald|topaz|amethyst|diamond)([123])$/.exec(recipe || '');
  const fn = gm ? (P) => gemRecipe(P, gm[1], +gm[2]) : RECIPES[recipe] || RECIPES.dust;
  fn(painter(c.getContext('2d')), palette(it));
  outline(c);
  iconCache.set(key, c);
  return c;
}
const urlCache = new Map();
export function iconURL(it) {
  const c = itemIcon(it), k = c;
  if (!urlCache.has(k)) urlCache.set(k, c.toDataURL());
  return urlCache.get(k);
}
// Small icons for HUD (coin, heart, mana drop, lock)
export function hudIcon(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 12; const P = painter(c.getContext('2d'));
  if (kind === 'coin') { P.disk(6, 6, 4, '#e2a91e'); P.disk(6, 6, 3, '#ffd23f'); P.line(6, 4, 6, 8, '#b07a10'); P.px(5, 4, '#fff6c0'); }
  if (kind === 'heart') { P.disk(4, 5, 2, '#e0313f'); P.disk(8, 5, 2, '#e0313f'); for (let y = 6; y <= 10; y++) P.rect(2 + (y - 6), y, 9 - (y - 6) * 2, 1, '#e0313f'); P.px(3, 4, '#ff9aa4'); }
  if (kind === 'drop') { for (let y = 2; y <= 6; y++) P.rect(6 - Math.floor((y - 2) / 2), y, 1 + Math.floor((y - 2) / 2) * 2, 1, '#3f86e8'); P.disk(6, 8, 3, '#3f86e8'); P.px(5, 7, '#cfe6ff'); }
  if (kind === 'bag') { P.disk(6, 7, 4, '#8a5a33'); P.rect(4, 2, 4, 2, '#6b4428'); P.px(5, 6, '#b07a4a'); P.rect(3, 4, 6, 1, '#ffd23f'); }
  if (kind === 'party') { P.disk(4, 4, 2, '#f2c79b'); P.disk(8, 4, 2, '#f2c79b'); P.rect(1, 7, 6, 4, '#3f86e8'); P.rect(6, 7, 5, 4, '#3f9e48'); }
  if (kind === 'gear') { P.ring(6, 6, 3, '#d8e4ef', 2); for (const [x, y] of [[6, 1], [6, 11], [1, 6], [11, 6], [2, 2], [10, 2], [2, 10], [10, 10]]) P.px(x, y, '#d8e4ef'); P.px(6, 6, '#1f2a5a'); }
  if (kind === 'help') { P.rect(4, 2, 4, 1, '#ffd23f'); P.px(3, 3, '#ffd23f'); P.px(8, 3, '#ffd23f'); P.px(8, 4, '#ffd23f'); P.px(7, 5, '#ffd23f'); P.px(6, 6, '#ffd23f'); P.px(6, 7, '#ffd23f'); P.px(6, 9, '#ffd23f'); P.px(6, 10, '#ffd23f'); }
  if (kind === 'char') { P.disk(6, 3, 2, '#f2c79b'); P.rect(3, 6, 7, 5, '#c58cff'); P.px(6, 8, '#ffd23f'); }
  if (kind === 'scroll') { P.rect(2, 2, 8, 8, '#efe6cf'); P.rect(2, 2, 8, 1, '#b08a4a'); P.rect(2, 9, 8, 1, '#b08a4a'); for (let y = 4; y < 8; y += 2) P.rect(3, y, 6, 1, '#8a6a3a'); }
  if (kind === 'wp') { P.ring(6, 6, 4, '#b9c2d0', 2); P.disk(6, 6, 2, '#4aa8ff'); }
  if (kind === 'quest') { P.rect(3, 1, 6, 10, '#efe6cf'); P.rect(3, 1, 6, 1, '#b08a4a'); P.rect(5, 3, 2, 4, '#e0313f'); P.rect(5, 8, 2, 2, '#e0313f'); }
  if (kind === 'lock') { P.ring(6, 4, 2, '#d8e4ef', 1); P.rect(3, 6, 7, 5, '#d8e4ef'); P.px(6, 8, '#1f2a5a'); }
  return outline(c).toDataURL();
}
