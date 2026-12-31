export type DecalKind = 'crater' | 'scorch' | 'venom' | 'gold';

export const MAX_DECALS = 48;
export const DECAL_SLOTS_PER_KIND = 12;
export const DECAL_KINDS: readonly DecalKind[] = ['crater', 'scorch', 'venom', 'gold'];

export interface DecalSlotState {
  active: boolean;
  kind: DecalKind;
  x: number;
  y: number;
  z: number;
  size: number;
  yaw: number;
  age: number;
  life: number;
  fade: number;
}

export function defaultDecalLife(kind: DecalKind): number {
  switch (kind) {
    case 'crater':
      return 16;
    case 'scorch':
      return 11;
    case 'venom':
      return 9;
    case 'gold':
      return 8;
  }
}

export function defaultDecalSize(kind: DecalKind, scale = 1): number {
  switch (kind) {
    case 'crater':
      return 2.3 * scale;
    case 'scorch':
      return 1.7 * scale;
    case 'venom':
      return 2.0 * scale;
    case 'gold':
      return 1.9 * scale;
  }
}

export function decalOpacity(slot: Pick<DecalSlotState, 'age' | 'life'>): number {
  if (slot.life <= 0) return 0;
  const remaining = Math.max(0, slot.life - slot.age);
  const fadeTail = Math.min(1, remaining / (slot.life * 0.35));
  const appear = Math.min(1, slot.age / 0.12);
  return Math.max(0, Math.min(1, appear * fadeTail));
}

/**
 * Pure ring-buffer pool for persistent ground decals (max 48 total, 12 per
 * kind). Rendering lives in DecalPool; this holds all pooling rules so they can
 * be unit tested deterministically.
 */
export class DecalRingBuffer {
  readonly slots: DecalSlotState[] = [];
  private readonly cursors: Record<DecalKind, number> = { crater: 0, scorch: 0, venom: 0, gold: 0 };
  private totalSpawned = 0;

  constructor() {
    for (const kind of DECAL_KINDS) {
      for (let i = 0; i < DECAL_SLOTS_PER_KIND; i++) {
        this.slots.push({
          active: false,
          kind,
          x: 0,
          y: 0,
          z: 0,
          size: 1,
          yaw: 0,
          age: 0,
          life: 0,
          fade: 0,
        });
      }
    }
  }

  get capacity(): number {
    return this.slots.length;
  }

  get spawnedCount(): number {
    return this.totalSpawned;
  }

  private baseIndex(kind: DecalKind): number {
    return DECAL_KINDS.indexOf(kind) * DECAL_SLOTS_PER_KIND;
  }

  spawn(kind: DecalKind, x: number, z: number, size?: number, yaw = 0, life?: number, y = 0.045): DecalSlotState {
    const base = this.baseIndex(kind);
    const cursor = this.cursors[kind];
    let target: DecalSlotState | null = null;
    // Prefer an empty slot, otherwise overwrite the oldest in the kind's ring.
    for (let i = 0; i < DECAL_SLOTS_PER_KIND; i++) {
      const candidate = this.slots[base + ((cursor + i) % DECAL_SLOTS_PER_KIND)];
      if (!candidate.active) {
        target = candidate;
        this.cursors[kind] = (cursor + i + 1) % DECAL_SLOTS_PER_KIND;
        break;
      }
    }
    if (!target) {
      target = this.slots[base + cursor];
      this.cursors[kind] = (cursor + 1) % DECAL_SLOTS_PER_KIND;
    }
    target.active = true;
    target.kind = kind;
    target.x = x;
    target.z = z;
    target.y = y;
    target.size = size ?? defaultDecalSize(kind);
    target.yaw = yaw;
    target.age = 0;
    target.life = life ?? defaultDecalLife(kind);
    target.fade = 0;
    this.totalSpawned += 1;
    return target;
  }

  /** Advances all active decals and returns how many expired this tick. */
  update(dt: number): number {
    let expired = 0;
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.age += Math.max(0, dt);
      slot.fade = decalOpacity(slot);
      if (slot.age >= slot.life) {
        slot.active = false;
        slot.fade = 0;
        expired += 1;
      }
    }
    return expired;
  }

  activeCount(kind?: DecalKind): number {
    let count = 0;
    for (const slot of this.slots) {
      if (!slot.active) continue;
      if (kind && slot.kind !== kind) continue;
      count += 1;
    }
    return count;
  }

  clear(): void {
    for (const slot of this.slots) {
      slot.active = false;
      slot.age = 0;
      slot.fade = 0;
    }
    this.cursors.crater = 0;
    this.cursors.scorch = 0;
    this.cursors.venom = 0;
    this.cursors.gold = 0;
  }
}
