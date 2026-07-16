/* Pressroom TEAM adapter — Firebase Auth (Google popup) + Firestore.
   Loaded only when app/firebase-config.js exists. Uses the modular v10 SDK
   straight from the gstatic CDN: no bundler, no npm. Firestore model:

     settings/org           org + cadence + sections (admin-write)
     members/{uid}          { role: "member"|"admin", name, email }
     logs/{id}              { uid, author, role, period, date, status,
                              visibility, sections, createdAt }
     compilations/{month}   { status, input, outputs, includedCount,
                              excludedCount, approvedBy?, updatedAt }

   compile() assembles the input CLIENT-SIDE from Firestore logs with the
   same rules as the local server: visibility "internal" is excluded and
   counted, weekly periods map to months by the ISO-8601 Thursday rule. */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithPopup, signOut as fbSignOut, GoogleAuthProvider,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, getDocs, collection, query, where, orderBy,
  serverTimestamp, deleteField,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { normalizeSettings, DEFAULT_SETTINGS } from '../lib/defaults.js';
import { periodMonth, slug } from '../lib/period.js';

export function createBackend(firebaseConfig) {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);

  let current = null; // { uid, name, email, role } | null

  async function loadMember(user) {
    if (!user) return null;
    let snap = null;
    try {
      snap = await getDoc(doc(db, 'members', user.uid));
    } catch (e) {
      // Rules deployed before the members self-get rule deny reading
      // members/{self} until the doc exists. Treat permission-denied as
      // "no member doc yet" so the pending screen can render; rethrow
      // anything else (offline, misconfig) so it surfaces.
      if (e.code !== 'permission-denied') throw e;
    }
    const exists = !!(snap && snap.exists());
    return {
      uid: user.uid,
      name: exists ? (snap.data().name || user.displayName) : (user.displayName || user.email),
      email: user.email,
      // role is undefined until an admin (or the console bootstrap) adds
      // the members/{uid} doc — the UI shows a "pending" screen for that.
      role: exists ? snap.data().role : undefined,
    };
  }

  function requireUser() {
    if (!current) throw new Error('not signed in');
    return current;
  }

  const logShape = (id, d) => ({
    id,
    path: `logs/${id}`,
    uid: d.uid,
    author: d.author,
    role: d.role,
    period: d.period,
    date: d.date,
    status: d.status,
    visibility: d.visibility,
    sections: d.sections || {},
    month: periodMonth(d.period),
  });

  return {
    mode: 'firebase',

    async init() {
      const user = await new Promise((resolve) => {
        const off = onAuthStateChanged(auth, (u) => { off(); resolve(u); });
      });
      current = await loadMember(user);
      let settings = DEFAULT_SETTINGS;
      if (current && current.role) {
        try { settings = await this.getSettings(); }
        catch { /* rules refused (not a member yet) — keep defaults */ }
      }
      return { user: current, settings: normalizeSettings(settings) };
    },

    async signIn() {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      current = await loadMember(cred.user);
      return current;
    },

    async signOut() {
      await fbSignOut(auth);
      current = null;
    },

    async getSettings() {
      const snap = await getDoc(doc(db, 'settings', 'org'));
      return normalizeSettings(snap.exists() ? snap.data() : DEFAULT_SETTINGS);
    },

    async saveSettings(s) {
      const clean = normalizeSettings(s);
      await setDoc(doc(db, 'settings', 'org'), clean);
      return clean;
    },

    /* Members see all public logs plus their own internal ones; admins see
       everything. Two provably-rule-compliant queries, merged. */
    async listLogs() {
      const me = requireUser();
      const logsCol = collection(db, 'logs');
      const seen = new Map();
      const runs = me.role === 'admin'
        ? [query(logsCol, orderBy('createdAt', 'desc'))]
        : [
          query(logsCol, where('visibility', '==', 'public'), orderBy('createdAt', 'desc')),
          query(logsCol, where('uid', '==', me.uid), orderBy('createdAt', 'desc')),
        ];
      for (const q of runs) {
        const snap = await getDocs(q);
        snap.forEach((d) => seen.set(d.id, logShape(d.id, d.data())));
      }
      return [...seen.values()].sort((a, b) => (a.period < b.period ? 1 : a.period > b.period ? -1 : (a.author || '') < (b.author || '') ? -1 : 1));
    },

    /* Deterministic id <period>-<author-slug> gives natural overwrite
       semantics that mirror the local file layout. Never overwrites
       silently: returns {exists:true, path} unless overwrite is set. */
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
      const ref = doc(db, 'logs', id);
      const existing = await getDoc(ref);
      if (existing.exists()) {
        if (existing.data().uid !== me.uid) throw new Error(`logs/${id} was filed by another member — pick a distinct author name`);
        if (!overwrite) return { exists: true, path: `logs/${id}` };
      }
      await setDoc(ref, {
        uid: me.uid,
        author,
        role: String(log.role || 'Member').trim(),
        period: log.period,
        date: log.date || new Date().toISOString().slice(0, 10),
        status: log.status === 'draft' ? 'draft' : 'submitted',
        visibility: log.visibility === 'internal' ? 'internal' : 'public',
        sections,
        createdAt: existing.exists() ? existing.data().createdAt || serverTimestamp() : serverTimestamp(),
      });
      return { saved: true, path: `logs/${id}` };
    },

    async listMembers() {
      const snap = await getDocs(collection(db, 'members'));
      const out = [];
      snap.forEach((d) => out.push({ uid: d.id, ...d.data() }));
      return out.sort((a, b) => ((a.name || '') < (b.name || '') ? -1 : 1));
    },

    async setMemberRole(uid, role) {
      if (!['member', 'admin'].includes(role)) throw new Error('role must be member or admin');
      await setDoc(doc(db, 'members', uid), { role }, { merge: true });
      return { uid, role };
    },

    async listCompilations() {
      const snap = await getDocs(collection(db, 'compilations'));
      const out = [];
      snap.forEach((d) => out.push({ month: d.id, ...d.data() }));
      return out.sort((a, b) => (a.month < b.month ? 1 : -1));
    },

    /* Assemble the compile input from Firestore logs and store it on the
       compilations/{month} doc. Same exclusions as local mode. */
    async compile(month) {
      if (!/^\d{4}-\d{2}$/.test(String(month || ''))) throw new Error('month must look like 2026-07');
      const settings = await this.getSettings();
      const logs = await this.listLogs();
      const inMonth = logs.filter((l) => l.month === month);
      // Fail CLOSED: only exactly "public" (or absent, the documented
      // default) is included. Anything else — "internal", a typo, a
      // nonstandard value — is excluded and counted.
      const isPublic = (l) => l.visibility === 'public' || l.visibility == null || l.visibility === '';
      const included = inMonth.filter(isPublic);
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
        parts.push(`\n---\n\n<!-- source: ${l.path} | author: ${l.author || '?'} | period: ${l.period || '?'} | status: ${l.status || '?'} -->\n`);
        parts.push(`# Log — ${l.author} — ${l.period}`, '');
        const keys = [...order.filter((k) => l.sections[k]), ...Object.keys(l.sections).filter((k) => !order.includes(k))];
        for (const k of keys) parts.push(`## ${titles.get(k) || k}`, '', l.sections[k], '');
      }
      const input = parts.join('\n');

      const record = {
        status: 'assembled',
        input,
        includedCount: included.length,
        excludedCount: excluded.length,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'compilations', month), record, { merge: true });
      return {
        month,
        ...record,
        drafts: included.filter((l) => l.status === 'draft').map((l) => l.path),
      };
    },

    /* Saving outputs resets status to "drafted". An APPROVED compilation is
       never downgraded silently (mirrors cli/sync.mjs --force): pass
       { force: true } to overwrite, which also clears approvedBy. */
    async saveCompilationOutputs(month, outputs, { force = false } = {}) {
      const ref = doc(db, 'compilations', month);
      const existing = await getDoc(ref);
      const wasApproved = existing.exists() && existing.data().status === 'approved';
      if (wasApproved && !force) {
        const err = new Error(`compilations/${month} is already approved — saving new outputs resets it to drafted and clears the approval.`);
        err.code = 'compilation-approved';
        throw err;
      }
      await setDoc(ref, {
        outputs: {
          newsletter: outputs.newsletter || '',
          social: outputs.social || '',
          brief: outputs.brief || '',
        },
        status: 'drafted',
        ...(wasApproved ? { approvedBy: deleteField() } : {}),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      return { saved: true, month };
    },

    async approveCompilation(month) {
      const me = requireUser();
      await setDoc(doc(db, 'compilations', month), {
        status: 'approved',
        approvedBy: me.name || me.email,
        updatedAt: serverTimestamp(),
      }, { merge: true });
      return { approved: true, month, approvedBy: me.name || me.email };
    },

    /* buildNewsletter("2026-07") → { html }. A hosted site has no
       filesystem, so this renders CLIENT-SIDE: the saved newsletter draft
       comes off the compilations/{month} doc, the brand comes from the
       deployed /collateral/brand/tokens.css, and the renderer is the same
       runtime-agnostic newsletter/render.mjs the CLI uses (deployed by
       firebase.json on purpose — it is a string-building ESM with no
       node imports). */
    async buildNewsletter(month) {
      if (!/^\d{4}-\d{2}$/.test(String(month || ''))) throw new Error('month must look like 2026-07');
      const snap = await getDoc(doc(db, 'compilations', month));
      const markdown = snap.exists() ? String((snap.data().outputs || {}).newsletter || '') : '';
      if (!markdown.trim()) {
        throw new Error(`compilations/${month} has no saved newsletter draft yet — draft and save outputs first`);
      }
      let tokensCss = '';
      try {
        const res = await fetch('/collateral/brand/tokens.css');
        if (res.ok) tokensCss = await res.text();
      } catch { /* renderer falls back to its neutral defaults */ }
      let mod;
      try {
        mod = await import('/newsletter/render.mjs');
      } catch {
        throw new Error('could not load /newsletter/render.mjs — redeploy hosting from a checkout that includes the newsletter renderer');
      }
      if (typeof mod.render !== 'function') throw new Error('/newsletter/render.mjs does not export render()');
      const settings = await this.getSettings();
      const html = await mod.render({ markdown, tokensCss, org: settings.org, month });
      return { html };
    },
  };
}
