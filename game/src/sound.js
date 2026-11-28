// Tiny WebAudio synth: every sound is generated, nothing is loaded. The
// AudioContext is created lazily on the first call, which always follows a
// click or key press, so browsers allow it to start. Sound is cosmetic: if the
// browser has no WebAudio at all, each play call is a no-op.

export class Sound {
  constructor(options = {}) {
    this.volume = options.volume ?? 0.55;
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
  }

  _context() {
    if (!this.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  // A short noise buffer reused by the percussive sounds.
  _noise() {
    if (!this.noiseBuffer) {
      const ctx = this._context();
      if (!ctx) return null;
      const length = Math.floor(ctx.sampleRate * 0.35);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  _tone(freq, duration, options = {}) {
    const ctx = this._context();
    if (!ctx) return;
    const { type = 'sine', gain = 0.12, delay = 0, slideTo = null } = options;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration * 0.85);
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env);
    env.connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.04);
  }

  _noiseBurst(options = {}) {
    const ctx = this._context();
    const buffer = this._noise();
    if (!ctx || !buffer) return;
    const { duration = 0.1, gain = 0.18, freq = 1200, q = 0.8, delay = 0 } = options;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, start);
    filter.Q.value = q;
    const env = ctx.createGain();
    env.gain.setValueAtTime(gain, start);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    source.start(start);
    source.stop(start + duration + 0.02);
  }

  // Digging: a crunchy noise burst with a low thud under it.
  mine() {
    this._noiseBurst({ duration: 0.11, gain: 0.22, freq: 850, q: 1.1 });
    this._tone(110, 0.09, { type: 'square', gain: 0.05, slideTo: 70 });
  }

  // A block set down: quick wooden click.
  place() {
    this._tone(300, 0.06, { type: 'square', gain: 0.09 });
    this._tone(200, 0.05, { type: 'triangle', gain: 0.06, delay: 0.035 });
  }

  // Gravity turning over: a rising sweep that ends with a soft shimmer.
  flip() {
    this._tone(150, 0.55, { type: 'sawtooth', gain: 0.07, slideTo: 720 });
    this._tone(300, 0.5, { type: 'sine', gain: 0.06, delay: 0.03, slideTo: 900 });
    this._noiseBurst({ duration: 0.4, gain: 0.05, freq: 500, q: 2.4, delay: 0.12 });
  }

  // Picking up a sky crystal: two bright notes.
  crystal() {
    this._tone(988, 0.2, { type: 'sine', gain: 0.13 });
    this._tone(1480, 0.3, { type: 'sine', gain: 0.1, delay: 0.09 });
  }

  // All six found: a small rising arpeggio.
  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this._tone(freq, 0.42, { type: 'triangle', gain: 0.11, delay: i * 0.13 });
      this._tone(freq * 2, 0.3, { type: 'sine', gain: 0.04, delay: i * 0.13 });
    });
  }
}
