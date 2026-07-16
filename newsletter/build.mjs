#!/usr/bin/env node
/* pressroom newsletter build CLI — zero dependencies.

   Usage:
     node newsletter/build.mjs <YYYY-MM> [--force]
       Render compilations/<YYYY-MM>/newsletter.md + collateral/brand/tokens.css
       + pressroom.config.json (built-in defaults when missing) into an
       email-safe compilations/<YYYY-MM>/newsletter.html. Refuses to overwrite
       an existing newsletter.html without --force.

     node newsletter/build.mjs --sample [--out <path>]
       Render newsletter/sample.md (the fictional Orbital Collective demo
       issue) to stdout, or to <path> with --out. Deterministic: the sample
       always uses the Orbital Collective org, never the local config.

   newsletter.html is GENERATED — never hand-patch it. Corrections go into
   the logs or knowledge base, then newsletter.md is re-drafted, then this
   build is re-run with --force.

   Importable (the CLI only runs when executed directly):
     import { buildNewsletterFile, renderSampleNewsletter } from './newsletter/build.mjs'
   cli/serve.mjs reuses buildNewsletterFile for POST /api/newsletter;
   docs/build-site.mjs reuses renderSampleNewsletter for the Pages demo.    */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { render } from './render.mjs';
import { loadConfig, isValidMonth } from '../cli/lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/* The fictional demo org — mirrors pressroom.config.example.json on purpose
   (hard-coded so the sample render is deterministic even after a real org
   edits its local config).                                                  */
const SAMPLE_ORG = {
  name: 'Orbital Collective',
  tagline: 'A community lab for people who build things together',
  website: 'https://orbital-collective.example.org',
};
const SAMPLE_MONTH = '2026-06';
const SAMPLE_ISSUE_LABEL = 'Sample issue';

function readTokensCss(root) {
  const file = path.join(root, 'collateral', 'brand', 'tokens.css');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
}

function generatedHeader(html, source, rebuild) {
  return html.replace(
    '<!doctype html>',
    `<!doctype html>\n<!-- GENERATED FILE — do not edit by hand.\n     Source: ${source}\n     Rebuild: ${rebuild} -->`
  );
}

/* Build compilations/<month>/newsletter.html. Returns { path, bytes } on
   success, or { exists: true, path } when the file exists and force is not
   set (mirrors the saveLog refusal shape). Callers that treat the file as
   GENERATED (the local API does) pass force: true.                         */
export async function buildNewsletterFile(root, month, { force = false } = {}) {
  const m = String(month || '').trim();
  if (!isValidMonth(m)) throw new Error('month must look like 2026-07 (month 01-12)');
  const mdFile = path.join(root, 'compilations', m, 'newsletter.md');
  if (!fs.existsSync(mdFile)) {
    throw new Error(`compilations/${m}/newsletter.md not found — draft it first (prompts/compile-period.md, or node cli/compile.mjs ${m} --draft)`);
  }
  const outFile = path.join(root, 'compilations', m, 'newsletter.html');
  const relOut = path.relative(root, outFile);
  if (fs.existsSync(outFile) && !force) return { exists: true, path: relOut };
  const config = loadConfig(root, { quiet: true });
  const html = await render({
    markdown: fs.readFileSync(mdFile, 'utf8'),
    tokensCss: readTokensCss(root),
    org: config.org,
    month: m,
  });
  const withHeader = generatedHeader(html, `compilations/${m}/newsletter.md`, `node newsletter/build.mjs ${m} --force`);
  fs.writeFileSync(outFile, withHeader);
  return { path: relOut, bytes: Buffer.byteLength(withHeader) };
}

/* Render the fictional Orbital Collective sample issue to an html string. */
export async function renderSampleNewsletter(root = ROOT) {
  const mdFile = path.join(root, 'newsletter', 'sample.md');
  if (!fs.existsSync(mdFile)) throw new Error('newsletter/sample.md not found');
  const html = await render({
    markdown: fs.readFileSync(mdFile, 'utf8'),
    tokensCss: readTokensCss(root),
    org: SAMPLE_ORG,
    month: SAMPLE_MONTH,
    issueLabel: SAMPLE_ISSUE_LABEL,
  });
  return generatedHeader(html, 'newsletter/sample.md', 'node newsletter/build.mjs --sample');
}

// ------------------------------------------------------------------- CLI

function usage(msg) {
  if (msg) console.error(`Error: ${msg}\n`);
  console.error('Usage: node newsletter/build.mjs <YYYY-MM> [--force]');
  console.error('       node newsletter/build.mjs --sample [--out <path>]');
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  const has = (f) => args.includes(f);
  const val = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);

  if (has('--sample')) {
    let html;
    try { html = await renderSampleNewsletter(ROOT); }
    catch (e) { usage(e.message); }
    const out = val('--out');
    if (out) {
      fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
      fs.writeFileSync(out, html);
      console.log(`wrote ${out} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB)`);
    } else {
      process.stdout.write(html);
    }
    return;
  }

  const month = args.find((a) => /^\d{4}-\d{2}$/.test(a));
  if (!month) usage('pass the month as YYYY-MM (e.g. node newsletter/build.mjs 2026-07), or --sample');
  let result;
  try { result = await buildNewsletterFile(ROOT, month, { force: has('--force') }); }
  catch (e) { usage(e.message); }
  if (result.exists) {
    console.error(`Error: ${result.path} already exists — re-run with --force to overwrite (it is GENERATED; overwriting is safe).`);
    process.exit(1);
  }
  console.log(`wrote ${result.path} (${(result.bytes / 1024).toFixed(0)} KB)`);
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) await main();
