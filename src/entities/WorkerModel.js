/**
 * WorkerModel — a camp hand, built from baked low-poly parts.
 *
 * Each limb is a single merged mesh so a worker costs seven draw calls rather
 * than twenty, and every worker shares one vertex-colour material. Facing is +Z.
 * Motion is procedural: walk, carry a log on the shoulder, or swing an axe.
 */
import * as THREE from 'three';
import { flatten, merge, paint, place } from '../render/GeoUtils.js';
import { joint } from './ModelUtils.js';
import { clamp, makeRng } from '../core/MathUtils.js';

const MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true });
const SKIN = '#d7a97f';
const BOOT = '#3a2c1e';
const STEEL = '#9aa0a0';
const HANDLE = '#6f4f2c';
const LOG = '#7d5b38';

const VARIANTS = [
  { tunic: '#8a7048', tunicDark: '#6f5836', pants: '#57493a', hat: '#6b5638', beard: '#5a4633' },
  { tunic: '#6d7d55', tunicDark: '#55623f', pants: '#4c4536', hat: '#5d4d37', beard: '#6b5540' },
  { tunic: '#8a5c40', tunicDark: '#6f4830', pants: '#54463a', hat: '#594630', beard: '#4c3d2e' },
];

/** Paint, transform and merge a list of parts into one geometry. */
function baked(rng, parts) {
  return merge(
    parts.map(({ geo, color, ...transform }) => {
      const g = paint(flatten(geo), color, rng, 0.05);
      place(g, transform);
      return g;
    })
  );
}

export function createWorkerModel(variant = 0) {
  const rng = makeRng(7400 + variant * 97);
  const colors = VARIANTS[variant % VARIANTS.length];

  const root = new THREE.Group();
  root.name = 'worker';
  const body = new THREE.Group();
  root.add(body);
  const hips = joint(body, { y: 0.92 });

  // ---- Legs: whole limb per side, so it swings from the hip -----------------
  const legs = [-1, 1].map((side) => {
    const pivot = joint(hips, { x: side * 0.125 });
    const mesh = new THREE.Mesh(
      baked(rng, [
        { geo: new THREE.CylinderGeometry(0.085, 0.075, 0.42, 6), color: colors.pants, y: -0.21 },
        { geo: new THREE.CylinderGeometry(0.075, 0.065, 0.42, 6), color: colors.pants, y: -0.61 },
        { geo: new THREE.BoxGeometry(0.17, 0.14, 0.28), color: BOOT, y: -0.87, z: 0.05 },
      ]),
      MATERIAL
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pivot.add(mesh);
    return pivot;
  });

  // ---- Torso, head and hat: one static mesh --------------------------------
  const torso = new THREE.Mesh(
    baked(rng, [
      { geo: new THREE.BoxGeometry(0.46, 0.52, 0.3), color: colors.tunic, y: 0.29 },
      { geo: new THREE.BoxGeometry(0.5, 0.08, 0.34), color: '#3c2f21', y: 0.03 },
      { geo: new THREE.BoxGeometry(0.36, 0.12, 0.06), color: colors.tunicDark, y: 0.49, z: 0.14 },
      { geo: new THREE.BoxGeometry(0.44, 0.16, 0.3), color: colors.tunicDark, y: 0.44 },
      { geo: new THREE.IcosahedronGeometry(0.145, 0), color: SKIN, y: 0.71, z: 0.02 },
      { geo: new THREE.BoxGeometry(0.2, 0.15, 0.1), color: colors.beard, y: 0.63, z: 0.1 },
      { geo: new THREE.BoxGeometry(0.05, 0.045, 0.05), color: SKIN, y: 0.72, z: 0.15 },
      { geo: new THREE.CylinderGeometry(0.25, 0.25, 0.035, 8), color: colors.hat, y: 0.82 },
      { geo: new THREE.CylinderGeometry(0.13, 0.15, 0.17, 8), color: colors.hat, y: 0.9 },
    ]),
    MATERIAL
  );
  torso.castShadow = true;
  torso.receiveShadow = true;
  hips.add(torso);

  // ---- Arms ----------------------------------------------------------------
  // The axe is baked into the right arm's geometry rather than parented to it:
  // it never moves relative to the hand, so one merged mesh does the same job.
  const arms = [-1, 1].map((side) => {
    const pivot = joint(hips, { x: side * 0.3, y: 0.5 });
    const parts = [
      { geo: new THREE.IcosahedronGeometry(0.09, 0), color: colors.tunicDark },
      { geo: new THREE.CylinderGeometry(0.07, 0.062, 0.3, 6), color: colors.tunic, y: -0.16 },
      { geo: new THREE.CylinderGeometry(0.06, 0.052, 0.28, 6), color: SKIN, y: -0.44 },
      { geo: new THREE.IcosahedronGeometry(0.07, 0), color: SKIN, y: -0.6 },
    ];
    if (side === 1) {
      parts.push(
        { geo: new THREE.CylinderGeometry(0.028, 0.034, 0.86, 5), color: HANDLE, y: -0.5 },
        { geo: new THREE.BoxGeometry(0.3, 0.17, 0.06), color: STEEL, y: -0.86, z: 0.05 },
        { geo: new THREE.BoxGeometry(0.08, 0.09, 0.08), color: '#5d5f5c', y: -0.86 }
      );
    }
    const mesh = new THREE.Mesh(baked(rng, parts), MATERIAL);
    // The torso and legs carry the silhouette; skipping arm shadows saves a
    // shadow draw per man and nobody can see the difference at this size.
    mesh.castShadow = false;
    pivot.add(mesh);
    return pivot;
  });

  // ---- Carried log, shown only while hauling ------------------------------
  const carried = new THREE.Mesh(
    baked(rng, [
      { geo: new THREE.CylinderGeometry(0.145, 0.13, 1.35, 6), color: LOG, rz: Math.PI / 2 },
    ]),
    MATERIAL
  );
  carried.castShadow = false; // small props skip the shadow pass
  carried.position.set(0.05, 1.48, -0.16);
  carried.rotation.y = 0.08;
  carried.visible = false;
  body.add(carried);

  // ---- Bundle of finished planks, shown while the sawyer walks them out ----
  const planks = new THREE.Mesh(
    baked(rng, [
      { geo: new THREE.BoxGeometry(1.1, 0.09, 0.34), color: '#c2a06a' },
      { geo: new THREE.BoxGeometry(1.1, 0.09, 0.34), color: '#b0905c', y: 0.1 },
      { geo: new THREE.BoxGeometry(1.1, 0.09, 0.34), color: '#c2a06a', y: 0.2 },
      { geo: new THREE.BoxGeometry(0.05, 0.3, 0.37), color: '#43331f', x: -0.32, y: 0.1 },
      { geo: new THREE.BoxGeometry(0.05, 0.3, 0.37), color: '#43331f', x: 0.32, y: 0.1 },
    ]),
    MATERIAL
  );
  planks.castShadow = false;
  planks.position.set(0.02, 1.0, 0.42);
  planks.visible = false;
  body.add(planks);

  // ---- Animation -----------------------------------------------------------
  let phase = 0;
  let t = 0;

  function setAnim(dt, s = {}) {
    t += dt;
    const speed = clamp(s.speedRatio ?? 0, 0, 1.2);
    phase += dt * (3.4 + speed * 7);
    const swing = Math.sin(phase);
    // Standing still means standing still: legs only swing when there is speed.
    const amp = speed * 0.52;
    const idle = 1 - clamp(speed, 0, 1);
    const breath = Math.sin(t * 1.7);

    legs.forEach((leg, i) => {
      leg.rotation.x = swing * (i === 0 ? 1 : -1) * amp;
    });

    const carry = s.carry ?? null;
    carried.visible = carry === 'log' || carry === true;
    planks.visible = carry === 'planks';

    let lean = 0.05 + speed * 0.08;
    let roll = 0;

    if (s.chop != null) {
      // Raise over half the cycle, strike fast, recover.
      const p = s.chop;
      let a;
      if (p < 0.55) a = -0.35 - (p / 0.55) * 2.0;
      else if (p < 0.75) a = -2.35 + ((p - 0.55) / 0.2) * 2.9;
      else a = 0.55 - ((p - 0.75) / 0.25) * 0.9;
      arms[1].rotation.x = a;
      arms[1].rotation.z = 0.1;
      arms[0].rotation.x = a * 0.78;
      arms[0].rotation.z = -0.34;
      lean = 0.1 + Math.max(0, a) * 0.22 - Math.max(0, -a) * 0.02;
      roll = a * 0.02;
    } else if (carry === 'log' || carry === true) {
      arms[0].rotation.x = -2.05;
      arms[0].rotation.z = -0.34;
      arms[1].rotation.x = -1.95;
      arms[1].rotation.z = 0.16;
      lean = 0.12;
    } else if (carry === 'planks') {
      arms[0].rotation.x = -1.3;
      arms[0].rotation.z = -0.36;
      arms[1].rotation.x = -1.3;
      arms[1].rotation.z = 0.36;
      lean = 0.17 + speed * 0.05;
    } else {
      arms[0].rotation.x = -swing * amp * 0.8 + idle * breath * 0.03;
      arms[1].rotation.x = swing * amp * 0.8 - idle * breath * 0.03;
      arms[0].rotation.z = -0.12;
      arms[1].rotation.z = 0.12;
    }

    body.position.y = Math.abs(swing) * 0.035 * speed + Math.max(0, breath * 0.007) * idle;
    body.rotation.x = lean;
    body.rotation.z = roll;
    hips.rotation.y = swing * 0.07 * speed;
  }

  return { group: root, setAnim, height: 1.85, carried, planks };
}
