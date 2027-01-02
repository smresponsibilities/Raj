import * as THREE from 'three/webgpu';
import type { PhysicsWorld } from '../engine/PhysicsWorld';

// Heights are the tops of the physical stones, in metres.
export const STONES = [
  { x: 0, z: 9, y: 0.42 },
  { x: -1.6, z: 6.35, y: 0.86 },
  { x: 0.6, z: 4, y: 1.24 },
  { x: 2.2, z: 1.25, y: 1.65 },
  { x: -0.65, z: -0.5, y: 1.28 },
  { x: -2.25, z: -3.25, y: 1.72 },
  { x: 0, z: -5.85, y: 2.12 },
] as const;
const radius = 1.16;

export function landedOnStone(index: number, feet: THREE.Vector3, grounded: boolean): boolean {
  const stone = STONES[index];
  return !!stone && grounded && Math.abs(feet.y - stone.y) < 0.14 &&
    Math.hypot(feet.x - stone.x, feet.z - stone.z) <= radius;
}

export class KavachTrial {
  readonly group = new THREE.Group();
  private readonly colliders: ReturnType<PhysicsWorld['addStaticCylinder']>[] = [];
  private readonly seals: THREE.InstancedMesh;
  private readonly marker: THREE.Mesh;
  private readonly batches: THREE.Mesh[] = [];
  private readonly color = new THREE.Color();
  progress = 0;

  constructor(private readonly physics: PhysicsWorld) {
    this.group.name = 'Kavach stepping stones';
    this.group.visible = false;
    const batch = (geo: THREE.BufferGeometry, mat: THREE.Material, offset: number, column = false) => {
      const mesh = new THREE.InstancedMesh(geo, mat, STONES.length);
      const matrix = new THREE.Matrix4();
      STONES.forEach(({x,y,z}, i) => {
        matrix.makeScale(1, column ? y : 1, 1);
        matrix.setPosition(x, (column ? y / 2 : y) + offset, z);
        mesh.setMatrixAt(i, matrix);
      });
      this.group.add(mesh);
      this.batches.push(mesh);
      return mesh;
    };
    batch(new THREE.CylinderGeometry(1, 1.09, 1, 12),
      new THREE.MeshStandardMaterial({color: 0x813e32, roughness: 0.94, flatShading: true}), 0, true);
    batch(new THREE.CylinderGeometry(radius, radius, 0.24, 12),
      new THREE.MeshStandardMaterial({color: 0xd99c61, roughness: 0.72}), -0.12);
    batch(new THREE.CylinderGeometry(1.11, 1.06, 0.095, 12),
      new THREE.MeshStandardMaterial({color: 0xe19632, metalness: 0.45}), -0.29);
    // Concentric inlaid pentagons echo the five-sided Yantra.
    this.seals = batch(new THREE.RingGeometry(0.69, 0.98, 5, 1, Math.PI / 2).rotateX(-Math.PI/2),
      new THREE.MeshBasicMaterial({toneMapped: false}), 0.015);
    this.marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.28),
      new THREE.MeshBasicMaterial({color: 0xffe459, toneMapped: false}));
    this.marker.scale.y = 1.5;
    this.group.add(this.marker);
    this.batches.push(this.marker);
  }

  start(): void {
    this.stop();
    this.progress = 0;
    for (const {x,y,z} of STONES) this.colliders.push(this.physics.addStaticCylinder(x, y/2, z, radius, y/2));
    this.group.visible = true;
    this.paint();
    this.animate(0);
  }

  private paint(): void {
    for (let i = 0; i < STONES.length; i++) {
      const tint = i < this.progress ? 0x4ce9ca : i === this.progress ? 0xffef63 : 0x723e35;
      this.seals.setColorAt(i, this.color.setHex(tint));
    }
    this.seals.instanceColor!.needsUpdate = true;
  }

  step(feet: THREE.Vector3, grounded: boolean, elapsed: number): boolean {
    if (!this.group.visible) return false;
    const hit = landedOnStone(this.progress, feet, grounded);
    if (hit) {
      this.progress++;
      this.paint();
    }
    this.animate(elapsed);
    return hit;
  }

  private animate(time: number): void {
    const stone = STONES[this.progress];
    if (!stone) return;
    this.marker.position.set(stone.x, stone.y + 1 + 0.16 * Math.sin(time*4), stone.z);
    this.marker.rotation.y = time * 2.6;
  }

  stop(): void {
    this.group.visible = false;
    for (const collider of this.colliders) this.physics.removeCollider(collider);
    this.colliders.length = 0;
  }

  dispose(): void {
    this.stop();
    for (const mesh of this.batches) {
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
