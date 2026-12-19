/**
 * SongSystem — the twisting state machine, and the heart of the game.
 *
 * One song can be casting at a time. Finished songs stay "playing" for their
 * duration, and several can play at once. Because duration / castTime = 5:
 *   three songs held at once is easy,
 *   four needs deliberate timing,
 *   five needs near-zero slack,
 *   six is impossible.
 *
 * Press a song key to cast it. Press it again while casting to cancel.
 * Shift + key cancels that song while it plays. X stops everything.
 */
import { CONFIG } from '../core/Config.js';
import { SONGS, resolveSong } from './SongData.js';

export class SongSystem {
  constructor(bus, player, enemies, targeting = null) {
    this.bus = bus;
    this.player = player;
    this.enemies = enemies;
    this.targeting = targeting;
    this.combat = enemies?.combat ?? null;

    this.time = 0;
    this.active = new Map(); // id -> { def, resolved, startedAt, until }
    this.cast = null; // { def, resolved, elapsed, pushback }
    this.immunityUntil = -1; // a broken cast cannot break again yet
    this.graceUntil = -1; // a completed cast is briefly unbreakable
    this.recoverUntil = -1; // after a fizzle

    bus.on('player:damage', (event = {}) => this.onPlayerDamaged(event));
    bus.on('player:downed', () => this.stopAll('downed'));
  }

  get activeCount() {
    return this.active.size;
  }

  get isCasting() {
    return !!this.cast;
  }

  /** Song stats come from the Player's attributes, never a stale copy. */
  get stats() {
    return this.player.songStats;
  }

  /* ---- Player input ---------------------------------------------------- */
  press(def, { cancel = false } = {}) {
    if (!def) return;

    if (this.player.downed) return;

    // Single-target songs need a live target in range before the cast starts,
    // so a wasted 2.8 second cast is never a surprise.
    if (def.targeted && !cancel) {
      const problem = this.validateTarget(def);
      if (problem) {
        this.bus.emit(problem.event, { def, target: problem.target });
        return;
      }
    }

    if (cancel) {
      if (this.active.has(def.id)) this.stopSong(def.id);
      else if (this.cast && this.cast.def.id === def.id) this.cancelCast();
      return;
    }

    // Same key while singing: cancel the cast.
    if (this.cast && this.cast.def.id === def.id) {
      this.cancelCast();
      return;
    }

    // Starting a song replaces any other in-progress cast. No penalty:
    // the song you were part-way through simply never lands.
    if (this.cast) {
      this.bus.emit('song:cancel', { def: this.cast.def, reason: 'replaced' });
    }

    // A fizzle is rolled at the start of the cast. It costs no resource, only
    // the 0.4 s it takes to find the note again.
    if (Math.random() < this.player.songStats.fizzleChance) {
      this.bus.emit('song:fizzle', { def, chance: this.player.songStats.fizzleChance });
      this.recoverUntil = this.time + 0.4;
      return;
    }

    const resolved = resolveSong(def, this.stats);
    this.cast = { def, resolved, elapsed: 0, pushback: 0 };
    this.bus.emit('song:cast-start', { def, resolved });
  }

  getTarget() {
    return this.targeting ? this.targeting.target : null;
  }

  /** Returns a { event, target } problem, or null when the cast may proceed. */
  validateTarget(def) {
    const target = this.getTarget();
    if (!target || target.dead) return { event: 'song:no-target' };
    // A woodland creature can be looked at, but songs are for foes.
    if (target.kind === 'critter') return { event: 'song:not-a-foe', target };
    if (def.range) {
      const distance = Math.hypot(
        target.position.x - this.player.position.x,
        target.position.z - this.player.position.z
      );
      if (distance > def.range) return { event: 'song:out-of-range', target };
    }
    return null;
  }

  cancelCast() {
    if (!this.cast) return;
    this.bus.emit('song:cancel', { def: this.cast.def, reason: 'manual' });
    this.cast = null;
  }

  /**
   * A hit either breaks the cast or pushes it back. A break needs damage of at
   * least 8 + poise; lighter hits only cost time, capped at half the cast.
   */
  onDamaged(amount) {
    if (!this.cast) return;
    const d = this.player.derived;

    const canBreak = this.time >= this.graceUntil && this.time >= this.immunityUntil;
    if (canBreak && amount >= d.breakThreshold) {
      const def = this.cast.def;
      this.cast = null;
      this.immunityUntil = this.time + 1;
      this.bus.emit('song:interrupt', { def, reason: 'break', amount });
      return;
    }

    const push = 0.35 * (1 - d.pushbackResist);
    const cap = this.cast.resolved.castTime * 0.5;
    const applied = Math.min(push, cap - this.cast.pushback);
    if (applied <= 0) return;
    this.cast.elapsed = Math.max(0, this.cast.elapsed - applied);
    this.cast.pushback += applied;
    this.bus.emit('song:pushback', { def: this.cast.def, amount: applied });
  }

  /**
   * A landed hit pushes or breaks a cast as before. If a Song of Thorns is
   * playing, the same hit also answers the attacker. This runs on player:damage,
   * before a lethal blow downs the bard and stops her songs.
   */
  onPlayerDamaged(event = {}) {
    this.onDamaged(event.amount ?? 0);
    const attacker = event.meta?.attacker;
    if (attacker?.kind === 'enemy') this.retaliate(attacker);
  }

  /**
   * Song of Thorns pays a blow back through the one damage pipeline, so song
   * power, warding, variance and crits all apply exactly as they do to a chant.
   */
  retaliate(attacker) {
    const entry = this.active.get('thorns');
    if (!entry || !this.combat || !attacker || attacker.dead || attacker.dormant) return null;
    const thorns = entry.resolved.thorns;
    if (!thorns) return null;

    const result = this.combat.deal(this.player, attacker, {
      base: thorns.base,
      type: thorns.type ?? 'arcane',
      source: entry.def.name,
      tags: ['song', 'thorns'],
    });
    if (result.applied) {
      this.bus.emit('song:thorns', { def: entry.def, target: attacker, result });
    }
    return result;
  }

  /** Manual break, kept for anything that must stop a cast outright. */
  interrupt() {
    if (!this.cast) return;
    this.bus.emit('song:interrupt', { def: this.cast.def, reason: 'manual' });
    this.cast = null;
  }

  stopSong(id) {
    const entry = this.active.get(id);
    if (!entry) return;
    this.active.delete(id);
    this.bus.emit('song:stop', { def: entry.def });
  }

  stopAll(reason = 'manual') {
    if (this.cast) {
      this.cast = null;
    }
    if (this.active.size) {
      this.active.clear();
      this.bus.emit('song:stop-all', { reason });
    }
  }

  /* ---- Tick ------------------------------------------------------------ */
  update(dt) {
    this.time += dt;

    if (this.cast) {
      this.cast.elapsed += dt;
      if (this.cast.elapsed >= this.cast.resolved.castTime) this.completeCast();
    }

    for (const [id, entry] of [...this.active]) {
      if (entry.resolved.bow) {
        while (
          this.time >= entry.nextShotAt &&
          entry.nextShotAt < entry.until
        ) {
          entry.nextShotAt += entry.resolved.bow.interval;
          this.fireArrow(entry);
        }
      }
      if (this.time >= entry.until) {
        this.active.delete(id);
        this.bus.emit('song:ended', { def: entry.def });
      }
    }

    this.player.modifiers.moveSpeed = this.getSpeedMultiplier();
  }

  completeCast() {
    const { def, resolved } = this.cast;
    this.cast = null;
    this.graceUntil = this.time + 0.5;

    const alreadyPlaying = this.active.has(def.id);
    const entry = {
      def,
      resolved,
      startedAt: this.time,
      until: this.time + resolved.duration,
      nextShotAt: this.time + (resolved.bow?.interval ?? 0),
    };
    this.active.set(def.id, entry);

    if (resolved.enemySpeedMult < 1 || resolved.pacify) {
      this.enemies.applySong(def, resolved, this.player.position);
    }

    if (resolved.dot) this.applyDot(def, resolved);

    this.bus.emit('song:played', { def, resolved, refreshed: alreadyPlaying });
    if (resolved.bow) this.fireArrow(entry, { initial: true });
  }

  /**
   * Loose one arrow from a bow song at the current target. The first shot is
   * part of the cast: if the target has left or died by then, the song never
   * starts, just like the threnody. Later shots simply wait for a valid
   * target or the song's next beat.
   */
  fireArrow(entry, { initial = false } = {}) {
    if (!this.combat) return;
    const problem = this.validateTarget(entry.def);
    if (problem) {
      if (initial) {
        this.active.delete(entry.def.id);
        this.bus.emit(problem.event, { def: entry.def, target: problem.target, late: true });
      }
      return;
    }

    const target = this.getTarget();
    const result = this.combat.deal(this.player, target, {
      base: entry.resolved.bow.base,
      type: entry.resolved.bow.type ?? 'arcane',
      source: entry.def.name,
      tags: ['song', 'arrow'],
    });
    // The shot leaves the string either way; a dodge should look like a dodge,
    // not like the song failing to fire.
    this.bus.emit('song:arrow', { def: entry.def, target, result });
    if (result.applied) this.bus.emit('song:struck', { def: entry.def, target });
  }

  /** Land a damage-over-time on the current target. Re-checks range: the mob
   *  has had 2.8 seconds to move or die while you were singing. */
  applyDot(def, resolved) {
    const problem = this.validateTarget(def);
    if (problem) {
      this.active.delete(def.id);
      this.bus.emit(problem.event, { def, target: problem.target, late: true });
      return;
    }
    const target = this.getTarget();
    target.applyDot({
      id: def.id,
      base: resolved.dot.base,
      interval: resolved.dot.interval,
      ticks: resolved.dot.ticks,
      type: resolved.dot.type,
      attacker: this.player,
      source: def.name,
    });
    target.provoke();
    this.bus.emit('song:struck', { def, target });
  }

  /* ---- Reads ----------------------------------------------------------- */
  getSpeedMultiplier() {
    let mult = 1;
    for (const entry of this.active.values()) {
      if (entry.resolved.moveSpeedMult !== 1) mult *= entry.resolved.moveSpeedMult;
    }
    return mult;
  }

  remaining(id) {
    const entry = this.active.get(id);
    if (!entry) return 0;
    return Math.max(0, entry.until - this.time);
  }

  isActive(id) {
    return this.active.has(id);
  }

  /** Everything the HUD needs, in one snapshot. */
  snapshot() {
    return {
      time: this.time,
      cast: this.cast
        ? {
            id: this.cast.def.id,
            name: this.cast.def.name,
            color: this.cast.def.color,
            progress: Math.min(1, this.cast.elapsed / this.cast.resolved.castTime),
            remaining: Math.max(0, this.cast.resolved.castTime - this.cast.elapsed),
          }
        : null,
      // Keyed by id: the bar asks for the state of the songs it carries, and
      // a song that is not on the bar simply is not asked about.
      songs: Object.fromEntries(
        SONGS.map((def) => {
          const entry = this.active.get(def.id);
          const casting = this.cast && this.cast.def.id === def.id;
          return [
            def.id,
            {
              state: casting ? 'casting' : entry ? 'active' : 'idle',
              progress: entry ? Math.max(0, (entry.until - this.time) / entry.resolved.duration) : 0,
              remaining: entry ? Math.max(0, entry.until - this.time) : 0,
            },
          ];
        })
      ),
      twist: this.active.size,
      max: CONFIG.songs.twistDisplayMax,
      speedMult: this.getSpeedMultiplier(),
    };
  }
}
