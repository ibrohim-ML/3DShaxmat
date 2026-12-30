/** Every sound is synthesised here, so there are no audio files to load or license. */
export class Audio {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private wet!: ConvolverNode;
  private noise!: AudioBuffer;
  private pebbleGate = 0;
  enabled = true;

  /** Browsers allow sound only after a user gesture. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext());
    this.out = ctx.createGain();
    this.out.gain.value = this.enabled ? 0.8 : 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    // Loud moments that add up are rounded off softly instead of being cut flat.
    const half = ctx.createGain(), soft = ctx.createWaveShaper(), curve = new Float32Array(2049);
    half.gain.value = 0.5;
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 1024 - 1) * 2);
    soft.curve = curve;
    this.out.connect(limiter).connect(half).connect(soft).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;

    const hall = ctx.createBuffer(2, ctx.sampleRate * 2.6, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = hall.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2);
    }
    this.wet = ctx.createConvolver();
    this.wet.buffer = hall;
    const amount = ctx.createGain();
    amount.gain.value = 0.34;
    this.wet.connect(amount).connect(this.out);
    this.ambience();
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  /** Stone dragged over stone. */
  grind(duration: number, weight = 1): void {
    this.play((ctx, t, bus) => {
      const src = this.source(ctx, t, duration + 0.2, 0.5);
      const low = this.filter(ctx, 'bandpass', 170 / weight, 0.9), high = this.filter(ctx, 'bandpass', 1300, 1.4);
      const rasp = ctx.createGain(), g = ctx.createGain(), hg = ctx.createGain();
      hg.gain.value = 0.16;
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      lfo.type = 'sawtooth';
      lfo.frequency.value = 23;
      depth.gain.value = 0.4;
      rasp.gain.value = 0.7;
      lfo.connect(depth).connect(rasp.gain);
      lfo.start(t);
      lfo.stop(t + duration + 0.2);
      this.envelope(g, t, 0.75 * weight, 0.08, duration, 0.14);
      src.connect(low).connect(rasp);
      src.connect(high).connect(hg).connect(rasp);
      rasp.connect(g).connect(bus);
    });
  }

  whoosh(duration = 0.35, power = 1): void {
    this.play((ctx, t, bus) => {
      const src = this.source(ctx, t, duration, 1), f = this.filter(ctx, 'bandpass', 300, 1.6), g = ctx.createGain();
      f.frequency.setValueAtTime(260, t);
      f.frequency.exponentialRampToValueAtTime(1500, t + duration * 0.7);
      f.frequency.exponentialRampToValueAtTime(400, t + duration);
      this.envelope(g, t, 0.5 * power, duration * 0.6, duration * 0.65, duration * 0.35);
      src.connect(f).connect(g).connect(bus);
    });
  }

  /** Heavy blow, with cracking stone when `crack` is set. */
  impact(power = 1, crack = true): void {
    this.play((ctx, t, bus) => {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.frequency.setValueAtTime(120, t);
      o.frequency.exponentialRampToValueAtTime(34, t + 0.3);
      this.envelope(og, t, 1.1 * power, 0.004, 0.04, 0.5);
      o.connect(og).connect(bus);
      o.start(t);
      o.stop(t + 0.7);
      const body = this.source(ctx, t, 0.5, 1), f = this.filter(ctx, 'lowpass', 1500, 0.7), g = ctx.createGain();
      f.frequency.exponentialRampToValueAtTime(200, t + 0.4);
      this.envelope(g, t, 1.0 * power, 0.002, 0.03, 0.4);
      body.connect(f).connect(g).connect(bus);
      if (!crack) return;
      for (let i = 0; i < 9; i++) {
        const at = t + Math.random() ** 2 * 0.32, s = this.source(ctx, at, 0.09, 1 + Math.random()), hp = this.filter(ctx, 'bandpass', 1500 + Math.random() * 3400, 2.5), cg = ctx.createGain();
        this.envelope(cg, at, 0.55 * power * Math.random(), 0.001, 0.004, 0.07);
        s.connect(hp).connect(cg).connect(bus);
      }
    });
  }

  pebble(force: number): void {
    const now = performance.now();
    if (now < this.pebbleGate || force < 0.05) return;
    this.pebbleGate = now + 38;
    this.play((ctx, t, bus) => {
      const s = this.source(ctx, t, 0.12, 0.6 + Math.random() * 0.8), f = this.filter(ctx, 'bandpass', 380 + Math.random() * 1500, 2.2), g = ctx.createGain();
      this.envelope(g, t, 0.75 * force, 0.001, 0.008, 0.1);
      s.connect(f).connect(g).connect(bus);
    });
  }

  clang(power = 0.6): void {
    this.partials([523, 1187, 1733, 2790, 4120], [1, 0.7, 0.5, 0.35, 0.2], 0.9, 0.16 * power);
  }

  /** Big war drum: a falling tone with a slap of skin on top. */
  drum(power = 1): void {
    this.play((ctx, t, bus) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(104, t);
      o.frequency.exponentialRampToValueAtTime(47, t + 0.16);
      this.envelope(g, t, 0.85 * power, 0.003, 0.05, 0.62);
      o.connect(g).connect(bus);
      o.start(t);
      o.stop(t + 0.8);
      const s = this.source(ctx, t, 0.12, 0.7), f = this.filter(ctx, 'bandpass', 310, 0.8), sg = ctx.createGain();
      this.envelope(sg, t, 0.6 * power, 0.001, 0.01, 0.1);
      s.connect(f).connect(sg).connect(bus);
    });
  }

  /** Two heartbeats, when the king is in danger. */
  heartbeat(): void {
    this.play((ctx, t, bus) => {
      for (const [at, power] of [[0, 1], [0.24, 0.7], [0.95, 0.9], [1.19, 0.6]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(70, t + at);
        o.frequency.exponentialRampToValueAtTime(38, t + at + 0.12);
        this.envelope(g, t + at, 0.8 * power, 0.008, 0.03, 0.2);
        o.connect(g).connect(bus);
        o.start(t + at);
        o.stop(t + at + 0.3);
      }
    });
  }

  /** Horns at the end: an open fifth that grows into a major chord, or a minor one when the player has lost. */
  fanfare(sad: boolean): void {
    this.play((ctx, t, bus) => {
      [[98, 0], [147, 0.02], [196, 0.45], [sad ? 233 : 247, 0.9], [294, 0.9], [392, 1.35]].forEach(([hz, at]) => {
        for (const detune of [-6, 5]) {
          const o = ctx.createOscillator(), f = this.filter(ctx, 'lowpass', 300, 0.8), g = ctx.createGain();
          o.type = 'sawtooth';
          o.frequency.value = hz;
          o.detune.value = detune;
          f.frequency.setValueAtTime(260, t + at);
          f.frequency.linearRampToValueAtTime(1300, t + at + 0.5);
          f.frequency.linearRampToValueAtTime(500, t + 3);
          this.envelope(g, t + at, 0.075, 0.12, 2.1 - at * 0.6, 1.4);
          o.connect(f).connect(g).connect(bus);
          o.start(t + at);
          o.stop(t + at + 4);
        }
      });
    });
  }

  gong(): void {
    this.partials([82, 131, 203, 287, 415], [1, 0.7, 0.45, 0.3, 0.14], 3.4, 0.4);
  }

  charm(rising = true): void {
    this.play((ctx, t, bus) => {
      [440, 660, 880, 1320, 1760].forEach((hz, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), at = t + i * 0.07;
        o.type = 'sine';
        o.frequency.setValueAtTime(hz * (rising ? 0.75 : 1.2), at);
        o.frequency.exponentialRampToValueAtTime(hz, at + 0.5);
        this.envelope(g, at, 0.07, 0.12, 0.2, 0.8);
        o.connect(g).connect(bus);
        o.start(at);
        o.stop(at + 1.3);
      });
    });
  }

  click(): void {
    this.play((ctx, t, bus) => {
      const s = this.source(ctx, t, 0.05, 1), f = this.filter(ctx, 'bandpass', 900, 3), g = ctx.createGain();
      this.envelope(g, t, 0.35, 0.001, 0.004, 0.04);
      s.connect(f).connect(g).connect(bus);
    });
  }

  private partials(hz: number[], gain: number[], decay: number, power: number): void {
    this.play((ctx, t, bus) => {
      hz.forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), d = decay / (1 + i * 0.35);
        o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.01);
        this.envelope(g, t, gain[i] * power, 0.004, 0.01, d);
        o.connect(g).connect(bus);
        o.start(t);
        o.stop(t + d + 0.1);
      });
    });
  }

  private ambience(): void {
    this.play((ctx, t, bus) => {
      const wind = ctx.createBufferSource();
      wind.buffer = this.noise;
      wind.loop = true;
      wind.playbackRate.value = 0.35;
      const f = this.filter(ctx, 'lowpass', 210, 0.5), g = ctx.createGain(), lfo = ctx.createOscillator(), d = ctx.createGain();
      g.gain.value = 0.085;
      lfo.frequency.value = 0.07;
      d.gain.value = 0.035;
      lfo.connect(d).connect(g.gain);
      wind.connect(f).connect(g).connect(bus);
      wind.start(t);
      lfo.start(t);

      // Crackling fires: sparse clicks of random strength, repeated every seven seconds.
      const fire = ctx.createBuffer(1, ctx.sampleRate * 7, ctx.sampleRate), d2 = fire.getChannelData(0);
      for (let n = 0; n < 75; n++) {
        const from = Math.floor(Math.random() * (d2.length - 900)), loud = Math.random() ** 3, fade = 60 + Math.random() * 260;
        for (let i = 0; i < 900; i++) d2[from + i] += (Math.random() * 2 - 1) * loud * Math.exp(-i / fade);
      }
      const crackle = ctx.createBufferSource(), cf = this.filter(ctx, 'bandpass', 2100, 0.6), cg = ctx.createGain();
      crackle.buffer = fire;
      crackle.loop = true;
      cg.gain.value = 0.16;
      crackle.connect(cf).connect(cg).connect(bus);
      crackle.start(t);
    });
  }

  private play(build: (ctx: AudioContext, t: number, bus: AudioNode) => void): void {
    if (!this.ctx || (!this.enabled && this.ctx.currentTime > 1)) return;
    const bus = this.ctx.createGain();
    bus.connect(this.out);
    bus.connect(this.wet);
    build(this.ctx, this.ctx.currentTime + 0.005, bus);
  }

  private source(ctx: AudioContext, t: number, duration: number, rate: number): AudioBufferSourceNode {
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(t, Math.random() * 2);
    s.stop(t + duration + 0.05);
    return s;
  }

  private filter(ctx: AudioContext, type: BiquadFilterType, hz: number, q: number): BiquadFilterNode {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    return f;
  }

  private envelope(g: GainNode, t: number, peak: number, attack: number, hold: number, release: number): void {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.setValueAtTime(Math.max(0.0002, peak), t + Math.max(attack, hold));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack, hold) + release);
  }
}
