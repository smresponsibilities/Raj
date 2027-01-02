/**
 * R14-2-T3: strict mobile-safe LOD budgets and combat scene budget.
 *
 * Every character ships LOD0 <= 18k tris (hero/cinematic), LOD1 <= 8k tris
 * (combat distance) and LOD2 <= 3k tris (distant) — enforced by
 * scripts/validate-lods.mjs Gate C-LOD. Combat scenes stay inside <= 195k
 * active triangles and <= 60 per-frame draw calls so mobile Safari stays
 * locked at high FPS.
 */

export const CHARACTER_LOD_BUDGETS = {
  lod0: 18000,
  lod1: 8000,
  lod2: 3000,
} as const;

export const COMBAT_SCENE_BUDGET = {
  maxTriangles: 195000,
  maxDrawCalls: 60,
} as const;

export const CHARACTER_LOD_DISTANCES = {
  /** Beyond this camera distance a character swaps to LOD1 (<= 8k tris). */
  lod1: 18,
  /** Beyond this camera distance a character swaps to LOD2 (<= 3k tris). */
  lod2: 32,
} as const;

export type CharacterLodLevel = 0 | 1 | 2;

export function lodLevelForDistance(
  distance: number,
  hasLod1 = true,
  hasLod2 = true,
): CharacterLodLevel {
  if (!Number.isFinite(distance) || distance <= 0) return 0;
  if (hasLod2 && distance > CHARACTER_LOD_DISTANCES.lod2) return 2;
  if (hasLod1 && distance > CHARACTER_LOD_DISTANCES.lod1) return 1;
  return 0;
}

export function lodTriangleBudget(level: CharacterLodLevel): number {
  if (level === 2) return CHARACTER_LOD_BUDGETS.lod2;
  if (level === 1) return CHARACTER_LOD_BUDGETS.lod1;
  return CHARACTER_LOD_BUDGETS.lod0;
}

export interface SceneBudgetReport {
  pass: boolean;
  calls: number;
  triangles: number;
  overDrawCalls: number;
  overTriangles: number;
}

/** Evaluates a live frame against the <= 60 draw call / <= 195k triangle gate. */
export function evaluateCombatBudget(calls: number, triangles: number): SceneBudgetReport {
  const safeCalls = Number.isFinite(calls) ? Math.max(0, calls) : 0;
  const safeTriangles = Number.isFinite(triangles) ? Math.max(0, triangles) : 0;
  const overDrawCalls = Math.max(0, safeCalls - COMBAT_SCENE_BUDGET.maxDrawCalls);
  const overTriangles = Math.max(0, safeTriangles - COMBAT_SCENE_BUDGET.maxTriangles);
  return {
    pass: overDrawCalls === 0 && overTriangles === 0,
    calls: safeCalls,
    triangles: safeTriangles,
    overDrawCalls,
    overTriangles,
  };
}

/** Estimated active triangles for a mixed LOD roster (used by unit tests). */
export function estimateRosterTriangles(entries: { lod: CharacterLodLevel; triangles: number }[]): number {
  let total = 0;
  for (const entry of entries) {
    if (!Number.isFinite(entry.triangles) || entry.triangles <= 0) continue;
    const cap = lodTriangleBudget(entry.lod);
    total += Math.min(entry.triangles, cap);
  }
  return total;
}
