export type QuestId = 'rings' | 'rescue' | 'bounty' | 'blitz';

export type QuestMedal = 'gold' | 'silver' | 'bronze' | 'none';

export interface QuestDef {
  id: QuestId;
  name: string;
  description: string;
  duration: number;
  objective: string;
}

export const QUESTS: Record<QuestId, QuestDef> = {
  rings: {
    id: 'rings',
    name: 'Rooftop Speed Rings',
    description: 'Thread all 6 sky rings above the Golden Temple Plaza before the timer expires.',
    duration: 28,
    objective: 'Fly or double-jump through every glowing ring',
  },
  rescue: {
    id: 'rescue',
    name: 'Villager Rescue',
    description: 'Drive off the Demon Scout ambush and free the trapped villagers.',
    duration: 45,
    objective: 'Defeat the scouts and reach every trapped villager',
  },
  bounty: {
    id: 'bounty',
    name: 'Mini-Boss Bounty',
    description: 'Hunt the empowered Demon Captain roaming Mystic City. Break his guard with Heavy or Parry.',
    duration: 90,
    objective: 'Break the Captain guard and defeat him',
  },
  blitz: {
    id: 'blitz',
    name: 'Pillar Smash Blitz',
    description: 'Shatter all 8 Voronoi pillars in under 24 seconds as Mahi or Giant Makad Singh.',
    duration: 24,
    objective: 'Smash every pillar before time runs out',
  },
};

export const QUEST_ORDER: readonly QuestId[] = ['rings', 'rescue', 'bounty', 'blitz'];

export const SPEED_RING_COUNT = 6;
export const VILLAGER_COUNT = 3;
export const CAPTAIN_GUARD_BREAK_DAMAGE = 30;

export function medalFromTimeFraction(fraction: number): QuestMedal {
  if (fraction >= 0.5) return 'gold';
  if (fraction >= 0.25) return 'silver';
  if (fraction >= 0) return 'bronze';
  return 'none';
}

export function questMedal(completed: boolean, timeLeft: number, duration: number): QuestMedal {
  if (!completed) return 'none';
  return medalFromTimeFraction(duration > 0 ? timeLeft / duration : 0);
}

export function ringsRemaining(total: number, collected: number): number {
  return Math.max(0, total - collected);
}

export function rescueProgress(freed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(1, freed / total));
}

export function blitzScore(broken: number, total: number, timeLeft: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.round((broken / total) * 1000 + Math.max(0, timeLeft) * 25));
}

export function captainGuardBroken(guard: number, damage: number, heavy: boolean, parried: boolean): boolean {
  if (parried) return true;
  if (guard <= 0) return true;
  return heavy && damage >= CAPTAIN_GUARD_BREAK_DAMAGE;
}

export function questTimerFraction(remaining: number, duration: number): number {
  if (duration <= 0) return 0;
  return Math.max(0, Math.min(1, remaining / duration));
}

export function isQuestId(value: string): value is QuestId {
  return value === 'rings' || value === 'rescue' || value === 'bounty' || value === 'blitz';
}
