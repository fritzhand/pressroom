/* Pressroom DEMO adapter — the full backend interface, in memory, over the
   fictional Orbital Collective seed in app/lib/demo-data.js. Loaded by
   app/backend.js when window.PRESSROOM_DEMO is truthy (the GitHub Pages
   demo sets it). No server, no Firebase: reads come from memory, writes
   mutate memory only and vanish on reload. signIn() resolves instantly as
   the seed admin persona; init() signs in the same way so the demo lands
   straight in the app.

   Semantics deliberately mirror the Firebase adapter so the demo teaches
   the real behaviour: visibility fails CLOSED at compile time, saves never
   silently overwrite, and an approved compilation refuses a silent
   downgrade (err.code = "compilation-approved").

   buildNewsletter(month) renders client-side via newsletter/render.mjs.
   Both the module URL and the tokens URL keep their repo-root absolute
   forms here so docs/build-site.mjs can rewrite them for the Pages copy;
   window.PRESSROOM_RENDER_URL / window.PRESSROOM_TOKENS_URL override them
   at runtime. */

import { normalizeSettings } from '../lib/defaults.js';
import { periodMonth, slug } from '../lib/period.js';
import { DEMO } from '../lib/demo-data.js';

const RENDER_URL = '/newsletter/render.mjs';
const TOKENS_URL = '/collateral/brand/tokens.css';

export function createBackend() {
  /* Session-local copies: writes touch these, never the module seed, so a
     reload always restores the pristine demo. */
  let settings = normalizeSettings(structuredClone(DEMO.settings));
  const members = structuredClone(DEMO.members);
  const logs = structuredClone(DEMO.logs);
  const compilations = structuredClone(DEMO.compilations);

  let current = null; // { uid, name, email, role } | null

  const admin = members.find((m) => m.role === 'admin') || members[0];
  const persona = () => ({ uid: admin.uid, name: admin.name, email: admin.email, role: admin.role });

  function requireUser() {
    if (!current) throw new Error('not signed in');
    return current;
  }

  const logId = (l) => `${l.period}-${slug(l.author)}`;
  const logPath = (l) => `logs/${logId(l)}`;

  const logShape = (l) => ({
    id: logId(l),
    path: logPath(l),
    uid: l.uid,
    author: l.author,
    role: l.role,
    period: l.period,
    date: l.date,
    status: l.status,
    visibility: l.visibility,
    sections: { ...(l.sections || {}) },
    month: periodMonth(l.period),
  });

  const byPeriodDesc = (a, b) => (a.period < b.period ? 1 : a.period > b.period ? -1
    : (a.author || '') < (b.author || '') ? -1 : 1);

  /* Assemble a month's compile input from the in-memory logs — the same
     rules and the same output format as the Firebase adapter: fail-closed
     visibility, excluded logs counted but never reproduced. */
  function assemble(month) {
    const inMonth = logs.filter((l) => periodMonth(l.period) === month);
    const isPublic = (l) => l.visibility === 'public' || l.visibility == null || l.visibility === '';
    const included = inMonth.filter(isPublic).sort(byPeriodDesc);
    const excluded = inMonth.filter((l) => !isPublic(l));
    if (!included.length) throw new Error(`no public logs found for ${month}`);

    const titles = new Map(settings.sections.map((s) => [s.key, s.title]));
    const order = settings.sections.map((s) => s.key);
    const parts = [
      `<!-- GENERATED — compile input for ${month}. Reassemble from the app; never edit. -->`,
      '',
      `# Compile input — ${month}`,
      '',
      `Included: ${included.length} log(s). Excluded (visibility: internal): ${excluded.length}.`,
      '',
    ];
    for (const l of included) {
      parts.push(`\n---\n\n<!-- source: ${logPath(l)} | author: ${l.author || '?'} | period: ${l.period || '?'} | status: ${l.status || '?'} -->\n`);
      parts.push(`# Log — ${l.author} — ${l.period}`, '');
      const keys = [...order.filter((k) => l.sections[k]), ...Object.keys(l.sections).filter((k) => !order.includes(k))];
      for (const k of keys) parts.push(`## ${titles.get(k) || k}`, '', l.sections[k], '');
    }
    return {
      input: parts.join('\n'),
      includedCount: included.length,
      excludedCount: excluded.length,
      drafts: included.filter((l) => l.status === 'draft').map(logPath),
    };
  }

  /* Fill the seeded compilations' input and counts from the seed logs at
     boot, so the demo's compile input can never drift from its logs. */
  for (const c of compilations) {
    try {
      const a = assemble(c.month);
      c.input = a.input;
      c.includedCount = a.includedCount;
      c.excludedCount = a.excludedCount;
    } catch { /* a seed month with no public logs stays as seeded */ }
  }

  return {
    mode: 'demo',

    async init() {
      current = persona();
      return { user: current, settings };
    },

    /* Instant sign-in as the seed admin — no popup, no account. */
    async signIn() {
      current = persona();
      return current;
    },

    async signOut() {
      current = null;
    },

    async getSettings() {
      return settings;
    },

    async saveSettings(s) {
      settings = normalizeSettings(s);
      return settings;
    },

    async listLogs() {
      return logs.map(logShape).sort(byPeriodDesc);
    },

    /* Same contract as the other adapters: {exists:true, path} when the
       log is already there and overwrite was not set — never a silent
       overwrite — and an error when the id belongs to another member. */
    async saveLog(log, { overwrite = false } = {}) {
      const me = requireUser();
      const author = String(log.author || me.name || '').trim();
      if (!author) throw new Error('author is required');
      if (!log.period) throw new Error('period is required');
      const sections = {};
      for (const [k, v] of Object.entries(log.sections || {})) {
        if (String(v || '').trim()) sections[k] = String(v).trim();
      }
      if (!Object.keys(sections).length) throw new Error('at least one section must have content');
      const id = `${log.period}-${slug(author)}`;
      const existing = logs.find((l) => logId(l) === id);
      if (existing) {
        if (existing.uid !== me.uid) throw new Error(`logs/${id} was filed by another member — pick a distinct author name`);
        if (!overwrite) return { exists: true, path: `logs/${id}` };
      }
      const rec = {
        uid: me.uid,
        author,
        role: String(log.role || 'Member').trim(),
        period: log.period,
        date: log.date || new Date().toISOString().slice(0, 10),
        status: log.status === 'draft' ? 'draft' : 'submitted',
        visibility: log.visibility === 'internal' ? 'internal' : 'public',
        sections,
      };
      if (existing) Object.assign(existing, rec);
      else logs.push(rec);
      return { saved: true, path: `logs/${id}` };
    },

    async listMembers() {
      return members.map((m) => ({ ...m }))
        .sort((a, b) => ((a.name || '') < (b.name || '') ? -1 : 1));
    },

    async setMemberRole(uid, role) {
      if (!['member', 'admin'].includes(role)) throw new Error('role must be member or admin');
      const m = members.find((x) => x.uid === uid);
      if (!m) throw new Error(`no member ${uid}`);
      m.role = role;
      return { uid, role };
    },

    async listCompilations() {
      return compilations
        .map((c) => ({ ...c, outputs: { ...(c.outputs || {}) } }))
        .sort((a, b) => (a.month < b.month ? 1 : -1));
    },

    async compile(month) {
      if (!/^\d{4}-\d{2}$/.test(String(month || ''))) throw new Error('month must look like 2026-07');
      const a = assemble(month);
      let comp = compilations.find((c) => c.month === month);
      if (!comp) {
        comp = { month, outputs: { newsletter: '', social: '', brief: '' } };
        compilations.push(comp);
      }
      // Merge semantics as in the Firebase adapter: status resets to
      // assembled; existing outputs and approvedBy stay on the record.
      Object.assign(comp, {
        status: 'assembled',
        input: a.input,
        includedCount: a.includedCount,
        excludedCount: a.excludedCount,
      });
      return {
        month,
        status: 'assembled',
        input: a.input,
        includedCount: a.includedCount,
        excludedCount: a.excludedCount,
        drafts: a.drafts,
      };
    },

    /* An APPROVED compilation is never downgraded silently: pass
       { force: true } to overwrite, which also clears approvedBy. */
    async saveCompilationOutputs(month, outputs, { force = false } = {}) {
      let comp = compilations.find((c) => c.month === month);
      const wasApproved = !!comp && comp.status === 'approved';
      if (wasApproved && !force) {
        const err = new Error(`compilations/${month} is already approved — saving new outputs resets it to drafted and clears the approval.`);
        err.code = 'compilation-approved';
        throw err;
      }
      if (!comp) {
        comp = { month };
        compilations.push(comp);
      }
      comp.outputs = {
        newsletter: outputs.newsletter || '',
        social: outputs.social || '',
        brief: outputs.brief || '',
      };
      comp.status = 'drafted';
      if (wasApproved) delete comp.approvedBy;
      return { saved: true, month };
    },

    async approveCompilation(month) {
      const me = requireUser();
      let comp = compilations.find((c) => c.month === month);
      if (!comp) {
        comp = { month, outputs: { newsletter: '', social: '', brief: '' } };
        compilations.push(comp);
      }
      comp.status = 'approved';
      comp.approvedBy = me.name || me.email;
      return { approved: true, month, approvedBy: comp.approvedBy };
    },

    /* Render the month's newsletter draft to email-safe HTML, client-side,
       via the shared newsletter/render.mjs. */
    async buildNewsletter(month) {
      const comp = compilations.find((c) => c.month === month);
      const markdown = comp && comp.outputs && comp.outputs.newsletter;
      if (!markdown) throw new Error(`no newsletter draft for ${month} — draft and save outputs first`);
      const renderUrl = (typeof window !== 'undefined' && window.PRESSROOM_RENDER_URL) || RENDER_URL;
      const { render } = await import(renderUrl);
      let tokensCss = '';
      try {
        const tokensUrl = (typeof window !== 'undefined' && window.PRESSROOM_TOKENS_URL) || TOKENS_URL;
        const res = await fetch(tokensUrl);
        if (res.ok) tokensCss = await res.text();
      } catch { /* tokens unavailable — render falls back to its defaults */ }
      const html = await render({ markdown, tokensCss, org: settings.org, month });
      return { html };
    },
  };
}
