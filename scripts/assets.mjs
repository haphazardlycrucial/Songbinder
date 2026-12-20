/**
 * Assets — rebuild the generated Godot assets and import them into the
 * Twisted Tempo project (C:/Users/hapha/Documents/twisted-temp, override with
 * TWISTED_TEMPO_HOME).
 *
 *   1. tools/venv python pipeline/build_assets.py   terrain + Sculta export + headless Blender props + MPFB2 characters
 *                                                    -> <project>/assets/models
 *   2. Godot --headless --import                    GLBs, terrain.json, textures and sky -> Godot import cache
 *
 * Usage:
 *   bun run assets                       rebuild everything + import
 *   bun run assets -- --skip-props --skip-characters   terrain + Sculta only (fast)
 *   bun run assets -- --skip-characters  skip the MPFB2 character step
 *   bun run assets -- --no-import        skip the Godot import step
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { godotProjectPath } from './project-path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const python = path.join(root, 'tools', 'venv', 'Scripts', 'python.exe');
const godot = path.join(root, 'tools', 'godot', 'Godot_v4.8-stable_win64_console.exe');
const project = godotProjectPath();

const raw = process.argv.slice(2).filter((a) => a !== '--');
const noImport = raw.includes('--no-import');
const passthrough = raw.filter((a) => a !== '--no-import');

for (const [label, file] of [
  ['Python venv', python],
  ['Godot 4.8', godot],
  ['Twisted Tempo project.godot', path.join(project, 'project.godot')],
]) {
  if (!existsSync(file)) {
    console.error(`${label} is missing at ${file}.` + (label.startsWith('Twisted') ? ' Set TWISTED_TEMPO_HOME to the Twisted Tempo folder.' : ' Run `bun run tools:check` first.'));
    process.exit(1);
  }
}

execFileSync(python, [path.join(root, 'pipeline', 'build_assets.py'), ...passthrough], {
  cwd: root,
  stdio: 'inherit',
});

if (noImport) {
  console.log('> godot import skipped (--no-import)');
  process.exit(0);
}

console.log('> godot import');
execFileSync(godot, ['--headless', '--path', project, '--import'], { cwd: root, stdio: 'inherit' });
console.log('assets rebuilt and imported');
