import {WorldBiome, WeatherType} from './worldBlueprint';

export class ProceduralSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private lfoGain: GainNode | null = null;
  private isMuted = false;
  private stepAccum = 0;
  private chimeTimer = 0;
  private biome: WorldBiome = 'alpine';
  private weather: WeatherType = 'clear';

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = this.isMuted ? 0 : 0.35;
    master.connect(ctx.destination);

    // Filtered pink/brown noise for wind, surf, or rain
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.03 * white) / 1.03;
      lastOut = data[i];
      data[i] *= 2.8;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.16;

    // Gentle LFO to modulate wind gusts / ocean surf swells
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.16;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.04;
    lfo.connect(lfoGain);
    lfoGain.connect(windGain.gain);
    lfo.start();

    source.connect(filter);
    filter.connect(windGain);
    windGain.connect(master);
    source.start();

    this.ctx = ctx;
    this.masterGain = master;
    this.windFilter = filter;
    this.windGain = windGain;
    this.lfoGain = lfoGain;
  }

  public configure(biome: WorldBiome, weather: WeatherType): void {
    this.biome = biome;
    this.weather = weather;
    if (!this.ctx || !this.windFilter || !this.windGain || !this.lfoGain) return;

    const now = this.ctx.currentTime;
    if (weather === 'rain') {
      this.windFilter.frequency.setTargetAtTime(1200, now, 0.4);
      this.windGain.gain.setTargetAtTime(0.24, now, 0.4);
      this.lfoGain.gain.setTargetAtTime(0.03, now, 0.4);
    } else if (biome === 'coastal') {
      this.windFilter.frequency.setTargetAtTime(540, now, 0.4);
      this.windGain.gain.setTargetAtTime(0.22, now, 0.4);
      this.lfoGain.gain.setTargetAtTime(0.09, now, 0.4);
    } else if (biome === 'bamboo' || biome === 'forest') {
      this.windFilter.frequency.setTargetAtTime(360, now, 0.4);
      this.windGain.gain.setTargetAtTime(0.13, now, 0.4);
      this.lfoGain.gain.setTargetAtTime(0.03, now, 0.4);
    } else {
      this.windFilter.frequency.setTargetAtTime(420, now, 0.4);
      this.windGain.gain.setTargetAtTime(0.16, now, 0.4);
      this.lfoGain.gain.setTargetAtTime(0.05, now, 0.4);
    }
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.08);
    }
  }

  public updateMovement(speed: number, grounded: boolean, delta: number): void {
    if (!this.ctx || !this.masterGain || this.isMuted) return;

    if (this.windFilter) {
      const baseFreq =
        this.weather === 'rain' ? 1200 : this.biome === 'coastal' ? 540 : 400;
      const targetFreq = baseFreq + Math.min(speed * 24, 380);
      this.windFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.15);
    }

    if (grounded && speed > 1.2) {
      this.stepAccum += speed * delta;
      if (this.stepAccum >= 2.55) {
        this.stepAccum = 0;
        this.triggerFootstep();
      }
    }

    if (this.biome === 'bamboo' || this.biome === 'monolith') {
      this.chimeTimer += delta;
      if (this.chimeTimer >= 5.5) {
        this.chimeTimer = 0;
        if (Math.random() < 0.65) {
          this.triggerAmbientHarmonic();
        }
      }
    }
  }

  private triggerFootstep(): void {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const basePitch =
      this.biome === 'bamboo' || this.biome === 'monolith' ? 132 : 86;
    osc.frequency.setValueAtTime(basePitch + Math.random() * 20, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.065);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  private triggerAmbientHarmonic(): void {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    const notes =
      this.biome === 'bamboo'
        ? [523.25, 587.33, 659.25, 783.99, 880]
        : [220, 261.63, 329.63, 392];
    const freq = notes[Math.floor(Math.random() * notes.length)];

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.035, now + 0.15);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 2.2);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 2.3);
  }

  public triggerCollectChime(combo = 1): void {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const baseFreq = 523.25 * Math.pow(1.06, Math.min(combo - 1, 8));
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.14);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public triggerHitThud(): void {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.2);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public triggerBoostWhoosh(): void {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.24);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public triggerLapChime(): void {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const now = this.ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = now + idx * 0.08;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  public triggerVictoryFanfare(): void {
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = this.ctx.currentTime;
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = now + idx * 0.085;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.windFilter = null;
      this.windGain = null;
      this.lfoGain = null;
    }
  }
}
