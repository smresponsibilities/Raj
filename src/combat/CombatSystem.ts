import * as THREE from 'three/webgpu';
import { ASSETS, type ElementId, type HeroId } from '../assets/manifest';
import { calculateDamage, enemyElementForWeakness } from './CombatRules';
import { getMoveCooldown, getMoveEnergyCost, getMoveset } from './Movesets';
import type { DamageResult, MoveSlot, MoveSpec, ProjectileKind, TraversalSpec } from './CombatTypes';
import type { PlayerController } from '../player/PlayerController';
import type { VfxManager } from '../vfx/VfxManager';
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
  takeDamage(
    amount: number,
    element: ElementId,
    opts: { knockbackX: number; knockbackZ: number; stun: number; crit: boolean; heavy: boolean },
  ): { applied: number; killed: boolean };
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
}

export interface CooldownInfo {
  slot: MoveSlot;
  name: string;
  cooldown: number;
  max: number;
  cost: number;
  ready: boolean;
}

type EffectType = 'zone' | 'barrage' | 'beam' | 'dash' | 'launcher' | 'repeat-melee';

interface ProjectileSlot {
  active: boolean;
  owner: 'player' | 'enemy';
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
      });
    }
  }

  setTrainingMode(enabled: boolean): void {
    this.trainingMode = enabled;
  }

  resetCooldowns(): void {
    this.cooldowns.clear();
  }

  clearCombat(): void {
    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
    }
    for (const e of this.effects) {
      e.active = false;
      e.hitIds.clear();
    }
    this.comboCount = 0;
    this.cooldowns.clear();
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
    const moveset = getMoveset(heroId);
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
    const move = getMoveset(heroId).moves[slot];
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
    this.player.playMoveAnimation(slot, move.clipDuration);
    onStart?.(move);
    this.executePlayerMove(move, heroId);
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
        if (move.hits > 1) {
          const fx = this.acquireEffect('repeat-melee', move);
          if (fx) {
            fx.remaining = move.hits - 1;
            fx.tickTimer = 0.12;
            fx.tickInterval = 0.12;
            fx.origin.copy(this.player.pos);
            fx.dir.copy(flat);
          }
        }
        if (move.breakPillars) this.city.breakPillarsNear(this.player.pos, move.range, flat, 7);
        break;
      }
      case 'dash': {
        const breaks = move.breakPillars || heroIdLabel === 'mahi';
        this.player.startMoveDash(flat.x, flat.z, move.dashSpeed || 17, move.dashDuration || 0.4, breaks, 'trample');
        const fx = this.acquireEffect('dash', move);
        if (fx) {
          fx.duration = move.dashDuration || 0.4;
          fx.timer = 0;
          fx.origin.copy(this.player.pos);
          fx.dir.copy(flat);
        }
        this.vfx.addShake(0.35, flat.x, flat.z);
        break;
      }
      case 'aoe': {
        this.resolveAoe(this.player.pos, move.radius, move, flat);
        break;
      }
      case 'stun-aoe': {
        this.resolveAoe(this.player.pos, move.radius, move, flat);
        this.vfx.spawnShockwave(this.player.pos, move.color, move.radius * 1.15, 0.7, 0, 0.4);
        this.vfx.spawnShockwave(this.player.pos, 0xff9ad5, move.radius * 0.8, 0.7, 0.12, 0.3);
        break;
      }
      case 'zone': {
        const fx = this.acquireEffect('zone', move);
        if (fx) {
          fx.remaining = Math.max(1, move.hits);
          fx.tickTimer = 0.08;
          fx.tickInterval = move.tickInterval;
          fx.origin.copy(this.player.pos);
          fx.dir.copy(flat);
          this.vfx.spawnShockwave(this.player.pos, move.color, move.radius, 0.55, 0, 0.4);
        }
        break;
      }
      case 'beam': {
        const origin = _chest.clone();
        const fx = this.acquireEffect('beam', move);
        if (fx) {
          fx.remaining = Math.max(1, move.hits);
          fx.tickTimer = 0;
          fx.tickInterval = move.tickInterval;
          fx.origin.copy(origin);
          fx.dir.copy(flat);
        }
        this.vfx.addShake(0.7, flat.x, flat.z);
        break;
      }
      case 'barrage': {
        const fx = this.acquireEffect('barrage', move);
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
        const fx = this.acquireEffect('launcher', move);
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
        } else {
          this.player.launchUp(9.2, flat.x, flat.z, 6.4);
        }
        break;
      }
    }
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

  private acquireEffect(type: EffectType, spec: MoveSpec): EffectSlot | null {
    for (const fx of this.effects) {
      if (fx.active) continue;
      fx.active = true;
      fx.type = type;
      fx.spec = spec;
      fx.timer = 0;
      fx.duration = 0;
      fx.tickTimer = 0;
      fx.tickInterval = spec.tickInterval;
      fx.remaining = 1;
      fx.hitIds.clear();
      fx.waitGrounded = false;
      fx.launchGrace = 0;
      return fx;
    }
    return null;
  }

  private resolveAoe(center: THREE.Vector3, radius: number, move: MoveSpec, flatDir: THREE.Vector3): number {
    const hits = this.hitCircle(center, radius, move, flatDir, null);
    this.vfx.spawnShockwave(center, move.color, radius, 0.5, 0, 0.45);
    this.vfx.spawnFlash(center, move.color, 0.5, Math.max(1.5, radius * 0.55), 0.26);
    this.vfx.spawnParticles(center, move.color, Math.min(24, 10 + Math.floor(radius * 2)), 7.5, 0.5, Math.min(1.6, radius * 0.3));
    if (move.breakPillars || move.slot === 'ultimate' || move.slot === 'special') {
      this.city.breakPillarsNear(center, radius * 0.8, flatDir, 6.5);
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
    const calc = calculateDamage({
      baseDamage,
      attackElement: element,
      targetWeakness: target.weakness,
      scale,
      random: this.rng.next(),
    });
    const result = target.takeDamage(calc.amount, element, {
      knockbackX: dirX * move.knockback,
      knockbackZ: dirZ * move.knockback,
      stun: move.stun,
      crit: calc.crit,
      heavy: calc.amount >= 32,
    });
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

  damagePlayer(amount: number, element: ElementId, knockback: number, dirX: number, dirZ: number): boolean {
    if (this.player.dead) return false;
    const weakness = ASSETS[this.player.heroId].weakness;
    const effective = enemyElementForWeakness(weakness);
    const mult = weakness !== 'none' && element === effective ? 1.35 : 1;
    const finalAmount = Math.max(1, Math.round(amount * mult));
    const len = Math.hypot(dirX, dirZ) || 1;
    const applied = this.player.takeDamage(finalAmount, knockback, dirX / len, dirZ / len);
    if (!applied) return false;
    this.player.getChestPosition(_chest);
    this.hooks.onDamageNumber(_chest, finalAmount, mult > 1, true, mult > 1);
    this.hooks.onShake(0.5, dirX, dirZ);
    this.hooks.onSound('hit', 0.8);
    this.hooks.onPlayerDamaged(finalAmount);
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
          this.damagePlayer(p.damage, p.element, p.knockback, p.vel.x / len, p.vel.z / len);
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
    const before = target.alive;
    this.applyDamageToTarget(target, p.damage, p.element, dirX, dirZ, move, 1);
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
    void before;
    this.deactivateProjectile(p);
  }

  private syntheticMove(p: ProjectileSlot): MoveSpec {
    return {
      slot: 'attack1',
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
          if (spec?.breakPillars) this.city.breakPillarsNear(this.player.pos, 1.7, moved, 7);
          fx.timer += 0;
          if (fx.timer >= fx.duration) fx.active = false;
          break;
        }
        case 'zone': {
          fx.tickTimer -= dt;
          if (fx.tickTimer <= 0 && fx.remaining > 0 && spec) {
            fx.remaining -= 1;
            fx.tickTimer = fx.tickInterval;
            const center = spec.slot === 'ultimate' && (this.player.heroId === 'kaka' || this.player.heroId === 'naga')
              ? this.player.pos
              : fx.origin;
            this.hitCircle(center, spec.radius, spec, fx.dir, null);
            this.vfx.spawnShockwave(center, spec.color, spec.radius, 0.5, 0, 0.35);
            this.vfx.spawnParticles(center, spec.color, 12, 6, 0.5, 0.9);
            this.vfx.addShake(0.3, fx.dir.x, fx.dir.z);
            if (spec.breakPillars || spec.slot === 'ultimate') this.city.breakPillarsNear(center, spec.radius * 0.7, fx.dir, 5.5);
          }
          if (fx.remaining <= 0 && fx.tickTimer <= 0) fx.active = false;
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
            const hitSet = new Set<number>();
            this.hitCircle(_v2, spec.radius, spec, fx.dir, hitSet);
            if (spec.breakPillars || spec.slot === 'ultimate') this.city.breakPillarsNear(_v2, spec.radius * 0.7, fx.dir, 6);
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
            this.hitLine(fx.origin, fx.dir, spec.range, width, spec, null);
            _v1.copy(fx.origin);
            _v1.y = 0.6;
            this.vfx.spawnBeam(_v1, fx.dir, spec.range, spec.radius, spec.color, 0.4);
            this.vfx.spawnParticles(fx.origin, spec.color, 18, 10, 0.5, 0.5, fx.dir);
            this.vfx.addShake(0.5, fx.dir.x, fx.dir.z);
            this.hooks.onHitstop(spec.hitstopMs);
            if (spec.breakPillars || spec.slot === 'ultimate') this.city.breakPillarsNear(fx.origin, spec.range * 0.5, fx.dir, 5.5);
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
                this.vfx.addShake(0.65, fx.dir.x, fx.dir.z);
                this.hooks.onHitstop(spec.hitstopMs);
                if (spec.breakPillars) this.city.breakPillarsNear(_v2, spec.radius, fx.dir, 7);
                this.hooks.onSound('explosion', 0.7);
              }
            }
          }
          if (!fx.waitGrounded) {
            fx.timer += 0;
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
