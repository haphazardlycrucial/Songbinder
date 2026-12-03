/**
 * SpectralBow — the visible half of the silver-bow song.
 *
 * The bow is not a weapon the bard carries. It is a handful of blue energy
 * ribbons that gather while the song is cast: no solid frame, just strands of
 * light, soft tendrils at the tips, and wisps drifting off the whole shape.
 * Each song:arrow event sends a thin luminous streak from the string to the
 * target and bursts there.
 *
 * All of it lives in one scene-space group so the bow can point at a moving
 * target without touching the player model. Geometry is built once; arrows and
 * impacts are pooled.
 */
import * as THREE from 'three';

const CORE_COLOR = '#eaf5ff';
const ENERGY_COLOR = '#8ab8ff';
const VEIL_COLOR = '#7289ff';
const ARROW_COLOR = '#e8f4ff';
const BOW_HEIGHT = 0.68;
const BOW_LIFT = 1.34;
const BOW_SIDE = 0.5;
const BOW_FORWARD = 0.42;
const MAX_ARROWS = 12;
const MAX_FLASHES = 8;
const MOTE_COUNT = 56;

let glowMap = null;
let wispMap = null;

/** A soft white point, used for the bow's aura and the impact bursts. */
function glowTexture() {
  if (glowMap) return glowMap;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  glowMap = new THREE.CanvasTexture(canvas);
  glowMap.colorSpace = THREE.SRGBColorSpace;
  glowMap.minFilter = THREE.LinearFilter;
  glowMap.magFilter = THREE.LinearFilter;
  glowMap.generateMipmaps = false;
  return glowMap;
}

/** A tapered, drifting ghost-wisp rather than a round spark. */
function wispTexture() {
  if (wispMap) return wispMap;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  for (let i = 0; i < 28; i++) {
    const t = i / 27;
    const x = (0.5 + Math.sin(t * Math.PI * 1.45) * 0.08) * size;
    const y = (0.14 + t * 0.72) * size;
    const r = (0.14 - 0.1 * t) * size;
    const alpha = Math.sin(t * Math.PI) * 0.32;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.5, `rgba(255,255,255,${alpha * 0.5})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  wispMap = new THREE.CanvasTexture(canvas);
  wispMap.colorSpace = THREE.SRGBColorSpace;
  wispMap.minFilter = THREE.LinearFilter;
  wispMap.magFilter = THREE.LinearFilter;
  wispMap.generateMipmaps = false;
  return wispMap;
}

/** The strands are ribbons of moving light, not lit geometry. */
const STRAND_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STRAND_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float flow = 0.52
      + 0.28 * sin(vUv.y * 26.0 - uTime * 3.2)
      + 0.14 * sin(vUv.y * 61.0 + uTime * 1.7);
    float ends = smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
    float a = uOpacity * flow * (0.55 + 0.45 * ends);
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

const MOTE_VERTEX = /* glsl */ `
  uniform float uScale;
  attribute float aAlpha;
  attribute float aSize;
  varying float vAlpha;

  void main() {
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 1.0, 96.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const MOTE_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  varying float vAlpha;

  void main() {
    float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

/** A recurve made of one central line, with room for neighbouring strands. */
function strandCurve(offsetX = 0, offsetZ = 0, stretch = 1) {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(offsetX * 0.25, BOW_HEIGHT * stretch, 0.02 + offsetZ * 0.25),
    new THREE.Vector3(offsetX * 0.8, BOW_HEIGHT * 0.62, 0.17 + offsetZ * 0.8),
    new THREE.Vector3(offsetX, 0, 0.25 + offsetZ),
    new THREE.Vector3(offsetX * 0.8, -BOW_HEIGHT * 0.62, 0.17 + offsetZ * 0.8),
    new THREE.Vector3(offsetX * 0.25, -BOW_HEIGHT * stretch, 0.02 + offsetZ * 0.25),
  ]);
}

export class SpectralBow {
  constructor(scene, bus) {
    this.scene = scene;
    this.bus = bus;
    this.player = null;
    this.target = null;
    this.time = 0;
    this.fade = 0;
    this.draw = 0;
    this.recoil = 0;
    this.want = false;
    this.strandMats = [];
    this.arrows = [];
    this.flashes = [];
    this.motes = [];

    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);

    this.buildBow();
    this.buildArrows();

    bus.on('song:arrow', (event) => {
      if (event?.def?.id === 'silverbough') this.loose(event.target);
    });
  }

  /* ---- Bow ------------------------------------------------------------- */

  makeStrandMaterial(color, opacity) {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity },
      },
      vertexShader: STRAND_VERTEX,
      fragmentShader: STRAND_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.strandMats.push({ material, base: opacity });
    return material;
  }

  addStrand(curve, radius, material, segments = 28) {
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, segments, radius, 6, false),
      material
    );
    mesh.renderOrder = 3;
    this.group.add(mesh);
    return mesh;
  }

  buildArrowMaterials() {
    this.forwardLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 1.0),
    ]);
    this.flightLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, -0.92),
      new THREE.Vector3(0, 0, 0),
    ]);

    this.arrowLineMat = new THREE.LineBasicMaterial({
      color: ARROW_COLOR,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.arrowHeadMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: CORE_COLOR,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.arrowTailMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: ENERGY_COLOR,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.arrowBodyMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: ENERGY_COLOR,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.nockLineMat = new THREE.LineBasicMaterial({
      color: ARROW_COLOR,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.nockHeadMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: CORE_COLOR,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.nockTailMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: ENERGY_COLOR,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.nockBodyMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: ENERGY_COLOR,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }

  /**
   * A nocked arrow points forward from its group origin; a flying arrow's
   * group origin is its head, with the tail trailing behind it.
   */
  createArrowVisual(forward, materials) {
    const group = new THREE.Group();
    const lineGeo = forward ? this.forwardLineGeo : this.flightLineGeo;
    const headZ = forward ? 1.0 : 0;
    const tailZ = forward ? 0.04 : -0.92;
    const bodyZ = forward ? 0.46 : -0.46;

    const line = new THREE.Line(lineGeo, materials.line);
    line.renderOrder = 4;
    group.add(line);

    const head = new THREE.Sprite(materials.head);
    head.position.z = headZ;
    head.scale.setScalar(0.19);
    head.renderOrder = 4;
    group.add(head);

    const body = new THREE.Sprite(materials.body);
    body.position.z = bodyZ;
    body.scale.set(0.16, 0.16, 1);
    body.renderOrder = 4;
    group.add(body);

    const tail = new THREE.Sprite(materials.tail);
    tail.position.z = tailZ;
    tail.scale.setScalar(0.1);
    tail.renderOrder = 4;
    group.add(tail);

    return group;
  }

  buildBow() {
    this.buildArrowMaterials();

    this.coreMat = this.makeStrandMaterial(CORE_COLOR, 0.95);
    this.energyMat = this.makeStrandMaterial(ENERGY_COLOR, 0.55);
    this.veilMat = this.makeStrandMaterial(VEIL_COLOR, 0.26);
    this.haloMat = this.makeStrandMaterial(VEIL_COLOR, 0.12);

    this.curve = strandCurve();
    this.addStrand(this.curve, 0.012, this.coreMat);
    this.addStrand(strandCurve(-0.04, 0.01), 0.018, this.energyMat);
    this.addStrand(strandCurve(0.04, -0.01), 0.018, this.energyMat);
    this.addStrand(strandCurve(-0.075, 0.03, 0.98), 0.008, this.veilMat);
    this.addStrand(strandCurve(0.075, -0.03, 1.02), 0.008, this.veilMat);
    this.addStrand(this.curve, 0.05, this.haloMat, 24);

    // Loose ends peeling off the tips, the way the reference's edges fray.
    const tendrils = [
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, BOW_HEIGHT, 0.02),
        new THREE.Vector3(0.09, BOW_HEIGHT + 0.12, 0.04),
        new THREE.Vector3(0.25, BOW_HEIGHT + 0.1, 0.0),
        new THREE.Vector3(0.38, BOW_HEIGHT + 0.22, -0.03),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -BOW_HEIGHT, 0.02),
        new THREE.Vector3(-0.09, -BOW_HEIGHT - 0.14, 0.04),
        new THREE.Vector3(-0.27, -BOW_HEIGHT - 0.11, 0.0),
        new THREE.Vector3(-0.4, -BOW_HEIGHT - 0.24, -0.03),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, BOW_HEIGHT, 0.02),
        new THREE.Vector3(-0.05, BOW_HEIGHT + 0.16, 0.02),
        new THREE.Vector3(-0.18, BOW_HEIGHT + 0.23, -0.01),
        new THREE.Vector3(-0.25, BOW_HEIGHT + 0.32, -0.04),
      ]),
    ];
    for (const [i, curve] of tendrils.entries()) {
      this.addStrand(curve, i === 2 ? 0.005 : 0.007, i === 2 ? this.veilMat : this.energyMat, 20);
    }

    this.tipGlowMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: CORE_COLOR,
      transparent: true,
      opacity: 0.7,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (const y of [BOW_HEIGHT, -BOW_HEIGHT]) {
      const glow = new THREE.Sprite(this.tipGlowMat);
      glow.position.set(0, y, 0.03);
      glow.scale.setScalar(0.16);
      glow.renderOrder = 3;
      this.group.add(glow);
    }

    this.gripGlowMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: ENERGY_COLOR,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const grip = new THREE.Sprite(this.gripGlowMat);
    grip.position.set(0, 0, 0.25);
    grip.scale.setScalar(0.14);
    grip.renderOrder = 3;
    this.group.add(grip);
    this.gripGlow = grip;

    // String: top nock, drawn centre, bottom nock. Only the centre moves.
    this.stringPos = new Float32Array([
      0, BOW_HEIGHT, 0.02,
      0, 0, -0.06,
      0, -BOW_HEIGHT, 0.02,
    ]);
    this.stringGeo = new THREE.BufferGeometry();
    this.stringGeo.setAttribute('position', new THREE.BufferAttribute(this.stringPos, 3));
    this.stringMat = new THREE.LineBasicMaterial({
      color: CORE_COLOR,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.string = new THREE.Line(this.stringGeo, this.stringMat);
    this.string.frustumCulled = false;
    this.string.renderOrder = 3;
    this.group.add(this.string);

    this.nocked = this.createArrowVisual(true, {
      line: this.nockLineMat,
      head: this.nockHeadMat,
      tail: this.nockTailMat,
      body: this.nockBodyMat,
    });
    this.nocked.position.z = -0.06;
    this.nocked.visible = false;
    this.group.add(this.nocked);

    this.auraMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: ENERGY_COLOR,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const aura = new THREE.Sprite(this.auraMat);
    aura.position.set(0, 0, 0.15);
    aura.scale.set(2.1, 2.1, 1);
    aura.renderOrder = 2;
    this.aura = aura;
    this.group.add(aura);

    this.buildMotes();
  }

  buildMotes() {
    this.motePositions = new Float32Array(MOTE_COUNT * 3);
    this.moteAlphas = new Float32Array(MOTE_COUNT);
    this.moteSizes = new Float32Array(MOTE_COUNT);
    this.motes = [];
    for (let i = 0; i < MOTE_COUNT; i++) {
      const mote = {
        base: new THREE.Vector3(),
        age: 0,
        life: 1.6,
        seed: 0,
        size: 0.05,
        drift: new THREE.Vector3(),
      };
      this.motes.push(mote);
      this.resetMote(mote, true);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.motePositions, 3));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.moteAlphas, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.moteSizes, 1));

    this.moteMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: wispTexture() },
        uColor: { value: new THREE.Color('#cfe4ff') },
        uScale: { value: 760 },
      },
      vertexShader: MOTE_VERTEX,
      fragmentShader: MOTE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.motePoints = new THREE.Points(geometry, this.moteMat);
    this.motePoints.frustumCulled = false;
    this.motePoints.renderOrder = 3;
    this.group.add(this.motePoints);
    this.moteGeometry = geometry;
  }

  /** A mote is born on the bow, then drifts up and back like breath. */
  resetMote(mote, initial = false) {
    const roll = Math.random();
    if (roll < 0.22) {
      mote.base.set(
        (Math.random() - 0.5) * 0.1,
        (Math.random() * 2 - 1) * BOW_HEIGHT * 0.9,
        -0.02 - Math.random() * 0.1
      );
    } else if (roll < 0.48) {
      const upper = Math.random() < 0.5;
      mote.base.set(
        (Math.random() - 0.5) * 0.32,
        (upper ? 1 : -1) * (BOW_HEIGHT + Math.random() * 0.25),
        (Math.random() - 0.5) * 0.14
      );
    } else {
      const point = this.curve.getPoint(Math.random());
      mote.base.set(
        point.x + (Math.random() - 0.5) * 0.13,
        point.y + (Math.random() - 0.5) * 0.11,
        point.z + (Math.random() - 0.5) * 0.13
      );
    }

    mote.life = 1.15 + Math.random() * 1.55;
    mote.age = initial ? Math.random() * mote.life * 0.6 : 0;
    mote.seed = Math.random() * Math.PI * 2;
    mote.size = 0.045 + Math.random() * 0.08;
    mote.drift.set(
      (Math.random() - 0.5) * 0.12,
      0.05 + Math.random() * 0.16,
      -0.03 - Math.random() * 0.1
    );
  }

  seedMotes() {
    for (const mote of this.motes) this.resetMote(mote);
  }

  updateMotes(dt) {
    const time = this.time;
    for (let i = 0; i < this.motes.length; i++) {
      const mote = this.motes[i];
      mote.age += dt;
      if (mote.age >= mote.life) this.resetMote(mote);

      const t = mote.age / mote.life;
      this.motePositions[i * 3] =
        mote.base.x + Math.sin(time * 1.6 + mote.seed) * 0.045 + mote.drift.x * mote.age;
      this.motePositions[i * 3 + 1] =
        mote.base.y + Math.cos(time * 1.25 + mote.seed * 1.4) * 0.035 + mote.drift.y * mote.age;
      this.motePositions[i * 3 + 2] =
        mote.base.z + Math.sin(time * 1.1 + mote.seed * 2.1) * 0.04 + mote.drift.z * mote.age;

      const fadeIn = Math.min(1, mote.age / 0.22);
      const fadeOut = Math.min(1, (1 - t) / 0.38);
      const shimmer = 0.55 + 0.25 * Math.sin(time * 2.5 + mote.seed * 3.1);
      this.moteAlphas[i] = shimmer * fadeIn * fadeOut * this.fade;
      this.moteSizes[i] = mote.size * (0.7 + t * 0.9);
    }

    this.moteGeometry.attributes.position.needsUpdate = true;
    this.moteGeometry.attributes.aAlpha.needsUpdate = true;
    this.moteGeometry.attributes.aSize.needsUpdate = true;
    this.moteMat.uniforms.uScale.value = window.innerHeight * 0.82;
  }

  /* ---- Arrows ---------------------------------------------------------- */

  buildArrows() {
    for (let i = 0; i < MAX_ARROWS; i++) {
      const group = this.createArrowVisual(false, {
        line: this.arrowLineMat,
        head: this.arrowHeadMat,
        tail: this.arrowTailMat,
        body: this.arrowBodyMat,
      });
      group.visible = false;
      this.scene.add(group);
      this.arrows.push({
        group,
        from: new THREE.Vector3(),
        to: new THREE.Vector3(),
        active: false,
        age: 0,
        life: 0.2,
      });
    }

    for (let i = 0; i < MAX_FLASHES; i++) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTexture(),
          color: '#e8f4ff',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sprite.visible = false;
      sprite.renderOrder = 5;
      this.scene.add(sprite);
      this.flashes.push({ sprite, active: false, age: 0, life: 0.26 });
    }
  }

  update(dt, player, active, cast = null, target = null) {
    this.time += dt;
    this.player = player;
    this.target = target;

    const casting = cast?.id === 'silverbough';
    const want = !!active || casting;
    const wasWanted = this.want;
    this.want = want;
    if (want && !wasWanted) this.seedMotes();

    const mix = 1 - Math.exp(-8 * dt);
    this.fade += ((want ? 1 : 0) - this.fade) * mix;
    if (!want && this.fade < 0.005) this.fade = 0;
    this.group.visible = this.fade > 0.005;

    if (this.group.visible) {
      this.place(player);

      if (casting) this.draw = cast.progress;
      else this.draw += (0.12 - this.draw) * (1 - Math.exp(-6 * dt));

      if (this.recoil > 0) this.recoil = Math.max(0, this.recoil - dt * 5);
      const draw = Math.max(0, this.draw - this.recoil * 0.55);
      this.setDraw(draw);
      this.applyFade();
      this.updateMotes(dt);
    }

    this.updateArrows(dt);
    this.updateFlashes(dt);
  }

  /** Float the bow off her right shoulder and point its +Z at the target. */
  place(player) {
    const p = player.position;
    const px = p.x;
    const py = p.y + BOW_LIFT;
    const pz = p.z;

    let tx = px;
    let ty = py;
    let tz = pz - 4;
    if (this.target?.position) {
      tx = this.target.position.x;
      ty = this.target.position.y + 0.95;
      tz = this.target.position.z;
    } else {
      const yaw = player.yaw ?? 0;
      tx = px - Math.sin(yaw) * 4;
      tz = pz - Math.cos(yaw) * 4;
    }

    let dx = tx - px;
    let dz = tz - pz;
    let length = Math.hypot(dx, dz);
    if (length < 0.05) {
      const yaw = player.yaw ?? 0;
      dx = -Math.sin(yaw);
      dz = -Math.cos(yaw);
      length = 1;
      tx = px + dx * 4;
      tz = pz + dz * 4;
      ty = py;
    }

    const fx = dx / length;
    const fz = dz / length;
    // Right of the aim: +X for a target straight down -Z.
    const rx = -fz;
    const rz = fx;

    this.group.position.set(
      px + fx * BOW_FORWARD + rx * BOW_SIDE,
      py,
      pz + fz * BOW_FORWARD + rz * BOW_SIDE
    );
    this.group.lookAt(tx, ty, tz);
  }

  setDraw(draw) {
    const z = -0.02 - 0.36 * draw;
    this.stringPos[4] = z;
    this.stringGeo.attributes.position.needsUpdate = true;

    this.nocked.position.z = z;
    this.nocked.visible = draw > 0.03;
  }

  applyFade() {
    const f = this.fade;
    const ghost =
      0.88 + 0.08 * Math.sin(this.time * 3.6) + 0.04 * Math.sin(this.time * 8.1 + 1.4);

    for (const { material, base } of this.strandMats) {
      material.uniforms.uTime.value = this.time;
      material.uniforms.uOpacity.value = base * f * ghost;
    }

    this.tipGlowMat.opacity = 0.7 * f * ghost;
    this.gripGlowMat.opacity = 0.45 * f * ghost;
    this.stringMat.opacity = 0.22 * f * ghost;
    this.nockLineMat.opacity = 0.8 * f * ghost;
    this.nockHeadMat.opacity = 0.9 * f * ghost;
    this.nockTailMat.opacity = 0.35 * f * ghost;
    this.nockBodyMat.opacity = 0.24 * f * ghost;
    this.auraMat.opacity = (0.1 + 0.04 * Math.sin(this.time * 2.7)) * f * ghost;

    const auraScale = 2.0 + 0.18 * Math.sin(this.time * 2.1);
    this.aura.scale.set(auraScale, auraScale, 1);
    const gripScale = 0.13 + 0.015 * Math.sin(this.time * 4.1);
    this.gripGlow.scale.setScalar(gripScale);
  }

  /** A thin energy streak from the bow to the target's chest. */
  loose(target) {
    if (!this.player || !target?.position) return;
    const slot = this.arrows.find((arrow) => !arrow.active);
    if (!slot) return;

    this.target = target;
    this.place(this.player);
    this.group.updateMatrixWorld(true);
    const from = this.group.localToWorld(new THREE.Vector3(0, 0, 0.55));
    const to = new THREE.Vector3(
      target.position.x,
      target.position.y + 0.95,
      target.position.z
    );
    const distance = from.distanceTo(to);

    slot.active = true;
    slot.age = 0;
    slot.life = 0.12 + Math.min(0.2, distance * 0.007);
    slot.from.copy(from);
    slot.to.copy(to);
    slot.group.position.copy(from);
    slot.group.lookAt(to);
    slot.group.visible = true;
    this.recoil = 1;
  }

  updateArrows(dt) {
    for (const arrow of this.arrows) {
      if (!arrow.active) continue;
      arrow.age += dt;
      const t = Math.min(1, arrow.age / arrow.life);
      arrow.group.position.lerpVectors(arrow.from, arrow.to, t);
      arrow.group.position.y += Math.sin(t * Math.PI) * 0.1;
      if (t >= 1) {
        arrow.active = false;
        arrow.group.visible = false;
        this.impact(arrow.to);
      }
    }
  }

  impact(position) {
    const flash = this.flashes.find((entry) => !entry.active);
    if (!flash) return;
    flash.active = true;
    flash.age = 0;
    flash.sprite.position.copy(position);
    flash.sprite.scale.setScalar(0.25);
    flash.sprite.material.opacity = 0.85;
    flash.sprite.visible = true;
  }

  updateFlashes(dt) {
    for (const flash of this.flashes) {
      if (!flash.active) continue;
      flash.age += dt;
      const t = Math.min(1, flash.age / flash.life);
      const scale = 0.25 + t * 1.15;
      flash.sprite.scale.setScalar(scale);
      flash.sprite.material.opacity = 0.85 * (1 - t);
      if (t >= 1) {
        flash.active = false;
        flash.sprite.visible = false;
      }
    }
  }

  /** Reset with the vale. */
  clear() {
    this.group.visible = false;
    this.fade = 0;
    this.draw = 0;
    this.recoil = 0;
    this.want = false;
    this.target = null;
    this.nocked.visible = false;
    for (const arrow of this.arrows) {
      arrow.active = false;
      arrow.group.visible = false;
    }
    for (const flash of this.flashes) {
      flash.active = false;
      flash.sprite.visible = false;
    }
  }
}
