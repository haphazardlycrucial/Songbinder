/**
 * Props — procedural forest dressing: pines, broadleaf, dead trees, boulders,
 * ferns, grass tufts and the standing-stone shrine at the spawn clearing.
 * Everything merges into three draw calls, and trunks register colliders.
 */
import * as THREE from 'three';
import { boulderGeometry, flatten, merge, paint, place } from '../render/GeoUtils.js';
import { makeRng, rngRange, TAU } from '../core/MathUtils.js';

const TRUNK = new THREE.Color('#5b4632');
const PINE_DARK = new THREE.Color('#2f4a34');
const PINE_LIGHT = new THREE.Color('#3d5b3b');
const LEAF_A = new THREE.Color('#4e6b31');
const LEAF_B = new THREE.Color('#647d35');
const DEAD_WOOD = new THREE.Color('#6b6156');
const ROCK_COL = new THREE.Color('#6f6b60');
const FERN_COL = new THREE.Color('#4d6a34');

function pineGeo(rng) {
  const parts = [];
  const h = rngRange(rng, 5.5, 9.5);
  const trunkH = h * 0.3;
  const trunk = flatten(new THREE.CylinderGeometry(0.18, 0.36, trunkH, 5));
  place(trunk, { y: trunkH * 0.5 });
  paint(trunk, TRUNK, rng, 0.12);
  parts.push(trunk);

  const tiers = 3;
  const baseR = rngRange(rng, 1.6, 2.5);
  const foliage = (h - trunkH) * 0.95;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const r = baseR * (1 - t * 0.5);
    const ch = foliage / tiers * 1.7;
    const cone = flatten(new THREE.ConeGeometry(r, ch, 6));
    place(cone, {
      y: trunkH + t * foliage * 0.72 + ch * 0.5,
      ry: rng() * TAU,
    });
    paint(cone, PINE_DARK.clone().lerp(PINE_LIGHT, t * 0.7 + rngRange(rng, -0.1, 0.1)), rng, 0.1);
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
  parts.push(trunk);

  const blobs = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < blobs; i++) {
    const r = rngRange(rng, 1.5, 2.4);
    const blob = flatten(new THREE.IcosahedronGeometry(r, 0));
    place(blob, {
      x: rngRange(rng, -1.2, 1.2),
      y: trunkH + rngRange(rng, 0.2, 1.6),
      z: rngRange(rng, -1.2, 1.2),
      ry: rng() * TAU,
      sx: rngRange(rng, 0.85, 1.2),
      sy: rngRange(rng, 0.7, 1.0),
    });
    paint(blob, LEAF_A.clone().lerp(LEAF_B, rng()), rng, 0.11);
    parts.push(blob);
  }
  return merge(parts);
}

function deadTreeGeo(rng) {
  const parts = [];
  const h = rngRange(rng, 3.5, 6);
  const trunk = flatten(new THREE.CylinderGeometry(0.14, 0.34, h, 5));
  place(trunk, { y: h * 0.5, rz: rngRange(rng, -0.08, 0.08) });
  paint(trunk, DEAD_WOOD, rng, 0.14);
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
    paint(blob, LEAF_A.clone().lerp(LEAF_B, 0.3 + rng() * 0.5), rng, 0.12);
    parts.push(blob);
  }
  return merge(parts);
}

function fanGeo(rng, blades, lenMin, lenMax, color, droop) {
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
  return paint(geo, color, rng, 0.16);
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

  const treeGeos = [];
  const rockGeos = [];
  const coverGeos = [];

  const cave = data.cave;
  const spawn = data.spawn;
  const camp = data.camp;
  const bunk = camp.bunkhouse;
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

  const addTree = (geo, x, z, scale, trunkRadius) => {
    const y = terrain.heightAt(x, z);
    place(geo, { x, y, z, ry: rng() * TAU, sx: scale, sy: scale, sz: scale });
    treeGeos.push(geo);
    collision.addCircle(x, z, trunkRadius * scale, 'tree');
  };

  // Forest.
  scatter(data.props.pines, 4.2, (x, z) => {
    addTree(pineGeo(rng), x, z, rngRange(rng, 0.8, 1.35), 0.4);
  }, { minCamp: 7 });
  scatter(data.props.broadleaf, 5.0, (x, z) => {
    addTree(broadleafGeo(rng), x, z, rngRange(rng, 0.85, 1.2), 0.45);
  }, { minCamp: 7 });
  scatter(data.props.deadTrees, 6.5, (x, z) => {
    addTree(deadTreeGeo(rng), x, z, rngRange(rng, 0.85, 1.25), 0.3);
  }, { minCave: 4 });

  // Treeline wall: hides the world edge behind fog.
  for (let i = 0; i < 150; i++) {
    const a = rng() * TAU;
    const r = rngRange(rng, edge - 16, edge - 1);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!spacing.fits(x, z, 3.4)) continue;
    spacing.add(x, z);
    addTree(pineGeo(rng), x, z, rngRange(rng, 1.1, 1.5), 0.4);
  }

  // Boulders.
  scatter(data.props.boulders, 7.0, (x, z) => {
    const rad = rngRange(rng, 0.6, 2.3);
    const geo = flatten(boulderGeometry(rad, rng() > 0.65 ? 1 : 0, rng, 0.42));
    const y = terrain.heightAt(x, z);
    place(geo, { x, y: y + rad * 0.42, z, ry: rng() * TAU, sy: rngRange(rng, 0.7, 1.1) });
    paint(geo, ROCK_COL.clone().lerp(new THREE.Color('#7f8068'), rng()), rng, 0.13);
    rockGeos.push(geo);
    if (rad > 0.9) collision.addCircle(x, z, rad * 0.82, 'boulder');
  }, { minPath: 3 });

  // Bushes and ground cover.
  scatter(data.props.bushes, 3.4, (x, z) => {
    const geo = bushGeo(rng);
    place(geo, { x, y: terrain.heightAt(x, z), z, ry: rng() * TAU, sx: rngRange(rng, 0.8, 1.5) });
    coverGeos.push(geo);
  }, { minPath: 2.5, minSpawn: 9 });

  scatter(data.props.ferns, 1.9, (x, z) => {
    const geo = fanGeo(rng, 7, 0.7, 1.35, FERN_COL, 0.55);
    place(geo, { x, y: terrain.heightAt(x, z) + 0.02, z, ry: rng() * TAU, sx: rngRange(rng, 0.8, 1.4) });
    coverGeos.push(geo);
  }, { minPath: 2.2, minSpawn: 5, minCave: 6 });

  scatter(data.props.tufts, 1.2, (x, z) => {
    const geo = fanGeo(rng, 5, 0.32, 0.72, new THREE.Color('#6f8a45'), 0.75);
    place(geo, { x, y: terrain.heightAt(x, z) + 0.02, z, ry: rng() * TAU, sx: rngRange(rng, 0.7, 1.3) });
    coverGeos.push(geo);
  }, { minPath: 1.4, minSpawn: 3, minCave: 4 });

  const treeMesh = new THREE.Mesh(
    merge(treeGeos),
    new THREE.MeshLambertMaterial({ vertexColors: true })
  );
  treeMesh.castShadow = true;
  treeMesh.receiveShadow = true;
  treeMesh.name = 'trees';
  group.add(treeMesh);

  const rockMesh = new THREE.Mesh(
    merge(rockGeos),
    new THREE.MeshLambertMaterial({ vertexColors: true })
  );
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  group.add(rockMesh);

  const coverMesh = new THREE.Mesh(
    merge(coverGeos),
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  coverMesh.receiveShadow = true;
  group.add(coverMesh);

  group.add(buildShrine(data, terrain, collision, lighting, rng));
  return { group };
}

/** Standing stones around the spawn clearing — a landmark to run home to. */
function buildShrine(data, terrain, collision, lighting, rng) {
  const group = new THREE.Group();
  group.name = 'shrine';
  const { x: cx, z: cz } = data.shrine;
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

  const shrine = data.shrine;
  const plinth = flatten(
    new THREE.CylinderGeometry(shrine.plinthRadius, shrine.plinthRadius + 0.4, shrine.plinthTop + 0.1, 7)
  );
  place(plinth, { x: cx, y: y0 + (shrine.plinthTop + 0.1) * 0.5 - 0.1, z: cz });
  paint(plinth, new THREE.Color('#7a7568'), rng, 0.1);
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
