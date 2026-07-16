#!/usr/bin/env node
/* Pressroom — export every poster in a campaign to PNG at its exact natural
   size (1080×1080, 1080×1350, 1080×1920, or 1920×1080 — mixed formats fine),
   or to PDF (posters grouped by format, one PDF per format). Opens
   index.html with ?flat (posters render at natural size, zero chrome).

   Usage:  node collateral/export.mjs <campaign> [--scale 2] [--pdf]
   Output: collateral/<campaign>/png/<nn>-<slug>.png
           (--scale 2 → double resolution for retina/print)
           --pdf → collateral/<campaign>/<campaign>[-WxH].pdf

   Needs Playwright (the repo's only optional dependency):
   npm install playwright && npx playwright install chromium              */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Playwright is the repo's only (optional) dependency — import it dynamically
// so a missing install produces a hint instead of a raw module-not-found stack.
let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error('playwright is required for PNG/PDF export: npm install playwright && npx playwright install chromium');
  process.exit(1);
}

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--'));
const scale = args.includes('--scale') ? Number(args[args.indexOf('--scale') + 1]) || 1 : 1;
const asPdf = args.includes('--pdf');

if (!name || !fs.existsSync(path.join(rootDir, name, 'index.html'))) {
  console.error('Usage: node collateral/export.mjs <campaign> [--scale 2] [--pdf]');
  process.exit(1);
}

const outDir = path.join(rootDir, name, 'png');
if (!asPdf) fs.mkdirSync(outDir, { recursive: true });

const slug = (s, i) =>
  `${String(i + 1).padStart(2, '0')}-${(s || 'poster')
    .replace(/^\s*\d+\s*[-·–—]\s*/, '') // data-title already carries "NN - "
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 2000, height: 2000 },
  deviceScaleFactor: scale,
});
await page.goto(pathToFileURL(path.join(rootDir, name, 'index.html')).href + '?flat');
// Load-bearing: without this, screenshots capture fallback fonts.
await page.waitForFunction(() => document.fonts.status === 'loaded');

const posters = page.locator('.poster');
const count = await posters.count();

if (asPdf) {
  // Chromium's vector print mangles scrims/gradients, and @page carries only
  // one size per document — so rasterize each poster, group by format, and
  // print one image-per-page PDF per format group.
  const groups = new Map(); // "WxH" -> [{b64}]
  for (let i = 0; i < count; i++) {
    const el = posters.nth(i);
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    const key = `${Math.round(box.width)}x${Math.round(box.height)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push((await el.screenshot()).toString('base64'));
  }
  for (const [key, imgs] of groups) {
    const [w, h] = key.split('x');
    const suffix = groups.size > 1 ? `-${key}` : '';
    const file = path.join(rootDir, name, `${name}${suffix}.pdf`);
    const doc =
      `<!doctype html><style>@page{size:${w}px ${h}px;margin:0}body{margin:0}` +
      `img{display:block;width:${w}px;height:${h}px;page-break-after:always}` +
      'img:last-child{page-break-after:auto}</style>' +
      imgs.map((b) => `<img src="data:image/png;base64,${b}">`).join('');
    await page.setContent(doc);
    await page.pdf({ path: file, printBackground: true, preferCSSPageSize: true });
    console.log(`${path.relative(process.cwd(), file)}  (${(fs.statSync(file).size / 1024).toFixed(0)} KB, ${imgs.length} pages @ ${key})`);
  }
  await browser.close();
  process.exit(0);
}

for (let i = 0; i < count; i++) {
  const el = posters.nth(i);
  const title = await el.getAttribute('data-title');
  const box = await el.boundingBox();
  const file = path.join(outDir, `${slug(title, i)}.png`);
  await el.scrollIntoViewIfNeeded();
  await el.screenshot({ path: file });
  console.log(`${path.relative(process.cwd(), file)}  (${Math.round(box.width) * scale}×${Math.round(box.height) * scale})`);
}
await browser.close();
