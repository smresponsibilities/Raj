export type WeatherMode = 'clear' | 'monsoon' | 'eclipse';

export const WEATHER_ORDER: readonly WeatherMode[] = ['clear', 'monsoon', 'eclipse'];

export interface WeatherModifiers {
  wetness: number;
  rainCount: number;
  lightningInterval: number;
  fogDensityMul: number;
  fogColor: number;
  exposureMul: number;
  bloomBoost: number;
  sunColorMul: number;
  stormDarken: number;
}

const MODIFIERS: Record<WeatherMode, WeatherModifiers> = {
  clear: {
    wetness: 0,
    rainCount: 0,
    lightningInterval: 0,
    fogDensityMul: 1,
    fogColor: 0,
    exposureMul: 1,
    bloomBoost: 1,
    sunColorMul: 1,
    stormDarken: 0,
  },
  monsoon: {
    wetness: 0.85,
    rainCount: 240,
    lightningInterval: 6.5,
    fogDensityMul: 1.55,
    fogColor: 0x4c5e74,
    exposureMul: 0.86,
    bloomBoost: 1.12,
    sunColorMul: 0.8,
    stormDarken: 0.25,
  },
  eclipse: {
    wetness: 0.2,
    rainCount: 0,
    lightningInterval: 2.6,
    fogDensityMul: 1.85,
    fogColor: 0x2a0508,
    exposureMul: 0.82,
    bloomBoost: 1.65,
    sunColorMul: 0.55,
    stormDarken: 0.42,
  },
};

export function weatherModifiers(mode: WeatherMode): WeatherModifiers {
  return MODIFIERS[mode];
}

export function nextWeather(mode: WeatherMode): WeatherMode {
  const idx = WEATHER_ORDER.indexOf(mode);
  return WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
}

export function isWeatherMode(value: string): value is WeatherMode {
  return value === 'clear' || value === 'monsoon' || value === 'eclipse';
}

/** Wet surface response: rain glazes stone and boosts specular highlights. */
export function wetSurfaceResponse(baseRoughness: number, baseMetalness: number, wetness: number): {
  roughness: number;
  metalness: number;
} {
  const w = Math.max(0, Math.min(1, wetness));
  return {
    roughness: Math.max(0.08, baseRoughness * (1 - 0.58 * w)),
    metalness: Math.min(0.95, baseMetalness + 0.24 * w),
  };
}

export function shouldAutoTriggerEclipse(bossId: string | null, phase: number): boolean {
  return bossId === 'zohak' && phase >= 3;
}

export function lightningFlashCurve(elapsed: number, duration = 0.28): number {
  if (elapsed < 0 || elapsed > duration) return 0;
  const t = elapsed / duration;
  return Math.sin(t * Math.PI) * (1 - t * 0.55);
}
