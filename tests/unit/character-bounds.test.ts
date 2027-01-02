import { expect, it, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { AssetLoader } from '../../src/engine/AssetLoader';
import { ASSETS } from '../../src/assets/manifest';

it('grounds and scales the rendered skin when bind space differs from mesh space', async () => {
  const scene = new THREE.Group();
  const bone = new THREE.Bone();
  const geometry = new THREE.BoxGeometry(1, 2, 1);
  const count = geometry.getAttribute('position').count;
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weights[4 * i] = 1;
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  const skin = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  scene.add(bone, skin);
  const inverse = new THREE.Matrix4().makeScale(1.78, 1.78, 1.78).setPosition(0, 0.76, -0.30);
  skin.bind(new THREE.Skeleton([bone], [inverse]), new THREE.Matrix4());
  const stub = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockResolvedValue({ scene, animations: [] } as unknown as GLTF);
  const assets = new AssetLoader('/');
  try {
    const instance = await assets.instantiateCharacter('makad_singh');
    instance.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(instance.root, true);
    expect(box.min.y).toBeCloseTo(0, 5);
    expect(box.max.y).toBeCloseTo(ASSETS.makad_singh.height, 5);
    expect(box.getCenter(new THREE.Vector3()).z).toBeCloseTo(0, 5);
  } finally {
    stub.mockRestore();
    assets.disposeAll();
  }
});
