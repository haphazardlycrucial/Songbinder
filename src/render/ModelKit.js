/**
 * ModelKit — runtime half of the Sculta pipeline (scripts/models.mjs).
 *
 * art/models/*.sculta → bun run models → src/models/*.js → ModelKit
 *
 * A generated module holds flat-shaded triangles with baked vertex colours
 * (linear RGB), split into pieces. Each piece belongs either to the model
 * root or to a named joint — a pivot authored in Sculta with group(...,
 * pivot=) — and is lit (Lambert) or glow (unlit emissive colour, for eyes,
 * windows, runes and embers). Because every piece is non-indexed with
 * position, normal and color, any model also merges straight into a painted
 * scenery bucket like any GeoUtils geometry.
 *
 *   modelMesh(model)   one static mesh (all pieces merged) for props
 *   modelRig(model)    { root, joints, meshes }: a Group per joint, one mesh
 *                      per piece, ready to pose and animate in code
 *   modelGeometry(model) / pieceGeometry(piece)   raw BufferGeometry
 */
import * as THREE from 'three';

const pieceGeometries = new WeakMap();
const modelGeometries = new WeakMap();
let litMaterial = null;
let glowMaterialCache = null;

function decode(b64, Type) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Type(bytes.buffer);
}

function finishGeometry(position, rgb) {
  const count = position.length / 3;
  if (rgb.length !== count * 3) {
    throw new Error(`ModelKit: ${rgb.length / 3} colours for ${count} vertices`);
  }
  const color = new Float32Array(count * 3);
  for (let i = 0; i < color.length; i++) color[i] = rgb[i] / 255;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Shared flat Lambert material for lit model pieces. */
export function modelMaterial() {
  if (!litMaterial) litMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  return litMaterial;
}

/** Shared unlit material for glow pieces (baked emissive colours). */
export function glowMaterial() {
  if (!glowMaterialCache) glowMaterialCache = new THREE.MeshBasicMaterial({ vertexColors: true });
  return glowMaterialCache;
}

/**
 * BufferGeometry for one baked piece, in its own frame (joint-local, or the
 * model origin for root pieces). Cached per piece: clone() it before moving
 * or merging it.
 */
export function pieceGeometry(piece) {
  let geo = pieceGeometries.get(piece);
  if (geo) return geo;
  geo = finishGeometry(decode(piece.positions, Float32Array), decode(piece.colors, Uint8Array));
  pieceGeometries.set(piece, geo);
  return geo;
}

/**
 * One static geometry for the whole model — every piece merged in model
 * space, whatever joints it has. Cached per model: clone() before moving it
 * (e.g. to merge it into a scenery bucket).
 */
export function modelGeometry(model) {
  const cached = modelGeometries.get(model);
  if (cached) return cached;
  let geo;
  if (model.pieces.length === 1) {
    geo = pieceGeometry(model.pieces[0]);
  } else {
    let total = 0;
    for (const piece of model.pieces) total += piece.tris * 3;
    const position = new Float32Array(total * 3);
    const rgb = new Uint8Array(total * 3);
    let v = 0;
    for (const piece of model.pieces) {
      const pg = pieceGeometry(piece);
      const pp = pg.attributes.position.array;
      const pc = pg.attributes.color.array;
      const n = pp.length / 3;
      position.set(pp, v * 3);
      for (let i = 0; i < n; i++) {
        rgb[(v + i) * 3] = Math.round(pc[i * 3] * 255);
        rgb[(v + i) * 3 + 1] = Math.round(pc[i * 3 + 1] * 255);
        rgb[(v + i) * 3 + 2] = Math.round(pc[i * 3 + 2] * 255);
      }
      v += n;
    }
    geo = finishGeometry(position, rgb);
  }
  modelGeometries.set(model, geo);
  return geo;
}

/** A ready shadow-casting mesh for a whole model, static (no joints used). */
export function modelMesh(model, { castShadow = true, receiveShadow = false } = {}) {
  const mesh = new THREE.Mesh(modelGeometry(model), modelMaterial());
  mesh.name = model.name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/**
 * Build a posable rig from a model's Sculta groups.
 * Returns { root, joints, meshes }:
 *   root    Group at the model origin (name = model.name)
 *   joints  { hip: Group, torso: Group, ... } — one per joint, parented,
 *           placed at its pivot; set rotation / position on these in code
 *   meshes  every piece mesh, lit pieces casting shadows and glow pieces not
 */
export function modelRig(model) {
  const root = new THREE.Group();
  root.name = model.name;
  const joints = {};
  for (const def of model.joints ?? []) {
    const parent = def.parent ? joints[def.parent] : root;
    if (!parent) throw new Error(`ModelKit: ${model.name} joint "${def.name}" comes before its parent "${def.parent}"`);
    const group = new THREE.Group();
    group.name = def.name;
    group.position.fromArray(def.position);
    group.userData.path = def.path;
    parent.add(group);
    joints[def.name] = group;
  }
  const meshes = [];
  for (const piece of model.pieces) {
    const parent = piece.joint ? joints[piece.joint] : root;
    if (!parent) throw new Error(`ModelKit: ${model.name} piece "${piece.name}" names unknown joint "${piece.joint}"`);
    const glow = piece.mode === 'glow';
    const mesh = new THREE.Mesh(pieceGeometry(piece), glow ? glowMaterial() : modelMaterial());
    mesh.name = piece.name;
    mesh.castShadow = !glow;
    mesh.receiveShadow = false;
    mesh.userData.joint = piece.joint ?? null;
    parent.add(mesh);
    meshes.push(mesh);
  }
  root.userData.joints = joints;
  return { root, joints, meshes };
}
