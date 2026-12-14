// Ashen Banner — tiny WebAudio synth: every effect is oscillators + noise, no audio files.
// The context is created lazily on the first user gesture so browsers never block it.

export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, dur, { type = 'sine', gain = 0.12, slide = 0, delay = 0 } = {}) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  noise(dur, { gain = 0.14, delay = 0, lowpass = 1200 } = {}) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(amp).connect(this.ctx.destination);
    src.start(t0);
  }

  select() { this.tone(660, 0.07, { type: 'triangle', gain: 0.07 }); }
  cursor() { this.tone(440, 0.04, { type: 'triangle', gain: 0.035 }); }
  step() { this.noise(0.05, { gain: 0.045, lowpass: 700 }); }
  swing() { this.noise(0.14, { gain: 0.1, lowpass: 2600 }); }
  shoot() { this.tone(1150, 0.16, { type: 'sawtooth', gain: 0.045, slide: -750 }); }
  hit() { this.noise(0.16, { gain: 0.18, lowpass: 900 }); this.tone(120, 0.18, { gain: 0.16, slide: -50 }); }
  crit() { this.hit(); this.tone(1560, 0.22, { type: 'square', gain: 0.06, slide: -500 }); }
  miss() { this.noise(0.12, { gain: 0.06, lowpass: 3200 }); }
  fire() { this.noise(0.45, { gain: 0.2, lowpass: 1600 }); this.tone(90, 0.4, { gain: 0.14, slide: 60 }); }
  heal() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.28, { type: 'triangle', gain: 0.08, delay: i * 0.09 })); }
  death() { this.tone(220, 0.5, { type: 'triangle', gain: 0.14, slide: -150 }); this.noise(0.3, { gain: 0.1, lowpass: 500 }); }
  stun() { this.tone(880, 0.12, { type: 'square', gain: 0.05 }); this.tone(880, 0.12, { type: 'square', gain: 0.05, delay: 0.16 }); }
  turn() { this.tone(392, 0.16, { type: 'triangle', gain: 0.09 }); this.tone(523, 0.2, { type: 'triangle', gain: 0.09, delay: 0.12 }); }
  deny() { this.tone(160, 0.14, { type: 'square', gain: 0.06 }); }
  victory() { [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.5, { type: 'triangle', gain: 0.11, delay: i * 0.14 })); }
  defeat() { [392, 370, 330, 262].forEach((f, i) => this.tone(f, 0.55, { type: 'triangle', gain: 0.11, delay: i * 0.2 })); }
}
