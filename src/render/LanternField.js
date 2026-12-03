/**
 * LanternField — every lantern standing in the world, drawn as fakes.
 *
 * The vale has exactly one real light: the lamp in Wren's hand. A placed
 * lantern is a warm glass and a soft glow decal on the ground, both instanced,
 * so any number of them costs two draw calls and no lights at all. Lighting or
 * dousing one only changes its instance colour, so a toggle can never
 * recompile a shader or stall a frame.
 *
 * The glow texture is generated on a canvas once. No image files, no fonts,
 * no downloads.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { clamp, makeRng, TAU } from '../core/MathUtils.js';
import { flatten, merge, paint, place } from './GeoUtils.js';

const IRON = '#4b4032';
const IRON_DARK = '#38312a';

let sharedGlowTexture = null;

/** A soft radial falloff, generated once and shared by every field. */
function glowTexture() {
  if (sharedGlowTexture) return sharedGlowTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  grad.addColorStop(0.72, 'rgba(255,255,255,0.14)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  sharedGlowTexture = new THREE.CanvasTexture(canvas);
  sharedGlowTexture.colorSpace = THREE.SRGBColorSpace;
  return sharedGlowTexture;
}

export class LanternField {
  constructor(scene, world, spots = []) {
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'placed-lanterns';
    scene.add(this.group);

    this.lamps = spots.map((spot) => ({
      x: spot.x,
      z: spot.z,
      y: world.heightAt(spot.x, spot.z),
      color: spot.color ?? CONFIG.lantern.color,
      radius: spot.radius ?? 1,
      on: spot.on !== false,
      lit: 0,
    }));

    this.count = this.lamps.length;
    if (!this.count) return;

    const rng = makeRng(4417);

    // One post-and-cap geometry, reused for every lamp: 2 draw calls total.
    const post = paint(flatten(new THREE.CylinderGeometry(0.05, 0.075, 1.66, 5)), IRON_DARK, rng, 0.09);
    place(post, { y: 0.83 });
    const foot = paint(flatten(new THREE.CylinderGeometry(0.14, 0.19, 0.14, 6)), IRON, rng, 0.09);
    place(foot, { y: 0.07 });
    const collar = paint(flatten(new THREE.CylinderGeometry(0.135, 0.135, 0.03, 6)), IRON, rng, 0.09);
    place(collar, { y: 1.67 });
    const cap = paint(flatten(new THREE.ConeGeometry(0.17, 0.12, 6)), IRON, rng, 0.09);
    place(cap, { y: 2.0 });

    this.iron = new THREE.InstancedMesh(
      merge([post, foot, collar, cap]),
      new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      this.count
    );
    this.iron.castShadow = true;
    this.iron.receiveShadow = true;

    const glassGeo = new THREE.CylinderGeometry(0.105, 0.125, 0.3, 6);
    glassGeo.translate(0, 1.83, 0);
    this.glass = new THREE.InstancedMesh(
      glassGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      this.count
    );

    const glowGeo = new THREE.PlaneGeometry(1, 1);
    glowGeo.rotateX(-Math.PI / 2);
    this.glow = new THREE.InstancedMesh(
      glowGeo,
      new THREE.MeshBasicMaterial({
        map: glowTexture(),
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
      this.count
    );
    this.glow.renderOrder = 1;

    // Instances live far apart, so a geometry-sized bounding sphere would cull
    // them wrongly. Two extra draw calls is cheaper than per-frame fixes.
    this.iron.frustumCulled = false;
    this.glass.frustumCulled = false;
    this.glow.frustumCulled = false;

    this.group.add(this.iron, this.glass, this.glow);

    const dummy = new THREE.Object3D();
    const glowSize = CONFIG.lantern.placed.glowSize;
    for (let i = 0; i < this.count; i++) {
      const lamp = this.lamps[i];
      dummy.position.set(lamp.x, lamp.y, lamp.z);
      dummy.rotation.set(0, (i * 1.37) % TAU, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      this.iron.setMatrixAt(i, dummy.matrix);
      this.glass.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lamp.x, lamp.y + 0.045, lamp.z);
      dummy.rotation.set(0, 0, 0);
      const size = glowSize * lamp.radius;
      dummy.scale.set(size, 1, size);
      dummy.updateMatrix();
      this.glow.setMatrixAt(i, dummy.matrix);
    }
    this.iron.instanceMatrix.needsUpdate = true;
    this.glass.instanceMatrix.needsUpdate = true;
    this.glow.instanceMatrix.needsUpdate = true;

    this._color = new THREE.Color();
    for (let i = 0; i < this.count; i++) this.paintLamp(i);
    this.uploadColors();

    // Picking.
    this._ndc = new THREE.Vector2();
    this._ray = new THREE.Raycaster();
    this._sphere = new THREE.Sphere();
    this._point = new THREE.Vector3();
    this._plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  }

  /** Instance colour is the whole on/off mechanism: black is off. */
  paintLamp(i) {
    const lamp = this.lamps[i];
    const unlit = CONFIG.lantern.placed.glassUnlit;
    this._color.set(lamp.color).multiplyScalar(unlit + (1 - unlit) * lamp.lit);
    this.glass.setColorAt(i, this._color);
    this._color.set(lamp.color).multiplyScalar(lamp.lit);
    this.glow.setColorAt(i, this._color);
  }

  uploadColors() {
    if (this.glass.instanceColor) this.glass.instanceColor.needsUpdate = true;
    if (this.glow.instanceColor) this.glow.instanceColor.needsUpdate = true;
  }

  /**
   * Off through the day, fading in through dusk and full at night, using the
   * same thresholds as the lamp Wren carries. A colour multiply only.
   */
  update(dt, night = 0) {
    if (!this.count) return;
    const dusk = clamp(
      (night - CONFIG.lantern.onFrom) / (CONFIG.lantern.onTo - CONFIG.lantern.onFrom),
      0,
      1
    );
    const k = 1 - Math.exp(-CONFIG.lantern.toggleRate * dt);

    let changed = false;
    for (let i = 0; i < this.count; i++) {
      const lamp = this.lamps[i];
      const want = lamp.on ? dusk : 0;
      const next = lamp.lit + (want - lamp.lit) * k;
      if (Math.abs(next - lamp.lit) > 0.0004) changed = true;
      lamp.lit = next;
      this.paintLamp(i);
    }
    if (changed) this.uploadColors();
  }

  toggle(lamp) {
    lamp.on = !lamp.on;
    return lamp.on;
  }

  /**
   * Pick a lamp under the cursor. The glass is the precise target; the pool of
   * light on the ground is a generous one, because clicking a pool is what
   * people actually try to do.
   */
  pick(nx, ny, camera, maxDistance = CONFIG.lantern.pickRange) {
    if (!this.count) return null;
    camera.updateMatrixWorld();
    this._ndc.set(nx, ny);
    this._ray.setFromCamera(this._ndc, camera);
    const ray = this._ray.ray;
    const poolRadius = CONFIG.lantern.placed.glowSize * 0.42;

    let best = null;
    let bestDistance = maxDistance;
    for (const lamp of this.lamps) {
      const reach = poolRadius * lamp.radius;
      this._sphere.center.set(lamp.x, lamp.y + 1.55, lamp.z);
      this._sphere.radius = 0.62;
      let distance = Infinity;
      if (ray.intersectSphere(this._sphere, this._point)) {
        distance = this._point.distanceTo(ray.origin);
      }

      this._plane.constant = -(lamp.y + 0.05);
      if (ray.intersectPlane(this._plane, this._point)) {
        const onPool = Math.hypot(this._point.x - lamp.x, this._point.z - lamp.z) < reach;
        if (onPool) distance = Math.min(distance, this._point.distanceTo(ray.origin));
      }

      if (distance < bestDistance) {
        bestDistance = distance;
        best = lamp;
      }
    }
    return best;
  }

  reset() {
    for (const lamp of this.lamps) lamp.on = true;
  }
}
