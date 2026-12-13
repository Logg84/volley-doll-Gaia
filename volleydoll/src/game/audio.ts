// ============ Audio sintetizzato (WebAudio, nessun file esterno) ============

type SoundName =
  | "whistle"
  | "bump"
  | "set"
  | "spike"
  | "serve"
  | "bounce"
  | "cheer"
  | "point"
  | "setwin"
  | "matchwin"
  | "ui"
  | "slide"
  | "net";

class SoundBank {
  private ctx: AudioContext | null = null;
  enabled = true;
  private master: GainNode | null = null;

  private ensure(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
    return this.ctx;
  }

  resume() {
    this.ensure();
  }

  private noiseBuffer(ctx: AudioContext, dur: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  private playNoise(dur: number, freq: number, q: number, gainV: number, type: BiquadFilterType = "bandpass") {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(ctx, dur);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainV, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
  }

  private playTone(freq: number, dur: number, type: OscillatorType = "sine", gainV = 0.2, freqEnd?: number) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, ctx.currentTime + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainV, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(gain).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  play(name: SoundName) {
    if (!this.enabled) return;
    switch (name) {
      case "whistle": // fischio d'inizio: due toni squillanti
        this.playTone(2350, 0.14, "square", 0.10);
        setTimeout(() => this.playTone(2350, 0.32, "square", 0.10), 150);
        break;
      case "bump": // bagher: tonfo sordo
        this.playTone(150, 0.12, "sine", 0.30, 90);
        this.playNoise(0.06, 500, 1.2, 0.12);
        break;
      case "set": // palleggio: tocco più chiaro
        this.playTone(320, 0.09, "sine", 0.22, 220);
        this.playNoise(0.04, 1400, 2, 0.08);
        break;
      case "spike": // schiacciata: schiocco secco
        this.playNoise(0.09, 2400, 0.8, 0.30);
        this.playTone(220, 0.14, "triangle", 0.28, 110);
        break;
      case "serve":
        this.playNoise(0.07, 1900, 1, 0.24);
        this.playTone(180, 0.16, "triangle", 0.26, 100);
        break;
      case "bounce": // rimbalzo a terra
        this.playTone(120, 0.15, "sine", 0.24, 70);
        break;
      case "net":
        this.playNoise(0.14, 300, 0.7, 0.16, "lowpass");
        break;
      case "slide":
        this.playNoise(0.4, 700, 0.4, 0.10, "lowpass");
        break;
      case "cheer": // folla: soffio di rumore che sale
        this.playNoise(0.9, 900, 0.25, 0.16, "bandpass");
        this.playNoise(1.1, 2200, 0.3, 0.08);
        break;
      case "point":
        this.playTone(660, 0.1, "square", 0.08);
        setTimeout(() => this.playTone(880, 0.14, "square", 0.08), 90);
        break;
      case "setwin":
        [523, 659, 784, 1046].forEach((f, i) =>
          setTimeout(() => this.playTone(f, 0.22, "triangle", 0.14), i * 130),
        );
        break;
      case "matchwin":
        [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) =>
          setTimeout(() => this.playTone(f, 0.26, "triangle", 0.15), i * 150),
        );
        setTimeout(() => this.playNoise(1.6, 800, 0.25, 0.18), 200);
        break;
      case "ui":
        this.playTone(760, 0.06, "sine", 0.10, 900);
        break;
    }
  }
}

export const Sound = new SoundBank();
