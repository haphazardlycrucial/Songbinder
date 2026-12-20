/**
 * Tool check — confirm the local asset tools in tools/ start and do real work.
 *
 * Phase 0 setup. Every tool is a portable copy under tools/ (gitignored,
 * Windows x64), so nothing is installed system-wide and there are no accounts
 * or API keys:
 *   tools/blender/     Blender 4.5 LTS — headless Python, GLB export, plus the MPFB2 2.0.18
 *                      extension and the CC0 MakeHuman system assets in tools/blender/portable
 *   tools/ffmpeg/bin/  ffmpeg + ffprobe — encode, mix checks, loudness, format
 *   tools/fluidsynth/  FluidSynth 2.5 — renders SF2 soundfonts from MIDI
 *   tools/sfizz/       sfizz_render 1.2 — renders SFZ sample libraries from MIDI
 *   tools/venv/        Python 3.11 + numpy, scipy, Pillow, soundfile
 *   tools/godot/       Godot 4.8 (console build)
 *
 * Usage: bun run tools:check   (or: node scripts/toolcheck.mjs)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const toolsDir = path.join(root, 'tools');
const exe = (rel) => path.join(toolsDir, ...rel.split('/'));

const TOOLS = {
  blender: exe('blender/blender.exe'),
  ffmpeg: exe('ffmpeg/bin/ffmpeg.exe'),
  ffprobe: exe('ffmpeg/bin/ffprobe.exe'),
  fluidsynth: exe('fluidsynth/bin/fluidsynth.exe'),
  sfizz: exe('sfizz/sfizz_render.exe'),
  python: exe('venv/Scripts/python.exe'),
  godot: exe('godot/Godot_v4.8-stable_win64_console.exe'),
};

function run(file, args) {
  try {
    return execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    const lines = [err.stdout, err.stderr]
      .filter(Boolean)
      .join('\n')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    throw new Error(lines.slice(-2).join(' | ') || err.message);
  }
}

const firstLine = (text) => (text || '').split(/\r?\n/).find((l) => l.trim()) || '';

function probeDuration(ffprobe, wav) {
  const out = run(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', wav]);
  return Number(out.trim());
}

// Minimal type-0 MIDI: one C4 note for one second at the default 120 bpm.
function testMidi() {
  return Buffer.from([
    0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01, 0x01, 0xe0,
    0x4d, 0x54, 0x72, 0x6b, 0x00, 0x00, 0x00, 0x0c,
    0x00, 0x90, 0x3c, 0x64,
    0x87, 0x40, 0x80, 0x3c, 0x00,
    0x00, 0xff, 0x2f, 0x00,
  ]);
}

const checks = [
  {
    name: 'blender',
    file: TOOLS.blender,
    run() {
      const out = run(TOOLS.blender, [
        '--background',
        '--factory-startup',
        '--python-expr',
        "import bpy, sys; print('TOOLCHECK|' + bpy.app.version_string + '|' + sys.version.split()[0])",
      ]);
      const line = out.split(/\r?\n/).find((l) => l.startsWith('TOOLCHECK|'));
      if (!line) throw new Error('headless Python did not report back');
      const [, version, py] = line.trim().split('|');
      return `Blender ${version} (headless Python ${py})`;
    },
  },
  {
    name: 'mpfb2',
    file: TOOLS.blender,
    run() {
      // MPFB lives in the portable user prefs, so this run must NOT use --factory-startup.
      const out = run(TOOLS.blender, [
        '--background',
        '--python-expr',
        'from pathlib import Path; from bl_ext.user_default.mpfb.services.locationservice import LocationService; ' +
          "d = Path(LocationService.get_user_data()); " +
          "print('TOOLCHECK|' + str((d / 'skins' / 'young_caucasian_female').is_dir()) + '|' + str((d / 'clothes' / 'female_elegantsuit01').is_dir()))",
      ]);
      const line = out.split(/\r?\n/).find((l) => l.startsWith('TOOLCHECK|'));
      if (!line) throw new Error('MPFB2 did not load in the portable Blender');
      const [, skins, clothes] = line.trim().split('|');
      if (skins !== 'True' || clothes !== 'True') throw new Error('MPFB2 CC0 asset pack is incomplete');
      const manifest = readFileSync(exe('blender/portable/extensions/user_default/mpfb/blender_manifest.toml'), 'utf8');
      const version = (manifest.match(/^version\s*=\s*"([^"]+)"/m) || [])[1] || '?';
      return `MPFB2 ${version} loaded without --factory-startup, CC0 skin + clothes found`;
    },
  },
  {
    name: 'ffmpeg',
    file: TOOLS.ffmpeg,
    run(tmp) {
      const tone = path.join(tmp, 'tone.wav');
      run(TOOLS.ffmpeg, [
        '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.5:sample_rate=48000',
        '-ac', '1', '-c:a', 'pcm_s16le', '-y', tone,
      ]);
      const seconds = probeDuration(TOOLS.ffprobe, tone);
      if (Math.abs(seconds - 0.5) > 0.02) throw new Error(`test tone is ${seconds} s, expected 0.5 s`);
      return `${firstLine(run(TOOLS.ffmpeg, ['-version'])).split(' Copyright')[0]} (tone + ffprobe ok)`;
    },
  },
  {
    name: 'fluidsynth',
    file: TOOLS.fluidsynth,
    run() {
      const out = run(TOOLS.fluidsynth, ['--version']);
      return firstLine(out).trim();
    },
  },
  {
    name: 'sfizz',
    file: TOOLS.sfizz,
    run(tmp) {
      const wav = path.join(tmp, 'tone.wav');
      const sfz = path.join(tmp, 'mini.sfz');
      const mid = path.join(tmp, 'mini.mid');
      const out = path.join(tmp, 'render.wav');
      run(TOOLS.ffmpeg, [
        '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1:sample_rate=48000',
        '-ac', '1', '-c:a', 'pcm_s16le', '-y', wav,
      ]);
      writeFileSync(
        sfz,
        '<control>\ndefault_path=.\n<global>\nampeg_attack=0.005\nampeg_release=0.05\n' +
          '<region>\nsample=tone.wav\nlokey=0\nhikey=127\npitch_keycenter=60\n',
      );
      writeFileSync(mid, testMidi());
      run(TOOLS.sfizz, ['--sfz', sfz, '--wav', out, '--midi', mid, '--use-eot']);
      const seconds = probeDuration(TOOLS.ffprobe, out);
      if (seconds < 0.9) throw new Error(`rendered ${seconds} s, expected about 1 s`);
      return `sfizz_render: SFZ test render ${seconds.toFixed(2)} s ok`;
    },
  },
  {
    name: 'python',
    file: TOOLS.python,
    run() {
      const out = run(TOOLS.python, [
        '-c',
        'import numpy, scipy, PIL, soundfile; ' +
          "print('numpy', numpy.__version__, '| scipy', scipy.__version__, '| Pillow', PIL.__version__, '| soundfile', soundfile.__version__)",
      ]);
      return firstLine(out).trim();
    },
  },
  {
    name: 'godot',
    file: TOOLS.godot,
    run() {
      return `Godot ${firstLine(run(TOOLS.godot, ['--version'])).trim()}`;
    },
  },
];

const tmp = mkdtempSync(path.join(os.tmpdir(), 'songbinder-toolcheck-'));
let failed = 0;
console.log('Local tools in tools/ (no accounts, no API keys):');
try {
  for (const check of checks) {
    const label = check.name.padEnd(11);
    if (!existsSync(check.file)) {
      failed++;
      console.log(`  x ${label} missing: ${path.relative(root, check.file)}`);
      continue;
    }
    try {
      console.log(`  ok ${label} ${check.run(tmp)}`);
    } catch (err) {
      failed++;
      console.log(`  x ${label} ${err.message}`);
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

if (failed) {
  console.error(`\n${failed} tool check(s) failed.`);
  process.exit(1);
}
console.log('\nAll tools ready. Next: Phase 1 — the Godot 4.8 project and the asset pipeline.');
