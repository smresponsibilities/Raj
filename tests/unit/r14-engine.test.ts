import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import {
  CHARACTER_LOD_BUDGETS,
  COMBAT_SCENE_BUDGET,
  estimateRosterTriangles,
  evaluateCombatBudget,
  lodLevelForDistance,
  lodTriangleBudget,
} from '../../src/engine/SceneBudget';
import { estimateSyllables, visemeEnvelope } from '../../src/engine/FaceRig';

const CHARACTERS = [
  'raj', 'mahi', 'bhasma', 'kaka', 'makad_singh', 'naga', 'mayur', 'avasta',
  'demon_scout', 'asudhama', 'kaalicharan', 'vizukama', 'zohak',
];

describe('R14-2-T3 mobile-safe LOD budgets and combat scene budget', () => {
  it('uses 18k / 8k / 3k tiered character budgets', () => {
    expect(CHARACTER_LOD_BUDGETS).toEqual({ lod0: 18000, lod1: 8000, lod2: 3000 });
    expect(lodTriangleBudget(0)).toBe(18000);
    expect(lodTriangleBudget(1)).toBe(8000);
    expect(lodTriangleBudget(2)).toBe(3000);
  });

  it('swaps LODs by camera distance thresholds', () => {
    expect(lodLevelForDistance(6)).toBe(0);
    expect(lodLevelForDistance(18)).toBe(0);
    expect(lodLevelForDistance(19)).toBe(1);
    expect(lodLevelForDistance(33)).toBe(2);
    expect(lodLevelForDistance(25, true, false)).toBe(1);
    expect(lodLevelForDistance(25, false, false)).toBe(0);
  });

  it('enforces <= 60 draw calls and <= 195k active triangles', () => {
    expect(COMBAT_SCENE_BUDGET).toEqual({ maxTriangles: 195000, maxDrawCalls: 60 });
    expect(evaluateCombatBudget(48, 142000).pass).toBe(true);
    const over = evaluateCombatBudget(74, 210500);
    expect(over.pass).toBe(false);
    expect(over.overDrawCalls).toBe(14);
    expect(over.overTriangles).toBe(15500);
  });

  it('keeps a combat roster (8 heroes + boss + 6 scouts) under the 195k scene budget', () => {
    const roster = [
      ...Array.from({ length: 8 }, () => ({ lod: 0 as const, triangles: 15500 })),
      { lod: 0 as const, triangles: 14000 },
      ...Array.from({ length: 6 }, () => ({ lod: 1 as const, triangles: 7800 })),
    ];
    const total = estimateRosterTriangles(roster);
    expect(total).toBeLessThanOrEqual(COMBAT_SCENE_BUDGET.maxTriangles);
  });
});

describe('R14-2-T2 eye look-at and callout viseme lip-sync', () => {
  it('builds a bounded syllable envelope for callouts', () => {
    expect(visemeEnvelope(0, 1, 5)).toBeGreaterThanOrEqual(0);
    let peak = 0;
    for (let t = 0; t <= 1; t += 0.02) peak = Math.max(peak, visemeEnvelope(t, 1, 5));
    expect(peak).toBeGreaterThan(0.6);
    expect(peak).toBeLessThanOrEqual(1);
    expect(visemeEnvelope(-0.1, 1, 5)).toBe(0);
    expect(visemeEnvelope(1.2, 1, 5)).toBe(0);
    expect(visemeEnvelope(0.5, 0, 5)).toBe(0);
  });

  it('estimates syllables from catchphrases and stays bounded', () => {
    const short = estimateSyllables('Mahi');
    const long = estimateSyllables('Yantra ki shakti se Mahi avatar mein badlo');
    expect(short).toBeGreaterThanOrEqual(2);
    expect(long).toBeGreaterThan(short);
    expect(long).toBeLessThanOrEqual(18);
    expect(estimateSyllables('')).toBe(2);
  });
});

describe('R14-2-T1 provenance ledger', () => {
  it('logs 13/13 characters with sourced origins in PROVENANCE.json and CREDITS.md', () => {
    const ledger = JSON.parse(fs.readFileSync('docs/references/PROVENANCE.json', 'utf8'));
    const credits = fs.readFileSync('CREDITS.md', 'utf8');
    const allowed = new Set(['raw-sculpt-trellis2', 'mpfb2-cc0', 'mcp-cc0-rerigged']);
    const byId = new Map(ledger.characters.map((row: { id: string }) => [row.id, row]));
    for (const id of CHARACTERS) {
      const row = byId.get(id) as { sourceType: string; evidence: string } | undefined;
      expect(row, id).toBeTruthy();
      expect(allowed.has(row!.sourceType), id).toBe(true);
      expect(row!.evidence.length, id).toBeGreaterThan(20);
      expect(credits.includes('`' + id + '`'), id).toBe(true);
      expect(ledger.r14ProvenanceGate.characters[id], id).toBeTruthy();
    }
    expect(ledger.r14ProvenanceGate.proceduralFallbacksAllowed).toBe(0);
  });
});
