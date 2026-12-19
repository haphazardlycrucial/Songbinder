/**
 * KingdomGeo.js — building blocks for the kingdom: a small per-bucket geometry
 * batch, roof helpers and curved ring / wall meshes. Everything is baked into
 * flat-coloured triangles so the whole city draws in a handful of meshes.
 */
import * as THREE from 'three';
import { flatten, merge, paint, place } from '../render/GeoUtils.js';

/** A ridge-along-X gable prism (slopes fall to ±Z), base at y = 0. */
export function gableGeometry(w, d, h) {
  const A = [-w / 2, 0, d / 2];
  const B = [w / 2, 0, d / 2];
  const C = [w / 2, h, 0];
  const D = [-w / 2, h, 0];
  const E = [-w / 2, 0, -d / 2];
  const F = [w / 2, 0, -d / 2];
  const tris = [
    A, B, C, A, C, D,
    F, E, D, F, D, C,
    D, E, A,
    B, F, C,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  geo.computeVertexNormals();
  return geo;
}

/** A triangular gable face in the XY plane at z = 0. */
export function gableFaceGeometry(w, h) {
  const tris = [
    -w / 2, 0, 0, w / 2, 0, 0, 0, h, 0,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * A flat annular sector in the XZ plane at height `y`. Angles use the
 * standard atan2(z, x) convention. Normals point up.
 */
export function ringTopGeometry(r0, r1, y, a0 = 0, a1 = Math.PI * 2, segments = 64) {
  const pos = [];
  const point = (r, a) => [Math.cos(a) * r, y, Math.sin(a) * r];
  const tri = (p, q, s) => pos.push(...p, ...q, ...s);
  for (let i = 0; i < segments; i++) {
    const t0 = a0 + ((a1 - a0) * i) / segments;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / segments;
    const i0 = point(r0, t0);
    const i1 = point(r0, t1);
    const o0 = point(r1, t0);
    const o1 = point(r1, t1);
    tri(i0, i1, o1);
    tri(i0, o1, o0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/** A vertical curved wall shell: outer face, inner face, top, bottom and ends. */
export function arcWallGeometry(r, thickness, y0, y1, a0, a1, segments = 24) {
  const pos = [];
  const ro = r + thickness / 2;
  const ri = r - thickness / 2;
  const p = (rad, a, yy) => [Math.cos(a) * rad, yy, Math.sin(a) * rad];
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < segments; i++) {
    const t0 = a0 + ((a1 - a0) * i) / segments;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / segments;
    // outer and inner faces
    quad(p(ro, t0, y0), p(ro, t0, y1), p(ro, t1, y1), p(ro, t1, y0));
    quad(p(ri, t1, y0), p(ri, t1, y1), p(ri, t0, y1), p(ri, t0, y0));
    // top and bottom
    quad(p(ri, t0, y1), p(ri, t1, y1), p(ro, t1, y1), p(ro, t0, y1));
    quad(p(ro, t0, y0), p(ro, t1, y0), p(ri, t1, y0), p(ri, t0, y0));
  }
  // end caps
  quad(p(ri, a0, y0), p(ri, a0, y1), p(ro, a0, y1), p(ro, a0, y0));
  quad(p(ro, a1, y0), p(ro, a1, y1), p(ri, a1, y1), p(ri, a1, y0));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/** World position from a building's local offset after a yaw. */
export function rotated(x, z, ry, lx, lz) {
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
}

/**
 * A bucket batch. `add` paints one geometry and drops it into a named bucket;
 * `addLocal` bakes a child batch (one building) into this one at a pose.
 */
export class Batch {
  constructor(rng) {
    this.rng = rng;
    this.buckets = new Map();
  }

  child() {
    return new Batch(this.rng);
  }

  push(bucket, geo) {
    let list = this.buckets.get(bucket);
    if (!list) {
      list = [];
      this.buckets.set(bucket, list);
    }
    list.push(geo);
  }

  add(bucket, geo, color, t = {}, jitter = 0.065) {
    const g = paint(flatten(geo), color, this.rng, jitter);
    place(g, t);
    this.push(bucket, g);
    return g;
  }

  raw(bucket, geo, t = {}) {
    place(geo, t);
    this.push(bucket, geo);
    return geo;
  }

  box(bucket, w, h, d, color, x, y, z, o = {}) {
    return this.add(bucket, new THREE.BoxGeometry(w, h, d), color, { x, y, z, ...o });
  }

  cyl(bucket, rt, rb, h, seg, color, x, y, z, o = {}) {
    return this.add(bucket, new THREE.CylinderGeometry(rt, rb, h, seg), color, { x, y, z, ...o });
  }

  cone(bucket, r, h, seg, color, x, y, z, o = {}) {
    return this.add(bucket, new THREE.ConeGeometry(r, h, seg), color, { x, y, z, ...o });
  }

  ico(bucket, r, color, x, y, z, o = {}, detail = 0) {
    return this.add(bucket, new THREE.IcosahedronGeometry(r, detail), color, { x, y, z, ...o });
  }

  sphere(bucket, r, color, x, y, z, o = {}, ws = 8, hs = 6) {
    return this.add(bucket, new THREE.SphereGeometry(r, ws, hs), color, { x, y, z, ...o });
  }

  gable(bucket, w, d, h, color, x, y, z, o = {}) {
    return this.add(bucket, gableGeometry(w, d, h), color, { x, y, z, ...o });
  }

  /** Merge a child batch and place it at (x, y, z) with yaw ry. */
  addLocal(other, { x = 0, y = 0, z = 0, ry = 0 } = {}) {
    for (const [bucket, list] of other.buckets) {
      if (!list.length) continue;
      const g = merge(list);
      place(g, { x, y, z, ry });
      this.push(bucket, g);
    }
  }

  /** Merge destination bucket, or every bucket, into meshes. */
  mergeBucket(bucket) {
    const list = this.buckets.get(bucket) ?? [];
    return list.length ? merge(list) : null;
  }
}

/** Small helper: a box between two points, used for rails, chains and beams. */
export function beamBetween(batch, bucket, p0, p1, thickness, color, jitter = 0.05) {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dz = p1.z - p0.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return null;
  const geo = new THREE.BoxGeometry(thickness, thickness, len);
  const g = paint(flatten(geo), color, batch.rng, jitter);
  const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2, z: (p0.z + p1.z) / 2 };
  const dir = new THREE.Vector3(dx, dy, dz).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(mid.x, mid.y, mid.z), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  batch.push(bucket, g);
  return g;
}

/** Colour helpers for a table of tones. */
export const COLORS = {
  stone: ['#9a9486', '#8f897c', '#a39d8f', '#898478'],
  stoneDark: ['#6d6a62', '#625f58', '#77736a'],
  palace: ['#d8d0bc', '#e0d8c6', '#cec5b1', '#e6dfcf'],
  slate: ['#46566d', '#3d4c62', '#50617a', '#39465a'],
  gold: ['#c9a44b', '#d7b55c', '#b28e3c'],
  wood: ['#6e5237', '#5d452f', '#7c5e40', '#69503a'],
  woodDark: ['#473423', '#3c2c1e', '#523d29'],
  poorWall: ['#7b6a55', '#706253', '#84735b', '#685b4f', '#8a7860'],
  poorRoof: ['#6b5a43', '#5e5040', '#77644a', '#655648', '#584b3d'],
  midWall: ['#c8b590', '#bda887', '#cdbc9a', '#b39e7f', '#c3b08f'],
  midRoof: ['#875b46', '#7b4f3d', '#6f594e', '#8f6748', '#5f5c5c'],
  awnings: ['#8e3f35', '#3f5d7a', '#56704d', '#b08a3d', '#7a3f5a'],
  grass: ['#6f8a4e', '#617c45', '#7b9357'],
  flower: ['#d45a5a', '#e2b34c', '#e7d9c1', '#c980b0', '#7e8fcf'],
  cloth: ['#6d2b36', '#7a1f2d', '#1f5a4c', '#2c3f76', '#5a3a78', '#4c3a2c'],
  skin: ['#d5a57c', '#c9956e', '#b9855f', '#e0b48d'],
};

export function pick(arr, rng) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

/** A sloped roof for the keep, ridge along Z. */
export function keepRoof(batch, bucket, w, d, eaveY, ridgeY, color, ridgeColor, overhang = 0.9) {
  const half = w / 2;
  const rise = ridgeY - eaveY;
  const len = Math.hypot(half + overhang, rise);
  const ang = Math.atan2(rise, half + overhang);
  for (const side of [-1, 1]) {
    const midX = side * (half + overhang) * 0.5;
    const midY = (ridgeY + eaveY) * 0.5 - 0.06;
    batch.box(bucket, len, 0.34, d + overhang * 2, color, midX, midY, 0, {
      rz: -side * ang,
    });
  }
  batch.box(bucket, 0.5, 0.34, d + overhang * 2 + 0.2, ridgeColor, 0, ridgeY + 0.1, 0);
  // End gables.
  for (const side of [-1, 1]) {
    batch.add(
      bucket,
      gableFaceGeometry(w + 0.2, rise),
      color,
      { x: 0, y: eaveY - 0.05, z: side * (d / 2 + 0.02), ry: side > 0 ? 0 : Math.PI },
      0.04
    );
  }
}

/** Decorative crenellations along a ring, in the standard angle system. */
export function battlements(batch, bucket, r, a0, a1, y, color, { step = 2.5, height = 0.85, width = 1.15, depth = 0.55, jitter = 0.05 } = {}) {
  const count = Math.max(1, Math.floor((Math.abs(a1 - a0) * r) / step));
  for (let i = 0; i < count; i++) {
    const a = a0 + ((a1 - a0) * (i + 0.5)) / count;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    batch.box(bucket, depth, height, width, color, x, y + height / 2, z, { ry: -a }, jitter);
  }
}
