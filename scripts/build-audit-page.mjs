#!/usr/bin/env node
/**
 * Builds the mobile-first visual audit gallery (audit-dist/index.html +
 * audit-dist/audit-report.json) from Playwright capture reports and the
 * model contact sheets in artifacts/asset-sheets/.
 */
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = { out: 'audit-dist', reports: null, sheets: 'artifacts/asset-sheets' };
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === '--out' && value) {
      args.out = value;
      i++;
    } else if (key === '--reports' && value) {
      args.reports = value;
      i++;
    } else if (key === '--sheets' && value) {
      args.sheets = value;
      i++;
    }
  }
  if (!args.reports) args.reports = path.join(args.out, 'reports');
  return args;
}

const args = parseArgs(process.argv);
const outDir = path.resolve(process.cwd(), args.out);
const reportsDir = path.resolve(process.cwd(), args.reports);
const sheetsDir = path.resolve(process.cwd(), args.sheets);
fs.mkdirSync(outDir, { recursive: true });

const CATEGORY_ORDER = ['heroes', 'combat', 'bosses', 'world', 'mobile', 'sheets'];
const CATEGORY_LABELS = {
  heroes: 'Heroes',
  combat: 'Combat',
  bosses: 'Bosses',
  world: 'World',
  mobile: 'Mobile',
  sheets: 'Model Contact Sheets',
};

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    console.warn(`[audit] failed to parse ${file}: ${err.message}`);
    return null;
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normaliseShotPath(p) {
  return String(p ?? '').replace(/\\/g, '/').replace(/^\.?\//, '');
}

const shots = [];
const projects = [];

if (fs.existsSync(reportsDir)) {
  const files = fs
    .readdirSync(reportsDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  for (const file of files) {
    const report = readJson(path.join(reportsDir, file));
    if (!report) continue;
    const project = report.project || file.replace(/\.json$/, '');
    projects.push({
      project,
      viewport: report.viewport || null,
      backend: report.backend || 'unknown',
      generatedAt: report.generatedAt || null,
      vramDelta: report.vramDelta || null,
      drawCallBudget: report.drawCallBudget || 120,
      errors: Array.isArray(report.errors) ? report.errors : [],
    });
    for (const shot of Array.isArray(report.shots) ? report.shots : []) {
      shots.push({
        id: `${project}:${shot.id}`,
        sceneId: shot.id,
        project,
        viewport: report.viewport || null,
        category: CATEGORY_LABELS[shot.category] ? shot.category : 'world',
        label: shot.label || shot.id,
        description: shot.description || '',
        path: normaliseShotPath(shot.path),
        bytes: shot.bytes || 0,
        pass: Boolean(shot.pass),
        issues: Array.isArray(shot.issues) ? shot.issues : [],
        telemetry: shot.telemetry || null,
        state: shot.state || null,
      });
    }
  }
}

// Copy model contact sheets into the gallery so /audit/ is fully self-contained.
const sheetsOutDir = path.join(outDir, 'sheets');
if (fs.existsSync(sheetsDir)) {
  const sheetFiles = fs
    .readdirSync(sheetsDir)
    .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
    .sort();
  if (sheetFiles.length > 0) {
    fs.mkdirSync(sheetsOutDir, { recursive: true });
    for (const file of sheetFiles) {
      fs.copyFileSync(path.join(sheetsDir, file), path.join(sheetsOutDir, file));
      const base = file.replace(/\.(png|jpe?g|webp)$/i, '');
      const label = base
        .split(/[_-]+/)
        .map((part) => (part.length > 0 ? part[0].toUpperCase() + part.slice(1) : part))
        .join(' ');
      const stat = fs.statSync(path.join(sheetsOutDir, file));
      shots.push({
        id: `sheets:${base}`,
        sceneId: base,
        project: 'blender',
        viewport: null,
        category: 'sheets',
        label: `${label} · model inspection sheet`,
        description: 'Studio render from the raw export. Wireframes show triangulated output, not source quads.',
        path: `sheets/${file}`,
        bytes: stat.size,
        pass: stat.size > 5000,
        issues: stat.size > 5000 ? [] : ['contact sheet missing or tiny'],
        telemetry: null,
        state: null,
      });
    }
  }
}

const generatedAt = new Date().toISOString();
const totals = {
  shots: shots.length,
  passed: shots.filter((s) => s.pass).length,
  failed: shots.filter((s) => !s.pass).length,
  projects: projects.length,
};
const reportOut = {
  generatedAt,
  totals,
  drawCallBudget: 120,
  categories: CATEGORY_ORDER.map((id) => ({
    id,
    label: CATEGORY_LABELS[id],
    count: shots.filter((s) => (id === 'mobile' ? s.category === 'mobile' || s.project === 'audit-mobile' : s.category === id)).length,
  })),
  projects,
  shots,
};
fs.writeFileSync(path.join(outDir, 'audit-report.json'), JSON.stringify(reportOut, null, 2));

for (const file of ['docs/evidence/R6_EVIDENCE_REPORT.md','docs/references/PROVENANCE.json','docs/references/EVIDENCE_MATRIX.md','docs/evidence/polyhaven.json','CREDITS.md']) {
  if (fs.existsSync(file)) fs.copyFileSync(file, path.join(outDir, path.basename(file)));
}
const metrics = 'artifacts/gate-c-evidence.json';
if (fs.existsSync(metrics)) fs.copyFileSync(metrics, path.join(outDir, 'models.json'));
else fs.writeFileSync(path.join(outDir, 'models.json'), '{"models":[]}');
const embedded = JSON.stringify(reportOut).replace(/</g, '\\u003c').replace(/-->/g, '--\\u003e');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="theme-color" content="#0b0714" />
<title>MY NAME IS RAJ — Visual Audit Gallery</title>
<style>
  :root {
    --bg: #07040e; --panel: rgba(22, 15, 38, 0.86); --line: rgba(244, 196, 105, 0.25);
    --gold: #f4c469; --cream: #f7ecd8; --muted: #a99cbc; --cyan: #5fd8ff; --ok: #4fe08d; --bad: #ff5a6e;
    --display: "Avenir Next Condensed", "Futura", "Trebuchet MS", system-ui, sans-serif;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: var(--bg); color: var(--cream); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif; -webkit-text-size-adjust: 100%; }
  body { min-height: 100vh; background: radial-gradient(ellipse at 50% -10%, rgba(120, 64, 180, 0.28), transparent 55%), radial-gradient(ellipse at 90% 10%, rgba(255, 140, 60, 0.14), transparent 45%), var(--bg); }
  a { color: var(--cyan); }
  header { position: sticky; top: 0; z-index: 30; padding: calc(12px + env(safe-area-inset-top)) 14px 10px; background: linear-gradient(180deg, rgba(7,4,14,0.96), rgba(7,4,14,0.82) 80%, transparent); backdrop-filter: blur(10px); }
  .topline { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .brand { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .brand h1 { margin: 0; font-family: var(--display); font-size: clamp(16px, 4.6vw, 24px); letter-spacing: 0.12em; color: var(--gold); text-shadow: 0 0 20px rgba(255, 154, 60, 0.35); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .brand span { font-size: 10px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--muted); }
  .top-actions { display: flex; gap: 8px; flex-shrink: 0; }
  .pill { display: inline-flex; align-items: center; gap: 5px; padding: 5px 9px; border-radius: 99px; font-size: 10px; font-weight: 700; letter-spacing: 0.06em; border: 1px solid var(--line); background: rgba(24, 16, 40, 0.8); color: var(--cream); text-decoration: none; }
  .pill.ok { border-color: rgba(79, 224, 141, 0.5); color: var(--ok); }
  .pill.bad { border-color: rgba(255, 90, 110, 0.55); color: var(--bad); }
  .summary { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
  .summary .pill { background: rgba(12, 8, 22, 0.75); }
  .filters { display: flex; gap: 6px; overflow-x: auto; padding: 10px 0 2px; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
  .filters::-webkit-scrollbar { display: none; }
  .filter { flex: none; padding: 7px 12px; border-radius: 99px; border: 1px solid rgba(255, 255, 255, 0.14); background: rgba(18, 12, 30, 0.85); color: var(--cream); font-size: 11px; font-weight: 700; letter-spacing: 0.05em; white-space: nowrap; cursor: pointer; }
  .filter b { color: var(--gold); font-weight: 800; margin-left: 4px; }
  .filter.is-active { border-color: var(--gold); color: #fff3d0; box-shadow: 0 0 14px rgba(244, 196, 105, 0.35); background: linear-gradient(160deg, rgba(92, 56, 20, 0.9), rgba(26, 14, 28, 0.9)); }
  main { padding: 8px 12px calc(40px + env(safe-area-inset-bottom)); max-width: 1500px; margin: 0 auto; }
  .grid { display: grid; grid-template-columns: 1fr; gap: 12px; }
  @media (min-width: 640px) { .grid { grid-template-columns: repeat(2, 1fr); } main { padding: 8px 18px 48px; } }
  @media (min-width: 1024px) { .grid { grid-template-columns: repeat(3, 1fr); } }
  @media (min-width: 1400px) { .grid { grid-template-columns: repeat(4, 1fr); } }
  .card { position: relative; display: flex; flex-direction: column; border-radius: 16px; overflow: hidden; border: 1px solid rgba(255, 255, 255, 0.1); background: var(--panel); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35); cursor: pointer; content-visibility: auto; contain-intrinsic-size: 320px; }
  .card.is-fail { border-color: rgba(255, 90, 110, 0.55); }
  .thumb { position: relative; width: 100%; aspect-ratio: 16 / 10; background: #120b20; overflow: hidden; }
  .thumb img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.35s ease; }
  .card:hover .thumb img { transform: scale(1.03); }
  .badge-status { position: absolute; top: 8px; left: 8px; padding: 3px 8px; border-radius: 99px; font-size: 9px; font-weight: 800; letter-spacing: 0.08em; background: rgba(6, 4, 12, 0.8); border: 1px solid rgba(79, 224, 141, 0.6); color: var(--ok); backdrop-filter: blur(4px); }
  .badge-status.fail { border-color: rgba(255, 90, 110, 0.7); color: var(--bad); }
  .badge-vp { position: absolute; top: 8px; right: 8px; padding: 3px 7px; border-radius: 99px; font-size: 8px; font-weight: 700; letter-spacing: 0.06em; background: rgba(6, 4, 12, 0.78); color: var(--muted); border: 1px solid rgba(255, 255, 255, 0.12); }
  .card-body { padding: 10px 11px 11px; display: flex; flex-direction: column; gap: 7px; }
  .card-title { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .card-title h3 { margin: 0; font-family: var(--display); font-size: 14px; letter-spacing: 0.05em; color: #fff3da; line-height: 1.25; }
  .cat-chip { flex: none; font-size: 8px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; color: var(--gold); padding: 2px 6px; border-radius: 5px; background: rgba(244, 196, 105, 0.14); }
  .card-desc { font-size: 10px; line-height: 1.4; color: var(--muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .badges { display: flex; flex-wrap: wrap; gap: 4px; }
  .tb { display: inline-flex; align-items: center; gap: 3px; padding: 2px 6px; border-radius: 6px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(8, 6, 16, 0.65); font-size: 8px; letter-spacing: 0.02em; color: var(--muted); }
  .tb b { color: var(--cream); font-weight: 700; }
  .tb.ok b { color: var(--ok); }
  .tb.cyan b { color: var(--cyan); }
  .issues { font-size: 9px; color: var(--bad); line-height: 1.35; }
  .empty { padding: 40px 16px; text-align: center; color: var(--muted); font-size: 13px; line-height: 1.6; }
  .empty b { color: var(--gold); }
  footer { text-align: center; font-size: 9px; color: var(--muted); padding: 14px 12px calc(18px + env(safe-area-inset-bottom)); letter-spacing: 0.06em; }
  /* Lightbox */
  .lightbox { position: fixed; inset: 0; z-index: 100; display: none; flex-direction: column; background: rgba(3, 2, 7, 0.97); backdrop-filter: blur(8px); }
  .lightbox.is-open { display: flex; }
  .lb-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: calc(10px + env(safe-area-inset-top)) 12px 8px; }
  .lb-close, .lb-nav { border: 1px solid var(--line); background: rgba(20, 14, 34, 0.9); color: var(--cream); border-radius: 99px; padding: 8px 13px; font-size: 12px; font-weight: 700; cursor: pointer; }
  .lb-stage { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 4px 8px; }
  .lb-stage img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 10px; box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6); touch-action: pan-y pinch-zoom; }
  .lb-info { padding: 8px 14px calc(12px + env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 6px; max-height: 34vh; overflow-y: auto; }
  .lb-info h2 { margin: 0; font-family: var(--display); font-size: 16px; letter-spacing: 0.06em; color: var(--gold); }
  .lb-info p { margin: 0; font-size: 11px; line-height: 1.45; color: var(--muted); }
  .lb-badges { display: flex; flex-wrap: wrap; gap: 5px; }
  .lb-badges .tb { font-size: 9px; padding: 3px 7px; }
  .lb-nav-row { display: flex; justify-content: space-between; gap: 10px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
</style>
</head>
<body>
<header>
  <div class="topline">
    <div class="brand">
      <h1>MY NAME IS RAJ — VISUAL AUDIT</h1>
      <span id="subtitle">Live quality gallery · desktop 1280×720 + mobile 390×844</span>
    </div>
    <div class="top-actions">
      <a class="pill" id="play-link" href="../index.html">▶ Play</a>
      <a class="pill" id="json-link" href="audit-report.json" target="_blank" rel="noopener">JSON</a>
    </div>
  </div>
  <div class="summary" id="summary"></div>
  <div class="filters" id="filters" role="tablist" aria-label="Audit categories"></div>
</header>
<p style="text-align:center"><a href="./characters/" style="color:#efc26d">Open the 13-character combat grid and eight-view sheets</a></p>
<main>
  <details style="overflow:auto;padding:14px;background:#162133;border-radius:12px;margin-bottom:16px" open>
    <summary>Gate C · model evidence</summary>
    <p><a style="color:#8fdfff" href="R6_EVIDENCE_REPORT.md">Report</a> · <a style="color:#8fdfff" href="PROVENANCE.json">Sources</a> · <a style="color:#8fdfff" href="models.json">Metrics JSON</a></p>
    <table style="white-space:nowrap;border-spacing:14px 5px;text-align:right"><thead><tr><th>Model</th><th>Source</th><th>Vertices</th><th>Triangles</th><th>Bones</th><th>UV prims</th><th>Maps</th><th>KiB</th><th>Clips</th><th>Min Y (rest)</th></tr></thead><tbody id="metrics"></tbody></table>
  </details>
  <script type="module">
    const data = await (await fetch('models.json')).json();
    for (const m of data.models) {
      const row = document.querySelector('#metrics').insertRow();
      if (m.sourceType === 'procedural-fallback') row.style.color = '#ffcf56';
      const maps = Object.keys(m.textureMapsPresent).filter(k => m.textureMapsPresent[k] === true);
      for (const val of [m.id,m.sourceType,m.vertexCount,m.triangleCount,m.boneCount,Math.round(m.uvCoverage*100)+'%',maps.join(', '),m.fileSizeKB,m.animationClipCount,m.minFootY]) row.insertCell().textContent = val;
      row.title = m.provenanceUrl;
    }
  </script>
  <div class="grid" id="grid"></div>
  <div class="empty" id="empty" hidden></div>
</main>
<footer>Generated <span id="generated"></span> · Tap any card for fullscreen audit · Telemetry read live from window.__RAJ_DEBUG__</footer>
<div class="lightbox" id="lightbox" role="dialog" aria-modal="true" aria-label="Fullscreen audit shot">
  <div class="lb-top">
    <button class="lb-close" id="lb-close" type="button">✕ Close</button>
    <span class="badge-vp" id="lb-counter" style="position:static">1 / 1</span>
  </div>
  <div class="lb-stage"><img id="lb-img" alt="" /></div>
  <div class="lb-info">
    <h2 id="lb-title"></h2>
    <p id="lb-desc"></p>
    <div class="lb-badges" id="lb-badges"></div>
    <div class="lb-nav-row">
      <button class="lb-nav" id="lb-prev" type="button">‹ Previous</button>
      <button class="lb-nav" id="lb-next" type="button">Next ›</button>
    </div>
  </div>
</div>
<script id="audit-data" type="application/json">${embedded}</script>
<script>
(function () {
  const DATA = JSON.parse(document.getElementById('audit-data').textContent);
  const CATEGORY_LABELS = { heroes: 'Heroes', combat: 'Combat', bosses: 'Bosses', world: 'World', mobile: 'Mobile', sheets: 'Model Contact Sheets' };
  const state = { filter: 'all', list: [], index: -1 };
  const grid = document.getElementById('grid');
  const empty = document.getElementById('empty');
  const filtersEl = document.getElementById('filters');
  const summaryEl = document.getElementById('summary');
  const lightbox = document.getElementById('lightbox');
  const lbImg = document.getElementById('lb-img');
  const lbTitle = document.getElementById('lb-title');
  const lbDesc = document.getElementById('lb-desc');
  const lbBadges = document.getElementById('lb-badges');
  const lbCounter = document.getElementById('lb-counter');

  document.getElementById('generated').textContent = new Date(DATA.generatedAt).toLocaleString();
  const playLink = document.getElementById('play-link');
  if (location.hostname.endsWith('github.io')) {
    const parts = location.pathname.split('/').filter(Boolean);
    if (parts.length > 1) playLink.href = '../';
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtBytes(n) {
    if (!n) return '—';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }
  function projectLabel(p) {
    if (p === 'audit-mobile') return 'MOBILE 390×844';
    if (p === 'audit-desktop') return 'DESKTOP 1280×720';
    if (p === 'blender') return 'MODEL SHEETS';
    return String(p).toUpperCase();
  }

  // Summary badges.
  const totals = DATA.totals || { shots: 0, passed: 0, failed: 0 };
  const vram = (DATA.projects || []).map((p) => {
    const d = p.vramDelta || {};
    const ok = (d.geometries || 0) <= 0 && (d.textures || 0) <= 0;
    return '<span class="pill ' + (ok ? 'ok' : 'bad') + '">' + esc(projectLabel(p.project)) + ' VRAM Δ ' + (d.geometries || 0) + ' geo / ' + (d.textures || 0) + ' tex</span>';
  }).join('');
  summaryEl.innerHTML =
    '<span class="pill ' + (totals.failed === 0 ? 'ok' : 'bad') + '">' + totals.passed + ' PASS · ' + totals.failed + ' FAIL</span>' +
    '<span class="pill">' + totals.shots + ' shots</span>' +
    '<span class="pill">Draw-call budget &lt; ' + (DATA.drawCallBudget || 120) + '</span>' + vram;

  // Filters: All / Heroes / Combat / Bosses / World / Mobile / Model Contact Sheets
  const filterDefs = [{ id: 'all', label: 'All', count: DATA.shots.length }];
  for (const cat of ['heroes', 'combat', 'bosses', 'world', 'mobile', 'sheets']) {
    const count = DATA.shots.filter((s) => (cat === 'mobile' ? s.category === 'mobile' || s.project === 'audit-mobile' : s.category === cat)).length;
    filterDefs.push({ id: cat, label: CATEGORY_LABELS[cat], count });
  }
  filtersEl.innerHTML = filterDefs.map((f) =>
    '<button class="filter' + (f.id === 'all' ? ' is-active' : '') + '" type="button" role="tab" data-filter="' + f.id + '">' + esc(f.label) + '<b>' + f.count + '</b></button>'
  ).join('');
  filtersEl.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.filter');
    if (!btn) return;
    state.filter = btn.dataset.filter;
    for (const el of filtersEl.querySelectorAll('.filter')) el.classList.toggle('is-active', el === btn);
    render();
  });

  function badgesHtml(shot, large) {
    const out = [];
    const t = shot.telemetry || {};
    const s = shot.state || {};
    if (t.backend) out.push('<span class="tb cyan">Backend <b>' + esc(t.backend) + '</b></span>');
    if (typeof t.calls === 'number') {
      const ok = t.calls <= (DATA.drawCallBudget || 120);
      out.push('<span class="tb ' + (ok ? 'ok' : '') + '">Draw Calls <b>' + t.calls + '</b>' + (ok ? ' ✓' : ' !') + '</span>');
    }
    if (typeof t.triangles === 'number') out.push('<span class="tb">Tris <b>' + t.triangles.toLocaleString() + '</b></span>');
    if (typeof t.geometries === 'number') out.push('<span class="tb">Geo <b>' + t.geometries + '</b></span>');
    if (typeof t.textures === 'number') out.push('<span class="tb">Tex <b>' + t.textures + '</b></span>');
    if (typeof t.fps === 'number') out.push('<span class="tb">FPS <b>' + t.fps.toFixed(0) + '</b></span>');
    if (typeof t.gpuMs === 'number' && Number.isFinite(t.gpuMs)) {
      out.push('<span class="tb">GPU <b>' + t.gpuMs.toFixed(1) + ' ms</b></span>');
    } else {
      out.push('<span class="tb">GPU <b>n/a</b></span>');
    }
    const project = (DATA.projects || []).find((p) => p.project === shot.project);
    if (project && project.vramDelta && shot.category !== 'sheets') {
      const d = project.vramDelta;
      const ok = (d.geometries || 0) <= 0 && (d.textures || 0) <= 0;
      out.push('<span class="tb ' + (ok ? 'ok' : '') + '">VRAM 20-swap Δ <b>' + (d.geometries || 0) + 'g / ' + (d.textures || 0) + 't</b></span>');
    }
    if (s.heroId) out.push('<span class="tb">Hero <b>' + esc(s.heroId) + '</b></span>');
    if (s.ascended) out.push('<span class="tb ok">Mahashakti <b>ON</b></span>');
    if (s.weatherMode && s.weatherMode !== 'clear') out.push('<span class="tb">Weather <b>' + esc(s.weatherMode) + '</b></span>');
    if (typeof s.decals === 'number' && s.decals > 0) out.push('<span class="tb">Decals <b>' + s.decals + '</b></span>');
    if (shot.bytes) out.push('<span class="tb">PNG <b>' + fmtBytes(shot.bytes) + '</b></span>');
    if (large) out.push('<span class="tb' + (shot.pass ? ' ok' : '') + '">Status <b>' + (shot.pass ? 'PASS' : 'FAIL') + '</b></span>');
    return out.join('');
  }

  function matches(shot) {
    if (state.filter === 'all') return true;
    if (state.filter === 'mobile') return shot.category === 'mobile' || shot.project === 'audit-mobile';
    return shot.category === state.filter;
  }

  function imgSrc(shot) {
    if (shot.path) return esc(shot.path);
    const label = encodeURIComponent('NO CAPTURE');
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="#150d24"/><text x="50%" y="50%" fill="#ff5a6e" font-family="sans-serif" font-size="28" font-weight="700" text-anchor="middle">' + decodeURIComponent(label) + '</text></svg>',
    );
  }

  function render() {
    state.list = DATA.shots.filter(matches);
    if (state.list.length === 0) {
      grid.innerHTML = '';
      empty.hidden = false;
      empty.innerHTML = '<b>No captures yet.</b><br />Run <code>npm run test:audit</code> then <code>npm run audit:page</code> to populate the gallery.';
      return;
    }
    empty.hidden = true;
    let html = '';
    for (const shot of state.list) {
      const idx = state.list.indexOf(shot);
      const failClass = shot.pass ? '' : ' is-fail';
      html += '<article class="card' + failClass + '" data-index="' + idx + '" tabindex="0" role="button" aria-label="Open ' + esc(shot.label) + '">' +
        '<div class="thumb">' +
          '<img loading="lazy" decoding="async" src="' + imgSrc(shot) + '" alt="' + esc(shot.label) + '" />' +
          '<span class="badge-status' + (shot.pass ? '' : ' fail') + '">' + (shot.pass ? 'PASS' : 'FAIL') + '</span>' +
          '<span class="badge-vp">' + esc(shot.viewport ? (shot.viewport.width + '×' + shot.viewport.height) : projectLabel(shot.project)) + '</span>' +
        '</div>' +
        '<div class="card-body">' +
          '<div class="card-title"><h3>' + esc(shot.label) + '</h3><span class="cat-chip">' + esc(CATEGORY_LABELS[shot.category] || shot.category) + '</span></div>' +
          (shot.description ? '<div class="card-desc">' + esc(shot.description) + '</div>' : '') +
          '<div class="badges">' + badgesHtml(shot, false) + '</div>' +
          (shot.issues && shot.issues.length ? '<div class="issues">' + shot.issues.map(esc).join(' · ') + '</div>' : '') +
        '</div>' +
      '</article>';
    }
    grid.innerHTML = html;
  }

  grid.addEventListener('click', (ev) => {
    const card = ev.target.closest('.card');
    if (!card) return;
    openLightbox(Number(card.dataset.index));
  });
  grid.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const card = ev.target.closest('.card');
    if (!card) return;
    ev.preventDefault();
    openLightbox(Number(card.dataset.index));
  });

  function openLightbox(index) {
    if (index < 0 || index >= state.list.length) return;
    state.index = index;
    const shot = state.list[index];
    lbImg.src = imgSrc(shot);
    lbImg.alt = shot.label;
    lbTitle.textContent = shot.label;
    lbDesc.textContent = (shot.description || '') + (shot.issues && shot.issues.length ? ' · Issues: ' + shot.issues.join('; ') : '');
    lbBadges.innerHTML = badgesHtml(shot, true);
    lbCounter.textContent = (index + 1) + ' / ' + state.list.length;
    lightbox.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }
  function closeLightbox() {
    lightbox.classList.remove('is-open');
    state.index = -1;
    document.body.style.overflow = '';
  }
  function stepLightbox(delta) {
    if (state.index < 0) return;
    let next = state.index + delta;
    if (next < 0) next = state.list.length - 1;
    if (next >= state.list.length) next = 0;
    openLightbox(next);
  }
  document.getElementById('lb-close').addEventListener('click', closeLightbox);
  document.getElementById('lb-prev').addEventListener('click', () => stepLightbox(-1));
  document.getElementById('lb-next').addEventListener('click', () => stepLightbox(1));
  lightbox.addEventListener('click', (ev) => { if (ev.target === lightbox || ev.target.classList.contains('lb-stage')) closeLightbox(); });
  window.addEventListener('keydown', (ev) => {
    if (!lightbox.classList.contains('is-open')) return;
    if (ev.key === 'Escape') closeLightbox();
    else if (ev.key === 'ArrowRight') stepLightbox(1);
    else if (ev.key === 'ArrowLeft') stepLightbox(-1);
  });
  // Touch swipe navigation inside the lightbox.
  let touchStartX = 0;
  let touchStartY = 0;
  lightbox.addEventListener('touchstart', (ev) => {
    if (ev.touches.length !== 1) return;
    touchStartX = ev.touches[0].clientX;
    touchStartY = ev.touches[0].clientY;
  }, { passive: true });
  lightbox.addEventListener('touchend', (ev) => {
    if (ev.changedTouches.length !== 1) return;
    const dx = ev.changedTouches[0].clientX - touchStartX;
    const dy = ev.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) stepLightbox(dx < 0 ? 1 : -1);
  }, { passive: true });

  render();
})();
</script>
</body>
</html>
`;

fs.writeFileSync(path.join(outDir, 'index.html'), html);
console.log(
  `[audit] wrote ${path.relative(process.cwd(), path.join(outDir, 'index.html'))} — ${totals.shots} shots (${totals.passed} PASS / ${totals.failed} FAIL), ${projects.length} capture project(s)`,
);
