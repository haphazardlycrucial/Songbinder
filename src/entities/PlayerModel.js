/**
 * PlayerModel — the bard herself, built from chunky primitives.
 * Facing is +Z. All motion is procedural: no skeletons, no assets.
 */
import * as THREE from 'three';
import { box, cyl, ball, joint, part } from './ModelUtils.js';
import { clamp } from '../core/MathUtils.js';

const SKIN = '#e2b295';
const SKIN_SHADE = '#c8987c';
const TUNIC = '#3f7d6a';
const TUNIC_DARK = '#2f6354';
const SKIRT = '#2b5648';
const SKIRT_UNDER = '#d8cbb0';
const LEATHER = '#6a4d33';
const BOOT = '#43331f';
const HAIR = '#5a3823';
const HAIR_LIGHT = '#75482b';
const LUTE_WOOD = '#a97a45';
const LUTE_DARK = '#6d4a26';
const GOLD = '#bb9c55';

export function createPlayerModel() {
  const root = new THREE.Group();
  root.name = 'bard';

  const body = new THREE.Group(); // bob / fall
  root.add(body);

  const hips = joint(body, { y: 0.92 });

  // ---- Legs -------------------------------------------------------------
  const legs = [];
  for (const side of [-1, 1]) {
    const thigh = joint(hips, { x: side * 0.105, y: 0 });
    thigh.add(part(cyl(0.085, 0.075, 0.44, 6), SKIN_SHADE, { y: -0.22 }));

    const shin = joint(thigh, { y: -0.44 });
    shin.add(part(cyl(0.072, 0.06, 0.4, 6), SKIN_SHADE, { y: -0.2 }));

    // The ankle is its own joint, so the boot can stay level while the leg
    // swings. Its sole sits on the ground in the rest pose and never digs in.
    const foot = joint(shin, { y: -0.4 });
    foot.add(part(box(0.14, 0.16, 0.24), BOOT, { y: 0.01, z: 0.04 }));
    foot.add(part(box(0.15, 0.07, 0.1), LEATHER, { y: 0.08, z: 0.03 }));
    legs.push({ thigh, shin, foot, side });
  }

  // ---- Skirt ------------------------------------------------------------
  const skirt = joint(hips, { y: 0.02 });
  skirt.add(part(cyl(0.185, 0.38, 0.46, 8, 1), SKIRT, { y: -0.22 }));
  skirt.add(part(cyl(0.185, 0.33, 0.22, 8, 1), SKIRT_UNDER, { y: -0.36 }));
  skirt.add(part(cyl(0.19, 0.19, 0.06, 8), LEATHER, { y: -0.01 }));

  // Where the lantern hangs: outboard of the right hip, clear of the skirt.
  const lanternAnchor = joint(hips, { x: 0.29, y: -0.04, z: 0.08 });

  // ---- Torso ------------------------------------------------------------
  const torso = joint(hips, { y: 0.02 });
  torso.add(part(cyl(0.185, 0.155, 0.44, 6), TUNIC, { y: 0.22 }));
  torso.add(part(cyl(0.2, 0.185, 0.16, 6), TUNIC_DARK, { y: 0.38 }));
  torso.add(part(cyl(0.178, 0.178, 0.055, 6), LEATHER, { y: 0.06 }));
  torso.add(part(box(0.06, 0.05, 0.03), GOLD, { y: 0.06, z: 0.17 }));

  // Traveller's cloak clasp and short fox-fur mantle over the shoulders.
  torso.add(part(box(0.34, 0.09, 0.26), '#8a5f3c', { y: 0.45, z: -0.02 }));
  torso.add(part(box(0.3, 0.12, 0.05), '#7a5233', { y: 0.36, z: 0.17 }));

  // ---- Arms -------------------------------------------------------------
  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = joint(torso, { x: side * 0.2, y: 0.4 });
    shoulder.add(part(ball(0.085, 0), TUNIC_DARK, { y: 0 }));
    shoulder.add(part(cyl(0.062, 0.055, 0.3, 6), SKIN, { y: -0.16 }));

    const elbow = joint(shoulder, { y: -0.3 });
    elbow.add(part(cyl(0.055, 0.045, 0.26, 6), SKIN, { y: -0.13 }));
    elbow.add(part(ball(0.055, 0), SKIN_SHADE, { y: -0.27 }));
    arms.push({ shoulder, elbow, side });
  }

  // ---- Head -------------------------------------------------------------
  const neck = joint(torso, { y: 0.47 });
  neck.add(part(cyl(0.06, 0.07, 0.08, 6), SKIN_SHADE, { y: 0.02 }));

  const head = joint(neck, { y: 0.16 });
  head.add(part(new THREE.SphereGeometry(0.145, 7, 5), SKIN, { y: 0.02, sx: 0.94, sy: 1.04 }));
  head.add(part(box(0.05, 0.04, 0.04), SKIN_SHADE, { y: 0.0, z: 0.14 })); // nose
  head.add(part(box(0.05, 0.014, 0.02), '#8d4a41', { y: -0.06, z: 0.135 })); // mouth
  for (const side of [-1, 1]) {
    head.add(part(box(0.032, 0.022, 0.02), '#2c2320', { x: side * 0.055, y: 0.045, z: 0.128 }));
    head.add(part(new THREE.SphereGeometry(0.05, 5, 4), SKIN_SHADE, { x: side * 0.145, y: 0.0, z: 0 }));
  }

  // Hair: cap, fringe, side locks, and a swaying ponytail.
  head.add(part(new THREE.SphereGeometry(0.158, 7, 5), HAIR, { y: 0.04, z: -0.03, sx: 1, sy: 1.02, sz: 1 }));
  head.add(part(box(0.28, 0.07, 0.16), HAIR_LIGHT, { y: 0.135, z: 0.02, rx: -0.1 }));
  for (const side of [-1, 1]) {
    head.add(part(box(0.055, 0.2, 0.09), HAIR, { x: side * 0.135, y: -0.06, z: 0.03, rz: side * 0.08 }));
  }

  const hairPivot = joint(head, { y: 0.1, z: -0.12 });
  let prev = hairPivot;
  for (let i = 0; i < 3; i++) {
    const seg = joint(prev, { y: i === 0 ? 0 : -0.16 });
    seg.add(part(cyl(0.062 - i * 0.012, 0.052 - i * 0.012, 0.18, 5), i === 0 ? HAIR : HAIR_LIGHT, { y: -0.09 }));
    prev = seg;
  }

  // ---- Lute on her back -------------------------------------------------
  const lute = joint(torso, { x: 0.02, y: 0.22, z: -0.2, rz: 0.5, rx: 0.12 });
  lute.add(part(ball(0.19, 0), LUTE_WOOD, { sx: 1, sy: 1.25, sz: 0.42 }));
  lute.add(part(ball(0.075, 0), LUTE_DARK, { y: -0.02, z: 0.03, sx: 1, sy: 0.6, sz: 0.5 }));
  lute.add(part(box(0.038, 0.44, 0.032), LUTE_DARK, { y: 0.36 }));
  lute.add(part(box(0.07, 0.1, 0.045), '#4a331c', { y: 0.6 }));
  lute.add(part(box(0.03, 0.3, 0.006), '#e8dcc0', { y: 0.33, z: 0.02 }));
  torso.add(part(box(0.05, 0.5, 0.03), LEATHER, { x: 0.03, y: 0.24, z: -0.11, rz: 0.5 }));

  // ---- Animation --------------------------------------------------------
  let phase = 0;
  let t = 0;
  let speedSmooth = 0;

  function setAnim(dt, s = {}) {
    t += dt;
    const speed = clamp(s.speedRatio ?? 0, 0, 1.8);
    // Ease the speed that drives the cycle, so a change of pace never jumps
    // the stride or the swing rate.
    speedSmooth += (speed - speedSmooth) * (1 - Math.exp(-9 * dt));
    const rate = 4.2 + speedSmooth * 8.2;
    phase += dt * rate;
    const amp = clamp(speedSmooth, 0, 1) * 0.82;
    const swing = Math.sin(phase);
    const swing2 = Math.cos(phase);

    // Legs and knees. The knee folds as the leg comes through behind her and
    // straightens for the plant; bending it while the leg is ahead reads as a
    // march. The ankle counters the whole leg so the sole stays level.
    legs.forEach((leg, i) => {
      const dir = i === 0 ? 1 : -1;
      const sw = swing * dir;
      leg.thigh.rotation.x = -sw * amp;
      leg.shin.rotation.x = Math.max(0, -sw) * amp * 1.15 + 0.04;
      leg.thigh.rotation.z = leg.side * 0.03;
      leg.foot.rotation.x = -(leg.thigh.rotation.x + leg.shin.rotation.x);
    });

    // Arms counter-swing. Elbows bend forward only, most when the arm is
    // ahead, so the hands lead the swing instead of trailing behind it.
    arms.forEach((arm, i) => {
      const dir = i === 0 ? -1 : 1;
      arm.shoulder.rotation.x = -swing * dir * amp * 0.7;
      arm.shoulder.rotation.z = arm.side * (0.09 + speedSmooth * 0.05);
      const ahead = Math.max(0, swing * dir);
      arm.elbow.rotation.x = -0.18 - ahead * amp * 0.6;
    });

    let bodyY = Math.abs(swing) * 0.03 * amp;
    body.position.y = bodyY;
    torso.rotation.x = 0.11 * speedSmooth;
    torso.rotation.z = swing2 * 0.018 * amp;
    hips.rotation.y = swing * 0.09 * amp;

    skirt.rotation.x = -0.07 * speedSmooth + Math.abs(swing) * 0.05 * amp;
    skirt.rotation.z = -swing2 * 0.05 * amp;
    skirt.rotation.y = -swing * 0.06 * amp;

    hairPivot.rotation.x = 0.16 + speedSmooth * 0.28 + swing * 0.05 * amp;
    hairPivot.rotation.z = swing2 * 0.08 * amp;

    if (s.singing) {
      // Both hands come up to the strings, body rocks with the beat.
      const strum = Math.sin(t * 7.6);
      const strum2 = Math.sin(t * 3.8);
      arms[0].shoulder.rotation.x = -0.95 + strum * 0.2;
      arms[0].shoulder.rotation.z = -0.42;
      arms[0].elbow.rotation.x = -0.85 - strum * 0.2;
      arms[1].shoulder.rotation.x = -0.6 - strum * 0.12;
      arms[1].shoulder.rotation.z = 0.5;
      arms[1].elbow.rotation.x = -1.05;
      torso.rotation.z = strum2 * 0.05;
      head.rotation.z = -strum2 * 0.04;
      head.rotation.x = -0.04;
      bodyY += 0.012 * strum2;
      skirt.rotation.z = -strum2 * 0.04;
    } else {
      head.rotation.x = -0.04 - speed * 0.04;
      head.rotation.z = 0;
    }

    if (s.downed) {
      body.rotation.x = 1.35;
      body.position.y = -0.35;
      head.rotation.x = 0.4;
      arms.forEach((a) => {
        a.shoulder.rotation.x = -0.4;
        a.shoulder.rotation.z = a.side * 0.6;
        a.elbow.rotation.x = -0.5;
      });
    } else {
      body.rotation.x = 0;
    }

    if (!s.grounded) {
      legs[0].thigh.rotation.x = -0.5;
      legs[1].thigh.rotation.x = 0.25;
      legs[0].shin.rotation.x = 0.7;
      legs[1].shin.rotation.x = 0.15;
      legs.forEach((leg) => {
        leg.foot.rotation.x = -(leg.thigh.rotation.x + leg.shin.rotation.x);
      });
    }

    return bodyY;
  }

  return { group: root, setAnim, height: 1.75, hairPivot, lanternAnchor };
}
