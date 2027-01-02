import { KavachTrial, STONES } from './KavachTrial';
import type { PhysicsWorld } from '../engine/PhysicsWorld';
import * as THREE from 'three/webgpu';
import type { AssetLoader, CharacterInstance } from '../engine/AssetLoader';
import { AnimationRig } from '../engine/AnimationRig';
import type { VfxManager } from '../vfx/VfxManager';
import type { CityWorldHandle } from './MysticCityBuilder';
import type { ElementId, HeroId } from '../assets/manifest';
import type { Damageable } from '../combat/CombatSystem';
import { clamp, dampAngle } from '../engine/MathUtil';
import {
  CAPTAIN_GUARD_BREAK_DAMAGE,
  QUESTS,
  SPEED_RING_COUNT,
  VILLAGER_COUNT,
  blitzScore,
  captainGuardBroken,
  collectRing,
  questMedal,
  startRingRun,
  tickRingRun,
  type QuestId,
  type QuestMedal,
  type RingRunState,
} from './QuestRules';

export interface SideQuestHooks {
  onToast(message: string, warn?: boolean): void;
  onSound(name: string, intensity?: number): void;
  onComplete(id: QuestId, medal: QuestMedal, score: number): void;
  onSpawnAmbush(x: number, z: number, count: number): number;
  countHostilesNear(x: number, z: number, radius: number): number;
  onCaptainStrike(x: number, z: number, radius: number, damage: number): void;
  onVillagerRescued?(freed: number, total: number): void;
}

export interface SideQuestSnapshot {
  activeQuest: QuestId | null;
  timeLeft: number;
  duration: number;
  progress: number;
  total: number;
  ringIndex: number;
  villagersFreed: number;
  captainActive: boolean;
  captainHp: number;
  captainMaxHp: number;
  captainGuard: number;
  captainGuardBroken: boolean;
  lastMedal: QuestMedal;
  completed: boolean;
}

type CaptainState = 'inactive' | 'patrol' | 'chase' | 'telegraph' | 'strike' | 'recover' | 'stagger' | 'dead';

const MAX_RINGS = SPEED_RING_COUNT;
const MAX_VILLAGERS = VILLAGER_COUNT;
const GUARD_COUNT = 4;
const LANTERN_COUNT = 10;
const VILLAGER_SPOTS: { x: number; z: number }[] = [
  { x: -2.6, z: 4.2 },
  { x: 11.2, z: 9.7 },
  { x: 2.8, z: -4.6 },
];

const _dummy = new THREE.Object3D();
const _zero = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001);

/**
 * Living-city side quests + ambient set dressing:
 *  - Rooftop Speed Rings (timed ring run for Kaka/Raj)
 *  - Villager Rescue (free trapped villagers after clearing the ambush)
 *  - Mini-Boss Bounty (roaming Demon Captain with a guard that only Heavy/Parry breaks)
 *  - Pillar Smash Blitz (timed destruction trial)
 * Also renders patrolling city guards and floating temple lanterns.
 */
export class SideQuestManager implements Damageable {
  readonly group = new THREE.Group();
  readonly targetId = 777;
  activeQuest: QuestId | null = null;
  timeLeft = 0;
  duration = 0;
  lastMedal: QuestMedal = 'none';
  completed = false;
  ringIndex = 0;
  villagersFreed = 0;
  captainActive = false;
  captainHp = 0;
  captainMaxHp = 240;
  captainGuard = 0;
  captainGuardBroken = false;

  private readonly assets: AssetLoader;
  private readonly scene: THREE.Object3D;
  private readonly city: CityWorldHandle;
  private readonly vfx: VfxManager;
  private readonly hooks: SideQuestHooks;
  private readonly owned: { dispose(): void }[] = [];
  private readonly ringPositions: THREE.Vector3[] = [];
  private readonly ringsCollected: boolean[] = [];
  private rings!: THREE.InstancedMesh;
  private ringMat!: THREE.MeshBasicMaterial;
  private villagerBodies!: THREE.InstancedMesh;
  private villagerHeads!: THREE.InstancedMesh;
  private readonly villagerFreedFlags: boolean[] = [];
  private guards!: THREE.InstancedMesh;
  private guardHeads!: THREE.InstancedMesh;
  private lanterns!: THREE.InstancedMesh;
  private lanternMat!: THREE.MeshBasicMaterial;
  private readonly captainPos = new THREE.Vector3(0, 0, -4);
  private captainRoot: THREE.Group | null = null;
  private captainRig: AnimationRig | null = null;
  private captainInstance: CharacterInstance | null = null;
  private captainState: CaptainState = 'inactive';
  private captainTimer = 0;
  private captainOrbit = 0;
  private captainYaw = 0;
  private elapsed = 0;
  private initialized = false;
  private readonly trial: KavachTrial;
  private ringRun: RingRunState | null = null;

  constructor(options: {
    assets: AssetLoader;
    scene: THREE.Object3D;
    city: CityWorldHandle;
    physics: PhysicsWorld;
    vfx: VfxManager;
    hooks: SideQuestHooks;
  }) {
    this.assets = options.assets;
    this.scene = options.scene;
    this.city = options.city;
    this.vfx = options.vfx;
    this.hooks = options.hooks;
    this.group.name = 'living_city';
    this.trial = new KavachTrial(options.physics);
    this.group.add(this.trial.group);
    this.scene.add(this.group);
  }

  private track<T extends { dispose(): void }>(res: T): T {
    this.owned.push(res);
    return res;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    this.buildRings();
    this.buildVillagers();
    this.buildAmbient();
    await this.ensureCaptainLoaded();
  }

  private buildRings(): void {
    const walls = this.city.climbWalls;
    for (let i = 0; i < MAX_RINGS; i++) {
      const wall = walls[i % Math.max(1, walls.length)];
      if (i < walls.length && wall) {
        this.ringPositions.push(new THREE.Vector3(wall.x, wall.height + 2.9, wall.z));
      } else if (i === walls.length) {
        this.ringPositions.push(new THREE.Vector3(0, 5.2, -12.2));
      } else {
        this.ringPositions.push(new THREE.Vector3((i - 4) * 2.4, 7.2 + (i % 2) * 1.2, 2.5));
      }
      this.ringsCollected.push(false);
    }
    const geo = this.track(new THREE.TorusGeometry(1.15, 0.11, 8, 28));
    this.ringMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x6fd8ff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.rings = new THREE.InstancedMesh(geo, this.ringMat, MAX_RINGS);
    this.rings.name = 'speed_rings';
    this.rings.frustumCulled = false;
    this.rings.visible = false;
    for (let i = 0; i < MAX_RINGS; i++) this.rings.setMatrixAt(i, _zero);
    this.rings.instanceMatrix.needsUpdate = true;
    this.group.add(this.rings);
  }

  private buildVillagers(): void {
    const bodyGeo = this.track(new THREE.CylinderGeometry(0.22, 0.36, 1.15, 8));
    const bodyMat = this.track(new THREE.MeshStandardMaterial({ color: 0xf0c27a, roughness: 0.85, metalness: 0.02, emissive: 0x3b2408, emissiveIntensity: 0.4 }));
    this.villagerBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, MAX_VILLAGERS);
    this.villagerBodies.name = 'villagers_body';
    this.villagerBodies.castShadow = false;
    this.villagerBodies.visible = false;
    const headGeo = this.track(new THREE.SphereGeometry(0.23, 10, 8));
    const headMat = this.track(new THREE.MeshStandardMaterial({ color: 0xd79a5e, roughness: 0.8, metalness: 0.04 }));
    this.villagerHeads = new THREE.InstancedMesh(headGeo, headMat, MAX_VILLAGERS);
    this.villagerHeads.name = 'villagers_head';
    this.villagerHeads.castShadow = false;
    this.villagerHeads.visible = false;
    for (let i = 0; i < MAX_VILLAGERS; i++) {
      this.villagerFreedFlags.push(false);
      this.villagerBodies.setMatrixAt(i, _zero);
      this.villagerHeads.setMatrixAt(i, _zero);
    }
    this.villagerBodies.instanceMatrix.needsUpdate = true;
    this.villagerHeads.instanceMatrix.needsUpdate = true;
    this.group.add(this.villagerBodies);
    this.group.add(this.villagerHeads);
  }

  private buildAmbient(): void {
    const guardBodyGeo = this.track(new THREE.CylinderGeometry(0.24, 0.32, 1.2, 8));
    const guardMat = this.track(new THREE.MeshStandardMaterial({ color: 0x5b6f9a, roughness: 0.7, metalness: 0.25, emissive: 0x101c2c, emissiveIntensity: 0.5 }));
    this.guards = new THREE.InstancedMesh(guardBodyGeo, guardMat, GUARD_COUNT);
    this.guards.name = 'city_guards';
    this.guards.castShadow = false;
    const headGeo = this.track(new THREE.SphereGeometry(0.2, 8, 6));
    const headMat = this.track(new THREE.MeshStandardMaterial({ color: 0xe0b37c, roughness: 0.8 }));
    this.guardHeads = new THREE.InstancedMesh(headGeo, headMat, GUARD_COUNT);
    this.guardHeads.name = 'city_guard_heads';
    this.group.add(this.guards);
    this.group.add(this.guardHeads);

    const lanternGeo = this.track(new THREE.SphereGeometry(0.22, 8, 6));
    this.lanternMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffb347,
        transparent: true,
        opacity: 0.92,
        toneMapped: false,
      }),
    );
    this.lanterns = new THREE.InstancedMesh(lanternGeo, this.lanternMat, LANTERN_COUNT);
    this.lanterns.name = 'floating_temple_lanterns';
    this.lanterns.frustumCulled = false;
    this.group.add(this.lanterns);
  }

  private async ensureCaptainLoaded(): Promise<void> {
    if (this.captainInstance) return;
    try {
      const instance = await this.assets.instantiateCharacterClone('demon_scout');
      const rig = new AnimationRig(instance);
      instance.root.visible = false;
      instance.root.scale.setScalar(1.72);
      this.group.add(instance.root);
      const auraGeo = this.track(new THREE.SphereGeometry(0.95, 10, 8));
      const auraMat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xb07cff,
          transparent: true,
          opacity: 0.3,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const aura = new THREE.Mesh(auraGeo, auraMat);
      aura.position.y = 0.95;
      aura.scale.set(0.9, 1.1, 0.9);
      aura.name = 'captain_aura';
      instance.root.add(aura);
      this.captainInstance = instance;
      this.captainRig = rig;
      this.captainRoot = instance.root;
    } catch (err) {
      console.warn('[SideQuestManager] captain load failed', err);
    }
  }

  startQuest(id: QuestId): boolean {
    if (!this.initialized) return false;
    this.cancelQuest();
    if (id === 'bounty' && !this.captainRoot) return false;
    this.activeQuest = id;
    if (id === 'kavach') this.trial.start();
    const def = QUESTS[id];
    this.duration = def.duration;
    this.timeLeft = def.duration;
    this.completed = false;
    this.lastMedal = 'none';
    this.ringRun = id === 'rings' ? startRingRun(MAX_RINGS, def.duration) : null;
    if (id === 'rings') {
      for (let i = 0; i < MAX_RINGS; i++) this.ringsCollected[i] = false;
      this.ringIndex = 0;
      this.rings.visible = true;
    } else {
      this.rings.visible = false;
    }
    if (id === 'rescue') {
      this.villagersFreed = 0;
      for (let i = 0; i < MAX_VILLAGERS; i++) this.villagerFreedFlags[i] = false;
      this.syncVillagers();
      this.hooks.onSpawnAmbush(0, 4, 3);
    } else {
      this.hideVillagers();
    }
    if (id === 'bounty') {
      this.captainActive = true;
      this.captainMaxHp = 240;
      this.captainHp = this.captainMaxHp;
      this.captainGuard = 100;
      this.captainGuardBroken = false;
      this.captainState = 'patrol';
      this.captainTimer = 0;
      this.captainOrbit = 0;
      this.captainPos.set(9.5, 0, -6.5);
      if (this.captainRoot) {
        this.captainRoot.visible = true;
        this.captainRoot.position.copy(this.captainPos);
      }
      if (this.captainRig) this.captainRig.play('Idle', 0.1);
    } else {
      this.deactivateCaptain();
    }
    this.hooks.onToast(id === 'kavach' ? def.objective : `Side quest: ${def.name}`);
    this.hooks.onSound('belt', 0.7);
    return true;
  }

  cancelQuest(): void {
    this.trial.stop();
    this.activeQuest = null;
    this.timeLeft = 0;
    this.ringRun = null;
    this.rings.visible = false;
    this.hideVillagers();
    this.deactivateCaptain();
  }

  private deactivateCaptain(): void {
    this.captainActive = false;
    this.captainState = 'inactive';
    if (this.captainRoot) this.captainRoot.visible = false;
  }

  private hideVillagers(): void {
    for (let i = 0; i < MAX_VILLAGERS; i++) {
      this.villagerBodies.setMatrixAt(i, _zero);
      this.villagerHeads.setMatrixAt(i, _zero);
    }
    this.villagerBodies.instanceMatrix.needsUpdate = true;
    this.villagerHeads.instanceMatrix.needsUpdate = true;
    this.villagerBodies.visible = false;
    this.villagerHeads.visible = false;
  }

  private syncVillagers(): void {
    const show = this.activeQuest === 'rescue';
    this.villagerBodies.visible = show;
    this.villagerHeads.visible = show;
    for (let i = 0; i < MAX_VILLAGERS; i++) {
      if (this.activeQuest !== 'rescue') {
        this.villagerBodies.setMatrixAt(i, _zero);
        this.villagerHeads.setMatrixAt(i, _zero);
        continue;
      }
      const spot = VILLAGER_SPOTS[i];
      const freed = this.villagerFreedFlags[i];
      const bob = freed ? 0 : Math.sin(this.elapsed * 4 + i) * 0.03;
      _dummy.position.set(spot.x, 0.62 + bob, spot.z);
      _dummy.rotation.set(0, i * 1.3, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.villagerBodies.setMatrixAt(i, _dummy.matrix);
      _dummy.position.set(spot.x, 1.42 + bob, spot.z);
      _dummy.updateMatrix();
      this.villagerHeads.setMatrixAt(i, _dummy.matrix);
    }
    this.villagerBodies.instanceMatrix.needsUpdate = true;
    this.villagerHeads.instanceMatrix.needsUpdate = true;
  }

  private complete(id: QuestId, scoreOverride?: number): void {
    this.completed = true;
    const medal = questMedal(true, this.timeLeft, this.duration);
    const score = scoreOverride ?? Math.round(Math.max(0, this.timeLeft) * 100);
    this.lastMedal = medal;
    const name = QUESTS[id].name;
    this.trial.stop();
    this.activeQuest = null;
    this.hooks.onComplete(id, medal, score);
    this.hooks.onToast(`${name} complete — ${medal.toUpperCase()} medal!`);
    this.hooks.onSound('quest', 0.9);
    this.rings.visible = false;
    this.hideVillagers();
    this.deactivateCaptain();
    this.ringRun = null;
  }

  private failActiveQuest(): void {
    if (!this.activeQuest) return;
    const name = QUESTS[this.activeQuest].name;
    this.trial.stop();
    this.activeQuest = null;
    this.timeLeft = 0;
    this.ringRun = null;
    this.rings.visible = false;
    this.hideVillagers();
    this.deactivateCaptain();
    this.hooks.onToast(`${name} failed — time up`, true);
    this.hooks.onSound('deny', 0.8);
  }

  private fixedUpdateRings(dt: number, playerPos: THREE.Vector3): void {
    let run = this.ringRun ?? startRingRun(MAX_RINGS, this.duration);
    run = tickRingRun(run, dt);
    this.ringRun = run;
    this.timeLeft = run.timeLeft;
    if (run.status === 'failed') {
      this.failActiveQuest();
      return;
    }
    if (run.status !== 'active') return;
    const ring = this.ringPositions[this.ringIndex];
    if (!ring) {
      this.complete('rings');
      return;
    }
    const dx = playerPos.x - ring.x;
    const dy = playerPos.y + 1.0 - ring.y;
    const dz = playerPos.z - ring.z;
    if (Math.hypot(dx, dy, dz) <= 2.0) {
      this.ringsCollected[this.ringIndex] = true;
      this.vfx.spawnShockwave(new THREE.Vector3(ring.x, Math.max(0.1, ring.y - 1.0), ring.z), 0x6fd8ff, 2.4, 0.4, 0, 0.4);
      this.vfx.spawnFlash(new THREE.Vector3(ring.x, ring.y, ring.z), 0x6fd8ff, 0.4, 1.8, 0.25);
      this.hooks.onSound('ui', 0.8);
      this.ringIndex += 1;
      run = collectRing(run);
      this.ringRun = run;
      this.timeLeft = run.timeLeft;
      if (run.status === 'completed' || this.ringIndex >= MAX_RINGS) this.complete('rings');
    }
  }

  fixedUpdate(dt: number, playerPos: THREE.Vector3, heroId: HeroId, grounded = false): void {
    this.elapsed += dt;
    this.updateAmbient();
    this.updateRingVisuals();
    this.updateCaptainVisuals(dt);
    void heroId;
    if (!this.activeQuest) return;
    if (this.activeQuest === 'rings') {
      this.fixedUpdateRings(dt, playerPos);
      return;
    }
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.failActiveQuest();
      return;
    }
    switch (this.activeQuest) {
      case 'kavach': {
        if (this.trial.step(playerPos, grounded, this.elapsed)) {
          this.vfx.spawnShockwave(playerPos.clone(), 0xffcc54, 1.6, 0.35, 0, 0.32);
          this.hooks.onSound('quest', 0.6);
          if (this.trial.progress === STONES.length) this.complete('kavach');
        }
        break;
      }
      case 'rescue': {
        for (let i = 0; i < MAX_VILLAGERS; i++) {
          if (this.villagerFreedFlags[i]) continue;
          const spot = VILLAGER_SPOTS[i];
          const d = Math.hypot(playerPos.x - spot.x, playerPos.z - spot.z);
          if (d > 2.1) continue;
          if (this.hooks.countHostilesNear(spot.x, spot.z, 7.5) > 0) continue;
          this.villagerFreedFlags[i] = true;
          this.villagersFreed += 1;
          this.vfx.spawnShockwave(new THREE.Vector3(spot.x, 0, spot.z), 0xffdf70, 2.2, 0.4, 0, 0.4);
          this.vfx.spawnParticles(new THREE.Vector3(spot.x, 0, spot.z), 0xffdf70, 14, 5, 0.5, 0.7);
          this.hooks.onVillagerRescued?.(this.villagersFreed, MAX_VILLAGERS);
          this.hooks.onSound('quest', 0.6);
          if (this.villagersFreed >= MAX_VILLAGERS) this.complete('rescue');
        }
        this.syncVillagers();
        break;
      }
      case 'bounty': {
        this.updateCaptainAI(dt, playerPos);
        break;
      }
      case 'blitz': {
        const p = this.city.getPillarStates();
        if (p.broken >= p.total && p.total > 0) {
          this.complete('blitz', blitzScore(p.broken, p.total, this.timeLeft));
        }
        break;
      }
    }
  }

  private updateRingVisuals(): void {
    if (!this.rings.visible) return;
    for (let i = 0; i < MAX_RINGS; i++) {
      if (this.ringsCollected[i]) {
        this.rings.setMatrixAt(i, _zero);
        continue;
      }
      const p = this.ringPositions[i];
      const active = i === this.ringIndex;
      const pulse = active ? 1 + Math.sin(this.elapsed * 5) * 0.1 : 0.86;
      _dummy.position.set(p.x, p.y + Math.sin(this.elapsed * 2 + i) * 0.12, p.z);
      _dummy.rotation.set(0, this.elapsed * (active ? 1.5 : 0.6) + i, active ? Math.PI / 2 : 0.2);
      _dummy.scale.setScalar(pulse);
      _dummy.updateMatrix();
      this.rings.setMatrixAt(i, _dummy.matrix);
    }
    this.ringMat.color.setHex(0x6fd8ff);
    this.rings.instanceMatrix.needsUpdate = true;
  }

  private updateAmbient(): void {
    // Patrolling city guards (subtle, around the outer plaza).
    for (let i = 0; i < GUARD_COUNT; i++) {
      const a = this.elapsed * 0.11 + (i / GUARD_COUNT) * Math.PI * 2;
      const r = 19.2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const yaw = -a + Math.PI / 2;
      _dummy.position.set(x, 0.65 + Math.abs(Math.sin(this.elapsed * 5 + i)) * 0.04, z);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.guards.setMatrixAt(i, _dummy.matrix);
      _dummy.position.set(x, 1.48, z);
      _dummy.updateMatrix();
      this.guardHeads.setMatrixAt(i, _dummy.matrix);
    }
    this.guards.instanceMatrix.needsUpdate = true;
    this.guardHeads.instanceMatrix.needsUpdate = true;

    // Floating temple lanterns drifting around the spire and kund.
    for (let i = 0; i < LANTERN_COUNT; i++) {
      const a = (i / LANTERN_COUNT) * Math.PI * 2 + this.elapsed * 0.09;
      const r = i < 6 ? 13.5 + Math.sin(i * 2.1) * 2.2 : 18.5 + Math.cos(i) * 2.4;
      const x = Math.cos(a) * r;
      const z = (i < 6 ? -15 : 3) + Math.sin(a) * (i < 6 ? 4.5 : 7.5);
      const y = 4.6 + Math.sin(this.elapsed * 0.9 + i * 1.4) * 0.75 + (i % 3) * 0.6;
      _dummy.position.set(x, y, z);
      _dummy.rotation.set(this.elapsed * 0.4 + i, this.elapsed * 0.3, 0);
      _dummy.scale.set(1, 1.25, 1);
      _dummy.updateMatrix();
      this.lanterns.setMatrixAt(i, _dummy.matrix);
    }
    this.lanterns.instanceMatrix.needsUpdate = true;
    const flicker = 0.75 + Math.sin(this.elapsed * 6.3) * 0.12 + Math.sin(this.elapsed * 11.7) * 0.06;
    this.lanternMat.opacity = clamp(flicker, 0.4, 1);
  }

  private updateCaptainVisuals(dt: number): void {
    const root = this.captainRoot;
    const rig = this.captainRig;
    if (!root || !rig) return;
    if (!this.captainActive) {
      root.visible = false;
      return;
    }
    root.visible = true;
    root.position.set(this.captainPos.x, this.captainPos.y, this.captainPos.z);
    root.rotation.set(0, this.captainYaw, 0);
    if (this.captainState === 'dead') {
      this.captainTimer -= dt;
      const t = clamp(1 - Math.max(0, this.captainTimer) / 1.2, 0, 1);
      root.scale.setScalar(1.72 * (1 - t * 0.8));
    }
    rig.update(dt);
  }

  private updateCaptainAI(dt: number, playerPos: THREE.Vector3): void {
    if (!this.captainActive || this.captainState === 'dead') return;
    const dx = playerPos.x - this.captainPos.x;
    const dz = playerPos.z - this.captainPos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const dirX = dx / dist;
    const dirZ = dz / dist;
    const rig = this.captainRig;
    if (this.captainState === 'stagger') {
      this.captainTimer -= dt;
      if (this.captainTimer <= 0) this.captainState = 'chase';
      return;
    }
    if (this.captainState === 'telegraph') {
      this.captainTimer -= dt;
      this.captainYaw = dampAngle(this.captainYaw, Math.atan2(dirX, dirZ), 10, dt);
      if (this.captainTimer <= 0) {
        this.captainState = 'strike';
        this.captainTimer = 0.22;
        this.hooks.onCaptainStrike(this.captainPos.x, this.captainPos.z, 3.3, 15);
        this.vfx.spawnShockwave(this.captainPos, 0xb07cff, 3.3, 0.35, 0, 0.35);
        this.hooks.onSound('heavy', 0.7);
      }
      return;
    }
    if (this.captainState === 'strike' || this.captainState === 'recover') {
      this.captainTimer -= dt;
      if (this.captainTimer <= 0) this.captainState = 'chase';
      return;
    }
    if (dist < 15) {
      this.captainState = 'chase';
      this.captainYaw = dampAngle(this.captainYaw, Math.atan2(dirX, dirZ), 8, dt);
      if (dist > 2.5) {
        this.captainPos.x += dirX * 4.7 * dt;
        this.captainPos.z += dirZ * 4.7 * dt;
        if (rig) rig.play('Run', 0.2, false, 1.15);
      } else {
        this.captainState = 'telegraph';
        this.captainTimer = 0.72;
        if (rig) rig.play('Attack1', 0.1, true, 1, 0.72);
        this.vfx.spawnTelegraph(this.captainPos, 3.3, 0.72, 0xb07cff);
      }
    } else {
      this.captainState = 'patrol';
      this.captainOrbit += dt * 0.5;
      const tx = Math.cos(this.captainOrbit) * 6.5;
      const tz = -4 + Math.sin(this.captainOrbit) * 6.5;
      const mdx = tx - this.captainPos.x;
      const mdz = tz - this.captainPos.z;
      const md = Math.hypot(mdx, mdz);
      if (md > 0.2) {
        this.captainPos.x += (mdx / md) * 2.2 * dt;
        this.captainPos.z += (mdz / md) * 2.2 * dt;
        this.captainYaw = dampAngle(this.captainYaw, Math.atan2(mdx, mdz), 6, dt);
        if (rig) rig.play('Run', 0.25, false, 0.8);
      } else if (rig) {
        rig.play('Idle', 0.25);
      }
    }
    const radial = Math.hypot(this.captainPos.x, this.captainPos.z);
    const maxR = this.city.arenaRadius - 2.0;
    if (radial > maxR) {
      const k = maxR / radial;
      this.captainPos.x *= k;
      this.captainPos.z *= k;
    }
  }

  /** Breaks the Captain's guard when the player parries his strike. */
  parryCaptain(): void {
    if (!this.captainActive || this.captainState === 'dead' || this.captainGuardBroken) return;
    this.captainGuard = 0;
    this.captainGuardBroken = true;
    this.captainState = 'stagger';
    this.captainTimer = 1.5;
    this.hooks.onToast('Demon Captain guard broken!');
    this.vfx.spawnShockwave(this.captainPos, 0xffe27a, 4.0, 0.45, 0, 0.4);
  }

  // ---------- Damageable (Mini-Boss Bounty Captain) ----------
  get targetKind(): 'enemy' | 'boss' | 'dummy' {
    return 'enemy';
  }

  get alive(): boolean {
    return this.captainActive && this.captainHp > 0 && this.activeQuest === 'bounty';
  }

  get position(): THREE.Vector3 {
    return this.captainPos;
  }

  get radius(): number {
    return 0.78;
  }

  get height(): number {
    return 3.0;
  }

  get weakness(): ElementId {
    return 'light';
  }

  appendTargets(out: Damageable[]): void {
    if (this.alive) out.push(this);
  }

  applyMindControl(): boolean {
    return false;
  }

  takeDamage(
    amount: number,
    _element: ElementId,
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
  ): { applied: number; killed: boolean } {
    if (!this.alive) return { applied: 0, killed: false };
    let applied = amount;
    if (!this.captainGuardBroken) {
      if (captainGuardBroken(this.captainGuard, amount, opts.heavy, false)) {
        this.captainGuard = 0;
        this.captainGuardBroken = true;
        this.captainState = 'stagger';
        this.captainTimer = 1.4;
        this.hooks.onToast('Guard broken! Heavy hits and parries shatter it');
        this.vfx.spawnShockwave(this.captainPos, 0xffe27a, 3.6, 0.42, 0, 0.4);
        applied = Math.max(1, Math.round(amount * 0.8));
      } else {
        this.captainGuard = Math.max(0, this.captainGuard - amount * 0.45);
        applied = Math.max(1, Math.round(amount * 0.35));
        this.vfx.spawnGuardShield(this.captainPos, 0xb07cff, 1.9);
        if (this.captainGuard <= 0) {
          this.captainGuardBroken = true;
          this.captainState = 'stagger';
          this.captainTimer = 1.4;
        }
      }
    }
    this.captainHp = Math.max(0, this.captainHp - applied);
    this.captainPos.x += opts.knockbackX * 0.06;
    this.captainPos.z += opts.knockbackZ * 0.06;
    if (this.captainHp <= 0) {
      this.captainState = 'dead';
      this.captainTimer = 1.2;
      if (this.captainRig) this.captainRig.play('Defeat', 0.12, true, 1, 1.2);
      this.complete('bounty', Math.round(CAPTAIN_GUARD_BREAK_DAMAGE * 10 + Math.max(0, this.timeLeft) * 80));
      return { applied, killed: true };
    }
    if (opts.stun > 0.5 && this.captainState !== 'stagger') {
      this.captainState = 'stagger';
      this.captainTimer = Math.min(0.8, opts.stun * 0.4);
    }
    return { applied, killed: false };
  }

  syncRender(_alpha: number, _dtReal: number): void {
    // Visual transforms are written directly in fixedUpdate-driven helpers.
  }

  getSnapshot(): SideQuestSnapshot {
    const pillarStates = this.city.getPillarStates();
    let progress = 0;
    let total = 1;
    if (this.activeQuest === 'rings') {
      progress = this.ringIndex;
      total = MAX_RINGS;
    } else if (this.activeQuest === 'rescue') {
      progress = this.villagersFreed;
      total = MAX_VILLAGERS;
    } else if (this.activeQuest === 'bounty') {
      progress = Math.max(0, Math.round(this.captainMaxHp - this.captainHp));
      total = this.captainMaxHp;
    } else if (this.activeQuest === 'kavach') {
      progress = this.trial.progress;
      total = STONES.length;
    } else if (this.activeQuest === 'blitz') {
      progress = pillarStates.broken;
      total = pillarStates.total;
    }
    return {
      activeQuest: this.activeQuest,
      timeLeft: Number(Math.max(0, this.timeLeft).toFixed(2)),
      duration: this.duration,
      progress,
      total,
      ringIndex: this.ringIndex,
      villagersFreed: this.villagersFreed,
      captainActive: this.captainActive,
      captainHp: Math.round(this.captainHp),
      captainMaxHp: this.captainMaxHp,
      captainGuard: Math.round(this.captainGuard),
      captainGuardBroken: this.captainGuardBroken,
      lastMedal: this.lastMedal,
      completed: this.completed,
    };
  }

  dispose(): void {
    this.trial.dispose();
    this.group.removeFromParent();
    for (const res of this.owned) res.dispose();
    this.owned.length = 0;
  }
}
