/**
 * Game — the orchestrator. It owns the systems, orders them each frame and
 * routes input. It deliberately contains no gameplay rules of its own.
 */
import { EventBus } from './EventBus.js';
import { Input } from './Input.js';
import { CONFIG } from './Config.js';
import { Renderer } from '../render/Renderer.js';
import { Lighting } from '../render/Lighting.js';
import { SongEffects } from '../render/SongEffects.js';
import { Lanterns } from '../systems/Lanterns.js';
import { World } from '../world/World.js';
import { Camp } from '../world/Camp.js';
import { Workers } from '../systems/Workers.js';
import { Player } from '../entities/Player.js';
import { EnemyManager } from '../entities/EnemyManager.js';
import { SongSystem } from '../systems/SongSystem.js';
import { DayCycle } from '../systems/DayCycle.js';
import { Combat } from '../systems/Damage.js';
import { Loadout } from '../systems/Loadout.js';
import { CameraRig } from '../camera/CameraRig.js';
import { Targeting } from '../systems/Targeting.js';
import { HUD } from '../ui/HUD.js';
import { Overlay } from '../ui/Overlay.js';
import { CharacterSheet } from '../ui/CharacterSheet.js';
import { Songbook } from '../ui/Songbook.js';
import { AudioSystem } from '../audio/AudioSystem.js';

export class Game {
  constructor(container) {
    this.container = container;
    this.bus = new EventBus();

    this.renderer = new Renderer(container);
    this.lighting = new Lighting(this.renderer.scene);

    this.input = new Input();
    this.input.attach(this.renderer.domElement);

    this.combat = new Combat(this.bus);
    this.dayCycle = new DayCycle(this.bus);
    this.lighting.applySky(this.dayCycle.sky);
    this.renderer.setSkyColors(this.dayCycle.sky.bottom, this.dayCycle.sky.top);
    this.renderer.setFogColor(this.dayCycle.sky.fog);
    this.world = new World(this.renderer.scene, this.lighting);
    this.camp = new Camp(this.renderer.scene, this.world);
    this.workers = new Workers(this.camp, this.world, this.renderer.scene);
    this.shiftShown = this.workers.shiftActive;
    this.player = new Player(this.renderer.scene, this.world, this.bus);
    this.lanterns = new Lanterns(this.renderer.scene, this.world, this.player, this.bus);
    this.enemies = new EnemyManager(this.renderer.scene, this.world, this.bus, this.combat);
    this.cameraRig = new CameraRig(this.renderer.camera, this.world, this.input);
    this.targeting = new Targeting(this.renderer.camera, this.world, this.enemies, this.input);
    this.songs = new SongSystem(this.bus, this.player, this.enemies, this.targeting);

    // The bar is a belt of ten slots, not the five songs the twist can hold.
    this.loadout = new Loadout();

    // Clicking a song tile is the same input as pressing its slot key, so it
    // goes through the same press() path — including cancelling the cast.
    this.hud = new HUD(
      container,
      this.bus,
      this.world,
      { onSong: (def) => this.songs.press(def) },
      this.loadout
    );
    this.hud.attachEnemies(this.enemies.enemies);

    // Lamp feedback. Both the carried lamp and the camp's placed lanterns go
    // through the same two events, so a later hotbar or world lantern needs no
    // new plumbing here.
    this.bus.on('lantern:toggled', ({ placed, lit, name, daylight }) => {
      if (placed) {
        if (daylight) {
          this.hud.toast(
            lit ? 'The camp lantern is set for dusk.' : 'The camp lantern will stay dark tonight.',
            'muted'
          );
        } else {
          this.hud.toast(lit ? 'The lantern catches.' : 'The lantern goes dark.', 'muted');
        }
      } else this.hud.toast(lit ? `${name} lit.` : `${name} doused.`, 'muted');
    });
    this.bus.on('lantern:equipped', (def) => this.hud.toast(`${def.name} equipped.`, 'muted'));

    this.audio = new AudioSystem(this.bus);
    this.effects = new SongEffects(this.renderer.scene, this.bus);
    this.overlay = new Overlay(container, this);
    this.character = new CharacterSheet(container, this);
    this.songbook = new Songbook(container, this);
    this.sheetReturn = 'game';
    this.bookReturn = 'game';

    this.bus.on('song:fizzle', () => this.hud.toast('The note cracks. The song fizzles.', 'muted'));

    this.paused = true;
    this.autorunShown = false;
    // Set when the camera is jammed so close that the bard's own body would
    // fill the lens; a first-person fallback, with a little hysteresis.
    this.playerHidden = false;
    this.time = 0;
    this.frame = 0;
    this.last = performance.now();

    this.bus.on('player:downed', () => {
      this.input.autorun = false;
      this.overlay.show('downed');
    });
    this.bus.on('player:respawned', () => {
      if (this.overlay.current === 'downed') this.overlay.hide();
      this.enemies.resetAll();
    });

    this.overlay.show('boot');
    this.tick = this.tick.bind(this);
  }

  start() {
    this.last = performance.now();
    requestAnimationFrame(this.tick);
  }

  /* ---- Flow ----------------------------------------------------------- */
  enter() {
    this.input.autorun = false;
    this.overlay.hide();
    this.paused = false;
    this.last = performance.now();
  }

  resume() {
    if (this.overlay.current === 'boot') return this.enter();
    this.overlay.hide();
    this.paused = false;
    this.last = performance.now();
    this.audio.setCasting(null);
  }

  pause() {
    if (this.paused) return;
    this.input.autorun = false;
    this.paused = true;
    this.overlay.show('pause');
    this.audio.setCasting(null);
  }

  /** The songbook pauses the vale, the same way the character sheet does. */
  showSongbook() {
    if (this.songbook.isOpen) return;
    this.bookReturn = this.overlay.current;
    this.input.autorun = false;
    this.paused = true;
    this.overlay.hide();
    this.songbook.show();
    this.audio.setCasting(null);
  }

  closeSongbook() {
    if (!this.songbook.isOpen) return;
    this.songbook.hide();
    if (this.bookReturn === 'boot' || this.bookReturn === 'pause') {
      this.overlay.show(this.bookReturn);
      this.paused = true;
      return;
    }
    this.overlay.hide();
    this.paused = false;
    this.last = performance.now();
    this.audio.setCasting(null);
  }

  /** The character sheet pauses the vale and remembers where it came from. */
  showCharacter() {
    if (this.character.isOpen) return;
    this.sheetReturn = this.overlay.current;
    this.input.autorun = false;
    this.paused = true;
    this.overlay.hide();
    this.character.show();
    this.audio.setCasting(null);
  }

  closeCharacter() {
    if (!this.character.isOpen) return;
    this.character.hide();
    if (this.sheetReturn === 'boot' || this.sheetReturn === 'pause') {
      this.overlay.show(this.sheetReturn);
      this.paused = true;
      return;
    }
    this.overlay.hide();
    this.paused = false;
    this.last = performance.now();
    this.audio.setCasting(null);
  }


  togglePause() {
    if (this.overlay.current === 'pause') this.resume();
    else this.pause();
  }

  restart() {
    this.input.autorun = false;
    this.songs.stopAll('restart');
    this.effects.clear();
    this.player.reset();
    this.enemies.resetAll();
    this.workers.reset();
    this.lanterns.reset();
    this.overlay.hide();
    this.paused = false;
    this.last = performance.now();
    this.hud.toast('The vale resets. Begin again.', 'muted');
  }

  /* ---- Loop ----------------------------------------------------------- */
  tick(now) {
    requestAnimationFrame(this.tick);
    const raw = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(Math.max(raw, 0), 0.05);
    this.frame++;

    this.handleInterfaceKeys();

    if (!this.paused) {
      this.time += dt;
      this.update(dt);
    }

    this.audio.update();
    this.renderer.render();
    this.hud.update(
      this.songs.snapshot(),
      this.player,
      this.renderer.camera,
      dt,
      this.targeting.target
    );
    this.hud.setClock(this.dayCycle.clockText, this.dayCycle.phase);
    this.input.endFrame();
  }

  handleInterfaceKeys() {
    const input = this.input;

    // The songbook is its own overlay: H, Escape or Back close it, and nothing
    // else reaches the vale while it is open.
    if (this.songbook.isOpen) {
      if (input.pressed('KeyH') || input.pressed('Escape')) this.closeSongbook();
      return;
    }

    // The sheet is its own overlay: while it is open, C and Escape close it
    // and nothing else reaches the vale.
    if (this.character.isOpen) {
      if (input.pressed('KeyC') || input.pressed('Escape')) this.closeCharacter();
      return;
    }

    if (input.pressed('KeyC')) {
      if (!this.overlay.current || this.overlay.current === 'boot' || this.overlay.current === 'pause') {
        this.showCharacter();
        return;
      }
    }

    if (input.pressed('KeyM')) {
      const muted = this.audio.toggleMute();
      this.hud.toast(muted ? 'Music muted.' : 'Music on.', 'muted');
    }

    if (this.overlay.current === 'boot') {
      if (input.pressed('Enter') || input.pressed('NumpadEnter') || input.pressed('Space')) {
        this.enter();
      }
      return;
    }

    if (input.pressed('KeyH')) {
      if (!this.overlay.current || this.overlay.current === 'pause') this.showSongbook();
      return;
    }

    if (input.pressed('KeyP')) {
      this.togglePause();
      return;
    }

    if (input.pressed('Escape')) {
      if (this.overlay.current === 'pause') this.resume();
    }
  }

  /* ---- Simulation ----------------------------------------------------- */
  update(dt) {
    this.handleGameplayKeys();
    // Lamps eat a click before targeting does: clicking a lamp to light it
    // should not also clear the mob you were looking at.
    const clicks = this.input.consumeClicks();
    this.targeting.handleClicks(
      this.lanterns.handleClicks(clicks, this.renderer.camera, this.dayCycle.sky.night)
    );
    this.handleAutorun();

    this.player.singing = this.songs.isCasting;

    // Start the room profile a couple of metres out, so the camera has
    // finished fitting itself to the doorway by the time you step through.
    this.cameraRig.update(
      dt,
      this.player.position,
      this.world.bunkhouse.contains(this.player.position.x, this.player.position.z, 3)
    );
    // Right-drag turns the bard and the camera together; left-drag only orbits,
    // so you can inspect her (or the cave) without changing where she faces.
    if (this.input.isRightDragging) {
      this.player.faceHeading(this.cameraRig.yaw + Math.PI);
    }
    this.player.update(dt, this.input, this.cameraRig.yaw);
    this.updateNearCamera();
    this.enemies.update(dt, this.player);
    this.songs.update(dt);
    this.targeting.update();

    this.camp.update(dt);

    // One clock drives the sky, the fog and the lights; nothing else needs to know.
    this.dayCycle.update(dt);
    this.lighting.applySky(this.dayCycle.sky);
    this.renderer.setSkyColors(this.dayCycle.sky.bottom, this.dayCycle.sky.top);
    this.renderer.setFogColor(this.dayCycle.sky.fog);
    this.lighting.update(dt, this.player.position);
    this.lanterns.update(dt, {
      night: this.dayCycle.sky.night,
      speedRatio: this.player.speedRatio,
    });

    // The crew keeps the clock's hours; the world's places follow its light.
    this.workers.update(dt, this.player.position, this.dayCycle.hours);
    this.world.update(dt, this.player.position, this.dayCycle.sky.night);
    if (this.workers.shiftActive !== this.shiftShown) {
      this.shiftShown = this.workers.shiftActive;
      this.hud.toast(
        this.shiftShown ? 'The crew takes up their axes.' : 'The crew banks the fire and turns in.',
        'muted'
      );
    }

    this.audio.setActive([...this.songs.active.keys()]);
    this.audio.setCasting(this.songs.cast ? this.songs.cast.def.id : null);
    this.effects.setActive([...this.songs.active.keys()]);
    const cast = this.songs.cast;
    this.effects.update(
      dt,
      this.player,
      cast ? { id: cast.def.id, progress: Math.min(1, cast.elapsed / cast.resolved.castTime) } : null,
      this.targeting.target,
      this.enemies.enemies
    );
  }

  /** When the lens is almost inside her, hide the model instead of clipping it. */
  updateNearCamera() {
    if (this.cameraRig.actual < 0.65) this.playerHidden = true;
    else if (this.cameraRig.actual > 0.85) this.playerHidden = false;
    this.player.model.group.visible = !this.playerHidden;
  }

  /**
   * Autorun: "/" toggles it. Forward or back cancels it — strafing does not,
   * because running while sidestepping around a stump is the whole point.
   */
  handleAutorun() {
    const bind = CONFIG.controls;
    const cancel = [...bind.forward, ...bind.back];
    if (this.input.autorun && cancel.some((code) => this.input.pressed(code))) {
      this.input.autorun = false;
    }
    if (this.autorunShown !== this.input.autorun) {
      this.autorunShown = this.input.autorun;
      this.hud.toast(this.input.autorun ? 'Running.' : 'Autorun off.', 'muted');
    }
  }

  handleGameplayKeys() {
    const shift = this.input.anyDown('ShiftLeft', 'ShiftRight');
    // Keys live on the slots, so this reads the belt rather than the songbook.
    for (let i = 0; i < this.loadout.size; i++) {
      if (!this.input.pressed(this.loadout.keyFor(i))) continue;
      const def = this.loadout.songAt(i);
      if (def) this.songs.press(def, { cancel: shift });
    }
    if (this.input.pressed('KeyX')) this.songs.stopAll('manual');
    if (this.input.pressed('KeyL')) {
      // Shift + L pages through the types, which is how you try a new lamp
      // before there is an inventory to put it in.
      if (shift) this.lanterns.cycle();
      else this.lanterns.toggleCarried();
    }
    if (this.input.pressed('KeyQ') && !this.targeting.selectNearest(this.player)) {
      this.hud.toast('No one nearby.', 'muted');
    }
    if (this.input.pressed('Tab') && !this.targeting.cycle(this.player)) {
      this.hud.toast('No one nearby.', 'muted');
    }
  }

  /* ---- Debug ---------------------------------------------------------- */
  debugState() {
    return {
      frame: this.frame,
      paused: this.paused,
      overlay: this.overlay.current,
      player: {
        x: +this.player.position.x.toFixed(2),
        y: +this.player.position.y.toFixed(2),
        z: +this.player.position.z.toFixed(2),
        vitality: +this.player.vitality.toFixed(1),
        downed: this.player.downed,
        insideCave: this.world.insideCave(this.player.position.x, this.player.position.z, -2),
      },
      songs: this.songs.snapshot().songs.map((s) => ({ id: s.def.id, state: s.state, t: +s.remaining.toFixed(1) })),
      cast: this.songs.cast ? this.songs.cast.def.id : null,
      twist: this.songs.activeCount,
      speedMult: +this.songs.getSpeedMultiplier().toFixed(2),
      enemies: this.enemies.enemies.map((e) => ({
        type: e.type,
        state: e.state,
        pacified: e.pacified,
        slowed: e.slowed,
        dist: +Math.hypot(
          e.position.x - this.player.position.x,
          e.position.z - this.player.position.z
        ).toFixed(1),
      })),
      time: {
        day: this.dayCycle.day,
        hour: +this.dayCycle.hours.toFixed(2),
        phase: this.dayCycle.phase,
        clock: this.dayCycle.clockText,
        lantern: +this.lanterns.carried.light.intensity.toFixed(1),
      },
      lanterns: this.lanterns.state,
      camp: {
        logs: this.camp.logs,
        planks: this.camp.planks,
        standingTrees: this.camp.standingTrees,
        mill: this.camp.millRunning,
        shift: this.workers.shiftActive,
        insideBunkhouse: this.world.bunkhouse.inside,
        workers: this.workers.states,
      },
      render: {
        calls: this.renderer.renderer.info.render.calls,
        triangles: this.renderer.renderer.info.render.triangles,
      },
    };
  }
}
