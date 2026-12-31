import * as THREE from 'three/webgpu';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { ASSETS, type AssetEntry, type AssetId } from '../assets/manifest';
import { AssetLoader, type CharacterInstance } from '../engine/AssetLoader';
import { createRenderContext, type LightingMode, type RenderContext } from '../engine/RendererSetup';
import { clamp, damp, formatBytes } from '../engine/MathUtil';
import type { RenderStats, ViewerDebugApi } from '../types/debug';

interface ViewerClone {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
}

/**
 * ?mode=viewer — interactive inspector for all 13 characters and 4 city kits.
 * Loads assets through the shared AssetLoader (Meshopt + SkeletonUtils), plays
 * every clip with cross-fades, toggles skeleton/wireframe/lighting, runs the
 * "Spawn 10 Clones" stress test and exposes window.__RAJ_DEBUG__.viewer.
 */
export class Viewer {
  private readonly canvas: HTMLCanvasElement;
  private readonly container: HTMLElement;
  private ctx!: RenderContext;
  private loader!: AssetLoader;
  private timer!: THREE.Timer;
  private stage!: THREE.Group;
  private platform!: THREE.Group;
  private currentEntry: AssetEntry | null = null;
  private character: CharacterInstance | null = null;
  private currentModelRoot: THREE.Object3D | null = null;
  private currentMeshes: THREE.Mesh[] = [];
  private currentClips: THREE.AnimationClip[] = [];
  private actions = new Map<string, THREE.AnimationAction>();
  private currentAction: THREE.AnimationAction | null = null;
  private currentClipName = '';
  private skeletonHelper: THREE.SkeletonHelper | null = null;
  private clones: ViewerClone[] = [];
  private clonesVisible = false;
  private skeletonOn = false;
  private wireframeOn = false;
  private clipSpeed = 1;
  private lighting: LightingMode = 'sunset';
  private assetToken = 0;

  // Orbit state
  private orbitYaw = 0.55;
  private orbitPitch = 0.28;
  private orbitDist = 6.6;
  private targetDist = 6.6;
  private orbitTarget = new THREE.Vector3(0, 1, 0);
  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Stats
  private frameMsAvg = 16.7;
  private fps = 60;
  private statsTimer = 0;

  private el: {
    assetList: HTMLElement;
    clipList: HTMLElement;
    assetTitle: HTMLElement;
    assetMeta: HTMLElement;
    playBtn: HTMLButtonElement;
    speedInput: HTMLInputElement;
    speedLabel: HTMLElement;
    skeletonBtn: HTMLButtonElement;
    wireframeBtn: HTMLButtonElement;
    cloneBtn: HTMLButtonElement;
    stats: HTMLElement;
    loading: HTMLElement;
    lightingBtns: HTMLButtonElement[];
  } | null = null;

  private debugApi: ViewerDebugApi;

  constructor(canvas: HTMLCanvasElement, container: HTMLElement) {
    this.canvas = canvas;
    this.container = container;
    this.debugApi = {
      ready: false,
      listAssets: () => Object.values(ASSETS).map((a) => ({ id: a.id, kind: a.kind, name: a.name })),
      setAsset: (id: string) => this.setAsset(id as AssetId),
      getAssetState: () => this.getAssetState(),
      playClip: (name: string) => this.playClip(name),
      setClipSpeed: (speed: number) => this.setClipSpeed(speed),
      setLighting: (mode: string) => this.setLighting(mode as LightingMode),
      toggleSkeleton: (force?: boolean) => this.toggleSkeleton(force),
      toggleWireframe: (force?: boolean) => this.toggleWireframe(force),
      spawnClones: (count: number) => this.spawnClones(count),
      getClips: () => this.currentClips.map((c) => c.name),
    };
  }

  getDebugApi(): ViewerDebugApi {
    return this.debugApi;
  }

  async init(): Promise<void> {
    const ctx = await createRenderContext(this.canvas, { lighting: this.lighting, fov: 45, shadowExtent: 10 });
    this.ctx = ctx;
    this.loader = new AssetLoader();
    this.timer = new THREE.Timer();
    this.stage = new THREE.Group();
    this.stage.name = 'viewer_stage';
    ctx.scene.add(this.stage);

    // Studio stage platform: layered brass/sandstone disc + rim.
    this.platform = new THREE.Group();
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x2a2030, roughness: 0.82, metalness: 0.18 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd6a24a, roughness: 0.35, metalness: 0.8, emissive: 0x3a2408, emissiveIntensity: 0.8 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.9, 0.22, 48), baseMat);
    base.position.y = -0.11;
    base.receiveShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(4.55, 0.06, 8, 64), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.02;
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(2.35, 2.5, 64), rimMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.012;
    this.platform.add(base, rim, innerRing);
    this.stage.add(this.platform);

    this.buildUi();
    this.bindEvents();

    const params = new URLSearchParams(window.location.search);
    const requested = params.get('asset') as AssetId | null;
    const initial: AssetId = requested && ASSETS[requested] ? requested : 'raj';
    await this.setAsset(initial);

    this.debugApi.ready = true;
    if (window.__RAJ_DEBUG__) {
      window.__RAJ_DEBUG__.ready = true;
      window.__RAJ_DEBUG__.renderer = this.ctx.backendLabel;
    }

    ctx.renderer.setAnimationLoop(() => this.frame());
  }

  private buildUi(): void {
    const root = this.container;
    root.hidden = false;
    root.innerHTML = `
      <div class="viewer-shell">
        <aside class="viewer-left glass">
          <div class="brand-row">
            <span class="brand-mark"></span>
            <div>
              <div class="brand-title">MY NAME IS RAJ</div>
              <div class="brand-sub">Asset Inspector · Three.js r188</div>
            </div>
          </div>
          <div class="viewer-section-label">Characters</div>
          <div class="viewer-asset-list" data-group="characters"></div>
          <div class="viewer-section-label">Mystic City Kit</div>
          <div class="viewer-asset-list" data-group="city"></div>
        </aside>
        <section class="viewer-main">
          <div class="viewer-topbar glass">
            <div class="viewer-asset-title" id="viewer-asset-title">Loading…</div>
            <div class="viewer-asset-meta" id="viewer-asset-meta"></div>
            <a class="btn btn-small viewer-audit-link" id="viewer-audit-link" href="?mode=audit">Audit Sheets</a>
          </div>
          <div class="viewer-loading glass" id="viewer-loading">Decoding Meshopt GLB…</div>
        </section>
        <aside class="viewer-right glass">
          <div class="viewer-section-label">Animation clips</div>
          <div class="viewer-clip-list" id="viewer-clip-list"><div class="viewer-empty">No clips on city kits</div></div>
          <div class="viewer-row">
            <button class="btn btn-small" id="viewer-play" type="button">Pause</button>
            <label class="viewer-slider">
              <span>Speed <b id="viewer-speed-label">1.00x</b></span>
              <input id="viewer-speed" type="range" min="0.25" max="1.5" step="0.05" value="1" />
            </label>
          </div>
          <div class="viewer-section-label">Lighting</div>
          <div class="viewer-btn-row" id="viewer-lighting">
            <button class="btn btn-small btn-chip" data-light="sunset" type="button">Sunset</button>
            <button class="btn btn-small btn-chip" data-light="day" type="button">Day</button>
            <button class="btn btn-small btn-chip" data-light="night" type="button">Night</button>
          </div>
          <div class="viewer-section-label">Inspection</div>
          <div class="viewer-btn-row">
            <button class="btn btn-small btn-chip" id="viewer-skeleton" type="button">Skeleton</button>
            <button class="btn btn-small btn-chip" id="viewer-wireframe" type="button">Wireframe</button>
          </div>
          <button class="btn btn-accent" id="viewer-clones" type="button">Spawn 10 Clones (stress)</button>
          <div class="viewer-section-label">Live renderer HUD</div>
          <div class="viewer-stats" id="viewer-stats"></div>
        </aside>
      </div>
      <div class="viewer-hint">Drag to orbit · Scroll / pinch to zoom</div>
    `;

    const left = root.querySelector('.viewer-left') as HTMLElement;
    const listHost = left.querySelector('[data-group="characters"]') as HTMLElement;
    const cityHost = left.querySelector('[data-group="city"]') as HTMLElement;
    for (const entry of Object.values(ASSETS)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'asset-pill';
      btn.dataset.asset = entry.id;
      btn.innerHTML = `<span class="asset-dot" data-kind="${entry.kind}"></span><span class="asset-name">${entry.name}</span><span class="asset-kind">${entry.kind}</span>`;
      btn.addEventListener('click', () => void this.setAsset(entry.id));
      (entry.kind === 'city' ? cityHost : listHost).appendChild(btn);
    }
    this.el = {
      assetList: listHost,
      clipList: root.querySelector('#viewer-clip-list') as HTMLElement,
      assetTitle: root.querySelector('#viewer-asset-title') as HTMLElement,
      assetMeta: root.querySelector('#viewer-asset-meta') as HTMLElement,
      playBtn: root.querySelector('#viewer-play') as HTMLButtonElement,
      speedInput: root.querySelector('#viewer-speed') as HTMLInputElement,
      speedLabel: root.querySelector('#viewer-speed-label') as HTMLElement,
      skeletonBtn: root.querySelector('#viewer-skeleton') as HTMLButtonElement,
      wireframeBtn: root.querySelector('#viewer-wireframe') as HTMLButtonElement,
      cloneBtn: root.querySelector('#viewer-clones') as HTMLButtonElement,
      stats: root.querySelector('#viewer-stats') as HTMLElement,
      loading: root.querySelector('#viewer-loading') as HTMLElement,
      lightingBtns: Array.from(root.querySelectorAll('#viewer-lighting button')) as HTMLButtonElement[],
    };
    this.el.playBtn.addEventListener('click', () => {
      if (this.currentAction) {
        this.currentAction.paused = !this.currentAction.paused;
        this.el!.playBtn.textContent = this.currentAction.paused ? 'Play' : 'Pause';
      }
    });
    this.el.speedInput.addEventListener('input', () => this.setClipSpeed(Number(this.el!.speedInput.value)));
    this.el.skeletonBtn.addEventListener('click', () => this.toggleSkeleton());
    this.el.wireframeBtn.addEventListener('click', () => this.toggleWireframe());
    this.el.cloneBtn.addEventListener('click', () => this.spawnClones(10));
    for (const btn of this.el.lightingBtns) {
      btn.addEventListener('click', () => this.setLighting(btn.dataset.light as LightingMode));
    }
    this.refreshChipStates();
  }

  private refreshChipStates(): void {
    if (!this.el) return;
    this.el.skeletonBtn.classList.toggle('is-active', this.skeletonOn);
    this.el.wireframeBtn.classList.toggle('is-active', this.wireframeOn);
    this.el.cloneBtn.classList.toggle('is-active', this.clonesVisible);
    this.el.cloneBtn.textContent = this.clonesVisible ? 'Clear 10 Clones' : 'Spawn 10 Clones (stress)';
    this.el.speedLabel.textContent = `${this.clipSpeed.toFixed(2)}x`;
    for (const btn of this.el.lightingBtns) {
      btn.classList.toggle('is-active', btn.dataset.light === this.lighting);
    }
    const pills = this.container.querySelectorAll('.asset-pill');
    for (const pill of Array.from(pills)) {
      const html = pill as HTMLElement;
      html.classList.toggle('is-active', html.dataset.asset === this.currentEntry?.id);
    }
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', (ev) => {
      this.dragging = true;
      this.lastPointerX = ev.clientX;
      this.lastPointerY = ev.clientY;
      this.canvas.setPointerCapture(ev.pointerId);
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      if (!this.dragging) return;
      const dx = ev.clientX - this.lastPointerX;
      const dy = ev.clientY - this.lastPointerY;
      this.lastPointerX = ev.clientX;
      this.lastPointerY = ev.clientY;
      this.orbitYaw -= dx * 0.006;
      this.orbitPitch = clamp(this.orbitPitch + dy * 0.005, -0.15, 1.25);
    });
    const endDrag = (ev: PointerEvent): void => {
      this.dragging = false;
      if (this.canvas.hasPointerCapture(ev.pointerId)) this.canvas.releasePointerCapture(ev.pointerId);
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
    this.canvas.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        this.targetDist = clamp(this.targetDist + ev.deltaY * 0.006, 2.4, 16);
      },
      { passive: false },
    );
    window.addEventListener('resize', () => this.handleResize());
  }

  private handleResize(): void {
    if (!this.ctx) return;
    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth ?? window.innerWidth;
    const h = parent?.clientHeight ?? window.innerHeight;
    this.ctx.resize(w, h);
  }

  private clearClones(): void {
    for (const c of this.clones) {
      if (c.mixer) c.mixer.stopAllAction();
      this.stage.remove(c.root);
    }
    this.clones = [];
    this.clonesVisible = false;
  }

  private clearCurrent(): void {
    this.clearClones();
    if (this.skeletonHelper) {
      this.stage.remove(this.skeletonHelper);
      this.skeletonHelper.geometry.dispose();
      const mat = this.skeletonHelper.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
      this.skeletonHelper = null;
    }
    if (this.currentModelRoot) {
      this.stage.remove(this.currentModelRoot);
      this.currentModelRoot = null;
    }
    if (this.character) {
      this.character.mixer.stopAllAction();
      this.character = null;
    }
    this.setWireframeRaw(false);
    this.actions.clear();
    this.currentAction = null;
    this.currentClipName = '';
    this.currentClips = [];
    this.currentMeshes = [];
    this.currentEntry = null;
    this.skeletonOn = false;
    this.wireframeOn = false;
  }

  private setWireframeRaw(on: boolean): void {
    for (const mesh of this.currentMeshes) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if ('wireframe' in std) std.wireframe = on;
      }
    }
  }

  private collectMeshes(root: THREE.Object3D): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    root.traverse((obj) => {
      const candidate = obj as THREE.Object3D & { isMesh?: boolean; geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[] };
      if (candidate.isMesh && candidate.geometry && candidate.material) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        meshes.push(mesh);
      }
    });
    return meshes;
  }

  async setAsset(id: AssetId): Promise<void> {
    const entry = ASSETS[id];
    if (!entry) throw new Error(`Unknown asset ${id}`);
    const token = ++this.assetToken;
    if (this.el) {
      this.el.loading.classList.add('is-visible');
      this.el.loading.textContent = `Decoding ${entry.name}…`;
    }
    try {
      if (entry.kind === 'city') {
        const city = await this.loader.loadCity(id);
        const cityGltf = await this.loader.load(id);
        if (token !== this.assetToken) return;
        this.clearCurrent();
        this.currentEntry = entry;
        const root = cityGltf.scene.clone(true);
        root.traverse((obj) => {
          const candidate = obj as THREE.Object3D & { isMesh?: boolean; geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[] };
          if (candidate.isMesh && candidate.geometry && candidate.material) {
            const mesh = obj as THREE.Mesh;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        const bounds = new THREE.Box3().setFromObject(root);
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z, 0.01);
        const fitScale = entry.kind === 'city' && entry.id === 'temple_spire' ? 7.2 / maxDim : 5.4 / maxDim;
        const holder = new THREE.Group();
        root.scale.setScalar(fitScale);
        root.position.set(-center.x * fitScale, -bounds.min.y * fitScale, -center.z * fitScale);
        holder.add(root);
        this.stage.add(holder);
        this.currentModelRoot = holder;
        this.currentMeshes = this.collectMeshes(root);
        this.currentClips = [];
        this.orbitTarget.set(0, entry.id === 'temple_spire' ? 3.4 : 1.6, 0);
        this.targetDist = entry.id === 'temple_spire' ? 10.5 : 7.4;
        this.actions.clear();
        this.currentAction = null;
        this.currentClipName = '';
        void city;
      } else {
        const inst = await this.loader.instantiateCharacter(id);
        if (token !== this.assetToken) return;
        this.clearCurrent();
        this.currentEntry = entry;
        this.character = inst;
        this.stage.add(inst.root);
        this.currentModelRoot = inst.root;
        this.currentMeshes = this.collectMeshes(inst.root);
        this.currentClips = inst.animations.slice().sort((a, b) => a.name.localeCompare(b.name));
        this.actions.clear();
        for (const clip of this.currentClips) {
          const action = inst.mixer.clipAction(clip);
          action.enabled = true;
          action.setEffectiveWeight(1);
          action.timeScale = this.clipSpeed;
          this.actions.set(clip.name, action);
        }
        this.orbitTarget.set(0, entry.height * 0.52, 0);
        this.targetDist = Math.max(4.6, entry.height * 3.1);
        const preferred = this.actions.has('Idle') ? 'Idle' : this.currentClips[0]?.name ?? '';
        if (preferred) this.playClip(preferred);
      }
      this.orbitDist = this.targetDist;
      if (this.el) {
        this.renderClipList();
        this.renderAssetHeader();
        this.refreshChipStates();
      }
    } finally {
      if (this.el) this.el.loading.classList.remove('is-visible');
    }
  }

  private renderAssetHeader(): void {
    if (!this.el || !this.currentEntry) return;
    const e = this.currentEntry;
    this.el.assetTitle.textContent = e.name;
    this.el.assetMeta.innerHTML = `
      <span>${e.kind.toUpperCase()}</span>
      <span>${formatBytes(e.bytes)}</span>
      <span>${e.triangles.toLocaleString()} tris</span>
      <span>${e.joints} joints</span>
      <span>${e.clips.length} clips</span>
      <span>${e.nodes.length || 1} nodes</span>
    `;
  }

  private renderClipList(): void {
    if (!this.el) return;
    const list = this.el.clipList;
    if (!this.currentEntry || this.currentEntry.kind === 'city') {
      list.innerHTML = `<div class="viewer-empty">City kit nodes: ${this.currentEntry?.nodes.join(', ') ?? ''}</div>`;
      return;
    }
    list.innerHTML = '';
    for (const clip of this.currentClips) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'clip-pill';
      btn.dataset.clip = clip.name;
      btn.innerHTML = `<span class="clip-name">${clip.name}</span><span class="clip-dur">${clip.duration.toFixed(2)}s</span>`;
      btn.addEventListener('click', () => this.playClip(clip.name));
      list.appendChild(btn);
    }
    this.refreshClipHighlight();
  }

  private refreshClipHighlight(): void {
    if (!this.el) return;
    for (const btn of Array.from(this.el.clipList.querySelectorAll('.clip-pill'))) {
      const el = btn as HTMLElement;
      el.classList.toggle('is-active', el.dataset.clip === this.currentClipName);
    }
  }

  playClip(name: string): void {
    if (!this.character) return;
    const next = this.actions.get(name);
    if (!next) return;
    const prev = this.currentAction;
    if (prev === next) {
      next.paused = false;
      this.el && (this.el.playBtn.textContent = 'Pause');
      return;
    }
    next.reset();
    next.paused = false;
    next.timeScale = this.clipSpeed;
    next.setEffectiveWeight(1);
    next.play();
    if (prev) prev.crossFadeTo(next, 0.22, false);
    this.currentAction = next;
    this.currentClipName = name;
    if (this.el) this.el.playBtn.textContent = 'Pause';
    this.syncCloneClips();
    this.refreshClipHighlight();
  }

  private syncCloneClips(): void {
    if (!this.character || !this.currentClipName) return;
    for (const clone of this.clones) {
      if (clone.mixer) {
        clone.mixer.stopAllAction();
        const clip = this.character.clips.get(this.currentClipName);
        if (clip) {
          const action = clone.mixer.clipAction(clip);
          action.timeScale = this.clipSpeed;
          action.play();
        }
      }
    }
  }

  setClipSpeed(speed: number): void {
    this.clipSpeed = clamp(speed, 0.25, 1.5);
    if (this.el) {
      this.el.speedInput.value = String(this.clipSpeed);
      this.el.speedLabel.textContent = `${this.clipSpeed.toFixed(2)}x`;
    }
    if (this.character) this.character.mixer.timeScale = this.clipSpeed;
    for (const clone of this.clones) if (clone.mixer) clone.mixer.timeScale = this.clipSpeed;
  }

  setLighting(mode: LightingMode): void {
    if (mode !== 'sunset' && mode !== 'day' && mode !== 'night') return;
    this.lighting = mode;
    this.ctx.setLighting(mode);
    this.refreshChipStates();
  }

  toggleSkeleton(force?: boolean): void {
    const next = force ?? !this.skeletonOn;
    if (!this.character) {
      this.skeletonOn = false;
      this.refreshChipStates();
      return;
    }
    this.skeletonOn = next;
    if (next) {
      if (!this.skeletonHelper) {
        this.skeletonHelper = new THREE.SkeletonHelper(this.character.model);
        this.skeletonHelper.name = 'viewer_skeleton_helper';
        this.skeletonHelper.frustumCulled = false;
        this.stage.add(this.skeletonHelper);
      }
      this.skeletonHelper.visible = true;
    } else if (this.skeletonHelper) {
      this.skeletonHelper.visible = false;
    }
    this.refreshChipStates();
  }

  toggleWireframe(force?: boolean): void {
    this.wireframeOn = force ?? !this.wireframeOn;
    this.setWireframeRaw(this.wireframeOn);
    this.refreshChipStates();
  }

  spawnClones(count: number): void {
    if (this.clonesVisible) {
      this.clearClones();
      this.refreshChipStates();
      return;
    }
    if (!this.currentEntry || !this.currentModelRoot) return;
    const n = Math.max(0, Math.min(10, Math.floor(count)));
    if (n === 0) return;
    const columns = 5;
    if (this.currentEntry.kind === 'city') {
      for (let i = 0; i < n; i++) {
        const copy = this.currentModelRoot.clone(true);
        const col = i % columns;
        const row = Math.floor(i / columns);
        copy.position.set((col - (columns - 1) / 2) * 3.4, 0, -1.6 - row * 2.2);
        copy.scale.setScalar(0.42);
        this.stage.add(copy);
        this.clones.push({ root: copy, mixer: null });
      }
      this.clonesVisible = true;
      this.refreshChipStates();
      return;
    }
    const inst = this.character;
    if (!inst) return;
    for (let i = 0; i < n; i++) {
      const model = skeletonClone(inst.model);
      const root = new THREE.Group();
      root.add(model);
      const col = i % columns;
      const row = Math.floor(i / columns);
      root.position.set((col - (columns - 1) / 2) * 1.55, 0, -1.5 - row * 1.7);
      root.scale.setScalar(0.62);
      root.traverse((obj) => {
        const candidate = obj as THREE.Object3D & { isMesh?: boolean };
        if (candidate.isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
        }
      });
      const mixer = new THREE.AnimationMixer(model);
      mixer.timeScale = this.clipSpeed;
      const clip = this.currentClipName ? inst.clips.get(this.currentClipName) : undefined;
      if (clip) {
        const action = mixer.clipAction(clip);
        action.play();
      }
      this.stage.add(root);
      this.clones.push({ root, mixer });
    }
    this.clonesVisible = true;
    this.refreshChipStates();
  }

  private gatherStats(): RenderStats {
    const info = this.ctx.renderer.info;
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      fps: this.fps,
      frameMs: this.frameMsAvg,
    };
  }

  private getAssetState(): ReturnType<ViewerDebugApi['getAssetState']> {
    const e = this.currentEntry;
    return {
      id: e?.id ?? '',
      clips: this.currentClips.map((c) => c.name),
      currentClip: this.currentClipName,
      clipTime: this.currentAction ? this.currentAction.time : 0,
      clones: this.clones.length,
      stats: this.gatherStats(),
      lighting: this.lighting,
      skeleton: this.skeletonOn,
      wireframe: this.wireframeOn,
      clipSpeed: this.clipSpeed,
      bytes: e?.bytes ?? 0,
      triangles: e?.triangles ?? 0,
      joints: e?.joints ?? 0,
    };
  }

  private updateStatsPanel(): void {
    if (!this.el) return;
    const state = this.getAssetState();
    const reg = this.loader.getRegistryStats();
    this.el.stats.innerHTML = `
      <div><span>FPS</span><b>${state.stats.fps.toFixed(0)} · ${state.stats.frameMs.toFixed(1)} ms</b></div>
      <div><span>Draw calls</span><b>${state.stats.calls}</b></div>
      <div><span>Triangles</span><b>${state.stats.triangles.toLocaleString()}</b></div>
      <div><span>Geometries</span><b>${state.stats.geometries} (registry ${reg.geometries})</b></div>
      <div><span>Textures</span><b>${state.stats.textures} (registry ${reg.textures})</b></div>
      <div><span>Instances</span><b>${1 + state.clones}</b></div>
      <div><span>Renderer</span><b>${this.ctx.backendLabel}</b></div>
      <div><span>Clip</span><b>${state.currentClip || '—'}</b></div>
    `;
  }

  private frame(): void {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.1);
    const frameMs = dt * 1000;
    this.frameMsAvg = this.frameMsAvg * 0.92 + frameMs * 0.08;
    this.fps = this.frameMsAvg > 0 ? 1000 / this.frameMsAvg : 60;

    this.orbitDist = damp(this.orbitDist, this.targetDist, 8, dt);
    const cosPitch = Math.cos(this.orbitPitch);
    const camX = this.orbitTarget.x + Math.sin(this.orbitYaw) * cosPitch * this.orbitDist;
    const camY = this.orbitTarget.y + Math.sin(this.orbitPitch) * this.orbitDist + 0.35;
    const camZ = this.orbitTarget.z + Math.cos(this.orbitYaw) * cosPitch * this.orbitDist;
    this.ctx.camera.position.set(camX, camY, camZ);
    this.ctx.camera.lookAt(this.orbitTarget);

    if (this.character) this.character.mixer.update(dt);
    for (const clone of this.clones) if (clone.mixer) clone.mixer.update(dt);
    if (this.skeletonHelper && this.skeletonOn) this.skeletonHelper.updateMatrixWorld(true);

    this.ctx.render();

    this.statsTimer += dt;
    if (this.statsTimer > 0.25) {
      this.statsTimer = 0;
      this.updateStatsPanel();
    }
  }
}
