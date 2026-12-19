/** Renderer — owns the WebGL surface, camera, sky and fog. Nothing else touches them. */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';

export class Renderer {
  constructor(container) {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.classList.add('game-canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(
      CONFIG.world.fogColor,
      CONFIG.world.fogNear,
      CONFIG.world.fogFar
    );

    this.camera = new THREE.PerspectiveCamera(
      CONFIG.camera.fov,
      w / h,
      CONFIG.camera.near,
      CONFIG.camera.far
    );
    this.camera.position.set(0, 8, 14);

    this.buildSky();
    this.resize = this.resize.bind(this);
    window.addEventListener('resize', this.resize);
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(700, 24, 14);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    // Each vertex keeps its place on the gradient, so recolouring the sky is a
    // cheap lerp per vertex rather than a rebuild.
    this.skyT = new Float32Array(pos.count);
    const c = new THREE.Color();
    const top = new THREE.Color(CONFIG.world.skyTop);
    const bottom = new THREE.Color(CONFIG.world.skyBottom);
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(Math.max((pos.getY(i) / 700) * 1.6 + 0.25, 0), 1);
      this.skyT[i] = t * t;
      c.copy(bottom).lerp(top, t * t);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this._skyTopHex = CONFIG.world.skyTop;
    this._skyBottomHex = CONFIG.world.skyBottom;
    this._skyTop = top;
    this._skyBottom = bottom;
    this._skyMix = new THREE.Color();
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    this.scene.add(this.sky);
  }

  /** Recolour the gradient; a no-op unless the hour has actually moved. */
  setSkyColors(bottom, top) {
    if (bottom === this._skyBottomHex && top === this._skyTopHex) return;
    this._skyBottomHex = bottom;
    this._skyTopHex = top;
    this._skyBottom.set(bottom);
    this._skyTop.set(top);

    const attr = this.sky.geometry.attributes.color;
    const mix = this._skyMix;
    for (let i = 0; i < attr.count; i++) {
      mix.copy(this._skyBottom).lerp(this._skyTop, this.skyT[i]);
      attr.setXYZ(i, mix.r, mix.g, mix.b);
    }
    attr.needsUpdate = true;
  }

  /** Recolour the fog and, when given, move its near/far range (season haze). */
  setFogColor(hex, near = null, far = null) {
    const fog = this.scene.fog;
    if (!fog) return;
    if (this._fogHex !== hex) {
      this._fogHex = hex;
      fog.color.set(hex);
    }
    if (near != null && fog.near !== near) fog.near = near;
    if (far != null && fog.far !== far) fog.far = far;
  }

  resize() {
    const container = this.renderer.domElement.parentElement;
    if (!container) return;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render() {
    // Keep the 700 m sky dome centred on the camera. Without this the dome is
    // fixed at the world origin, and at the far edge of a 680 m world its far
    // side falls outside the 900 m camera and clips into a black hole.
    this.sky.position.set(this.camera.position.x, 0, this.camera.position.z);
    this.renderer.render(this.scene, this.camera);
  }

  get domElement() {
    return this.renderer.domElement;
  }

  get size() {
    const v = new THREE.Vector2();
    this.renderer.getSize(v);
    return v;
  }

  dispose() {
    window.removeEventListener('resize', this.resize);
    this.renderer.dispose();
  }
}
