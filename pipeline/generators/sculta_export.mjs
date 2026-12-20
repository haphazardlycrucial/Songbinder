/**
 * Sculta -> Godot GLB exporter.
 *
 * Evaluates the Sculta sources in art/models/ (strict mode: every part must be
 * a watertight solid), bakes them into flat-shaded, vertex-coloured triangles
 * in the same convention as blender_props.py (glTF Y up, metres, linear vertex
 * colours) and writes GLBs for the Godot project:
 *
 *   art/models/shrine_plinth.sculta -> shrine_plinth.glb  (slot: stone)
 *   art/models/lute.sculta          -> lute.glb           (slot: wood)
 *
 * Glow (emissive) parts from a source land in the "glow" slot. Origin and
 * orientation are exactly as authored in the .sculta file. The Godot import
 * step then maps the slots through MaterialLibrary.gd.
 *
 * Run through pipeline/build_assets.py, or alone:
 *   node pipeline/generators/sculta_export.mjs --out godot/assets/models
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSculta } from 'sculta-3d';
import { bakeGlb } from '../../scripts/models.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// source (in art/models) -> output GLB and the slot for its lit triangles
const EXPORTS = [
  { source: 'shrine_plinth', out: 'shrine_plinth', litSlot: 'stone' },
  { source: 'lute', out: 'lute', litSlot: 'wood' },
];

const round5 = (v) => Number(v.toFixed(5));

/** Re-pack baked Sculta pieces as one flat-shaded GLB with NORMAL accessors. */
function writeGodotGlb(file, name, pieces) {
  const chunks = [];
  const views = [];
  const accessors = [];
  const materials = [];
  const matIndex = new Map();
  const prims = [];
  let offset = 0;

  const addView = (buf) => {
    views.push({ buffer: 0, byteOffset: offset, byteLength: buf.byteLength, target: 34962 });
    chunks.push(buf);
    offset += buf.byteLength;
    return views.length - 1;
  };

  for (const piece of pieces) {
    const slot = piece.mode === 'glow' ? 'glow' : piece.litSlot;
    if (!matIndex.has(slot)) {
      matIndex.set(slot, materials.length);
      materials.push({
        name: slot,
        pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 },
      });
    }
    const pos = piece.positions;
    const col = piece.colors;
    const n = pos.length / 3;
    if (n === 0) continue;
    const P = new Float32Array(n * 3);
    const N = new Float32Array(n * 3);
    const C = new Float32Array(n * 4);
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let t = 0; t + 2 < n; t += 3) {
      const ax = pos[t * 3], ay = pos[t * 3 + 1], az = pos[t * 3 + 2];
      const bx = pos[(t + 1) * 3], by = pos[(t + 1) * 3 + 1], bz = pos[(t + 1) * 3 + 2];
      const cx = pos[(t + 2) * 3], cy = pos[(t + 2) * 3 + 1], cz = pos[(t + 2) * 3 + 2];
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      for (let k = 0; k < 3; k++) {
        const i = t + k;
        P[i * 3] = pos[i * 3]; P[i * 3 + 1] = pos[i * 3 + 1]; P[i * 3 + 2] = pos[i * 3 + 2];
        N[i * 3] = nx; N[i * 3 + 1] = ny; N[i * 3 + 2] = nz;
        // Colours are already baked per face (linear RGB 0..255) by bakeGlb.
        C[i * 4] = col[i * 3] / 255; C[i * 4 + 1] = col[i * 3 + 1] / 255; C[i * 4 + 2] = col[i * 3 + 2] / 255; C[i * 4 + 3] = 1;
        const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2];
        P[i * 3] = px; P[i * 3 + 1] = py; P[i * 3 + 2] = pz;
        if (px < minX) minX = px; if (px > maxX) maxX = px;
        if (py < minY) minY = py; if (py > maxY) maxY = py;
        if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
      }
    }
    const posView = addView(Buffer.from(P.buffer));
    const nrmView = addView(Buffer.from(N.buffer));
    const colView = addView(Buffer.from(C.buffer));
    const base = accessors.length;
    accessors.push({ bufferView: posView, componentType: 5126, count: n, type: 'VEC3', min: [minX, minY, minZ].map(round5), max: [maxX, maxY, maxZ].map(round5) });
    accessors.push({ bufferView: nrmView, componentType: 5126, count: n, type: 'VEC3' });
    accessors.push({ bufferView: colView, componentType: 5126, count: n, type: 'VEC4' });
    prims.push({ attributes: { POSITION: base, NORMAL: base + 1, COLOR_0: base + 2 }, material: matIndex.get(slot), mode: 4 });
  }

  const bin = Buffer.concat(chunks);
  const padded = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const doc = {
    asset: { version: '2.0', generator: 'songbinder pipeline (sculta_export.mjs)' },
    scene: 0,
    scenes: [{ name, nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: prims }],
    materials,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: padded.length }],
  };
  let json = Buffer.from(JSON.stringify(doc), 'utf8');
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + json.length + 8 + padded.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(padded.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  writeFileSync(file, Buffer.concat([head, jh, json, bh, padded]));
}

async function main() {
  const argv = process.argv.slice(2);
  let out = path.join(ROOT, 'godot', 'assets', 'models');
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && i + 1 < argv.length) out = argv[++i];
  }
  out = path.resolve(out);
  mkdirSync(out, { recursive: true });

  const engine = await loadSculta();
  for (const job of EXPORTS) {
    const sourcePath = path.join(ROOT, 'art', 'models', `${job.source}.sculta`);
    const session = engine.createSession();
    try {
      // Import the source as text through Node's fs to keep this file portable.
      const { readFileSync } = await import('node:fs');
      const source = readFileSync(sourcePath, 'utf8');
      const obs = session.eval(source, { strict: true, unit: 'm' });
      for (const warning of obs.warnings ?? []) console.log(`  warn ${job.source}: ${warning}`);
      for (const [part, inv] of Object.entries(obs.parts ?? {})) {
        if (!inv.watertight) throw new Error(`${job.source}/${part} is not watertight`);
      }
      const baked = bakeGlb(session.exportSceneBytes('glb'));
      const pieces = baked.pieces.map((pc) => ({ ...pc, litSlot: job.litSlot }));
      const file = path.join(out, `${job.out}.glb`);
      writeGodotGlb(file, job.out, pieces);
      const slots = [...new Set(pieces.map((pc) => (pc.mode === 'glow' ? 'glow' : job.litSlot)))];
      console.log(`[sculta] ${job.out}: ${baked.triangles} tris, ${baked.parts.length} parts -> ${job.out}.glb  slots: ${slots.join(', ')}`);
    } finally {
      session.free();
    }
  }
}

main().catch((err) => {
  console.error(`x sculta export failed: ${err?.message ?? err}`);
  process.exit(1);
});
