/**
 * HUD — the interface layer. Reads snapshots, writes DOM. Never touches the
 * simulation; every piece of feedback arrives through the event bus or update().
 */
import { CONFIG } from '../core/Config.js';
import { Compass } from './Compass.js';
import { clamp, toMph } from '../core/MathUtils.js';
import { ROLE_WORDS, sigilSvg } from './Sigils.js';

/** The tooltip's one-line summary: cast, duration, and where it lands. */
function describeSong(def) {
  const reach = def.targeted
    ? `${def.range} paces, one target`
    : def.radius
      ? `${def.radius} paces around`
      : 'on you';
  return `${def.castTime}s cast · ${def.duration}s · ${reach}`;
}

function hexToRgba(hex, alpha) {
  const raw = hex.replace('#', '');
  const full = raw.length === 3 ? [...raw].map((c) => c + c).join('') : raw;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export class HUD {
  constructor(container, bus, world, handlers = {}, loadout = null) {
    this.bus = bus;
    this.world = world;
    // Any action the HUD can call back into (today: clicking a song tile).
    // The HUD still owns no rules; the orchestrator decides what a click means.
    this.handlers = handlers;
    // The bar is the loadout, not the songbook: ten slots, songs read from here.
    this.loadout = loadout;
    this.slotEls = [];
    this.loadoutVersion = -1;
    this.plates = [];
    this.toastCount = 0;

    const root = document.createElement('div');
    root.className = 'hud';
    root.innerHTML = `
      <div class="compass"></div>

      <div class="target is-hidden">
        <div class="target-name"></div>
        <div class="target-line"></div>
        <div class="target-hp"><i></i></div>
        <div class="target-tags"></div>
      </div>

      <div class="hud-left">
      <div class="player-frame">
        <span class="pf-crest" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M7 3.5v6.4a5 5 0 0 0 10 0V3.5" />
            <path d="M5 8.5h14" />
            <path d="M10 6.4v7.9" />
            <path d="M12 6.4v8.6" />
            <path d="M14 6.4v7.9" />
          </svg>
        </span>
        <span class="pf-main">
          <span class="pf-head">
            <span class="pf-level">lv 1</span>
            <span class="pf-name">${CONFIG.player.name}</span>
            <span class="pf-role">songbinder</span>
          </span>
          <span class="pf-hp"><i class="pf-hp-fill"></i></span>
          <span class="pf-xp" title="experience"><i class="pf-xp-fill"></i></span>
          <span class="pf-foot">
            <span class="pf-hp-num">${CONFIG.player.vitalityMax}</span>
            <span class="pf-hp-max">/ ${CONFIG.player.vitalityMax}</span>
            <span class="pf-state">at ease</span>
          </span>
          <span class="pf-speed">
            <span class="pf-speed-label">speed</span>
            <span class="pf-speed-num">0.0</span>
            <span class="pf-speed-unit">mph</span>
          </span>
          <span class="pf-clock">
            <span class="pf-clock-label">Spring</span>
            <span class="pf-clock-num">Wk 1 · 7:30 AM</span>
          </span>
        </span>
      </div>

        <div class="hud-top">
          <span class="place-name">${world.data.zone}</span>
        </div>
        <div class="resource-bar" aria-label="Camp resources">
          <span class="res-chip" data-res="ore" title="Ore from mining camps"><i></i><b>0</b><em>ore</em></span>
          <span class="res-chip" data-res="pelts" title="Pelts from trapping camps"><i></i><b>0</b><em>pelts</em></span>
          <span class="res-chip" data-res="meat" title="Smoked meat from smokehouses"><i></i><b>0</b><em>meat</em></span>
          <span class="res-chip" data-res="fish" title="Fish from fish houses"><i></i><b>0</b><em>fish</em></span>
          <span class="res-chip" data-gold title="Wren's gold: listeners tip her when a song ends"><i></i><b>0</b><em>gold</em></span>
          <button class="res-chip res-open" type="button" data-open="ledger" title="Open the Camp Ledger (R)">ledger</button>
          <button class="res-chip res-open" type="button" data-open="events" title="Open World Events (E)">events</button>
        </div>
      </div>

      <div class="hud-bottom">
        <div class="castbar is-hidden">
          <div class="castbar-head">
            <span class="castbar-name">Singing</span>
            <span class="castbar-time">0.0s</span>
          </div>
          <div class="castbar-track"><i class="castbar-fill"></i></div>
        </div>

        <div class="twist">
          <span>twist</span>
          <span class="twist-pips">${'<i></i>'.repeat(5)}</span>
          <span class="twist-count">0 / 5</span>
        </div>

        <div class="songbar"></div>
      </div>
      <div class="toasts"></div>
      <div class="nameplates"></div>
      <div class="floaters"></div>
      <div class="damage-flash"></div>
    `;
    container.appendChild(root);

    this.root = root;
    this.placeName = root.querySelector('.place-name');
    this.targetEl = root.querySelector('.target');
    this.targetName = root.querySelector('.target-name');
    this.targetLine = root.querySelector('.target-line');
    this.targetTags = root.querySelector('.target-tags');
    this.targetHp = root.querySelector('.target-hp i');
    this.castbar = root.querySelector('.castbar');
    this.castbarName = root.querySelector('.castbar-name');
    this.castbarTime = root.querySelector('.castbar-time');
    this.castbarFill = root.querySelector('.castbar-fill');
    this.playerFrame = root.querySelector('.player-frame');
    this.pfFill = root.querySelector('.pf-hp-fill');
    this.pfNum = root.querySelector('.pf-hp-num');
    this.pfMax = root.querySelector('.pf-hp-max');
    this.pfState = root.querySelector('.pf-state');
    this.pfSpeed = root.querySelector('.pf-speed-num');
    this.pfClock = root.querySelector('.pf-clock-num');
    this.pfClockLabel = root.querySelector('.pf-clock-label');
    this.pfLevel = root.querySelector('.pf-level');
    this.pfXp = root.querySelector('.pf-xp');
    this.pfXpFill = root.querySelector('.pf-xp-fill');
    this.resChips = {};
    for (const chip of root.querySelectorAll('.res-chip[data-res]')) {
      this.resChips[chip.dataset.res] = { num: chip.querySelector('b'), last: null };
    }
    this.goldChip = root.querySelector('.res-chip[data-gold] b');
    this.lastGold = null;
    root.querySelectorAll('.res-open').forEach((button) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        if (button.dataset.open === 'events') this.handlers.onEvents?.();
        else this.handlers.onLedger?.();
      });
    });
    this.lastLevel = '';
    this.lastXpFill = '';
    this.lastClock = '';
    this.lastPhase = '';
    this.twistPips = [...root.querySelectorAll('.twist-pips i')];
    this.twistCount = root.querySelector('.twist-count');
    this.songsEl = root.querySelector('.songbar');
    this.toastsEl = root.querySelector('.toasts');
    this.nameplatesEl = root.querySelector('.nameplates');
    this.floatersEl = root.querySelector('.floaters');
    this.floaters = [];
    this.flashEl = root.querySelector('.damage-flash');

    this.buildSongSlots();
    this.bindEvents();

    this.compass = new Compass(root.querySelector('.compass'), world);

    this.flashTimer = 0;
    this.lastPlace = '';
    this.lastTargetKey = '';
    this.lastCastName = '';
    this.lastCastTime = '';
    this.lastPfState = 'at ease';
    this.lastPfSpeed = '';
  }

  /** Resource totals under the place name; written only when a number changes. */
  setResources(resources) {
    if (!resources?.totals) return;
    for (const [kind, chip] of Object.entries(this.resChips)) {
      const value = resources.totals[kind] ?? 0;
      if (value === chip.last) continue;
      chip.last = value;
      chip.num.textContent = value;
    }
  }

  /** Wren's purse in the gold economy; written only when it changes. */
  setGold(value) {
    const n = Math.round((value ?? 0) * 10) / 10;
    if (n === this.lastGold) return;
    this.lastGold = n;
    if (this.goldChip) this.goldChip.textContent = Number.isInteger(n) ? String(n) : n.toFixed(1);
  }

  /**
   * The bar: one small tile per loadout slot. Ten of them, keyed 1–9 and 0 —
   * the name and numbers live in the hover tooltip, so the row stays narrow.
   * Rebuilt only when the loadout changes, never per frame.
   */
  buildSongSlots() {
    this.songsEl.innerHTML = '';
    this.slotEls = this.loadout.snapshot().map((slot) => {
      const el = document.createElement('div');
      el.className = 'song-btn';
      el.setAttribute('role', 'button');

      if (!slot.def) {
        el.classList.add('is-empty');
        el.innerHTML = `<span class="sbtn-key">${slot.keyLabel}</span><span class="sbtn-empty">·</span>`;
        el.title = `Slot ${slot.keyLabel} — empty. Press H for the songbook.`;
        this.songsEl.appendChild(el);
        return { el, def: null };
      }

      const def = slot.def;
      el.style.setProperty('--song-color', def.color);
      el.style.setProperty('--song-glow', hexToRgba(def.color, 0.45));
      el.style.setProperty('--song-dim', hexToRgba(def.color, 0.14));
      el.title = `${def.name} — ${describeSong(def)}`;
      el.innerHTML = `
        <span class="sbtn-key">${slot.keyLabel}</span>
        <span class="sbtn-icon">${sigilSvg(def.role)}</span>
        <span class="sbtn-fill"></span>
        <span class="sbtn-tip">
          <b>${def.name}</b>
          <span>${ROLE_WORDS[def.role] ?? def.role} · ${describeSong(def)}</span>
          <em>${def.hint}</em>
        </span>
      `;
      el.addEventListener('click', () => this.handlers.onSong?.(def));
      this.songsEl.appendChild(el);
      return { el, def, fill: el.querySelector('.sbtn-fill'), lastState: '', lastFill: '' };
    });
    this.loadoutVersion = this.loadout.version;
  }

  bindEvents() {
    this.bus.on('enemy:aggro', (enemy) => {
      this.toast(`${enemy.def.name} notices you.`, 'aggro');
    });
    this.bus.on('enemy:leash', (enemy) => {
      this.toast(`${enemy.def.name} loses interest and turns back.`, 'muted');
    });
    this.bus.on('song:interrupt', (e) => {
      this.toast(`The ${e.def.name} breaks on the impact.`, 'warn');
    });
    this.bus.on('song:cancel', (e) => {
      if (e.reason === 'manual') this.toast('Song released.', 'muted');
    });
    this.bus.on('song:stop', (e) => {
      this.toast(`${e.def.name} falls silent.`, 'muted');
    });
    this.bus.on('song:stop-all', () => {
      this.toast('All songs released.', 'muted');
    });
    this.bus.on('song:applied', (summary) => {
      const { def, affected, resisted } = summary;
      const names = affected.map((e) => e.def.name);
      if (def.role === 'slow' && affected.length) {
        this.toast(`Languor drags at ${this.listNames(names)}.`, 'slow');
      }
      if (def.role === 'pacify') {
        if (affected.length) this.toast(`Stillheart settles ${this.listNames(names)}.`, 'calm');
        for (const enemy of resisted) {
          this.toast(`${enemy.def.name} is too enraged to be calmed.`, 'warn');
        }
      }
    });
    this.bus.on('song:struck', (e) => {
      this.toast(`${e.def.name} finds ${e.target.def.name}.`, 'warn');
    });
    this.bus.on('song:no-target', (e) => {
      this.toast(`${e.def.name} needs a target — click a foe first.`, 'warn');
    });
    this.bus.on('song:not-a-foe', (e) => {
      this.toast(`${e.target.name} is not a foe.`, 'muted');
    });
    this.bus.on('song:out-of-range', (e) => {
      this.toast(`${e.target.def.name} is out of reach.`, 'warn');
    });
    this.bus.on('enemy:died', (e) => {
      const rivalKill = e.meta?.attacker?.kind === 'enemy' || (e.meta?.tags ?? []).includes('camp-war');
      if (rivalKill) {
        const killer = e.meta?.attacker?.name ?? 'A rival';
        this.toast(`${killer} fells ${e.enemy.def.name}.`, 'muted');
        return;
      }
      const xp = e.enemy.xpValue ?? 0;
      this.toast(xp > 0 ? `${e.enemy.def.name} falls. +${xp} xp` : `${e.enemy.def.name} falls.`, 'muted');
    });
    this.bus.on('damage:dealt', (e) => {
      if (e.defender.kind === 'enemy' && e.attacker?.kind !== 'enemy') this.spawnFloater(e);
    });
    this.bus.on('player:damage', () => this.flash());
    this.bus.on('player:downed', () => this.flash());
    this.bus.on('song:played', (e) => {
      if (e.refreshed) this.toast(`${e.def.name} renewed.`, 'muted');
    });
  }

  listNames(names) {
    if (names.length <= 1) return names[0] ?? 'nothing';
    if (names.length === 2) return `${names[0]} and ${names[1]}`;
    return `${names.length} foes`;
  }

  /**
   * World clock from systems/DayCycle.js; the phase tints the row. The label
   * shows the season name so the HUD carries the calendar, not the visuals.
   */
  setClock(text, phase, label = null) {
    if (label != null && label !== this.lastClockLabel) {
      this.lastClockLabel = label;
      this.pfClockLabel.textContent = label;
    }
    if (text !== this.lastClock) {
      this.lastClock = text;
      this.pfClock.textContent = text;
    }
    if (phase !== this.lastPhase) {
      this.lastPhase = phase;
      this.playerFrame.dataset.phase = phase;
    }
  }

  toast(text, tone = 'muted') {
    const el = document.createElement('div');
    el.className = `toast tone-${tone}`;
    el.textContent = text;
    this.toastsEl.appendChild(el);
    this.toastCount++;
    if (this.toastsEl.children.length > 4) this.toastsEl.removeChild(this.toastsEl.firstChild);
    setTimeout(() => {
      el.classList.add('is-out');
      setTimeout(() => el.remove(), 600);
    }, 3400);
  }

  flash() {
    this.flashEl.classList.add('show');
    this.flashTimer = 0.14;
  }

  attachEnemies(enemies) {
    this.nameplatesEl.innerHTML = '';
    this.plates = enemies.map((enemy) => {
      const el = document.createElement('div');
      el.className = 'nameplate';
      el.innerHTML = `<span class="np-name"></span><span class="np-hp"><i></i></span><span class="np-tags"></span>`;
      const nameEl = el.querySelector('.np-name');
      // `enemy.name` carries the camp's own title (Ashfang Raider and so on).
      nameEl.textContent = enemy.name ?? enemy.def.name;
      nameEl.style.color = enemy.def.con;
      this.nameplatesEl.appendChild(el);
      return {
        el,
        enemy,
        nameEl,
        tagsEl: el.querySelector('.np-tags'),
        hpEl: el.querySelector('.np-hp'),
        hpFill: el.querySelector('.np-hp i'),
        tagText: '',
      };
    });
  }

  update(snapshot, player, camera, dt, target, progression = null) {
    // Compass strip: heading, cardinals, and the places worth walking to.
    this.compass.update(camera, player);

    // Player frame — her name, her health, and what she is doing.
    const pct = player.maxVitality ? player.vitality / player.maxVitality : 0;
    this.pfFill.style.transform = `scaleX(${clamp(pct, 0, 1)})`;
    const vit = String(Math.ceil(player.vitality));
    if (this.pfNum.textContent !== vit) this.pfNum.textContent = vit;
    const max = `/ ${Math.ceil(player.maxVitality)}`;
    if (this.pfMax.textContent !== max) this.pfMax.textContent = max;
    this.playerFrame.classList.toggle('is-low', pct < 0.32);
    this.playerFrame.classList.toggle('is-downed', player.downed);

    // Level and the bar to the next one. XP is earned, so it is worth a frame
    // of screen space of its own rather than only a toast at the moment it lands.
    if (progression) {
      const level = String(progression.level);
      if (level !== this.lastLevel) {
        this.lastLevel = level;
        this.pfLevel.textContent = `lv ${level}`;
      }
      const frac = progression.atMaxLevel
        ? 1
        : clamp(progression.xp / Math.max(1, progression.xpToNext), 0, 1);
      const fill = frac.toFixed(3);
      if (fill !== this.lastXpFill) {
        this.lastXpFill = fill;
        this.pfXpFill.style.transform = `scaleX(${fill})`;
        this.pfXp.title = progression.atMaxLevel
          ? `level ${level} · full`
          : `level ${level} · ${Math.floor(progression.xp)} / ${progression.xpToNext} xp`;
      }
    }
    const state = player.downed
      ? 'downed'
      : player.singing
        ? 'singing'
        : player.inCombat
          ? 'in combat'
          : 'at ease';
    if (state !== this.lastPfState) {
      this.lastPfState = state;
      this.pfState.textContent = state;
    }
    // Actual ground speed, shown in mph while the simulation stays metric.
    const speed = toMph(Math.hypot(player.velocity.x, player.velocity.z)).toFixed(1);
    if (speed !== this.lastPfSpeed) {
      this.lastPfSpeed = speed;
      this.pfSpeed.textContent = speed;
    }

    // Place name
    const place = this.world.locationName(player.position.x, player.position.z, player.position.y);
    if (place !== this.lastPlace) {
      this.lastPlace = place;
      this.placeName.textContent = place;
    }

    // Twists
    const twistText = `${snapshot.twist} / ${snapshot.max}`;
    if (this.twistCount.textContent !== twistText) this.twistCount.textContent = twistText;
    this.twistPips.forEach((pip, i) => pip.classList.toggle('on', i < snapshot.twist));

    // Cast bar — the loudest thing on screen while a song is being sung.
    const cast = snapshot.cast;
    if (cast) {
      this.castbar.classList.remove('is-hidden');
      this.castbar.style.setProperty('--cast-color', cast.color);
      this.castbarFill.style.transform = `scaleX(${cast.progress.toFixed(3)})`;
      if (this.lastCastName !== cast.name) {
        this.lastCastName = cast.name;
        this.castbarName.textContent = cast.name;
      }
      const timeText = `${cast.remaining.toFixed(1)}s`;
      if (this.lastCastTime !== timeText) {
        this.lastCastTime = timeText;
        this.castbarTime.textContent = timeText;
      }
    } else if (!this.castbar.classList.contains('is-hidden')) {
      this.castbar.classList.add('is-hidden');
      this.lastCastName = '';
      this.lastCastTime = '';
    }

    // Song bar — one tile per slot. The twist meter above is still the ceiling
    // on how many of these can actually be in the air at once.
    if (this.loadoutVersion !== this.loadout.version) this.buildSongSlots();
    for (const slot of this.slotEls) {
      if (!slot.def) continue;
      const info = snapshot.songs[slot.def.id];
      if (!info) continue;

      const state = info.state;
      if (slot.lastState !== state) {
        slot.lastState = state;
        slot.el.classList.toggle('is-active', state === 'active');
        slot.el.classList.toggle('is-casting', state === 'casting');
      }

      const fill = (state === 'active' ? info.progress : 0).toFixed(3);
      if (fill !== slot.lastFill) {
        slot.lastFill = fill;
        slot.fill.style.transform = `scaleX(${fill})`;
      }
    }

    // Flash decay
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.flashEl.classList.remove('show');
    }

    this.updateNameplates(camera, player);
    this.updateFloaters(camera, dt);
    this.updateTarget(target, player);
  }

  /** The target window: who is selected, how far, and what is on them. */
  updateTarget(target, player) {
    if (!target) {
      if (this.lastTargetKey !== '') {
        this.lastTargetKey = '';
        this.targetEl.classList.add('is-hidden');
      }
      return;
    }

    this.targetEl.classList.remove('is-hidden');
    const hpPct = target.vitalityMax ? target.vitality / target.vitalityMax : 1;
    const label = target.getLabel();
    // A dormant foe has no wound to show: hide the bar rather than fill it.
    this.targetHp.parentElement.style.visibility = label.hideVitality ? 'hidden' : '';
    this.targetHp.style.transform = `scaleX(${clamp(hpPct, 0, 1)})`;
    const distance = Math.hypot(
      target.position.x - player.position.x,
      target.position.z - player.position.z
    );
    // The mob's real movement, read off the simulation — a slow is visible here.
    const speed = target.animSpeed ?? 0;
    const moving = speed > 0.2;
    const key = `${target.type}|${label.hideVitality ? 'x' : 'y'}|${Math.round(distance)}|${moving ? Math.round(speed * 10) : 0}|${label.tags.map((t) => t.text).join(',')}`;
    if (key === this.lastTargetKey) return;
    this.lastTargetKey = key;

    this.targetName.textContent = label.name;
    this.targetName.style.color = label.con;
    const paces = `${Math.round(distance)} paces`;
    this.targetLine.innerHTML = moving
      ? `${label.rank} · ${paces} · <span class="target-speed">${toMph(speed).toFixed(1)} mph</span>`
      : `${label.rank} · ${paces}`;
    this.targetTags.innerHTML = label.tags.length
      ? label.tags.map((t) => `<span class="${t.tone}">${t.text}</span>`).join(' · ')
      : '<span class="idle">unaware</span>';
  }

  updateNameplates(camera, player) {
    for (const plate of this.plates) {
      const enemy = plate.enemy;
      const dx = enemy.position.x - player.position.x;
      const dz = enemy.position.z - player.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 72) {
        if (plate.el.style.display !== 'none') plate.el.style.display = 'none';
        continue;
      }

      if (enemy.dead) {
        if (plate.el.style.display !== 'none') plate.el.style.display = 'none';
        continue;
      }

      // Nameplates are DOM, so the depth buffer cannot hide them: ask the
      // cave shell whether it is in the way (the door gap still lets them show).
      const anchorY = enemy.position.y + enemy.model.height + 0.3;
      if (this.world.isOccluded(camera, enemy.position.x, anchorY, enemy.position.z)) {
        if (plate.el.style.display !== 'none') plate.el.style.display = 'none';
        continue;
      }

      const p = this.projectToScreen(
        enemy.position.x,
        anchorY,
        enemy.position.z,
        camera
      );
      if (!p.visible) {
        if (plate.el.style.display !== 'none') plate.el.style.display = 'none';
        continue;
      }

      plate.el.style.display = '';
      plate.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
      plate.el.style.opacity = String(clamp(1 - (dist - 48) / 28, 0.2, 1));

      const hpPct = enemy.vitalityMax ? clamp(enemy.vitality / enemy.vitalityMax, 0, 1) : 1;
      plate.hpEl.style.visibility = hpPct < 0.999 ? 'visible' : 'hidden';
      plate.hpFill.style.transform = `scaleX(${hpPct})`;

      const label = enemy.getLabel();
      const tagText = label.tags.map((t) => t.text).join(' · ');
      if (tagText !== plate.tagText) {
        plate.tagText = tagText;
        plate.tagsEl.innerHTML = label.tags
          .map((t) => `<span class="${t.tone}">${t.text}</span>`)
          .join(' · ');
      }
    }
  }

  /** World point to screen pixels, using the camera this frame was rendered with. */
  projectToScreen(x, y, z, camera) {
    const e = camera.matrixWorldInverse.elements;
    const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const vy = e[1] * x + e[5] * y + e[9] * z + e[13];
    const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
    const pm = camera.projectionMatrix.elements;
    const cx = pm[0] * vx + pm[4] * vy + pm[8] * vz + pm[12];
    const cy = pm[1] * vx + pm[5] * vy + pm[9] * vz + pm[13];
    const cw = pm[3] * vx + pm[7] * vy + pm[11] * vz + pm[15];

    if (cw <= 0.001) return { visible: false, x: 0, y: 0 };
    const nx = cx / cw;
    const ny = cy / cw;
    if (nx < -1.15 || nx > 1.15 || ny < -1.15 || ny > 1.15) {
      return { visible: false, x: 0, y: 0 };
    }
    return {
      visible: true,
      x: (nx * 0.5 + 0.5) * window.innerWidth,
      y: (-ny * 0.5 + 0.5) * window.innerHeight,
    };
  }

  /** Floating damage numbers — the fastest way to feel a hit land. */
  spawnFloater({ defender, result }) {
    if (this.floaters.length > 18) return;
    const el = document.createElement('div');
    el.className = result.crit ? 'floater is-crit' : 'floater';
    el.textContent = result.crit ? `${result.amount}!` : `${result.amount}`;
    this.floatersEl.appendChild(el);
    this.floaters.push({
      el,
      x: defender.position.x + (Math.random() - 0.5) * 0.7,
      y: defender.position.y + (defender.model ? defender.model.height : 1.6) * 0.9,
      z: defender.position.z + (Math.random() - 0.5) * 0.7,
      life: 0.95,
      total: 0.95,
    });
  }

  updateFloaters(camera, dt) {
    if (!this.floaters.length) return;
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life -= dt;
      f.y += dt * 1.2;
      if (f.life <= 0) {
        f.el.remove();
        this.floaters.splice(i, 1);
        continue;
      }
      const p = this.projectToScreen(f.x, f.y, f.z, camera);
      if (!p.visible) {
        f.el.style.display = 'none';
        continue;
      }
      f.el.style.display = '';
      f.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(clamp((f.life / f.total) * 1.6, 0, 1));
    }
  }
}
