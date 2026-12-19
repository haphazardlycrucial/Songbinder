/**
 * WorldEventData — the world event database.
 *
 * This file is the one place to read and edit world events. Every event is a
 * plain object with the same shape, and every trigger and effect has a short
 * English `text` line that the World Events panel shows verbatim.
 *
 * HOW AN EVENT WORKS
 *   1. Every event starts dormant ("Waiting").
 *   2. WorldEvents checks its trigger while the game runs.
 *   3. When the trigger is true, the event fires and runs its effects.
 *   4. An event with `durationDays` stays Active for that many world days.
 *      Temporary effects (needs, work speed) are undone when it ends.
 *   5. Then the event cools down for `cooldownDays`, or finishes if `once`.
 *
 * TARGETS (what an event is about)
 *   { kind: 'world',  label: 'Whole vale' }
 *   { kind: 'player', label: 'You' }
 *   { kind: 'camp',   key: 'ashfang', label: 'Ashfang Camp' }   one wild camp
 *   { kind: 'camps',  label: 'All 8 wild camps' }               wild camps as a group
 *   { kind: 'village', key: 'millbrook', label: 'Millbrook' }  one village
 *   { kind: 'villages', label: 'All 4 villages' }               villages as a group
 *   A settlement key can be any camp or village in WorldData, including Hollowbark.
 *
 * TRIGGER BLOCKS (mix them with match: 'all' or match: 'any')
 *   storeEmptyOfAny                      at least one resource in the store is 0
 *   unmetAtLeast { total }               total missed requests since the start
 *   calendar { dayAtLeast, hourFrom, hourTo }   a day and a time window
 *   hours { from, to }                   a time window that repeats every day
 *   season { season, phase, exact }      a season id (or list), month name, or
 *                                        phase ('early' | 'core' | 'late');
 *                                        exact: true skips the two-week overlap
 *   playerVitalityBelow { below }        the bard is below a vitality value
 *   singingNearVillage { radius }        the bard starts a song near a village
 *   shortageFor { settlement, kind, days }  no delivery for X days after a miss
 *   lakeFishBelow { lake, below }        a lake holds fewer fish than a number
 *   enemyPairsAtLeast { count }          wild-camp pairs that are enemies
 *   spiritAtLeast / spiritBelow { settlement, value }
 *
 * EFFECT BLOCKS
 *   addResource { kind, amount }         add to the shared vale store ('all' for every kind)
 *   takeResource { kind, amount }        take up to this amount from the store
 *   adjustSpirit { settlement, delta }   change spirit; settlement can be 'all',
 *                                        'villages', 'wildCamps', 'nearbyVillage' or a key
 *   adjustRelation { settlement, delta } change one wild camp's ally level with every other
 *   adjustAllRelations { delta }         change every wild-camp pair's ally level
 *   needModifier { rules }               temporary demand multiplier; rules use
 *                                        { settlements, kinds, mult }
 *   siteSpeed { site, mult }             temporary work speed for one resource site
 *   healPlayer { amount }                restore vitality up to the bard's maximum
 *
 * DURATION
 *   durationDays=0  effects happen at once.
 *   durationDays>0  event stays Active for that many days; needModifier and
 *                   siteSpeed changes are undone when it ends.
 *   cooldownDays    wait before this event can fire again (ignored if once).
 *
 * A day is one full DayCycle day (CONFIG.time.dayLength, 8 real minutes at speed 1).
 */

export const EVENT_CATEGORIES = [
  { id: 'all', name: 'All', hint: 'Every event in the vale' },
  { id: 'global', name: 'Global', hint: 'Events that touch the whole vale' },
  { id: 'player', name: 'Player', hint: 'Events aimed at the bard' },
  { id: 'camp', name: 'Camps', hint: 'Wild camps, feuds and shortages' },
  { id: 'village', name: 'Villages', hint: 'Human villages and their people' },
];

export const WORLD_EVENTS = [
  /* ---- Global ---------------------------------------------------------- */
  {
    id: 'bumper_harvest',
    name: 'Bumper Harvest',
    category: 'global',
    target: { kind: 'world', label: 'Whole vale' },
    summary: 'A hard stretch wakes the vale’s old habit of sharing. Extra goods fill the store and lift every settlement.',
    trigger: {
      text: 'The vale store holds 0 of at least one resource, and at least 6 requests have been missed.',
      match: 'all',
      conditions: [
        { type: 'storeEmptyOfAny' },
        { type: 'unmetAtLeast', total: 6 },
      ],
    },
    effects: [
      { text: 'The vale store gains 6 ore, 6 pelts, 6 meat and 6 fish.', type: 'addResource', kind: 'all', amount: 6 },
      { text: 'Every camp and village gains 3 spirit.', type: 'adjustSpirit', settlement: 'all', delta: 3 },
    ],
    durationDays: 0,
    cooldownDays: 2,
    once: false,
    tone: 'calm',
    announce: 'Bumper Harvest: the stores fill and spirits rise across the vale.',
    notes: 'A safety valve against early shortages. It can repeat, but not more than once every 2 days.',
  },
  {
    id: 'midsummer_fair',
    name: 'Midsummer Fair',
    category: 'global',
    target: { kind: 'villages', label: 'All villages' },
    summary: 'The villages and the kingdom keep the longest day with a fair. Spirits rise and bellies are full, so needs ease for a day.',
    trigger: {
      text: 'At noon (11:30 AM to 12:30 PM) on or after Day 3.',
      match: 'all',
      conditions: [
        { type: 'calendar', dayAtLeast: 3, hourFrom: 11.5, hourTo: 12.5 },
      ],
    },
    effects: [
      { text: 'Every village and the kingdom gains 10 spirit.', type: 'adjustSpirit', settlement: 'villages', delta: 10 },
      {
        text: 'For 1 day, every village asks for 20% less ore, pelts, meat and fish.',
        type: 'needModifier',
        rules: [{ settlements: 'villages', kinds: 'all', mult: 0.8 }],
      },
    ],
    durationDays: 1,
    cooldownDays: 0,
    once: true,
    tone: 'calm',
    announce: 'Midsummer Fair begins: village spirits rise and village needs ease for a day.',
    endText: 'Midsummer Fair ends; village needs return to normal.',
    notes: 'A calendar event. It tests the day clock trigger and a village-wide temporary demand change.',
  },

  /* ---- Player ---------------------------------------------------------- */
  {
    id: 'second_wind',
    name: 'Second Wind',
    category: 'player',
    target: { kind: 'player', label: 'You' },
    summary: 'A second wind finds the bard when she is close to falling.',
    trigger: {
      text: 'Your vitality falls below 30, and you are not downed.',
      match: 'all',
      conditions: [
        { type: 'playerVitalityBelow', below: 30, notDowned: true },
      ],
    },
    effects: [
      { text: 'You recover 35 vitality.', type: 'healPlayer', amount: 35 },
    ],
    durationDays: 0,
    cooldownDays: 1,
    once: false,
    tone: 'calm',
    announce: 'Second Wind: you recover 35 vitality.',
    notes: 'The 1-day cooldown stops it from firing twice in one fight.',
  },
  {
    id: 'song_at_village_gate',
    name: 'Song at the Village Gate',
    category: 'player',
    target: { kind: 'player', label: 'You, near a village' },
    summary: 'A song sung among the houses lifts the village and steadies the bard.',
    trigger: {
      text: 'You start a song within 30 metres of any human village.',
      match: 'all',
      conditions: [
        { type: 'singingNearVillage', radius: 30 },
      ],
    },
    effects: [
      { text: 'The nearest village gains 6 spirit.', type: 'adjustSpirit', settlement: 'nearbyVillage', radius: 30, delta: 6 },
      { text: 'You recover 12 vitality.', type: 'healPlayer', amount: 12 },
    ],
    durationDays: 0,
    cooldownDays: 0.25,
    once: false,
    tone: 'calm',
    announce: 'Your song carries through the village; spirits lift.',
    notes: 'Rewards playing music near people. The cooldown is 6 hours (a quarter of a day).',
  },

  /* ---- Camps ----------------------------------------------------------- */
  {
    id: 'ashfang_forge_hunger',
    name: 'Ashfang’s Forge Hunger',
    category: 'camp',
    target: { kind: 'camp', key: 'ashfang', label: 'Ashfang Camp' },
    summary: 'An empty forge makes Ashfang look for someone to blame and something to take.',
    trigger: {
      text: 'After Ashfang Camp misses an ore request, Ashfang receives no ore for 1 full day.',
      match: 'all',
      conditions: [
        { type: 'shortageFor', settlement: 'ashfang', kind: 'ore', days: 1 },
      ],
    },
    effects: [
      { text: 'Ashfang loses 20 ally level with every other wild camp.', type: 'adjustRelation', settlement: 'ashfang', against: 'wildCamps', delta: -20 },
      { text: 'Ashfang seizes up to 4 ore from the vale store.', type: 'takeResource', kind: 'ore', amount: 4 },
    ],
    durationDays: 0,
    cooldownDays: 2,
    once: false,
    tone: 'aggro',
    announce: 'Ashfang’s forge runs dry; it turns on its neighbors and seizes ore.',
    notes: 'The shortage example. Camps share one vale store, so “seizes ore” takes from that store. A later warband order can replace the relation loss with a march on enemy camps.',
  },
  {
    id: 'tidecall_empty_nets',
    name: 'Tidecall’s Empty Nets',
    category: 'camp',
    target: { kind: 'camp', key: 'tidecall', label: 'Tidecall Camp' },
    summary: 'When Heron Lake runs thin, Tidecall turns from fishing to hunting while the fish house slows.',
    trigger: {
      text: 'Heron Lake holds fewer than 12 fish.',
      match: 'all',
      conditions: [
        { type: 'lakeFishBelow', lake: 'heron', below: 12 },
      ],
    },
    effects: [
      {
        text: 'For 1 day, Tidecall needs 40% less fish and 40% more meat.',
        type: 'needModifier',
        rules: [
          { settlements: 'tidecall', kinds: ['fish'], mult: 0.6 },
          { settlements: 'tidecall', kinds: ['meat'], mult: 1.4 },
        ],
      },
      { text: 'For 1 day, Heron Fish House works at half speed.', type: 'siteSpeed', site: 'heronfish', mult: 0.5 },
    ],
    durationDays: 1,
    cooldownDays: 2,
    once: false,
    tone: 'warn',
    announce: 'Heron Lake runs low; Tidecall hunts more and its fish house slows for a day.',
    endText: 'Tidecall’s nets mend and Heron Fish House returns to full speed.',
    notes: 'Heron Lake starts at 48 fish and loses 1 per fish-house cycle. The 12-fish floor leaves a reserve so the lake can recover.',
  },
  {
    id: 'war_weariness',
    name: 'War Weariness',
    category: 'camp',
    target: { kind: 'camps', label: 'All 8 wild camps' },
    summary: 'Too many feuds at once wear the wild camps down. Old quarrels cool and temper rises.',
    trigger: {
      text: 'At least 12 of the 28 wild-camp pairs are enemies at the same time.',
      match: 'all',
      conditions: [
        { type: 'enemyPairsAtLeast', count: 12 },
      ],
    },
    effects: [
      { text: 'Every pair of wild camps gains 15 ally level.', type: 'adjustAllRelations', delta: 15 },
      { text: 'Every wild camp gains 3 spirit.', type: 'adjustSpirit', settlement: 'wildCamps', delta: 3 },
    ],
    durationDays: 0,
    cooldownDays: 2,
    once: false,
    tone: 'calm',
    announce: 'War Weariness: the wild camps have too many feuds and soften toward each other.',
    notes: 'Starting pairings are random, so in some worlds this fires early and in others only after events stir feuds.',
  },
  {
    id: 'mothveil_lantern_night',
    name: 'Mothveil’s Lantern Night',
    category: 'camp',
    target: { kind: 'camp', key: 'mothveil', label: 'Mothveil Camp' },
    summary: 'Mothveil hangs its lamps at night and old friendships warm in the glow.',
    trigger: {
      text: 'At night (8:30 PM to 5:00 AM), Mothveil Camp has at least 60 spirit.',
      match: 'all',
      conditions: [
        { type: 'hours', from: 20.5, to: 5 },
        { type: 'spiritAtLeast', settlement: 'mothveil', value: 60 },
      ],
    },
    effects: [
      { text: 'Mothveil gains 6 spirit.', type: 'adjustSpirit', settlement: 'mothveil', delta: 6 },
      { text: 'Mothveil gains 10 ally level with every other wild camp.', type: 'adjustRelation', settlement: 'mothveil', against: 'wildCamps', delta: 10 },
    ],
    durationDays: 0,
    cooldownDays: 1,
    once: false,
    tone: 'calm',
    announce: 'Mothveil lights its lanterns; its neighbors warm to the camp.',
    notes: 'A nightly tribe event. It waits for night and repeats after one full day.',
  },

  /* ---- Villages -------------------------------------------------------- */
  {
    id: 'millbrook_lean_winter',
    name: 'Millbrook’s Lean Winter',
    category: 'village',
    target: { kind: 'village', key: 'millbrook', label: 'Millbrook' },
    summary: 'When Millbrook loses heart, it asks for less and makes do with what it has.',
    trigger: {
      text: 'Millbrook’s spirit falls below 35.',
      match: 'all',
      conditions: [
        { type: 'spiritBelow', settlement: 'millbrook', value: 35 },
      ],
    },
    effects: [
      { text: 'Millbrook gains 5 spirit as the village rallies.', type: 'adjustSpirit', settlement: 'millbrook', delta: 5 },
      {
        text: 'For 1 day, Millbrook needs 30% less ore, pelts, meat and fish.',
        type: 'needModifier',
        rules: [{ settlements: 'millbrook', kinds: 'all', mult: 0.7 }],
      },
    ],
    durationDays: 1,
    cooldownDays: 2,
    once: false,
    tone: 'warn',
    announce: 'Millbrook’s lean winter begins: needs ease for a day and the village rallies.',
    endText: 'Millbrook’s lean winter ends; its needs return to normal.',
    notes: 'A survival response. Lower needs reduce pressure on the store until spirit recovers.',
  },
  {
    id: 'aldergate_market_day',
    name: 'Aldergate Market Day',
    category: 'village',
    target: { kind: 'village', key: 'aldergate', label: 'Aldergate' },
    summary: 'A busy market day lifts Aldergate’s mood and raises its appetite for goods.',
    trigger: {
      text: 'At noon (11:30 AM to 12:30 PM), Aldergate has at least 50 spirit.',
      match: 'all',
      conditions: [
        { type: 'hours', from: 11.5, to: 12.5 },
        { type: 'spiritAtLeast', settlement: 'aldergate', value: 50 },
      ],
    },
    effects: [
      { text: 'Aldergate gains 8 spirit.', type: 'adjustSpirit', settlement: 'aldergate', delta: 8 },
      {
        text: 'For 1 day, Aldergate needs 30% more ore, pelts, meat and fish.',
        type: 'needModifier',
        rules: [{ settlements: 'aldergate', kinds: 'all', mult: 1.3 }],
      },
    ],
    durationDays: 1,
    cooldownDays: 2,
    once: false,
    tone: 'calm',
    announce: 'Aldergate’s market day begins: spirits rise and trade booms for a day.',
    endText: 'Aldergate’s market day ends; its needs return to normal.',
    notes: 'A demand-side village event. It draws more stock from the shared store for one day.',
  },
];

export const WORLD_EVENT_BY_ID = new Map(WORLD_EVENTS.map((event) => [event.id, event]));
