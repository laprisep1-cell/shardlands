// Synthesized chiptune sound effects and music (WebAudio, no audio files).
const KEY = 'shard.settings';
export const settings = (() => { try { return { vol: 0.7, music: true, sfx: true, nums: true, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { vol: 0.7, music: true, sfx: true, nums: true }; } })();
export function saveSettings() { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {} apply(); }

let ctx = null, master, sfxBus, musicBus, noiseBuf;
const last = {};

// Browsers only allow audio after a click or key press
function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  apply();
  setInterval(schedule, 60);
}
addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
function apply() {
  if (!ctx) return;
  master.gain.value = settings.vol * 0.6;
  sfxBus.gain.value = settings.sfx ? 1 : 0;
  musicBus.gain.value = settings.music ? 0.32 : 0;
}

function tone({ type = 'square', f = 440, f2 = 0, t = 0.1, v = 0.15, a = 0.004, delay = 0, bus = sfxBus, lp = 0 }) {
  const t0 = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + t);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  let node = o;
  if (lp) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); node = fl; }
  node.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + t + 0.02);
}
function noise({ t = 0.1, v = 0.15, f = 1200, f2 = 0, q = 1, type = 'bandpass', delay = 0, bus = sfxBus }) {
  const t0 = ctx.currentTime + delay, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t0);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + t);
  g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  s.connect(fl); fl.connect(g); g.connect(bus); s.start(t0, Math.random() * 0.5); s.stop(t0 + t + 0.02);
}
const notes = (list, step, opts) => list.forEach((f, i) => tone({ ...opts, f, delay: (opts.delay || 0) + i * step }));

const SFX = {
  // primary attacks (by projectile look)
  bolt3: () => tone({ f: 880, f2: 440, t: 0.07, v: 0.05 }),
  spark: () => tone({ f: 1500, f2: 900, t: 0.05, v: 0.04 }),
  orb: () => tone({ type: 'sine', f: 300, f2: 140, t: 0.18, v: 0.12 }),
  arrow: () => { noise({ t: 0.08, f: 3000, f2: 900, v: 0.08 }); tone({ type: 'triangle', f: 220, f2: 110, t: 0.06, v: 0.06 }); },
  bolt: () => { noise({ t: 0.06, f: 1800, v: 0.1 }); tone({ type: 'square', f: 140, f2: 70, t: 0.09, v: 0.08 }); },
  knife: () => noise({ t: 0.05, f: 5000, f2: 2500, v: 0.06, q: 3 }),
  slash: () => noise({ t: 0.12, f: 900, f2: 3500, v: 0.09, q: 0.8 }),
  wave: () => { tone({ type: 'sine', f: 120, f2: 50, t: 0.25, v: 0.18 }); noise({ t: 0.15, f: 400, v: 0.08, type: 'lowpass' }); },
  // combat
  hit: () => tone({ f: 320, f2: 200, t: 0.04, v: 0.04 }),
  crit: () => { tone({ f: 660, f2: 330, t: 0.08, v: 0.07 }); noise({ t: 0.05, f: 4000, v: 0.05 }); },
  kill: () => { tone({ f: 520, f2: 90, t: 0.16, v: 0.07 }); noise({ t: 0.12, f: 900, f2: 200, v: 0.06 }); },
  hurt: () => { tone({ type: 'sawtooth', f: 200, f2: 70, t: 0.16, v: 0.1, lp: 1200 }); },
  death: () => notes([392, 330, 262, 196], 0.18, { type: 'triangle', t: 0.3, v: 0.16 }),
  roar: () => { tone({ type: 'sawtooth', f: 90, f2: 45, t: 1.1, v: 0.22, lp: 600 }); noise({ t: 1, f: 300, f2: 120, v: 0.12, type: 'lowpass' }); },
  bossdown: () => notes([262, 330, 392, 523, 659, 784], 0.09, { type: 'square', t: 0.25, v: 0.08 }),
  // rewards
  coin: () => { tone({ f: 1320, t: 0.06, v: 0.05 }); tone({ f: 1760, t: 0.12, v: 0.05, delay: 0.05 }); },
  pickup: () => notes([660, 990], 0.05, { type: 'square', t: 0.08, v: 0.06 }),
  drop1: () => notes([523, 784], 0.07, { type: 'triangle', t: 0.14, v: 0.1 }),
  drop2: () => notes([523, 659, 988], 0.07, { type: 'square', t: 0.16, v: 0.08 }),
  drop3: () => { notes([523, 659, 784, 1047, 1319], 0.06, { type: 'square', t: 0.3, v: 0.08 }); noise({ t: 0.8, f: 6000, v: 0.04, q: 4, delay: 0.1 }); },
  levelup: () => notes([392, 523, 659, 784, 1047], 0.08, { type: 'square', t: 0.25, v: 0.1 }),
  potion: () => { for (let i = 0; i < 3; i++) tone({ type: 'sine', f: 300 + i * 90, f2: 500 + i * 90, t: 0.07, v: 0.1, delay: i * 0.07 }); },
  // skills
  nova: () => { notes([1047, 1319, 1568], 0.03, { t: 0.2, v: 0.06 }); noise({ t: 0.3, f: 5000, f2: 1500, v: 0.06, q: 2 }); },
  blink: () => tone({ type: 'sine', f: 400, f2: 2400, t: 0.18, v: 0.12 }),
  volley: () => { for (let i = 0; i < 5; i++) noise({ t: 0.06, f: 3000, f2: 900, v: 0.06, delay: i * 0.025 }); },
  rain: () => noise({ t: 0.9, f: 2500, f2: 600, v: 0.1, q: 0.6, delay: 0.5 }),
  bash: () => { tone({ type: 'square', f: 110, f2: 40, t: 0.2, v: 0.2, lp: 800 }); noise({ t: 0.15, f: 600, v: 0.15, type: 'lowpass' }); },
  warcry: () => { tone({ type: 'sawtooth', f: 180, f2: 260, t: 0.4, v: 0.14, lp: 1500 }); tone({ type: 'sawtooth', f: 240, f2: 340, t: 0.4, v: 0.08, lp: 1500 }); },
  // camp & UI
  forge: () => { tone({ type: 'square', f: 1800, f2: 1700, t: 0.25, v: 0.07 }); tone({ type: 'square', f: 2410, t: 0.2, v: 0.05 }); noise({ t: 0.06, f: 3000, v: 0.12 }); },
  salvage: () => { noise({ t: 0.25, f: 800, f2: 200, v: 0.12 }); tone({ f: 200, f2: 60, t: 0.2, v: 0.08 }); },
  click: () => tone({ f: 700, t: 0.04, v: 0.05 }),
  drag: () => tone({ type: 'triangle', f: 300, f2: 360, t: 0.05, v: 0.08 }),
  dropin: () => { tone({ type: 'triangle', f: 220, f2: 160, t: 0.07, v: 0.1 }); noise({ t: 0.04, f: 1200, v: 0.05 }); },
  equip: () => { noise({ t: 0.08, f: 2500, v: 0.08 }); tone({ type: 'square', f: 260, f2: 200, t: 0.1, v: 0.08 }); },
  bell: () => notes([880, 1320], 0.12, { type: 'sine', t: 0.5, v: 0.12 }),
  chat: () => tone({ type: 'sine', f: 1200, t: 0.05, v: 0.04 }),
  error: () => tone({ type: 'square', f: 160, t: 0.12, v: 0.07 }),
  meteor: () => { tone({ type: 'sawtooth', f: 600, f2: 60, t: 0.8, v: 0.14, lp: 1500 }); noise({ t: 0.8, f: 1200, f2: 200, v: 0.1 }); },
  boom: () => { tone({ type: 'sine', f: 140, f2: 30, t: 0.5, v: 0.3 }); noise({ t: 0.5, f: 800, f2: 100, v: 0.25, type: 'lowpass' }); },
  gem: () => notes([1568, 2093, 2637], 0.05, { type: 'sine', t: 0.3, v: 0.07 }),
  shrine: () => { notes([523, 659, 784, 1047], 0.07, { type: 'triangle', t: 0.4, v: 0.1 }); noise({ t: 0.8, f: 6000, v: 0.03, q: 3 }); },
  goblin: () => notes([988, 784, 988, 1175], 0.06, { type: 'square', t: 0.1, v: 0.07 }),
  bounty: () => notes([659, 784, 988, 1319], 0.09, { type: 'square', t: 0.25, v: 0.09 }),
  waypoint: () => { tone({ type: 'sine', f: 330, f2: 990, t: 0.5, v: 0.1 }); tone({ type: 'sine', f: 495, f2: 1485, t: 0.5, v: 0.06 }); },
};
const GAP = { hit: 0.05, crit: 0.05, coin: 0.08, kill: 0.06, bolt3: 0.05, spark: 0.04, knife: 0.05, chat: 0.2, hurt: 0.08 };
export function sfx(name) {
  if (!ctx || !settings.sfx || !SFX[name]) return;
  const now = ctx.currentTime;
  if (now - (last[name] || 0) < (GAP[name] || 0.03)) return;
  last[name] = now;
  SFX[name]();
}

// ---------- music: a small step sequencer with two moods ----------
const mtf = (m) => 440 * Math.pow(2, (m - 69) / 12);
const SONGS = {
  calm: { bpm: 92, chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], lead: 'triangle', bassType: 'triangle' },
  boss: { bpm: 150, chords: [[50, 53, 57], [50, 53, 57], [46, 50, 53], [48, 52, 55]], lead: 'square', bassType: 'sawtooth', drums: true },
};
let mood = 'calm', step = 0, nextT = 0;
export function setMood(m) { if (m !== mood) { mood = m; step = 0; } }
function schedule() {
  if (!ctx || !settings.music) { nextT = 0; return; }
  const S = SONGS[mood], dur = 60 / S.bpm / 4;
  if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05;
  while (nextT < ctx.currentTime + 0.25) {
    const bar = Math.floor(step / 16) % 4, s = step % 16, ch = S.chords[bar], delay = nextT - ctx.currentTime;
    if (s % 4 === 0) tone({ type: S.bassType, f: mtf(ch[0] - 12), t: dur * 3.5, v: 0.12, bus: musicBus, delay, lp: 700 });
    const arp = [0, 1, 2, 1, 0, 2, 1, 2][s % 8], oct = s >= 8 ? 12 : 0;
    if (mood === 'boss' || s % 2 === 0) tone({ type: S.lead, f: mtf(ch[arp] + 12 + oct), t: dur * 0.9, v: mood === 'boss' ? 0.04 : 0.05, bus: musicBus, delay, lp: 2400 });
    if (S.drums) { if (s % 4 === 0) tone({ type: 'sine', f: 120, f2: 40, t: 0.12, v: 0.2, bus: musicBus, delay }); if (s % 4 === 2) noise({ t: 0.04, f: 7000, v: 0.05, bus: musicBus, delay, q: 1 }); if (s % 8 === 4) noise({ t: 0.1, f: 1800, v: 0.1, bus: musicBus, delay }); }
    nextT += dur; step++;
  }
}
