/**
 * GeoUtils — procedural low-poly geometry helpers.
 *
 * Everything in this game is built from these: flat-shaded triangles with
 * baked vertex colours and a little per-face jitter. That jitter is what
 * gives hand-made low-poly scenery its faceted, sun-bleached look.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _color = new THREE.Color();
const _matrix = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();

/** Convert to non-indexed and drop attributes that would break merging. */
export function flatten(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.deleteAttribute('uv1');
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  return g;
}

/** Bake a flat per-face colour (with brightness jitter) into a geometry. */
export function paint(geo, color, rng, jitter = 0.09) {
  const g = geo;
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const base = color instanceof THREE.Color ? color.clone() : new THREE.Color(color);
  for (let i = 0; i < count; i += 3) {
    const j = 1 + (rng() - 0.5) * 2 * jitter;
    _color.copy(base).multiplyScalar(j);
    for (let k = 0; k < 3; k++) {
      const o = (i + k) * 3;
      colors[o] = _color.r;
      colors[o + 1] = _color.g;
      colors[o + 2] = _color.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/** Apply a transform to a geometry in place. */
export function place(geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _matrix.compose(_pos.set(x, y, z), _quat, _scale.set(sx, sy, sz));
  geo.applyMatrix4(_matrix);
  return geo;
}

/** Merge a list of painted geometries into a single draw call. */
export function merge(list) {
  if (!list.length) return null;
  const merged = mergeGeometries(list, false);
  if (!merged) throw new Error('GeoUtils.merge failed — mismatched attributes');
  merged.computeBoundingSphere();
  return merged;
}

/** Standard flat-shaded vertex-colour material for scenery. */
export function sceneryMaterial(extra = {}) {
  return new THREE.MeshLambertMaterial({ vertexColors: true, ...extra });
}

/**
 * Build a spherical cap / dome with an optional doorway cut.
 * Used for the cave shell: a mossy outside and a dark inside.
 */
export function domeGeometry({
  radius = 10,
  height = 6,
  rings = 8,
  segments = 26,
  doorAngle = 0,
  doorHalfWidth = 0.2,
  doorTop = 0,
  jitter = 0,
  rng = Math.random,
}) {
  const verts = [];
  const push = (a, b, c) => {
    verts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  // Deterministic per-vertex wobble: shared corners must agree or the shell
  // would crack open and leak sky into the cave.
  const hash = (a, b) => {
    const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const point = (phi, theta) => {
    const h1 = hash(phi * 91.7, theta * 57.3);
    const h2 = hash(theta * 41.1, phi * 73.9);
    const r = radius * Math.cos(phi) * (1 + (h1 - 0.5) * jitter * 0.25);
    return new THREE.Vector3(
      r * Math.cos(theta),
      height * Math.sin(phi) * (1 + (h2 - 0.5) * jitter),
      r * Math.sin(theta)
    );
  };

  const angDiff = (a, b) => {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  };

  const inDoorway = (theta, y) => {
    if (y > doorTop) return false;
    return angDiff(theta, doorAngle) < doorHalfWidth;
  };

  for (let i = 0; i < rings; i++) {
    const phi0 = (i / rings) * (Math.PI / 2) * 0.995;
    const phi1 = ((i + 1) / rings) * (Math.PI / 2) * 0.995;
    for (let j = 0; j < segments; j++) {
      const t0 = (j / segments) * Math.PI * 2;
      const t1 = ((j + 1) / segments) * Math.PI * 2;

      const a = point(phi0, t0);
      const b = point(phi0, t1);
      const c = point(phi1, t1);
      const d = point(phi1, t0);

      const cy = (a.y + b.y + c.y + d.y) / 4;
      const ct = Math.atan2(
        Math.sin(t0) + Math.sin(t1),
        Math.cos(t0) + Math.cos(t1)
      );
      if (inDoorway(ct, cy)) continue;

      push(a, b, c);
      push(a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

/** A chunky faceted boulder. */
export function boulderGeometry(radius, detail, rng, wobble = 0.35) {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position;
  const seen = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let offset = seen.get(key);
    if (!offset) {
      offset = [1 + (rng() - 0.5) * wobble, 1 + (rng() - 0.5) * wobble, 1 + (rng() - 0.5) * wobble];
      seen.set(key, offset);
    }
    pos.setXYZ(i, pos.getX(i) * offset[0], pos.getY(i) * offset[1], pos.getZ(i) * offset[2]);
  }
  geo.computeVertexNormals();
  return geo;
}
