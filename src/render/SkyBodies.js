/**
 * SkyBodies — visual sun, moon and stars that follow the DayCycle clock.
 *
 * The time system already owns the hour and the sky colours. This module adds
 * only what the eye sees: a warm sun on an east-to-west arc, a cratered moon
 * on the opposite arc, and two layers of stars that fade in at dusk and out
 * at dawn. Nothing here changes light, fog, weather or gameplay.
 *
 * All bodies sit inside the 700 m sky dome, and the whole group follows the
 * camera on X/Z each frame so the sky never comes closer as the bard travels.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';

const TAU = Math.PI * 2;

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1)));
  return t * t * (3 - 2 * t);
};

function makeTexture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function haloTexture() {
  return makeTexture(128, (ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.16, 'rgba(255,255,255,0.52)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.19)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.045)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

function sunTexture() {
  return makeTexture(128, (ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.58, 'rgba(255,253,238,1)');
    g.addColorStop(0.72, 'rgba(255,247,212,1)');
    g.addColorStop(0.81, 'rgba(255,235,178,0.92)');
    g.addColorStop(0.88, 'rgba(255,211,135,0.34)');
    g.addColorStop(0.95, 'rgba(255,190,110,0.06)');
    g.addColorStop(1, 'rgba(255,180,95,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

function moonTexture() {
  return makeTexture(128, (ctx, s) => {
    const c = s / 2;
    const r = s * 0.39;
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, r, 0, TAU);
    ctx.clip();
    const base = ctx.createRadialGradient(c - r * 0.32, c - r * 0.36, r * 0.08, c, c, r * 1.14);
    base.addColorStop(0, '#fffdf2');
    base.addColorStop(0.5, '#e9e6da');
    base.addColorStop(0.82, '#c0c5cf');
    base.addColorStop(1, '#8f99aa');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, s, s);
    // Broad darker seas.
    ctx.fillStyle = 'rgba(112,124,146,0.34)';
    const seas = [
      [47, 49, 20, 14, -0.5],
      [78, 44, 15, 11, 0.3],
      [68, 73, 21, 16, 0.22],
      [40, 78, 12, 9, 0.1],
      [89, 68, 10, 14, -0.2],
    ];
    for (const [x, y, rx, ry, rot] of seas) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
      ctx.fill();
    }
    // Small craters with a light rim.
    const craters = [
      [57, 95, 5.2],
      [86, 77, 4.0],
      [31, 60, 3.4],
      [64, 34, 3.0],
      [72, 56, 2.4],
      [48, 103, 2.2],
    ];
    for (const [x, y, rad] of craters) {
      ctx.fillStyle = 'rgba(112,120,136,0.36)';
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,245,0.34)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x - 0.7, y - 0.8, rad, 0, TAU);
      ctx.stroke();
    }
    // Soft limb shadow so the disc reads as a sphere.
    const shade = ctx.createRadialGradient(c - r * 0.2, c - r * 0.2, r * 0.3, c, c, r);
    shade.addColorStop(0.55, 'rgba(40,48,66,0)');
    shade.addColorStop(1, 'rgba(40,48,66,0.36)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, s, s);
    ctx.restore();
  });
}

function starTexture() {
  return makeTexture(32, (ctx, s) => {
    const c = s / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.5)');
    g.addColorStop(0.8, 'rgba(255,255,255,0.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const STAR_COLORS = [
  [1, 1, 1],
  [0.82, 0.9, 1],
  [1, 0.94, 0.8],
  [0.9, 0.95, 1],
  [1, 0.86, 0.76],
];

export class SkyBodies {
  constructor(scene) {
    this.cfg = CONFIG.skyBodies;
    this.group = new THREE.Group();
    this.group.name = 'sky-bodies';
    scene.add(this.group);

    this.starPivot = new THREE.Group();
    this.group.add(this.starPivot);

    const halo = haloTexture();
    const dot = starTexture();

    // ---- Sun ------------------------------------------------------------
    this.sunHigh = new THREE.Color('#fff6dc');
    this.sunLow = new THREE.Color('#ff9950');
    this.sunHaloHigh = new THREE.Color('#ffe1a4');
    this.sunHaloLow = new THREE.Color('#ff8442');
    this.sunCoreMat = new THREE.SpriteMaterial({
      map: sunTexture(),
      color: '#fff6dc',
      transparent: true,
      opacity: 1,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.NormalBlending,
      toneMapped: false,
    });
    this.sunHaloMat = new THREE.SpriteMaterial({
      map: halo,
      color: '#ffe1a4',
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.sunHalo = new THREE.Sprite(this.sunHaloMat);
    this.sunHalo.scale.setScalar(this.cfg.sunHaloScale);
    this.sunHalo.renderOrder = 2;
    this.sunHalo.frustumCulled = false;
    this.sunCore = new THREE.Sprite(this.sunCoreMat);
    this.sunCore.scale.setScalar(this.cfg.sunScale);
    this.sunCore.renderOrder = 3;
    this.sunCore.frustumCulled = false;
    this.group.add(this.sunHalo, this.sunCore);

    // ---- Moon -----------------------------------------------------------
    this.moonHigh = new THREE.Color('#e6eeff');
    this.moonLow = new THREE.Color('#f1c89c');
    this.moonHaloHigh = new THREE.Color('#9db7e6');
    this.moonHaloLow = new THREE.Color('#d9b390');
    this.moonCoreMat = new THREE.SpriteMaterial({
      map: moonTexture(),
      color: '#e6eeff',
      transparent: true,
      opacity: 1,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.NormalBlending,
      toneMapped: false,
    });
    this.moonHaloMat = new THREE.SpriteMaterial({
      map: halo,
      color: '#9db7e6',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.moonHalo = new THREE.Sprite(this.moonHaloMat);
    this.moonHalo.scale.setScalar(this.cfg.moonHaloScale);
    this.moonHalo.renderOrder = 2;
    this.moonHalo.frustumCulled = false;
    this.moonCore = new THREE.Sprite(this.moonCoreMat);
    this.moonCore.scale.setScalar(this.cfg.moonScale);
    this.moonCore.renderOrder = 3;
    this.moonCore.frustumCulled = false;
    this.group.add(this.moonHalo, this.moonCore);

    // ---- Stars ----------------------------------------------------------
    this.starLayers = [];
    this._buildStars('faint', this.cfg.starCount, this.cfg.starSize, 0.82, 0.86, dot, 9101);
    this._buildStars('bright', this.cfg.brightStarCount, this.cfg.brightStarSize, 1, 0.96, dot, 9177);

    this.time = 0;
    this._sunDir = new THREE.Vector3();
    this._moonDir = new THREE.Vector3();
    this._state = {
      hour: 0,
      sun: { visible: false, opacity: 0, x: 0, y: 0, z: 0, elevationDeg: 0 },
      moon: { visible: false, opacity: 0, x: 0, y: 0, z: 0, elevationDeg: 0 },
      stars: { visible: false, opacity: 0, rotation: 0, count: 0 },
    };
  }

  _buildStars(name, count, size, baseOpacity, brightness, dot, seed) {
    const rng = seeded(seed);
    const radius = this.cfg.starRadius;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // Upper hemisphere only; horizon stars are dimmed by their vertex colour.
      const y = 0.025 + rng() * 0.975;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const az = rng() * TAU;
      pos[i * 3] = Math.cos(az) * ring * radius;
      pos[i * 3 + 1] = y * radius;
      pos[i * 3 + 2] = Math.sin(az) * ring * radius;
      const c = STAR_COLORS[Math.floor(rng() * STAR_COLORS.length)];
      const horizonFade = 0.45 + 0.55 * smoothstep(0.02, 0.28, y);
      const b = brightness * (0.72 + rng() * 0.28) * horizonFade;
      col[i * 3] = c[0] * b;
      col[i * 3 + 1] = c[1] * b;
      col[i * 3 + 2] = c[2] * b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      map: dot,
      size,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const points = new THREE.Points(geo, mat);
    points.name = `stars-${name}`;
    points.frustumCulled = false;
    points.renderOrder = 1;
    points.visible = false;
    this.starPivot.add(points);
    this.starLayers.push({ name, points, mat, baseOpacity });
  }

  /**
   * Place the bodies for the current hour. The sun rises in the east at 06:00,
   * peaks in the south at noon and sets in the west at 18:00. The moon takes
   * the opposite arc, so it rises at sunset and peaks at midnight. Stars fade
   * with the dusk and dawn keyframes in DayData.
   */
  update(dayCycle, camera, dt = 0) {
    this.time += dt;
    const cfg = this.cfg;
    const hours = ((dayCycle.hours % 24) + 24) % 24;
    const angle = ((hours - 6) / 24) * TAU;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const sy = Math.sin(cfg.maxElevation);
    const cz = Math.cos(cfg.maxElevation);

    // Unit directions on tilted east-to-west arcs.
    this._sunDir.set(cosA, sinA * sy, sinA * cz);
    this._moonDir.set(-cosA, -sinA * sy, -sinA * cz);

    if (camera) this.group.position.set(camera.position.x, 0, camera.position.z);

    // ---- Sun ------------------------------------------------------------
    const sunY = this._sunDir.y;
    const sunVis = smoothstep(cfg.fadeLow, cfg.fadeHigh, sunY);
    const sunShow = sunVis > 0.002;
    this.sunCore.visible = sunShow;
    this.sunHalo.visible = sunShow;
    if (sunShow) {
      const heat = 1 - smoothstep(0.02, 0.42, sunY);
      this._sunDir.multiplyScalar(cfg.distance);
      this.sunCore.position.copy(this._sunDir);
      this.sunHalo.position.copy(this._sunDir);
      this.sunCoreMat.color.copy(this.sunHigh).lerp(this.sunLow, heat);
      this.sunHaloMat.color.copy(this.sunHaloHigh).lerp(this.sunHaloLow, heat);
      this.sunCoreMat.opacity = sunVis;
      this.sunHaloMat.opacity = (0.58 + 0.24 * heat) * sunVis;
      this.sunCore.scale.setScalar(cfg.sunScale * (1 + 0.12 * heat));
      this.sunHalo.scale.setScalar(cfg.sunHaloScale * (1 + 0.18 * heat));
    }

    // ---- Moon -----------------------------------------------------------
    const moonY = this._moonDir.y;
    const moonVis = smoothstep(cfg.fadeLow, cfg.fadeHigh, moonY);
    const moonShow = moonVis > 0.002;
    this.moonCore.visible = moonShow;
    this.moonHalo.visible = moonShow;
    if (moonShow) {
      const low = 1 - smoothstep(0.02, 0.38, moonY);
      this._moonDir.multiplyScalar(cfg.distance);
      this.moonCore.position.copy(this._moonDir);
      this.moonHalo.position.copy(this._moonDir);
      this.moonCoreMat.color.copy(this.moonHigh).lerp(this.moonLow, low);
      this.moonHaloMat.color.copy(this.moonHaloHigh).lerp(this.moonHaloLow, low);
      this.moonCoreMat.opacity = moonVis;
      this.moonHaloMat.opacity = (0.48 + 0.16 * low) * moonVis;
      this.moonCore.scale.setScalar(cfg.moonScale * (1 + 0.1 * low));
      this.moonHalo.scale.setScalar(cfg.moonHaloScale * (1 + 0.12 * low));
    }

    // ---- Stars ----------------------------------------------------------
    const starVis =
      hours >= 12
        ? smoothstep(cfg.starDuskStart, cfg.starDuskEnd, hours)
        : 1 - smoothstep(cfg.starDawnStart, cfg.starDawnEnd, hours);
    const twinkle =
      0.88 + Math.sin(this.time * 2.15) * 0.08 + Math.sin(this.time * 4.7 + 1.3) * 0.04;
    const starsShow = starVis > 0.01;
    this.starPivot.visible = starsShow;
    if (starsShow) {
      this.starPivot.rotation.y = -(hours / 24) * TAU;
      for (const layer of this.starLayers) {
        layer.points.visible = true;
        layer.mat.opacity = Math.min(1, starVis * layer.baseOpacity * twinkle);
      }
    } else {
      for (const layer of this.starLayers) {
        layer.points.visible = false;
        layer.mat.opacity = 0;
      }
    }

    // ---- Debug state ----------------------------------------------------
    const s = this._state;
    s.hour = +hours.toFixed(2);
    s.sun.visible = sunShow;
    s.sun.opacity = +sunVis.toFixed(3);
    s.sun.x = +(this._sunDir.x).toFixed(1);
    s.sun.y = +(this._sunDir.y).toFixed(1);
    s.sun.z = +(this._sunDir.z).toFixed(1);
    s.sun.elevationDeg = +((Math.asin(Math.max(-1, Math.min(1, sunY))) * 180) / Math.PI).toFixed(1);
    s.moon.visible = moonShow;
    s.moon.opacity = +moonVis.toFixed(3);
    s.moon.x = +(this._moonDir.x).toFixed(1);
    s.moon.y = +(this._moonDir.y).toFixed(1);
    s.moon.z = +(this._moonDir.z).toFixed(1);
    s.moon.elevationDeg = +((Math.asin(Math.max(-1, Math.min(1, moonY))) * 180) / Math.PI).toFixed(1);
    s.stars.visible = starsShow;
    s.stars.opacity = +starVis.toFixed(3);
    s.stars.rotation = +this.starPivot.rotation.y.toFixed(3);
    s.stars.count = this.cfg.starCount + this.cfg.brightStarCount;
    return s;
  }

  snapshot() {
    return {
      hour: this._state.hour,
      sun: { ...this._state.sun },
      moon: { ...this._state.moon },
      stars: { ...this._state.stars },
    };
  }
}
