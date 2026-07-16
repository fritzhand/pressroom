#!/usr/bin/env node
/* pressroom sync CLI — bridges TEAM mode (Firebase) and git. Zero dependencies:
   Firestore REST API over fetch, service-account auth via node:crypto RS256.

   Usage:
     node cli/sync.mjs pull --project <id> [--creds service-account.json | --token <oauth>]
       Fetch every log document from Firestore and write it as LOG FILE
       FORMAT markdown under logs/<year>/. Idempotent: unchanged files are
       skipped, so repeated pulls produce no git noise.

     node cli/sync.mjs push --project <id> <month> [--creds ... | --token ...] [--force]
       Push compilations/<month>/ outputs (newsletter.md, social.md,
       brief.md, plus compile-input.md as `input`) up to the
       compilations/{month} Firestore document. Refuses to overwrite an
       approved compilation without --force.

   Auth (one of):
     --creds path/to/service-account.json   (a Firebase service account key)
     --token <oauth>                        e.g. from:
       gcloud auth print-access-token --project <id>
     Never run `gcloud config set project` — always pass --project explicitly. */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadConfig, slug, isValidPeriod, isValidMonth, buildLogMarkdown } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const cmd = args[0];
const has = (f) => args.includes(f);
const val = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);

function usage(msg) {
  if (msg) console.error(`Error: ${msg}\n`);
  console.error('Usage:');
  console.error('  node cli/sync.mjs pull --project <id> [--creds sa.json | --token <oauth>]');
  console.error('  node cli/sync.mjs push --project <id> <month> [--creds sa.json | --token <oauth>] [--force]');
  console.error('');
  console.error('Get a token without a service account (always pass --project explicitly):');
  console.error('  gcloud auth print-access-token --project <id>');
  process.exit(1);
}

// ------------------------------------------------------------------ auth

/* Service-account OAuth: build a RS256 JWT with node:crypto, exchange it
   at Google's token endpoint for a one-hour access token.               */
async function serviceAccountToken(credsPath) {
  let sa;
  try { sa = JSON.parse(fs.readFileSync(credsPath, 'utf8')); }
  catch (e) { throw new Error(`could not read service account file ${credsPath}: ${e.message}`); }
  if (!sa.client_email || !sa.private_key) throw new Error(`${credsPath} is not a service account key (missing client_email/private_key)`);
  const b64url = (s) => Buffer.from(s).toString('base64url');
  const iat = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat,
    exp: iat + 3600,
  }));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(sa.private_key).toString('base64url');
  const jwt = `${header}.${claims}.${signature}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
  });
  if (!res.ok) throw new Error(`token exchange failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  if (!data.access_token) throw new Error('token exchange returned no access_token');
  return data.access_token;
}

async function getToken() {
  const token = val('--token');
  if (token) return token;
  const creds = val('--creds');
  if (creds) return serviceAccountToken(creds);
  usage('pass --creds <service-account.json> or --token <oauth> (see: gcloud auth print-access-token --project <id>)');
}

// -------------------------------------------------- Firestore REST codec

function fromFsValue(v) {
  if (v == null) return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFsValue(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFsValue);
  return undefined;
}

const toFsString = (s) => ({ stringValue: String(s) });
const toFsInt = (n) => ({ integerValue: String(Math.trunc(n)) });
const toFsMap = (obj) => ({ mapValue: { fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, toFsString(v)])) } });

/* okIf404: pass true ONLY where a 404 means benign absence (the existence
   check on a compilations doc). Everywhere else — the push PATCH, the pull
   list — a 404 usually means the Firestore database does not exist yet
   (first-run state) and must surface as an error, not silent success. */
async function fsFetch(url, token, options = {}) {
  const { okIf404 = false, ...fetchOptions } = options;
  const res = await fetch(url, { ...fetchOptions, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(fetchOptions.headers || {}) } });
  if (res.status === 404 && okIf404) return null;
  if (!res.ok) {
    const detail = await res.text();
    const hint = res.status === 404
      ? '\nHint: a 404 from Firestore often means the database has not been created yet — see docs/firebase-setup.md step 4.'
      : '';
    throw new Error(`Firestore request failed: ${res.status} ${detail}${hint}`);
  }
  return res.json();
}

// ------------------------------------------------------------------ pull

async function pull(project, token) {
  const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
  const config = loadConfig(ROOT, { quiet: true });
  let pageToken = '';
  let written = 0, unchanged = 0, skipped = 0;
  do {
    const url = `${base}/logs?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const data = await fsFetch(url, token);
    if (!data) break;
    for (const doc of data.documents || []) {
      const d = fromFsValue({ mapValue: { fields: doc.fields || {} } });
      const author = String(d.author || '').trim();
      const period = String(d.period || '').trim();
      if (!author || !isValidPeriod(period)) {
        console.warn(`  skip ${doc.name.split('/').pop()}: missing author or invalid period`);
        skipped++;
        continue;
      }
      const date = String(d.date || d.createdAt || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
      const md = buildLogMarkdown(
        { author, role: d.role, period, date, status: d.status, visibility: d.visibility },
        d.sections || {},
        config,
      );
      const year = period.slice(0, 4);
      const dir = path.join(ROOT, 'logs', year);
      const file = path.join(dir, `${period}-${slug(author)}.md`);
      if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === md) { unchanged++; continue; }
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, md);
      console.log(`  wrote logs/${year}/${period}-${slug(author)}.md`);
      written++;
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  console.log(`Pull complete: ${written} written, ${unchanged} unchanged, ${skipped} skipped.`);
}

// ------------------------------------------------------------------ push

async function push(project, token, month) {
  if (!isValidMonth(month)) usage('push needs a month like 2026-07 (month 01-12)');
  const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
  const dir = path.join(ROOT, 'compilations', month);
  const readIf = (f) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : undefined);

  const outputs = {};
  for (const key of ['newsletter', 'social', 'brief']) {
    const text = readIf(`${key}.md`);
    if (text !== undefined) outputs[key] = text;
  }
  if (!Object.keys(outputs).length) {
    console.error(`Error: no outputs found in compilations/${month}/ (expected newsletter.md, social.md, brief.md).`);
    process.exit(1);
  }
  const input = readIf('compile-input.md');

  const docUrl = `${base}/compilations/${month}`;
  const existing = await fsFetch(docUrl, token, { okIf404: true }); // absent doc = first push, fine
  const existingStatus = existing ? fromFsValue({ mapValue: { fields: existing.fields || {} } }).status : undefined;
  if (existingStatus === 'approved' && !has('--force')) {
    console.error(`Error: compilations/${month} is already approved in Firestore — re-run with --force to overwrite (status resets to drafted).`);
    process.exit(1);
  }

  const fields = {
    outputs: toFsMap(outputs),
    status: toFsString('drafted'),
    updatedAt: { timestampValue: new Date().toISOString() },
  };
  if (input !== undefined) {
    fields.input = toFsString(input);
    const counts = input.match(/Included: (\d+) log\(s\)\. Excluded \(visibility: internal\): (\d+)\./);
    if (counts) {
      fields.includedCount = toFsInt(+counts[1]);
      fields.excludedCount = toFsInt(+counts[2]);
    }
  }
  const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}`).join('&');
  await fsFetch(`${docUrl}?${mask}`, token, { method: 'PATCH', body: JSON.stringify({ fields }) });
  console.log(`Pushed ${Object.keys(outputs).join(', ')}${input !== undefined ? ' + input' : ''} to compilations/${month} (status: drafted).`);
  if (existingStatus === 'approved') console.log('Note: the compilation was approved; it now needs re-approval.');
}

// ------------------------------------------------------------------ main

const project = val('--project');
if (!['pull', 'push'].includes(cmd)) usage(cmd ? `unknown command "${cmd}"` : undefined);
if (!project) usage('--project <id> is required (never rely on a gcloud default project)');

const token = await getToken();
if (cmd === 'pull') await pull(project, token);
if (cmd === 'push') {
  const month = args.slice(1).find((a) => /^\d{4}-\d{2}$/.test(a));
  await push(project, token, month);
}
