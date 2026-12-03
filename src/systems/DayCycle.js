/**
 * DayCycle — the clock and the sky, as one system.
 *
 * It owns world time (day number + hour), turns it into a small `sky` state by
 * interpolating systems/DayData.js, and emits phase changes so future systems
 * (mob schedules, lamps, music) can hang off the same clock. Nothing here
 * touches the renderer or the lights: the orchestrator hands the state on.
 */
import * as THREE from 'three';
import { CONFIG } from '../core/Config.js';
import { SKY_STOPS } from './DayData.js';
import { clamp } from '../core/MathUtils.js';

const PHASES = [
  { until: 5, name: 'night' },
  { until: 7.5, name: 'dawn' },
  { until: 17.5, name: 'day' },
  { until: 20, name: 'dusk' },
  { until: 24, name: 'night' },
];

const colorOf = (hex) => new THREE.Color(hex);

export class DayCycle {
  constructor(bus, config = CONFIG.time) {
    this.bus = bus;
    this.config = config;
    this.dayLength = config.dayLength ?? 480;
    this.speed = config.speed ?? 1;

    this.day = 1;
    this.hours = config.startHour ?? 7.5;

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

    this.sky = {
      top: '#000000',
      bottom: '#000000',
      fog: '#000000',
      sunColor: '#000000',
      hemiSky: '#000000',
      hemiGround: '#000000',
      sunIntensity: 1,
      hemiIntensity: 1,
      sunDir: { x: 0.6, y: 0.8, z: 0.35 },
      night: 0,
      label: 'noon',
    };

    this.sample();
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
  }

  /** Keep the phase label and its event in step with the hour. */
  refreshPhase() {
    const phase = this.phaseFor(this.hours);
    if (phase === this.phase) return;
    const previous = this.phase;
    this.phase = phase;
    this.bus.emit('time:phase', { phase, previous, day: this.day });
  }

  /** Rebuild `sky` from the current hour. */
  sample() {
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
    sky.sunIntensity = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t;
    sky.hemiIntensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * t;
    sky.night = this.night;
    sky.label = t < 0.5 ? a.label : b.label;

    this._sun.copy(a.sunColor).lerp(b.sunColor, t);
    this._hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
    this._hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
    this._top.copy(a.skyTop).lerp(b.skyTop, t);
    this._bottom.copy(a.skyBottom).lerp(b.skyBottom, t);
    this._fog.copy(a.fog).lerp(b.fog, t);

    sky.sunColor = `#${this._sun.getHexString()}`;
    sky.hemiSky = `#${this._hemiSky.getHexString()}`;
    sky.hemiGround = `#${this._hemiGround.getHexString()}`;
    sky.top = `#${this._top.getHexString()}`;
    sky.bottom = `#${this._bottom.getHexString()}`;
    sky.fog = `#${this._fog.getHexString()}`;
  }

  /* ---- Interface ------------------------------------------------------- */

  /** "Day 1 · 7:30 AM" — 12-hour clock, so it reads as world time. */
  get clockText() {
    const totalMinutes = Math.floor(this.hours * 60);
    const hours24 = Math.floor(totalMinutes / 60) % 24;
    const minutes = totalMinutes % 60;
    const hours12 = hours24 % 12 || 12;
    const meridiem = hours24 < 12 ? 'AM' : 'PM';
    return `Day ${this.day} · ${hours12}:${String(minutes).padStart(2, '0')} ${meridiem}`;
  }

  setHour(hour) {
    this.hours = ((hour % 24) + 24) % 24;
    this.sample();
    this.refreshPhase();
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
  }

  setSpeed(speed) {
    this.speed = Math.max(0, speed);
  }

  get isNight() {
    return this.phase === 'night';
  }
}
