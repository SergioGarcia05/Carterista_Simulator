// Motor de audio procedural con Web Audio API y vibración háptica móvil
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(val) {
    this.muted = Boolean(val);
  }

  vibrate(pattern) {
    if (this.muted) return;
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(pattern);
    }
  }

  _tone(freq, duration, type = 'sine', gainVal = 0.12, slideTo = null) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  click() {
    this._tone(520, 0.05, 'triangle', 0.06, 380);
  }

  grab() {
    this._tone(310, 0.09, 'sine', 0.1, 460);
    this.vibrate(15);
  }

  jingle() {
    this._tone(1650, 0.08, 'triangle', 0.08, 2100);
    setTimeout(() => this._tone(2150, 0.09, 'triangle', 0.07, 1800), 45);
    this.vibrate([12, 20, 12]);
  }

  zipper() {
    this._tone(240, 0.06, 'sawtooth', 0.04, 340);
    this.vibrate(10);
  }

  warning() {
    this._tone(440, 0.14, 'square', 0.06, 390);
    this.vibrate(25);
  }

  alert() {
    this._tone(680, 0.18, 'sawtooth', 0.12, 920);
    setTimeout(() => this._tone(920, 0.22, 'sawtooth', 0.12, 620), 150);
    this.vibrate([60, 40, 80]);
  }

  success() {
    this._tone(523.25, 0.11, 'triangle', 0.11);
    setTimeout(() => this._tone(659.25, 0.11, 'triangle', 0.11), 80);
    setTimeout(() => this._tone(783.99, 0.18, 'triangle', 0.13), 160);
    this.vibrate([20, 30, 35]);
  }

  cash() {
    this._tone(987.77, 0.08, 'sine', 0.12);
    setTimeout(() => this._tone(1318.51, 0.22, 'sine', 0.14), 75);
    this.vibrate(20);
  }

  decoy() {
    this._tone(1400, 0.06, 'sine', 0.08, 1900);
    setTimeout(() => this._tone(1850, 0.07, 'sine', 0.06, 1500), 90);
  }
}

export const sound = new SoundEngine();
