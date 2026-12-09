// Builds the static GitHub Pages site into dist/: the client, the shared rules, and the
// browser-safe engine (solo realm). Run: npm run build:pages
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.join(root, 'dist');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), out, { recursive: true });
fs.cpSync(path.join(root, 'shared'), path.join(out, 'shared'), { recursive: true });
fs.mkdirSync(path.join(out, 'server'));
for (const f of ['game.js', 'loot.js', 'inventory.js']) fs.copyFileSync(path.join(root, 'server', f), path.join(out, 'server', f));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log('Built', out);
