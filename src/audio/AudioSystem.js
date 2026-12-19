/**
 * AudioSystem — every note is synthesised at runtime with WebAudio.
 * One looping arpeggio per active song; five songs stay consonant because
 * each part sits in the same modal family.
 */
const PARTS = {
  quickstep: {
    wave: 'triangle',
    volume: 0.055,
    interval: 0.3,
    notes: [392, 440, 494, 587, 494, 440, 392, 330],
  },
  languor: {
    wave: 'sine',
    volume: 0.075,
    interval: 0.52,
    notes: [196, 185, 175, 165, 147, 165, 175, 185],
  },
  stillheart: {
    wave: 'sine',
    volume: 0.05,
    interval: 0.42,
    notes: [659, 784, 880, 784, 659, 587, 523, 587],
  },
  // A threnody: minor seconds grinding against each other.
  threnody: {
    wave: 'triangle',
    volume: 0.05,
    interval: 0.34,
    notes: [294, 311, 294, 262, 247, 262, 294, 311],
  },
  // Silver bow: a bright, airy hunting figure with a plucked spine.
  silverbough: {
    wave: 'triangle',
    volume: 0.045,
    interval: 0.38,
    notes: [523, 659, 784, 880, 784, 659, 587, 523],
  },
  // Thorns: a low, tangled figure that keeps turning back on itself.
  thorns: {
    wave: 'triangle',
    volume: 0.05,
    interval: 0.36,
    notes: [220, 261.63, 246.94, 233.08, 196, 220, 246.94, 207.65],
  },
};

export class AudioSystem {
  constructor(bus) {
    this.bus = bus;
    this.ctx = null;
    this.master = null;
    this.voices = new Map();
    this.muted = false;
    this.pending = [];
    this.casting = null;
    this.castVoice = null;
    this.started = false;

    bus.on('enemy:aggro', () => this.thud());
    bus.on('enemy:hit', () => this.thud(70));
    bus.on('song:played', () => this.strum());
    bus.on('song:arrow', () => this.bowshot());

    const startOnGesture = () => this.start();
    window.addEventListener('pointerdown', startOnGesture, { once: true });
    window.addEventListener('keydown', startOnGesture, { once: true });
  }

  start() {
    if (this.started) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.32;
      this.master.connect(this.ctx.destination);
      this.started = true;
      if (this.pending.length) this.setActive(this.pending);
    } catch (err) {
      console.warn('[audio] unavailable', err);
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.32;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setActive(ids) {
    this.pending = [...ids];
    if (!this.ctx) return;

    for (const [id, voice] of [...this.voices]) {
      if (!ids.includes(id)) {
        this.fadeOut(voice);
        this.voices.delete(id);
      }
    }

    for (const id of ids) {
      if (this.voices.has(id) || !PARTS[id]) continue;
      this.voices.set(id, this.createVoice(id, PARTS[id]));
    }
  }

  createVoice(id, part) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = part.wave;
    osc.frequency.setValueAtTime(part.notes[0], now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(part.volume, now + 0.5);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);

    return { id, osc, gain, part, step: 0, next: now + 0.1, dying: false };
  }

  setCasting(id) {
    if (this.casting === id) return;
    this.casting = id;
    if (!this.ctx) return;

    if (this.castVoice) {
      const v = this.castVoice;
      v.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      v.gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
      const osc = v.osc;
      setTimeout(() => {
        try {
          osc.stop();
        } catch {
          /* already stopped */
        }
      }, 200);
      this.castVoice = null;
    }

    if (!id || !PARTS[id]) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(196, now);
    osc.frequency.linearRampToValueAtTime(294, now + 2.8);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.026, now + 0.5);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    this.castVoice = { osc, gain };
  }

  fadeOut(voice) {
    if (!this.ctx || voice.dying) return;
    voice.dying = true;
    const now = this.ctx.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0.0001, now, 0.08);
    setTimeout(() => {
      try {
        voice.osc.stop();
      } catch {
        /* already stopped */
      }
    }, 320);
  }

  update() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const voice of this.voices.values()) {
      if (voice.dying) continue;
      if (voice.next < now + 0.18) {
        const freq = voice.part.notes[voice.step % voice.part.notes.length];
        const t = Math.max(voice.next, now + 0.01);
        voice.osc.frequency.setValueAtTime(freq, t);
        voice.gain.gain.setTargetAtTime(voice.part.volume, t, 0.02);
        voice.gain.gain.setTargetAtTime(0.0001, t + 0.16, 0.09);
        voice.next = t + voice.part.interval;
        voice.step++;
      }
    }
  }

  /** A taut string, then the low release of the shot. */
  bowshot() {
    if (!this.ctx) return;
    this.blip(1046, { dur: 0.16, vol: 0.04, type: 'triangle', slideTo: 392 });
    this.blip(196, { at: 0.01, dur: 0.2, vol: 0.028, type: 'sine', slideTo: 110 });
  }

  /** Short plucked chord when a song lands. */
  strum() {
    if (!this.ctx) return;
    const notes = [392, 494, 587];
    notes.forEach((f, i) => this.blip(f, { at: i * 0.035, dur: 0.5, vol: 0.05, type: 'triangle' }));
  }

  thud(low = 90) {
    if (!this.ctx) return;
    this.blip(low, { dur: 0.28, vol: 0.1, type: 'sine', slideTo: low * 0.55 });
  }

  blip(freq, { at = 0, dur = 0.2, vol = 0.05, type = 'sine', slideTo = null } = {}) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
}
