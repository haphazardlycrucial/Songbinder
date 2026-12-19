/**
 * SongEffects — the visible side of the songs, as AudioSystem is the audible
 * side. Songs call setActive() with the ids that are playing; each one that has
 * a visual is emitted here.
 *
 * Quickstep is blue wisps that live at her feet. Speed is the only thing that
 * leaves them behind: standing still, they drift in a lazy swirl around her
 * heels; running, they stream out into a trail. On top of that:
 *   casting — the swirl gathers and tightens as the song builds
 *   landing — a puff bursts out to mark the speed
 *
 * Sparkle is not a second particle: a wisp can carry a glint, and the shader
 * draws a small four-point star into it. Most wisps are plain; some catch the
 * light, and the bursts throw a lot of them.
 *
 * The silver bow's bow, arrows and impacts live in their own module and are
 * updated from here alongside the wisps. So do the ghost chains Languor
 * shackles around a slowed mob's feet (SlowChains) and the briar wreath that
 * Song of Thorns keeps wrapped around the bard (ThornRing).
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { clamp } from '../core/MathUtils.js';
import { SpectralBow } from './SpectralBow.js';
import { SlowChains } from './SlowChains.js';
import { ThornRing } from './ThornRing.js';

const MAX_WISPS = 180;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const TRAIL = { rate: 22, life: [1.7, 2.5], size: [0.4, 0.75], spark: 0.12 };
const CAST = { rate: 10, perProgress: 16, life: [0.7, 1.05], size: [0.32, 0.55], radius: [0.65, 0.95], spin: [3.4, 5.4], spark: 0.12 };
const SWIRL = { rate: 14, life: [1.1, 1.6], size: [0.35, 0.6], radius: [0.65, 1], spark: 0.1 };
const BURST = { count: 34, speed: [4, 6.5], life: [0.9, 1.3], size: [0.4, 0.75] };
const GLINT = { every: [0.45, 0.9], count: 2, life: [0.55, 1.05], size: [0.14, 0.26] };

const rand = ([lo, hi]) => lo + Math.random() * (hi - lo);

/** A soft, tapered streak: faint dots along an S-curve, no hard edges. */
function makeWispTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  for (let i = 0; i < 30; i++) {
    const t = i / 29;
    const x = (0.16 + 0.68 * t) * size;
    const y = (0.5 + Math.sin(t * Math.PI * 1.3) * 0.1 - t * 0.05) * size;
    const r = (0.17 - 0.12 * t) * size;
    const alpha = Math.sin(t * Math.PI) * 0.3;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.5, `rgba(255,255,255,${alpha * 0.5})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

const VERTEX = /* glsl */ `
  uniform float uScale;
  attribute float aAlpha;
  attribute float aSize;
  attribute float aRot;
  attribute float aSpark;
  varying float vAlpha;
  varying float vRot;
  varying float vSpark;

  void main() {
    vAlpha = aAlpha;
    vRot = aRot;
    vSpark = aSpark;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // World-space size in metres, so a wisp shrinks with distance like anything else.
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 1.0, 240.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  varying float vAlpha;
  varying float vRot;
  varying float vSpark;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot);
    float s = sin(vRot);
    vec2 uv = mat2(c, -s, s, c) * p + 0.5;
    float a = texture2D(uMap, uv).a * vAlpha;

    // Sparkling wisps get a small glint drawn into them, upright regardless of
    // spin. It stays a fraction of the sprite so it reads as a catch of light
    // inside the wisp, not a separate star floating beside her.
    if (vSpark > 0.001) {
      float ax = abs(p.x);
      float ay = abs(p.y);
      float r = length(p);
      // Short, thick, tapered spikes over a wide bloom: a glimmer, not a lens flare.
      float spikeV = pow(max(0.0, 1.0 - ax * 58.0), 1.5) * pow(max(0.0, 1.0 - ay * 3.1), 1.1);
      float spikeH = pow(max(0.0, 1.0 - ay * 58.0), 1.5) * pow(max(0.0, 1.0 - ax * 3.1), 1.1);
      float bloom = smoothstep(0.18, 0.03, r) * 0.55;
      float halo = pow(max(0.0, 1.0 - r * 3.4), 1.4);
      float star = clamp((spikeV + spikeH) * 0.62 + bloom + halo * 0.4, 0.0, 1.0);
      a += star * vSpark * vAlpha * 0.85;
    }

    if (a < 0.004) discard;
    vec3 col = mix(uColor, vec3(1.0), vSpark * 0.55);
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  }
`;

export class SongEffects {
  constructor(scene, bus) {
    this.active = new Set();
    this.player = null;
    this.carry = 0;
    this.castCarry = 0;
    this.orbitCarry = 0;
    this.glintTimer = 0.4;
    this.cursor = 0;

    this.positions = new Float32Array(MAX_WISPS * 3);
    this.alphas = new Float32Array(MAX_WISPS);
    this.sizes = new Float32Array(MAX_WISPS);
    this.rotations = new Float32Array(MAX_WISPS);
    this.sparks = new Float32Array(MAX_WISPS);

    this.pool = [];
    for (let i = 0; i < MAX_WISPS; i++) {
      // Park unused points far below the world; their alpha is zero anyway.
      this.positions[i * 3 + 1] = -9999;
      this.pool.push({
        alive: false,
        kind: 'trail',
        spark: 0,
        age: 0,
        life: 1,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        drag: 1.5,
        lift: 0.3,
        size: 0.4,
        grow: 0.3,
        rot: 0,
        spin: 0,
        sway: 0,
        swayFreq: 1,
        swayAmp: 0.15,
        peak: 0.45,
        fadeIn: 0.16,
        fadeOut: 0.45,
        angle: 0,
        radius: 0.4,
        angular: 0,
        shrink: 0,
        cx: 0,
        cy: 0,
        cz: 0,
      });
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geometry.setAttribute('aRot', new THREE.BufferAttribute(this.rotations, 1));
    geometry.setAttribute('aSpark', new THREE.BufferAttribute(this.sparks, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: makeWispTexture() },
        uColor: { value: new THREE.Color('#9ccdff') },
        uScale: { value: 760 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.geometry = geometry;
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
    scene.add(this.points);

    this.bow = new SpectralBow(scene, bus);
    this.chains = new SlowChains(scene);
    this.thorns = new ThornRing(scene, bus);

    // The song landing is the cue for the puff.
    bus.on('song:played', (event) => {
      if (event.def.id === 'quickstep' && this.player) this.burst(this.player);
    });
  }

  setActive(ids) {
    this.active = new Set(ids);
  }

  update(dt, player, cast = null, target = null, enemies = []) {
    this.player = player;
    this.bow.update(dt, player, this.active.has('silverbough'), cast, target);
    this.chains.update(dt, enemies);
    this.thorns.update(dt, player, this.active.has('thorns'), cast);

    // Point sprites are measured in pixels, so the scale follows the window.
    this.material.uniforms.uScale.value =
      (window.innerHeight * 0.5) / Math.tan(CONFIG.camera.fov * 0.5 * DEG);

    const vx = player.velocity.x;
    const vz = player.velocity.z;
    const speed = Math.hypot(vx, vz);
    const motion = clamp(speed / CONFIG.player.speed, 0, 1);
    const downed = player.downed;

    // 1. Casting — the sound gathers at her feet before it is released.
    if (cast && cast.id === 'quickstep' && !downed) {
      this.castCarry += (CAST.rate + CAST.perProgress * cast.progress) * dt;
      while (this.castCarry >= 1) {
        this.castCarry -= 1;
        this.spawnOrbit(player, CAST);
      }
    } else {
      this.castCarry = 0;
    }

    // 2. Playing — the wisps live at her feet. Speed is what leaves them behind.
    if (this.active.has('quickstep') && !downed) {
      this.orbitCarry += SWIRL.rate * (1 - 0.4 * motion) * dt;
      while (this.orbitCarry >= 1) {
        this.orbitCarry -= 1;
        this.spawnOrbit(player, {
          life: SWIRL.life,
          size: SWIRL.size,
          radius: SWIRL.radius,
          spin: [1.6 + motion, 2.6 + 1.4 * motion],
          spark: SWIRL.spark,
        });
      }

      if (motion > 0.02) {
        this.carry += TRAIL.rate * motion * dt;
        const count = Math.floor(this.carry);
        this.carry -= count;
        for (let i = 0; i < count; i++) this.spawnTrail(player, vx / speed, vz / speed, speed);
      } else {
        this.carry = 0;
      }

      this.glintTimer -= dt;
      if (this.glintTimer <= 0) {
        this.glintTimer = rand(GLINT.every);
        for (let i = 0; i < GLINT.count; i++) this.spawnGlint(player);
      }
    } else {
      this.orbitCarry = 0;
      this.carry = 0;
      this.glintTimer = 0.4;
    }

    this.step(dt, player);
  }

  spawnTrail(player, dirX, dirZ, speed) {
    const index = this.nextSlot();
    if (index < 0) return;

    const p = this.pool[index];
    const perpX = -dirZ;
    const perpZ = dirX;
    const side = (Math.random() - 0.5) * 2;
    const back = 0.15 + Math.random() * 0.35;
    const drift = 0.45 + speed * 0.16;

    p.alive = true;
    p.kind = 'trail';
    p.spark = Math.random() < TRAIL.spark ? 1 : 0;
    p.age = 0;
    p.life = rand(TRAIL.life);
    p.x = player.position.x - dirX * back + perpX * side * 0.3 + (Math.random() - 0.5) * 0.25;
    p.z = player.position.z - dirZ * back + perpZ * side * 0.3 + (Math.random() - 0.5) * 0.25;
    p.y = player.position.y + 0.15 + Math.random() * 0.4;
    p.vx = -dirX * drift + perpX * (Math.random() - 0.5) * 0.6;
    p.vz = -dirZ * drift + perpZ * (Math.random() - 0.5) * 0.6;
    p.vy = 0.35 + Math.random() * 0.4;
    p.drag = 1.5;
    p.lift = 0.3;
    p.size = rand(TRAIL.size) * (p.spark ? 0.8 : 1);
    p.grow = 0.25 + Math.random() * 0.3;
    p.rot = Math.random() * TAU;
    p.spin = (Math.random() - 0.5) * 0.8;
    p.sway = Math.random() * TAU;
    p.swayFreq = 0.9 + Math.random() * 0.9;
    p.swayAmp = 0.12 + Math.random() * 0.18;
    p.peak = p.spark ? 0.6 : 0.45;
    p.fadeIn = p.spark ? 0.22 : 0.16;
    p.fadeOut = 0.45;
  }

  /** A wisp that circles her feet. */
  spawnOrbit(player, cfg) {
    const index = this.nextSlot();
    if (index < 0) return;

    const p = this.pool[index];
    p.alive = true;
    p.kind = 'orbit';
    p.spark = Math.random() < (cfg.spark ?? 0) ? 1 : 0;
    p.age = 0;
    p.life = rand(cfg.life);
    p.angle = Math.random() * TAU;
    p.radius = rand(cfg.radius);
    p.angular = rand(cfg.spin) * (Math.random() < 0.5 ? -1 : 1);
    p.shrink = p.radius * 0.25;
    p.cx = player.position.x;
    p.cz = player.position.z;
    p.cy = player.position.y + 0.15;
    p.size = rand(cfg.size) * (p.spark ? 0.8 : 1);
    p.grow = p.size * 0.7;
    p.rot = Math.random() * TAU;
    p.spin = (Math.random() - 0.5) * 1.2;
    p.sway = Math.random() * TAU;
    p.swayFreq = 1.2 + Math.random();
    p.swayAmp = 0.04 + Math.random() * 0.05;
    p.peak = p.spark ? 0.6 : 0.45;
    p.fadeIn = p.spark ? 0.28 : 0.22;
    p.fadeOut = 0.4;
  }

  /** One bright glint at her feet, roughly where a wisp would be. */
  spawnGlint(player) {
    const index = this.nextSlot();
    if (index < 0) return;

    const p = this.pool[index];
    const angle = Math.random() * TAU;
    const radius = 0.3 + Math.random() * 0.75;

    p.alive = true;
    p.kind = 'glint';
    p.spark = 1;
    p.age = 0;
    p.life = rand(GLINT.life);
    p.x = player.position.x + Math.cos(angle) * radius;
    p.z = player.position.z + Math.sin(angle) * radius;
    p.y = player.position.y + 0.15 + Math.random() * 0.5;
    p.vx = 0;
    p.vz = 0;
    p.vy = 0.12;
    p.drag = 2;
    p.lift = 0.05;
    p.size = rand(GLINT.size);
    p.grow = p.size * 0.4;
    p.rot = Math.random() * TAU;
    p.spin = (Math.random() - 0.5) * 1.4;
    p.sway = Math.random() * TAU;
    p.swayFreq = 1.4;
    p.swayAmp = 0.04;
    p.peak = 0.78;
    p.fadeIn = 0.3;
    p.fadeOut = 0.85;
  }

  /** The puff when the song lands. */
  burst(player) {
    for (let i = 0; i < BURST.count; i++) {
      const index = this.nextSlot();
      if (index < 0) return;

      const p = this.pool[index];
      const angle = (i / BURST.count) * TAU + Math.random() * 0.3;
      const outward = rand(BURST.speed);
      const sparkle = i % 2 === 0;

      p.alive = true;
      p.kind = 'burst';
      p.spark = sparkle ? 1 : 0;
      p.age = 0;
      p.life = rand(BURST.life) * (sparkle ? 0.75 : 1);
      p.x = player.position.x + Math.cos(angle) * 0.2;
      p.z = player.position.z + Math.sin(angle) * 0.2;
      p.y = player.position.y + 0.1 + Math.random() * 0.25;
      p.vx = Math.cos(angle) * outward * (sparkle ? 1.2 : 1);
      p.vz = Math.sin(angle) * outward * (sparkle ? 1.2 : 1);
      p.vy = 0.8 + Math.random() * 0.8;
      p.drag = 3.2;
      p.lift = 0.1;
      p.size = sparkle ? 0.2 + Math.random() * 0.14 : rand(BURST.size);
      p.grow = sparkle ? 0.15 : 0.3 + Math.random() * 0.25;
      p.rot = angle;
      p.spin = (Math.random() - 0.5) * 1.4;
      p.sway = Math.random() * TAU;
      p.swayFreq = 2;
      p.swayAmp = 0;
      p.peak = sparkle ? 0.8 : 0.5;
      p.fadeIn = sparkle ? 0.18 : 0.06;
      p.fadeOut = 0.6;
    }
  }

  nextSlot() {
    for (let i = 0; i < MAX_WISPS; i++) {
      const index = (this.cursor + i) % MAX_WISPS;
      if (!this.pool[index].alive) {
        this.cursor = (index + 1) % MAX_WISPS;
        return index;
      }
    }
    return -1;
  }

  step(dt, player) {
    const { positions, alphas, sizes, rotations, sparks } = this;

    for (let i = 0; i < MAX_WISPS; i++) {
      const p = this.pool[i];
      if (!p.alive) continue;

      p.age += dt;
      if (p.age >= p.life) {
        p.alive = false;
        alphas[i] = 0;
        continue;
      }

      if (p.kind === 'orbit') {
        // The centre follows her feet, a touch behind, so the ring is left in her wake.
        const k = 1 - Math.exp(-7 * dt);
        p.cx += (player.position.x - p.cx) * k;
        p.cz += (player.position.z - p.cz) * k;
        p.cy += (player.position.y + 0.15 - p.cy) * k * 0.5;
        p.angle += p.angular * dt;
        p.radius = Math.max(0.2, p.radius - p.shrink * dt);
        p.x = p.cx + Math.cos(p.angle) * p.radius;
        p.z = p.cz + Math.sin(p.angle) * p.radius;
        p.y = p.cy + p.age * 0.45 + Math.sin(p.age * p.swayFreq + p.sway) * p.swayAmp;
        p.rot += p.spin * dt;
      } else {
        const drag = Math.exp(-p.drag * dt);
        p.vx *= drag;
        p.vz *= drag;
        p.vy = p.vy * Math.exp(-0.8 * dt) + p.lift * dt;

        // The swirl is what makes it read as wisp rather than smoke puff.
        const swirlX = Math.cos(p.age * p.swayFreq + p.sway) * p.swayAmp;
        const swirlZ = Math.sin(p.age * p.swayFreq * 0.85 + p.sway * 1.4) * p.swayAmp;

        p.x += (p.vx + swirlX) * dt;
        p.z += (p.vz + swirlZ) * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
      }

      const t = p.age / p.life;
      const fade = Math.min(1, t / p.fadeIn) * Math.min(1, (1 - t) / p.fadeOut);
      // Glints breathe; plain wisps just fade. Slow and shallow, so it shimmers
      // rather than blinks.
      const twinkle = p.spark
        ? 0.85 + 0.13 * Math.sin(p.age * 4 + p.sway) + 0.03 * Math.sin(p.age * 7.1 + p.sway * 2.1)
        : 1;

      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      alphas[i] = Math.min(1, p.peak * fade * twinkle);
      sizes[i] = p.size + p.grow * t;
      rotations[i] = p.rot;
      sparks[i] = p.spark;
    }

    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aRot.needsUpdate = true;
    this.geometry.attributes.aSpark.needsUpdate = true;
  }

  /** Drop everything on the floor — used when the vale resets. */
  clear() {
    for (const p of this.pool) p.alive = false;
    this.sparks.fill(0);
    this.alphas.fill(0);
    this.carry = 0;
    this.castCarry = 0;
    this.orbitCarry = 0;
    this.glintTimer = 0.4;
    this.geometry.attributes.aAlpha.needsUpdate = true;
    this.geometry.attributes.aSpark.needsUpdate = true;
    this.bow.clear();
    this.chains.clear();
    this.thorns.clear();
  }
}
