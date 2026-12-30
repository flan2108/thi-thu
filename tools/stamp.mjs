// Puts a short hash of the page's files into every "?v=", so a browser never mixes an old file with a new one.
// Run before each push: node tools/stamp.mjs
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8');
export const files = ['index.html', 'css/style.css', ...fs.readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js')).sort().map((f) => `js/${f}`)];
export const version = () => createHash('sha256').update(files.map((f) => `${f}\n${read(f).replace(/\?v=\w+/g, '?v=')}`).join('\n')).digest('hex').slice(0, 10);
export const stamps = () => files.flatMap((f) => [...read(f).matchAll(/\?v=(\w+)/g)].map((m) => m[1]));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const v = version();
  for (const f of files) { const old = read(f), now = old.replace(/\?v=\w+/g, `?v=${v}`); if (now !== old) fs.writeFileSync(new URL(f, root), now); }
  console.log(`version ${v}`);
}
