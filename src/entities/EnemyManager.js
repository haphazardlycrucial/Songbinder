/**
 * EnemyManager — owns the mobs and is the one place song effects are applied.
 * SongSystem calls `applySong`; the manager decides who is in range.
 *
 * It also keeps the wild tribe's packs: raiders that wander together. A pack
 * of three walks to the middle of its camp, meets there, and then walks out
 * as a knot, idling round a camp-wide meeting point for a while before each
 * member drifts off on its own. The pack never closes its own gap, so a pack
 * thinned by a fight regroups by leashing home instead.
 */
import { Enemy } from './Enemy.js';
import { EnemyStore } from './EnemyStore.js';
import { WORLD_DATA } from '../world/WorldData.js';
import { CONFIG } from '../core/Config.js';

const CW = CONFIG.campWars;
const PACK_SIZE = 3; // raiders in a pack
const GATHER_RADIUS = 4.5; // close enough to the camp middle to count as met
const GATHER_TIMEOUT = 15; // seconds the pack may take to gather
const PACK_IDLE = 12; // seconds spent standing about at the middle
const PACK_GREET_RADIUS = 7; // pack members swap names at this distance and closer

/** Group posted mobs of one camp into packs. */
function buildPacks(enemies) {
  const byCamp = new Map();
  for (const e of enemies) {
    if (!e.packCamp) continue;
    if (!byCamp.has(e.packCamp)) byCamp.set(e.packCamp, []);
    byCamp.get(e.packCamp).push(e);
  }

  const packs = [];
  for (const [camp, members] of byCamp) {
    for (let i = 0; i < members.length; i += PACK_SIZE) {
      const group = members.slice(i, i + PACK_SIZE);
      const pack = { camp, members: group, cx: 0, cz: 0, state: 'scatter', wait: 4 + Math.random() * 6 };
      for (const m of group) {
        m.pack = pack;
        pack.cx += m.home.x;
        pack.cz += m.home.z;
      }
      pack.cx /= group.length;
      pack.cz /= group.length;
      packs.push(pack);
    }
  }
  return packs;
}

export class EnemyManager {
  constructor(scene, world, bus, combat = null, campWars = null) {
    this.world = world;
    this.bus = bus;
    this.combat = combat;
    this.campWars = campWars;
    this.lastPlayer = null;
    this._warTimer = 0;
    this.enemies = WORLD_DATA.spawns.map((spawn, index) => {
      if (spawn.id == null) spawn.id = `e${index}`;
      return new Enemy(spawn.type, spawn, scene, world, bus, combat);
    });
    this.packs = buildPacks(this.enemies);
    this._saveTimer = 6;
    this.applySaved(EnemyStore.read());
    this.bus.on('enemy:died', () => this.saveRoster());
    this.bus.on('enemy:respawn', () => this.saveRoster());
  }

  /** Write the roster now: death, respawn and the slow six-second tick. */
  saveRoster() {
    EnemyStore.write(this.enemies.map((e) => e.saveState()));
  }

  /** Restore positions, health and down state from the saved roster. */
  applySaved(list) {
    if (!list) return;
    const byId = new Map();
    for (const enemy of this.enemies) if (enemy.id != null) byId.set(enemy.id, enemy);
    for (const rec of list) {
      const enemy = byId.get(rec.i);
      if (enemy) enemy.applyState(rec);
    }
  }

  /** Called every frame; writes at most once every six seconds. */
  persist(dt) {
    this._saveTimer -= dt;
    if (this._saveTimer > 0) return;
    this._saveTimer = 6;
    this.saveRoster();
  }

  update(dt, player) {
    this.lastPlayer = player;
    for (const pack of this.packs) this.updatePack(pack, dt);
    this.updateCampWars(dt);
    for (const e of this.enemies) e.update(dt, player);
    this.updatePackGreeting(dt);
  }

  /**
   * Camp wars: keep rival fights valid, and send idle members at members of
   * an enemy tribe when they come within sight. Runs a few times a second;
   * the fight itself is simulated every frame in Enemy.update.
   */
  updateCampWars(dt) {
    if (!this.campWars) return;
    this._warTimer -= dt;
    if (this._warTimer > 0) return;
    this._warTimer = CW.checkInterval;

    // Drop fights that ended, turned friendly, or left the allowed ground.
    for (const e of this.enemies) {
      const rival = e.rival;
      if (!rival) continue;
      if (e.dead || e.dormant || rival.dead || rival.dormant) {
        e.clearRival();
        continue;
      }
      if (e.aggroed || !this.campWars.isEnemy(e.tribe, rival.tribe)) {
        e.clearRival();
        continue;
      }
      const gap = Math.hypot(e.position.x - rival.position.x, e.position.z - rival.position.z);
      const farFromHome = !e.roamWorld && e.distanceFromHome > CW.chaseLeash;
      if (farFromHome || gap > CW.breakDistance) e.clearRival(farFromHome);
    }

    // Idle, unengaged members look for the nearest rival within sight.
    for (const e of this.enemies) {
      if (e.dead || e.dormant || e.aggroed || e.rival || !e.tribe) continue;
      if (e.def.static || e.pacified || e.state !== 'idle') continue;
      if (!e.roamWorld && e.distanceFromHome > CW.chaseLeash) continue;
      const sight = e.effectiveAggroRadius * CW.sightRadiusMult;
      if (!(sight > 0)) continue;
      let best = null;
      let bestD2 = sight * sight;
      for (const c of this.enemies) {
        if (c === e || c.dead || c.dormant || !c.tribe || c.tribe === e.tribe) continue;
        if (!this.campWars.isEnemy(e.tribe, c.tribe)) continue;
        const dx = c.position.x - e.position.x;
        const dz = c.position.z - e.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = c;
        }
      }
      if (best) {
        e.engageRival(best);
        if (!best.aggroed && !best.rival && !best.pacified && best.state === 'idle') {
          best.engageRival(e);
        }
      }
    }
  }

  /**
   * Debug helper for tests: put one living wayfarer of each tribe a few
   * metres apart (default 24 m north of the player) so its current relation
   * can be watched. Hostile pairs start fighting; neutral and allied pairs
   * do not. The wayfarers go home on their next death/reset.
   */
  stageSkirmish(tribeA, tribeB, x = null, z = null) {
    if (!this.campWars) return { ok: false, reason: 'no campWars' };
    if (tribeA === tribeB) return { ok: false, reason: 'same tribe' };
    const pick = (key) => this.enemies.find((e) => e.tribe === key && e.roamWorld) ?? null;
    const a = pick(tribeA);
    const b = pick(tribeB);
    if (!a || !b) return { ok: false, reason: 'no wayfarer for one tribe' };
    const p = this.lastPlayer?.position;
    const cx = Number.isFinite(x) ? x : p?.x ?? 0;
    const cz = Number.isFinite(z) ? z : p ? p.z - 24 : 0;
    // Clear other wayfarers left near this test spot so they cannot join in.
    for (const other of this.enemies) {
      if (other === a || other === b || !other.roamWorld || other.dead) continue;
      if (Math.hypot(other.position.x - cx, other.position.z - cz) < 16) {
        other.clearRival();
        other.reset();
      }
    }
    a.reset();
    b.reset();
    a.position.set(cx - 3, this.world.heightAt(cx - 3, cz), cz);
    b.position.set(cx + 3, this.world.heightAt(cx + 3, cz), cz);
    a.yaw = Math.PI / 2;
    a.targetYaw = a.yaw;
    b.yaw = -Math.PI / 2;
    b.targetYaw = b.yaw;
    a.lodFar = false;
    b.lodFar = false;
    a.syncTransform(0);
    b.syncTransform(0);
    this._warTimer = 0;
    this.updateCampWars(0);
    return {
      ok: true,
      a: { id: a.id, tribe: a.tribe },
      b: { id: b.id, tribe: b.tribe },
      relation: this.campWars.relation(tribeA, tribeB),
      allyLevel: this.campWars.allyLevel(tribeA, tribeB),
      engaged: !!(a.rival || b.rival),
      x: +cx.toFixed(1),
      z: +cz.toFixed(1),
    };
  }

  /**
   * Pack members within arm's reach trade a greeting now and then. It only
   * checks the handful of packs, and only every ten seconds or so.
   */
  updatePackGreeting(dt) {
    this._greetTimer = (this._greetTimer ?? 12) - dt;
    if (this._greetTimer > 0) return;
    this._greetTimer = 12 + Math.random() * 10;
    for (const pack of this.packs) {
      const live = pack.members.filter((m) => !m.dead);
      if (live.length < 2) continue;
      let best = null;
      for (let i = 0; i < live.length; i++) {
        for (let j = i + 1; j < live.length; j++) {
          const d = Math.hypot(live[i].position.x - live[j].position.x, live[i].position.z - live[j].position.z);
          if (d < PACK_GREET_RADIUS && (!best || d < best.d)) best = { a: live[i], b: live[j], d };
        }
      }
              if (best) {
          this.bus.emit('tribe:greet', { pack, a: best.a, b: best.b });
          break;
        }
    }
  }

  updatePack(pack, dt) {
    const live = pack.members.filter((m) => !m.dead);

    switch (pack.state) {
      // Scattered about their own ground; after a while one of them calls the
      // others in — but only if nobody is mid-chase, which leashing outranks.
      case 'scatter': {
        pack.wait -= dt;
        if (pack.wait > 0) break;
        if (!live.length || live.some((m) => m.state !== 'idle' || m.packMeet)) break;
        const spread = 1.5;
        for (const m of live) {
          m.packMeet = {
            x: pack.cx + (Math.random() - 0.5) * spread,
            z: pack.cz + (Math.random() - 0.5) * spread,
          };
        }
        pack.state = 'gather';
        pack.timer = 0;
        break;
      }
      // Walk in to the camp middle. Anyone chasing is dropped from the pack
      // until they leash home; when most of them have arrived, the pack walks.
      case 'gather': {
        pack.timer += dt;
        const arrived = live.filter(
          (m) => m.packMeet && Math.hypot(m.position.x - m.packMeet.x, m.position.z - m.packMeet.z) < GATHER_RADIUS
        ).length;
        if (arrived >= Math.ceil(live.length / 2) || pack.timer > GATHER_TIMEOUT) {
          for (const m of live) m.packMeet = null;
          pack.state = 'together';
          pack.wait = PACK_IDLE;
        }
        break;
      }
      // Standing about at the middle, then each one walks off on its own.
      case 'together': {
        pack.wait -= dt;
        if (pack.wait <= 0) {
          pack.state = 'scatter';
          pack.wait = 6 + Math.random() * 8;
        }
        break;
      }
      default:
        break;
    }
  }

  /**
   * Apply a resolved song to every enemy inside its radius.
   * Returns a summary the HUD can turn into legible feedback.
   */
  applySong(def, resolved, origin) {
    const summary = { def, radius: resolved.radius, affected: [], resisted: [], provoked: [] };

    for (const enemy of this.enemies) {
      // A dormant foe is not in the fight yet; songs pass over it.
      if (enemy.dormant) continue;
      const d = Math.hypot(enemy.position.x - origin.x, enemy.position.z - origin.z);
      if (d > resolved.radius) continue;

      let touched = false;
      if (resolved.enemySpeedMult < 1) {
        if (enemy.applySlow(resolved.duration, resolved.enemySpeedMult)) {
          touched = true;
          if (def.provokes && enemy.provoke()) summary.provoked.push(enemy);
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
    for (const pack of this.packs) {
      pack.state = 'scatter';
      pack.wait = 6 + Math.random() * 8;
    }
  }

  get count() {
    return this.enemies.length;
  }
}
