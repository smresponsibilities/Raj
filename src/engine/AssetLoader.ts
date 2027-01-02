import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { ASSETS, type AssetEntry, type AssetId } from '../assets/manifest';
import { DisposalRegistry, type DisposableResource, type RegistryStats } from './DisposalRegistry';
import { applyCelShading, profileForCharacter, type CelShadingStats } from './CelShading';

type GltfResult = Awaited<ReturnType<GLTFLoader['loadAsync']>>;

export interface CharacterInstance {
  id: AssetId;
  asset: AssetEntry;
  /** Normalized wrapper: feet at y=0, centered on XZ, scaled to manifest height. */
  root: THREE.Group;
  model: THREE.Object3D;
  animations: THREE.AnimationClip[];
  clips: ReadonlyMap<string, THREE.AnimationClip>;
  mixer: THREE.AnimationMixer;
  heightScale: number;
  meshes: THREE.Mesh[];
  celStats?: CelShadingStats;
}

export interface CityNodeData {
  name: string;
  /** Geometry local to the named node (chunk centroids preserved for Voronoi debris). */
  geometry: THREE.BufferGeometry;
  /** Geometry baked and normalized so the footprint sits at XZ=0 and base at y=0. */
  normalized: THREE.BufferGeometry;
  material: THREE.Material;
  size: THREE.Vector3;
  nodePosition: THREE.Vector3;
  nodeQuaternion: THREE.Quaternion;
}

export interface LoadedCity {
  id: AssetId;
  entry: AssetEntry;
  nodes: Map<string, CityNodeData>;
  rawScene: THREE.Group;
}

export interface PointerableMesh extends THREE.Object3D {
  isMesh?: boolean;
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material | THREE.Material[];
}

function getMeshLike(obj: THREE.Object3D): THREE.Mesh | null {
  const candidate = obj as PointerableMesh;
  if (candidate.isMesh && candidate.geometry && candidate.material) return candidate as THREE.Mesh;
  return null;
}

function cloneMaterials(material: THREE.Material | THREE.Material[]): THREE.Material | THREE.Material[] {
  return Array.isArray(material) ? material.map((m) => m.clone()) : material.clone();
}

function mergeGeometryList(parts: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[]): THREE.BufferGeometry {
  let totalVertices = 0;
  const expanded: THREE.BufferGeometry[] = [];
  for (const part of parts) {
    const source = part.geometry;
    const work = source.clone();
    work.applyMatrix4(part.matrix);
    const nonIndexed = work.index ? work.toNonIndexed() : work;
    if (nonIndexed !== work) work.dispose();
    const pos = nonIndexed.getAttribute('position');
    totalVertices += pos ? pos.count : 0;
    expanded.push(nonIndexed);
  }
  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const uvs = new Float32Array(totalVertices * 2);
  let offset = 0;
  for (const geom of expanded) {
    const pos = geom.getAttribute('position');
    const nor = geom.getAttribute('normal');
    const uv = geom.getAttribute('uv');
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        const o = (offset + i) * 3;
        positions[o] = pos.getX(i);
        positions[o + 1] = pos.getY(i);
        positions[o + 2] = pos.getZ(i);
        if (nor) {
          normals[o] = nor.getX(i);
          normals[o + 1] = nor.getY(i);
          normals[o + 2] = nor.getZ(i);
        } else {
          normals[o + 1] = 1;
        }
        const u = (offset + i) * 2;
        if (uv) {
          uvs[u] = uv.getX(i);
          uvs[u + 1] = uv.getY(i);
        }
      }
      offset += pos.count;
    }
    geom.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Shared cached GLTF loader for every character and city asset.
 * Attaches MeshoptDecoder once, clones skinned characters with SkeletonUtils,
 * and tracks every geometry/texture/material for explicit disposal.
 */
export class AssetLoader {
  private readonly loader: GLTFLoader;
  private readonly gltfCache = new Map<string, Promise<GltfResult>>();
  private readonly instanceCache = new Map<string, Promise<CharacterInstance>>();
  private readonly characterFactory = new Map<AssetId, AssetEntry>();
  readonly registry = new DisposalRegistry();
  readonly baseUrl: string;

  constructor(baseUrl: string = import.meta.env.BASE_URL) {
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    this.baseUrl = baseUrl;
    for (const entry of Object.values(ASSETS)) this.characterFactory.set(entry.id, entry);
  }

  resolveUrl(path: string): string {
    const base = this.baseUrl.endsWith('/') ? this.baseUrl : `${this.baseUrl}/`;
    return `${base}${path.replace(/^\/+/, '')}`;
  }

  private async loadGltfByPath(path: string): Promise<GltfResult> {
    const cached = this.gltfCache.get(path);
    if (cached) return cached;
    const promise = this.loader.loadAsync(this.resolveUrl(path)).then((gltf) => {
      this.trackGltf(gltf);
      return gltf;
    });
    this.gltfCache.set(path, promise);
    return promise;
  }

  private trackGltf(gltf: GltfResult): void {
    gltf.scene.traverse((obj) => {
      const mesh = getMeshLike(obj);
      if (!mesh) return;
      if (mesh.geometry) this.registry.track(mesh.geometry);
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!material) continue;
        this.registry.track(material);
        for (const value of Object.values(material)) {
          if (value && typeof value === 'object' && 'isTexture' in value) {
            this.registry.track(value as THREE.Texture);
          }
        }
      }
    });
  }

  async load(id: AssetId): Promise<GltfResult> {
    const entry = ASSETS[id];
    return this.loadGltfByPath(entry.path);
  }

  async loadByPath(path: string): Promise<GltfResult> {
    return this.loadGltfByPath(path);
  }

  async getCharacterAsset(id: AssetId): Promise<AssetEntry> {
    return ASSETS[id];
  }

  private computeBounds(root: THREE.Object3D): THREE.Box3 {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const tmp = new THREE.Box3();
    const vertex = new THREE.Vector3();
    root.traverse((obj) => {
      const mesh = getMeshLike(obj);
      if (!mesh) return;
      const geometry = mesh.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bb = geometry.boundingBox;
      if (!bb) return;
      tmp.makeEmpty();
      for (let i = 0; i < 8; i++) {
        vertex.set(
          i & 1 ? bb.max.x : bb.min.x,
          i & 2 ? bb.max.y : bb.min.y,
          i & 4 ? bb.max.z : bb.min.z,
        );
        vertex.applyMatrix4(mesh.matrixWorld);
        tmp.expandByPoint(vertex);
      }
      if (!tmp.isEmpty()) box.union(tmp);
    });
    return box;
  }

  private buildCharacterInstance(id: AssetId, entry: AssetEntry, gltf: GltfResult): CharacterInstance {
    const raw = gltf.scene;
    const bounds = this.computeBounds(raw);
    const rawHeight = Math.max(0.01, bounds.max.y - bounds.min.y);
    const heightScale = entry.height / rawHeight;
    const center = bounds.getCenter(new THREE.Vector3());

    const wrapper = new THREE.Group();
    wrapper.name = `${id}_root`;
    const model = skeletonClone(raw);
    model.scale.multiplyScalar(heightScale);
    model.position.set(-center.x * heightScale, -bounds.min.y * heightScale, -center.z * heightScale);
    wrapper.add(model);

    const meshes: THREE.Mesh[] = [];
    model.traverse((obj) => {
      const mesh = getMeshLike(obj);
      if (!mesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      meshes.push(mesh);
    });

    const mixer = new THREE.AnimationMixer(model);
    const clipMap = new Map<string, THREE.AnimationClip>();
    for (const clip of gltf.animations) clipMap.set(clip.name, clip);

    // R14-3-T2: Guilty Gear cel treatment. Hero/boss models keep the subtle
    // inverted-hull ink outline; pooled demon scouts stay outline-free to keep
    // the combat draw-call budget under 60.
    const celStats = applyCelShading(model, profileForCharacter(id), {
      outline: id !== 'demon_scout',
      lodLevel: 0,
    });

    return {
      id,
      asset: entry,
      root: wrapper,
      model,
      animations: gltf.animations,
      clips: clipMap,
      mixer,
      heightScale,
      meshes,
      celStats,
    };
  }

  private async instantiatePath(id: AssetId, path: string): Promise<CharacterInstance> {
    const cacheKey = `${id}@${path}`;
    const cached = this.instanceCache.get(cacheKey);
    if (cached) return cached;
    const promise = (async () => {
      const entry = ASSETS[id];
      const gltf = await this.loadGltfByPath(path);
      return this.buildCharacterInstance(id, entry, gltf);
    })();
    this.instanceCache.set(cacheKey, promise);
    return promise;
  }

  /**
   * Returns a shared, plane-ready character instance. The returned root is a
   * single scene object: callers that need multiple visible copies must call
   * `instantiateCharacterClone` so each gets its own skeleton and mixer.
   */
  async instantiateCharacter(id: AssetId): Promise<CharacterInstance> {
    return this.instantiatePath(id, ASSETS[id].path);
  }

  async instantiateLod(id: AssetId, level: 1 | 2): Promise<CharacterInstance | null> {
    const entry = ASSETS[id];
    const lod = entry.lods.find((item) => item.level === level);
    if (!lod) return null;
    return this.instantiatePath(id, lod.path);
  }

  /** Creates an independent skeleton + mixer sharing cached geometry/materials. */
  async instantiateCharacterClone(id: AssetId, lodLevel: 0 | 1 | 2 = 0): Promise<CharacterInstance> {
    const gltf = await this.load(id);
    const entry = ASSETS[id];
    const lod = lodLevel > 0 ? entry.lods.find((item) => item.level === lodLevel) : undefined;
    if (!lod || lodLevel === 0) {
      // Build directly from the cached gltf so the base clip set stays authoritative.
      return this.buildCharacterInstance(id, entry, gltf);
    }
    const lodGltf = await this.loadByPath(lod.path);
    const merged: GltfResult = { ...lodGltf, animations: gltf.animations.length ? gltf.animations : lodGltf.animations };
    return this.buildCharacterInstance(id, entry, merged);
  }

  private extractCityNodes(id: AssetId, entry: AssetEntry, gltf: GltfResult): LoadedCity {
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const nodes = new Map<string, CityNodeData>();
    for (const nodeName of entry.nodes) {
      const node = scene.getObjectByName(nodeName);
      if (!node) continue;
      const meshParts: { mesh: THREE.Mesh; matrix: THREE.Matrix4 }[] = [];
      const localParts: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }[] = [];
      const nodeInverse = node.matrixWorld.clone().invert();
      node.traverse((child) => {
        const mesh = getMeshLike(child);
        if (!mesh) return;
        meshParts.push({ mesh, matrix: mesh.matrixWorld.clone() });
        const localMatrix = new THREE.Matrix4().multiplyMatrices(nodeInverse, mesh.matrixWorld);
        localParts.push({ geometry: mesh.geometry, matrix: localMatrix });
      });
      if (!meshParts.length) continue;
      const firstMaterial = meshParts[0].mesh.material;
      const material = Array.isArray(firstMaterial) ? firstMaterial[0] : firstMaterial;
      const normalized = mergeGeometryList(meshParts.map((p) => ({ geometry: p.mesh.geometry, matrix: p.matrix })));
      const bb = normalized.boundingBox;
      const size = new THREE.Vector3();
      if (bb) {
        const center = bb.getCenter(new THREE.Vector3());
        normalized.translate(-center.x, -bb.min.y, -center.z);
        normalized.computeBoundingBox();
        normalized.computeBoundingSphere();
        bb.getSize(size);
      }
      const geometry = mergeGeometryList(localParts);
      const nodePosition = new THREE.Vector3();
      const nodeQuaternion = new THREE.Quaternion();
      const nodeScale = new THREE.Vector3();
      node.matrixWorld.decompose(nodePosition, nodeQuaternion, nodeScale);
      this.registry.track(normalized);
      this.registry.track(geometry);
      nodes.set(nodeName, {
        name: nodeName,
        geometry,
        normalized,
        material,
        size,
        nodePosition,
        nodeQuaternion,
      });
    }
    return { id, entry, nodes, rawScene: scene };
  }

  private readonly cityLoads = new Map<string, Promise<LoadedCity>>();

  async loadCity(id: AssetId): Promise<LoadedCity> {
    return this.loadCityByPath(id, ASSETS[id].path);
  }

  private loadCityByPath(id: AssetId, path: string): Promise<LoadedCity> {
    const key = `${id}@${path}`;
    const cached = this.cityLoads.get(key);
    if (cached) return cached;
    const promise = (async () => {
      const entry = ASSETS[id];
      const gltf = await this.loadByPath(path);
      return this.extractCityNodes(id, entry, gltf);
    })();
    this.cityLoads.set(key, promise);
    return promise;
  }

  /** Loads a city LOD GLB when the manifest lists one; null otherwise. */
  async loadCityLod(id: AssetId, level: 1 | 2): Promise<LoadedCity | null> {
    const lod = ASSETS[id].lods.find((item) => item.level === level);
    if (!lod) return null;
    return this.loadCityByPath(id, lod.path);
  }

  async cloneCityScene(id: AssetId): Promise<THREE.Group> {
    const city = await this.loadCity(id);
    const copy = city.rawScene.clone(true);
    copy.traverse((obj) => {
      const mesh = getMeshLike(obj);
      if (mesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const cloned = cloneMaterials(mesh.material);
        mesh.material = cloned;
        for (const material of Array.isArray(cloned) ? cloned : [cloned]) {
          this.registry.track(material);
        }
      }
    });
    return copy;
  }

  /** Temporary assets (debris geometry, generated textures) register here too. */
  trackGenerated<T extends DisposableResource>(resource: T): T {
    return this.registry.track(resource);
  }

  getRegistryStats(): RegistryStats {
    return this.registry.stats();
  }

  disposeAll(): void {
    this.registry.disposeAll();
    this.gltfCache.clear();
    this.instanceCache.clear();
    this.cityLoads.clear();
  }
}
