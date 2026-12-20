# Asset pipeline

Every generated asset for the Godot game comes out of this folder. The tools it calls live
in `tools/` (gitignored, installed in Phase 0). Source art (textures and the sky) is CC0
from Poly Haven; no accounts and no API keys are used anywhere. Characters (rigged, dressed,
textured) are generated with **MPFB2** (MakeHuman Plugin For Blender) and the CC0 MakeHuman
system asset pack, both installed inside the portable Blender in `tools/blender/`.

The game itself is the **Twisted Tempo** Godot 4.8 project at
`C:/Users/hapha/Documents/twisted-temp`. Set the environment variable
`TWISTED_TEMPO_HOME` to build into a different copy of the project. This repo keeps the
pipeline, the Sculta sources (`art/models/`) and the wrappers; the pipeline writes into the
project and runs the Godot import there.

```
bun run assets                        # rebuild all assets into Twisted Tempo + run the Godot import
bun run assets -- --skip-props --skip-characters   # terrain + Sculta only (fast)
bun run assets -- --skip-characters   # everything except the MPFB2 characters
bun run assets -- --no-import         # rebuild files, skip the Godot import step
bun run tools:check                   # confirm the tools in tools/ still work
tools/venv/Scripts/python.exe pipeline/fetch_cc0.py   # re-download the CC0 sky + textures
```

## Layout

```
pipeline/
  build_assets.py          one entry point; runs the generators and prints stats
  fetch_cc0.py             downloads the CC0 sky + textures from Poly Haven
  glb.py                   small GLB 2.0 writer (one primitive per material slot) + reader
  colors.py                sRGB hex -> linear RGBA, per-face jitter
  generators/
    terrain.py             plain Python + numpy -> terrain.glb + terrain.json
    sculta_export.mjs      Bun/Node + sculta-3d -> shrine_plinth.glb, lute.glb
    blender_props.py       headless Blender -> 16 buildings, props and trees
    character_assets.py    PIL recolors written into the MPFB user data (tan skin with freckles
                           and eyeliner, copper updo hair recolors and braid, bold auburn brows, green
                           eyes) and the procedural outfit textures (pipeline/_gen/characters)
    blender_characters.py  headless Blender + MPFB2 -> wren.glb: rigged, dressed, textured character
```

## Output

Generated models go to `assets/models/` inside the Twisted Tempo project:

| File | Source | Notes |
| --- | --- | --- |
| `terrain.glb` | `terrain.py` | vale island + widened plains island heightfield (plains centre 48, 0; field about 50 m across), 148×100 cells of 0.7 m (X −18..85.6, Z −35..35); slots `grass`, `dirt`, `sand`, `rock`, `seabed` |
| `terrain.json` | `terrain.py` | rectangular height grid (minX, minZ, sizeX, sizeZ, cellsX, cellsZ, heights) for `ValeTerrain.height_at(x, z)` in GDScript |
| `shrine_plinth.glb` | `art/models/shrine_plinth.sculta` | stepped stone dais with bronze trim (824 tris, slot `stone`), origin at the buried foot |
| `lute.glb` | `art/models/lute.sculta` | Wren's lute with sound hole, rosette, frets, pegs and strings (780 tris, slot `wood`) |
| `wren.glb` | `character_assets.py` + `blender_characters.py` | Wren, the bard: MPFB2 character, 66-bone `game_engine_with_breast` rig extended by `_extend_rig` (`breast_l/r`, `spine_04`, `scapula_l/r`, `upperarm_twist_l/r`, `lowerarm_twist_l/r`, `eye_l/r`, `eyelid_l/r`), 68 skinned meshes, 35.6k polys (12.7 MB), 1.75 m, embedded textures (up to 1024 px, plus 512 px normal maps for the cloth and leather), copper braided hair cards (one style from "12 Real-time woman Hairstyles collection 02" by Vincent Freelance, CC-BY 4.0, fitted and recolored, `wren_hair_cards`), green eyes with upper eyelid caps (`wren.eyelid_l/r`, material `wren_eyelid`, `eyelid.png`) for blinking, bold auburn brows, tanned freckled skin with dark eyeliner, gold hoop earrings with gem drops; **slim layered rogue outfit** (outfit "rogue", `_build_outfit_rogue`, matte earth palette, thin and worn): thin fitted dark cloth wrap top with a narrow V neckline, four rows of front lacing and brass eyelets, narrow bone linen neck trim, thin cropped open leather jacket with a ragged tail hem, two tears and frayed sleeve ends (bare midriff), dark cloth sleeves with leather straps, leather bracers, thin olive twill leggings with rips at the left knee and right thigh, leather thigh straps and a thigh knife, slim tall boots built from the body legs (lofted shoe foot, foot-shaped superellipse sole loft with a small heel, folded cuff, straps, studs), low belt with brass buckle, studs, slanted second belt, pouch, green potion flask, sheathed hip dagger, three-piece layered leather shoulder guard with steel rims, thin dusk wool hood-mantle (`leather_rogue.png`, `twill_olive.png`, `cloth_wrap.png`, `wool_dusk.png`, `linen_bone.png`, `belt_brown.png` painted by `character_assets.py` with worn patches, stitches, scrapes, stains, creases, pills and fray at the same sizes, with 512 px tangent-space normal maps `*_n.png` from painted height fields for the leather grain, creases and seams and the twill, linen, wool and wrap weaves at 1.2-1.3 strength; steel and brass are metallic materials, cloth is matte). Outfit "armor" builds "Free - Female Armor - GameReady" by Kaan Tezcan (CC-BY 4.0: breastplate with pauldrons, back plate with hip skirt, bracers, greaves over the viking boots); outfit "ranger" builds the old vest, camisole, wrap skirt, steel pauldron and pendant set |
| `wren_motion.json` | `blender_characters.py` `_bake_motion` | 59-bone rotation deltas per frame at 30 fps + pelvis offset for Wren's walk, jog and sprint, retargeted from the CC0 Quaternius Universal Animation Library 1 (`Walk_Loop`, `Jog_Fwd_Loop`, `Sprint_Loop`); `jog_light` / `sprint_light` are softened variants (upright chest and long torso, head level, pelvis and chest slerped toward their cycle mean with more fore-aft pelvis pitch and less side sway, thighs swung less with a livelier knee kick, smaller arm pump, softer bounce, relaxed hands, calmer and slightly lowered shoulders, 0.62-0.64x stride) played by default, the raw `jog` / `sprint` stay for later use; `_tuck_limbs` rotates both arm chains and both leg chains inward around the shoulder and the hip (jog_light `arms_in` 0.46 rad, `legs_in` 0.060 rad; sprint_light 0.36 / 0.055; walk `WALK_TUCK` 0.05 / 0.050) so the arms stay close to her sides and the legs keep a narrow track; travel per cycle from the kit's root-motion file (jog_light 3.08 m, sprint_light 3.50 m) |
| `cottage.glb` | `blender_props.py` | timber-framed stone + plaster cottage, thatched roof, chimney, glowing windows, shutters |
| `dock.glb` | `blender_props.py` | wooden pier with posts down to the lake bed and a rope coil; origin at the land end |
| `bridge.glb` | `blender_props.py` | short plank bridge, 9.6 m span and 1.8 m wide, railings on both sides, posts down to the channel bed; origin at the west end of the deck top, deck runs +X |
| `well.glb` | `blender_props.py` | stone well with winding bar, bucket and small thatched roof |
| `shrine_crystal.glb` | `blender_props.py` | floating teal crystal with two shards (slot `glow`) |
| `bench.glb` | `blender_props.py` | backed wooden bench |
| `crate.glb`, `barrel.glb` | `blender_props.py` | small wooden props |
| `fence.glb` | `blender_props.py` | 2.4 m fence section along X |
| `signpost.glb` | `blender_props.py` | post with two arrow boards |
| `rock.glb`, `bush.glb`, `grass_tuft.glb` | `blender_props.py` | boulders, flowering shrubs, 9-blade grass tufts |
| `pine.glb` | `blender_props.py` | trunk (`bark`) and four canopy tiers (`foliage`) |
| `stone.glb` | `blender_props.py` | standing stone with an embedded teal rune |
| `lantern_post.glb`, `campfire.glb` | `blender_props.py` | post + lantern, stone ring + logs + embers |

CC0 source art lives in the project under `assets/sky/` (one 2K HDRI) and `assets/textures/`
(ten 1K diffuse maps: `grass`, `dirt`, `sand`, `rock`, `stone`, `thatch`, `plaster`,
`planks`, `timber`, `bark`). `assets/CC0_SOURCES.md` lists every file with its source,
licence and download URL; `fetch_cc0.py` rebuilds that list.

## Characters (MPFB2)

`blender_characters.py` builds every character in its `CHARACTERS` roster. Wren is the
first entry: add another dictionary entry and run the generator again for more.

- **Install (local, no account):** the MPFB2 2.0.18 extension sits in the portable
  Blender at `tools/blender/portable/extensions/user_default/mpfb`, and the CC0
  `makehuman_system_assets` pack (skins, eyes, eyebrows, eyelashes, hair, teeth, tongue,
  clothes, proxymeshes) at `tools/blender/portable/extensions/.user/user_default/mpfb/data`.
  Both archives stay in `tools/downloads/` (`mpfb-2.0.18.zip`,
  `makehuman_system_assets_cc0.zip`). The `portable` folder beside `blender.exe` keeps
  the extension out of the Windows user profile.
  **Community packs** (MakeHuman asset packs, unpacked into the same user data folder, archives
  in `tools/downloads/`): `hair02_ccby.zip` (21 high-detail Elvaerwyn hairstyles, CC-BY 4.0 —
  spare now), `hair03_ccby.zip` (14 more, CC-BY), `hair01_cc0.zip`
  (25, CC0), `suits02_cc0.zip` (CC0 fantasy/sci-fi clothes — Wren's boots are
  `rehmanpolanski_viking_boots`; also viking tunic/pants, monk robe), `eyebrows01_cc0.zip`
  (14 Mindfront brows, CC0) and `jewelry02_cc-by.zip` (bracelets, circlet, earrings, CC-BY).
  Any hair asset in `data/hair/` can be swapped into `CHARACTERS["wren"]["parts"]`; recolor
  copies are made by `_recolor_hair()` in `character_assets.py`. Wren's hair itself is no
  longer a MakeHuman asset: `_build_hair_cards()` reads the braided style from the Sketchfab
  download `tools/downloads/sketchfab_hairstyles09/12_real-time_woman_hairstyles_collection_02.glb`
  (CC-BY 4.0, gitignored; 12 figures in two rows, the style is the back-row third figure boxed
  by `HAIR_BOX`), scales it to her head landmarks (half width, depth centre, crown), gives it
  the flat copper material `wren_hair_cards` and skins it (head bone, blending to spine_03 at
  the braid ends). That download is required for the character step.
- **Run:** the character step runs Blender **without** `--factory-startup`: MPFB is an
  extension (`bl_ext.user_default.mpfb`) and needs the portable user preferences. Run it
  alone with
  `tools/blender/blender.exe --background --python-exit-code 1 --python pipeline/generators/blender_characters.py -- --out <project>/assets/models [--only wren]`.
- **What it does:** `character_assets.py` first writes derivative asset folders into the
  portable MPFB user data: `skins/wren_suntan` (a warm tan skin with soft freckles, dark
  eyeliner and rose lips painted onto the CC0 skin atlas), `hair/elvs_island_princess_copper`
  and `hair/elvs_island_princess_silver` (the community updo hair recolored copper auburn
  and silver-white; the alpha mask and normal map are kept), `hair/braid01_copper`,
  `eyebrows/eyebrow006_auburn` (strokes thickened with a max filter, then tinted auburn),
  `eyebrows/wren_brows_auburn` (Mindfront hair-card brows, spare) and `eyes/low-poly-green`
  (the pack's green iris material). It also paints the 512–1024 px outfit maps into
  `pipeline/_gen/characters/` (gitignored): `skirt_wine` embroidered wool, `leather_dark`,
  `cloth_grey` embroidered linen, `belt_brown` with stitching, `steel_engraved`,
  `leather_rogue`, `twill_olive`, `linen_bone`, `wool_dusk` and `cloth_wrap`, plus the
  128 x 64 px skin-tone `eyelid.png` for the eyelid caps.
  Then `blender_characters.py` creates the basemesh from the phenotype macro targets (with
  detailed joint helpers so the rig fits), layers the face and figure detail targets (soft
  but defined jaw and chin, full cheeks, large eyes, small nose, fuller lips; lean and
  athletic figure with a fuller bust, more cleavage, toned waist and limbs, long legs, narrow shoulders, a full lower rear),
  adds the built-in `game_engine_with_breast` rig and extends it (`_extend_rig`: `spine_04`,
  `scapula_l/r`, arm twist bones, `eye_l/r`, upper eyelids `eyelid_l/r`; 66 bones; `_build_eyelids`
  adds two skin-weighted spherical eyelid caps, material `wren_eyelid` with `eyelid.png`;
  body weights moved out of the body
  groups so garments that copy body weights follow them), sets the `wren_suntan` skin with the `GAMEENGINE`
  material, equips the parts (green eyes, bold brows, lashes, the boots),
  bakes the shape-key mix, applies the MASK modifiers, lifts the boots so the soles sit on
  z = 0 and removes the hidden body faces below the boot tops, builds the outfit
  (`_build_outfit_rogue` by default, `_build_armor` or `_build_outfit` by roster `outfit`),
  fits the hair cards (`_build_hair_cards`), exports one GLB per character and, for Wren,
  runs `_bake_motion`. No animation is stored in the GLB; Twisted Tempo plays the clips
  from `wren_motion.json` and its hand-coded poses in `scripts/world/Bard.gd`.
- **Rogue outfit (`_build_outfit_rogue`, `spec["outfit"] == "rogue"`):** slim, layered,
  matte, earth palette, thin and worn. Body-face copies: leggings (offset 0.006) from inside the boot tops
  to just under the belt (two rips, `legging_keep`, at the left knee and right thigh); dark cloth sleeves (shoulder to just past the elbow) with two
  leather straps; leather bracers with top and bottom straps; boot shafts (ankle to boot
  top). Built shapes: a shaped shoe foot lofted from toe to heel over a foot-shaped
  superellipse sole (`sole_loft`, `wren.boot_sole_<side>`) and a small heel loft
  (`wren.boot_heel_<side>`), so the sole follows the foot outline; folded boot cuffs (`limb_shell` per leg), brass studs; a thin fitted wrap top with
  a narrow V neckline (dip 0.200 m), four rows of front lacing cords and brass eyelets on its surface and a diagonal chest sash over her
  right shoulder; a narrow bone linen neck trim; a thin cropped open leather jacket (`shell()` with
  `skip_fn` for the front opening and two diagonal tears, a lapel top edge, a ragged tail hem and long coat tails weighted to
  pelvis and thighs, frayed sleeve ends); a low belt over the jacket tail, brass buckle, studs, a slanted
  second belt, a pouch, a green potion flask and a sheathed hip dagger; a thigh knife and
  thigh straps; a three-piece layered leather shoulder guard with steel rims and studs on
  the left shoulder (fitted to the shoulder surface); a thin dusk wool hood-mantle with a rolled rim and brass clasp. The viking
  boots are skipped for the rogue outfit (the roster's boot part is not equipped), and the
  hidden body faces below the boot tops are removed last, after every body-face copy.
  Painted maps added to `character_assets.py`: `leather_rogue`, `twill_olive`,
  `linen_bone`, `wool_dusk`, `cloth_wrap`.
- **Motion (`_bake_motion`):** imports the CC0 Quaternius Universal Animation Library 1
  (`tools/downloads/quaternius_ual/UAL1_Standard.glb` and `UAL1_Standard_RM.glb`), reads
  `Walk_Loop`, `Jog_Fwd_Loop` and `Sprint_Loop` at 30 fps in model space, aligns the T-pose
  rest to Wren's A-pose (`rotation_difference` of the rest bone directions) and stores one
  rotation delta per target bone per frame plus the scaled pelvis offset. Derived bones:
  `spine_04` takes the `spine_03` rotation with `spine_03` at 55% of the bend, `scapula`
  follows 30% of the upper arm, twist bones take half the elbow/wrist twist. Then
  `_light_variant` bakes `jog_light` and `sprint_light`: the chest is brought back toward
  upright by counter-rotating along the pelvis and spine chain (pelvis 45%, spine_01
  60%, spine_02 75%, spine_03 88%, spine_04 100% of the lean removed, so hips un-hinge
  and the torso stays long), while neck_01 and head keep 78% / 90% of their raw world
  motion so the face looks ahead instead of tipping up; the pelvis and chest are slerped
  toward their cycle-mean orientation (body 0.40-0.42, twist 0.42-0.44: less whole-body
  yaw, roll and torso twist) and the pelvis keeps 1.15x of its fore-aft pitch around the
  mean (more forward-back, less left-right); each thigh swings less around its cycle
  mean (thigh slerp factor 0.72-0.76) and the knee bend around its cycle-mean angle is
  scaled 1.14-1.18x (`_scale_quat`, a light flutter kick); arm swing is slerped 56-60%
  toward its cycle-mean relative-to-chest rotation, fingers relax 50-55%, pelvis bounce
  is kept at 0.30-0.34, side sway at 0.35x and the cycle distance is 0.62-0.64x of the
  raw clip (jog_light 3.08 m, sprint_light 3.50 m: quicker, shorter steps). Shoulders:
  the clavicles keep only 34-36% of the raw clip's motion and are dropped 0.055-0.065
  rad, and each scapula follows the softened upper arm at 12% instead of 30%. `_tuck_limbs`
  then rotates each arm chain (upperarm, lowerarm, hand, fingers) and each leg chain
  (thigh, calf, foot, ball) inward around the shoulder or hip by a rotation about the model's
  back axis (`LIGHT_CLIPS`: jog_light `arms_in` 0.46 rad, `legs_in` 0.060 rad; sprint_light
  0.36 / 0.055), and `WALK_TUCK` (`arms_in` 0.05, `legs_in` 0.050) is applied to the walk clip,
  so the arms stay close to her sides and the legs keep a narrow track. `Bard.gd` plays `GAIT_CLIPS = ["walk", "jog_light", "sprint_light"]`; set it to
  `["walk", "jog", "sprint"]` to play the raw clips.
- **Outfit (`_build_outfit`):** a ranger set built from Wren's own body outline. A `shell()`
  helper wraps the body section at each height (radial reach of the torso slab, smoothed
  around the ring) and maps u = angle, v = height onto the piece, so textured cloth can be
  painted on: an open cropped leather vest (front opening, gold piping on both edges, hem,
  studs and leather shoulder straps), an embroidered grey camisole with a sweetheart
  neckline, gold edge trim, brooch and thin straps, a bare midriff, a wide belt with
  buckle, gem, gold studs and a hip pouch, a layered wrap skirt (dark under-skirt below an
  embroidered wool wrap with ragged hem, fluted folds, a front-left and a back-right slit; it
  follows the pelvis above the hip joint and the thighs below), leather bracers with gold
  bands (body-face copies), one pauldron on the left shoulder (engraved top plate, two
  overlapping steel lames, gold rims and studs, a boss with a green gem), gold hoop earrings
  with gem drops and a gem pendant on a chain. Thin pieces (trim, straps, studs, rims,
  buckle) are tubes, toruses, icospheres and rounded boxes skinned to the nearest body
  weights. If `_build_outfit` changes, delete `.godot/imported/wren.glb-*` in Twisted Tempo
  and run `--headless --import` if Godot keeps the old model.
- **Armour (`_build_armor`, `spec["outfit"] == "armor"`):** imports
  `tools/downloads/sketchfab_hairstyles09/free_-_female_armor_-_gameready (1).glb` (CC-BY 4.0,
  gitignored; also required for the character step) and places its three meshes on Wren's body
  landmarks: the breastplate with pauldrons (material "Chest") and the back plate with hip
  skirt ("Chest2") are scaled by the breastplate span (waist z 1.045 to collar z 1.454, factor
  1.10) and centred on the chest; the bracers ("Arm3", |x| > 0.50 m in the file) are turned
  onto Wren's forearm bone (elbow to wrist, scale 0.64); the greaves follow the shin bone
  (knee to ankle) and are widened radially by 1.10 so they wrap the viking boots. Every armour
  vertex copies the skin weights of the nearest body vertex, so the plates follow the body's
  bones; the upper arms, thighs and upper back stay bare. The imported Principled materials
  are renamed `wren_armor_chest`, `wren_armor_back`, `wren_armor_limbs` so `Bard.gd` keeps
  their metal, roughness and normal maps. The earrings come from `_build_jewelry(..., with_pendant=False)`;
  the ranger outfit still calls the same jewelry with its pendant.
- **Hair (`_build_hair_cards`):** imports the Sketchfab collection 02 file, keeps the hair
  faces of the back-row third figure (6,980 tris, 5,693 verts; plain triangle cards, no
  texture, UVs all zero), maps them onto Wren's head with scale 1.023, eases the hanging
  braids 3 cm forward below the shoulders so they rest on the chest, and adds the skinned
  mesh `wren.hair_cards`. `Bard.gd` treats any material with "hair" in the name as
  double-sided.
- **Materials:** character GLBs do not use material slots. They carry their own
  Principled materials with embedded textures (skin, hair, eyes, brows, lashes, boots);
  `wren_*` outfit materials are flat colours or one generated texture each, and the
  rogue cloth and leather materials add a generated normal map (`_wren_texture_material`
  takes `normal_image` / `normal_strength` and wires a Normal Map node; the maps come from
  height fields in `character_assets.py` `_save_normal`, 512 px to keep the GLB small; the
  leather, twill, linen, wool and wrap maps are 1024 px with worn detail at the same sizes, and
  the normal strengths are 1.2-1.3). Steel and brass are metallic (0.85-0.90, roughness 0.30-0.34), cloth is matte
  (roughness 0.93-0.97), leather 0.55-0.62. `Bard.gd` fixes
  transparency and culling after import (flat `wren_*` faces cull back, hair and brows use
  alpha scissor / no culling where their textures need it) and keeps colours, metal,
  roughness and normal maps as imported.

## Credits (CC-BY 4.0)

Everything the pipeline writes is CC0 except the CC-BY 4.0 hair. The full list is in
`CREDITS.md` at the repo root and in `assets/CC0_SOURCES.md` inside Twisted Tempo. CC0
sources used for Wren: Quaternius Universal Animation Library 1 (motion clips) and
`suits02` (boots). Required line, keep it with any build that shows the art:

- In `wren.glb` today: "12 Real-time woman Hairstyles collection 02"
  (https://sketchfab.com/3d-models/12-real-time-woman-hairstyles-collection-02-cdcc0d801e01485fa918738199f3ebd4)
  by Vincent Freelance is licensed under Creative Commons Attribution
  (http://creativecommons.org/licenses/by/4.0/). One hairstyle (back row, third from the
  left), recolored copper auburn and fitted to Wren's head. Raw download:
  `tools/downloads/sketchfab_hairstyles09/` (gitignored).
- Not in `wren.glb` today (rogue outfit is the default): "Free - Female Armor - GameReady"
  (https://skfb.ly/oBRtW) by Kaan Tezcan is licensed under Creative Commons Attribution
  (http://creativecommons.org/licenses/by/4.0/). Wren's plate armour when `"outfit"` is
  `"armor"`, refitted and skinned.
- Downloaded, not used yet (credit lines in `CREDITS.md`): collection 09 (Vincent Freelance),
  "FREE 21 Realtime man Hairstyles collection" (Vincent Page; women's hair despite the title), "Female Body 3D Kit for
  Modeling" (ronildo.facanha), "Stylized Women Full Body" (lawlietrecluze), "female
  Greek_armor" (stratovarius1980).
- Do not use: collection 03, CC-BY-NC 4.0 (non-commercial only).

## Material slots

Material slot names are the contract. Generators write them into each GLB; at runtime
`MaterialLibrary.gd` (in the project) calls `PaintedStyle.apply_materials()`, which swaps
every surface for the painted recipe of the same slot name, drawn by
`shaders/painted.gdshader` (matte palette ramp, warm/cool light, optional CC0 detail
texture, moss, wind sway). Unknown slots fall back to the generic `painted` recipe.

| Slot | Painted recipe (`PaintedStyle.gd`) | Used for |
| --- | --- | --- |
| `rock`, `stone`, `plaster`, `timber`, `thatch`, `planks`, `bark`, `wood` | detail texture `assets/textures/<slot>.jpg` over the baked vertex colour, moss tops | buildings, props, trees, dock, bridge |
| `grass`, `dirt`, `sand`, `seabed` | detail texture over the vertex colour | terrain and painted ground |
| `env_tree`, `foliage`, `shrub`, `tuft` | leaf mask + wind sway | tree canopies, bushes, grass cover |
| `flat` | flat vertex colour, matte | untextured faces (iron bands, rope, flowers) |
| `glow` | unlit HDR glow | windows, lantern glass, runes, embers |
| `painted` | generic fallback | new models whose slots are not listed |

Imported animal models remap their pack slot names in `PaintedStyle.SLOT_REMAPS`
(`main`, `main_light`, ... -> `deer_*`; `white`, `black` -> `sheep_*`).
`materials/*.tres` in the project keep the shared `glow`, `water`, `rune` and `ember`
materials (shrine ring, ember particles, water plane).

## Conventions

- **One GLB is one mesh** with one primitive per material slot, flat-shaded, with
  per-face colour baked into vertex colours. Origins sit on the ground (z = 0) unless
  stated. The Sculta assets keep the origin and orientation authored in their `.sculta`
  file.
- **Colours are linear.** Author sRGB hex; `colors.py` converts to linear because glTF
  `COLOR_0` and Godot shaders work in linear space. Textured slots keep the authored
  colour as base and add texture grain on top (`detail`) plus some texture colour
  (`color_mix`); `tex_mean` is the texture's measured mean linear luminance, used to
  normalise the grain.
- **Blender axes:** Z up, front at -Y. glTF export turns that into Godot's Y up, front at
  +Z. Sculta sources use Z up as well and are exported flat-shaded by `sculta_export.mjs`.
- **Terrain slots:** each terrain triangle is classed by height, slope and trail
  distance into `grass`, `dirt`, `sand`, `rock` or `seabed` (see `terrain.py`).
- **Characters** are the exception to "one GLB is one mesh": a character GLB holds the
  body and one mesh per equipped part, skinned to one `Skeleton3D`, with its own embedded
  textures. Boot soles sit at z = 0, height ~1.75 m, front at +Z in Godot.
- **Generated files stay with the project** so Twisted Tempo opens without rebuilding.
  `bun run assets` regenerates them deterministically and then runs
  `godot --headless --import` on the project.
