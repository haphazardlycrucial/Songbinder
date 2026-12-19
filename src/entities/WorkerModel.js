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

// Winter wear shared by every worker model (camp crews, farm hands and site
// workers): one transparent material faded by setWorkerWinter(), one cached
// geometry, one extra mesh parented to the hips of each worker.
const WINTER_MATERIAL = new THREE.MeshLambertMaterial({
  vertexColors: true,
  transparent: true,
  opacity: 0,
  depthWrite: false,
});
const WINTER_MESHES = [];
let workerWinterAmount = 0;
let workerWinterGeo = null;

function workerWinterGeometry() {
  if (workerWinterGeo) return workerWinterGeo;
  const rng = makeRng(8801);
  const coat = '#565a4c';
  const coatDark = '#44483d';
  const scarf = '#9f4735';
  const fur = '#d9d0be';
  const cap = '#40453d';
  workerWinterGeo = baked(rng, [
    { geo: new THREE.BoxGeometry(0.58, 0.62, 0.38), color: coat, y: 0.27 },
    { geo: new THREE.BoxGeometry(0.68, 0.16, 0.42), color: coat, y: 0.54 },
    { geo: new THREE.BoxGeometry(0.67, 0.045, 0.43), color: coatDark, y: 0.465 },
    { geo: new THREE.BoxGeometry(0.36, 0.09, 0.35), color: scarf, y: 0.66 },
    { geo: new THREE.BoxGeometry(0.09, 0.36, 0.05), color: scarf, x: 0.12, y: 0.48, z: 0.2, rz: -0.07 },
    { geo: new THREE.BoxGeometry(0.075, 0.56, 0.03), color: coatDark, y: 0.27, z: 0.2 },
    // Tall fur cap with brim and side ear flaps: hides hat or bonnet below.
    { geo: new THREE.CylinderGeometry(0.19, 0.208, 0.36, 8), color: cap, y: 0.98 },
    { geo: new THREE.CylinderGeometry(0.242, 0.252, 0.075, 9), color: fur, y: 0.81 },
    { geo: new THREE.IcosahedronGeometry(0.06, 0), color: fur, y: 1.18 },
    { geo: new THREE.BoxGeometry(0.06, 0.21, 0.16), color: fur, x: -0.195, y: 0.69, z: -0.01 },
    { geo: new THREE.BoxGeometry(0.06, 0.21, 0.16), color: fur, x: 0.195, y: 0.69, z: -0.01 },
  ]);
  return workerWinterGeo;
}

/** Fade winter clothing on all worker models (farmers, crews, site workers). */
export function setWorkerWinter(amount = 0) {
  const next = clamp(amount, 0, 1);
  if (Math.abs(next - workerWinterAmount) < 0.002) return;
  workerWinterAmount = next;
  WINTER_MATERIAL.opacity = next;
  const visible = next > 0.02;
  for (const mesh of WINTER_MESHES) mesh.visible = visible;
}
// The wife's face is a separate, unlit mesh. Under the bonnet brim the lit
// facets of a merged head read as a dark beard; flat skin and clear features
// read as a face at this size.
const FACE_MATERIAL = new THREE.MeshBasicMaterial({ vertexColors: true });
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

// Plain dress, long sleeves, white apron and prayer cap: the farm wife reads
// as a woman from the far side of the field, where a face cannot.
const FEMALE = {
  tunic: '#62778a',
  tunicDark: '#4a5b68',
  pants: '#3f3a32',
  cap: '#f2ecdb',
  apron: '#eee7d4',
  face: '#e8bd96',
};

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

export function createWorkerModel(variant = 0, options = {}) {
  const rng = makeRng(7400 + variant * 97);
  const female = options.female === true;
  const colors = female ? { ...VARIANTS[variant % VARIANTS.length], ...FEMALE } : VARIANTS[variant % VARIANTS.length];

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

  // ---- Torso, cap and skirt: one static mesh -------------------------------
  // The wife's build is a separate set of parts: a long plain dress, a white
  // apron and a prayer cap instead of the men's hat and beard. Her face is
  // built apart so it can use the softer material above.
  const faceParts = [
    { geo: new THREE.SphereGeometry(0.142, 10, 8), color: colors.face ?? SKIN, sx: 0.9, sy: 1.04, sz: 0.94, y: 0.71, z: 0.02 },
    { geo: new THREE.BoxGeometry(0.035, 0.035, 0.04), color: colors.face ?? SKIN, y: 0.706, z: 0.155 },
    { geo: new THREE.BoxGeometry(0.02, 0.022, 0.012), color: '#3b2b22', x: -0.054, y: 0.727, z: 0.16 },
    { geo: new THREE.BoxGeometry(0.02, 0.022, 0.012), color: '#3b2b22', x: 0.054, y: 0.727, z: 0.16 },
    // a small upturned mouth, two halves meeting low in the middle
    { geo: new THREE.BoxGeometry(0.026, 0.008, 0.01), color: '#b06e5f', x: -0.012, y: 0.663, z: 0.154, rz: -0.18 },
    { geo: new THREE.BoxGeometry(0.026, 0.008, 0.01), color: '#b06e5f', x: 0.012, y: 0.663, z: 0.154, rz: 0.18 },
    { geo: new THREE.BoxGeometry(0.03, 0.006, 0.01), color: '#8a6248', x: -0.054, y: 0.752, z: 0.158 },
    { geo: new THREE.BoxGeometry(0.03, 0.006, 0.01), color: '#8a6248', x: 0.054, y: 0.752, z: 0.158 },
  ];
  const torsoParts = female
    ? [
        { geo: new THREE.BoxGeometry(0.4, 0.5, 0.27), color: colors.tunic, y: 0.29 },
        { geo: new THREE.BoxGeometry(0.42, 0.07, 0.29), color: colors.tunicDark, y: 0.04 },
        { geo: new THREE.BoxGeometry(0.44, 0.11, 0.28), color: colors.tunicDark, y: 0.44 },
        // white apron bib and collar
        { geo: new THREE.BoxGeometry(0.28, 0.3, 0.025), color: colors.apron, y: 0.34, z: 0.14 },
        { geo: new THREE.BoxGeometry(0.23, 0.045, 0.22), color: colors.apron, y: 0.525 },
        // white bonnet: crown, front brim, neck curtain, chin tie
        { geo: new THREE.SphereGeometry(0.172, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.45), color: colors.cap, y: 0.71 },
        { geo: new THREE.BoxGeometry(0.32, 0.025, 0.16), color: colors.cap, y: 0.812, z: 0.07, rx: 0.24 },
        { geo: new THREE.BoxGeometry(0.26, 0.23, 0.035), color: colors.cap, y: 0.65, z: -0.15 },
        { geo: new THREE.BoxGeometry(0.22, 0.025, 0.02), color: colors.cap, y: 0.61, z: 0.1 },
        // long skirt with a darker hem
        { geo: new THREE.CylinderGeometry(0.2, 0.31, 0.88, 8), color: colors.tunic, y: -0.19 },
        { geo: new THREE.CylinderGeometry(0.315, 0.315, 0.05, 8), color: colors.tunicDark, y: -0.62 },
        // apron waistband and a curved apron panel over the skirt
        { geo: new THREE.CylinderGeometry(0.217, 0.217, 0.055, 8), color: colors.apron, y: 0.22 },
        { geo: new THREE.CylinderGeometry(0.21, 0.31, 0.74, 8, 1, true, -0.62, 1.24), color: colors.apron, y: -0.16 },
      ]
    : [
        { geo: new THREE.BoxGeometry(0.46, 0.52, 0.3), color: colors.tunic, y: 0.29 },
        { geo: new THREE.BoxGeometry(0.5, 0.08, 0.34), color: '#3c2f21', y: 0.03 },
        { geo: new THREE.BoxGeometry(0.36, 0.12, 0.06), color: colors.tunicDark, y: 0.49, z: 0.14 },
        { geo: new THREE.BoxGeometry(0.44, 0.16, 0.3), color: colors.tunicDark, y: 0.44 },
        { geo: new THREE.IcosahedronGeometry(0.145, 0), color: SKIN, y: 0.71, z: 0.02 },
        { geo: new THREE.BoxGeometry(0.2, 0.15, 0.1), color: colors.beard, y: 0.63, z: 0.1 },
        { geo: new THREE.BoxGeometry(0.05, 0.045, 0.05), color: SKIN, y: 0.72, z: 0.15 },
        { geo: new THREE.CylinderGeometry(0.25, 0.25, 0.035, 8), color: colors.hat, y: 0.82 },
        { geo: new THREE.CylinderGeometry(0.13, 0.15, 0.17, 8), color: colors.hat, y: 0.9 },
      ];
  const torso = new THREE.Mesh(baked(rng, torsoParts), MATERIAL);
  torso.castShadow = true;
  torso.receiveShadow = true;
  hips.add(torso);

  // Winter coat, scarf and fur cap, shown as the winter weight rises.
  const winterWear = new THREE.Mesh(workerWinterGeometry(), WINTER_MATERIAL);
  winterWear.castShadow = true;
  winterWear.receiveShadow = true;
  winterWear.visible = workerWinterAmount > 0.02;
  winterWear.name = 'worker-winter-wear';
  hips.add(winterWear);
  WINTER_MESHES.push(winterWear);

  if (female) {
    const face = new THREE.Mesh(baked(rng, faceParts), FACE_MATERIAL);
    face.castShadow = false;
    face.receiveShadow = false;
    hips.add(face);
  }

  // ---- Arms ----------------------------------------------------------------
  // The axe is baked into the right arm's geometry rather than parented to it:
  // it never moves relative to the hand, so one merged mesh does the same job.
  const arms = [-1, 1].map((side) => {
    const pivot = joint(hips, { x: side * (female ? 0.26 : 0.3), y: 0.5 });
    const parts = [
      { geo: new THREE.IcosahedronGeometry(0.09, 0), color: colors.tunicDark },
      { geo: new THREE.CylinderGeometry(0.07, 0.062, 0.3, 6), color: colors.tunic, y: -0.16 },
      // The wife's dress has long sleeves; the men's forearms stay bare.
      { geo: new THREE.CylinderGeometry(0.06, 0.052, 0.28, 6), color: female ? colors.tunic : SKIN, y: -0.44 },
      { geo: new THREE.IcosahedronGeometry(0.07, 0), color: SKIN, y: -0.6 },
    ];
    if (side === 1 && options.axe !== false) {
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

  if (female) body.scale.setScalar(0.93);
  return { group: root, setAnim, height: female ? 1.72 : 1.85, carried, planks };
}
