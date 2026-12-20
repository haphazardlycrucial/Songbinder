/**
 * Models — bake the Sculta sources in art/models/ into the game's own geometry.
 *
 * Sculta (sculta-3d, a dev-only dependency) is a headless solid modeler.
 * Each art/models/<name>.sculta script is evaluated in strict mode — every
 * part must be a watertight manifold solid — exported to an in-memory GLB,
 * and turned into flat-shaded, vertex-coloured triangles written to
 * src/models/<name>.js. src/render/ModelKit.js turns that into three.js
 * geometry, meshes or a rig at runtime, so the game still ships no model
 * files: only three.js, and plain JS modules that hold the baked triangles.
 *
 * What the bake understands (all authored in the .sculta file):
 *   - plain parts           → one static mesh (props, buildings, the lute)
 *   - group("a/b", pivot=)  → joints: a three.js Group at each pivot, parent
 *                             first, named by the last path segment. Model the
 *                             limb in place and set the pivot at the shoulder,
 *                             hip, hinge or door post; rotate it in code.
 *   - mat(..., emissive=)   → glow pieces: baked with their emissive colour in
 *                             an unlit material (eyes, windows, runes, embers).
 *
 * Usage:
 *   bun run models              rebuild every model in src/models/
 *   bun run models -- lute      rebuild only the named model(s)
 *   bun run models -- --preview also write Sculta studio renders to
 *                               .logs/model-previews/ (not shipped)
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadSculta } from 'sculta-3d';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = path.join(root, 'art', 'models');
const outDir = path.join(root, 'src', 'models');
const previewDir = path.join(root, '.logs', 'model-previews');

/** Per-face brightness jitter for lit faces, as GeoUtils.paint uses on scenery. */
const JITTER = 0.07;

// ---- GLB reading ------------------------------------------------------------
// Sculta exports glTF 2.0 binary: JSON chunk + BIN chunk. We need positions,
// triangle indices, node transforms, baseColorFactor and emissiveFactor;
// normals are recomputed flat on the triangle itself, as the rest of the game
// is shaded.

const GLB_MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const COMPONENT_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMPONENT = {
  5120: { size: 1, read: 'getInt8' },
  5121: { size: 1, read: 'getUint8' },
  5122: { size: 2, read: 'getInt16' },
  5123: { size: 2, read: 'getUint16' },
  5125: { size: 4, read: 'getUint32' },
  5126: { size: 4, read: 'getFloat32' },
};

export function parseGlb(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== GLB_MAGIC) throw new Error('not a GLB file');
  if (view.getUint32(4, true) !== 2) throw new Error('unsupported GLB version');
  let json = null;
  let bin = null;
  for (let off = 12; off + 8 <= bytes.byteLength; ) {
    const len = view.getUint32(off, true);
    const type = view.getUint32(off + 4, true);
    const start = off + 8;
    if (type === CHUNK_JSON) json = JSON.parse(new TextDecoder().decode(bytes.subarray(start, start + len)));
    else if (type === CHUNK_BIN) bin = bytes.subarray(start, start + len);
    off = start + len;
  }
  if (!json || !bin) throw new Error('GLB is missing its JSON or BIN chunk');
  return { json, bin };
}

function readAccessor(json, bin, index) {
  const acc = json.accessors[index];
  const bv = json.bufferViews[acc.bufferView];
  const n = COMPONENT_COUNT[acc.type];
  const comp = COMPONENT[acc.componentType];
  const stride = bv.byteStride ?? n * comp.size;
  const base = bin.byteOffset + (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const view = new DataView(bin.buffer, base, acc.count * stride);
  const out = new Float64Array(acc.count * n);
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < n; c++) out[i * n + c] = view[comp.read](i * stride + c * comp.size, true);
  }
  return { values: out, count: acc.count, size: n };
}

// Column-major 4x4 matrices, as glTF stores them.
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiply(a, b) {
  const out = new Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function invert(a) {
  const out = new Array(16);
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) throw new Error('singular node matrix');
  det = 1 / det;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

function nodeMatrix(node) {
  if (node.matrix) return node.matrix;
  if (!node.translation && !node.rotation && !node.scale) return IDENTITY;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [x, y, z, w] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * sx, (2 * (x * y + z * w)) * sx, (2 * (x * z - y * w)) * sx, 0,
    (2 * (x * y - z * w)) * sy, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z + x * w)) * sy, 0,
    (2 * (x * z + y * w)) * sz, (2 * (y * z - x * w)) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function transformPoint(m, x, y, z, out) {
  out[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
  out[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
  out[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
}

/** Stable per-face brightness factor in [1 - JITTER, 1 + JITTER]. */
function jitterFor(part, tri) {
  const h = Math.sin((part + 1) * 12.9898 + (tri + 1) * 78.233) * 43758.5453;
  return 1 + (h - Math.floor(h) - 0.5) * 2 * JITTER;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round4 = (v) => Number(v.toFixed(4));

/** Lit or glow, and the linear RGB to bake. */
function materialLook(material) {
  const pbr = material?.pbrMetallicRoughness ?? {};
  const em = material?.emissiveFactor;
  const strength = material?.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
  if (em && strength > 0 && (em[0] > 0 || em[1] > 0 || em[2] > 0)) {
    return { mode: 'glow', color: [clamp01(em[0] * strength), clamp01(em[1] * strength), clamp01(em[2] * strength)] };
  }
  return { mode: 'lit', color: pbr.baseColorFactor ?? [0.8, 0.8, 0.8, 1] };
}

/**
 * Turn a Sculta scene GLB into the game's baked model record:
 *   joints  — [{ name, parent, path, position }] parent first, positions local
 *   pieces  — [{ name, joint, mode, tris, positions, colors }] one per joint
 *             and material mode (lit / glow); positions are relative to the
 *             joint, or to the model origin for root pieces (joint: null).
 */
export function bakeGlb(glbBytes) {
  const { json, bin } = parseGlb(glbBytes);
  const joints = [];
  const jointNames = new Set();
  const buckets = new Map();
  const parts = [];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const lp = [0, 0, 0];
  const wp = [0, 0, 0];
  const q = [0, 0, 0];
  const r = [0, 0, 0];
  const qw = [0, 0, 0];
  const rw = [0, 0, 0];
  let partIndex = 0;

  const bucketFor = (joint, mode) => {
    const key = `${joint ? joint.name : ''}|${mode}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { joint, mode, positions: [], colors: [], tris: 0 };
      buckets.set(key, bucket);
    }
    return bucket;
  };

  const visit = (nodeIndex, parentWorld, parentJoint) => {
    const node = json.nodes[nodeIndex];
    const world = multiply(parentWorld, nodeMatrix(node));
    let joint = parentJoint;

    // A node with children is a group: a joint at its own origin (pivot).
    if (node.children?.length) {
      const name = node.name ?? `joint${joints.length}`;
      if (jointNames.has(name)) {
        throw new Error(`duplicate joint name "${name}" — give every group a unique last path segment`);
      }
      jointNames.add(name);
      const t = node.matrix ? [node.matrix[12], node.matrix[13], node.matrix[14]] : node.translation ?? [0, 0, 0];
      const record = {
        name,
        parent: parentJoint ? parentJoint.name : null,
        path: parentJoint ? `${parentJoint.path}/${name}` : name,
        position: t.map(round4),
        world,
      };
      joints.push(record);
      joint = record;
    }

    if (node.mesh != null) {
      const local = joint ? multiply(invert(joint.world), world) : world;
      const source = node.name ?? `part${partIndex}`;
      if (!parts.includes(source)) parts.push(source);
      for (const prim of json.meshes[node.mesh].primitives) {
        if ((prim.mode ?? 4) !== 4) throw new Error(`${source}: only triangle primitives are supported`);
        const pos = readAccessor(json, bin, prim.attributes.POSITION);
        const idx = prim.indices != null ? readAccessor(json, bin, prim.indices).values : null;
        const look = materialLook(prim.material != null ? json.materials[prim.material] : null);
        const bucket = bucketFor(joint, look.mode);
        const vertexCount = idx ? idx.length : pos.count;
        for (let i = 0; i + 2 < vertexCount; i += 3) {
          const a = idx ? idx[i] : i;
          const b = idx ? idx[i + 1] : i + 1;
          const c = idx ? idx[i + 2] : i + 2;
          transformPoint(local, pos.values[a * 3], pos.values[a * 3 + 1], pos.values[a * 3 + 2], lp);
          transformPoint(local, pos.values[b * 3], pos.values[b * 3 + 1], pos.values[b * 3 + 2], q);
          transformPoint(local, pos.values[c * 3], pos.values[c * 3 + 1], pos.values[c * 3 + 2], r);
          // World corners, for bounds and the degenerate test.
          transformPoint(world, pos.values[a * 3], pos.values[a * 3 + 1], pos.values[a * 3 + 2], wp);
          transformPoint(world, pos.values[b * 3], pos.values[b * 3 + 1], pos.values[b * 3 + 2], qw);
          transformPoint(world, pos.values[c * 3], pos.values[c * 3 + 1], pos.values[c * 3 + 2], rw);
          const ux = qw[0] - wp[0], uy = qw[1] - wp[1], uz = qw[2] - wp[2];
          const vx = rw[0] - wp[0], vy = rw[1] - wp[1], vz = rw[2] - wp[2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          if (nx * nx + ny * ny + nz * nz < 1e-14) continue;
          const j = look.mode === 'glow' ? 1 : jitterFor(partIndex, bucket.tris);
          for (const [l, w] of [[lp, wp], [q, qw], [r, rw]]) {
            bucket.positions.push(l[0], l[1], l[2]);
            for (let k = 0; k < 3; k++) {
              bucket.colors.push(Math.min(255, Math.round(clamp01(look.color[k]) * j * 255)));
              if (w[k] < min[k]) min[k] = w[k];
              if (w[k] > max[k]) max[k] = w[k];
            }
          }
          bucket.tris++;
        }
      }
      partIndex++;
    }

    for (const child of node.children ?? []) visit(child, world, joint);
  };

  const scene = json.scenes[json.scene ?? 0];
  for (const nodeIndex of scene.nodes ?? []) visit(nodeIndex, IDENTITY, null);

  // Pieces in a stable order: root first, then joints parent-first, lit before glow.
  const order = [null, ...joints];
  const pieces = [];
  for (const joint of order) {
    for (const mode of ['lit', 'glow']) {
      const bucket = buckets.get(`${joint ? joint.name : ''}|${mode}`);
      if (!bucket || !bucket.tris) continue;
      pieces.push({
        name: joint ? joint.path : 'root',
        joint: joint ? joint.name : null,
        mode,
        tris: bucket.tris,
        positions: Float32Array.from(bucket.positions),
        colors: Uint8Array.from(bucket.colors),
      });
    }
  }
  if (!pieces.length) throw new Error('the scene has no triangles');

  return {
    joints: joints.map(({ name, parent, path: p, position }) => ({ name, parent, path: p, position })),
    pieces,
    triangles: pieces.reduce((n, piece) => n + piece.tris, 0),
    parts,
    bounds: { min, max },
  };
}

// ---- Output -----------------------------------------------------------------

function toBase64(typed) {
  return Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64');
}

export function modelModule(name, baked) {
  const { min, max } = baked.bounds;
  const jointList = baked.joints.map((j) => (j.parent ? `${j.name} <- ${j.parent}` : j.name)).join(', ');
  const pieceList = baked.pieces.map((pc) => `${pc.name}${pc.mode === 'glow' ? ' (glow)' : ''} ${pc.tris}`).join(', ');
  const lines = [];
  lines.push(`// GENERATED by scripts/models.mjs from art/models/${name}.sculta — do not edit by hand.`);
  lines.push('// Rebuild with: bun run models');
  lines.push('//');
  lines.push(`// ${baked.parts.length} Sculta parts baked to flat-shaded triangles: ${baked.parts.join(', ')}.`);
  if (baked.joints.length) lines.push(`// joints: ${jointList}.`);
  lines.push(`// pieces: ${pieceList}.`);
  lines.push('// positions: base64 Float32 (metres, Y up, 9 per triangle), relative to the piece joint.');
  lines.push('// colors: base64 Uint8 (linear RGB, 3 per vertex, flat per face; emissive for glow).');
  lines.push('// See src/render/ModelKit.js: modelMesh(), modelRig(), pieceGeometry().');
  lines.push('export default {');
  lines.push(`  name: ${JSON.stringify(name)},`);
  lines.push(`  source: 'art/models/${name}.sculta',`);
  lines.push(`  triangles: ${baked.triangles},`);
  lines.push(`  parts: ${JSON.stringify(baked.parts)},`);
  lines.push('  bounds: {');
  lines.push(`    min: [${min.map(round4).join(', ')}],`);
  lines.push(`    max: [${max.map(round4).join(', ')}],`);
  lines.push('  },');
  lines.push('  joints: [');
  for (const j of baked.joints) {
    lines.push(`    { name: ${JSON.stringify(j.name)}, parent: ${j.parent ? JSON.stringify(j.parent) : 'null'}, path: ${JSON.stringify(j.path)}, position: [${j.position.join(', ')}] },`);
  }
  lines.push('  ],');
  lines.push('  pieces: [');
  for (const pc of baked.pieces) {
    lines.push('    {');
    lines.push(`      name: ${JSON.stringify(pc.name)},`);
    lines.push(`      joint: ${pc.joint ? JSON.stringify(pc.joint) : 'null'},`);
    lines.push(`      mode: ${JSON.stringify(pc.mode)},`);
    lines.push(`      tris: ${pc.tris},`);
    lines.push(`      positions: '${toBase64(pc.positions)}',`);
    lines.push(`      colors: '${toBase64(pc.colors)}',`);
    lines.push('    },');
  }
  lines.push('  ],');
  lines.push('};');
  return lines.join('\n') + '\n';
}

// ---- Main -------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);
  const preview = args.includes('--preview');
  const only = args.filter((a) => !a.startsWith('--'));

  const files = readdirSync(sourceDir)
    .filter((f) => f.endsWith('.sculta'))
    .sort()
    .filter((f) => !only.length || only.includes(path.basename(f, '.sculta')));
  if (!files.length) {
    console.error(only.length ? `no matching .sculta source for: ${only.join(', ')}` : `no .sculta sources in ${sourceDir}`);
    process.exit(1);
  }
  if (preview) mkdirSync(previewDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });

  const engine = await loadSculta();
  let failed = 0;

  for (const file of files) {
    const name = path.basename(file, '.sculta');
    const source = readFileSync(path.join(sourceDir, file), 'utf8');
    const session = engine.createSession();
    try {
      const obs = session.eval(source, { strict: true, unit: 'm' });
      for (const warning of obs.warnings ?? []) console.log(`  warn ${name}: ${warning}`);
      for (const [part, inv] of Object.entries(obs.parts ?? {})) {
        if (!inv.watertight) console.log(`  warn ${name}/${part}: not watertight`);
      }
      const baked = bakeGlb(session.exportSceneBytes('glb'));
      const text = modelModule(name, baked);
      const outPath = path.join(outDir, `${name}.js`);
      writeFileSync(outPath, text);

      if (preview) writeFileSync(path.join(previewDir, `${name}.png`), session.exportScenePngBytes(640, 'quad'));

      const size = baked.bounds.max.map((v, i) => (v - baked.bounds.min[i]).toFixed(2));
      console.log(
        `✓ ${name.padEnd(14)} ${String(baked.parts.length).padStart(2)} parts  ${String(baked.triangles).padStart(5)} tris  ` +
          `${String(baked.pieces.length).padStart(2)} mesh${baked.pieces.length === 1 ? ' ' : 'es'}  ` +
          `${(text.length / 1024).toFixed(1).padStart(5)} KB  ${size.join(' × ')} m  → ${path.relative(root, outPath).replace(/\\/g, '/')}`
      );
      if (baked.joints.length) {
        console.log(`    joints (${baked.joints.length}): ${baked.joints.map((j) => (j.parent ? `${j.parent}/${j.name}` : j.name)).join(', ')}`);
      }
    } catch (err) {
      failed++;
      console.error(`✗ ${name}: ${err.message ?? err}`);
    } finally {
      session.free();
    }
  }
  if (failed) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
