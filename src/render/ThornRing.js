/**
 * ThornRing — the visible half of the Song of Thorns.
 *
 * A wreath of briars that stays around the bard: three brown vine strands
 * slink round her at shin, waist and chest height, each one weaving in and out
 * and rising and falling as it circles. Dark green thorns grow out of the
 * strands, pointing outward, and small thorn and vine pieces shed off the ring
 * and keep circling as they fade. A blow answered by the song makes the whole
 * wreath flare and throw a fresh spray.
 *
 * The wreath and the shed pieces are one Points draw call. Each sprite carries
 * its own tangent so the vertex shader can turn the vine segments and thorns
 * to follow their curve on screen, whichever way the camera is looking.
 * Colours are painted straight into a small canvas atlas, so the dark green
 * and brown hold up in daylight instead of washing out through additive light.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const MAX_POINTS = 192;
const CELL = 256;

// Atlas cells, laid out two by two: vines on the top row, thorns on the bottom.
const VINE_A = 0;
const VINE_B = 1;
const THORN_A = 2;
const THORN_B = 3;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Three strands, one above the next. Each turns at its own pace and direction
 * so they cross and weave instead of turning as one stiff hoop.
 */
const STRANDS = [
  {
    radius: 0.94,
    baseY: 0.36,
    yAmp: 0.13,
    yFreq: 2,
    ySpeed: 0.75,
    yPhase: 0.2,
    radialAmp: 0.1,
    radialFreq: 3,
    rSpeed: 0.65,
    rPhase: 0.5,
    dir: 1,
    spin: 0.62,
    phase: 0.15,
    vineCount: 18,
    vineSize: 0.62,
    thornCount: 9,
    thornSize: [0.34, 0.5],
  },
  {
    radius: 1.04,
    baseY: 0.8,
    yAmp: 0.2,
    yFreq: 2,
    ySpeed: 1.0,
    yPhase: 1.9,
    radialAmp: 0.12,
    radialFreq: 2,
    rSpeed: 0.8,
    rPhase: 2.1,
    dir: -1,
    spin: 0.48,
    phase: 0.95,
    vineCount: 18,
    vineSize: 0.66,
    thornCount: 10,
    thornSize: [0.36, 0.54],
  },
  {
    radius: 0.88,
    baseY: 1.2,
    yAmp: 0.22,
    yFreq: 1,
    ySpeed: 0.8,
    yPhase: 3.1,
    radialAmp: 0.13,
    radialFreq: 3,
    rSpeed: 0.7,
    rPhase: 4.0,
    dir: 1,
    spin: 0.38,
    phase: 2.2,
    vineCount: 16,
    vineSize: 0.58,
    thornCount: 9,
    thornSize: [0.32, 0.46],
  },
];

/* ---- Texture painting -------------------------------------------------- */

const frac01 = (v) => v - Math.floor(v);

function vineHalf(t, variant) {
  const knot = Math.exp(-Math.pow((t - (variant ? 0.64 : 0.36)) / 0.045, 2));
  return 13 + 5 * Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.6) + knot * 5;
}

/** Centre line of a vine sprite: starts and ends level, bows in between. */
function vineY(x, variant) {
  const t = clamp01((x - 18) / 220);
  return (
    128 +
    Math.sin(Math.PI * t) * (variant ? -10 : 10) +
    Math.sin(Math.PI * 2 * t) * (variant ? 7 : -5)
  );
}

function drawVine(ctx, ox, oy, variant) {
  ctx.save();
  ctx.translate(ox, oy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const ribbon = (extra, dy, fill, x0 = 18, x1 = 238) => {
    const top = [];
    const bottom = [];
    const steps = 48;
    const tapers = x0 > 18 || x1 < 238;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const s = clamp01((x - 18) / 220);
      const center = vineY(x, variant) + dy;
      const taper = tapers ? Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.35) : 1;
      const h = Math.max(0, (vineHalf(s, variant) + extra) * taper);
      top.push([x, center - h]);
      bottom.push([x, center + h]);
    }
    ctx.beginPath();
    ctx.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i < top.length; i++) ctx.lineTo(top[i][0], top[i][1]);
    for (let i = bottom.length - 1; i >= 0; i--) ctx.lineTo(bottom[i][0], bottom[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  // Dark edge, then bark body with rounded ends so neighbours overlap cleanly.
  ribbon(3.5, 0, '#2f1c0e');
  ctx.fillStyle = '#2f1c0e';
  ctx.beginPath();
  ctx.arc(24, 128, 15.5, 0, TAU);
  ctx.arc(232, 128, 15.5, 0, TAU);
  ctx.fill();

  ribbon(0, 0, '#6e4224');
  ctx.fillStyle = '#6e4224';
  ctx.beginPath();
  ctx.arc(24, 128, 12.5, 0, TAU);
  ctx.arc(232, 128, 12.5, 0, TAU);
  ctx.fill();

  // Shadow along the underside and a warm ridge along the top.
  ctx.strokeStyle = '#422712';
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let x = 30; x <= 226; x += 6) {
    const s = clamp01((x - 18) / 220);
    const y = vineY(x, variant) + vineHalf(s, variant) * 0.52 + 1.5;
    if (x === 30) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.strokeStyle = '#9c6a3f';
  ctx.globalAlpha = 0.56;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let x = 36; x <= 220; x += 6) {
    const s = clamp01((x - 18) / 220);
    const y = vineY(x, variant) - vineHalf(s, variant) * 0.44 - 2;
    if (x === 36) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Bark creases.
  for (let k = 0; k < 5; k++) {
    const x = 54 + k * 35 + (variant ? 9 : 0);
    const s = clamp01((x - 18) / 220);
    const h = vineHalf(s, variant);
    const cy = vineY(x, variant);
    ctx.strokeStyle = '#34200f';
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x - 5, cy - h * 0.55);
    ctx.quadraticCurveTo(x + 2, cy, x - 2, cy + h * 0.55);
    ctx.stroke();

    ctx.strokeStyle = '#ad7a4c';
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x + 4, cy - h * 0.5);
    ctx.quadraticCurveTo(x + 10, cy, x + 6, cy + h * 0.35);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // A short side twig and a curling tendril: what makes it read as briar.
  const tx = variant ? 92 : 158;
  const tc = vineY(tx, variant);
  const dirY = variant ? 1 : -1;
  ctx.strokeStyle = '#2f1c0e';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(tx, tc);
  ctx.quadraticCurveTo(tx + 8, tc + dirY * 26, tx + 31, tc + dirY * 27);
  ctx.stroke();
  ctx.strokeStyle = '#6b4021';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(tx, tc);
  ctx.quadraticCurveTo(tx + 8, tc + dirY * 26, tx + 31, tc + dirY * 27);
  ctx.stroke();
  ctx.strokeStyle = '#98673d';
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx + 2, tc + dirY * 5);
  ctx.quadraticCurveTo(tx + 10, tc + dirY * 22, tx + 28, tc + dirY * 23);
  ctx.stroke();

  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = '#52311a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(tx + 28, tc + dirY * 26);
  ctx.bezierCurveTo(tx + 46, tc + dirY * 22, tx + 48, tc + dirY * 4, tx + 34, tc + dirY * 2);
  ctx.stroke();
  ctx.restore();
}

function drawThorn(ctx, ox, oy, variant) {
  ctx.save();
  ctx.translate(ox, oy);
  if (variant) {
    ctx.translate(0, CELL);
    ctx.scale(1, -1);
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const body = ctx.createLinearGradient(30, 134, 238, 86);
  body.addColorStop(0, '#132c19');
  body.addColorStop(0.45, '#2f5633');
  body.addColorStop(1, '#182f1d');

  // Main curved spike, base on the left and a narrow tip sweeping up to the right.
  ctx.beginPath();
  ctx.moveTo(30, 144);
  ctx.bezierCurveTo(92, 150, 148, 141, 188, 120);
  ctx.quadraticCurveTo(216, 105, 244, 68);
  ctx.bezierCurveTo(206, 90, 166, 110, 120, 117);
  ctx.bezierCurveTo(84, 122, 54, 124, 28, 124);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(8, 20, 11, 0.8)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // A smaller prickle on its back, like a rose stem.
  ctx.beginPath();
  ctx.moveTo(92, 122);
  ctx.quadraticCurveTo(105, 96, 120, 80);
  ctx.quadraticCurveTo(121, 102, 134, 116);
  ctx.closePath();
  ctx.fillStyle = '#24462a';
  ctx.fill();
  ctx.stroke();

  // Pale ridge and dark underside give the spike some thickness.
  ctx.beginPath();
  ctx.moveTo(46, 132);
  ctx.bezierCurveTo(98, 127, 150, 120, 190, 103);
  ctx.quadraticCurveTo(212, 92, 230, 78);
  ctx.strokeStyle = 'rgba(98, 140, 84, 0.64)';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(48, 141);
  ctx.bezierCurveTo(100, 145, 148, 137, 184, 119);
  ctx.strokeStyle = 'rgba(6, 18, 10, 0.58)';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // Dark collar where it grows out of the vine.
  ctx.fillStyle = 'rgba(12, 30, 17, 0.88)';
  ctx.beginPath();
  ctx.ellipse(33, 134, 7, 15, 0.05, 0, TAU);
  ctx.fill();

  ctx.restore();
}

let atlasMap = null;

function makeAtlas() {
  if (atlasMap) return atlasMap;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CELL * 2;
  const ctx = canvas.getContext('2d');
  drawVine(ctx, 0, 0, 0);
  drawVine(ctx, CELL, 0, 1);
  drawThorn(ctx, 0, CELL, 0);
  drawThorn(ctx, CELL, CELL, 1);

  atlasMap = new THREE.CanvasTexture(canvas);
  // Canvas top row is atlas row 0, so the shader can pick a cell by index.
  atlasMap.flipY = false;
  atlasMap.colorSpace = THREE.SRGBColorSpace;
  atlasMap.minFilter = THREE.LinearFilter;
  atlasMap.magFilter = THREE.LinearFilter;
  atlasMap.generateMipmaps = false;
  return atlasMap;
}

/* ---- Shaders ----------------------------------------------------------- */

const VERTEX = /* glsl */ `
  uniform float uScale;
  attribute float aAlpha;
  attribute float aSize;
  attribute vec3 aTangent;
  attribute float aType;
  attribute float aShade;
  varying float vAlpha;
  varying float vRot;
  varying float vType;
  varying float vShade;

  void main() {
    vAlpha = aAlpha;
    vType = aType;
    vShade = aShade;

    // Turn the sprite so its length follows the 3D tangent on screen.
    vec3 tv = (modelViewMatrix * vec4(aTangent, 0.0)).xyz;
    vRot = length(tv.xy) > 0.0001 ? atan(tv.y, tv.x) : 0.0;

    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 1.0, 240.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying float vRot;
  varying float vType;
  varying float vShade;

  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot);
    float s = sin(vRot);
    // Inverse of the screen rotation, in point-sprite space.
    vec2 uv = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;

    float cellX = mod(vType, 2.0);
    float cellY = floor(vType * 0.5);
    vec4 tex = texture2D(uMap, vec2((uv.x + cellX) * 0.5, (uv.y + cellY) * 0.5));
    float a = tex.a * vAlpha;
    if (a < 0.01) discard;

    gl_FragColor = vec4(tex.rgb * vShade, a);
    #include <colorspace_fragment>
  }
`;

/* ---- Pool -------------------------------------------------------------- */

const scratchA = { x: 0, y: 0, z: 0, theta: 0 };
const scratchB = { x: 0, y: 0, z: 0, theta: 0 };
const scratchC = { x: 0, y: 0, z: 0, theta: 0 };

export class ThornRing {
  constructor(scene, bus) {
    this.time = 0;
    this.fade = 0;
    this.flare = 0;
    this.want = false;
    this.emitCarry = 0;
    this.poolCursor = 0;
    this.orbit = [];
    this.pool = [];

    this.positions = new Float32Array(MAX_POINTS * 3);
    this.tangents = new Float32Array(MAX_POINTS * 3);
    this.alphas = new Float32Array(MAX_POINTS);
    this.sizes = new Float32Array(MAX_POINTS);
    this.types = new Float32Array(MAX_POINTS);
    this.shades = new Float32Array(MAX_POINTS);
    for (let i = 0; i < MAX_POINTS; i++) this.positions[i * 3 + 1] = -9999;

    // Fixed slots for the wreath itself.
    let index = 0;
    for (let s = 0; s < STRANDS.length; s++) {
      const cfg = STRANDS[s];
      for (let i = 0; i < cfg.vineCount; i++) {
        this.orbit.push({
          index: index++,
          thorn: false,
          strand: s,
          u: frac01((i + s * 0.31) / cfg.vineCount),
          kind: (i + s) % 2 === 0 ? VINE_A : VINE_B,
          size: cfg.vineSize * (0.9 + Math.random() * 0.2),
          shade: 0.82 + Math.random() * 0.26,
          peak: 0.94,
          seed: Math.random() * TAU,
        });
      }
      for (let i = 0; i < cfg.thornCount; i++) {
        this.orbit.push({
          index: index++,
          thorn: true,
          strand: s,
          u: frac01((i + 0.45 + Math.random() * 0.18) / cfg.thornCount),
          kind: (i + s) % 2 === 0 ? THORN_A : THORN_B,
          size: cfg.thornSize[0] + Math.random() * (cfg.thornSize[1] - cfg.thornSize[0]),
          shade: 0.85 + Math.random() * 0.24,
          peak: 1,
          up: 0.32 + Math.random() * 0.52,
          lean: (Math.random() - 0.5) * 0.55,
          seed: Math.random() * TAU,
        });
      }
    }

    // Everything left over is a free sprite for thorns and vine pieces
    // shedding off the wreath.
    for (let i = index; i < MAX_POINTS; i++) {
      this.pool.push({
        index: i,
        alive: false,
        thorn: true,
        kind: THORN_A,
        age: 0,
        life: 1,
        angle: 0,
        angular: 0,
        radius: 1,
        radialV: 0,
        y: 0,
        vy: 0,
        lift: 0,
        sway: 0,
        seed: 0,
        size: 0.3,
        peak: 1,
        shade: 1,
        fadeIn: 0.14,
        fadeOut: 0.45,
      });
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('aTangent', new THREE.BufferAttribute(this.tangents, 3));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geometry.setAttribute('aType', new THREE.BufferAttribute(this.types, 1));
    geometry.setAttribute('aShade', new THREE.BufferAttribute(this.shades, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: makeAtlas() },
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
    this.points.renderOrder = 3;
    this.points.visible = false;
    this.points.name = 'song-of-thorns';
    scene.add(this.points);

    bus.on('song:thorns', () => this.strike());
  }

  /* ---- Motion ---------------------------------------------------------- */

  /** One point on a strand at `u` (0..1 around the loop), in metres. */
  sampleStrand(s, u, out) {
    const a = u * TAU;
    const theta = s.dir * a + s.phase + s.spin * this.time;
    const radial =
      s.radius + s.radialAmp * Math.sin(s.radialFreq * a - s.rSpeed * this.time + s.rPhase);
    const y =
      s.baseY +
      s.yAmp * Math.sin(s.yFreq * a + s.dir * s.ySpeed * this.time + s.yPhase) +
      0.04 * Math.sin(3 * a - this.time * 1.25 + s.rPhase);
    out.x = Math.cos(theta) * radial;
    out.y = y;
    out.z = Math.sin(theta) * radial;
    out.theta = theta;
    return out;
  }

  write(index, x, y, z, tx, ty, tz, size, alpha, kind, shade) {
    const p3 = index * 3;
    this.positions[p3] = x;
    this.positions[p3 + 1] = y;
    this.positions[p3 + 2] = z;
    const len = Math.hypot(tx, ty, tz) || 1;
    this.tangents[p3] = tx / len;
    this.tangents[p3 + 1] = ty / len;
    this.tangents[p3 + 2] = tz / len;
    this.sizes[index] = size;
    this.alphas[index] = clamp01(alpha);
    this.types[index] = kind;
    this.shades[index] = shade;
  }

  /** Spawn one shed piece. `thorn` forces the type; otherwise it is rolled. */
  spawnLoose({ burst = false, thorn = null } = {}) {
    if (!this.pool.length) return;
    let p = null;
    for (let i = 0; i < this.pool.length; i++) {
      const idx = (this.poolCursor + i) % this.pool.length;
      if (!this.pool[idx].alive) {
        p = this.pool[idx];
        this.poolCursor = (idx + 1) % this.pool.length;
        break;
      }
    }
    if (!p) return;

    const isThorn = thorn ?? Math.random() < 0.68;
    p.alive = true;
    p.age = 0;
    p.thorn = isThorn;
    p.kind = isThorn
      ? (Math.random() < 0.5 ? THORN_A : THORN_B)
      : (Math.random() < 0.5 ? VINE_A : VINE_B);
    p.angle = Math.random() * TAU;
    p.radius = 0.78 + Math.random() * 0.34;
    p.angular =
      (Math.random() < 0.5 ? -1 : 1) *
      (burst ? 1.3 + Math.random() * 1.5 : 0.7 + Math.random() * 0.95);
    p.radialV = burst ? 0.65 + Math.random() * 0.95 : 0.02 + Math.random() * 0.22;
    p.y = 0.3 + Math.random() * 1.0;
    p.vy = 0.06 + Math.random() * 0.3 + (burst ? 0.16 : 0);
    p.lift = -0.06 - Math.random() * 0.05;
    p.sway = 0.07 + Math.random() * 0.09;
    p.seed = Math.random() * TAU;
    p.life = burst ? 0.75 + Math.random() * 0.45 : 0.9 + Math.random() * 0.7;
    p.fadeIn = 0.14;
    p.fadeOut = 0.45;
    p.size = isThorn ? 0.2 + Math.random() * 0.16 : 0.24 + Math.random() * 0.16;
    p.peak = isThorn ? 0.92 : 0.74;
    p.shade = 0.85 + Math.random() * 0.2;
  }

  /** A foe hit the bard: flare the wreath and throw a spray of thorns. */
  strike() {
    if (this.fade <= 0.02) return;
    this.flare = 1;
    for (let i = 0; i < 13; i++) {
      this.spawnLoose({ burst: true, thorn: i % 4 !== 0 });
    }
  }

  /* ---- Frame ----------------------------------------------------------- */

  update(dt, player, active = false, cast = null) {
    if (!player) return;
    this.time += dt;

    const casting = cast?.id === 'thorns';
    const downed = !!player.downed;
    const want = !downed && (active || casting);
    this.want = want;

    let target = 0;
    if (!downed && active) target = 1;
    else if (!downed && casting) target = 0.3 + 0.58 * clamp01(cast.progress ?? 0);
    this.fade += (target - this.fade) * (1 - Math.exp(-(want ? 7 : 4.5) * dt));
    if (!want && this.fade < 0.008) this.fade = 0;
    this.flare = Math.max(0, this.flare - dt * 2.8);

    this.points.position.copy(player.position);

    if (want) {
      this.emitCarry += (active ? 9 : 5) * dt;
      while (this.emitCarry >= 1) {
        this.emitCarry -= 1;
        this.spawnLoose();
      }
    } else {
      this.emitCarry = 0;
    }

    // Opens a touch wide while gathering, then tightens; a strike puffs it out.
    const gather = 1 + 0.09 * (1 - clamp01(this.fade)) + 0.055 * this.flare;

    for (const p of this.orbit) {
      const s = STRANDS[p.strand];
      const a = this.sampleStrand(s, p.u, scratchA);
      const shade = p.shade + this.flare * 0.28;
      const breathe = 0.88 + 0.12 * Math.sin(this.time * 2.1 + p.seed);
      const alpha = p.peak * this.fade * breathe + this.flare * 0.16;
      this.sampleStrand(s, p.u + 0.012, scratchB);
      this.sampleStrand(s, p.u - 0.012, scratchC);
      const tx = scratchB.x - scratchC.x;
      const ty = scratchB.y - scratchC.y;
      const tz = scratchB.z - scratchC.z;

      if (!p.thorn) {
        this.write(
          p.index,
          a.x * gather,
          a.y,
          a.z * gather,
          tx * gather,
          ty,
          tz * gather,
          p.size * (1 + this.flare * 0.08),
          alpha,
          p.kind,
          shade
        );
      } else {
        // Point out from the ring, tipped up and leaning along the strand.
        const tl = Math.hypot(tx, ty, tz) || 1;
        let dx = Math.cos(a.theta) * 0.95 + (tx / tl) * p.lean;
        let dy = p.up;
        let dz = Math.sin(a.theta) * 0.95 + (tz / tl) * p.lean;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
        const size = p.size * (1 + this.flare * 0.12);
        const reach = size * 0.3;
        this.write(
          p.index,
          a.x * gather + dx * reach,
          a.y + dy * reach,
          a.z * gather + dz * reach,
          dx,
          dy,
          dz,
          size,
          alpha,
          p.kind,
          shade
        );
      }
    }

    let looseAlive = 0;
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.alive = false;
        this.alphas[p.index] = 0;
        continue;
      }
      looseAlive++;

      // Shed pieces keep turning round the bard as they drift out and fade.
      p.angle += p.angular * dt;
      p.angular *= Math.exp(-0.5 * dt);
      p.radius += p.radialV * dt;
      p.radialV *= Math.exp(-1.0 * dt);
      p.y += p.vy * dt;
      p.vy += p.lift * dt;

      const a = p.angle + Math.sin(p.age * 2.1 + p.seed) * p.sway;
      const r = p.radius + Math.sin(p.age * 2.9 + p.seed * 1.7) * 0.035;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = p.y + Math.sin(p.age * 2.4 + p.seed) * 0.035;

      const tx = -Math.sin(a) * r * p.angular + Math.cos(a) * p.radialV;
      const tz = Math.cos(a) * r * p.angular + Math.sin(a) * p.radialV;
      const ty = p.vy * 0.7 + (p.thorn ? 0.35 : 0.14);

      const t = p.age / p.life;
      const fade = Math.min(1, t / p.fadeIn) * Math.min(1, (1 - t) / p.fadeOut);
      const shimmer = p.thorn
        ? 0.86 + 0.14 * Math.sin(p.age * 5.2 + p.seed)
        : 0.78 + 0.12 * Math.sin(p.age * 3.7 + p.seed * 2.3);
      this.write(
        p.index,
        x,
        y,
        z,
        tx,
        ty,
        tz,
        p.size,
        p.peak * Math.max(0, fade) * shimmer,
        p.kind,
        p.shade + this.flare * 0.15
      );
    }

    this.material.uniforms.uScale.value =
      (window.innerHeight * 0.5) / Math.tan(CONFIG.camera.fov * 0.5 * DEG);

    const visible = this.fade > 0.004 || looseAlive > 0;
    this.points.visible = visible;

    const attrs = this.geometry.attributes;
    attrs.position.needsUpdate = true;
    attrs.aTangent.needsUpdate = true;
    attrs.aAlpha.needsUpdate = true;
    attrs.aSize.needsUpdate = true;
    attrs.aType.needsUpdate = true;
    attrs.aShade.needsUpdate = true;
  }

  /** Drop every particle — used when the vale resets. */
  clear() {
    this.time = 0;
    this.fade = 0;
    this.flare = 0;
    this.want = false;
    this.emitCarry = 0;
    this.poolCursor = 0;
    for (const p of this.orbit) {
      this.alphas[p.index] = 0;
      this.positions[p.index * 3 + 1] = -9999;
    }
    for (const p of this.pool) {
      p.alive = false;
      this.alphas[p.index] = 0;
      this.positions[p.index * 3 + 1] = -9999;
    }
    this.points.visible = false;
    const attrs = this.geometry.attributes;
    attrs.position.needsUpdate = true;
    attrs.aAlpha.needsUpdate = true;
  }
}
