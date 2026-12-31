#!/usr/bin/env node
/**
 * Builds a lightweight README + compressed WebP thumbnail tree for the orphan
 * `audit-preview` branch from the Playwright visual-audit output. Every render
 * stays below the configured byte budget where the encoder allows it, so the
 * branch can be browsed directly from the GitHub mobile app without bloating
 * `main`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

function parseArgs(argv) {
  const args = { audit: 'audit-dist', out: '.audit-preview', maxBytes: 80 * 1024, quality: 70, width: 640 };
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    const value = argv[i + 1];
    if (key === '--audit' && value) {
      args.audit = value;
      i++;
    } else if (key === '--out' && value) {
      args.out = value;
      i++;
    } else if (key === '--max-bytes' && value) {
      args.maxBytes = Math.max(1024, Number(value) || args.maxBytes);
      i++;
    } else if (key === '--quality' && value) {
      args.quality = Math.max(20, Math.min(95, Number(value) || args.quality));
      i++;
    } else if (key === '--width' && value) {
      args.width = Math.max(200, Number(value) || args.width);
      i++;
    }
  }
  return args;
}

const args = parseArgs(process.argv);
const auditDir = path.resolve(process.cwd(), args.audit);
const outDir = path.resolve(process.cwd(), args.out);
const thumbsDir = path.join(outDir, 'thumbs');
fs.mkdirSync(thumbsDir, { recursive: true });

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function sanitize(value) {
  return String(value ?? '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').slice(0, 100);
}

function hasCommand(name) {
  const res = spawnSync(name, ['-version'], { stdio: 'ignore' });
  return res.status === 0;
}

const hasCwebp = hasCommand('cwebp');
const hasConvert = !hasCwebp && hasCommand('convert');

function encodeWebp(src, dst) {
  const attempts = [
    { q: args.quality, w: args.width },
    { q: 58, w: Math.round(args.width * 0.8) },
    { q: 45, w: Math.round(args.width * 0.65) },
    { q: 34, w: Math.round(args.width * 0.5) },
  ];
  for (const attempt of attempts) {
    if (hasCwebp) {
      spawnSync('cwebp', ['-quiet', '-q', String(attempt.q), '-resize', String(attempt.w), '0', src, '-o', dst], {
        stdio: 'ignore',
      });
    } else if (hasConvert) {
      spawnSync('convert', [src, '-resize', `${attempt.w}x>`, '-quality', String(attempt.q), `webp:${dst}`], {
        stdio: 'ignore',
      });
    } else {
      return { encoded: false, bytes: 0 };
    }
    if (fs.existsSync(dst)) {
      const bytes = fs.statSync(dst).size;
      if (bytes <= args.maxBytes) return { encoded: true, bytes };
    }
  }
  if (fs.existsSync(dst)) return { encoded: true, bytes: fs.statSync(dst).size };
  return { encoded: false, bytes: 0 };
}

const reportsDir = path.join(auditDir, 'reports');
const projects = [];
const shots = [];

if (fs.existsSync(reportsDir)) {
  for (const file of fs.readdirSync(reportsDir).filter((f) => f.endsWith('.json')).sort()) {
    const report = readJson(path.join(reportsDir, file));
    if (!report) continue;
    const project = report.project || file.replace(/\.json$/, '');
    projects.push({
      project,
      viewport: report.viewport || null,
      backend: report.backend || 'unknown',
      vramDelta: report.vramDelta || null,
      total: Array.isArray(report.shots) ? report.shots.length : 0,
      passed: Array.isArray(report.shots) ? report.shots.filter((s) => s.pass).length : 0,
    });
    for (const shot of Array.isArray(report.shots) ? report.shots : []) {
      shots.push({
        project,
        id: shot.id,
        category: shot.category || 'world',
        label: shot.label || shot.id,
        description: shot.description || '',
        path: String(shot.path ?? '').replace(/\\/g, '/').replace(/^\.?\//, ''),
        pass: Boolean(shot.pass),
        bytes: shot.bytes || 0,
        telemetry: shot.telemetry || {},
      });
    }
  }
}

let encodedCount = 0;
let totalWebpBytes = 0;
let overBudget = 0;
const rows = [];

for (const shot of shots) {
  const src = shot.path ? path.join(auditDir, shot.path) : '';
  const thumbName = `${sanitize(shot.project)}-${sanitize(shot.id)}.webp`;
  let thumbRel = '';
  let webpBytes = 0;
  if (src && fs.existsSync(src)) {
    const dst = path.join(thumbsDir, thumbName);
    const result = encodeWebp(src, dst);
    if (result.encoded) {
      encodedCount += 1;
      webpBytes = result.bytes;
      totalWebpBytes += webpBytes;
      if (webpBytes > args.maxBytes) overBudget += 1;
      thumbRel = `thumbs/${thumbName}`;
    }
  }
  const t = shot.telemetry || {};
  rows.push({
    project: shot.project,
    id: shot.id,
    category: shot.category,
    label: shot.label,
    pass: shot.pass,
    backend: t.backend ?? 'unknown',
    calls: typeof t.calls === 'number' ? t.calls : 'n/a',
    triangles: typeof t.triangles === 'number' ? t.triangles : 'n/a',
    gpuMs: typeof t.gpuMs === 'number' ? t.gpuMs.toFixed(2) : 'n/a',
    pngKb: Math.round(shot.bytes / 1024),
    webpKb: Math.round(webpBytes / 1024),
    thumbRel,
    description: shot.description,
  });
}

const sha = (process.env.GITHUB_SHA || '').slice(0, 7);
const generatedAt = new Date().toISOString();
const lines = [];
lines.push('# MY NAME IS RAJ — Live Audit Preview');
lines.push('');
lines.push('> Auto-generated by `deploy-pages.yml` from the Playwright visual audit. Compressed WebP thumbnails and telemetry live on this orphan `audit-preview` branch so every render is viewable in the GitHub mobile app while `main` stays free of raw PNGs.');
lines.push('');
lines.push('- **Play the game:** https://shivammahajan.com/Raj/');
lines.push('- **Live `/audit/` gallery:** https://shivammahajan.com/Raj/audit/');
lines.push(`- **Build:** ${sha || 'local'} · ${generatedAt}`);
lines.push(`- **Thumbnails:** ${encodedCount}/${shots.length} encoded${hasCwebp ? ' with cwebp' : hasConvert ? ' with ImageMagick' : ' (no WebP encoder on PATH)'}; total ${Math.round(totalWebpBytes / 1024)} KB; budget ${Math.round(args.maxBytes / 1024)} KB each${overBudget > 0 ? `; ${overBudget} over budget` : ''}.`);
lines.push('');

if (projects.length > 0) {
  lines.push('## Projects');
  lines.push('');
  lines.push('| Project | Viewport | Backend | Passed | VRAM 20-swap Δ (geo/tex) |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const p of projects) {
    const vp = p.viewport ? `${p.viewport.width}×${p.viewport.height}` : 'n/a';
    const vram = p.vramDelta ? `${p.vramDelta.geometries} / ${p.vramDelta.textures}` : 'n/a';
    lines.push(`| ${p.project} | ${vp} | ${p.backend} | ${p.passed}/${p.total} | ${vram} |`);
  }
  lines.push('');
}

lines.push('## Telemetry');
lines.push('');
if (rows.length === 0) {
  lines.push('_No audit capture reports were produced in this run._');
} else {
  lines.push('| Project | Shot | Pass | Backend | Draw Calls | Tris | GPU ms | PNG KB | WebP KB |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const r of rows) {
    lines.push(
      `| ${r.project} | ${r.id} | ${r.pass ? 'PASS' : 'FAIL'} | ${r.backend} | ${r.calls} | ${r.triangles} | ${r.gpuMs} | ${r.pngKb} | ${r.webpKb} |`,
    );
  }
  lines.push('');
  lines.push('## Renders');
  for (const r of rows) {
    lines.push('');
    lines.push(`### ${r.project} · ${r.label}`);
    lines.push('');
    if (r.thumbRel) {
      lines.push(`![${r.label}](${r.thumbRel})`);
      lines.push('');
    }
    if (r.description) lines.push(r.description);
    lines.push('');
    lines.push(
      `\`${r.pass ? 'PASS' : 'FAIL'}\` · ${r.backend} · Draw Calls ${r.calls} · Tris ${r.triangles} · GPU ${r.gpuMs} ms · WebP ${r.webpKb} KB`,
    );
  }
}
lines.push('');
for (const file of ['models.json','R6_EVIDENCE_REPORT.md','PROVENANCE.json','EVIDENCE_MATRIX.md','polyhaven.json','CREDITS.md']) {
  if (!fs.existsSync(path.join(auditDir, file))) continue;
  fs.copyFileSync(path.join(auditDir, file), path.join(outDir, file));
  lines.push(`- [${file}](${file})`);
}
fs.writeFileSync(path.join(outDir, 'README.md'), lines.join('\n'));
console.log(
  `[audit-preview] wrote ${path.join(args.out, 'README.md')} — ${rows.length} shots, ${encodedCount} WebP thumbs (${Math.round(totalWebpBytes / 1024)} KB total, ${overBudget} over ${Math.round(args.maxBytes / 1024)} KB)`,
);
