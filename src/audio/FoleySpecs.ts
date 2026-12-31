export type FoleyLayerType = 'tone' | 'noise' | 'chord' | 'timpani';

export interface FoleyLayer {
  type: FoleyLayerType;
  wave?: OscillatorType;
  freqStart: number;
  freqEnd: number;
  duration: number;
  gain: number;
  attack: number;
  filterType?: BiquadFilterType;
  filterFreq: number;
  filterQ?: number;
  /** For chord layers: semitone offsets from freqStart. */
  ratios?: number[];
  /** For timpani layers: pitch drop multiplier. */
  drop?: number;
}

export interface FoleySpec {
  layers: FoleyLayer[];
}

const tone = (
  wave: OscillatorType,
  freqStart: number,
  freqEnd: number,
  duration: number,
  gain: number,
  filterFreq = 2600,
  filterType: BiquadFilterType = 'lowpass',
  attack = 0.008,
): FoleyLayer => ({ type: 'tone', wave, freqStart, freqEnd, duration, gain, attack, filterType, filterFreq });

const noise = (
  duration: number,
  gain: number,
  filterFreq: number,
  filterType: BiquadFilterType = 'bandpass',
  filterQ = 0.8,
  attack = 0.006,
): FoleyLayer => ({ type: 'noise', freqStart: filterFreq, freqEnd: filterFreq, duration, gain, attack, filterType, filterFreq, filterQ });

const chord = (
  freqStart: number,
  ratios: number[],
  duration: number,
  gain: number,
  wave: OscillatorType = 'sawtooth',
): FoleyLayer => ({ type: 'chord', wave, freqStart, freqEnd: freqStart * 0.94, duration, gain, attack: 0.04, filterType: 'lowpass', filterFreq: 900, ratios });

const timpani = (freqStart: number, duration: number, gain: number): FoleyLayer => ({
  type: 'timpani',
  wave: 'sine',
  freqStart,
  freqEnd: freqStart * 0.42,
  duration,
  gain,
  attack: 0.004,
  filterType: 'lowpass',
  filterFreq: 420,
  drop: 0.36,
});

/**
 * Layered foley specs: each SFX is built from a sub thump, filtered crack,
 * resonant metallic partial, crackling fire bed or heroic chord stack.
 */
export const FOLEY_SPECS: Record<string, FoleySpec> = {
  swing: { layers: [tone('triangle', 480, 170, 0.14, 0.16, 1900), noise(0.11, 0.12, 2100, 'bandpass', 1.4)] },
  hit: { layers: [tone('square', 200, 80, 0.11, 0.15, 1100), noise(0.1, 0.16, 1500, 'bandpass', 0.9), tone('sine', 95, 55, 0.16, 0.12, 300)] },
  heavy: {
    layers: [
      tone('sine', 92, 38, 0.34, 0.34, 260, 'lowpass', 0.004),
      noise(0.22, 0.26, 760, 'bandpass', 0.7),
      tone('sawtooth', 150, 52, 0.24, 0.2, 900),
    ],
  },
  shoot: { layers: [tone('sine', 940, 360, 0.16, 0.12), noise(0.09, 0.07, 3200, 'highpass', 0.7)] },
  explosion: {
    layers: [
      tone('sawtooth', 100, 32, 0.52, 0.28, 620),
      tone('sine', 68, 26, 0.55, 0.34, 200, 'lowpass', 0.004),
      noise(0.46, 0.3, 520, 'lowpass', 0.7, 0.01),
    ],
  },
  jump: { layers: [tone('sine', 310, 660, 0.16, 0.14), noise(0.08, 0.04, 1800, 'highpass', 0.7)] },
  land: { layers: [tone('sine', 150, 58, 0.16, 0.18, 460), noise(0.12, 0.12, 620, 'lowpass', 0.8)] },
  dash: { layers: [tone('sawtooth', 500, 940, 0.18, 0.13, 2400), noise(0.2, 0.16, 2600, 'bandpass', 0.8, 0.02)] },
  transform: {
    layers: [
      chord(196, [1, 1.5, 2, 3], 0.5, 0.16),
      tone('triangle', 260, 1040, 0.44, 0.18, 2600),
      noise(0.32, 0.08, 1800, 'bandpass', 1.1, 0.05),
      timpani(98, 0.42, 0.2),
    ],
  },
  ultimate: {
    layers: [
      chord(110, [1, 1.5, 2, 2.5, 3], 0.62, 0.2),
      tone('sawtooth', 180, 920, 0.56, 0.22, 1900),
      noise(0.48, 0.12, 1400, 'bandpass', 0.9, 0.04),
      timpani(82, 0.55, 0.26),
    ],
  },
  special: { layers: [tone('triangle', 420, 900, 0.28, 0.16, 2300), chord(220, [1, 1.5, 2], 0.32, 0.1), noise(0.2, 0.07, 2000, 'bandpass', 1.1)] },
  roar: {
    layers: [
      chord(98, [1, 1.5, 2], 0.96, 0.14),
      tone('sawtooth', 84, 48, 0.98, 0.3, 480),
      noise(0.94, 0.32, 420, 'lowpass', 0.6, 0.05),
      timpani(64, 0.95, 0.22),
    ],
  },
  defeat: { layers: [tone('triangle', 420, 110, 0.52, 0.18, 1600), chord(164, [1, 0.75], 0.55, 0.1)] },
  victory: { layers: [chord(392, [1, 1.26, 1.5, 2], 0.95, 0.14, 'sine'), tone('sine', 520, 1040, 0.9, 0.16), timpani(98, 0.8, 0.16)] },
  ui: { layers: [tone('sine', 660, 880, 0.07, 0.1, 4200)] },
  belt: {
    layers: [
      tone('triangle', 520, 780, 0.2, 0.12, 2600),
      tone('sine', 1320, 1480, 0.14, 0.06, 5200, 'bandpass', 0.002),
      noise(0.05, 0.05, 3600, 'bandpass', 2.4),
    ],
  },
  stun: { layers: [tone('sine', 760, 380, 0.3, 0.12, 2400), noise(0.3, 0.06, 2200, 'bandpass', 1.2)] },
  deny: { layers: [tone('square', 160, 110, 0.1, 0.1, 900)] },
  parry: {
    layers: [
      tone('sine', 1480, 2100, 0.16, 0.14, 5200, 'bandpass', 0.002),
      noise(0.12, 0.16, 2800, 'bandpass', 2.2),
      timpani(110, 0.3, 0.2),
    ],
  },
  dodge: { layers: [noise(0.18, 0.14, 1600, 'bandpass', 0.9, 0.015), tone('sine', 240, 420, 0.14, 0.08, 1400)] },
  energy: {
    layers: [
      chord(146, [1, 1.5, 2, 2.5, 3, 4], 1.1, 0.2),
      tone('triangle', 220, 1320, 1.0, 0.2, 3400),
      timpani(73, 1.0, 0.28),
      noise(0.7, 0.08, 2400, 'bandpass', 1.2, 0.08),
    ],
  },
  glitch: {
    layers: [
      tone('square', 620, 210, 0.18, 0.13, 1800),
      tone('sawtooth', 310, 880, 0.2, 0.1, 1500),
      noise(0.16, 0.1, 1900, 'bandpass', 2.8),
    ],
  },
  quest: { layers: [chord(330, [1, 1.25, 1.5, 2], 0.55, 0.12, 'triangle'), tone('sine', 660, 990, 0.4, 0.12)] },
  snapshot: { layers: [noise(0.05, 0.14, 4200, 'highpass', 0.8, 0.002), tone('sine', 880, 1320, 0.08, 0.1, 4000)] },
  lightning: { layers: [noise(0.5, 0.3, 320, 'lowpass', 0.7, 0.004), tone('sawtooth', 58, 34, 0.65, 0.24, 320, 'lowpass', 0.01)] },
};

export function layersFor(name: string): FoleyLayer[] {
  return FOLEY_SPECS[name]?.layers ?? FOLEY_SPECS.ui.layers;
}

export function foleyIntensityGain(baseGain: number, intensity: number): number {
  return Math.max(0.0001, baseGain * Math.max(0.15, Math.min(1.4, intensity)));
}

export function cascadeDelay(layerIndex: number): number {
  return layerIndex * 0.004;
}

export function hasFoley(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(FOLEY_SPECS, name);
}
