import { BOSS_IDS, type BossId, type ElementId } from '../assets/manifest';
import type { ProjectileKind } from '../combat/CombatTypes';

export type BossPatternType = 'aoe' | 'ring' | 'dash' | 'volley' | 'summon';

export interface BossPattern {
  type: BossPatternType;
  delay: number;
  damage: number;
  radius: number;
  count: number;
  knockback: number;
  clip: string;
  cooldown: number;
}

export interface BossConfig {
  id: BossId;
  title: string;
  subtitle: string;
  maxHp: number;
  element: ElementId;
  color: number;
  projectile: ProjectileKind;
  runSpeed: number;
  meleeRange: number;
  phases: BossPattern[][];
}

const P = (partial: Partial<BossPattern> & { type: BossPatternType }): BossPattern => ({
  delay: 1.0,
  damage: 14,
  radius: 3.6,
  count: 4,
  knockback: 6,
  clip: 'Attack1',
  cooldown: 1.9,
  ...partial,
});

export const BOSS_CONFIGS: Record<BossId, BossConfig> = {
  asudhama: {
    id: 'asudhama',
    title: 'The Crimson Ravager',
    subtitle: 'First Seal of the Mystic City',
    maxHp: 520,
    element: 'red',
    color: 0xff3f5c,
    projectile: 'shadow',
    runSpeed: 3.1,
    meleeRange: 8.5,
    phases: [
      [
        P({ type: 'aoe', delay: 1.05, damage: 15, radius: 3.8, clip: 'Attack1', cooldown: 1.7 }),
        P({ type: 'dash', delay: 0.85, damage: 16, radius: 2.9, clip: 'Attack2', cooldown: 1.8 }),
      ],
      [
        P({ type: 'aoe', delay: 0.95, damage: 17, radius: 4.0, clip: 'Attack1', cooldown: 1.4 }),
        P({ type: 'ring', delay: 1.0, damage: 14, radius: 2.4, count: 5, clip: 'Special', cooldown: 1.7 }),
        P({ type: 'dash', delay: 0.8, damage: 18, radius: 3.0, clip: 'Attack2', cooldown: 1.6 }),
      ],
      [
        P({ type: 'summon', delay: 0.9, damage: 0, count: 2, clip: 'Special', cooldown: 2.6 }),
        P({ type: 'aoe', delay: 0.85, damage: 19, radius: 4.3, clip: 'Attack1', cooldown: 1.2 }),
        P({ type: 'ring', delay: 0.95, damage: 16, radius: 2.5, count: 6, clip: 'Ultimate', cooldown: 1.5 }),
      ],
    ],
  },
  kaalicharan: {
    id: 'kaalicharan',
    title: 'The Lich of Kali Yuga',
    subtitle: 'Keeper of the Deathless Crown',
    maxHp: 660,
    element: 'shadow',
    color: 0x9b6bff,
    projectile: 'shadow',
    runSpeed: 2.9,
    meleeRange: 9.0,
    phases: [
      [
        P({ type: 'volley', delay: 0.95, damage: 11, count: 4, clip: 'Attack1', cooldown: 1.7 }),
        P({ type: 'ring', delay: 1.05, damage: 13, radius: 2.3, count: 5, clip: 'Special', cooldown: 1.8 }),
      ],
      [
        P({ type: 'volley', delay: 0.85, damage: 12, count: 6, clip: 'Attack2', cooldown: 1.4 }),
        P({ type: 'aoe', delay: 1.0, damage: 18, radius: 4.1, clip: 'Attack1', cooldown: 1.6 }),
        P({ type: 'ring', delay: 1.0, damage: 14, radius: 2.5, count: 7, clip: 'Ultimate', cooldown: 1.7 }),
      ],
      [
        P({ type: 'summon', delay: 0.85, damage: 0, count: 2, clip: 'Special', cooldown: 2.8 }),
        P({ type: 'volley', delay: 0.8, damage: 14, count: 7, clip: 'Ultimate', cooldown: 1.3 }),
        P({ type: 'ring', delay: 0.95, damage: 16, radius: 2.5, count: 8, clip: 'Special', cooldown: 1.4 }),
      ],
    ],
  },
  vizukama: {
    id: 'vizukama',
    title: 'The Twin-Arm Serpent',
    subtitle: 'Drowned Terror of the Deep Pool',
    maxHp: 800,
    element: 'water',
    color: 0x35b7ff,
    projectile: 'water',
    runSpeed: 3.3,
    meleeRange: 9.0,
    phases: [
      [
        P({ type: 'volley', delay: 0.9, damage: 13, count: 5, clip: 'Attack1', cooldown: 1.6 }),
        P({ type: 'dash', delay: 0.8, damage: 18, radius: 3.1, clip: 'Attack2', cooldown: 1.7 }),
      ],
      [
        P({ type: 'ring', delay: 0.95, damage: 15, radius: 2.5, count: 6, clip: 'Special', cooldown: 1.5 }),
        P({ type: 'aoe', delay: 0.9, damage: 19, radius: 4.2, clip: 'Attack1', cooldown: 1.3 }),
        P({ type: 'volley', delay: 0.8, damage: 14, count: 7, clip: 'Ultimate', cooldown: 1.4 }),
      ],
      [
        P({ type: 'summon', delay: 0.8, damage: 0, count: 2, clip: 'Special', cooldown: 2.7 }),
        P({ type: 'dash', delay: 0.7, damage: 21, radius: 3.2, clip: 'Attack2', cooldown: 1.1 }),
        P({ type: 'ring', delay: 0.9, damage: 17, radius: 2.6, count: 8, clip: 'Ultimate', cooldown: 1.2 }),
      ],
    ],
  },
  zohak: {
    id: 'zohak',
    title: 'The Serpent King',
    subtitle: 'Devourer of the Golden Age',
    maxHp: 960,
    element: 'fire',
    color: 0xff7a2a,
    projectile: 'fireball',
    runSpeed: 3.5,
    meleeRange: 9.5,
    phases: [
      [
        P({ type: 'aoe', delay: 0.9, damage: 18, radius: 4.2, clip: 'Attack1', cooldown: 1.3 }),
        P({ type: 'volley', delay: 0.85, damage: 13, count: 5, clip: 'Attack2', cooldown: 1.4 }),
      ],
      [
        P({ type: 'ring', delay: 0.9, damage: 16, radius: 2.5, count: 7, clip: 'Special', cooldown: 1.25 }),
        P({ type: 'dash', delay: 0.75, damage: 22, radius: 3.2, clip: 'Attack2', cooldown: 1.2 }),
        P({ type: 'volley', delay: 0.75, damage: 15, count: 8, clip: 'Ultimate', cooldown: 1.2 }),
      ],
      [
        P({ type: 'summon', delay: 0.75, damage: 0, count: 2, clip: 'Special', cooldown: 2.4 }),
        P({ type: 'aoe', delay: 0.8, damage: 23, radius: 4.6, clip: 'Ultimate', cooldown: 1.0 }),
        P({ type: 'ring', delay: 0.85, damage: 19, radius: 2.6, count: 9, clip: 'Ultimate', cooldown: 1.05 }),
        P({ type: 'dash', delay: 0.7, damage: 24, radius: 3.3, clip: 'Attack2', cooldown: 0.9 }),
      ],
    ],
  },
};

export const BOSS_ORDER: readonly BossId[] = BOSS_IDS;
