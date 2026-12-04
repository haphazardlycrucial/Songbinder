/**
 * TrainingGround — the measuring ring around the scarecrow.
 *
 * Bands painted along the ground every `step` metres out to `reach`, a short
 * stake at each compass point, and the distance written above it. The bands
 * follow the terrain rather than sitting on a plane, so they read correctly on
 * the rolling ground and cost a single draw call.
 *
 * Nothing here builds collision: a ruler on the grass is not an obstruction.
 */
import * as THREE from 'three';

const BAND_COLOR = '#e8ead8';
const STAKE_COLOR = '#6b5540';

const COMPASS = 4;

export function buildTrainingGround(data, terrain) {
  const site = data.training;
  const group = new THREE.Group();
  group.name = 'training-ground';

  const radii = [];
  for (let r = site.step; r <= site.reach + 1e-6; r += site.step) radii.push(+r.toFixed(2));

  group.add(buildBands(radii, site, terrain));
  group.add(buildStakes(radii, site, terrain));

  radii.forEach((r, index) => {
    const texture = numberTexture(`${r} m`);
    // Bigger numbers on the wide rings, so they stay legible at arm's length
    // and from the far side of the ring alike.
    const height = 0.78 + r * 0.022;
    // Each ring's four numbers start a little further round than the last, so
    // they never line up into one column down the middle of the view.
    const spin = (index * Math.PI) / 12;
    for (let i = 0; i < COMPASS; i++) {
      const a = (i / COMPASS) * Math.PI * 2 + spin;
      const x = site.x + Math.cos(a) * r;
      const z = site.z + Math.sin(a) * r;
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
      );
      sprite.scale.set(height * 2, height, 1);
      sprite.position.set(x, terrain.heightAt(x, z) + 1.15, z);
      group.add(sprite);
    }
  });

  return group;
}

/** The painted bands, all radii in one geometry. */
function buildBands(radii, site, terrain, segments = 128, width = 0.16) {
  const half = width * 0.5;
  const pos = [];
  const vertex = (x, z) => pos.push(x, terrain.heightAt(x, z) + 0.07, z);
  const at = (a, r) => [site.x + Math.cos(a) * r, site.z + Math.sin(a) * r];

  for (const r of radii) {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const in0 = at(a0, r - half);
      const out0 = at(a0, r + half);
      const in1 = at(a1, r - half);
      const out1 = at(a1, r + half);

      vertex(in0[0], in0[1]);
      vertex(out0[0], out0[1]);
      vertex(out1[0], out1[1]);

      vertex(in0[0], in0[1]);
      vertex(out1[0], out1[1]);
      vertex(in1[0], in1[1]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({
      color: BAND_COLOR,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  mesh.name = 'range-bands';
  return mesh;
}

/** A stake under every number, so the labels are fixed to the ground. */
function buildStakes(radii, site, terrain) {
  const count = radii.length * COMPASS;
  const mesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.03, 0.04, 1, 5),
    new THREE.MeshLambertMaterial({ color: STAKE_COLOR, flatShading: true }),
    count
  );
  mesh.name = 'range-stakes';

  const matrix = new THREE.Matrix4();
  let i = 0;
  radii.forEach((r, index) => {
    const spin = (index * Math.PI) / 12;
    for (let k = 0; k < COMPASS; k++) {
      const a = (k / COMPASS) * Math.PI * 2 + spin;
      const x = site.x + Math.cos(a) * r;
      const z = site.z + Math.sin(a) * r;
      matrix.makeTranslation(x, terrain.heightAt(x, z) + 0.5, z);
      mesh.setMatrixAt(i++, matrix);
    }
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = true;
  return mesh;
}

/** One canvas per distance; the four sprites of a ring share it. */
function numberTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.font = '600 68px ui-sans-serif, system-ui, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(24, 28, 20, 0.55)';
  ctx.strokeText(text, 128, 68);
  ctx.fillStyle = '#f3efdd';
  ctx.fillText(text, 128, 68);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}
