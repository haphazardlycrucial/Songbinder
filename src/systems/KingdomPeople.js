/**
 * KingdomPeople — the residents of Crownmere.
 *
 * Every role from KingdomModels is drawn with one InstancedMesh. Each person
 * follows a fixed cross-country route (a promenade arc in a ring, a patrol in
 * the keep, a cell or a stable loop) and asks the kingdom for the floor under
 * their feet every step, so stairs, upper rooms, the dungeon and the terraces
 * all resolve from the analytic walk surfaces. Royalty sit on the thrones; a
 * few guards, cooks and the minstrel hold their posts with a gentle idle sway.
 */
import * as THREE from 'three';
import { TAU } from '../core/MathUtils.js';
import {
  KINGDOM as K,
  THRONES,
  CITY_PLAN,
  DUNGEON_CELLS,
  polar,
  DEG,
} from '../world/KingdomData.js';
import { rotated } from '../world/KingdomGeo.js';
import { KINGDOM_ROLES, kingdomPersonGeometry } from '../entities/KingdomModels.js';

const DRAW_DIST2 = 125 * 125;

function rand(p) {
  p.seed = (Math.imul(p.seed, 1664525) + 1013904223) >>> 0;
  return p.seed / 4294967296;
}

function turnToward(current, target, t) {
  let d = (target - current) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return current + d * Math.min(1, t);
}

/** Points along a circular arc of a ring (local kingdom coords). */
function arc(centerDeg, radius, spanDeg, steps = 4, wobble = 0) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const a = (centerDeg - spanDeg + 2 * spanDeg * u) * DEG;
    const r = radius + wobble * Math.sin(u * Math.PI * 2);
    pts.push(polar(r, a));
  }
  return pts;
}

/** Closed circle in local coordinates. */
function circle(cx, cz, r, n = 8, reverse = false) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = ((reverse ? -1 : 1) * (i / n) * Math.PI * 2) + (reverse ? Math.PI : 0);
    pts.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r });
  }
  return pts;
}

export class KingdomPeople {
  constructor(parent, kingdom) {
    this.parent = parent;
    this.kingdom = kingdom;
    this.list = [];
    this.counts = {};
    this.zoneCounts = {};
    this.meshes = {};
    this.time = 0;
    this._dummy = new THREE.Object3D();
    let seed = 0x51c0ffee;
    const rng = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const add = (role, zone, data) => {
      const slot = this.counts[role] ?? 0;
      this.counts[role] = slot + 1;
      this.zoneCounts[zone] = (this.zoneCounts[zone] ?? 0) + 1;
      const p = {
        role,
        zone,
        slot,
        seed: (Math.floor(rng() * 0x7fffffff) + 17) >>> 0,
        phase: rng() * TAU,
        swaySpeed: 0.4 + rng() * 0.4,
        scale: 1,
        ...data,
      };
      this.list.push(p);
      return p;
    };

    const addStatic = (role, zone, x, z, opt = {}) => {
      const scale = opt.scale ?? 0.94 + rng() * 0.09;
      const y = opt.y ?? this._levelY(x, z, opt.refY ?? null);
      return add(role, zone, {
        kind: 'static',
        x,
        z,
        y,
        yaw: opt.yaw ?? 0,
        baseYaw: opt.yaw ?? 0,
        sway: opt.sway ?? 0.035,
        swaySpeed: opt.swaySpeed ?? 0.5 + rng() * 0.5,
        scale,
        seated: !!opt.seated,
      });
    };

    const addRoute = (role, zone, points, opt = {}) => {
      const n = points.length;
      const closed = !!opt.closed;
      let target;
      let from;
      let f;
      if (closed) {
        target = Math.floor(rng() * n) % n;
        from = (target - 1 + n) % n;
        f = rng();
      } else {
        target = 1 + (Math.floor(rng() * (n - 1)) % (n - 1));
        from = target - 1;
        f = rng() * 0.85;
      }
      const a = points[from];
      const b = points[target];
      const x = a.x + (b.x - a.x) * f;
      const z = a.z + (b.z - a.z) * f;
      const y = this._levelY(x, z, opt.refY ?? null);
      const speed = opt.speed ?? 0.95;
      const pause = opt.pause ?? 0.5;
      const endPause = opt.endPause ?? 1.8;
      return add(role, zone, {
        kind: 'route',
        route: points,
        closed,
        target,
        dir: 1,
        x,
        z,
        y,
        yaw: Math.atan2(b.x - x, b.z - z),
        scale: opt.scale ?? 0.94 + rng() * 0.1,
        speed: speed * (0.9 + rng() * 0.2),
        pause,
        endPause,
        wait: pause * rng() * 1.5,
        phase: rng() * TAU,
        refY: opt.refY ?? null,
        moving: false,
      });
    };

    /* -------------------------------------------------------------------- */
    /*  Royalty and the throne room                                         */

    const seatY = THRONES.dais.y + 0.53;
    addStatic('king', 'castle', THRONES.king.x, THRONES.king.z, {
      y: seatY,
      yaw: 0,
      seated: true,
      scale: 1.02,
      sway: 0.022,
      swaySpeed: 0.35,
    });
    addStatic('queen', 'castle', THRONES.queen.x, THRONES.queen.z, {
      y: seatY,
      yaw: 0,
      seated: true,
      scale: 0.98,
      sway: 0.026,
      swaySpeed: 0.3,
    });

    /* -------------------------------------------------------------------- */
    /*  Royal guard: 12 in the castle, 3 in the upper ring                  */

    // Foyer pair flanking the inner doors.
    addStatic('royal_guard', 'castle', -2.4, 21.9, { yaw: 0, sway: 0.025 });
    addStatic('royal_guard', 'castle', 2.4, 21.9, { yaw: 0, sway: 0.025 });
    // Throne dais pair and the two guards at the foot of the steps.
    addStatic('royal_guard', 'castle', 8.1, -2.0, { yaw: 0, sway: 0.025 });
    addStatic('royal_guard', 'castle', 13.9, -2.0, { yaw: 0, sway: 0.025 });
    addStatic('royal_guard', 'castle', 7.7, 3.2, { yaw: 0, sway: 0.025 });
    addStatic('royal_guard', 'castle', 14.3, 3.2, { yaw: 0, sway: 0.025 });
    // North hall post, by the stair shaft door.
    addStatic('royal_guard', 'castle', 5.3, -10.0, { yaw: 0, sway: 0.025 });
    // Treasury patrol along the vault aisle.
    addRoute('royal_guard', 'castle', [
      { x: -12.9, z: -10.8 },
      { x: -12.9, z: -14.5 },
      { x: -12.9, z: -17.5 },
      { x: -12.9, z: -19.4 },
    ], { speed: 0.9, pause: 0.4, endPause: 2.4 });
    // Guard room patrol, checking cells and weapon racks.
    addRoute('royal_guard', 'castle', [
      { x: 11.2, z: -8.8 },
      { x: 11.45, z: -12.0 },
      { x: 11.5, z: -16.0 },
      { x: 11.7, z: -20.2 },
    ], { speed: 0.92, pause: 0.4, endPause: 1.6 });
    // Upper landing patrol.
    addRoute('royal_guard', 'castle', [
      { x: -8.5, z: -6.8 },
      { x: -3.0, z: -6.8 },
      { x: 3.0, z: -6.8 },
      { x: 8.5, z: -6.8 },
    ], { refY: K.F2, speed: 0.88, pause: 0.4, endPause: 1.8 });
    // Upper gallery sentry overlooking the stairwell.
    addStatic('royal_guard', 'castle', 2.15, -11.6, { refY: K.F2, yaw: 0, sway: 0.025 });
    // Guard climbing the grand stair on his round between foyer and landing.
    addRoute('royal_guard', 'castle', [
      { x: 2.2, z: 21.4 },
      { x: 2.0, z: 17.0 },
      { x: 1.6, z: 13.5 },
      { x: 1.6, z: 8.0 },
      { x: 1.6, z: 1.0 },
      { x: 1.6, z: -4.0 },
      { x: 1.6, z: -6.9 },
    ], { refY: K.G, speed: 0.95, pause: 0.3, endPause: 2.6 });
    // Three guards walking the carriage lane of the upper ring.
    for (const sector of [45, 135, 315]) {
      addRoute('royal_guard', 'upper', arc(sector, 38.3, 14, 4), {
        speed: 1.0,
        pause: 0.3,
        endPause: 2.2,
      });
    }

    /* -------------------------------------------------------------------- */
    /*  Servants and cooks                                                   */

    // Ballroom servant circling the dance floor.
    addRoute('servant', 'castle', [
      { x: -9.4, z: 13.6 },
      { x: -13.8, z: 13.2 },
      { x: -14.6, z: 10.6 },
      { x: -14.6, z: 6.5 },
      { x: -14.6, z: 2.6 },
      { x: -14.2, z: -0.6 },
      { x: -11.2, z: -0.9 },
      { x: -8.2, z: 0.6 },
      { x: -7.7, z: 4.0 },
      { x: -7.7, z: 8.4 },
      { x: -7.9, z: 12.2 },
    ], { closed: true, speed: 0.82, pause: 0.35 });
    // Kitchen servant carrying dishes between the tables.
    addRoute('servant', 'castle', [
      { x: 12.7, z: 20.8 },
      { x: 14.2, z: 20.1 },
      { x: 15.9, z: 20.1 },
      { x: 16.5, z: 19.2 },
    ], { speed: 0.78, pause: 0.6, endPause: 1.6 });
    // Foyer, stairs and throne room attendant.
    addRoute('servant', 'castle', [
      { x: 0.0, z: 21.0 },
      { x: 0.0, z: 19.4 },
      { x: 7.4, z: 19.4 },
      { x: 9.25, z: 18.6 },
      { x: 9.25, z: 14.0 },
      { x: 10.0, z: 8.0 },
      { x: 10.0, z: 4.4 },
      { x: 11.6, z: 3.6 },
    ], { speed: 0.84, pause: 0.45, endPause: 1.8 });
    // Landing maid with a feather duster.
    addRoute('servant', 'castle', [
      { x: -8.0, z: -6.9 },
      { x: -4.0, z: -6.55 },
      { x: 0.0, z: -6.45 },
      { x: 4.0, z: -6.55 },
      { x: 8.0, z: -6.9 },
    ], { refY: K.F2, speed: 0.72, pause: 0.9, endPause: 1.4 });
    // Upper gallery sweeper.
    addRoute('servant', 'castle', [
      { x: -1.6, z: -9.6 },
      { x: -1.6, z: -14.0 },
      { x: -1.6, z: -19.0 },
      { x: -1.6, z: -21.8 },
    ], { refY: K.F2, speed: 0.8, pause: 0.7, endPause: 1.8 });
    // Royal solar attendant.
    addRoute('servant', 'castle', [
      { x: 10.5, z: -3.6 },
      { x: 11.0, z: -0.8 },
      { x: 12.5, z: 2.0 },
      { x: 13.8, z: 4.5 },
      { x: 11.5, z: 5.8 },
    ], { refY: K.F2, speed: 0.76, pause: 0.7, endPause: 1.6 });
    // North hall and throne room usher.
    addRoute('servant', 'castle', [
      { x: 6.5, z: -10.5 },
      { x: 6.5, z: -7.0 },
      { x: 6.5, z: -1.6 },
      { x: 6.5, z: 2.4 },
      { x: 9.2, z: 4.8 },
    ], { speed: 0.84, pause: 0.4, endPause: 1.6 });
    // Cook at the range; second cook moving between the tables.
    addStatic('cook', 'castle', 16.55, 19.0, { yaw: Math.PI / 2, sway: 0.07, swaySpeed: 0.9 });
    addRoute('cook', 'castle', [
      { x: 12.7, z: 20.8 },
      { x: 13.9, z: 19.4 },
      { x: 15.4, z: 18.4 },
      { x: 16.0, z: 17.5 },
    ], { speed: 0.8, pause: 0.7, endPause: 1.8 });

    /* -------------------------------------------------------------------- */
    /*  Court and ballroom                                                   */

    addStatic('minstrel', 'castle', -14.4, -1.7, { yaw: 0, sway: 0.1, swaySpeed: 1.6 });

    // Castle nobleman: dancer at the ball and a courtier walking the hall.
    addRoute('nobleman', 'castle', circle(-11.1, 5.2, 2.3, 8, false), {
      closed: true,
      speed: 0.72,
      pause: 0.1,
      scale: 1.0,
    });
    addRoute('nobleman', 'castle', [
      { x: -10.2, z: 14.0 },
      { x: -9.8, z: 10.2 },
      { x: -8.0, z: 8.0 },
      { x: -7.9, z: 4.0 },
      { x: -8.6, z: 0.2 },
      { x: -6.5, z: -2.8 },
    ], { speed: 0.78, pause: 0.5, endPause: 1.8 });
    addRoute('nobleman', 'castle', [
      { x: -7.0, z: -7.45 },
      { x: -2.0, z: -7.3 },
      { x: 2.5, z: -7.3 },
      { x: 7.0, z: -7.45 },
    ], { refY: K.F2, speed: 0.78, pause: 0.5, endPause: 1.8 });

    // Castle noblewomen: dancer, throne room lady and a lady of the solar.
    addRoute('noblewoman', 'castle', circle(-11.1, 5.2, 2.3, 8, true), {
      closed: true,
      speed: 0.7,
      pause: 0.1,
      scale: 0.97,
    });
    addRoute('noblewoman', 'castle', [
      { x: 6.2, z: 6.5 },
      { x: 6.2, z: 11.0 },
      { x: 12.6, z: 11.0 },
      { x: 12.6, z: 6.5 },
    ], { closed: true, speed: 0.68, pause: 0.6, scale: 0.97 });
    addRoute('noblewoman', 'castle', [
      { x: 10.5, z: -7.4 },
      { x: 10.5, z: -5.8 },
      { x: 10.5, z: -3.5 },
      { x: 11.2, z: -0.8 },
      { x: 12.8, z: 3.4 },
    ], { refY: K.F2, speed: 0.7, pause: 0.7, endPause: 1.8, scale: 0.96 });

    /* -------------------------------------------------------------------- */
    /*  Nobles of the upper ring: 10 lords and 12 ladies on the carriage lane */

    const upperLordPlan = [
      [45, 4], [135, 3], [315, 3],
    ];
    let li = 0;
    for (const [sector, count] of upperLordPlan) {
      for (let i = 0; i < count; i++, li++) {
        addRoute('nobleman', 'upper', arc(
          sector + ((i - 1) * 2.4),
          37.85 + (li % 3) * 0.38,
          11 + ((li * 3) % 5),
          4,
          0.12
        ), {
          speed: 0.8 + (li % 4) * 0.07,
          pause: 0.7,
          endPause: 2.4,
          scale: 0.97 + (li % 3) * 0.02,
        });
      }
    }
    const upperLadyPlan = [
      [45, 5], [135, 4], [315, 3],
    ];
    let wi = 0;
    for (const [sector, count] of upperLadyPlan) {
      for (let i = 0; i < count; i++, wi++) {
        addRoute('noblewoman', 'upper', arc(
          sector + ((i - 1) * 2.1),
          38.0 + (wi % 3) * 0.36,
          10.5 + ((wi * 2) % 5),
          4,
          0.1
        ), {
          speed: 0.72 + (wi % 4) * 0.06,
          pause: 0.9,
          endPause: 2.6,
          scale: 0.95 + (wi % 4) * 0.015,
        });
      }
    }

    /* -------------------------------------------------------------------- */
    /*  Middle ring: merchants, artisans and townsfolk                       */

    for (let s = 0; s < 4; s++) {
      const sector = CITY_PLAN.sectors[s];
      for (let i = 0; i < 3; i++) {
        const idx = s * 3 + i;
        addRoute('merchant', 'mid', arc(
          sector + (i - 1) * 3.0,
          64.9 + i * 0.55,
          11 + ((s + i * 2) % 5),
          4,
          0.14
        ), {
          speed: 0.82 + ((s + i) % 4) * 0.06,
          pause: 0.8,
          endPause: 2.4,
        });
      }
      for (let i = 0; i < 3; i++) {
        const idx = s * 3 + i;
        addRoute('artisan', 'mid', arc(
          sector + (i - 1) * 3.2,
          64.6 + i * 0.7,
          10.5 + ((s * 2 + i) % 5),
          4,
          0.12
        ), {
          speed: 0.86 + ((s + i) % 3) * 0.07,
          pause: 0.6,
          endPause: 1.6,
        });
      }
    }
    const townsfolk = [
      { role: 'townsman', counts: [3, 3, 2, 2] },
      { role: 'townswoman', counts: [2, 3, 2, 3] },
    ];
    for (const { role, counts } of townsfolk) {
      let idx = 0;
      for (let s = 0; s < 4; s++) {
        for (let i = 0; i < counts[s]; i++, idx++) {
          const sector = CITY_PLAN.sectors[s];
          const female = role === 'townswoman';
          addRoute(role, 'mid', arc(
            sector + (((idx + (female ? 1 : 0)) % 3) - 1) * 3.5,
            (female ? 65.1 : 65.0) + (idx % 4) * 0.38,
            (female ? 11 : 12) + ((idx * (female ? 3 : 1)) % 5),
            4,
            0.12
          ), {
            speed: female ? 0.76 + (idx % 4) * 0.06 : 0.88 + (idx % 3) * 0.08,
            pause: 0.7,
            endPause: female ? 2.2 : 1.8,
            scale: female ? 0.94 + (idx % 3) * 0.015 : 0.96 + (idx % 4) * 0.015,
          });
        }
      }
    }

    /* -------------------------------------------------------------------- */
    /*  Lower ring: poor men, poor women and children (crowded)              */

    for (let idx = 0; idx < 20; idx++) {
      const sector = CITY_PLAN.sectors[idx % 4];
      addRoute('poor_man', 'lower', arc(
        sector + ((idx % 5) - 2) * 2.2,
        88.8 + (idx % 4) * 0.8,
        9 + (idx % 6),
        4,
        0.16
      ), {
        speed: 0.58 + (idx % 4) * 0.07,
        pause: 0.8,
        endPause: 1.6 + (idx % 3) * 0.7,
        scale: 0.93 + (idx % 5) * 0.018,
      });
    }
    for (let idx = 0; idx < 20; idx++) {
      const sector = CITY_PLAN.sectors[idx % 4];
      addRoute('poor_woman', 'lower', arc(
        sector + (((idx + 2) % 5) - 2) * 2.2,
        89.0 + ((idx + 1) % 4) * 0.78,
        8.5 + ((idx * 2) % 6),
        4,
        0.14
      ), {
        speed: 0.56 + (idx % 4) * 0.06,
        pause: 0.9,
        endPause: 1.8 + (idx % 3) * 0.6,
        scale: 0.92 + (idx % 5) * 0.018,
      });
    }
    const childPlan = [4, 5, 4, 5];
    let ci = 0;
    for (let s = 0; s < 4; s++) {
      const sector = CITY_PLAN.sectors[s];
      for (let j = 0; j < childPlan[s]; j++, ci++) {
        if (j % 2 === 0) {
          // Group game: a tight ring of running children on the lane.
          const centre = polar(90.0 + (j % 3) * 0.5, (sector + (Math.floor(j / 2) - 1) * 4.2) * DEG);
          addRoute('poor_child', 'lower', circle(
            centre.x,
            centre.z,
            1.5 + (j % 3) * 0.25,
            6,
            (ci % 2) === 0
          ), {
            closed: true,
            speed: 1.25 + (j % 4) * 0.12,
            pause: 0.12,
            scale: 0.92 + (ci % 5) * 0.035,
          });
        } else {
          addRoute('poor_child', 'lower', arc(
            sector + ((j - 1.5) * 2.6),
            88.6 + (j % 4) * 0.8,
            7 + (j % 5),
            3,
            0.12
          ), {
            speed: 1.12 + (j % 4) * 0.15,
            pause: 0.25,
            endPause: 0.5,
            scale: 0.9 + (ci % 5) * 0.04,
          });
        }
      }
    }

    /* -------------------------------------------------------------------- */
    /*  Royal stable: three handlers in the paddock                          */

    const stableSpec = CITY_PLAN.stable;
    const stableAngle = stableSpec.angle * DEG;
    const stableBase = polar(stableSpec.radius, stableAngle);
    const stableRy = stableAngle + Math.PI;
    const pen = (lx, lz) => rotated(stableBase.x, stableBase.z, stableRy, lx, lz);

    addRoute('stablehand', 'stable', [
      pen(0.9, 4.8), pen(0.7, 6.7), pen(1.1, 9.0), pen(0.8, 10.5),
    ], { speed: 0.86, pause: 0.9, endPause: 1.8 });
    addRoute('stablehand', 'stable', [
      pen(1.7, 6.2), pen(1.7, 8.8), pen(1.5, 10.4),
    ], { speed: 0.84, pause: 0.8, endPause: 2.0 });
    const post = pen(0.3, 5.0);
    addStatic('stablehand', 'stable', post.x, post.z, {
      yaw: stableRy + 0.4,
      sway: 0.06,
      swaySpeed: 0.7,
    });

    /* -------------------------------------------------------------------- */
    /*  Dungeon: four prisoners in the two open cells                        */

    const openCell = (id) => DUNGEON_CELLS.find((c) => c.id === id).rect;
    const s2 = openCell('s2');
    const s4 = openCell('s4');
    addStatic('prisoner', 'dungeon', s2.x0 + 1.1, s2.z0 + 2.0, {
      refY: K.D, yaw: 0.35, sway: 0.06, swaySpeed: 0.5,
    });
    addRoute('prisoner', 'dungeon', [
      { x: s2.x1 - 1.2, z: s2.z0 + 1.3 },
      { x: s2.x1 - 1.2, z: s2.z1 - 1.2 },
      { x: s2.x0 + 1.5, z: s2.z1 - 1.2 },
    ], { refY: K.D, speed: 0.46, pause: 1.1, endPause: 2.6 });
    addStatic('prisoner', 'dungeon', s4.x1 - 1.0, s4.z0 + 1.6, {
      refY: K.D, yaw: -0.4, sway: 0.05, swaySpeed: 0.45,
    });
    addRoute('prisoner', 'dungeon', [
      { x: s4.x0 + 1.2, z: s4.z0 + 1.2 },
      { x: s4.x0 + 1.2, z: s4.z1 - 1.2 },
      { x: s4.x1 - 1.8, z: s4.z1 - 1.2 },
    ], { refY: K.D, speed: 0.44, pause: 1.2, endPause: 2.8 });

    this._buildMeshes();
  }

  /**
   * Floor height for a local point. Stair ramps win while the person is on
   * them; everything else (terraces, castle floors, dais, dungeon) comes from
   * the kingdom's analytic walk surfaces with the last height as reference.
   */
  _levelY(lx, lz, prevY) {
    const k = this.kingdom;
    const gs = k.grandStairHeight(lx, lz);
    if (
      gs != null &&
      Math.abs(lx) <= K.stairHalf + 0.05 &&
      prevY != null &&
      prevY >= K.G - 0.4 &&
      prevY <= K.F2 + 0.4
    ) {
      return gs;
    }
    const ds = k.dungeonStairHeight(lx, lz);
    if (
      ds != null &&
      prevY != null &&
      prevY >= K.D - 0.4 &&
      prevY <= K.G + 0.4
    ) {
      return ds;
    }
    return k.heightAtWorld(K.x + lx, K.z + lz, prevY);
  }

  _buildMeshes() {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.material = material;
    const dummy = this._dummy;
    dummy.position.set(0, -999, 0);
    dummy.scale.setScalar(0.001);
    dummy.updateMatrix();
    for (const role of KINGDOM_ROLES) {
      const count = this.counts[role] ?? 0;
      if (!count) continue;
      const mesh = new THREE.InstancedMesh(kingdomPersonGeometry(role), material, count);
      mesh.name = `kingdom-people-${role}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      for (let i = 0; i < count; i++) mesh.setMatrixAt(i, dummy.matrix);
      mesh.instanceMatrix.needsUpdate = true;
      this.parent.add(mesh);
      this.meshes[role] = mesh;
    }
  }

  _arrive(p) {
    const n = p.route.length;
    let endpoint = false;
    if (p.closed) {
      p.target = (p.target + 1) % n;
    } else {
      if (p.target >= n - 1) {
        p.dir = -1;
        endpoint = true;
      } else if (p.target <= 0) {
        p.dir = 1;
        endpoint = true;
      }
      p.target += p.dir;
    }
    p.wait = p.pause * (0.4 + rand(p) * 1.4) + (endpoint ? p.endPause : 0);
  }

  _walk(p, dt) {
    if (p.wait > 0) {
      p.wait -= dt;
      p.moving = false;
      return;
    }
    const target = p.route[p.target];
    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const dist = Math.hypot(dx, dz);
    const step = p.speed * dt;
    if (dist <= Math.max(step, 0.02)) {
      p.x = target.x;
      p.z = target.z;
      p.y = this._levelY(p.x, p.z, p.y);
      this._arrive(p);
      p.moving = false;
      return;
    }
    const nx = dx / dist;
    const nz = dz / dist;
    p.x += nx * step;
    p.z += nz * step;
    p.y = this._levelY(p.x, p.z, p.y);
    p.yaw = turnToward(p.yaw, Math.atan2(dx, dz), dt * 7);
    p.phase += dt * (4.2 + p.speed * 1.7);
    p.moving = true;
  }

  update(dt, playerPos) {
    this.time += dt;
    const px = playerPos ? playerPos.x : 1e9;
    const pz = playerPos ? playerPos.z : 1e9;
    const dummy = this._dummy;
    const dirty = new Set();
    const KX = K.x;
    const KZ = K.z;

    for (const p of this.list) {
      let bob = 0;
      let tilt = 0;
      if (p.kind === 'route') {
        this._walk(p, dt);
        if (p.moving) {
          bob = Math.abs(Math.sin(p.phase)) * 0.05;
          tilt = Math.sin(p.phase) * 0.03;
        }
      } else {
        p.yaw = p.baseYaw + Math.sin(this.time * p.swaySpeed + p.phase) * p.sway;
      }

      const wx = KX + p.x;
      const wz = KZ + p.z;
      const ddx = wx - px;
      const ddz = wz - pz;
      if (ddx * ddx + ddz * ddz < DRAW_DIST2) {
        dummy.position.set(wx, p.y + (p.seated ? 0 : 0.012 + bob), wz);
        dummy.rotation.set(0, p.yaw, tilt);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        this.meshes[p.role].setMatrixAt(p.slot, dummy.matrix);
        dirty.add(p.role);
        p.drawn = true;
      } else if (p.drawn) {
        dummy.position.set(0, -999, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        this.meshes[p.role].setMatrixAt(p.slot, dummy.matrix);
        dirty.add(p.role);
        p.drawn = false;
      }
    }

    for (const role of dirty) {
      this.meshes[role].instanceMatrix.needsUpdate = true;
    }
  }

  applySeason() {
    // The people keep their own clothes all year; nothing to blend here.
  }

  snapshot() {
    let moving = 0;
    for (const p of this.list) if (p.kind === 'route' && p.moving) moving++;
    return {
      people: {
        total: this.list.length,
        moving,
        byRole: { ...this.counts },
        byZone: { ...this.zoneCounts },
        meshes: Object.keys(this.meshes).length,
      },
    };
  }
}
