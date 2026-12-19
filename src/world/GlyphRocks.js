/**
 * GlyphRocks — old rune-carved boulders scattered through the vale.
 *
 * Each rock is one faceted stone with a shell of rune cards just off its
 * surface. The cards share a canvas atlas (four hand-drawn runes), so the only
 * per-rock cost is one small mesh and, for the lit ones, one soft halo sprite.
 * Four manners of marks live here:
 *   pulse  — the runes and their halo breathe together.
 *   drift  — a wave of light runs around the marks, one after another.
 *   static — a steady glow that never moves.
 *   dark   — carved marks with no light at all.
 * No real lights: the whole field is additive cards and sprites.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { boulderGeometry, merge, paint } from '../render/GeoUtils.js';
import { makeRng, rngRange, TAU } from '../core/MathUtils.js';

const G = CONFIG.glyphRocks;
const STONE = new THREE.Color('#6b675c');
const STONE_PALE = new THREE.Color('#827d6c');

const ROCK_MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

let sharedAtlas = null;
let sharedHalo = null;

/** Four runes on one transparent canvas; every card samples a quadrant. */
function atlas() {
  if (sharedAtlas) return sharedAtlas;
  const size = 512;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(77123);
  for (let i = 0; i < 4; i++) {
    const cx = (i % 2) * half + half / 2;
    const cy = Math.floor(i / 2) * half + half / 2;
    drawRune(ctx, rng, cx, cy, half * 0.58);
  }
  sharedAtlas = new THREE.CanvasTexture(canvas);
  sharedAtlas.colorSpace = THREE.SRGBColorSpace;
  sharedAtlas.anisotropy = 4;
  return sharedAtlas;
}

/** One old mark: a leaning spine, angled arms and often a ring or bar. */
function drawRune(ctx, rng, cx, cy, h) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = h * 0.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();

  const top = -h * 0.5;
  const bottom = h * 0.5;
  const lean = (rng() - 0.5) * h * 0.24;
  ctx.moveTo(lean, top);
  ctx.lineTo(-lean, bottom);

  const arms = 2 + Math.floor(rng() * 3);
  for (let i = 0; i < arms; i++) {
    const t = 0.18 + (arms === 1 ? 0 : i / (arms - 1)) * 0.62 + (rng() - 0.5) * 0.06;
    const px = lean + -2 * lean * t;
    const py = top + h * t;
    const len = h * (0.22 + rng() * 0.26);
    const dir = rng() < 0.5 ? -1 : 1;
    const rise = rngRange(rng, 0.12, 0.5);
    ctx.moveTo(px, py);
    ctx.lineTo(px + dir * len, py - len * rise);
  }

  if (rng() < 0.6) {
    const bar = rng() < 0.5 ? top - h * 0.08 : bottom + h * 0.08;
    ctx.moveTo(-h * 0.1, bar);
    ctx.lineTo(h * 0.1, bar);
  }
  if (rng() < 0.45) {
    const r = h * 0.09;
    ctx.moveTo(0, top - h * 0.18 - r);
    ctx.arc(0, top - h * 0.18 - r, r, 0, TAU);
  }

  ctx.stroke();
  ctx.restore();
}

/** A soft radial falloff for the aura, generated once. */
function haloTexture() {
  if (sharedHalo) return sharedHalo;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.42)');
  grad.addColorStop(0.68, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  sharedHalo = new THREE.CanvasTexture(canvas);
  sharedHalo.colorSpace = THREE.SRGBColorSpace;
  return sharedHalo;
}

/**
 * A rune patch. The plane is subdivided, then every vertex is cast outward
 * from the stone's centre onto the real faceted surface, so the mark lies on
 * the rock instead of standing off it as a flat card.
 */
const PROBE_MATERIAL = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const _ray = new THREE.Raycaster();
const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _base = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function runePatch(probe, radius, width, height, angle, lift, cell) {
  const geo = new THREE.PlaneGeometry(width, height, 6, 6);
  const uv = geo.attributes.uv;
  const col = cell % 2;
  const row = Math.floor(cell / 2);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      uv.getX(i) * 0.5 + col * 0.5,
      uv.getY(i) * 0.5 + (row === 0 ? 0.5 : 0)
    );
  }
  uv.needsUpdate = true;

  // A tangent frame on the nominal sphere; each vertex then takes a ray from
  // the centre to the irregular stone underneath it.
  const horizontal = Math.sqrt(Math.max(0.08, radius * radius - lift * lift));
  _base.set(Math.sin(angle) * horizontal, lift, Math.cos(angle) * horizontal);
  _right.set(Math.cos(angle), 0, -Math.sin(angle));

  const pos = geo.attributes.position;
  const liftOff = radius * G.skin;
  _ray.near = 0;
  _ray.far = radius * 3;
  for (let i = 0; i < pos.count; i++) {
    _dir
      .copy(_base)
      .addScaledVector(_right, pos.getX(i))
      .addScaledVector(_up, pos.getY(i))
      .normalize();
    _ray.set(_origin, _dir);
    const hits = _ray.intersectObject(probe, false);
    if (hits.length) {
      const p = hits[0].point;
      pos.setXYZ(i, p.x + _dir.x * liftOff, p.y + _dir.y * liftOff, p.z + _dir.z * liftOff);
    } else {
      const r = radius + liftOff;
      pos.setXYZ(i, _dir.x * r, _dir.y * r, _dir.z * r);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** One mark per segment, each cast onto the stone. */
function runePatches(radius, count, rng, probe) {
  const patches = [];
  const width = radius * 0.62;
  const height = width * 0.92;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU + rngRange(rng, -0.3, 0.3);
    const lift = rngRange(rng, -0.32, 0.5) * radius;
    patches.push(runePatch(probe, radius, width, height, angle, lift, i % 4));
  }
  return patches;
}

function glyphMaterial(entry) {
  if (entry.mode === 'dark') {
    // Lit like the stone around it: a pale chiselled mark, not a light. It
    // fades into the dark at night the same way the rock does.
    return new THREE.MeshLambertMaterial({
      map: atlas(),
      color: '#c9c0a8',
      alphaTest: 0.18,
      side: THREE.DoubleSide,
    });
  }
  return new THREE.MeshBasicMaterial({
    map: atlas(),
    color: entry.color ?? '#9fd8ff',
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
}

export class GlyphRocks {
  constructor(data, terrain, collision) {
    this.group = new THREE.Group();
    this.group.name = 'glyph-rocks';
    this.time = 0;
    this.rocks = [];

    const rng = makeRng((data.seed ?? 1) + 9107);
    for (const entry of data.glyphRocks ?? []) {
      const radius = G.sizes[entry.size] ?? G.sizes.medium;
      const holder = new THREE.Group();
      holder.position.set(
        entry.x,
        terrain.heightAt(entry.x, entry.z) + radius * G.sink,
        entry.z
      );

      // Deliberately gentler wobble than the loose boulders, so a rune patch
      // never has to bridge a deep hollow.
      const stone = boulderGeometry(radius, radius > 2.6 ? 1 : 0, rng, 0.16);
      paint(stone, STONE.clone().lerp(STONE_PALE, rng() * 0.7), rng, 0.13);
      const mesh = new THREE.Mesh(stone, ROCK_MATERIAL);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      holder.add(mesh);

      // The probe is the same stone, drawn from both sides so a ray cast from
      // inside always finds the surface the mark will wear.
      const probe = new THREE.Mesh(stone, PROBE_MATERIAL);
      probe.updateMatrixWorld(true);
      const patches = runePatches(radius, G.cards[entry.size] ?? 3, rng, probe);

      let glyphs;
      let glyphMats = null;
      if (entry.mode === 'drift') {
        // One mesh per mark, so a wave of light can pass from one to the next
        // while every mark keeps its place on the stone.
        glyphs = new THREE.Group();
        glyphMats = patches.map((geo) => {
          const material = glyphMaterial(entry);
          const mark = new THREE.Mesh(geo, material);
          mark.renderOrder = 2;
          glyphs.add(mark);
          return material;
        });
      } else {
        glyphs = new THREE.Mesh(merge(patches), glyphMaterial(entry));
        glyphs.renderOrder = 2;
      }
      holder.add(glyphs);

      let halo = null;
      let haloMat = null;
      let haloBase = 0;
      if (entry.mode !== 'dark') {
        haloBase = radius * G.haloScale;
        haloMat = new THREE.SpriteMaterial({
          map: haloTexture(),
          color: entry.color ?? '#9fd8ff',
          transparent: true,
          opacity: G.haloOpacity,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
          toneMapped: false,
        });
        halo = new THREE.Sprite(haloMat);
        halo.scale.set(haloBase, haloBase, 1);
        halo.renderOrder = 1;
        holder.add(halo);
      }

      collision.addCircle(entry.x, entry.z, radius * 0.8, 'glyph-rock');
      this.group.add(holder);
      this.rocks.push({
        entry,
        radius,
        holder,
        glyphs,
        glyphMats,
        halo,
        haloMat,
        haloBase,
        phase: rng() * TAU,
      });
    }
  }

  /**
   * `cameraPos` keeps the halo on the near face of the stone: a sprite at the
   * centre would be hidden by the rock that wraps it.
   */
  update(dt, cameraPos) {
    this.time += dt;
    for (const rock of this.rocks) {
      const mode = rock.entry.mode ?? 'static';
      if (mode === 'pulse') {
        const wave = 0.5 + 0.5 * Math.sin(this.time * G.pulseRate + rock.phase);
        rock.glyphs.material.opacity = G.pulseMin + (1 - G.pulseMin) * wave;
        if (rock.haloMat) {
          rock.haloMat.opacity = G.haloOpacity * (0.55 + 0.45 * wave);
          const scale = rock.haloBase * (0.94 + 0.08 * wave);
          rock.halo.scale.set(scale, scale, 1);
        }
      } else if (mode === 'drift' && rock.glyphMats) {
        const n = rock.glyphMats.length;
        for (let i = 0; i < n; i++) {
          const wave = 0.5 + 0.5 * Math.sin(this.time * G.driftRate + rock.phase - (i / n) * TAU);
          rock.glyphMats[i].opacity = 0.22 + 0.78 * wave;
        }
      }

      if (rock.halo && cameraPos) {
        const dx = cameraPos.x - rock.holder.position.x;
        const dy = cameraPos.y - rock.holder.position.y;
        const dz = cameraPos.z - rock.holder.position.z;
        const d = Math.hypot(dx, dy, dz) || 1;
        const out = rock.radius * 1.18;
        rock.halo.position.set((dx / d) * out, (dy / d) * out, (dz / d) * out);
      }
    }
  }
}
