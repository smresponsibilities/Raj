import { ASSETS, BOSS_IDS, HERO_IDS, type ElementId, type HeroId, type BossId } from '../assets/manifest';
import { BOSS_CONFIGS } from '../bosses/BossData';
import { Rng } from '../engine/MathUtil';

export type ArenaFighterKind = 'hero' | 'boss' | 'squad';
export type ArenaFighterState = 'idle' | 'approach' | 'windup' | 'attack' | 'recover' | 'stagger' | 'dead';

export interface ArenaTeamSetup {
  kind: 'hero' | 'boss' | 'squad';
  id: string;
  ascended: boolean;
}

export interface ArenaFighterInput {
  key: string;
  id: string;
  name: string;
  team: 0 | 1;
  kind: ArenaFighterKind;
  isBoss: boolean;
  ascended: boolean;
  maxHp: number;
  damage: number;
  moveSpeed: number;
  attackRange: number;
  attackCooldown: number;
  windup: number;
  element: ElementId;
  color: number;
  radius: number;
  flyer: boolean;
}

export interface SimFighter {
  key: string;
  id: string;
  name: string;
  team: 0 | 1;
  kind: ArenaFighterKind;
  isBoss: boolean;
  ascended: boolean;
  hp: number;
  maxHp: number;
  damage: number;
  moveSpeed: number;
  attackRange: number;
  attackCooldown: number;
  windup: number;
  element: ElementId;
  color: number;
  radius: number;
  flyer: boolean;
  x: number;
  z: number;
  y: number;
  yaw: number;
  state: ArenaFighterState;
  actionTimer: number;
  cooldown: number;
  combo: number;
  staggerTimer: number;
  attackCounter: number;
}

export interface BattleEvent {
  type: 'attack' | 'hit' | 'special' | 'ultimate' | 'death' | 'stagger' | 'battle-start' | 'battle-end';
  fighterKey: string;
  targetKey?: string;
  amount?: number;
  element?: ElementId;
  color?: number;
  x?: number;
  z?: number;
  winner?: 0 | 1;
}

export interface BattleSimState {
  active: boolean;
  finished: boolean;
  winner: 0 | 1 | null;
  elapsed: number;
  fighters: {
    key: string;
    id: string;
    name: string;
    team: 0 | 1;
    kind: ArenaFighterKind;
    ascended: boolean;
    hp: number;
    maxHp: number;
    state: ArenaFighterState;
    x: number;
    z: number;
  }[];
}

export const ARENA_RADIUS = 9;
export const SQUAD_SIZE = 3;
export const BATTLE_ASSIST_NONE = 'none';

function elementFor(id: string): ElementId {
  if ((HERO_IDS as readonly string[]).includes(id)) return ASSETS[id as HeroId].element;
  if ((BOSS_IDS as readonly string[]).includes(id)) return ASSETS[id as BossId].element;
  return ASSETS.demon_scout.element;
}

function colorFor(id: string, ascended: boolean, team: 0 | 1): number {
  if ((HERO_IDS as readonly string[]).includes(id)) return ascended ? 0xffe27a : team === 0 ? 0x6fd8ff : 0xff8a5c;
  if ((BOSS_IDS as readonly string[]).includes(id)) return BOSS_CONFIGS[id as BossId].color;
  return 0xff5a6e;
}

/** Builds deterministic fighter inputs for a Team A vs Team B lineup. */
export function buildArenaLineup(teamA: ArenaTeamSetup, teamB: ArenaTeamSetup, difficulty = 1): ArenaFighterInput[] {
  const out: ArenaFighterInput[] = [];
  const addTeam = (setup: ArenaTeamSetup, team: 0 | 1): void => {
    if (setup.kind === 'squad') {
      for (let i = 0; i < SQUAD_SIZE; i++) {
        out.push({
          key: `t${team}-scout-${i}`,
          id: 'demon_scout',
          name: `Demon Scout ${i + 1}`,
          team,
          kind: 'squad',
          isBoss: false,
          ascended: false,
          maxHp: Math.round(120 * difficulty),
          damage: 11,
          moveSpeed: 4.6,
          attackRange: 2.2,
          attackCooldown: 1.05,
          windup: 0.28,
          element: ASSETS.demon_scout.element,
          color: 0xff5a6e,
          radius: 0.45,
          flyer: false,
        });
      }
      return;
    }
    const isHero = setup.kind === 'hero' && (HERO_IDS as readonly string[]).includes(setup.id);
    const isBoss = setup.kind === 'boss' && (BOSS_IDS as readonly string[]).includes(setup.id);
    const id = isHero ? (setup.id as HeroId) : isBoss ? (setup.id as BossId) : 'raj';
    const entry = ASSETS[id];
    const bossCfg = isBoss ? BOSS_CONFIGS[id as BossId] : null;
    const ascMult = setup.ascended ? 1.3 : 1;
    out.push({
      key: `t${team}-${id}`,
      id,
      name: setup.ascended ? `Mahashakti ${entry.name}` : entry.name,
      team,
      kind: isBoss ? 'boss' : 'hero',
      isBoss,
      ascended: setup.ascended && !isBoss,
      maxHp: Math.round((bossCfg ? bossCfg.maxHp * 0.65 : 340) * difficulty * ascMult),
      damage: Math.round((bossCfg ? 22 : 20) * ascMult),
      moveSpeed: bossCfg ? bossCfg.runSpeed * 1.15 : 4.8,
      attackRange: isBoss ? 3.0 : 2.4,
      attackCooldown: bossCfg ? 1.15 : 0.95,
      windup: 0.3,
      element: bossCfg ? bossCfg.element : elementFor(id),
      color: isBoss ? bossCfg!.color : colorFor(id, setup.ascended, team),
      radius: isBoss ? entry.capsule.radius * 1.15 : entry.capsule.radius,
      flyer: id === 'kaka' || id === 'mayur',
    });
  };
  addTeam(teamA, 0);
  addTeam(teamB, 1);
  return out;
}

/**
 * Deterministic AI-vs-AI battle simulation. Owns all fighter state transitions
 * so gameplay visuals (BattleArena) and unit tests share one rules engine.
 */
export class BattleSim {
  readonly fighters: SimFighter[] = [];
  readonly teamNames: [string, string] = ['Team A', 'Team B'];
  elapsed = 0;
  winner: 0 | 1 | null = null;
  finished = false;
  private readonly rng: Rng;
  private started = false;

  constructor(inputs: ArenaFighterInput[], seed = 0xba771e) {
    this.rng = new Rng(seed);
    for (let i = 0; i < inputs.length; i++) {
      const f = inputs[i];
      const teamCount = inputs.filter((x) => x.team === f.team).length;
      const indexInTeam = inputs.filter((x, idx) => x.team === f.team && idx < i).length;
      const spread = (indexInTeam - (teamCount - 1) / 2) * (f.kind === 'squad' ? 1.8 : 0);
      const x = f.team === 0 ? -3.2 + spread * 0.5 : 3.2 + spread * 0.5;
      const z = f.kind === 'squad' ? spread : 0;
      this.fighters.push({
        ...f,
        hp: f.maxHp,
        x,
        z,
        y: 0,
        yaw: f.team === 0 ? Math.PI / 2 : -Math.PI / 2,
        state: 'idle',
        actionTimer: 0,
        cooldown: 0.4 + i * 0.08,
        combo: 0,
        staggerTimer: 0,
        attackCounter: 0,
      });
    }
    if (inputs[0]) this.teamNames[0] = inputs.find((f) => f.team === 0)?.name ?? 'Team A';
    if (inputs.some((f) => f.team === 1)) this.teamNames[1] = inputs.find((f) => f.team === 1)?.name ?? 'Team B';
  }

  private aliveOn(team: 0 | 1): SimFighter[] {
    return this.fighters.filter((f) => f.team === team && f.hp > 0);
  }

  private nearestEnemy(fighter: SimFighter): SimFighter | null {
    let best: SimFighter | null = null;
    let bestDist = Infinity;
    for (const other of this.fighters) {
      if (other.team === fighter.team || other.hp <= 0) continue;
      const d = Math.hypot(other.x - fighter.x, other.z - fighter.z);
      if (d < bestDist) {
        bestDist = d;
        best = other;
      }
    }
    return best;
  }

  step(dt: number): BattleEvent[] {
    const events: BattleEvent[] = [];
    if (!this.started) {
      this.started = true;
      events.push({ type: 'battle-start', fighterKey: 'arena' });
    }
    if (this.finished) return events;
    const safeDt = Math.max(0, Math.min(0.05, dt));
    this.elapsed += safeDt;

    const aliveA = this.aliveOn(0);
    const aliveB = this.aliveOn(1);
    if (aliveA.length === 0 || aliveB.length === 0) {
      this.finished = true;
      this.winner = aliveA.length > 0 ? 0 : aliveB.length > 0 ? 1 : null;
      const key = this.winner === 0 ? (aliveA[0]?.key ?? 'team0') : this.winner === 1 ? (aliveB[0]?.key ?? 'team1') : 'arena';
      events.push({ type: 'battle-end', fighterKey: key, winner: this.winner ?? undefined });
      return events;
    }

    for (const fighter of this.fighters) {
      if (fighter.hp <= 0) continue;
      if (fighter.cooldown > 0) fighter.cooldown = Math.max(0, fighter.cooldown - safeDt);
      if (fighter.staggerTimer > 0) {
        fighter.staggerTimer = Math.max(0, fighter.staggerTimer - safeDt);
        if (fighter.state !== 'stagger') fighter.state = 'stagger';
        if (fighter.staggerTimer <= 0) fighter.state = 'idle';
        continue;
      }
      const target = this.nearestEnemy(fighter);
      if (!target) continue;
      const dx = target.x - fighter.x;
      const dz = target.z - fighter.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const dirX = dx / dist;
      const dirZ = dz / dist;
      fighter.yaw = Math.atan2(dirX, dirZ);

      switch (fighter.state) {
        case 'idle':
        case 'approach': {
          const desired = fighter.attackRange * 0.82;
          if (dist > desired) {
            fighter.state = 'approach';
            const speed = fighter.moveSpeed * (fighter.hp / fighter.maxHp < 0.3 ? 1.15 : 1);
            fighter.x += dirX * speed * safeDt;
            fighter.z += dirZ * speed * safeDt;
            if (fighter.flyer) fighter.y = Math.min(2.2, fighter.y + safeDt * 1.8);
          } else {
            fighter.state = 'idle';
            if (fighter.cooldown <= 0) {
              fighter.state = 'windup';
              fighter.actionTimer = fighter.windup;
              fighter.attackCounter += 1;
              const isUlt = fighter.attackCounter % 5 === 0;
              const isSpecial = !isUlt && fighter.attackCounter % 3 === 0;
              events.push({
                type: isUlt ? 'ultimate' : isSpecial ? 'special' : 'attack',
                fighterKey: fighter.key,
                targetKey: target.key,
                color: fighter.color,
                x: fighter.x,
                z: fighter.z,
              });
            }
          }
          break;
        }
        case 'windup': {
          fighter.actionTimer -= safeDt;
          if (fighter.actionTimer <= 0) {
            const reach = fighter.attackRange + target.radius + 0.6;
            fighter.state = 'attack';
            fighter.actionTimer = 0.16;
            if (dist <= reach + 1.2) {
              const isUlt = fighter.attackCounter % 5 === 0;
              const isSpecial = !isUlt && fighter.attackCounter % 3 === 0;
              const scale = isUlt ? 1.85 : isSpecial ? 1.3 : 1;
              const jitter = 0.9 + this.rng.next() * 0.2;
              const crit = this.rng.next() >= 0.86 ? 1.5 : 1;
              const amount = Math.max(1, Math.round(fighter.damage * scale * jitter * crit));
              target.hp = Math.max(0, target.hp - amount);
              target.combo += 1;
              target.staggerTimer = isUlt ? 0.55 : 0.2;
              target.state = 'stagger';
              events.push({
                type: 'hit',
                fighterKey: fighter.key,
                targetKey: target.key,
                amount,
                element: fighter.element,
                color: fighter.color,
                x: target.x,
                z: target.z,
              });
              if (target.hp <= 0) {
                target.state = 'dead';
                events.push({ type: 'death', fighterKey: target.key, x: target.x, z: target.z });
              }
            }
            fighter.cooldown = fighter.attackCooldown * (0.85 + this.rng.next() * 0.3);
          }
          break;
        }
        case 'attack': {
          fighter.actionTimer -= safeDt;
          if (fighter.actionTimer <= 0) {
            fighter.state = 'recover';
            fighter.actionTimer = 0.22;
          }
          break;
        }
        case 'recover': {
          fighter.actionTimer -= safeDt;
          if (fighter.actionTimer <= 0) fighter.state = 'idle';
          break;
        }
        case 'stagger': {
          fighter.state = 'idle';
          break;
        }
        case 'dead':
          break;
      }

      // Keep fighters inside the arena and softly separate same-team squads.
      const radial = Math.hypot(fighter.x, fighter.z);
      if (radial > ARENA_RADIUS) {
        const k = ARENA_RADIUS / radial;
        fighter.x *= k;
        fighter.z *= k;
      }
      for (const other of this.fighters) {
        if (other === fighter || other.team !== fighter.team || other.hp <= 0) continue;
        const ox = fighter.x - other.x;
        const oz = fighter.z - other.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.01 && od < 1.2) {
          const push = ((1.2 - od) / od) * 0.5;
          fighter.x += ox * push;
          fighter.z += oz * push;
        }
      }
    }

    const nextA = this.aliveOn(0);
    const nextB = this.aliveOn(1);
    if (nextA.length === 0 || nextB.length === 0) {
      this.finished = true;
      this.winner = nextA.length > 0 ? 0 : nextB.length > 0 ? 1 : null;
      events.push({ type: 'battle-end', fighterKey: 'arena', winner: this.winner ?? undefined });
    }
    return events;
  }

  getState(): BattleSimState {
    return {
      active: !this.finished,
      finished: this.finished,
      winner: this.winner,
      elapsed: Number(this.elapsed.toFixed(2)),
      fighters: this.fighters.map((f) => ({
        key: f.key,
        id: f.id,
        name: f.name,
        team: f.team,
        kind: f.kind,
        ascended: f.ascended,
        hp: Math.round(f.hp),
        maxHp: f.maxHp,
        state: f.state,
        x: Number(f.x.toFixed(2)),
        z: Number(f.z.toFixed(2)),
      })),
    };
  }
}
