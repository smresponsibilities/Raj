import * as THREE from 'three/webgpu';
import {
  materialMetalness,
  materialColor,
  diffuseColor,
  normalView,
  output,
  positionViewDirection,
  vec3,
  vec4,
  smoothstep,
  mix,
  uv,
  sin,
} from 'three/tsl';

// Preserve PBR highlights, emission and shadows beneath a sharp, camera-relative key.
function shade(source: THREE.Material): THREE.Material {
  if (
    !(source as THREE.MeshStandardMaterial).isMeshStandardMaterial ||
    source instanceof THREE.MeshStandardNodeMaterial
  )
    return source;
  const m = source as THREE.MeshStandardMaterial;
  const result = new THREE.MeshStandardNodeMaterial({
    name: m.name,
    color: m.color,
    vertexColors: m.vertexColors,
    map: m.map,
    metalness: m.metalness,
    metalnessMap: m.metalnessMap,
    roughness: m.roughness,
    roughnessMap: m.roughnessMap,
    normalMap: m.normalMap,
    normalScale: m.normalScale,
    emissive: m.emissive,
    emissiveMap: m.emissiveMap,
    emissiveIntensity: m.emissiveIntensity,
    transparent: m.transparent,
    opacity: m.opacity,
    side: m.side,
    alphaTest: m.alphaTest,
  });
  const key = normalView.dot(vec3(0.47, 0.71, 0.52).normalize());
  const band = smoothstep(0.16, 0.21, key);
  const light = mix(vec3(0.54, 0.61, 0.76), vec3(1.14, 1.09, 1.03), band);
  const rim = normalView.dot(positionViewDirection).abs().saturate().oneMinus().pow(3.4);
  const streak = normalView.y.add(normalView.x.mul(0.23)).sub(0.38).abs().mul(6).saturate().oneMinus().pow(2);
  const grain = m.metalnessMap ? sin(uv().y.mul(1650)).mul(0.12).add(0.88) : 0.88;
  const brushed = materialMetalness.mul(streak).mul(grain).mul(0.72);
  const base = m.vertexColors ? diffuseColor.rgb : materialColor.rgb;
  const lit = output.rgb.mul(0.56).add(base.mul(0.52)).mul(light);
  result.outputNode = vec4(
    lit.add(vec3(0.12, 0.31, 0.57).mul(rim)).add(vec3(1, 0.9, 0.72).mul(brushed).mul(m.vertexColors ? base : 1)),
    output.a,
  );
  return result;
}

export async function finishCharacter(root: THREE.Object3D, load: (path: string) => Promise<THREE.Object3D>) {
  const sockets: THREE.Object3D[] = [];
  root.traverse((node) => {
    if (node.userData.attachment) sockets.push(node);
  });
  await Promise.all(
    sockets.map(async (socket) => {
      const asset = String(socket.userData.attachment);
      if (!/^[a-z_]+$/.test(asset)) throw Error('Invalid socket asset');
      const prop = (await load('assets/models/attachments/' + asset + '.glb')).clone(true);
      prop.name = asset;
      socket.add(prop);
    }),
  );
  const cache = new Map<THREE.Material, THREE.Material>();
  const convert = (mat: THREE.Material) => {
    if (!cache.has(mat)) cache.set(mat, shade(mat));
    return cache.get(mat)!;
  };
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(convert) : convert(mesh.material);
  });
}
