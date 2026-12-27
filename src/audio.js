// All sound is synthesised, so there are no audio files to load.
export class Sound {
  constructor() { this.muted = false; }

  // Browsers only allow sound after a click or key press.
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.connect(this.engineGain).connect(this.master);
    this.oscs = [['sawtooth', 1, 0.5], ['square', 0.5, 0.35], ['sawtooth', 1.51, 0.15]].map(([type, ratio, vol]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type;
      g.gain.value = vol;
      o.connect(g).connect(this.filter);
      o.start();
      return { o, ratio };
    });

    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const loop = (freq, q) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; src.loop = true;
      f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master);
      src.start();
      return g.gain;
    };
    this.skid = loop(1500, 5);
    this.wind = loop(500, 0.6);
    this.rain = loop(3800, 0.35);
    this.gravel = loop(260, 0.8);
  }

  update(car, throttle, active, rain = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.abs(car.forward);
    const gears = [0, 14, 27, 41, 56, 72, 140];
    const g = Math.max(1, gears.findIndex((x) => v < x));
    const rpm = (v - gears[g - 1]) / (gears[g] - gears[g - 1]);
    const freq = 55 + rpm * 85 + g * 9 + (car.boosting ? 25 : 0);
    for (const { o, ratio } of this.oscs) o.frequency.setTargetAtTime(freq * ratio, t, 0.04);
    this.filter.frequency.setTargetAtTime(350 + rpm * 700 + throttle * 700, t, 0.05);
    this.engineGain.gain.setTargetAtTime(active ? 0.11 + throttle * 0.08 : 0, t, 0.05);
    this.skid.setTargetAtTime(active && car.g?.surface === 'asphalt' && car.air < 0.1 ? Math.min(0.35, Math.max(0, Math.abs(car.side) - 4) * 0.03) : 0, t, 0.05);
    this.gear = g; this.rpm = rpm;
    this.rain.setTargetAtTime(rain * 0.12, t, 0.5);
    this.gravel.setTargetAtTime(active && car.air < 0.1 && car.g && car.g.surface !== 'asphalt' ? Math.min(0.5, v * 0.014) : 0, t, 0.08);
    this.wind.setTargetAtTime(active ? v * 0.0022 + (car.boosting ? 0.35 : 0) : 0, t, 0.1);
  }

  tone(freq, dur, { type = 'square', to = freq, vol = 0.2, delay = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur);
  }

  thud(strength) {
    if (!this.ctx) return;
    this.tone(120, 0.18, { type: 'sine', to: 40, vol: Math.min(0.6, strength * 0.04) });
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
