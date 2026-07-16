/* pressroom shared library — zero dependencies (node:fs only).

   Everything that both cli/serve.mjs and cli/compile.mjs need lives here:
   config loading, log parsing/writing, and the period -> month compile
   assembly. cli/sync.mjs reuses the log markdown builder so pulled logs
   are byte-identical to locally filed ones (idempotent sync).           */

import fs from 'node:fs';
import path from 'node:path';

// ---------------------------------------------------------------- config

export const DEFAULT_SECTIONS = [
  { key: 'highlights', title: 'Highlights', hint: 'What happened that is worth telling' },
  { key: 'progress', title: 'Progress', hint: 'Work that moved forward, shipped, or got decided' },
  { key: 'people', title: 'People and meetings', hint: 'Visitors, collaborations, talks, welcomes' },
  { key: 'learned', title: 'Learned', hint: 'The thing that changed your thinking' },
  { key: 'upcoming', title: 'Coming up', hint: 'What is next on the calendar' },
  { key: 'publicLine', title: 'One line for the public', hint: 'A single sentence an outsider would enjoy' },
];

export const DEFAULT_CONFIG = {
  org: { name: 'Your Organization', tagline: '', website: '' },
  cadence: 'weekly',
  sections: DEFAULT_SECTIONS,
  port: 8123,
};

/* Read pressroom.config.json from the repo root; fall back to built-in
   defaults (with a one-line console hint) when it is missing.           */
export function loadConfig(root, { quiet = false } = {}) {
  const file = path.join(root, 'pressroom.config.json');
  if (!fs.existsSync(file)) {
    if (!quiet) {
      console.log('No pressroom.config.json found — using built-in defaults.');
      console.log('Hint: cp pressroom.config.example.json pressroom.config.json and edit it.');
    }
    return structuredClone(DEFAULT_CONFIG);
  }
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { throw new Error(`pressroom.config.json is not valid JSON: ${e.message}`); }
  return {
    org: { ...DEFAULT_CONFIG.org, ...(raw.org || {}) },
    cadence: raw.cadence === 'monthly' ? 'monthly' : 'weekly',
    sections: Array.isArray(raw.sections) && raw.sections.length
      ? raw.sections.map((s) => ({ key: String(s.key), title: String(s.title || s.key), hint: String(s.hint || '') }))
      : structuredClone(DEFAULT_SECTIONS),
    port: Number(raw.port) || DEFAULT_CONFIG.port,
  };
}

// ----------------------------------------------------------------- utils

export const slug = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function parseFrontmatter(md) {
  const m = md.match(/^---\n([\s\S]*?)\n---/);
  const fm = {};
  if (m) for (const line of m[1].split('\n')) {
    const kv = line.match(/^([a-zA-Z-]+):\s*(.*)$/);
    if (kv) fm[kv[1]] = kv[2].replace(/\s+#.*$/, '').trim();
  }
  return fm;
}

/* How many ISO weeks a year has: 53 iff the year starts or ends on a
   Thursday (standard ISO-8601 long-year rule), else 52.                */
export function isoWeeksInYear(year) {
  const dow = (y) => (y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400)) % 7;
  return dow(year) === 4 || dow(year - 1) === 3 ? 53 : 52;
}

/* Valid month: YYYY-MM with MM in 01-12.                                */
export const isValidMonth = (m) => {
  const x = /^\d{4}-(\d{2})$/.exec(String(m || ''));
  return !!x && +x[1] >= 1 && +x[1] <= 12;
};

/* Valid period formats: ISO week (2026-W29, weekly cadence) or month
   (2026-07, monthly cadence). Range-checked — 2026-W00, 2026-W54+, and
   month 00/13+ are typos, and a typo'd period would silently compile
   into the wrong month (or no month) and be very hard to find.         */
export const isValidPeriod = (p) => {
  const w = /^(\d{4})-W(\d{2})$/.exec(String(p || ''));
  if (w) return +w[2] >= 1 && +w[2] <= isoWeeksInYear(+w[1]);
  return isValidMonth(p);
};

// ISO week → its Thursday's month (ISO 8601: a week belongs to the year/month of its Thursday)
export function weekMonth(week) {
  const m = String(week || '').match(/^(\d{4})-W(\d{2})$/);
  if (!m) return '';
  const jan4 = new Date(Date.UTC(+m[1], 0, 4));
  const thu = new Date(jan4.getTime() + ((+m[2] - 1) * 7 - ((jan4.getUTCDay() + 6) % 7) + 3) * 86400000);
  return thu.toISOString().slice(0, 7);
}

/* Map any period to the month its content belongs to. Weekly periods use
   the ISO-8601 Thursday rule; monthly periods are already the month.    */
export function periodMonth(period) {
  const p = String(period || '').trim();
  if (/^\d{4}-W\d{2}$/.test(p)) return weekMonth(p);
  if (/^\d{4}-\d{2}$/.test(p)) return p;
  return '';
}

// ------------------------------------------------------------------ logs

export function listLogs(root) {
  const out = [];
  const logsDir = path.join(root, 'logs');
  if (!fs.existsSync(logsDir)) return out;
  for (const year of fs.readdirSync(logsDir)) {
    const yearDir = path.join(logsDir, year);
    if (!/^\d{4}$/.test(year) || !fs.statSync(yearDir).isDirectory()) continue;
    for (const f of fs.readdirSync(yearDir)) {
      if (!f.endsWith('.md')) continue;
      const file = path.join(yearDir, f);
      out.push({ path: `logs/${year}/${f}`, ...parseFrontmatter(fs.readFileSync(file, 'utf8')) });
    }
  }
  return out.sort((a, b) => (a.path < b.path ? 1 : -1));
}

/* Render a log as markdown per the LOG FILE FORMAT contract. Sections
   appear in config order first, then any extra keys (so logs pulled from
   Firestore keep sections that are not in the local config). Empty
   sections are omitted.                                                 */
export function buildLogMarkdown(fm, sections, config) {
  const clean = (t) => String(t || '').trim();
  // Frontmatter scalars must stay on one line: a newline in author/role/
  // period/date would inject frontmatter lines or terminate the block early,
  // making the file unparsable (or worse, misparsed). Section bodies keep
  // their newlines.
  const scalar = (t) => String(t || '').replace(/[\r\n]+/g, ' ').trim();
  const known = config.sections.map((s) => s.key);
  const keys = [
    ...known.filter((k) => clean((sections || {})[k])),
    ...Object.keys(sections || {}).filter((k) => !known.includes(k) && clean(sections[k])),
  ];
  const titleFor = (k) => {
    const s = config.sections.find((x) => x.key === k);
    return s ? s.title : k.charAt(0).toUpperCase() + k.slice(1);
  };
  const author = scalar(fm.author);
  return [
    '---',
    `author: ${author}`,
    `role: ${scalar(fm.role) || 'Member'}`,
    `period: ${scalar(fm.period)}`,
    `date: ${scalar(fm.date)}`,
    `status: ${fm.status === 'draft' ? 'draft' : 'submitted'}`,
    // Fail CLOSED: only exactly "public" (or absent) writes public. Any
    // other value — "Internal", "private", a typo — becomes internal, so a
    // nonstandard value can never leak content into public outputs.
    `visibility: ${fm.visibility === 'public' || !fm.visibility ? 'public' : 'internal'}`,
    '---',
    '',
    `# Log — ${author} — ${scalar(fm.period)}`,
    '',
    ...keys.flatMap((k) => [`## ${titleFor(k)}`, '', clean(sections[k]), '']),
  ].join('\n');
}

/* Save a log per the LOCAL API contract:
   { author, role?, period, visibility, status?, sections: {key: text}, overwrite? }
   Refuses silent overwrite: returns { exists: true, path } instead.     */
export function saveLog(root, config, body) {
  const author = String(body.author || '').trim();
  const authorSlug = slug(author);
  if (!authorSlug) throw new Error('author is required');
  const period = String(body.period || '').trim();
  if (!isValidPeriod(period)) {
    throw new Error('period must be an ISO week like 2026-W29 (weekly cadence) or a month like 2026-07 (monthly cadence)');
  }
  // Fail CLOSED on visibility: anything but exactly "public" / "internal"
  // (or absent, which defaults to public) is rejected loudly rather than
  // silently normalized — a typo like "Internal" must never publish.
  const visibility = String(body.visibility || 'public').trim();
  if (!['public', 'internal'].includes(visibility)) {
    throw new Error(`visibility must be exactly "public" or "internal" (got "${body.visibility}")`);
  }
  const sections = body.sections && typeof body.sections === 'object' ? body.sections : {};
  const hasContent = Object.values(sections).some((v) => String(v || '').trim());
  if (!hasContent) throw new Error('at least one section must have content');
  const year = period.slice(0, 4);
  const dir = path.join(root, 'logs', year);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${period}-${authorSlug}.md`);
  if (fs.existsSync(file) && !body.overwrite) {
    return { exists: true, path: path.relative(root, file) };
  }
  const md = buildLogMarkdown({
    author,
    role: body.role,
    period,
    date: String(body.date || '').trim() || new Date().toISOString().slice(0, 10),
    status: body.status,
    visibility,
  }, sections, config);
  fs.writeFileSync(file, md);
  return { saved: true, path: path.relative(root, file) };
}

// --------------------------------------------------------------- compile

/* Assemble compilations/<YYYY-MM>/compile-input.md from that month's
   public logs. visibility: internal logs are ALWAYS excluded and the
   exclusion is counted. The output file is GENERATED — never edited.    */
export function assembleCompileInput(root, config, month) {
  const m = String(month || '').trim();
  if (!isValidMonth(m)) throw new Error('month must look like 2026-07 (month 01-12)');
  const logs = listLogs(root);
  const inMonth = logs.filter((l) => {
    const pm = periodMonth(l.period);
    return pm ? pm === m : (l.date || '').startsWith(m);
  });
  // Fail CLOSED: only exactly "public" (or a missing field, the documented
  // default) is included. "internal", "Internal", "private", any typo — all
  // excluded and counted. A capitalization slip in a hand-edited file must
  // never ship confidential content into public outputs.
  const isPublic = (l) => l.visibility === 'public' || l.visibility === undefined || l.visibility === '';
  const included = inMonth.filter(isPublic);
  const excluded = inMonth.filter((l) => !isPublic(l));
  if (!included.length) throw new Error(`no public logs found for ${m}`);
  const dir = path.join(root, 'compilations', m);
  fs.mkdirSync(dir, { recursive: true });
  const parts = [
    `<!-- GENERATED — compile input for ${m}.`,
    `     Rebuild from the UI, POST /api/compile, or: node cli/compile.mjs ${m}`,
    `     Never edit this file; edit the logs and regenerate. -->`,
    '',
    `# Compile input — ${m}`,
    '',
    `Org: ${config.org.name}. Cadence: ${config.cadence}.`,
    `Included: ${included.length} log(s). Excluded (visibility: internal): ${excluded.length}.`,
    `Next step: draft outputs per prompts/compile-period.md.`,
    '',
  ];
  for (const l of included) {
    parts.push(`\n---\n\n<!-- source: ${l.path} | author: ${l.author || '?'} | period: ${l.period || '?'} | status: ${l.status || '?'} -->\n`);
    parts.push(fs.readFileSync(path.join(root, l.path), 'utf8'));
  }
  const out = path.join(dir, 'compile-input.md');
  fs.writeFileSync(out, parts.join('\n'));
  return {
    path: path.relative(root, out),
    included: included.map((l) => l.path),
    includedCount: included.length,
    excludedCount: excluded.length,
    drafts: included.filter((l) => l.status === 'draft').map((l) => l.path),
  };
}
