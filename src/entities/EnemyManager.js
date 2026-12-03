/**
 * EnemyManager — owns the mobs and is the one place song effects are applied.
 * SongSystem calls `applySong`; the manager decides who is in range.
 */
import { Enemy } from './Enemy.js';
import { WORLD_DATA } from '../world/WorldData.js';

export class EnemyManager {
  constructor(scene, world, bus, combat = null) {
    this.world = world;
    this.bus = bus;
    this.combat = combat;
    this.enemies = WORLD_DATA.spawns.map(
      (spawn) => new Enemy(spawn.type, spawn, scene, world, bus, combat)
    );
  }

  update(dt, player) {
    for (const e of this.enemies) e.update(dt, player);
  }

  /**
   * Apply a resolved song to every enemy inside its radius.
   * Returns a summary the HUD can turn into legible feedback.
   */
  applySong(def, resolved, origin) {
    const summary = { def, radius: resolved.radius, affected: [], resisted: [], provoked: [] };

    for (const enemy of this.enemies) {
      const d = Math.hypot(enemy.position.x - origin.x, enemy.position.z - origin.z);
      if (d > resolved.radius) continue;

      let touched = false;
      if (resolved.enemySpeedMult < 1) {
        enemy.applySlow(resolved.duration, resolved.enemySpeedMult);
        touched = true;
        if (def.provokes && !enemy.aggroed) {
          enemy.provoke();
          summary.provoked.push(enemy);
        }
      }
      if (resolved.pacify) {
        const calmed = enemy.applyPacify(resolved.duration, resolved.pacify);
        if (calmed) touched = true;
        else summary.resisted.push(enemy);
      }
      if (touched) summary.affected.push(enemy);
    }

    if (summary.affected.length || summary.resisted.length) this.bus.emit('song:applied', summary);
    return summary;
  }

  resetAll() {
    for (const e of this.enemies) e.reset();
  }

  get count() {
    return this.enemies.length;
  }
}
