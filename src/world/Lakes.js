/**
 * Lakes — a few shallow lakes with living fish.
 *
 * Terrain owns the basin and bank; this builder adds the water surface, reeds,
 * lily pads, shore stones and a school of fish for each lake. Each lake keeps
 * a fish stock: it starts full, slowly recovers, and a fish house can take one
 * fish at a time. The visible school follows the stock.
 */
import * as THREE from 'three';
import { boulderGeometry, flatten, merge, paint, place } from '../render/GeoUtils.js';
import { makeRng, rngRange, TAU } from '../core/MathUtils.js';

const WATER_COLORS = {
  outer: '#568b91',
  inner: '#3e6e77',
  fish: '#9fc2c7',
  fishBack: '#50727c',
  fishBelly: '#d7e2dc',
  reed: '#6f8a4d',
  reedDry: '#9b9160',
  lily: '#4f7c48',
  rock: '#74766d',
  rockDark: '#5e625b',
};

function lakeShape(radius, seed) {
  const rng = makeRng(seed);
  const shape = new THREE.Shape();
  const points = [];
  const n = 36;
  const phase = rng() * TAU;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const wobble = 1 + 0.055 * Math.sin(a * 3 + phase) + 0.03 * Math.sin(a * 5 - phase * 0.7) + rngRange(rng, -0.02, 0.02);
    const r = radius * wobble;
    points.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  shape.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i].x, points[i].y);
  shape.closePath();
  return shape;
}

function fishGeometry() {
  const rng = makeRng(9911);
  const raw = [
    { geo: new THREE.IcosahedronGeometry(0.16, 0), color: WATER_COLORS.fish, x: 0, y: 0, z: 0, sx: 0.7, sy: 0.58, sz: 2.0 },
    { geo: new THREE.IcosahedronGeometry(0.12, 0), color: WATER_COLORS.fishBelly, x: 0, y: -0.045, z: 0.06, sx: 0.66, sy: 0.5, sz: 1.4 },
    { geo: new THREE.IcosahedronGeometry(0.13, 0), color: WATER_COLORS.fishBack, x: 0, y: 0.065, z: -0.08, sx: 0.55, sy: 0.4, sz: 1.25 },
    { geo: new THREE.ConeGeometry(0.13, 0.28, 4), color: WATER_COLORS.fishBack, x: 0, y: 0, z: -0.45, rx: -Math.PI / 2, sx: 0.35, sy: 1, sz: 1 },
  ];
  const parts = raw.map(({ geo, color, ...t }) => {
    const g = paint(flatten(geo), color, rng, 0.05);
    place(g, t);
    return g;
  });
  return merge(parts);
}

export class Lakes {
  constructor(lakeData = [], world, parent) {
    this.world = world;
    this.parent = parent;
    this.lakes = [];
    this.byId = new Map();
    this._dummy = new THREE.Object3D();
    this._time = 0;

    const terrainLakes = new Map((world.terrain.lakes ?? []).map((entry) => [entry.id, entry]));
    const staticMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const fishMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    // Blended water colours: open water in spring/summer/fall, pale ice as snow
    // settles in winter.
    this.openWater = new THREE.Color(WATER_COLORS.outer);
    this.openDeep = new THREE.Color(WATER_COLORS.inner);
    this.iceWater = new THREE.Color('#c6d6de');
    this.iceDeep = new THREE.Color('#93a9b5');
    this._iceColor = new THREE.Color();
    this._iceDeepColor = new THREE.Color();
    this._ice = 0;

    lakeData.forEach((data, lakeIndex) => {
      const t = terrainLakes.get(data.id);
      const waterY = t?.waterY ?? world.heightAt(data.x, data.z) + 0.5;
      const rng = makeRng(data.seed ?? 9500 + lakeIndex * 131);
      const fishMax = data.fishMax ?? 28;
      const lake = {
        id: data.id,
        name: data.name,
        x: data.x,
        z: data.z,
        r: data.r,
        depth: data.depth ?? 0.9,
        waterY,
        fish: fishMax,
        fishMax,
        fishRegen: data.fishRegen ?? 0.16,
        regenAcc: 0,
        fishAgents: [],
        group: new THREE.Group(),
        seed: data.seed ?? 9500 + lakeIndex * 131,
      };
      lake.group.name = `lake:${lake.id}`;
      lake.group.position.set(lake.x, waterY, lake.z);
      parent.add(lake.group);

      // Water: a shallow outer sheet and a darker deeper centre.
      const waterMat = new THREE.MeshLambertMaterial({
        color: WATER_COLORS.outer,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const deepMat = new THREE.MeshLambertMaterial({
        color: WATER_COLORS.inner,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const outer = new THREE.Mesh(new THREE.ShapeGeometry(lakeShape(lake.r, lake.seed)), waterMat);
      outer.rotation.x = -Math.PI / 2;
      outer.position.y = 0.02;
      outer.renderOrder = 2;
      lake.group.add(outer);
      const inner = new THREE.Mesh(new THREE.ShapeGeometry(lakeShape(lake.r * 0.7, lake.seed + 7)), deepMat);
      inner.rotation.x = -Math.PI / 2;
      inner.position.y = 0.035;
      inner.renderOrder = 3;
      lake.group.add(inner);
      lake.waterMat = waterMat;
      lake.deepMat = deepMat;

      // Shore dressing: reeds, lily pads and half-buried stones.
      const parts = [];
      const addPart = (geo, color, transform, jitter = 0.08) => {
        const g = paint(flatten(geo), color, rng, jitter);
        place(g, transform);
        parts.push(g);
      };
      const reedCount = 26 + Math.floor(rng() * 12);
      for (let i = 0; i < reedCount; i++) {
        const a = rng() * TAU;
        const cluster = Math.floor(rng() * 3);
        const rr = lake.r + rngRange(rng, -0.2, 1.1);
        const bx = Math.cos(a) * rr;
        const bz = Math.sin(a) * rr;
        const by = rngRange(rng, -0.05, 0.16);
        for (let k = 0; k < 3 + cluster; k++) {
          const h = rngRange(rng, 0.95, 1.9);
          const rx = rngRange(rng, -0.16, 0.16);
          const rz = rngRange(rng, -0.16, 0.16);
          addPart(
            new THREE.ConeGeometry(rngRange(rng, 0.035, 0.06), h, 4),
            rng() < 0.25 ? WATER_COLORS.reedDry : WATER_COLORS.reed,
            { x: bx + rngRange(rng, -0.35, 0.35), y: by + h * 0.5, z: bz + rngRange(rng, -0.35, 0.35), rx, rz }
          );
        }
      }
      const pads = 14 + Math.floor(rng() * 10);
      for (let i = 0; i < pads; i++) {
        const a = rng() * TAU;
        const rr = lake.r * rngRange(rng, 0.35, 0.86);
        const px = Math.cos(a) * rr;
        const pz = Math.sin(a) * rr;
        const padR = rngRange(rng, 0.22, 0.46);
        addPart(
          new THREE.CircleGeometry(padR, 7),
          WATER_COLORS.lily,
          { x: px, y: 0.055, z: pz, rx: -Math.PI / 2, ry: rng() * TAU, sy: rngRange(rng, 0.75, 1.1) }
        );
        if (rng() < 0.18) {
          addPart(new THREE.IcosahedronGeometry(0.075, 0), '#e9d8d0', { x: px + 0.05, y: 0.14, z: pz + 0.03 });
        }
      }
      const stones = 10 + Math.floor(rng() * 6);
      for (let i = 0; i < stones; i++) {
        const a = rng() * TAU + i * 0.7;
        const rr = lake.r + rngRange(rng, -0.4, 2.3);
        const sx = Math.cos(a) * rr;
        const sz = Math.sin(a) * rr;
        const sr = rngRange(rng, 0.35, 0.95);
        addPart(
          boulderGeometry(sr, 0, rng, 0.34),
          rng() < 0.45 ? WATER_COLORS.rockDark : WATER_COLORS.rock,
          { x: sx, y: 0.12 + sr * 0.34, z: sz, ry: rng() * TAU, sy: rngRange(rng, 0.65, 0.9) }
        );
        if (sr > 0.55) world.collision.addCircle(lake.x + sx, lake.z + sz, sr * 0.8, 'lake-rock');
      }
      const shoreMesh = new THREE.Mesh(merge(parts), staticMat);
      shoreMesh.name = `lake-shore:${lake.id}`;
      shoreMesh.castShadow = true;
      shoreMesh.receiveShadow = true;
      lake.group.add(shoreMesh);

      // Fish school: one instanced mesh per lake, one fish per stock point.
      const fishMesh = new THREE.InstancedMesh(fishGeometry(), fishMat, fishMax);
      fishMesh.name = `lake-fish:${lake.id}`;
      fishMesh.frustumCulled = false;
      fishMesh.castShadow = false;
      fishMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      lake.group.add(fishMesh);
      lake.fishMesh = fishMesh;
      for (let i = 0; i < fishMax; i++) {
        const a = rng() * TAU;
        const r = Math.sqrt(rng()) * lake.r * 0.72;
        lake.fishAgents.push({
          ox: Math.cos(a) * r,
          oz: Math.sin(a) * r * 0.82,
          orbit: rngRange(rng, 1.2, 3.4),
          phase: rng() * TAU,
          speed: rngRange(rng, 0.32, 0.72) * (rng() < 0.5 ? -1 : 1),
          depth: rngRange(rng, 0.14, 0.44),
          size: rngRange(rng, 0.72, 1.28),
          wobble: rng() * TAU,
        });
      }

      this.lakes.push(lake);
      this.byId.set(lake.id, lake);
    });
  }

  /**
   * Ice the lakes over as snow cover rises. 0 = open water, 1 = full ice.
   * Reeds and pads stay as they are; the ice reads through the pale surface.
   */
  applySeason(snowCover = 0) {
    const ice = Math.max(0, Math.min(1, (snowCover - 0.22) / 0.62));
    this._ice = ice * ice * (3 - 2 * ice);
    this._iceColor.copy(this.openWater).lerp(this.iceWater, this._ice);
    this._iceDeepColor.copy(this.openDeep).lerp(this.iceDeep, this._ice);
    for (const lake of this.lakes) {
      if (!lake.waterMat) continue;
      lake.waterMat.color.copy(this._iceColor);
      lake.waterMat.opacity = 0.82 + 0.15 * this._ice;
      lake.deepMat.color.copy(this._iceDeepColor);
      lake.deepMat.opacity = 0.62 + 0.2 * this._ice;
    }
  }

  /** Nearest lake to a point, within reach. */
  nearestLake(x, z, maxDistance = Infinity) {
    let best = null;
    let bestD = maxDistance;
    for (const lake of this.lakes) {
      const d = Math.hypot(lake.x - x, lake.z - z);
      if (d < bestD) {
        bestD = d;
        best = lake;
      }
    }
    return best;
  }

  /** Fish house hook: take fish from a lake. False when the lake is empty. */
  takeFish(lakeId, amount = 1) {
    const lake = this.byId.get(lakeId);
    if (!lake || lake.fish < amount) return false;
    lake.fish -= amount;
    return true;
  }

  stockOf(lakeId) {
    return Math.floor(this.byId.get(lakeId)?.fish ?? 0);
  }

  update(dt) {
    this._time += dt;
    const dummy = this._dummy;
    for (const lake of this.lakes) {
      if (lake.fish < lake.fishMax) {
        lake.regenAcc += lake.fishRegen * dt;
        while (lake.regenAcc >= 1 && lake.fish < lake.fishMax) {
          lake.fish += 1;
          lake.regenAcc -= 1;
        }
        if (lake.fish >= lake.fishMax) lake.regenAcc = 0;
      }
      const active = Math.max(0, Math.min(lake.fishMax, Math.floor(lake.fish)));
      const mesh = lake.fishMesh;
      for (let i = 0; i < lake.fishMax; i++) {
        if (i >= active) {
          dummy.position.set(0, -999, 0);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const f = lake.fishAgents[i];
        const a = f.phase + this._time * f.speed;
        const x = f.ox + Math.cos(a) * f.orbit;
        const z = f.oz + Math.sin(a) * f.orbit * 0.8;
        const y = -f.depth + Math.sin(this._time * 1.7 + f.wobble) * 0.035;
        // Facing +Z; travel direction around the small orbit.
        const yaw = Math.atan2(-Math.sin(a) * f.orbit * f.speed, Math.cos(a) * f.orbit * 0.8 * f.speed);
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, yaw + Math.sin(this._time * 4 + f.wobble) * 0.08, 0);
        dummy.scale.setScalar(f.size);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  snapshot() {
    return this.lakes.map((lake) => ({
      id: lake.id,
      name: lake.name,
      x: lake.x,
      z: lake.z,
      radius: lake.r,
      waterY: +lake.waterY.toFixed(2),
      fish: Math.floor(lake.fish),
      fishMax: lake.fishMax,
      fishRegen: lake.fishRegen,
    }));
  }
}
