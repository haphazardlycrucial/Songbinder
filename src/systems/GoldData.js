/**
 * GoldData — the tables of the vale's gold economy.
 *
 * The vale has one currency: gold. Every settlement (the logging camp, the
 * three human villages, the kingdom and the eight wild camps) owns a chest.
 * Every resident owns a purse. A resident's station (who and what they are)
 * sets their daily wage, their starting purse and the basket of goods they buy
 * at the market. Goods have one posted price each, and every purchase in the
 * vale is paid in gold at that price.
 *
 * The numbers here are the setup the simulations in scripts/gold-sim.mjs chose
 * (54 setups, 60 game days each, then a 120-day check): base prices, chests
 * that keep three days of need, 75% starting purses and a half levy.
 * That setup kept every chest funded, paid every wage, kept every basket
 * affordable late in the run, and held total gold steady.
 */

/** The four goods traded in the vale, with their posted price in gold. */
export const GOLD_GOODS = [
  { id: 'ore', name: 'Ore', price: 6 },
  { id: 'pelts', name: 'Pelts', price: 9 },
  { id: 'meat', name: 'Smoked Meat', price: 5 },
  { id: 'fish', name: 'Fish', price: 4 },
];

/**
 * Stations: what a person is in the gold economy.
 *  wage   gold paid at dawn each day by the person's settlement
 *  cycle  days between market visits (one basket is bought per visit)
 *  purse  gold the person starts with; they spend any gold above this at market
 *  basket goods bought on each market visit (one basket per visit)
 */
export const GOLD_STATIONS = {
  royal: { label: 'Royalty', wage: 166, cycle: 1, purse: 400, basket: { pelts: 8, meat: 8, ore: 5, fish: 6 } },
  noble: { label: 'Noble', wage: 29, cycle: 2, purse: 120, basket: { pelts: 3, meat: 3, ore: 2, fish: 1 } },
  merchant: { label: 'Merchant', wage: 21, cycle: 2, purse: 80, basket: { pelts: 2, meat: 2, ore: 1, fish: 2 } },
  officer: { label: 'Officer', wage: 12, cycle: 2, purse: 45, basket: { meat: 2, ore: 1, fish: 2 } },
  artisan: { label: 'Artisan', wage: 10, cycle: 3, purse: 30, basket: { meat: 3, fish: 2, ore: 1 } },
  commoner: { label: 'Farmer / Townsfolk', wage: 8, cycle: 3, purse: 24, basket: { fish: 3, meat: 1, ore: 1 } },
  laborer: { label: 'Laborer', wage: 6, cycle: 3, purse: 16, basket: { fish: 3, meat: 1 } },
  tribesfolk: { label: 'Tribesfolk', wage: 6, cycle: 3, purse: 16, basket: { meat: 2, fish: 2 } },
  raider: { label: 'Raider', wage: 7, cycle: 3, purse: 18, basket: { meat: 3, ore: 1 } },
  poor: { label: 'Poor', wage: 3, cycle: 3, purse: 6, basket: { fish: 2 } },
  child: { label: 'Child', wage: 1, cycle: 5, purse: 4, basket: { fish: 1 } },
  prisoner: { label: 'Prisoner', wage: 0, cycle: 0, purse: 0, basket: {} },
};

/** Kingdom roles → station. Counts must match systems/KingdomPeople.js. */
export const KINGDOM_STATIONS = {
  king: 'royal',
  queen: 'royal',
  royal_guard: 'officer',
  servant: 'laborer',
  cook: 'laborer',
  minstrel: 'artisan',
  nobleman: 'noble',
  noblewoman: 'noble',
  merchant: 'merchant',
  artisan: 'artisan',
  townsman: 'commoner',
  townswoman: 'commoner',
  poor_man: 'poor',
  poor_woman: 'poor',
  poor_child: 'child',
  stablehand: 'laborer',
  prisoner: 'prisoner',
};

export const KINGDOM_ROLE_COUNTS = {
  king: 1,
  queen: 1,
  royal_guard: 15,
  servant: 7,
  cook: 2,
  minstrel: 1,
  nobleman: 13,
  noblewoman: 15,
  merchant: 12,
  artisan: 12,
  townsman: 10,
  townswoman: 10,
  poor_man: 20,
  poor_woman: 20,
  poor_child: 18,
  stablehand: 3,
  prisoner: 4,
};

/** Villager roles → station. */
export const VILLAGER_STATIONS = {
  child: 'child',
  farmer: 'commoner',
  crafter: 'artisan',
  merchant: 'merchant',
  guard: 'officer',
  elder: 'commoner',
  noble: 'noble',
};

/** Wild camp roles → station (spawn `role`, or `type` when no role is set). */
export const TRIBE_STATIONS = {
  raider: 'raider',
  drum: 'tribesfolk',
  cook: 'tribesfolk',
  lookout: 'tribesfolk',
  hut: 'tribesfolk',
  tribesman: 'tribesfolk',
};

/** Logging camp crew roles → station. */
export const WORKER_STATIONS = {
  feller: 'laborer',
  miller: 'laborer',
};

/** How many people live in each village size (the Village builder uses this). */
export const VILLAGE_PEOPLE = {
  small: { child: 4, farmer: 6, crafter: 2, merchant: 1, guard: 1, elder: 2, noble: 0 },
  medium: { child: 8, farmer: 10, crafter: 6, merchant: 3, guard: 4, elder: 3, noble: 2 },
  large: { child: 14, farmer: 16, crafter: 14, merchant: 7, guard: 9, elder: 8, noble: 4 },
  gigantic: { child: 24, farmer: 24, crafter: 28, merchant: 16, guard: 22, elder: 14, noble: 8 },
};

/**
 * The setup the game runs with. Scripts copy and override pieces of this.
 *  prices       posted price in gold per unit of each good
 *  purseScale   multiplies every station's starting purse
 *  reserveDays  gold a settlement chest aims to keep = days of its daily need
 *  levyRate     share of a chest's gold above that target taken at dawn
 *  playerPurse  gold Wren starts with
 */
export const GOLD_SETUP = {
  prices: { ore: 6, pelts: 9, meat: 5, fish: 4 },
  purseScale: 0.75,
  reserveDays: 3,
  levyRate: 0.5,
  playerPurse: 25,
};

/** Gold a good costs under a setup. */
export function priceOf(setup, kind) {
  const p = setup.prices?.[kind];
  if (Number.isFinite(p)) return p;
  return GOLD_GOODS.find((g) => g.id === kind)?.price ?? 1;
}

/** Station for a role in a domain (kingdom, village, tribe, camp). */
export function stationFor(domain, role) {
  if (domain === 'kingdom') return KINGDOM_STATIONS[role] ?? 'laborer';
  if (domain === 'village') return VILLAGER_STATIONS[role] ?? 'commoner';
  if (domain === 'tribe') return TRIBE_STATIONS[role] ?? 'tribesfolk';
  return WORKER_STATIONS[role] ?? 'laborer';
}

/**
 * A plain roster built from WorldData alone (no scene): used by the
 * simulation script. The game builds its roster from the real people lists so
 * every purse belongs to someone you can see.
 */
export function rosterFromData(data) {
  const people = [];
  if (data.kingdom) {
    for (const [role, count] of Object.entries(KINGDOM_ROLE_COUNTS)) {
      for (let i = 0; i < count; i++) {
        people.push({ id: `kingdom:${role}:${i}`, settlement: data.kingdom.key, domain: 'kingdom', role });
      }
    }
  }
  for (const village of data.villages ?? []) {
    const plan = VILLAGE_PEOPLE[village.size] ?? VILLAGE_PEOPLE.medium;
    for (const [role, count] of Object.entries(plan)) {
      for (let i = 0; i < count; i++) {
        people.push({ id: `village:${village.key}:${role}:${i}`, settlement: village.key, domain: 'village', role });
      }
    }
  }
  for (const spawn of data.spawns ?? []) {
    if (!spawn.tribe) continue;
    people.push({
      id: `tribe:${spawn.id}`,
      settlement: spawn.tribe,
      domain: 'tribe',
      role: spawn.role ?? spawn.type,
    });
  }
  const crew = data.camp?.crew ?? ['feller', 'feller', 'miller'];
  crew.forEach((role, i) => {
    people.push({ id: `hollowbark:${role}:${i}`, settlement: 'hollowbark', domain: 'camp', role });
  });
  return people;
}
