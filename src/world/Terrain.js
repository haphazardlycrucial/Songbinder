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
const SAND = new THREE.Color('#b3a177');
const LAKE_BED = new THREE.Color('#34504c');
const DEEP_BED = new THREE.Color('#283c3b');

export class Terrain {
  constructor(data) {
    this.data = data;
    this.size = data.meshSize;
    this.segments = data.segments;
    this.seed = data.seed;

    // Cached path points so colour lookups stay cheap per face.
    this.pathPoints = data.path;
    this.roadPoints = data.kingdom?.road ?? [];
    // The kingdom is levelled to one broad shelf before the rings, terraces
    // and castle are laid over it. Its floor height is fixed, so geometry and
    // terrain always agree.
    this.kingdom = data.kingdom
      ? {
          ...data.kingdom,
          height: data.kingdom.baseY,
          soilColor: new THREE.Color(data.kingdom.soil ?? '#7b6a54'),
        }
      : null;
    this.cave = data.cave;
    this.spawn = data.spawn;
    this.spawnHeight = this.baseHeight(data.spawn.x, data.spawn.z);
    this.camp = data.camp;
    this.campHeight = this.baseHeight(data.camp.x, data.camp.z);
    // Every wild camp gets a levelled shelf and its own trampled ground.
    this.tribes = (data.tribes ?? [data.tribe]).map((t) => ({
      ...t,
      height: this.baseHeight(t.x, t.z),
      soil: new THREE.Color(t.soil ?? '#6d5c42'),
    }));
    // A farmstead needs level ground to build and plough on. The shelf rises
    // out of the wider slope over a few metres, so the clearing still reads as
    // part of the vale rather than a plate dropped on it.
    this.farms = (data.farms ?? []).map((f) => ({
      ...f,
      height: this.baseHeight(f.x, f.z),
    }));
    // Human villages sit on a true plateau: the whole walled core is flat,
    // then the ground eases back into the vale over the cleared ring.
    this.villages = (data.villages ?? []).map((v) => ({
      ...v,
      height: this.baseHeight(v.x, v.z),
      core: v.core ?? 22,
      clear: v.clear ?? 30,
      soilColor: new THREE.Color(v.soil ?? '#6d5c44'),
    }));
    // Resource sites get the same kind of levelled shelf as a farm.
    this.resourceSites = (data.resourceSites ?? []).map((s) => ({
      ...s,
      height: this.baseHeight(s.x, s.z),
      clear: s.clear ?? CONFIG.resourceSite.kinds[s.kind]?.clear ?? 16,
      soilColor: new THREE.Color(s.soil ?? '#6d5c42'),
    }));
    // Lakes sit below the old ground: bank above, bed below the water line.
    this.lakes = (data.lakes ?? []).map((l) => {
      const height = this.baseHeight(l.x, l.z);
      return {
        ...l,
        height,
        depth: l.depth ?? CONFIG.lakes.defaultDepth,
        waterY: height - CONFIG.lakes.drop,
      };
    });

    // Seasonal ground shader: uSnow is snow cover (0..1), uGroundTint grades
    // the grass (spring fresh, summer warm, fall golden, winter cold).
    this.groundUniforms = {
      uSnow: { value: 0 },
      uGroundTint: { value: new THREE.Color(1, 1, 1) },
    };
    this.mesh = null;
    this.material = null;
  }

  /** Set snow cover and ground colour grade from the blended season state. */
  applySeason(snowCover, tint) {
    this.groundUniforms.uSnow.value = clamp(snowCover, 0, 1);
    if (tint) this.groundUniforms.uGroundTint.value.copy(tint);
  }

  baseHeight(x, z) {
    const s = this.seed;
    let h = (fbm(x * 0.0085, z * 0.0085, s, 4, 0.5, 2.1) - 0.5) * 19;
    h += (fbm(x * 0.031, z * 0.031, s + 977, 3, 0.5, 2.0) - 0.5) * 2.6;
    return h;
  }

  heightAt(x, z) {
    let h = this.baseHeight(x, z);

    // The kingdom shelf: flat under the whole city and easing back into the
    // vale outside the walls. It runs before the cave shelf, so the cave floor
    // keeps its own height if the outer blend ever reaches it.
    if (this.kingdom) {
      const k = this.kingdom;
      const dk = Math.hypot(x - k.x, z - k.z);
      const shelf = smoothstep(k.blendRadius, k.flatRadius, dk);
      h = lerp(h, k.height, shelf);
    }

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

    // Each wild camp is a shallow bowl on its own shelf, so huts and stakes
    // sit true and the people can roam it without climbing.
    for (const t of this.tribes) {
      const dt = Math.hypot(x - t.x, z - t.z);
      const shelf = smoothstep(t.radius + 6.5, t.radius - 2.5, dt);
      h = lerp(h, t.height, shelf * 0.92);
    }

    // Each farm sits on a wide, shallow shelf of its own.
    for (const farm of this.farms) {
      const clear = farm.clear ?? CONFIG.farm.clear;
      const df = Math.hypot(x - farm.x, z - farm.z);
      const shelf = smoothstep(clear + 7, clear * 0.62, df);
      h = lerp(h, farm.height, shelf * 0.96);
    }

    // Each human village levels its full core before any lake is cut in.
    for (const village of this.villages) {
      const dv = Math.hypot(x - village.x, z - village.z);
      const shelf = smoothstep(village.clear + 7, village.core, dv);
      h = lerp(h, village.height, shelf * 0.97);
    }

    // Resource sites level their own yard before any lake is cut in.
    for (const site of this.resourceSites) {
      const clear = site.clear;
      const ds = Math.hypot(x - site.x, z - site.z);
      const shelf = smoothstep(clear + 7, clear * 0.62, ds);
      h = lerp(h, site.height, shelf * 0.96);
    }

    // Lakes: a dry bank shelf outside, a shallow basin under the water.
    for (const lake of this.lakes) {
      const d = Math.hypot(x - lake.x, z - lake.z);
      const shelf = smoothstep(lake.r + CONFIG.lakes.shelfWidth, lake.r, d);
      h = lerp(h, lake.waterY + CONFIG.lakes.bank, shelf * 0.94);
      if (d < lake.r) {
        const t = d / lake.r;
        const basin = smoothstep(1, 0.35, t);
        h = lake.waterY - lake.depth * basin;
      }
    }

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

  roadDistance(x, z) {
    if (!this.roadPoints.length) return Infinity;
    return Math.sqrt(distToPolylineSq(x, z, this.roadPoints));
  }

  faceColor(x, z, slope, out) {
    const n = fbm(x * 0.019, z * 0.019, this.seed + 41, 3);
    out.copy(GRASS_A).lerp(GRASS_B, n);

    const dry = smoothstep(0.52, 0.82, fbm(x * 0.007 + 31, z * 0.007, this.seed + 88, 3));
    out.lerp(GRASS_DRY, dry * 0.5);

    if (slope > 0.16) out.lerp(ROCK, smoothstep(0.16, 0.46, slope) * 0.9);

    const pd = this.pathDistance(x, z);
    if (pd < 6) out.lerp(DIRT, smoothstep(6, 1.6, pd) * 0.8);

    // The road up to the kingdom's south gate.
    const rd = this.roadDistance(x, z);
    if (rd < 5) out.lerp(DIRT, smoothstep(5, 1.4, rd) * 0.82);

    // Troddens apron round the outer wall.
    if (this.kingdom) {
      const dk = Math.hypot(x - this.kingdom.x, z - this.kingdom.z);
      const k = this.kingdom;
      if (dk < k.radius + 9) {
        out.lerp(k.soilColor, smoothstep(k.radius + 9, k.radius, dk) * 0.55);
      }
    }

    // Trampled earth around the camp, so the clearing reads from a distance.
    const dk = Math.hypot(x - this.camp.x, z - this.camp.z);
    if (dk < this.camp.radius + 2.5) {
      out.lerp(DIRT, smoothstep(this.camp.radius + 2.5, this.camp.radius - 3, dk) * 0.5);
    }

    // Trampled camp ground, tinted to each tribe: scorched earth at Ashfang,
    // wet flats at Tidecall, pale stone at Bonecairn.
    for (const t of this.tribes) {
      const d = Math.hypot(x - t.x, z - t.z);
      if (d < t.radius + 3) out.lerp(t.soil, smoothstep(t.radius + 3, t.radius - 4, d) * 0.6);
    }

    // Trampled yard earth round the farmstead, still green at the field edge.
    for (const farm of this.farms) {
      const clear = farm.clear ?? CONFIG.farm.clear;
      const d = Math.hypot(x - farm.x, z - farm.z);
      if (d < clear) out.lerp(DIRT, smoothstep(clear, clear * 0.35, d) * 0.42);
    }

    // Village ground: a broad trodden ring inside the clearing, darker near
    // the houses so the plateau reads as a lived-in place from afar.
    for (const v of this.villages) {
      const d = Math.hypot(x - v.x, z - v.z);
      if (d < v.clear) {
        out.lerp(v.soilColor, smoothstep(v.clear * 0.95, v.core * 0.55, d) * 0.46);
      }
    }

    // Resource yards have their own trodden earth tint.
    for (const site of this.resourceSites) {
      const d = Math.hypot(x - site.x, z - site.z);
      if (d < site.clear) out.lerp(site.soilColor, smoothstep(site.clear, site.clear * 0.35, d) * 0.55);
    }

    // Lake shore: pale sand at the bank, dark wet bed under the surface.
    for (const lake of this.lakes) {
      const d = Math.hypot(x - lake.x, z - lake.z);
      if (d < lake.r + 6) out.lerp(SAND, smoothstep(lake.r + 6, lake.r + 0.5, d) * 0.9);
      if (d < lake.r) {
        const t = d / lake.r;
        out.lerp(LAKE_BED, smoothstep(1, 0.62, t) * 0.85);
        out.lerp(DEEP_BED, smoothstep(0.6, 0.2, t) * 0.6);
      }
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
    // Per-face snow catch: 1 on level ground, 0 on cliffs, lake beds and the
    // cave floor. The shader scales it by the seasonal snow cover.
    const snow = new Float32Array(tris * 9);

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

      let snowCatch = 1 - smoothstep(0.12, 0.45, 1 - Math.max(0, nrm.y));
      for (const lake of this.lakes) {
        const d = Math.hypot(cx - lake.x, cz - lake.z);
        if (d < lake.r + 5) snowCatch *= smoothstep(lake.r - 0.5, lake.r + 5, d);
      }
      const dCave = Math.hypot(cx - this.cave.x, cz - this.cave.z);
      if (dCave < this.cave.radius + 7) {
        snowCatch *= smoothstep(this.cave.radius - 1, this.cave.radius + 7, dCave);
      }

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
        snow[o] = snowCatch;
        snow[o + 1] = snowCatch;
        snow[o + 2] = snowCatch;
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
    geo.setAttribute('aSnow', new THREE.BufferAttribute(snow, 1));

    const uniforms = this.groundUniforms;
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSnow = uniforms.uSnow;
      shader.uniforms.uGroundTint = uniforms.uGroundTint;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aSnow;\nvarying float vSnow;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnow = aSnow;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uSnow;\nuniform vec3 uGroundTint;\nvarying float vSnow;'
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
diffuseColor.rgb *= uGroundTint;
float snowMask = clamp(vSnow * smoothstep(0.0, 0.55, uSnow), 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.90), snowMask);`
        );
    };
    mat.customProgramCacheKey = () => 'terrain-season-v1';
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.name = 'terrain';
    this.mesh = mesh;
    this.material = mat;
    return mesh;
  }
}
