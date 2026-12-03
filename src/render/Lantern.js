/**
 * Lantern — the lamp the bard carries after dark.
 *
 * The lamp hangs from her hip so it swings with the walk, and its point light
 * follows the glass. There is exactly one of these lights in the game and it
 * is created once, at startup, and never hidden: every change (dusk, douse,
 * a different lantern type) is a uniform change — intensity, colour, distance —
 * so nothing ever recompiles a material at dusk or when the lamp is switched.
 *
 * The light never casts shadows. One shadowless point light is the cheap way
 * to keep the player readable without flattening the whole vale.
 *
 * Types come from systems/LanternData.js, resolved by systems/Lanterns.js.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { box, cyl, part } from '../entities/ModelUtils.js';
import { clamp } from '../core/MathUtils.js';

const IRON = '#3b3730';
const BRASS = '#a8823f';

export class Lantern {
  constructor(scene, anchor, type) {
    this.type = type;
    this.time = 0;
    this.swing = 0;
    this.swingVel = 0;
    this.lit = true;
    this.litAmount = 1;
    this.equipped = true;

    // Hangs from the hip anchor; the body pivots from the hook.
    this.group = new THREE.Group();
    anchor.add(this.group);
    const body = new THREE.Group();
    body.position.y = -0.11;
    this.group.add(body);
    this.body = body;

    body.add(part(box(0.022, 0.09, 0.022), BRASS, { y: 0.19 }));
    body.add(part(cyl(0.07, 0.07, 0.018, 6), IRON, { y: 0.14 }));
    body.add(part(cyl(0.048, 0.072, 0.05, 6), IRON, { y: 0.11 }));

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.068, 0.13, 6),
      new THREE.MeshBasicMaterial({ color: type.glassDim })
    );
    glass.position.y = 0.02;
    body.add(glass);
    this.glass = glass;

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      body.add(
        part(box(0.011, 0.15, 0.011), IRON, {
          x: Math.cos(a) * 0.072,
          z: Math.sin(a) * 0.072,
          y: 0.02,
        })
      );
    }
    body.add(part(cyl(0.078, 0.066, 0.032, 6), IRON, { y: -0.07 }));

    // Created once, visible forever, intensity is the only switch.
    this.light = new THREE.PointLight(type.color, 0, type.distance, 2);
    this.light.castShadow = false;
    scene.add(this.light);

    this._pos = new THREE.Vector3();
    this._glassGlow = new THREE.Color(type.glass);
    this._glassDim = new THREE.Color(type.glassDim ?? type.glass);
    this._glassMix = new THREE.Color();

    this.applyType(type);
  }

  /** Swap the look and light numbers. Does not create, dispose or recompile. */
  applyType(type) {
    this.type = type;
    this.body.scale.setScalar(type.scale ?? 1);
    this.light.color.set(type.color);
    this.light.distance = type.distance;
    this._glassGlow.set(type.glass);
    this._glassDim.set(type.glassDim ?? type.glass);
  }

  setType(type) {
    this.applyType(type);
  }

  setLit(lit) {
    this.lit = lit;
  }

  toggle() {
    this.lit = !this.lit;
    return this.lit;
  }

  setEquipped(on) {
    this.equipped = on;
    this.group.visible = on;
    if (!on) this.light.intensity = 0;
  }

  /** `night` is DayCycle.sky.night (0 day .. 1 full dark). */
  update(dt, { night = 0, speedRatio = 0 } = {}) {
    this.time += dt;

    const dusk = clamp(
      (night - CONFIG.lantern.onFrom) / (CONFIG.lantern.onTo - CONFIG.lantern.onFrom),
      0,
      1
    );
    this.litAmount +=
      ((this.lit ? 1 : 0) - this.litAmount) * (1 - Math.exp(-CONFIG.lantern.toggleRate * dt));
    const level = this.equipped ? this.litAmount * dusk : 0;

    // A carried lamp swings: the faster she moves, the wider the arc.
    const target = -speedRatio * 0.2 + Math.sin(this.time * 2.6) * 0.03;
    this.swingVel += (target - this.swing) * 46 * dt;
    this.swingVel *= Math.exp(-9 * dt);
    this.swing += this.swingVel * dt;
    this.body.rotation.z = this.swing * 0.55;
    this.body.rotation.x = Math.sin(this.time * 3.1) * 0.03 + speedRatio * 0.09;

    // Flicker in the same spirit as the cave torches, but gentler.
    const flicker = 0.9 + Math.sin(this.time * 9.1) * 0.06 + Math.sin(this.time * 17.3 + 1.7) * 0.04;
    this.light.intensity = this.type.intensity * level * flicker;

    // The glass reads as lit even by day, so dousing it is always visible.
    const glassLevel = this.equipped ? this.litAmount * (0.4 + 0.6 * dusk) : 0;
    this._glassMix.copy(this._glassDim).lerp(this._glassGlow, Math.min(1, glassLevel) * flicker);
    this.glass.material.color.copy(this._glassMix);

    this.glass.getWorldPosition(this._pos);
    this.light.position.copy(this._pos);
  }
}
