/**
 * Game — the orchestrator. It owns the systems, orders them each frame and
 * routes input. It deliberately contains no gameplay rules of its own.
 */
import { EventBus } from './EventBus.js';
import { Input } from './Input.js';
import { CONFIG } from './Config.js';
import { Renderer } from '../render/Renderer.js';
import { Lighting } from '../render/Lighting.js';
import { SkyBodies } from '../render/SkyBodies.js';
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
import { Progression } from '../systems/Progression.js';
import { Herald } from '../systems/Herald.js';
import { CampWars } from '../systems/CampWars.js';
import { Save } from '../systems/Save.js';
import { CameraRig } from '../camera/CameraRig.js';
import { Targeting } from '../systems/Targeting.js';
import { HUD } from '../ui/HUD.js';
import { Overlay } from '../ui/Overlay.js';
import { CharacterSheet } from '../ui/CharacterSheet.js';
import { Songbook } from '../ui/Songbook.js';
import { AudioSystem } from '../audio/AudioSystem.js';
import { Critters } from '../systems/Critters.js';
import { setWorkerWinter } from '../entities/WorkerModel.js';
import { ResourceLedger } from '../systems/Resources.js';
import { CampEconomy } from '../systems/CampEconomy.js';
import { GoldEconomy, buildWorldRoster } from '../systems/GoldEconomy.js';
import { WorldEvents } from '../systems/WorldEvents.js';
import { CampLedger } from '../ui/CampLedger.js';
import { EventsPanel } from '../ui/EventsPanel.js';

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
    this.renderer.setFogColor(this.dayCycle.sky.fog, this.dayCycle.sky.fogNear, this.dayCycle.sky.fogFar);
    // Sun, moon and stars are only visual bodies; they read the same clock.
    this.skyBodies = new SkyBodies(this.renderer.scene);
    this.skyBodies.update(this.dayCycle, this.renderer.camera, 0);
    // One shared ledger for ore, pelts, smoked meat and fish. The world hands
    // it to each resource site so cycles can deposit straight into it.
    this.resources = new ResourceLedger(this.bus);
    this.world = new World(this.renderer.scene, this.lighting, this.resources);
    // Camp needs, production ownership, shipments and supply/demand. Built
    // after the world so the four works can name the camps that run them.
    this.economy = new CampEconomy(this.world.data, this.world.resourceSites, this.resources, this.bus);
    // Villagers read village spirit from the economy each tick.
    this.world.villagers.attachEconomy(this.economy);
    this.camp = new Camp(this.renderer.scene, this.world);
    this.workers = new Workers(this.camp, this.world, this.renderer.scene);
    this.shiftShown = this.workers.shiftActive;
    this.player = new Player(this.renderer.scene, this.world, this.bus);
    // Gold: one currency for every settlement and resident in the vale. Built
    // from the real people lists so every purse belongs to someone in the world.
    this.gold = new GoldEconomy({
      data: this.world.data,
      bus: this.bus,
      people: buildWorldRoster(this.world.data, {
        villagers: this.world.villagers,
        kingdomPeople: this.world.kingdomPeople,
        workers: this.workers,
      }),
    });
    this.economy.attachGold(this.gold);
    this.lanterns = new Lanterns(this.renderer.scene, this.world, this.player, this.bus);
    // Camp wars: randomized ally levels between the wild tribes, and the
    // supply aid that allied camps send each other. Built before the mobs so
    // EnemyManager can read the relation table.
    this.campWars = new CampWars(this.bus, this.world.data.tribes);
    // World events: dormant definitions wait for triggers, then change the
    // systems above (needs, spirit, relations, stock, lakes, player vitality).
    this.worldEvents = new WorldEvents({
      bus: this.bus,
      economy: this.economy,
      campWars: this.campWars,
      resources: this.resources,
      world: this.world,
      player: this.player,
      dayCycle: this.dayCycle,
    });
    this.enemies = new EnemyManager(this.renderer.scene, this.world, this.bus, this.combat, this.campWars);
    this.enemies.lastPlayer = this.player;
    this.critters = new Critters(this.renderer.scene, this.world);
    // Push the opening season state through every visual system once, so the
    // very first frame already shows early-spring thaw rather than defaults.
    this.applySeasonState();
    this.cameraRig = new CameraRig(this.renderer.camera, this.world, this.input);
    this.targeting = new Targeting(this.renderer.camera, this.world, this.enemies, this.input, this.critters);
    this.songs = new SongSystem(this.bus, this.player, this.enemies, this.targeting);

    // The bar is a belt of ten slots, not the five songs the twist can hold.
    this.loadout = new Loadout();

    // Experience, levels and camp clears. It reads mob deaths off the bus and
    // tells the player how many attribute points a level has earned.
    this.progression = new Progression(this.bus, this.player, this.enemies.enemies, this.world);
    // The traveller: a person on the road whose final vitality is fed by every
    // death in the vale. It stays dormant, and nothing about it is shown.
    this.herald = new Herald(this.bus, this.enemies.enemies);
    // Bumped whenever the belt is written, so the save follows the songbook
    // without the songbook having to know a save file exists.
    this.savedBeltVersion = this.loadout.version;
    this.saveFailedShown = false;
    this.suppressSave = false;

    // Clicking a song tile is the same input as pressing its slot key, so it
    // goes through the same press() path — including cancelling the cast.
    this.hud = new HUD(
      container,
      this.bus,
      this.world,
      {
        onSong: (def) => this.songs.press(def),
        onLedger: () => this.showEconomy(),
        onEvents: () => this.showEvents(),
      },
      this.loadout
    );
    this.hud.attachEnemies(this.enemies.enemies);

    // Anything that changes the character writes it out. XP arrives a mob at a
    // time, so the save is small and frequent rather than a checkpoint at quit.
    this.bus.on('progression:changed', () => this.saveGame());
    this.bus.on('player:stats-changed', () => this.saveGame());
    this.bus.on('player:level', ({ level, points }) => {
      this.hud.toast(`Level ${level}. ${points} attribute point${points === 1 ? '' : 's'} to place — press C.`, 'calm');
    });
    this.bus.on('camp:cleared', ({ name, bonus }) => {
      this.hud.toast(`${name} is cowed. The raiders are down — ${bonus} xp.`, 'aggro');
    });
    // Its pool and traits ride in the same save as the character. No toast:
    // the traveller must never announce that it is being built.
    this.bus.on('herald:changed', () => this.saveGame());
    // World event feedback: one short toast when an event starts or ends.
    this.bus.on('worldevent:triggered', (event) => {
      if (this.player.downed) return;
      this.hud.toast(event.announce ?? `${event.name} begins.`, event.tone ?? 'muted');
    });
    this.bus.on('worldevent:ended', (event) => {
      if (this.player.downed) return;
      if (event.endText) this.hud.toast(event.endText, 'muted');
    });
    this.restoreSave();

    // Wren's gold: listeners near her tip a coin when a song ends, and the
    // tips are written into the same save as the rest of the character.
    this.bus.on('song:ended', () => {
      if (this.player.downed) return;
      this.gold.tipBard(this.player.position);
    });
    this.bus.on('gold:tip', ({ amount }) => {
      this.hud.toast(`Listeners tip ${amount} gold.`, 'calm');
      this.saveGame();
    });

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
    // The Thornclaw's people are each other's company: two raiders within
    // arm's reach trade a word now and then. A player at their fire will hear
    // it too, which is the point — the camp should sound lived in.
    this.bus.on('tribe:greet', ({ a, b }) => {
      if (this.player.downed) return;
      const d = Math.hypot(a.position.x - this.player.position.x, a.position.z - this.player.position.z);
      if (d > 30) return;
      this.hud.toast(`${a.name} greets ${b.name}.`, 'muted');
    });
    // Camp-war feedback only plays when the bard is near one of the camps
    // (or the fight), and is throttled so a busy border does not flood toasts.
    this.lastAidToast = -99;
    this.warToastAt = new Map();
    this.bus.on('campwar:aid', ({ from, to, amount }) => {
      if (this.player.downed || this.time - this.lastAidToast < 12) return;
      const a = this.world.data.tribes.find((tribe) => tribe.key === from);
      const b = this.world.data.tribes.find((tribe) => tribe.key === to);
      if (!a || !b) return;
      const px = this.player.position.x;
      const pz = this.player.position.z;
      const near = [a, b].some((tribe) => Math.hypot(px - tribe.x, pz - tribe.z) < tribe.radius + tribe.clearing + 24);
      if (!near) return;
      this.lastAidToast = this.time;
      this.hud.toast(`${a.name} sends ${amount} supplies to ${b.name}.`, 'muted');
    });
    this.bus.on('campwar:engage', ({ a, b }) => {
      if (this.player.downed) return;
      const d = Math.min(
        Math.hypot(a.position.x - this.player.position.x, a.position.z - this.player.position.z),
        Math.hypot(b.position.x - this.player.position.x, b.position.z - this.player.position.z)
      );
      if (d > 38) return;
      const pair = [a.tribe, b.tribe].sort().join('|');
      const last = this.warToastAt.get(pair) ?? -99;
      if (this.time - last < 12) return;
      this.warToastAt.set(pair, this.time);
      this.hud.toast(`${a.name} attacks ${b.name}!`, 'aggro');
    });

    this.audio = new AudioSystem(this.bus);
    this.effects = new SongEffects(this.renderer.scene, this.bus);
    this.overlay = new Overlay(container, this);
    this.character = new CharacterSheet(container, this);
    this.songbook = new Songbook(container, this);
    this.ledger = new CampLedger(container, this, this.economy);
    this.eventsPanel = new EventsPanel(container, this, this.worldEvents);
    this.sheetReturn = 'game';
    this.bookReturn = 'game';
    this.ledgerReturn = 'game';
    this.eventsReturn = 'game';

    this.bus.on('song:fizzle', () => this.hud.toast('The note cracks. The song fizzles.', 'muted'));

    this.paused = true;
    // A thrown frame used to stop the simulation for good (the next frame's
    // last-stamp was already taken). Instead the error is reported once, then
    // later frames are held to a fixed step so one bad frame cannot freeze
    // the game. `update` keeps no state a skipped frame would corrupt.
    this.loopError = null;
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
    // A closing tab is the one close the game does not get to handle itself.
    window.addEventListener('pagehide', () => this.saveGame());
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
    this.saveGame();
  }

  /* ---- Saving --------------------------------------------------------- */
  /**
   * The whole character: level and xp, the attribute spread, the song bar.
   * The vale itself is generated from a fixed seed, so nothing else in it is
   * worth storing — mobs respawn and the crew keeps its hours either way.
   */
  saveGame() {
    if (this.suppressSave) return false;
    const ok = Save.write({
      ...this.progression.serialize(),
      primaries: { ...this.player.primaries },
      belt: [...this.loadout.slots],
      herald: this.herald.serialize(),
      gold: this.gold.playerGold,
    });
    this.savedBeltVersion = this.loadout.version;
    if (!ok && !this.saveFailedShown && this.hud) {
      this.saveFailedShown = true;
      this.hud.toast('This browser will not store the save. Progress lasts the session.', 'warn');
    }
    return ok;
  }

  /** Put a saved character back. Absent, unreadable or older saves are ignored. */
  restoreSave() {
    const data = Save.read();
    if (!data) return false;
    this.suppressSave = true;
    // Level first: it sets the point budget the saved spread is checked against.
    this.progression.restore(data);
    if (Array.isArray(data.belt)) this.loadout.restore(data.belt);
    if (data.primaries) this.player.setPrimaries(data.primaries);
    if (data.herald) this.herald.restore(data.herald);
    if (Number.isFinite(data.gold)) this.gold.playerGold = Math.max(0, data.gold);
    this.suppressSave = false;
    this.savedBeltVersion = this.loadout.version;
    this.saveGame();
    this.saved = true;
    return true;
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
    // The book is the only writer of the belt, and it can be opened from the
    // boot screen where no frame will run to notice. Save on the way out.
    this.saveGame();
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

  /** The camp ledger pauses the vale and remembers where it came from. */
  showEconomy() {
    if (this.ledger.isOpen) return;
    this.ledgerReturn = this.overlay.current;
    this.input.autorun = false;
    this.paused = true;
    this.overlay.hide();
    this.ledger.show();
    this.audio.setCasting(null);
  }

  closeEconomy() {
    if (!this.ledger.isOpen) return;
    this.ledger.hide();
    if (this.ledgerReturn === 'boot' || this.ledgerReturn === 'pause') {
      this.overlay.show(this.ledgerReturn);
      this.paused = true;
      return;
    }
    this.overlay.hide();
    this.paused = false;
    this.last = performance.now();
    this.audio.setCasting(null);
  }

  /** The World Events database pauses the vale, like the ledger. */
  showEvents() {
    if (this.eventsPanel.isOpen) return;
    this.eventsReturn = this.overlay.current;
    this.input.autorun = false;
    this.paused = true;
    this.overlay.hide();
    this.eventsPanel.show();
    this.audio.setCasting(null);
  }

  closeEvents() {
    if (!this.eventsPanel.isOpen) return;
    this.eventsPanel.hide();
    if (this.eventsReturn === 'boot' || this.eventsReturn === 'pause') {
      this.overlay.show(this.eventsReturn);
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
    this.gold.playerGold = this.gold.setup.playerPurse;
    this.overlay.hide();
    this.paused = false;
    this.last = performance.now();
    this.saveGame();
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
      try {
        this.update(dt);
        this.loopError = null;
      } catch (err) {
        if (!this.loopError) {
          console.error(err);
          this.loopError = err;
        }
      }
    }

    this.audio.update();
    // Keep the sky bodies locked to the clock even while paused or on boot.
    this.skyBodies.update(this.dayCycle, this.renderer.camera, dt);
    this.renderer.render();
    this.hud.update(
      this.songs.snapshot(),
      this.player,
      this.renderer.camera,
      dt,
      this.targeting.target,
      this.progression
    );
    this.hud.setResources(this.resources);
    this.hud.setGold(this.gold.playerGold);
    this.hud.setClock(this.dayCycle.shortClockText, this.dayCycle.phase, this.dayCycle.season.name);
    this.input.endFrame();

    // Frames that arrived while a bad one was being reported are dropped, not
    // taken as real elapsed time, so recovering never lurches the world.
    if (this.loopError) this.last = performance.now();
  }

  handleInterfaceKeys() {
    const input = this.input;

    // The World Events database is its own overlay: E, Escape or Back close it.
    if (this.eventsPanel.isOpen) {
      if (input.pressed('KeyE') || input.pressed('Escape')) this.closeEvents();
      return;
    }

    // The camp ledger is its own overlay: R, Escape or Back close it.
    if (this.ledger.isOpen) {
      if (input.pressed('KeyR') || input.pressed('Escape')) this.closeEconomy();
      return;
    }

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

    if (input.pressed('KeyR')) {
      if (!this.overlay.current || this.overlay.current === 'boot' || this.overlay.current === 'pause') {
        this.showEconomy();
        return;
      }
    }

    if (input.pressed('KeyE')) {
      if (!this.overlay.current || this.overlay.current === 'boot' || this.overlay.current === 'pause') {
        this.showEvents();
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
    const afterLamps = this.lanterns.handleClicks(
      clicks,
      this.renderer.camera,
      this.dayCycle.sky.night
    );
    this.targeting.handleClicks(
      this.world.handleClicks(afterLamps, this.renderer.camera)
    );
    this.handleAutorun();

    this.player.singing = this.songs.isCasting;

    // Start the room profile a couple of metres out, so the camera has
    // finished fitting itself to the doorway by the time you step through.
    const camInfo = this.world.cameraProfile(this.player.position);
    this.cameraRig.update(
      dt,
      this.player.position,
      camInfo.indoor,
      this.player.yaw,
      camInfo.profile
    );
    // Either button only orbits the lens. It never turns her: she faces the
    // way she moves, and a drag must not snap her round to the camera.
    this.player.update(dt, this.input, this.cameraRig.yaw);
    this.updateNearCamera();
    this.enemies.update(dt, this.player);
    this.campWars.update(dt);
    this.enemies.persist(dt);
    this.critters.update(dt, this.player.position);
    this.herald.update();
    this.songs.update(dt);
    this.targeting.update();

    // The songbook is the only writer of the belt; this notices it happened.
    if (this.loadout.version !== this.savedBeltVersion) this.saveGame();

    this.camp.update(dt);

    // One clock drives the sky, the fog and the lights; nothing else needs to know.
    this.dayCycle.update(dt);
    this.lighting.applySky(this.dayCycle.sky);
    this.renderer.setSkyColors(this.dayCycle.sky.bottom, this.dayCycle.sky.top);
    this.renderer.setFogColor(this.dayCycle.sky.fog, this.dayCycle.sky.fogNear, this.dayCycle.sky.fogFar);
    this.applySeasonState();
    this.lighting.update(dt, this.player.position);
    this.lanterns.update(dt, {
      night: this.dayCycle.sky.night,
      speedRatio: this.player.speedRatio,
    });

    // The crew keeps the clock's hours; the world's places follow its light.
    this.workers.update(dt, this.player.position, this.dayCycle.hours);
    this.world.update(
      dt,
      this.player.position,
      this.dayCycle.sky.night,
      this.renderer.camera,
      this.dayCycle.hours
    );
    // Wages, market day and the crown's hearth-share follow the world clock;
    // then camps draw from the store and pay in gold for what they take.
    this.gold.update(dt, this.dayCycle.hours);
    this.economy.update(dt);
    // World events read that fresh state each tick and act on their triggers.
    this.worldEvents.update(dt);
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
   * Autorun: "/" toggles it, and so does a double tap of any forward key.
   * Every other key is a temporary takeover, so this only reports the change.
   */
  handleAutorun() {
    if (this.input.anyDoublePressed(...CONFIG.controls.forward)) {
      this.input.autorun = !this.input.autorun;
    }
    if (this.autorunShown !== this.input.autorun) {
      this.autorunShown = this.input.autorun;
      this.hud.toast(this.input.autorun ? 'Running.' : 'Autorun off.', 'muted');
    }
  }

  handleGameplayKeys() {
    const bind = CONFIG.controls;
    const shift = this.input.anyDown('ShiftLeft', 'ShiftRight');
    // Keys live on the slots, so this reads the belt rather than the songbook.
    for (let i = 0; i < this.loadout.size; i++) {
      if (!this.input.pressed(this.loadout.keyFor(i))) continue;
      const def = this.loadout.songAt(i);
      if (def) this.songs.press(def, { cancel: shift });
    }
    // Numpad 0: the lens swings to look along her heading. She is not locked
    // to a course: the keys she is holding keep their angle in the new view.
    if (bind.lookAhead.some((code) => this.input.pressed(code))) {
      this.cameraRig.lookAhead();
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

  /* ---- Seasons -------------------------------------------------------- */
  /**
   * Hand the blended season state to the visual systems. The sky is already
   * driven by DayCycle.sample() each frame; this covers the ground, foliage,
   * lakes, farms, clothing, wildlife activity and weather FX.
   */
  applySeasonState() {
    const season = this.dayCycle.season;
    this.world.applySeason(season);
    this.critters.applySeason(season.weights);
    setWorkerWinter(season.weights.winter ?? 0);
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
      songs: Object.entries(this.songs.snapshot().songs).map(([id, s]) => ({
        id,
        state: s.state,
        t: +s.remaining.toFixed(1),
      })),
      cast: this.songs.cast ? this.songs.cast.def.id : null,
      twist: this.songs.activeCount,
      progression: this.progression.snapshot(),
      herald: this.herald.snapshot(),
      campWars: this.campWars.snapshot(),
      resources: this.resources.snapshot(),
      economy: this.economy.snapshot(),
      gold: this.gold.snapshot(),
      resourceSites: this.world.resourceSites.map((site) => site.status()),
      villages: this.world.villages.map((village) => ({
        ...village.status(),
        spirit: Math.round(this.economy.campByKey.get(village.key)?.spirit ?? 0),
      })),
      villagers: this.world.villagers.snapshot(),
      lakes: this.world.lakes.snapshot(),
      critters: this.critters.snapshot ? this.critters.snapshot() : null,
      pointBudget: this.player.pointBudget,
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
        season: this.dayCycle.season.id,
        seasonName: this.dayCycle.season.name,
        seasonPhase: this.dayCycle.season.phase,
        seasonWeights: { ...this.dayCycle.season.weights },
        calendarDay: this.dayCycle.season.dayOfYear,
        year: this.dayCycle.season.year,
        lantern: +this.lanterns.carried.light.intensity.toFixed(1),
      },
      season: {
        visuals: this.world.seasonState,
        weatherFx: this.world.seasonFX.snapshot(),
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
      kingdom: this.world.kingdom.snapshot(),
      render: {
        calls: this.renderer.renderer.info.render.calls,
        triangles: this.renderer.renderer.info.render.triangles,
      },
      skyBodies: this.skyBodies.snapshot(),
      worldEvents: this.worldEvents.snapshot(),
    };
  }
}
