// Apex Street GP 2 — tiny procedural sound: an engine hum whose pitch follows
// speed, a countdown beep and a finish fanfare, all synthesized with WebAudio
// (no audio files, no network). Everything is defensive: no AudioContext,
// no sound, no crash.
export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.osc1 = null;
    this.osc2 = null;
    this.gain = null;
    this.filter = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.osc1 = this.ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc2 = this.ctx.createOscillator();
      this.osc2.type = 'square';
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 900;
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      this.osc1.connect(this.filter);
      this.osc2.connect(this.filter);
      this.filter.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.osc1.start();
      this.osc2.start();
      return true;
    } catch {
      this.ctx = null;
      return false;
    }
  }

  update(speed, topSpeed, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const f = 55 + (Math.abs(speed) / topSpeed) * 240;
    const vol = racing ? 0.05 + (Math.abs(speed) / topSpeed) * 0.05 : 0.02;
    this.osc1.frequency.setTargetAtTime(f, t, 0.08);
    this.osc2.frequency.setTargetAtTime(f * 1.5 + 2, t, 0.08);
    this.filter.frequency.setTargetAtTime(500 + (Math.abs(speed) / topSpeed) * 2200, t, 0.1);
    this.gain.gain.setTargetAtTime(vol, t, 0.1);
  }

  beep(freq, dur = 0.14, when = 0) {
    if (!this.ctx || this.muted) return;
    try {
      const t = this.ctx.currentTime + when;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch {
      // no sound, no crash
    }
  }

  setMuted(m) {
    this.muted = m;
    if (this.gain && this.ctx) {
      this.gain.gain.setTargetAtTime(m ? 0 : 0.05, this.ctx.currentTime, 0.05);
    }
  }
}
