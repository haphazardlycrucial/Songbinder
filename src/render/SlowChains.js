/**
 * SlowChains — the visible side of Languor: a ghostly chain shackled around a
 * slowed mob's feet, and nothing else. It never leaves the mob, so there is no
 * trail to read and no links to expire; it is one closed loop of links that
 * stays with the feet it holds.
 *
 * The links are placed end to end around the loop with their spacing derived
 * from the link's own size, and every other link is turned a quarter turn, so
 * neighbours overlap and the loop reads as a chain rather than a dotted ring.
 * The loop lags a touch behind the feet and jostles while the mob struggles,
 * so it moves when the mob tries to move; standing still it only breathes.
 *
 * Cheap on purpose. One Points draw call, a fixed pool of 160 links shared
 * between at most six mobs, typed arrays allocated once. The per-frame work is
 * six short loops over the mobs carrying the slow.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';

const MAX_LINKS = 160;
// The most links one mob's loop can claim. Six fully chained mobs fit in the
// pool, which is more than any fight puts on screen at once.
const MAX_PER_MOB = 24;
const FADE_IN = 0.28;
const FADE_OUT = 0.4;
// Metres of chain per link, relative to the link's drawn length. Under 1, so
// consecutive links overlap into a chain instead of stringing out as beads.
const LINK_OVERLAP = 0.5;
const TAU = Math.PI * 2;
const HALF_PI = Math.PI * 0.5;
const DEG = Math.PI / 180;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** A single soft link: a ghostly oval ring with a faint haze around it. */
function makeLinkTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.translate(size * 0.5, size * 0.5);

  const haze = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.42);
  haze.addColorStop(0, 'rgba(255,255,255,0.10)');
  haze.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(-size * 0.5, -size * 0.5, size, size);

  // The ring fills most of the sprite, so a link's width on the ground is close
  // to the spacing below and the links actually meet.
  // A long, narrow oval so a link reads as a link and not a bead.
  const rx = size * 0.24;
  const ry = size * 0.42;
  const ring = (width, alpha, blur) => {
    ctx.save();
    if (blur) ctx.filter = `blur(${blur}px)`;
    ctx.lineWidth = width;
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
    ctx.stroke();
    ctx.restore();
  };
  // Blurred pass first, then a thin bright one: soft edges, but still a link.
  ring(13, 0.5, 5);
  ring(8, 0.42, 2);
  ring(2.8, 0.7, 0);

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
  varying float vAlpha;
  varying float vRot;

  void main() {
    vAlpha = aAlpha;
    vRot = aRot;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 1.0, 240.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  varying float vAlpha;
  varying float vRot;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot);
    float s = sin(vRot);
    vec2 uv = mat2(c, -s, s, c) * p + 0.5;
    float a = texture2D(uMap, uv).a * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0));
  }
`;

export class SlowChains {
  constructor(scene) {
    this.time = 0;
    this.records = new Map();
    // Every slot starts free; a mob claims a run of them while it is slowed.
    this.free = new Int32Array(MAX_LINKS);
    for (let i = 0; i < MAX_LINKS; i++) this.free[i] = MAX_LINKS - 1 - i;
    this.freeCount = MAX_LINKS;

    this.positions = new Float32Array(MAX_LINKS * 3);
    this.alphas = new Float32Array(MAX_LINKS);
    this.sizes = new Float32Array(MAX_LINKS);
    this.rotations = new Float32Array(MAX_LINKS);
    for (let i = 0; i < MAX_LINKS; i++) this.positions[i * 3 + 1] = -9999;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geometry.setAttribute('aRot', new THREE.BufferAttribute(this.rotations, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: makeLinkTexture() },
        // Languor's ring colour, drained of saturation so the chains read as
        // ghosts rather than as another bright song effect.
        uColor: { value: new THREE.Color('#b6d2d0') },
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
    this.points.name = 'slow-chains';
    scene.add(this.points);
  }

  update(dt, enemies) {
    this.material.uniforms.uScale.value =
      (window.innerHeight * 0.5) / Math.tan(CONFIG.camera.fov * 0.5 * DEG);
    this.time += dt;

    // A mob that is slowed this frame claims a loop; one that is not fades out.
    for (const enemy of enemies) {
      if (enemy.dead || !enemy.slowed) continue;
      let rec = this.records.get(enemy);
      if (!rec) {
        rec = this.claim(enemy);
        if (!rec) continue;
        this.records.set(enemy, rec);
      }
      rec.on = true;
    }

    for (const [enemy, rec] of this.records) {
      if (rec.on) {
        this.follow(rec, enemy, dt);
        rec.on = false;
        rec.fade = Math.min(1, rec.fade + dt / FADE_IN);
      } else {
        rec.move = 0;
        rec.fade -= dt / FADE_OUT;
        if (rec.fade <= 0) {
          this.release(rec);
          this.records.delete(enemy);
        }
      }
    }

    if (this.records.size === 0) {
      if (this.points.visible) this.points.visible = false;
      return;
    }
    this.points.visible = true;
    this.place(dt);
    this.upload();
  }

  /** A loop sized to sit around the mob's feet, not its whole body. */
  claim(enemy) {
    const radius = 0.44 + enemy.radius * 0.26;
    const size = clamp(radius * 0.5, 0.24, 0.5);
    // Spacing follows the drawn link, so the loop closes as a chain at any size.
    const count = clamp(
      Math.round((TAU * radius) / (size * LINK_OVERLAP)),
      10,
      20
    );
    if (this.freeCount < count) return null;

    const slots = new Int32Array(count);
    for (let i = 0; i < count; i++) slots[i] = this.free[--this.freeCount];

    return {
      slots,
      count,
      radius,
      size,
      x: enemy.position.x,
      y: enemy.position.y,
      z: enemy.position.z,
      lagX: 0,
      lagZ: 0,
      move: 0,
      spin: Math.random() * TAU,
      seed: Math.random() * TAU,
      fade: 0,
      on: true,
      // Pale on purpose: two chained mobs with a song playing must still read.
      peak: 0.42 + Math.random() * 0.08,
    };
  }

  release(rec) {
    for (const slot of rec.slots) {
      this.alphas[slot] = 0;
      this.positions[slot * 3 + 1] = -9999;
      this.free[this.freeCount++] = slot;
    }
  }

  /** Track the feet: how hard the mob is pulling, and how the loop lags behind. */
  follow(rec, enemy, dt) {
    const x = enemy.position.x;
    const z = enemy.position.z;
    const dx = x - rec.x;
    const dz = z - rec.z;
    const dist = Math.hypot(dx, dz);
    const speed = dt > 0 ? dist / dt : 0;
    const move = Math.min(1.4, speed / Math.max(enemy.def.speed, 0.1));
    rec.move += (move - rec.move) * Math.min(1, dt * 8);

    if (dist > 1e-5) {
      // The chain is dragged a little behind the feet it is holding.
      const pull = 0.07 * Math.min(1, move);
      const k = Math.min(1, dt * 12);
      rec.lagX += (-(dx / dist) * pull - rec.lagX) * k;
      rec.lagZ += (-(dz / dist) * pull - rec.lagZ) * k;
    } else {
      const k = Math.min(1, dt * 6);
      rec.lagX -= rec.lagX * k;
      rec.lagZ -= rec.lagZ * k;
    }

    rec.x = x;
    rec.z = z;
    rec.y = enemy.position.y;
  }

  /** Lay every claimed loop out as a closed chain, then write the point arrays. */
  place(dt) {
    const { positions, alphas, sizes, rotations } = this;
    const t = this.time;
    alphas.fill(0);

    for (const rec of this.records.values()) {
      const n = rec.count;
      const step = TAU / n;
      // Idle chains turn slowly; a mob straining against them makes them shift.
      rec.spin += dt * (0.35 + 1.5 * rec.move);
      const jostle = 0.008 + 0.035 * rec.move;

      for (let i = 0; i < n; i++) {
        const a = rec.spin + i * step;
        // Slack: the loop breathes in and out of a perfect circle.
        const slack = 1 + 0.06 * Math.sin(a * 2 + rec.seed) + 0.03 * Math.sin(a * 3 - rec.seed * 2);
        const r = rec.radius * slack;
        const cos = Math.cos(a);
        const sin = Math.sin(a);

        const slot = rec.slots[i];
        positions[slot * 3] =
          rec.x + rec.lagX + cos * r + Math.sin(t * 9.3 + i * 2.1 + rec.seed) * jostle;
        positions[slot * 3 + 1] =
          rec.y +
          0.105 +
          0.02 * Math.sin(a * 2 + rec.seed) +
          Math.sin(t * 11.4 + i * 1.9 + rec.seed) * jostle * 0.5;
        positions[slot * 3 + 2] =
          rec.z + rec.lagZ + sin * r + Math.cos(t * 8.1 + i * 1.7 + rec.seed) * jostle;

        // Every other link is turned across the chain: the link-over-link twist.
        rotations[slot] = a + (i & 1 ? HALF_PI : 0);
        sizes[slot] = rec.size * (0.94 + 0.08 * Math.sin(t * 2.1 + i));
        // A wave runs round the loop as they pull, so the chain is never inert.
        const strain = 1 + 0.22 * rec.move * Math.sin(a * 3 - t * 5);
        alphas[slot] =
          rec.fade * rec.peak * (0.86 + 0.14 * Math.sin(t * 1.9 + i * 0.8 + rec.seed)) * strain;
      }
    }
  }

  upload() {
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aRot.needsUpdate = true;
  }

  /** Drop every chain — used when the vale resets. */
  clear() {
    this.records.clear();
    for (let i = 0; i < MAX_LINKS; i++) {
      this.alphas[i] = 0;
      this.positions[i * 3 + 1] = -9999;
      this.free[i] = MAX_LINKS - 1 - i;
    }
    this.freeCount = MAX_LINKS;
    this.time = 0;
    this.points.visible = false;
    this.upload();
  }
}
