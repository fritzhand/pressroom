/* Pressroom SPA — backend-agnostic controller.
   Talks only to the adapter exported by backend.js (local REST or Firebase)
   and to app/lib/providers.js for bring-your-own-key AI. No framework. */

import backend from './backend.js';
import { draft, PROVIDERS } from './lib/providers.js';
import { currentPeriod, validPeriod, periodMonth } from './lib/period.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const show = (el, msg, err) => { el.textContent = msg || ''; el.classList.toggle('err', !!err); };
const slugish = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const state = {
  mode: backend.mode,
  user: null,
  settings: null,
  currentComp: null, // { month, input, ... } for the compile view
  newsletterHtml: '', // last built branded newsletter (for the download button)
};

/* ── prompts (fetched once; built-in fallback keeps AI usable if the file
      is missing, e.g. before prompts/ lands or is deployed) ─────────────── */
const promptCache = {};
const FALLBACK_INGEST = `You organize raw notes into a periodic organization log.
You are given the log's section list and a raw paste (notes, chat, email).
Sort the material into the sections. Preserve the author's facts and numbers
exactly; never invent anything — if a fact is unclear, write [TBD]. Keep it
terse: plain sentences or short bullet lines. Leave out sections with nothing
relevant. Respond with JSON only.`;
const FALLBACK_COMPILE = `You are the editor of a small organization's publications.
From the assembled member logs you produce three outputs: a newsletter
(markdown, warm but factual, grouped by theme not by person), a short social
post (plain text, one strong hook, no hashtags spam), and a collateral brief
(bullet list of poster-worthy facts and numbers with their sources). Use only
facts present in the input; mark anything uncertain as [TBD]. No emoji.`;

async function loadPrompt(path, fallback) {
  if (promptCache[path]) return promptCache[path];
  try {
    const r = await fetch(path);
    if (r.ok) {
      const t = await r.text();
      if (t.trim() && !t.trim().startsWith('<')) { promptCache[path] = t; return t; }
    }
  } catch { /* fall through */ }
  return fallback;
}

/* ── provider controls (shared by AI tidy + compile drafting) ───────────── */
function providerControls(container) {
  const LS = localStorage;
  const cur = LS.getItem('pressroom.ai.provider') || 'anthropic';
  container.innerHTML = `
    <div class="row3">
      <label>Provider <select data-p="provider">${Object.entries(PROVIDERS).map(([k, v]) =>
        `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
      <label>Model <input data-p="model" placeholder="${esc(PROVIDERS[cur].defaultModel)}" /></label>
      <label data-p="keywrap">API key <input data-p="key" type="password" autocomplete="off" placeholder="stored in this browser only" /></label>
    </div>
    <p class="note">Keys live in localStorage on this machine and are sent only to the selected
      provider. Ollama runs locally and needs no key.</p>`;
  const sel = container.querySelector('[data-p=provider]');
  const model = container.querySelector('[data-p=model]');
  const key = container.querySelector('[data-p=key]');
  const keywrap = container.querySelector('[data-p=keywrap]');
  const sync = () => {
    const p = sel.value;
    model.placeholder = PROVIDERS[p].defaultModel;
    model.value = LS.getItem(`pressroom.ai.model.${p}`) || '';
    key.value = LS.getItem(`pressroom.ai.key.${p}`) || '';
    keywrap.style.visibility = PROVIDERS[p].needsKey ? 'visible' : 'hidden';
  };
  sel.addEventListener('change', () => { LS.setItem('pressroom.ai.provider', sel.value); sync(); });
  model.addEventListener('input', () => LS.setItem(`pressroom.ai.model.${sel.value}`, model.value.trim()));
  key.addEventListener('input', () => LS.setItem(`pressroom.ai.key.${sel.value}`, key.value.trim()));
  sync();
  return () => ({
    provider: sel.value,
    model: model.value.trim() || PROVIDERS[sel.value].defaultModel,
    apiKey: key.value.trim(),
    baseUrl: sel.value === 'ollama' ? (localStorage.getItem('pressroom.ai.baseurl.ollama') || undefined) : undefined,
  });
}

function parseJsonLoose(text) {
  let t = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = t.indexOf('{'); const b = t.lastIndexOf('}');
  if (a === -1 || b === -1) throw new Error('the model did not return JSON');
  return JSON.parse(t.slice(a, b + 1));
}

function parseDraftOutputs(text) {
  const grab = (name) => {
    const re = new RegExp(`===\\s*${name}\\s*===([\\s\\S]*?)(?====\\s*[A-Z]+\\s*===|$)`, 'i');
    const m = String(text).match(re);
    return m ? m[1].trim() : '';
  };
  const out = { newsletter: grab('NEWSLETTER'), social: grab('SOCIAL'), brief: grab('BRIEF') };
  if (!out.newsletter && !out.social && !out.brief) out.newsletter = String(text).trim();
  return out;
}

/* ── routing ────────────────────────────────────────────────────────────── */
const VIEWS = ['signin', 'pending', 'log', 'feed', 'compile', 'collateral', 'settings'];
function showOnly(view) {
  for (const v of VIEWS) { const el = $(`#view-${v}`); if (el) el.hidden = v !== view; }
  $$('#mainNav [role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === view)));
}
const isAdmin = () => state.mode === 'local' || state.user?.role === 'admin';

function applyChrome() {
  $('#orgName').textContent = state.settings.org.name;
  $('#orgTagline').textContent = state.settings.org.tagline || '';
  document.title = state.settings.org.name + ' — Pressroom';
  const badge = $('#modeBadge');
  // 'firebase' reads as "team"; any other adapter (local, demo) shows its
  // own mode string so a demo build is always visibly a demo.
  badge.textContent = state.mode === 'firebase' ? 'team' : state.mode;
  badge.classList.toggle('mode-firebase', state.mode === 'firebase');
  badge.classList.toggle('mode-demo', state.mode === 'demo');
  const chip = $('#userChip');
  if (state.user) { chip.hidden = false; chip.textContent = state.user.name || state.user.email; }
  $('#signOutBtn').hidden = !(state.mode === 'firebase' && state.user);
  // Admin-only tabs (team mode). Local mode shows everything.
  $$('#mainNav [role=tab]').forEach((b) => {
    if (['compile', 'settings'].includes(b.dataset.view)) b.hidden = !isAdmin();
  });
}

/* ── LOG view ───────────────────────────────────────────────────────────── */
function renderLogForm() {
  const s = state.settings;
  const holder = $('#sectionFields');
  holder.innerHTML = '';
  holder.style.display = 'grid';
  holder.style.gap = '14px';
  for (const sec of s.sections) {
    const label = document.createElement('label');
    label.innerHTML = `${esc(sec.title)} <textarea name="sec_${esc(sec.key)}" placeholder="${esc(sec.hint)}"></textarea>`;
    holder.appendChild(label);
  }
  const period = $('#logForm [name=period]');
  period.value = currentPeriod(s.cadence);
  period.pattern = s.cadence === 'monthly' ? '\\d{4}-\\d{2}' : '\\d{4}-W\\d{2}';
  $('#periodLabel').firstChild.textContent = s.cadence === 'monthly' ? 'Month ' : 'Week (ISO) ';
  period.title = s.cadence === 'monthly' ? 'e.g. 2026-07' : 'e.g. 2026-W29';
  $('#logHint').textContent = (s.cadence === 'monthly' ? 'One log per month. ' : 'One log per ISO week. ')
    + 'Bullets are fine; skip sections that do not apply. Facts only — write [TBD] rather than guessing.';
  // Identity: team mode prefills from the signed-in account; local remembers.
  const author = $('#logForm [name=author]');
  const role = $('#logForm [name=role]');
  if (state.user) {
    author.value = author.value || state.user.name || '';
  } else {
    author.value = author.value || localStorage.getItem('pressroom.author') || '';
    role.value = role.value || localStorage.getItem('pressroom.role') || '';
  }
}

async function refreshMyLogs() {
  let logs = [];
  try { logs = await backend.listLogs(); } catch { /* server down; leave empty */ }
  const mine = state.user
    ? logs.filter((l) => l.uid === state.user.uid)
    : logs.filter((l) => slugish(l.author) === slugish($('#logForm [name=author]').value || localStorage.getItem('pressroom.author')));
  const tb = $('#myLogsTable tbody'); tb.innerHTML = '';
  $('#myLogsTable').hidden = !mine.length;
  $('#myLogsEmpty').hidden = !!mine.length;
  for (const l of mine) {
    const tr = document.createElement('tr');
    const name = l.path || l.id || '';
    const link = state.mode === 'local' && l.path ? `<a href="/${esc(l.path)}" target="_blank">${esc(name)}</a>` : `<code>${esc(name)}</code>`;
    tr.innerHTML = `<td>${link}</td><td>${esc(l.period || '')}</td>`
      + `<td><span class="tag ${l.status === 'draft' ? 'draft' : 'ok'}">${esc(l.status || '?')}</span></td>`
      + `<td><span class="tag ${l.visibility === 'internal' ? 'internal' : ''}">${esc(l.visibility || 'public')}</span></td>`;
    tb.appendChild(tr);
  }
}

function wireLogView() {
  const form = $('#logForm');
  form.querySelector('[name=visibility]').addEventListener('change', (e) => {
    $('#visibilityWarn').hidden = e.target.value !== 'internal';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const s = state.settings;
    const period = String(f.get('period')).trim();
    if (!validPeriod(s.cadence, period)) {
      return show($('#logOut'), `Period must look like ${s.cadence === 'monthly' ? '2026-07' : '2026-W29'}.`, true);
    }
    const sections = {};
    for (const sec of s.sections) {
      const v = String(f.get(`sec_${sec.key}`) || '').trim();
      if (v) sections[sec.key] = v;
    }
    const log = {
      author: String(f.get('author')).trim(),
      role: String(f.get('role') || '').trim() || 'Member',
      period,
      date: new Date().toISOString().slice(0, 10),
      status: f.get('status') === 'draft' ? 'draft' : 'submitted',
      visibility: f.get('visibility') === 'internal' ? 'internal' : 'public',
      sections,
    };
    try {
      const r = await backend.saveLog(log, { overwrite: !!f.get('overwrite') });
      if (r.exists) return show($('#logOut'), `${r.path} already exists — tick "overwrite if it exists" to replace it.`, true);
      localStorage.setItem('pressroom.author', log.author);
      localStorage.setItem('pressroom.role', log.role);
      show($('#logOut'), `Saved ${r.path}.` + (state.mode === 'local' ? ` Commit it when ready: git add ${r.path} && git commit` : ''));
      form.querySelectorAll('#sectionFields textarea').forEach((t) => { t.value = ''; });
      form.querySelector('[name=overwrite]').checked = false;
      refreshMyLogs();
    } catch (err) { show($('#logOut'), err.message, true); }
  });

  const tidyCfg = providerControls($('#tidyProviderControls'));
  $('#tidyBtn').addEventListener('click', async () => {
    const raw = $('#tidyInput').value.trim();
    if (!raw) return show($('#tidyOut'), 'Paste something first.', true);
    const btn = $('#tidyBtn'); btn.disabled = true;
    show($('#tidyOut'), 'Tidying…');
    try {
      const spec = state.settings.sections.map((s) => `- \`${s.key}\` — ${s.title} — ${s.hint}`).join('\n');
      // The prompt file carries a default section list between the
      // sections:begin/end markers; substitute the org's configured list so
      // the model only ever sees one (see prompts/ingest.md).
      let sys = await loadPrompt('/prompts/ingest.md', FALLBACK_INGEST);
      sys = sys.replace(/<!--\s*sections:begin\s*-->[\s\S]*?<!--\s*sections:end\s*-->/, spec);
      const user = `SECTIONS (JSON keys to use):\n${spec}\n\n`
        + `Return ONLY a JSON object of the form {"sections": {"<key>": "<text>", ...}} using `
        + `section keys from the list above; values are plain text (newlines allowed). `
        + `Omit sections with nothing relevant. `
        + `Never invent facts; keep the author's numbers exactly; use [TBD] for unknowns.\n\n`
        + `RAW NOTES:\n${raw}`;
      const text = await draft({ ...tidyCfg(), system: sys, user });
      const parsed = parseJsonLoose(text);
      // Accept both the documented wrapped shape ({"sections": {...}}) and a
      // flat object of section keys.
      const obj = parsed && parsed.sections && typeof parsed.sections === 'object' ? parsed.sections : parsed;
      const filled = [];
      for (const sec of state.settings.sections) {
        if (obj[sec.key] && String(obj[sec.key]).trim()) {
          $(`#logForm [name=sec_${CSS.escape(sec.key)}]`).value = String(obj[sec.key]).trim();
          filled.push(sec.title);
        }
      }
      const warnings = Array.isArray(parsed?.warnings) && parsed.warnings.length
        ? ` Model notes: ${parsed.warnings.map((w) => String(w)).join('; ')}.` : '';
      show($('#tidyOut'), (filled.length
        ? `Filled: ${filled.join(', ')}. Review and edit before saving — the AI only sorts, you decide.`
        : 'The model returned nothing usable for these sections.') + warnings);
    } catch (err) { show($('#tidyOut'), err.message, true); }
    finally { btn.disabled = false; }
  });
}

/* ── FEED view ──────────────────────────────────────────────────────────── */
async function renderFeed() {
  const holder = $('#feedList'); holder.innerHTML = '';
  let logs = [];
  try { logs = await backend.listLogs(); }
  catch (err) { holder.innerHTML = `<div class="out err">${esc(err.message)}</div>`; return; }
  $('#feedEmpty').hidden = !!logs.length;
  const groups = new Map();
  for (const l of logs) {
    const p = l.period || '?';
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p).push(l);
  }
  const titles = new Map(state.settings.sections.map((s) => [s.key, s.title]));
  for (const period of [...groups.keys()].sort().reverse()) {
    const g = document.createElement('div');
    g.className = 'period-group';
    g.innerHTML = `<h3>${esc(period)}</h3>`;
    for (const l of groups.get(period)) {
      const card = document.createElement('div');
      card.className = 'card';
      card.innerHTML = `<div class="card-head"><b>${esc(l.author || '?')}</b>`
        + `<span class="meta">${esc(l.role || '')}${l.date ? ' - ' + esc(l.date) : ''}</span>`
        + `<span class="spacer"></span>`
        + `<span class="tag ${l.status === 'draft' ? 'draft' : 'ok'}">${esc(l.status || '?')}</span>`
        + `<span class="tag ${l.visibility === 'internal' ? 'internal' : ''}">${esc(l.visibility || 'public')}</span></div>`;
      if (l.sections && Object.keys(l.sections).length) {
        const body = document.createElement('div'); body.className = 'body';
        const keys = [...state.settings.sections.map((s) => s.key).filter((k) => l.sections[k]),
          ...Object.keys(l.sections).filter((k) => !titles.has(k))];
        for (const k of keys) {
          const d = document.createElement('div');
          d.innerHTML = `<h4>${esc(titles.get(k) || k)}</h4>`;
          const p = document.createElement('p'); p.textContent = l.sections[k];
          d.appendChild(p); body.appendChild(d);
        }
        card.appendChild(body);
      } else if (l.path) {
        const btn = document.createElement('button');
        btn.className = 'ghost small'; btn.type = 'button'; btn.textContent = 'View content';
        btn.style.marginTop = '10px';
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            const r = await fetch(`/${l.path}`);
            const md = await r.text();
            const pre = document.createElement('div'); pre.className = 'raw';
            pre.textContent = md.replace(/^---\n[\s\S]*?\n---\n*/, '');
            card.appendChild(pre); btn.remove();
          } catch { btn.disabled = false; }
        });
        card.appendChild(btn);
      }
      g.appendChild(card);
    }
    holder.appendChild(g);
  }
}

/* ── COMPILE view ───────────────────────────────────────────────────────── */
async function renderStatusBoard(month) {
  const board = $('#statusBoard');
  board.innerHTML = '';
  if (!/^\d{4}-\d{2}$/.test(month)) { board.innerHTML = '<span class="hint">Pick a month above.</span>'; return; }
  let logs = []; let members = [];
  try { [logs, members] = await Promise.all([backend.listLogs(), backend.listMembers()]); }
  catch (err) { board.innerHTML = `<div class="out err">${esc(err.message)}</div>`; return; }
  const inMonth = logs.filter((l) => periodMonth(l.period) === month);
  const filedBy = new Set(inMonth.map((l) => slugish(l.author)));
  // Team mode: the roster is the member list. Local mode: everyone who has
  // EVER filed a log is expected each period.
  const roster = members.length
    ? members.map((m) => m.name || m.email)
    : [...new Set(logs.map((l) => l.author).filter(Boolean))];
  if (!roster.length) { board.innerHTML = '<span class="hint">No authors known yet — the board fills in once logs exist.</span>'; return; }
  for (const name of roster.sort()) {
    const filed = filedBy.has(slugish(name));
    const pill = document.createElement('span');
    pill.className = `pill ${filed ? 'filed' : 'missing'}`;
    pill.innerHTML = `<span class="dot"></span>${esc(name)} — ${filed ? 'filed' : 'not yet'}`;
    board.appendChild(pill);
  }
}

/* Hide a previously built newsletter preview — it belongs to whatever month
   was built last, and must never linger under a different month's outputs. */
function resetNewsletterPreview() {
  state.newsletterHtml = '';
  const frame = $('#newsletterPreview');
  frame.removeAttribute('srcdoc');
  frame.hidden = true;
  $('#newsletterDownloadBtn').hidden = true;
  show($('#newsletterOut'), '');
}

async function loadCompilation(month) {
  resetNewsletterPreview();
  let comp = null;
  try { comp = (await backend.listCompilations()).find((c) => c.month === month) || null; }
  catch { /* optional in local mode */ }
  if (comp) {
    state.currentComp = { month, input: comp.input || state.currentComp?.input || '', ...comp };
    const o = comp.outputs || {};
    $('#outputsForm [name=newsletter]').value = o.newsletter || '';
    $('#outputsForm [name=social]').value = o.social || '';
    $('#outputsForm [name=brief]').value = o.brief || '';
    const tag = $('#compStatusTag');
    tag.hidden = false;
    tag.textContent = comp.status + (comp.approvedBy ? ` by ${comp.approvedBy}` : '');
    tag.className = `tag ${comp.status === 'approved' ? 'approved' : ''}`;
    $('#draftBlock').hidden = false;
  }
  // Local mode fallback: pull the assembled input off disk so drafting works
  // even without a compilations listing endpoint.
  if (state.mode === 'local' && (!state.currentComp || state.currentComp.month !== month || !state.currentComp.input)) {
    try {
      const r = await fetch(`/compilations/${month}/compile-input.md`);
      if (r.ok) {
        state.currentComp = { ...(state.currentComp?.month === month ? state.currentComp : {}), month, input: await r.text() };
        $('#draftBlock').hidden = false;
      }
    } catch { /* nothing assembled yet */ }
  }
}

async function refreshCompilations() {
  let comps = [];
  try { comps = await backend.listCompilations(); } catch { /* optional */ }
  const tb = $('#compTable tbody'); tb.innerHTML = '';
  $('#compTable').hidden = !comps.length;
  $('#compEmpty').hidden = !!comps.length;
  for (const c of comps) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><code>${esc(c.month)}</code></td>`
      + `<td><span class="tag ${c.status === 'approved' ? 'approved' : ''}">${esc(c.status || '?')}</span></td>`
      + `<td>${esc(String(c.includedCount ?? ''))}</td><td>${esc(String(c.excludedCount ?? ''))}</td>`
      + `<td>${esc(c.approvedBy || '')}</td><td><a href="#" data-load="${esc(c.month)}">load</a></td>`;
    tr.querySelector('[data-load]').addEventListener('click', async (e) => {
      e.preventDefault();
      $('#compileForm [name=month]').value = c.month;
      await loadCompilation(c.month);
      await renderStatusBoard(c.month);
      show($('#compileOut'), `Loaded ${c.month} (${c.status}).`);
    });
    tb.appendChild(tr);
  }
}

function wireCompileView() {
  const monthInput = $('#compileForm [name=month]');
  monthInput.value = new Date().toISOString().slice(0, 7);
  monthInput.addEventListener('change', () => {
    renderStatusBoard(monthInput.value.trim());
    resetNewsletterPreview();
  });

  $('#compileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const month = monthInput.value.trim();
    try {
      const r = await backend.compile(month);
      state.currentComp = r;
      show($('#compileOut'), `Assembled compile input for ${month}: ${r.includedCount} log(s) included, `
        + `${r.excludedCount} internal log(s) excluded.`
        + (r.drafts?.length ? `\nNote — still marked draft: ${r.drafts.join(', ')}` : '')
        + `\nNext: draft with AI below, edit, save, approve.`);
      $('#draftBlock').hidden = false;
      await loadCompilation(month);
      await refreshCompilations();
    } catch (err) { show($('#compileOut'), err.message, true); }
  });

  const draftCfg = providerControls($('#compileProviderControls'));
  $('#draftBtn').addEventListener('click', async () => {
    const comp = state.currentComp;
    if (!comp || !comp.input) return show($('#draftOut'), 'Assemble (or load) a compile input first.', true);
    const btn = $('#draftBtn'); btn.disabled = true;
    show($('#draftOut'), 'Drafting — this can take a minute…');
    try {
      const sys = await loadPrompt('/prompts/compile-period.md', FALLBACK_COMPILE);
      const org = state.settings.org;
      const user = `Organization: ${org.name}${org.tagline ? ' — ' + org.tagline : ''}${org.website ? ' (' + org.website + ')' : ''}\n\n`
        + `Produce THREE outputs from the compile input below, separated EXACTLY like this:\n\n`
        + `=== NEWSLETTER ===\n(markdown newsletter)\n\n=== SOCIAL ===\n(plain-text social post)\n\n`
        + `=== BRIEF ===\n(collateral brief: poster-worthy facts as bullets)\n\n`
        + `Rules: only facts from the input; [TBD] for anything missing; no emoji.\n\n`
        + `COMPILE INPUT:\n\n${comp.input}`;
      const text = await draft({ ...draftCfg(), system: sys, user });
      const outputs = parseDraftOutputs(text);
      $('#outputsForm [name=newsletter]').value = outputs.newsletter;
      $('#outputsForm [name=social]').value = outputs.social;
      $('#outputsForm [name=brief]').value = outputs.brief;
      show($('#draftOut'), 'Drafts ready below. Edit ruthlessly, then save.');
    } catch (err) { show($('#draftOut'), err.message, true); }
    finally { btn.disabled = false; }
  });

  $('#outputsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const month = monthInput.value.trim();
    const f = new FormData(e.target);
    const outputs = {
      newsletter: String(f.get('newsletter') || ''),
      social: String(f.get('social') || ''),
      brief: String(f.get('brief') || ''),
    };
    try {
      try {
        await backend.saveCompilationOutputs(month, outputs);
      } catch (err) {
        // The backend refuses to silently downgrade an approved compilation.
        if (err.code !== 'compilation-approved') throw err;
        if (!window.confirm(`${month} is already approved. Overwrite its outputs? Status resets to drafted and it will need re-approval.`)) {
          return show($('#outputsOut'), `Left ${month} untouched (still approved).`);
        }
        await backend.saveCompilationOutputs(month, outputs, { force: true });
      }
      show($('#outputsOut'), `Saved outputs for ${month}.`);
      await refreshCompilations(); await loadCompilation(month);
    } catch (err) { show($('#outputsOut'), err.message, true); }
  });

  $('#approveBtn').addEventListener('click', async () => {
    const month = monthInput.value.trim();
    try {
      const r = await backend.approveCompilation(month);
      show($('#outputsOut'), `Approved ${month}${r.approvedBy ? ' — recorded approver: ' + r.approvedBy : ''}.`);
      await refreshCompilations(); await loadCompilation(month);
    } catch (err) { show($('#outputsOut'), err.message, true); }
  });

  /* Branded newsletter — every adapter implements buildNewsletter(month):
     the local server builds compilations/<month>/newsletter.html on disk;
     team/demo mode renders client-side. Either way the UI only sees {html}. */
  $('#newsletterBtn').addEventListener('click', async () => {
    const month = monthInput.value.trim();
    if (!/^\d{4}-\d{2}$/.test(month)) return show($('#newsletterOut'), 'Pick a month above first (like 2026-07).', true);
    if (typeof backend.buildNewsletter !== 'function') {
      return show($('#newsletterOut'), 'This backend does not support newsletter builds — update it to the current backend interface.', true);
    }
    const btn = $('#newsletterBtn'); btn.disabled = true;
    show($('#newsletterOut'), 'Building the branded newsletter…');
    try {
      const r = await backend.buildNewsletter(month);
      const html = String(r && r.html || '');
      if (!html.trim()) throw new Error('the newsletter build returned no HTML');
      state.newsletterHtml = html;
      const frame = $('#newsletterPreview');
      frame.srcdoc = html;
      frame.hidden = false;
      $('#newsletterDownloadBtn').hidden = false;
      show($('#newsletterOut'), `Built the ${month} newsletter`
        + (r.path ? ` (${r.path}${r.bytes ? `, ${r.bytes} bytes` : ''})` : '')
        + '. Preview below; download to send.');
    } catch (err) { show($('#newsletterOut'), err.message, true); }
    finally { btn.disabled = false; }
  });

  $('#newsletterDownloadBtn').addEventListener('click', () => {
    if (!state.newsletterHtml) return;
    const url = URL.createObjectURL(new Blob([state.newsletterHtml], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'newsletter.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });
}

/* ── COLLATERAL view ────────────────────────────────────────────────────── */
async function renderCollateral() {
  const local = state.mode === 'local' && typeof backend.listCampaigns === 'function';
  $('#collateralLocal').hidden = !local;
  $('#collateralTeam').hidden = local;
  if (!local) {
    show($('#teamBoards'), 'Tip: if a campaign named "starter" is deployed, its board is at /collateral/starter/index.html.');
    return;
  }
  try {
    const cs = await backend.listCampaigns();
    const tb = $('#campaignTable tbody'); tb.innerHTML = '';
    $('#campaignTable').hidden = !cs.length;
    $('#campaignEmpty').hidden = !!cs.length;
    for (const c of cs) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${esc(c.name)}</td><td>${esc(String(c.posters ?? ''))}</td>`
        + `<td><a href="/collateral/${esc(c.name)}/index.html" target="_blank">open board</a></td>`;
      tb.appendChild(tr);
    }
  } catch (err) { show($('#campaignOut'), err.message, true); }
}

function wireCollateralView() {
  $('#campaignForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await backend.createCampaign(String(new FormData(e.target).get('name')));
      show($('#campaignOut'), `Created ${r.created || 'campaign'} — open it from the table, then edit the file.`);
      renderCollateral();
    } catch (err) { show($('#campaignOut'), err.message, true); }
  });
}

/* ── SETTINGS view ──────────────────────────────────────────────────────── */
function sectionRow(sec = { key: '', title: '', hint: '' }) {
  const row = document.createElement('div');
  row.className = 'sec-row';
  row.style.marginTop = '10px';
  row.innerHTML = `
    <label>Key <input data-s="key" value="${esc(sec.key)}" placeholder="highlights" /></label>
    <label>Title <input data-s="title" value="${esc(sec.title)}" placeholder="Highlights" /></label>
    <label>Hint <input data-s="hint" value="${esc(sec.hint)}" placeholder="shown as the field placeholder" /></label>
    <label>&nbsp;<button class="ghost small" type="button" data-s="rm">Remove</button></label>`;
  row.querySelector('[data-s=rm]').addEventListener('click', () => row.remove());
  return row;
}

function renderSettings() {
  const s = state.settings;
  const f = $('#settingsForm');
  f.orgName.value = s.org.name;
  f.orgTagline.value = s.org.tagline || '';
  f.orgWebsite.value = s.org.website || '';
  f.cadence.value = s.cadence;
  const ed = $('#sectionsEditor'); ed.innerHTML = '';
  for (const sec of s.sections) ed.appendChild(sectionRow(sec));
  $('#settingsHint').textContent = state.mode === 'local'
    ? 'Local mode reads pressroom.config.json. This form shows the live values; saving here will tell you to edit the file (the file is the source of truth).'
    : 'Stored in Firestore (settings/org); applies to every member immediately.';
  $('#membersBlock').hidden = state.mode !== 'firebase';
  if (state.mode === 'firebase') refreshMembers();
}

async function refreshMembers() {
  let members = [];
  try { members = await backend.listMembers(); }
  catch (err) { return show($('#membersOut'), err.message, true); }
  const tb = $('#membersTable tbody'); tb.innerHTML = '';
  $('#membersTable').hidden = !members.length;
  for (const m of members) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${esc(m.name || '')}</td><td>${esc(m.email || '')}</td>`
      + `<td><code>${esc(m.uid)}</code></td><td></td>`;
    const sel = document.createElement('select');
    sel.innerHTML = `<option value="member">member</option><option value="admin">admin</option>`;
    sel.value = m.role === 'admin' ? 'admin' : 'member';
    sel.addEventListener('change', async () => {
      try {
        await backend.setMemberRole(m.uid, sel.value);
        show($('#membersOut'), `${m.name || m.uid} is now ${sel.value}.`);
      } catch (err) { sel.value = m.role; show($('#membersOut'), err.message, true); }
    });
    tr.children[3].appendChild(sel);
    tb.appendChild(tr);
  }
}

function wireSettingsView() {
  $('#addSectionBtn').addEventListener('click', () => $('#sectionsEditor').appendChild(sectionRow()));
  $('#settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const sections = $$('#sectionsEditor .sec-row').map((row) => ({
      key: row.querySelector('[data-s=key]').value.trim(),
      title: row.querySelector('[data-s=title]').value.trim(),
      hint: row.querySelector('[data-s=hint]').value.trim(),
    })).filter((s) => s.key || s.title);
    const bad = sections.find((s) => !s.key || !/^[a-zA-Z][a-zA-Z0-9-]*$/.test(s.key));
    if (bad) return show($('#settingsOut'), `Section key "${bad.key}" is invalid — letters, digits, and dashes, starting with a letter.`, true);
    if (new Set(sections.map((s) => s.key)).size !== sections.length) {
      return show($('#settingsOut'), 'Section keys must be unique.', true);
    }
    if (!sections.length) return show($('#settingsOut'), 'Keep at least one section.', true);
    const next = {
      org: { name: f.orgName.value.trim(), tagline: f.orgTagline.value.trim(), website: f.orgWebsite.value.trim() },
      cadence: f.cadence.value,
      sections: sections.map((s) => ({ ...s, title: s.title || s.key })),
    };
    try {
      state.settings = await backend.saveSettings(next);
      applyChrome(); renderLogForm();
      show($('#settingsOut'), 'Settings saved.');
    } catch (err) { show($('#settingsOut'), err.message, true); }
  });
}

/* ── boot ───────────────────────────────────────────────────────────────── */
function selectView(view) {
  showOnly(view);
  if (view === 'log') refreshMyLogs();
  if (view === 'feed') renderFeed();
  if (view === 'compile') { renderStatusBoard($('#compileForm [name=month]').value.trim()); refreshCompilations(); }
  if (view === 'collateral') renderCollateral();
  if (view === 'settings') renderSettings();
}

function enterApp() {
  applyChrome();
  renderLogForm();
  $('#mainNav').hidden = false;
  selectView('log');
}

async function route() {
  if (state.mode === 'firebase' && !state.user) { showOnly('signin'); return; }
  if (state.mode === 'firebase' && !state.user.role) {
    $('#pendingUid').textContent = `members/${state.user.uid}`;
    showOnly('pending');
    return;
  }
  enterApp();
}

async function boot() {
  try {
    const { user, settings } = await backend.init();
    state.user = user;
    state.settings = settings;
  } catch (err) {
    state.settings = state.settings || { org: { name: 'Pressroom', tagline: '' }, cadence: 'weekly', sections: [] };
    $('#orgTagline').textContent = err.message;
  }
  applyChrome();
  await route();
}

$$('#mainNav [role=tab]').forEach((b) => b.addEventListener('click', () => selectView(b.dataset.view)));
$('#signInBtn').addEventListener('click', async () => {
  try {
    const user = await backend.signIn();
    state.user = user;
    state.settings = (await backend.init()).settings;
    applyChrome(); renderLogForm();
    await route();
  } catch (err) { show($('#signinOut'), err.message, true); }
});
$('#signOutBtn').addEventListener('click', async () => { await backend.signOut(); location.reload(); });
$('#pendingSignOut').addEventListener('click', async () => { await backend.signOut(); location.reload(); });

wireLogView();
wireCompileView();
wireCollateralView();
wireSettingsView();
boot();
