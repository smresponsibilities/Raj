export type SoundName =
  | 'swing'
  | 'hit'
  | 'heavy'
  | 'shoot'
  | 'explosion'
  | 'jump'
  | 'land'
  | 'dash'
  | 'transform'
  | 'ultimate'
  | 'special'
  | 'roar'
  | 'defeat'
  | 'victory'
  | 'ui'
  | 'belt'
  | 'stun'
  | 'deny';

interface ToneSpec {
  type: OscillatorType;
  freqStart: number;
  freqEnd: number;
  duration: number;
  gain: number;
  noise?: number;
  filter?: number;
}

const SOUND_SPECS: Record<SoundName, ToneSpec> = {
  swing: { type: 'triangle', freqStart: 420, freqEnd: 160, duration: 0.14, gain: 0.18, noise: 0.16, filter: 1800 },
  hit: { type: 'square', freqStart: 190, freqEnd: 70, duration: 0.12, gain: 0.22, noise: 0.2, filter: 1200 },
  heavy: { type: 'sawtooth', freqStart: 140, freqEnd: 45, duration: 0.26, gain: 0.3, noise: 0.28, filter: 900 },
  shoot: { type: 'sine', freqStart: 880, freqEnd: 320, duration: 0.16, gain: 0.16, noise: 0.05, filter: 3200 },
  explosion: { type: 'sawtooth', freqStart: 95, freqEnd: 34, duration: 0.45, gain: 0.34, noise: 0.34, filter: 700 },
  jump: { type: 'sine', freqStart: 320, freqEnd: 640, duration: 0.16, gain: 0.16 },
  land: { type: 'sine', freqStart: 140, freqEnd: 60, duration: 0.14, gain: 0.2, noise: 0.14, filter: 600 },
  dash: { type: 'sawtooth', freqStart: 520, freqEnd: 900, duration: 0.18, gain: 0.16, noise: 0.18, filter: 2400 },
  transform: { type: 'triangle', freqStart: 260, freqEnd: 1040, duration: 0.42, gain: 0.24, noise: 0.08, filter: 2600 },
  ultimate: { type: 'sawtooth', freqStart: 180, freqEnd: 860, duration: 0.55, gain: 0.28, noise: 0.12, filter: 1800 },
  special: { type: 'triangle', freqStart: 420, freqEnd: 880, duration: 0.28, gain: 0.2, noise: 0.08, filter: 2200 },
  roar: { type: 'sawtooth', freqStart: 84, freqEnd: 52, duration: 0.95, gain: 0.36, noise: 0.42, filter: 520 },
  defeat: { type: 'triangle', freqStart: 420, freqEnd: 120, duration: 0.5, gain: 0.22 },
  victory: { type: 'sine', freqStart: 520, freqEnd: 1040, duration: 0.9, gain: 0.24 },
  ui: { type: 'sine', freqStart: 660, freqEnd: 880, duration: 0.07, gain: 0.12 },
  belt: { type: 'triangle', freqStart: 500, freqEnd: 760, duration: 0.2, gain: 0.16, noise: 0.06, filter: 2400 },
  stun: { type: 'sine', freqStart: 760, freqEnd: 380, duration: 0.3, gain: 0.16 },
  deny: { type: 'square', freqStart: 160, freqEnd: 120, duration: 0.1, gain: 0.12 },
};

/**
 * Procedural Web Audio engine: every SFX is synthesized from oscillators and a
 * cached noise buffer (zero audio files). The context is created lazily on the
 * first user gesture so mobile autoplay policies are respected.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambience: { oscA: OscillatorNode; oscB: OscillatorNode; gain: GainNode } | null = null;
  private muted = false;
  private unlocked = false;
  private volume = 0.55;

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  unlock(): void {
    if (this.unlocked) return;
    try {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume;
      master.connect(ctx.destination);
      this.master = master;
      const length = Math.floor(ctx.sampleRate * 1.2);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = 1234567;
      for (let i = 0; i < length; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = (seed / 4294967296) * 2 - 1;
      }
      this.noiseBuffer = buffer;
      this.startAmbience();
      this.unlocked = true;
      if (ctx.state === 'suspended') void ctx.resume();
    } catch (err) {
      console.warn('[AudioEngine] Web Audio unavailable', err);
    }
  }

  private startAmbience(): void {
    if (!this.ctx || !this.master || this.ambience) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.045;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 55;
    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.value = 82.4;
    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    oscA.start();
    oscB.start();
    this.ambience = { oscA, oscB, gain };
  }

  setAmbienceMode(mode: 'adventure' | 'sandbox' | 'training' | 'viewer' | 'boss'): void {
    if (!this.ambience || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqA = mode === 'boss' ? 49 : mode === 'training' ? 65.4 : 55;
    const freqB = mode === 'boss' ? 73.4 : mode === 'training' ? 98 : 82.4;
    this.ambience.oscA.frequency.setTargetAtTime(freqA, now, 0.4);
    this.ambience.oscB.frequency.setTargetAtTime(freqB, now, 0.4);
    this.ambience.gain.gain.setTargetAtTime(mode === 'boss' ? 0.07 : 0.04, now, 0.4);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  get isMuted(): boolean {
    return this.muted;
  }

  play(name: SoundName | string, intensity = 1): void {
    if (!this.ctx || !this.master || !this.noiseBuffer || this.muted) return;
    const spec = SOUND_SPECS[(name as SoundName) in SOUND_SPECS ? (name as SoundName) : 'ui'];
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = spec.duration;
    const gainValue = Math.max(0.0001, spec.gain * Math.max(0.15, Math.min(1.4, intensity)));

    const osc = ctx.createOscillator();
    osc.type = spec.type;
    osc.frequency.setValueAtTime(spec.freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, spec.freqEnd), now + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(gainValue, now + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = spec.filter ?? 2600;
    osc.connect(filter);
    filter.connect(env);
    env.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.03);

    const noiseAmt = spec.noise ?? 0;
    if (noiseAmt > 0.001) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(gainValue * noiseAmt, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.9);
      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = spec.filter ?? 1400;
      noiseFilter.Q.value = 0.8;
      src.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(this.master);
      src.start(now);
      src.stop(now + dur + 0.05);
    }
  }

  playChord(names: SoundName[], spacing = 0.09): void {
    names.forEach((name, i) => {
      window.setTimeout(() => this.play(name, 0.8), i * spacing * 1000);
    });
  }

  dispose(): void {
    if (this.ambience) {
      try {
        this.ambience.oscA.stop();
        this.ambience.oscB.stop();
      } catch (err) {
        console.warn('[AudioEngine] stop failed', err);
      }
      this.ambience = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.master = null;
      this.noiseBuffer = null;
      this.unlocked = false;
    }
  }
}
