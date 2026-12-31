import './styles.css';
import type { RajDebugGlobal } from './types/debug';

const VERSION = '3.0.0';

function detectMode(): 'viewer' | 'game' | 'audit' {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  if (mode === 'viewer') return 'viewer';
  if (mode === 'audit') return 'audit';
  return 'game';
}

function setLoading(label: string, progress: number): void {
  const fill = document.getElementById('loading-fill');
  const text = document.getElementById('loading-label');
  if (fill) fill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
  if (text) text.textContent = label;
}

function hideLoading(): void {
  const screen = document.getElementById('loading-screen');
  if (screen) screen.classList.add('is-hidden');
}

function showFatalError(message: string): void {
  const text = document.getElementById('loading-label');
  if (text) text.textContent = message;
  const screen = document.getElementById('loading-screen');
  if (screen) screen.classList.remove('is-hidden');
}

async function boot(): Promise<void> {
  const mode = detectMode();
  const globalDebug: RajDebugGlobal = {
    version: VERSION,
    mode,
    ready: false,
    error: null,
    renderer: 'pending',
  };
  window.__RAJ_DEBUG__ = globalDebug;
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('Missing #game-canvas');

  if (mode === 'viewer') {
    setLoading('Preparing asset inspector…', 0.2);
    const { Viewer } = await import('./viewer/Viewer');
    const viewerRoot = document.getElementById('viewer-root') as HTMLElement;
    const viewer = new Viewer(canvas, viewerRoot);
    globalDebug.viewer = viewer.getDebugApi();
    await viewer.init();
    setLoading('Ready', 1);
    hideLoading();
    return;
  }

  if (mode === 'audit') {
    setLoading('Curating audit sheets…', 0.4);
    const { AuditApp } = await import('./audit/AuditApp');
    const auditRoot = document.getElementById('viewer-root') as HTMLElement;
    canvas.style.visibility = 'hidden';
    const audit = new AuditApp(auditRoot);
    audit.init();
    globalDebug.ready = true;
    setLoading('Ready', 1);
    hideLoading();
    return;
  }

  setLoading('Awakening the Mystic City…', 0.15);
  const { Game } = await import('./game/Game');
  const hudRoot = document.getElementById('hud-root') as HTMLElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;
  const game = new Game(canvas, hudRoot, uiRoot);
  globalDebug.game = game.getDebugApi();
  await game.init((label, progress) => setLoading(label, progress));
  globalDebug.ready = true;
  globalDebug.renderer = game.rendererLabel;
  hideLoading();
  game.start();
}

boot().catch((err) => {
  console.error('[RAJ] boot failed', err);
  const message = err instanceof Error ? err.message : String(err);
  if (window.__RAJ_DEBUG__) {
    window.__RAJ_DEBUG__.error = message;
    window.__RAJ_DEBUG__.ready = false;
  }
  showFatalError(`Failed to start: ${message}`);
});
