/**
 * DayCycle — the clock, the sky and the season calendar, as one system.
 *
 * It owns world time (day number + hour), turns it into a small `sky` state by
 * interpolating systems/DayData.js, and derives the season state from the same
 * clock. Nothing here touches the renderer or the lights: the orchestrator
 * hands the state on.
 *
 * Two clocks share one mechanism:
 *  - A world day is one 24-hour day/night cycle (CONFIG.time.dayLength). Worker
 *    shifts, camps, world events and the sky follow it.
 *  - The season calendar moves with it. One cycle carries CONFIG.seasons
 *    `calendarDaysPerCycle` calendar days (7 = one week). A year has 12 months
 *    of 4 weeks: 28 days a month, 84 days a season, 336 days a year.
 *  - The 14-day (two-week) overlap around each season boundary blends the
 *    outgoing and incoming season on the same clock. Weights always sum to 1.
 *
 * Emits `time:day`, `time:phase` and `time:season` so future systems can hang
 * off the same clock.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { SKY_STOPS } from './DayData.js';
import {
  SEASON_ORDER,
  SEASONS,
  MONTH_NAMES,
  SKY_GRADE,
  blendColor,
  blendNumber,
} from './SeasonData.js';
import { clamp } from '../core/MathUtils.js';

const PHASES = [
  { until: 5, name: 'night' },
  { until: 7.5, name: 'dawn' },
  { until: 17.5, name: 'day' },
  { until: 20, name: 'dusk' },
  { until: 24, name: 'night' },
];

const colorOf = (hex) => new THREE.Color(hex);
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const clampColor = (color) => {
  color.r = clamp(color.r, 0, 1);
  color.g = clamp(color.g, 0, 1);
  color.b = clamp(color.b, 0, 1);
  return color;
};

export class DayCycle {
  constructor(bus, config = CONFIG.time, seasonConfig = CONFIG.seasons) {
    this.bus = bus;
    this.config = config;
    this.dayLength = config.dayLength ?? 300;
    this.speed = config.speed ?? 1;

    this.day = 1;
    this.hours = config.startHour ?? 7.5;

    // ---- Calendar lengths, all derived from CONFIG.seasons ----------------
    const sc = seasonConfig ?? {};
    this.seasonConfig = sc;
    this.daysPerWeek = Math.max(1, Math.trunc(sc.daysPerWeek ?? 7));
    this.weeksPerMonth = Math.max(1, Math.trunc(sc.weeksPerMonth ?? 4));
    this.daysPerMonth = this.daysPerWeek * this.weeksPerMonth; // 28
    this.monthsPerSeason = Math.max(1, Math.trunc(sc.monthsPerSeason ?? 3));
    this.daysPerSeason = this.daysPerMonth * this.monthsPerSeason; // 84
    this.seasonCount = SEASON_ORDER.length;
    this.daysPerYear = this.daysPerSeason * this.seasonCount; // 336
    this.calendarDaysPerCycle = Math.max(0.1, Number(sc.calendarDaysPerCycle) || 7);
    this.daysPerCycle = this.calendarDaysPerCycle;
    this.transitionDays = Math.max(0, Math.min(this.daysPerSeason, Number(sc.transitionDays) || 14));
    this.halfTransition = this.transitionDays / 2;
    this.monthsPerYear = this.monthsPerSeason * this.seasonCount;
    this.weeksPerYear = this.daysPerYear / this.daysPerWeek;
    const startSeason = SEASON_ORDER.includes(sc.startSeason) ? sc.startSeason : 'spring';
    const startIndex = SEASON_ORDER.indexOf(startSeason);
    this.seasonCycle = SEASON_ORDER.map((_, i) => SEASON_ORDER[(startIndex + i) % this.seasonCount]);

    this.baseFogNear = CONFIG.world?.fogNear ?? 140;
    this.baseFogFar = CONFIG.world?.fogFar ?? 760;

    // Pre-parsed keyframes, so a frame only lerps numbers and colours.
    this.stops = SKY_STOPS.map((stop) => ({
      hour: stop.hour,
      label: stop.label,
      sunIntensity: stop.sunIntensity,
      hemiIntensity: stop.hemiIntensity,
      sunColor: colorOf(stop.sunColor),
      hemiSky: colorOf(stop.hemiSky),
      hemiGround: colorOf(stop.hemiGround),
      skyTop: colorOf(stop.skyTop),
      skyBottom: colorOf(stop.skyBottom),
      fog: colorOf(stop.fog),
    }));

    this.phase = this.phaseFor(this.hours);
    this.night = 0;
    this.elevation = 1;

    this._sun = new THREE.Color();
    this._hemiSky = new THREE.Color();
    this._hemiGround = new THREE.Color();
    this._top = new THREE.Color();
    this._bottom = new THREE.Color();
    this._fog = new THREE.Color();
    // Temporary target colours for the blended season grade.
    this._gradeTop = new THREE.Color();
    this._gradeBottom = new THREE.Color();
    this._gradeFog = new THREE.Color();
    this._gradeSun = new THREE.Color();
    this._gradeHemiSky = new THREE.Color();
    this._gradeHemiGround = new THREE.Color();
    this._grade = {
      top: this._gradeTop,
      bottom: this._gradeBottom,
      fog: this._gradeFog,
      sun: this._gradeSun,
      hemiSky: this._gradeHemiSky,
      hemiGround: this._gradeHemiGround,
    };

    this.season = null;
    this._lastSeasonId = null;
    this.sky = {
      top: '#000000',
      bottom: '#000000',
      fog: '#000000',
      sunColor: '#000000',
      hemiSky: '#000000',
      hemiGround: '#000000',
      sunIntensity: 1,
      hemiIntensity: 1,
      fogNear: this.baseFogNear,
      fogFar: this.baseFogFar,
      sunDir: { x: 0.6, y: 0.8, z: 0.35 },
      night: 0,
      label: 'noon',
      season: startSeason,
    };

    this._updateCalendar();
    this.sample();
    this._lastSeasonId = this.season.id;
  }

  /* ---- Clock ----------------------------------------------------------- */

  phaseFor(hour) {
    for (const phase of PHASES) if (hour < phase.until) return phase.name;
    return 'night';
  }

  update(dt) {
    if (this.speed > 0) {
      this.hours += (dt * 24 * this.speed) / this.dayLength;
      while (this.hours >= 24) {
        this.hours -= 24;
        this.day += 1;
        this.bus.emit('time:day', { day: this.day });
      }
      while (this.hours < 0) {
        this.hours += 24;
        this.day -= 1;
      }
    }

    this.sample();
    this.refreshPhase();
    this.refreshSeason();
  }

  /** Keep the phase label and its event in step with the hour. */
  refreshPhase() {
    const phase = this.phaseFor(this.hours);
    if (phase === this.phase) return;
    const previous = this.phase;
    this.phase = phase;
    this.bus.emit('time:phase', { phase, previous, day: this.day });
  }

  /** Emit a season event when the dominant season changes. */
  refreshSeason() {
    if (!this.season || this.season.id === this._lastSeasonId) return;
    const previous = this._lastSeasonId;
    this._lastSeasonId = this.season.id;
    this.bus.emit('time:season', {
      season: this.season.id,
      name: this.season.name,
      previous,
      day: this.day,
      year: this.season.year,
      calendarDay: this.season.dayOfYear,
    });
  }

  /* ---- Season calendar ------------------------------------------------- */

  /**
   * Rebuild the season state from day + hour. `weights` always sum to 1;
   * during the two-week overlap the outgoing and incoming season share it.
   */
  _updateCalendar() {
    const totalCal = ((this.day - 1) + this.hours / 24) * this.calendarDaysPerCycle;
    const yearIndex = Math.floor(totalCal / this.daysPerYear);
    const year = yearIndex + 1;
    const calYear = ((totalCal % this.daysPerYear) + this.daysPerYear) % this.daysPerYear;
    const curIdx = Math.min(this.seasonCount - 1, Math.floor(calYear / this.daysPerSeason));
    const curId = this.seasonCycle[curIdx];
    const pos = calYear - curIdx * this.daysPerSeason;
    const half = this.halfTransition;

    const weights = { spring: 0, summer: 0, fall: 0, winter: 0 };
    let transition = { active: false, from: curId, to: curId, progress: 0 };
    let phase = 'core';

    if (half > 0 && pos < half) {
      // Fresh into this season: the outgoing season is still fading out.
      const prevId = this.seasonCycle[(curIdx + this.seasonCount - 1) % this.seasonCount];
      const t = smooth((pos + half) / (2 * half)); // 0.5 at boundary, 1 at +half
      weights[prevId] = 1 - t;
      weights[curId] = t;
      transition = { active: true, from: prevId, to: curId, progress: t };
      phase = 'early';
    } else if (half > 0 && pos >= this.daysPerSeason - half) {
      // Late in this season: the incoming season is already showing.
      const nextId = this.seasonCycle[(curIdx + 1) % this.seasonCount];
      const t = smooth((pos - (this.daysPerSeason - half)) / (2 * half)); // 0 at -half, 0.5 at boundary
      weights[curId] = 1 - t;
      weights[nextId] = t;
      transition = { active: true, from: curId, to: nextId, progress: t };
      phase = 'late';
    } else {
      weights[curId] = 1;
    }

    const s = this.season ?? (this.season = {});
    const def = SEASONS[curId];
    s.id = curId;
    s.name = def.name;
    s.blurb = def.blurb;
    s.index = curIdx;
    s.year = year;
    s.phase = phase;
    s.phaseLabel = phase === 'core' ? def.name : `${phase === 'early' ? 'Early' : 'Late'} ${def.name}`;
    s.weights = weights;
    s.blend = SEASON_ORDER.filter((id) => weights[id] > 0.0005).map((id) => ({
      id,
      name: SEASONS[id].name,
      weight: weights[id],
    }));
    s.transition = transition;
    s.calendarDayFloat = calYear;
    s.dayOfYear = Math.floor(calYear) + 1;
    s.dayOfSeason = Math.floor(pos) + 1;
    s.progress = pos / this.daysPerSeason;
    s.daysPerSeason = this.daysPerSeason;
    s.daysToNextBoundary = this.daysPerSeason - pos;
    s.daysPerCycle = this.calendarDaysPerCycle;
    s.transitionDays = this.transitionDays;

    const monthInSeason = Math.min(this.monthsPerSeason - 1, Math.floor(pos / this.daysPerMonth));
    s.month = monthInSeason + 1;
    s.monthIndex = curIdx * this.monthsPerSeason + monthInSeason;
    s.monthName = def.months?.[monthInSeason] ?? MONTH_NAMES[s.monthIndex % MONTH_NAMES.length];
    s.weekOfMonth = Math.floor((pos % this.daysPerMonth) / this.daysPerWeek) + 1;
    s.weekOfSeason = Math.floor(pos / this.daysPerWeek) + 1;
    s.weekOfYear = Math.floor(calYear / this.daysPerWeek) + 1;
    s.dayOfMonth = Math.floor(pos % this.daysPerMonth) + 1;
    s.weeksPerSeason = Math.round(this.daysPerSeason / this.daysPerWeek);
    s.weeksPerYear = Math.round(this.weeksPerYear);
    s.daysPerWeek = this.daysPerWeek;
    s.monthsPerSeason = this.monthsPerSeason;
    return s;
  }

  /** Rebuild `sky` from the current hour and season weights. */
  sample() {
    this._updateCalendar();
    const h = this.hours;
    let a = this.stops[0];
    let b = this.stops[this.stops.length - 1];
    for (let i = 0; i < this.stops.length - 1; i++) {
      if (h >= this.stops[i].hour && h <= this.stops[i + 1].hour) {
        a = this.stops[i];
        b = this.stops[i + 1];
        break;
      }
    }
    const span = b.hour - a.hour || 1;
    const t = clamp((h - a.hour) / span, 0, 1);

    // The sun rises in the east at 06:00, peaks at noon and sets at 18:00.
    const angle = ((h - 6) / 24) * Math.PI * 2;
    this.elevation = Math.sin(angle);
    const dir = this.sky.sunDir;
    dir.x = Math.cos(angle) * 0.85;
    dir.y = Math.max(0.18, this.elevation);
    dir.z = 0.32;

    this.night = clamp(1 - (this.elevation + 0.1) / 0.4, 0, 1);

    const sky = this.sky;
    sky.label = t < 0.5 ? a.label : b.label;

    this._sun.copy(a.sunColor).lerp(b.sunColor, t);
    this._hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
    this._hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
    this._top.copy(a.skyTop).lerp(b.skyTop, t);
    this._bottom.copy(a.skyBottom).lerp(b.skyBottom, t);
    this._fog.copy(a.fog).lerp(b.fog, t);

    // Seasonal grade: multiply near-white tints so time of day stays intact,
    // then scale sun/sky fill and pull fog in for winter haze.
    const w = this.season.weights;
    blendColor(w, SKY_GRADE, 'sun', this._gradeSun);
    blendColor(w, SKY_GRADE, 'hemiSky', this._gradeHemiSky);
    blendColor(w, SKY_GRADE, 'hemiGround', this._gradeHemiGround);
    blendColor(w, SKY_GRADE, 'top', this._gradeTop);
    blendColor(w, SKY_GRADE, 'bottom', this._gradeBottom);
    blendColor(w, SKY_GRADE, 'fog', this._gradeFog);

    this._sun.multiply(this._gradeSun);
    this._hemiSky.multiply(this._gradeHemiSky);
    this._hemiGround.multiply(this._gradeHemiGround);
    this._top.multiply(this._gradeTop);
    this._bottom.multiply(this._gradeBottom);
    this._fog.multiply(this._gradeFog);

    clampColor(this._sun);
    clampColor(this._hemiSky);
    clampColor(this._hemiGround);
    clampColor(this._top);
    clampColor(this._bottom);
    clampColor(this._fog);

    sky.sunIntensity =
      (a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t) * blendNumber(w, SKY_GRADE, 'sunScale');
    sky.hemiIntensity =
      (a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * t) * blendNumber(w, SKY_GRADE, 'hemiScale');
    sky.fogNear = this.baseFogNear * blendNumber(w, SKY_GRADE, 'fogNear');
    sky.fogFar = this.baseFogFar * blendNumber(w, SKY_GRADE, 'fogFar');
    sky.night = this.night;
    sky.season = this.season.id;

    sky.sunColor = `#${this._sun.getHexString()}`;
    sky.hemiSky = `#${this._hemiSky.getHexString()}`;
    sky.hemiGround = `#${this._hemiGround.getHexString()}`;
    sky.top = `#${this._top.getHexString()}`;
    sky.bottom = `#${this._bottom.getHexString()}`;
    sky.fog = `#${this._fog.getHexString()}`;
  }

  /* ---- Interface ------------------------------------------------------- */

  /** The current time as a 12-hour clock, e.g. "7:30 AM". */
  get timeText() {
    const totalMinutes = Math.floor(this.hours * 60);
    const hours24 = Math.floor(totalMinutes / 60) % 24;
    const minutes = totalMinutes % 60;
    const hours12 = hours24 % 12 || 12;
    const meridiem = hours24 < 12 ? 'AM' : 'PM';
    return `${hours12}:${String(minutes).padStart(2, '0')} ${meridiem}`;
  }

  /** Full clock for panels: "Spring · Week 1 · 7:30 AM". */
  get clockText() {
    const year = this.season.year > 1 ? `Year ${this.season.year} · ` : '';
    return `${year}${this.season.name} · Week ${this.season.weekOfSeason} · ${this.timeText}`;
  }

  /** Short clock for the HUD; the player frame shows the season beside it. */
  get shortClockText() {
    return `Wk ${this.season.weekOfSeason} · ${this.timeText}`;
  }

  setHour(hour) {
    this.hours = ((hour % 24) + 24) % 24;
    this.sample();
    this.refreshPhase();
    this.refreshSeason();
  }

  addHours(hours) {
    this.hours += hours;
    while (this.hours >= 24) {
      this.hours -= 24;
      this.day += 1;
    }
    while (this.hours < 0) {
      this.hours += 24;
      this.day -= 1;
    }
    this.sample();
    this.refreshPhase();
    this.refreshSeason();
  }

  /**
   * Jump to a calendar day of year 1 (0 = first day of Spring, 84 = first day
   * of Summer, and so on). Tests and previews use this to reach a season fast.
   */
  setCalendarDay(dayOfYear, hour = null) {
    const raw = Number(dayOfYear) || 0;
    const wrapped = ((raw % this.daysPerYear) + this.daysPerYear) % this.daysPerYear;
    const cycles = wrapped / this.calendarDaysPerCycle;
    this.day = Math.floor(cycles) + 1;
    const withinDay = cycles - Math.floor(cycles);
    this.hours = hour == null ? withinDay * 24 : ((hour % 24) + 24) % 24;
    this.sample();
    this.refreshPhase();
    this.refreshSeason();
    return this.season;
  }

  setSpeed(speed) {
    this.speed = Math.max(0, speed);
  }

  get isNight() {
    return this.phase === 'night';
  }
}
