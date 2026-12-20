# Authoring models with Sculta

Each `*.sculta` file here is a source for `bun run models` (`scripts/models.mjs`). Sculta
checks every part as a watertight solid, and the script bakes the scene into flat-shaded,
vertex-coloured triangles in `src/models/<name>.js`. `src/render/ModelKit.js` turns that
into three.js meshes or a rig at runtime. No model files ship with the game.

```bash
bun run models                 # rebuild every model
bun run models -- lute         # rebuild one model
bun run models -- --preview    # also write studio renders to .logs/model-previews/
```

Sculta's full reference is in `node_modules/sculta-3d/docs/reference/language-and-formats.md`.

## Coordinates and look

- Units are metres, Z is up. After export: Sculta X → game X, Sculta Z → game Y (up),
  Sculta −Y → game Z.
- Author characters and enemies facing Sculta −Y. That is the front view in Sculta's
  studio render, and it becomes the +Z forward the game's figures face.
- `mat("name", color=(r, g, b))` takes display sRGB values from 0 to 1; the bake converts
  them to linear and adds ±7% brightness jitter per face, like `GeoUtils.paint`.
- Keep it low-poly: segment counts 5–12, `flat()` where the look needs hard facets, and a
  triangle budget around 300–1200 for a prop and 800–3000 for a character. The bake
  prints the triangle count and file size for each model.

## Static models (props, buildings)

Parts with no `group(...)` bake into one mesh. Use them as scenery:

```js
const mesh = modelMesh(plinthModel);                       // own mesh, casts shadow
const geo = modelGeometry(plinthModel).clone();            // merges into a scenery bucket
```

## Joints (characters, enemies, doors, flags, wheels)

`group("path/to/joint", pivot=(x, y, z))` puts a part under a chain of joints. Every path
segment becomes a joint whose origin is the pivot — a world point in Sculta coordinates,
such as a shoulder, hip, neck, hinge or door post. Model the part in its rest pose; the
pivot only moves the origin.

```sculta
arm_l = cyl(0.065, 0.34, segs=6, at=(0.32, 0, 1.28)) | group("hips/torso/arm_l", pivot=(0.28, 0, 1.44))
forearm_l = cyl(0.055, 0.32, segs=6, at=(0.32, 0, 0.96)) | group("hips/torso/arm_l/forearm_l", pivot=(0.32, 0, 1.12))
```

```js
const rig = modelRig(model);          // { root, joints, meshes }
rig.joints.arm_l.rotation.x = -1.1;   // swing the whole arm; forearm_l follows
scene.add(rig.root);
```

- Parents come before children. Leaf joint names must be unique inside one model.
- Each joint's lit parts share one mesh, so a joint is one draw call (two if it also has
  glow parts). The root piece (parts with no group) is one more.
- `pivot="base"` or `pivot="center"` also work if the joint is the bounding box of its parts.
- A typical figure: `hips` → `torso` → `head`, `torso/arm_l` → `forearm_l` (and `_r`),
  `hips/leg_l` → `shin_l` (and `_r`). Animate by setting rotations on `rig.joints` in a
  `setAnim(dt, state)` function, the way `PlayerModel.js` and `EnemyModels.js` do.

## Glow parts (eyes, windows, runes, embers)

```sculta
eyes = _eye | add(...) | mat("eye", color=(1, 0.6, 0.2), emissive=(1, 0.45, 0.1), emissive_strength=1.5) | group("hips/torso/head")
```

A material with `emissive=` bakes its faces with the emissive colour into an unlit mesh
(`glowMaterial()`), which ignores lighting and casts no shadow. `emissive_strength` up to
about 2 brightens it; values are clamped to 1.0 per channel.

## Sculta-Pipe essentials

| Primitive | Signature |
| --- | --- |
| Box | `box(sx, sy, sz, at=(x, y, z))` — X, Y, Z (Z is height) |
| Cylinder | `cyl(r, h, segs=6, axis=z, at=)` — radius first, then height; `axis=x` or `y` turns it |
| Frustum / cone | `cone(r0, r1, h, segs=6)` |
| Sphere | `sphere(r, segs=8, rings=5)` |
| Icosphere | `icosphere(r, subdiv=0)` |
| Torus | `torus(R, r, segs=12, rings=4)` — ring around Z |
| Lathe | `revolve([(r, z), ...], segs=8)` — profile around Z; repeat the first point for a hollow ring |
| Tube | `tube([(x, y, z), ...], r=0.05)` |
| Flat polygon | `extrude2d([(x, y), ...], z0, z1, holes=)` |
| Loft | `loft([(z, [(x, y), ...]), ...])` |

| Operator | What it does |
| --- | --- |
| `add(b, at=)`, `cut(b, at=)`, `intersect(b)` | Booleans; `at=[(x,y,z), ...]` batches copies |
| `bevel(vertical \| horizontal \| top_rim \| bottom_rim \| all, w, segs=1)` | Rounds or chamfers edges |
| `shell(t, open_top=true)` | Hollows a solid into a shell |
| `move(x, y, z)`, `rot(rx, ry, rz)`, `scale(sx, sy, sz)` | Degrees and metres; `rot` spins about the world origin, so build at the origin, rotate, then move |
| `mirror(x \| y \| z)` | Mirrors across that axis |
| `array(n, step)`, `radial(n, r=, axis=z)` | Repeat a part in a row or a ring |
| `mat(name, color=(r, g, b), emissive=, emissive_strength=)` | Colour / glow for a part |
| `group("path", pivot=(x, y, z))` | Put a part under a joint (see above) |
| `flat()`, `smooth(angle)` | Facet or smooth the normals (the bake is always flat-shaded) |

- Helpers named with a leading `_` (for example `_tmp = ...`) stay out of the scene export.
- Comments start with `#`. There are `sin`, `cos`, `floor`, `min`, `max`, `clamp`, `rand(i, seed)`
  and list comprehensions such as `at=[(x, z) for i in range(6)]`.
- Strict mode rejects open or self-intersecting solids and exits non-zero, so a failed
  `bun run models` names the part that is not watertight.
