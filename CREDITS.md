# Credits and licences

All shipped art in Twisted Tempo is CC0 1.0 (public domain) except the two items below.
They are CC-BY 4.0: the credit lines must stay with the art, in `assets/CC0_SOURCES.md` inside the
Twisted Tempo project, and in any build, page or store listing that shows the art.
`pipeline/README.md` and the project file carry the same lines.

## Required attribution (CC-BY 4.0)

In `wren.glb` today:

> "12 Real-time woman Hairstyles collection 02" (https://sketchfab.com/3d-models/12-real-time-woman-hairstyles-collection-02-cdcc0d801e01485fa918738199f3ebd4) by Vincent Freelance is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).

- Used: the braided hairstyle (back row, third from the left) of the 12-figure collection
  file — Wren's hair (`wren.hair_cards`, material `wren_hair_cards`).
- Source: Sketchfab, downloaded with a free account. Raw file:
  `tools/downloads/sketchfab_hairstyles09/12_real-time_woman_hairstyles_collection_02.glb`
  (gitignored, not committed).
- Changes: one hairstyle copied, recolored copper auburn and fitted to Wren's head.

Not in `wren.glb` today (Wren wears the procedural rogue outfit). Keep this credit line when
`CHARACTERS["wren"]["outfit"]` is set back to `"armor"`:

> "Free - Female Armor - GameReady" (https://skfb.ly/oBRtW) by Kaan Tezcan is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).

- Used with outfit `"armor"`: Wren's plate armour — breastplate with pauldrons, back plate with hip skirt, bracers
  and greaves (`wren.armor_breastplate`, `wren.armor_backskirt`, `wren.armor_limbs`; materials
  `wren_armor_chest`, `wren_armor_back`, `wren_armor_limbs`).
- Source: Sketchfab, downloaded with a free account:
  `tools/downloads/sketchfab_hairstyles09/free_-_female_armor_-_gameready (1).glb`
  (gitignored; the bigger `free_-_female_armor_-_gameready.glb` is the same model with larger
  texture maps).
- Changes: meshes scaled and refitted to Wren's body and rig (an A-pose figure), skinned to
  her skeleton with the body's weights, texture maps limited to 1024 px.

## Downloaded from Sketchfab, not used in `wren.glb` yet

Move the credit line under "Required attribution" above when one of these ships.

| Title | Author | Licence | What it is |
| --- | --- | --- | --- |
| "12 Real-time woman Hairstyles collection 09" (https://skfb.ly/oVoUW) | Vincent Freelance | CC-BY 4.0 | 12 hair-card styles, spare |
| "FREE 21 Realtime man Hairstyles collection" (https://sketchfab.com/3d-models/free-21-realtime-man-hairstyles-collection-6a876007572c464da5184eb99af0c5f7) | Vincent Page | CC-BY 4.0 | title says "man", but the file holds women's hair-card styles (long, wavy and updo hair on female figures); spare |
| "Female Body 3D Kit for Modeling (Blender 3D)" (https://sketchfab.com/3d-models/female-body-3d-kit-for-modeling-blender-3d-23c5ef361c7c448aae9fd1854da28bd3) | ronildo.facanha | CC-BY 4.0 | untextured body kit, spare |
| "Stylized Women Full Body" (https://skfb.ly/pNwUr) | lawlietrecluze | CC-BY 4.0 | stylized T-pose woman (zip with 2 GLBs and textures), spare |
| "female Greek_armor" (https://skfb.ly/oRrV6) | stratovarius1980 | CC-BY 4.0 | black and gold cuirass and hip guard (49.8k tris, 2 maps); candidate for clothes |

Credit lines in the form Sketchfab gives them:

> "Stylized Women Full Body" (https://skfb.ly/pNwUr) by lawlietrecluze is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).

> "female Greek_armor" (https://skfb.ly/oRrV6) by stratovarius1980 is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).

> "12 Real-time woman Hairstyles collection 09" (https://skfb.ly/oVoUW) by Vincent Freelance is licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).

**Do not use:** "12 Real-time woman Hairstyles collection 03"
(https://sketchfab.com/3d-models/12-real-time-woman-hairstyles-collection-03-1f36ee6a28de49db939480a307c14ea8)
by Vincent Freelance is CC-BY-NC 4.0 (non-commercial only). Remove that file from
`tools/downloads/sketchfab_hairstyles09/` or keep it out of the game.

## Installed MakeHuman packs (options, not in `wren.glb`)

- `hair02` asset pack (CC-BY 4.0, Elvaerwyn and others) — Wren used "Island Princess" from it
  before; now spare. If used again add: `"Island Princess" hair by Elvaerwyn, from the
  MakeHuman Community hair02 asset pack (https://static.makehumancommunity.org/assets/assetpacks/hair02.html),
  licensed under Creative Commons Attribution (http://creativecommons.org/licenses/by/4.0/).`
- `hair03` (CC-BY 4.0, punkduck, culturalibre, Elvaerwyn, grinsegold) and `jewelry02`
  (CC-BY 4.0) — spare; add a credit line when one is used.
- MakeHuman community assets marked CC-BY 4.0 (`leather corset`, `lace up blouse` by punkduck)
  need their own credit line when used.

## CC0 sources (no credit required, listed for traceability)

MakeHuman system assets and the `hair01`, `suits02`, `eyebrows01` packs (CC0 1.0),
Poly Haven, Grab3D, ambientCG, Kenney, RPicster, Quaternius Universal Animation Library 1
(CC0 1.0; walk, jog and sprint clips retargeted into `wren_motion.json`), and the project's
own procedural meshes, outfits (armor, ranger and rogue sets) and textures. Details: `assets/CC0_SOURCES.md` in Twisted Tempo and
`pipeline/README.md`.
