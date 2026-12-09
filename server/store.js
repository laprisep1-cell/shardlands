// Tiny JSON-file character store. Heroes are keyed by lowercase name and protected by a
// random token that the browser keeps in localStorage (we only store its SHA-256 hash).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export class Store {
  constructor(file) {
    this.file = file;
    this.data = {};
    try { this.data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { this.data = {}; }
    this.dirty = false;
  }
  static hashToken(t) { return crypto.createHash('sha256').update(String(t)).digest('hex'); }
  hash(t) { return Store.hashToken(t); }
  get(key) { return this.data[key] || null; }
  put(key, rec) { this.data[key] = rec; this.dirty = true; }
  save() {
    if (!this.dirty) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
    this.dirty = false;
  }
}
