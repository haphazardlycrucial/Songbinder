/**
 * Config.js — the single source of truth for tuning numbers.
 *
 * Rules of the house:
 *  - Every balance number lives here or in the data modules (SongData, WorldData, StatData).
 *  - Systems read from here; they never hard-code their own constants.
 *  - Changing a number here should be the only edit needed to rebalance.
 */

export const CONFIG = {
  world: {
    seed: 20261202,
    skyTop: '#59798f',
    skyBottom: '#c6d0bd',
    fogColor: '#c6d0bd',
    fogNear: 140,
    fogFar: 760,
    sunColor: '#fff1d6',
    hemiSky: '#b8d2de',
    hemiGround: '#4c5a3a',
    sunIntensity: 1.9,
    hemiIntensity: 1.05,
    shadowExtent: 42,
    shadowMapSize: 2048,
  },

  // World time. dayLength is real seconds for one 24-hour day/night cycle at
  // speed 1; speed scales it (0 freezes the clock). The look of each hour lives
  // in systems/DayData.js. Five minutes keeps a full season near one hour while
  // still leaving a playable daylight shift of 2.5 real minutes.
  time: {
    dayLength: 300,
    startHour: 7.5,
    speed: 1,
  },

  // Seasons. The year has 12 months of 4 weeks (7 days each): 28 days a month,
  // 84 days a season and 336 days a year. One DayCycle day/night cycle carries
  // `calendarDaysPerCycle` calendar days, so one cycle is one week. A 14-day
  // (two-week) transition overlaps each boundary: 7 days before and 7 days
  // after. Timing maths lives in systems/DayCycle.js; the visual look lives in
  // systems/SeasonData.js.
  seasons: {
    monthsPerSeason: 3,
    weeksPerMonth: 4,
    daysPerWeek: 7,
    calendarDaysPerCycle: 7,
    transitionDays: 14,
    startSeason: 'spring',
  },

  // Sun, moon and stars: purely visual bodies that ride the DayCycle clock.
  // `distance` and `starRadius` stay inside the 700 m sky dome and camera far.
  // The arc peaks at `maxElevation` radians (about 36 deg) so the sun and moon
  // stay readable above the horizon in a third-person camera.
  skyBodies: {
    distance: 610,
    starRadius: 650,
    maxElevation: 0.63,
    starCount: 1700,
    brightStarCount: 150,
    starSize: 2.0,
    brightStarSize: 3.8,
    sunScale: 34,
    sunHaloScale: 195,
    moonScale: 32,
    moonHaloScale: 175,
    fadeLow: -0.015,
    fadeHigh: 0.055,
    starDuskStart: 19.1,
    starDuskEnd: 20.5,
    starDawnStart: 4.9,
    starDawnEnd: 5.9,
  },

  // World events: dormant definitions live in systems/WorldEventData.js. The
  // engine checks their triggers on this interval of world time and keeps this
  // many recent happenings for the World Events panel.
  worldEvents: {
    checkInterval: 0.5, // seconds of world time between trigger checks
    logMax: 40,
  },

  // Woodland creatures. `density` (0..1) scales `fullCount`; the three shares
  // split the total. At 1.0 the wood holds 1,200 animals — 0.55 to 0.75 reads
  // full without crowding the paths. Homes scale with the count: three
  // squirrels to a tree hole, three rabbits to a den, two foxes to a hole.
  critters: {
    density: 0.6,
    fullCount: 1200,
    // Shares of the whole woodland population. Small folk still fill most of
    // the wood; the larger game is spread thinner and lives farther apart.
    squirrels: 0.32,
    rabbits: 0.28,
    foxes: 0.12,
    deer: 0.16,
    wolves: 0.07,
    bears: 0.05,
    viewDistance: 100,
    fleeRadius: 7,
  },

  // Rune-carved boulders. Sizes are base radii in metres; `cards` is how many
  // rune marks each stone wears. The marks are additive patches and one halo
  // sprite, never a real light. `sink` is the centre height as a fraction of
  // the radius, so the rest of the stone stays buried; `skin` is how far a
  // mark sits above the stone, as a fraction of the radius.
  glyphRocks: {
    sizes: { huge: 6.2, large: 3.2, medium: 1.9, small: 1.1 },
    cards: { huge: 7, large: 5, medium: 4, small: 3 },
    sink: 0.55,
    skin: 0.015,
    haloScale: 2.4,
    haloOpacity: 0.42,
    pulseRate: 0.9,
    pulseMin: 0.4,
    driftRate: 1.3,
  },

  // The farmstead. `clear` keeps the forest props off the whole property.
  // Every timing is in seconds; a farm entry in WorldData can override its
  // animal counts, its production rates and its field times.
  farm: {
    clear: 34,
    gateRange: 22,
    shift: { start: 6, end: 18 },
    walk: 2.15,
    idle: 2.0,
    feedCooldown: 16,
    milkEvery: 18,
    milkAmount: 2,
    eggEvery: 11,
    eggCap: 8,
    eggCollectAt: 2,
    laundryEvery: 26,
    work: { milk: 4.5, feed: 3.2, plow: 6.5, sow: 3.2, harvest: 5.5, eggs: 4, laundry: 5 },
    field: { w: 18, d: 9, rows: 6, cols: 14, sprout: 18, grow: 26, stubble: 12, yield: 24 },
    animals: { cows: 2, pigs: 3, sheep: 4, chickens: 6, ducks: 3, horses: 2 },
  },

  // The four working resource sites. A site levels its own ground, builds a
  // themed workplace and keeps one worker on shift from 6 AM to 6 PM. Each
  // completed cycle deposits its resource into the shared ledger.
  resourceSite: {
    shift: { start: 6, end: 18 },
    kinds: {
      mine: { resource: 'ore', label: 'Mining Camp', worker: 'Miner', cycle: 6, yield: 1, clear: 20, variant: 0, female: false },
      trapper: { resource: 'pelts', label: 'Trapping Camp', worker: 'Trapper', cycle: 8, yield: 1, clear: 18, variant: 1, female: true },
      smokehouse: { resource: 'meat', label: 'Smokehouse', worker: 'Smoker', cycle: 7, yield: 1, clear: 16, variant: 2, female: false },
      fishhouse: { resource: 'fish', label: 'Fish House', worker: 'Fisher', cycle: 5, yield: 1, clear: 16, variant: 0, female: true },
    },
  },

  // Camp economy. Every camp needs all four resources. Its demand per minute
  // is baseDemandPerMinute × the camp's own multiplier (WorldData). Camp needs
  // are continuous; site supply runs only on the day shift. The base rates aim
  // total demand just under the full-day average supply, so stores build by
  // day, fall by night, and the camps still feel pressure when stock runs low.
  economy: {
    // The base rates are shared by all 13 settlements: Hollowbark, the 8 wild
    // camps and the 4 human villages. Camp multipliers add up to about
    // 12.5 / 11.4 / 14.2 / 11.25 weights for ore / pelts / meat / fish, so the
    // full-day supply stays a little above demand for every resource.
    baseDemandPerMinute: { ore: 0.36, pelts: 0.31, meat: 0.28, fish: 0.47 },
    demandWindow: 60, // seconds of demand used for the "met" share
    shipmentLogMax: 24,
    lotMax: 400, // safety cap on unshipped production lots per resource
    spirit: { start: 65, min: 0, max: 100, metGain: 0.5, missedLoss: 1.2 },
  },

  // Lakes are shallow enough to wade in. Fish stock starts full, recovers
  // slowly, and each fish house takes one fish per cycle from its lake.
  lakes: {
    drop: 0.35, // water surface below the old ground height
    bank: 0.16, // dry bank above the water line
    shelfWidth: 11, // metres of bank blended into the surrounding ground
    defaultDepth: 0.95,
    defaultFishMax: 32,
    defaultFishRegen: 0.12,
  },

  // The camp crew. Everything a worker does is timed from here, so the whole
  // crew's pace is one edit. Rates are tuned so the mill eats logs about as
  // fast as two fellers can cut them: nobody has to stand around.
  workers: {
    walk: 2.55,
    carry: 2.05,
    chopCycle: 0.72, // seconds per axe swing
    hits: 5, // swings to drop a tree
    grab: 0.45,
    feed: 0.5,
    load: 0.7, // planks loaded onto the cart
    unload: 0.45,
    millQueueMax: 2, // logs the saw can be holding at once
    animDistance: 70, // past this the models animate at a fraction of the rate
    animFarRate: 8, // animation updates per second when far away
    // The crew's day. Outside these hours they walk to the bunkhouse and are
    // hidden inside it, which costs nothing per frame until dawn.
    shift: { start: 6, end: 18 },
  },

  // The lantern the bard carries. Base point-light numbers at radius 1; a
  // type's radius stat scales the distance and the intensity (radius²), so a
  // bigger pool keeps the same brightness at its edge. Types live in
  // systems/LanternData.js.
  lantern: {
    color: '#ffc073',
    intensity: 11,
    distance: 21,
    // Night factor at which the lamp starts and finishes lighting up.
    onFrom: 0.4,
    onTo: 0.85,
    // How fast a douse / relight / type swap fades, so nothing pops.
    toggleRate: 6,
    // How far away a placed lantern can be clicked.
    pickRange: 38,
    // Placed lanterns are glow decals, never real lights (render/LanternField).
    // They follow the carried lamp's dusk curve: dark by day, on at night.
    placed: {
      glowSize: 4.6,
      glassUnlit: 0.12,
    },
  },

  camera: {
    fov: 62,
    near: 0.1,
    far: 900,
    minDistance: 3.1,
    maxDistance: 26,
    startDistance: 9.5,
    minPitch: -0.3,
    maxPitch: 1.22,
    startPitch: 0.34,
    sensitivity: 0.0032,
    zoomStep: 0.018,
    distanceDamping: 14,
    // Numpad 0's pull toward her heading. A spring: the lens starts from rest
    // and settles in about half a second, with no frame that jumps the view.
    recentreStiffness: 70,
    recentreDamping: 17,
    // How long numpad 0 keeps re-aiming at her back. It covers the carry that
    // rounds her curve off, then stops, so it never steers after her.
    recentreMaxTime: 1.1,
    height: 1.55,
    wallMargin: 0.55,
    // The camera's room profile. It blends in while the player is inside the
    // bunkhouse so the roof can stay on: a lower focus, a short reach, a
    // capped pitch and a ceiling clamp keep the view under the eaves.
    indoor: {
      focusHeight: 1.2,
      reach: 2.2,
      maxPitch: 0.3,
      blendRate: 10,
      margin: 0.12,
    },
    // The castle rooms are larger than the bunkhouse, so they use a wider
    // room profile. Walls, ceilings and floors still clamp the lens.
    halls: {
      focusHeight: 1.3,
      reach: 4.6,
      maxPitch: 0.42,
    },
  },

  // Click-to-target. Pick radius is deliberately generous: the skitterling is
  // small and moving fast, and missing a click feels like a bug.
  targeting: {
    maxDistance: 95,
    pickScale: 1.15,
  },

  // Movement bindings are data so remapping is a one-line edit. Numpad
  // 8/5/4/6 is the classic cluster; "back" is 5, and Numpad 1-3 are left
  // unbound so the numpad is purely a movement pad.
  controls: {
    forward: ['KeyW', 'Numpad8'],
    back: ['KeyS', 'Numpad5'],
    left: ['KeyA', 'Numpad4'],
    right: ['KeyD', 'Numpad6'],
    jump: ['Space'],
    // Numpad 0 snaps the lens to look where she faces, for kiting on the pad.
    lookAhead: ['Numpad0'],
    // Chorded mouse buttons: holding both moves forward while the cursor stays
    // free. Drag one button on its own and the chord never starts.
    forwardMouse: [0, 2],
    // Maximum gap in milliseconds between two presses of a forward key for
    // the second press to read as a double tap (it toggles autorun).
    doubleTapWindow: 300,
    // Song-bar slots. Keys belong to the slot, not the song, so rearranging the
    // bar never moves a key out from under your fingers. Ten slots: 1–9 and 0.
    songSlots: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'],
  },

  player: {
    // Shown in the player frame. Identity, not a class.
    name: 'Wren',
    radius: 0.42,
    eyeHeight: 1.6,
    speed: 5.6,
    acceleration: 26,
    turnRate: 14,
    // 7.4 m/s under 19 m/s² gravity clears a 1.02 m fence with room to spare.
    jumpVelocity: 7.4,
    gravity: 19,
    vitalityMax: 100,
    regenDelay: 6,
    downedDuration: 3.2,
    damageCooldown: 0.35,
  },

  // Song timing is deliberately tuned to the twist ladder:
  //   duration / castTime = 5.0, so five songs can be held only with
  //   zero slack, four comfortably, three with room to breathe.
  songs: {
    castTime: 2.8,
    duration: 14,
    twistDisplayMax: 5,
  },

  // The damage pipeline's tuning. See systems/Damage.js.
  combat: {
    mitigationConstant: 60, // resistance 60 = exactly 50% mitigation
    variance: 0.1, // ±10% roll on every hit
    critMultiplier: 1.75, // default when an attacker has none
    minimumDamage: 1,
    corpseTime: 1.5, // seconds a body lies there before it sinks
  },

  // Camp wars: relations between the wild tribes. Every pair has one shared
  // ally level from minLevel to maxLevel. The level picks the state: ally at
  // or above allyAt, enemy at or below enemyAt, neutral in between. Starting
  // pairs are random within the bands. Aid is a small generic supply stock:
  // every interval each camp gains produce, up to cap, and an allied camp
  // with at least reserve + give sends give to an ally that has less and has
  // room. Neutral and enemy camps never help each other.
  campWars: {
    minLevel: -100,
    maxLevel: 100,
    allyAt: 40,
    enemyAt: -40,
    startWeights: { ally: 0.3, neutral: 0.4, enemy: 0.3 },
    startBands: { ally: [40, 85], neutral: [-20, 20], enemy: [-85, -40] },
    sightRadiusMult: 1, // times the member's own aggro radius
    checkInterval: 0.25, // seconds between rival target checks
    breakDistance: 55, // rivals stop chasing beyond this gap, in metres
    chaseLeash: 45, // camp members stay this close to home while at war
    aid: {
      interval: 8, // seconds per supply tick
      produce: 1,
      cap: 10,
      startMax: 5,
      reserve: 3,
      give: 2,
      logMax: 20,
    },
  },

  // Experience. A level hands back one attribute point, spent on the
  // character sheet. A kill pays xp derived from health, danger and behaviour
  // tags (systems/EnemyXp.js); a camp whose whole roster of raiders is down
  // at once pays the clear bonus as well. The curve is baseXp * level^curve,
  // so early levels are cheap and later ones are not.
  progression: {
    baseXp: 90,
    curve: 1.3,
    maxLevel: 60,
    campClearBonus: 100,
    enemyXp: {
      healthDivisor: 4, // base kill xp is vitalityMax / healthDivisor
      // Behaviour-tag shares. They add together before the single multiply;
      // tags not listed here are cosmetic. Negative shares are allowed.
      tags: {
        ranged: 0.1,
        shielded: 0.15,
        splitter: 0.2,
        healer: 0.25,
        summoner: 0.3,
      },
      // Any of these tags makes the enemy pay 0 xp, whatever its stats.
      zeroTags: ['training', 'summoned'],
      // Rank bands are labels and a design check, never xp inputs. The HUD
      // shows the rank name; a dev warning fires when a ranked kill falls
      // outside its band. Special mobs and critters use labels outside this
      // table.
      ranks: {
        harmless: { min: 0, max: 0 },
        minion: { min: 8, max: 10 },
        standard: { min: 12, max: 18 },
        veteran: { min: 22, max: 30 },
        elite: { min: 40, max: 60 },
        boss: { min: 80, max: 120 },
      },
    },
  },

  // The traveller. One person on the vale's road, with no camp and no post,
  // who is always a step faster than the bard. Every mob that dies feeds its
  // vitality pool; every wild camp that is cowed teaches it a trait. Nothing
  // shows while it is dormant: it never grows, and nothing on the HUD says a
  // word about what is being built.
  herald: {
    baseVitality: 100, // the bard's own starting vitality: it is only a person
    hpPerKill: 5, // every mob death feeds the pool
    campClearHp: 40, // a cowed camp feeds it more
    fleeSpeed: 9.6, // floor sprint, so it outruns her before she spends points
    fleeLead: 1.25, // ...and it stays this much faster than she is, always
    waryRadius: 26, // paces at which it stops its errands and leaves
    cruise: 5, // its walking pace when nobody is near
    roamRadius: 150, // it walks the whole vale, not one camp's ground
    awakeName: 'The First Song',
    // The fight does not open yet. When the trigger is chosen, write it in
    // Herald.shouldAwaken() and set this to true.
    canAwaken: false,
  },

  // Poise is the damage a hit must deal to break a cast: 8 + the bard's
  // poise. A grubber shrugs off little, a skitterling is easy to break, and
  // a brute's blow breaks any song. No player interrupt exists yet.
  enemies: {
    grubber: {
      name: 'Mossback Grubber',
      con: '#9fae94',
      rank: 'standard',
      danger: 1,
      tags: [],
      vitalityMax: 55,
      armor: 8,
      warding: 2,
      power: 0,
      critChance: 0.03,
      poise: 6,
      respawn: 45,
      speed: 3.2,
      aggroRadius: 11,
      attackRange: 2.2,
      attackCooldown: 2.4,
      windup: 0.8,
      damage: 7,
      leash: 95,
      wanderRadius: 6,
      wanderSpeed: 1.2,
      turnRate: 2.6,
      radius: 0.85,
      scale: 1,
    },
    skitterling: {
      name: 'Skitterling',
      con: '#e6d072',
      rank: 'minion',
      danger: 0.9,
      tags: [],
      vitalityMax: 40,
      armor: 4,
      warding: 4,
      power: 0.05,
      critChance: 0.15,
      poise: 3,
      respawn: 40,
      speed: 6.9,
      aggroRadius: 22,
      attackRange: 2.0,
      attackCooldown: 1.5,
      windup: 0.38,
      damage: 5,
      leash: 120,
      wanderRadius: 9,
      wanderSpeed: 3.4,
      turnRate: 6,
      radius: 0.6,
      scale: 1,
    },
    // The training scarecrow. It never moves, never fights back and never
    // dies, so a song can be measured against it without a mob wandering out
    // of range or a stray crit ending the test. `static` is read by Enemy.
    dummy: {
      name: 'Strawscare',
      con: '#c9bda2',
      rank: 'harmless',
      danger: 0,
      // A training target: the `training` tag zeroes its xp.
      tags: ['training'],
      vitalityMax: 9999,
      armor: 0,
      warding: 0,
      power: 0,
      critChance: 0,
      poise: 99,
      respawn: 2,
      speed: 0,
      aggroRadius: 0,
      attackRange: 0,
      attackCooldown: 1,
      windup: 1,
      damage: 0,
      leash: 0,
      wanderRadius: 0,
      wanderSpeed: 0,
      turnRate: 0,
      radius: 0.6,
      scale: 1,
      static: true,
    },
    brute: {
      name: 'Stonehide Brute',
      con: '#d9614f',
      rank: 'elite',
      danger: 1.33,
      tags: [],
      vitalityMax: 120,
      armor: 18,
      warding: 10,
      power: 0.15,
      critChance: 0.08,
      poise: 12,
      respawn: 70,
      speed: 5.4,
      aggroRadius: 15,
      attackRange: 3.1,
      attackCooldown: 2.9,
      windup: 1.1,
      damage: 19,
      leash: 110,
      wanderRadius: 5,
      wanderSpeed: 1.4,
      turnRate: 1.7,
      radius: 1.45,
      scale: 1,
    },
    // The Thornclaw: a wild tribe of the vale's west woods, out for no one but
    // themselves. A raider reads like a grubber gone lean and armed; the
    // tribesman is the camp's own folk, fewer of them and lighter armed.
    // `pack` names the camp whose raiders wander together (EnemyManager makes
    // packs of three); tribesmen do not carry it, so each keeps its own work.
    raider: {
      name: 'Thornclaw Raider',
      con: '#c98a5a',
      rank: 'standard',
      danger: 0.9,
      tags: [],
      vitalityMax: 70,
      armor: 10,
      warding: 3,
      power: 0.04,
      critChance: 0.07,
      poise: 7,
      respawn: 55,
      speed: 4.4,
      aggroRadius: 15,
      attackRange: 2.4,
      attackCooldown: 2.2,
      windup: 0.7,
      damage: 11,
      leash: 70,
      pack: 'thornclaw',
      wanderRadius: 8.5,
      wanderSpeed: 1.7,
      turnRate: 3.4,
      radius: 0.72,
      scale: 1,
    },
    tribesman: {
      name: 'Thornclaw Tribesman',
      con: '#b8a47e',
      rank: 'standard',
      danger: 1.05,
      tags: [],
      vitalityMax: 45,
      armor: 4,
      warding: 2,
      power: 0,
      critChance: 0.03,
      poise: 4,
      respawn: 50,
      speed: 3.6,
      aggroRadius: 12,
      attackRange: 2.1,
      attackCooldown: 2.6,
      windup: 0.85,
      damage: 6,
      leash: 45,
      wanderRadius: 3.2,
      wanderSpeed: 1.1,
      turnRate: 2.6,
      radius: 0.6,
      scale: 1,
    },
    // The traveller: a person of the bard's size on the vale's road. `flees`
    // says it never fights while dormant; `dormant` says nothing lands on it —
    // no slow, no calm, no poison, no damage. `Herald` owns the pool behind
    // its vitality, so nothing here ever changes.
    herald: {
      name: 'A Traveller',
      con: '#b8a47e',
      rank: 'special',
      // No bounty: the traveller is not a kill target.
      danger: 0,
      tags: [],
      vitalityMax: 100,
      armor: 12,
      warding: 8,
      power: 0.08,
      critChance: 0.1,
      poise: 8,
      respawn: 30,
      speed: 5,
      aggroRadius: 14,
      attackRange: 2.4,
      attackCooldown: 2,
      windup: 0.6,
      damage: 12,
      leash: 420,
      wanderRadius: 0,
      wanderSpeed: 1.6,
      turnRate: 8,
      radius: 0.5,
      scale: 1,
      dormant: true,
      flees: true,
    },
  },
};
