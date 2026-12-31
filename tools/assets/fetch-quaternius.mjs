#!/usr/bin/env node
/**
 * R8-3-T2 / R8.5-T3 fetcher: Quaternius Universal Animation Library (CC0-1.0) 1 & 2.
 *
 * Uses the verified itch.io free-download flow (no account):
 *   1. GET  /<slug>/purchase                     -> csrf_token (+ cookies)
 *   2. POST /<slug>/download_url (csrf_token)    -> { url: "/<slug>/download/<token>" }
 *   3. GET  /<slug>/download/<token>             -> data-upload_id of the free [Standard].zip
 *   4. POST /<slug>/file/<upload_id>?source=game_download -> { url: signed zip URL }
 *   5. GET  signed zip URL                       -> verify PK magic + size, save + SHA-256
 *
 * The zip is saved under .cache/quaternius/<pack>/ and unpacked by
 * tools/blender/lib/quaternius_retarget.py (stdlib zipfile, .glb members only).
 * Provenance is recorded in docs/references/PROVENANCE.json and
 * artifacts/quaternius-status.json; the script exits non-zero when a pack cannot
 * be downloaded so CI never silently ships procedural clips.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const CACHE = path.resolve('.cache/quaternius');
const STATUS_PATH = path.resolve('artifacts/quaternius-status.json');
const PACKS = [
  { name: 'universal-animation-library', slug: 'universal-animation-library', label: 'Universal Animation Library 1', preferred: '[Standard]' },
  { name: 'universal-animation-library-2', slug: 'universal-animation-library-2', label: 'Universal Animation Library 2', preferred: '[Standard]' },
];
const ORIGIN = 'https://quaternius.itch.io';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

function parseArgs(argv) {
  const args = { out: CACHE, skip: [] };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--out') args.out = path.resolve(argv[++i]);
    else if (argv[i] === '--skip') args.skip.push(argv[++i]);
  }
  return args;
}

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }
  absorb(res) {
    let list = [];
    if (typeof res.headers.getSetCookie === 'function') list = res.headers.getSetCookie();
    else {
      const single = res.headers.get('set-cookie');
      if (single) list = [single];
    }
    for (const raw of list) {
      const pair = raw.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }
  header() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

async function request(jar, url, opts = {}) {
  const headers = { 'User-Agent': UA, ...(opts.headers || {}) };
  if (jar && jar.cookies.size) headers.Cookie = jar.header();
  const res = await fetch(url, { ...opts, headers, redirect: 'follow' });
  if (jar) jar.absorb(res);
  return res;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchPack(pack, outDir, provenance) {
  const packDir = path.join(outDir, pack.name);
  const doneFlag = path.join(packDir, '.done');
  if (fs.existsSync(doneFlag)) {
    console.log(`[quaternius] cached: ${pack.name}`);
    return { ok: true, cached: true };
  }
  fs.mkdirSync(packDir, { recursive: true });

  for (let attempt = 1; attempt <= 3; attempt++) {
    const jar = new CookieJar();
    try {
      const purchaseUrl = `${ORIGIN}/${pack.slug}/purchase`;
      const page = await request(jar, purchaseUrl);
      if (!page.ok) throw new Error(`GET ${purchaseUrl} -> HTTP ${page.status}`);
      const html = await page.text();
      const csrf = /name="csrf_token"\s+value="([^"]+)"/.exec(html)?.[1];
      if (!csrf) throw new Error('no csrf_token on purchase page');

      const dlRes = await request(jar, `${ORIGIN}/${pack.slug}/download_url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-Requested-With': 'XMLHttpRequest',
          Accept: 'application/json',
        },
        body: `csrf_token=${encodeURIComponent(csrf)}`,
      });
      if (!dlRes.ok) throw new Error(`POST download_url -> HTTP ${dlRes.status}`);
      const dlJson = await dlRes.json();
      if (!dlJson?.url) throw new Error('download_url JSON had no url');
      const downloadPageUrl = new URL(dlJson.url, ORIGIN).toString();

      const dlPage = await request(jar, downloadPageUrl);
      if (!dlPage.ok) throw new Error(`GET download page -> HTTP ${dlPage.status}`);
      const dlHtml = await dlPage.text();
      const uploads = [...dlHtml.matchAll(/data-upload_id="(\d+)"[\s\S]*?class="name" title="([^"]+)"/g)]
        .map((m) => ({ id: m[1], name: m[2] }));
      if (!uploads.length) throw new Error('no upload ids on download page');
      const chosen = uploads.find((u) => u.name.includes(pack.preferred)) || uploads[0];

      const fileRes = await request(jar, `${ORIGIN}/${pack.slug}/file/${chosen.id}?source=game_download`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
      });
      if (!fileRes.ok) throw new Error(`POST file/${chosen.id} -> HTTP ${fileRes.status}`);
      const fileJson = await fileRes.json();
      if (!fileJson?.url) throw new Error('file JSON had no signed url');

      const zipRes = await request(null, fileJson.url);
      if (!zipRes.ok) throw new Error(`GET signed zip -> HTTP ${zipRes.status}`);
      const buf = Buffer.from(await zipRes.arrayBuffer());
      if (buf.length < 100_000) throw new Error(`zip too small (${buf.length} bytes)`);
      if (!(buf[0] === 0x50 && buf[1] === 0x4b)) {
        const probe = buf.slice(0, 80).toString('utf8').replace(/\s+/g, ' ');
        throw new Error(`response is not a zip (starts with "${probe}")`);
      }
      const fileName = path.basename(chosen.name || `${pack.name}.zip`);
      const dest = path.join(packDir, fileName);
      fs.writeFileSync(dest, buf);
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
      provenance.quaternius = (provenance.quaternius || []).filter((p) => p.pack !== pack.label);
      provenance.quaternius.push({
        pack: pack.label,
        file: fileName,
        url: `${ORIGIN}/${pack.slug}`,
        downloadUrl: fileJson.url.split('?')[0],
        page: `${ORIGIN}/${pack.slug}`,
        license: 'CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/)',
        author: 'Quaternius',
        sha256,
        bytes: buf.length,
      });
      console.log(`[quaternius] downloaded ${fileName} (${(buf.length / 1048576).toFixed(1)} MiB, sha256 ${sha256.slice(0, 16)}…)`);
      fs.writeFileSync(doneFlag, new Date().toISOString() + '\n');
      return { ok: true, file: fileName, bytes: buf.length, sha256 };
    } catch (err) {
      console.warn(`[quaternius] ${pack.name} attempt ${attempt}/3 failed: ${err.message}`);
      if (attempt < 3) await sleep(4000 * attempt);
      if (attempt === 3) return { ok: false, error: err.message };
    }
  }
  return { ok: false, error: 'unreachable' };
}

const args = parseArgs(process.argv);
fs.mkdirSync(args.out, { recursive: true });
const provPath = path.resolve('docs/references/PROVENANCE.json');
let provenance = { quaternius: [] };
try {
  provenance = JSON.parse(fs.readFileSync(provPath, 'utf8'));
  if (!Array.isArray(provenance.quaternius)) provenance.quaternius = [];
} catch {
  /* fresh provenance for this pass */
}
const status = { updated: new Date().toISOString(), packs: {} };
let okCount = 0;
for (const pack of PACKS) {
  if (args.skip.includes(pack.name)) continue;
  const result = await fetchPack(pack, args.out, provenance);
  status.packs[pack.name] = result;
  if (result.ok) okCount += 1;
}
try {
  provenance.updated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(provPath, JSON.stringify(provenance, null, 2) + '\n');
} catch (err) {
  console.warn(`[quaternius] provenance write skipped: ${err.message}`);
}
try {
  fs.mkdirSync(path.dirname(STATUS_PATH), { recursive: true });
  fs.writeFileSync(STATUS_PATH, JSON.stringify(status, null, 2) + '\n');
} catch (err) {
  console.warn(`[quaternius] status write skipped: ${err.message}`);
}
console.log(`[quaternius] ${okCount}/${PACKS.length} packs available`);
process.exit(okCount === PACKS.length ? 0 : 1);
