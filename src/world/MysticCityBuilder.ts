import * as THREE from 'three/webgpu';
import { ASSETS } from '../assets/manifest';
import type { AssetLoader, CityNodeData } from '../engine/AssetLoader';
import type { PhysicsWorld } from '../engine/PhysicsWorld';
import { Rng } from '../engine/MathUtil';

const ARENA_RADIUS = 24;
const PILLAR_RING = 14.5;

export interface CityPillarView {
  index: number;
  x: number;
  z: number;
  broken: boolean;
  respawn: number;
}

export interface CityFootprint {
  x: number;
  z: number;
  hx: number;
  hz: number;
  yaw: number;
  kind: 'roof' | 'arch' | 'stall';
}

export interface CityClimbWall {
  x: number;
  z: number;
  hx: number;
  hz: number;
  yaw: number;
  height: number;
}

export interface CityBanner {
  x: number;
  z: number;
}

export interface CityWorldHandle {
  group: THREE.Group;
  obstacles: THREE.Box3[];
  arenaRadius: number;
  playerStart: THREE.Vector3;
  spawnPoints: THREE.Vector3[];
  waterZones: { x: number; z: number; radius: number }[];
  footprints: CityFootprint[];
  climbWalls: CityClimbWall[];
  crimsonBanners: CityBanner[];
  wetMaterials: THREE.MeshStandardMaterial[];
  breakPillar(index: number, impulse: THREE.Vector3, force: number): boolean;
  breakPillarsNear(position: THREE.Vector3, radius: number, impulse: THREE.Vector3, force: number): number;
  breakDestructiblesNear(position: THREE.Vector3, radius: number, impulse: THREE.Vector3, force: number): number;
  resetPillars(): void;
  update(dtReal: number): void;
  updateLods(camera: THREE.Camera): void;
  getPillarStates(): { total: number; broken: number; debris: number; destructiblesBroken: number; destructiblesTotal: number };
  getPillarViews(): CityPillarView[];
  isInWater(x: number, z: number): boolean;
  dispose(): void;
}

interface DebrisPiece {
  mesh: THREE.Mesh;
  body: ReturnType<PhysicsWorld['createDebrisBody']>;
  geometry: THREE.BufferGeometry;
  timer: number;
}

interface DestructibleDebris {
  mesh: THREE.Mesh;
  body: ReturnType<PhysicsWorld['createDynamicBox']>;
  geometry: THREE.BufferGeometry;
  timer: number;
}

interface DestructibleRuntime {
  kind: 'stall' | 'crate' | 'boulder';
  position: THREE.Vector3;
  radius: number;
  height: number;
  broken: boolean;
  respawn: number;
  collider: ReturnType<PhysicsWorld['addStaticCylinder']> | null;
  makeCollider: () => ReturnType<PhysicsWorld['addStaticCylinder']>;
  hide: () => void;
  show: () => void;
  debris: DestructibleDebris[];
}

interface PillarRuntime {
  index: number;
  position: THREE.Vector3;
  matrix: THREE.Matrix4;
  collider: ReturnType<PhysicsWorld['addStaticCylinder']> | null;
  radius: number;
  broken: boolean;
  respawn: number;
  debris: DebrisPiece[];
}

interface Placement {
  x: number;
  z: number;
  yaw: number;
  scale: number;
  y?: number;
}

const _dummy = new THREE.Object3D();
const _chunkOffset = new THREE.Vector3();
const _quat = new THREE.Quaternion();

function createWaterNormalTexture(assets: AssetLoader): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const nx = Math.sin((x / size) * Math.PI * 6 + Math.cos((y / size) * Math.PI * 4) * 1.8);
        const ny = Math.cos((y / size) * Math.PI * 6 + Math.sin((x / size) * Math.PI * 4) * 1.8);
        img.data[i] = Math.max(0, Math.min(255, 128 + nx * 78));
        img.data[i + 1] = Math.max(0, Math.min(255, 128 + ny * 78));
        img.data[i + 2] = 245;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return assets.trackGenerated(tex);
}

function createBannerTexture(assets: AssetLoader): THREE.CanvasTexture {
  const w = 64;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#b1172f');
    grad.addColorStop(0.6, '#8c0f24');
    grad.addColorStop(1, '#5c0816');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255, 208, 110, 0.9)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.38, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 208, 110, 0.9)';
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.38, 5, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(w / 2 + Math.cos(a) * 17, h * 0.38 + Math.sin(a) * 17);
      ctx.lineTo(w / 2 + Math.cos(a) * 27, h * 0.38 + Math.sin(a) * 27);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return assets.trackGenerated(tex);
}

function createWoodTexture(assets: AssetLoader): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = new Rng(4411);
  if (ctx) {
    ctx.fillStyle = '#8a5a2f';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 16) {
      ctx.fillStyle = 'rgba(42, 22, 8, 0.55)';
      ctx.fillRect(0, y, size, 2);
      ctx.fillStyle = 'rgba(255, 214, 150, 0.08)';
      ctx.fillRect(0, y + 2, size, 2);
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(40, 20, 8, ${rng.range(0.08, 0.25).toFixed(2)})`;
      ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(6, 30), 1.5);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return assets.trackGenerated(tex);
}

function createHazeTexture(assets: AssetLoader): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, 'rgba(255, 140, 80, 0)');
    grad.addColorStop(0.34, 'rgba(255, 132, 74, 0.4)');
    grad.addColorStop(0.52, 'rgba(255, 110, 60, 0.55)');
    grad.addColorStop(1, 'rgba(70, 34, 40, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 8, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return assets.trackGenerated(tex);
}

function createSandstoneTexture(assets: AssetLoader): THREE.CanvasTexture {
  const rng = new Rng(9173);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const grain = rng.range(-14, 14);
        const tile = (x % 64 < 2 || y % 64 < 2) ? -26 : 0;
        const warm = Math.sin((x + y) * 0.05) * 5;
        img.data[i] = Math.max(0, Math.min(255, 148 + grain + tile + warm));
        img.data[i + 1] = Math.max(0, Math.min(255, 104 + grain * 0.8 + tile));
        img.data[i + 2] = Math.max(0, Math.min(255, 68 + grain * 0.6 + tile));
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return assets.trackGenerated(tex);
}

function createPlazaTexture(assets: AssetLoader): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 30, size / 2, size / 2, size / 2);
    g.addColorStop(0, '#e7b56a');
    g.addColorStop(0.36, '#c08245');
    g.addColorStop(0.62, '#8e5a34');
    g.addColorStop(1, '#5d3a24');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(255, 214, 128, 0.55)';
    ctx.lineWidth = 3;
    for (let r = 48; r < size / 2; r += 44) {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(52, 27, 15, 0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(size / 2 + Math.cos(a) * 46, size / 2 + Math.sin(a) * 46);
      ctx.lineTo(size / 2 + Math.cos(a) * (size / 2 - 4), size / 2 + Math.sin(a) * (size / 2 - 4));
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255, 224, 150, 0.85)';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 196;
      ctx.beginPath();
      ctx.arc(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return assets.trackGenerated(tex);
}

function chunkLocalOffset(node: CityNodeData, out: THREE.Vector3): THREE.Vector3 {
  // The city generator lays Voronoi chunks beside the intact pillar using
  // loc = (3.25 + cx*2.15, 0.35 + cz*1.30, -cy*2.15) in glTF space
  // (Blender X,Y,Z -> glTF X,Z,-Y). Invert it to recover pillar-local centroids.
  if (node.nodePosition.x > 1.5) {
    return out.set(
      (node.nodePosition.x - 3.25) / 2.15,
      (node.nodePosition.y - 0.35) / 1.3,
      node.nodePosition.z / 2.15,
    );
  }
  return out.copy(node.nodePosition);
}

function makeInstanced(
  node: CityNodeData,
  placements: Placement[],
  parent: THREE.Object3D,
  name: string,
  castShadow = true,
): THREE.InstancedMesh | null {
  if (!placements.length) return null;
  const mesh = new THREE.InstancedMesh(node.normalized, node.material, placements.length);
  mesh.name = name;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    _dummy.position.set(p.x, p.y ?? 0, p.z);
    _dummy.rotation.set(0, p.yaw, 0);
    _dummy.scale.setScalar(p.scale);
    _dummy.updateMatrix();
    mesh.setMatrixAt(i, _dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}

/**
 * Builds a THREE.LOD for a single city prop / spire / rooftop using the
 * manifest LOD1/LOD2 node sets, or a plain Mesh when LODs are not present.
 */
function makeLodOrMesh(
  name: string,
  parent: THREE.Object3D,
  base: CityNodeData,
  lod1: CityNodeData | undefined,
  lod2: CityNodeData | undefined,
  placement: Placement,
  distances: [number, number, number],
): THREE.LOD | THREE.Mesh {
  const levels: [CityNodeData | undefined, number][] = [
    [base, distances[0]],
    [lod1, distances[1]],
    [lod2, distances[2]],
  ];
  const available = levels.filter((entry): entry is [CityNodeData, number] => entry[0] !== undefined);
  if (available.length <= 1) {
    const mesh = new THREE.Mesh(base.normalized, base.material);
    mesh.name = name;
    mesh.position.set(placement.x, placement.y ?? 0, placement.z);
    mesh.rotation.set(0, placement.yaw, 0);
    mesh.scale.setScalar(placement.scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const lod = new THREE.LOD();
  lod.name = `${name}_LOD`;
  lod.position.set(placement.x, placement.y ?? 0, placement.z);
  for (const [node, distance] of available) {
    const mesh = new THREE.Mesh(node.normalized, node.material);
    mesh.rotation.set(0, placement.yaw, 0);
    mesh.scale.setScalar(placement.scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    lod.addLevel(mesh, distance);
  }
  parent.add(lod);
  return lod;
}

export async function buildMysticCity(assets: AssetLoader, physics: PhysicsWorld): Promise<CityWorldHandle> {
  const group = new THREE.Group();
  group.name = 'mystic_city';
  const obstacles: THREE.Box3[] = [];
  const footprints: CityFootprint[] = [];
  const waterZones: { x: number; z: number; radius: number }[] = [];
  const climbWalls: CityClimbWall[] = [];
  const crimsonBanners: CityBanner[] = [];
  const wetMaterials: THREE.MeshStandardMaterial[] = [];
  const generated: { dispose(): void }[] = [];
  const rng = new Rng(20260117);
  let rippleMesh: THREE.InstancedMesh | null = null;
  const ripplePositions: { x: number; z: number; base: number }[] = [];

  const [spireCity, blocksCity, propsCity, pillarCity, spireLod1, spireLod2, blockLod1, blockLod2, propLod1, propLod2] = await Promise.all([
    assets.loadCity('temple_spire'),
    assets.loadCity('city_blocks'),
    assets.loadCity('city_props'),
    assets.loadCity('destructible_pillar'),
    assets.loadCityLod('temple_spire', 1),
    assets.loadCityLod('temple_spire', 2),
    assets.loadCityLod('city_blocks', 1),
    assets.loadCityLod('city_blocks', 2),
    assets.loadCityLod('city_props', 1),
    assets.loadCityLod('city_props', 2),
  ]);

  // ---------- Ground & Golden Temple Plaza ----------
  const sandstoneTex = createSandstoneTexture(assets);
  const plazaTex = createPlazaTexture(assets);
  const floorMat = assets.trackGenerated(
    new THREE.MeshStandardMaterial({ map: sandstoneTex, color: 0xffffff, roughness: 0.94, metalness: 0.02 }),
  );
  const plazaMat = assets.trackGenerated(
    new THREE.MeshStandardMaterial({
      map: plazaTex,
      roughness: 0.58,
      metalness: 0.22,
      emissive: 0x3d2408,
      emissiveIntensity: 0.55,
    }),
  );
  const goldMat = assets.trackGenerated(
    new THREE.MeshStandardMaterial({
      color: 0xf0bf62,
      roughness: 0.28,
      metalness: 0.86,
      emissive: 0x6b3d0b,
      emissiveIntensity: 0.75,
    }),
  );
  const waterTex = createWaterNormalTexture(assets);
  // r188-safe reflective water: physical clearcoat + env reflections + animated
  // normal map (no removed Water2/Refractor addons; no extra render pass).
  const waterMat = assets.trackGenerated(
    new THREE.MeshPhysicalMaterial({
      color: 0x1f8fd0,
      roughness: 0.06,
      metalness: 0.18,
      normalMap: waterTex,
      normalScale: new THREE.Vector2(1.45, 1.45),
      transparent: true,
      opacity: 0.86,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      specularIntensity: 1.2,
      envMapIntensity: 1.55,
      emissive: 0x083652,
      emissiveIntensity: 0.55,
    }),
  );
  wetMaterials.push(floorMat, plazaMat, waterMat);
  const glowMat = assets.trackGenerated(new THREE.MeshBasicMaterial({ color: 0x5fd8ff }));

  const groundGeo = assets.trackGenerated(new THREE.CylinderGeometry(60, 60, 0.5, 48));
  const ground = new THREE.Mesh(groundGeo, floorMat);
  ground.position.y = -0.25;
  ground.receiveShadow = true;
  ground.name = 'ground';
  group.add(ground);

  const plazaGeo = assets.trackGenerated(new THREE.CircleGeometry(ARENA_RADIUS, 64));
  const plaza = new THREE.Mesh(plazaGeo, plazaMat);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.02;
  plaza.receiveShadow = true;
  plaza.name = 'golden_temple_plaza';
  group.add(plaza);

  const ringGeo = assets.trackGenerated(new THREE.RingGeometry(0.96, 1.0, 64));
  const goldRings = new THREE.InstancedMesh(ringGeo, goldMat, 4);
  goldRings.name = 'plaza_gold_rings';
  _dummy.position.set(0, 0.045, 0);
  _dummy.rotation.set(-Math.PI / 2, 0, 0);
  _dummy.scale.set(ARENA_RADIUS + 0.15, ARENA_RADIUS + 0.15, 1);
  _dummy.updateMatrix();
  goldRings.setMatrixAt(0, _dummy.matrix);
  _dummy.position.set(0, 0.05, 0);
  _dummy.scale.set(8.15, 8.15, 1);
  _dummy.updateMatrix();
  goldRings.setMatrixAt(1, _dummy.matrix);

  const spokeGeo = assets.trackGenerated(new THREE.PlaneGeometry(0.16, ARENA_RADIUS - 8.4));
  const spokes = new THREE.InstancedMesh(spokeGeo, goldMat, 8);
  spokes.name = 'plaza_spokes';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const rMid = (8.2 + ARENA_RADIUS - 0.4) / 2;
    _dummy.position.set(Math.cos(a) * rMid, 0.043, Math.sin(a) * rMid);
    _dummy.rotation.set(-Math.PI / 2, 0, -a + Math.PI / 2);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    spokes.setMatrixAt(i, _dummy.matrix);
  }
  spokes.instanceMatrix.needsUpdate = true;
  group.add(spokes);

  // Temple courtyard steps (collidable, autostep-friendly 0.25m risers) as one instanced draw.
  const stepRadii = [8.6, 7.5, 6.4, 5.4];
  const stepGeo = assets.trackGenerated(new THREE.CylinderGeometry(1, 1, 0.25, 48));
  const steps = new THREE.InstancedMesh(stepGeo, floorMat, stepRadii.length);
  steps.name = 'temple_steps';
  steps.receiveShadow = true;
  for (let i = 0; i < stepRadii.length; i++) {
    const r = stepRadii[i];
    const y = 0.125 + i * 0.25;
    _dummy.position.set(0, y, -19);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(r + 0.09, 1, r + 0.09);
    _dummy.updateMatrix();
    steps.setMatrixAt(i, _dummy.matrix);
    physics.addStaticCylinder(0, y, -19, r, 0.125);
  }
  steps.instanceMatrix.needsUpdate = true;
  group.add(steps);

  // Sacred water pool + Temple Kund (instanced circles share one animated water material).
  const poolX = -17.4;
  const poolZ = 4.2;
  const poolRadius = 2.9;
  const kundX = 16.2;
  const kundZ = 5.6;
  const kundRadius = 3.1;
  const waterCircle = assets.trackGenerated(new THREE.CircleGeometry(1, 48));
  const waterDiscs = new THREE.InstancedMesh(waterCircle, waterMat, 2);
  waterDiscs.name = 'sacred_water_discs';
  _dummy.position.set(poolX, 0.06, poolZ);
  _dummy.rotation.set(-Math.PI / 2, 0, 0);
  _dummy.scale.set(poolRadius, poolRadius, 1);
  _dummy.updateMatrix();
  waterDiscs.setMatrixAt(0, _dummy.matrix);
  _dummy.position.set(kundX, 0.06, kundZ);
  _dummy.scale.set(kundRadius, kundRadius, 1);
  _dummy.updateMatrix();
  waterDiscs.setMatrixAt(1, _dummy.matrix);
  waterDiscs.instanceMatrix.needsUpdate = true;
  group.add(waterDiscs);
  _dummy.position.set(poolX, 0.07, poolZ);
  _dummy.rotation.set(-Math.PI / 2, 0, 0);
  _dummy.scale.set(poolRadius + 0.35, poolRadius + 0.35, 1);
  _dummy.updateMatrix();
  goldRings.setMatrixAt(2, _dummy.matrix);
  _dummy.position.set(kundX, 0.075, kundZ);
  _dummy.scale.set(kundRadius + 0.42, kundRadius + 0.42, 1);
  _dummy.updateMatrix();
  goldRings.setMatrixAt(3, _dummy.matrix);
  goldRings.instanceMatrix.needsUpdate = true;
  group.add(goldRings);
  const kundStepGeo = assets.trackGenerated(new THREE.RingGeometry(kundRadius + 0.42, kundRadius + 1.05, 48));
  const kundStep = new THREE.Mesh(kundStepGeo, floorMat);
  kundStep.rotation.x = -Math.PI / 2;
  kundStep.position.set(kundX, 0.056, kundZ);
  kundStep.receiveShadow = true;
  group.add(kundStep);
  waterZones.push({ x: poolX, z: poolZ, radius: poolRadius });
  waterZones.push({ x: kundX, z: kundZ, radius: kundRadius });
  const canalX = kundX;
  const canalTop = 2.3;
  const canalBottom = -5.4;
  const canalWidth = 2.4;
  const canalLen = Math.abs(canalTop - canalBottom);
  const canalMid = (canalTop + canalBottom) / 2;
  const canalGeo = assets.trackGenerated(new THREE.PlaneGeometry(canalWidth, canalLen));
  const canal = new THREE.Mesh(canalGeo, waterMat);
  canal.rotation.x = -Math.PI / 2;
  canal.position.set(canalX, 0.058, canalMid);
  canal.name = 'temple_canal';
  group.add(canal);
  const canalEdgeGeo = assets.trackGenerated(new THREE.BoxGeometry(0.16, 0.14, canalLen));
  const canalEdges = new THREE.InstancedMesh(canalEdgeGeo, goldMat, 2);
  canalEdges.name = 'canal_edges';
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    _dummy.position.set(canalX + side * (canalWidth / 2 + 0.08), 0.07, canalMid);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    canalEdges.setMatrixAt(i, _dummy.matrix);
  }
  canalEdges.instanceMatrix.needsUpdate = true;
  group.add(canalEdges);
  for (let i = 0; i < 4; i++) {
    const z = canalTop - ((i + 0.5) / 4) * canalLen;
    waterZones.push({ x: canalX, z, radius: canalWidth * 0.74 });
  }
  const kundBubbleGeo = assets.trackGenerated(new THREE.RingGeometry(0.5, 0.62, 20));
  rippleMesh = new THREE.InstancedMesh(kundBubbleGeo, glowMat, 3);
  rippleMesh.name = 'kund_ripples';
  rippleMesh.frustumCulled = false;
  rippleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  ripplePositions.push(
    { x: kundX - 1.4, z: kundZ - 0.8, base: 0.6 },
    { x: kundX, z: kundZ + 0.8, base: 0.85 },
    { x: kundX + 1.4, z: kundZ - 0.2, base: 1.1 },
  );
  for (let i = 0; i < 3; i++) {
    _dummy.position.set(ripplePositions[i].x, 0.09, ripplePositions[i].z);
    _dummy.rotation.set(-Math.PI / 2, 0, 0);
    _dummy.scale.set(ripplePositions[i].base, ripplePositions[i].base, 1);
    _dummy.updateMatrix();
    rippleMesh.setMatrixAt(i, _dummy.matrix);
  }
  rippleMesh.instanceMatrix.needsUpdate = true;
  group.add(rippleMesh);

  // Golden Temple Spire at the north edge, scaled to manifest canon height (THREE.LOD when LODs exist).
  const spireNode = spireCity.nodes.get('Temple_Spire');
  if (spireNode) {
    const spireHeight = ASSETS.temple_spire.height;
    const spireScale = spireHeight / Math.max(0.01, spireNode.size.y);
    makeLodOrMesh(
      'Temple_Spire',
      group,
      spireNode,
      spireLod1?.nodes.get('Temple_Spire'),
      spireLod2?.nodes.get('Temple_Spire'),
      { x: 0, y: 0.75, z: -19, yaw: 0, scale: spireScale },
      [0, 26, 46],
    );
    const radius = Math.max(2.4, Math.min(spireNode.size.x, spireNode.size.z) * spireScale * 0.36);
    physics.addStaticCylinder(0, spireHeight / 2, -19, radius, spireHeight / 2);
    obstacles.push(
      new THREE.Box3(
        new THREE.Vector3(-spireNode.size.x * spireScale * 0.5, 0, -19 - spireNode.size.z * spireScale * 0.5),
        new THREE.Vector3(spireNode.size.x * spireScale * 0.5, spireHeight, -19 + spireNode.size.z * spireScale * 0.5),
      ),
    );
  }

  // ---------- City blocks: skyline ring + jumpable sandstone rooftops ----------
  const haat = blocksCity.nodes.get('block_haat');
  const haveli = blocksCity.nodes.get('block_haveli');
  const tower = blocksCity.nodes.get('block_tower');

  const skylineTypes: { node: CityNodeData | undefined; count: number; scaleMin: number; scaleMax: number }[] = [
    { node: haveli, count: 7, scaleMin: 1.45, scaleMax: 1.85 },
    { node: haat, count: 6, scaleMin: 1.5, scaleMax: 1.9 },
    { node: tower, count: 5, scaleMin: 1.35, scaleMax: 1.75 },
  ];
  const buildings: { x: number; z: number; yaw: number; scale: number; node: CityNodeData }[] = [];
  const skylineSets: { node: CityNodeData; placements: Placement[] }[] = [];
  let angleCursor = 0.34;
  for (const spec of skylineTypes) {
    if (!spec.node) continue;
    const placements: Placement[] = [];
    for (let i = 0; i < spec.count; i++) {
      const angle = angleCursor + (i / spec.count) * Math.PI * 2;
      const radius = rng.range(33, 43);
      const scale = rng.range(spec.scaleMin, spec.scaleMax);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const yaw = -angle + Math.PI + rng.range(-0.22, 0.22);
      placements.push({ x, z, yaw, scale });
      buildings.push({ x, z, yaw, scale, node: spec.node });
      angleCursor += 0.17;
    }
    skylineSets.push({ node: spec.node, placements });
  }
  // Skyline blocks: one InstancedMesh per block type across the whole ring keeps the
  // distant city at 3 draw calls (LOD detail is reserved for rooftops, stalls and spire).
  for (const set of skylineSets) {
    makeInstanced(set.node, set.placements, group, `skyline_${set.node.name}`, false);
  }

  // Jumpable rooftops (scaled to double-jump reachable heights) with Rapier boxes.
  const roofSpecs: { x: number; z: number; targetH: number; yaw: number }[] = [
    { x: -8.4, z: 5.2, targetH: 2.3, yaw: 0.1 },
    { x: -9.2, z: -4.2, targetH: 3.0, yaw: -0.25 },
    { x: 8.8, z: 4.8, targetH: 2.6, yaw: 0.32 },
    { x: 8.2, z: -5.4, targetH: 3.5, yaw: -0.12 },
    { x: 0.4, z: -10.2, targetH: 2.9, yaw: 0.04 },
  ];
  if (haat) {
    const roofPlacements: Placement[] = [];
    for (const roof of roofSpecs) {
      let scale = roof.targetH / Math.max(0.2, haat.size.y);
      const maxFoot = 6.6;
      const foot = Math.max(haat.size.x, haat.size.z) * scale;
      if (foot > maxFoot) scale *= maxFoot / foot;
      const h = haat.size.y * scale;
      const hx = (haat.size.x * scale) / 2;
      const hz = (haat.size.z * scale) / 2;
      roofPlacements.push({ x: roof.x, z: roof.z, yaw: roof.yaw, scale });
      physics.addStaticBox(roof.x, h / 2, roof.z, hx * 0.94, h / 2, hz * 0.94, roof.yaw);
      const cs = Math.abs(Math.cos(roof.yaw));
      const sn = Math.abs(Math.sin(roof.yaw));
      const ex = hx * cs + hz * sn;
      const ez = hx * sn + hz * cs;
      obstacles.push(
        new THREE.Box3(
          new THREE.Vector3(roof.x - ex, 0, roof.z - ez),
          new THREE.Vector3(roof.x + ex, h, roof.z + ez),
        ),
      );
      footprints.push({ x: roof.x, z: roof.z, hx, hz, yaw: roof.yaw, kind: 'roof' });
      climbWalls.push({ x: roof.x, z: roof.z, hx, hz, yaw: roof.yaw, height: h });
    }
    // All five jumpable rooftops share one instanced draw (and one shadow draw).
    makeInstanced(haat, roofPlacements, group, 'jumpable_rooftops');
  }

  // ---------- City props (instanced, with static colliders) ----------
  const arch = propsCity.nodes.get('prop_arch_gate');
  const lanternA = propsCity.nodes.get('prop_lantern_a');
  const lanternB = propsCity.nodes.get('prop_lantern_b');
  const stallA = propsCity.nodes.get('prop_market_stall_a');
  const stallB = propsCity.nodes.get('prop_market_stall_b');
  const boulderA = propsCity.nodes.get('prop_boulder_a');
  const boulderB = propsCity.nodes.get('prop_boulder_b');
  const boulderC = propsCity.nodes.get('prop_boulder_c');

  if (arch) {
    const scale = 1.35;
    const p: Placement = { x: 0, z: 21.4, yaw: 0, scale };
    makeLodOrMesh(
      'arch_gate',
      group,
      arch,
      propLod1?.nodes.get('prop_arch_gate'),
      propLod2?.nodes.get('prop_arch_gate'),
      p,
      [0, 16, 30],
    );
    const hx = (arch.size.x * scale) / 2;
    const hz = (arch.size.z * scale) / 2;
    const h = arch.size.y * scale;
    const pierX = Math.max(1.6, hx * 0.72);
    physics.addStaticBox(-pierX, h / 2, p.z, hx * 0.24, h / 2, hz * 0.85);
    physics.addStaticBox(pierX, h / 2, p.z, hx * 0.24, h / 2, hz * 0.85);
    obstacles.push(new THREE.Box3(new THREE.Vector3(-hx, 0, p.z - hz), new THREE.Vector3(hx, h, p.z + hz)));
    footprints.push({ x: p.x, z: p.z, hx, hz, yaw: 0, kind: 'arch' });
  }

  if (lanternA) {
    const placements: Placement[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const x = Math.cos(a) * 20.4;
      const z = Math.sin(a) * 20.4;
      if (z > 19 && Math.abs(x) < 3.4) continue;
      placements.push({ x, z, yaw: -a + Math.PI / 2, scale: 1.45 });
      physics.addStaticCylinder(x, 1.3, z, 0.24, 1.3);
    }
    makeInstanced(lanternA, placements, group, 'lanterns_ring');
  }
  if (lanternB) {
    const placements: Placement[] = [];
    for (let i = 0; i < 4; i++) {
      const sx = i % 2 === 0 ? -1 : 1;
      const s = i < 2 ? 1 : -1;
      const x = sx * 4.6;
      const z = -14.2 + s * 0.9;
      placements.push({ x, z, yaw: sx * 0.5, scale: 1.3 });
      physics.addStaticCylinder(x, 1.2, z, 0.24, 1.2);
    }
    makeInstanced(lanternB, placements, group, 'lanterns_temple');
  }

  const stallPlacements: { node: CityNodeData; x: number; z: number; yaw: number }[] = [];
  const destructibles: DestructibleRuntime[] = [];
  const hiddenMatrix = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001);
  if (stallA) {
    stallPlacements.push({ node: stallA, x: 18.4, z: 9.6, yaw: -0.6 });
    stallPlacements.push({ node: stallA, x: -12.8, z: 14.4, yaw: 0.8 });
  }
  if (stallB) {
    stallPlacements.push({ node: stallB, x: 14.6, z: -13.4, yaw: -2.2 });
    stallPlacements.push({ node: stallB, x: -16.8, z: -9.2, yaw: 2.4 });
  }
  // Market stalls of each type share one instanced draw; breaking zeroes the instance matrix.
  const stallScale = 1.4;
  const stallGroups = new Map<string, { node: CityNodeData; placements: Placement[] }>();
  for (const stall of stallPlacements) {
    const entry = stallGroups.get(stall.node.name) ?? { node: stall.node, placements: [] };
    entry.placements.push({ x: stall.x, z: stall.z, yaw: stall.yaw, scale: stallScale });
    stallGroups.set(stall.node.name, entry);
  }
  const stallInstances = new Map<string, { mesh: THREE.InstancedMesh; matrices: THREE.Matrix4[] }>();
  for (const [name, entry] of stallGroups) {
    const mesh = new THREE.InstancedMesh(entry.node.normalized, entry.node.material, entry.placements.length);
    mesh.name = `stalls_${name}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const matrices: THREE.Matrix4[] = [];
    for (let i = 0; i < entry.placements.length; i++) {
      const p = entry.placements[i];
      _dummy.position.set(p.x, p.y ?? 0, p.z);
      _dummy.rotation.set(0, p.yaw, 0);
      _dummy.scale.setScalar(p.scale);
      _dummy.updateMatrix();
      const matrix = _dummy.matrix.clone();
      matrices.push(matrix);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    stallInstances.set(name, { mesh, matrices });
  }
  const stallCursor = new Map<string, number>();
  for (const stall of stallPlacements) {
    const baseName = stall.node.name;
    const inst = stallInstances.get(baseName);
    if (!inst) continue;
    const instanceIndex = stallCursor.get(baseName) ?? 0;
    stallCursor.set(baseName, instanceIndex + 1);
    const scale = stallScale;
    const hx = (stall.node.size.x * scale) / 2;
    const hz = (stall.node.size.z * scale) / 2;
    const h = stall.node.size.y * scale;
    const collider = physics.addStaticBox(stall.x, h / 2, stall.z, hx * 0.86, h / 2, hz * 0.86, stall.yaw);
    const cs = Math.abs(Math.cos(stall.yaw));
    const sn = Math.abs(Math.sin(stall.yaw));
    obstacles.push(
      new THREE.Box3(
        new THREE.Vector3(stall.x - (hx * cs + hz * sn), 0, stall.z - (hx * sn + hz * cs)),
        new THREE.Vector3(stall.x + (hx * cs + hz * sn), h, stall.z + (hx * sn + hz * cs)),
      ),
    );
    footprints.push({ x: stall.x, z: stall.z, hx, hz, yaw: stall.yaw, kind: 'stall' });
    destructibles.push({
      kind: 'stall',
      position: new THREE.Vector3(stall.x, 0, stall.z),
      radius: Math.max(hx, hz) * 0.85,
      height: h,
      broken: false,
      respawn: 0,
      collider,
      makeCollider: () => physics.addStaticBox(stall.x, h / 2, stall.z, hx * 0.86, h / 2, hz * 0.86, stall.yaw),
      hide: () => {
        inst.mesh.setMatrixAt(instanceIndex, hiddenMatrix);
        inst.mesh.instanceMatrix.needsUpdate = true;
      },
      show: () => {
        inst.mesh.setMatrixAt(instanceIndex, inst.matrices[instanceIndex]);
        inst.mesh.instanceMatrix.needsUpdate = true;
      },
      debris: [],
    });
  }

  const boulderSpecs: { node: CityNodeData | undefined; x: number; z: number }[] = [
    { node: boulderA, x: 5.4, z: 10.6 },
    { node: boulderB, x: -6.6, z: -11.2 },
    { node: boulderC, x: 12.6, z: -2.8 },
  ];
  let boulderMesh: THREE.InstancedMesh | null = null;
  for (const b of boulderSpecs) {
    if (!b.node) continue;
    const scale = 1.15;
    const boulderMesh2 = makeInstanced(b.node, [{ x: b.x, z: b.z, yaw: rng.range(0, Math.PI * 2), scale }], group, `boulder_${b.node.name}`);
    const radius = Math.max(0.55, Math.min(b.node.size.x, b.node.size.z) * scale * 0.4);
    const h = b.node.size.y * scale;
    const collider = physics.addStaticCylinder(b.x, h / 2, b.z, radius, h / 2);
    if (boulderMesh2) {
      const meshRef = boulderMesh2;
      _dummy.position.set(b.x, 0, b.z);
      _dummy.rotation.set(0, rng.range(-0.4, 0.4), 0);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      const restoreMatrix = _dummy.matrix.clone();
      destructibles.push({
        kind: 'boulder',
        position: new THREE.Vector3(b.x, 0, b.z),
        radius,
        height: h,
        broken: false,
        respawn: 0,
        collider,
        makeCollider: () => physics.addStaticCylinder(b.x, h / 2, b.z, radius, h / 2),
        hide: () => {
          meshRef.setMatrixAt(0, hiddenMatrix);
          meshRef.instanceMatrix.needsUpdate = true;
        },
        show: () => {
          meshRef.setMatrixAt(0, restoreMatrix);
          meshRef.instanceMatrix.needsUpdate = true;
        },
        debris: [],
      });
    }
  }
  void boulderMesh;

  // Destructible wooden crates (instanced, 1 draw call).
  const woodTex = createWoodTexture(assets);
  const woodMat = assets.trackGenerated(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.86, metalness: 0.04 }));
  const crateGeo = assets.trackGenerated(new THREE.BoxGeometry(1.05, 1.05, 1.05));
  const crateSpots: { x: number; z: number }[] = [
    { x: 5.4, z: 8.6 },
    { x: 6.2, z: 8.1 },
    { x: -3.6, z: 9.4 },
    { x: 13.4, z: 0.2 },
    { x: -12.6, z: 6.6 },
    { x: 3.4, z: -8.2 },
  ];
  const crates = new THREE.InstancedMesh(crateGeo, woodMat, crateSpots.length);
  crates.name = 'wooden_crates';
  crates.castShadow = true;
  crates.receiveShadow = true;
  const crateMatrices: THREE.Matrix4[] = [];
  const crateZero = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001);
  for (let i = 0; i < crateSpots.length; i++) {
    const spot = crateSpots[i];
    const yaw = (i * 0.71) % Math.PI;
    _dummy.position.set(spot.x, 0.525, spot.z);
    _dummy.rotation.set(0, yaw, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    const m = _dummy.matrix.clone();
    crateMatrices.push(m);
    crates.setMatrixAt(i, m);
  }
  crates.instanceMatrix.needsUpdate = true;
  group.add(crates);
  for (let i = 0; i < crateSpots.length; i++) {
    const spot = crateSpots[i];
    const idx = i;
    const collider = physics.addStaticBox(spot.x, 0.52, spot.z, 0.52, 0.52, 0.52);
    destructibles.push({
      kind: 'crate',
      position: new THREE.Vector3(spot.x, 0, spot.z),
      radius: 0.62,
      height: 1.05,
      broken: false,
      respawn: 0,
      collider,
      makeCollider: () => physics.addStaticBox(spot.x, 0.52, spot.z, 0.52, 0.52, 0.52),
      hide: () => {
        crates.setMatrixAt(idx, crateZero);
        crates.instanceMatrix.needsUpdate = true;
      },
      show: () => {
        crates.setMatrixAt(idx, crateMatrices[idx]);
        crates.instanceMatrix.needsUpdate = true;
      },
      debris: [],
    });
  }

  // ---------- Distant skyline spires, horizon haze, crimson banners ----------
  if (spireNode) {
    const spireHeight = ASSETS.temple_spire.height;
    const spireBaseScale = spireHeight / Math.max(0.01, spireNode.size.y);
    const distantPlacements: Placement[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.31;
      const r = 50 + (i % 3) * 3.1;
      distantPlacements.push({
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        yaw: -a + Math.PI,
        scale: spireBaseScale * (0.82 + (i % 4) * 0.17),
      });
    }
    makeInstanced(spireNode, distantPlacements, group, 'distant_skyline_spires', false);
  }
  const hazeTex = createHazeTexture(assets);
  const hazeMat = assets.trackGenerated(
    new THREE.MeshBasicMaterial({
      map: hazeTex,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      side: THREE.BackSide,
      toneMapped: false,
      fog: false,
    }),
  );
  const hazeGeo = assets.trackGenerated(new THREE.CylinderGeometry(72, 72, 34, 32, 1, true));
  const horizonHaze = new THREE.Mesh(hazeGeo, hazeMat);
  horizonHaze.position.y = 14;
  horizonHaze.renderOrder = -1;
  horizonHaze.name = 'horizon_haze';
  group.add(horizonHaze);

  const bannerTex = createBannerTexture(assets);
  const bannerMat = assets.trackGenerated(
    new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.82, metalness: 0.04, side: THREE.DoubleSide, emissive: 0x3a0610, emissiveIntensity: 0.45 }),
  );
  const bannerPositions: { x: number; z: number }[] = [
    { x: 11.4, z: -0.4 },
    { x: -11.4, z: -0.8 },
    { x: 3.0, z: 10.2 },
    { x: -3.0, z: 10.2 },
  ];
  const poleGeo = assets.trackGenerated(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 6));
  const goldPoleMat = assets.trackGenerated(new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.7, metalness: 0.5 }));
  const bannerPoles = new THREE.InstancedMesh(poleGeo, goldPoleMat, bannerPositions.length);
  bannerPoles.name = 'crimson_banner_poles';
  bannerPoles.castShadow = false;
  const clothGeo = assets.trackGenerated(new THREE.PlaneGeometry(0.85, 2.05));
  const bannerCloths = new THREE.InstancedMesh(clothGeo, bannerMat, bannerPositions.length);
  bannerCloths.name = 'crimson_banners';
  bannerCloths.castShadow = false;
  for (let i = 0; i < bannerPositions.length; i++) {
    const bp = bannerPositions[i];
    const yaw = Math.atan2(-bp.x, -bp.z);
    _dummy.position.set(bp.x, 1.7, bp.z);
    _dummy.rotation.set(0, yaw, 0);
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    bannerPoles.setMatrixAt(i, _dummy.matrix);
    _dummy.position.set(bp.x + Math.cos(yaw) * 0.12, 2.25, bp.z - Math.sin(yaw) * 0.12);
    _dummy.updateMatrix();
    bannerCloths.setMatrixAt(i, _dummy.matrix);
    crimsonBanners.push({ x: bp.x, z: bp.z });
  }
  bannerPoles.instanceMatrix.needsUpdate = true;
  bannerCloths.instanceMatrix.needsUpdate = true;
  group.add(bannerPoles);
  group.add(bannerCloths);

  // ---------- Destructible pillars + Voronoi debris ----------
  const intactNode = pillarCity.nodes.get('pillar_intact');
  const chunkNodes: CityNodeData[] = [];
  for (let i = 1; i <= 8; i++) {
    const node = pillarCity.nodes.get(`pillar_chunk_0${i}`);
    if (node) chunkNodes.push(node);
  }
  const pillars: PillarRuntime[] = [];
  let pillarInstanced: THREE.InstancedMesh | null = null;
  if (intactNode) {
    const scale = ASSETS.destructible_pillar.height / Math.max(0.01, intactNode.size.y);
    const pillarHeight = intactNode.size.y * scale;
    const pillarRadius = Math.max(0.45, Math.min(intactNode.size.x, intactNode.size.z) * scale * 0.48);
    pillarInstanced = new THREE.InstancedMesh(intactNode.normalized, intactNode.material, 8);
    pillarInstanced.name = 'destructible_pillars';
    pillarInstanced.castShadow = true;
    pillarInstanced.receiveShadow = true;
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const x = Math.cos(angle) * PILLAR_RING;
      const z = Math.sin(angle) * PILLAR_RING;
      _dummy.position.set(x, 0, z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(scale);
      _dummy.updateMatrix();
      const matrix = _dummy.matrix.clone();
      pillarInstanced.setMatrixAt(i, matrix);
      const collider = physics.addStaticCylinder(x, pillarHeight / 2, z, pillarRadius, pillarHeight / 2);
      pillars.push({
        index: i,
        position: new THREE.Vector3(x, 0, z),
        matrix,
        collider,
        radius: pillarRadius,
        broken: false,
        respawn: 0,
        debris: [],
      });
      footprints.push({ x, z, hx: pillarRadius, hz: pillarRadius, yaw: 0, kind: 'roof' });
    }
    pillarInstanced.instanceMatrix.needsUpdate = true;
    group.add(pillarInstanced);
  }

  const arenaWalls = [
    [0, 26, 27, 1],
    [0, -26, 27, 1],
    [26, 0, 1, 27],
    [-26, 0, 1, 27],
  ];
  for (const [x, z, hx, hz] of arenaWalls) {
    physics.addStaticBox(x, 2, z, hx, 2.5, hz);
  }
  physics.addStaticBox(0, -0.5, 0, 30, 0.5, 30);

  const spawnPoints: THREE.Vector3[] = [
    new THREE.Vector3(7, 0, 6),
    new THREE.Vector3(-7, 0, 6),
    new THREE.Vector3(10, 0, -1),
    new THREE.Vector3(-10, 0, -1),
    new THREE.Vector3(5, 0, -9),
    new THREE.Vector3(-5, 0, -9),
  ];

  let debrisCount = 0;
  let elapsedTime = 0;
  let destructiblesBroken = 0;
  const rockDebrisMat = assets.trackGenerated(
    new THREE.MeshStandardMaterial({ color: 0x7d6248, roughness: 0.96, metalness: 0.02 }),
  );

  const cleanupDestructibleDebris = (d: DestructibleRuntime): void => {
    for (const piece of d.debris) {
      physics.removeBody(piece.body);
      group.remove(piece.mesh);
      piece.geometry.dispose();
      assets.registry.untrack(piece.geometry);
    }
    d.debris.length = 0;
  };

  const breakDestructible = (d: DestructibleRuntime, impulse: THREE.Vector3, force: number): boolean => {
    if (d.broken) return false;
    d.broken = true;
    d.respawn = 16;
    destructiblesBroken += 1;
    d.hide();
    physics.removeCollider(d.collider);
    d.collider = null;
    const chunks = d.kind === 'crate' ? 3 : 4;
    for (let i = 0; i < chunks; i++) {
      const geo = assets.trackGenerated(new THREE.BoxGeometry(0.42, 0.42, 0.42));
      const mesh = new THREE.Mesh(geo, d.kind === 'boulder' ? rockDebrisMat : woodMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const px = d.position.x + rng.range(-0.35, 0.35);
      const py = Math.max(0.3, d.height * (0.35 + i * 0.12));
      const pz = d.position.z + rng.range(-0.35, 0.35);
      mesh.position.set(px, py, pz);
      group.add(mesh);
      const body = physics.createDynamicBox(px, py, pz, 0.2, 0.2, 0.2);
      body.applyImpulse(
        {
          x: (impulse.x * force * 0.5 + rng.range(-1.2, 1.2)) * body.mass(),
          y: (force * 0.42 + rng.range(0.5, 1.8)) * body.mass(),
          z: (impulse.z * force * 0.5 + rng.range(-1.2, 1.2)) * body.mass(),
        },
        true,
      );
      d.debris.push({ mesh, body, geometry: geo, timer: 4.2 });
    }
    return true;
  };

  const breakDestructiblesNear = (position: THREE.Vector3, radius: number, impulse: THREE.Vector3, force: number): number => {
    let broken = 0;
    for (const d of destructibles) {
      if (d.broken) continue;
      const dx = d.position.x - position.x;
      const dz = d.position.z - position.z;
      if (Math.hypot(dx, dz) <= radius + d.radius) {
        if (breakDestructible(d, impulse, force)) broken += 1;
      }
    }
    return broken;
  };

  const spawnDebris = (pillar: PillarRuntime, impulse: THREE.Vector3, force: number): void => {
    for (const node of chunkNodes) {
      const geometry = assets.trackGenerated(node.geometry.clone());
      const mesh = new THREE.Mesh(geometry, node.material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      chunkLocalOffset(node, _chunkOffset);
      const px = pillar.position.x + _chunkOffset.x;
      const py = Math.max(0.4, _chunkOffset.y);
      const pz = pillar.position.z + _chunkOffset.z;
      mesh.position.set(px, py, pz);
      mesh.quaternion.copy(node.nodeQuaternion);
      group.add(mesh);

      const posAttr = geometry.getAttribute('position');
      const hull = new Float32Array(posAttr.count * 3);
      for (let i = 0; i < posAttr.count; i++) {
        hull[i * 3] = posAttr.getX(i);
        hull[i * 3 + 1] = posAttr.getY(i);
        hull[i * 3 + 2] = posAttr.getZ(i);
      }
      const bb = geometry.boundingBox ?? (geometry.computeBoundingBox(), geometry.boundingBox);
      const half = bb
        ? { x: Math.max(0.08, (bb.max.x - bb.min.x) * 0.5), y: Math.max(0.08, (bb.max.y - bb.min.y) * 0.5), z: Math.max(0.08, (bb.max.z - bb.min.z) * 0.5) }
        : { x: 0.25, y: 0.25, z: 0.25 };
      const body = physics.createDebrisBody(
        px,
        py,
        pz,
        { x: node.nodeQuaternion.x, y: node.nodeQuaternion.y, z: node.nodeQuaternion.z, w: node.nodeQuaternion.w },
        hull,
        half,
      );
      const scatterX = _chunkOffset.x * 2 + rng.range(-0.6, 0.6);
      const scatterZ = _chunkOffset.z * 2 + rng.range(-0.6, 0.6);
      body.applyImpulse(
        {
          x: (impulse.x * force + scatterX * force * 0.35) * body.mass(),
          y: (force * 0.55 + rng.range(0.6, 1.8)) * body.mass(),
          z: (impulse.z * force + scatterZ * force * 0.35) * body.mass(),
        },
        true,
      );
      body.applyTorqueImpulse(
        { x: rng.range(-0.4, 0.4) * body.mass(), y: rng.range(-0.4, 0.4) * body.mass(), z: rng.range(-0.4, 0.4) * body.mass() },
        true,
      );
      pillar.debris.push({ mesh, body, geometry, timer: 4 });
      debrisCount += 1;
    }
  };

  const breakPillar = (index: number, impulse: THREE.Vector3, force: number): boolean => {
    const pillar = pillars[index];
    if (!pillar || pillar.broken) return false;
    pillar.broken = true;
    pillar.respawn = 14;
    if (pillarInstanced) {
      pillarInstanced.setMatrixAt(pillar.index, hiddenMatrix);
      pillarInstanced.instanceMatrix.needsUpdate = true;
    }
    physics.removeCollider(pillar.collider);
    pillar.collider = null;
    spawnDebris(pillar, impulse, force);
    return true;
  };

  const breakPillarsNear = (position: THREE.Vector3, radius: number, impulse: THREE.Vector3, force: number): number => {
    let broken = 0;
    for (const pillar of pillars) {
      if (pillar.broken) continue;
      const dx = pillar.position.x - position.x;
      const dz = pillar.position.z - position.z;
      if (Math.hypot(dx, dz) <= radius + pillar.radius * 0.6) {
        if (breakPillar(pillar.index, impulse, force)) broken += 1;
      }
    }
    breakDestructiblesNear(position, radius, impulse, force);
    return broken;
  };

  const cleanupDebris = (pillar: PillarRuntime): void => {
    for (const piece of pillar.debris) {
      physics.removeBody(piece.body);
      group.remove(piece.mesh);
      piece.geometry.dispose();
      assets.registry.untrack(piece.geometry);
      debrisCount = Math.max(0, debrisCount - 1);
    }
    pillar.debris.length = 0;
  };

  const restorePillar = (pillar: PillarRuntime): void => {
    if (!intactNode) return;
    cleanupDebris(pillar);
    pillar.broken = false;
    pillar.respawn = 0;
    if (pillarInstanced) {
      pillarInstanced.setMatrixAt(pillar.index, pillar.matrix);
      pillarInstanced.instanceMatrix.needsUpdate = true;
    }
    const pillarHeight = ASSETS.destructible_pillar.height;
    pillar.collider = physics.addStaticCylinder(
      pillar.position.x,
      pillarHeight / 2,
      pillar.position.z,
      pillar.radius,
      pillarHeight / 2,
    );
  };

  const resetPillars = (): void => {
    for (const pillar of pillars) {
      cleanupDebris(pillar);
      pillar.broken = false;
      pillar.respawn = 0;
      if (pillarInstanced) {
        pillarInstanced.setMatrixAt(pillar.index, pillar.matrix);
      }
      if (!pillar.collider && intactNode) {
        const pillarHeight = ASSETS.destructible_pillar.height;
        pillar.collider = physics.addStaticCylinder(
          pillar.position.x,
          pillarHeight / 2,
          pillar.position.z,
          pillar.radius,
          pillarHeight / 2,
        );
      }
    }
    if (pillarInstanced) pillarInstanced.instanceMatrix.needsUpdate = true;
    for (const d of destructibles) {
      cleanupDestructibleDebris(d);
      if (d.broken) {
        d.broken = false;
        d.respawn = 0;
        d.show();
      }
      if (!d.collider) d.collider = d.makeCollider();
    }
    destructiblesBroken = 0;
  };

  const update = (dtReal: number): void => {
    elapsedTime += dtReal;
    waterTex.offset.x = elapsedTime * 0.045;
    waterTex.offset.y = elapsedTime * 0.03;
    for (const pillar of pillars) {
      for (let i = pillar.debris.length - 1; i >= 0; i--) {
        const piece = pillar.debris[i];
        const t = piece.body.translation();
        const r = piece.body.rotation();
        piece.mesh.position.set(t.x, t.y, t.z);
        piece.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        piece.timer -= dtReal;
        if (piece.timer <= 0) {
          physics.removeBody(piece.body);
          group.remove(piece.mesh);
          piece.geometry.dispose();
          assets.registry.untrack(piece.geometry);
          pillar.debris.splice(i, 1);
          debrisCount = Math.max(0, debrisCount - 1);
        }
      }
      if (pillar.broken) {
        pillar.respawn -= dtReal;
        if (pillar.respawn <= 0) restorePillar(pillar);
      }
    }
    for (const d of destructibles) {
      for (let i = d.debris.length - 1; i >= 0; i--) {
        const piece = d.debris[i];
        const t = piece.body.translation();
        const r = piece.body.rotation();
        piece.mesh.position.set(t.x, t.y, t.z);
        piece.mesh.quaternion.set(r.x, r.y, r.z, r.w);
        piece.timer -= dtReal;
        if (piece.timer <= 0) {
          physics.removeBody(piece.body);
          group.remove(piece.mesh);
          piece.geometry.dispose();
          assets.registry.untrack(piece.geometry);
          d.debris.splice(i, 1);
        }
      }
      if (d.broken) {
        d.respawn -= dtReal;
        if (d.respawn <= 0) {
          cleanupDestructibleDebris(d);
          d.broken = false;
          d.respawn = 0;
          d.show();
          if (!d.collider) d.collider = d.makeCollider();
          destructiblesBroken = Math.max(0, destructiblesBroken - 1);
        }
      }
    }
    if (rippleMesh) {
      for (let i = 0; i < ripplePositions.length; i++) {
        const rp = ripplePositions[i];
        const s = rp.base + Math.sin(elapsedTime * 1.6 + i * 1.7) * 0.14;
        _dummy.position.set(rp.x, 0.09, rp.z);
        _dummy.rotation.set(-Math.PI / 2, 0, 0);
        _dummy.scale.set(Math.max(0.3, s), Math.max(0.3, s), 1);
        _dummy.updateMatrix();
        rippleMesh.setMatrixAt(i, _dummy.matrix);
      }
      rippleMesh.instanceMatrix.needsUpdate = true;
    }
  };

  const getPillarViews = (): CityPillarView[] =>
    pillars.map((p) => ({ index: p.index, x: p.position.x, z: p.position.z, broken: p.broken, respawn: p.respawn }));

  // Explicit LOD updates guarantee correct visibility across both WebGPU and
  // WebGL2 fallback backends and keep draw calls under the city budget.
  const lods: THREE.LOD[] = [];
  group.traverse((obj) => {
    const candidate = obj as THREE.Object3D & { isLOD?: boolean };
    if (candidate.isLOD) {
      const lod = obj as THREE.LOD;
      lod.autoUpdate = false;
      lods.push(lod);
    }
  });
  const updateLods = (camera: THREE.Camera): void => {
    for (const lod of lods) lod.update(camera);
  };

  const handle: CityWorldHandle = {
    group,
    obstacles,
    arenaRadius: ARENA_RADIUS,
    playerStart: new THREE.Vector3(0, 0, 12),
    spawnPoints,
    waterZones,
    footprints,
    climbWalls,
    crimsonBanners,
    wetMaterials,
    breakPillar,
    breakPillarsNear,
    breakDestructiblesNear,
    resetPillars,
    update,
    updateLods,
    getPillarStates: () => ({
      total: pillars.length,
      broken: pillars.filter((p) => p.broken).length,
      debris: debrisCount,
      destructiblesBroken,
      destructiblesTotal: destructibles.length,
    }),
    getPillarViews,
    isInWater: (x: number, z: number) =>
      waterZones.some((w) => Math.hypot(x - w.x, z - w.z) <= w.radius + 0.4),
    dispose() {
      for (const pillar of pillars) cleanupDebris(pillar);
      for (const d of destructibles) cleanupDestructibleDebris(d);
      for (const res of generated) res.dispose();
    },
  };
  return handle;
}
