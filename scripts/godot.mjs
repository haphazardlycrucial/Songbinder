/**
 * Godot — run the Twisted Tempo project (C:/Users/hapha/Documents/twisted-temp)
 * with the copy of Godot 4.8 in tools/godot. Set TWISTED_TEMPO_HOME to point at
 * a different project folder.
 *
 *   bun run godot                                play the walkable diorama (windowed, Forward+)
 *   bun run godot -- --headless --quit-after 5   logic smoke run without a window
 *   bun run godot -- --headless --walktest       scripted walk + jump check (prints WALK_TEST)
 *   bun run godot -- --shot=C:/tmp/vale.png      save one rendered frame and quit
 *   bun run godot -- "--shot=C:/tmp/a.png" --view=orbit   overview frame
 *   bun run godot -- "--shot=C:/tmp/a.png" --view=orbit "--orbit=az,radius,height,tx,ty,tz"
 *   bun run godot -- -e                           open the project in the Godot editor
 *
 * Engine options pass through as-is. Scene arguments (`--shot=...`, `--view=...`,
 * `--orbit=...`, `--walktest`, `--hud`) go after Godot's `--` separator (user arguments).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { godotProjectPath } from './project-path.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const godot = path.join(root, 'tools', 'godot', 'Godot_v4.8-stable_win64_console.exe');
const project = godotProjectPath();

if (!existsSync(godot)) {
  console.error(`Godot 4.8 is missing at ${godot}. Run \`bun run tools:check\` first.`);
  process.exit(1);
}
if (!existsSync(path.join(project, 'project.godot'))) {
  console.error(`No Godot project at ${project}. Set TWISTED_TEMPO_HOME to the Twisted Tempo folder.`);
  process.exit(1);
}

const isSceneArg = (a) => a.startsWith('--shot=') || a.startsWith('--view=') || a.startsWith('--orbit=') || a === '--walktest' || a === '--hud';
const raw = process.argv.slice(2).filter((a) => a !== '--');
const userArgs = raw.filter(isSceneArg);
const engineArgs = raw.filter((a) => !isSceneArg(a));
const args = ['--path', project, ...engineArgs];
if (userArgs.length > 0) args.push('--', ...userArgs);

const result = spawnSync(godot, args, { cwd: root, stdio: 'inherit' });
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
