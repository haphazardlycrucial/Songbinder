/**
 * KingdomCity.js — the outdoor half of Crownmere: stepped ring terraces,
 * retaining walls, gates and stairs, the poor lower ring, the trading middle
 * ring, noble manors at the top and the royal stable.
 *
 * All geometry lands in the shared Batch buckets: `ground` (seasonal paving
 * and grass), `lower`, `mid`, `upper`, `castle`, `interior` and `glow`.
 * Colliders are registered against the same dimensions as the meshes.
 */
import { KINGDOM as K, RAMPS, RAMP_AXES, CITY_PLAN, DEG, polar } from './KingdomData.js';
import {
  arcWallGeometry,
  battlements,
  gableGeometry,
  ringTopGeometry,
  rotated,
  COLORS,
  pick,
} from './KingdomGeo.js';

const rr = (rng, a, b) => a + (b - a) * rng();
const THETA_GATES = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

/* -------------------------------------------------------------------------- */
/*  Ring paving and terraces                                                  */
/* -------------------------------------------------------------------------- */

function addRingTop(batch, bucket, r0, r1, y, color, segments = 72, a0 = 0, a1 = Math.PI * 2, jitter = 0.07) {
  batch.add(bucket, ringTopGeometry(r0, r1, y, a0, a1, segments), color, {}, jitter);
}

function buildRingGrounds(batch, rng) {
  // Lower ring: packed dirt and mud lanes between the shacks.
  const lower = [
    [75, 80, K.L, '#6c5d4b'],
    [80, 88, K.L + 0.004, '#796953'],
    [88, 96, K.L + 0.008, '#72624e'],
    [96, 107, K.L + 0.012, '#695a49'],
  ];
  for (const [a, b, y, c] of lower) addRingTop(batch, 'ground', a, b, y, c, 80);

  // Middle ring: clean cobbles in alternating courses.
  const mid = [
    [53.5, 60, K.M, '#9c9484'],
    [60, 65.2, K.M + 0.004, '#8f8778'],
    [65.2, 66.1, K.M + 0.008, '#a39b89'],
    [66.1, 72, K.M + 0.004, '#958d7e'],
    [72, 77.5, K.M, '#8b8374'],
  ];
  for (const [a, b, y, c] of mid) addRingTop(batch, 'ground', a, b, y, c, 80);

  // Upper ring: pale stone courts and carriage ways with dark inlaid lines.
  const upper = [
    [32.8, 39.5, K.U, '#b4b0a1'],
    [39.5, 40.1, K.U + 0.005, '#8d897e'],
    [40.1, 47.5, K.U + 0.003, '#aaa697'],
    [47.5, 52.1, K.U + 0.007, '#b8b4a5'],
    [52.1, 52.7, K.U + 0.008, '#8d897e'],
    [52.7, 56.5, K.U + 0.002, '#a8a495'],
  ];
  for (const [a, b, y, c] of upper) addRingTop(batch, 'ground', a, b, y, c, 80);

  // Castle plateau and its courtyard paving.
  addRingTop(batch, 'ground', 0, 35.5, K.C, '#bcb6a4', 64);
  addRingTop(batch, 'ground', 24.5, 31.2, K.C + 0.006, '#b3ad9c', 64);
  addRingTop(batch, 'ground', 27.6, 28.3, K.C + 0.014, '#969083', 64);
  addRingTop(batch, 'ground', 0, 5.6, K.C + 0.01, '#c6c0ae', 28);
  // A warm carpet-like paving strip from the south gate toward the keep door.
  batch.box('ground', 4.8, 0.035, 8.2, '#a5927c', 0, K.C + 0.03, 29.9);
  batch.box('ground', 0.35, 0.04, 8.2, '#c8a44b', -2.25, K.C + 0.035, 29.9);
  batch.box('ground', 0.35, 0.04, 8.2, '#c8a44b', 2.25, K.C + 0.035, 29.9);

  // Upper-ring garden lawns and formal beds. Each manor gets a green front
  // court; the rest of the ring stays stone.
  for (const m of CITY_PLAN.manors) {
    const p = polar(m.radius + 3.1, m.angle * DEG);
    const ry = m.angle * DEG + Math.PI;
    const g = batch.child();
    g.box('ground', 9.4, 0.035, 3.4, pick(['#6f8a4e', '#667f47', '#789158'], rng), 0, K.U + 0.022, 0);
    for (const sx of [-1, 1]) {
      g.box('ground', 1.1, 0.05, 3.3, '#4e6d3f', sx * 4.25, K.U + 0.04, 0);
    }
    for (let i = 0; i < 5; i++) {
      const fx = -3.4 + i * 1.7;
      g.ico('upper', 0.16, pick(COLORS.flower, rng), fx, K.U + 0.18, -0.85);
      g.ico('upper', 0.12, '#5e7d45', fx + 0.2, K.U + 0.13, -0.62);
    }
    batch.addLocal(g, { x: p.x, y: 0, z: p.z, ry });
  }

  // Stable paddock: trodden grass with a dirt patch by the stable door.
  {
    const s = CITY_PLAN.stable;
    const a = s.angle * DEG;
    const midR = (s.paddockInner + s.paddockOuter) * 0.5;
    const p = polar(midR, a);
    const ry = a + Math.PI;
    const g = batch.child();
    const len = s.paddockOuter - s.paddockInner;
    g.box('ground', 12.6, 0.035, len, '#768456', 0, K.U + 0.02, 0);
    g.box('ground', 11.2, 0.04, 2.4, '#8b7b60', 0, K.U + 0.032, len / 2 - 1.4);
    batch.addLocal(g, { x: p.x, y: 0, z: p.z, ry });
  }
}

/* -------------------------------------------------------------------------- */
/*  Curved walls and gates                                                    */
/* -------------------------------------------------------------------------- */

function addArc(batch, bucket, r, thickness, y0, y1, color, gapArc, segments = 18, jitter = 0.07) {
  for (let q = 0; q < 4; q++) {
    const t0 = THETA_GATES[q] + gapArc;
    const t1 = THETA_GATES[q] + Math.PI / 2 - gapArc;
    batch.add(bucket, arcWallGeometry(r, thickness, y0, y1, t0, t1, segments), color, {}, jitter);
  }
}

function addArcBattlements(batch, bucket, r, y, color, gapArc, opts = {}) {
  for (let q = 0; q < 4; q++) {
    battlements(batch, bucket, r, THETA_GATES[q] + gapArc, THETA_GATES[q] + Math.PI / 2 - gapArc, y, color, opts);
  }
}

function buildOuterWall(batch, collision, rng) {
  const r = K.radius;
  const thick = 2.6;
  const y0 = K.B - 1.2;
  const yTop = K.L + 6.8;
  const gapArc = 6.8 / r;
  addArc(batch, 'lower', r, thick, y0, yTop, '#8f897c', gapArc, 22);
  addArc(batch, 'lower', r, thick + 0.5, y0, K.L + 0.75, '#777269', gapArc, 22);
  addArc(batch, 'lower', r, 1.5, yTop, yTop + 0.28, '#a09a8c', gapArc, 22);
  addArcBattlements(batch, 'lower', r + 1.05, yTop + 0.28, '#7e796f', gapArc, {
    step: 2.35,
    height: 0.92,
    width: 1.2,
    depth: 0.58,
  });
  // Small buttresses break up the long curtain.
  for (let q = 0; q < 4; q++) {
    const t0 = THETA_GATES[q] + gapArc;
    const t1 = t0 + Math.PI / 2 - gapArc * 2;
    for (let i = 1; i <= 4; i++) {
      const th = t0 + ((t1 - t0) * i) / 5;
      const x = Math.cos(th) * (r + 1.42);
      const z = Math.sin(th) * (r + 1.42);
      batch.box('lower', 0.8, 3.6, 0.65, '#7b766c', x, K.L + 2.0, z, { ry: -th });
    }
  }
  collision.addRing({
    x: K.x,
    z: K.z,
    inner: r - thick * 0.5 - 0.2,
    outer: r + thick * 0.5 + 0.2,
    doors: THETA_GATES,
    doorHalfWidth: 3.55 / r,
    top: yTop + 1.2,
    bottom: y0,
  });

  // Diagonal guard towers along the outer curtain.
  for (const deg of [45, 135, 225, 315]) {
    const p = polar(r, deg * DEG);
    const t = batch.child();
    t.cyl('lower', 2.9, 3.25, 11.6, 10, '#8e897d', 0, y0 + 5.8, 0);
    t.cyl('lower', 3.35, 3.35, 0.55, 10, '#a19b8d', 0, yTop - 0.2, 0);
    t.cyl('lower', 3.15, 3.15, 0.3, 10, '#767168', 0, y0 + 3.2, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      t.box('lower', 0.95, 0.85, 0.55, '#7d786e', Math.cos(a) * 2.92, yTop + 0.5, Math.sin(a) * 2.92, { ry: -a });
    }
    t.cone('lower', 2.35, 3.1, 8, '#48576b', 0, yTop + 2.45, 0);
    t.cyl('lower', 0.06, 0.06, 0.9, 5, '#c8a44b', 0, yTop + 4.35, 0);
    t.ico('lower', 0.16, '#d9b75a', 0, yTop + 4.82, 0);
    const gx = K.x + p.x;
    const gz = K.z + p.z;
    batch.addLocal(t, { x: p.x, z: p.z });
    collision.addCircle(gx, gz, 3.35, 'kingdom-wall');
  }
}

function gateTower(b, bucket, x, z, y0, yTop, w, opts = {}) {
  const body = opts.body ?? '#969083';
  const trim = opts.trim ?? '#7d786f';
  const roof = opts.roof ?? '#44546b';
  const accent = opts.accent ?? '#c8a44b';
  b.box(bucket, w + 0.5, 1.2, w + 0.5, trim, x, y0 + 0.6, z);
  b.box(bucket, w, yTop - y0, w, body, x, (y0 + yTop) / 2, z);
  b.box(bucket, w + 0.56, 0.42, w + 0.56, trim, x, y0 + 3.1, z);
  b.box(bucket, w + 0.55, 0.5, w + 0.55, '#a8a294', x, yTop - 0.1, z);
  b.box(bucket, w + 0.8, 0.28, w + 0.8, trim, x, yTop + 0.34, z);
  // Corner merlons.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box(bucket, w * 0.3, 0.85, w * 0.3, body, x + sx * w * 0.38, yTop + 0.85, z + sz * w * 0.38);
    }
  }
  if (opts.roofed !== false) {
    b.cone(bucket, w * 0.78, w * 0.92, 8, roof, x, yTop + 0.45 + w * 0.46, z);
    b.cyl(bucket, 0.06, 0.06, 1.15, 5, accent, x, yTop + 0.55 + w * 0.92 + 0.35, z);
    b.ico(bucket, 0.16, accent, x, yTop + 0.6 + w * 0.92 + 0.9, z);
  }
  // Slit windows front and back, one of them lit.
  for (const sz of [-1, 1]) {
    const faceZ = z + sz * (w / 2 + 0.02);
    b.box(bucket, 0.34, 1.05, 0.08, '#2b2926', x, yTop - 2.2, faceZ);
    b.box(bucket, 0.22, 0.78, 0.1, '#ffd58a', x, yTop - 2.2, faceZ + sz * 0.02);
  }
}

function buildOuterGatehouses(batch, collision, rng) {
  const r = K.radius;
  for (const a of K.gateAngles) {
    const p = polar(r, a);
    const g = batch.child();
    const y0 = K.B - 0.8;
    const towerTop = K.L + 9.7;
    // Flanking towers, set clear of the 6.2 m stair.
    for (const side of [-1, 1]) {
      gateTower(g, 'lower', side * 5.2, 0, y0, towerTop, 3.9, {
        roof: '#43536a',
        accent: '#d2ae4e',
      });
      // Banner on the outward face (+Z local).
      banner(g, 'lower', side * 5.2, towerTop - 0.3, 2.12, 0, 1.25, 3.1, '#7a1f2d', '#d2ae4e');
      // Lit lantern over the arch.
      g.box('glow', 0.3, 0.55, 0.08, '#ffd58a', side * 3.65, K.L + 4.35, 1.35);
      g.box('lower', 0.42, 0.1, 0.2, '#3a3530', side * 3.65, K.L + 4.72, 1.34);
    }
    // Arch / bridge over the opening. The walkable stair passes underneath.
    g.box('lower', 7.2, 1.75, 2.1, '#8e887b', 0, K.L + 5.95, 0);
    g.box('lower', 7.7, 0.3, 2.4, '#777269', 0, K.L + 6.92, 0);
    for (let i = -3; i <= 3; i += 2) {
      g.box('lower', 0.85, 0.8, 0.6, '#9a9486', i * 1.05, K.L + 7.45, 0.9);
      g.box('lower', 0.85, 0.8, 0.6, '#9a9486', i * 1.05, K.L + 7.45, -0.9);
    }
    // Keystone crest.
    g.box('lower', 1.0, 1.15, 0.25, '#c8a44b', 0, K.L + 6.2, 1.12);
    g.box('lower', 0.55, 0.55, 0.28, '#7a1f2d', 0, K.L + 6.2, 1.15, { rz: Math.PI / 4 });
    // Raised portcullis teeth hanging in the upper arch.
    for (let i = -3; i <= 3; i++) {
      g.box('lower', 0.1, 1.55, 0.12, '#4a4e52', i * 0.68, K.L + 4.45, 0.55);
      g.box('lower', 0.17, 0.25, 0.17, '#4a4e52', i * 0.68, K.L + 3.62, 0.55);
    }
    g.box('lower', 4.8, 0.11, 0.14, '#55595d', 0, K.L + 4.25, 0.55);
    g.box('lower', 4.8, 0.11, 0.14, '#55595d', 0, K.L + 4.92, 0.55);

    batch.addLocal(g, { x: p.x, z: p.z, ry: a });
    // Tower colliders.
    for (const side of [-1, 1]) {
      const lx = side * 5.2;
      const wp = rotated(p.x, p.z, a, lx, 0);
      collision.addObb(K.x + wp.x, K.z + wp.z, 2.2, 2.2, a, 'kingdom-gate', true, towerTop + 5, y0);
    }
  }
}

function buildRetainingWalls(batch, collision, rng) {
  // Lower -> middle retaining wall.
  {
    const r = K.lowerIn;
    const thick = 2.4;
    const y0 = K.L - 0.2;
    const yTop = K.M + 0.95;
    const gap = 3.55 / r;
    addArc(batch, 'lower', r, thick, y0, yTop, '#8b8578', gap, 16);
    addArc(batch, 'lower', r, thick + 0.35, y0, yTop + 0.2, '#9d9788', gap, 16);
    addArcBattlements(batch, 'lower', r, yTop + 0.2, '#817c71', gap, {
      step: 2.6,
      height: 0.72,
      width: 1.25,
      depth: 0.5,
    });
    collision.addRing({
      x: K.x,
      z: K.z,
      inner: r - thick * 0.5 - 0.2,
      outer: r + thick * 0.5 + 0.2,
      doors: THETA_GATES,
      doorHalfWidth: 3.55 / r,
      top: yTop + 1.1,
      bottom: y0,
    });
  }
  // Middle -> upper retaining wall.
  {
    const r = K.midIn;
    const thick = 2.2;
    const y0 = K.M - 0.2;
    const yTop = K.U + 0.9;
    const gap = 3.55 / r;
    addArc(batch, 'mid', r, thick, y0, yTop, '#958f81', gap, 16);
    addArc(batch, 'mid', r, thick + 0.35, y0, yTop + 0.22, '#a7a192', gap, 16);
    addArcBattlements(batch, 'mid', r, yTop + 0.22, '#888377', gap, {
      step: 2.5,
      height: 0.72,
      width: 1.2,
      depth: 0.5,
    });
    collision.addRing({
      x: K.x,
      z: K.z,
      inner: r - thick * 0.5 - 0.2,
      outer: r + thick * 0.5 + 0.2,
      doors: THETA_GATES,
      doorHalfWidth: 3.55 / r,
      top: yTop + 1.1,
      bottom: y0,
    });
  }
  // Upper ring -> castle plateau: the tall outer curtain wall of the castle.
  {
    const r = K.upperIn;
    const thick = 2.4;
    const y0 = K.U - 0.3;
    const yTop = K.C + 6.9;
    const gap = 5.5 / r;
    addArc(batch, 'upper', r, thick, y0, yTop, '#a7a090', gap, 14);
    addArc(batch, 'upper', r, thick + 0.55, y0, K.U + 2.2, '#8d8779', gap, 14);
    addArc(batch, 'upper', r, 1.45, yTop, yTop + 0.28, '#b6af9e', gap, 14);
    addArcBattlements(batch, 'upper', r + 0.95, yTop + 0.28, '#928c7e', gap, {
      step: 2.25,
      height: 0.92,
      width: 1.2,
      depth: 0.58,
    });
    addArcBattlements(batch, 'upper', r - 0.95, yTop + 0.28, '#928c7e', gap, {
      step: 2.25,
      height: 0.92,
      width: 1.2,
      depth: 0.58,
    });
    collision.addRing({
      x: K.x,
      z: K.z,
      inner: r - thick * 0.5 - 0.2,
      outer: r + thick * 0.5 + 0.2,
      doors: THETA_GATES,
      doorHalfWidth: 3.75 / r,
      top: yTop + 1.3,
      bottom: y0,
    });

    // Curtain-wall corner towers.
    for (const deg of [45, 135, 225, 315]) {
      const p = polar(r, deg * DEG);
      const t = batch.child();
      const base = K.U - 0.6;
      const top = K.C + 8.6;
      t.cyl('upper', 2.55, 2.9, top - base, 10, '#aaa393', 0, (top + base) / 2, 0);
      t.cyl('upper', 3.0, 3.0, 0.5, 10, '#b9b2a1', 0, top - 0.15, 0);
      t.cyl('upper', 2.85, 2.85, 0.28, 10, '#8d8779', 0, base + 1.9, 0);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        t.box('upper', 0.92, 0.86, 0.55, '#928c7e', Math.cos(a) * 2.62, top + 0.5, Math.sin(a) * 2.62, { ry: -a });
      }
      t.cone('upper', 2.25, 3.5, 8, '#405067', 0, top + 2.6, 0);
      t.cyl('upper', 0.06, 0.06, 1.2, 5, '#d2ae4e', 0, top + 4.75, 0);
      t.ico('upper', 0.18, '#d9b75a', 0, top + 5.3, 0);
      // Lit tower window.
      t.box('glow', 0.24, 0.8, 0.08, '#ffd58a', p.x * 0.0 + 0, top - 3.1, 2.62);
      batch.addLocal(t, { x: p.x, z: p.z });
      collision.addCircle(K.x + p.x, K.z + p.z, 3.0, 'kingdom-curtain');
    }

    // Gatehouses on every cardinal axis. South (a=0) carries the royal crest.
    for (const a of K.gateAngles) {
      const p = polar(r, a);
      const g = batch.child();
      const base = K.U - 0.6;
      const top = K.C + 8.4;
      for (const side of [-1, 1]) {
        gateTower(g, 'upper', side * 4.5, 0, base, top, 3.5, {
          body: '#b0a999',
          trim: '#928c7e',
          roof: '#3f4e65',
          accent: '#d2ae4e',
        });
        banner(g, 'upper', side * 4.5, top - 0.25, 1.9, 0, 1.1, 2.9, a === 0 ? '#7a1f2d' : '#273c73', '#d2ae4e');
        g.box('glow', 0.28, 0.5, 0.08, '#ffd58a', side * 3.05, K.U + 3.8, 1.25);
        g.box('upper', 0.4, 0.1, 0.22, '#3a3530', side * 3.05, K.U + 4.16, 1.24);
      }
      g.box('upper', 5.3, 1.65, 1.9, '#a59e8e', 0, K.C + 4.95, 0);
      g.box('upper', 5.8, 0.28, 2.2, '#8f897b', 0, K.C + 5.86, 0);
      for (let i = -2; i <= 2; i += 2) {
        g.box('upper', 0.82, 0.78, 0.56, '#aaa393', i * 0.95, K.C + 6.38, 0.82);
        g.box('upper', 0.82, 0.78, 0.56, '#aaa393', i * 0.95, K.C + 6.38, -0.82);
      }
      if (a === 0) {
        g.box('upper', 1.15, 1.25, 0.25, '#d2ae4e', 0, K.C + 5.2, 1.02);
        g.box('upper', 0.62, 0.62, 0.28, '#7a1f2d', 0, K.C + 5.2, 1.05, { rz: Math.PI / 4 });
        g.box('upper', 0.16, 0.36, 0.31, '#d2ae4e', 0, K.C + 5.28, 1.08);
      }
      batch.addLocal(g, { x: p.x, z: p.z, ry: a });
      for (const side of [-1, 1]) {
        const wp = rotated(p.x, p.z, a, side * 4.5, 0);
        collision.addObb(K.x + wp.x, K.z + wp.z, 2.0, 2.0, a, 'kingdom-curtain', true, top + 4.5, base);
      }
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Stairs (walk height is analytic; these are the visible stone treads)       */
/* -------------------------------------------------------------------------- */

function buildRamp(batch, rng, spec, a, bucket, color, trim) {
  const [r0, y0] = spec.outer;
  const [r1, y1] = spec.inner;
  const p0 = polar(r0, a);
  const p1 = polar(r1, a);
  const steps = spec.steps;
  const width = spec.halfWidth * 2;
  const dx = p1.x - p0.x;
  const dz = p1.z - p0.z;
  const run = Math.hypot(dx, dz);
  const rise = y1 - y0;
  const stepRun = run / steps;
  const stepRise = rise / steps;
  const ry = a + Math.PI; // local +Z points up the stairs
  for (let i = 0; i < steps; i++) {
    const u = (i + 0.5) / steps;
    const topY = y0 + rise * u;
    const h = stepRise + 0.36;
    batch.box(bucket, width, h, stepRun + 0.06, i % 2 ? color : trim, p0.x + dx * u, topY - h / 2, p0.z + dz * u, { ry });
  }
  // Low stone cheek walls on both sides.
  const len = Math.hypot(run, rise);
  const ang = Math.atan2(rise, run);
  const mx = (p0.x + p1.x) / 2;
  const mz = (p0.z + p1.z) / 2;
  for (const side of [-1, 1]) {
    const c = rotated(mx, mz, ry, side * (spec.halfWidth + 0.23), 0);
    batch.box(bucket, 0.46, 0.42, len + 0.35, '#7f7a70', c.x, (y0 + y1) / 2 + 0.02, c.z, { rx: -ang, ry });
    for (const end of [0, 1]) {
      const ep = end ? p1 : p0;
      const pc = rotated(ep.x, ep.z, ry, side * (spec.halfWidth + 0.23), end ? 0.4 : -0.4);
      batch.box(bucket, 0.58, 1.02, 0.58, '#8d877c', pc.x, (end ? y1 : y0) + 0.5, pc.z);
      batch.ico(bucket, 0.24, '#c8a44b', pc.x, (end ? y1 : y0) + 1.2, pc.z);
    }
  }
  // A warm lantern pair halfway up the castle-side stairs.
  if (bucket === 'upper' || bucket === 'castle') {
    const ryL = ry;
    for (const side of [-1, 1]) {
      const c = rotated(mx, mz, ryL, side * (spec.halfWidth + 0.72), 0);
      batch.box(bucket, 0.16, 1.55, 0.16, '#4d4438', c.x, (y0 + y1) / 2 + 0.95, c.z);
      batch.box('glow', 0.3, 0.4, 0.3, '#ffd68d', c.x, (y0 + y1) / 2 + 1.88, c.z);
      batch.box(bucket, 0.4, 0.09, 0.4, '#3f3a33', c.x, (y0 + y1) / 2 + 2.12, c.z);
    }
  }
}

function buildAllRamps(batch, rng) {
  for (const a of RAMP_AXES) {
    buildRamp(batch, rng, RAMPS.gate, a, 'lower', '#9c9483', '#948c7c');
    buildRamp(batch, rng, RAMPS.lowerMid, a, 'lower', '#a39c8c', '#999282');
    buildRamp(batch, rng, RAMPS.midUpper, a, 'mid', '#b2ab9b', '#a8a191');
    buildRamp(batch, rng, RAMPS.upperPlateau, a, 'upper', '#c0b9a7', '#b6af9d');
  }
}

function buildRingGateDecor(batch, collision, rng) {
  // Lamp obelisks and banners at the retaining-wall openings.
  const configs = [
    { r: K.lowerIn, base: K.M, bucket: 'lower', accent: '#b06a3d' },
    { r: K.midIn, base: K.U, bucket: 'mid', accent: '#3f5d7a' },
  ];
  for (const c of configs) {
    for (const a of K.gateAngles) {
      const p = polar(c.r, a);
      const g = batch.child();
      for (const side of [-1, 1]) {
        const lx = side * 4.15;
        const wp = rotated(p.x, p.z, a, lx, 0);
        g.box(c.bucket, 0.62, 1.05, 0.62, '#8a8478', lx, c.base + 0.52, 0);
        g.box(c.bucket, 0.42, 2.7, 0.42, '#a39c8d', lx, c.base + 2.25, 0);
        g.box(c.bucket, 0.55, 0.16, 0.55, '#c8a44b', lx, c.base + 3.64, 0);
        g.box('glow', 0.3, 0.42, 0.3, '#ffd58a', lx, c.base + 3.95, 0);
        g.box(c.bucket, 0.9, 0.9, 0.9, c.bucket === 'lower' ? '#7a5f47' : '#4f5f72', lx, c.base + 4.55, 0);
        g.box(c.bucket, 1.0, 0.18, 1.0, '#c8a44b', lx, c.base + 5.08, 0);
        collision.addBox(K.x + wp.x, K.z + wp.z, 0.45, 0.45, 'kingdom-post', true, 99, c.base - 1);
      }
      batch.addLocal(g, { x: p.x, z: p.z, ry: a });
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Shared building dressing                                                  */
/* -------------------------------------------------------------------------- */

function banner(b, bucket, x, y, z, ry, w, h, color, accent) {
  b.box(bucket, w + 0.35, 0.1, 0.1, '#4b3a27', x, y, z, { ry });
  b.box(bucket, w, h, 0.07, color, x, y - h / 2, z + 0.02, { ry });
  b.box(bucket, 0.18, h, 0.085, accent, x, y - h / 2, z + 0.03, { ry });
  b.box(bucket, w * 0.52, 0.1, 0.09, accent, x, y - 0.15, z + 0.035, { ry });
  b.box(bucket, w * 0.52, 0.1, 0.09, accent, x, y - h + 0.12, z + 0.035, { ry });
  b.box(bucket, w * 0.44, w * 0.44, 0.09, accent, x, y - h * 0.48, z + 0.04, { ry, rz: Math.PI / 4 });
  // Swallow-tail points.
  for (const side of [-1, 1]) {
    b.box(bucket, w * 0.42, w * 0.42, 0.07, color, x + side * w * 0.27, y - h - 0.12, z + 0.02, { ry, rz: side * Math.PI / 4 });
  }
}

function addWindow(b, bucket, x, y, z, { w = 0.72, h = 0.95, frame = '#4b3a27', shutter = null, glow = true, ry = 0 } = {}) {
  b.box(bucket, w + 0.2, h + 0.2, 0.08, frame, x, y, z, { ry });
  b.box(bucket, w, h, 0.1, glow ? '#ffd58a' : '#2f3138', x, y, z + 0.022, { ry });
  if (glow) {
    b.box('glow', w - 0.08, h - 0.08, 0.06, '#ffd27d', x, y, z + 0.04, { ry }, 0.02);
  }
  b.box(bucket, 0.06, h, 0.11, frame, x, y, z + 0.035, { ry });
  b.box(bucket, w, 0.06, 0.11, frame, x, y, z + 0.035, { ry });
  if (shutter) {
    for (const side of [-1, 1]) {
      b.box(bucket, 0.22, h + 0.08, 0.06, shutter, x + side * (w / 2 + 0.2), y, z + 0.02, { ry });
    }
  }
}

function addDoor(b, bucket, x, y, z, w, h, color, frame, step = true, accent = '#c8a44b') {
  b.box(bucket, w + 0.26, h + 0.2, 0.1, frame, x, y + h / 2 + 0.02, z);
  b.box(bucket, w, h, 0.12, color, x, y + h / 2, z + 0.03);
  b.box(bucket, 0.07, h * 0.94, 0.14, frame, x, y + h / 2, z + 0.035);
  b.ico(bucket, 0.07, accent, x + w * 0.28, y + h * 0.52, z + 0.13);
  if (step) b.box(bucket, w + 0.5, 0.16, 0.5, '#8f897d', x, y + 0.02, z + 0.27);
}

function chimney(b, bucket, x, z, y0, h, color, capColor = '#5e5a53') {
  b.box(bucket, 0.52, h, 0.52, color, x, y0 + h / 2, z);
  b.box(bucket, 0.7, 0.16, 0.7, capColor, x, y0 + h + 0.04, z);
  b.box(bucket, 0.34, 0.3, 0.34, capColor, x, y0 + h + 0.25, z);
}

function lampPost(b, bucket, x, z, baseY, { h = 3.2, accent = '#c8a44b', color = '#5b5042', glow = '#ffd58a' } = {}) {
  b.box(bucket, 0.42, 0.38, 0.42, '#7f7a70', x, baseY + 0.19, z);
  b.box(bucket, 0.14, h, 0.14, color, x, baseY + h / 2 + 0.2, z);
  b.box(bucket, 0.38, 0.08, 0.38, accent, x, baseY + h + 0.22, z);
  b.box('glow', 0.28, 0.38, 0.28, glow, x, baseY + h + 0.48, z, {}, 0.02);
  b.box(bucket, 0.36, 0.1, 0.36, color, x, baseY + h + 0.72, z);
  b.cone(bucket, 0.26, 0.25, 4, color, x, baseY + h + 0.9, z, { ry: Math.PI / 4 });
}

/* -------------------------------------------------------------------------- */
/*  Lower ring — poor quarter                                                 */
/* -------------------------------------------------------------------------- */

function poorDwelling(b, rng, opts = {}) {
  const w = opts.w ?? rr(rng, 4.0, 5.0);
  const d = opts.d ?? rr(rng, 3.5, 4.0);
  const stories = opts.stories ?? 1;
  const storyH = stories > 1 ? 2.3 : rr(rng, 2.15, 2.55);
  const h = storyH * stories;
  const wall = pick(COLORS.poorWall, rng);
  const wall2 = pick(COLORS.poorWall, rng);
  const roof = pick(COLORS.poorRoof, rng);
  const wood = pick(COLORS.woodDark, rng);
  const patchA = pick(['#5a4f43', '#8d7c66', '#4f4640', '#766553'], rng);
  const patchB = pick(['#6b5f51', '#93826b', '#574c43'], rng);
  const bucket = 'lower';

  // Rubble foundation and walls. Upper floors lean out a little.
  b.box(bucket, w + 0.26, 0.45, d + 0.26, '#6c665c', 0, 0.08, 0);
  for (let st = 0; st < stories; st++) {
    const sw = w + (st ? 0.2 : 0);
    const sd = d + (st ? 0.1 : 0);
    const y0 = 0.3 + st * storyH;
    b.box(bucket, sw, storyH, sd, st ? wall2 : wall, 0, y0 + storyH / 2, 0);
    // Crooked exposed timbers.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        b.box(bucket, 0.16, storyH + 0.06, 0.16, wood, sx * (sw / 2 - 0.06), y0 + storyH / 2, sz * (sd / 2 - 0.06), {
          rz: rr(rng, -0.025, 0.025),
        });
      }
    }
    b.box(bucket, sw + 0.08, 0.14, sd + 0.08, wood, 0, y0 + storyH - 0.05, 0, { rz: rr(rng, -0.018, 0.018) });
    // Patched daub panels.
    const patches = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < patches; i++) {
      const front = i % 2 === 0;
      const px = rr(rng, -sw * 0.32, sw * 0.32);
      const pw = rr(rng, 0.55, 1.05);
      const ph = rr(rng, 0.42, 0.8);
      b.box(bucket, pw, ph, 0.05, i % 2 ? patchA : patchB, px, y0 + rr(rng, 0.55, storyH - 0.55), (front ? 1 : -1) * (sd / 2 + 0.025));
    }
  }
  const frontZ = d / 2 + (stories > 1 ? 0.05 : 0) + 0.03;
  // Door: plank or hanging hide.
  const doorX = rr(rng, -w * 0.2, w * 0.2);
  b.box(bucket, 1.02, 1.82, 0.08, wood, doorX, 1.25, frontZ);
  b.box(bucket, 0.78, 1.62, 0.09, opts.clothDoor ? '#6f5c4a' : '#3e3024', doorX, 1.22, frontZ + 0.025);
  b.box(bucket, 0.06, 1.6, 0.1, wood, doorX, 1.22, frontZ + 0.03);
  // Small dim windows.
  const wx = doorX > 0 ? -w * 0.28 : w * 0.28;
  if (rng() < 0.75) addWindow(b, bucket, wx, 1.52, frontZ, { w: 0.44, h: 0.46, frame: wood, glow: true });
  else b.box(bucket, 0.52, 0.42, 0.06, '#34302b', wx, 1.52, frontZ);
  // Upper windows for tenements.
  for (let st = 1; st < stories; st++) {
    const y = 0.3 + st * storyH + storyH * 0.55;
    addWindow(b, bucket, -w * 0.24, y, d / 2 + (st ? 0.05 : 0) + 0.035, { w: 0.42, h: 0.5, frame: wood, glow: rng() < 0.55 });
    addWindow(b, bucket, w * 0.24, y, d / 2 + (st ? 0.05 : 0) + 0.035, { w: 0.42, h: 0.5, frame: wood, glow: rng() < 0.55 });
  }
  // Leaning lean-to porch or store shed on one side.
  if (rng() < 0.6) {
    const side = rng() < 0.5 ? -1 : 1;
    const px = side * (w / 2 + 0.42);
    const ph = rr(rng, 1.65, 2.0);
    b.box(bucket, 0.8, 0.1, d * 0.72, roof, px, ph, 0.1, { rz: -side * 0.2 });
    b.box(bucket, 0.09, ph - 0.35, 0.09, wood, px + side * 0.3, (ph - 0.35) / 2, d * 0.28);
    b.box(bucket, 0.09, ph - 0.35, 0.09, wood, px + side * 0.3, (ph - 0.35) / 2, -d * 0.2);
    for (let i = 0; i < 2; i++) {
      b.box(bucket, 0.45, 0.45, 0.45, i ? '#7c6a52' : '#5e5142', px + side * 0.05, 0.25, -0.4 + i * 0.75, { ry: rr(rng, -0.3, 0.3) });
    }
  }
  // Sagging roof and ridge.
  const roofH = rr(rng, 1.45, 1.95);
  b.gable(bucket, w + 0.62, d + 0.62, roofH, roof, 0, 0.3 + h - 0.05, 0, { rz: rr(rng, -0.035, 0.035) });
  b.box(bucket, w + 0.7, 0.12, 0.16, wood, 0, 0.3 + h + roofH - 0.08, 0, { rz: rr(rng, -0.03, 0.03) });
  // Roof patches (a slab of newer thatch or old canvas).
  if (rng() < 0.75) {
    const side = rng() < 0.5 ? -1 : 1;
    b.box(bucket, w * 0.42, 0.09, d * 0.5, pick(['#827052', '#8b7755', '#5f5344'], rng), rr(rng, -w * 0.15, w * 0.15), 0.3 + h + roofH * 0.42, side * d * 0.25, {
      rx: side * Math.atan2(roofH, d / 2 + 0.3),
      rz: rr(rng, -0.04, 0.04),
    });
  }
  // Crooked smoke pipe or small stone chimney.
  const cx = (rng() < 0.5 ? -1 : 1) * w * 0.26;
  chimney(b, bucket, cx, -d * 0.16, 0.3 + h, roofH + rr(rng, 0.55, 0.95), rng() < 0.5 ? '#6d675d' : '#5e5345');
  return { hx: w / 2 + 0.22, hz: d / 2 + 0.42, h: h + roofH + 1.0 };
}

function buildLowerRing(batch, collision, rng) {
  const bucket = 'lower';
  let index = 0;
  const place = (angleDeg, radius, opts) => {
    const a = angleDeg * DEG;
    const p = polar(radius, a);
    const ry = a + Math.PI;
    const b = batch.child();
    const size = poorDwelling(b, rng, opts);
    // Add a little front yard clutter before placing.
    if (rng() < 0.55) {
      const cx = rr(rng, -size.hx * 0.65, size.hx * 0.65);
      b.box(bucket, 0.5, 0.5, 0.5, pick(['#6d5b45', '#54473a', '#7c684f'], rng), cx, 0.27, size.hz + 0.35, { ry: rr(rng, -0.5, 0.5) });
    }
    if (rng() < 0.45) {
      b.cyl(bucket, 0.28, 0.31, 0.7, 7, pick(['#59493a', '#6b5741'], rng), size.hx * 0.55, 0.36, size.hz + 0.28);
    }
    batch.addLocal(b, { x: p.x, z: p.z, ry });
    collision.addObb(K.x + p.x, K.z + p.z, size.hx, size.hz, ry, 'kingdom-house', true, K.L + 30, K.L - 0.5);
    index++;
  };

  for (const center of CITY_PLAN.sectors) {
    CITY_PLAN.poorInner.offsets.forEach((off, i) => {
      const stories = i === 1 || i === 3 ? 2 : 1;
      place(center + off + rr(rng, -0.9, 0.9), CITY_PLAN.poorInner.radius + rr(rng, -0.6, 0.6), {
        w: stories > 1 ? rr(rng, 4.7, 5.3) : rr(rng, 4.2, 5.0),
        d: rr(rng, 3.6, 4.0),
        stories,
        clothDoor: rng() < 0.35,
      });
    });
    CITY_PLAN.poorOuter.offsets.forEach((off, i) => {
      const stories = i === 0 || i === 5 ? 3 : i === 2 || i === 4 ? 1 : 1;
      place(center + off + rr(rng, -0.8, 0.8), CITY_PLAN.poorOuter.radius + rr(rng, -0.5, 0.5), {
        w: stories === 3 ? rr(rng, 5.2, 5.6) : rr(rng, 4.2, 5.0),
        d: rr(rng, 3.6, 4.0),
        stories,
        clothDoor: rng() < 0.4,
      });
    });
  }

  // Clutter that makes the lower ring feel lived-in and a little too full:
  // washing lines, fire barrels, handcarts, crates and puddles.
  for (const center of CITY_PLAN.sectors) {
    for (const radius of [77.6, 85.8, 92.6, 102.0]) {
      for (const off of [-24, 0, 24]) {
        if (rng() < 0.35) continue;
        const a = (center + off + rr(rng, -4, 4)) * DEG;
        const p = polar(radius + rr(rng, -0.6, 0.6), a);
        if (rng() < 0.5) {
          // Puddle.
          batch.cyl('ground', rr(rng, 0.55, 1.05), rr(rng, 0.55, 1.05), 0.035, 9, '#555d60', p.x, K.L + 0.035, p.z, { sx: 1.5 });
        } else if (rng() < 0.5) {
          // Handcart.
          const c = batch.child();
          c.box(bucket, 0.9, 0.12, 1.45, '#6b5339', 0, 0.48, 0);
          c.box(bucket, 0.9, 0.34, 0.08, '#55412e', 0, 0.68, -0.68);
          for (const s of [-1, 1]) {
            c.cyl(bucket, 0.3, 0.3, 0.08, 8, '#4b3b2b', s * 0.48, 0.34, 0.15, { rz: Math.PI / 2 });
            c.box(bucket, 0.06, 0.06, 0.95, '#55412e', s * 0.34, 0.55, 1.05, { rx: 0.35 });
          }
          c.box(bucket, 0.44, 0.36, 0.42, '#7d6a52', 0.05, 0.72, -0.1, { ry: 0.2 });
          batch.addLocal(c, { x: p.x, z: p.z, ry: rr(rng, 0, Math.PI * 2) });
        } else {
          // Fire barrel with a warm glow.
          const c = batch.child();
          c.cyl(bucket, 0.4, 0.45, 0.82, 8, '#4c4035', 0, 0.41, 0);
          c.cyl(bucket, 0.42, 0.42, 0.08, 8, '#3a3836', 0, 0.8, 0);
          c.ico('glow', 0.26, '#ff9845', 0, 0.97, 0, { sy: 0.65 });
          c.ico('glow', 0.16, '#ffd27a', 0.05, 1.12, 0.03, { sy: 1.15 });
          batch.addLocal(c, { x: p.x, z: p.z });
          collision.addCircle(K.x + p.x, K.z + p.z, 0.48, 'kingdom-prop');
        }
      }
    }
    // A washing line across the central lane near each sector edge.
    const baseA = (center - 21) * DEG;
    const p0 = polar(85.0, baseA);
    const p1 = polar(93.2, baseA + rr(rng, -0.03, 0.03));
    const c = batch.child();
    for (const [lx, lz] of [[p0.x, p0.z], [p1.x, p1.z]]) {
      c.box(bucket, 0.1, 2.7, 0.1, '#4d3d2c', lx, K.L + 1.35, lz);
    }
    // Line is a thin box between the posts.
    const mx = (p0.x + p1.x) / 2;
    const mz = (p0.z + p1.z) / 2;
    const len = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    const ang = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    c.box(bucket, 0.035, 0.035, len, '#b7a98e', mx, K.L + 2.45, mz, { ry: ang });
    for (let i = 0; i < 4; i++) {
      const u = (i + 0.5) / 4;
      const cx = p0.x + (p1.x - p0.x) * u;
      const cz = p0.z + (p1.z - p0.z) * u;
      c.box(bucket, 0.45, rr(rng, 0.5, 0.72), 0.04, pick(COLORS.cloth, rng), cx, K.L + 2.1, cz, { ry: ang });
    }
    batch.addLocal(c, { x: 0, y: 0, z: 0 });
  }

  // A few tall torches along the inner lane.
  for (const center of CITY_PLAN.sectors) {
    for (const off of [-18, 18]) {
      const a = (center + off) * DEG;
      const p = polar(78.4, a);
      const c = batch.child();
      lampPost(c, bucket, 0, 0, K.L, { h: 2.7, color: '#4c3d2d', accent: '#7d6245', glow: '#ffab55' });
      batch.addLocal(c, { x: p.x, z: p.z });
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Middle ring — trades and merchants                                        */
/* -------------------------------------------------------------------------- */

function midBuilding(b, rng, kind) {
  const bucket = 'mid';
  const w = kind === 'inn' ? 6.2 : rr(rng, 5.2, 5.8);
  const d = kind === 'inn' ? 5.0 : rr(rng, 4.2, 4.7);
  const stories = kind === 'inn' ? 3 : rng() < 0.45 ? 3 : 2;
  const groundH = 2.9;
  const upperH = 2.6;
  const h = groundH + (stories - 1) * upperH;
  const wall = pick(COLORS.midWall, rng);
  const wall2 = pick(COLORS.midWall, rng);
  const roof = pick(COLORS.midRoof, rng);
  const beam = pick(['#5a4632', '#4c3b2c', '#66503a'], rng);
  const stone = pick(COLORS.stone, rng);
  const shutter = pick(COLORS.awnings, rng);
  const awningColor = pick(COLORS.awnings, rng);
  const shop = kind === 'shop' || kind === 'inn' || rng() < 0.35;

  // Stone ground floor and plastered upper storeys, each jettied a little.
  b.box(bucket, w + 0.28, 0.5, d + 0.28, '#7d786e', 0, 0.12, 0);
  b.box(bucket, w, groundH, d, kind === 'shop' || kind === 'workshop' ? stone : wall, 0, 0.32 + groundH / 2, 0);
  for (let st = 1; st < stories; st++) {
    const sw = w + st * 0.16;
    const sd = d + st * 0.1;
    const y0 = 0.32 + groundH + (st - 1) * upperH;
    b.box(bucket, sw, upperH, sd, st % 2 ? wall2 : wall, 0, y0 + upperH / 2, 0);
    b.box(bucket, sw + 0.12, 0.18, sd + 0.12, beam, 0, y0 + 0.03, 0);
    for (const sx of [-1, 1]) {
      b.box(bucket, 0.16, upperH, 0.1, beam, sx * (sw / 2 - 0.09), y0 + upperH / 2, sd / 2 + 0.03);
      b.box(bucket, 0.1, upperH, 0.16, beam, sw / 2 + 0.03, y0 + upperH / 2, sx * (sd / 2 - 0.09));
    }
    if (st === 1) {
      // Diagonal braces on the street face.
      for (const sx of [-1, 1]) {
        b.box(bucket, 0.11, upperH * 0.7, 0.08, beam, sx * sw * 0.27, y0 + upperH * 0.48, sd / 2 + 0.04, { rz: -sx * 0.48 });
      }
    }
  }
  // Corner posts on ground floor.
  b.box(bucket, w + 0.1, 0.2, d + 0.1, beam, 0, 0.32 + groundH - 0.1, 0);
  for (const sx of [-1, 1]) {
    b.box(bucket, 0.2, groundH, 0.2, beam, sx * (w / 2 - 0.1), 0.32 + groundH / 2, d / 2 - 0.05);
  }
  // Roof.
  const roofH = rr(rng, 1.95, 2.5);
  b.gable(bucket, w + 0.62, d + 0.62, roofH, roof, 0, 0.32 + h - 0.05, 0);
  b.box(bucket, w + 0.7, 0.13, 0.2, beam, 0, 0.32 + h + roofH - 0.08, 0);
  // A dormer on some roofs.
  if (rng() < 0.45) {
    const dz = d * 0.21;
    b.box(bucket, 1.1, 0.95, 1.2, wall, 0, 0.32 + h + roofH * 0.38, dz + 0.2);
    b.gable(bucket, 1.35, 1.4, 0.72, roof, 0, 0.32 + h + roofH * 0.38 + 0.46, dz + 0.2);
    addWindow(b, bucket, 0, 0.32 + h + roofH * 0.38, dz + 0.82, { w: 0.48, h: 0.52, frame: beam, glow: true });
  }
  chimney(b, bucket, w * 0.28, -d * 0.18, 0.32 + h, roofH + 1.05, stone);

  // Front: door, shop front and windows.
  const zf = d / 2 + 0.04;
  if (shop) {
    const sideX = kind === 'workshop' ? 0.9 : 1.35;
    // Shop counter and open lit window.
    b.box(bucket, 2.25, 0.16, 0.52, '#6b5137', 1.15, 1.3, zf + 0.26);
    b.box(bucket, 2.35, 1.3, 0.08, '#342d27', 1.15, 1.98, zf);
    b.box('glow', 2.12, 1.12, 0.07, '#ffc978', 1.15, 1.98, zf + 0.05, {}, 0.02);
    for (const gx of [-0.4, 0.1, 0.6, 1.0]) b.box(bucket, 0.06, 1.14, 0.09, beam, 1.15 + gx, 1.98, zf + 0.055);
    b.box(bucket, 2.3, 0.07, 0.1, beam, 1.15, 1.98, zf + 0.055);
    // Goods on the counter.
    for (let i = 0; i < 4; i++) {
      b.ico(bucket, rr(rng, 0.11, 0.17), pick(['#b08345', '#9d4b3a', '#d1aa58', '#78824e'], rng), 0.25 + i * 0.58, 1.5, zf + 0.3);
    }
    // Striped awning over the shop window.
    const stripes = 5;
    const aw = 2.7;
    for (let i = 0; i < stripes; i++) {
      b.box(bucket, aw / stripes + 0.02, 0.09, 1.45, i % 2 ? '#d9c8a4' : awningColor, 1.15 - aw / 2 + (aw / stripes) * (i + 0.5), 2.95, zf + 0.62, { rx: 0.22 });
    }
    b.box(bucket, 0.11, 2.65, 0.11, beam, 1.15 - aw / 2 + 0.1, 1.65, zf + 1.2);
    b.box(bucket, 0.11, 2.65, 0.11, beam, 1.15 + aw / 2 - 0.1, 1.65, zf + 1.2);
    addDoor(b, bucket, -sideX, 0.32, zf + 0.02, 0.92, 1.85, pick(['#4a3425', '#563d2b', '#3f2e22'], rng), beam);
    addWindow(b, bucket, -sideX, 0.32 + groundH * 0.72, zf, { w: 0.62, h: 0.72, frame: beam, shutter, glow: true });
  } else {
    addDoor(b, bucket, -w * 0.2, 0.32, zf + 0.02, 0.96, 1.88, pick(['#4a3425', '#563d2b', '#3f2e22'], rng), beam);
    addWindow(b, bucket, w * 0.24, 0.32 + groundH * 0.62, zf, { w: 0.72, h: 0.85, frame: beam, shutter, glow: true });
  }
  // Upper-storey windows.
  for (let st = 1; st < stories; st++) {
    const y = 0.32 + groundH + (st - 1) * upperH + upperH * 0.55;
    const sd = d + st * 0.1;
    const sw = w + st * 0.16;
    const xs = [-sw * 0.3, 0, sw * 0.3];
    for (let i = 0; i < (sw > 5.6 ? 3 : 2); i++) {
      const x = sw > 5.6 ? xs[i] : xs[i === 0 ? 0 : 2];
      addWindow(b, bucket, x, y, sd / 2 + 0.035, { w: 0.64, h: 0.82, frame: beam, shutter: i % 2 ? shutter : null, glow: true });
    }
  }
  // Hanging trade sign on a bracket.
  if (shop || kind === 'inn') {
    const sx = w / 2 - 0.55;
    b.box(bucket, 0.1, 0.1, 1.35, beam, sx, 3.15, zf + 0.65);
    b.box(bucket, 0.08, 0.55, 0.08, beam, sx, 2.85, zf + 1.28);
    b.box(bucket, 0.08, 0.72, 0.85, kind === 'inn' ? '#7a3f32' : awningColor, sx, 2.5, zf + 0.86);
    b.box(bucket, 0.1, 0.22, 0.22, '#d5b35d', sx, 2.52, zf + 0.86, { rx: Math.PI / 4 });
    // Barrels outside.
    b.cyl(bucket, 0.32, 0.36, 0.82, 8, '#6c4d32', -w / 2 + 0.42, 0.42, zf + 0.55);
  }
  // Warm door lantern.
  b.box(bucket, 0.1, 0.1, 0.3, '#3f3830', -w * 0.05, 2.55, zf + 0.14);
  b.box('glow', 0.24, 0.32, 0.24, '#ffd58a', -w * 0.05, 2.34, zf + 0.28, {}, 0.02);
  // Window flower boxes.
  for (const side of [-1, 1]) {
    b.box(bucket, 0.85, 0.2, 0.3, '#5e4a35', side * w * 0.24, 0.32 + groundH * 0.42, zf + 0.25);
    for (let i = 0; i < 3; i++) {
      b.ico(bucket, 0.13, pick(COLORS.flower, rng), side * w * 0.24 - 0.26 + i * 0.26, 0.32 + groundH * 0.42 + 0.2, zf + 0.28);
    }
  }
  return { hx: w / 2 + 0.24, hz: d / 2 + 0.3, h: h + roofH + 1.0 };
}

function marketStall(b, rng, color) {
  const bucket = 'mid';
  b.box(bucket, 2.9, 0.12, 1.8, '#7d5f3f', 0, 1.0, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box(bucket, 0.12, 2.35, 0.12, '#5a422d', sx * 1.3, 1.17, sz * 0.78);
    }
  }
  for (let i = 0; i < 4; i++) {
    b.box(bucket, 0.76, 0.09, 1.25, i % 2 ? '#e0d2b3' : color, -1.1 + i * 0.74, 2.56, 0.28, { rx: 0.2 });
  }
  // Goods on the counter.
  const goods = ['#b6873f', '#9f4e3e', '#d0b05e', '#7e8b4f', '#c87e47'];
  for (let i = 0; i < 6; i++) {
    b.box(bucket, 0.36, 0.22, 0.46, '#6f5638', -1.0 + i * 0.4, 1.17, (i % 2 ? 0.25 : -0.22), { ry: rr(rng, -0.2, 0.2) });
    for (let j = 0; j < 3; j++) {
      b.ico(bucket, 0.12, goods[(i + j) % goods.length], -1.1 + i * 0.4 + (j - 1) * 0.09, 1.34, (i % 2 ? 0.25 : -0.22) + (j % 2) * 0.1);
    }
  }
  b.box('glow', 0.22, 0.3, 0.22, '#ffd58a', 1.16, 2.2, 0.82, {}, 0.02);
  return { hx: 1.5, hz: 1.0 };
}

function buildMidRing(batch, collision, rng) {
  const bucket = 'mid';
  for (const center of CITY_PLAN.sectors) {
    CITY_PLAN.midInner.offsets.forEach((off, i) => {
      const a = (center + off + rr(rng, -0.7, 0.7)) * DEG;
      const p = polar(CITY_PLAN.midInner.radius + rr(rng, -0.4, 0.4), a);
      const ry = a + Math.PI;
      const b = batch.child();
      const kind = i === 0 ? 'shop' : i === 1 ? 'workshop' : i === 2 ? 'shop' : rng() < 0.35 ? 'inn' : 'house';
      const size = midBuilding(b, rng, kind);
      batch.addLocal(b, { x: p.x, z: p.z, ry });
      collision.addObb(K.x + p.x, K.z + p.z, size.hx, size.hz, ry, 'kingdom-mid', true, K.M + 30, K.M - 0.5);
    });
    CITY_PLAN.midOuter.offsets.forEach((off, i) => {
      const a = (center + off + rr(rng, -0.7, 0.7)) * DEG;
      const p = polar(CITY_PLAN.midOuter.radius + rr(rng, -0.4, 0.4), a);
      const ry = a + Math.PI;
      const b = batch.child();
      const kind = i === 3 && center === 45 ? 'inn' : i === 1 ? 'shop' : i === 2 ? 'workshop' : rng() < 0.25 ? 'inn' : 'house';
      const size = midBuilding(b, rng, kind);
      batch.addLocal(b, { x: p.x, z: p.z, ry });
      collision.addObb(K.x + p.x, K.z + p.z, size.hx, size.hz, ry, 'kingdom-mid', true, K.M + 30, K.M - 0.5);
    });

    // Market stalls in the inner lane, facing along the street.
    for (const off of [-15, 15]) {
      const a = (center + off) * DEG;
      const p = polar(57.7, a);
      const ry = a + Math.PI / 2;
      const b = batch.child();
      const size = marketStall(b, rng, pick(COLORS.awnings, rng));
      batch.addLocal(b, { x: p.x, z: p.z, ry });
      collision.addObb(K.x + p.x, K.z + p.z, size.hx, size.hz, ry, 'kingdom-stall', false, K.M + 4, K.M - 0.5);
    }
    // Clean lamp posts at the gate mouths and centre lane.
    for (const off of [-27, 27]) {
      for (const radius of [57.4, 74.4]) {
        const a = (center + off) * DEG;
        const p = polar(radius, a);
        const b = batch.child();
        lampPost(b, bucket, 0, 0, K.M, { h: 3.2, color: '#4f463b', accent: '#c8a44b' });
        batch.addLocal(b, { x: p.x, z: p.z });
        collision.addCircle(K.x + p.x, K.z + p.z, 0.26, 'kingdom-post');
      }
    }
  }
  // A small stone fountain in the middle lane at each sector centre, offset
  // to the side of the walking loops.
  for (const center of CITY_PLAN.sectors) {
    const a = (center + 12) * DEG;
    const p = polar(70.2, a);
    const b = batch.child();
    b.cyl(bucket, 1.25, 1.4, 0.52, 10, '#a19a8b', 0, 0.26, 0);
    b.cyl(bucket, 1.05, 1.05, 0.1, 10, '#4f7e93', 0, 0.55, 0, {}, 0.03);
    b.cyl(bucket, 0.26, 0.34, 1.15, 8, '#b0a999', 0, 0.9, 0);
    b.cyl(bucket, 0.55, 0.62, 0.16, 8, '#b8b1a1', 0, 1.46, 0);
    b.cyl(bucket, 0.44, 0.44, 0.08, 8, '#5f8ba0', 0, 1.56, 0, {}, 0.03);
    b.ico(bucket, 0.2, '#c8a44b', 0, 1.78, 0);
    batch.addLocal(b, { x: p.x, z: p.z });
    collision.addCircle(K.x + p.x, K.z + p.z, 1.5, 'kingdom-fountain');
  }
}

/* -------------------------------------------------------------------------- */
/*  Upper ring — noble manors                                                 */
/* -------------------------------------------------------------------------- */

function manor(b, rng, style) {
  const bucket = 'upper';
  const w = 10.6;
  const d = 8.0;
  const wall = pick(COLORS.palace, rng);
  const wall2 = pick(COLORS.palace, rng);
  const roof = COLORS.slate[style % COLORS.slate.length];
  const gold = '#c8a44b';
  const stone = '#b2ac9d';
  const beam = '#8f8778';
  const doorColor = style % 2 ? '#3b4a6e' : '#5a2b38';
  const h1 = 3.15;
  const h2 = 2.85;
  const h3 = 2.45;
  const h = h1 + h2 + h3;

  // Plinth, ashlar ground floor and two finer upper floors.
  b.box(bucket, w + 0.7, 0.55, d + 0.7, '#9d9789', 0, 0.12, 0);
  b.box(bucket, w + 0.3, 0.3, d + 0.3, stone, 0, 0.3, 0);
  b.box(bucket, w, h1, d, wall, 0, 0.45 + h1 / 2, 0);
  for (let st = 1; st <= 2; st++) {
    const sw = w + st * 0.18;
    const sd = d + st * 0.12;
    const y0 = 0.45 + h1 + (st - 1) * (st === 1 ? h2 : h3);
    const sh = st === 1 ? h2 : h3;
    b.box(bucket, sw, sh, sd, st === 1 ? wall2 : wall, 0, y0 + sh / 2, 0);
    b.box(bucket, sw + 0.14, 0.2, sd + 0.14, '#c9c2b0', 0, y0 + 0.04, 0);
    b.box(bucket, sw + 0.08, 0.1, sd + 0.08, gold, 0, y0 + 0.24, 0);
  }
  // Stone quoins and pilasters.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box(bucket, 0.45, h1, 0.45, '#c2bcac', sx * (w / 2 - 0.1), 0.45 + h1 / 2, sz * (d / 2 - 0.1));
    }
    b.box(bucket, 0.32, h2, 0.2, '#d7d0bf', sx * (w * 0.27), 0.45 + h1 + h2 / 2, d / 2 + 0.035);
    b.box(bucket, 0.32, h3, 0.2, '#d7d0bf', sx * (w * 0.27), 0.45 + h1 + h2 + h3 / 2, d / 2 + 0.045);
  }
  // Central portico: two columns, entablature and pediment.
  const zf = d / 2 + 0.05;
  for (const sx of [-1.7, 1.7]) {
    b.box(bucket, 0.5, h1 - 0.2, 0.5, '#d4cdbc', sx, 0.55 + (h1 - 0.2) / 2, d / 2 + 1.05);
    b.box(bucket, 0.68, 0.18, 0.68, '#c8c1b0', sx, 0.55 + 0.05, d / 2 + 1.05);
    b.box(bucket, 0.68, 0.2, 0.68, gold, sx, 0.55 + h1 - 0.25, d / 2 + 1.05);
  }
  b.box(bucket, 4.5, 0.55, 1.7, '#d2cbb9', 0, 0.45 + h1 + 0.1, d / 2 + 0.65);
  b.add(bucket, gableGeometry(4.9, 1.6, 1.1), roof, { x: 0, y: 0.45 + h1 + 0.36, z: d / 2 + 0.66 });
  // Grand door and fanlight.
  addDoor(b, bucket, 0, 0.45, zf + 0.15, 1.65, 2.45, doorColor, beam, false, gold);
  b.box(bucket, 0.12, 2.4, 0.14, gold, 0, 0.45 + 1.24, zf + 0.2);
  b.cyl('glow', 0.55, 0.55, 0.07, 10, '#ffd58a', 0, 0.45 + 2.72, zf + 0.18, { rx: Math.PI / 2 }, 0.02);
  // Entrance steps and flanking urns.
  for (let i = 0; i < 3; i++) {
    b.box(bucket, 4.4 + i * 0.55, 0.16, 0.55, '#b9b3a3', 0, 0.4 - i * 0.12, zf + 0.35 + i * 0.48);
  }
  for (const sx of [-2.35, 2.35]) {
    b.box(bucket, 0.55, 0.62, 0.55, '#c1bbab', sx, 0.76, zf + 0.55);
    b.cyl(bucket, 0.34, 0.24, 0.34, 8, '#cfc8b8', sx, 1.2, zf + 0.55);
    b.ico(bucket, 0.3, '#5f7d4b', sx, 1.56, zf + 0.55);
    b.ico(bucket, 0.13, pick(COLORS.flower, rng), sx + 0.12, 1.78, zf + 0.62);
  }

  // Tall glowing windows on every storey.
  for (let st = 0; st < 3; st++) {
    const yBase = st === 0 ? 0.45 : 0.45 + h1 + (st === 1 ? 0 : h2);
    const sh = st === 0 ? h1 : st === 1 ? h2 : h3;
    const sw = w + st * 0.18;
    const sd = d + st * 0.12;
    const xs = st === 0 ? [-3.4, 3.4] : [-3.5, -1.4, 1.4, 3.5];
    for (const x of xs) {
      if (st === 0 && Math.abs(x) < 2.2) continue;
      addWindow(b, bucket, x, yBase + sh * 0.58, sd / 2 + 0.04, {
        w: 0.78,
        h: st === 2 ? 1.0 : 1.25,
        frame: '#6b6357',
        glow: true,
      });
      // Window pediment / sill.
      b.box(bucket, 1.02, 0.13, 0.2, '#d9d2c1', x, yBase + sh * 0.58 - (st === 2 ? 0.62 : 0.74), sd / 2 + 0.14);
      b.box(bucket, 1.0, 0.16, 0.24, '#c8a44b', x, yBase + sh * 0.58 + (st === 2 ? 0.6 : 0.72), sd / 2 + 0.16);
    }
  }
  // Balcony across the front at the second storey.
  const balY = 0.45 + h1 + 0.08;
  b.box(bucket, 5.6, 0.16, 1.0, '#cfc8b7', 0, balY, d / 2 + 0.55);
  for (let i = 0; i < 9; i++) {
    b.cyl(bucket, 0.07, 0.09, 0.72, 6, '#ded7c6', -2.5 + i * 0.625, balY + 0.44, d / 2 + 0.98);
  }
  b.box(bucket, 5.7, 0.12, 0.18, '#ded7c6', 0, balY + 0.84, d / 2 + 0.98);
  // Side windows on the visible east/west returns.
  for (const side of [-1, 1]) {
    for (const z of [-1.8, 1.2]) {
      addWindow(b, bucket, side * (w / 2 + 0.035), 0.45 + h1 * 0.58, z, { w: 0.7, h: 1.1, frame: '#6b6357', glow: true, ry: side * Math.PI / 2 });
      addWindow(b, bucket, side * (w / 2 + 0.14), 0.45 + h1 + h2 * 0.58, z, { w: 0.7, h: 1.1, frame: '#6b6357', glow: true, ry: side * Math.PI / 2 });
    }
  }
  // Slate roof, dormers, chimneys and gold finials.
  const roofH = 3.0;
  b.gable(bucket, w + 0.9, d + 0.9, roofH, roof, 0, 0.45 + h - 0.05, 0);
  b.box(bucket, w + 1.0, 0.16, 0.26, '#2f3b4d', 0, 0.45 + h + roofH - 0.04, 0);
  for (const sx of [-3.3, 3.3]) {
    // Dormers.
    b.box(bucket, 1.5, 1.3, 1.45, wall2, sx, 0.45 + h + roofH * 0.4, d * 0.22 + 0.35);
    b.gable(bucket, 1.8, 1.75, 0.9, roof, sx, 0.45 + h + roofH * 0.4 + 0.64, d * 0.22 + 0.35);
    addWindow(b, bucket, sx, 0.45 + h + roofH * 0.4, d * 0.22 + 1.1, { w: 0.62, h: 0.68, frame: '#6b6357', glow: true });
  }
  chimney(b, bucket, -w * 0.3, -d * 0.2, 0.45 + h, roofH + 1.35, stone, '#a8a293');
  chimney(b, bucket, w * 0.3, -d * 0.2, 0.45 + h, roofH + 1.35, stone, '#a8a293');
  b.cyl(bucket, 0.07, 0.07, 1.5, 5, gold, 0, 0.45 + h + roofH + 0.7, 0);
  b.ico(bucket, 0.2, '#d9b75a', 0, 0.45 + h + roofH + 1.52, 0);
  // House banner hanging by the door.
  banner(b, bucket, 2.95, 4.65, zf + 0.12, 0, 0.8, 1.95, style % 2 ? '#273c73' : '#7a1f2d', gold);

  // Formal front garden: clipped hedges, flowers and a small fountain.
  const gy = 0.02;
  b.box('ground', 9.2, 0.035, 3.3, '#6c874d', 0, gy, 6.2);
  for (const sx of [-1, 1]) {
    b.box(bucket, 3.2, 1.12, 0.55, '#46683e', sx * 2.85, 0.58, 5.15);
    b.box(bucket, 3.3, 0.16, 0.65, '#587a4a', sx * 2.85, 1.16, 5.15);
    b.ico(bucket, 0.46, '#4e7043', sx * 4.25, 0.9, 5.15);
    b.ico(bucket, 0.34, '#4e7043', sx * 4.25, 1.35, 5.15);
  }
  for (let i = 0; i < 8; i++) {
    const fx = i < 4 ? -4.0 + i * 0.42 : 1.6 + (i - 4) * 0.42;
    b.ico(bucket, 0.15, pick(COLORS.flower, rng), fx, 0.16, 6.4 + (i % 2) * 0.35);
  }
  // Fountain in the lawn (collision added by the caller using `fountain`).
  b.cyl(bucket, 0.82, 0.92, 0.36, 10, '#bfb9a9', 0, 0.18, 6.3);
  b.cyl(bucket, 0.7, 0.7, 0.08, 10, '#4f7e93', 0, 0.39, 6.3, {}, 0.025);
  b.cyl(bucket, 0.16, 0.22, 0.8, 6, '#c8c2b2', 0, 0.72, 6.3);
  b.cyl(bucket, 0.36, 0.4, 0.12, 8, '#d2ccbc', 0, 1.16, 6.3);
  b.ico(bucket, 0.13, '#c8a44b', 0, 1.38, 6.3);
  return { hx: w / 2 + 0.42, hz: d / 2 + 0.55, h: h + roofH + 1.6, fountain: { x: 0, z: 6.3, r: 0.98 } };
}

function buildUpperRing(batch, collision, rng) {
  const bucket = 'upper';
  CITY_PLAN.manors.forEach((m, i) => {
    const a = m.angle * DEG;
    const p = polar(m.radius, a);
    const ry = a + Math.PI;
    const b = batch.child();
    const size = manor(b, rng, m.style);
    // Gold-capped lamp posts at the garden corners.
    for (const sx of [-1, 1]) {
      lampPost(b, bucket, sx * 5.6, 4.2, 0, { h: 3.0, accent: '#d2ae4e', color: '#4f463b' });
    }
    batch.addLocal(b, { x: p.x, z: p.z, ry });
    collision.addObb(K.x + p.x, K.z + p.z, size.hx, size.hz, ry, 'kingdom-manor', true, K.U + 40, K.U - 0.5);
    const f = rotated(p.x, p.z, ry, size.fountain.x, size.fountain.z);
    collision.addCircle(K.x + f.x, K.z + f.z, size.fountain.r, 'kingdom-fountain');
    // A pair of sculpted trees flank most manors.
    if (i % 2 === 0) {
      for (const sx of [-1, 1]) {
        const t = rotated(p.x, p.z, ry, sx * 6.3, 3.8);
        const c = batch.child();
        c.cyl(bucket, 0.22, 0.32, 1.8, 6, '#62492f', 0, 0.9, 0);
        c.ico(bucket, 0.95, '#4e703f', 0, 2.35, 0, { sy: 1.18 });
        c.ico(bucket, 0.6, '#5c7f4a', 0.25, 3.05, 0.12);
        batch.addLocal(c, { x: t.x, z: t.z });
        collision.addCircle(K.x + t.x, K.z + t.z, 0.5, 'kingdom-tree');
      }
    }
  });

  // Ornamental lamp posts along the inner carriage way between gates.
  for (const center of CITY_PLAN.sectors) {
    if (center === 225) continue;
    for (const off of [-27, 27]) {
      const a = (center + off) * DEG;
      const p = polar(37.0, a);
      const b = batch.child();
      lampPost(b, bucket, 0, 0, K.U, { h: 3.35, accent: '#d2ae4e', color: '#554a3c' });
      batch.addLocal(b, { x: p.x, z: p.z });
      collision.addCircle(K.x + p.x, K.z + p.z, 0.26, 'kingdom-post');
    }
  }
  // Carriage lamps beside the ramps up to the castle.
  for (const a of K.gateAngles) {
    for (const side of [-1, 1]) {
      const p = rotated(polar(37.0, a).x, polar(37.0, a).z, a, side * 4.1, 0);
      const b = batch.child();
      lampPost(b, bucket, 0, 0, K.U, { h: 3.15, accent: '#d2ae4e', color: '#554a3c' });
      batch.addLocal(b, { x: p.x, z: p.z });
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Royal stable and paddock                                                  */
/* -------------------------------------------------------------------------- */

function horse(b, x, z, ry, color, mane, blanket) {
  const bucket = 'upper';
  const c = b.child();
  const h = c.child();
  h.box(bucket, 0.92, 0.86, 2.05, color, 0, 1.22, 0);
  h.box(bucket, 0.88, 0.68, 0.62, color, 0, 1.26, 1.02);
  // neck and head
  h.box(bucket, 0.42, 0.95, 0.5, color, 0, 1.72, 0.96, { rx: -0.38 });
  h.box(bucket, 0.38, 0.36, 0.83, color, 0, 2.12, 1.3, { rx: 0.2 });
  h.box(bucket, 0.3, 0.22, 0.3, '#4a3628', 0, 2.04, 1.68);
  addEars(h, bucket, color);
  // legs
  for (const sx of [-1, 1]) {
    for (const sz of [-0.7, 0.72]) {
      h.cyl(bucket, 0.12, 0.1, 0.85, 6, color, sx * 0.32, 0.42, sz);
      h.box(bucket, 0.24, 0.16, 0.3, '#3b2c20', sx * 0.32, 0.08, sz + 0.05);
    }
  }
  // mane and tail
  h.box(bucket, 0.16, 0.9, 0.45, mane, 0, 1.86, 0.76, { rx: -0.38 });
  h.box(bucket, 0.2, 0.95, 0.26, mane, 0, 1.15, -1.12, { rx: 0.34 });
  h.box(bucket, 0.14, 0.5, 0.18, mane, 0, 0.72, -1.33, { rx: 0.12 });
  // saddle blanket
  if (blanket) {
    h.box(bucket, 1.0, 0.12, 0.92, blanket, 0, 1.7, -0.05);
    h.box(bucket, 0.72, 0.2, 0.62, '#4d3524', 0, 1.8, -0.05);
  }
  b.addLocal(c, { x, z, ry });
  b.addLocal(h, { x, z, ry });
  return { x, z, r: 0.8 };
}

function addEars(b, bucket, color) {
  for (const sx of [-1, 1]) {
    b.box(bucket, 0.11, 0.24, 0.12, color, sx * 0.14, 2.36, 1.07, { rz: sx * 0.18 });
  }
}

function buildStable(batch, collision, rng) {
  const bucket = 'upper';
  const s = CITY_PLAN.stable;
  const a = s.angle * DEG;
  const pBuilding = polar(s.radius, a);
  const ry = a + Math.PI; // local +Z faces inward toward the castle
  const b = batch.child();
  const w = 12.4;
  const d = 6.2;
  const wallH = 3.5;
  const roofH = 2.9;
  const timber = '#6a4d33';
  const timberDark = '#523b28';
  const wall = '#b9a888';
  const stone = '#938c7f';
  const roof = '#5a4a42';

  // Stone base and timber walls.
  b.box(bucket, w + 0.4, 0.8, d + 0.4, stone, 0, 0.4, 0);
  b.box(bucket, w, wallH, d, wall, 0, 0.8 + wallH / 2, 0);
  b.box(bucket, w + 0.1, 0.26, d + 0.1, timber, 0, 0.8 + wallH - 0.05, 0);
  // Back and side stone lower walls.
  b.box(bucket, w + 0.3, 1.3, 0.3, stone, 0, 1.15, -d / 2 - 0.05);
  for (const sx of [-1, 1]) {
    b.box(bucket, 0.34, 1.4, d * 0.9, stone, sx * w * 0.32, 1.2, 0);
  }
  // Front stalls: four dark bays, timber posts and half doors.
  const zf = d / 2 + 0.03;
  for (let i = 0; i < 4; i++) {
    const bx = -4.4 + i * 2.93;
    b.box(bucket, 2.35, 2.3, 0.1, '#241c16', bx, 1.95, zf + 0.02);
    // straw inside
    b.box(bucket, 2.1, 0.32, 0.2, '#c7a654', bx, 0.92, zf + 0.08);
    // Half door
    b.box(bucket, 2.15, 1.05, 0.12, timber, bx, 1.1, zf + 0.16);
    b.box(bucket, 1.85, 0.08, 0.15, timberDark, bx, 1.55, zf + 0.17);
    b.box(bucket, 0.08, 0.95, 0.15, timberDark, bx, 1.1, zf + 0.17);
    // Hay wisp and a horseshoe on the door.
    b.ico(bucket, 0.18, '#d8b862', bx + 0.7, 1.72, zf + 0.18);
    b.box(bucket, 0.13, 0.13, 0.06, '#c8a44b', bx - 0.6, 1.25, zf + 0.24, { rz: Math.PI / 4 });
  }
  for (let i = 0; i <= 4; i++) {
    const px = -5.86 + i * 2.93;
    b.box(bucket, 0.3, wallH, 0.34, timber, px, 0.8 + wallH / 2, zf + 0.13);
    b.box(bucket, 0.5, 0.34, 1.15, timberDark, px, 1.9, zf + 0.25, { rx: 0.72 });
  }
  // Hayloft door and hoist beam in the gable.
  b.box(bucket, 1.45, 1.55, 0.14, timber, 0, 0.8 + wallH + 0.35, zf + 0.04);
  b.box(bucket, 1.05, 1.3, 0.16, '#2d241c', 0, 0.8 + wallH + 0.35, zf + 0.06);
  b.box(bucket, 0.15, 0.15, 2.4, timberDark, 0, 0.8 + wallH + 1.15, zf + 0.85);
  b.box(bucket, 0.08, 0.75, 0.08, '#3b332c', 0, 0.8 + wallH + 0.8, zf + 1.9);
  b.cyl(bucket, 0.18, 0.18, 0.08, 8, '#4a443e', 0, 0.8 + wallH + 0.38, zf + 1.9, { rx: Math.PI / 2 });
  // Roof and weather vane.
  b.gable(bucket, w + 0.85, d + 0.95, roofH, roof, 0, 0.8 + wallH - 0.08, 0);
  b.box(bucket, w + 1.0, 0.2, 0.24, timberDark, 0, 0.8 + wallH + roofH - 0.05, 0);
  b.cyl(bucket, 0.06, 0.06, 1.65, 5, '#3c3a37', 0, 0.8 + wallH + roofH + 0.72, 0);
  b.box(bucket, 0.08, 0.08, 1.0, '#c8a44b', 0, 0.8 + wallH + roofH + 1.3, 0.15, { ry: 0.7 });
  b.ico(bucket, 0.16, '#c8a44b', 0, 0.8 + wallH + roofH + 1.3, 0.55);
  // Tack rack on the right wall.
  b.box(bucket, 0.15, 2.0, 2.6, timber, w / 2 + 0.08, 2.1, 0.3);
  for (let i = 0; i < 3; i++) {
    b.box(bucket, 0.26, 0.14, 0.55, '#7a5634', w / 2 + 0.2, 2.55, -0.55 + i * 0.75);
    b.box(bucket, 0.2, 0.5, 0.12, '#c8a44b', w / 2 + 0.24, 2.1, -0.55 + i * 0.75);
  }
  // Hanging lanterns by the stable door.
  for (const sx of [-1, 1]) {
    b.box(bucket, 0.1, 0.1, 0.36, '#3f3830', sx * 1.75, 2.95, zf + 0.22);
    b.box('glow', 0.26, 0.36, 0.26, '#ffc978', sx * 1.75, 2.7, zf + 0.4, {}, 0.02);
  }
  // Small sign over the middle: a gold horseshoe on deep blue.
  b.box(bucket, 1.4, 0.85, 0.12, '#273c73', 0, 4.25, zf + 0.2);
  b.box(bucket, 1.5, 0.1, 0.18, '#c8a44b', 0, 4.7, zf + 0.2);
  b.box(bucket, 1.5, 0.1, 0.18, '#c8a44b', 0, 3.8, zf + 0.2);
  b.box(bucket, 0.34, 0.34, 0.12, '#d5b35d', 0, 4.25, zf + 0.27, { rz: Math.PI / 4 });

  // Paddock extends in front (+Z local) of the stable.
  const padLen = s.paddockOuter - s.paddockInner;
  const zFront = zf + 0.4;
  const zBack = zFront + padLen - 0.8;
  const fenceColor = '#927553';
  const fenceDark = '#6e553a';
  const fenceY = 1.05;
  const fencePost = (lx, lz) => {
    b.box(bucket, 0.24, 1.5, 0.24, fenceDark, lx, 0.75, lz);
    b.ico(bucket, 0.14, '#c8a44b', lx, 1.56, lz);
  };
  const railX = (lx, lz, len) => {
    for (const y of [0.62, 1.12]) b.box(bucket, 0.12, 0.16, len, fenceColor, lx, y, lz);
  };
  const railZ = (lx, lz, len) => {
    for (const y of [0.62, 1.12]) b.box(bucket, len, 0.16, 0.12, fenceColor, lx, y, lz);
  };
  // Side fences at x = ±5.9, from the building to the far end. The right fence
  // leaves a 1.8 m gate gap near the middle.
  for (const side of [-1, 1]) {
    const lx = side * 5.9;
    for (let i = 0; i <= 4; i++) fencePost(lx, zFront + ((zBack - zFront) * i) / 4);
    if (side < 0) railX(lx, (zFront + zBack) / 2, zBack - zFront);
    else {
      const gapA = zFront + (zBack - zFront) * 0.52;
      const gapB = gapA + 1.9;
      railX(lx, (zFront + gapA) / 2, gapA - zFront);
      railX(lx, (gapB + zBack) / 2, zBack - gapB);
      fencePost(lx, gapA);
      fencePost(lx, gapB);
      // Open gate leaf.
      b.box(bucket, 0.12, 0.16, 1.85, fenceColor, lx + 0.62, 1.02, gapA - 0.5, { ry: 0.65 });
      b.box(bucket, 0.12, 0.16, 1.85, fenceColor, lx + 0.62, 0.56, gapA - 0.5, { ry: 0.65 });
    }
  }
  // Far fence.
  const farZ = zBack;
  for (let i = 0; i <= 4; i++) fencePost(-5.9 + (11.8 * i) / 4, farZ);
  railZ(0, farZ, 11.8);
  // Trough, water, hay bales and a mounting block.
  b.box(bucket, 2.7, 0.55, 0.82, '#6f5a42', 2.3, 0.3, zFront + 1.9);
  b.box(bucket, 2.4, 0.08, 0.58, '#4d7d92', 2.3, 0.6, zFront + 1.9, {}, 0.03);
  b.cyl(bucket, 0.62, 0.62, 1.0, 8, '#c9a858', -4.2, 0.5, farZ - 1.0, { rz: Math.PI / 2 });
  b.cyl(bucket, 0.56, 0.56, 1.0, 8, '#bf9d4e', -4.0, 1.05, farZ - 1.35, { rz: Math.PI / 2, ry: 0.5 });
  b.box(bucket, 1.4, 0.58, 0.75, '#8d8577', 0.3, 0.29, zFront + 1.0);
  // Mounted horses in the paddock.
  const horses = [
    horse(b, -3.1, zFront + 2.3, 0.55, '#7a4b2e', '#3c2a1d', '#7a1f2d'),
    horse(b, 2.9, zFront + 3.4, -0.75, '#d2c6ad', '#b6a98f', '#273c73'),
    horse(b, -1.2, zFront + 4.7, 2.6, '#4b3a2e', '#261d17', '#c8a44b'),
    horse(b, 3.9, zFront + 5.2, 1.9, '#8f623a', '#3d2b1d', null),
  ];
  // A fifth horse just outside the gate, held by the far rail area? Keep four.

  // Ground layer for the paddock was added by buildRingGrounds; place building.
  batch.addLocal(b, { x: pBuilding.x, z: pBuilding.z, ry });

  // Building collider.
  collision.addObb(K.x + pBuilding.x, K.z + pBuilding.z, w / 2 + 0.25, d / 2 + 0.25, ry, 'kingdom-stable', true, K.U + 40, K.U - 0.5);
  // Fence colliders (low; do not block the camera).
  const worldBox = (lx, lz, hx, hz) => {
    const wp = rotated(pBuilding.x, pBuilding.z, ry, lx, lz);
    collision.addObb(K.x + wp.x, K.z + wp.z, hx, hz, ry, 'kingdom-fence', false, K.U + 1.6, K.U - 0.3);
  };
  worldBox(-5.9, (zFront + zBack) / 2, 0.2, (zBack - zFront) / 2);
  const gapA = zFront + (zBack - zFront) * 0.52;
  const gapB = gapA + 1.9;
  worldBox(5.9, (zFront + gapA) / 2, 0.2, (gapA - zFront) / 2);
  worldBox(5.9, (gapB + zBack) / 2, 0.2, (zBack - gapB) / 2);
  worldBox(0, farZ, 6.0, 0.2);
  // Horse colliders.
  for (const h of horses) {
    const wp = rotated(pBuilding.x, pBuilding.z, ry, h.x, h.z);
    collision.addCircle(K.x + wp.x, K.z + wp.z, 0.85, 'kingdom-horse');
  }
  return { zFront, zBack, horses };
}

/* -------------------------------------------------------------------------- */
/*  Entry point                                                               */
/* -------------------------------------------------------------------------- */

export function buildCity(batch, collision, rng) {
  buildRingGrounds(batch, rng);
  buildOuterWall(batch, collision, rng);
  buildRetainingWalls(batch, collision, rng);
  buildAllRamps(batch, rng);
  buildOuterGatehouses(batch, collision, rng);
  buildRingGateDecor(batch, collision, rng);
  buildLowerRing(batch, collision, rng);
  buildMidRing(batch, collision, rng);
  buildUpperRing(batch, collision, rng);
  const stable = buildStable(batch, collision, rng);
  return { stable };
}
