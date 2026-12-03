/**
 * Terrain — height field plus the faceted grass ground mesh.
 * The height function is the authority for "where is the floor" everywhere:
 * the player, enemies, camera and props all ask Terrain.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { fbm, smoothstep, lerp, distToPolylineSq, clamp } from '../core/MathUtils.js';

const GRASS_A = new THREE.Color('#6d8c4a');
const GRASS_B = new THREE.Color('#557039');
const GRASS_DRY = new THREE.Color('#8d9557');
const DIRT = new THREE.Color('#8a7654');
const ROCK = new THREE.Color('#6f6a5f');
const CAVE_ROCK = new THREE.Color('#494439');

export class Terrain {
  constructor(data) {
    this.data = data;
    this.size = data.meshSize;
    this.segments = data.segments;
    this.seed = data.seed;

    // Cached path points so colour lookups stay cheap per face.
    this.pathPoints = data.path;
    this.cave = data.cave;
    this.spawn = data.spawn;
    this.spawnHeight = this.baseHeight(data.spawn.x, data.spawn.z);
    this.camp = data.camp;
    this.campHeight = this.baseHeight(data.camp.x, data.camp.z);
  }

  baseHeight(x, z) {
    const s = this.seed;
    let h = (fbm(x * 0.0085, z * 0.0085, s, 4, 0.5, 2.1) - 0.5) * 19;
    h += (fbm(x * 0.031, z * 0.031, s + 977, 3, 0.5, 2.0) - 0.5) * 2.6;
    return h;
  }

  heightAt(x, z) {
    let h = this.baseHeight(x, z);

    // Level the cave plateau so the chamber floor and its doorway are genuinely
    // flat — the whole shell has to sit on one shelf, not on a slope.
    const dc = Math.hypot(x - this.cave.x, z - this.cave.z);
    const flat = smoothstep(this.cave.radius + 24, this.cave.radius + 3, dc);
    h = lerp(h, this.cave.floorY, flat);

    // Soft clearing at the shrine, so the start reads as a place, not a slope.
    const ds = Math.hypot(x - this.spawn.x, z - this.spawn.z);
    const clearing = smoothstep(44, 12, ds);
    h = lerp(h, this.spawnHeight, clearing * 0.7);

    // The logging camp sits on a levelled shelf; timber stacks need flat ground.
    const dk = Math.hypot(x - this.camp.x, z - this.camp.z);
    const camp = smoothstep(this.camp.radius + 5.5, this.camp.radius - 2, dk);
    h = lerp(h, this.campHeight, camp * 0.9);

    return h;
  }

  normalAt(x, z, e = 0.7) {
    const hL = this.heightAt(x - e, z);
    const hR = this.heightAt(x + e, z);
    const hD = this.heightAt(x, z - e);
    const hU = this.heightAt(x, z + e);
    return new THREE.Vector3(hL - hR, 2 * e, hD - hU).normalize();
  }

  insideCave(x, z, margin = 0) {
    return Math.hypot(x - this.cave.x, z - this.cave.z) < this.cave.radius + margin;
  }

  pathDistance(x, z) {
    return Math.sqrt(distToPolylineSq(x, z, this.pathPoints));
  }

  faceColor(x, z, slope, out) {
    const n = fbm(x * 0.019, z * 0.019, this.seed + 41, 3);
    out.copy(GRASS_A).lerp(GRASS_B, n);

    const dry = smoothstep(0.52, 0.82, fbm(x * 0.007 + 31, z * 0.007, this.seed + 88, 3));
    out.lerp(GRASS_DRY, dry * 0.5);

    if (slope > 0.16) out.lerp(ROCK, smoothstep(0.16, 0.46, slope) * 0.9);

    const pd = this.pathDistance(x, z);
    if (pd < 6) out.lerp(DIRT, smoothstep(6, 1.6, pd) * 0.8);

    // Trampled earth around the camp, so the clearing reads from a distance.
    const dk = Math.hypot(x - this.camp.x, z - this.camp.z);
    if (dk < this.camp.radius + 2.5) {
      out.lerp(DIRT, smoothstep(this.camp.radius + 2.5, this.camp.radius - 3, dk) * 0.5);
    }

    const dc = Math.hypot(x - this.cave.x, z - this.cave.z);
    if (dc < this.cave.radius + 8) {
      out.lerp(CAVE_ROCK, smoothstep(this.cave.radius + 8, this.cave.radius - 4, dc) * 0.95);
    }
    return out;
  }

  buildMesh() {
    const seg = this.segments;
    const size = this.size;
    const step = size / seg;
    const half = size / 2;
    const tris = seg * seg * 2;
    const positions = new Float32Array(tris * 9);
    const colors = new Float32Array(tris * 9);
    const normals = new Float32Array(tris * 9);

    // Pre-compute the corner heights once.
    const heights = new Float32Array((seg + 1) * (seg + 1));
    for (let j = 0; j <= seg; j++) {
      for (let i = 0; i <= seg; i++) {
        heights[j * (seg + 1) + i] = this.heightAt(-half + i * step, -half + j * step);
      }
    }
    const hAt = (i, j) => heights[j * (seg + 1) + i];

    const color = new THREE.Color();
    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    let p = 0;

    const writeTri = (x0, z0, x1, z1, x2, z2, y0, y1, y2) => {
      vA.set(x0, y0, z0);
      vB.set(x1, y1, z1);
      vC.set(x2, y2, z2);
      nrm.subVectors(vB, vA).cross(vC.clone().sub(vA)).normalize();
      const cx = (x0 + x1 + x2) / 3;
      const cz = (z0 + z1 + z2) / 3;
      this.faceColor(cx, cz, 1 - Math.abs(nrm.y), color);
      // Deterministic per-face brightness jitter — the classic low-poly facet look.
      const j = (Math.sin(cx * 12.9898 + cz * 78.233) * 43758.5453) % 1;
      color.multiplyScalar(1 + Math.abs(j) * 0.1 - 0.035);

      for (const [v, x, z, y] of [
        [0, x0, z0, y0],
        [1, x1, z1, y1],
        [2, x2, z2, y2],
      ]) {
        const o = p + v * 3;
        positions[o] = x;
        positions[o + 1] = y;
        positions[o + 2] = z;
        normals[o] = nrm.x;
        normals[o + 1] = nrm.y;
        normals[o + 2] = nrm.z;
        colors[o] = color.r;
        colors[o + 1] = color.g;
        colors[o + 2] = color.b;
      }
      p += 9;
    };

    for (let j = 0; j < seg; j++) {
      for (let i = 0; i < seg; i++) {
        const x0 = -half + i * step;
        const z0 = -half + j * step;
        const x1 = x0 + step;
        const z1 = z0 + step;
        const y00 = hAt(i, j);
        const y10 = hAt(i + 1, j);
        const y01 = hAt(i, j + 1);
        const y11 = hAt(i + 1, j + 1);

        writeTri(x0, z0, x0, z1, x1, z1, y00, y01, y11);
        writeTri(x0, z0, x1, z1, x1, z0, y00, y11, y10);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.name = 'terrain';
    return mesh;
  }
}
