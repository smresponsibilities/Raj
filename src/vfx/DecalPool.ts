import * as THREE from 'three/webgpu';
import { DECAL_KINDS, DecalRingBuffer, type DecalKind, decalOpacity } from './decalRules';

function makeDecalTexture(kind: DecalKind): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size / 2;
    ctx.clearRect(0, 0, size, size);
    if (kind === 'crater') {
      const g = ctx.createRadialGradient(c, c, 4, c, c, c);
      g.addColorStop(0, 'rgba(12, 7, 5, 0.95)');
      g.addColorStop(0.55, 'rgba(46, 25, 14, 0.85)');
      g.addColorStop(0.82, 'rgba(120, 76, 42, 0.55)');
      g.addColorStop(1, 'rgba(120, 76, 42, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(20, 10, 6, 0.85)';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.3;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * 12, c + Math.sin(a) * 12);
        ctx.lineTo(c + Math.cos(a + 0.18) * 46, c + Math.sin(a + 0.18) * 46);
        ctx.lineTo(c + Math.cos(a - 0.12) * 62, c + Math.sin(a - 0.12) * 62);
        ctx.stroke();
      }
    } else if (kind === 'scorch') {
      const g = ctx.createRadialGradient(c, c, 2, c, c, c);
      g.addColorStop(0, 'rgba(8, 5, 4, 0.92)');
      g.addColorStop(0.5, 'rgba(26, 12, 6, 0.72)');
      g.addColorStop(0.8, 'rgba(88, 34, 10, 0.35)');
      g.addColorStop(1, 'rgba(88, 34, 10, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = 'rgba(255, 122, 34, 0.7)';
      for (let i = 0; i < 16; i++) {
        const a = (i * 2.399) % (Math.PI * 2);
        const r = 14 + ((i * 37) % 36);
        ctx.beginPath();
        ctx.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, 1.6 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'venom') {
      const g = ctx.createRadialGradient(c, c, 4, c, c, c);
      g.addColorStop(0, 'rgba(84, 255, 140, 0.85)');
      g.addColorStop(0.45, 'rgba(28, 180, 96, 0.62)');
      g.addColorStop(0.84, 'rgba(10, 70, 48, 0.35)');
      g.addColorStop(1, 'rgba(10, 70, 48, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(190, 255, 120, 0.6)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(c, c, 16 + i * 14, i * 1.3, i * 1.3 + Math.PI * 1.2);
        ctx.stroke();
      }
    } else {
      const g = ctx.createRadialGradient(c, c, 3, c, c, c);
      g.addColorStop(0, 'rgba(255, 232, 120, 0.95)');
      g.addColorStop(0.45, 'rgba(255, 176, 48, 0.55)');
      g.addColorStop(0.85, 'rgba(120, 64, 12, 0.2)');
      g.addColorStop(1, 'rgba(120, 64, 12, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = 'rgba(255, 246, 190, 0.8)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(c + Math.cos(a) * 10, c + Math.sin(a) * 10);
        ctx.lineTo(c + Math.cos(a) * 58, c + Math.sin(a) * 58);
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

interface KindPool {
  kind: DecalKind;
  mesh: THREE.InstancedMesh;
  material: THREE.MeshBasicMaterial;
  baseIndex: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _zero = new THREE.Matrix4().makeScale(0, 0, 0);

/**
 * Persistent pooled ground decal renderer: 4 InstancedMeshes (crater, scorch,
 * venom, gold) × 12 slots = 48 pooled decals, at most 4 draw calls no matter
 * how many slams, fireballs, venom puddles or energy burns are active.
 */
export class DecalPool {
  readonly group = new THREE.Group();
  readonly buffer = new DecalRingBuffer();
  private readonly pools: KindPool[] = [];
  private readonly owned: { dispose(): void }[] = [];

  constructor(parent: THREE.Object3D) {
    this.group.name = 'decal_pool';
    parent.add(this.group);
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    this.track(plane);
    for (const kind of DECAL_KINDS) {
      const texture = this.track(makeDecalTexture(kind));
      const material = this.track(
        new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
          opacity: kind === 'gold' || kind === 'venom' ? 0.9 : 0.82,
          blending: kind === 'venom' || kind === 'gold' ? THREE.AdditiveBlending : THREE.NormalBlending,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          toneMapped: false,
        }),
      );
      const mesh = new THREE.InstancedMesh(plane, material, 12);
      mesh.name = `decals_${kind}`;
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      mesh.visible = false;
      for (let i = 0; i < 12; i++) mesh.setMatrixAt(i, _zero);
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
      this.pools.push({ kind, mesh, material, baseIndex: DECAL_KINDS.indexOf(kind) * 12 });
    }
  }

  private track<T extends { dispose(): void }>(res: T): T {
    this.owned.push(res);
    return res;
  }

  spawn(kind: DecalKind, x: number, z: number, size?: number, yaw = 0, life?: number): void {
    const slot = this.buffer.spawn(kind, x, z, size, yaw, life, 0.048);
    const pool = this.pools[DECAL_KINDS.indexOf(kind)];
    if (!pool) return;
    const localIndex = this.buffer.slots.indexOf(slot) - pool.baseIndex;
    if (localIndex < 0 || localIndex >= 12) return;
    _p.set(slot.x, slot.y, slot.z);
    _q.setFromAxisAngle(_up, slot.yaw);
    _s.set(slot.size, 1, slot.size);
    _m.compose(_p, _q, _s);
    pool.mesh.setMatrixAt(localIndex, _m);
    pool.mesh.instanceMatrix.needsUpdate = true;
    pool.mesh.visible = true;
  }

  update(dt: number): void {
    const expired = this.buffer.update(dt);
    let anyActive = false;
    for (const pool of this.pools) {
      let dirty = expired > 0;
      for (let i = 0; i < 12; i++) {
        const slot = this.buffer.slots[pool.baseIndex + i];
        if (!slot.active) {
          const empty = _zero;
          pool.mesh.setMatrixAt(i, empty);
          continue;
        }
        anyActive = true;
        const fade = decalOpacity(slot);
        const size = slot.size * (0.35 + 0.65 * fade);
        _p.set(slot.x, slot.y, slot.z);
        _q.setFromAxisAngle(_up, slot.yaw);
        _s.set(size, 1, size);
        _m.compose(_p, _q, _s);
        pool.mesh.setMatrixAt(i, _m);
        dirty = true;
      }
      if (dirty) pool.mesh.instanceMatrix.needsUpdate = true;
      pool.mesh.visible = anyActive && this.buffer.activeCount(pool.kind) > 0;
    }
  }

  get activeCount(): number {
    return this.buffer.activeCount();
  }

  clear(): void {
    this.buffer.clear();
    for (const pool of this.pools) {
      for (let i = 0; i < 12; i++) pool.mesh.setMatrixAt(i, _zero);
      pool.mesh.instanceMatrix.needsUpdate = true;
      pool.mesh.visible = false;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const res of this.owned) res.dispose();
    this.owned.length = 0;
  }
}
