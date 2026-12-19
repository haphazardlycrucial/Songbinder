/**
 * SeasonFX — seasonal weather and ambient life around the camera.
 *
 * One lightweight system owns the drifting cloud deck, snowfall, rain, falling
 * leaves, spring blossom petals, summer-night fireflies and day butterflies.
 * All of it is instanced or a single Points/LineSegments batch and lives in a
 * box that follows the camera, so it never grows with world size.
 *
 * World.applySeason() feeds in the blended season state (weather weights and
 * snow cover). A slow deterministic "front" driven by the calendar day makes
 * rain and snow arrive in spells instead of running at a constant rate, and a
 * 50/50 fall-winter blend shows cold rain, falling leaves and first snow at
 * once. Precipitation hides while the camera is in the cave.
 */
import * as THREE from 'three';
import { clamp, makeRng, rngRange, TAU } from '../core/MathUtils.js';
import { blendWeather } from '../systems/SeasonData.js';

const SNOW_N = 900;
const RAIN_N = 520;
const LEAF_N = 160;
const PETAL_N = 110;
const FIREFLY_N = 60;
const BUTTERFLY_N = 32;
const CLOUD_N = 26;
const PUFFS = 4;

const wrap = (value, center, half) => {
  const span = half * 2;
  const d = value - center;
  return center + ((((d + half) % span) + span) % span) - half;
};
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

const CLOUD_WHITE = new THREE.Color('#f4f7f9');
const CLOUD_DARK = new THREE.Color('#7d8898');
const FALL_COLORS = ['#c4452a', '#c67a2e', '#e2b43a', '#9e4a2c', '#d9a13a'];
const PETAL_COLORS = ['#f4c2d0', '#fbe4ea', '#e8a7bb', '#f7d7df'];
const BUTTERFLY_COLORS = ['#f2e6b0', '#f4c66a', '#e8e4d2', '#d9a66a', '#c9d8ea'];

export class SeasonFX {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.time = 0;
    this.front = 0.6;
    this.weights = { spring: 1, summer: 0, fall: 0, winter: 0 };
    this.weather = blendWeather(this.weights);
    this.base = { snow: 0, rain: 0, leaves: 0, petals: 0, cloudCover: 0.4, cloudDark: 0.1, fireflies: 0, butterflies: 0 };
    this.amounts = {
      cloudCover: 0.4,
      cloudDark: 0.1,
      snow: 0,
      rain: 0,
      leaves: 0,
      petals: 0,
      fireflies: 0,
      butterflies: 0,
      front: 0.6,
    };
    this.inCave = false;
    this.group = new THREE.Group();
    this.group.name = 'season-fx';
    scene.add(this.group);

    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
    this._rng = makeRng(4407);

    this._buildClouds();
    this._buildSnow();
    this._buildRain();
    this._buildLeaves();
    this._buildPetals();
    this._buildFireflies();
    this._buildButterflies();
  }

  /* ---- Builders -------------------------------------------------------- */

  _buildClouds() {
    const rng = this._rng;
    // Unlit, so clouds keep a soft sky-coloured tone at any sun angle instead
    // of shading into dark floating rocks. Fog still blends their edges.
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      fog: true,
    });
    const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat, CLOUD_N * PUFFS);
    mesh.name = 'season-clouds';
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 1;
    this.cloudMesh = mesh;
    this.cloudMat = mat;
    this.clouds = [];
    for (let i = 0; i < CLOUD_N; i++) {
      const puffs = [];
      const size = rngRange(rng, 0.75, 1.45);
      for (let p = 0; p < PUFFS; p++) {
        puffs.push({
          ox: rngRange(rng, -1.5, 1.5) * size,
          oy: rngRange(rng, -0.22, 0.3) * size,
          oz: rngRange(rng, -0.8, 0.8) * size,
          r: rngRange(rng, 0.65, 1.05) * size,
        });
      }
      this.clouds.push({
        x: rngRange(rng, -240, 240),
        z: rngRange(rng, -240, 240),
        y: rngRange(rng, 86, 132),
        speed: rngRange(rng, 1.2, 3.0),
        size: size * rngRange(rng, 14, 22),
        yaw: rng() * TAU,
        puffs,
      });
    }
    // Instance colours start white; _syncCloudColor writes the seasonal grey.
    for (let i = 0; i < CLOUD_N * PUFFS; i++) mesh.setColorAt(i, CLOUD_WHITE);
    mesh.instanceColor.needsUpdate = true;
    this._lastCloudDark = -1;
    this.group.add(mesh);
  }

  _buildSnow() {
    const rng = this._rng;
    const pos = new Float32Array(SNOW_N * 3);
    this.snowState = [];
    for (let i = 0; i < SNOW_N; i++) {
      pos[i * 3] = rngRange(rng, -46, 46);
      pos[i * 3 + 1] = rngRange(rng, 0, 38);
      pos[i * 3 + 2] = rngRange(rng, -46, 46);
      this.snowState.push({
        speed: rngRange(rng, 1.1, 2.6),
        drift: rngRange(rng, -0.5, 0.5),
        phase: rng() * TAU,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      color: '#ffffff',
      size: 0.14,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.snowMat = mat;
    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.name = 'season-snow';
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.group.add(this.snowPoints);
  }

  _buildRain() {
    const rng = this._rng;
    const pos = new Float32Array(RAIN_N * 6);
    this.rainState = [];
    for (let i = 0; i < RAIN_N; i++) {
      const x = rngRange(rng, -34, 34);
      const y = rngRange(rng, 0, 30);
      const z = rngRange(rng, -34, 34);
      pos[i * 6] = x;
      pos[i * 6 + 1] = y;
      pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x;
      pos[i * 6 + 4] = y;
      pos[i * 6 + 5] = z;
      this.rainState.push({ speed: rngRange(rng, 22, 32), len: rngRange(rng, 0.7, 1.25) });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.LineBasicMaterial({
      color: '#b9cddc',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainMat = mat;
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.name = 'season-rain';
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.group.add(this.rainLines);
  }

  _buildLeaves() {
    const rng = this._rng;
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, LEAF_N);
    mesh.name = 'season-leaves';
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    this.leafMesh = mesh;
    this.leafMat = mat;
    this.leaves = [];
    for (let i = 0; i < LEAF_N; i++) {
      this.leaves.push({
        x: rngRange(rng, -28, 28),
        y: rngRange(rng, 0, 18),
        z: rngRange(rng, -28, 28),
        fall: rngRange(rng, 0.7, 1.5),
        sway: rngRange(rng, 0.5, 1.3),
        phase: rng() * TAU,
        spin: rngRange(rng, 1.5, 4.0),
        scale: rngRange(rng, 0.75, 1.35),
      });
      this._color.set(FALL_COLORS[i % FALL_COLORS.length]);
      mesh.setColorAt(i, this._color);
    }
    mesh.instanceColor.needsUpdate = true;
    mesh.count = 0;
    mesh.visible = false;
    this.group.add(mesh);
  }

  _buildPetals() {
    const rng = this._rng;
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, PETAL_N);
    mesh.name = 'season-petals';
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    this.petalMesh = mesh;
    this.petalMat = mat;
    this.petals = [];
    for (let i = 0; i < PETAL_N; i++) {
      this.petals.push({
        x: rngRange(rng, -22, 22),
        y: rngRange(rng, 0, 12),
        z: rngRange(rng, -22, 22),
        fall: rngRange(rng, 0.3, 0.75),
        sway: rngRange(rng, 0.6, 1.5),
        phase: rng() * TAU,
        spin: rngRange(rng, 1.2, 3.2),
        scale: rngRange(rng, 0.7, 1.3),
      });
      this._color.set(PETAL_COLORS[i % PETAL_COLORS.length]);
      mesh.setColorAt(i, this._color);
    }
    mesh.instanceColor.needsUpdate = true;
    mesh.count = 0;
    mesh.visible = false;
    this.group.add(mesh);
  }

  _buildFireflies() {
    const rng = this._rng;
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffe27a',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.048, 0), mat, FIREFLY_N);
    mesh.name = 'season-fireflies';
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    this.fireflyMesh = mesh;
    this.fireflyMat = mat;
    this.fireflies = [];
    for (let i = 0; i < FIREFLY_N; i++) {
      this.fireflies.push({
        x: rngRange(rng, -22, 22),
        z: rngRange(rng, -22, 22),
        phase: rng() * TAU,
        speed: rngRange(rng, 0.5, 1.3),
        radius: rngRange(rng, 0.6, 2.2),
        lift: rngRange(rng, 0.5, 1.9),
      });
    }
    mesh.count = 0;
    mesh.visible = false;
    this.group.add(mesh);
  }

  _buildButterflies() {
    const rng = this._rng;
    const mat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, BUTTERFLY_N);
    mesh.name = 'season-butterflies';
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    this.butterflyMesh = mesh;
    this.butterflyMat = mat;
    this.butterflies = [];
    for (let i = 0; i < BUTTERFLY_N; i++) {
      this.butterflies.push({
        x: rngRange(rng, -18, 18),
        z: rngRange(rng, -18, 18),
        phase: rng() * TAU,
        speed: rngRange(rng, 0.6, 1.5),
        radius: rngRange(rng, 1.0, 3.2),
        lift: rngRange(rng, 0.45, 1.4),
      });
      this._color.set(BUTTERFLY_COLORS[i % BUTTERFLY_COLORS.length]);
      mesh.setColorAt(i, this._color);
    }
    mesh.instanceColor.needsUpdate = true;
    mesh.count = 0;
    mesh.visible = false;
    this.group.add(mesh);
  }

  /* ---- Season state ---------------------------------------------------- */

  /**
   * Recompute weather targets from the blended season state. `season` is the
   * DayCycle season snapshot; `snowCover` is optional (recomputed if omitted).
   */
  applySeason(season, snowCover = null) {
    if (!season?.weights) return this.amounts;
    const w = season.weights;
    this.weights = w;
    const calendarFloat = season.calendarDayFloat ?? 0;
    this.weather = blendWeather(w);
    if (snowCover != null) this.snowCover = snowCover;

    // Passing fronts: two slow waves keyed to the calendar day, so showers
    // and snow squalls come and go instead of running at one fixed rate.
    const waveA = 0.5 + 0.5 * Math.sin(calendarFloat * 0.83 + 1.3);
    const waveB = 0.5 + 0.5 * Math.sin(calendarFloat * 0.31 + 4.1);
    const front = 0.35 + 0.65 * clamp(waveA * 0.65 + waveB * 0.35, 0, 1);
    this.front = front;

    const winter = w.winter ?? 0;
    const cold = 1 - smooth((winter - 0.4) / 0.4);
    const wthr = this.weather;
    const b = this.base;
    b.snow = clamp(wthr.snow * (0.4 + 0.6 * front), 0, 1);
    b.rain = clamp(wthr.rain * (0.3 + 0.7 * front) * cold, 0, 1);
    b.leaves = clamp(wthr.leafFall * (0.55 + 0.45 * front), 0, 1);
    b.petals = clamp(wthr.petals * (0.7 + 0.3 * front), 0, 1);
    b.cloudCover = clamp(wthr.cloudCover + (front - 0.5) * 0.14, 0, 1);
    b.cloudDark = clamp(wthr.cloudDark + (1 - front) * 0.08, 0, 0.85);
    b.fireflies = wthr.fireflies;
    b.butterflies = wthr.butterflies;
    return this.amounts;
  }

  _syncCloudColor(dark) {
    if (Math.abs(dark - this._lastCloudDark) < 0.01) return;
    this._lastCloudDark = dark;
    this._color.copy(CLOUD_WHITE).lerp(CLOUD_DARK, dark);
    const mesh = this.cloudMesh;
    for (let i = 0; i < CLOUD_N * PUFFS; i++) mesh.setColorAt(i, this._color);
    mesh.instanceColor.needsUpdate = true;
  }

  /* ---- Per-frame ------------------------------------------------------- */

  update(dt, camera, night = 0) {
    if (!camera) return;
    this.time += dt;
    const cam = camera.position;
    this.inCaveOnly = this.world?.insideCave ? this.world.insideCave(cam.x, cam.z, 8) : false;
    this.roofed = this.world?.isRoofed ? this.world.isRoofed(cam.x, cam.z, cam.y) : false;
    this.inCave = this.inCaveOnly || this.roofed;
    const t = this.time;
    const b = this.base;
    const n = clamp(night, 0, 1);
    const winter = this.weights.winter ?? 0;
    const snow = this.inCave ? 0 : clamp(b.snow * (0.75 + 0.25 * Math.sin(t * 0.37 + 1.1)), 0, 1);
    const rain = this.inCave ? 0 : clamp(b.rain * (0.75 + 0.25 * Math.sin(t * 0.53 + 2.3)), 0, 1);
    const leaves = this.inCave ? 0 : clamp(b.leaves * (0.8 + 0.2 * Math.sin(t * 0.41)), 0, 1);
    const petals = this.inCave ? 0 : clamp(b.petals * (0.8 + 0.2 * Math.sin(t * 0.47 + 0.6)), 0, 1);
    const fireflies = this.inCave
      ? 0
      : clamp(b.fireflies * clamp(n * 1.25, 0, 1) * (1 - clamp(winter * 2.2, 0, 1)) * (0.75 + 0.25 * Math.sin(t * 0.7)), 0, 1);
    const butterflies = this.inCave
      ? 0
      : clamp(b.butterflies * clamp(1 - n * 2.0, 0, 1) * (1 - clamp(snow * 2.0, 0, 1)) * (0.7 + 0.3 * Math.sin(t * 0.43 + 0.4)), 0, 1);
    const cloudCover = b.cloudCover;
    const cloudDark = b.cloudDark;
    const a = this.amounts;
    a.cloudCover = cloudCover;
    a.cloudDark = cloudDark;
    a.snow = snow;
    a.rain = rain;
    a.leaves = leaves;
    a.petals = petals;
    a.fireflies = fireflies;
    a.butterflies = butterflies;
    a.front = this.front;

    this._updateClouds(dt, cam, cloudCover, cloudDark);
    this._updateSnow(dt, cam, t, snow);
    this._updateRain(dt, cam, rain);
    this._updateLeaves(dt, cam, t, leaves);
    this._updatePetals(dt, cam, t, petals);
    this._updateFireflies(dt, cam, t, fireflies);
    this._updateButterflies(dt, cam, t, butterflies);
  }

  _updateClouds(dt, cam, cover, dark) {
    const mesh = this.cloudMesh;
    const total = clamp(Math.round(cover * CLOUD_N), 0, CLOUD_N);
    mesh.visible = total > 0 && !this.inCave;
    if (!mesh.visible) return;
    mesh.count = total * PUFFS;
    this._syncCloudColor(dark);
    const dummy = this._dummy;
    for (let i = 0; i < total; i++) {
      const c = this.clouds[i];
      c.x = wrap(c.x + c.speed * dt, cam.x, 240);
      c.z = wrap(c.z, cam.z, 240);
      for (let p = 0; p < PUFFS; p++) {
        const puff = c.puffs[p];
        const cos = Math.cos(c.yaw);
        const sin = Math.sin(c.yaw);
        const ox = puff.ox * cos - puff.oz * sin;
        const oz = puff.ox * sin + puff.oz * cos;
        dummy.position.set(c.x + ox, c.y + puff.oy * c.size * 0.42, c.z + oz);
        dummy.rotation.set(0, c.yaw, 0);
        dummy.scale.set(puff.r * c.size, puff.r * c.size * 0.42, puff.r * c.size * 0.82);
        dummy.updateMatrix();
        mesh.setMatrixAt(i * PUFFS + p, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  _updateSnow(dt, cam, t, amount) {
    const points = this.snowPoints;
    const visible = amount > 0.025 && !this.inCave;
    points.visible = visible;
    if (!visible) {
      this.snowMat.opacity = 0;
      return;
    }
    this.snowMat.opacity = clamp(amount * 1.1, 0, 1) * 0.95;
    const pos = points.geometry.attributes.position.array;
    const state = this.snowState;
    const area = 46;
    const span = 38;
    const bottom = cam.y - 4;
    const wind = -0.5 + Math.sin(t * 0.3) * 0.4;
    for (let i = 0; i < SNOW_N; i++) {
      const s = state[i];
      const o = i * 3;
      pos[o + 1] -= s.speed * dt;
      pos[o] += (wind + Math.sin(t * 0.9 + s.phase) * 0.55 + s.drift) * dt;
      pos[o + 2] += Math.cos(t * 0.7 + s.phase) * 0.35 * dt;
      let rel = (pos[o + 1] - bottom) % span;
      if (rel < 0) rel += span;
      pos[o + 1] = bottom + rel;
      pos[o] = wrap(pos[o], cam.x, area);
      pos[o + 2] = wrap(pos[o + 2], cam.z, area);
    }
    points.geometry.attributes.position.needsUpdate = true;
  }

  _updateRain(dt, cam, amount) {
    const lines = this.rainLines;
    const visible = amount > 0.025 && !this.inCave;
    lines.visible = visible;
    if (!visible) {
      this.rainMat.opacity = 0;
      return;
    }
    this.rainMat.opacity = clamp(amount * 0.85, 0, 0.85);
    const pos = lines.geometry.attributes.position.array;
    const state = this.rainState;
    const area = 34;
    const span = 30;
    const bottom = cam.y - 3;
    for (let i = 0; i < RAIN_N; i++) {
      const s = state[i];
      const o = i * 6;
      let x = pos[o] - 2.2 * dt;
      let y = pos[o + 1] - s.speed * dt;
      let z = pos[o + 2] - 0.7 * dt;
      let rel = (y - bottom) % span;
      if (rel < 0) rel += span;
      y = bottom + rel;
      x = wrap(x, cam.x, area);
      z = wrap(z, cam.z, area);
      pos[o] = x;
      pos[o + 1] = y;
      pos[o + 2] = z;
      pos[o + 3] = x + s.len * 0.2;
      pos[o + 4] = y + s.len;
      pos[o + 5] = z + s.len * 0.065;
    }
    lines.geometry.attributes.position.needsUpdate = true;
  }

  _updateLeaves(dt, cam, t, amount) {
    const mesh = this.leafMesh;
    const active = clamp(Math.round(amount * LEAF_N), 0, LEAF_N);
    mesh.visible = active > 0 && !this.inCave;
    if (!mesh.visible) return;
    mesh.count = active;
    const dummy = this._dummy;
    const area = 28;
    const span = 18;
    const bottom = cam.y + 0.1;
    const wind = -0.7;
    for (let i = 0; i < active; i++) {
      const l = this.leaves[i];
      l.y -= l.fall * dt;
      l.x += (wind + Math.sin(t * 1.7 + l.phase) * l.sway) * dt;
      l.z += Math.cos(t * 1.3 + l.phase) * l.sway * 0.6 * dt;
      let rel = (l.y - bottom) % span;
      if (rel < 0) rel += span;
      l.y = bottom + rel;
      l.x = wrap(l.x, cam.x, area);
      l.z = wrap(l.z, cam.z, area);
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(t * l.spin + l.phase, t * l.spin * 0.6 + l.phase, Math.sin(t * 2.1 + l.phase) * 0.9);
      dummy.scale.set(0.28 * l.scale, 0.2 * l.scale, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  _updatePetals(dt, cam, t, amount) {
    const mesh = this.petalMesh;
    const active = clamp(Math.round(amount * PETAL_N), 0, PETAL_N);
    mesh.visible = active > 0 && !this.inCave;
    if (!mesh.visible) return;
    mesh.count = active;
    const dummy = this._dummy;
    const area = 22;
    const span = 12;
    const bottom = cam.y + 0.15;
    const wind = -0.5;
    for (let i = 0; i < active; i++) {
      const p = this.petals[i];
      p.y -= p.fall * dt;
      p.x += (wind + Math.sin(t * 2.0 + p.phase) * p.sway) * dt;
      p.z += Math.cos(t * 1.5 + p.phase) * p.sway * 0.7 * dt;
      let rel = (p.y - bottom) % span;
      if (rel < 0) rel += span;
      p.y = bottom + rel;
      p.x = wrap(p.x, cam.x, area);
      p.z = wrap(p.z, cam.z, area);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(t * p.spin + p.phase, t * p.spin * 0.5, Math.sin(t * 2.6 + p.phase) * 1.1);
      dummy.scale.set(0.14 * p.scale, 0.1 * p.scale, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  _updateFireflies(dt, cam, t, amount) {
    const mesh = this.fireflyMesh;
    const active = clamp(Math.round(amount * FIREFLY_N), 0, FIREFLY_N);
    mesh.visible = active > 0 && !this.inCave;
    if (!mesh.visible) return;
    mesh.count = active;
    this.fireflyMat.opacity = clamp(amount * 1.2, 0, 1);
    const dummy = this._dummy;
    const area = 22;
    for (let i = 0; i < active; i++) {
      const f = this.fireflies[i];
      f.x = wrap(f.x, cam.x, area);
      f.z = wrap(f.z, cam.z, area);
      const ang = t * f.speed + f.phase;
      const x = f.x + Math.cos(ang) * f.radius;
      const z = f.z + Math.sin(ang * 0.8 + f.phase) * f.radius;
      const ground = this.world?.heightAt ? this.world.heightAt(x, z) : 0;
      const y = ground + f.lift + Math.sin(t * 1.6 + f.phase * 2.0) * 0.35;
      const blink = 0.3 + 0.7 * Math.abs(Math.sin(t * 2.4 + f.phase * 3.1));
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.7 + blink * 0.75);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  _updateButterflies(dt, cam, t, amount) {
    const mesh = this.butterflyMesh;
    const active = clamp(Math.round(amount * BUTTERFLY_N), 0, BUTTERFLY_N);
    mesh.visible = active > 0 && !this.inCave;
    if (!mesh.visible) return;
    mesh.count = active;
    this.butterflyMat.opacity = 0.95;
    const dummy = this._dummy;
    const area = 18;
    for (let i = 0; i < active; i++) {
      const b = this.butterflies[i];
      b.x = wrap(b.x, cam.x, area);
      b.z = wrap(b.z, cam.z, area);
      const ang = t * b.speed + b.phase;
      const x = b.x + Math.cos(ang) * b.radius;
      const z = b.z + Math.sin(ang * 1.25 + b.phase) * b.radius * 0.75;
      const ground = this.world?.heightAt ? this.world.heightAt(x, z) : 0;
      const y = ground + b.lift + Math.sin(t * 2.3 + b.phase) * 0.3;
      const flap = 0.3 + 0.7 * Math.abs(Math.sin(t * 11 + b.phase * 2.0));
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, -ang + Math.PI / 2, 0.25 * Math.sin(ang * 2));
      dummy.scale.set(0.2 * flap, 0.14, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  snapshot() {
    return {
      ...this.amounts,
      inCave: this.inCaveOnly,
      roofed: this.roofed,
      weather: { ...this.weather },
      particles: {
        snow: SNOW_N,
        rain: RAIN_N,
        leaves: LEAF_N,
        petals: PETAL_N,
        fireflies: FIREFLY_N,
        butterflies: BUTTERFLY_N,
        clouds: CLOUD_N,
      },
    };
  }
}
