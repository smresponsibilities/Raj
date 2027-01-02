import * as THREE from 'three/webgpu';
import { float } from 'three/tsl';
import { clamp, easeOutCubic, easeOutQuad } from '../engine/MathUtil';
import { DecalPool } from './DecalPool';
import type { DecalKind } from './decalRules';
import { SOFT_PARTICLE_FADE_METERS } from './softParticleRules';
import { softParticles } from './softParticles';

const MAX_PARTICLES = 240;
const MAX_RINGS = 24;
const MAX_FLASHES = 12;
const MAX_TELEGRAPHS = 16;
const MAX_SLASHES = 12;
const MAX_BEAMS = 4;
const MAX_SPIKES = 40;
const AURA_RUNES = 5;
const TRAIL_SEGMENTS = 18;
const TRAIL_COUNT = 4;

interface RingFx {
  active: boolean;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  time: number;
  delay: number;
  duration: number;
  startRadius: number;
  endRadius: number;
  follow: THREE.Object3D | null;
  offset: THREE.Vector3;
}

interface FlashFx {
  active: boolean;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  time: number;
  duration: number;
  startScale: number;
  endScale: number;
}

interface SlashFx {
  active: boolean;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  time: number;
  duration: number;
  radius: number;
}

interface BeamFx {
  active: boolean;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  time: number;
  duration: number;
  length: number;
  width: number;
}

interface TelegraphFx {
  active: boolean;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  time: number;
  duration: number;
  radius: number;
}

interface TrailRuntime {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshBasicMaterial;
  positions: Float32Array;
  anchor: THREE.Object3D | null;
  offset: THREE.Vector3;
  width: number;
  active: boolean;
  points: number;
  history: Float32Array;
  lastPos: THREE.Vector3;
}

const _dummy = new THREE.Object3D();
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _mid = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

/**
 * Pooled combat VFX: zero runtime allocations (all meshes, materials, particle
 * slots, ribbon buffers built once at init). Covers transformation flash + dual
 * shockwave rings, bone-attached ribbon trails, instanced elemental particles,
 * telegraph rings, beams, slashes, camera shake and 45ms hitstop signaling.
 */
export class VfxManager {
  readonly group = new THREE.Group();
  readonly decals: DecalPool;
  private rings: RingFx[] = [];
  private flashes: FlashFx[] = [];
  private slashes: SlashFx[] = [];
  private beams: BeamFx[] = [];
  private telegraphs: TelegraphFx[] = [];
  private trails: TrailRuntime[] = [];

  private spikes!: THREE.InstancedMesh;
  private spikeMat!: THREE.MeshBasicMaterial;
  private spikeLife = new Float32Array(MAX_SPIKES);
  private spikeMax = new Float32Array(MAX_SPIKES);
  private spikeX = new Float32Array(MAX_SPIKES);
  private spikeY = new Float32Array(MAX_SPIKES);
  private spikeZ = new Float32Array(MAX_SPIKES);
  private spikeScale = new Float32Array(MAX_SPIKES);
  private spikeYaw = new Float32Array(MAX_SPIKES);
  private spikeCursor = 0;
  private spikesActive = 0;

  private auraGroup = new THREE.Group();
  private auraRing!: THREE.Mesh;
  private auraRingMat!: THREE.MeshBasicMaterial;
  private auraRunes!: THREE.InstancedMesh;
  private auraRuneMat!: THREE.MeshBasicMaterial;
  private auraAnchor: THREE.Object3D | null = null;
  private auraActive = false;
  private auraColor = 0xffd166;
  private auraElapsed = 0;

  // R14-4: 2-layer Yantra transformation VFX pool (lotus gear ring + pentagon
  // avatar spinner + crimson lightning silhouette + red-gold liquid wipe).
  private yantraGroup = new THREE.Group();
  private yantraPetals: THREE.Mesh[] = [];
  private yantraPentagon: THREE.Mesh | null = null;
  private yantraLightning: THREE.Mesh[] = [];
  private yantraWipe: THREE.Mesh | null = null;
  private yantraWipeMat: THREE.MeshBasicMaterial | null = null;
  private yantraActive = false;
  private yantraTime = 0;
  private yantraDuration = 1.15;

  private particles!: THREE.InstancedMesh;
  private particleMatBasic!: THREE.MeshBasicMaterial;
  private particleMatSoft: THREE.MeshBasicNodeMaterial | null = null;
  private softParticlesOn = false;
  private pPos = new Float32Array(MAX_PARTICLES * 3);
  private pVel = new Float32Array(MAX_PARTICLES * 3);
  private pLife = new Float32Array(MAX_PARTICLES);
  private pMaxLife = new Float32Array(MAX_PARTICLES);
  private pSize = new Float32Array(MAX_PARTICLES);
  private pGravity = new Float32Array(MAX_PARTICLES);
  private pActive = new Uint8Array(MAX_PARTICLES);
  private particleCursor = 0;
  private particlesActive = 0;

  private ringGeo!: THREE.RingGeometry;
  private flashGeo!: THREE.IcosahedronGeometry;
  private slashGeo!: THREE.RingGeometry;
  private beamGeo!: THREE.CylinderGeometry;
  private particleGeo!: THREE.OctahedronGeometry;
  private owned: { dispose(): void }[] = [];

  private trauma = 0;
  private shakeSeed = 0;
  private biasX = 0;
  private biasZ = 0;
  private elapsed = 0;

  constructor(parent: THREE.Object3D) {
    this.group.name = 'vfx_pool';
    this.group.frustumCulled = false;
    parent.add(this.group);
    this.decals = new DecalPool(parent);
    this.buildPools();
  }

  private track<T extends { dispose(): void }>(res: T): T {
    this.owned.push(res);
    return res;
  }

  private buildPools(): void {
    this.ringGeo = this.track(new THREE.RingGeometry(0.82, 1, 48));
    this.flashGeo = this.track(new THREE.IcosahedronGeometry(1, 1));
    const slashArc = (Math.PI * 2 * 105) / 360;
    this.slashGeo = this.track(new THREE.RingGeometry(0.45, 1, 24, 1, -slashArc / 2, slashArc));
    this.beamGeo = this.track(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true));
    this.particleGeo = this.track(new THREE.OctahedronGeometry(0.09, 0));

    for (let i = 0; i < MAX_RINGS; i++) {
      const material = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      const mesh = new THREE.Mesh(this.ringGeo, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.rings.push({
        active: false,
        mesh,
        material,
        time: 0,
        delay: 0,
        duration: 0.45,
        startRadius: 0.4,
        endRadius: 4,
        follow: null,
        offset: new THREE.Vector3(),
      });
    }

    for (let i = 0; i < MAX_FLASHES; i++) {
      const material = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const mesh = new THREE.Mesh(this.flashGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.flashes.push({ active: false, mesh, material, time: 0, duration: 0.3, startScale: 0.6, endScale: 3 });
    }

    for (let i = 0; i < MAX_SLASHES; i++) {
      const material = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      const mesh = new THREE.Mesh(this.slashGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.slashes.push({ active: false, mesh, material, time: 0, duration: 0.24, radius: 3 });
    }

    for (let i = 0; i < MAX_BEAMS; i++) {
      const material = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.8,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      const mesh = new THREE.Mesh(this.beamGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.beams.push({ active: false, mesh, material, time: 0, duration: 0.4, length: 10, width: 1 });
    }

    for (let i = 0; i < MAX_TELEGRAPHS; i++) {
      const material = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xff4f6d,
          transparent: true,
          opacity: 0.7,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      const mesh = new THREE.Mesh(this.ringGeo, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.08;
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.telegraphs.push({ active: false, mesh, material, time: 0, duration: 1, radius: 3 });
    }

    const particleMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.particleMatBasic = particleMat;
    this.particles = new THREE.InstancedMesh(this.particleGeo, particleMat, MAX_PARTICLES);
    this.particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particles.frustumCulled = false;
    this.particles.visible = false;
    const color = new THREE.Color(0xffffff);
    _dummy.position.set(0, -100, 0);
    _dummy.scale.setScalar(0.001);
    _dummy.updateMatrix();
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.setMatrixAt(i, _dummy.matrix);
      this.particles.setColorAt(i, color);
    }
    this.particles.instanceMatrix.needsUpdate = true;
    if (this.particles.instanceColor) this.particles.instanceColor.needsUpdate = true;
    this.group.add(this.particles);

    for (let t = 0; t < TRAIL_COUNT; t++) {
      const positions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
      const geometry = this.track(new THREE.BufferGeometry());
      const attr = new THREE.BufferAttribute(positions, 3);
      attr.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', attr);
      const indices: number[] = [];
      for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      geometry.setIndex(indices);
      geometry.setDrawRange(0, 0);
      const material = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.7,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      const mesh = new THREE.Mesh(geometry, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.trails.push({
        mesh,
        geometry,
        material,
        positions,
        anchor: null,
        offset: new THREE.Vector3(),
        width: 0.16,
        active: false,
        points: 0,
        history: new Float32Array(TRAIL_SEGMENTS * 3),
        lastPos: new THREE.Vector3(),
      });
    }

    // Ground spikes (Mahi tectonic shockwaves / ascended spikes share one instanced pool).
    const spikeGeo = this.track(new THREE.ConeGeometry(0.24, 1.35, 5));
    this.spikeMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
        toneMapped: false,
      }),
    );
    this.spikes = new THREE.InstancedMesh(spikeGeo, this.spikeMat, MAX_SPIKES);
    this.spikes.name = 'earth_spikes';
    this.spikes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.spikes.frustumCulled = false;
    this.spikes.visible = false;
    const spikeColor = new THREE.Color(0xffffff);
    _dummy.position.set(0, -100, 0);
    _dummy.scale.setScalar(0.001);
    _dummy.updateMatrix();
    for (let i = 0; i < MAX_SPIKES; i++) {
      this.spikes.setMatrixAt(i, _dummy.matrix);
      this.spikes.setColorAt(i, spikeColor);
    }
    this.spikes.instanceMatrix.needsUpdate = true;
    if (this.spikes.instanceColor) this.spikes.instanceColor.needsUpdate = true;
    this.group.add(this.spikes);

    // Ascended (Mahashakti) aura: orbiting energy runes + halo ring.
    this.auraGroup.name = 'ascended_aura';
    this.auraGroup.visible = false;
    const ringGeo = this.track(new THREE.TorusGeometry(1.05, 0.035, 6, 36));
    this.auraRingMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.auraRing = new THREE.Mesh(ringGeo, this.auraRingMat);
    this.auraRing.rotation.x = Math.PI / 2;
    this.auraGroup.add(this.auraRing);
    const runeGeo = this.track(new THREE.OctahedronGeometry(0.16, 0));
    this.auraRuneMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.auraRunes = new THREE.InstancedMesh(runeGeo, this.auraRuneMat, AURA_RUNES);
    this.auraRunes.frustumCulled = false;
    for (let i = 0; i < AURA_RUNES; i++) {
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.auraRunes.setMatrixAt(i, _dummy.matrix);
    }
    this.auraRunes.instanceMatrix.needsUpdate = true;
    this.auraGroup.add(this.auraRunes);
    this.group.add(this.auraGroup);

    // -------- R14-4 2-layer Yantra transformation rig --------
    this.yantraGroup.name = 'yantra_2layer_transform';
    this.yantraGroup.visible = false;
    const petalGeo = this.track(new THREE.PlaneGeometry(0.52, 1.45));
    const goldMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xf5c84b, transparent: true, opacity: 0.92, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }),
    );
    const blackMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0x17121f, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }),
    );
    const gearGeo = this.track(new THREE.TorusGeometry(1.6, 0.075, 6, 30));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, i % 2 === 0 ? goldMat : blackMat);
      petal.position.set(Math.cos(a) * 1.25, 0.1, Math.sin(a) * 1.25);
      petal.rotation.set(-Math.PI / 2, 0, a + Math.PI / 2);
      petal.frustumCulled = false;
      this.yantraGroup.add(petal);
      this.yantraPetals.push(petal);
    }
    const gear = new THREE.Mesh(gearGeo, goldMat);
    gear.rotation.x = Math.PI / 2;
    gear.name = 'yantra_lotus_gear_ring';
    this.yantraGroup.add(gear);
    const pentagonGeo = this.track(new THREE.RingGeometry(0.92, 1.14, 5, 1, 0, Math.PI * 2));
    const pentagonMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0x7ef0ff, transparent: true, opacity: 0.95, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }),
    );
    this.yantraPentagon = new THREE.Mesh(pentagonGeo, pentagonMat);
    this.yantraPentagon.rotation.x = -Math.PI / 2;
    this.yantraPentagon.name = 'yantra_pentagon_avatar_spinner';
    this.yantraGroup.add(this.yantraPentagon);
    const boltGeo = this.track(new THREE.PlaneGeometry(0.16, 2.8));
    const boltMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xe53935, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }),
    );
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bolt = new THREE.Mesh(boltGeo, boltMat);
      bolt.position.set(Math.cos(a) * 1.35, 1.4, Math.sin(a) * 1.35);
      bolt.rotation.y = a;
      bolt.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
      bolt.frustumCulled = false;
      this.yantraGroup.add(bolt);
      this.yantraLightning.push(bolt);
    }
    this.yantraWipeMat = this.track(
      new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }),
    );
    const wipeGeo = this.track(new THREE.RingGeometry(1.1, 1.62, 32));
    this.yantraWipe = new THREE.Mesh(wipeGeo, this.yantraWipeMat);
    this.yantraWipe.rotation.x = -Math.PI / 2;
    this.yantraWipe.position.y = 0.14;
    this.yantraWipe.name = 'yantra_red_gold_wipe';
    this.yantraGroup.add(this.yantraWipe);
    this.group.add(this.yantraGroup);
  }

  /** R14-4: 2-layer Yantra transformation VFX (layer 1 lotus gear + layer 2 pentagon spinner). */
  spawnYantraTransformation(position: THREE.Vector3, color = 0xf5c84b): void {
    this.yantraActive = true;
    this.yantraTime = 0;
    this.yantraGroup.position.set(position.x, Math.max(0.05, position.y) + 0.08, position.z);
    this.yantraGroup.visible = true;
    if (this.yantraWipeMat) this.yantraWipeMat.color.setHex(0xff5a1f);
    this.spawnFlash(position, color, 0.8, 4.2, 0.35, 1.0);
    this.spawnShockwave(position, color, 4.8, 0.5, 0, 0.5);
    this.spawnShockwave(position, 0xc1121f, 3.6, 0.45, 0.08, 0.35);
    this.spawnParticles(position, color, 24, 7.5, 0.55, 1.05);
  }

  getYantraState(): { active: boolean; elapsed: number; duration: number; layer1: string; layer2: string } {
    return {
      active: this.yantraActive,
      elapsed: Number(this.yantraTime.toFixed(3)),
      duration: this.yantraDuration,
      layer1: '5-petal golden/black lotus gear ring',
      layer2: '5-pointed pentagon avatar spinner + crimson lightning + red-gold wipe',
    };
  }

  private updateYantra(dt: number): void {
    if (!this.yantraActive) return;
    this.yantraTime += dt;
    const t = clamp(this.yantraTime / this.yantraDuration, 0, 1);
    const fade = 1 - t;
    for (let i = 0; i < this.yantraPetals.length; i++) {
      const a = (i / 5) * Math.PI * 2 + this.yantraTime * 7.6;
      this.yantraPetals[i].position.set(Math.cos(a) * 1.25, 0.1 + t * 0.35, Math.sin(a) * 1.25);
      this.yantraPetals[i].rotation.z = a + Math.PI / 2;
      const mat = this.yantraPetals[i].material as THREE.MeshBasicMaterial;
      mat.opacity = 0.92 * fade;
    }
    if (this.yantraPentagon) {
      this.yantraPentagon.rotation.z = -this.yantraTime * 9.4;
      this.yantraPentagon.scale.setScalar(0.85 + t * 0.35);
      (this.yantraPentagon.material as THREE.MeshBasicMaterial).opacity = 0.95 * fade;
    }
    for (let i = 0; i < this.yantraLightning.length; i++) {
      const mat = this.yantraLightning[i].material as THREE.MeshBasicMaterial;
      const flicker = i % 2 === 0 ? Math.sin(this.yantraTime * 31 + i) : Math.cos(this.yantraTime * 27 + i);
      this.yantraLightning[i].scale.y = 1 + flicker * 0.18;
      mat.opacity = Math.max(0, 0.9 * fade * (0.7 + 0.3 * Math.abs(flicker)));
    }
    if (this.yantraWipe && this.yantraWipeMat) {
      this.yantraWipe.scale.setScalar(0.5 + t * 2.4);
      this.yantraWipeMat.opacity = 0.85 * fade;
    }
    if (t >= 1) {
      this.yantraActive = false;
      this.yantraGroup.visible = false;
    }
  }

  private withRing(): RingFx | null {
    for (const r of this.rings) if (!r.active) return r;
    return null;
  }

  spawnShockwave(
    position: THREE.Vector3 | THREE.Object3D,
    color: number,
    radius: number,
    duration = 0.45,
    delay = 0,
    startRadius = 0.35,
  ): void {
    const ring = this.withRing();
    if (!ring) return;
    ring.active = true;
    ring.time = 0;
    ring.delay = delay;
    ring.duration = duration;
    ring.startRadius = startRadius;
    ring.endRadius = radius;
    ring.material.color.setHex(color);
    ring.material.opacity = delay > 0 ? 0 : 0.9;
    if (position instanceof THREE.Object3D) {
      ring.follow = position;
      ring.offset.set(0, 0.08, 0);
      ring.mesh.position.copy(position.position).add(ring.offset);
    } else {
      ring.follow = null;
      ring.mesh.position.set(position.x, position.y + 0.08, position.z);
    }
    ring.mesh.visible = delay <= 0;
    ring.mesh.scale.setScalar(startRadius);
  }

  /** Persistent ground decal (crater / scorch / venom / gold burn). */
  spawnDecal(kind: DecalKind, position: THREE.Vector3, size?: number, yaw?: number, life?: number): void {
    const angle = yaw ?? ((position.x * 13.7 + position.z * 7.3) % (Math.PI * 2));
    this.decals.spawn(kind, position.x, position.z, size, angle, life);
  }

  /** Earth spikes erupting from the ground in a shockwave ring. */
  spawnEarthSpikes(position: THREE.Vector3, color: number, radius: number, count = 8): void {
    const clr = new THREE.Color(color);
    const n = Math.min(MAX_SPIKES, Math.max(3, count));
    for (let k = 0; k < n; k++) {
      const i = this.spikeCursor;
      this.spikeCursor = (this.spikeCursor + 1) % MAX_SPIKES;
      const a = (k / n) * Math.PI * 2 + this.elapsed;
      const r = radius * (0.38 + (((k * 7) % 10) / 10) * 0.62);
      this.spikeX[i] = position.x + Math.cos(a) * r;
      this.spikeY[i] = 0;
      this.spikeZ[i] = position.z + Math.sin(a) * r;
      this.spikeYaw[i] = a;
      this.spikeScale[i] = 0.8 + (((k * 5) % 7) / 7) * 1.1;
      this.spikeLife[i] = 0.72 + (((k * 3) % 5) / 5) * 0.2;
      this.spikeMax[i] = this.spikeLife[i];
      this.spikes.setColorAt(i, clr);
    }
    if (this.spikes.instanceColor) this.spikes.instanceColor.needsUpdate = true;
    this.spikes.visible = true;
  }

  /** White steam burst (Bhasma entering Temple Kund water). */
  spawnSteam(position: THREE.Vector3, count = 18): void {
    this.spawnParticles(position, 0xe8f4ff, count, 4.2, 0.8, 1.2, undefined, 1.6);
    this.spawnFlash(position, 0xd8ecff, 0.5, 2.0, 0.35, 0.5);
    this.spawnShockwave(position, 0xcfeeff, 2.4, 0.45, 0, 0.4);
  }

  /** Sonic boom ring for Kaka at maximum flight boost. */
  spawnSonicRing(position: THREE.Vector3, color: number, forwardDir?: THREE.Vector3): void {
    this.spawnShockwave(position, color, 4.2, 0.4, 0, 0.5);
    this.spawnShockwave(position, 0xffffff, 2.6, 0.34, 0.05, 0.3);
    this.spawnFlash(position, color, 0.5, 2.2, 0.22);
    if (forwardDir) this.spawnParticles(position, color, 16, 8.5, 0.42, 0.7, forwardDir);
  }

  /** Golden/mystic energy shield pulse (Avasta guard & parry). */
  spawnGuardShield(position: THREE.Vector3, color: number, radius = 1.9): void {
    this.spawnShockwave(position, color, radius, 0.28, 0, radius * 0.6);
    this.spawnFlash(position, color, 0.4, radius * 1.1, 0.22, 0.5);
  }

  setAscendedAura(active: boolean, color?: number): void {
    this.auraActive = active;
    if (color !== undefined) {
      this.auraColor = color;
      this.auraRingMat.color.setHex(color);
      this.auraRuneMat.color.setHex(color);
    }
    this.auraGroup.visible = active;
  }

  setAscendedAuraAnchor(anchor: THREE.Object3D | null): void {
    this.auraAnchor = anchor;
  }

  spawnTransformFlash(position: THREE.Vector3, color: number): void {
    this.spawnFlash(position, color, 0.7, 3.4, 0.32, 1.2);
    this.spawnShockwave(position, color, 4.4, 0.45, 0, 0.5);
    this.spawnShockwave(position, 0x5fd8ff, 3.2, 0.5, 0.09, 0.3);
    this.spawnParticles(position, color, 26, 7.5, 0.55, 1.1);
  }

  spawnFlash(
    position: THREE.Vector3,
    color: number,
    startScale: number,
    endScale: number,
    duration = 0.28,
    heightOffset = 0,
  ): void {
    for (const flash of this.flashes) {
      if (flash.active) continue;
      flash.active = true;
      flash.time = 0;
      flash.duration = duration;
      flash.startScale = startScale;
      flash.endScale = endScale;
      flash.material.color.setHex(color);
      flash.material.opacity = 0.85;
      flash.mesh.position.set(position.x, position.y + 1.0 + heightOffset, position.z);
      flash.mesh.scale.setScalar(startScale);
      flash.mesh.visible = true;
      return;
    }
  }

  spawnSlash(position: THREE.Vector3, yaw: number, color: number, range: number, arcDeg = 110, duration = 0.24): void {
    for (const slash of this.slashes) {
      if (slash.active) continue;
      slash.active = true;
      slash.time = 0;
      slash.duration = duration;
      slash.radius = range;
      slash.material.color.setHex(color);
      slash.material.opacity = 0.9;
      slash.mesh.position.set(position.x, position.y + 1.05, position.z);
      slash.mesh.rotation.set(-Math.PI / 2, 0, -yaw + Math.PI / 2 + Math.PI / 2);
      slash.mesh.scale.setScalar(range * 0.55);
      slash.mesh.visible = true;
      void arcDeg;
      return;
    }
  }

  spawnBeam(from: THREE.Vector3, dir: THREE.Vector3, length: number, width: number, color: number, duration = 0.35): void {
    for (const beam of this.beams) {
      if (beam.active) continue;
      beam.active = true;
      beam.time = 0;
      beam.duration = duration;
      beam.length = length;
      beam.width = width;
      beam.material.color.setHex(color);
      beam.material.opacity = 0.8;
      _v1.copy(dir).normalize();
      _mid.copy(from).addScaledVector(_v1, length * 0.5);
      beam.mesh.position.copy(_mid);
      _quat.setFromUnitVectors(_yAxis, _v1);
      beam.mesh.quaternion.copy(_quat);
      beam.mesh.scale.set(width, length, width);
      beam.mesh.visible = true;
      return;
    }
  }

  spawnTelegraph(position: THREE.Vector3, radius: number, duration: number, color: number): void {
    for (const t of this.telegraphs) {
      if (t.active) continue;
      t.active = true;
      t.time = 0;
      t.duration = duration;
      t.radius = radius;
      t.material.color.setHex(color);
      t.material.opacity = 0.65;
      t.mesh.position.set(position.x, 0.09, position.z);
      t.mesh.scale.setScalar(radius);
      t.mesh.visible = true;
      return;
    }
  }

  spawnParticles(
    position: THREE.Vector3,
    color: number,
    count: number,
    speed: number,
    life: number,
    spread: number,
    dir?: THREE.Vector3,
    gravity = -6,
  ): void {
    const clr = new THREE.Color(color);
    const n = Math.min(count, 24);
    for (let k = 0; k < n; k++) {
      const i = this.particleCursor;
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const a = (k / Math.max(1, n)) * Math.PI * 2 + (this.shakeSeed += 0.73);
      const up = ((k * 37) % 10) / 10;
      const sp = speed * (0.55 + up * 0.6);
      this.pPos[i * 3] = position.x + Math.cos(a) * spread * 0.25;
      this.pPos[i * 3 + 1] = position.y + 0.9 + up * 0.6;
      this.pPos[i * 3 + 2] = position.z + Math.sin(a) * spread * 0.25;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      const dirX = dir ? dir.x : 0;
      const dirZ = dir ? dir.z : 0;
      this.pVel[i * 3] = dx * sp + dirX * speed * 0.45;
      this.pVel[i * 3 + 1] = sp * (0.35 + up * 0.5) + 1.2;
      this.pVel[i * 3 + 2] = dz * sp + dirZ * speed * 0.45;
      this.pLife[i] = life * (0.7 + up * 0.5);
      this.pMaxLife[i] = this.pLife[i];
      this.pSize[i] = 0.7 + up * 0.9;
      this.pGravity[i] = gravity;
      this.pActive[i] = 1;
      this.particles.setColorAt(i, clr);
    }
    if (this.particles.instanceColor) this.particles.instanceColor.needsUpdate = true;
    this.particles.visible = true;
  }

  spawnImpact(position: THREE.Vector3, color: number, heavy = false): void {
    this.spawnFlash(position, color, heavy ? 0.7 : 0.35, heavy ? 2.8 : 1.7, heavy ? 0.3 : 0.2, 0.4);
    this.spawnShockwave(position, color, heavy ? 3.4 : 1.9, heavy ? 0.4 : 0.28, 0, 0.3);
    this.spawnParticles(position, color, heavy ? 16 : 8, heavy ? 7.5 : 5.2, 0.42, 0.9);
  }

  /** R14-3-T3: Guilty Gear style finisher smear / squash burst. */
  spawnSmearBurst(position: THREE.Vector3, color: number, size = 2.6): void {
    this.spawnFlash(position, color, size * 0.18, size, 0.16, 0.32);
    this.spawnShockwave(position, color, size, 0.3, 0, 0.24);
    this.spawnShockwave(position, 0xffffff, size * 0.62, 0.24, 0.05, 0.18);
    this.spawnParticles(position, color, 10, size * 2.4, 0.3, 0.45);
  }

  setTrail(index: number, anchor: THREE.Object3D | null, color = 0xffffff, width = 0.16, offset?: THREE.Vector3): void {
    const trail = this.trails[index];
    if (!trail) return;
    trail.anchor = anchor;
    trail.material.color.setHex(color);
    trail.width = width;
    if (offset) trail.offset.copy(offset);
    else trail.offset.set(0, 1.1, 0);
    trail.points = 0;
    trail.active = anchor !== null;
    trail.mesh.visible = false;
    trail.geometry.setDrawRange(0, 0);
  }

  addShake(amount: number, dirX = 0, dirZ = 0): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
    const len = Math.hypot(dirX, dirZ);
    if (len > 0.001) {
      this.biasX = dirX / len;
      this.biasZ = dirZ / len;
    } else {
      this.biasX = 0;
      this.biasZ = 0;
    }
  }

  getShakeTrauma(): number {
    return this.trauma;
  }

  /** Applies directional camera shake after the SpringArm pose has been written. */
  applyCameraShake(camera: THREE.PerspectiveCamera, dt: number): void {
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    if (this.trauma <= 0.001) return;
    const mag = this.trauma * this.trauma * 0.34;
    this.shakeSeed += dt * 57;
    const t = this.shakeSeed;
    const ox = Math.sin(t * 1.31) * mag * (1 + Math.abs(this.biasX) * 0.8);
    const oy = Math.cos(t * 1.73) * mag * 0.7;
    const oz = Math.sin(t * 2.07 + 1.3) * mag * (1 + Math.abs(this.biasZ) * 0.8);
    camera.position.x += ox + this.biasX * mag * 0.6;
    camera.position.y += oy;
    camera.position.z += oz + this.biasZ * mag * 0.6;
    camera.rotateZ(Math.sin(t * 1.11) * mag * 0.16);
  }

  update(dtReal: number, camera?: THREE.PerspectiveCamera): void {
    this.elapsed += dtReal;
    this.updateRings(dtReal);
    this.updateFlashes(dtReal);
    this.updateSlashes(dtReal);
    this.updateBeams(dtReal);
    this.updateTelegraphs(dtReal);
    this.updateParticles(dtReal);
    this.updateTrails();
    this.updateSpikes(dtReal);
    this.updateAura(dtReal);
    this.updateYantra(dtReal);
    this.decals.update(dtReal);
    if (camera) this.applyCameraShake(camera, dtReal);
  }

  private updateSpikes(dt: number): void {
    if (!this.spikes.visible) return;
    let active = 0;
    for (let i = 0; i < MAX_SPIKES; i++) {
      if (this.spikeLife[i] <= 0) continue;
      this.spikeLife[i] -= dt;
      if (this.spikeLife[i] <= 0) {
        _dummy.position.set(0, -100, 0);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        this.spikes.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      active += 1;
      const t = 1 - this.spikeLife[i] / Math.max(0.01, this.spikeMax[i]);
      const grow = easeOutCubic(Math.min(1, t * 5));
      const shrink = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;
      const s = this.spikeScale[i] * grow * shrink;
      _dummy.position.set(this.spikeX[i], this.spikeY[i] + 0.65 * s, this.spikeZ[i]);
      _dummy.rotation.set(0.18 * Math.cos(this.spikeYaw[i]), this.spikeYaw[i], 0.18 * Math.sin(this.spikeYaw[i]));
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      this.spikes.setMatrixAt(i, _dummy.matrix);
    }
    this.spikesActive = active;
    this.spikes.instanceMatrix.needsUpdate = true;
    if (active === 0) this.spikes.visible = false;
  }

  private updateAura(dt: number): void {
    if (!this.auraActive || !this.auraAnchor) {
      if (this.auraActive && !this.auraAnchor) this.auraGroup.visible = false;
      return;
    }
    this.auraElapsed += dt;
    this.auraAnchor.updateWorldMatrix(true, false);
    _v1.setFromMatrixPosition(this.auraAnchor.matrixWorld);
    this.auraGroup.position.set(_v1.x, _v1.y + 1.05, _v1.z);
    this.auraRing.rotation.z = this.auraElapsed * 1.6;
    const pulse = 1 + Math.sin(this.auraElapsed * 3.2) * 0.06;
    this.auraRing.scale.setScalar(pulse);
    for (let i = 0; i < AURA_RUNES; i++) {
      const a = this.auraElapsed * 1.9 + (i / AURA_RUNES) * Math.PI * 2;
      const r = 1.0 + Math.sin(this.auraElapsed * 2.4 + i) * 0.12;
      _dummy.position.set(Math.cos(a) * r, 0.45 + Math.sin(this.auraElapsed * 3 + i * 1.3) * 0.28, Math.sin(a) * r);
      _dummy.rotation.set(this.auraElapsed * 1.4, a, this.auraElapsed * 0.9);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      this.auraRunes.setMatrixAt(i, _dummy.matrix);
    }
    this.auraRunes.instanceMatrix.needsUpdate = true;
  }

  private updateRings(dt: number): void {
    for (const ring of this.rings) {
      if (!ring.active) continue;
      if (ring.delay > 0) {
        ring.delay -= dt;
        if (ring.delay > 0) continue;
        ring.mesh.visible = true;
      }
      ring.time += dt;
      if (ring.follow) {
        ring.mesh.position.copy(ring.follow.position).add(ring.offset);
      }
      const t = clamp(ring.time / ring.duration, 0, 1);
      const radius = ring.startRadius + (ring.endRadius - ring.startRadius) * easeOutCubic(t);
      ring.mesh.scale.setScalar(radius);
      ring.material.opacity = (1 - t) * 0.85;
      if (t >= 1) {
        ring.active = false;
        ring.follow = null;
        ring.mesh.visible = false;
      }
    }
  }

  private updateFlashes(dt: number): void {
    for (const flash of this.flashes) {
      if (!flash.active) continue;
      flash.time += dt;
      const t = clamp(flash.time / flash.duration, 0, 1);
      flash.mesh.scale.setScalar(flash.startScale + (flash.endScale - flash.startScale) * easeOutCubic(t));
      flash.material.opacity = (1 - t) * 0.8;
      if (t >= 1) {
        flash.active = false;
        flash.mesh.visible = false;
      }
    }
  }

  private updateSlashes(dt: number): void {
    for (const slash of this.slashes) {
      if (!slash.active) continue;
      slash.time += dt;
      const t = clamp(slash.time / slash.duration, 0, 1);
      const s = slash.radius * (0.35 + easeOutQuad(t) * 0.75);
      slash.mesh.scale.set(s, s, s);
      slash.material.opacity = (1 - t) * 0.85;
      if (t >= 1) {
        slash.active = false;
        slash.mesh.visible = false;
      }
    }
  }

  private updateBeams(dt: number): void {
    for (const beam of this.beams) {
      if (!beam.active) continue;
      beam.time += dt;
      const t = clamp(beam.time / beam.duration, 0, 1);
      beam.material.opacity = (1 - t * t) * 0.75;
      const width = beam.width * (1 + Math.sin(t * Math.PI) * 0.35);
      beam.mesh.scale.set(width, beam.length, width);
      if (t >= 1) {
        beam.active = false;
        beam.mesh.visible = false;
      }
    }
  }

  private updateTelegraphs(dt: number): void {
    for (const tg of this.telegraphs) {
      if (!tg.active) continue;
      tg.time += dt;
      const t = clamp(tg.time / tg.duration, 0, 1);
      const pulse = 1 - t * 0.35;
      tg.mesh.scale.setScalar(tg.radius * (0.96 + Math.sin(this.elapsed * 14) * 0.02) * pulse);
      tg.material.opacity = 0.35 + 0.4 * Math.sin(t * Math.PI);
      if (t >= 1) {
        tg.active = false;
        tg.mesh.visible = false;
      }
    }
  }

  private updateParticles(dt: number): void {
    if (!this.particles.visible) return;
    let active = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!this.pActive[i]) continue;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) {
        this.pActive[i] = 0;
        _dummy.position.set(0, -100, 0);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        this.particles.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      active += 1;
      this.pVel[i * 3 + 1] += this.pGravity[i] * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt;
      this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
      if (this.pPos[i * 3 + 1] < 0.05) {
        this.pPos[i * 3 + 1] = 0.05;
        this.pVel[i * 3 + 1] *= -0.35;
      }
      const ratio = this.pLife[i] / Math.max(0.01, this.pMaxLife[i]);
      _dummy.position.set(this.pPos[i * 3], this.pPos[i * 3 + 1], this.pPos[i * 3 + 2]);
      _dummy.rotation.set(this.pLife[i] * 5, this.pLife[i] * 7, 0);
      _dummy.scale.setScalar(this.pSize[i] * ratio);
      _dummy.updateMatrix();
      this.particles.setMatrixAt(i, _dummy.matrix);
    }
    this.particlesActive = active;
    this.particles.instanceMatrix.needsUpdate = true;
    if (active === 0) this.particles.visible = false;
  }

  private updateTrails(): void {
    for (const trail of this.trails) {
      if (!trail.active || !trail.anchor) continue;
      trail.anchor.updateWorldMatrix(true, false);
      _v1.copy(trail.offset);
      trail.anchor.localToWorld(_v1);
      if (trail.points === 0) {
        // Seed every history point at the anchor so the first frame has zero length.
        for (let i = 0; i < TRAIL_SEGMENTS; i++) {
          trail.history[i * 3] = _v1.x;
          trail.history[i * 3 + 1] = _v1.y;
          trail.history[i * 3 + 2] = _v1.z;
        }
        trail.lastPos.copy(_v1);
        trail.points = 1;
      }
      const moved = _v1.distanceTo(trail.lastPos) > 0.035;
      if (moved) {
        trail.history.copyWithin(3, 0, (TRAIL_SEGMENTS - 1) * 3);
        trail.history[0] = _v1.x;
        trail.history[1] = _v1.y;
        trail.history[2] = _v1.z;
        trail.lastPos.copy(_v1);
        trail.points = Math.min(TRAIL_SEGMENTS, trail.points + 1);
      }
      const count = Math.max(2, trail.points);
      for (let i = 0; i < count; i++) {
        const x = trail.history[i * 3];
        const y = trail.history[i * 3 + 1];
        const z = trail.history[i * 3 + 2];
        const nx = i < count - 1 ? trail.history[(i + 1) * 3] : x;
        const ny = i < count - 1 ? trail.history[(i + 1) * 3 + 1] : y;
        const nz = i < count - 1 ? trail.history[(i + 1) * 3 + 2] : z;
        _v2.set(nx - x, ny - y, nz - z);
        _v3.crossVectors(_v2, _up);
        const len = _v3.length();
        if (len < 1e-4) _v3.set(1, 0, 0);
        else _v3.multiplyScalar(1 / len);
        const taper = 1 - i / count;
        const w = trail.width * taper;
        const o = i * 6;
        trail.positions[o] = x + _v3.x * w;
        trail.positions[o + 1] = y + _v3.y * w;
        trail.positions[o + 2] = z + _v3.z * w;
        trail.positions[o + 3] = x - _v3.x * w;
        trail.positions[o + 4] = y - _v3.y * w;
        trail.positions[o + 5] = z - _v3.z * w;
      }
      const attr = trail.geometry.getAttribute('position') as THREE.BufferAttribute;
      attr.needsUpdate = true;
      trail.geometry.setDrawRange(0, Math.max(0, (count - 1) * 6));
      trail.mesh.visible = trail.points > 1;
    }
  }

  getActiveCounts(): { rings: number; flashes: number; particles: number; decals: number; spikes: number } {
    return {
      rings: this.rings.filter((r) => r.active).length,
      flashes: this.flashes.filter((f) => f.active).length,
      particles: this.particlesActive,
      decals: this.decals.activeCount,
      spikes: this.spikesActive,
    };
  }

  get softParticlesActive(): boolean {
    return this.softParticlesOn;
  }

  /**
   * Toggles TSL depth-faded soft particles for the pooled particle system that
   * draws ground dust, steam/smoke, Bhasma flames and Naga poison clouds.
   * Called only on Desktop / High quality (off on touch/mobile presets).
   */
  setSoftParticles(enabled: boolean): boolean {
    if (enabled === this.softParticlesOn) return this.softParticlesOn;
    if (!enabled) {
      this.particles.material = this.particleMatBasic;
      this.softParticlesOn = false;
      return false;
    }
    try {
      if (!this.particleMatSoft) {
        const mat = new THREE.MeshBasicNodeMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        });
        mat.opacityNode = float(0.92).mul(softParticles(SOFT_PARTICLE_FADE_METERS));
        this.particleMatSoft = this.track(mat);
      }
      this.particles.material = this.particleMatSoft;
      this.softParticlesOn = true;
    } catch (err) {
      console.warn('[VfxManager] soft particles unavailable, staying on basic particles', err);
      this.particles.material = this.particleMatBasic;
      this.softParticlesOn = false;
    }
    return this.softParticlesOn;
  }

  dispose(): void {
    this.decals.dispose();
    this.group.removeFromParent();
    for (const res of this.owned) res.dispose();
    this.owned = [];
  }
}
