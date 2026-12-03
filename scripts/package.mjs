/**
 * Build the game and zip `dist/` for itch.io.
 * Usage: npm run package   (or: bun scripts/package.mjs)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const zip = path.join(root, 'songbinder-itch.zip');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');

if (!existsSync(viteBin)) {
  console.error('Vite is not installed. Run your install step first (bun install / npm install).');
  process.exit(1);
}

console.log('› building…');
execFileSync(process.execPath, [viteBin, 'build'], { cwd: root, stdio: 'inherit' });

if (existsSync(zip)) rmSync(zip, { force: true });

console.log('› zipping dist/ …');
if (process.platform === 'win32') {
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Compress-Archive -Path '${dist.replace(/'/g, "''")}\\*' -DestinationPath '${zip.replace(/'/g, "''")}' -Force`,
    ],
    { stdio: 'inherit' }
  );
} else {
  execFileSync('zip', ['-r', '-q', zip, '.'], { cwd: dist, stdio: 'inherit' });
}

const size = (statSync(zip).size / 1024 / 1024).toFixed(1);
console.log(`\n✓ ${path.relative(root, zip)} (${size} MB)`);
console.log(`
Next steps for itch.io:
  1. Create a new project → set "Kind of project" to HTML.
  2. Upload ${path.basename(zip)} as the only file.
  3. Tick "This file will be played in the browser".
  4. Set the embed size (1280 × 720 works well) and save.

The zip's index.html sits at the root and every path is relative, so the
same folder also works on any static host, or unzipped and opened through a
local web server.
`);
