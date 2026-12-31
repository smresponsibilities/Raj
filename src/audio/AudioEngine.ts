import { cascadeDelay, foleyIntensityGain, layersFor, type FoleyLayer } from './FoleySpecs';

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
  | 'deny'
  | 'parry'
  | 'dodge'
  | 'energy'
  | 'glitch'
  | 'quest'
  | 'snapshot'
  | 'lightning';

export type FoleyLoopKind = 'fire' | 'wind' | 'drums' | 'rain';

interface LoopRuntime {
  gain: GainNode;
  sources: AudioBufferSourceNode[];
  oscillators: OscillatorNode[];
  intervalId: number | null;
  intensity: number;
  kind: FoleyLoopKind;
}

/**
 * Layered procedural foley engine: every SFX stacks sub-bass thumps, filtered
 * noise cracks, metallic resonances and chord/timpani stacks from FOLEY_SPECS.
 * Also owns persistent ambient beds (Bhasma fire, Kaka wind, combat drums,
 * monsoon rain) and the mode ambience drone. Zero audio files.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambience: { oscA: OscillatorNode; oscB: OscillatorNode; gain: GainNode } | null = null;
  private readonly loops = new Map<FoleyLoopKind, LoopRuntime>();
  private muted = false;
  private unlocked = false;
  private volume = 0.55;
  private static readonly LOOP_SPECS: Record<FoleyLoopKind, { type: BiquadFilterType; freq: number; q: number }> = {
    fire: { type: 'bandpass', freq: 520, q: 0.6 },
    wind: { type: 'bandpass', freq: 1100, q: 0.5 },
    drums: { type: 'lowpass', freq: 320, q: 0.8 },
    rain: { type: 'highpass', freq: 2400, q: 0.4 },
  };

  get isUnlocked(): boolean {
    return this.unlocked;
  }

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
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
      const length = Math.floor(ctx.sampleRate * 2);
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
    gain.gain.value = 0.04;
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
    this.ambience.gain.gain.setTargetAtTime(mode === 'boss' ? 0.065 : 0.038, now, 0.4);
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

  /**
   * Taps the master gain into a MediaStreamAudioDestinationNode so recorded
   * 9:16 Shorts clips include the live foley SFX and ambient beds.
   */
  createRecordingTap(): { stream: MediaStream; disconnect: () => void } | null {
    if (!this.ctx || !this.master) return null;
    try {
      const ctx = this.ctx;
      const master = this.master;
      if (typeof ctx.createMediaStreamDestination !== 'function') return null;
      const destination = ctx.createMediaStreamDestination();
      master.connect(destination);
      return {
        stream: destination.stream,
        disconnect: () => {
          try {
            master.disconnect(destination);
          } catch (err) {
            console.warn('[AudioEngine] recording tap disconnect failed', err);
          }
        },
      };
    } catch (err) {
      console.warn('[AudioEngine] recording tap unavailable', err);
      return null;
    }
  }

  /** Plays a layered foley SFX. Unknown names fall back to the UI tick. */
  play(name: SoundName | string, intensity = 1): void {
    if (!this.ctx || !this.master || !this.noiseBuffer || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + 0.001;
    const layers = layersFor(name);
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      const at = start + cascadeDelay(i);
      const gainValue = foleyIntensityGain(layer.gain, intensity);
      if (layer.type === 'tone') this.playToneLayer(ctx, this.master, layer, gainValue, at);
      else if (layer.type === 'noise') this.playNoiseLayer(ctx, this.master, layer, gainValue, at);
      else if (layer.type === 'chord') this.playChordLayer(ctx, this.master, layer, gainValue, at);
      else this.playTimpaniLayer(ctx, this.master, layer, gainValue, at);
    }
  }

  private playToneLayer(ctx: AudioContext, dest: AudioNode, layer: FoleyLayer, gainValue: number, at: number): void {
    const osc = ctx.createOscillator();
    osc.type = layer.wave ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(20, layer.freqStart), at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, layer.freqEnd), at + layer.duration);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gainValue, at + Math.max(0.002, layer.attack));
    env.gain.exponentialRampToValueAtTime(0.0001, at + layer.duration);
    const filter = ctx.createBiquadFilter();
    filter.type = layer.filterType ?? 'lowpass';
    filter.frequency.value = layer.filterFreq;
    if (layer.filterQ !== undefined) filter.Q.value = layer.filterQ;
    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);
    osc.start(at);
    osc.stop(at + layer.duration + 0.05);
  }

  private playNoiseLayer(ctx: AudioContext, dest: AudioNode, layer: FoleyLayer, gainValue: number, at: number): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = layer.duration > 1.4;
    const offset = Math.max(0, (at * 0.37) % Math.max(0.1, this.noiseBuffer.duration - layer.duration - 0.05));
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gainValue, at + Math.max(0.002, layer.attack));
    env.gain.exponentialRampToValueAtTime(0.0001, at + layer.duration);
    const filter = ctx.createBiquadFilter();
    filter.type = layer.filterType ?? 'bandpass';
    filter.frequency.value = layer.filterFreq;
    filter.Q.value = layer.filterQ ?? 0.8;
    src.connect(filter);
    filter.connect(env);
    env.connect(dest);
    src.start(at, offset);
    src.stop(at + layer.duration + 0.06);
  }

  private playChordLayer(ctx: AudioContext, dest: AudioNode, layer: FoleyLayer, gainValue: number, at: number): void {
    const ratios = layer.ratios ?? [1, 1.5, 2];
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gainValue, at + Math.max(0.01, layer.attack));
    env.gain.exponentialRampToValueAtTime(0.0001, at + layer.duration);
    const filter = ctx.createBiquadFilter();
    filter.type = layer.filterType ?? 'lowpass';
    filter.frequency.value = layer.filterFreq;
    filter.connect(env);
    env.connect(dest);
    const perVoice = 1 / Math.sqrt(ratios.length);
    for (const ratio of ratios) {
      const osc = ctx.createOscillator();
      osc.type = layer.wave ?? 'sawtooth';
      osc.frequency.setValueAtTime(Math.max(20, layer.freqStart * ratio), at);
      const voiceGain = ctx.createGain();
      voiceGain.gain.value = perVoice;
      osc.connect(voiceGain);
      voiceGain.connect(filter);
      osc.start(at);
      osc.stop(at + layer.duration + 0.08);
    }
  }

  private playTimpaniLayer(ctx: AudioContext, dest: AudioNode, layer: FoleyLayer, gainValue: number, at: number): void {
    const osc = ctx.createOscillator();
    osc.type = layer.wave ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(24, layer.freqStart), at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(18, layer.freqEnd), at + layer.duration);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gainValue, at + Math.max(0.002, layer.attack));
    env.gain.exponentialRampToValueAtTime(0.0001, at + layer.duration);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = layer.filterFreq;
    osc.connect(filter);
    filter.connect(env);
    env.connect(dest);
    osc.start(at);
    osc.stop(at + layer.duration + 0.08);
    if (this.noiseBuffer) {
      const thump = ctx.createBufferSource();
      thump.buffer = this.noiseBuffer;
      const thumpGain = ctx.createGain();
      thumpGain.gain.setValueAtTime(gainValue * 0.35, at);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 240;
      thump.connect(lp);
      lp.connect(thumpGain);
      thumpGain.connect(dest);
      thump.start(at);
      thump.stop(at + 0.1);
    }
  }

  /** Starts or updates a persistent foley loop bed (fire, wind, drums, rain). */
  setLoop(kind: FoleyLoopKind, intensity: number): void {
    const clamped = Math.max(0, Math.min(1.5, intensity));
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const ctx = this.ctx;
    let loop = this.loops.get(kind);
    if (!loop) {
      if (clamped <= 0.001) return;
      loop = this.createLoop(kind);
      this.loops.set(kind, loop);
    }
    const activeLoop = loop;
    activeLoop.intensity = clamped;
    const now = ctx.currentTime;
    const target = kind === 'drums' ? clamped * 0.16 : clamped * 0.22;
    activeLoop.gain.gain.setTargetAtTime(target, now, 0.12);
    if (kind === 'drums' && activeLoop.intervalId === null && clamped > 0.05) {
      activeLoop.intervalId = window.setInterval(() => this.playDrumHit(activeLoop.intensity * 0.5), 340);
    }
    if (clamped <= 0.001 && activeLoop.intervalId !== null) {
      window.clearInterval(activeLoop.intervalId);
      activeLoop.intervalId = null;
    }
  }

  private createLoop(kind: FoleyLoopKind): LoopRuntime {
    const ctx = this.ctx as AudioContext;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(this.master as GainNode);
    const sources: AudioBufferSourceNode[] = [];
    const oscillators: OscillatorNode[] = [];
    if (kind !== 'drums' && this.noiseBuffer) {
      const spec = AudioEngine.LOOP_SPECS[kind];
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = spec.type;
      filter.frequency.value = spec.freq;
      filter.Q.value = spec.q;
      if (kind === 'wind') {
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 0.31;
        const lfoGain = ctx.createGain();
        lfoGain.gain.value = 420;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        oscillators.push(lfo);
      }
      src.connect(filter);
      filter.connect(gain);
      src.start();
      sources.push(src);
    }
    return { gain, sources, oscillators, intervalId: null, intensity: 0, kind };
  }

  private playDrumHit(intensity: number): void {
    if (!this.ctx || !this.master || this.muted || intensity <= 0.01) return;
    const at = this.ctx.currentTime;
    const layer: FoleyLayer = {
      type: 'timpani',
      wave: 'sine',
      freqStart: 74,
      freqEnd: 32,
      duration: 0.32,
      gain: 0.24,
      attack: 0.003,
      filterFreq: 300,
    };
    this.playTimpaniLayer(this.ctx, this.master, layer, foleyIntensityGain(0.24, intensity), at);
  }

  stopLoop(kind: FoleyLoopKind): void {
    const loop = this.loops.get(kind);
    if (!loop) return;
    if (loop.intervalId !== null) window.clearInterval(loop.intervalId);
    try {
      for (const src of loop.sources) src.stop();
      for (const osc of loop.oscillators) osc.stop();
    } catch (err) {
      console.warn('[AudioEngine] loop stop failed', err);
    }
    loop.gain.disconnect();
    this.loops.delete(kind);
  }

  stopAllLoops(): void {
    for (const kind of Array.from(this.loops.keys())) this.stopLoop(kind);
  }

  playChord(names: SoundName[], spacing = 0.09): void {
    names.forEach((name, i) => {
      window.setTimeout(() => this.play(name, 0.8), i * spacing * 1000);
    });
  }

  dispose(): void {
    this.stopAllLoops();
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
