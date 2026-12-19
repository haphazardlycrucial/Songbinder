/**
 * gold-sim.mjs — simulated tests for the gold economy.
 * Run: bun scripts/gold-sim.mjs   (or node scripts/gold-sim.mjs)
 *
 * No real time passes: the clock, production sites, CampEconomy and
 * GoldEconomy are advanced by hand over 60 game days (one day = 300 s). Each
 * setup changes the prices and the amount and spread of gold, then measures:
 *  - trade: share of store requests paid and shipped (gold misses count as lost)
 *  - market: share of residents' basket items they could afford
 *  - chests: lowest chest level (as a share of its target) and missed wages
 *  - gold supply: drift of total gold over the run
 *  - spread: how much gold sits in purses, and noble vs poor purses
 * The best-scoring setup is printed with its full distribution.
 */
import { EventBus } from '../src/core/EventBus.js';
import { CONFIG } from '../src/core/Config.js';
import { ResourceLedger } from '../src/systems/Resources.js';
import { CampEconomy } from '../src/systems/CampEconomy.js';
import { GoldEconomy } from '../src/systems/GoldEconomy.js';
import { GOLD_GOODS, GOLD_SETUP, rosterFromData } from '../src/systems/GoldData.js';
import { WORLD_DATA } from '../src/world/WorldData.js';

const DAYS = 60;
const DAY_LEN = CONFIG.time.dayLength;
const SHIFT = CONFIG.resourceSite.shift;
const DT = 1; // real seconds per step

const siteDefs = (WORLD_DATA.resourceSites ?? []).map((def) => ({
  def,
  cfg: CONFIG.resourceSite.kinds[def.kind],
}));
const makeSites = () =>
  siteDefs.map(({ def, cfg }) => ({ data: def, kind: def.kind, name: def.name, cfg, working: false }));

function pricesFor(scale) {
  const prices = {};
  for (const good of GOLD_GOODS) prices[good.id] = Math.round(good.price * scale * 10) / 10;
  return prices;
}

function simulate(scale, reserveDays, purseScale, levyRate, days = DAYS) {
  const bus = new EventBus();
  const resources = new ResourceLedger(bus);
  const economy = new CampEconomy(WORLD_DATA, makeSites(), resources, bus);
  const setup = { prices: pricesFor(scale), reserveDays, purseScale, levyRate };
  const gold = new GoldEconomy({ data: WORLD_DATA, bus, setup, people: rosterFromData(WORLD_DATA) });
  economy.attachGold(gold);

  const progress = siteDefs.map(() => 0);
  const minRatio = new Map(gold.settlements.map((s) => [s.key, 1]));
  let hours = CONFIG.time.startHour;
  const steps = Math.round((days * DAY_LEN) / DT);
  // Counters are also read two-thirds through, so the score sees the late-run
  // state (after any starting cushion has been spent or saved).
  const mark = Math.floor(steps * 0.66);
  const late = { requested: 0, met: 0, items: 0, missed: 0, set: false, samples: 0, purseShare: 0, noble: 0, poor: 0 };
  const readTrade = () => {
    let requested = 0;
    let met = 0;
    for (const kind of Object.keys(economy.requested)) {
      requested += economy.requested[kind];
      met += economy.met[kind];
    }
    return { requested, met };
  };
  for (let step = 0; step < steps; step++) {
    if (step === mark) {
      const t = readTrade();
      late.requested = t.requested;
      late.met = t.met;
      late.items = gold.stats.basketItems;
      late.missed = gold.stats.missedItems;
      late.set = true;
    }
    if (hours >= SHIFT.start && hours < SHIFT.end) {
      siteDefs.forEach(({ def, cfg }, i) => {
        progress[i] += DT;
        while (progress[i] >= cfg.cycle) {
          progress[i] -= cfg.cycle;
          resources.add(cfg.resource, cfg.yield, def.id);
        }
      });
    }
    economy.update(DT);
    gold.update(DT, hours);
    hours += (DT * 24) / DAY_LEN;
    if (hours >= 24) hours -= 24;
    if (step % 30 === 0) {
      for (const s of gold.settlements) {
        if (s.reserve <= 0) continue;
        const r = s.treasury / s.reserve;
        if (r < minRatio.get(s.key)) minRatio.set(s.key, r);
      }
      // Sample the spread of gold through the late run, at all hours of the day.
      if (step >= mark) {
        let purses = 0;
        let noble = 0;
        let nobleN = 0;
        let poor = 0;
        let poorN = 0;
        for (const p of gold.people) {
          purses += p.gold;
          if (p.station === 'noble') { noble += p.gold; nobleN += 1; }
          if (p.station === 'poor') { poor += p.gold; poorN += 1; }
        }
        const chests = gold.settlements.reduce((sum, s) => sum + s.treasury, 0);
        const total = purses + chests + gold.playerGold;
        late.samples += 1;
        late.purseShare += total > 0 ? purses / total : 0;
        late.noble += nobleN ? noble / nobleN : 0;
        late.poor += poorN ? poor / poorN : 0;
      }
    }
  }

  const gs = gold.snapshot();
  const es = economy.snapshot();
  let requested = 0;
  let met = 0;
  let unmetGold = 0;
  for (const kind of Object.keys(es.resources)) {
    requested += es.resources[kind].requested;
    met += es.resources[kind].met;
    unmetGold += es.resources[kind].unmetGold ?? 0;
  }
  const lateReq = late.set ? requested - late.requested : requested;
  const lateMet = late.set ? met - late.met : met;
  const lateItems = late.set ? gs.stats.basketItems - late.items : gs.stats.basketItems;
  const lateMissed = late.set ? gs.stats.missedItems - late.missed : gs.stats.missedItems;
  const tradeMet = lateReq > 0 ? lateMet / lateReq : 1;
  const afford = lateItems > 0 ? 1 - lateMissed / lateItems : 1;
  const ratios = gold.settlements.map((s) => (s.reserve > 0 ? s.treasury / s.reserve : 1));
  const minChest = Math.min(...gold.settlements.map((s) => minRatio.get(s.key)), 9);
  const minKey = gold.settlements.reduce((a, s) => (minRatio.get(s.key) < minRatio.get(a) ? s.key : a), gold.settlements[0].key);
  const endMinChest = Math.min(...ratios);
  const drift = gs.startGold > 0 ? (gs.totalGold - gs.startGold) / gs.startGold : 0;
  const samples = Math.max(1, late.samples);
  const purseShare = late.purseShare / samples;
  const nobleAvg = late.noble / samples;
  const poorAvg = late.poor / samples;
  const noblePoor = poorAvg > 0 ? nobleAvg / poorAvg : 0;
  const wageMiss = gs.stats.wageShortfall;

  // Score out of 100: trade 35, market 30, chests 15, supply 5, spread 15.
  // A chest at 35% of its target or more counts as healthy: it can pay its
  // people and its bills. Market affordability is how many residents stayed
  // able to buy their basket late in the run.
  const health = Math.max(0, Math.min(1, minChest / 0.35));
  const driftScore = 1 - Math.min(1, Math.abs(drift) / 0.25);
  const spreadPurse = purseShare >= 0.25 && purseShare <= 0.6 ? 1 : Math.max(0, 1 - Math.abs(purseShare - 0.42) / 0.42);
  const spreadRatio = noblePoor >= 8 && noblePoor <= 30 ? 1 : Math.max(0, 1 - Math.abs(noblePoor - 18) / 36);
  const score =
    35 * tradeMet +
    30 * afford +
    15 * health +
    5 * driftScore +
    15 * (0.5 * spreadPurse + 0.5 * spreadRatio) -
    (wageMiss > 0 ? 5 : 0);

  return {
    label: `${scale.toFixed(2)}x prices · ${reserveDays}d chests · ${purseScale}x purses · levy ${levyRate}`,
    scale,
    reserveDays,
    purseScale,
    levyRate,
    tradeMet,
    allTradeMet: requested ? met / requested : 1,
    allAfford: gs.stats.basketItems ? 1 - gs.stats.missedItems / gs.stats.basketItems : 1,
    unmetGold,
    afford,
    minChest,
    minKey,
    endMinChest,
    drift,
    totalGold: gs.totalGold,
    startGold: gs.startGold,
    purseShare,
    noblePoor,
    wageMiss,
    score,
    snapshot: gs,
    economy: es,
    requested,
    met,
  };
}

const rows = [];
for (const scale of [0.75, 1.0, 1.25]) {
  for (const reserveDays of [1, 2, 3]) {
    for (const purseScale of [0.75, 1.0, 1.5]) {
      for (const levyRate of [0.5, 1.0]) {
        rows.push(simulate(scale, reserveDays, purseScale, levyRate));
      }
    }
  }
}

const pct = (v) => `${(v * 100).toFixed(1)}%`;
console.log(`Gold economy simulations — ${rows.length} setups, ${DAYS} game days each, ${rosterFromData(WORLD_DATA).length} residents`);
console.log('trade and market columns are measured over the last third of the run\n');
console.log('setup                                                | trade | g-miss | market | minChest | wagesMiss | drift  | total  | score');
console.log('-----------------------------------------------------+-------+--------+--------+----------+-----------+--------+--------+------');
for (const r of rows) {
  console.log(
    `${r.label.padEnd(52)} | ${pct(r.tradeMet).padStart(5)} | ${String(r.unmetGold).padStart(6)} | ${pct(r.afford).padStart(6)} | ${pct(r.minChest).padStart(8)} | ${String(r.wageMiss.toFixed(1)).padStart(9)} | ${pct(r.drift).padStart(6)} | ${String(Math.round(r.totalGold)).padStart(6)} | ${r.score.toFixed(1).padStart(5)}`
  );
}

rows.sort((a, b) => b.score - a.score);
const best = rows[0];
console.log('\nTop five setups:');
for (const r of rows.slice(0, 5)) {
  console.log(`  ${r.score.toFixed(1).padStart(5)}  ${r.label}  · purses ${pct(r.purseShare)} of gold · noble/poor ${r.noblePoor.toFixed(1)}x`);
}
console.log('\nBest setup: ' + best.label + ` — score ${best.score.toFixed(1)}/100`);
console.log(
  `  late trade ${pct(best.tradeMet)} (${best.met}/${best.requested}), late market affordable ${pct(best.afford)}, lowest chest ${pct(best.minChest)} of target (${best.minKey}), wages missed ${best.wageMiss.toFixed(1)}, supply drift ${pct(best.drift)}`
);
const long = simulate(best.scale, best.reserveDays, best.purseScale, best.levyRate, 120);
console.log(
  `  120-day check: late trade ${pct(long.tradeMet)}, late market affordable ${pct(long.afford)}, lowest chest ${pct(long.minChest)} (${long.minKey}), wages missed ${long.wageMiss.toFixed(1)}, drift ${pct(long.drift)}`
);

const s = best.snapshot;
console.log('\nPrices (gold per unit):');
for (const g of s.goods) console.log(`  ${g.name.padEnd(13)} ${g.price}`);
console.log(`\nGold in the world: ${Math.round(s.totalGold)} (start ${Math.round(s.startGold)}) — chests ${Math.round(s.treasuryGold)}, purses ${Math.round(s.purseGold)}, Wren ${s.playerGold}`);
console.log(`Money moved: trade ${Math.round(s.stats.tradeValue)}, wages ${Math.round(s.stats.wagesPaid)}, market ${Math.round(s.stats.purchaseValue)}, hearth-share ${Math.round(s.stats.hearthPaid)}`);

console.log('\nSettlements:');
console.log('  name                   kind     residents | chest  target |  wages/day  imports paid  sales earned | avg purse');
for (const row of s.settlements) {
  console.log(
    `  ${row.name.padEnd(22)} ${row.kind.padEnd(8)} ${String(row.residents).padStart(9)} | ${String(Math.round(row.treasury)).padStart(6)} ${String(Math.round(row.reserve)).padStart(7)} | ${String(Math.round(row.wageBill)).padStart(10)} ${String(Math.round(row.importsPaid)).padStart(13)} ${String(Math.round(row.salesEarned)).padStart(13)} | ${row.avgPurse.toFixed(1).padStart(9)}`
  );
}

console.log('\nPurses by station:');
console.log('  station      role label              count | wage | start |  avg  min  max');
for (const r of s.stations) {
  console.log(
    `  ${r.station.padEnd(12)} ${r.label.padEnd(22)} ${String(r.count).padStart(5)} | ${String(r.wage).padStart(4)} | ${String(r.start).padStart(5)} | ${r.avg.toFixed(1).padStart(5)} ${r.min.toFixed(1).padStart(4)} ${r.max.toFixed(1).padStart(5)}`
  );
}

console.log('\nChosen default setup (src/systems/GoldData.js GOLD_SETUP):');
console.log(JSON.stringify({ ...GOLD_SETUP, prices: best.snapshot.prices }, null, 2));
