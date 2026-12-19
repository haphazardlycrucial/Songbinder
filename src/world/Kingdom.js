/**
 * Kingdom.js — Crownmere: the walled city of three wealth rings and its castle.
 *
 * One seeded batch build makes every mesh and every collider. This class owns
 * the assembled group, the analytic walk surfaces of the terraces, ramps and
 * castle floors, ceilings and the place names shown by the HUD.
 */
import * as THREE from 'three';
import {
  KINGDOM as K,
  RAMPS,
  RAMP_AXES,
  ROOMS,
  THRONES,
  CITY_PLAN,
  polar,
  DEG,
} from './KingdomData.js';
import { Batch, pick } from './KingdomGeo.js';
import { buildCity } from './KingdomCity.js';
import { buildCastle } from './KingdomCastle.js';
import { makeRng, clamp, lerp } from '../core/MathUtils.js';

const RAMP_LIST = RAMP_AXES.flatMap((angle) => [
  { angle, spec: RAMPS.gate },
  { angle, spec: RAMPS.lowerMid },
  { angle, spec: RAMPS.midUpper },
  { angle, spec: RAMPS.upperPlateau },
]);

const LOCAL = { x: 0, z: 0 };

export class Kingdom {
  constructor(parent, collision) {
    this.collision = collision;
    this.seed = 20261219;
    this.rng = makeRng(this.seed);
    const batch = new Batch(this.rng);
    this.batch = batch;
    const city = buildCity(batch, collision, this.rng);
    buildCastle(batch, collision, this.rng);
    this.stable = city.stable;
    this.info = { triangles: 0, meshes: 0 };

    this.group = new THREE.Group();
    this.group.name = 'kingdom';
    this.group.position.set(K.x, 0, K.z);
    parent.add(this.group);

    this.materials = {};
    const matDefs = {
      ground: { snow: 0.85, tint: 1.0 },
      lower: { snow: 0.35, tint: 0.9 },
      mid: { snow: 0.26, tint: 0.95 },
      upper: { snow: 0.2, tint: 0.98 },
      castle: { snow: 0.15, tint: 1.0 },
      interior: { snow: 0.0, tint: 1.0 },
    };
    for (const bucket of ['ground', 'lower', 'mid', 'upper', 'castle', 'interior']) {
      const geo = batch.mergeBucket(bucket);
      if (!geo) continue;
      const mat = new THREE.MeshLambertMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
      });
      mat.userData.snowWeight = matDefs[bucket].snow;
      mat.userData.tintBase = matDefs[bucket].tint;
      this.materials[bucket] = mat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `kingdom-${bucket}`;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.info.triangles += geo.attributes.position.count / 3;
      this.info.meshes++;
    }
    const glowGeo = batch.mergeBucket('glow');
    if (glowGeo) {
      this.glowMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        toneMapped: false,
        fog: true,
      });
      const mesh = new THREE.Mesh(glowGeo, this.glowMat);
      mesh.name = 'kingdom-glow';
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.info.triangles += glowGeo.attributes.position.count / 3;
      this.info.meshes++;
    }
    this._glowLevel = 1;
    this._winter = 0;
    this._snow = 0;
    this._night = 0;
    this.people = null;
  }

  toLocal(x, z) {
    LOCAL.x = x - K.x;
    LOCAL.z = z - K.z;
    return LOCAL;
  }

  /* ---------------------------------------------------------------------- */
  /*  Walk surfaces                                                          */

  /** Height of the terraces, ramps and outer shelf (local coords). */
  outdoorHeight(lx, lz) {
    for (let i = 0; i < RAMP_LIST.length; i++) {
      const { angle, spec } = RAMP_LIST[i];
      const s = Math.sin(angle);
      const c = Math.cos(angle);
      const radial = lx * s + lz * c;
      const lateral = lx * c - lz * s;
      const [rOuter, yOuter] = spec.outer;
      const [rInner, yInner] = spec.inner;
      if (lateral > -spec.halfWidth - 0.25 && lateral < spec.halfWidth + 0.25 && radial >= rInner && radial <= rOuter) {
        const t = (radial - rInner) / (rOuter - rInner);
        return lerp(yInner, yOuter, t);
      }
    }
    const r = Math.hypot(lx, lz);
    if (r < K.upperIn) return K.C;
    if (r < K.midIn) return K.U;
    if (r < K.lowerIn) return K.M;
    if (r < K.radius) return K.L;
    return K.B;
  }

  inKeep(lx, lz) {
    return Math.abs(lx) <= K.inW && Math.abs(lz) <= K.inD;
  }

  inDungeon(lx, lz) {
    return Math.abs(lx) <= K.dunW - 0.05 && lz >= K.dunNorth + 0.05 && lz <= K.dunSouth - 0.3;
  }

  inDungeonShaft(lx, lz) {
    return lx >= K.dunStairX0 - 0.25 && lx <= K.dunStairX1 + 0.25 && lz >= K.dunStairNorth - 0.25 && lz <= K.dunStairSouth + 0.25;
  }

  grandStairHeight(lx, lz) {
    if (Math.abs(lx) > K.stairHalf || lz < K.stairNorth || lz > K.stairSouth) return null;
    const t = (K.stairSouth - lz) / (K.stairSouth - K.stairNorth);
    return K.G + (K.F2 - K.G) * t;
  }

  dungeonStairHeight(lx, lz) {
    if (lx < K.dunStairX0 || lx > K.dunStairX1 || lz < K.dunStairNorth || lz > K.dunStairSouth) return null;
    const t = (K.dunStairSouth - lz) / (K.dunStairSouth - K.dunStairNorth);
    return K.G + (K.D - K.G) * t;
  }

  /** All walkable interior surfaces at local (lx, lz), as heights. */
  surfacesAt(lx, lz) {
    const out = [];
    const inKeep = this.inKeep(lx, lz);
    const inShaft = this.inDungeonShaft(lx, lz);
    const inDun = this.inDungeon(lx, lz);
    // Ground floor slab, cut by the dungeon stair opening.
    if (inKeep && !inShaft) out.push(K.G);
    // Upper floor slab, cut by the stairwell void.
    const inVoid = Math.abs(lx) <= K.stairHalf + 0.25 && lz >= K.stairNorth && lz <= K.upperSouth;
    if (inKeep && lz <= K.upperSouth && !inVoid) out.push(K.F2);
    // Dungeon floor.
    if (inDun) out.push(K.D);
    // Grand staircase and dungeon staircase.
    const gs = this.grandStairHeight(lx, lz);
    if (gs != null) out.push(gs);
    const ds = this.dungeonStairHeight(lx, lz);
    if (ds != null) out.push(ds);
    // Throne dais and its lower step.
    const d = THRONES.dais;
    if (lx >= d.x0 && lx <= d.x1 && lz >= d.z0 && lz <= d.z1) out.push(d.y);
    if (lx >= 8.4 && lx <= 13.6 && lz > d.z1 && lz <= d.z1 + 0.55) out.push(K.G + 0.25);
    return out;
  }

  /**
   * World ground height. Without `refY`, terrain levels and ramps are used
   * (and the keep's ground floor inside the footprint). With `refY` (player
   * feet, camera target) the highest surface within one step above `refY` wins,
   * so upper floor, dungeon and stairs all resolve cleanly.
   */
  heightAtWorld(x, z, refY = null) {
    const lx = x - K.x;
    const lz = z - K.z;
    const out = this.outdoorHeight(lx, lz);
    const keep = this.inKeep(lx, lz);
    if (refY == null) {
      if (keep) {
        // Ground floor; over the dungeon stair opening follow the stair down.
        const ds = this.dungeonStairHeight(lx, lz);
        if (this.inDungeonShaft(lx, lz) && ds != null) return ds;
        const d = THRONES.dais;
        if (lx >= d.x0 && lx <= d.x1 && lz >= d.z0 && lz <= d.z1) return d.y;
        return K.G;
      }
      return out;
    }
    // Dungeon staircase: the ramp always wins while the walker is on it.
    const ds = this.dungeonStairHeight(lx, lz);
    if (ds != null && refY >= K.D - 0.6 && refY <= K.G + 1.8) return ds;
    if (keep) {
      // Below ground level inside the keep footprint: dungeon band.
      if (refY < K.G - 0.5) {
        return this.inDungeon(lx, lz) ? K.D : out;
      }
      // Grand staircase ramp.
      const gs = this.grandStairHeight(lx, lz);
      if (gs != null && Math.abs(lx) <= K.stairHalf && refY >= K.G - 0.55 && refY <= K.F2 + 1.8) {
        return gs;
      }
      // Keep floors at ground or upper level. Outdoor terrace heights never
      // act as a phantom floor inside the keep.
      const limit = refY + 0.7;
      let best = -Infinity;
      // Ground slab (open only where the dungeon stair ramp cuts it).
      if (ds == null && K.G <= limit) best = K.G;
      // Upper slab (cut by the stairwell void).
      const inVoid = Math.abs(lx) <= K.stairHalf + 0.25 && lz >= K.stairNorth && lz <= K.upperSouth;
      if (lz <= K.upperSouth && !inVoid && K.F2 <= limit && K.F2 > best) best = K.F2;
      // Throne dais and its lower step.
      const d = THRONES.dais;
      if (lx >= d.x0 && lx <= d.x1 && lz >= d.z0 && lz <= d.z1 && d.y <= limit && d.y > best) best = d.y;
      if (lx >= 8.4 && lx <= 13.6 && lz > d.z1 && lz <= d.z1 + 0.55) {
        const step = K.G + 0.25;
        if (step <= limit && step > best) best = step;
      }
      return best > -1e8 ? best : K.G;
    }
    return out;
  }

  /** Headroom for the camera (world coords). Infinity outside. */
  ceilingAtWorld(x, z, refY = null) {
    const lx = x - K.x;
    const lz = z - K.z;
    const foot = refY == null ? K.G : refY;
    const inside = Math.abs(lx) <= K.inW + 0.15 && Math.abs(lz) <= K.inD + 0.15;
    const shaft = lx >= K.dunStairX0 - 0.5 && lx <= K.dunStairX1 + 0.5 && lz >= K.dunStairNorth - 0.3 && lz <= K.dunStairSouth + 0.4;
    const voidX = Math.abs(lx) <= K.stairHalf + 0.3 && lz >= K.stairNorth - 0.1 && lz <= K.upperSouth;
    // Dungeon corridor and cells.
    const inDun =
      Math.abs(lx) <= K.dunW + 0.25 && lz >= K.dunNorth - 0.25 && lz <= K.dunSouth + 0.1;
    if (foot < K.D + 2.4) {
      if (shaft) return K.ceilF2;
      if (inDun) return K.D + K.dunCeil;
    }
    if (inside) {
      if (voidX) return K.ceilF2;
      if (foot >= K.F2 - 0.6) {
        if (lz <= K.upperSouth + 0.2) return K.ceilF2;
      }
      return K.ceilG;
    }
    // Standing on the dungeon stairs below the ground floor inside the shaft.
    if (shaft && foot < K.G - 0.2) return K.ceilF2;
    return Infinity;
  }

  /** True when the point is under the keep's roof on a real floor. */
  indoorAt(x, z, y, margin = 0) {
    const lx = x - K.x;
    const lz = z - K.z;
    const inKeep = Math.abs(lx) <= K.inW + 0.7 + margin && Math.abs(lz) <= K.inD + 0.7 + margin;
    if (inKeep && y >= K.G - 0.8) return true;
    const inDun =
      Math.abs(lx) <= K.dunW + 0.5 + margin && lz >= K.dunNorth - 0.5 - margin && lz <= K.dunSouth + 0.5;
    if (inDun && y < K.C + 0.4 && y >= K.D - 0.6) return true;
    const onShaft =
      lx >= K.dunStairX0 - 0.6 - margin && lx <= K.dunStairX1 + 0.6 + margin && lz >= K.dunStairNorth - 0.6 && lz <= K.dunStairSouth + 0.6;
    return onShaft && y >= K.D - 0.6 && y < K.C;
  }

  /** Roofed check for weather FX: strictly inside the keep or dungeon. */
  isRoofed(x, z, y) {
    return this.indoorAt(x, z, y ?? 0, -0.4);
  }

  /** Camera profile + indoor flag for a world point. */
  cameraProfile(pos) {
    if (this.indoorAt(pos.x, pos.z, pos.y, 2.4)) {
      return { indoor: true, profile: { focusHeight: 1.3, reach: 4.6, maxPitch: 0.42 } };
    }
    return { indoor: false, profile: { focusHeight: 1.3, reach: 4.6, maxPitch: 0.42 } };
  }

  /* ---------------------------------------------------------------------- */
  /*  Names                                                                  */

  locationNameWorld(x, z, y = null) {
    const lx = x - K.x;
    const lz = z - K.z;
    const r = Math.hypot(lx, lz);
    if (r > K.blendRadius && !this.indoorAt(x, z, y ?? K.G)) return null;
    const foot = y == null ? K.G : y;
    // Dungeon levels.
    if (this.inDungeon(lx, lz) && foot < K.G - 1.4) {
      return `${K.castleName} — Dungeon`;
    }
    // Castle rooms, by floor.
    const level = foot >= K.F2 - 0.9 ? 'F2' : foot >= K.G - 1.2 ? 'G' : null;
    if (level) {
      for (const room of ROOMS) {
        if (room.level !== level) continue;
        if (lx >= room.x0 && lx <= room.x1 && lz >= room.z0 && lz <= room.z1) {
          return `${K.castleName} — ${room.name}`;
        }
      }
      // Stairwell / shaft / thresholds.
      if (Math.abs(lx) <= K.stairHalf + 0.4 && lz >= K.stairNorth && lz <= K.upperSouth) {
        return `${K.castleName} — Grand Stair`;
      }
      if (this.inDungeonShaft(lx, lz)) return `${K.castleName} — Dungeon Stair`;
      if (Math.abs(lx) <= K.halfW + 0.3 && Math.abs(lz) <= K.halfD + 0.3 && lz > 0) {
        return K.castleName;
      }
    }
    // Courtyard between keep and curtain wall.
    if (r < K.upperIn - 1.2) return `${K.castleName} — Courtyard`;
    if (r < K.upperIn + 1.4) return `${K.castleName} — Curtain Wall`;
    if (r < K.midIn) return 'Upper Ring — Noble Quarter';
    if (r < K.midIn + 1.4) return 'Terrace Steps';
    if (r < K.lowerIn) return 'Middle Ring — Market Ward';
    if (r < K.lowerIn + 1.4) return 'Terrace Steps';
    if (r < K.radius - 1.3) return 'Lower Ring — Beggars’ Row';
    if (r < K.radius + 1.3) return 'Crownmere — City Wall';
    return K.name;
  }

  /* ---------------------------------------------------------------------- */
  /*  Frame                                                                  */

  setNight(night) {
    const n = clamp(night, 0, 1);
    this._night = n;
    const level = 0.82 + 0.55 * n;
    if (this.glowMat && Math.abs(level - this._glowLevel) > 0.004) {
      this._glowLevel = level;
      this.glowMat.color.setScalar(level);
    }
  }

  applySeason(weights) {
    const winter = weights?.winter ?? 0;
    const snow = weights ? clamp(weights.winter ?? 0, 0, 1) : 0;
    this._winter = winter;
    this._snow = snow;
    for (const [bucket, mat] of Object.entries(this.materials)) {
      const w = mat.userData.snowWeight ?? 0;
      // A cool, pale multiplier nudges the exterior toward winter without
      // touching the lamp-lit interior.
      const k = 1 - snow * w * 0.05;
      mat.color.setRGB(k * 0.985, k * 0.99, Math.min(1, k * 1.03));
    }
    if (this.people) this.people.applySeason(winter);
  }

  update(dt, playerPos, hours = null) {
    if (this.people) this.people.update(dt, playerPos, hours);
  }

  snapshot() {
    return {
      name: K.name,
      center: { x: K.x, z: K.z },
      triangles: Math.round(this.info.triangles),
      meshes: this.info.meshes,
      ...(this.people ? this.people.snapshot() : {}),
    };
  }
}
