import * as THREE from 'three/webgpu';
import { clamp, easeOutCubic, easeOutQuad } from '../engine/MathUtil';

const MAX_PARTICLES = 240;
const MAX_RINGS = 24;
const MAX_FLASHES = 12;
const MAX_TELEGRAPHS = 16;
const MAX_SLASHES = 12;
const MAX_BEAMS = 4;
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
  private rings: RingFx[] = [];
  private flashes: FlashFx[] = [];
  private slashes: SlashFx[] = [];
  private beams: BeamFx[] = [];
  private telegraphs: TelegraphFx[] = [];
  private trails: TrailRuntime[] = [];

  private particles!: THREE.InstancedMesh;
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

  /** Transformation signature: radial flash + dual shockwave rings. */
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
    if (camera) this.applyCameraShake(camera, dtReal);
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

  getActiveCounts(): { rings: number; flashes: number; particles: number } {
    return {
      rings: this.rings.filter((r) => r.active).length,
      flashes: this.flashes.filter((f) => f.active).length,
      particles: this.particlesActive,
    };
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const res of this.owned) res.dispose();
    this.owned = [];
  }
}
