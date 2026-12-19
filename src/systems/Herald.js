/**
 * Herald — the traveller: the pool it is being built into, and the traits it
 * is learning. Nothing else.
 *
 * It is an ordinary `herald` mob in the enemy list, so it moves, animates and
 * can be clicked like any other. This system owns the one thing that mob
 * cannot know about itself: its final vitality, fed by every death in the
 * vale, and the traits its cowed camps teach it.
 *
 * It is deliberately invisible work. The model never changes size, the target
 * window shows no health bar, and no toast ever says what is happening. The
 * only proof is the debug snapshot.
 *
 * The fight does not open in this pass. `shouldAwaken()` returns false;
 * `awaken()` is the debug hook (`__bard.herald.awaken()` in the console).
 */
import { CONFIG } from '../core/Config.js';
import { HERALD_TRAITS, traitForCamp } from './HeraldData.js';

const H = CONFIG.herald;

export class Herald {
  constructor(bus, enemies = []) {
    this.bus = bus;
    this.enemy = enemies.find((e) => e.type === 'herald') ?? null;

    // Vitality added on top of `baseVitality`, and the traits learned.
    this.builtHp = 0;
    this.traits = [];
    this.awake = false;

    if (this.enemy) {
      this.enemy.dormant = true;
      this.enemy.awake = false;
      this.claim();
    }

    bus.on('enemy:died', ({ enemy, meta }) => this.onKill(enemy, meta));
    bus.on('camp:cleared', ({ key }) => this.onCampCleared(key));
  }

  /** What it would have, if it were ever fought. */
  get totalHp() {
    return H.baseVitality + this.builtHp;
  }

  /** The pool lives on the entity, never in the shared config row. */
  claim() {
    if (!this.enemy) return;
    this.enemy.vitalityMax = this.totalHp;
    if (!this.awake) this.enemy.vitality = this.totalHp;
  }

  onKill(enemy, meta = {}) {
    if (!this.enemy || enemy === this.enemy) return;
    // Camp-war kills pay the player no xp, so they do not feed the pool.
    if (meta?.attacker?.kind === 'enemy' || (meta?.tags ?? []).includes('camp-war')) return;
    // Only a death that paid xp is a real death (the scarecrow never dies).
    if (!(enemy.xpValue > 0)) return;
    this.builtHp += H.hpPerKill;
    this.claim();
    this.bus.emit('herald:changed', this.snapshot());
  }

  onCampCleared(camp) {
    this.builtHp += H.campClearHp;
    const trait = traitForCamp(camp);
    if (trait && !this.traits.includes(trait.id)) {
      this.traits.push(trait.id);
      this.bus.emit('herald:learn', { trait });
    }
    this.claim();
    this.bus.emit('herald:changed', this.snapshot());
  }

  /**
   * The trigger. Nothing opens the fight yet: no ritual, no count and no hour
   * has been chosen for it. This is the one place to write it.
   */
  shouldAwaken() {
    return H.canAwaken;
  }

  update() {
    if (!this.awake && this.shouldAwaken()) this.awaken();
  }

  /** Debug only: open the fight now. Returns false if there is nothing to wake. */
  awaken() {
    if (!this.enemy || this.awake) return false;
    this.awake = true;
    this.enemy.dormant = false;
    this.enemy.awake = true;
    this.enemy.name = H.awakeName;
    this.claim();
    this.enemy.vitality = this.totalHp;
    this.enemy.provoke();
    this.bus.emit('herald:awake', this.snapshot());
    this.bus.emit('herald:changed', this.snapshot());
    return true;
  }

  snapshot() {
    return {
      awake: this.awake,
      hp: this.totalHp,
      bonus: this.builtHp,
      traits: [...this.traits],
      x: this.enemy ? +this.enemy.position.x.toFixed(1) : null,
      z: this.enemy ? +this.enemy.position.z.toFixed(1) : null,
    };
  }

  serialize() {
    return { hp: this.builtHp, traits: [...this.traits], awake: this.awake };
  }

  restore(data) {
    if (!data) return false;
    const hp = Math.floor(Number(data.hp));
    this.builtHp = Number.isFinite(hp) ? Math.max(0, hp) : 0;
    this.traits = Array.isArray(data.traits)
      ? [...new Set(data.traits)].filter((id) => HERALD_TRAITS.some((t) => t.id === id))
      : [];
    this.claim();
    if (data.awake) this.awaken();
    this.bus.emit('herald:changed', this.snapshot());
    return true;
  }
}
