import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HUB_CAST } from '../game/ChapterData';
import type { ChapterId } from '../game/ChapterRules';

/**
 * R14-4: visible chapter arenas and living hub cast built beside the Mystic City.
 *
 * Landmarks per chapter (Pali Nagar's animated Ferris wheel + mela tents,
 * Asudhama's cave shrine, the 7-jump Kavach Temple, Aflatoon's arcade portal,
 * the Ret Danav clay trio, Nightmare Realm spires, Vizzukama's fortress gate,
 * Nimti Fort and the Crystal Astral Sanctum monoliths) are merged into one
 * vertex-coloured draw call per chapter (+ one glow call) so the R14-5 combat
 * budget of <= 60 draw calls and <= 195k active triangles holds. Only the active
 * chapter group is visible; the hub cast is merged into two calls.
 */

type Vec3 = [number, number, number];

interface Part {
  kind: 'box' | 'cone' | 'sphere' | 'cylinder' | 'torus' | 'ring';
  pos: Vec3;
  scale: Vec3;
  color: string;
  rot?: Vec3;
  glow?: boolean;
}

const DEG = Math.PI / 180;

function makeMatrix(p: Part): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rot?.[0] ?? 0, p.rot?.[1] ?? 0, p.rot?.[2] ?? 0));
  return new THREE.Matrix4().compose(new THREE.Vector3(...p.pos), q, new THREE.Vector3(...p.scale));
}

function makeGeometry(kind: Part['kind']): THREE.BufferGeometry {
  switch (kind) {
    case 'box':
      return new THREE.BoxGeometry(1, 1, 1);
    case 'cone':
      return new THREE.ConeGeometry(1, 1, 6);
    case 'sphere':
      return new THREE.SphereGeometry(1, 10, 8);
    case 'cylinder':
      return new THREE.CylinderGeometry(1, 1, 1, 8);
    case 'torus':
      return new THREE.TorusGeometry(1, 0.06, 6, 28);
    case 'ring':
      return new THREE.RingGeometry(0.72, 1, 5);
  }
}

function buildMerged(parts: Part[]): THREE.BufferGeometry | null {
  const geos: THREE.BufferGeometry[] = [];
  const color = new THREE.Color();
  for (const part of parts) {
    const base = makeGeometry(part.kind);
    const geo = base.index ? base.toNonIndexed() : base;
    if (geo !== base) base.dispose();
    geo.applyMatrix4(makeMatrix(part));
    color.set(part.color);
    const count = geo.getAttribute('position').count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (!geo.getAttribute('uv')) {
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    geos.push(geo);
  }
  if (!geos.length) return null;
  const merged = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  return merged;
}

export interface ChapterArenasHandle {
  group: THREE.Group;
  setChapter(id: ChapterId): void;
  update(dt: number): void;
  getActiveChapter(): ChapterId;
  getHubPositions(): { id: string; name: string; x: number; z: number }[];
  getMatkaPositions(): { x: number; z: number }[];
  drawCallEstimate(): number;
  dispose(): void;
}

export function createChapterArenas(scene: THREE.Object3D): ChapterArenasHandle {
  const root = new THREE.Group();
  root.name = 'chapter_arenas';
  scene.add(root);
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const matteMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.08 });
  matteMat.name = 'ChapterArenaMatte';
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  glowMat.name = 'ChapterArenaGlow';
  ownedMats.push(matteMat, glowMat);

  const chapterGroups: Record<ChapterId, THREE.Group> = {
    'chapter-1': new THREE.Group(),
    'chapter-2': new THREE.Group(),
    'chapter-3': new THREE.Group(),
    'chapter-4': new THREE.Group(),
    'chapter-5': new THREE.Group(),
  };
  for (const id of Object.keys(chapterGroups) as ChapterId[]) {
    chapterGroups[id].name = `arena_${id}`;
    chapterGroups[id].visible = false;
    root.add(chapterGroups[id]);
  }

  const partsByChapter: Record<ChapterId, Part[]> = {
    'chapter-1': [],
    'chapter-2': [],
    'chapter-3': [],
    'chapter-4': [],
    'chapter-5': [],
  };
  const P = (chapter: ChapterId, part: Part): void => {
    partsByChapter[chapter].push(part);
  };

  // ---------------- Chapter 1: Pali Nagar mela + Asudhama cave shrine ----------------
  P('chapter-1', { kind: 'cylinder', pos: [-11, 2.6, 4], scale: [0.22, 5.2, 0.22], color: '#4e342e' });
  P('chapter-1', { kind: 'box', pos: [-11, 0.1, 4], scale: [6.5, 0.2, 3.0], color: '#5d4037' });
  ['#8e24aa', '#fbc02d', '#e53935'].forEach((c, i) => {
    const tx = 9 + i * 3.2;
    const tz = 6 - i * 1.6;
    P('chapter-1', { kind: 'cone', pos: [tx, 2.6, tz], scale: [2.0, 3.4, 2.0], color: c });
    P('chapter-1', { kind: 'cylinder', pos: [tx, 0.8, tz], scale: [1.7, 1.6, 1.7], color: '#fff8e1' });
    P('chapter-1', { kind: 'box', pos: [tx, 3.9, tz], scale: [0.24, 0.24, 0.24], color: '#ffd54f', glow: true });
  });
  P('chapter-1', { kind: 'box', pos: [-5.5, 4.2, -19], scale: [3.2, 8.4, 3.2], color: '#2b1e33' });
  P('chapter-1', { kind: 'box', pos: [5.5, 4.2, -19], scale: [3.2, 8.4, 3.2], color: '#2b1e33' });
  P('chapter-1', { kind: 'box', pos: [0, 8.8, -19], scale: [14, 2.4, 3.4], color: '#1b1224' });
  P('chapter-1', { kind: 'box', pos: [0, 4.6, -17.8], scale: [1.2, 2.2, 0.3], color: '#ff3b4f', glow: true });
  P('chapter-1', { kind: 'torus', pos: [0, 4.2, -17.7], scale: [3.4, 4.2, 1.4], color: '#8e5bd0', glow: true });

  // ---------------- Chapter 2: Oasis, backwaters, Karna Kavach 7-jump temple ----------------
  const matkaPositions: { x: number; z: number }[] = [];
  P('chapter-2', { kind: 'cylinder', pos: [-9, 0.05, 4], scale: [4.2, 0.1, 4.2], color: '#1565c0', glow: true });
  for (let i = 0; i < 4; i++) {
    const px = -12 + i * 2.2;
    const pz = 4 + (i % 2 === 0 ? 2.6 : -2.6);
    P('chapter-2', { kind: 'cylinder', pos: [px, 2.3, pz], scale: [0.16, 4.6, 0.16], color: '#795548' });
    for (let f = 0; f < 5; f++) {
      const a = (f / 5) * Math.PI * 2;
      P('chapter-2', { kind: 'box', pos: [px + Math.cos(a) * 0.7, 4.7, pz + Math.sin(a) * 0.7], scale: [1.5, 0.08, 0.4], rot: [0, a, 0.35], color: '#2e7d32' });
    }
  }
  P('chapter-2', { kind: 'box', pos: [9.5, 0.5, 7], scale: [3.6, 0.5, 1.1], color: '#6d4c41' });
  P('chapter-2', { kind: 'cylinder', pos: [9.5, 1.4, 7], scale: [0.06, 2.4, 0.06], color: '#8d6e63' });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const px = Math.cos(a) * 5.5;
    const pz = 2 + Math.sin(a) * 5.5;
    const py = 0.8 + i * 0.72;
    P('chapter-2', { kind: 'cylinder', pos: [px, py, pz], scale: [1.25, 0.26, 1.25], color: i % 2 ? '#ffca28' : '#ff8f00', glow: true });
    P('chapter-2', { kind: 'cone', pos: [px, py + 0.75, pz], scale: [0.45, 1.1, 0.45], color: '#fff3e0', glow: true });
  }
  const matkaMeshes: { mesh: THREE.Mesh; baseY: number; x: number; z: number }[] = [];
  const matkaGeos = new THREE.SphereGeometry(1, 10, 8);
  ownedGeos.push(matkaGeos);
  for (let i = 0; i < 3; i++) {
    const px = 12 + i * 2.0;
    const pz = 6 - i * 2.4;
    const mat = new THREE.MeshStandardMaterial({ color: 0xff7043, emissive: 0xff5722, emissiveIntensity: 1.6, roughness: 0.5 });
    ownedMats.push(mat);
    const pot = new THREE.Mesh(matkaGeos, mat);
    pot.position.set(px, 0.55, pz);
    pot.scale.set(0.55, 0.68, 0.55);
    pot.name = `yakshi_matka_${i + 1}`;
    chapterGroups['chapter-2'].add(pot);
    matkaMeshes.push({ mesh: pot, baseY: 0.55, x: px, z: pz });
    matkaPositions.push({ x: px, z: pz });
    P('chapter-2', { kind: 'cylinder', pos: [px, 1.18, pz], scale: [0.26, 0.22, 0.26], color: '#ffab40', glow: true });
  }

  // ---------------- Chapter 3: Arcade portal + Ret Danav clay trio + nightmare spires ----------------
  P('chapter-3', { kind: 'torus', pos: [0, 3.2, -17], scale: [3.2, 4.4, 3.2], color: '#00b8d4', glow: true });
  P('chapter-3', { kind: 'box', pos: [0, 3.2, -18.5], scale: [5.4, 5.8, 0.35], color: '#651fff', glow: true });
  for (let i = 0; i < 3; i++) {
    const cx = -3.2 + i * 3.2;
    const cz = 7.5;
    P('chapter-3', { kind: 'sphere', pos: [cx, 0.9, cz], scale: [0.55, 0.65, 0.5], color: '#8d7b68' });
    P('chapter-3', { kind: 'sphere', pos: [cx, 1.72, cz], scale: [0.42, 0.42, 0.42], color: '#a1887f' });
    P('chapter-3', { kind: 'cone', pos: [cx - 0.42, 1.85, cz], scale: [0.22, 0.55, 0.12], color: '#8d7b68' });
    P('chapter-3', { kind: 'cone', pos: [cx + 0.42, 1.85, cz], scale: [0.22, 0.55, 0.12], color: '#8d7b68' });
    P('chapter-3', { kind: 'box', pos: [cx, 1.0, cz + 0.28], scale: [0.55, 0.4, 0.1], color: '#2e7d32' });
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    const r = 13 + (i % 2) * 2.5;
    P('chapter-3', { kind: 'cone', pos: [Math.cos(a) * r, 4.2 + (i % 3), -6 + Math.sin(a) * 8], scale: [1.4, 8.4, 1.4], color: '#455a64' });
  }
  const vortexMat = new THREE.MeshBasicMaterial({ color: 0x69f0ae, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false });
  const vortexGeo = new THREE.RingGeometry(0.72, 1, 5);
  ownedGeos.push(vortexGeo);
  ownedMats.push(vortexMat);
  const vortex = new THREE.Mesh(vortexGeo, vortexMat);
  vortex.name = 'nidrasur_sleep_flute_vortex';
  vortex.position.set(0, 5.8, -15.5);
  chapterGroups['chapter-3'].add(vortex);

  // ---------------- Chapter 4: Vizzukama fortress gate + red-cape bait ----------------
  P('chapter-4', { kind: 'box', pos: [-5, 4.2, -16], scale: [2.4, 8.4, 2.4], color: '#795548' });
  P('chapter-4', { kind: 'box', pos: [5, 4.2, -16], scale: [2.4, 8.4, 2.4], color: '#795548' });
  P('chapter-4', { kind: 'box', pos: [0, 8.6, -16], scale: [12.4, 1.6, 2.6], color: '#5d4037' });
  P('chapter-4', { kind: 'box', pos: [0, 4.6, -14.7], scale: [3.0, 2.4, 0.2], color: '#b71c1c', glow: true });
  P('chapter-4', { kind: 'box', pos: [-8, 2.4, 4], scale: [2.6, 2.0, 0.12], color: '#c62828', glow: true });
  P('chapter-4', { kind: 'cylinder', pos: [-8, 1.4, 4.1], scale: [0.07, 3.2, 0.07], color: '#b0bec5' });
  for (let i = 0; i < 4; i++) {
    P('chapter-4', { kind: 'cylinder', pos: [-9 + i * 6, 3.2, -12], scale: [0.6, 6.4, 0.6], color: '#90a4ae' });
  }

  // ---------------- Chapter 5: Nimti Fort + Crystal Astral Sanctum monoliths ----------------
  P('chapter-5', { kind: 'box', pos: [0, 5.4, -18], scale: [10, 10.8, 4.5], color: '#4a3423' });
  P('chapter-5', { kind: 'cone', pos: [0, 12.6, -18], scale: [5.2, 4.6, 3.4], color: '#5d4037' });
  P('chapter-5', { kind: 'box', pos: [0, 4.0, -15.6], scale: [2.8, 4.6, 0.35], color: '#ffd54f', glow: true });
  P('chapter-5', { kind: 'box', pos: [0, 10.4, -15.6], scale: [1.2, 1.2, 0.3], color: '#ffc107', glow: true });
  const crystals = ['#00e5ff', '#7c4dff', '#18ffff', '#b388ff'];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const r = 8.2 + (i % 2) * 1.6;
    const h = 4.5 + (i % 3) * 2.4;
    P('chapter-5', { kind: 'cone', pos: [Math.cos(a) * r, h * 0.5, 3 + Math.sin(a) * r * 0.75], scale: [0.72, h, 0.72], color: crystals[i % crystals.length], glow: true });
  }
  P('chapter-5', { kind: 'cylinder', pos: [0, 0.6, 4.5], scale: [0.9, 1.2, 0.9], color: '#b0bec5' });
  P('chapter-5', { kind: 'sphere', pos: [0, 1.75, 4.5], scale: [0.42, 0.42, 0.42], color: '#00b8d4', glow: true });

  // ---------------- Living hub cast (merged into 2 draw calls) ----------------
  const hubParts: Part[] = [];
  const H = (part: Part): void => {
    hubParts.push(part);
  };
  for (const member of HUB_CAST) {
    const [c1, c2, c3] = member.palette;
    const x = member.anchor.x;
    const z = member.anchor.z;
    const height = member.id === 'bakra' ? 1.5 : member.id === 'bala' ? 1.35 : 1.5;
    const legColor = member.id === 'meera' ? c3 : c2;
    H({ kind: 'cylinder', pos: [x - 0.14, height * 0.32, z], scale: [0.14, height * 0.64, 0.14], color: legColor });
    H({ kind: 'cylinder', pos: [x + 0.14, height * 0.32, z], scale: [0.14, height * 0.64, 0.14], color: legColor });
    H({ kind: 'box', pos: [x, height * 0.72, z], scale: [0.62, 0.62, 0.36], color: c1 });
    H({ kind: 'sphere', pos: [x, height * 1.12, z], scale: [0.24, 0.26, 0.24], color: '#d7a37a' });
    if (member.id === 'meera') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        H({ kind: 'sphere', pos: [x + Math.cos(a) * 0.34, height * 0.46, z + Math.sin(a) * 0.2], scale: [0.055, 0.055, 0.055], color: c2, glow: true });
      }
      H({ kind: 'sphere', pos: [x, height * 1.3, z - 0.16], scale: [0.16, 0.16, 0.16], color: '#3e2723' });
    } else if (member.id === 'bala') {
      H({ kind: 'box', pos: [x, height * 0.78, z + 0.36], scale: [0.5, 0.32, 0.08], color: '#37474f' });
      H({ kind: 'box', pos: [x, height * 0.79, z + 0.41], scale: [0.42, 0.24, 0.02], color: '#4fc3f7', glow: true });
      H({ kind: 'box', pos: [x, height * 1.34, z], scale: [0.42, 0.14, 0.42], color: c2 });
    } else if (member.id === 'roshan') {
      H({ kind: 'box', pos: [x, height * 1.36, z], scale: [0.44, 0.16, 0.44], color: c2 });
    } else if (member.id === 'rishi_satya_vachan') {
      H({ kind: 'box', pos: [x, height * 0.52, z + 0.24], scale: [0.7, 0.9, 0.06], color: c2 });
      for (let i = 0; i < 5; i++) {
        H({ kind: 'sphere', pos: [x, height * (0.86 - i * 0.06), z + 0.27], scale: [0.045, 0.045, 0.045], color: c3 });
      }
    } else if (member.id === 'bakra') {
      H({ kind: 'cone', pos: [x - 0.14, height * 1.38, z - 0.04], scale: [0.08, 0.32, 0.08], color: c2 });
      H({ kind: 'cone', pos: [x + 0.14, height * 1.38, z - 0.04], scale: [0.08, 0.32, 0.08], color: c2 });
      H({ kind: 'cone', pos: [x, height * 1.0, z + 0.22], scale: [0.08, 0.24, 0.08], color: '#4e342e' });
      H({ kind: 'box', pos: [x, height * 0.78, z + 0.2], scale: [0.72, 0.14, 0.08], color: c3 });
    }
  }

  // ---------------- Build merged chapter meshes (2 draw calls each) ----------------
  for (const id of Object.keys(partsByChapter) as ChapterId[]) {
    const list = partsByChapter[id];
    const matte = buildMerged(list.filter((p) => !p.glow));
    const glow = buildMerged(list.filter((p) => p.glow));
    if (matte) {
      ownedGeos.push(matte);
      chapterGroups[id].add(new THREE.Mesh(matte, matteMat));
    }
    if (glow) {
      ownedGeos.push(glow);
      chapterGroups[id].add(new THREE.Mesh(glow, glowMat));
    }
  }
  const hubMatte = buildMerged(hubParts.filter((p) => !p.glow));
  const hubGlow = buildMerged(hubParts.filter((p) => p.glow));
  const hubGroup = new THREE.Group();
  hubGroup.name = 'living_hub_cast';
  if (hubMatte) {
    ownedGeos.push(hubMatte);
    hubGroup.add(new THREE.Mesh(hubMatte, matteMat));
  }
  if (hubGlow) {
    ownedGeos.push(hubGlow);
    hubGroup.add(new THREE.Mesh(hubGlow, glowMat));
  }
  root.add(hubGroup);

  // ---------------- Animated Pali Nagar Ferris wheel (4 draw calls, ch1 only) ----------------
  const wheel = new THREE.Group();
  wheel.name = 'pali_ferris_wheel';
  wheel.position.set(-11, 5.2, 4);
  const wheelGeos: THREE.BufferGeometry[] = [];
  const wheelTorus = new THREE.TorusGeometry(1, 0.06, 6, 28);
  const wheelCabin = new THREE.BoxGeometry(1, 1, 1);
  const wheelSpoke = new THREE.CylinderGeometry(1, 1, 1, 6);
  wheelGeos.push(wheelTorus, wheelCabin, wheelSpoke);
  const goldRingMat = new THREE.MeshStandardMaterial({ color: 0xf5c84b, metalness: 0.7, roughness: 0.35 });
  const coralRingMat = new THREE.MeshStandardMaterial({ color: 0xff7a59, emissive: 0xff7a59, emissiveIntensity: 1.4 });
  ownedMats.push(goldRingMat, coralRingMat);
  const outer = new THREE.Mesh(wheelTorus, goldRingMat);
  outer.scale.set(4.2, 4.2, 4.2);
  const inner = new THREE.Mesh(wheelTorus, coralRingMat);
  inner.scale.set(3.2, 3.2, 3.2);
  wheel.add(outer, inner);
  const spokeMesh = new THREE.InstancedMesh(wheelSpoke, goldRingMat, 8);
  const cabinMesh = new THREE.InstancedMesh(wheelCabin, matteMat, 8);
  const dummy = new THREE.Object3D();
  const cabinColor = new THREE.Color();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 2.1, Math.sin(a) * 2.1, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.06, 4.2, 0.06);
    dummy.updateMatrix();
    spokeMesh.setMatrixAt(i, dummy.matrix);
    dummy.position.set(Math.cos(a) * 4.0, Math.sin(a) * 4.0, 0.25);
    dummy.scale.set(0.8, 0.7, 0.6);
    dummy.updateMatrix();
    cabinMesh.setMatrixAt(i, dummy.matrix);
    cabinColor.set(i % 2 ? '#e53935' : '#26a69a');
    cabinMesh.setColorAt(i, cabinColor);
  }
  spokeMesh.instanceMatrix.needsUpdate = true;
  cabinMesh.instanceMatrix.needsUpdate = true;
  if (cabinMesh.instanceColor) cabinMesh.instanceColor.needsUpdate = true;
  wheel.add(spokeMesh, cabinMesh);
  chapterGroups['chapter-1'].add(wheel);
  ownedGeos.push(...wheelGeos);

  let activeChapter: ChapterId = 'chapter-1';
  chapterGroups[activeChapter].visible = true;
  let elapsed = 0;

  return {
    group: root,
    setChapter(id: ChapterId) {
      for (const key of Object.keys(chapterGroups) as ChapterId[]) chapterGroups[key].visible = key === id;
      activeChapter = id;
    },
    getActiveChapter: () => activeChapter,
    update(dt: number) {
      elapsed += dt;
      wheel.rotation.z = elapsed * 0.55;
      vortex.rotation.z = elapsed * 1.8;
      vortex.scale.setScalar(2.4 + Math.sin(elapsed * 3.1) * 0.18);
      for (const pot of matkaMeshes) {
        pot.mesh.position.y = pot.baseY + Math.sin(elapsed * 2.4 + pot.x) * 0.12;
      }
    },
    getHubPositions: () => HUB_CAST.map((m) => ({ id: m.id, name: m.name, x: m.anchor.x, z: m.anchor.z })),
    getMatkaPositions: () => matkaPositions.map((p) => ({ ...p })),
    drawCallEstimate: () => 2 + hubGroup.children.length + chapterGroups[activeChapter].children.length,
    dispose() {
      scene.remove(root);
      for (const g of ownedGeos) g.dispose();
      for (const m of ownedMats) m.dispose();
    },
  };
}
