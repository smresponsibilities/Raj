import { FORM_HP, transferHp, effectiveHit } from '../combat/Health';
import * as THREE from 'three/webgpu';
import { ASSETS, type HeroId } from '../assets/manifest';
import type { AssetLoader, CharacterInstance } from '../engine/AssetLoader';
import { AnimationRig } from '../engine/AnimationRig';
import {
  airStretch,
  decayImpulse,
  squashFromHeightScale,
  stepSpring,
  type SpringState,
} from '../engine/AnimationPolish';
import type { CharacterBodyHandle, PhysicsWorld } from '../engine/PhysicsWorld';
import type { GameAction, InputController } from '../engine/InputController';
import type { SpringArm } from '../engine/SpringArm';
import {
  FIXED_STEP,
  clamp,
  computeDashVelocity,
  damp,
  dampAngle,
  moveToward,
  wrapAngle,
} from '../engine/MathUtil';
import { MOVESETS, getMoveset } from '../combat/Movesets';
import type { HeroMoveset, MoveSlot, TraversalSpec } from '../combat/CombatTypes';
import { HIT_INVULNERABILITY } from '../combat/CombatRules';
import { ascendScale, getAscendedMoveset } from '../combat/Mahashakti';
import {
  DODGE_COOLDOWN,
  DODGE_DURATION,
  DODGE_SPEED,
  PERFECT_DODGE_WINDOW,
  COUNTER_WINDOW,
  counterDamageScale,
  dodgeDirection,
  resolveIncomingHit,
} from '../combat/ActionRules';
import {
  MAKAD_TIER_ORDER,
  bhasmaWaterMoveScale,
  makadFormScale,
  nagaSwimSpeedMultiplier,
  nextMakadTier,
  type MakadTier,
} from '../combat/CanonAvatars';
import type { CityWorldHandle } from '../world/MysticCityBuilder';

export type PlayerState =
  | 'idle'
  | 'run'
  | 'sprint'
  | 'air'
  | 'flight'
  | 'dash'
  | 'attack'
  | 'hit'
  | 'dead'
  | 'cinematic'
  | 'swim';

export interface PlayerCallbacks {
  onJump(position: THREE.Vector3, isDouble: boolean): void;
  onLand(position: THREE.Vector3, impact: number): void;
  onDash(kind: TraversalSpec['kind'], position: THREE.Vector3, dir: THREE.Vector3, duration: number): void;
  onFormChange(scale: number): void;
  onFlightChange(active: boolean): void;
  onDeath(): void;
  onCameraSpec(heroId: HeroId): void;
  onTransform(oldId: HeroId, newId: HeroId, position: THREE.Vector3): void;
  onWaterState(heroId: HeroId, inWater: boolean): void;
  onDodge(position: THREE.Vector3, dirX: number, dirZ: number): void;
  onGuardStart(position: THREE.Vector3): void;
}

interface HeroSlot {
  id: HeroId;
  instance: CharacterInstance;
  rig: AnimationRig;
}

const _moveDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _dashDir = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _curYawQuat = new THREE.Quaternion();
const _prevYawQuat = new THREE.Quaternion();
const _interpQuat = new THREE.Quaternion();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _renderPos = new THREE.Vector3();
const _pitchQ = new THREE.Quaternion();
const _bankQ = new THREE.Quaternion();
const _xAxis = new THREE.Vector3(1, 0, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _axisScratch = { x: 0, y: 0 };
const _rapierDelta = { x: 0, y: 0, z: 0 };
const _nextTranslation = { x: 0, y: 0, z: 0 };

const MINI_SCALE = 0.55;
const GIANT_SCALE = 1.65;

export class PlayerController {
  heroId: HeroId = 'raj';
  readonly pos = new THREE.Vector3(0, 0, 12);
  readonly prevPos = new THREE.Vector3(0, 0, 12);
  readonly velocity = new THREE.Vector3();
  yaw = Math.PI;
  prevYaw = Math.PI;
  grounded = true;
  flying = false;
  formScale = 1;
  hp = 100;
  maxHp = 100;
  invuln = 0;
  dead = false;
  cinematic = false;
  state: PlayerState = 'idle';
  comboWindow = 0;
  dashCooldown = 0;
  dashTimer = 0;
  attackLock = 0;
  hitTimer = 0;
  deadTimer = 0;
  inWater = false;
  swimming = false;
  hovering = false;
  climbing = false;
  ascended = false;
  makadTier: MakadTier = 'normal';
  dodging = false;
  guardActive = false;
  stepsSinceLastLand = 0;

  private visualScale = 1;
  private dodgeTimer = 0;
  private dodgeCooldownLeft = 0;
  private perfectDodgeWindow = 0;
  private counterTimer = 0;
  private guardTimer = 0;
  private crowdControlTimer = 0;
  private crowdControlKind: 'petrify' | 'sleep' | null = null;
  private dodgeDirX = 0;
  private dodgeDirZ = 0;
  private lockTargetId: number | null = null;
  private lockPoint = new THREE.Vector3();
  private hasLock = false;

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private airJumpsLeft = 1;
  private dashSpeed = 0;
  private dashKind: TraversalSpec['kind'] = 'air-dash';
  private dashBreakPillars = false;
  private dashWasAirborne = false;
  private flightVy = 0;
  private bank = 0;
  private pitch = 0;
  private readonly landSpring: SpringState = { value: 1, velocity: 0 };
  private jumpKick = 0;
  private leanPitch = 0;
  private leanBank = 0;
  private prevGrounded = true;
  private prevMovedBy: 'none' | 'walk' = 'none';

  private readonly slots = new Map<HeroId, HeroSlot>();
  private readonly handle: CharacterBodyHandle;
  private readonly physics: PhysicsWorld;
  private readonly city: CityWorldHandle;
  private readonly springArm: SpringArm;
  private readonly scene: THREE.Object3D;
  private readonly callbacks: PlayerCallbacks;
  private baseHalfHeight = 0.54;
  private baseRadius = 0.36;

  constructor(options: {
    assets: AssetLoader;
    scene: THREE.Object3D;
    physics: PhysicsWorld;
    city: CityWorldHandle;
    springArm: SpringArm;
    callbacks: PlayerCallbacks;
    heroInstances: Map<HeroId, CharacterInstance>;
  }) {
    this.physics = options.physics;
    this.city = options.city;
    this.springArm = options.springArm;
    this.scene = options.scene;
    this.callbacks = options.callbacks;

    for (const [id, instance] of options.heroInstances) {
      const rig = new AnimationRig(instance);
      instance.root.visible = false;
      this.scene.add(instance.root);
      this.slots.set(id, { id, instance, rig });
    }

    const initial = this.slots.get('raj');
    if (!initial) throw new Error('Player requires the Raj hero instance');
    initial.instance.root.visible = true;
    this.applyHeroCapsule('raj');

    const centerY = this.pos.y + this.baseHalfHeight + this.baseRadius;
    this.handle = this.physics.createCharacterBody(this.pos.x, centerY, this.pos.z, this.baseRadius, this.baseHalfHeight);
    this.initialiseRig('raj', true);
  }

  private get moveset(): HeroMoveset {
    return this.ascended ? getAscendedMoveset(this.heroId) : MOVESETS[this.heroId];
  }

  /** Effective collision scale: Makad Singh form tier × Mahashakti ascension. */
  private scaleTarget(): number {
    return this.formScale * (this.ascended ? ascendScale(this.heroId) : 1);
  }

  private applyHeroCapsule(id: HeroId): void {
    const capsule = ASSETS[id].capsule;
    this.baseRadius = capsule.radius;
    this.baseHalfHeight = capsule.halfHeight;
  }

  setAscended(active: boolean): void {
    if (this.ascended === active) return;
    this.ascended = active;
    this.rebuildScale(true);
  }

  get lockTarget(): number | null {
    return this.hasLock ? this.lockTargetId : null;
  }

  get lockActive(): boolean {
    return this.hasLock;
  }

  get isDodging(): boolean {
    return this.dodging;
  }

  get isGuarding(): boolean {
    return this.guardActive;
  }

  get counterActive(): boolean {
    return this.counterTimer > 0;
  }

  get dodgeCooldown(): number {
    return this.dodgeCooldownLeft;
  }

  get guardHeldTime(): number {
    return this.guardTimer;
  }

  get visualScaleValue(): number {
    return this.visualScale;
  }

  setLockTarget(id: number | null, x = 0, z = 0): void {
    if (id === null) {
      this.hasLock = false;
      this.lockTargetId = null;
      return;
    }
    this.hasLock = true;
    this.lockTargetId = id;
    this.lockPoint.set(x, 0, z);
  }

  updateLockTarget(x: number, z: number): void {
    if (!this.hasLock) return;
    this.lockPoint.set(x, 0, z);
  }

  private rebuildScale(immediate: boolean): void {
    const scale = this.scaleTarget();
    const slot = this.slot;
    if (slot) {
      if (immediate) slot.instance.root.scale.setScalar(scale);
    }
    if (immediate) this.visualScale = scale;
    this.handle.collider = this.physics.rebuildCapsule(
      this.handle,
      this.pos.x,
      this.pos.y,
      this.pos.z,
      this.baseRadius * scale,
      this.baseHalfHeight * scale,
    );
  }

  private initialiseRig(id: HeroId, immediate: boolean): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    if (immediate) {
      this.heroId = id;
      slot.rig.play('Idle', 0.01);
      return;
    }
    slot.rig.play('Transform', 0.12, true, 1, 0.36);
  }

  get slot(): HeroSlot | null {
    return this.slots.get(this.heroId) ?? null;
  }

  get currentRig(): AnimationRig | null {
    return this.slot?.rig ?? null;
  }

  /** R14-2-T2: point the active rig's eye bones at a world-space target. */
  setFaceLookTarget(target: THREE.Vector3 | null): void {
    this.currentRig?.setLookTarget(target);
  }

  /** R14-2-T2: drive jaw visemes for a transformation catchphrase / callout. */
  speak(text: string, duration = 0.95): void {
    this.currentRig?.speak(text, duration);
  }

  /** R14-4: chapter crowd control (Asudhama petrify gaze / Nidrasur sleep flute). */
  applyChapterCrowdControl(kind: 'petrify' | 'sleep', seconds: number): void {
    this.crowdControlKind = kind;
    this.crowdControlTimer = Math.max(this.crowdControlTimer, Math.max(0.1, seconds));
    this.attackLock = 0;
    this.dashTimer = 0;
    this.velocity.set(0, this.velocity.y, 0);
  }

  get crowdControlled(): boolean {
    return this.crowdControlTimer > 0;
  }

  getChestPosition(out: THREE.Vector3): THREE.Vector3 {
    const height = ASSETS[this.heroId].height * this.scaleTarget();
    return out.set(this.pos.x, this.pos.y + height * 0.62, this.pos.z);
  }

  getFacing(out: THREE.Vector3): THREE.Vector3 {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  getCapsuleHeight(): number {
    return (this.baseHalfHeight + this.baseRadius) * 2 * this.scaleTarget();
  }

  getCapsuleRadius(): number {
    return this.baseRadius * this.scaleTarget();
  }

  setCinematic(value: boolean): void {
    this.cinematic = value;
    this.velocity.x = 0;
    this.velocity.z = 0;
  }

  teleport(x: number, y: number, z: number, yaw = Math.PI): void {
    this.pos.set(x, y, z);
    this.prevPos.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.prevYaw = yaw;
    this.grounded = true;
    this.prevGrounded = true;
    this.flying = false;
    this.formScale = 1;
    this.makadTier = 'normal';
    this.dashTimer = 0;
    this.dodgeTimer = 0;
    this.dodging = false;
    this.guardActive = false;
    this.counterTimer = 0;
    this.climbing = false;
    this.swimming = false;
    this.attackLock = 0;
    this.landSpring.value = 1;
    this.landSpring.velocity = 0;
    this.jumpKick = 0;
    this.leanPitch = 0;
    this.leanBank = 0;
    this.dead = false;
    this.deadTimer = 0;
    this.invuln = 1.0;
    const scale = this.scaleTarget();
    this.visualScale = scale;
    const r = this.baseRadius * scale;
    const hh = this.baseHalfHeight * scale;
    this.handle.body.setTranslation({ x, y: y + hh + r, z }, true);
    this.handle.body.setNextKinematicTranslation({ x, y: y + hh + r, z });
    const slot = this.slot;
    if (slot) slot.instance.root.scale.setScalar(scale);
    this.syncRoots();
  }

  resetForHero(heroId: HeroId, x: number, z: number): void {
    this.maxHp = FORM_HP[heroId];
    this.hp = this.maxHp;
    this.dead = false;
    this.deadTimer = 0;
    if (heroId !== this.heroId) {
      this.hideHero(this.heroId);
      this.heroId = heroId;
      this.applyHeroCapsule(heroId);
      this.showHero(heroId);
    }
    this.formScale = 1;
    this.makadTier = 'normal';
    this.flying = false;
    const scale = this.scaleTarget();
    this.visualScale = scale;
    for (const slot of this.slots.values()) slot.instance.root.scale.setScalar(scale);
    this.teleport(x, 0, z, Math.PI);
    this.initialiseRig(heroId, true);
    this.callbacks.onCameraSpec(heroId);
  }

  private hideHero(id: HeroId): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    slot.instance.root.visible = false;
    slot.rig.stopAll();
  }

  private showHero(id: HeroId): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    slot.instance.root.visible = true;
  }

  /** Avatar swap: keeps feet, velocity and momentum, rebuilds the Rapier capsule. */
  swapHero(nextId: HeroId): boolean {
    if (nextId === this.heroId) return false;
    const next = this.slots.get(nextId);
    if (!next || this.dead) return false;
    const oldId = this.heroId;
    this.hp = transferHp(this.hp, this.maxHp, nextId);
    this.maxHp = FORM_HP[nextId];
    this.hideHero(oldId);
    this.heroId = nextId;
    this.applyHeroCapsule(nextId);
    this.formScale = 1;
    this.makadTier = 'normal';
    this.flying = false;
    this.swimming = false;
    this.climbing = false;
    this.dashTimer = 0;
    this.dodgeTimer = 0;
    this.dodging = false;
    this.attackLock = 0;
    const scale = this.scaleTarget();
    this.visualScale = scale;
    next.instance.root.scale.setScalar(scale);
    this.showHero(nextId);
    this.handle.collider = this.physics.rebuildCapsule(
      this.handle,
      this.pos.x,
      this.pos.y,
      this.pos.z,
      this.baseRadius * scale,
      this.baseHalfHeight * scale,
    );
    const preserved = { vx: this.velocity.x, vy: this.velocity.y, vz: this.velocity.z, air: !this.grounded };
    this.velocity.set(preserved.vx, preserved.vy, preserved.vz);
    this.airJumpsLeft = Math.max(this.airJumpsLeft, this.moveset.movement.airJumps);
    this.invuln = Math.max(this.invuln, 0.45);
    this.initialiseRig(nextId, false);
    this.callbacks.onCameraSpec(nextId);
    this.callbacks.onTransform(oldId, nextId, this.pos);
    return true;
  }

  private rebuildForForm(scale: number): void {
    this.formScale = scale;
    const total = this.scaleTarget();
    this.handle.collider = this.physics.rebuildCapsule(
      this.handle,
      this.pos.x,
      this.pos.y,
      this.pos.z,
      this.baseRadius * total,
      this.baseHalfHeight * total,
    );
    this.callbacks.onFormChange(total);
  }

  private toggleForm(): void {
    if (this.heroId !== 'makad_singh') return;
    const next = nextMakadTier(this.makadTier);
    this.makadTier = next;
    const baseHeight = ASSETS.makad_singh.height;
    this.rebuildForForm(makadFormScale(next, baseHeight));
  }

  private toggleFlight(): void {
    if (this.heroId !== 'kaka') return;
    this.flying = !this.flying;
    if (this.flying) {
      this.velocity.y = Math.max(this.velocity.y, 1.4);
      this.airJumpsLeft = 0;
      this.dashTimer = 0;
    } else {
      this.velocity.y = Math.min(this.velocity.y, 0);
    }
    this.callbacks.onFlightChange(this.flying);
  }

  private tryStartJump(input: InputController): void {
    if (this.grounded || this.coyoteTimer > 0) {
      const movement = this.moveset.movement;
      this.velocity.y = movement.jumpVelocity;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.airJumpsLeft = movement.airJumps;
      this.pitch = 0;
      this.jumpKick = 1;
      this.callbacks.onJump(this.pos, false);
    } else if (this.airJumpsLeft > 0) {
      const movement = this.moveset.movement;
      this.velocity.y = movement.jumpVelocity * 0.94;
      this.airJumpsLeft -= 1;
      this.jumpBufferTimer = 0;
      this.jumpBufferTimer = 0;
      this.jumpKick = 1;
      this.callbacks.onJump(this.pos, true);
      if (input.isDown('jump')) {
        // second tap accepted; nothing further to schedule
      }
    }
  }

  private tryStartDash(fromTraversal: boolean): boolean {
    if (this.dead || this.cinematic) return false;
    if (this.dashCooldown > 0 || this.dashTimer > 0) return false;
    const traversal = this.moveset.traversal;
    if (fromTraversal && (traversal.kind === 'flight' || traversal.kind === 'form-toggle')) return false;
    const axis = this.currentInputAxis;
    computeDashVelocity(
      axis.x,
      axis.z,
      Math.sin(this.yaw),
      Math.cos(this.yaw),
      traversal.dashSpeed,
      _dashDir,
    );
    const len = Math.hypot(_dashDir.x, _dashDir.z);
    if (len > 0.001) _dashDir.multiplyScalar(1 / len);
    let speed = traversal.dashSpeed;
    let duration = traversal.dashDuration;
    if (this.heroId === 'naga' && traversal.waterBoost && this.inWater) {
      speed *= 1.6;
      duration *= 1.25;
    }
    if (this.formScale > 1.2) speed *= 0.86;
    if (this.formScale < 0.8) speed *= 1.12;
    this.dashTimer = duration;
    this.dashSpeed = speed;
    this.dashKind = traversal.kind;
    this.dashBreakPillars = traversal.breakPillars;
    this.dashWasAirborne = !this.grounded;
    this.dashCooldown = traversal.dashCooldown;
    this.velocity.x = _dashDir.x * speed;
    this.velocity.z = _dashDir.z * speed;
    if (!this.grounded) this.velocity.y = 0;
    this.facingDashYaw = Math.atan2(_dashDir.x, _dashDir.z);
    this.callbacks.onDash(traversal.kind, this.pos, _dashDir, duration);
    return true;
  }

  private currentInputAxis = { x: 0, z: 0 };
  private facingDashYaw = 0;

  playMoveAnimation(slot: MoveSlot, duration: number): void {
    const slotRig = this.slot?.rig;
    if (!slotRig) return;
    const move = this.moveset.moves[slot];
    const riposte = slot === 'attack1' && this.counterActive && slotRig.has('Counter');
    if (riposte) this.counterTimer = 0;
    const clip = riposte ? 'Counter' : slotRig.has(move.clip) ? move.clip : 'Attack1';
    slotRig.play(clip, riposte ? 0.035 : Math.min(0.085, duration * 0.2), true, 1, duration);
    this.attackLock = Math.max(this.attackLock, duration);
    this.state = 'attack';
  }

  /** CombatSystem-driven dash (bull charge, flame dash, dive bomb, chain zip). */
  startMoveDash(
    dirX: number,
    dirZ: number,
    speed: number,
    duration: number,
    breaksPillars: boolean,
    kind: TraversalSpec['kind'] = 'air-dash',
  ): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    _dashDir.set(dirX / len, 0, dirZ / len);
    this.dashTimer = Math.max(0.05, duration);
    this.dashSpeed = speed;
    this.dashKind = kind;
    this.dashBreakPillars = breaksPillars;
    this.dashWasAirborne = !this.grounded;
    this.facingDashYaw = Math.atan2(_dashDir.x, _dashDir.z);
    this.velocity.x = _dashDir.x * speed;
    this.velocity.z = _dashDir.z * speed;
    if (!this.grounded) this.velocity.y = 0;
  }

  launchUp(velocityY: number, dirX: number, dirZ: number, forwardSpeed: number): void {
    this.grounded = false;
    this.coyoteTimer = 0;
    this.jumpBufferTimer = 0;
    this.velocity.y = velocityY;
    this.velocity.x = dirX * forwardSpeed;
    this.velocity.z = dirZ * forwardSpeed;
    this.airJumpsLeft = 0;
  }

  startDive(dirX: number, dirZ: number, speed: number): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    this.grounded = false;
    this.velocity.x = (dirX / len) * speed;
    this.velocity.z = (dirZ / len) * speed;
    this.velocity.y = -21;
    this.facingDashYaw = Math.atan2(dirX, dirZ);
  }

  /** Mayur glide/flight burst: a short upward + forward wing surge. */
  private tryMayurBurst(): boolean {
    if (this.dead || this.cinematic) return false;
    if (this.dashCooldown > 0) return false;
    this.dashCooldown = this.moveset.traversal.dashCooldown;
    const axis = this.currentInputAxis;
    let dx = axis.x;
    let dz = axis.z;
    if (Math.hypot(dx, dz) < 0.05) {
      dx = Math.sin(this.yaw);
      dz = Math.cos(this.yaw);
    } else {
      const len = Math.hypot(dx, dz);
      dx /= len;
      dz /= len;
    }
    this.grounded = false;
    this.coyoteTimer = 0;
    this.velocity.x = dx * 11.5;
    this.velocity.z = dz * 11.5;
    this.velocity.y = Math.max(this.velocity.y, 7.4);
    this.airJumpsLeft = Math.max(this.airJumpsLeft, 1);
    this.dashTimer = 0;
    _dashDir.set(dx, 0, dz);
    this.callbacks.onDash(this.moveset.traversal.kind, this.pos, _dashDir, 0.25);
    return true;
  }

  /** Step-back dodge with a perfect-dodge window and counter-strike reward. */
  private tryDodge(): boolean {
    if (this.dead || this.cinematic || this.dodging || this.dodgeCooldownLeft > 0) return false;
    const axis = this.currentInputAxis;
    const back = dodgeDirection(axis.x, axis.z, Math.sin(this.yaw), Math.cos(this.yaw));
    this.dodgeDirX = back.x;
    this.dodgeDirZ = back.z;
    this.dodging = true;
    this.dodgeTimer = DODGE_DURATION;
    this.perfectDodgeWindow = PERFECT_DODGE_WINDOW;
    this.dodgeCooldownLeft = DODGE_COOLDOWN;
    this.attackLock = 0;
    this.guardActive = false;
    this.guardTimer = 0;
    this.velocity.x = back.x * DODGE_SPEED;
    this.velocity.z = back.z * DODGE_SPEED;
    if (!this.grounded) this.velocity.y = Math.max(this.velocity.y, 0);
    this.facingDashYaw = Math.atan2(-back.x, -back.z);
    this.callbacks.onDodge(this.pos, back.x, back.z);
    return true;
  }

  /**
   * Resolves an incoming strike against dodge i-frames, parry window and guard.
   * Called by CombatSystem before any damage is applied.
   */
  resolveDefense(damage: number): { outcome: 'dodged' | 'parry' | 'guarded' | 'hit'; damage: number; energyRefund: number } {
    const result = resolveIncomingHit({
      guarding: this.guardActive && this.grounded,
      guardHeldTime: this.guardTimer,
      dodging: this.dodging,
      dodgeWindowRemaining: this.perfectDodgeWindow,
      damage,
      counterActive: this.counterTimer > 0,
    });
    if (result.outcome === 'dodged') {
      this.perfectDodgeWindow = 0;
      this.counterTimer = Math.max(this.counterTimer, result.counterSeconds);
      this.invuln = Math.max(this.invuln, 0.3);
      this.velocity.multiplyScalar(0.35);
    } else if (result.outcome === 'parry') {
      this.guardTimer = 999;
      if (this.currentRig?.has('Parry')) {
        this.attackLock = 0;
        this.currentRig.play('Parry', 0.03, true);
      }
      this.counterTimer = Math.max(this.counterTimer, result.counterSeconds);
      this.invuln = Math.max(this.invuln, 0.35);
    }
    return { outcome: result.outcome, damage: result.damage, energyRefund: result.energyRefund };
  }

  /** Outgoing counter-strike multiplier while the counter window is open. */
  get counterDamageScale(): number {
    return counterDamageScale(this.counterTimer);
  }

  get airborne(): boolean {
    return !this.grounded;
  }

  getRoot(): THREE.Group | null {
    return this.slot?.instance.root ?? null;
  }

  takeDamage(amount: number, knockback: number, dirX: number, dirZ: number): boolean {
    if (this.dead || this.cinematic || this.invuln > 0) return false;
    this.invuln = HIT_INVULNERABILITY;
    return this.applyHpLoss(amount, knockback, dirX, dirZ);
  }

  /** Environmental drain (Bhasma steam weakness) — bypasses combat i-frames. */
  applyEnvironmentalDamage(amount: number): boolean {
    if (this.dead || amount <= 0) return false;
    return this.applyHpLoss(amount, 0, 0, 0);
  }

  private applyHpLoss(amount: number, knockback: number, dirX: number, dirZ: number): boolean {
    if (this.dead) return false;
    const applied = effectiveHit(this.hp, amount);
    if (applied === 0) return false;
    this.hp -= applied;
    this.hitTimer = 0.35;
    this.velocity.x += dirX * knockback;
    this.velocity.z += dirZ * knockback;
    if (knockback > 5 && this.grounded) this.velocity.y = 3.2;
    this.attackLock = 0;
    this.dashTimer = 0;
    const rig = this.slot?.rig;
    if (rig) rig.play('HitReact', 0.08, true, 1, 0.38);
    if (this.hp <= 0) {
      this.dead = true;
      this.deadTimer = 0;
      this.state = 'dead';
      if (rig) rig.play('Defeat', 0.16, true, 1, 1.4);
      this.callbacks.onDeath();
    } else {
      this.state = 'hit';
    }
    return true;
  }

  serialize(): Record<string, number | boolean | string> {
    return {
      heroId: this.heroId,
      state: this.state,
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      vx: this.velocity.x,
      vy: this.velocity.y,
      vz: this.velocity.z,
      grounded: this.grounded,
      flying: this.flying,
      formScale: this.formScale,
      hp: this.hp,
      maxHp: this.maxHp,
      inWater: this.inWater,
      dead: this.dead,
    };
  }

  fixedUpdate(dt: number, input: InputController): void {
    this.prevPos.copy(this.pos);
    this.prevYaw = this.yaw;

    if (this.dead) {
      this.deadTimer += dt;
      this.invuln = Math.max(0, this.invuln - dt);
      this.velocity.set(0, 0, 0);
      stepSpring(this.landSpring, 1, dt);
      this.jumpKick = decayImpulse(this.jumpKick, dt, 9);
      this.updateRigOnly(dt);
      this.updateBodyTranslation();
      return;
    }

    this.invuln = Math.max(0, this.invuln - dt);
    this.hitTimer = Math.max(0, this.hitTimer - dt);
    if (this.crowdControlTimer > 0) {
      this.crowdControlTimer = Math.max(0, this.crowdControlTimer - dt);
      if (this.crowdControlTimer <= 0) this.crowdControlKind = null;
    }
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.attackLock = Math.max(0, this.attackLock - dt);
    if (this.comboWindow > 0) this.comboWindow = Math.max(0, this.comboWindow - dt);
    this.dodgeCooldownLeft = Math.max(0, this.dodgeCooldownLeft - dt);
    if (this.counterTimer > 0) this.counterTimer = Math.max(0, this.counterTimer - dt);

    const movement = this.moveset.movement;
    const busy = this.cinematic || this.crowdControlTimer > 0;

    // Camera-relative movement basis (reused temp vectors).
    this.springArm.getBasis(_forward, _right);
    if (busy) {
      _axisScratch.x = 0;
      _axisScratch.y = 0;
    } else {
      input.getMoveAxisInto(_axisScratch);
    }
    const moveX = _axisScratch.x;
    const moveZ = _axisScratch.y;
    _moveDir.set(
      _forward.x * moveZ + _right.x * moveX,
      0,
      _forward.z * moveZ + _right.z * moveX,
    );
    const moving = _moveDir.lengthSq() > 0.01;
    if (moving) _moveDir.normalize();
    this.currentInputAxis.x = _moveDir.x;
    this.currentInputAxis.z = _moveDir.z;
    const wantSprint = !busy && input.isDown('sprint');

    // Guard / parry hold state.
    const guardHold = !busy && input.isDown('guard');
    if (guardHold) {
      if (!this.guardActive) {
        this.guardActive = true;
        this.guardTimer = 0;
        this.callbacks.onGuardStart(this.pos);
      }
      this.guardTimer += dt;
    } else {
      this.guardActive = false;
      this.guardTimer = 0;
    }

    // Hero-specific traversal toggles / edges.
    if (!busy) {
      if (input.takePressed('dodge')) this.tryDodge();
      if (input.takePressed('traversal')) {
        if (this.heroId === 'kaka') this.toggleFlight();
        else if (this.heroId === 'makad_singh') this.toggleForm();
        else if (this.heroId === 'mayur') {
          if (!this.tryMayurBurst()) this.tryStartDash(true);
        } else this.tryStartDash(true);
      }
      if (input.takePressed('dash')) {
        this.tryStartDash(false);
      }
      if (input.takePressed('jump')) this.jumpBufferTimer = 0.14;
    }
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    this.inWater = this.city.isInWater(this.pos.x, this.pos.z);
    this.swimming = this.heroId === 'naga' && this.inWater;
    this.callbacks.onWaterState(this.heroId, this.inWater);

    // Dodge timer / perfect-dodge window.
    if (this.dodging) {
      this.dodgeTimer -= dt;
      this.perfectDodgeWindow = Math.max(0, this.perfectDodgeWindow - dt);
      if (this.dodgeTimer <= 0) this.dodging = false;
    }

    // ---- Flight (Kaka) ----
    if (this.flying) {
      this.climbing = false;
      const speed = 11.5 * (wantSprint ? 1.2 : 1);
      const targetVx = _moveDir.x * speed;
      const targetVz = _moveDir.z * speed;
      this.velocity.x = damp(this.velocity.x, targetVx, 4.5, dt);
      this.velocity.z = damp(this.velocity.z, targetVz, 4.5, dt);
      const ascend = !busy && input.isDown('jump');
      const descend = !busy && input.isDown('sprint');
      let targetVy = 0;
      if (ascend) targetVy = 6.4;
      else if (descend) targetVy = -5.6;
      this.velocity.y = damp(this.velocity.y, targetVy, 5.5, dt);
      this.flightVy = this.velocity.y;
      this.grounded = false;
      this.airJumpsLeft = 0;
      this.coyoteTimer = 0;
      this.bank = damp(this.bank, -moveX * 0.5, 6, dt);
      this.pitch = damp(this.pitch, clamp(-this.velocity.y * 0.075, -0.5, 0.5), 6, dt);
      if (moving) this.yaw = dampAngle(this.yaw, Math.atan2(_moveDir.x, _moveDir.z), 9, dt);
      if (this.pos.y <= 0.02 && descend) {
        this.flying = false;
        this.callbacks.onFlightChange(false);
      }
    } else {
      // ---- Ground / air locomotion ----
      let maxSpeed = wantSprint && moving ? movement.sprintSpeed : movement.runSpeed;
      if (wantSprint && moving && this.heroId === 'mahi') maxSpeed = movement.sprintSpeed;
      if (this.heroId === 'naga') {
        maxSpeed *= nagaSwimSpeedMultiplier('naga', this.inWater, this.swimming);
      } else if (this.heroId === 'bhasma' && this.inWater) {
        maxSpeed *= bhasmaWaterMoveScale(true);
      }
      if (this.guardActive) maxSpeed *= 0.55;
      if (this.formScale > 1.4) maxSpeed *= 0.82;
      else if (this.formScale < 0.7) maxSpeed *= 1.22;
      if (this.attackLock > 0 && this.grounded) maxSpeed *= 0.3;

      const accel = this.grounded ? 42 : 17;
      const targetVx = moving ? _moveDir.x * maxSpeed : 0;
      const targetVz = moving ? _moveDir.z * maxSpeed : 0;
      if (this.dashTimer <= 0) {
        if (this.dodging) {
          const prog = clamp(this.dodgeTimer / DODGE_DURATION, 0, 1);
          const dodgeSpeed = DODGE_SPEED * (0.45 + 0.55 * prog);
          this.velocity.x = this.dodgeDirX * dodgeSpeed;
          this.velocity.z = this.dodgeDirZ * dodgeSpeed;
        } else {
          this.velocity.x = moveToward(this.velocity.x, targetVx, accel * dt);
          this.velocity.z = moveToward(this.velocity.z, targetVz, accel * dt);
        }
        if (this.grounded) {
          if (!this.climbing) this.velocity.y = 0;
        } else {
          this.velocity.y = Math.max(-32, this.velocity.y + this.physics.gravity * dt);
        }
      }

      // Glide (Mayur) and fire-jet hover (Bhasma) while holding jump.
      this.hovering = false;
      if (!this.grounded && !busy && this.velocity.y < 0) {
        if (movement.glide && input.isDown('jump')) {
          this.velocity.y = Math.max(this.velocity.y, -1.6);
        } else if (this.heroId === 'bhasma' && input.isDown('jump')) {
          this.velocity.y = Math.max(this.velocity.y, -1.15);
          this.hovering = true;
        }
      }

      // Makad Singh vertical wall climb on building / rooftop faces.
      this.climbing = false;
      if (this.heroId === 'makad_singh' && !busy) {
        const walls = this.city.climbWalls;
        for (let w = 0; w < walls.length; w++) {
          const wall = walls[w];
          const dx = wall.x - this.pos.x;
          const dz = wall.z - this.pos.z;
          const cs = Math.cos(wall.yaw);
          const sn = Math.sin(wall.yaw);
          const lx = dx * cs - dz * sn;
          const lz = dx * sn + dz * cs;
          if (Math.abs(lx) > wall.hx + 1.05 || Math.abs(lz) > wall.hz + 1.05) continue;
          if (this.pos.y >= wall.height - 0.1) continue;
          const towardX = dx / Math.max(0.01, Math.hypot(dx, dz));
          const towardZ = dz / Math.max(0.01, Math.hypot(dx, dz));
          const pressing = moving ? _moveDir.x * towardX + _moveDir.z * towardZ > 0.25 : false;
          if (input.isDown('jump') && pressing) {
            this.climbing = true;
            this.grounded = false;
            this.velocity.y = 4.8;
            this.velocity.x = _moveDir.x * 1.1;
            this.velocity.z = _moveDir.z * 1.1;
            if (this.pos.y >= wall.height - 0.35) {
              this.velocity.y = 3.6;
              this.velocity.x = towardX * 5.2;
              this.velocity.z = towardZ * 5.2;
              this.climbing = false;
            }
          }
          break;
        }
      }

      // Jump + double jump + coyote time + buffer.
      if (this.jumpBufferTimer > 0 && !busy) {
        if (this.grounded || this.coyoteTimer > 0) {
          this.tryStartJump(input);
        } else if (this.airJumpsLeft > 0) {
          this.tryStartJump(input);
        }
      }

      // Dash override.
      if (this.dashTimer > 0) {
        this.dashTimer -= dt;
        const progress = clamp(this.dashTimer / Math.max(0.01, this.moveset.traversal.dashDuration), 0, 1);
        const speed = this.dashSpeed * (0.55 + 0.45 * progress);
        this.velocity.x = _dashDir.x * speed;
        this.velocity.z = _dashDir.z * speed;
        if (this.dashWasAirborne) this.velocity.y = 0;
        this.yaw = dampAngle(this.yaw, this.facingDashYaw, 18, dt);
        if (this.dashBreakPillars) {
          this.city.breakPillarsNear(this.pos, 1.7, _dashDir, 7.5);
        }
      }

      // Target lock-on strafing: face the locked target instead of the move direction.
      if (this.hasLock && !this.dodging) {
        const lx = this.lockPoint.x - this.pos.x;
        const lz = this.lockPoint.z - this.pos.z;
        if (Math.hypot(lx, lz) > 0.15) {
          this.yaw = dampAngle(this.yaw, Math.atan2(lx, lz), 16, dt);
        }
      } else if (moving && this.dashTimer <= 0 && this.attackLock <= 0 && !this.dodging) {
        const targetYaw = Math.atan2(_moveDir.x, _moveDir.z);
        this.yaw = dampAngle(this.yaw, targetYaw, 14, dt);
      }
      if (this.dodging) {
        this.yaw = dampAngle(this.yaw, this.facingDashYaw, 16, dt);
      }
      this.pitch = damp(this.pitch, 0, 8, dt);
      this.bank = damp(this.bank, 0, 8, dt);
    }

    // Keep the visual root scale smoothly lerped toward the tier/ascension target.
    const targetScale = this.scaleTarget();
    this.visualScale = damp(this.visualScale, targetScale, 11, dt);
    if (Math.abs(this.visualScale - targetScale) < 0.004) this.visualScale = targetScale;

    // ---- Rapier KinematicCharacterController sweep ----
    const scale = targetScale;
    const radius = this.baseRadius * scale;
    const halfHeight = this.baseHalfHeight * scale;
    _rapierDelta.x = this.velocity.x * dt;
    _rapierDelta.y = this.velocity.y * dt;
    _rapierDelta.z = this.velocity.z * dt;
    this.handle.controller.computeColliderMovement(this.handle.collider, _rapierDelta);
    const computed = this.handle.controller.computedMovement();
    const wasGrounded = this.grounded;
    const fallSpeed = -this.velocity.y;
    this.pos.x += computed.x;
    this.pos.y += computed.y;
    this.pos.z += computed.z;

    const groundedNow = this.handle.controller.computedGrounded();
    this.grounded = groundedNow;
    if (groundedNow) {
      this.coyoteTimer = 0.12;
      if (!this.flying) {
        if (this.velocity.y < 0) this.velocity.y = 0;
        this.airJumpsLeft = movement.airJumps;
      }
      if (!wasGrounded && fallSpeed > 2.5) {
        this.callbacks.onLand(this.pos, fallSpeed);
        // Absorb the landing: squash into the knees, let the spring rebound.
        this.landSpring.value = 1 - clamp(fallSpeed * 0.011, 0.03, 0.14);
        this.landSpring.velocity = -clamp(fallSpeed * 0.02, 0, 0.45);
        if (this.currentRig?.has('Land') && !this.currentRig.playingOneShot && !this.guardActive && !this.dodging && this.dashTimer <= 0) {
          this.currentRig.play('Land', 0.038, true, 1, clamp(fallSpeed * 0.021, 0.12, 0.26));
        }
      }
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    this.prevGrounded = wasGrounded;

    // Keep the player inside the circular arena and above the void.
    const radial = Math.hypot(this.pos.x, this.pos.z);
    const maxRadial = this.city.arenaRadius - 0.55;
    if (radial > maxRadial) {
      const k = maxRadial / radial;
      this.pos.x *= k;
      this.pos.z *= k;
      const nx = this.pos.x / Math.max(0.001, maxRadial);
      const nz = this.pos.z / Math.max(0.001, maxRadial);
      const dot = this.velocity.x * nx + this.velocity.z * nz;
      if (dot > 0) {
        this.velocity.x -= nx * dot;
        this.velocity.z -= nz * dot;
      }
    }
    if (this.flying) this.pos.y = clamp(this.pos.y, 0, 16);
    if (this.pos.y < -3) {
      this.pos.set(this.city.playerStart.x, 0, this.city.playerStart.z);
      this.velocity.set(0, 0, 0);
    }

    this.updateBodyTranslation();
    this.updatePolishDynamics(dt);
    this.updateStateAndAnimation(dt, input);
  }

  /**
   * Weight and follow-through that is not baked into the clips: landing squash
   * rebound, jump stretch, speed lean and turn bank, in simulated time.
   */
  private updatePolishDynamics(dt: number): void {
    stepSpring(this.landSpring, 1, dt);
    this.jumpKick = decayImpulse(this.jumpKick, dt, 9);
    const yawRate = wrapAngle(this.yaw - this.prevYaw) / Math.max(dt, 0.001);
    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const movement = this.moveset.movement;
    const leanPitchTarget = this.grounded
      ? clamp(horizontalSpeed / Math.max(1, movement.sprintSpeed), 0, 1) * 0.085
      : clamp(-this.velocity.y * 0.011, -0.09, 0.11);
    const leanBankTarget = this.grounded ? clamp(-yawRate * 0.04, -0.15, 0.15) : 0;
    this.leanPitch = damp(this.leanPitch, leanPitchTarget, this.grounded ? 10 : 6, dt);
    this.leanBank = damp(this.leanBank, leanBankTarget, 8, dt);
  }

  private updateBodyTranslation(): void {
    const scale = this.scaleTarget();
    const radius = this.baseRadius * scale;
    const halfHeight = this.baseHalfHeight * scale;
    _nextTranslation.x = this.pos.x;
    _nextTranslation.y = this.pos.y + halfHeight + radius;
    _nextTranslation.z = this.pos.z;
    this.handle.body.setNextKinematicTranslation(_nextTranslation);
  }

  private updateStateAndAnimation(dt: number, input: InputController): void {
    const rig = this.currentRig;
    if (!rig) return;
    const movement = this.moveset.movement;
    const horizontalSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const sprinting = input.isDown('sprint') && horizontalSpeed > movement.runSpeed * 1.08;

    rig.setMotion(clamp(horizontalSpeed / Math.max(1, movement.runSpeed), 0, 1.8), clamp(this.velocity.y / 12, -1, 1));
    rig.update(dt);
    if (this.attackLock > 0 || rig.playingOneShot) {
      if (rig.clipName === 'Land' && (!this.grounded || this.dodging || this.guardActive || this.dashTimer > 0)) {
        // Landing recovery yields immediately to movement and defense.
      } else {
        this.state = rig.clipName === 'HitReact' ? 'hit' : rig.clipName === 'Land' || rig.clipName === 'Parry' ? 'idle' : 'attack';
        return;
      }
    }

    if (this.dead) {
      this.state = 'dead';
      return;
    }
    if (this.cinematic) {
      this.state = 'cinematic';
      rig.play('Idle', 0.2);
      return;
    }
    if (this.flying) {
      this.state = 'flight';
      rig.play(rig.has('Fly') ? 'Fly' : 'Jump', 0.18);
      return;
    }
    if (this.dodging || this.dashTimer > 0) {
      this.state = 'dash';
      const dashClip = this.heroId === 'kaka' && rig.has('DiveBomb') ? 'DiveBomb' : rig.has('Dash') ? 'Dash' : 'Jump';
      rig.play(dashClip, 0.1);
      return;
    }
    if (this.crowdControlTimer > 0) {
      this.state = 'hit';
      rig.play(this.crowdControlKind === 'petrify' ? 'HitReact' : 'Idle', 0.18);
      return;
    }
    if (this.hitTimer > 0) {
      this.state = 'hit';
      return;
    }
    if (this.climbing) {
      this.state = 'air';
      rig.play('Jump', 0.12);
      return;
    }
    if (this.swimming) {
      this.state = 'swim';
      rig.play(rig.has('Slither') ? 'Slither' : 'Run', 0.18, false, 1.25);
      return;
    }
    if (!this.grounded) {
      this.state = 'air';
      rig.play('Jump', 0.14);
      return;
    }
    if (this.guardActive) {
      this.state = 'idle';
      rig.play(rig.has('Guard') ? 'Guard' : 'Idle', 0.075);
      return;
    }
    if (horizontalSpeed > 0.4) {
      this.state = sprinting ? 'sprint' : 'run';
      const heroClip =
        this.heroId === 'naga' && rig.has('Slither')
          ? 'Slither'
          : this.heroId === 'makad_singh' && this.formScale < 0.7 && rig.has('Crawl')
            ? 'Crawl'
            : 'Run';
      const stride = clamp(horizontalSpeed / movement.runSpeed, 0.62, 1.6);
      rig.play(heroClip, 0.14, false, stride);
      return;
    }
    this.state = 'idle';
    rig.play('Idle', 0.22);
  }

  private updateRigOnly(dt: number): void {
    const rig = this.currentRig;
    if (rig) rig.update(dt);
  }

  private syncRoots(): void {
    const slot = this.slot;
    if (!slot) return;
    slot.instance.root.position.set(this.pos.x, this.pos.y, this.pos.z);
    slot.instance.root.rotation.set(0, this.yaw, 0);
  }

  /** Menu backdrop idle: animates the mixer without simulating movement. */
  menuIdle(dt: number): void {
    this.currentRig?.update(dt);
    this.syncRoots();
  }

  /** Render-time interpolation between the previous and current fixed steps. */
  syncRender(alpha: number): void {
    _renderPos.lerpVectors(this.prevPos, this.pos, clamp(alpha, 0, 1));
    _prevYawQuat.setFromAxisAngle(_upAxis, this.prevYaw);
    _curYawQuat.setFromAxisAngle(_upAxis, this.yaw);
    _interpQuat.copy(_prevYawQuat).slerp(_curYawQuat, clamp(alpha, 0, 1));
    for (const [id, slot] of this.slots) {
      if (!slot.instance.root.visible) continue;
      slot.instance.root.position.copy(_renderPos);
      if (id === this.heroId) {
        const stretchY = clamp(
          this.landSpring.value * (1 + 0.09 * this.jumpKick) * airStretch(this.grounded ? 0 : this.velocity.y),
          0.82,
          1.18,
        );
        const squash = squashFromHeightScale(stretchY);
        slot.instance.root.scale.set(
          this.visualScale * squash.xz,
          this.visualScale * squash.y,
          this.visualScale * squash.xz,
        );
        if (this.swimming) slot.instance.root.position.y -= 0.24;
        slot.instance.root.quaternion.copy(_interpQuat);
        const totalPitch = this.pitch + this.leanPitch;
        const totalBank = this.bank + this.leanBank;
        if (this.flying || Math.abs(totalPitch) > 0.01 || Math.abs(totalBank) > 0.01) {
          _pitchQ.setFromAxisAngle(_xAxis, totalPitch);
          _bankQ.setFromAxisAngle(_zAxis, totalBank);
          slot.instance.root.quaternion.multiply(_pitchQ).multiply(_bankQ);
        }
        if (this.flying) {
          slot.instance.root.position.y += Math.sin(performance.now() * 0.004) * 0.02;
        }
      }
    }
  }
}

export function createPlayer(options: {
  assets: AssetLoader;
  scene: THREE.Object3D;
  physics: PhysicsWorld;
  city: CityWorldHandle;
  springArm: SpringArm;
  callbacks: PlayerCallbacks;
  heroInstances: Map<HeroId, CharacterInstance>;
}): PlayerController {
  return new PlayerController(options);
}

export const PLAYER_FIXED_STEP = FIXED_STEP;
export type { GameAction };
