export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export const FIXED_STEP = 1 / 60;
export const MAX_FRAME_DELTA = 0.1;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function dampVec(current: Vec3Like, target: Vec3Like, lambda: number, dt: number): void {
  const k = 1 - Math.exp(-lambda * dt);
  current.x += (target.x - current.x) * k;
  current.y += (target.y - current.y) * k;
  current.z += (target.z - current.z) * k;
}

export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const delta = wrapAngle(target - current);
  return current + delta * (1 - Math.exp(-lambda * dt));
}

export function moveToward(current: number, target: number, maxDelta: number): number {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
}

export function easeOutCubic(t: number): number {
  const p = 1 - clamp(t, 0, 1);
  return 1 - p * p * p;
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) * (1 - x);
}

/** Deterministic 32-bit PRNG (mulberry32) used for every gameplay roll. */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  int(min: number, maxExclusive: number): number {
    return Math.floor(this.range(min, maxExclusive));
  }

  sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }
}

export function computeCapsuleHalfHeight(height: number, radius: number): number {
  return Math.max(0.05, Number((height / 2 - radius).toFixed(2)));
}

export function computeDashVelocity(
  inputX: number,
  inputZ: number,
  facingX: number,
  facingZ: number,
  speed: number,
  out: Vec3Like,
): void {
  const len = Math.hypot(inputX, inputZ);
  if (len > 0.05) {
    out.x = (inputX / len) * speed;
    out.z = (inputZ / len) * speed;
  } else {
    out.x = facingX * speed;
    out.z = facingZ * speed;
  }
}

/** Maps a world XZ point to minimap pixel coordinates (north = -Z at top). */
export function worldToRadar(
  x: number,
  z: number,
  worldRadius: number,
  mapSize: number,
  out: { x: number; y: number },
): void {
  const half = mapSize / 2;
  const scale = half / worldRadius;
  out.x = half + x * scale;
  out.y = half + z * scale;
}

export function formatNumber(value: number, digits = 0): string {
  return value.toFixed(digits);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function fmtTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${r.toString().padStart(2, '0')}`;
}
