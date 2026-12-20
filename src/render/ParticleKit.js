/**
 * ParticleKit — code-generated particle effects for three.js, with no textures.
 *
 * An effect is plain code: a ParticleSystem (one InstancedMesh of low-poly
 * solids or flat cards = one draw call) plus emit definitions that say where
 * particles spawn, how they move and how they change over their life. Every
 * particle is coloured per instance, so effects match the faceted low-poly
 * look of the rest of the game and nothing has to be loaded or painted.
 *
 *   import { ParticleSystem, PARTICLE_PRESETS } from '../render/ParticleKit.js';
 *
 *   const embers = new ParticleSystem({ capacity: 96, shape: 'spike', material: 'glow', additive: true });
 *   scene.add(embers.mesh);
 *   embers.emit(PARTICLE_PRESETS.embers, { x, y, z });   // a burst
 *   // every frame while the effect is alive:
 *   embers.update(dt);
 *
 * Shapes:  tetra, octa, cube, quad (flat double-sided card: leaves, petals),
 *          spike (thin octahedron: embers, sparks, streaks).
 * Material: 'lit' (Lambert, shaded by sun and torches) or 'glow' (unlit,
 *          emissive colour; add additive: true for fire and magic).
 *
 * Emit definition fields (all optional):
 *   count     particles to emit at once                     (default 6)
 *   life      [min, max] seconds                            (default [0.5, 1.1])
 *   shape     'point' | 'sphere' | 'disc' | 'ring' | 'box'  (default 'point')
 *   radius    spread radius of sphere / disc / ring, metres (default 0.15)
 *   box       [w, h, d] spread for shape 'box'              (default [0.2, 0.2, 0.2])
 *   dir       [x, y, z] main drift direction                (default [0, 1, 0])
 *   angle     cone half-angle around dir, radians           (default 0.6)
 *   speed     [min, max] metres per second                  (default [0, 0])
 *   outward   horizontal speed away from the emitter axis   (default 0)
 *   gravity   downward pull, m/s²                           (default 0)
 *   accel     [x, y, z] extra constant acceleration         (default [0, 0, 0])
 *   drag      velocity damping per second                   (default 0)
 *   swirl     radians per second around the vertical axis
 *             through the emit point (spirals, dust devils) (default 0)
 *   spin      [min, max] tumble radians per second          (default [0, 0])
 *   size      [min, max] start size in metres               (default [0.08, 0.16])
 *   sizeEnd   size multiplier at death: 0 shrinks away,
 *             1 holds, 1.6 grows like a puff                (default 1)
 *   colors    hex string, or array to pick one at random    (default '#ffffff')
 *   colorEnd  hex colour at death (lerped from the start)   (default: same)
 */
import * as THREE from 'three';

const TAU = Math.PI * 2;
const UP = [0, 1, 0];

const _matrix = new THREE.Matrix4();
const _position = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _color = new THREE.Color();

/** Base geometries, roughly one metre across, flat-faced. */
const SHAPES = {
  tetra: () => new THREE.TetrahedronGeometry(0.62),
  octa: () => new THREE.OctahedronGeometry(0.6),
  cube: () => new THREE.BoxGeometry(0.8, 0.8, 0.8),
  quad: () => new THREE.PlaneGeometry(1, 1),
  spike: () => new THREE.OctahedronGeometry(0.5).scale(0.32, 1.6, 0.32),
};

const rnd = (range) => (Array.isArray(range) ? range[0] + Math.random() * (range[1] - range[0]) : range);

export class ParticleSystem {
  /**
   * @param {object} opts
   * @param {number} [opts.capacity]   most particles alive at once (default 192)
   * @param {string} [opts.shape]      tetra | octa | cube | quad | spike
   * @param {string} [opts.material]   'lit' (default) or 'glow'
   * @param {boolean} [opts.additive]  additive blending for glow (default false)
   * @param {number} [opts.opacity]    material opacity (default 1)
   * @param {string} [opts.name]       mesh name for debugging
   */
  constructor({ capacity = 192, shape = 'tetra', material = 'lit', additive = false, opacity = 1, name = 'particles' } = {}) {
    this.capacity = capacity;
    this.particles = [];
    this.shown = 0;
    const geometry = (SHAPES[shape] ?? SHAPES.tetra)();
    const twoSided = shape === 'quad';
    const transparent = additive || opacity < 1;
    const side = twoSided ? THREE.DoubleSide : THREE.FrontSide;
    const mat =
      material === 'glow'
        ? new THREE.MeshBasicMaterial({
            color: 0xffffff,
            side,
            transparent,
            opacity,
            depthWrite: !additive,
            blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
          })
        : new THREE.MeshLambertMaterial({ color: 0xffffff, side, transparent, opacity });
    const mesh = new THREE.InstancedMesh(geometry, mat, capacity);
    mesh.name = name;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    _matrix.makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) {
      mesh.setMatrixAt(i, _matrix);
      mesh.setColorAt(i, _color.setRGB(1, 1, 1));
    }
    this.mesh = mesh;
    this.object = mesh;
  }

  /** Particles alive right now. */
  get count() {
    return this.particles.length;
  }

  /**
   * Emit a burst. `at` is the point in the parent's space; `def` is an emit
   * definition (see the file header) — PARTICLE_PRESETS has tuned starting
   * points. Returns the number of particles requested.
   */
  emit(def = {}, at = {}) {
    const ex = at.x ?? 0;
    const ey = at.y ?? 0;
    const ez = at.z ?? 0;
    const count = def.count ?? 6;
    const [speedMin, speedMax] = def.speed ?? [0, 0];
    const dir = def.dir ?? UP;
    const dl = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const dx = dir[0] / dl;
    const dy = dir[1] / dl;
    const dz = dir[2] / dl;
    // Two unit vectors across dir, so the cone can be sampled around it.
    let ux, uy, uz;
    if (Math.abs(dy) < 0.99) {
      ux = -dz;
      uy = 0;
      uz = dx;
    } else {
      ux = 1;
      uy = 0;
      uz = 0;
    }
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul;
    uy /= ul;
    uz /= ul;
    const vx = dy * uz - dz * uy;
    const vy = dz * ux - dx * uz;
    const vz = dx * uy - dy * ux;

    const cosMax = Math.cos(def.angle ?? 0.6);
    const shape = def.shape ?? 'point';
    const radius = def.radius ?? 0.15;
    const [bw, bh, bd] = def.box ?? [0.2, 0.2, 0.2];
    const outward = def.outward ?? 0;
    const lifeRange = def.life ?? [0.5, 1.1];
    const sizeRange = def.size ?? [0.08, 0.16];
    const sizeEnd = def.sizeEnd ?? 1;
    const spinRange = def.spin ?? [0, 0];
    const colors = Array.isArray(def.colors) ? def.colors : [def.colors ?? '#ffffff'];
    const colorEnd = def.colorEnd ?? null;
    const ax = def.accel?.[0] ?? 0;
    const ay = (def.accel?.[1] ?? 0) - (def.gravity ?? 0);
    const az = def.accel?.[2] ?? 0;
    const drag = def.drag ?? 0;
    const swirl = def.swirl ?? 0;

    for (let n = 0; n < count; n++) {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      if (shape === 'sphere') {
        let x, y, z, d2;
        do {
          x = Math.random() * 2 - 1;
          y = Math.random() * 2 - 1;
          z = Math.random() * 2 - 1;
          d2 = x * x + y * y + z * z;
        } while (d2 > 1 || d2 === 0);
        sx = x * radius;
        sy = y * radius;
        sz = z * radius;
      } else if (shape === 'disc' || shape === 'ring') {
        const a = Math.random() * TAU;
        const rr = shape === 'ring' ? radius : Math.sqrt(Math.random()) * radius;
        sx = Math.cos(a) * rr;
        sz = Math.sin(a) * rr;
      } else if (shape === 'box') {
        sx = (Math.random() - 0.5) * bw;
        sy = (Math.random() - 0.5) * bh;
        sz = (Math.random() - 0.5) * bd;
      }

      // Velocity: a random direction inside a cone around dir.
      const cosT = 1 - Math.random() * (1 - cosMax);
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = Math.random() * TAU;
      const cp = Math.cos(phi) * sinT;
      const sp = Math.sin(phi) * sinT;
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      let vx0 = (ux * cp + vx * sp + dx * cosT) * speed;
      let vy0 = (uy * cp + vy * sp + dy * cosT) * speed;
      let vz0 = (uz * cp + vz * sp + dz * cosT) * speed;
      if (outward) {
        const rl = Math.hypot(sx, sz) || 1;
        vx0 += (sx / rl) * outward;
        vz0 += (sz / rl) * outward;
      }

      const c0 = new THREE.Color(colors[(Math.random() * colors.length) | 0]);
      const c1 = colorEnd ? new THREE.Color(colorEnd) : c0;
      // Random tumble axis.
      let rx = Math.random() * 2 - 1;
      let ry = Math.random() * 2 - 1;
      let rz = Math.random() * 2 - 1;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl;
      ry /= rl;
      rz /= rl;

      if (this.particles.length >= this.capacity) this.particles.shift();
      this.particles.push({
        age: 0,
        life: rnd(lifeRange),
        x: ex + sx,
        y: ey + sy,
        z: ez + sz,
        vx: vx0,
        vy: vy0,
        vz: vz0,
        ax,
        ay,
        az,
        drag,
        swirl,
        ex,
        ez,
        size: rnd(sizeRange),
        sizeEnd,
        rot: Math.random() * TAU,
        spin: rnd(spinRange),
        rx,
        ry,
        rz,
        c0r: c0.r,
        c0g: c0.g,
        c0b: c0.b,
        c1r: c1.r,
        c1g: c1.g,
        c1b: c1.b,
      });
    }
    return count;
  }

  /** Advance the simulation and rewrite the instance buffer. Returns live count. */
  update(dt) {
    const step = Math.min(dt, 0.1);
    const list = this.particles;
    let live = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      p.age += step;
      if (p.age >= p.life) continue;
      const t = p.age / p.life;
      let vx = p.vx + p.ax * step;
      let vy = p.vy + p.ay * step;
      let vz = p.vz + p.az * step;
      if (p.drag) {
        const k = Math.exp(-p.drag * step);
        vx *= k;
        vy *= k;
        vz *= k;
      }
      if (p.swirl) {
        // Angular velocity about +Y through the emit point.
        const rx = p.x - p.ex;
        const rz = p.z - p.ez;
        vx += p.swirl * rz * step;
        vz -= p.swirl * rx * step;
      }
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
      p.x += vx * step;
      p.y += vy * step;
      p.z += vz * step;
      p.rot += p.spin * step;

      const s = p.size * (1 + (p.sizeEnd - 1) * t);
      _position.set(p.x, p.y, p.z);
      _axis.set(p.rx, p.ry, p.rz);
      _quaternion.setFromAxisAngle(_axis, p.rot);
      _scale.set(s, s, s);
      _matrix.compose(_position, _quaternion, _scale);
      this.mesh.setMatrixAt(live, _matrix);
      this.mesh.setColorAt(
        live,
        _color.setRGB(
          p.c0r + (p.c1r - p.c0r) * t,
          p.c0g + (p.c1g - p.c0g) * t,
          p.c0b + (p.c1b - p.c0b) * t
        )
      );
      list[live++] = p;
    }
    if (live < this.shown) {
      _matrix.makeScale(0, 0, 0);
      for (let i = live; i < this.shown; i++) this.mesh.setMatrixAt(i, _matrix);
    }
    list.length = live;
    this.shown = live;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    return live;
  }

  /** Remove every live particle now. */
  clear() {
    this.particles.length = 0;
    if (this.shown) {
      _matrix.makeScale(0, 0, 0);
      for (let i = 0; i < this.shown; i++) this.mesh.setMatrixAt(i, _matrix);
      this.mesh.instanceMatrix.needsUpdate = true;
      this.shown = 0;
    }
  }

  /** Remove the mesh from its parent and free its GPU buffers. */
  dispose() {
    this.mesh.removeFromParent?.();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose?.();
  }
}

/**
 * Tuned emit definitions to start from. Pick the ParticleSystem shape and
 * material named beside each one, then override fields per effect.
 */
export const PARTICLE_PRESETS = {
  /** Lit system, shape 'quad': autumn leaves tumbling off a tree. */
  leaves: {
    count: 10,
    life: [1.6, 2.8],
    shape: 'sphere',
    radius: 0.5,
    dir: [0.4, 1, 0.2],
    angle: 1.1,
    speed: [0.6, 1.8],
    gravity: -1.6,
    drag: 1.3,
    swirl: 0.9,
    size: [0.1, 0.18],
    spin: [1.5, 4],
    colors: ['#c4452a', '#e2b43a', '#9e4a2c', '#c67a2e'],
  },
  /** Lit system, shape 'quad': blossom petals drifting on the wind. */
  petals: {
    count: 9,
    life: [1.4, 2.6],
    shape: 'sphere',
    radius: 0.45,
    dir: [0.3, 1, 0.1],
    angle: 1.1,
    speed: [0.5, 1.5],
    gravity: -1.0,
    drag: 1.6,
    swirl: 1.1,
    size: [0.07, 0.13],
    spin: [1.5, 3.5],
    colors: ['#f4c2d0', '#fbe4ea', '#e8a7bb', '#f7d7df'],
  },
  /** Glow system, shape 'spike', additive: sparks rising off a fire. */
  embers: {
    count: 14,
    life: [0.7, 1.6],
    shape: 'sphere',
    radius: 0.12,
    dir: [0, 1, 0],
    angle: 0.5,
    speed: [1.2, 3.2],
    gravity: -2.2,
    drag: 0.7,
    swirl: 1.5,
    size: [0.05, 0.11],
    sizeEnd: 0.25,
    spin: [2, 6],
    colors: ['#ffd27a', '#ff9a3c', '#ff6a2a'],
    colorEnd: '#7a1f0a',
  },
  /** Lit system, shape 'octa' or 'tetra': a low ring of dust when something lands. */
  dust: {
    count: 7,
    life: [0.5, 1.0],
    shape: 'ring',
    radius: 0.35,
    dir: [0, 0.25, 0],
    angle: 1.2,
    speed: [0.4, 1.2],
    drag: 2.2,
    size: [0.14, 0.28],
    sizeEnd: 1.8,
    colors: ['#d8ccb4', '#bfb39c'],
    colorEnd: '#a89d88',
  },
  /** Glow system, shape 'octa', additive: slow drifting motes of light. */
  motes: {
    count: 8,
    life: [1.2, 2.4],
    shape: 'sphere',
    radius: 0.6,
    dir: [0, 0.2, 0],
    angle: 1.5,
    speed: [0.1, 0.4],
    swirl: 0.8,
    drag: 0.4,
    size: [0.04, 0.09],
    sizeEnd: 0.3,
    colors: ['#bfe6ff', '#e8f4ff', '#9fd0ff'],
    colorEnd: '#5f9fe0',
  },
  /** Lit system, shape 'tetra': stone chips and splinters from a hit. */
  shards: {
    count: 12,
    life: [0.6, 1.1],
    shape: 'sphere',
    radius: 0.1,
    dir: [0, 1, 0],
    angle: 1.0,
    speed: [2.5, 5.5],
    gravity: -12,
    drag: 0.3,
    size: [0.06, 0.14],
    sizeEnd: 0.6,
    spin: [4, 9],
    colors: ['#d8d2c4', '#b8b0a0', '#8f8878'],
  },
};
