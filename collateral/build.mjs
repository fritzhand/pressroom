#!/usr/bin/env node
/* Pressroom — build a share-ready standalone HTML for one or all collateral
   campaigns. Inlines linked CSS (fonts/images inside url() rewritten to data
   URIs), scripts, and <img> sources so the output has zero external
   references. Zero dependencies (node stdlib only).

   Usage:  node collateral/build.mjs [campaign ...]
           (no names = every collateral/<name>/ with an index.html)
   Output: collateral/<name>/<name>-standalone.html                          */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
};

const cleanRef = (ref) => ref.replace(/[?#].*$/, '');

function toDataUri(file) {
  const clean = cleanRef(file);
  const mime = MIME[path.extname(clean).toLowerCase()];
  if (!mime) throw new Error(`No MIME mapping for ${clean}`);
  return `data:${mime};base64,${fs.readFileSync(clean).toString('base64')}`;
}

function inlineCssUrls(css, baseDir) {
  return css.replace(/url\((['"]?)([^)'"]+)\1\)/g, (m, _q, ref) => {
    if (ref.startsWith('data:') || ref.startsWith('#') || /^https?:/.test(ref)) return m;
    return `url('${toDataUri(path.resolve(baseDir, cleanRef(ref)))}')`;
  });
}

function buildCampaign(name) {
  const dir = path.join(rootDir, name);
  const src = path.join(dir, 'index.html');
  let html = fs.readFileSync(src, 'utf8');

  // <link rel="stylesheet"> → <style> with url() assets inlined
  html = html.replace(
    /<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g,
    (_m, href) => {
      const cssFile = path.resolve(dir, href);
      const css = inlineCssUrls(fs.readFileSync(cssFile, 'utf8'), path.dirname(cssFile));
      return `<style>\n${css}\n</style>`;
    }
  );

  // <script src> → inline script
  html = html.replace(
    /<script\s+src="([^"]+)"><\/script>/g,
    (_m, srcRef) => `<script>\n${fs.readFileSync(path.resolve(dir, srcRef), 'utf8')}\n</script>`
  );

  // Mask inlined <script> bodies so the img/href passes below can't rewrite
  // HTML-looking strings inside JS.
  const scripts = [];
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, (m) => {
    scripts.push(m);
    return ` SCRIPT${scripts.length - 1} `;
  });

  // <img src> and favicon href → data URIs
  html = html.replace(/(<img\b[^>]*\bsrc=")([^"]+)(")/g, (m, pre, ref, post) =>
    ref.startsWith('data:') ? m : pre + toDataUri(path.resolve(dir, ref)) + post
  );
  html = html.replace(/(<link\s+rel="icon"[^>]*\bhref=")([^"]+)(")/g, (m, pre, ref, post) =>
    ref.startsWith('data:') ? m : pre + toDataUri(path.resolve(dir, ref)) + post
  );

  html = html.replace(/ SCRIPT(\d+) /g, (_m, i) => scripts[+i]);

  html = html.replace(
    '<!doctype html>',
    `<!doctype html>\n<!-- GENERATED FILE — do not edit by hand.\n     Source: collateral/${name}/index.html\n     Rebuild: node collateral/build.mjs ${name} -->`
  );

  // Fail loudly: a "standalone" file must never quietly depend on the network
  // or on files outside itself.
  const leftovers = [
    ...html.matchAll(/(?:src|href)="\.\.?\//g),
    ...html.matchAll(/url\((['"]?)(?!\1(?:data:|#))[^)]*\)/g),
  ].filter((m) => !m[0].includes('data:'));
  if (leftovers.length) throw new Error(`${name}: unresolved relative references remain: ${leftovers[0][0]}`);

  const out = path.join(dir, `${name}-standalone.html`);
  fs.writeFileSync(out, html);
  console.log(`${path.relative(process.cwd(), out)}  (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
}

const requested = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const names = requested.length
  ? requested
  : fs
      .readdirSync(rootDir, { withFileTypes: true })
      .filter(
        (d) =>
          d.isDirectory() &&
          d.name !== 'shared' &&
          d.name !== 'brand' &&
          fs.existsSync(path.join(rootDir, d.name, 'index.html'))
      )
      .map((d) => d.name);

if (!names.length) {
  console.error('No campaigns found.');
  process.exit(1);
}
names.forEach(buildCampaign);
