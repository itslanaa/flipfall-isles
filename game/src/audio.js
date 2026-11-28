// Small synthesised sound kit: no files, no network. Every effect is a short envelope over an
// oscillator or a burst of filtered noise, built the first time it is needed.

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
  }

  /** Browsers only allow audio after a gesture; call this from the play click. */
  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.28;
    this.master.connect(this.ctx.destination);
  }

  get ready() {
    return Boolean(this.ctx) && !this.muted;
  }

  tone({ freq, endFreq, dur, type = 'sine', gain = 0.5, delay = 0 }) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.02, dur * 0.25));
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise({ dur, freq, q = 1, gain = 0.4, delay = 0 }) {
    if (!this.ready) return;
    const t0 = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const amp = this.ctx.createGain();
    amp.gain.value = gain;
    src.connect(filter).connect(amp).connect(this.master);
    src.start(t0);
  }

  dig() {
    this.noise({ dur: 0.14, freq: 620, q: 0.9, gain: 0.5 });
    this.tone({ freq: 180, endFreq: 90, dur: 0.1, type: 'triangle', gain: 0.12 });
  }

  place() {
    this.noise({ dur: 0.08, freq: 1400, q: 1.4, gain: 0.32 });
    this.tone({ freq: 320, endFreq: 220, dur: 0.08, type: 'square', gain: 0.08 });
  }

  flip() {
    this.tone({ freq: 90, endFreq: 420, dur: 0.34, type: 'sine', gain: 0.3 });
    this.tone({ freq: 300, endFreq: 780, dur: 0.28, type: 'triangle', gain: 0.1, delay: 0.05 });
    this.noise({ dur: 0.3, freq: 900, q: 0.6, gain: 0.18 });
  }

  sunstone() {
    [660, 880, 1180].forEach((freq, i) => {
      this.tone({ freq, dur: 0.22, type: 'sine', gain: 0.2, delay: i * 0.06 });
    });
  }

  win() {
    [523, 659, 784, 1046].forEach((freq, i) => {
      this.tone({ freq, dur: 0.5, type: 'triangle', gain: 0.25, delay: i * 0.13 });
    });
  }

  /** A shard tinkling into the purse. */
  shard() {
    this.tone({ freq: 1320, endFreq: 1760, dur: 0.1, type: 'sine', gain: 0.16 });
    this.tone({ freq: 1760, dur: 0.09, type: 'sine', gain: 0.09, delay: 0.045 });
  }

  /** The Sunforge waking when its shop opens. */
  forge() {
    this.tone({ freq: 196, endFreq: 330, dur: 0.34, type: 'triangle', gain: 0.2 });
    this.tone({ freq: 660, dur: 0.22, type: 'sine', gain: 0.1, delay: 0.1 });
  }

  buy() {
    [523, 784, 1046].forEach((freq, i) => {
      this.tone({ freq, dur: 0.26, type: 'triangle', gain: 0.18, delay: i * 0.06 });
    });
  }

  deny() {
    this.tone({ freq: 170, endFreq: 120, dur: 0.16, type: 'square', gain: 0.06 });
  }

  thud() {
    this.tone({ freq: 120, endFreq: 42, dur: 0.4, type: 'sine', gain: 0.4 });
    this.noise({ dur: 0.3, freq: 220, q: 0.8, gain: 0.3 });
  }

  step() {
    this.noise({ dur: 0.06, freq: 340, q: 0.7, gain: 0.09 });
  }
}
