/** Small helpers for building flat-shaded, low-poly characters out of parts. */
import * as THREE from 'three';

const materials = new Map();

/** Cached flat-shaded Lambert material per colour. */
export function mat(hex, opts = {}) {
  const key = `${hex}|${JSON.stringify(opts)}`;
  if (!materials.has(key)) {
    materials.set(
      key,
      new THREE.MeshLambertMaterial({ color: hex, flatShading: true, ...opts })
    );
  }
  return materials.get(key);
}

/** Create a shadow-casting mesh with optional transform. */
export function part(geometry, material, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, shadow = true } = {}) {
  const m = new THREE.Mesh(geometry, typeof material === 'string' ? mat(material) : material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.scale.set(sx, sy, sz);
  m.castShadow = shadow;
  return m;
}

/** A pivot group placed inside a parent, so limbs rotate from a joint. */
export function joint(parent, { x = 0, y = 0, z = 0 } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function box(w, h, d) {
  return new THREE.BoxGeometry(w, h, d);
}

export function cyl(rTop, rBottom, h, seg = 6) {
  return new THREE.CylinderGeometry(rTop, rBottom, h, seg);
}

export function ball(r, detail = 0) {
  return new THREE.IcosahedronGeometry(r, detail);
}
