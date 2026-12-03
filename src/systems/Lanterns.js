/**
 * Lanterns — the one owner of everything lantern-shaped.
 *
 * It keeps the carried lamp and the placed ones in one place, because they
 * share a rule: the game has exactly one real point light, and it belongs to
 * the lamp in Wren's hand. Placed lanterns are decals (render/LanternField.js)
 * and never touch the light list.
 *
 * Types live in systems/LanternData.js. Equipping is a data swap:
 * the same mesh, the same light, a new colour / distance / intensity and a new
 * set of granted stats. Nothing is created or destroyed, so equip and toggle
 * can never recompile a shader mid-frame.
 */
import { CONFIG } from '../core/Config.js';
import { Lantern } from '../render/Lantern.js';
import { LanternField } from '../render/LanternField.js';
import { DEFAULT_LANTERN_ID, LANTERNS, lanternById, resolveLantern } from './LanternData.js';

export class Lanterns {
  constructor(scene, world, player, bus) {
    this.world = world;
    this.player = player;
    this.bus = bus;

    const start = lanternById(DEFAULT_LANTERN_ID);
    this.carried = new Lantern(scene, player.model.lanternAnchor, resolveLantern(start));
    this.field = new LanternField(scene, world, world.data.camp.lanterns ?? []);

    this.equippedId = start.id;
    this._appliedStats = {};
    this.applyStats(start);

    // Placed posts are solid, like the camp's tents and cart.
    for (const lamp of this.field.lamps) {
      world.collision.addCircle(lamp.x, lamp.z, 0.18, 'camp-lantern');
    }
  }

  update(dt, { night = 0, speedRatio = 0 } = {}) {
    this.carried.update(dt, { night, speedRatio });
    this.field.update(dt, night);
  }

  /* ---- Carried lamp ---------------------------------------------------- */

  toggleCarried() {
    const lit = this.carried.toggle();
    this.bus.emit('lantern:toggled', {
      placed: false,
      lit,
      name: this.carried.type.name,
    });
    return lit;
  }

  /** Equip by type id. The mesh, light and stats all follow the data row. */
  equip(id) {
    const def = lanternById(id);
    this.carried.setType(resolveLantern(def));
    this.carried.setEquipped(true);
    this.equippedId = def.id;
    this.applyStats(def);
    this.bus.emit('lantern:equipped', def);
    return def;
  }

  /** Put the lamp away: no light, no mesh, no stats. Inventory calls this. */
  unequip() {
    this.carried.setEquipped(false);
    this.equippedId = null;
    this.applyStats(null);
    return null;
  }

  /** Next type in the table — how a test or a later hotbar pages through them. */
  cycle() {
    const index = LANTERNS.findIndex((lantern) => lantern.id === this.equippedId);
    return this.equip(LANTERNS[(index + 1) % LANTERNS.length].id);
  }

  /**
   * Stats are granted while the lamp is carried. Only the keys this lamp
   * grants are touched, and the previous values are restored on the way out,
   * so buffs from songs or gear are never clobbered.
   */
  applyStats(def) {
    for (const [stat, base] of Object.entries(this._appliedStats)) {
      this.player.stats[stat] = base;
    }
    this._appliedStats = {};
    if (!def) return;

    for (const [stat, bonus] of Object.entries(def.stats ?? {})) {
      this._appliedStats[stat] = this.player.stats[stat] ?? 0;
      this.player.stats[stat] = this._appliedStats[stat] + bonus;
    }
  }

  /* ---- Placed lanterns ------------------------------------------------- */

  /** Clicks a lamp eats are returned as a shorter list; the rest go to targeting. */
  handleClicks(clicks, camera, night = 1) {
    if (!this.field.count || !clicks.length) return clicks;
    const rest = [];
    for (const click of clicks) {
      const lamp = this.field.pick(click.nx, click.ny, camera, CONFIG.lantern.pickRange);
      if (!lamp) {
        rest.push(click);
        continue;
      }
      const lit = this.field.toggle(lamp);
      this.bus.emit('lantern:toggled', {
        placed: true,
        lit,
        name: 'Camp lantern',
        // A daytime click only sets the lamp's evening state; it stays dark now.
        daylight: night < CONFIG.lantern.onFrom,
      });
    }
    return rest;
  }

  reset() {
    const def = lanternById(DEFAULT_LANTERN_ID);
    this.carried.setType(resolveLantern(def));
    this.carried.setEquipped(true);
    this.carried.setLit(true);
    this.equippedId = def.id;
    this.applyStats(def);
    this.field.reset();
  }

  /* ---- Debug ----------------------------------------------------------- */

  get state() {
    return {
      equipped: this.equippedId,
      lit: this.carried.lit,
      intensity: +this.carried.light.intensity.toFixed(1),
      radius: +(this.carried.type.distance / CONFIG.lantern.distance).toFixed(2),
      placed: this.field.lamps.map((lamp) => lamp.on),
    };
  }
}
