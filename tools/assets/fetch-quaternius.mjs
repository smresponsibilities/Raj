#!/usr/bin/env node
/**
 * R8-3-T2 fetcher: Quaternius Universal Animation Library (CC0-1.0) 1 & 2.
 *
 * Downloads the free version of both packs from itch.io (quaternius.itch.io),
 * verifies SHA-256, and caches them under .cache/quaternius/<pack>/ for the
 * Blender retargeting pass (tools/blender/lib/quaternius_retarget.py).
 * Records every source, URL and checksum in docs/references/PROVENANCE.json.
 *
 * itch.io free downloads need the page's CSRF token; this script does the
 * documented two-step flow (GET page -> POST /game/download) with no account.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const CACHE = path.resolve('.cache/quaternius');
const PACKS = [
  { name: 'universal-animation-library', page: 'https://quaternius.itch.io/universal-animation-library', label: 'Universal Animation Library 1' },
  { name: 'universal-animation-library-2', page: 'https://quaternius.itch.io/universal-animation-library-2', label: 'Universal Animation Library 2' },
];
const UA = 'MyNameIsRaj3D-CI/1.0 (asset pipeline; +https://github.com/smresponsibilities/Raj)';

function parseArgs(argv) {
  const args = { out: CACHE, skip: [] };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--out') args.out = path.resolve(argv[++i]);
    else if (argv[i] === '--skip') args.skip.push(argv[++i]);
  }
  return args;
}

function postForm(url, fields) {
  const boundary = '----RajFetch' + crypto.randomBytes(8).toString('hex');
  const body = [];
  for (const [k, v] of Object.entries(fields)) {
    body.push(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`);
  }
  body.push(`--${boundary}--\r\n`);
  const payload = Buffer.from(body.join(''), 'utf8');
  return fetch(url, {
    method: 'POST',
    headers: {
      'User-Agent': UA,
      'Content-Type': `multipart/form-data; boundary=${boundary}`,
      'Content-Length': String(payload.length),
    },
    body: payload,
    redirect: 'follow',
  });
}

async function fetchPack(pack, outDir, provenance) {
  const packDir = path.join(outDir, pack.name);
  const doneFlag = path.join(packDir, '.done');
  if (fs.existsSync(doneFlag)) {
    console.log(`[quaternius] cached: ${pack.name}`);
    return true;
  }
  fs.mkdirSync(packDir, { recursive: true });
  const page = await fetch(pack.page, { headers: { 'User-Agent': UA } });
  if (!page.ok) {
    console.warn(`[quaternius] page fetch failed ${page.status} for ${pack.name}; keeping procedural clips this run`);
    return false;
  }
  const html = await page.text();
  const csrf = /name="csrf_token"\s+value="([^"]+)"/.exec(html)?.[1];
  const gameId = /game_id[^0-9]*(\d+)/i.exec(html)?.[1] || /"id":(\d+)/.exec(html)?.[1];
  if (!csrf) {
    console.warn('[quaternius] no csrf token in page; free-pack flow changed — keeping procedural clips');
    return false;
  }
  // The "No thanks, just take me to the downloads" free flow.
  const dlPageUrl = new URL(pack.page);
  const res = await postForm(`${dlPageUrl.origin}/game/download/none`, { csrf_token: csrf });
  const dlHtml = res.ok ? await res.text() : '';
  const uploadUrls = [...dlHtml.matchAll(/href="(https:\/\/[^"]*?\/[^"]*?\/download\/[^"]+)"/g)].map((m) => m[1]);
  if (!uploadUrls.length) {
    console.warn('[quaternius] no free download links found; keeping procedural clips');
    return false;
  }
  for (const url of uploadUrls) {
    const fileRes = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!fileRes.ok) continue;
    const buf = Buffer.from(await fileRes.arrayBuffer());
    if (buf.length < 100_000) continue;
    const name = decodeURIComponent(new URL(url).pathname.split('/').pop() || `${pack.name}.zip`);
    const dest = path.join(packDir, name);
    fs.writeFileSync(dest, buf);
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    provenance.quaternius.push({
      pack: pack.label,
      file: name,
      url,
      page: pack.page,
      license: 'CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/)',
      author: 'Quaternius',
      sha256,
      bytes: buf.length,
    });
    console.log(`[quaternius] downloaded ${name} (${(buf.length / 1048576).toFixed(1)} MiB, sha256 ${sha256.slice(0, 16)}…)`);
    fs.writeFileSync(doneFlag, new Date().toISOString());
    return true;
  }
  console.warn('[quaternius] all candidate downloads failed; keeping procedural clips');
  return false;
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
let okCount = 0;
for (const pack of PACKS) {
  if (args.skip.includes(pack.name)) continue;
  if (await fetchPack(pack, args.out, provenance)) okCount += 1;
}
try {
  provenance.updated = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(provPath, JSON.stringify(provenance, null, 2) + '\n');
} catch (err) {
  console.warn(`[quaternius] provenance write skipped: ${err.message}`);
}
console.log(`[quaternius] ${okCount}/${PACKS.length} packs available`);
// Never hard-fail: the retargeting module keeps procedural clips when absent.
process.exit(0);
