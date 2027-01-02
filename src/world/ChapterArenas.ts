import * as THREE from 'three/webgpu';
import { HUB_CAST } from '../game/ChapterData';
import type { ChapterId } from '../game/ChapterRules';

/**
 * R14-4: visible chapter arenas and living hub cast built beside the Mystic City.
 *
 * Each chapter gets its film landmarks (Pali Nagar Ferris wheel & mela tents,
 * Asudhama's cave shrine, the 7-jump Kavach Temple, Aflatoon's arcade portal,
 * Ret Danav clay trio, Nightmare Realm spires, Vizzukama's fortress gate and
 * the Crystal Astral Sanctum monoliths) toggled by setChapter(). The five
 * verified allies stand in the hub with film-accurate outfits.
 */

const MAT_CACHE = new Map<string, THREE.MeshStandardMaterial>();

function mat(color: string, opts: { emissive?: string; rough?: number; metal?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}:${opts.emissive ?? ''}:${opts.rough ?? 0.7}:${opts.metal ?? 0.1}`;
  const cached = MAT_CACHE.get(key);
  if (cached) return cached;
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: opts.rough ?? 0.7,
    metalness: opts.metal ?? 0.1,
    emissive: opts.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
    emissiveIntensity: opts.emissive ? 1.6 : 0,
  });
  MAT_CACHE.set(key, m);
  return m;
}

function addMesh(group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.rotation.y = ry;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  group.add(mesh);
  return mesh;
}

export interface ChapterArenasHandle {
  group: THREE.Group;
  setChapter(id: ChapterId): void;
  update(dt: number): void;
  getActiveChapter(): ChapterId;
  getHubPositions(): { id: string; name: string; x: number; z: number }[];
  getMatkaPositions(): { x: number; z: number }[];
  dispose(): void;
}

export function createChapterArenas(scene: THREE.Object3D): ChapterArenasHandle {
  const root = new THREE.Group();
  root.name = 'chapter_arenas';
  scene.add(root);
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

  const ownedGeos: THREE.BufferGeometry[] = [];
  const geo = <T extends THREE.BufferGeometry>(g: T): T => {
    ownedGeos.push(g);
    return g;
  };
  const box = geo(new THREE.BoxGeometry(1, 1, 1));
  const cone = geo(new THREE.ConeGeometry(1, 1, 6));
  const sphere = geo(new THREE.SphereGeometry(1, 10, 8));
  const cylinder = geo(new THREE.CylinderGeometry(1, 1, 1, 8));
  const torus = geo(new THREE.TorusGeometry(1, 0.06, 6, 28));
  const ring = geo(new THREE.RingGeometry(0.72, 1, 5));

  // ---------------- Chapter 1: Pali Nagar mela + Asudhama cave shrine ----------------
  {
    const g = chapterGroups['chapter-1'];
    const wheel = new THREE.Group();
    wheel.name = 'pali_ferris_wheel';
    wheel.position.set(-11, 5.2, 4);
    const wheelMetal = mat('#f5c84b', { metal: 0.7, rough: 0.35 });
    addMesh(wheel, torus, wheelMetal, 0, 0, 0, 4.2, 4.2, 4.2);
    addMesh(wheel, torus, mat('#ff7a59', { emissive: '#ff7a59' }), 0, 0, 0, 3.2, 3.2, 3.2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addMesh(wheel, cylinder, wheelMetal, Math.cos(a) * 2.1, Math.sin(a) * 2.1, 0, 0.06, 4.2, 0.06);
      addMesh(wheel, box, mat(i % 2 ? '#e53935' : '#26a69a'), Math.cos(a) * 4.0, Math.sin(a) * 4.0, 0.25, 0.8, 0.7, 0.6);
    }
    g.add(wheel);
    addMesh(g, cylinder, mat('#4e342e', { rough: 0.9 }), -11, 2.6, 4, 0.22, 5.2, 0.22);
    addMesh(g, box, mat('#5d4037'), -11, 0.1, 4, 6.5, 0.2, 3.0);
    const tentColors = ['#8e24aa', '#fbc02d', '#e53935'];
    for (let i = 0; i < 3; i++) {
      const tx = 9 + i * 3.2;
      const tz = 6 - i * 1.6;
      addMesh(g, cone, mat(tentColors[i % 3]), tx, 2.6, tz, 2.0, 3.4, 2.0);
      addMesh(g, cylinder, mat('#fff8e1', { rough: 0.85 }), tx, 0.8, tz, 1.7, 1.6, 1.7);
      addMesh(g, box, mat('#ffd54f', { emissive: '#ffb300' }), tx, 3.9, tz, 0.24, 0.24, 0.24);
    }
    // Asudhama's mountain cave shrine arch.
    const cave = new THREE.Group();
    cave.position.set(0, 0, -19);
    addMesh(cave, box, mat('#2b1e33', { rough: 0.95 }), -5.5, 4.2, 0, 3.2, 8.4, 3.2);
    addMesh(cave, box, mat('#2b1e33', { rough: 0.95 }), 5.5, 4.2, 0, 3.2, 8.4, 3.2);
    addMesh(cave, box, mat('#1b1224', { rough: 0.95 }), 0, 8.8, 0, 14, 2.4, 3.4);
    addMesh(cave, box, mat('#ff3b4f', { emissive: '#ff243a' }), 0, 4.6, 1.2, 1.2, 2.2, 0.3);
    addMesh(cave, torus, mat('#6a4b8f', { emissive: '#8e5bd0' }), 0, 4.2, 1.3, 3.4, 4.2, 1.4);
    g.add(cave);
  }

  // ---------------- Chapter 2: Oasis, backwaters, Karna Kavach 7-jump temple ----------------
  const matkaPositions: { x: number; z: number }[] = [];
  {
    const g = chapterGroups['chapter-2'];
    addMesh(g, cylinder, mat('#1e88e5', { emissive: '#1565c0', rough: 0.2 }), -9, 0.05, 4, 4.2, 0.1, 4.2);
    for (let i = 0; i < 4; i++) {
      const px = -12 + i * 2.2;
      const pz = 4 + (i % 2 === 0 ? 2.6 : -2.6);
      addMesh(g, cylinder, mat('#795548', { rough: 0.9 }), px, 2.3, pz, 0.16, 4.6, 0.16);
      for (let f = 0; f < 5; f++) {
        const a = (f / 5) * Math.PI * 2;
        const leaf = addMesh(g, box, mat('#2e7d32'), px + Math.cos(a) * 0.7, 4.7, pz + Math.sin(a) * 0.7, 1.5, 0.08, 0.4, a);
        leaf.rotation.z = 0.35;
      }
    }
    // Backwater boat.
    addMesh(g, box, mat('#6d4c41', { rough: 0.85 }), 9.5, 0.5, 7, 3.6, 0.5, 1.1);
    addMesh(g, cylinder, mat('#8d6e63'), 9.5, 1.4, 7, 0.06, 2.4, 0.06);
    // 7-jump Kavach Temple floating platforms.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const r = 5.5;
      const px = Math.cos(a) * r;
      const pz = 2 + Math.sin(a) * r;
      const py = 0.8 + i * 0.72;
      addMesh(g, cylinder, mat(i % 2 ? '#ffca28' : '#ff8f00', { emissive: '#ffb300', metal: 0.5 }), px, py, pz, 1.25, 0.26, 1.25);
      addMesh(g, cone, mat('#fff3e0', { emissive: '#ffe082' }), px, py + 0.75, pz, 0.45, 1.1, 0.45);
    }
    // Yakshi glowing clay matkas.
    for (let i = 0; i < 3; i++) {
      const px = 12 + i * 2.0;
      const pz = 6 - i * 2.4;
      const pot = addMesh(g, sphere, mat('#ff7043', { emissive: '#ff5722' }), px, 0.55, pz, 0.55, 0.68, 0.55);
      pot.name = `yakshi_matka_${i + 1}`;
      addMesh(g, cylinder, mat('#ffcc80', { emissive: '#ffab40' }), px, 1.18, pz, 0.26, 0.22, 0.26);
      matkaPositions.push({ x: px, z: pz });
    }
  }

  // ---------------- Chapter 3: Arcade portal + Ret Danav clay trio + nightmare spires ----------------
  {
    const g = chapterGroups['chapter-3'];
    addMesh(g, torus, mat('#00e5ff', { emissive: '#00b8d4' }), 0, 3.2, -17, 3.2, 4.4, 3.2);
    addMesh(g, box, mat('#7c4dff', { emissive: '#651fff' }), 0, 3.2, -18.5, 5.4, 5.8, 0.35);
    for (let i = 0; i < 3; i++) {
      const cx = -3.2 + i * 3.2;
      const cz = 7.5;
      const clay = new THREE.Group();
      clay.position.set(cx, 0, cz);
      clay.name = `ret_danav_clay_${i + 1}`;
      addMesh(clay, sphere, mat('#8d7b68', { rough: 0.95 }), 0, 0.9, 0, 0.55, 0.65, 0.5);
      addMesh(clay, sphere, mat('#a1887f', { rough: 0.95 }), 0, 1.72, 0, 0.42, 0.42, 0.42);
      addMesh(clay, cone, mat('#8d7b68'), -0.42, 1.85, 0, 0.22, 0.55, 0.12);
      addMesh(clay, cone, mat('#8d7b68'), 0.42, 1.85, 0, 0.22, 0.55, 0.12);
      addMesh(clay, box, mat('#2e7d32'), 0, 1.0, 0.28, 0.55, 0.4, 0.1);
      g.add(clay);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const r = 13 + (i % 2) * 2.5;
      addMesh(g, cone, mat('#455a64', { rough: 0.95 }), Math.cos(a) * r, 4.2 + (i % 3), -6 + Math.sin(a) * 8, 1.4, 8.4, 1.4);
    }
    const vortex = addMesh(g, ring, mat('#69f0ae', { emissive: '#00e676' }), 0, 5.8, -15.5, 2.6, 2.6, 2.6);
    vortex.name = 'nidrasur_sleep_flute_vortex';
  }

  // ---------------- Chapter 4: Vizzukama fortress gate + red-cape bait ----------------
  {
    const g = chapterGroups['chapter-4'];
    addMesh(g, box, mat('#795548', { rough: 0.9 }), -5, 4.2, -16, 2.4, 8.4, 2.4);
    addMesh(g, box, mat('#795548', { rough: 0.9 }), 5, 4.2, -16, 2.4, 8.4, 2.4);
    addMesh(g, box, mat('#5d4037', { rough: 0.9 }), 0, 8.6, -16, 12.4, 1.6, 2.6);
    addMesh(g, box, mat('#8e0000', { emissive: '#b71c1c' }), 0, 4.6, -14.7, 3.0, 2.4, 0.2);
    addMesh(g, box, mat('#c62828', { emissive: '#e53935' }), -8, 2.4, 4, 2.6, 2.0, 0.12);
    addMesh(g, cylinder, mat('#b0bec5', { metal: 0.7 }), -8, 1.4, 4.1, 0.07, 3.2, 0.07);
    for (let i = 0; i < 4; i++) {
      addMesh(g, cylinder, mat('#90a4ae', { metal: 0.5 }), -9 + i * 6, 3.2, -12, 0.6, 6.4, 0.6);
    }
  }

  // ---------------- Chapter 5: Nimti Fort + Crystal Astral Sanctum monoliths ----------------
  {
    const g = chapterGroups['chapter-5'];
    addMesh(g, box, mat('#4a3423', { rough: 0.9 }), 0, 5.4, -18, 10, 10.8, 4.5);
    addMesh(g, cone, mat('#5d4037', { rough: 0.9 }), 0, 12.6, -18, 5.2, 4.6, 3.4);
    addMesh(g, box, mat('#ffd54f', { emissive: '#ffb300', metal: 0.8 }), 0, 4.0, -15.6, 2.8, 4.6, 0.35);
    addMesh(g, box, mat('#ffd54f', { emissive: '#ffc107' }), 0, 10.4, -15.6, 1.2, 1.2, 0.3);
    const crystals = ['#00e5ff', '#7c4dff', '#18ffff', '#b388ff'];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const r = 8.2 + (i % 2) * 1.6;
      const px = Math.cos(a) * r;
      const pz = 3 + Math.sin(a) * r * 0.75;
      const h = 4.5 + (i % 3) * 2.4;
      const crystal = addMesh(g, cone, mat(crystals[i % crystals.length], { emissive: crystals[i % crystals.length], rough: 0.22, metal: 0.2 }), px, h * 0.5, pz, 0.72, h, 0.72);
      crystal.name = `astral_monolith_${i + 1}`;
    }
    const pedestal = addMesh(g, cylinder, mat('#b0bec5', { metal: 0.8 }), 0, 0.6, 4.5, 0.9, 1.2, 0.9);
    pedestal.name = 'chakra_staff_pedestal';
    addMesh(g, sphere, mat('#00e5ff', { emissive: '#00b8d4' }), 0, 1.75, 4.5, 0.42, 0.42, 0.42);
  }

  // ---------------- Living hub cast ----------------
  const hubGroup = new THREE.Group();
  hubGroup.name = 'living_hub_cast';
  root.add(hubGroup);
  for (const member of HUB_CAST) {
    const npc = new THREE.Group();
    npc.name = `hub_${member.id}`;
    npc.position.set(member.anchor.x, 0, member.anchor.z);
    const [c1, c2, c3] = member.palette;
    const height = member.id === 'bakra' ? 1.5 : member.id === 'bala' ? 1.35 : 1.5;
    // Leg with distinct outfit colours.
    addMesh(npc, cylinder, mat(member.id === 'meera' ? c3 : c2, { rough: 0.8 }), -0.14, height * 0.32, 0, 0.14, height * 0.64, 0.14);
    addMesh(npc, cylinder, mat(member.id === 'meera' ? c3 : c2, { rough: 0.8 }), 0.14, height * 0.32, 0, 0.14, height * 0.64, 0.14);
    // Torso.
    addMesh(npc, box, mat(c1, { rough: 0.78 }), 0, height * 0.72, 0, 0.62, 0.62, 0.36);
    // Head.
    addMesh(npc, sphere, mat('#d7a37a'), 0, height * 1.12, 0, 0.24, 0.26, 0.24);
    if (member.id === 'meera') {
      // Yellow dotted kurta hem.
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addMesh(npc, sphere, mat(c2, { emissive: '#ffca28' }), Math.cos(a) * 0.34, height * 0.46, Math.sin(a) * 0.2, 0.055, 0.055, 0.055);
      }
      addMesh(npc, sphere, mat('#3e2723'), 0, height * 1.3, -0.16, 0.16, 0.16, 0.16);
    } else if (member.id === 'bala') {
      // Laptop.
      addMesh(npc, box, mat('#37474f', { metal: 0.4 }), 0, height * 0.78, 0.36, 0.5, 0.32, 0.08);
      addMesh(npc, box, mat('#b3e5fc', { emissive: '#4fc3f7' }), 0, height * 0.79, 0.41, 0.42, 0.24, 0.02);
      addMesh(npc, box, mat(c2), 0, height * 1.34, 0, 0.42, 0.14, 0.42);
    } else if (member.id === 'roshan') {
      addMesh(npc, box, mat(c2), 0, height * 1.36, 0, 0.44, 0.16, 0.44);
    } else if (member.id === 'rishi_satya_vachan') {
      addMesh(npc, box, mat(c2, { rough: 0.9 }), 0, height * 0.52, 0.24, 0.7, 0.9, 0.06);
      addMesh(npc, sphere, mat(c3), 0, height * 1.02, 0.24, 0.07, 0.07, 0.07);
      for (let i = 0; i < 5; i++) addMesh(npc, sphere, mat(c3), 0, height * (0.86 - i * 0.06), 0.27, 0.045, 0.045, 0.045);
    } else if (member.id === 'bakra') {
      addMesh(npc, cone, mat(c2), -0.14, height * 1.38, -0.04, 0.08, 0.32, 0.08);
      addMesh(npc, cone, mat(c2), 0.14, height * 1.38, -0.04, 0.08, 0.32, 0.08);
      addMesh(npc, cone, mat('#4e342e'), 0, height * 1.0, 0.22, 0.08, 0.24, 0.08);
      addMesh(npc, box, mat(c3), 0, height * 0.78, 0.2, 0.72, 0.14, 0.08);
    }
    npc.userData.hubCastId = member.id;
    npc.userData.hubCastName = member.name;
    hubGroup.add(npc);
  }

  let activeChapter: ChapterId = 'chapter-1';
  chapterGroups[activeChapter].visible = true;
  let elapsed = 0;

  const wheel = chapterGroups['chapter-1'].getObjectByName('pali_ferris_wheel') as THREE.Group | null;
  const vortex = chapterGroups['chapter-3'].getObjectByName('nidrasur_sleep_flute_vortex') as THREE.Mesh | null;
  const matkas = matkaPositions.map((_, i) => chapterGroups['chapter-2'].getObjectByName(`yakshi_matka_${i + 1}`) as THREE.Mesh | null);

  return {
    group: root,
    setChapter(id: ChapterId) {
      for (const key of Object.keys(chapterGroups) as ChapterId[]) chapterGroups[key].visible = key === id;
      activeChapter = id;
    },
    getActiveChapter: () => activeChapter,
    update(dt: number) {
      elapsed += dt;
      if (wheel) wheel.rotation.z = elapsed * 0.55;
      if (vortex) {
        vortex.rotation.z = elapsed * 1.8;
        vortex.scale.setScalar(2.4 + Math.sin(elapsed * 3.1) * 0.18);
      }
      for (const pot of matkas) {
        if (!pot) continue;
        const base = pot.userData.baseY ?? (pot.userData.baseY = pot.position.y);
        pot.position.y = base + Math.sin(elapsed * 2.4 + pot.position.x) * 0.12;
      }
    },
    getHubPositions: () => HUB_CAST.map((m) => ({ id: m.id, name: m.name, x: m.anchor.x, z: m.anchor.z })),
    getMatkaPositions: () => matkaPositions.map((p) => ({ ...p })),
    dispose() {
      scene.remove(root);
      for (const g of ownedGeos) g.dispose();
    },
  };
}
