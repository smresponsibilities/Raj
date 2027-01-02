export type QuestId = 'rings' | 'rescue' | 'bounty' | 'blitz' | 'kavach';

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
  kavach: {
    id: 'kavach',
    name: 'Kavach Temple Steps',
    description: 'Cross the seven temple stones before the seal closes.',
    duration: 42,
    objective: 'Jump onto the gold seals in order',
  },
  blitz: {
    id: 'blitz',
    name: 'Pillar Smash Blitz',
    description: 'Shatter all 8 Voronoi pillars in under 24 seconds as Mahi or Giant Makad Singh.',
    duration: 24,
    objective: 'Smash every pillar before time runs out',
  },
};

export const QUEST_ORDER: readonly QuestId[] = ['rings', 'rescue', 'bounty', 'blitz', 'kavach'];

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
  return value === 'rings' || value === 'rescue' || value === 'bounty' || value === 'blitz' || value === 'kavach';
}

export type RingRunStatus = 'active' | 'completed' | 'failed';

export interface RingRunState {
  status: RingRunStatus;
  duration: number;
  timeLeft: number;
  collected: number;
  total: number;
  medal: QuestMedal;
}

/** Starts a Rooftop Speed Ring run with the full quest timer. */
export function startRingRun(total: number = SPEED_RING_COUNT, duration: number = QUESTS.rings.duration): RingRunState {
  const safeTotal = Math.max(1, Math.floor(total));
  const safeDuration = Math.max(0.01, duration);
  return {
    status: 'active',
    duration: safeDuration,
    timeLeft: safeDuration,
    collected: 0,
    total: safeTotal,
    medal: 'none',
  };
}

/** Advances the ring-run clock; reaching 0 settles the run in the timeout fail state. */
export function tickRingRun(state: RingRunState, dt: number): RingRunState {
  if (state.status !== 'active' || !(dt > 0)) return state;
  const timeLeft = Math.max(0, state.timeLeft - dt);
  if (timeLeft <= 0) {
    return { ...state, timeLeft: 0, status: 'failed', medal: 'none' };
  }
  return { ...state, timeLeft };
}

/** Collects the next ring; collecting every ring completes the run with a time-based medal. */
export function collectRing(state: RingRunState): RingRunState {
  if (state.status !== 'active') return state;
  const collected = Math.min(state.total, state.collected + 1);
  if (collected >= state.total) {
    return {
      ...state,
      collected,
      status: 'completed',
      medal: questMedal(true, state.timeLeft, state.duration),
    };
  }
  return { ...state, collected };
}
