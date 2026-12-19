/**
 * EnemyModels — three silhouettes you can tell apart at a glance from across
 * a dark cave: a squat mossy grubber, a tall spindly skitterling, a hulking
 * stone brute. Facing is +Z. Movement is procedural.
 */
import * as THREE from 'three';
import { box, cyl, ball, joint, mat, part } from './ModelUtils.js';
import { clamp } from '../core/MathUtils.js';
import { flatten, merge, paint } from '../render/GeoUtils.js';

const EYE = new THREE.MeshStandardMaterial({
  color: '#ffd08a',
  emissive: '#ff8a3c',
  emissiveIntensity: 1.1,
  flatShading: true,
});

function eye(parent, x, y, z, r = 0.035) {
  const e = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), EYE);
  e.position.set(x, y, z);
  parent.add(e);
  return e;
}

/* ------------------------------------------------------------------ */
/* Mossback Grubber — squat, hunched, slow, dumb                       */
/* ------------------------------------------------------------------ */
function createGrubber() {
  const root = new THREE.Group();
  root.name = 'grubber';
  const body = joint(root, { y: 0.68 });

  const hide = mat('#5d6b45');
  const hideDark = mat('#47543a');
  const moss = mat('#6d7f45');
  const tusk = mat('#d9cfae');

  body.add(part(box(0.92, 0.62, 0.78), hide, { rx: 0.16 }));
  body.add(part(ball(0.34, 0), moss, { x: 0, y: 0.34, z: -0.2, sy: 0.7, sx: 1.15 }));
  body.add(part(box(1.0, 0.16, 0.5), hideDark, { y: -0.28, z: 0.04 }));

  const head = joint(body, { y: 0.28, z: 0.34 });
  head.add(part(box(0.44, 0.4, 0.42), hide, { rx: 0.12 }));
  head.add(part(box(0.42, 0.14, 0.34), hideDark, { y: -0.2, z: 0.06 }));
  head.add(part(cyl(0.015, 0.05, 0.16, 4), tusk, { x: -0.13, y: -0.14, z: 0.2, rx: -0.5 }));
  head.add(part(cyl(0.015, 0.05, 0.16, 4), tusk, { x: 0.13, y: -0.14, z: 0.2, rx: -0.5 }));
  eye(head, -0.1, 0.08, 0.21, 0.03);
  eye(head, 0.1, 0.08, 0.21, 0.03);
  // Mossy spines down the back.
  for (let i = 0; i < 3; i++) {
    body.add(part(new THREE.ConeGeometry(0.11, 0.26, 4), moss, { y: 0.32 - i * 0.05, z: -0.05 - i * 0.2, rx: -0.5 }));
  }

  const legs = [];
  for (const side of [-1, 1]) {
    const hip = joint(body, { x: side * 0.26, y: -0.26 });
    hip.add(part(cyl(0.14, 0.11, 0.44, 5), hideDark, { y: -0.22 }));
    hip.add(part(box(0.22, 0.1, 0.28), hideDark, { y: -0.44, z: 0.06 }));
    legs.push({ hip, side });
  }

  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = joint(body, { x: side * 0.48, y: 0.16 });
    shoulder.add(part(cyl(0.12, 0.09, 0.4, 5), hide, { y: -0.2 }));
    shoulder.add(part(ball(0.12, 0), hideDark, { y: -0.42 }));
    arms.push({ shoulder, side });
    if (side === 1) {
      shoulder.add(part(box(0.12, 0.62, 0.12), '#6b5638', { y: -0.62, rz: 0.2 }));
      shoulder.add(part(ball(0.16, 0), '#5a4a30', { y: -0.92, z: 0.06 }));
    }
  }

  let phase = 0;
  let t = 0;
  function setAnim(dt, s = {}) {
    t += dt;
    const move = clamp(s.moveRatio ?? 0, 0, 1.4);
    phase += dt * (2.2 + move * 6.5);
    const swing = Math.sin(phase);
    const amp = 0.3 + move * 0.55;

    legs.forEach((leg, i) => {
      leg.hip.rotation.x = swing * (i === 0 ? 1 : -1) * amp;
      leg.hip.rotation.z = leg.side * 0.08;
    });
    arms.forEach((arm, i) => {
      arm.shoulder.rotation.x = swing * (i === 0 ? -1 : 1) * amp * 0.45;
      arm.shoulder.rotation.z = arm.side * 0.22;
    });
    body.position.y = 0.68 + Math.abs(swing) * 0.035 * move;
    body.rotation.z = swing * 0.07 * move;
    body.rotation.x = 0.12 + move * 0.06;
    head.rotation.x = s.attackPhase != null ? -0.4 * Math.sin(s.attackPhase * Math.PI) : 0.05 + Math.sin(t * 1.7) * 0.04;

    if (s.calm) {
      body.rotation.x = 0.26;
      head.rotation.x = 0.32;
      body.position.y = 0.6;
    }
    if (s.attackPhase != null) {
      body.rotation.x = 0.02 - Math.sin(s.attackPhase * Math.PI) * 0.25;
      arms.forEach((a) => {
        a.shoulder.rotation.x = -Math.sin(s.attackPhase * Math.PI) * 1.1;
      });
    }
  }

  return { group: root, setAnim, height: 1.35 };
}

/* ------------------------------------------------------------------ */
/* Skitterling — fast, spindly, four legs                              */
/* ------------------------------------------------------------------ */
function createSkitterling() {
  const root = new THREE.Group();
  root.name = 'skitterling';
  const body = joint(root, { y: 1.0 });

  const chitin = mat('#8a7fa2');
  const chitinDark = mat('#645a76');
  const plate = mat('#b3a6c6');

  const thorax = part(ball(0.26, 0), chitin, { sy: 1.15, sz: 1.35 });
  body.add(thorax);
  body.add(part(ball(0.2, 0), chitinDark, { y: -0.02, z: -0.4, sy: 0.9, sz: 1.2 }));
  body.add(part(ball(0.12, 0), plate, { y: 0.16, z: 0.05, sy: 0.6, sz: 1.1 }));

  const head = joint(body, { y: 0.08, z: 0.36 });
  head.add(part(new THREE.ConeGeometry(0.15, 0.42, 5), chitin, { z: 0.16, rx: Math.PI / 2 }));
  head.add(part(box(0.16, 0.1, 0.12), chitinDark, { y: -0.1, z: 0.12 }));
  eye(head, -0.09, 0.06, 0.2, 0.03);
  eye(head, 0.09, 0.06, 0.2, 0.03);
  for (const side of [-1, 1]) {
    head.add(part(cyl(0.008, 0.018, 0.5, 4), chitinDark, { x: side * 0.08, y: 0.22, z: -0.12, rx: -0.5, rz: side * 0.3 }));
    head.add(part(cyl(0.01, 0.03, 0.14, 4), '#c8b6d6', { x: side * 0.05, y: -0.14, z: 0.28, rx: 1.0 }));
  }

  // Four stilt legs, each with a raised knee.
  const legs = [];
  const legDefs = [
    { z: 0.22, side: -1 },
    { z: 0.22, side: 1 },
    { z: -0.16, side: -1 },
    { z: -0.16, side: 1 },
  ];
  for (const def of legDefs) {
    const hip = joint(body, { x: def.side * 0.16, y: 0.02, z: def.z });
    hip.add(part(cyl(0.035, 0.028, 0.5, 4), chitinDark, { y: -0.22, rz: def.side * 0.55 }));
    const knee = joint(hip, { x: def.side * 0.24, y: -0.4 });
    knee.add(part(cyl(0.028, 0.018, 0.72, 4), chitin, { y: -0.34, rz: -def.side * 0.18 }));
    knee.add(part(box(0.09, 0.05, 0.14), chitinDark, { y: -0.7, z: 0.04 }));
    legs.push({ hip, knee, side: def.side, phase: (def.z > 0 ? 0 : Math.PI) + (def.side > 0 ? Math.PI * 0.5 : 0) });
  }

  let t = 0;
  function setAnim(dt, s = {}) {
    t += dt;
    const move = clamp(s.moveRatio ?? 0, 0, 1.5);
    const speed = 6 + move * 16;
    body.position.y = 1.0 + Math.sin(t * speed * 0.32) * 0.022 * (0.4 + move);
    body.rotation.x = 0.08 + move * 0.1;
    body.rotation.z = Math.sin(t * speed * 0.16) * 0.05 * move;

    legs.forEach((leg) => {
      const p = t * speed * 0.34 + leg.phase;
      leg.hip.rotation.x = Math.sin(p) * 0.28 * (0.35 + move);
      leg.knee.rotation.x = Math.cos(p) * 0.22 * (0.35 + move);
    });

    head.rotation.y = Math.sin(t * 1.3) * 0.18 + (s.calm ? 0.4 : 0);
    head.rotation.x = s.calm ? 0.35 : Math.sin(t * 2.1) * 0.06;
    if (s.attackPhase != null) {
      head.rotation.x = -0.5 * Math.sin(s.attackPhase * Math.PI);
      body.position.y = 1.0 + Math.sin(s.attackPhase * Math.PI) * 0.18;
    }
  }

  return { group: root, setAnim, height: 1.7 };
}

/* ------------------------------------------------------------------ */
/* Stonehide Brute — huge, slow, heavy                                 */
/* ------------------------------------------------------------------ */
function createBrute() {
  const root = new THREE.Group();
  root.name = 'brute';
  const body = joint(root, { y: 1.42 });

  const stone = mat('#6b6156');
  const stoneDark = mat('#544b41');
  const plate = mat('#837868');
  const moss = mat('#5f6b45');

  body.add(part(box(1.42, 1.05, 0.98), stone, { y: 0.34 }));
  body.add(part(box(1.24, 0.6, 0.92), stoneDark, { y: -0.3 }));
  for (const side of [-1, 1]) {
    body.add(part(ball(0.44, 0), plate, { x: side * 0.76, y: 0.6, sy: 0.85 }));
  }
  // Rocky back plates.
  for (let i = 0; i < 3; i++) {
    body.add(part(box(0.42, 0.5, 0.3), plate, { y: 0.85 - i * 0.24, z: -0.5, rx: -0.25, ry: i * 0.2, sx: 1 - i * 0.15 }));
  }
  body.add(part(ball(0.3, 0), moss, { y: 0.95, z: -0.36, sy: 0.5, sx: 1.4 }));

  const head = joint(body, { y: 0.86, z: 0.14 });
  head.add(part(box(0.46, 0.42, 0.44), stone, {}));
  head.add(part(box(0.38, 0.12, 0.1), stoneDark, { y: -0.14, z: 0.22 }));
  eye(head, -0.11, 0.06, 0.22, 0.04);
  eye(head, 0.11, 0.06, 0.22, 0.04);
  for (const side of [-1, 1]) {
    head.add(part(new THREE.ConeGeometry(0.05, 0.20, 4), plate, { x: side * 0.2, y: 0.16, z: -0.02, rz: side * 0.5 }));
  }

  const legs = [];
  for (const side of [-1, 1]) {
    const hip = joint(body, { x: side * 0.4, y: -0.5 });
    hip.add(part(cyl(0.24, 0.19, 0.7, 6), stoneDark, { y: -0.35 }));
    const knee = joint(hip, { y: -0.7 });
    knee.add(part(cyl(0.19, 0.15, 0.62, 6), stone, { y: -0.31 }));
    knee.add(part(box(0.34, 0.18, 0.5), stoneDark, { y: -0.62, z: 0.08 }));
    legs.push({ hip, knee, side });
  }

  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = joint(body, { x: side * 0.82, y: 0.58 });
    shoulder.add(part(cyl(0.2, 0.17, 0.62, 6), stone, { y: -0.31 }));
    const elbow = joint(shoulder, { y: -0.62 });
    elbow.add(part(cyl(0.17, 0.15, 0.6, 6), stoneDark, { y: -0.3 }));
    elbow.add(part(ball(0.24, 0), plate, { y: -0.64 }));
    arms.push({ shoulder, elbow, side });
  }

  let phase = 0;
  let t = 0;
  function setAnim(dt, s = {}) {
    t += dt;
    const move = clamp(s.moveRatio ?? 0, 0, 1.2);
    phase += dt * (1.4 + move * 4.2);
    const swing = Math.sin(phase);
    const amp = 0.18 + move * 0.42;

    legs.forEach((leg, i) => {
      leg.hip.rotation.x = swing * (i === 0 ? 1 : -1) * amp;
      leg.knee.rotation.x = Math.max(0, swing * (i === 0 ? 1 : -1)) * amp * 0.8;
    });
    arms.forEach((arm, i) => {
      arm.shoulder.rotation.x = swing * (i === 0 ? -1 : 1) * amp * 0.5;
      arm.shoulder.rotation.z = arm.side * 0.2;
      arm.elbow.rotation.x = 0.2;
    });

    body.position.y = 1.42 + Math.abs(swing) * 0.05 * move;
    body.rotation.z = swing * 0.05 * move;
    body.rotation.x = 0.06 + move * 0.04;
    head.rotation.x = Math.sin(t * 1.1) * 0.03;

    if (s.calm) {
      body.rotation.x = 0.22;
      body.position.y = 1.34;
      head.rotation.x = 0.28;
      arms.forEach((a) => {
        a.shoulder.rotation.x = 0.15;
        a.shoulder.rotation.z = a.side * 0.1;
      });
    }
    if (s.attackPhase != null) {
      const raise = Math.sin(Math.min(s.attackPhase, 0.6) / 0.6 * Math.PI * 0.5);
      const slam = s.attackPhase > 0.6 ? Math.sin(((s.attackPhase - 0.6) / 0.4) * Math.PI) : 0;
      arms.forEach((a) => {
        a.shoulder.rotation.x = -raise * 1.9 + slam * 0.6;
        a.elbow.rotation.x = 0.3 + raise * 0.4;
      });
      body.rotation.x = 0.1 + raise * 0.1 - slam * 0.2;
    }
  }

  return { group: root, setAnim, height: 2.9 };
}

/* ------------------------------------------------------------------ */
/* Strawscare — a training dummy: post, crossbar, straw and a sack head */
/* ------------------------------------------------------------------ */
function createDummy() {
  const root = new THREE.Group();
  root.name = 'dummy';

  const wood = mat('#6b5540');
  const woodDark = mat('#4e3f2c');
  const straw = mat('#c9a558');
  const strawDark = mat('#a8863d');
  const burlap = mat('#b6a37c');
  const cloth = mat('#6d7a52');
  const twine = mat('#8a7a5a');

  // Post, foot and crossbar: the frame a scarecrow is built on.
  root.add(part(cyl(0.085, 0.12, 2.05, 6), wood, { y: 1.02 }));
  root.add(part(box(0.66, 0.1, 0.66), woodDark, { y: 0.05 }));
  root.add(part(box(1.86, 0.11, 0.11), wood, { y: 1.62, rz: 0.02 }));

  const body = joint(root, { y: 1.16 });
  // A shirt tied off at the waist, straw spilling from the hem.
  body.add(part(box(0.74, 0.72, 0.4), cloth, { y: 0.06, rx: 0.04 }));
  body.add(part(box(0.8, 0.1, 0.46), twine, { y: -0.3 }));
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.45;
    body.add(
      part(cyl(0.02, 0.05, 0.36, 4), straw, {
        x: Math.sin(a) * 0.22,
        y: -0.44,
        z: Math.cos(a) * 0.14,
        rx: 0.5,
        rz: a * 0.5,
      })
    );
  }
  body.add(part(ball(0.16, 0), straw, { y: 0.4, sx: 1.3, sy: 0.7 }));

  const head = joint(root, { y: 1.86 });
  head.add(part(ball(0.23, 0), burlap, { sy: 1.15 }));
  // Stitched eyes and a crooked mouth.
  head.add(part(box(0.1, 0.035, 0.02), woodDark, { x: -0.09, y: 0.04, z: 0.21, rz: 0.5 }));
  head.add(part(box(0.1, 0.035, 0.02), woodDark, { x: 0.09, y: 0.04, z: 0.21, rz: -0.5 }));
  head.add(part(box(0.16, 0.03, 0.02), woodDark, { y: -0.1, z: 0.21, rz: 0.08 }));
  // A floppy straw hat, so it reads as a scarecrow at a glance.
  head.add(part(cyl(0.34, 0.34, 0.03, 8), strawDark, { y: 0.2 }));
  head.add(part(new THREE.ConeGeometry(0.23, 0.34, 7), strawDark, { y: 0.34, z: -0.04, rz: 0.12 }));

  // Straw arms roped to the crossbar, hanging like empty sleeves.
  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = joint(root, { x: side * 0.86, y: 1.6 });
    shoulder.add(part(cyl(0.1, 0.06, 0.62, 5), cloth, { y: -0.32, rz: side * 0.08 }));
    shoulder.add(part(ball(0.11, 0), twine, { y: -0.4 }));
    for (let i = 0; i < 4; i++) {
      shoulder.add(
        part(cyl(0.012, 0.03, 0.26, 4), straw, {
          x: (i - 1.5) * 0.05,
          y: -0.72,
          rz: (i - 1.5) * 0.12,
          rx: 0.1,
        })
      );
    }
    arms.push({ shoulder, side });
  }

  // It stands in the wind: a sway, not a gait.
  let t = 0;
  function setAnim(dt) {
    t += dt;
    const sway = Math.sin(t * 0.85) * 0.03 + Math.sin(t * 2.3) * 0.008;
    body.rotation.z = sway;
    head.rotation.z = -sway * 0.7;
    head.rotation.y = Math.sin(t * 0.47) * 0.14;
    for (const arm of arms) {
      arm.shoulder.rotation.z = arm.side * (0.06 + Math.sin(t * 0.9) * 0.02);
    }
  }

  return { group: root, setAnim, height: 2.15 };
}

/* ------------------------------------------------------------------ */
/* Thornclaw Raider — the tribe's fighter: squat, horned, bone-plated.  */
/* A cousin of the mossback grubber, grown meaner: painted hide, a      */
/* horned skull cap, a war club. Facing is +Z.                          */
/* ------------------------------------------------------------------ */
function createRaider() {
  const root = new THREE.Group();
  root.name = 'raider';
  const body = joint(root, { y: 0.74 });

  const hide = mat('#7a5a3a');
  const hideDark = mat('#5e4329');
  const paint = mat('#a8472f');
  const ochre = mat('#c08a3a');
  const bone = mat('#d8ccb0');
  const fur = mat('#6d6248');

  // Hunched torso, a hide kilt and a bone-plate chest.
  body.add(part(box(0.9, 0.66, 0.74), hide, { rx: 0.18 }));
  body.add(part(box(0.94, 0.22, 0.76), hideDark, { y: -0.3, rx: 0.1 }));
  body.add(part(box(0.62, 0.42, 0.12), ochre, { y: 0.12, z: 0.34, rx: 0.18 }));
  body.add(part(box(0.3, 0.12, 0.06), paint, { y: 0.16, z: 0.42, rx: 0.18 }));
  // A fur ruff over the shoulders, and bead strings down one side.
  body.add(part(ball(0.36, 0), fur, { y: 0.3, z: -0.16, sy: 0.55, sx: 1.25 }));
  for (let i = 0; i < 3; i++) {
    body.add(part(ball(0.045, 0), bone, { x: 0.36, y: 0.18 - i * 0.12, z: 0.3 }));
  }
  // A small hide pack on the back.
  body.add(part(box(0.4, 0.38, 0.22), hideDark, { y: 0.16, z: -0.42 }));

  const head = joint(body, { y: 0.3, z: 0.32 });
  head.add(part(box(0.46, 0.42, 0.44), hide, { rx: 0.1 }));
  // A band across the eyes and the tusked jaw.
  head.add(part(box(0.48, 0.09, 0.46), paint, { y: 0.04 }));
  head.add(part(box(0.44, 0.16, 0.36), hideDark, { y: -0.22, z: 0.06 }));
  head.add(part(cyl(0.015, 0.055, 0.2, 4), bone, { x: -0.14, y: -0.16, z: 0.22, rx: -0.5 }));
  head.add(part(cyl(0.015, 0.055, 0.2, 4), bone, { x: 0.14, y: -0.16, z: 0.22, rx: -0.5 }));
  eye(head, -0.11, 0.04, 0.22, 0.032);
  eye(head, 0.11, 0.04, 0.22, 0.032);
  // Horned skull cap.
  head.add(part(ball(0.27, 0), bone, { y: 0.24, sy: 0.55, sz: 1.0 }));
  for (const side of [-1, 1]) {
    head.add(part(new THREE.ConeGeometry(0.07, 0.4, 4), bone, { x: side * 0.24, y: 0.3, z: 0.02, rz: -side * 0.9 }));
  }
  // A feather tuft at the back of the cap.
  head.add(part(box(0.06, 0.5, 0.02), paint, { y: 0.4, z: -0.1, rx: -0.45 }));

  const legs = [];
  for (const side of [-1, 1]) {
    const hip = joint(body, { x: side * 0.26, y: -0.28 });
    hip.add(part(cyl(0.15, 0.11, 0.46, 5), hideDark, { y: -0.23 }));
    hip.add(part(box(0.06, 0.32, 0.34), fur, { x: side * 0.1, y: -0.12 }));
    hip.add(part(box(0.24, 0.1, 0.3), hideDark, { y: -0.46, z: 0.06 }));
    legs.push({ hip, side });
  }

  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = joint(body, { x: side * 0.47, y: 0.16 });
    shoulder.add(part(cyl(0.12, 0.09, 0.42, 5), hide, { y: -0.21 }));
    shoulder.add(part(ball(0.12, 0), hideDark, { y: -0.44 }));
    // Bone wrist guards.
    shoulder.add(part(cyl(0.13, 0.13, 0.08, 5), bone, { y: -0.34 }));
    arms.push({ shoulder, side });
    if (side === 1) {
      // War club: a thick haft with a knuckled bone head.
      shoulder.add(part(cyl(0.05, 0.06, 0.8, 5), hideDark, { y: -0.66, rz: 0.16 }));
      shoulder.add(part(ball(0.17, 0), bone, { x: 0.07, y: -1.04, sz: 1.25 }));
      shoulder.add(part(ball(0.06, 0), hideDark, { x: 0.07, y: -1.04, z: 0.16 }));
    } else {
      // A short stabbing spear on the other side.
      shoulder.add(part(cyl(0.025, 0.03, 1.2, 4), hideDark, { y: -0.68, rx: 0.1 }));
      shoulder.add(part(new THREE.ConeGeometry(0.06, 0.24, 4), bone, { y: -1.34, z: 0.06, rx: 0.1 }));
    }
  }

  let phase = 0;
  let t = 0;
  function setAnim(dt, s = {}) {
    t += dt;
    const move = clamp(s.moveRatio ?? 0, 0, 1.4);
    phase += dt * (2.4 + move * 7.2);
    const swing = Math.sin(phase);
    const amp = 0.32 + move * 0.62;

    legs.forEach((leg, i) => {
      leg.hip.rotation.x = swing * (i === 0 ? 1 : -1) * amp;
      leg.hip.rotation.z = leg.side * 0.08;
    });
    arms.forEach((arm, i) => {
      arm.shoulder.rotation.x = swing * (i === 0 ? -1 : 1) * amp * 0.5;
      arm.shoulder.rotation.z = arm.side * 0.24;
    });
    body.position.y = 0.74 + Math.abs(swing) * 0.04 * move;
    body.rotation.z = swing * 0.08 * move;
    body.rotation.x = 0.16 + move * 0.06;
    head.rotation.y = Math.sin(t * 0.9) * 0.12;
    head.rotation.x = s.attackPhase != null ? -0.35 * Math.sin(s.attackPhase * Math.PI) : Math.sin(t * 1.9) * 0.03;

    if (s.calm) {
      body.rotation.x = 0.3;
      body.position.y = 0.66;
      head.rotation.x = 0.36;
      head.rotation.y = 0.3;
      arms.forEach((a) => {
        a.shoulder.rotation.x = 0.1;
        a.shoulder.rotation.z = a.side * 0.1;
      });
    }
    if (s.attackPhase != null) {
      const raise = Math.sin(Math.min(s.attackPhase, 0.55) / 0.55 * Math.PI * 0.5);
      const drop = s.attackPhase > 0.55 ? Math.sin(((s.attackPhase - 0.55) / 0.45) * Math.PI) : 0;
      // The club arm swings over; the spear arm braces.
      arms[1].shoulder.rotation.x = -raise * 2.1 + drop * 0.5;
      arms[0].shoulder.rotation.x = -0.4 + raise * 0.3;
      body.rotation.x = 0.14 + raise * 0.08 - drop * 0.18;
    }
  }

  return { group: root, setAnim, height: 1.5 };
}

/* ------------------------------------------------------------------ */
/* Thornclaw Tribesman — the camp's own people: taller, robed in hide, */
/* hooded, staff in hand. They work the fires and the drums.            */
/* ------------------------------------------------------------------ */
function createTribesman() {
  const root = new THREE.Group();
  root.name = 'tribesman';
  const body = joint(root, { y: 0.98 });

  const robe = mat('#6a5236');
  const robeDark = mat('#4f3c27');
  const paint = mat('#a8472f');
  const ochre = mat('#c08a3a');
  const bone = mat('#d8ccb0');
  const pole = mat('#7a5f3d');
  const skin = mat('#9c7d5c');

  // Robe: a tapered slab that flares to the ground.
  body.add(part(cyl(0.3, 0.44, 1.3, 6), robe, { y: -0.4 }));
  body.add(part(cyl(0.42, 0.46, 0.16, 6), robeDark, { y: -1.0 }));
  body.add(part(box(0.5, 0.34, 0.16), robe, { y: 0.24 }));
  // A sash, painted, tied at the waist.
  body.add(part(cyl(0.38, 0.38, 0.1, 6), paint, { y: -0.16 }));
  body.add(part(box(0.12, 0.5, 0.06), paint, { x: 0.14, y: -0.32, z: 0.32 }));
  // Fur mantle and a necklace of teeth.
  body.add(part(ball(0.3, 0), robeDark, { y: 0.36, sx: 1.25, sy: 0.55 }));
  for (let i = 0; i < 5; i++) {
    body.add(part(new THREE.ConeGeometry(0.025, 0.09, 4), bone, { x: -0.16 + i * 0.08, y: 0.16, z: 0.3, rx: Math.PI }));
  }
  // Painted chest band.
  body.add(part(box(0.42, 0.07, 0.02), ochre, { y: 0.02, z: 0.27 }));

  const head = joint(body, { y: 0.52, z: 0.02 });
  head.add(part(box(0.3, 0.34, 0.3), skin, {}));
  // A deep hood with a bone brow.
  head.add(part(ball(0.28, 0), robe, { y: 0.08, z: -0.04, sy: 1.1 }));
  head.add(part(new THREE.ConeGeometry(0.28, 0.5, 6), robeDark, { y: 0.28, z: -0.08, rx: -0.3 }));
  head.add(part(box(0.3, 0.06, 0.1), bone, { y: 0.1, z: 0.16 }));
  eye(head, -0.07, 0.0, 0.16, 0.026);
  eye(head, 0.07, 0.0, 0.16, 0.026);

  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = joint(body, { x: side * 0.31, y: 0.34 });
    shoulder.add(part(cyl(0.1, 0.08, 0.56, 5), robe, { y: -0.27 }));
    shoulder.add(part(ball(0.075, 0), skin, { y: -0.58 }));
    shoulder.add(part(cyl(0.1, 0.1, 0.06, 5), ochre, { y: -0.46 }));
    arms.push({ shoulder, side });
    if (side === 1) {
      // A tall carved staff, bone set at the head.
      shoulder.add(part(cyl(0.028, 0.036, 1.7, 4), pole, { y: -0.55, z: 0.06 }));
      shoulder.add(part(ball(0.1, 0), bone, { y: 0.33, z: 0.06 }));
      shoulder.add(part(cyl(0.04, 0.04, 0.1, 4), paint, { y: 0.2, z: 0.06 }));
    }
  }

  let phase = 0;
  let t = 0;
  function setAnim(dt, s = {}) {
    t += dt;
    const move = clamp(s.moveRatio ?? 0, 0, 1.2);
    phase += dt * (2 + move * 6);
    const swing = Math.sin(phase);
    const amp = 0.22 + move * 0.45;

    for (let i = 0; i < arms.length; i++) {
      const arm = arms[i];
      arm.shoulder.rotation.x = swing * (i === 0 ? 1 : -1) * amp * 0.6;
      arm.shoulder.rotation.z = arm.side * 0.12;
    }
    body.position.y = 0.98 + Math.abs(swing) * 0.03 * move;
    body.rotation.x = 0.05 + move * 0.05;
    body.rotation.z = swing * 0.04 * move;
    head.rotation.y = Math.sin(t * 0.6) * 0.25;
    head.rotation.x = Math.sin(t * 1.3) * 0.04;

    if (s.calm) {
      body.rotation.x = 0.02;
      head.rotation.x = 0.12;
    }
    if (s.attackPhase != null) {
      const strike = Math.sin(s.attackPhase * Math.PI);
      arms[1].shoulder.rotation.x = -strike * 1.4;
      arms[0].shoulder.rotation.x = -strike * 0.5;
      body.rotation.x = 0.05 - strike * 0.12;
    }
  }

  return { group: root, setAnim, height: 1.95 };
}

/* ------------------------------------------------------------------ */
/* The traveller — one person on the road, the bard's own size. Plain   */
/* grey-green road clothes, a hood lying on the shoulders, a satchel.  */
/* Nothing on it changes as the vale goes on, on purpose.               */
/* ------------------------------------------------------------------ */
function createHerald() {
  const root = new THREE.Group();
  root.name = 'herald';
  const body = joint(root, { y: 0.98 });

  const cloth = mat('#7f8574');
  const clothDark = mat('#656b5d');
  const skin = mat('#a9866a');
  const hair = mat('#3f3327');
  const leather = mat('#6d5334');

  // A plain tunic, belted, with a short mantle over the shoulders.
  body.add(part(cyl(0.24, 0.3, 1.0, 6), cloth, { y: -0.08 }));
  body.add(part(cyl(0.3, 0.32, 0.11, 6), leather, { y: -0.44 }));
  body.add(part(box(0.46, 0.32, 0.28), cloth, { y: 0.4 }));
  body.add(part(ball(0.3, 0), clothDark, { y: 0.5, sx: 1.3, sy: 0.5 }));
  // A satchel at one hip, and a walking stick over the back.
  body.add(part(box(0.24, 0.22, 0.12), leather, { x: 0.3, y: -0.28, z: 0.06 }));
  body.add(part(cyl(0.026, 0.032, 1.48, 5), leather, { x: -0.24, y: 0.12, z: -0.2, rx: 0.1, rz: -0.18 }));

  const head = joint(body, { y: 0.68, z: 0.02 });
  head.add(part(box(0.26, 0.3, 0.26), skin, {}));
  head.add(part(ball(0.145, 0), hair, { y: 0.1, z: -0.03, sy: 0.85 }));
  head.add(part(box(0.07, 0.04, 0.02), hair, { x: -0.06, y: 0.02, z: 0.13 }));
  head.add(part(box(0.07, 0.04, 0.02), hair, { x: 0.06, y: 0.02, z: 0.13 }));
  // A hood lying on the shoulders, not raised.
  head.add(part(cyl(0.2, 0.24, 0.16, 6), clothDark, { y: -0.14, z: -0.04 }));

  const legs = [];
  for (const side of [-1, 1]) {
    const hip = joint(body, { x: side * 0.13, y: -0.46 });
    hip.add(part(cyl(0.1, 0.08, 0.46, 5), clothDark, { y: -0.23 }));
    hip.add(part(box(0.16, 0.09, 0.26), leather, { y: -0.44, z: 0.04 }));
    legs.push({ hip, side });
  }

  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = joint(body, { x: side * 0.3, y: 0.38 });
    shoulder.add(part(cyl(0.085, 0.065, 0.52, 5), cloth, { y: -0.26 }));
    shoulder.add(part(ball(0.07, 0), skin, { y: -0.54 }));
    arms.push({ shoulder, side });
  }

  let phase = 0;
  let t = 0;
  function setAnim(dt, s = {}) {
    t += dt;
    const move = clamp(s.moveRatio ?? 0, 0, 1.6);
    phase += dt * (2.6 + move * 8);
    const swing = Math.sin(phase);
    const amp = 0.2 + move * 0.5;

    legs.forEach((leg, i) => {
      leg.hip.rotation.x = swing * (i === 0 ? 1 : -1) * amp;
    });
    arms.forEach((arm, i) => {
      arm.shoulder.rotation.x = swing * (i === 0 ? -1 : 1) * amp * 0.7;
      arm.shoulder.rotation.z = arm.side * 0.14;
    });
    body.position.y = 0.98 + Math.abs(swing) * 0.035 * move;
    body.rotation.x = 0.04 + move * 0.12;
    body.rotation.z = swing * 0.04 * move;
    head.rotation.y = Math.sin(t * 0.8) * 0.2;
    head.rotation.x = Math.sin(t * 1.4) * 0.03 + move * 0.05;

    if (s.calm) {
      body.rotation.x = 0.02;
      head.rotation.x = 0.1;
    }
    if (s.attackPhase != null) {
      body.rotation.x = 0.04 - Math.sin(s.attackPhase * Math.PI) * 0.1;
    }
  }

  return { group: root, setAnim, height: 1.82 };
}

const BUILDERS = {
  grubber: createGrubber,
  skitterling: createSkitterling,
  brute: createBrute,
  dummy: createDummy,
  raider: createRaider,
  tribesman: createTribesman,
  herald: createHerald,
};

const FAR_CACHE = new Map();

/**
 * One merged, vertex-coloured mesh for a distant enemy: the same silhouette
 * and colours as the animated model, baked into one draw call. Built once per
 * type and shared by every far enemy of that type.
 */
export function createFarMesh(type) {
  let cached = FAR_CACHE.get(type);
  if (!cached) {
    const model = createEnemyModel(type);
    model.group.updateMatrixWorld(true);
    const geos = [];
    const color = new THREE.Color();
    model.group.traverse((o) => {
      if (!o.isMesh) return;
      const geo = flatten(o.geometry);
      geo.applyMatrix4(o.matrixWorld);
      color.copy(o.material.color ?? color.set('#8a8a8a'));
      paint(geo, color, Math.random, 0);
      geos.push(geo);
    });
    cached = {
      geometry: merge(geos),
      material: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    };
    FAR_CACHE.set(type, cached);
  }
  const mesh = new THREE.Mesh(cached.geometry, cached.material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

export function createEnemyModel(type) {
  const build = BUILDERS[type];
  if (!build) throw new Error(`Unknown enemy type: ${type}`);
  return build();
}
