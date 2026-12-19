/**
 * season-sim.mjs — simulated timing tests for the season clock.
 * Run: bun scripts/season-sim.mjs   (or node scripts/season-sim.mjs)
 *
 * No real time passes: every test advances DayCycle.update() by hand and
 * checks the calendar, the season weights, the overlap and the clock speeds.
 */
import assert from 'node:assert/strict';
import { EventBus } from '../src/core/EventBus.js';
import { DayCycle } from '../src/systems/DayCycle.js';
import { CONFIG } from '../src/core/Config.js';
import {
  SEASON_ORDER,
  snowCoverFor,
  blendWeather,
  blendFoliagePalette,
  critterActivityFor,
} from '../src/systems/SeasonData.js';

const results = [];
const test = (name, fn) => {
  try {
    const note = fn();
    results.push({ name, pass: true, note });
    console.log(`PASS  ${name}${note ? ` — ${note}` : ''}`);
  } catch (err) {
    results.push({ name, pass: false, note: err.message });
    console.log(`FAIL  ${name} — ${err.message}`);
  }
};

const makeCycle = (overrides = {}) => {
  const config = { ...CONFIG.time, ...overrides };
  const bus = new EventBus();
  const events = [];
  bus.on('time:season', (e) => events.push(e));
  const dayCycle = new DayCycle(bus, config, { ...CONFIG.seasons, ...(overrides.seasons ?? {}) });
  return { dayCycle, bus, events };
};

const sumWeights = (w) => SEASON_ORDER.reduce((sum, id) => sum + (w[id] ?? 0), 0);

/* ---- 1. Calendar shape -------------------------------------------------- */
test('Calendar: 12 months x 4 weeks, 84-day seasons, 336-day year', () => {
  const { dayCycle } = makeCycle();
  assert.equal(dayCycle.daysPerWeek, 7);
  assert.equal(dayCycle.daysPerMonth, 28);
  assert.equal(dayCycle.daysPerSeason, 84);
  assert.equal(dayCycle.monthsPerYear, 12);
  assert.equal(dayCycle.daysPerYear, 336);
  assert.equal(dayCycle.calendarDaysPerCycle, 7);
  assert.equal(dayCycle.transitionDays, 14);
  const names = [];
  for (let s = 0; s < 4; s++) {
    const season = dayCycle.setCalendarDay(s * 84 + 42, 12);
    names.push(`${season.name}:${season.monthName}`);
  }
  assert.deepEqual(names, ['Spring:April', 'Summer:July', 'Fall:October', 'Winter:January']);
  return `months per season ${dayCycle.monthsPerSeason}, ${dayCycle.daysPerCycle} calendar days per day/night cycle`;
});

/* ---- 2. Start state ----------------------------------------------------- */
test('Start: Day 1 07:30 is early Spring, blended with receding Winter', () => {
  const { dayCycle } = makeCycle();
  const s = dayCycle.season;
  assert.equal(s.id, 'spring');
  assert.equal(s.phase, 'early');
  assert.equal(s.year, 1);
  assert.equal(s.monthName, 'March');
  assert.ok(Math.abs(s.weights.spring - 0.727) < 0.01, `spring ${s.weights.spring}`);
  assert.ok(Math.abs(s.weights.winter - 0.273) < 0.01, `winter ${s.weights.winter}`);
  assert.ok(Math.abs(sumWeights(s.weights) - 1) < 1e-9);
  assert.equal(dayCycle.clockText, 'Spring · Week 1 · 7:30 AM');
  assert.equal(dayCycle.shortClockText, 'Wk 1 · 7:30 AM');
  return `weights spring ${s.weights.spring.toFixed(3)} / winter ${s.weights.winter.toFixed(3)}, snow cover ${snowCoverFor(s.weights).toFixed(2)}`;
});

/* ---- 3. Full-year tick simulation --------------------------------------- */
const simulateYear = (dt, overrides = {}) => {
  const { dayCycle, events } = makeCycle(overrides);
  const speed = overrides.speed ?? 1;
  const yearReal = ((dayCycle.daysPerYear / dayCycle.calendarDaysPerCycle) * dayCycle.dayLength) / speed;
  const samples = [];
  const changes = [];
  let lastId = dayCycle.season.id;
  let real = 0;
  let steps = 0;
  let maxWeightStep = 0;
  let maxSumError = 0;
  let maxStep = 0;
  const prevWeights = { ...dayCycle.season.weights };
  const totalSteps = Math.ceil(yearReal / dt);
  for (let i = 0; i < totalSteps; i++) {
    dayCycle.update(dt);
    real += dt;
    steps++;
    const s = dayCycle.season;
    maxSumError = Math.max(maxSumError, Math.abs(sumWeights(s.weights) - 1));
    for (const id of SEASON_ORDER) {
      const delta = Math.abs((s.weights[id] ?? 0) - (prevWeights[id] ?? 0));
      maxWeightStep = Math.max(maxWeightStep, delta);
      prevWeights[id] = s.weights[id];
    }
    if (s.id !== lastId) {
      changes.push({ atReal: +real.toFixed(3), atDay: dayCycle.day, from: lastId, to: s.id, weights: { ...s.weights } });
      lastId = s.id;
    }
    if (i % Math.round(dt > 1 ? 1 : Math.round(300 / 12 / dt)) === 0) {
      samples.push({ t: +real.toFixed(2), day: dayCycle.day, hour: +dayCycle.hours.toFixed(2), id: s.id, phase: s.phase });
    }
  }
  return { dayCycle, events, real, steps, changes, maxWeightStep, maxSumError, samples };
};

const yearResult = simulateYear(1);
const yearSeconds = (336 / 7) * 300;

test('Full year at speed 1 (dt=1 s): 48 cycles, 4 h, 12 cycles per season', () => {
  assert.equal(yearSeconds, 14400);
  assert.ok(Math.abs(yearResult.real - yearSeconds) < 1e-9);
  assert.equal(yearResult.changes.length, 4);
  assert.deepEqual(yearResult.changes.map((c) => c.to), ['summer', 'fall', 'winter', 'spring']);
  // Start is Day 1 07:30, not cycle-aligned, so the first boundary comes at
  // 3506.25 s (day 13 00:00). Later boundaries are one season (3600 s) apart.
  const expected = [3506.25, 7106.25, 10706.25, 14306.25];
  yearResult.changes.forEach((c, i) => {
    assert.ok(Math.abs(c.atReal - expected[i]) <= 1, `boundary ${i}: ${c.atReal} vs ${expected[i]}`);
  });
  assert.deepEqual(yearResult.changes.map((c) => c.atDay), [13, 25, 37, 49]);
  for (const c of yearResult.changes) {
    // With dt = 1 s the change is seen up to one tick (0.2 calendar days)
    // after the exact boundary, so the blend is just past 0.50/0.50.
    assert.ok(Math.abs(c.weights[c.from] - 0.5) < 0.005, `from ${c.weights[c.from]}`);
    assert.ok(Math.abs(c.weights[c.to] - 0.5) < 0.005, `to ${c.weights[c.to]}`);
  }
  assert.equal(yearResult.maxSumError, 0);
  // One 1 s tick is 0.2 calendar days, so the steepest mid-transition slope
  // moves a weight by about 0.0025 per tick. No jump, just a continuous ramp.
  assert.ok(yearResult.maxWeightStep < 0.003, `max step ${yearResult.maxWeightStep}`);
  assert.deepEqual(yearResult.events.map((e) => e.season), ['summer', 'fall', 'winter', 'spring']);
  return `events ${JSON.stringify(yearResult.events.map((e) => `${e.season}@D${e.day}`))}; max weight step ${yearResult.maxWeightStep.toFixed(5)}/s`;
});

test('Tick rate independence: dt=1/60 and dt=0.5 s land on the same boundaries', () => {
  const fine = simulateYear(1 / 60);
  const half = simulateYear(0.5);
  assert.equal(fine.changes.length, 4);
  const expected = [3506.25, 7106.25, 10706.25, 14306.25];
  for (let i = 0; i < 4; i++) {
    assert.ok(Math.abs(fine.changes[i].atReal - expected[i]) <= 1 / 60 + 1e-6, `fine change ${i}: ${fine.changes[i].atReal}`);
    assert.ok(Math.abs(half.changes[i].atReal - expected[i]) <= 0.5 + 1e-6, `half change ${i}: ${half.changes[i].atReal}`);
    assert.ok(Math.abs(yearResult.changes[i].atReal - expected[i]) <= 1 + 1e-6, `coarse change ${i}`);
  }
  assert.ok(fine.maxWeightStep < 0.0001, `fine step ${fine.maxWeightStep}`);
  assert.equal(fine.steps, 864000);
  return `fine max weight step ${fine.maxWeightStep.toFixed(7)}/tick, half ${half.maxWeightStep.toFixed(5)}/tick`;
});

/* ---- 4. Transition overlap --------------------------------------------- */
test('Two-week overlap: 14 calendar days = 2 cycles = 10 real minutes per boundary', () => {
  const { dayCycle } = makeCycle();
  const transitionSeconds = (dayCycle.transitionDays / dayCycle.calendarDaysPerCycle) * dayCycle.dayLength;
  assert.equal(transitionSeconds, 600);
  // Fall->Winter boundary is day 252 of the year (day-of-year is 0-based here).
  dayCycle.setCalendarDay(252, 0);
  assert.equal(dayCycle.season.id, 'winter');
  assert.equal(dayCycle.season.phase, 'early');
  assert.ok(Math.abs(dayCycle.season.weights.fall - 0.5) < 1e-9);
  assert.ok(Math.abs(dayCycle.season.weights.winter - 0.5) < 1e-9);
  const labels = [];
  for (const offset of [-7, -3.5, 0, 3.5, 7]) {
    const s = dayCycle.setCalendarDay(252 + offset);
    const w = s.weights;
    labels.push(
      `${offset >= 0 ? '+' : ''}${offset}d ${s.id}(${s.phase}) f${(w.fall ?? 0).toFixed(2)}/w${(w.winter ?? 0).toFixed(2)} snow${snowCoverFor(w).toFixed(2)}`
    );
  }
  // Outside the window the blend is pure; inside it only two seasons show.
  const before = dayCycle.setCalendarDay(252 - 7.01);
  assert.equal(before.weights.fall, 1);
  assert.equal(dayCycle.setCalendarDay(252 + 7.01).weights.winter, 1);
  const mid = dayCycle.setCalendarDay(252, 0).weights;
  assert.equal(SEASON_ORDER.filter((id) => mid[id] > 0).length, 2);
  return labels.join(' | ');
});

test('Fall->Winter snow ramps gradually, never jumps', () => {
  const { dayCycle } = makeCycle();
  dayCycle.setCalendarDay(245, 0); // 7 days before the boundary
  const start = snowCoverFor(dayCycle.season.weights);
  const endS = dayCycle.setCalendarDay(259, 0); // 7 days after
  const end = snowCoverFor(endS.weights);
  const midWeights = { ...dayCycle.setCalendarDay(252, 0).weights };
  const midSnow = snowCoverFor(midWeights);
  assert.ok(Math.abs(start - 0.02) < 1e-6, `start ${start}`);
  assert.ok(Math.abs(end - 0.96) < 1e-6, `end ${end}`);
  assert.ok(midSnow > 0.45 && midSnow < 0.55, `mid ${midSnow}`);
  // Walk the 14-day overlap at 0.25-day steps: snow must rise every step.
  let previous = start;
  let maxStep = 0;
  for (let day = 245.25; day <= 259.0001; day += 0.25) {
    const s = dayCycle.setCalendarDay(day);
    const snow = snowCoverFor(s.weights);
    assert.ok(snow >= previous - 1e-9, `snow fell at day ${day}`);
    maxStep = Math.max(maxStep, snow - previous);
    previous = snow;
  }
  assert.ok(maxStep < 0.03, `step ${maxStep}`);
  const wMid = blendWeather(midWeights);
  return `snow ${start.toFixed(2)} -> ${midSnow.toFixed(2)} -> ${end.toFixed(2)}; largest 0.25-day step ${maxStep.toFixed(4)}; boundary weather rain ${wMid.rain.toFixed(2)} snow ${wMid.snow.toFixed(2)} leaves ${wMid.leafFall.toFixed(2)}`;
});

test('Only two seasons blend at once; smooth at every boundary', () => {
  const { dayCycle } = makeCycle();
  for (const b of [0, 84, 168, 252, 336]) {
    for (let off = -8; off <= 8; off += 0.5) {
      const s = dayCycle.setCalendarDay(b + off);
      const active = SEASON_ORDER.filter((id) => s.weights[id] > 1e-6);
      assert.ok(active.length <= 2, `day ${b + off}: ${active}`);
    }
  }
  // Boundary weight is 0.5/0.5 at all four boundaries.
  const pairs = [
    [0, 'winter', 'spring'],
    [84, 'spring', 'summer'],
    [168, 'summer', 'fall'],
    [252, 'fall', 'winter'],
  ];
  for (const [day, a, b] of pairs) {
    const w = dayCycle.setCalendarDay(day, 0).weights;
    assert.ok(Math.abs(w[a] - 0.5) < 1e-9 && Math.abs(w[b] - 0.5) < 1e-9, `boundary ${day}`);
  }
  // Continuity: 1/60 s step across the fall->winter boundary, no jump.
  dayCycle.setCalendarDay(252, 0);
  dayCycle.day = 36; // 12 cycles into Fall => hours 7.5 falls on day 37 boundary? set exact below
  // Put the clock exactly at the boundary day via day/hour: 252/7 = 36 cycles.
  dayCycle.day = 37;
  dayCycle.hours = 0;
  dayCycle.sample();
  const w0 = { ...dayCycle.season.weights };
  assert.ok(Math.abs(w0.fall - 0.5) < 1e-9 && Math.abs(w0.winter - 0.5) < 1e-9);
  dayCycle.update(1 / 60);
  const w1 = dayCycle.season.weights;
  for (const id of SEASON_ORDER) {
    assert.ok(Math.abs((w1[id] ?? 0) - (w0[id] ?? 0)) < 0.0002, `${id} jumped`);
  }
  return 'all four boundaries 50/50, <= 2 active seasons, 1/60 s step below 0.0002';
});

/* ---- 5. Speed and pause ------------------------------------------------- */
test('Pause and speed: 0 freezes, 2x and 4x halve and quarter season time', () => {
  const paused = makeCycle({ speed: 0 });
  paused.dayCycle.update(100000);
  assert.equal(paused.dayCycle.season.id, 'spring');
  assert.ok(Math.abs(paused.dayCycle.season.progress - 2.1875 / 84) < 1e-9);
  const fast = simulateYear(1, { speed: 2 });
  const faster = simulateYear(1, { speed: 4 });
  assert.ok(Math.abs(fast.real - 7200) < 1e-9, `2x ${fast.real}`);
  assert.ok(Math.abs(faster.real - 3600) < 1e-9, `4x ${faster.real}`);
  return 'speed 2 => season 30 min, year 2 h; speed 4 => season 15 min, year 1 h';
});

/* ---- 6. Clock candidates table ----------------------------------------- */
const candidates = [
  { dayLength: 480, daysPerCycle: 7, label: 'Old day length, 1 cycle = 1 week (7 days/cycle)' },
  { dayLength: 360, daysPerCycle: 7, label: '6-min day, 7 days/cycle' },
  { dayLength: 300, daysPerCycle: 7, label: 'CHOSEN: 5-min day, 7 days/cycle (1 cycle = 1 week)' },
  { dayLength: 240, daysPerCycle: 7, label: '4-min day, 7 days/cycle' },
  { dayLength: 180, daysPerCycle: 7, label: '3-min day, 7 days/cycle' },
  { dayLength: 480, daysPerCycle: 1, label: 'Old day length, 1 cycle = 1 calendar day' },
  { dayLength: 300, daysPerCycle: 1, label: '5-min day, 1 cycle = 1 calendar day' },
  { dayLength: 300, daysPerCycle: 14, label: '5-min day, 14 days/cycle (1 cycle = 2 weeks)' },
  { dayLength: 300, daysPerCycle: 3.5, label: '5-min day, 2 cycles per calendar day' },
];
test('Clock table: season length, transition, daylight and year', () => {
  const rows = candidates.map(({ dayLength, daysPerCycle, label }) => {
    const cyclesPerSeason = 84 / daysPerCycle;
    const seasonMin = (cyclesPerSeason * dayLength) / 60;
    const transitionMin = (14 / daysPerCycle) * dayLength / 60;
    const yearH = (336 / daysPerCycle) * dayLength / 3600;
    // DayData: sun/hours 6..18 bright, 7.5..17.5 full day; high sun 6..18.
    const daylightSec = (dayLength * 12) / 24;
    const cyclesPerSeasonR = +cyclesPerSeason.toFixed(2);
    return { label, dayLength, daysPerCycle, cyclesPerSeason: cyclesPerSeasonR, seasonMin: +seasonMin.toFixed(1), transitionMin: +transitionMin.toFixed(1), daylightSec: +daylightSec.toFixed(0), yearH: +yearH.toFixed(2) };
  });
  console.log('\nClock candidates (speed 1):');
  for (const r of rows) {
    console.log(
      `  ${r.label.padEnd(54)} day ${String(r.dayLength).padStart(3)}s  cycles/season ${String(r.cyclesPerSeason).padStart(5)}  season ${String(r.seasonMin).padStart(6)} min  overlap ${String(r.transitionMin).padStart(5)} min  daylight ${String(r.daylightSec).padStart(3)}s  year ${r.yearH} h`
    );
  }
  const chosen = rows.find((r) => r.label.startsWith('CHOSEN'));
  assert.equal(chosen.seasonMin, 60);
  assert.equal(chosen.transitionMin, 10);
  assert.equal(chosen.yearH, 4);
  return `chosen: season 60 min, overlap 10 min, high sun ${chosen.daylightSec} s, year 4 h`;
});

/* ---- 7. Seasonal visual state sanity ----------------------------------- */
test('Season visuals: palette, critters and weather blend at boundary', () => {
  const { dayCycle } = makeCycle();
  const palettes = {};
  for (const [i, id] of SEASON_ORDER.entries()) {
    const s = dayCycle.setCalendarDay(i * 84 + 42, 12);
    const pal = new Float32Array(27);
    blendFoliagePalette(s.weights, pal);
    assert.equal(pal[0], 1);
    palettes[id] = Array.from(pal.slice(3, 6)).map((v) => +v.toFixed(3));
    assert.equal(snowCoverFor(s.weights) > 0.9, id === 'winter');
  }
  const mid = { ...dayCycle.setCalendarDay(252, 0).weights };
  assert.ok(Math.abs(critterActivityFor(mid, 'bear') - 0.55) < 1e-6, 'bear half active at fall-winter edge');
  dayCycle.setCalendarDay(294, 12);
  const winterWeights = { ...dayCycle.season.weights };
  assert.equal(critterActivityFor(winterWeights, 'bear'), 0);
  assert.ok(critterActivityFor(winterWeights, 'wolf') > 1);
  const pal = new Float32Array(27);
  blendFoliagePalette(winterWeights, pal);
  // Pine stays green-ish in winter, not white: green is still above red.
  assert.ok(pal[4] > pal[3], 'winter pine should stay green-tinted');
  return `bear activity fall-winter edge 0.55, winter 0; winter palette pine rgb ${Array.from(pal.slice(3, 6)).map((v) => v.toFixed(2)).join(',')}`;
});

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} simulation tests passed.`);
if (failed.length) process.exit(1);
