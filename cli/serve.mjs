#!/usr/bin/env node
/* pressroom LOCAL-mode server — zero dependencies (node:http + fs).

   Usage:  node cli/serve.mjs [--port 8123]
   Serves: /                  → app/index.html (the Log / Compile / Collateral UI)
           /collateral/…      → campaign review boards, brand, engine
           /logs, /knowledge-base, /compilations, /docs, /newsletter, /prompts → static (read)
   API:    GET  /api/settings   → pressroom.config.json (or built-in defaults)
           GET  /api/logs       → logs with parsed frontmatter
           POST /api/logs       → save a periodic log (refuses silent overwrite)
           POST /api/compile    → assemble compilations/<YYYY-MM>/compile-input.md
           POST /api/newsletter → build compilations/<YYYY-MM>/newsletter.html
           GET  /api/campaigns  → list collateral campaigns
           POST /api/campaigns  → scaffold a campaign from collateral/starter

   The server only ever WRITES inside logs/, compilations/, and collateral/
   (new campaign folders). Everything else is read-only.                     */

import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfig, slug, listLogs, saveLog, assembleCompileInput, isValidMonth } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = loadConfig(ROOT);

const args = process.argv.slice(2);
const PORT = args.includes('--port')
  ? Number(args[args.indexOf('--port') + 1]) || config.port
  : config.port;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf',
  '.ico': 'image/x-icon',
};

const STATIC_PREFIXES = ['/app/', '/collateral/', '/logs/', '/knowledge-base/', '/compilations/', '/docs/', '/newsletter/', '/prompts/'];

// ------------------------------------------------------------- campaigns

function listCampaigns() {
  const dir = path.join(ROOT, 'collateral');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !['shared', 'brand'].includes(d.name) && fs.existsSync(path.join(dir, d.name, 'index.html')))
    .map((d) => ({ name: d.name, posters: (fs.readFileSync(path.join(dir, d.name, 'index.html'), 'utf8').match(/class="poster[" ]/g) || []).length }));
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.name.endsWith('-standalone.html') || e.name === 'png' || e.name.endsWith('.pdf')) continue; // never copy generated files
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function createCampaign(body) {
  const name = slug(body.name);
  if (!name) throw new Error('name is required');
  if (['shared', 'brand', 'starter', 'png'].includes(name)) throw new Error('reserved name');
  const dir = path.join(ROOT, 'collateral', name);
  if (fs.existsSync(dir)) throw new Error(`collateral/${name} already exists`);
  const starter = path.join(ROOT, 'collateral', 'starter');
  if (!fs.existsSync(path.join(starter, 'index.html'))) {
    throw new Error('collateral/starter/index.html not found — the collateral engine is not installed yet');
  }
  copyDir(starter, dir);
  const indexFile = path.join(dir, 'index.html');
  const display = String(body.name).trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = fs.readFileSync(indexFile, 'utf8')
    .replaceAll('Starter set (all four formats)', display)
    .replace(/<title>[^<]*<\/title>/, `<title>${config.org.name} — ${display}</title>`);
  fs.writeFileSync(indexFile, html);
  return { created: `collateral/${name}/index.html` };
}

// ------------------------------------------------------------- newsletter

/* POST /api/newsletter {month} → {path, bytes}.
   The render/build logic lives in newsletter/build.mjs and is IMPORTED,
   never duplicated here. The route always regenerates (force: true):
   newsletter.html is GENERATED output, same contract as compile-input.md —
   the CLI keeps its --force guard for people typing commands by hand. */
async function buildNewsletterApi(body) {
  const month = String(body.month || '').trim();
  if (!isValidMonth(month)) throw new Error('month must look like 2026-07 (month 01-12)');
  const buildFile = path.join(ROOT, 'newsletter', 'build.mjs');
  if (!fs.existsSync(buildFile)) {
    throw new Error('newsletter/build.mjs not found — this checkout has no newsletter renderer; pull the latest and retry');
  }
  const mod = await import(pathToFileURL(buildFile).href);
  // Two accepted export shapes: buildNewsletterFile(root, month, {force})
  // (what newsletter/build.mjs ships) and buildNewsletter(month, {force}).
  let r;
  if (typeof mod.buildNewsletterFile === 'function') r = await mod.buildNewsletterFile(ROOT, month, { force: true });
  else if (typeof mod.buildNewsletter === 'function') r = await mod.buildNewsletter(month, { force: true });
  else throw new Error('newsletter/build.mjs exports neither buildNewsletterFile(root, month, {force}) nor buildNewsletter(month, {force}) — update it to the contract in docs/data-model.md');
  const rel = (r && r.path) || `compilations/${month}/newsletter.html`;
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) throw new Error(`newsletter build reported success but ${rel} is missing`);
  return { path: rel, bytes: Number(r && r.bytes) || fs.statSync(abs).size };
}

// ---------------------------------------------------------------- server

function handle(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const send = (code, data, type = 'application/json; charset=utf-8') => {
    if (res.headersSent) return;
    res.writeHead(code, { 'content-type': type });
    res.end(type.startsWith('application/json') ? JSON.stringify(data, null, 2) : data);
  };

  const api = (fn) => {
    let raw = '';
    let refused = false;
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 1e6 && !refused) {
        refused = true;
        send(413, { error: 'body too large (1 MB max)' });
        req.destroy();
      }
    });
    req.on('end', async () => {
      if (refused) return;
      // Await so handlers may be async (the newsletter build imports its
      // module lazily); sync handlers pass through unchanged.
      try { send(200, await fn(raw ? JSON.parse(raw) : {})); }
      catch (e) { send(400, { error: e.message }); }
    });
  };

  if (url.pathname === '/api/settings' && req.method === 'GET') return send(200, config);
  if (url.pathname === '/api/logs' && req.method === 'GET') return send(200, listLogs(ROOT));
  if (url.pathname === '/api/logs' && req.method === 'POST') return api((b) => saveLog(ROOT, config, b));
  if (url.pathname === '/api/compile' && req.method === 'POST') return api((b) => assembleCompileInput(ROOT, config, b.month));
  if (url.pathname === '/api/newsletter' && req.method === 'POST') return api(buildNewsletterApi);
  if (url.pathname === '/api/campaigns' && req.method === 'GET') return send(200, listCampaigns());
  if (url.pathname === '/api/campaigns' && req.method === 'POST') return api(createCampaign);

  // Static
  let p;
  try { p = decodeURIComponent(url.pathname); }
  catch { return send(400, { error: 'bad path encoding' }); }
  if (p === '/' || p === '/index.html') p = '/app/index.html';
  if (!STATIC_PREFIXES.some((pre) => p.startsWith(pre))) return send(404, { error: 'not found' });
  const file = path.join(ROOT, p);
  if (!path.resolve(file).startsWith(ROOT + path.sep)) return send(403, { error: 'forbidden' });
  const withIndex = fs.existsSync(file) && fs.statSync(file).isDirectory() ? path.join(file, 'index.html') : file;
  if (!fs.existsSync(withIndex) || !fs.statSync(withIndex).isFile()) return send(404, { error: 'not found' });
  send(200, fs.readFileSync(withIndex), MIME[path.extname(withIndex).toLowerCase()] || 'application/octet-stream');
}

const server = http.createServer((req, res) => {
  // No single request may ever take the server down.
  try { handle(req, res); }
  catch (e) {
    console.error(`request error (${req.method} ${req.url}): ${e.message}`);
    if (!res.headersSent) {
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'internal server error' }));
    } else {
      res.destroy();
    }
  }
});

server.listen(PORT, () => {
  console.log(`pressroom (${config.org.name}) → http://localhost:${PORT}`);
  console.log(`Cadence: ${config.cadence}. Tabs: Log · Compile · Collateral.`);
});
