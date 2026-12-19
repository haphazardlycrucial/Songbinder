/**
 * SeasonShaders — shared shader hooks for seasonal foliage and snow cover.
 *
 * Trees, bushes, ferns and grass are merged into the same handful of chunk
 * meshes they always were. Each vertex carries three small attributes:
 *   aPalette  which palette slot it uses (0 = static bark/dead wood)
 *   aTint     0 = keep baked colour, 1 = multiply by the seasonal palette colour
 *   aDormant  how far it shrinks toward aPivot at full winter (leaves, ferns)
 *   aPivot    the world point it shrinks toward (crown centre or base)
 *
 * One palette uniform holds the blended colours of all seasons, so changing a
 * season is a few uniform writes, not a geometry rebuild. The same shrink is
 * used by a custom depth material so winter shadows match the bare trees.
 */
import * as THREE from 'three';
import { FOLIAGE_SLOTS } from '../systems/SeasonData.js';

const PALETTE_SIZE = FOLIAGE_SLOTS.length + 1; // slot 0 = white
const PINE_INDEX = FOLIAGE_SLOTS.indexOf('pine') + 1;

export function createFoliageUniforms() {
  return {
    palette: { value: new Float32Array(PALETTE_SIZE * 3).fill(1) },
    dormant: { value: 0 },
    snow: { value: 0 },
  };
}

function paletteFnSource() {
  const lines = ['vec3 seasonalPaletteColor() {', '  float p = floor(vPalette + 0.5);'];
  for (let i = 0; i < PALETTE_SIZE; i++) {
    const op = i === 0 ? 'if' : 'else if';
    lines.push(`  ${op} (p < ${(i + 0.5).toFixed(1)}) return uPalette[${i}];`);
  }
  lines.push(`  return uPalette[${PALETTE_SIZE - 1}];`, '}');
  return lines.join('\n');
}

function injectSurfaceVertex(shader, shared) {
  shader.uniforms.uDormant = shared.dormant;
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
attribute float aPalette;
attribute float aTint;
attribute float aDormant;
attribute vec3 aPivot;
uniform float uDormant;
varying float vPalette;
varying float vTint;
varying float vUp;
`
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
float shrink = clamp(uDormant * aDormant, 0.0, 1.0);
transformed = mix(transformed, aPivot + (transformed - aPivot) * 0.05, shrink);
vPalette = aPalette;
vTint = aTint;
vUp = normalize(objectNormal).y;
`
    );
}

function injectSurfaceFragment(shader, shared) {
  shader.uniforms.uPalette = shared.palette;
  shader.uniforms.uSnow = shared.snow;
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
uniform vec3 uPalette[${PALETTE_SIZE}];
uniform float uSnow;
varying float vPalette;
varying float vTint;
varying float vUp;
${paletteFnSource()}
`
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
if (vTint > 0.001) {
  diffuseColor.rgb *= mix(vec3(1.0), seasonalPaletteColor(), vTint);
  float isPine = 1.0 - step(0.5, abs(vPalette - ${PINE_INDEX.toFixed(1)}));
  float snowCap = clamp(uSnow * isPine * smoothstep(0.12, 0.75, vUp) * 0.9, 0.0, 0.9);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.82, 0.90), snowCap);
}
`
    );
}

/** Colour material for tree and ground-cover meshes. */
export function createSeasonalFoliageMaterial(shared, { side = THREE.FrontSide } = {}) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side });
  material.onBeforeCompile = (shader) => {
    injectSurfaceVertex(shader, shared);
    injectSurfaceFragment(shader, shared);
  };
  const sideKey = side === THREE.DoubleSide ? 'double' : 'front';
  material.customProgramCacheKey = () => `seasonal-foliage-v1-${sideKey}`;
  return material;
}

/** Matching shadow depth material: shrinks the same vertices as the surface. */
export function createSeasonalFoliageDepthMaterial(shared) {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDormant = shared.dormant;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aDormant;
attribute vec3 aPivot;
uniform float uDormant;
`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float shrink = clamp(uDormant * aDormant, 0.0, 1.0);
transformed = mix(transformed, aPivot + (transformed - aPivot) * 0.05, shrink);
`
      );
  };
  material.customProgramCacheKey = () => 'seasonal-foliage-depth-v1';
  return material;
}
