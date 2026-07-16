/* pressroom newsletter renderer — runtime-agnostic ESM.

   export async render({ markdown, tokensCss, org, month, issueLabel }) -> html string

   Pure string building: no DOM, no fs, no node: imports — the same module is
   imported by node tooling (newsletter/build.mjs, cli/serve.mjs) and by the
   browser backends (firebase, demo), which render client-side.

   EMAIL-SAFE by construction. Email clients do not support CSS custom
   properties, so the brand tokens are resolved to their literal VALUES out of
   the tokens.css text and inlined on every element. Layout is a table-based
   single column (max-width 640px, width="640" attribute for Outlook), inline
   styles only — no <style> block, no flexbox/grid/position, no external
   references. rgba() token values are composited to solid hex over the page
   background because Outlook's Word engine ignores rgba entirely. Dark on
   light, always.

   Deterministic: no Date calls — everything comes from the inputs.

   Markdown subset (the parser lives here, small and dependency-free):
     #        issue headline        ##   section header   ###  sub-label
     -/* item unordered list        1.   ordered list     >    pull-quote
     ---      divider               **b** *i*  [text](url)  [TBD ...] marker
   A leading YAML frontmatter block is stripped; HTML comments are stripped
   after harvesting the meta keys `compiled-from: N` and `approved-by: ...`
   (one key per line — see newsletter/README.md).                            */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

// ------------------------------------------------------------------ utils

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function monthProse(month) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || '').trim());
  if (!m || +m[2] < 1 || +m[2] > 12) return '';
  return `${MONTHS[+m[2] - 1]} ${m[1]}`;
}

// ----------------------------------------------------------------- tokens

/* Parse every `--name: value` declaration out of the tokens.css text and
   resolve var() references (with optional fallbacks) to literal values.    */
function resolveTokens(css) {
  const decls = {};
  const src = String(css || '').replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /(--[a-zA-Z0-9-]+)\s*:\s*([^;{}]+)/g;
  let m;
  while ((m = re.exec(src))) decls[m[1]] = m[2].trim();
  const resolve = (value, depth) => {
    if (depth > 10) return value;
    return value.replace(/var\((--[a-zA-Z0-9-]+)(?:\s*,\s*([^()]+))?\)/g, (all, name, fallback) => {
      if (decls[name] != null) return resolve(decls[name], depth + 1);
      return fallback != null ? resolve(fallback.trim(), depth + 1) : all;
    });
  };
  const out = {};
  for (const k of Object.keys(decls)) out[k] = resolve(decls[k], 0);
  return out;
}

function hexToRgb(hex) {
  const h = String(hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) {
    return { r: parseInt(h[0] + h[0], 16), g: parseInt(h[1] + h[1], 16), b: parseInt(h[2] + h[2], 16) };
  }
  if (/^[0-9a-f]{6}$/i.test(h)) {
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  return null;
}

const hex2 = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0').toUpperCase();

/* Composite an rgb()/rgba() value to a solid hex over the page background —
   Outlook's Word engine ignores rgba, so translucency must be pre-baked.
   Hex and named values pass through untouched (original casing preserved). */
function flatten(color, bgHex) {
  const c = String(color || '').trim();
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+))?\s*\)$/i.exec(c);
  if (!m) return c;
  const a = m[4] === undefined ? 1 : Math.max(0, Math.min(1, parseFloat(m[4])));
  const bg = hexToRgb(bgHex) || { r: 255, g: 255, b: 255 };
  const ch = (v, b) => Math.round(parseFloat(v) * a + b * (1 - a));
  return `#${hex2(ch(m[1], bg.r))}${hex2(ch(m[2], bg.g))}${hex2(ch(m[3], bg.b))}`;
}

/* A solid tint of a hex color over the background (used for the TBD wash). */
function tintHex(hex, alpha, bgHex) {
  const c = hexToRgb(hex);
  const bg = hexToRgb(bgHex) || { r: 255, g: 255, b: 255 };
  if (!c) return hex;
  const ch = (v, b) => Math.round(v * alpha + b * (1 - alpha));
  return `#${hex2(ch(c.r, bg.r))}${hex2(ch(c.g, bg.g))}${hex2(ch(c.b, bg.b))}`;
}

/* Font stacks go straight into style attributes: normalize double quotes to
   singles and guarantee a generic fallback — @font-face never reaches an
   email client, so a brand's custom face MUST degrade to a real stack.     */
function fontStack(value, generic) {
  const v = String(value || '').replace(/"/g, "'").replace(/[<>;]/g, '').trim();
  if (!v) return generic;
  return /\b(serif|sans-serif|monospace|cursive|fantasy|system-ui)\b/i.test(v) ? v : `${v}, ${generic}`;
}

function buildTheme(tokens) {
  const val = (n, fb) => {
    const v = String(tokens[n] || '').replace(/["<>;]/g, '').trim();
    return v || fb;
  };
  const background = flatten(val('--color-background', '#FFFFFF'), '#FFFFFF');
  const flat = (n, fb) => flatten(val(n, fb), background);
  const warning = flat('--color-warning', '#9A6A0B');
  const weight = String(tokens['--weight-display'] || '').trim();
  return {
    background,
    surface: flat('--color-surface', '#F7F5F0'),
    border: flat('--color-border', '#DDDAD3'),
    borderStrong: flat('--color-border-strong', '#BEBBB4'),
    text: flat('--color-text', '#1C1B18'),
    textMuted: flat('--color-text-muted', '#5C5B59'),
    textFaint: flat('--color-text-faint', '#8D8C89'),
    primary: flat('--color-primary', '#0E6B63'),
    warning,
    warningTint: tintHex(warning, 0.12, background),
    warningBorder: tintHex(warning, 0.45, background),
    fontDisplay: fontStack(tokens['--font-display'], 'Georgia, serif'),
    fontBody: fontStack(tokens['--font-body'], 'Arial, sans-serif'),
    fontMono: fontStack(tokens['--font-mono'], 'Arial, sans-serif'),
    weightDisplay: /^\d{3}$/.test(weight) ? weight : '700',
  };
}

// --------------------------------------------------------------- markdown

function stripFrontmatter(md) {
  return String(md).replace(/^---\n[\s\S]*?\n---\n?/, '');
}

/* Harvest `compiled-from: N` and `approved-by: ...` from HTML comments
   (conventionally the header comment), then strip every comment.          */
function extractMeta(md) {
  const meta = { compiledFrom: null, approvedBy: '' };
  for (const m of String(md).matchAll(/<!--([\s\S]*?)-->/g)) {
    const c = m[1];
    const n = /compiled-from:\s*(\d+)/i.exec(c);
    if (n && meta.compiledFrom == null) meta.compiledFrom = +n[1];
    const a = /approved-by:\s*([^\n]+)/i.exec(c);
    if (a && !meta.approvedBy) meta.approvedBy = a[1].trim();
  }
  return { meta, body: String(md).replace(/<!--[\s\S]*?-->/g, '') };
}

const BLOCK_START = /^(#{1,6}\s|[-*]\s|\d+[.)]\s|>|(?:-{3,}|\*{3,}|_{3,})\s*$)/;

function parseBlocks(md) {
  const lines = String(md).split(/\r?\n/);
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const t = lines[i].trim();
    if (!t) { i += 1; continue; }
    let m;
    if ((m = /^(#{1,6})\s+(.*)$/.exec(t))) {
      blocks.push({ type: `h${Math.min(m[1].length, 3)}`, text: m[2].trim() });
      i += 1; continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { blocks.push({ type: 'hr' }); i += 1; continue; }
    if (t.startsWith('>')) {
      const qlines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        qlines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      const paras = [];
      let cur = [];
      for (const ql of qlines) {
        if (!ql.trim()) { if (cur.length) { paras.push(cur.join(' ')); cur = []; } }
        else cur.push(ql.trim());
      }
      if (cur.length) paras.push(cur.join(' '));
      blocks.push({ type: 'quote', paras });
      continue;
    }
    if (/^[-*]\s+/.test(t) || /^\d+[.)]\s+/.test(t)) {
      const ordered = /^\d+[.)]\s+/.test(t);
      const marker = ordered ? /^\d+[.)]\s+/ : /^[-*]\s+/;
      const items = [];
      while (i < lines.length) {
        const lt = lines[i].trim();
        if (marker.test(lt)) { items.push(lt.replace(marker, '')); i += 1; }
        else if (lt && !BLOCK_START.test(lt) && items.length) { items[items.length - 1] += ` ${lt}`; i += 1; }
        else break;
      }
      blocks.push({ type: ordered ? 'ol' : 'ul', items });
      continue;
    }
    const plines = [t];
    i += 1;
    while (i < lines.length) {
      const lt = lines[i].trim();
      if (!lt || BLOCK_START.test(lt)) break;
      plines.push(lt); i += 1;
    }
    blocks.push({ type: 'p', text: plines.join(' ') });
  }
  return blocks;
}

/* Inline formatting on escaped text: links, then strong, then em, then the
   loud [TBD ...] marker. Order matters — [TBD] must not be eaten as a link
   label, so the link pass requires the (url) part.                         */
function inline(text, T) {
  let s = esc(text);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (all, label, href) => {
    if (!/^(https?:\/\/|mailto:|#|\/)/i.test(href)) return all;
    return `<a href="${href}" style="color:${T.primary};text-decoration:underline;">${label}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  s = s.replace(/\[TBD[^\]]*\]/g, (all) =>
    `<span style="background-color:${T.warningTint};border:1px solid ${T.warningBorder};color:${T.warning};font-family:${T.fontMono};font-size:13px;font-weight:bold;padding:1px 6px;">${all}</span>`);
  return s;
}

// ---------------------------------------------------------------- blocks

function renderBlock(b, T) {
  const row = (style, inner) => `<tr><td style="${style}">${inner}</td></tr>`;
  const bodyText = `font-family:${T.fontBody};font-size:15px;line-height:24px;color:${T.text};`;
  switch (b.type) {
    case 'h1':
      return row(`padding:28px 28px 6px;font-family:${T.fontDisplay};font-size:26px;line-height:33px;font-weight:${T.weightDisplay};color:${T.text};`, inline(b.text, T));
    case 'h2':
      return row(`padding:30px 28px 8px;border-bottom:1px solid ${T.borderStrong};font-family:${T.fontDisplay};font-size:20px;line-height:26px;font-weight:${T.weightDisplay};color:${T.text};`, inline(b.text, T));
    case 'h3':
      return row(`padding:22px 28px 2px;font-family:${T.fontMono};font-size:12px;line-height:18px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;color:${T.textMuted};`, inline(b.text, T));
    case 'p':
      return row(`padding:12px 28px 4px;${bodyText}`, inline(b.text, T));
    case 'ul':
    case 'ol': {
      const tag = b.type;
      const items = b.items.map((it) => `<li style="${bodyText}margin:0 0 8px;">${inline(it, T)}</li>`).join('\n');
      return row('padding:12px 28px 4px;', `<${tag} style="margin:0;padding:0 0 0 22px;">\n${items}\n</${tag}>`);
    }
    case 'quote': {
      const parts = b.paras.map((p) => {
        const att = /^(—|–|--)\s*/.exec(p);
        if (att) {
          return `<div style="font-family:${T.fontBody};font-size:13px;line-height:20px;color:${T.textMuted};padding:10px 0 0;">&mdash; ${inline(p.slice(att[0].length), T)}</div>`;
        }
        return `<div style="font-family:${T.fontDisplay};font-size:19px;line-height:28px;font-style:italic;color:${T.text};">${inline(p, T)}</div>`;
      }).join('\n');
      return row('padding:14px 28px 10px;',
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background-color:${T.surface};border-left:4px solid ${T.primary};padding:18px 22px;">\n${parts}\n</td></tr></table>`);
    }
    case 'hr':
      return row('padding:22px 28px 10px;',
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid ${T.borderStrong};font-size:0;line-height:1px;">&nbsp;</td></tr></table>`);
    default:
      return '';
  }
}

// ---------------------------------------------------------------- render

export async function render({ markdown = '', tokensCss = '', org = {}, month = '', issueLabel = '' } = {}) {
  const T = buildTheme(resolveTokens(tokensCss));
  const o = {
    name: String((org && org.name) || '').trim(),
    tagline: String((org && org.tagline) || '').trim(),
    website: String((org && org.website) || '').trim(),
  };
  const { meta, body } = extractMeta(stripFrontmatter(String(markdown)));
  const blocks = parseBlocks(body);
  const issueLine = [String(issueLabel || '').trim(), monthProse(month)].filter(Boolean).join(' — ');

  const masthead = [
    `<tr><td style="padding:26px 28px 18px;border-bottom:3px solid ${T.text};">`,
    issueLine
      ? `<div style="font-family:${T.fontMono};font-size:12px;line-height:18px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;color:${T.primary};padding:0 0 10px;">${esc(issueLine)}</div>`
      : '',
    o.name
      ? `<div style="font-family:${T.fontDisplay};font-size:30px;line-height:36px;font-weight:${T.weightDisplay};color:${T.text};">${esc(o.name)}</div>`
      : '',
    o.tagline
      ? `<div style="font-family:${T.fontBody};font-size:14px;line-height:21px;color:${T.textMuted};padding:6px 0 0;">${esc(o.tagline)}</div>`
      : '',
    '</td></tr>',
  ].filter(Boolean).join('\n');

  const small = `font-family:${T.fontBody};font-size:13px;line-height:20px;`;
  const footerLines = [];
  if (o.name) footerLines.push(`<div style="${small}font-weight:bold;color:${T.text};">${esc(o.name)}</div>`);
  if (o.website) {
    footerLines.push(`<div style="${small}padding:2px 0 0;"><a href="${esc(o.website)}" style="color:${T.primary};text-decoration:underline;">${esc(o.website.replace(/^https?:\/\//, ''))}</a></div>`);
  }
  if (meta.compiledFrom != null) {
    footerLines.push(`<div style="${small}color:${T.textMuted};padding:8px 0 0;">Compiled from ${meta.compiledFrom} ${meta.compiledFrom === 1 ? 'happening' : 'happenings'}.</div>`);
  }
  if (meta.approvedBy) {
    footerLines.push(`<div style="${small}color:${T.textMuted};padding:2px 0 0;">Approved by ${esc(meta.approvedBy)}.</div>`);
  }
  const footer = [
    `<tr><td style="padding:20px 28px 26px;border-top:3px solid ${T.text};">`,
    ...footerLines,
    '</td></tr>',
  ].join('\n');

  const content = blocks.map((b) => renderBlock(b, T)).filter(Boolean).join('\n');
  const title = [o.name, issueLine].filter(Boolean).join(' — ') || 'Newsletter';

  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${esc(title)}</title>`,
    '</head>',
    `<body style="margin:0;padding:0;background-color:${T.background};">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${T.background};"><tr><td align="center" style="padding:24px 12px;">`,
    `<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;background-color:${T.background};">`,
    masthead,
    content,
    '<tr><td style="padding:0 0 26px;font-size:0;line-height:1px;">&nbsp;</td></tr>',
    footer,
    '</table>',
    '</td></tr></table>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
