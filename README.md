# Songbinder: Vale of the First Song

A third-person bard prototype about **song twisting**, **pulling**, and **kiting** — built to
feel like the old low-poly MMOs without copying any of them.

Everything is generated at runtime: terrain, cave, trees, characters, animation, music and particles.
Hero models — today Wren's lute and the shrine plinth — are modelled in [Sculta](https://sculta.app)
and baked into vertex-coloured geometry at build time (`bun run models`); the same pipeline
supports rigged characters, enemies and buildings with joints and glow parts. There are no image,
model or audio files, no network calls, no APIs, no accounts. The only runtime dependency is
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

West of the shrine, off the trail, stands **Thornclaw Camp** — a wild tribe that answers to nothing in the
vale. Hide huts round a long house and a cook-fire, totems, drums and banners. Ten **Thornclaw Raiders**
roam the middle in packs of three; they gather at the fire, stand about, and walk out as a knot. Six
**Thornclaw Tribesmen** keep to their posts: the drum-keeper, the firetender, a lookout and three at their
hut doors. Nothing keeps them in — raiders leash at 70 paces and walk back to the camp.

Three more wild camps keep their own ground, each with a different look but the same old ways:

- **Ashfang Camp**, south-east in the scrub: a burnt camp. Charred lean-tos with their seams still
  glowing, a wide coal pit ringed with basalt shards, the ribs of some great beast arched over the
  fire, and banners of black hide with an ember stripe. Scorched earth underfoot.
- **Tidecall Camp**, north-west on the flats: driftwood lean-tos roofed in reed, a standing pool
  ringed with pebbles and stepping stones, reed weirs, net frames, a fish rack, shell chimes and a
  driftwood gate. Bleached timber and teal paint.
- **Bonecairn Camp**, north-east on the hill: fur tents with pale skirts pegged out, a great
  skull-topped cairn in the middle, a ring of standing stones, antler arches, bone chimes and a
  skull rack, on pale ground.

Each camp keeps its own packs and its own folk: **Ashfang**, **Tidecall** and **Bonecairn Raiders**
roam their middles three at a time, with a char-keeper, net-mender, cairn-tender and their kind at
the fires. Their nameplates carry their camp, so a raider from the black camp never reads as a
Thornclaw. The compass points at all four camps.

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

World time runs on one clock. A full day/night cycle is five real minutes (`CONFIG.time.dayLength`,
300 s at speed 1); the player frame carries the season as the label and the time as
**Wk 1 · 7:30 AM**, while panels show **Spring · Week 1 · 7:30 AM**. The sky, fog, lights and the
season calendar all read from that same number. The clock stops while the game is paused.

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

## Seasons

The seasons share the day clock; they are not a second timer. The year is 12 months of 4 weeks
(28 days a month, 84 days a season, 336 days a year), starting in March: Spring, Summer, Fall and
Winter, three months each. One 24-hour day/night cycle carries **7 calendar days** (one week), so at
the chosen 5-minute cycle:

- a month is 20 real minutes, a season is 60 real minutes (12 cycles), a year is 4 hours;
- the 14-day (two-week) transition at each boundary lasts 10 real minutes: 7 days before and 7
  days after. The two seasons blend with a smoothstep curve (50/50 exactly at the boundary, only
  those two active) and every visual reads the same weights, so nothing pops;
- the game starts on Day 1 at 7:30 AM in early Spring, about 73% Spring and 27% Winter, so the
  opening minutes show snow receding and blossom arriving.

`systems/DayCycle.js` owns the calendar and returns a `season` snapshot (`id`, `name`, `phase`,
`weights`, `blend`, `progress`, `weekOfSeason`, `monthName`, `year`, and so on) beside the `sky`
state. It emits `time:season` when the dominant season changes. `CONFIG.seasons` holds the calendar
shape (`monthsPerSeason`, `weeksPerMonth`, `daysPerWeek`, `calendarDaysPerCycle`, `transitionDays`,
`startSeason`). `systems/SeasonData.js` holds every seasonal table (sky grade, weather, ground
tint and snow, foliage palette, wildlife activity), and `scripts/season-sim.mjs` runs the timing
tests and prints the clock-candidate table without waiting in real time.

What changes with the season (all blended by the same two-week weights):

- **Sky and fog:** colour grade, sun/hemisphere fill and fog near/far move from fresh green
  spring to warm summer, amber fall and short, cold, hazier winter light.
- **Trees and ground cover:** one shared foliage shader gives pines a frosted winter palette with
  snow on upward faces, turns broadleaf crowns red, russet or gold in fall, opens redbud/dogwood
  pink blossom in spring, and shrivels leaves, ferns, bushes and grass toward bare limbs in winter
  without rebuilding any mesh or chunk.
- **Ground and lakes:** terrain snow catches on level faces (not cliffs, lake beds or the cave
  floor) and fades in with the winter blend; grass is tinted per season; lakes freeze from open
  water to pale ice as snow settles.
- **Farm:** the field gets a snow sheet, fall turns crops gold, deep winter pauses growth and
  hides buried crops; farmers stop field work under snow.
- **Clothing:** villagers (seven roles) and all camp, farm and site workers wear a faded-in winter
  layer: wool coat, shoulder mantle, scarf, mittens and a fur cap with ear flaps.
- **Wildlife:** bears den all winter and wake in spring; squirrels, rabbits and deer thin out in
  winter; wolves roam more; foxes stay steady. Each animal has a fixed presence threshold so
  activity changes hide or return them gradually.
- **Weather and ambience (`render/SeasonFX.js`):** drifting low-poly clouds (count and greyness
  follow the season), rain and snowfall driven by a slow calendar front so storms come and go,
  falling leaves, spring petals, summer-night fireflies and day butterflies. A fall-to-winter
  boundary can show leaves, cold rain and first snow together; precipitation hides inside the cave.

World events can gate on the season with a `{ type: 'season', season: 'summer' }` condition
(also accepts a month name, a list, `phase: 'early' | 'core' | 'late'` and `exact: true` to skip
the overlap). The ten existing events are unchanged; Midsummer Fair is the natural first candidate
to tie to summer later.

## Attributes

Wren starts with **10 in each of six attributes and 10 points to place**, plus **one more point
for every level she gains**. Press **C** — on the title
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

**Song of Thorns** (6) wraps a briar wreath of brown vines and dark green thorns around the bard
for 14 s. Every enemy blow that lands on her answers the attacker for 12 base arcane damage —
between the bow's 10 an arrow and the threnody's 14 a tick — through the same `Combat.deal` path,
so song power, warding, variance and critical hits all apply. A hit that is avoided, ignored by
i-frames or comes from anything other than a foe does not answer. Each answer makes the wreath
flare and throw a fresh spray of thorns.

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
whatever was in the slot. The book pauses the vale, like the character sheet, so nothing has to be rearranged mid-pull. The belt is saved with the rest of the character, so it survives a reload.

## Levels and the save

Experience comes from two places: a mob that dies, and a **camp clear**. A mob's xp comes from
`systems/EnemyXp.js`: `vitalityMax / 4`, times a `danger` multiplier for what health misses, times
its behaviour tags (`ranged`, `shielded`, `splitter`, `healer`, `summoner`; `training` and `summoned`
pay 0). A def's `rank` is a HUD label and sanity band, not an xp input; Progression, Herald and the
HUD all read the one computed `xpValue`. A camp pays a bonus when its whole roster of raiders is down **at the same time** —
any raider that respawns empties that camp's set, so a clear means one clean sweep inside a spawn
window, not kills accumulated over an afternoon. Downing the player empties every set too.

A level costs `baseXp × level^curve` (90 XP for the first, 222 for the second), and every level
hands back **one attribute point**, spent on the character sheet like the ten creation points. The
sheet shows the level, the unspent points and the same derived numbers as before, so a point is
worth exactly what it always was — there is no second progression currency.

The player frame carries a thin bar under vitality with the progress to the next level, and the
level itself as a badge beside her name. Kills read `Mossback Grubber falls. +14 xp`.

**The character is saved in the browser.** `systems/Save.js` writes one small object under `songbinder.vale.v1`: level, xp, clears, kills, the attribute spread, the ten-slot belt, the traveller's pool and traits, and Wren's gold. Nothing else about the vale is stored — it regenerates from its seed. It is written when xp lands, when a point is spent, when
the songbook closes, on pause and on `pagehide`, and it is read once at startup. A save from an
older version, a corrupt string or a browser that refuses to store anything is ignored rather than
fatal; a refused write raises one toast and the session carries on unsaved.

**Restart** (on the pause screen) returns the bard to the shrine and resets the cave, the camps and
the crew. It does not touch the character: level, xp and the belt survive it, because a bad pull
should cost you a walk.

## The traveller

One person walks the vale. Plain road clothes, the bard's own size, a walking stick and a satchel.
Their plate reads **A Traveller**. They keep no camp and hold no post, and they have no reason to be
anywhere in particular. Stand still and they pass you by. Walk toward them and they are gone at a run.

You cannot catch them, by design: their sprint is the bard's own speed times 1.25, so no agility
point and no Quickstep ever closes the gap. Songs do not hold them either — a dormant foe cannot be
slowed, calmed, poisoned or hurt. That is everything the vale says about them.

What happens underneath is this. Their vitality pool starts at **100**, the bard's own starting
vitality, because they are only a person. Every mob that dies adds `hpPerKill`. Every wild camp that
is cowed adds more, and teaches one **trait**: Bleed from the Thornclaw, Ember from Ashfang, Undertow
from Tidecall, Bone Ward from Bonecairn. `systems/Herald.js` owns the pool and the traits;
`systems/HeraldData.js` holds them as rows. Both are saved with the character.

None of it shows. The model never changes size, no trait is drawn on them, the target window hides
their health bar, and no toast mentions them. The fight does not open in this pass either:
`Herald.shouldAwaken()` returns `CONFIG.herald.canAwaken`, which is false, so nothing you do can start
it. To look at them awake, open the console and run `__bard.herald.awaken()` — the name becomes
**The First Song**, the pool becomes their real vitality, and they turn and fight.
`__bard.debugState().herald` shows the pool and the traits at any time.

### Controls

| Input | Action |
| --- | --- |
| Mouse | Free cursor — hover a foe to read its name and state |
| Click (left or right) | Select that enemy; click empty ground to clear |
| Q | Target the nearest enemy |
| Tab | Cycle to the next enemy |
| Left-drag | Free look — orbit the camera while she keeps her line |
| Right-drag | Turn her in place — orbit the camera; she faces the new view |
| Hold L + R | Walk forward — drag left or right to steer her |
| Wheel | Zoom from shoulder-cam out to a battlefield view |
| W A S D | Move (camera-relative) |
| Numpad 8 5 4 6 | Move — 8 forward, 5 back, 4 / 6 strafe (the numpad never sings) |
| Numpad 0 | Look where she is facing — the camera eases round to her heading while the run keeps its angle |
| / | Autorun — / toggles it; back turns her round, and letting go keeps that heading until forward is pressed |
| Double-tap forward | Toggle autorun — press W or numpad 8 twice quickly |
| Space | Hop |
| 1 – 9, 0 | Sing the song on that bar slot |
| Click a song tile | Sing that song; click it again while singing to cancel |
| Same key again | Cancel that song mid-cast |
| Shift + key | Release a song that is already playing |
| X | Release every song |
| C | Character sheet — attributes, derived stats and tooltips |
| R | Camp ledger — needs, production, shipments and gold |
| E | World events — search and browse every event |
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

This pass is deliberately small. Not included, on purpose: loot, inventory,
instruments, multiple zones, or networked play. The logging camp is scenery that works —
it cuts, hauls and stacks — but there is no crafting: no recipes, no inventory, no way to spend the
lumber yet. It exists so the world has something being made in it. There are three damage songs — a
thorned damage-over-time, a spectral bow, and a briar ring that answers blows — and no mob
spellcasting; the point of the damage work was the shared pipeline, not a spellbook.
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
    Kingdom.js       the walled kingdom of Crownmere: assembly, floors, indoor checks
    KingdomData.js   kingdom layout as data: levels, rooms, thrones, city plan, ramps
    KingdomGeo.js    kingdom geometry helpers and colour palette
    KingdomCastle.js the keep: towers, walls, roofs, doors, windows, banners
    KingdomCity.js   the three elevated rings, walls, gates, houses and stalls
    KingdomRooms.js  ground floor rooms: foyer, ballroom, throne room, kitchen, halls
    KingdomUpper.js  upper floor: library, solar, bedchamber, council, gallery
    KingdomDungeon.js the dungeon below: corridor, cells, stair, props
    World.js         assembles the world and answers questions about it
  render/
    Renderer.js      surface, camera, sky, fog
    Lighting.js      sun with a shadow camera that follows, torches
    SongEffects.js   visible song effects: Quickstep's wisps (a wisp can carry a glint)
    SpectralBow.js   the silver bow's cast, nocked arrow, bolts and impacts
    ThornRing.js     Song of Thorns: brown vine strands and dark green thorns circling the bard
    Lantern.js       the lamp Wren carries: hip mesh, swinging, the game's one real light
    LanternField.js  placed camp lanterns as instanced glass + ground-glow decals, never lights
    GeoUtils.js      procedural geometry toolkit (dome, boulder, paint, merge)
    ModelKit.js      runtime half of the Sculta pipeline: baked model → geometry, mesh or rig
    ParticleKit.js   code-generated particle effects: instanced flat-poly particles, presets
  entities/
    Player.js        movement, vitality, damage, respawn
    PlayerModel.js   the bard, and her procedural animation
    Enemy.js         senses, chase, attack, leash, slow/pacify state
    EnemyModels.js   the three silhouettes and their animation
    EnemyManager.js  spawns mobs; the single place song effects land on them
    WorkerModel.js   a camp hand, and his walk / carry / chop animation
    ModelUtils.js    shared part/material helpers
  systems/
    DayCycle.js      world clock, season calendar and blend, sky interpolation, phase events
    SeasonData.js    seasonal tables: sky grade, weather, ground, foliage palette, wildlife
    SeasonFX.js      seasonal clouds, rain, snow, leaves, petals, fireflies, butterflies
    DayData.js       the sky as keyframes: colours and intensities per hour
    LanternData.js   lantern types as data: colour, radius stat, granted stats
    Lanterns.js      carried + placed lanterns: equip, toggle, stats, click picking
    StatData.js      the six attributes, derived stats and tooltip copy
    SongData.js      song definitions as data + stat resolution
    SongSystem.js    the twisting state machine
    Progression.js   xp, levels, camp clears: the only owner of earned points
    Herald.js        the traveller: its vitality pool, traits and dormant state
    HeraldData.js    the traits a cowed camp teaches, as data
    Save.js          the character in localStorage: level, spread and belt
    Loadout.js       the ten bar slots: which song sits on which key
    Targeting.js     cursor picking: hover, click, selection rings
    Damage.js        the damage pipeline and the Combat entry point
    Workers.js       fellers and sawyer: tree claims, hauling, mill feed, the cart run, work hours
    KingdomPeople.js Crownmere's residents: routes and posts, one instanced mesh per role
    GoldData.js      gold tables: goods and prices, stations, role maps, roster
    GoldEconomy.js   gold: chests, purses, wages, market days, trade payments, tips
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
  models/
    lute.js          GENERATED by scripts/models.mjs — Wren's lute (art/models/lute.sculta)
    shrine_plinth.js GENERATED by scripts/models.mjs — the shrine dais (art/models/shrine_plinth.sculta)
```

Outside `src/`, `art/models/*.sculta` holds the Sculta sources, `art/models/README.md` is the
authoring guide, and `scripts/models.mjs` (`bun run models`) bakes them into `src/models/*.js`.

### Single source of truth

| Question | Answered only by |
| --- | --- |
| How fast / how far / how hard? | `core/Config.js` |
| Which key does what? | `core/Config.js` (`controls`) |
| Which songs are on the bar, and on which key? | `systems/Loadout.js` |
| What is a song? | `systems/SongData.js` |
| What are my attributes, and what do they change? | `systems/StatData.js` |
| How much xp does a mob or a camp pay? | `core/Config.js` (`enemies`, `progression`) |
| What is my level, and what has been saved? | `systems/Progression.js`, `systems/Save.js` |
| How strong is the traveller, and what has it learned? | `systems/Herald.js`, traits in `systems/HeraldData.js` |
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
| What does a good cost in gold, and who holds how much? | `systems/GoldData.js` (`GOLD_SETUP`), `systems/GoldEconomy.js` |

## Extending it

**A new song** is a data entry in `SongData.js` — cast time, duration, radius and an effect
payload. Add a colour and it appears in the songbook and the audio immediately; put it on a bar
slot to carry it. No key is assigned here: keys belong to slots.

**A new lantern** is a row in `LanternData.js` — colour, size, radius and the stats it grants.
`Shift + L` pages through the rows until there is an inventory to hold them; a placed lamp is a
`{ x, z }` entry in `WorldData.camp.lanterns`.

**A new mob** needs stats in `Config.enemies` (including its `xp`) and a builder in `EnemyModels.js`; register it in
the `BUILDERS` map and place it in `WorldData.spawns`.

**A new place** is an edit to `WorldData.js` (another cave, pillars, path legs, spawns) plus,
if it needs a new silhouette, a builder. Nothing in the game loop needs to know.

**A new model** can be authored in Sculta — a text solid modeler for watertight hard-surface parts
(booleans, bevels, shells, revolves, lofts). Write `art/models/<name>.sculta` (Z up, metres), run
`bun run models`, and you get `src/models/<name>.js`: flat-shaded triangles with baked per-face
colours and a little brightness jitter, the same recipe as the painted scenery. Add `-- --preview`
to also write Sculta studio renders to `.logs/model-previews/`. `art/models/README.md` is the
authoring guide. Three things come out of one source:

- **Static props and buildings** — plain parts bake into one mesh: `modelMesh(model)` in a model
  (Wren's lute, in `PlayerModel.js`), or `modelGeometry(model).clone()` merged into a scenery
  bucket like any other geometry (the shrine plinth, in `Props.js` `buildShrine`). Keep the
  plinth's top at `shrine.plinthTop` and its radius at `shrine.plinthRadius` if you rebuild it:
  `World.heightAt` lets you stand on those numbers.
- **Rigged characters, enemies and moving pieces** — `group("hips/torso/arm_l", pivot=(x, y, z))`
  makes each path segment a joint at its pivot. `modelRig(model)` returns `{ root, joints, meshes }`
  with a `THREE.Group` per joint to rotate in code; one joint is one draw call. Use it for
  figures with limbs, doors, gates, flags and wheels.
- **Glow parts** — `mat(..., emissive=(r, g, b), emissive_strength=1.5)` bakes that face with its
  emissive colour into an unlit mesh (eyes, windows, runes, embers) that casts no shadow.

Sculta is a dev-only dependency (`sculta-3d`): nothing of it ships, and the runtime stays pure
three.js. It makes solids, not skinned meshes — no skeleton skinning, UVs, textures or baked
animation clips — so characters and enemies are joint hierarchies animated in code, as
`PlayerModel.js` and `EnemyModels.js` do.

**A new particle effect** is code: `src/render/ParticleKit.js` draws any number of particles as one
`InstancedMesh` of flat-poly solids or cards (`tetra`, `octa`, `cube`, `quad`, `spike`), coloured
per instance, with no textures, in a `lit` or `glow` (additive) material. Build one system, add its
mesh and call `emit(def, { x, y, z })` with an emit definition — count, life, spawn shape, speed
cone, gravity, drag, swirl, spin, size ramp and colour ramp, all listed in the file header:

```js
const embers = new ParticleSystem({ capacity: 96, shape: 'spike', material: 'glow', additive: true });
scene.add(embers.mesh);
embers.emit(PARTICLE_PRESETS.embers, { x, y, z });
// each frame: embers.update(dt);
```

`PARTICLE_PRESETS` has tuned starting points: `leaves`, `petals`, `embers`, `dust`, `motes` and
`shards`. Each system is one draw call, so give an effect one system per shape/material pair and
size `capacity` for the most particles it should ever hold.

**Gold** is one currency for every settlement and resident. Prices and goods live in
`GoldData.js` (`GOLD_GOODS`); a station (wage, starting purse, market basket) is a row in
`GOLD_STATIONS`, and a role maps to a station in the role tables beside it. `GoldEconomy` pays
wages at dawn, runs market days, charges the posted price when a settlement takes a shipment
from the vale store, and pays Wren a coin when listeners tip her. `bun scripts/gold-sim.mjs`
replays the economy over 60 game days for 54 price and gold setups and prints the best one.

**Instruments and stats** already have a seam: the Player's derived `songStats` are folded into every
song by `resolveSong`, and combat reads `player.stats`. Add a modifier to those objects — a lute that
shortens cast time or widens radius is a stats change, not a rules change. Attribute formulas themselves
live only in `systems/StatData.js`.

## Asset toolchain

The Godot 4.8 move is in progress. Phase 0 puts every asset tool in a local, portable
`tools/` folder (gitignored, Windows x64). No accounts, no API keys, nothing installed
system-wide:

| Tool | Version | Job |
| --- | --- | --- |
| Blender | 4.5.18 LTS | headless Python: buildings, props, characters (MPFB2), texture bakes |
| FFmpeg + ffprobe | 9.1 | encode, mix checks, loudness, format tests |
| FluidSynth | 2.5.7 | renders SF2 soundfonts from MIDI |
| sfizz_render | 1.2.3 | renders SFZ sample libraries from MIDI |
| Python venv | 3.11 + numpy, scipy, Pillow, soundfile | generators, audio synthesis, image work |
| Godot | 4.8 stable | the new project and headless runs |

`bun run tools:check` starts every tool and runs a real smoke test: headless Blender
Python, the MPFB2 character extension with its CC0 asset pack, an FFmpeg test tone, an
sfizz SFZ render, the Python imports and Godot's version.
Sound banks (MuseScore General SF2, CC0 SFZ libraries) arrive with the Phase 5 audio.
Nothing in `tools/` ships with the three.js game.

### Twisted Tempo (Godot 4.8 project)

The game lives in its own Godot 4.8 Forward+ project, **Twisted Tempo**, at
`C:/Users/hapha/Documents/twisted-temp`. This repo keeps the asset pipeline, the art
sources (`art/models/`, `pipeline/`) and the wrappers; `bun run assets` rewrites the
generated models, CC0 textures and sky inside the project, then imports them. Set
`TWISTED_TEMPO_HOME` to point the wrappers at a different copy of the project. Still no
API keys and no runtime network calls. CC0 sources are listed in `assets/CC0_SOURCES.md`
inside the project. CC-BY 4.0 credits (hair) are in `CREDITS.md` and in the same project
file.

```
bun run assets                              # rebuild GLBs (terrain, Sculta, Blender) into Twisted Tempo + import
bun run godot                               # play Twisted Tempo (Forward+, windowed)
bun run godot -- --shot=C:/tmp/vale.png     # render one frame, save it, quit
bun run godot -- "--shot=C:/tmp/a.png" --view=orbit   # overview frame
bun run godot -- --headless --walktest      # scripted walk, jump, step and bridge crossing check
bun run godot -- --headless --quit-after 5  # script smoke run without a window
```

The diorama (`scenes/main.tscn` → `scripts/world/TestScene.gd`) is a 36 m vale island and,
east across a short wooden bridge, a wide plains island: an open grass field about 50 m
across with a 27 m dirt running loop round it and pines, bushes and rocks on its rim.
You walk it in third person as Wren (`scripts/player/Player.gd`): she
stands with her lute on her back
and starts playing after 15 seconds still; when she moves the lute goes back on her back
and she walks or runs with a stride cycle driven by her ground speed. Speed eases up and
down smoothly (no instant starts or stops), and her pose is low-pass filtered per bone
with layered arm and leg lag, a small pelvis sway with only a slight torso counter-twist,
shoulders (clavicles) that pump forward and lift a little with each arm swing, and smooth
raised-cosine stride curves, so starts, stops, jumps and stride changes ease in and out.
The mouse is always free: left-drag orbits the
camera, right-drag turns her in place, both buttons walk forward and the drag steers, the
wheel zooms, WASD / arrows move her relative to the camera at a true walk pace, Shift (or
gamepad LB) toggles run on and off, the left stick ramps her speed with how far it is
pushed (a little push walks, full push runs), Space jumps and Tab switches to a slow
flyover camera. Handling is arcade: on the ground a change of direction (for example
left to right while running) turns her run almost at once (about 0.1 s) instead of
sliding on sideways first, the ease keeps it smooth rather than a snap. Footsteps follow
the speed: slow steps for the walk, quicker ones for the jog and run. A
timber-framed thatched cottage, a stone well, a bench, crate, barrel,
fences, signpost, boulders, bushes, grass tufts and pines come from headless Blender
(`pipeline/generators/blender_props.py`); the stepped shrine plinth and the lute are baked
straight from the Sculta sources in `art/models/` (`pipeline/generators/sculta_export.mjs`);
the two islands, the bridge trail, the plains running loop, shores and the dock approach
come from Python + numpy (`terrain.py`, a 103.6 × 70 m grid of 0.7 m cells); the plank
bridge with its railings and posts is a Blender prop (`bridge.glb`). A wooden pier, a
floating teal crystal over the plinth and a pulsing rune ring finish the scene. The
player walks on a terrain triangle-mesh collider plus box and cylinder colliders; a 38 cm
step-up helper climbs the dock deck, the bridge and the three shrine dais tiers, and a
water guard keeps the walker out of deep water.

The look is one 2K CC0 HDRI sky (`assets/sky/evening_road_01_puresky_2k.hdr`, turned so
its sun matches the DirectionalLight) and ten 1K CC0 diffuse textures
(`assets/textures/`, fetched with `pipeline/fetch_cc0.py`). Material slot names (`rock`,
`stone`, `grass`, `dirt`, `sand`, `seabed`, `thatch`, `plaster`, `planks`, `timber`,
`bark`, `wood`, `env_tree`, `foliage`, `shrub`, `tuft`, `flat`, `glow`, ...) are swapped
on spawn by `MaterialLibrary.gd` -> `PaintedStyle.gd` for the painted recipe of the same
name, drawn by `shaders/painted.gdshader` (matte palette ramp, warm/cool light, optional
CC0 detail texture, moss, wind sway; unknown slots fall back to the generic `painted`
recipe); the oil-wash pass (`scripts/render/OilWash.gd`, `shaders/oil_wash.gdshader`)
adds the painterly finish. `materials/*.tres` keep the shared `glow`, `water`, `rune`
and `ember` materials. The project keeps its Twisted Tempo settings (name, icon, D3D12 on
Windows, Jolt Physics, Forward+). `--headless --walktest` checks walking, jumping and
stepping onto the dock and the plinth and walking across the bridge onto the plains, then
prints `WALK_RESULT ok=true`.
The vale is split into 64 m chunks: `scripts/world/WorldContent.gd` bins the prop and
scatter tables by chunk, `Chunk.gd` builds or frees one chunk and
`scripts/world/WorldManager.gd` streams them. The six chunks around the vale are built on
the main thread at startup; later chunks build on worker threads (up to two builds in
flight, one new build and one added chunk per frame, a 2 ms main-thread assembly budget,
a pooled set of chunk lights and pooled particle emitters) and swap in over a few
frames. Chunks are requested within 2 chunks of Wren, kept up to 3 and freed at 4.
Terrain, grass, trees, rocks, colliders, animals and lights all stream this way;
`--headless -- --chunktest` walks the chunks, compares counts with the unchunked totals
and checks the hysteresis rule, then prints `CHUNK_RESULT ok=true`.
`--disable-vsync -- --chunktest --measure` also checks the streaming frame budget.
`scripts/world/SceneMeasure.gd` provides the `--measure=<seconds>` frame and draw-call
runs. Details, budgets and measurements are in Twisted Tempo's
`docs/world/CHUNK_STREAMING_PLAN.md`.

**Characters (Phase 3).** Wren, the bard, is the playable character: she stands on the
trail above the dock with her lute on her back and starts playing after 15 seconds still;
start moving and it goes back on her back, she turns to face the way you steer and walks,
runs or jumps.
`wren.glb` is the MPFB2 character: 1.75 m tall, copper auburn hair cards with a center
part, face-framing strands and two braids in front, the braided style from "12 Real-time
woman Hairstyles collection 02" by Vincent Freelance (CC-BY 4.0, one of 12 styles in the
Sketchfab file, recolored and fitted to her head), green eyes, bold auburn brows, warm
lightly tanned skin with freckles and dark eyeliner, a soft but defined jaw, fuller lips,
and a lean, athletic figure with a fuller bust, more cleavage and a full lower rear. She has a 66-bone `game_engine_with_breast`
skeleton (the game_engine rig plus `breast_l/r`, `spine_04`, `scapula_l/r`, arm twist bones,
`eye_l/r` and the upper eyelids `eyelid_l/r`) and 68 skinned meshes (12.7 MB).
She wears a slim, layered battle-rogue outfit built in code (`_build_outfit_rogue`;
matte earth colours, thin and worn): a thin fitted dark cloth wrap top with a narrow V
neckline laced through brass eyelets under a narrow bone linen trim, a thin cropped open
leather jacket with a ragged tail hem, two tears and frayed sleeve ends, a bare midriff,
dark cloth sleeves with leather straps, leather bracers, thin olive twill leggings copied
from the body's own legs (ripped at the left knee and right thigh) with leather thigh
straps and a thigh knife, slim tall leather boots built from her own legs (shaped foot
over a foot-shaped sole with a small heel, folded cuff, ankle and top straps with brass
studs — no more chunky viking boots or box soles), a low belt with brass buckle and
studs, a slanted second belt, a pouch, a green potion flask, a sheathed hip dagger, a
three-piece layered leather shoulder guard with steel rims on the left shoulder, a thin
dusk wool hood-mantle round the neck, and gold hoop earrings with green gem drops. The
cloth and leather maps are 1024 px with worn detail (patches, stitches, scrapes, stains,
creases, pills, fray) and stronger normal maps, drawn at the same texture size so they
add no draw cost. Other outfits stay in the generator: `"outfit": "armor"` builds the Sketchfab
plate armour ("Free - Female Armor - GameReady" by Kaan Tezcan, CC-BY 4.0 — credit line
required when it ships) with the viking boots, `"outfit": "ranger"` builds the old open
leather vest, camisole, wrap skirt, bracers, steel pauldron and pendant.
Her movement comes from mocap: `_bake_motion` retargets the CC0 Quaternius Universal
Animation Library 1 clips `Walk_Loop`, `Jog_Fwd_Loop` and `Sprint_Loop` onto her rig and
writes `wren_motion.json` next to the GLB (a lighter, swifter variant of jog and sprint is
baked as `jog_light` / `sprint_light` and played by default: upright chest and long
torso (hips un-hinge too, head stays level and looks ahead), calmer pelvis and torso
rotation with less side-to-side sway and more forward-back pitch, calmer shoulders
(clavicles mostly still and dropped a little), shorter quicker steps (0.62-0.64x the
raw stride) with a livelier knee kick for a light flutter-kick feel, smaller arm pump,
softer bounce, arms tucked in toward her sides and a narrower leg track (the walk clip
gets a light arm tuck too); the raw clips stay in the file as `jog` / `sprint`). The walk (1.7 m/s)
uses the real walk clip `walk`, not a slowed-down run. `scripts/world/Bard.gd` plays
those clips for walking, jogging, running and jumping, adds a spring on the bust,
breathing in every state (chest and shoulders rise and fall slowly, full depth standing
still and lighter while moving), a neck that moves freely (it shares turns, nods and
tilts standing and playing, and adds a soft counter-nod and a small look-around while
she moves), a slow idle one-leg weight shift (the pelvis travels over the standing foot
and rolls, shoulders and head counter-tilt, the free knee bends about 15 degrees with its
foot flat; she holds it for a few seconds, then sways smoothly across to the other leg)
with a smooth wandering look of the head and
neck, eye tracking with small darts, natural blinks (the upper eyelids sweep shut and open
smoothly over 0.17 s at random gaps of 2.2-5.6 s, sometimes twice in a row), hangs
`lute.glb` on the `spine_03` bone, solves both arms with a two-bone IK onto the instrument
and loops a strumming idle; standing and playing poses are hand-coded in GDScript.
The `characters` step of `bun run assets` (`pipeline/generators/blender_characters.py`,
with `pipeline/generators/character_assets.py` recoloring the skin, hair, brows and eyes
and painting the outfit maps first) builds her headless in Blender from the local MPFB2
2.0.18 extension, the CC0 `makehuman_system_assets` pack and the community packs
installed in the portable Blender, the hair-cards file in
`tools/downloads/sketchfab_hairstyles09/` and the Quaternius UAL kit in
`tools/downloads/quaternius_ual/` (both gitignored) — no account, no API key, no network
call at build time. Hair credits are in `CREDITS.md`. If Godot still shows the previous
Wren after a rebuild, delete `.godot/imported/wren.glb-*` in the project and run
`--headless --import`. Her capsule collider walks both islands. To add another
character, add a roster entry in `blender_characters.py` and run the generator again.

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
- No level-ups beyond the xp curve: a level is one attribute point and nothing else yet — no new
  songs, no talents, no gear.
- The save holds the character and her gold only. There is no world save, so reloading starts the same valley at the same time of day with every mob alive.
- The traveller stays dormant. There is no waking trigger, no fight and no trait in play yet; only a
  debug hook opens the fight.
- Audio needs one click/keypress before the browser will play it.
- Baked Sculta models are hard-surface solids with code-driven joints: no skinned meshes, no UVs
  or textures (one flat colour per face, plus optional glow) and no baked animation clips.
  Characters, creatures and buildings animate by rotating rig joints or primitive parts in code.
