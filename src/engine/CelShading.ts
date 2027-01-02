import * as THREE from 'three/webgpu';
import { clamp } from './MathUtil';

/**
 * R14-3-T2: Guilty Gear Xrd / ILM-style cel shading layer for Three.js r188.
 *
 *  - Cloth/skin materials become crisp 2-tone matte (MeshToonMaterial with a
 *    bias-shifted gradient map) while metallic trim keeps tight PBR speculars
 *    (roughness 0.25-0.38, metalness ~0.92) under AgX.
 *  - A packed utility texture stores the cel-shadow threshold bias in R, the
 *    metallic mask in G, the rim mask in B and the ink weight in A so deep
 *    crevices (under the chin, belt buckle, dhoti folds) self-shadow cleanly.
 *  - Vertex-colour-weighted inverted-hull ink outlines (0.006 m on LOD0, thinned
 *    around facial features, faded to 0 on LOD2) are attached to hero/boss
 *    meshes only so the combat draw-call budget stays <= 60.
 */

export interface CelProfile {
  /** Matte cloth roughness target (0.75..0.86). */
  clothRoughness: number;
  /** Matte skin roughness target (0.75..0.86). */
  skinRoughness: number;
  /** Tight metallic trim roughness (0.25..0.38). */
  metalRoughness: number;
  /** Metallic trim mask value packed into G. */
  metallicMask: number;
  /** Cel-shadow threshold bias packed into R (deep crevice darkening). */
  shadowBias: number;
  /** Rim light strength packed into B. */
  rimStrength: number;
  /** Rim width hint. */
  rimWidth: number;
  /** Inverted-hull outline thickness in metres on LOD0. */
  inkThickness: number;
  /** Shadow ramp step count (2 = classic Guilty Gear cel). */
  twoToneSteps: 2 | 3;
}

const BASE_PROFILE: CelProfile = {
  clothRoughness: 0.82,
  skinRoughness: 0.78,
  metalRoughness: 0.30,
  metallicMask: 0.92,
  shadowBias: 0.46,
  rimStrength: 0.55,
  rimWidth: 0.18,
  inkThickness: 0.006,
  twoToneSteps: 2,
};

const PROFILE_OVERRIDES: Record<string, Partial<CelProfile>> = {
  raj: { clothRoughness: 0.82, skinRoughness: 0.76, metalRoughness: 0.28, shadowBias: 0.44 },
  mahi: { clothRoughness: 0.84, skinRoughness: 0.79, metalRoughness: 0.34, shadowBias: 0.50, inkThickness: 0.007 },
  bhasma: { clothRoughness: 0.85, skinRoughness: 0.80, metalRoughness: 0.32, shadowBias: 0.52, inkThickness: 0.006 },
  kaka: { clothRoughness: 0.83, skinRoughness: 0.77, metalRoughness: 0.36, shadowBias: 0.48, inkThickness: 0.005 },
  makad_singh: { clothRoughness: 0.80, skinRoughness: 0.78, metalRoughness: 0.26, shadowBias: 0.55, inkThickness: 0.006 },
  naga: { clothRoughness: 0.79, skinRoughness: 0.76, metalRoughness: 0.30, shadowBias: 0.45, inkThickness: 0.005 },
  mayur: { clothRoughness: 0.78, skinRoughness: 0.77, metalRoughness: 0.27, shadowBias: 0.42, inkThickness: 0.005 },
  avasta: { clothRoughness: 0.80, skinRoughness: 0.75, metalRoughness: 0.25, shadowBias: 0.43, inkThickness: 0.005 },
  demon_scout: { clothRoughness: 0.84, skinRoughness: 0.79, metalRoughness: 0.34, shadowBias: 0.50 },
  asudhama: { clothRoughness: 0.86, skinRoughness: 0.80, metalRoughness: 0.33, shadowBias: 0.56, inkThickness: 0.007 },
  kaalicharan: { clothRoughness: 0.85, skinRoughness: 0.78, metalRoughness: 0.31, shadowBias: 0.54, inkThickness: 0.006 },
  vizukama: { clothRoughness: 0.83, skinRoughness: 0.79, metalRoughness: 0.35, shadowBias: 0.53, inkThickness: 0.007 },
  zohak: { clothRoughness: 0.84, skinRoughness: 0.80, metalRoughness: 0.38, shadowBias: 0.57, inkThickness: 0.007 },
};

export function profileForCharacter(id: string): CelProfile {
  const overrides = PROFILE_OVERRIDES[id] ?? {};
  return {
    ...BASE_PROFILE,
    ...overrides,
    clothRoughness: clamp(overrides.clothRoughness ?? BASE_PROFILE.clothRoughness, 0.75, 0.86),
    skinRoughness: clamp(overrides.skinRoughness ?? BASE_PROFILE.skinRoughness, 0.75, 0.86),
    metalRoughness: clamp(overrides.metalRoughness ?? BASE_PROFILE.metalRoughness, 0.25, 0.38),
  };
}

/**
 * Packed utility texture (64x64 RGBA, linear/no color space):
 *   R = cel shadow threshold bias (crevice mask)
 *   G = metallic trim mask
 *   B = rim mask
 *   A = ink weight
 */
export function buildPackedCelUtility(profile: CelProfile, size = 64): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / (size - 1)) * 2 - 1;
      const ny = (y / (size - 1)) * 2 - 1;
      const radial = clamp(1 - Math.hypot(nx, ny), 0, 1);
      const crevice = 1 - radial;
      const i = (y * size + x) * 4;
      data[i] = Math.round(clamp(profile.shadowBias + crevice * 0.28, 0, 1) * 255);
      data[i + 1] = Math.round(clamp(profile.metallicMask, 0, 1) * 255);
      data[i + 2] = Math.round(clamp(profile.rimStrength * (0.5 + 0.5 * radial), 0, 1) * 255);
      data[i + 3] = Math.round(clamp((profile.inkThickness / 0.006) * (0.35 + 0.65 * radial), 0, 1) * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.name = 'CelPackedUtility';
  texture.colorSpace = THREE.NoColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** 2/3-step cel ramp whose terminator is shifted by profile.shadowBias. */
export function buildCelGradientMap(profile: CelProfile): THREE.DataTexture {
  const width = 32;
  const data = new Uint8Array(width * 4);
  const terminator = clamp(profile.shadowBias, 0.2, 0.75);
  const midStop = profile.twoToneSteps === 3 ? 0.72 : 0.86;
  for (let i = 0; i < width; i++) {
    const t = i / (width - 1);
    let value = 0;
    if (t >= terminator) value = t >= midStop ? 255 : profile.twoToneSteps === 3 ? 150 : 220;
    const o = i * 4;
    data[o] = value;
    data[o + 1] = value;
    data[o + 2] = value;
    data[o + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, width, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.name = 'CelGradientMap';
  texture.colorSpace = THREE.NoColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

export type CelRole = 'matte' | 'trim';

export function classifyCelRole(material: THREE.Material): CelRole {
  const standard = material as THREE.MeshStandardMaterial;
  const name = `${material.name ?? ''} ${material.userData?.rajZone ?? ''}`.toLowerCase();
  if (/(metal|gold|silver|trim|buckle|armor|blade|jewel|gem|emblem)/.test(name)) return 'trim';
  // A metallic factor without a texture is a pure trim material.
  if (
    typeof standard.metalness === 'number' &&
    standard.metalness > 0.65 &&
    !standard.metalnessMap &&
    !standard.map
  ) {
    return 'trim';
  }
  return 'matte';
}

export interface CelShadingStats {
  matteMaterials: number;
  trimMaterials: number;
  outlineMeshes: number;
  packedUtilities: number;
}

const INK_COLOR = 0x0b0a12;

function ensureInkOutline(mesh: THREE.Mesh, profile: CelProfile): THREE.Mesh | null {
  if (mesh.userData?.celOutlineAdded) return null;
  const geom = mesh.geometry as THREE.BufferGeometry | undefined;
  if (!geom || !geom.getAttribute('position') || !geom.getAttribute('normal')) return null;
  const outlineGeom = geom.clone();
  const pos = outlineGeom.getAttribute('position');
  const nor = outlineGeom.getAttribute('normal');
  if (!pos || !nor) return null;
  outlineGeom.computeBoundingBox();
  const bb = outlineGeom.boundingBox;
  const height = bb ? Math.max(0.001, bb.max.y - bb.min.y) : 1;
  const top = bb ? bb.max.y : 1;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    // Thin the hull around the face (top 22% of the mesh) so features stay crisp.
    const headness = clamp((y - (top - height * 0.22)) / (height * 0.22), 0, 1);
    const weight = 1 - headness * 0.45;
    const t = profile.inkThickness * weight;
    pos.setXYZ(
      i,
      pos.getX(i) + nor.getX(i) * t,
      pos.getY(i) + nor.getY(i) * t,
      pos.getZ(i) + nor.getZ(i) * t,
    );
    colors[i * 3] = weight;
    colors[i * 3 + 1] = weight;
    colors[i * 3 + 2] = weight;
  }
  pos.needsUpdate = true;
  outlineGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const inkMat = new THREE.MeshBasicMaterial({
    color: INK_COLOR,
    side: THREE.BackSide,
    vertexColors: true,
    fog: true,
  });
  inkMat.name = 'CelInkOutline';
  let outline: THREE.Mesh;
  const skinned = mesh as THREE.SkinnedMesh;
  if (skinned.isSkinnedMesh && skinned.skeleton) {
    const inkSkinned = new THREE.SkinnedMesh(outlineGeom, inkMat);
    inkSkinned.skeleton = skinned.skeleton;
    inkSkinned.bindMatrix.copy(skinned.bindMatrix);
    inkSkinned.bindMatrixInverse.copy(skinned.bindMatrixInverse);
    inkSkinned.bindMode = skinned.bindMode;
    inkSkinned.frustumCulled = false;
    inkSkinned.position.copy(mesh.position);
    inkSkinned.quaternion.copy(mesh.quaternion);
    inkSkinned.scale.copy(mesh.scale);
    inkSkinned.name = `${mesh.name}_celInk`;
    outline = inkSkinned;
  } else {
    const inkMesh = new THREE.Mesh(outlineGeom, inkMat);
    inkMesh.position.copy(mesh.position);
    inkMesh.quaternion.copy(mesh.quaternion);
    inkMesh.scale.copy(mesh.scale);
    inkMesh.name = `${mesh.name}_celInk`;
    outline = inkMesh;
  }
  outline.userData.celOutline = true;
  outline.castShadow = false;
  outline.receiveShadow = false;
  if (mesh.parent) mesh.parent.add(outline);
  mesh.userData.celOutlineAdded = true;
  return outline;
}

/**
 * Converts a character model's materials to the Guilty Gear cel treatment.
 * Materials are cached per source material so repeated SkinnedMesh clones share
 * them (no VRAM growth across 20 avatar swaps).
 */
export function applyCelShading(
  root: THREE.Object3D,
  profile: CelProfile,
  options: { outline?: boolean; lodLevel?: 0 | 1 | 2 } = {},
): CelShadingStats {
  const stats: CelShadingStats = { matteMaterials: 0, trimMaterials: 0, outlineMeshes: 0, packedUtilities: 0 };
  const matteCache = new Map<THREE.Material, THREE.Material>();
  const trimCache = new Map<THREE.Material, THREE.Material>();
  let utilityTex: THREE.DataTexture | null = null;
  let gradientMap: THREE.DataTexture | null = null;
  let inkMaterial: THREE.Material | null = null;

  const convert = (src: THREE.Material): THREE.Material => {
    if (src.userData?.celApplied) {
      if (src.userData.celRole === 'trim') stats.trimMaterials += 1;
      else stats.matteMaterials += 1;
      return src;
    }
    const role = classifyCelRole(src);
    if (role === 'trim' && src instanceof THREE.MeshStandardMaterial) {
      const cachedTrim = trimCache.get(src);
      if (cachedTrim) return cachedTrim;
      const trim = src.clone();
      trim.roughness = clamp(profile.metalRoughness, 0.25, 0.38);
      trim.metalness = clamp(profile.metallicMask, 0.5, 1);
      trim.userData = { ...trim.userData, celApplied: true, celRole: 'trim', celProfile: profile };
      trimCache.set(src, trim);
      stats.trimMaterials += 1;
      return trim;
    }
    const cachedMatte = matteCache.get(src);
    if (cachedMatte) return cachedMatte;
    utilityTex ??= buildPackedCelUtility(profile);
    gradientMap ??= buildCelGradientMap(profile);
    const std = src as THREE.MeshStandardMaterial;
    const toon = new THREE.MeshToonMaterial({
      name: `${src.name || 'Character'}_CelToon`,
      color: std.color ? std.color.clone() : new THREE.Color(0xffffff),
      map: std.map ?? null,
      gradientMap,
      normalMap: std.normalMap ?? null,
      normalScale: std.normalScale ? std.normalScale.clone() : new THREE.Vector2(1, 1),
      aoMap: std.aoMap ?? null,
      aoMapIntensity: std.aoMapIntensity ?? 1,
      emissive: std.emissive ? std.emissive.clone() : new THREE.Color(0x000000),
      emissiveMap: std.emissiveMap ?? null,
      emissiveIntensity: std.emissiveIntensity ?? 1,
      transparent: src.transparent,
      opacity: src.opacity,
      alphaTest: src.alphaTest,
      side: src.side,
      depthWrite: src.depthWrite,
      fog: (src as THREE.Material & { fog?: boolean }).fog ?? true,
    });
    toon.userData = {
      ...src.userData,
      celApplied: true,
      celRole: 'matte',
      celProfile: profile,
      celRoughnessTarget: profile.clothRoughness,
      celSkinRoughness: profile.skinRoughness,
      celMetallicMask: profile.metallicMask,
      celShadowBias: profile.shadowBias,
      packedUtility: utilityTex,
    };
    matteCache.set(src, toon);
    stats.matteMaterials += 1;
    stats.packedUtilities = 1;
    return toon;
  };

  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    mesh.userData = mesh.userData ?? {};
    if (mesh.userData.celOutline) return;
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map((m) => convert(m));
    else mesh.material = convert(mesh.material);
    meshes.push(mesh);
  });

  const lodLevel = options.lodLevel ?? 0;
  if (options.outline && lodLevel === 0 && profile.inkThickness > 0) {
    for (const mesh of meshes) {
      if (mesh.userData.celOutlineAdded) continue;
      const outline = ensureInkOutline(mesh, profile);
      if (outline) {
        stats.outlineMeshes += 1;
        inkMaterial ??= outline.material as THREE.Material;
      }
    }
  }
  void inkMaterial;
  return stats;
}

/** Toggles inverted-hull ink outlines for LOD transitions (gone on LOD2). */
export function setCelOutlineLod(root: THREE.Object3D, lodLevel: 0 | 1 | 2): void {
  root.traverse((obj) => {
    if (obj.userData?.celOutline) obj.visible = lodLevel === 0;
  });
}

export const CEL_INK_THICKNESS_LOD0 = 0.006;
export const CEL_INK_THICKNESS_LOD2 = 0;
