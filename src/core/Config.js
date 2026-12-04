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
    fogNear: 75,
    fogFar: 310,
    sunColor: '#fff1d6',
    hemiSky: '#b8d2de',
    hemiGround: '#4c5a3a',
    sunIntensity: 1.9,
    hemiIntensity: 1.05,
    shadowExtent: 42,
    shadowMapSize: 2048,
  },

  // World time. dayLength is real seconds for one 24-hour day; speed scales it
  // (0 freezes the clock). The look of each hour lives in systems/DayData.js.
  time: {
    dayLength: 480,
    startHour: 7.5,
    speed: 1,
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
    height: 1.55,
    wallMargin: 0.55,
    // The camera's room profile. It blends in while the player is inside the
    // bunkhouse so the roof can stay on: a lower focus, a short reach, a
    // capped pitch and a ceiling clamp keep the view under the eaves.
    indoor: {
      focusHeight: 1.2,
      reach: 2.2,
      maxPitch: 0.3,
      blendRate: 9,
      margin: 0.12,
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
    jumpVelocity: 5.4,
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

  // Poise is the damage a hit must deal to break a cast: 8 + the bard's
  // poise. A grubber shrugs off little, a skitterling is easy to break, and
  // a brute's blow breaks any song. No player interrupt exists yet.
  enemies: {
    grubber: {
      name: 'Mossback Grubber',
      con: '#9fae94',
      level: 'trivial',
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
      level: 'dangerous',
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
      level: 'harmless',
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
      level: 'deadly',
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
  },
};
