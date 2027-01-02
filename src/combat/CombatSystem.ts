import * as THREE from 'three/webgpu';
import { ASSETS, type ElementId, type HeroId } from '../assets/manifest';
import { calculateDamage, enemyElementForWeakness } from './CombatRules';
import { getMoveCooldown, getMoveEnergyCost, getMoveset } from './Movesets';
import { getAscendedMoveset } from './Mahashakti';
import { LAUNCH_VELOCITY, PARRY_SHOCKWAVE_RADIUS, juggleScale } from './ActionRules';
import { mayurMindControlDuration } from './CanonAvatars';
import type { DamageResult, MoveSlot, MoveSpec, ProjectileKind, TraversalSpec } from './CombatTypes';
import type { PlayerController } from '../player/PlayerController';
import type { VfxManager } from '../vfx/VfxManager';
import type { DecalKind } from '../vfx/decalRules';
import type { CityWorldHandle } from '../world/MysticCityBuilder';
import { Rng, clamp } from '../engine/MathUtil';

export interface Damageable {
  readonly targetId: number;
  readonly targetKind: 'enemy' | 'boss' | 'dummy';
  readonly alive: boolean;
  readonly position: THREE.Vector3;
  readonly radius: number;
  readonly height: number;
  readonly weakness: ElementId;
  readonly airborne?: boolean;
  takeDamage(
    amount: number,
    element: ElementId,
    opts: {
      knockbackX: number;
      knockbackZ: number;
      stun: number;
      crit: boolean;
      heavy: boolean;
      launchY?: number;
      burnDps?: number;
      burnDuration?: number;
    },
  ): { applied: number; killed: boolean };
  interruptDanceTarget?(): boolean;
  /** Optional: HypnoDance mind control (demon scouts only). */
  applyMindControl?(seconds: number): boolean;
}

export interface CombatHooks {
  onHitstop(ms: number): void;
  onShake(amount: number, dirX: number, dirZ: number): void;
  onDamageNumber(worldPos: THREE.Vector3, amount: number, crit: boolean, isPlayer: boolean, weakness: boolean): void;
  onCombo(): void;
  onEnemyKilled(target: Damageable): void;
  onPlayerDamaged(amount: number): void;
  onSound(name: string, intensity?: number): void;
  spendEnergy(amount: number): boolean;
  getOutgoingDamageScale(heroId: HeroId, slot: MoveSlot): number;
  getIncomingDamageScale(heroId: HeroId): number;
  onDefenseEnergy(amount: number): void;
  onPerfectDodge(): void;
  onParry(x: number, z: number, reflected: boolean): void;
  onAirHit(): void;
  onUltimateStart(heroId: HeroId, move: MoveSpec): void;
}

export interface CooldownInfo {
  slot: MoveSlot;
  name: string;
  cooldown: number;
  max: number;
  cost: number;
  ready: boolean;
}

type EffectType = 'zone' | 'barrage' | 'beam' | 'dash' | 'launcher' | 'repeat-melee' | 'poison';

interface ProjectileSlot {
  active: boolean;
  owner: 'player' | 'enemy';
  heroId: HeroId;
  slot: MoveSlot;
  kind: ProjectileKind;
  element: ElementId;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  damage: number;
  life: number;
  gravity: number;
  homing: number;
  stun: number;
  knockback: number;
  impactAoe: number;
  color: number;
  breaksPillars: boolean;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
}

interface EffectSlot {
  active: boolean;
  type: EffectType;
  heroId: HeroId | null;
  spec: MoveSpec | null;
  timer: number;
  duration: number;
  tickTimer: number;
  tickInterval: number;
  remaining: number;
  origin: THREE.Vector3;
  dir: THREE.Vector3;
  hitIds: Set<number>;
  waitGrounded: boolean;
  launchGrace: number;
  sweepStep: number;
}

const MAX_PROJECTILES = 64;
const MAX_EFFECTS = 24;
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _chest = new THREE.Vector3();
const _center = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _dirQuat = new THREE.Quaternion();
const _forward = new THREE.Vector3();
const _arrowGeoKey = 'arrow';

export class CombatSystem {
  trainingMode = false;
  ascended = false;
  totalMovesCast = 0;
  readonly projectiles: ProjectileSlot[] = [];
  private readonly effects: EffectSlot[] = [];
  private readonly cooldowns = new Map<HeroId, Record<MoveSlot, number>>();
  private readonly group = new THREE.Group();
  private readonly geometries = new Map<ProjectileKind, THREE.BufferGeometry>();
  private readonly owned: { dispose(): void }[] = [];
  private readonly rng = new Rng(0x5a17);
  private readonly hooks: CombatHooks;
  private readonly scene: THREE.Object3D;
  private readonly player: PlayerController;
  private readonly city: CityWorldHandle;
  private readonly vfx: VfxManager;
  private readonly getTargets: () => Damageable[];
  private comboCount = 0;
  private comboHookCooldown = 0;
  private dashFxTimer = 0;
  private contact: { hero: HeroId; move: MoveSpec; action: THREE.AnimationAction } | null = null;

  constructor(options: {
    scene: THREE.Object3D;
    player: PlayerController;
    city: CityWorldHandle;
    vfx: VfxManager;
    hooks: CombatHooks;
    getTargets: () => Damageable[];
  }) {
    this.scene = options.scene;
    this.player = options.player;
    this.city = options.city;
    this.vfx = options.vfx;
    this.hooks = options.hooks;
    this.getTargets = options.getTargets;
    this.group.name = 'combat_pool';
    this.scene.add(this.group);
    this.buildGeometries();
    this.buildProjectilePool();
    this.buildEffectPool();
  }

  private track<T extends { dispose(): void }>(res: T): T {
    this.owned.push(res);
    return res;
  }

  private buildGeometries(): void {
    const map: [ProjectileKind, THREE.BufferGeometry][] = [
      ['arrow', new THREE.ConeGeometry(0.11, 0.95, 6)],
      ['fireball', new THREE.SphereGeometry(0.3, 10, 8)],
      ['feather', new THREE.ConeGeometry(0.14, 0.62, 5)],
      ['web', new THREE.SphereGeometry(0.26, 8, 6)],
      ['venom', new THREE.SphereGeometry(0.24, 8, 6)],
      ['chain', new THREE.BoxGeometry(0.2, 0.2, 1.0)],
      ['shadow', new THREE.OctahedronGeometry(0.3, 0)],
      ['water', new THREE.SphereGeometry(0.3, 8, 6)],
    ];
    for (const [kind, geo] of map) {
      // All projectiles travel along local +Z.
      if (kind === 'arrow' || kind === 'feather') geo.rotateX(Math.PI / 2);
      this.geometries.set(kind, this.track(geo));
    }
    void _arrowGeoKey;
  }

  private buildProjectilePool(): void {
    const baseGeo = this.geometries.get('fireball') as THREE.BufferGeometry;
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const material = this.track(
        new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      );
      const mesh = new THREE.Mesh(baseGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.projectiles.push({
        active: false,
        owner: 'player',
        heroId: 'raj',
        slot: 'attack1',
        kind: 'fireball',
        element: 'mystic',
        pos: new THREE.Vector3(),
        prevPos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        radius: 0.25,
        damage: 0,
        life: 0,
        gravity: 0,
        homing: 0,
        stun: 0,
        knockback: 2,
        impactAoe: 0,
        color: 0xffffff,
        breaksPillars: false,
        mesh,
        material,
      });
    }
  }

  private buildEffectPool(): void {
    for (let i = 0; i < MAX_EFFECTS; i++) {
      this.effects.push({
        active: false,
        type: 'zone',
        heroId: null,
        spec: null,
        timer: 0,
        duration: 0,
        tickTimer: 0,
        tickInterval: 0.3,
        remaining: 0,
        origin: new THREE.Vector3(),
        dir: new THREE.Vector3(0, 0, 1),
        hitIds: new Set<number>(),
        waitGrounded: false,
        launchGrace: 0,
        sweepStep: 0,
      });
    }
  }

  setAscended(on: boolean): void {
    this.ascended = on;
  }

  setTrainingMode(enabled: boolean): void {
    this.trainingMode = enabled;
  }

  resetCooldowns(): void {
    this.cooldowns.clear();
  }

  clearCombat(): void {
    this.clearActiveProjectiles();
    for (const e of this.effects) {
      e.active = false;
      e.hitIds.clear();
    }
    this.comboCount = 0;
    this.cooldowns.clear();
  }

  /** Cancel the pending strike and any projectiles when a new encounter starts. */
  clearActiveProjectiles(): void {
    this.contact = null;
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.active = false;
      p.mesh.visible = false;
    }
  }

  getComboCount(): number {
    return this.comboCount;
  }

  resetCombo(): void {
    this.comboCount = 0;
  }

  getCooldowns(heroId: HeroId): CooldownInfo[] {
    const rec = this.ensureCooldowns(heroId);
    const slots: MoveSlot[] = ['attack1', 'attack2', 'special', 'ultimate'];
    const moveset = this.ascended ? getAscendedMoveset(heroId) : getMoveset(heroId);
    return slots.map((slot) => {
      const max = getMoveCooldown(heroId, slot, this.trainingMode);
      const cost = getMoveEnergyCost(heroId, slot, this.trainingMode);
      return {
        slot,
        name: moveset.moves[slot].name,
        cooldown: rec[slot],
        max,
        cost,
        ready: rec[slot] <= 0,
      };
    });
  }

  private ensureCooldowns(heroId: HeroId): Record<MoveSlot, number> {
    let rec = this.cooldowns.get(heroId);
    if (!rec) {
      rec = { attack1: 0, attack2: 0, special: 0, ultimate: 0 };
      this.cooldowns.set(heroId, rec);
    }
    return rec;
  }

  tryPlayerMove(slot: MoveSlot, onStart?: (move: MoveSpec) => void): boolean {
    if (this.player.dead || this.player.cinematic) return false;
    const heroId = this.player.heroId;
    const rec = this.ensureCooldowns(heroId);
    const baseMove = (this.ascended ? getAscendedMoveset(heroId) : getMoveset(heroId)).moves[slot];
    if (rec[slot] > 0) {
      this.hooks.onSound('deny', 0.3);
      return false;
    }
    const cost = getMoveEnergyCost(heroId, slot, this.trainingMode);
    if (!this.hooks.spendEnergy(cost)) {
      this.hooks.onSound('deny', 0.4);
      return false;
    }
    rec[slot] = getMoveCooldown(heroId, slot, this.trainingMode);
    this.totalMovesCast += 1;
    const outScale =
      this.hooks.getOutgoingDamageScale(heroId, slot) * (slot === 'attack1' ? this.player.counterDamageScale : 1);
    const move: MoveSpec =
      Math.abs(outScale - 1) < 0.001
        ? baseMove
        : { ...baseMove, damage: Math.max(1, Math.round(baseMove.damage * outScale)) };
    this.player.playMoveAnimation(slot, move.clipDuration);
    onStart?.(move);
    if (slot === 'ultimate') this.hooks.onUltimateStart(heroId, baseMove);
    // Attack1 is authored with one contact at 180 ms in clip space.
    // The mixer already accounts for playback speed, hitstop and retiming.
    // Counters, traversal moves and ascended kits keep their own timing.
    const rig = this.player.currentRig;
    const action = slot === 'attack1' && !this.ascended && rig?.clipName === 'Attack1'
      ? rig.getAction('Attack1') : null;
    this.contact = action ? { hero: heroId, move, action } : null;
    if (!action) this.executePlayerMove(move, heroId);
    return true;
  }

  private aimDirection(out: THREE.Vector3): THREE.Vector3 {
    this.player.getFacing(out);
    this.player.getChestPosition(_chest);
    let best: Damageable | null = null;
    let bestScore = 0;
    for (const target of this.getTargets()) {
      if (!target.alive) continue;
      const dx = target.position.x - this.player.pos.x;
      const dz = target.position.z - this.player.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.1 || dist > 16) continue;
      const dot = (dx / dist) * out.x + (dz / dist) * out.z;
      if (dot < 0.25) continue;
      const score = dot * 2 - dist * 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = target;
      }
    }
    if (best) {
      _v1.set(best.position.x, best.position.y + best.height * 0.55, best.position.z).sub(_chest);
      _v1.y = clamp(_v1.y, -3, 3);
      if (_v1.lengthSq() > 0.001) out.copy(_v1).normalize();
    }
    return out;
  }

  private decalKindFor(heroId: HeroId, move: MoveSpec): DecalKind {
    if (heroId === 'bhasma' || move.element === 'fire') return 'scorch';
    if (heroId === 'naga' || move.element === 'water') return 'venom';
    if (heroId === 'avasta' || move.element === 'gold') return 'gold';
    return 'crater';
  }

  private spawnMoveDecal(heroId: HeroId, move: MoveSpec, position: THREE.Vector3, size?: number): void {
    const always =
      heroId === 'bhasma' ||
      heroId === 'naga' ||
      heroId === 'mahi' ||
      heroId === 'avasta' ||
      move.slot === 'ultimate' ||
      move.slot === 'special';
    if (!always) return;
    const kind = this.decalKindFor(heroId, move);
    const radius = size ?? Math.max(1.2, move.radius > 0 ? move.radius * 0.42 : 1.4);
    this.vfx.spawnDecal(kind, position, radius);
  }

  private executePlayerMove(move: MoveSpec, heroId: HeroId): void {
    const heroIdLabel = heroId;
    this.player.getChestPosition(_chest);
    this.aimDirection(_forward);
    const flat = _v2.set(_forward.x, 0, _forward.z);
    if (flat.lengthSq() < 0.001) this.player.getFacing(flat);
    flat.normalize();
    this.hooks.onSound(move.slot === 'ultimate' ? 'ultimate' : move.slot === 'special' ? 'special' : 'swing', 0.7);

    switch (move.kind) {
      case 'projectile': {
        const speed = move.speed > 0 ? move.speed : 26;
        this.spawnPlayerProjectile(move, _chest, _forward, speed, move.damage);
        break;
      }
      case 'multi-projectile': {
        const speed = move.speed > 0 ? move.speed : 27;
        const count = Math.max(1, move.hits);
        const spread = count > 1 ? 0.26 : 0;
        for (let i = 0; i < count; i++) {
          const offset = count === 1 ? 0 : (i / (count - 1) - 0.5) * 2 * spread;
          const angle = Math.atan2(_forward.x, _forward.z) + offset;
          _v3.set(Math.sin(angle), 0.04, Math.cos(angle)).normalize();
          this.spawnPlayerProjectile(move, _chest, _v3, speed, move.damage);
        }
        break;
      }
      case 'homing-volley': {
        const count = Math.max(1, move.hits);
        for (let i = 0; i < count; i++) {
          const offset = (i / count - 0.5) * 1.3;
          const angle = Math.atan2(_forward.x, _forward.z) + offset;
          _v3.set(Math.sin(angle), 0.28 + (i % 3) * 0.08, Math.cos(angle)).normalize();
          const slot = this.spawnPlayerProjectile(move, _chest, _v3, move.speed || 20, move.damage);
          if (slot) slot.homing = move.homing || 6;
        }
        break;
      }
      case 'melee-arc': {
        this.vfx.spawnSlash(this.player.pos, Math.atan2(flat.x, flat.z), move.color, move.range, move.coneAngle, 0.22);
        this.hitCone(this.player.pos, flat, move.range, move.coneAngle, move, new Set<number>());
        let extraHits = move.hits > 1 ? move.hits - 1 : 0;
        // Kaka mid-air martial-arts kick chains land an extra airborne strike.
        if (heroIdLabel === 'kaka' && this.player.airborne) extraHits += 1;
        if (extraHits > 0) {
          const fx = this.acquireEffect('repeat-melee', move, heroIdLabel);
          if (fx) {
            fx.remaining = extraHits;
            fx.tickTimer = 0.12;
            fx.tickInterval = 0.12;
            fx.origin.copy(this.player.pos);
            fx.dir.copy(flat);
          }
        }
        if (heroIdLabel === 'avasta' && !this.ascended && move.slot === 'attack1' && this.player.airborne) {
          this.vfx.spawnFlash(this.player.pos, move.color, 0.4, 1.8, 0.2);
        }
        if (move.breakPillars) this.city.breakPillarsNear(this.player.pos, move.range, flat, 7);
        break;
      }
      case 'dash': {
        const breaks = move.breakPillars || heroIdLabel === 'mahi';
        this.player.startMoveDash(flat.x, flat.z, move.dashSpeed || 17, move.dashDuration || 0.4, breaks, 'trample');
        const fx = this.acquireEffect('dash', move, heroIdLabel);
        if (fx) {
          fx.duration = move.dashDuration || 0.4;
          fx.timer = 0;
          fx.origin.copy(this.player.pos);
          fx.dir.copy(flat);
        }
        if (heroIdLabel === 'naga') {
          // High-speed spline lunge: arc of venom rings along the lunge path.
          this.vfx.spawnShockwave(this.player.pos, move.color, 2.8, 0.4, 0, 0.4);
          this.vfx.spawnParticles(this.player.pos, move.color, 16, 7, 0.45, 0.8, flat);
        } else if (heroIdLabel === 'kaka' && this.player.flying) {
          this.vfx.spawnSonicRing(this.player.pos, move.color, flat);
        }
        this.vfx.addShake(0.35, flat.x, flat.z);
        break;
      }
      case 'aoe': {
        this.resolveAoe(this.player.pos, move.radius, move, flat, heroIdLabel);
        if (heroIdLabel === 'naga') this.spawnPoisonCloud(this.player.pos, move, heroIdLabel);
        break;
      }
      case 'stun-aoe': {
        this.resolveAoe(this.player.pos, move.radius, move, flat, heroIdLabel);
        this.vfx.spawnShockwave(this.player.pos, move.color, move.radius * 1.15, 0.7, 0, 0.4);
        this.vfx.spawnShockwave(this.player.pos, 0xff9ad5, move.radius * 0.8, 0.7, 0.12, 0.3);
        if (heroIdLabel === 'mayur') {
          // True HypnoDance mind control: demon scouts switch factions.
          const duration = mayurMindControlDuration(this.ascended);
          let converted = 0;
          for (const target of this.getTargets()) {
            if (!target.alive) continue;
            const dx = target.position.x - this.player.pos.x;
            const dz = target.position.z - this.player.pos.z;
            if (Math.hypot(dx, dz) > move.radius + target.radius) continue;
            if (target.interruptDanceTarget?.()) {
              this.vfx.spawnSonicRing(target.position, 0x42e6b3, flat);
              this.vfx.spawnFlash(target.position, 0xffdb53, 0.35, 1.8, 0.35);
              this.hooks.onSound('stun', 0.75);
            } else if (target.targetKind === 'enemy' && target.applyMindControl?.(duration)) {
              converted += 1;
              this.vfx.spawnShockwave(target.position, 0x36f0d0, 2.2, 0.5, 0, 0.3);
              this.vfx.spawnFlash(target.position, 0x36f0d0, 0.4, 1.8, 0.3);
            }
          }
          if (converted > 0) {
            this.vfx.spawnParticles(this.player.pos, 0x36f0d0, 20, 7, 0.6, 1.4);
            this.hooks.onSound('stun', 0.7);
          }
        }
        break;
      }
      case 'zone': {
        const fx = this.acquireEffect('zone', move, heroIdLabel);
        if (fx) {
          fx.remaining = Math.max(1, move.hits);
          fx.tickTimer = 0.08;
          fx.tickInterval = move.tickInterval;
          fx.origin.copy(this.player.pos);
          fx.dir.copy(flat);
          this.vfx.spawnShockwave(this.player.pos, move.color, move.radius, 0.55, 0, 0.4);
        }
        if (heroIdLabel === 'naga') this.spawnPoisonCloud(this.player.pos, move, heroIdLabel);
        if (heroIdLabel === 'kaka' && this.ascended) {
          // Twin sonic-beam dive: two divergent sonic beams rake the battlefield.
          const baseAngle = Math.atan2(flat.x, flat.z);
          for (const side of [-0.26, 0.26]) {
            const a = baseAngle + side;
            _v3.set(Math.sin(a), 0, Math.cos(a));
            this.burstBeam(_chest, _v3, move);
          }
          this.vfx.spawnSonicRing(this.player.pos, move.color, flat);
        }
        break;
      }
      case 'beam': {
        const origin = _chest.clone();
        const fx = this.acquireEffect('beam', move, heroIdLabel);
        if (fx) {
          fx.remaining = Math.max(1, move.hits);
          fx.tickTimer = 0;
          fx.tickInterval = move.tickInterval;
          fx.origin.copy(origin);
          fx.dir.copy(flat);
          fx.sweepStep = heroIdLabel === 'avasta' ? (this.ascended ? 0.34 : 0.22) : 0;
        }
        this.vfx.addShake(0.7, flat.x, flat.z);
        break;
      }
      case 'barrage': {
        const fx = this.acquireEffect('barrage', move, heroIdLabel);
        if (fx) {
          fx.remaining = Math.max(1, move.hits);
          fx.tickTimer = 0.05;
          fx.tickInterval = move.tickInterval;
          fx.origin.copy(this.player.pos);
          fx.dir.copy(flat);
        }
        break;
      }
      case 'launcher': {
        const fx = this.acquireEffect('launcher', move, heroIdLabel);
        if (fx) {
          fx.waitGrounded = true;
          fx.launchGrace = this.player.airborne ? 0.05 : 0.12;
          fx.origin.copy(this.player.pos);
          fx.dir.copy(flat);
          this.vfx.spawnShockwave(this.player.pos, move.color, 2.2, 0.35, 0, 0.25);
        }
        if (heroIdLabel === 'kaka') {
          if (this.player.airborne) this.player.startDive(flat.x, flat.z, 21);
          else this.player.launchUp(8.6, flat.x, flat.z, 5.8);
          this.vfx.spawnSonicRing(this.player.pos, move.color, flat);
        } else {
          this.player.launchUp(9.2, flat.x, flat.z, 6.4);
        }
        break;
      }
    }
  }

  private spawnPoisonCloud(center: THREE.Vector3, move: MoveSpec, heroId: HeroId): void {
    const poisonSpec: MoveSpec = {
      ...move,
      kind: 'zone',
      damage: Math.max(4, Math.round(move.damage * 0.32)),
      hits: 6,
      tickInterval: 0.55,
      radius: Math.max(2.4, move.radius * 0.85),
      stun: 0.4,
      knockback: 1.5,
    };
    const fx = this.acquireEffect('poison', poisonSpec, heroId);
    if (!fx) return;
    fx.remaining = poisonSpec.hits;
    fx.tickTimer = 0.35;
    fx.tickInterval = poisonSpec.tickInterval;
    fx.origin.copy(center);
    fx.dir.set(1, 0, 0);
    fx.timer = 0;
    this.vfx.spawnDecal('venom', center, poisonSpec.radius * 0.5);
    this.vfx.spawnParticles(center, 0x5cff9a, 18, 4.5, 0.9, 1.5, undefined, 1.4);
  }

  private burstBeam(origin: THREE.Vector3, dir: THREE.Vector3, move: MoveSpec): void {
    const beamMove: MoveSpec = {
      ...move,
      kind: 'beam',
      damage: Math.max(8, Math.round(move.damage * 0.55)),
      hits: 2,
      tickInterval: 0.2,
      range: Math.max(10, move.range),
      radius: Math.max(0.9, move.radius * 0.45),
    };
    this.hitLine(origin, dir, beamMove.range, beamMove.radius * 2, beamMove, new Set<number>());
    _v1.copy(origin);
    _v1.y = 0.7;
    this.vfx.spawnBeam(_v1, dir, beamMove.range, beamMove.radius, move.color, 0.32);
  }

  private spawnPlayerProjectile(
    move: MoveSpec,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    damage: number,
  ): ProjectileSlot | null {
    for (const p of this.projectiles) {
      if (p.active) continue;
      p.active = true;
      p.owner = 'player';
      p.heroId = this.player.heroId;
      p.slot = move.slot;
      p.kind = move.projectileKind;
      p.element = move.element;
      p.pos.copy(origin).addScaledVector(dir, 0.7);
      p.prevPos.copy(p.pos);
      p.vel.copy(dir).multiplyScalar(speed);
      p.radius = move.projectileRadius;
      p.damage = damage;
      p.life = move.projectileLife;
      p.gravity = move.gravity;
      p.homing = 0;
      p.stun = move.stun;
      p.knockback = move.knockback;
      p.impactAoe = move.radius;
      p.color = move.color;
      p.breaksPillars = move.breakPillars;
      p.material.color.setHex(move.color);
      p.mesh.geometry = this.geometries.get(move.projectileKind) ?? (this.geometries.get('fireball') as THREE.BufferGeometry);
      p.mesh.position.copy(p.pos);
      p.mesh.visible = true;
      this.orientProjectile(p);
      return p;
    }
    return null;
  }

  spawnEnemyProjectile(
    kind: ProjectileKind,
    color: number,
    element: ElementId,
    from: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    damage: number,
    life: number,
    radius: number,
    gravity = 0,
  ): void {
    for (const p of this.projectiles) {
      if (p.active) continue;
      p.active = true;
      p.owner = 'enemy';
      p.heroId = 'raj';
      p.slot = 'attack1';
      p.kind = kind;
      p.element = element;
      p.pos.copy(from);
      p.prevPos.copy(from);
      p.vel.copy(dir).normalize().multiplyScalar(speed);
      p.radius = radius;
      p.damage = damage;
      p.life = life;
      p.gravity = gravity;
      p.homing = 0;
      p.stun = 0;
      p.knockback = 4.5;
      p.impactAoe = 0;
      p.color = color;
      p.breaksPillars = false;
      p.material.color.setHex(color);
      p.mesh.geometry = this.geometries.get(kind) ?? (this.geometries.get('shadow') as THREE.BufferGeometry);
      p.mesh.position.copy(p.pos);
      p.mesh.scale.setScalar(Math.max(0.8, radius / 0.25));
      p.mesh.visible = true;
      this.orientProjectile(p);
      return;
    }
  }

  private orientProjectile(p: ProjectileSlot): void {
    const len = p.vel.length();
    if (len < 0.001) return;
    _v1.copy(p.vel).multiplyScalar(1 / len);
    _dirQuat.setFromUnitVectors(_zAxis, _v1);
    p.mesh.quaternion.copy(_dirQuat);
  }

  private acquireEffect(type: EffectType, spec: MoveSpec, heroId: HeroId | null = null): EffectSlot | null {
    for (const fx of this.effects) {
      if (fx.active) continue;
      fx.active = true;
      fx.type = type;
      fx.heroId = heroId;
      fx.spec = spec;
      fx.timer = 0;
      fx.duration = 0;
      fx.tickTimer = 0;
      fx.tickInterval = spec.tickInterval;
      fx.remaining = 1;
      fx.hitIds.clear();
      fx.waitGrounded = false;
      fx.launchGrace = 0;
      fx.sweepStep = 0;
      return fx;
    }
    return null;
  }

  private resolveAoe(
    center: THREE.Vector3,
    radius: number,
    move: MoveSpec,
    flatDir: THREE.Vector3,
    heroId: HeroId | null = null,
  ): number {
    const hits = this.hitCircle(center, radius, move, flatDir, null);
    this.vfx.spawnShockwave(center, move.color, radius, 0.5, 0, 0.45);
    this.vfx.spawnFlash(center, move.color, 0.5, Math.max(1.5, radius * 0.55), 0.26);
    this.vfx.spawnParticles(center, move.color, Math.min(24, 10 + Math.floor(radius * 2)), 7.5, 0.5, Math.min(1.6, radius * 0.3));
    if (heroId) this.spawnMoveDecal(heroId, move, center, Math.max(1.4, radius * 0.45));
    if (heroId === 'mahi' || (heroId === 'makad_singh' && (this.ascended || move.slot === 'special'))) {
      this.vfx.spawnEarthSpikes(center, move.color, Math.max(2.4, radius * 0.8), this.ascended ? 14 : 10);
    }
    if (heroId === 'bhasma') {
      this.vfx.spawnParticles(center, 0xffb257, 14, 5.4, 0.7, radius * 0.2, undefined, 2.2);
    }
    if (move.breakPillars || move.slot === 'ultimate' || move.slot === 'special') {
      const broken = this.city.breakPillarsNear(center, radius * 0.8, flatDir, 6.5);
      if (broken > 0) this.city.breakDestructiblesNear(center, radius, flatDir, 6.5);
    } else {
      this.city.breakDestructiblesNear(center, radius * 0.9, flatDir, 4.5);
    }
    this.vfx.addShake(move.slot === 'ultimate' ? 0.8 : 0.55, flatDir.x, flatDir.z);
    if (hits > 0) {
      this.hooks.onHitstop(move.hitstopMs);
    }
    return hits;
  }

  private hitCircle(
    center: THREE.Vector3,
    radius: number,
    move: MoveSpec,
    flatDir: THREE.Vector3,
    hitIds: Set<number> | null,
  ): number {
    let hits = 0;
    for (const target of this.getTargets()) {
      if (!target.alive) continue;
      if (hitIds && hitIds.has(target.targetId)) continue;
      const dx = target.position.x - center.x;
      const dz = target.position.z - center.z;
      const dy = target.position.y + target.height * 0.5 - (center.y + 1.0);
      if (Math.hypot(dx, dz) > radius + target.radius) continue;
      if (Math.abs(dy) > target.height * 0.5 + 3.2) continue;
      if (hitIds) hitIds.add(target.targetId);
      const dirX = Math.hypot(dx, dz) > 0.05 ? dx / Math.hypot(dx, dz) : flatDir.x;
      const dirZ = Math.hypot(dx, dz) > 0.05 ? dz / Math.hypot(dx, dz) : flatDir.z;
      this.applyDamageToTarget(target, move.damage, move.element, dirX, dirZ, move, 1);
      hits += 1;
    }
    return hits;
  }

  private hitCone(
    origin: THREE.Vector3,
    flatDir: THREE.Vector3,
    range: number,
    coneAngleDeg: number,
    move: MoveSpec,
    hitIds: Set<number> | null,
  ): number {
    const halfAngle = (coneAngleDeg * Math.PI) / 180 / 2;
    let hits = 0;
    for (const target of this.getTargets()) {
      if (!target.alive) continue;
      if (hitIds && hitIds.has(target.targetId)) continue;
      const dx = target.position.x - origin.x;
      const dz = target.position.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist > range + target.radius) continue;
      if (coneAngleDeg < 350 && dist > 0.2) {
        const dot = (dx / dist) * flatDir.x + (dz / dist) * flatDir.z;
        if (dot < Math.cos(halfAngle)) continue;
      }
      if (hitIds) hitIds.add(target.targetId);
      const inv = dist > 0.05 ? 1 / dist : 0;
      const dirX = dist > 0.05 ? dx * inv : flatDir.x;
      const dirZ = dist > 0.05 ? dz * inv : flatDir.z;
      this.applyDamageToTarget(target, move.damage, move.element, dirX, dirZ, move, 1);
      hits += 1;
    }
    return hits;
  }

  private hitLine(
    origin: THREE.Vector3,
    flatDir: THREE.Vector3,
    length: number,
    width: number,
    move: MoveSpec,
    hitIds: Set<number> | null,
  ): number {
    let hits = 0;
    for (const target of this.getTargets()) {
      if (!target.alive) continue;
      if (hitIds && hitIds.has(target.targetId)) continue;
      const dx = target.position.x - origin.x;
      const dz = target.position.z - origin.z;
      const along = dx * flatDir.x + dz * flatDir.z;
      if (along < -0.5 || along > length + target.radius) continue;
      const perp = Math.abs(dx * flatDir.z - dz * flatDir.x);
      if (perp > width * 0.5 + target.radius) continue;
      if (hitIds) hitIds.add(target.targetId);
      this.applyDamageToTarget(target, move.damage, move.element, flatDir.x, flatDir.z, move, 1);
      hits += 1;
    }
    return hits;
  }

  private applyDamageToTarget(
    target: Damageable,
    baseDamage: number,
    element: ElementId,
    dirX: number,
    dirZ: number,
    move: MoveSpec,
    scale: number,
  ): DamageResult {
    const targetAirborne = target.airborne === true;
    const juggle = juggleScale(this.player.airborne, targetAirborne);

    const calc = calculateDamage({
      baseDamage,
      attackElement: element,
      targetWeakness: target.weakness,
      scale: scale * juggle,
      random: this.rng.next(),
    });
    const isFire = element === 'fire' || move.projectileKind === 'fireball';
    const launchY =
      move.slot === 'attack2' && (target.targetKind === 'enemy' || target.targetKind === 'dummy')
        ? LAUNCH_VELOCITY * (this.ascended ? 1.12 : 1)
        : undefined;
    const burnDps = isFire && target.targetKind !== 'boss' ? 8 * (this.ascended ? 1.5 : 1) : undefined;
    const result = target.takeDamage(calc.amount, element, {
      knockbackX: dirX * move.knockback,
      knockbackZ: dirZ * move.knockback,
      stun: move.stun,
      crit: calc.crit,
      heavy: calc.amount >= 32,
      launchY,
      burnDps,
      burnDuration: burnDps ? 3.2 : undefined,
    });
    if (!result.applied) return { applied: 0, weaknessMultiplier: calc.weaknessMultiplier, killed: false, crit: false };
    if (juggle > 1) this.hooks.onAirHit();
    _center.set(target.position.x, target.position.y + target.height * 0.75, target.position.z);
    this.hooks.onDamageNumber(_center, result.applied, calc.crit, false, calc.weaknessMultiplier > 1);
    this.vfx.spawnImpact(
      new THREE.Vector3(target.position.x, target.position.y, target.position.z),
      move.color,
      calc.crit || calc.weaknessMultiplier > 1,
    );
    this.hooks.onSound(calc.amount >= 32 ? 'heavy' : 'hit', 0.6);
    if (calc.amount >= 24) this.hooks.onHitstop(move.hitstopMs);
    this.hooks.onShake(calc.amount >= 32 ? 0.4 : 0.2, dirX, dirZ);
    if (result.applied > 0) {
      this.comboCount += 1;
      if (this.comboHookCooldown <= 0) {
        this.hooks.onCombo();
        this.comboHookCooldown = 0.05;
      }
    }
    if (result.killed) {
      this.hooks.onEnemyKilled(target);
      this.hooks.onSound('defeat', 0.5);
    }
    return {
      applied: result.applied,
      weaknessMultiplier: calc.weaknessMultiplier,
      killed: result.killed,
      crit: calc.crit,
    };
  }

  damagePlayer(amount: number, element: ElementId, knockback: number, dirX: number, dirZ: number, projectile?: ProjectileSlot): boolean {
    if (this.player.dead) return false;
    const heroId = this.player.heroId;
    const weakness = ASSETS[heroId].weakness;
    const effective = enemyElementForWeakness(weakness);
    const mult = weakness !== 'none' && element === effective ? 1.35 : 1;
    const incoming = this.hooks.getIncomingDamageScale(heroId);
    const finalAmount = Math.max(1, Math.round(amount * mult * incoming));
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    const defense = this.player.resolveDefense(finalAmount);
    if (defense.energyRefund > 0) this.hooks.onDefenseEnergy(defense.energyRefund);
    if (defense.outcome === 'dodged') {
      this.hooks.onPerfectDodge();
      this.hooks.onSound('dodge', 0.85);
      this.vfx.spawnShockwave(this.player.pos, 0x8fe9ff, 2.6, 0.36, 0, 0.3);
      this.vfx.spawnFlash(this.player.pos, 0x8fe9ff, 0.4, 1.9, 0.24);
      return false;
    }
    if (defense.outcome === 'parry') {
      if (projectile) {
        // Return the same pooled projectile. Keep its element and aim back along its path.
        projectile.owner = 'player';
        projectile.heroId = heroId;
        projectile.slot = 'attack1';
        projectile.vel.multiplyScalar(-1.22);
        projectile.gravity = 0;
        projectile.life = Math.max(projectile.life, 1.8);
        projectile.damage = Math.round(projectile.damage * 1.5);
        projectile.stun = 0.42;
        projectile.color = 0xffdc79;
        projectile.material.color.setHex(projectile.color);
        this.orientProjectile(projectile);
      }
      this.hooks.onParry(this.player.pos.x, this.player.pos.z, !!projectile);
      this.hooks.onSound('parry', 0.95);
      this.hooks.onHitstop(70);
      this.vfx.spawnShockwave(this.player.pos, 0xffe27a, PARRY_SHOCKWAVE_RADIUS, 0.45, 0, 0.45);
      this.vfx.spawnShockwave(this.player.pos, 0xffffff, PARRY_SHOCKWAVE_RADIUS * 0.65, 0.4, 0.06, 0.3);
      this.vfx.spawnFlash(this.player.pos, 0xffe27a, 0.6, 2.8, 0.28, 0.4);
      this.vfx.spawnGuardShield(this.player.pos, 0xffe27a, 2.1);
      return false;
    }
    const guarded = defense.outcome === 'guarded';
    const dmg = Math.min(this.player.hp, guarded ? defense.damage : finalAmount);
    const kb = guarded ? knockback * 0.35 : knockback;
    const applied = this.player.takeDamage(dmg, kb, nx, nz);
    if (!applied) return false;
    this.player.getChestPosition(_chest);
    this.hooks.onDamageNumber(_chest, dmg, mult > 1, true, mult > 1);
    this.hooks.onShake(guarded ? 0.22 : 0.5, dirX, dirZ);
    this.hooks.onSound('hit', guarded ? 0.55 : 0.8);
    this.hooks.onPlayerDamaged(dmg);
    if (guarded && heroId === 'avasta') {
      this.vfx.spawnGuardShield(this.player.pos, 0xffdf70, 2.0);
    }
    this.vfx.spawnFlash(this.player.pos, 0xff4f6d, 0.4, 1.8, 0.22, 0.9);
    return true;
  }

  /** Telegraphed enemy/boss AoE helper (used after telegraph timer completes). */
  damagePlayerInRadius(center: THREE.Vector3, radius: number, damage: number, element: ElementId, knockback = 5, color = 0xff4f6d): boolean {
    const dx = this.player.pos.x - center.x;
    const dz = this.player.pos.z - center.z;
    const dist = Math.hypot(dx, dz);
    if (dist > radius + this.player.getCapsuleRadius()) return false;
    this.vfx.spawnShockwave(center, color, radius, 0.4, 0, 0.3);
    const nx = dist > 0.05 ? dx / dist : 1;
    const nz = dist > 0.05 ? dz / dist : 0;
    return this.damagePlayer(damage, element, knockback, nx, nz);
  }

  updateFixed(dt: number): void {
    this.comboHookCooldown = Math.max(0, this.comboHookCooldown - dt);
    const heroId = this.player.heroId;
    const rec = this.ensureCooldowns(heroId);
    rec.attack1 = Math.max(0, rec.attack1 - dt);
    rec.attack2 = Math.max(0, rec.attack2 - dt);
    rec.special = Math.max(0, rec.special - dt);
    rec.ultimate = Math.max(0, rec.ultimate - dt);
    for (const [id, other] of this.cooldowns) {
      if (id === heroId) continue;
      other.attack1 = Math.max(0, other.attack1 - dt);
      other.attack2 = Math.max(0, other.attack2 - dt);
      other.special = Math.max(0, other.special - dt);
      other.ultimate = Math.max(0, other.ultimate - dt);
    }

    this.updateProjectiles(dt);
    this.updateEffects(dt);
    const pending = this.contact;
    if (!pending) return;
    const rig = this.player.currentRig;
    if (pending.hero !== heroId || this.player.dead || this.player.cinematic ||
        rig?.clipName !== 'Attack1' || rig.getAction('Attack1') !== pending.action) {
      this.contact = null;
    } else if (pending.action.time >= 0.18 - 1e-6) {
      this.contact = null;
      this.executePlayerMove(pending.move, heroId);
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        this.deactivateProjectile(p);
        continue;
      }
      p.prevPos.copy(p.pos);
      if (p.homing > 0 && p.owner === 'player') {
        const target = this.nearestTarget(p.pos, 18);
        if (target) {
          _v1.set(target.position.x, target.position.y + target.height * 0.55, target.position.z).sub(p.pos);
          const speed = p.vel.length();
          if (_v1.lengthSq() > 0.01) {
            _v1.normalize().multiplyScalar(speed);
            p.vel.x += (_v1.x - p.vel.x) * clamp(p.homing * dt, 0, 0.85);
            p.vel.y += (_v1.y - p.vel.y) * clamp(p.homing * dt, 0, 0.85);
            p.vel.z += (_v1.z - p.vel.z) * clamp(p.homing * dt, 0, 0.85);
            p.vel.setLength(speed);
          }
        }
      }
      if (p.gravity !== 0) p.vel.y += p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);
      this.orientProjectile(p);

      if (Math.hypot(p.pos.x, p.pos.z) > this.city.arenaRadius + 4 || p.pos.y < 0.05 || p.pos.y > 18) {
        this.onProjectileImpact(p, null);
        continue;
      }

      if (p.owner === 'player') {
        let hitSomething = false;
        for (const target of this.getTargets()) {
          if (!target.alive) continue;
          const dx = p.pos.x - target.position.x;
          const dy = p.pos.y - (target.position.y + target.height * 0.55);
          const dz = p.pos.z - target.position.z;
          if (Math.hypot(dx, dz) > p.radius + target.radius + 0.55) continue;
          if (Math.abs(dy) > target.height * 0.5 + 0.9) continue;
          this.applyProjectileHit(p, target);
          hitSomething = true;
          break;
        }
        if (hitSomething) continue;
        if (p.breaksPillars) {
          const before = this.city.getPillarStates().broken;
          const dirLen = Math.hypot(p.vel.x, p.vel.z) || 1;
          _v2.set(p.vel.x / dirLen, 0, p.vel.z / dirLen);
          this.city.breakPillarsNear(p.pos, 1.0, _v2, 6);
          if (this.city.getPillarStates().broken > before) {
            this.onProjectileImpact(p, null);
            continue;
          }
        }
      } else {
        const pc = this.player.getChestPosition(_chest);
        const dx = p.pos.x - pc.x;
        const dy = p.pos.y - pc.y;
        const dz = p.pos.z - pc.z;
        if (Math.hypot(dx, dy, dz) <= p.radius + this.player.getCapsuleRadius() + 0.55) {
          const len = Math.hypot(p.vel.x, p.vel.z) || 1;
          this.damagePlayer(p.damage, p.element, p.knockback, p.vel.x / len, p.vel.z / len, p);
          if (p.owner !== 'enemy') continue;
          this.vfx.spawnImpact(p.pos.clone(), p.color, false);
          this.deactivateProjectile(p);
        }
      }
    }
  }

  private applyProjectileHit(p: ProjectileSlot, target: Damageable): void {
    const len = Math.hypot(p.vel.x, p.vel.z) || 1;
    const dirX = p.vel.x / len;
    const dirZ = p.vel.z / len;
    const move = this.syntheticMove(p);

    this.applyDamageToTarget(target, p.damage, p.element, dirX, dirZ, move, 1);
    const impactPoint = new THREE.Vector3(target.position.x, target.position.y, target.position.z);
    if (p.kind === 'web') {
      this.vfx.spawnShockwave(impactPoint, 0xd9b8ff, 2.1, 0.45, 0, 0.3);
      this.vfx.spawnParticles(impactPoint, 0xd9b8ff, 12, 4.2, 0.55, 0.8);
    } else if (p.kind === 'venom') {
      this.vfx.spawnDecal('venom', impactPoint, 1.5);
      this.vfx.spawnParticles(impactPoint, 0x5cff9a, 12, 4.6, 0.6, 0.8, undefined, 1.2);
    } else if (p.kind === 'fireball' || p.element === 'fire') {
      this.vfx.spawnDecal('scorch', impactPoint, Math.max(1.5, p.impactAoe * 0.5));
    } else if (p.heroId === 'avasta' || p.kind === 'chain') {
      this.vfx.spawnDecal('gold', impactPoint, 1.5);
    }
    if (p.impactAoe > 0) {
      for (const other of this.getTargets()) {
        if (!other.alive || other.targetId === target.targetId) continue;
        const dx = other.position.x - target.position.x;
        const dz = other.position.z - target.position.z;
        if (Math.hypot(dx, dz) > p.impactAoe + other.radius) continue;
        const d = Math.hypot(dx, dz) || 1;
        this.applyDamageToTarget(other, p.damage * 0.55, p.element, dx / d, dz / d, move, 1);
      }
      this.vfx.spawnShockwave(new THREE.Vector3(target.position.x, target.position.y, target.position.z), p.color, p.impactAoe, 0.4, 0, 0.3);
      this.vfx.spawnParticles(target.position, p.color, 14, 6.5, 0.45, 0.8);
    }
    if (p.breaksPillars) {
      this.city.breakPillarsNear(new THREE.Vector3(target.position.x, target.position.y, target.position.z), p.impactAoe || 1.5, _v1.set(dirX, 0, dirZ), 6);
    }

    this.deactivateProjectile(p);
  }

  private syntheticMove(p: ProjectileSlot): MoveSpec {
    return {
      slot: p.slot,
      name: p.kind,
      clip: 'Attack1',
      kind: 'projectile',
      projectileKind: p.kind,
      damage: p.damage,
      cooldown: 0.5,
      energyCost: 0,
      clipDuration: 0.3,
      range: 2,
      radius: p.impactAoe,
      coneAngle: 360,
      knockback: p.knockback,
      stun: p.stun,
      element: p.element,
      hits: 1,
      tickInterval: 0.3,
      speed: 0,
      projectileRadius: p.radius,
      projectileLife: p.life,
      gravity: p.gravity,
      homing: p.homing,
      dashSpeed: 0,
      dashDuration: 0,
      breakPillars: p.breaksPillars,
      color: p.color,
      impact: 'hit',
      hitstopMs: 40,
      aerialOnly: false,
      launchesSelf: false,
    };
  }

  private onProjectileImpact(p: ProjectileSlot, target: Damageable | null): void {
    this.vfx.spawnImpact(p.pos.clone(), p.color, false);
    if (target && p.owner === 'player') this.applyProjectileHit(p, target);
    else this.deactivateProjectile(p);
  }

  private deactivateProjectile(p: ProjectileSlot): void {
    p.active = false;
    p.mesh.visible = false;
    p.mesh.scale.setScalar(1);
  }

  private nearestTarget(pos: THREE.Vector3, maxDist: number): Damageable | null {
    let best: Damageable | null = null;
    let bestDist = maxDist;
    for (const target of this.getTargets()) {
      if (!target.alive) continue;
      const d = pos.distanceTo(_v1.set(target.position.x, target.position.y + target.height * 0.5, target.position.z));
      if (d < bestDist) {
        bestDist = d;
        best = target;
      }
    }
    return best;
  }

  private updateEffects(dt: number): void {
    for (const fx of this.effects) {
      if (!fx.active) continue;
      const spec = fx.spec;
      fx.timer += dt;
      switch (fx.type) {
        case 'dash': {
          const moved = _v1.copy(fx.dir);
          const radius = Math.max(1.6, (spec?.radius ?? 1.4) + 0.3);
          if (spec) this.hitCircle(this.player.pos, radius, spec, moved, fx.hitIds);
          if (spec?.breakPillars) {
            this.city.breakPillarsNear(this.player.pos, 1.7, moved, 7);
            this.city.breakDestructiblesNear(this.player.pos, 2.0, moved, 6);
          }
          if (fx.heroId === 'avasta') {
            fx.tickTimer -= dt;
            if (fx.tickTimer <= 0) {
              fx.tickTimer = 0.08;
              this.vfx.spawnFlash(this.player.pos, spec?.color ?? 0xffdf70, 0.35, 1.4, 0.2);
              this.vfx.spawnDecal('gold', this.player.pos, 1.2);
            }
          }
          if (fx.timer >= fx.duration) fx.active = false;
          break;
        }
        case 'zone': {
          fx.tickTimer -= dt;
          if (fx.tickTimer <= 0 && fx.remaining > 0 && spec) {
            fx.remaining -= 1;
            fx.tickTimer = fx.tickInterval;
            const center = spec.slot === 'ultimate' && (fx.heroId === 'kaka' || fx.heroId === 'naga')
              ? this.player.pos
              : fx.origin;
            this.hitCircle(center, spec.radius, spec, fx.dir, null);
            this.vfx.spawnShockwave(center, spec.color, spec.radius, 0.5, 0, 0.35);
            this.vfx.spawnParticles(center, spec.color, 12, 6, 0.5, 0.9);
            this.vfx.addShake(0.3, fx.dir.x, fx.dir.z);
            if (fx.heroId) {
              this.vfx.spawnDecal(this.decalKindFor(fx.heroId, spec), center, Math.max(1.3, spec.radius * 0.36));
            }
            if (fx.heroId === 'mahi' || (fx.heroId === 'makad_singh' && this.ascended)) {
              this.vfx.spawnEarthSpikes(center, spec.color, spec.radius * 0.85, 10);
            }
            if (fx.heroId === 'bhasma') {
              this.vfx.spawnParticles(center, 0xffb257, 12, 5, 0.7, 1.2, undefined, 2.0);
              this.city.breakDestructiblesNear(center, spec.radius, fx.dir, 5);
            }
            if (fx.heroId === 'kaka' && spec.slot === 'ultimate') {
              this.vfx.spawnSonicRing(center, spec.color, fx.dir);
            }
            if (fx.heroId === 'naga') {
              this.vfx.spawnParticles(center, 0x5cff9a, 10, 4, 0.8, spec.radius * 0.4, undefined, 1.4);
            }
            if (spec.breakPillars || spec.slot === 'ultimate') this.city.breakPillarsNear(center, spec.radius * 0.7, fx.dir, 5.5);
          }
          if (fx.remaining <= 0 && fx.tickTimer <= 0) fx.active = false;
          break;
        }
        case 'poison': {
          fx.tickTimer -= dt;
          if (fx.tickTimer <= 0 && fx.remaining > 0 && spec) {
            fx.remaining -= 1;
            fx.tickTimer = fx.tickInterval;
            this.hitCircle(fx.origin, spec.radius, spec, fx.dir, null);
            this.vfx.spawnShockwave(fx.origin, 0x3fe08a, spec.radius, 0.55, 0, 0.3);
            this.vfx.spawnParticles(fx.origin, 0x5cff9a, 14, 3.4, 0.95, spec.radius * 0.5, undefined, 1.5);
            this.vfx.spawnDecal('venom', fx.origin, spec.radius * 0.42);
          }
          if (fx.remaining <= 0) fx.active = false;
          break;
        }
        case 'barrage': {
          fx.tickTimer -= dt;
          if (fx.tickTimer <= 0 && fx.remaining > 0 && spec) {
            fx.remaining -= 1;
            fx.tickTimer = fx.tickInterval;
            const targets = this.getTargets().filter((t) => t.alive);
            let px = fx.origin.x + fx.dir.x * 4;
            let pz = fx.origin.z + fx.dir.z * 4;
            if (targets.length > 0) {
              const t = targets[(fx.remaining + Math.floor(fx.timer * 13)) % targets.length];
              px = t.position.x + this.rng.range(-1.2, 1.2);
              pz = t.position.z + this.rng.range(-1.2, 1.2);
            } else {
              const dist = this.rng.range(3, Math.max(4, spec.range - 2));
              px = fx.origin.x + fx.dir.x * dist + this.rng.range(-2, 2);
              pz = fx.origin.z + fx.dir.z * dist + this.rng.range(-2, 2);
            }
            _v2.set(px, 0, pz);
            this.vfx.spawnShockwave(_v2, spec.color, spec.radius, 0.38, 0, 0.25);
            this.vfx.spawnParticles(_v2, spec.color, 10, 5.5, 0.36, 0.6, undefined, -8);
            if (fx.heroId) {
              this.vfx.spawnDecal(this.decalKindFor(fx.heroId, spec), _v2, Math.max(1.2, spec.radius * 0.5));
            }
            if (fx.heroId === 'mahi') this.vfx.spawnEarthSpikes(_v2, spec.color, spec.radius * 0.8, 8);
            if (fx.heroId === 'bhasma') this.vfx.spawnParticles(_v2, 0xffb257, 10, 4, 0.8, 0.6, undefined, 2.2);
            if (fx.heroId === 'raj' && this.ascended) this.vfx.spawnShockwave(_v2, 0xffe27a, spec.radius * 1.1, 0.35, 0.04, 0.2);
            const hitSet = new Set<number>();
            this.hitCircle(_v2, spec.radius, spec, fx.dir, hitSet);
            if (spec.breakPillars || spec.slot === 'ultimate') this.city.breakPillarsNear(_v2, spec.radius * 0.7, fx.dir, 6);
            this.city.breakDestructiblesNear(_v2, spec.radius, fx.dir, 5.5);
            this.vfx.addShake(0.2, fx.dir.x, fx.dir.z);
          }
          if (fx.remaining <= 0) fx.active = false;
          break;
        }
        case 'beam': {
          fx.tickTimer -= dt;
          if (fx.tickTimer <= 0 && fx.remaining > 0 && spec) {
            fx.remaining -= 1;
            fx.tickTimer = fx.tickInterval;
            const width = spec.radius * 2;
            if (fx.sweepStep !== 0) {
              const c = Math.cos(fx.sweepStep);
              const s = Math.sin(fx.sweepStep);
              const dx = fx.dir.x * c + fx.dir.z * s;
              const dz = -fx.dir.x * s + fx.dir.z * c;
              fx.dir.set(dx, 0, dz).normalize();
            }
            // The visible beam and its hit test share the animated staff tip.
            if (fx.heroId === 'avasta' && this.player.heroId === 'avasta') {
              const staff = this.player.getRoot()?.getObjectByName('chakra_staff');
              if (staff) staff.localToWorld(fx.origin.set(0, 0.71, 0));
            }
            this.hitLine(fx.origin, fx.dir, spec.range, width, spec, null);
            _v1.copy(fx.origin);
            this.vfx.spawnBeam(_v1, fx.dir, spec.range, spec.radius, spec.color, 0.4);
            this.vfx.spawnParticles(fx.origin, spec.color, 18, 10, 0.5, 0.5, fx.dir);
            _v2.copy(fx.origin).addScaledVector(fx.dir, Math.min(spec.range * 0.55, 10));
            this.vfx.spawnDecal(this.decalKindFor(fx.heroId ?? 'avasta', spec), _v2, Math.max(1.5, spec.radius * 0.9));
            this.vfx.addShake(0.5, fx.dir.x, fx.dir.z);
            this.hooks.onHitstop(spec.hitstopMs);
            if (spec.breakPillars || spec.slot === 'ultimate') this.city.breakPillarsNear(fx.origin, spec.range * 0.5, fx.dir, 5.5);
            this.city.breakDestructiblesNear(fx.origin, spec.range * 0.45, fx.dir, 5.5);
            if (fx.remaining <= 0) fx.active = false;
          }
          break;
        }
        case 'repeat-melee': {
          fx.tickTimer -= dt;
          if (fx.tickTimer <= 0 && fx.remaining > 0 && spec) {
            fx.remaining -= 1;
            fx.tickTimer = fx.tickInterval;
            fx.origin.set(this.player.pos.x, this.player.pos.y, this.player.pos.z);
            this.vfx.spawnSlash(this.player.pos, Math.atan2(fx.dir.x, fx.dir.z), spec.color, spec.range, spec.coneAngle, 0.2);
            this.hitCone(fx.origin, fx.dir, spec.range, spec.coneAngle, spec, fx.hitIds);
            if (fx.heroId === 'kaka' && this.player.airborne) {
              this.vfx.spawnShockwave(this.player.pos, spec.color, 1.8, 0.3, 0, 0.25);
            }
            if (fx.remaining <= 0) fx.active = false;
          }
          break;
        }
        case 'launcher': {
          if (fx.waitGrounded) {
            fx.launchGrace -= dt;
            if (fx.launchGrace <= 0 && this.player.grounded) {
              fx.waitGrounded = false;
              if (spec) {
                _v2.set(this.player.pos.x, this.player.pos.y, this.player.pos.z);
                this.hitCircle(_v2, spec.radius, spec, fx.dir, new Set<number>());
                this.vfx.spawnShockwave(_v2, spec.color, spec.radius, 0.55, 0, 0.35);
                this.vfx.spawnShockwave(_v2, 0xffffff, spec.radius * 0.7, 0.5, 0.08, 0.25);
                this.vfx.spawnParticles(_v2, spec.color, 18, 7.5, 0.5, 1.2);
                if (fx.heroId === 'mahi' || fx.heroId === 'makad_singh') {
                  this.vfx.spawnEarthSpikes(_v2, spec.color, spec.radius * 0.9, 10);
                }
                if (fx.heroId) this.vfx.spawnDecal(this.decalKindFor(fx.heroId, spec), _v2, Math.max(1.5, spec.radius * 0.45));
                this.vfx.addShake(0.65, fx.dir.x, fx.dir.z);
                this.hooks.onHitstop(spec.hitstopMs);
                if (spec.breakPillars) this.city.breakPillarsNear(_v2, spec.radius, fx.dir, 7);
                this.city.breakDestructiblesNear(_v2, spec.radius, fx.dir, 7);
                this.hooks.onSound('explosion', 0.7);
              }
            }
          }
          if (!fx.waitGrounded) {
            if (fx.tickTimer <= 0) {
              fx.tickTimer = 0.2;
              fx.active = false;
            }
          }
          fx.tickTimer -= dt;
          if (fx.timer > 3.5) fx.active = false;
          break;
        }
      }
    }
  }

  syncRender(alpha: number): void {
    const a = clamp(alpha, 0, 1);
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.mesh.position.lerpVectors(p.prevPos, p.pos, a);
    }
  }

  updateRenderFx(dt: number): void {
    this.dashFxTimer -= dt;
    void this.dashFxTimer;
  }

  spawnTransformationTrail(anchor: THREE.Object3D, color: number): void {
    this.vfx.setTrail(0, anchor, color, 0.16, new THREE.Vector3(0, 1.0, 0));
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const res of this.owned) res.dispose();
    this.owned.length = 0;
  }
}

export type { TraversalSpec };
