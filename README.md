# Songbinder: Vale of the First Song

A third-person bard prototype about **song twisting**, **pulling**, and **kiting** — built to
feel like the old low-poly MMOs without copying any of them.

Everything is generated at runtime: terrain, cave, trees, characters, animation and music. There
are no image, model or audio files, no network calls, no APIs, no accounts. The only dependency is
[three.js](https://threejs.org/), bundled into the build.

```
bun install
bun run dev        # http://127.0.0.1:5173
```

`npm install && npm run dev` works too. Requires a WebGL-capable browser.

---

## The loop

You start at the standing stones in a grassy vale. Follow the worn trail north-east into the
hollow hill. Three mobs live inside, far enough apart that they do not body-pull together:

| Mob | Con | Behaviour |
| --- | --- | --- |
| **Mossback Grubber** | grey | Slow, dim, small aggro radius. The one that may or may not follow. |
| **Skitterling** | yellow | Faster than you, sees far, hits quickly. This is what the slow song is for. |
| **Stonehide Brute** | red | As fast as you and much bigger. Hits very hard. This is what pacify is for. |

The intended opening: **pacify the brute** from outside its range, **slow the skitterling** (which
pulls it), then run it out of the cave and kite it while keeping three songs spinning. Nothing keeps
them in: mobs route through the cave mouth when a chase crosses the threshold, and follow you out
into the vale until their leash (95–120 paces from home) runs out.

Pacify only works on a foe that has **not** aggroed you. Once something is hunting you, the
lullaby is wasted — the HUD tells you so. That one rule is what makes pull order matter.

Click any mob to select it: a gold ring marks it and the target window shows its name, con,
distance and what songs are on it. The cursor is never captured, so you can pick a mob out of a
crowd and keep swinging the camera at the same time. Your own name, health and ground speed sit in
the player frame in the top-left corner, along with what you are doing — at ease, singing, or in
combat. Speeds are shown in mph; the simulation itself is metres per second, converted once in
`core/MathUtils.js` (`toMph`). The card of whatever mob you have targeted shows the same figure
while that mob is actually moving, so a slowed skitterling visibly drops from 15 to 9 mph and you
can see whether something is really too fast to kite.

Along the top runs the **compass**: a thin silver strip of ticks with the four cardinals and the
intercardinals between them, turning with the camera. Landmarks appear on it as small gold pins;
**The Sunken Hollow** (the cave mouth) and **Hollowbark Camp** are the two so far. A name and
distance surface when the pin is near the middle, and when it is behind you the pin pins itself to
the edge with a chevron. North is -Z and east is +X, so the cave you walk to is north-east of the
shrine.

## The logging camp

West of the trail, halfway to the cave, a small crew works a clearing: **Hollowbark Camp**. Three
men, ten standing pines, a log yard, a saw bench, a plank stack, three lamp posts, a handcart at the
trail and a bunkhouse at the treeline — all built from the same procedural primitives as the rest of
the vale. The yard itself costs about a dozen draw calls: the structures merge into one mesh, both
stacks are instanced, and the three lanterns share three instanced meshes between them.

- Two **fellers** pick a standing tree, walk to it, and take it down in five axe swings. Only trees
  that exist can be cut — each is a real object with its own collider, and a crew member claims one
  so the two of them never fight over the same trunk.
- A felled tree leaves a **stump** and regrows on its own after about 22 seconds, so the wood is
  renewable without a planting system. Nothing is spawned from nothing.
- Hauled logs stack in the yard **four wide and three high** — twelve logs. If the yard is full, a
  feller takes his log to the saw himself rather than standing at a full pile.
- The **sawyer** carries logs to the mill and feeds the blade. The saw works through its own queue,
  so he can walk away the moment he has fed it, and finished planks go onto a second 4×3 pile.
- When that pile is full he **loads the handcart and walks it out to the trail**, which empties the
  stack and lets the mill run again. That loop is what keeps the crew working: no state parks them,
  and the pauses are a second or two of looking for the next job, not a shift of standing around.

Cost per hand: five drawn meshes (torso, two legs, two arms), with the axe baked into the right
arm's geometry and the carried log and plank bundle hidden unless they are in use. All three share
one vertex-colour material, the arms skip the shadow pass, and past 70 m the walk cycle is stepped
at 8 Hz instead of every frame — the sim keeps working, the pixels stop paying for it.

The crew keeps **hours**: 6 AM to 6 PM. At six they come out of the bunkhouse and pick up their
axes; at six in the evening they put down whatever they are carrying — a log goes back on the yard
pile, planks back on the stack — walk west to the bunkhouse and go inside. From then until dawn they
are hidden and skipped: three comparisons a frame, no draw calls, no animation. The mill still
finishes the log already on the saw, then the camp sleeps too.

Standing in the clearing renames the place in the HUD, and the compass carries the camp as a
landmark so you can find it from the trail.

## The bunkhouse

The crew's home is the one building you can walk into. The door is a real 1.5 m gap in the wall,
the walls and furniture are box colliders, and the roof stays on. Instead of hiding anything, the
camera eases into a room profile as you come up to the door: the focus drops to waist height, the
reach shortens to a couple of metres, the pitch caps before it can reach the roof, and a ceiling
clamp keeps the lens under the eaves. The blend starts a few metres out so it has finished by the
threshold. Walls get an exact segment test as well as the march, because a coarse march can step
over a thin wall; low furniture is transparent to the lens but still solid underfoot; and if you
jam the camera against a wall the bard is hidden rather than filling the screen. Nothing switches
the roof off, so there is no pop, and the house is still three draw calls.

It is three draw calls: the shell (walls, gables, floor and all the furniture), the roof, and one
unlit mesh for the windows, the hearth and a candle. There are no lights in it. That glow mesh is a
single material whose colour follows the night factor, so the cabin warms up at dusk for one uniform
write, and its three window panes, embers and candle keep their own hues because they are painted
into the same vertex-coloured geometry. Inside: three beds along the west wall, a table and stools,
a stone hearth, a chest, a shelf, coats on pegs and a rug. Nothing in there is simulated.

## Day and night

World time runs on one clock. A full day is eight real minutes (`CONFIG.time.dayLength`); the player
frame carries it as **Day 1 · 7:30 AM**, and the sky, fog and lights all read from that same number.
The clock stops while the game is paused.

The look is a table of keyframes in `systems/DayData.js` — deep night, late night, sunrise, morning,
noon, afternoon, sunset, nightfall, and back to deep night. `systems/DayCycle.js` interpolates
between the two rows around the current hour and hands the orchestrator one small `sky` object: the
sky gradient, fog colour, sun colour and intensity, hemisphere colours, and where the sun hangs on
its arc (east at 6 AM, overhead at noon, west at 6 PM). `Lighting` adopts it, `Renderer` recolours
the dome and the fog, and nothing else in the game knows what time it is.

Night is moonlit rather than fog: the night rows sit at about a fifth of the daylight fill, with a
cool blue key that still casts shadows, so the ground, the mobs and the horizon stay readable at 11 PM instead of turning into blue-grey mush. On top of that, Wren carries a lantern.

The lamp hangs from her hip, swings with her walk and flickers like the cave torches. Its light is
off by day and fades in through sunset (`CONFIG.lantern`), so the lamp coming on is part of dusk and
the night has a warm pool around her. **L** lights or douses it; **Shift + L** swaps the lamp type.

It is the only real light the player ever carries, and the game only ever has this one: it is created
at startup and never hidden, only dimmed. Adding or removing a light recompiles every material in
the scene — measured at about half a second in this build — so dusk, a douse and an equipment change
are all uniform updates. Lantern types are rows in `systems/LanternData.js`: a colour, a radius stat
and the stats the lamp grants. Equipping swaps the row on the same mesh and the same light, so
neither equip nor unequip can hitch either. The radius stat scales the point light's distance, and
its intensity by radius², so a bigger pool keeps the same brightness at its edge.

Every other lantern in the world is a fake. The camp's three lamp posts are an instanced post, an
instanced warm glass and an additive glow decal on the ground — three draw calls for all of them
together, and no lights at all. They are dark through the day and fade in at dusk on the same night
curve as the lamp Wren carries. Clicking one changes its instance colour, which is a buffer upload,
never a shader compile; clicking by day sets it for the evening rather than lighting it. `systems/Lanterns.js` owns the carried lamp, the
placed ones and the equipment; `render/LanternField.js` only draws the placed ones.

Phase changes go out on the bus (`time:phase`, `time:day`) — that is where a later pass can hang mob
schedules, lamp lighting, camp shifts or music without touching the clock.

To retune the look, edit `DayData.js` (one row per moment); to retune the clock or the lamp, edit
`CONFIG.time` and `CONFIG.lantern`. No other file needs to change.

## Attributes

Wren starts with **10 in each of six attributes and 10 points to place**. Press **C** — on the title
screen or in the vale — to open the character sheet. Each attribute has a tooltip with its current
effect; the right-hand column shows the derived numbers the simulation actually reads. Points can be
spent or refunded at any time, so there is no separate creation screen and no lore to click through.

| Attribute | What it does |
| --- | --- |
| **Might** | Armor (+1.6 per point) and poise (+0.8 per point above 10). |
| **Vitality** | Max vitality (60 + 4 per point) and regeneration (6 + 0.3 per point per second). |
| **Agility** | Ground speed (+0.5% per point), dodge (+0.5%) and crit (+0.3%). |
| **Intellect** | Song power (+1% per point) and cast speed (-0.6% per point, capped at 0.85×). |
| **Spirit** | Warding (2 per point) and focus: 0.6 per point above 10, plus 0.2 per Intellect above 10. |
| **Presence** | Song radius (+1% per point) and pacify strength (+2% per point). |

Focus does two jobs: it lowers the **fizzle** chance (5% at zero focus, down to 1%) rolled at the
start of every cast, and it reduces the **pushback** a non-breaking hit costs. A fizzle wastes 0.4 s
and no resource. A hit below the break threshold pushes the cast back by 0.35 s, reduced by focus and
capped at half the cast. After a break the song is immune for 1 s; after a finished cast it is briefly
unbreakable while a hit can still push it.

Enemy poise is the damage an interrupt must beat: grubber 6, skitterling 3, brute 12. There is no
player interrupt yet, so those values are the seam for the first melee or shout.

## The twist

Singing takes **2.8s**. A song then plays for **14s**, and keeps working while you start the next
one. Because 14 / 2.8 = 5:

- **3 songs** — routine, generous slack.
- **4 songs** — deliberate timing.
- **5 songs** — no slack at all: recast exactly as the oldest expires.
- **6 songs** — impossible.

Languor and Stillheart are PBAoE effects resolved against your position at the moment the cast
finishes, so where you stand when the song lands is the whole game. Quickstep is blue wisps that
live at your feet: while you sing it they gather and tighten into a swirl, a puff bursts out when
it lands, and then your speed is what leaves them behind — run and they stream into a trail, stop
and they fall back into a lazy swirl around your heels, with the odd sparkle in among them.

The two targeted songs are the exceptions. **Threnody of Thorns** (4) burns one foe for 14 arcane
every three seconds, five ticks, and drags it onto you. **Song of the Silver Bow** (5) draws a
spectral bow while it plays and looses an arrow at your target every two seconds; both need a
selected foe.

### The songbook and the song bar

Ten slots sit along the bottom, keyed **1–9 and 0**. The key belongs to the slot, not the song, so
rearranging the bar never moves a key out from under your fingers. Two or three of those slots may
hold a song you only want between pulls — a verse of regeneration, a poison for a particular mob —
while the twist still caps how many can overlap once the fight starts.

The bar itself is deliberately narrow: one tile per slot carrying the role sigil, the slot's key and
a sliver showing how much of that song is left. Hover a tile for its name, cast time, duration, reach
and its line of flavour; five wide cards naming every song would fill the bottom of the screen and
still tell you less.

**H** opens the songbook: every song the vale knows down the left, the entry on the right, and the
ten-slot bar along the bottom. Click a slot to arm it and then a song to fill it — or pick the song
first and then the slot. A song already on the belt moves rather than duplicating, swapping with
whatever was in the slot. The book pauses the vale, like the character sheet, so nothing has to be
rearranged mid-pull. There is no save file yet, so the belt lasts the session.

### Controls

| Input | Action |
| --- | --- |
| Mouse | Free cursor — hover a foe to read its name and state |
| Click (left or right) | Select that enemy; click empty ground to clear |
| Q | Target the nearest enemy |
| Tab | Cycle to the next enemy |
| Right-drag | Turn the bard — the camera follows her back |
| Left-drag | Orbit the camera around her without turning her |
| Wheel | Zoom from shoulder-cam out to a battlefield view |
| W A S D | Move (camera-relative) |
| Numpad 8 5 4 6 | Move — 8 forward, 5 back, 4 / 6 strafe (the numpad never sings) |
| / | Autorun — press / again, or press forward / back, to stop (strafing keeps it on) |
| Space | Hop |
| 1 – 9, 0 | Sing the song on that bar slot |
| Click a song tile | Sing that song; click it again while singing to cancel |
| Same key again | Cancel that song mid-cast |
| Shift + key | Release a song that is already playing |
| X | Release every song |
| C | Character sheet — attributes, derived stats and tooltips |
| H | Songbook / help |
| P or Esc | Pause |
| M | Mute |
| L | Light or douse the lantern you carry |
| Shift + L | Try the next lantern type |
| Click a camp lantern | Light or douse it |

A hit dealing **8 + your poise** breaks a song you are still singing, but never one already playing;
lighter hits only push the cast back. Health regenerates out of combat after six seconds; being
downed returns you to the shrine with the cave reset, so a bad pull costs you a walk, not a run.
Press **C** for the character sheet and the numbers behind all of it.

## Damage

Every hit — your chant ticks and the brute's club — goes through `systems/Damage.js`:

```
base × (1 + power + damageBonus) × type × (1 − mitigation) × damageTakenMult × variance × crit
```

- `power` and `damageBonus` scale the attacker; `critChance` rolls the spike.
- `armor` mitigates physical, `warding` mitigates arcane (song) damage, both as
  `resistance / (resistance + 60)` — so 60 resistance is exactly 50%.
- `damageTakenMult` is the hook for debuffs like "takes 20% more damage".
- ±10% variance keeps numbers alive, with a floor of 1 so nothing is a silent no-op.

The bard's combat stats are derived from her six attributes in `systems/StatData.js` and live on the
actor; mobs build theirs from `Config.enemies`. An instrument or a buff is a stats change and nothing
else. Damage-over-time ticks call the same `Combat.deal`,
so anything added later — resistances, vulnerability, absorb shields — applies to chants and clubs
alike without touching either call site.

Mobs have vitality, die, fall over, and respawn at their home point after 40–70 seconds. Damage
breaks pacify, always pulls, and heals back to full if a mob leashes home.

## Scope guardrails

This pass is deliberately small. Not included, on purpose: loot, XP, levels, inventory,
instruments, saving, multiple zones, or networked play. The logging camp is scenery that works —
it cuts, hauls and stacks — but there is no crafting: no recipes, no inventory, no way to spend the
lumber yet. It exists so the world has something being made in it. There are two damage songs — a
thorned damage-over-time and a spectral bow — and no mob spellcasting; the point of the damage work
was the shared pipeline, not a spellbook.
The systems below are shaped so each of those is an additive change rather than a rewrite.

The world is one valley plus one cave. It is "persistent" in the sense that the simulation runs
continuously and mobs keep their own state (leash homes, wander, remember who pulled them) —
not in the sense of a server.

## Architecture

One file, one job. Systems talk through the `EventBus`; nothing reaches into another system's
internals.

```
src/
  core/
    Config.js        every tuning number: speeds, ranges, song timing, enemy stats
    Game.js          orchestrator: wires systems, orders the frame, routes input
    Input.js         the only place DOM input is read
    EventBus.js      pub/sub between systems, HUD and audio
    MathUtils.js     deterministic noise, easing, seeded RNG
  world/
    WorldData.js     the map as data: cave, path, camp, pillars, spawns, prop counts
    Terrain.js       height field + faceted ground mesh (the authority on "floor")
    Collision.js     circle, box and ring collision, world bounds
    Bunkhouse.js     the crew's house: enterable shell, roof, furniture, glow (no lights)
    Cave.js          hollow hill: two dome shells, wall pillars, doorway, floor
    Props.js         forest, boulders, ground cover, the shrine
    Camp.js          logging camp: mill, stacks, tents, standing timber
    World.js         assembles the world and answers questions about it
  render/
    Renderer.js      surface, camera, sky, fog
    Lighting.js      sun with a shadow camera that follows, torches
    SongEffects.js   visible song effects: Quickstep's wisps (a wisp can carry a glint)
    SpectralBow.js   the silver bow's cast, nocked arrow, bolts and impacts
    Lantern.js       the lamp Wren carries: hip mesh, swinging, the game's one real light
    LanternField.js  placed camp lanterns as instanced glass + ground-glow decals, never lights
    GeoUtils.js      procedural geometry toolkit (dome, boulder, paint, merge)
  entities/
    Player.js        movement, vitality, damage, respawn
    PlayerModel.js   the bard, and her procedural animation
    Enemy.js         senses, chase, attack, leash, slow/pacify state
    EnemyModels.js   the three silhouettes and their animation
    EnemyManager.js  spawns mobs; the single place song effects land on them
    WorkerModel.js   a camp hand, and his walk / carry / chop animation
    ModelUtils.js    shared part/material helpers
  systems/
    DayCycle.js      world clock, sky interpolation, phase events
    DayData.js       the sky as keyframes: colours and intensities per hour
    LanternData.js   lantern types as data: colour, radius stat, granted stats
    Lanterns.js      carried + placed lanterns: equip, toggle, stats, click picking
    StatData.js      the six attributes, derived stats and tooltip copy
    SongData.js      song definitions as data + stat resolution
    SongSystem.js    the twisting state machine
    Loadout.js       the ten bar slots: which song sits on which key
    Targeting.js     cursor picking: hover, click, selection rings
    Damage.js        the damage pipeline and the Combat entry point
    Workers.js       fellers and sawyer: tree claims, hauling, mill feed, the cart run, work hours
  camera/
    CameraRig.js     orbit, smooth zoom, camera collision, a room profile indoors
  ui/
    HUD.js           the frame: player frame, song bar, twist meter, nameplates, toasts
    Compass.js       heading strip, cardinals, landmark pins
    Overlay.js       boot, pause and downed screens
    Songbook.js      the ledger: songs, entries and the ten-slot bar
    Sigils.js        the role sigils shared by the bar and the book
    CharacterSheet.js attributes, point spending, derived numbers, tooltips
    styles.css
    sheet.css        character sheet layout and tooltip styling
    songbook.css     songbook layout
  audio/
    AudioSystem.js   procedural WebAudio: one arpeggio per active song
```

### Single source of truth

| Question | Answered only by |
| --- | --- |
| How fast / how far / how hard? | `core/Config.js` |
| Which key does what? | `core/Config.js` (`controls`) |
| Which songs are on the bar, and on which key? | `systems/Loadout.js` |
| What is a song? | `systems/SongData.js` |
| What are my attributes, and what do they change? | `systems/StatData.js` |
| What time is it, and what does the sky look like? | `systems/DayCycle.js`, keyframes in `systems/DayData.js` |
| How long is a day? | `core/Config.js` (`time`) |
| How dark is night, and what does a light cost? | night rows in `systems/DayData.js`, `core/Config.js` (`lantern`) |
| What lanterns exist, and what do they grant? | `systems/LanternData.js` |
| Where is the floor? | `world/Terrain.heightAt` |
| What is solid? | `world/Collision.js` |
| What is a landmark worth walking to? | `world/World.js` (`landmarks()`) |
| Where is the camp, and how much timber fits? | `world/WorldData.js` (`camp`) |
| When does the crew work? | `core/Config.js` (`workers.shift`) |
| Where is the crew's house? | `world/WorldData.js` (`camp.bunkhouse`) |
| Where is the map? | `world/WorldData.js` |
| Can I be calmed? | `entities/Enemy.js` |

## Extending it

**A new song** is a data entry in `SongData.js` — cast time, duration, radius and an effect
payload. Add a colour and it appears in the songbook and the audio immediately; put it on a bar
slot to carry it. No key is assigned here: keys belong to slots.

**A new lantern** is a row in `LanternData.js` — colour, size, radius and the stats it grants.
`Shift + L` pages through the rows until there is an inventory to hold them; a placed lamp is a
`{ x, z }` entry in `WorldData.camp.lanterns`.

**A new mob** needs stats in `Config.enemies` and a builder in `EnemyModels.js`; register it in
the `BUILDERS` map and place it in `WorldData.spawns`.

**A new place** is an edit to `WorldData.js` (another cave, pillars, path legs, spawns) plus,
if it needs a new silhouette, a builder. Nothing in the game loop needs to know.

**Instruments and stats** already have a seam: the Player's derived `songStats` are folded into every
song by `resolveSong`, and combat reads `player.stats`. Add a modifier to those objects — a lute that
shortens cast time or widens radius is a stats change, not a rules change. Attribute formulas themselves
live only in `systems/StatData.js`.

## Exporting

```
bun run package
```

Builds to `dist/` and zips it as `songbinder-itch.zip`. Upload that single zip to an itch.io
project with kind **HTML** and tick *"This file will be played in the browser"*. `base` is
relative, so it works from itch's nested URL, any static host, or a local server.

## Known limitations

- Two damage songs, but no crowd-control-heavy spellbook, and no resistances or immunities yet (the
  type table is already in `Damage.js`, so adding them is data, not surgery).
- No general pathfinding: mobs steer with obstacle probes plus a single hard-coded route (the cave
  mouth). That covers this valley, but a second entrance or a branching dungeon would need real
  navmesh work.
- No level-ups yet: the 10 creation points are the only attribute points, though they can be
  re-spent at any time from the sheet.
- No save file. Reloading starts a fresh valley (deterministic, so the same one).
- Audio needs one click/keypress before the browser will play it.
