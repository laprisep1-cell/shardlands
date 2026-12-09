// Solo realm: runs the real server engine inside the browser (used on GitHub Pages or offline).
// Heroes are saved in this browser's localStorage.
import { Game } from '../server/game.js';
import { TICK } from '../shared/content.js';

const KEY = 'shard.solo.db';
class LocalStore {
  constructor() { try { this.data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { this.data = {}; } this.dirty = false; }
  hash(t) { return 'local:' + t; }
  get(k) { return this.data[k] || null; }
  put(k, r) { this.data[k] = r; this.dirty = true; }
  save() { if (!this.dirty) return; try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch {} this.dirty = false; }
}

export function startLocal(onmessage) {
  const game = new Game(new LocalStore());
  // The engine talks to "sockets"; this one hands messages straight back to the client.
  const sock = { readyState: 1, send: (s) => queueMicrotask(() => onmessage({ data: s })) };
  let last = performance.now(), acc = 0;
  setInterval(() => {
    const now = performance.now(); acc += now - last; last = now;
    let n = 0;
    while (acc >= 1000 / TICK && n < 4) { acc -= 1000 / TICK; n++; try { game.tick(); } catch (e) { console.error(e); } }
    if (n === 4) acc = 0;
  }, 1000 / TICK / 2);
  setInterval(() => game.saveAll(), 10000);
  addEventListener('pagehide', () => game.saveAll());
  return {
    readyState: 1,
    send(raw) {
      const m = JSON.parse(raw);
      if (!sock.player) { if (m.t === 'join') game.join(sock, m); return; }
      game.handle(sock.player, m);
    },
    close() {},
  };
}
