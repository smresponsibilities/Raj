import { ASSETS, BOSS_IDS, CITY_IDS, HERO_IDS, type AssetId } from '../assets/manifest';
import type { GameDebugApi, RajDebugGlobal } from '../types/debug';

const SHEET_ORDER: AssetId[] = [...HERO_IDS, 'demon_scout', ...BOSS_IDS, ...CITY_IDS];

interface LiveCapture {
  id: string;
  label: string;
  dataUrl: string;
  bytes: number;
  backend: string;
  calls: number;
  triangles: number;
  gpuMs: number | null;
  fps: number;
}

interface CaptureStep {
  id: string;
  label: string;
  run: (game: GameDebugApi) => Promise<void> | void;
}

const SETTLE_MS = 320;

async function waitForGame(win: Window, timeoutMs = 120_000): Promise<GameDebugApi> {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    const debug = (win as Window & { __RAJ_DEBUG__?: RajDebugGlobal }).__RAJ_DEBUG__;
    if (debug?.ready && debug.game?.ready) return debug.game;
    if (debug?.error) throw new Error(debug.error);
    await new Promise((resolve) => window.setTimeout(resolve, 250));
  }
  throw new Error('Live game did not become ready in time');
}

function nextFrame(win: Window): Promise<void> {
  return new Promise((resolve) => {
    const raf = (win as Window & { requestAnimationFrame?: (cb: () => void) => number }).requestAnimationFrame;
    if (typeof raf === 'function') raf.call(win, () => resolve());
    else window.setTimeout(resolve, 16);
  });
}

async function swapQuietly(game: GameDebugApi, heroId: string): Promise<void> {
  try {
    await game.swapHero(heroId);
  } catch {
    // Same-hero swap returns false; still settled for capture.
  }
}

const CAPTURE_PLAN: CaptureStep[] = [
  {
    id: 'raj-sunset',
    label: 'Raj — Golden Temple Plaza',
    run: async (g) => {
      g.setWeather('clear');
      g.teleport(0, 6.4);
      await swapQuietly(g, 'raj');
    },
  },
  {
    id: 'mahi-smash',
    label: 'Mahi — Red Rage Smash',
    run: async (g) => {
      await swapQuietly(g, 'mahi');
      g.teleport(0, 6.4);
    },
  },
  {
    id: 'bhasma-flames',
    label: 'Bhasma — Scorch Hover',
    run: async (g) => {
      await swapQuietly(g, 'bhasma');
      g.teleport(0, 6.4);
    },
  },
  {
    id: 'naga-kund',
    label: 'Naga — Temple Kund Swim',
    run: async (g) => {
      await swapQuietly(g, 'naga');
      g.teleport(15.9, 5.6);
    },
  },
  {
    id: 'weather-monsoon',
    label: 'Monsoon Rain over Mystic City',
    run: async (g) => {
      await swapQuietly(g, 'kaka');
      g.teleport(0, 6.4);
      g.setWeather('monsoon');
    },
  },
  {
    id: 'weather-eclipse',
    label: 'Demon Eclipse — Zohak Final Phase',
    run: async (g) => {
      g.setWeather('eclipse');
    },
  },
];

/** Lightweight `?mode=audit` app: bundled Blender 4-view sheets + in-browser live capture. */
export class AuditApp {
  private readonly container: HTMLElement;
  private running = false;
  private captures: LiveCapture[] = [];

  constructor(container: HTMLElement) {
    this.container = container;
  }

  init(): void {
    const base = import.meta.env.BASE_URL;
    this.container.hidden = false;
    this.container.innerHTML = `
      <div class="audit-shell">
        <header class="audit-topbar glass">
          <div class="brand-row">
            <span class="brand-mark"></span>
            <div>
              <div class="brand-title">MY NAME IS RAJ</div>
              <div class="brand-sub">Audit Mode · Blender sheets + live gallery capture</div>
            </div>
          </div>
          <nav class="audit-links">
            <a class="btn btn-small" href="?mode=viewer">Asset Inspector</a>
            <a class="btn btn-small btn-accent" href="${base}audit/" target="_blank" rel="noopener">Published /audit/ gallery</a>
            <a class="btn btn-small btn-ghost" href="./">Play Game</a>
          </nav>
        </header>

        <section class="audit-section">
          <div class="audit-section-head">
            <h2>Capture Live Gallery</h2>
            <button class="btn btn-accent" type="button" id="audit-capture-live" data-ref="audit-capture-live">Capture Live Gallery</button>
          </div>
          <p class="audit-hint">
            Boots the game in a sandbox iframe, captures 9:16-friendly live frames from the real canvas with telemetry,
            and keeps everything on-device. One tap downloads any frame as a PNG.
          </p>
          <div class="audit-status" data-ref="audit-capture-status" role="status">Idle — tap Capture Live Gallery to render 6 live shots.</div>
          <div class="audit-live-grid" data-ref="audit-live-grid"></div>
        </section>

        <section class="audit-section">
          <div class="audit-section-head">
            <h2>Blender 6-Angle Turnaround Sheets</h2>
            <span class="audit-count">${SHEET_ORDER.length} assets</span>
          </div>
          <div class="audit-sheet-grid" data-ref="audit-sheet-grid">
            ${SHEET_ORDER.map((id) => {
              const entry = ASSETS[id];
              const src = `${base}audit-sheets/${id}.png`;
              return `
                <figure class="audit-sheet-card">
                  <a href="${src}" target="_blank" rel="noopener">
                    <img class="audit-sheet" src="${src}" alt="${entry.name} 4-view sheet" loading="lazy" decoding="async" />
                  </a>
                  <figcaption>
                    <b>${entry.name}</b>
                    <span>${entry.kind} · ${entry.triangles.toLocaleString()} tris · ${entry.clips.length} clips</span>
                  </figcaption>
                </figure>
              `;
            }).join('')}
          </div>
        </section>
      </div>
    `;
    const button = this.container.querySelector('[data-ref="audit-capture-live"]') as HTMLButtonElement | null;
    button?.addEventListener('click', () => void this.captureAll());
  }

  private setStatus(text: string, warn = false): void {
    const el = this.container.querySelector('[data-ref="audit-capture-status"]') as HTMLElement | null;
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('is-warn', warn);
  }

  private renderCaptures(): void {
    const grid = this.container.querySelector('[data-ref="audit-live-grid"]') as HTMLElement | null;
    if (!grid) return;
    if (this.captures.length === 0) {
      grid.innerHTML = '';
      return;
    }
    grid.innerHTML = this.captures
      .map((shot) => {
        const kb = Math.round(shot.bytes / 1024);
        return `
          <figure class="audit-live-card" data-ref="audit-live-card" data-capture-id="${shot.id}">
            <img src="${shot.dataUrl}" alt="${shot.label}" />
            <figcaption>
              <b>${shot.label}</b>
              <div class="audit-badges">
                <span class="audit-badge">${shot.backend}</span>
                <span class="audit-badge">Draw Calls ${shot.calls}</span>
                <span class="audit-badge">Tris ${shot.triangles.toLocaleString()}</span>
                <span class="audit-badge">GPU ${shot.gpuMs !== null ? `${shot.gpuMs.toFixed(1)} ms` : 'n/a'}</span>
                <span class="audit-badge">FPS ${shot.fps}</span>
                <span class="audit-badge">PNG ${kb} KB</span>
              </div>
              <div class="audit-card-actions">
                <a class="btn btn-small" download="raj-audit-${shot.id}.png" href="${shot.dataUrl}">Download PNG</a>
              </div>
            </figcaption>
          </figure>
        `;
      })
      .join('');
  }

  async captureAll(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const button = this.container.querySelector('[data-ref="audit-capture-live"]') as HTMLButtonElement | null;
    if (button) button.disabled = true;
    this.captures = [];
    this.renderCaptures();
    const iframe = document.createElement('iframe');
    iframe.className = 'audit-capture-frame';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.tabIndex = -1;
    const gameUrl = new URL(window.location.href);
    gameUrl.search = '?mode=sandbox&hero=raj&lighting=sunset';
    iframe.src = gameUrl.toString();
    document.body.appendChild(iframe);
    try {
      this.setStatus('Booting live game sandbox…');
      const win = iframe.contentWindow;
      if (!win) throw new Error('Capture iframe unavailable');
      const game = await waitForGame(win);
      for (let i = 0; i < CAPTURE_PLAN.length; i++) {
        const step = CAPTURE_PLAN[i];
        this.setStatus(`Capturing ${i + 1}/${CAPTURE_PLAN.length} — ${step.label}…`);
        await step.run(game);
        await new Promise((resolve) => window.setTimeout(resolve, SETTLE_MS));
        await nextFrame(win);
        await nextFrame(win);
        const dataUrl = await game.captureFrame();
        if (!dataUrl) throw new Error(`Empty frame for ${step.id}`);
        const comma = dataUrl.indexOf(',');
        const bytes = comma >= 0 ? Math.round(((dataUrl.length - comma - 1) * 3) / 4) : 0;
        const telemetry = game.getTelemetry();
        const gpuMs = (telemetry as { gpuMs?: number | null }).gpuMs ?? null;
        this.captures.push({
          id: step.id,
          label: step.label,
          dataUrl,
          bytes,
          backend: telemetry.backend,
          calls: telemetry.calls,
          triangles: telemetry.triangles,
          gpuMs: typeof gpuMs === 'number' ? gpuMs : null,
          fps: telemetry.fps,
        });
        this.renderCaptures();
      }
      this.setStatus(`Captured ${this.captures.length}/${CAPTURE_PLAN.length} live frames — tap Download PNG on any card.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.setStatus(`Capture failed: ${message}`, true);
    } finally {
      iframe.remove();
      if (button) button.disabled = false;
      this.running = false;
    }
  }
}
