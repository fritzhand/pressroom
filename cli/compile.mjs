#!/usr/bin/env node
/* pressroom compile CLI — zero dependencies.

   Usage:
     node cli/compile.mjs 2026-07
       Assemble compilations/2026-07/compile-input.md from that month's
       public logs (same logic as POST /api/compile).

     node cli/compile.mjs 2026-07 --draft [--provider anthropic|openai|gemini|ollama]
                                  [--model X] [--base-url U] [--force]
       Additionally draft newsletter.md, social.md, and brief.md with the
       chosen AI provider (system prompt: prompts/compile-period.md) and
       write notes.md with provenance. Refuses to overwrite existing
       drafts without --force.

   API keys come from env vars ONLY — never from files in this repo:
     ANTHROPIC_API_KEY | OPENAI_API_KEY | GEMINI_API_KEY  (ollama needs none) */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, assembleCompileInput } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const month = args.find((a) => /^\d{4}-\d{2}$/.test(a));
const has = (f) => args.includes(f);
const val = (f, d) => (args.includes(f) ? args[args.indexOf(f) + 1] : d);

const PROVIDERS = { anthropic: 'ANTHROPIC_API_KEY', openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY', ollama: null };
const OUTPUTS = [
  { file: 'newsletter.md', label: 'newsletter' },
  { file: 'social.md', label: 'social post' },
  { file: 'brief.md', label: 'brief' },
];

function usage(msg) {
  if (msg) console.error(`Error: ${msg}\n`);
  console.error('Usage: node cli/compile.mjs <YYYY-MM> [--draft] [--provider anthropic|openai|gemini|ollama] [--model X] [--base-url U] [--force]');
  process.exit(1);
}

function prose(dateIso) {
  const [y, m, d] = dateIso.split('-');
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1];
  return `${d}-${mon}-${y}`;
}

if (!month) usage('pass the month as YYYY-MM, e.g. node cli/compile.mjs 2026-07');

const config = loadConfig(ROOT);

// 1. Assemble the compile input (always safe to regenerate — it is GENERATED).
let result;
try { result = assembleCompileInput(ROOT, config, month); }
catch (e) { usage(e.message); }
console.log(`Assembled ${result.path}`);
console.log(`Included: ${result.includedCount} log(s). Excluded (visibility: internal): ${result.excludedCount}.`);
if (result.drafts.length) console.log(`Note: ${result.drafts.length} included log(s) still have status: draft — ${result.drafts.join(', ')}`);

if (!has('--draft')) {
  console.log('Next: draft outputs per prompts/compile-period.md, or re-run with --draft to let an AI provider draft them.');
  process.exit(0);
}

// 2. Draft outputs with a provider.
const provider = val('--provider', 'anthropic');
if (!(provider in PROVIDERS)) usage(`unknown provider "${provider}" — use anthropic | openai | gemini | ollama`);
const model = val('--model', undefined);
const baseUrl = val('--base-url', undefined);

const envVar = PROVIDERS[provider];
const apiKey = envVar ? process.env[envVar] : undefined;
if (envVar && !apiKey) {
  console.error(`Error: ${envVar} is not set. Export it first, e.g.  export ${envVar}=sk-...`);
  console.error('Keys live in env vars only — never in this repo, git, or Firestore.');
  process.exit(1);
}

const dir = path.join(ROOT, 'compilations', month);
const existing = OUTPUTS.map((o) => o.file).filter((f) => fs.existsSync(path.join(dir, f)));
if (existing.length && !has('--force')) {
  console.error(`Error: ${existing.join(', ')} already exist in compilations/${month}/ — re-run with --force to overwrite.`);
  process.exit(1);
}

const promptFile = path.join(ROOT, 'prompts', 'compile-period.md');
if (!fs.existsSync(promptFile)) {
  console.error('Error: prompts/compile-period.md not found — it is the system prompt for drafting.');
  console.error('The compile input was still assembled; you can draft the outputs in any AI session using that prompt once it exists.');
  process.exit(1);
}
const systemBase = fs.readFileSync(promptFile, 'utf8');

let draft;
try { ({ draft } = await import(new URL('../app/lib/providers.js', import.meta.url))); }
catch (e) {
  console.error(`Error: could not load app/lib/providers.js (${e.message}).`);
  console.error('That module is the pluggable AI provider layer; drafting needs it.');
  process.exit(1);
}

const compileInput = fs.readFileSync(path.join(ROOT, result.path), 'utf8');
console.log(`Drafting with ${provider}${model ? ` (${model})` : ''} ...`);

for (const out of OUTPUTS) {
  const system = [
    systemBase,
    '',
    `Produce ONLY the ${out.label} (the ${out.file} output) as plain markdown.`,
    'Do not produce the other outputs, and do not wrap the result in code fences.',
  ].join('\n');
  const text = await draft({ provider, apiKey, model, baseUrl, system, user: compileInput });
  fs.writeFileSync(path.join(dir, out.file), String(text).trim() + '\n');
  console.log(`  wrote compilations/${month}/${out.file}`);
}

// 3. notes.md — deterministic provenance record (exclusions, sources, provider).
const today = new Date().toISOString().slice(0, 10);
const notes = [
  `# Notes — ${month}`,
  '',
  `- Drafted: ${prose(today)} via cli/compile.mjs (provider: ${provider}${model ? `, model: ${model}` : ', model: provider default'}).`,
  `- Included: ${result.includedCount} public log(s):`,
  ...result.included.map((p) => `  - ${p}`),
  `- Excluded (visibility: internal): ${result.excludedCount} log(s). Internal content never reaches outputs.`,
  ...(result.drafts.length
    ? [`- Warning: ${result.drafts.length} included log(s) had status: draft at compile time: ${result.drafts.join(', ')}.`]
    : []),
  '- Review before publishing: verify every figure against the logs or the knowledge base; anything unverified stays [TBD].',
  '- Corrections go into the logs or knowledge base first, then re-draft. Never hand-patch compile-input.md.',
  '- Approval: record the approver and date here before anything publishes.',
  '',
].join('\n');
fs.writeFileSync(path.join(dir, 'notes.md'), notes);
console.log(`  wrote compilations/${month}/notes.md`);
console.log('Done. Review the drafts, then record approval in notes.md.');
