/**
 * Props — procedural forest dressing: pines, broadleaf, dead trees, boulders,
 * ferns, grass tufts and the standing-stone shrine at the spawn clearing.
 * Everything merges into three draw calls, and trunks register colliders.
 *
 * Seasonal life is carried in vertex attributes (see render/SeasonShaders.js):
 * trunks and dead wood stay baked, pines use the evergreen palette (with snow
 * on upward faces in winter), broadleaf crowns pick a species palette and
 * shrink to bare branches as winter rises, and ground cover changes colour and
 * dies back with the cold. The meshes themselves never rebuild.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { boulderGeometry, flatten, merge, paint, place } from '../render/GeoUtils.js';
import { modelGeometry } from '../render/ModelKit.js';
import shrinePlinthModel from '../models/shrine_plinth.js';
import { makeRng, rngRange, TAU } from '../core/MathUtils.js';
import { FOLIAGE_INDEX } from '../systems/SeasonData.js';
import {
  createFoliageUniforms,
  createSeasonalFoliageMaterial,
  createSeasonalFoliageDepthMaterial,
} from '../render/SeasonShaders.js';

const TRUNK = new THREE.Color('#5b4632');
const DEAD_WOOD = new THREE.Color('#6b6156');
const ROCK_COL = new THREE.Color('#6f6b60');
const WHITE = new THREE.Color('#ffffff');

/* ---- Seasonal vertex attributes ---------------------------------------- */

function seasonAttrs(geo, palette = 0, tint = 0, dormant = 0) {
  const count = geo.attributes.position.count;
  geo.setAttribute('aPalette', new THREE.BufferAttribute(new Float32Array(count).fill(palette), 1));
  geo.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(count).fill(tint), 1));
  geo.setAttribute('aDormant', new THREE.BufferAttribute(new Float32Array(count).fill(dormant), 1));
  geo.setAttribute('aPivot', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  return geo;
}

/** Point every shrinkable vertex at one world pivot (crown centre or base). */
function setPivot(geo, x, y, z) {
  const pivot = geo.attributes.aPivot;
  const dormant = geo.attributes.aDormant;
  for (let i = 0; i < dormant.count; i++) {
    if (dormant.getX(i) > 0.001) pivot.setXYZ(i, x, y, z);
  }
  pivot.needsUpdate = true;
}

/* ---- Tree and cover builders ------------------------------------------- */

function pineGeo(rng) {
  const parts = [];
  const h = rngRange(rng, 5.5, 9.5);
  const trunkH = h * 0.3;
  const trunk = flatten(new THREE.CylinderGeometry(0.18, 0.36, trunkH, 5));
  place(trunk, { y: trunkH * 0.5 });
  paint(trunk, TRUNK, rng, 0.12);
  seasonAttrs(trunk, 0, 0, 0);
  parts.push(trunk);

  const tiers = 3;
  const baseR = rngRange(rng, 1.6, 2.5);
  const foliage = (h - trunkH) * 0.95;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const r = baseR * (1 - t * 0.5);
    const ch = (foliage / tiers) * 1.7;
    const cone = flatten(new THREE.ConeGeometry(r, ch, 6));
    place(cone, {
      y: trunkH + t * foliage * 0.72 + ch * 0.5,
      ry: rng() * TAU,
    });
    // White vertex colours keep only the facet jitter; the shader supplies
    // the seasonal evergreen colour and the winter snow cap on top faces.
    paint(cone, WHITE, rng, 0.1);
    seasonAttrs(cone, FOLIAGE_INDEX.pine, 1, 0);
    parts.push(cone);
  }
  return merge(parts);
}

function broadleafGeo(rng) {
  const parts = [];
  const h = rngRange(rng, 4.5, 7.5);
  const trunkH = h * 0.55;
  const trunk = flatten(new THREE.CylinderGeometry(0.22, 0.42, trunkH, 5));
  place(trunk, { y: trunkH * 0.5 });
  paint(trunk, TRUNK, rng, 0.12);
  seasonAttrs(trunk, 0, 0, 0);
  parts.push(trunk);

  // Bare limbs, always present under the leaves. Winter shows them when the
  // crown shrinks away; a little peeks through the canopy the rest of the year.
  const limbCount = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < limbCount; i++) {
    const a = rng() * TAU;
    const len = rngRange(rng, 1.2, 2.1);
    const limb = flatten(new THREE.CylinderGeometry(0.035, 0.085, len, 4));
    place(limb, {
      x: Math.cos(a) * len * 0.24,
      y: trunkH * 0.94 + len * 0.28 + i * 0.16,
      z: Math.sin(a) * len * 0.24,
      rz: Math.cos(a) * rngRange(rng, 0.45, 0.85),
      rx: -Math.sin(a) * rngRange(rng, 0.45, 0.85),
      ry: rng() * TAU,
    });
    paint(limb, TRUNK, rng, 0.12);
    seasonAttrs(limb, 0, 0, 0);
    parts.push(limb);
  }

  // Four broadleaf looks: maple (red fall), oak (russet), birch/aspen (gold)
  // and redbud/dogwood (pink spring blossom, russet fall).
  const roll = rng();
  const species = roll < 0.3 ? 0 : roll < 0.56 ? 1 : roll < 0.82 ? 2 : 3;
  const palette = FOLIAGE_INDEX.maple + species; // maple, oak, birch, redbud
  const blobs = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < blobs; i++) {
    const r = rngRange(rng, 1.5, 2.4);
    const blob = flatten(new THREE.IcosahedronGeometry(r, 0));
    const y = trunkH + rngRange(rng, 0.2, 1.6);
    place(blob, {
      x: rngRange(rng, -1.2, 1.2),
      y,
      z: rngRange(rng, -1.2, 1.2),
      ry: rng() * TAU,
      sx: rngRange(rng, 0.85, 1.2),
      sy: rngRange(rng, 0.7, 1.0),
    });
    paint(blob, WHITE, rng, 0.11);
    // 0.94 means the crown collapses almost to the crown centre at full winter.
    seasonAttrs(blob, palette, 1, 0.94);
    parts.push(blob);
  }
  return { geo: merge(parts), crownY: trunkH + 1.0 };
}

function deadTreeGeo(rng) {
  const parts = [];
  const h = rngRange(rng, 3.5, 6);
  const trunk = flatten(new THREE.CylinderGeometry(0.14, 0.34, h, 5));
  place(trunk, { y: h * 0.5, rz: rngRange(rng, -0.08, 0.08) });
  paint(trunk, DEAD_WOOD, rng, 0.14);
  seasonAttrs(trunk, 0, 0, 0);
  parts.push(trunk);

  for (let i = 0; i < 3; i++) {
    const len = rngRange(rng, 1.2, 2.4);
    const branch = flatten(new THREE.CylinderGeometry(0.06, 0.14, len, 4));
    const a = rng() * TAU;
    place(branch, {
      x: Math.cos(a) * len * 0.3,
      y: h * rngRange(rng, 0.55, 0.9),
      z: Math.sin(a) * len * 0.3,
      rz: Math.cos(a) * rngRange(rng, 0.5, 1.0),
      rx: -Math.sin(a) * rngRange(rng, 0.5, 1.0),
    });
    paint(branch, DEAD_WOOD, rng, 0.14);
    seasonAttrs(branch, 0, 0, 0);
    parts.push(branch);
  }
  return merge(parts);
}

function bushGeo(rng) {
  const parts = [];
  const blobs = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < blobs; i++) {
    const r = rngRange(rng, 0.6, 1.15);
    const blob = flatten(new THREE.IcosahedronGeometry(r, 0));
    place(blob, {
      x: rngRange(rng, -0.7, 0.7),
      y: r * 0.75 + rngRange(rng, 0, 0.3),
      z: rngRange(rng, -0.7, 0.7),
      ry: rng() * TAU,
      sy: 0.8,
    });
    paint(blob, WHITE, rng, 0.12);
    seasonAttrs(blob, FOLIAGE_INDEX.bush, 1, 0.28);
    parts.push(blob);
  }
  return merge(parts);
}

function fanGeo(rng, blades, lenMin, lenMax, palette, dormant, droop) {
  const verts = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * TAU + rng() * 0.6;
    const len = rngRange(rng, lenMin, lenMax);
    const w = 0.09 + rng() * 0.05;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    verts.push(-dz * w, 0, dx * w);
    verts.push(dz * w, 0, -dx * w);
    verts.push(dx * len, len * droop, dz * len);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  paint(geo, WHITE, rng, 0.16);
  seasonAttrs(geo, palette, 1, dormant);
  return geo;
}

/** Coarse spatial hash so props do not interpenetrate. */
class Spacing {
  constructor(cell = 5) {
    this.cell = cell;
    this.map = new Map();
  }

  key(x, z) {
    return `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
  }

  fits(x, z, minDist) {
    const cx = Math.floor(x / this.cell);
    const cz = Math.floor(z / this.cell);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = this.map.get(`${cx + i},${cz + j}`);
        if (!list) continue;
        for (const p of list) {
          if (Math.hypot(p.x - x, p.z - z) < minDist) return false;
        }
      }
    }
    return true;
  }

  add(x, z) {
    const k = this.key(x, z);
    if (!this.map.has(k)) this.map.set(k, []);
    this.map.get(k).push({ x, z });
  }
}

export function buildProps(data, terrain, collision, lighting) {
  const rng = makeRng(data.seed + 3301);
  const group = new THREE.Group();
  group.name = 'props';
  const spacing = new Spacing(6);

  // Props are merged into 140 m chunks, not one mesh for the whole vale: the
  // camera culls the chunks behind it, and the shadow pass only draws the few
  // chunks under the 42 m shadow box instead of every tree in the world.
  const CHUNK = 140;
  const chunkKey = (x, z) => `${Math.floor((x + 1200) / CHUNK)},${Math.floor((z + 1200) / CHUNK)}`;
  const treeGeos = [];
  const rockGeos = [];
  const coverGeos = [];
  // Trees that carry a hollow. Critters reads these for squirrel homes.
  const treeSpots = [];

  // Shared seasonal materials: one palette uniform feeds all tree and cover
  // chunks, and the depth material shrinks winter shadows with the leaves.
  const foliageUniforms = createFoliageUniforms();
  const treeMat = createSeasonalFoliageMaterial(foliageUniforms, { side: THREE.FrontSide });
  const treeDepthMat = createSeasonalFoliageDepthMaterial(foliageUniforms);
  const coverMat = createSeasonalFoliageMaterial(foliageUniforms, { side: THREE.DoubleSide });
  const rockMat = new THREE.MeshLambertMaterial({ vertexColors: true });

  const addChunked = (list, material, castShadow, name, depthMaterial = null) => {
    const byChunk = new Map();
    for (const item of list) {
      const k = chunkKey(item.x, item.z);
      let bucket = byChunk.get(k);
      if (!bucket) {
        bucket = [];
        byChunk.set(k, bucket);
      }
      bucket.push(item.geo);
    }
    for (const geos of byChunk.values()) {
      const mesh = new THREE.Mesh(merge(geos), material);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      mesh.name = name;
      if (depthMaterial) mesh.customDepthMaterial = depthMaterial;
      group.add(mesh);
    }
  };

  const cave = data.cave;
  const spawn = data.spawn;
  const camp = data.camp;
  const bunk = camp.bunkhouse;
  const tribes = data.tribes ?? [data.tribe];
  const edge = data.radius - 4;

  const range = data.training;

  const plantable = (x, z, minPath = 4.5, minCave = 10, minSpawn = 13, minCamp = 4) => {
    if (Math.hypot(x, z) > edge) return false;
    // The measuring ring stays open ground: nothing to shoot through.
    if (range && Math.hypot(x - range.x, z - range.z) < range.radius) return false;
    if (Math.hypot(x - cave.x, z - cave.z) < cave.radius + minCave) return false;
    if (Math.hypot(x - spawn.x, z - spawn.z) < minSpawn) return false;
    if (Math.hypot(x - camp.x, z - camp.z) < camp.radius + minCamp) return false;
    if (bunk && Math.hypot(x - bunk.x, z - bunk.z) < (bunk.clear ?? 8)) return false;
    for (const tribe of tribes) {
      if (Math.hypot(x - tribe.x, z - tribe.z) < tribe.radius + tribe.clearing) return false;
    }
    // The rune boulders own their ground: no tree may grow through one.
    for (const rock of data.glyphRocks ?? []) {
      const r = CONFIG.glyphRocks.sizes[rock.size] ?? CONFIG.glyphRocks.sizes.medium;
      if (Math.hypot(x - rock.x, z - rock.z) < r + 3) return false;
    }
    // Human villages keep their whole cleared ring free of forest.
    for (const village of data.villages ?? []) {
      if (Math.hypot(x - village.x, z - village.z) < (village.clear ?? 30)) return false;
    }
    // The kingdom and its road keep their ground free of forest.
    if (data.kingdom && Math.hypot(x - data.kingdom.x, z - data.kingdom.z) < data.kingdom.blendRadius) return false;
    if (terrain.roadDistance(x, z) < 3.4) return false;
    // A farm needs open ground for its yard, field and buildings.
    for (const farm of data.farms ?? []) {
      if (Math.hypot(x - farm.x, z - farm.z) < (farm.clear ?? CONFIG.farm.clear)) return false;
    }
    // Resource sites keep their yards clear, and nothing roots in a lake.
    for (const site of data.resourceSites ?? []) {
      const clear = site.clear ?? CONFIG.resourceSite.kinds[site.kind]?.clear ?? 16;
      if (Math.hypot(x - site.x, z - site.z) < clear + 2) return false;
    }
    for (const lake of data.lakes ?? []) {
      if (Math.hypot(x - lake.x, z - lake.z) < lake.r + 6) return false;
    }
    if (terrain.pathDistance(x, z) < minPath) return false;
    return true;
  };

  const scatter = (count, minDist, build, opts = {}) => {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 30) {
      guard++;
      const angle = rng() * TAU;
      const radius = Math.sqrt(rng()) * (data.radius - 6);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (!plantable(x, z, opts.minPath ?? 4.5, opts.minCave ?? 10, opts.minSpawn ?? 13, opts.minCamp ?? 4)) continue;
      if (!spacing.fits(x, z, minDist)) continue;
      spacing.add(x, z);
      build(x, z);
      placed++;
    }
  };

  const addTree = (geo, x, z, scale, trunkRadius, crownY = null) => {
    const y = terrain.heightAt(x, z);
    place(geo, { x, y, z, ry: rng() * TAU, sx: scale, sy: scale, sz: scale });
    if (crownY != null) setPivot(geo, x, y + crownY * scale, z);
    treeGeos.push({ geo, x, z });
    collision.addCircle(x, z, trunkRadius * scale, 'tree');

    // One tree in eight wears a dark knot: a squirrel door in the trunk.
    if (rng() < 0.12) {
      const a = rng() * TAU;
      const r = trunkRadius * scale * 0.8;
      const hole = flatten(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 6));
      place(hole, {
        x: x + Math.sin(a) * r,
        y: y + 1.35 * scale,
        z: z + Math.cos(a) * r,
        rx: Math.PI / 2,
        ry: a,
      });
      paint(hole, new THREE.Color('#241a12'), rng, 0.05);
      seasonAttrs(hole, 0, 0, 0);
      treeGeos.push({ geo: hole, x, z });
      treeSpots.push({ x, z, y });
    }
  };

  // Forest.
  scatter(
    data.props.pines,
    4.2,
    (x, z) => {
      addTree(pineGeo(rng), x, z, rngRange(rng, 0.8, 1.35), 0.4);
    },
    { minCamp: 7 }
  );
  scatter(
    data.props.broadleaf,
    5.0,
    (x, z) => {
      const tree = broadleafGeo(rng);
      addTree(tree.geo, x, z, rngRange(rng, 0.85, 1.2), 0.45, tree.crownY);
    },
    { minCamp: 7 }
  );
  scatter(
    data.props.deadTrees,
    6.5,
    (x, z) => {
      addTree(deadTreeGeo(rng), x, z, rngRange(rng, 0.85, 1.25), 0.3);
    },
    { minCave: 4 }
  );

  // Treeline wall: hides the world edge behind fog. The ring is four times
  // as long as the old one, so it takes four times the trees to stay a wall.
  for (let i = 0; i < 600; i++) {
    const a = rng() * TAU;
    const r = rngRange(rng, edge - 16, edge - 1);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!spacing.fits(x, z, 3.4)) continue;
    spacing.add(x, z);
    addTree(pineGeo(rng), x, z, rngRange(rng, 1.1, 1.5), 0.4);
  }

  // Boulders.
  scatter(
    data.props.boulders,
    7.0,
    (x, z) => {
      const rad = rngRange(rng, 0.6, 2.3);
      const geo = flatten(boulderGeometry(rad, rng() > 0.65 ? 1 : 0, rng, 0.42));
      const y = terrain.heightAt(x, z);
      place(geo, { x, y: y + rad * 0.42, z, ry: rng() * TAU, sy: rngRange(rng, 0.7, 1.1) });
      paint(geo, ROCK_COL.clone().lerp(new THREE.Color('#7f8068'), rng()), rng, 0.13);
      rockGeos.push({ geo, x, z });
      if (rad > 0.9) collision.addCircle(x, z, rad * 0.82, 'boulder');
    },
    { minPath: 3 }
  );

  // Bushes and ground cover. Each geo shrinks toward its own base in winter.
  scatter(
    data.props.bushes,
    3.4,
    (x, z) => {
      const geo = bushGeo(rng);
      const y = terrain.heightAt(x, z);
      place(geo, { x, y, z, ry: rng() * TAU, sx: rngRange(rng, 0.8, 1.5) });
      setPivot(geo, x, y + 0.05, z);
      coverGeos.push({ geo, x, z });
    },
    { minPath: 2.5, minSpawn: 9 }
  );

  scatter(
    data.props.ferns,
    1.9,
    (x, z) => {
      const y = terrain.heightAt(x, z);
      const geo = fanGeo(rng, 7, 0.7, 1.35, FOLIAGE_INDEX.fern, 0.82, 0.55);
      place(geo, { x, y: y + 0.02, z, ry: rng() * TAU, sx: rngRange(rng, 0.8, 1.4) });
      setPivot(geo, x, y + 0.02, z);
      coverGeos.push({ geo, x, z });
    },
    { minPath: 2.2, minSpawn: 5, minCave: 6 }
  );

  scatter(
    data.props.tufts,
    1.2,
    (x, z) => {
      const y = terrain.heightAt(x, z);
      const geo = fanGeo(rng, 5, 0.32, 0.72, FOLIAGE_INDEX.tuft, 0.62, 0.75);
      place(geo, { x, y: y + 0.02, z, ry: rng() * TAU, sx: rngRange(rng, 0.7, 1.3) });
      setPivot(geo, x, y + 0.02, z);
      coverGeos.push({ geo, x, z });
    },
    { minPath: 1.4, minSpawn: 3, minCave: 4 }
  );

  addChunked(treeGeos, treeMat, true, 'trees', treeDepthMat);
  addChunked(rockGeos, rockMat, true, 'rocks');
  addChunked(coverGeos, coverMat, false, 'cover');

  group.add(buildShrine(data, terrain, collision, lighting, rng));
  return {
    group,
    treeSpots,
    foliage: {
      uniforms: foliageUniforms,
      treeMat,
      depthMat: treeDepthMat,
      coverMat,
    },
  };
}

/** Standing stones around the spawn clearing — a landmark to run home to. */
function buildShrine(data, terrain, collision, lighting, rng) {
  const group = new THREE.Group();
  group.name = 'shrine';
  const shrine = data.shrine;
  const { x: cx, z: cz } = shrine;
  const y0 = terrain.heightAt(cx, cz);

  const stones = [];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + 0.2;
    const r = data.shrine.radius - 1.2;
    const h = rngRange(rng, 2.2, 4.0);
    const geo = flatten(new THREE.CylinderGeometry(0.34, 0.62, h, 5));
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    place(geo, {
      x,
      y: y0 + h * 0.5 - 0.15,
      z,
      rz: rngRange(rng, -0.06, 0.06),
      rx: rngRange(rng, -0.06, 0.06),
      ry: rng() * TAU,
    });
    paint(geo, new THREE.Color('#6b6a5e').lerp(new THREE.Color('#8a8676'), rng()), rng, 0.1);
    stones.push(geo);
    collision.addCircle(x, z, 0.7, 'shrine');
  }

  // The plinth is a Sculta model (art/models/shrine_plinth.sculta): a stepped
  // dodecagonal dais with a bronze band and a ring inlaid in the top. Its foot
  // is authored 0.12 m below the ground, so its flat top lands at plinthTop and
  // its radius matches plinthRadius — the numbers World.heightAt stands on.
  // Baked colours are already linear, matching the painted stones beside it.
  const plinth = modelGeometry(shrinePlinthModel).clone();
  place(plinth, { x: cx, y: y0 - 0.12, z: cz });
  stones.push(plinth);

  const mesh = new THREE.Mesh(
    merge(stones),
    new THREE.MeshLambertMaterial({ vertexColors: true })
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.46, 0),
    new THREE.MeshStandardMaterial({
      color: '#a9d9a0',
      emissive: '#7fbe76',
      emissiveIntensity: 1.2,
      flatShading: true,
      roughness: 0.45,
    })
  );
  // Clear of a bard standing on the plinth: its lower point sits 2.44 m
  // above the plinth top, well over her ~1.8 m head.
  const crystalY = y0 + shrine.plinthTop + 2.9;
  crystal.position.set(cx, crystalY, cz);
  group.add(crystal);

  const torch = lighting.addTorch({
    x: cx,
    y: crystalY,
    z: cz,
    color: '#a7e3a0',
    intensity: 12,
    distance: 20,
  });
  torch.mesh = crystal;

  return group;
}
