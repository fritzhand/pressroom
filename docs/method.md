# The method

pressroom packages a way of publishing, not just a set of scripts. This page
explains the ideas the system is built on, in enough detail that you could
re-derive it from scratch. It has two halves: the **pipeline** (how content
gets made and trusted) and the **brand** (how it gets dressed). Both halves
were proven in real organizational use before being generalized into this
repo.

## Part one — the pipeline

### 1. A ten-minute log beats quarterly heroics

The default failure mode of organizational storytelling is archaeology: once
a quarter, someone senior sits down to reconstruct three months from memory,
calendar entries, and chat scrollback. It is slow, it drops most of what
actually happened, and it demands a hero effort nobody can sustain — so the
third issue is late and the fourth never ships.

A short periodic log inverts every one of those properties:

- **Recall is cheap when it is fresh.** Five to fifteen minutes at the end
  of a week captures details that are unrecoverable a quarter later — the
  visitor's name, the number that moved, the sentence someone said.
- **The load is distributed.** Ten people writing ten minutes each replaces
  one person writing for two days. No single point of failure, no hero.
- **The person who did the work writes the line.** The `publicLine` section
  ("One line for the public") exists because the best sentence about a piece
  of work is almost always the author's own. The compile step quotes it; it
  does not manufacture it.
- **Compilation becomes selection, not invention.** When the raw material
  exists, drafting a newsletter means choosing and arranging. Nobody has to
  make anything up — which is the only reason a "no invented facts" rule is
  enforceable at all.

The sections are deliberately few and deliberately human — highlights,
progress, people, the thing you learned, what is coming up, one line for the
public. A log that takes more than fifteen minutes is a log that stops
getting written.

### 2. Compile from source — never hand-patch

`compilations/<month>/compile-input.md` is **generated**: the month's public
logs, concatenated with per-file provenance headers. It is never edited. If
a fact is wrong, the correction goes into the log (or the knowledge base),
and the compilation is regenerated.

Why be strict about this:

- **Two conflicting versions must never exist.** The moment someone patches
  a compiled draft directly, the pipeline has two sources of truth, and every
  future compile silently resurrects the error.
- **Provenance stays intact.** Every claim in an output traces to a log line
  or a knowledge-base entry, so "where did this number come from?" always
  has an answer. That is what lets an approver sign off in minutes.
- **The same rule already governs the build artifacts.** Standalone HTML,
  PNGs, and PDFs are regenerated, never edited; treating compiled text the
  same way is one discipline, not two.

The knowledge base carries the slow-moving facts (names, figures, program
descriptions) with explicit trust tags — `[SOURCE OF TRUTH]` versus
`[NEEDS VERIFICATION]` — and each fact lives in exactly one file, because
figure drift across duplicated files is the known failure mode.

### 3. One approver

Publishing rhythms die in committee. pressroom's answer is a single named
approver and a `notes.md` designed to make their job a ten-minute read: what
was excluded and why, every figure that could not be verified, and the open
questions. The approver reads the notes, spot-checks the drafts, and signs
off — recorded in `notes.md`.

This is not about hierarchy; it is about cadence. A rhythm of twelve good
issues a year beats four perfect ones, and the only way to keep the rhythm
is to make approval cheap, bounded, and one person's clear responsibility.

### 4. Public/internal is a property of the source

A member marks a log `visibility: internal` at filing time — the moment they
best know what should not leave the building. Internal logs never enter a
compile output, and every exclusion is **counted**, so the approver can see
that redaction happened without seeing what was redacted. Redaction applied
at the source is one decision made once; redaction applied at edit time is a
decision someone has to remember to re-make in every draft.

## Part two — the brand

### 5. Sample the real design system — don't reinvent it

The single highest-leverage move is refusing to design a palette. An
organization already has one: it is on their website, specified to the hex
digit. `collateral/extract.mjs` pulls the exact values — the custom-property
palette or the most-used hexes, the actual webfont, the real logo file — and
writes them into a skin.

Why sampling beats guessing:

- **Recognition is instant.** When the poster's accent is *the* accent from
  the site header and the headings are set in *the* site face, the audience
  reads the output as "from the organization" before a single word lands. A
  near-miss palette reads as a vendor template wearing the org's name.
- **Guessing produces committee colours.** Eyeballing "their blue" yields a
  plausible blue that argues with every screenshot and logo you place next
  to it. Sampling makes that entire class of error impossible.
- **The site already did the hard work.** Someone chose that palette to
  survive on white backgrounds, at small sizes, next to photography.
  Inheriting the choices inherits the testing.

One honest caveat: a hex value that works at 16px on a website may not work
as a 90px display numeral or a tracked-uppercase label. Sampling gets you
the right *family*; the spot-check (idea 8) confirms each value in its new
role.

### 6. Tokens are the only brand surface

The engine in `collateral/shared/` ships **zero brand values** — no colours,
no font names, no logo paths. Everything brand-specific lives in one file,
`collateral/brand/tokens.css`: a fixed contract of CSS custom properties
(the full list is in [CLAUDE.md](../CLAUDE.md)) plus any `@font-face`
blocks.

The consequences are what make the system portable:

- **A new organization never touches the engine.** Re-skinning pressroom is
  writing one `tokens.css`; the components, the four formats, and the export
  pipeline are inherited untouched.
- **The skin is reviewable in one screen.** A designer (or an AI) can audit
  the entire brand encoding — palette, dark register, accents, type stack,
  radii — in a single small file, each value commented with where on the
  site it came from.
- **The contract is enforceable.** Every skin defines the same complete set
  of variables, so a component written against the contract renders
  correctly under every skin, including ones that don't exist yet. The flip
  side: a missing variable breaks a component *silently*, which is why the
  starter-board walk after any skin change is non-negotiable.

A useful subtlety: the contract's *roles* are flexible. `--font-mono` styles
the tracked-uppercase label register, but if the brand has no monospace,
the skin points it at whatever face the site uses for its own small labels —
the role survives, the face adapts.

### 7. A component vocabulary, not freeform HTML

Posters are composed from a fixed set of classes defined in
`collateral/shared/collateral.css` — kickers, ledes, chip rows, step lists,
card grids, stat tiles, CTA blocks, the brand foot (full catalog:
[components.md](components.md)) — on four fixed canvases (4:5, 1:1, 9:16,
16:9). Authoring a poster means choosing components and writing content into
them, not writing CSS.

- **Every campaign stays on-system.** A freeform poster drifts: a one-off
  font size here, a hand-picked grey there, and by poster twelve the
  campaign has three design systems. Components consume tokens, so
  consistency is structural rather than disciplinary.
- **Posters become portable across brands.** A `.stats` row built for one
  org re-renders correctly under any other skin. Campaign N is often
  campaign N-1's structure with new content.
- **The vocabulary is allowed to grow** — but only in `shared/`, only when a
  component is *genuinely missing*, and only built from tokens. Signature
  one-offs belong to the skin instead (the "skin extras" pattern in
  components.md).

The canvases are fixed pixel geometry because the outputs are fixed pixel
media: a 1080x1350 feed image, a 1080x1920 story. Responsive units on a
poster would make the export dimensions lie, so the type scale is fixed px
and per-poster tuning happens through inline spacing, never new sizes.

### 8. The loop: spot-check by eye, `.tbd` for facts

Extraction produces a first draft, not a finished skin. The design step is a
tight loop: open the starter board next to the live site, walk every poster
at 100%, edit `tokens.css`, reload. The generated skin carries
`TODO(spot-check)` comments on exactly the values that most often need
judgment — the primary that is too dusty on white, the dark register that
reads grey instead of ink, the wrong label face. Treat them as the
checklist; delete each one as you confirm or correct the value with
evidence. The guided version of this pass is
[prompts/refine-skin.md](../prompts/refine-skin.md).

The same loop applies to facts. Any number or claim not present in a log,
the knowledge base, or the user's own words gets marked *at authoring time*
— `<span class="tbd">TBD …</span>` in posters, `[TBD]` in markdown — while
you still remember it is unverified. It renders loud so no draft can pass as
final, and grepping for the markers is the pre-publish audit.

## The design rules, and why

These are baked into the engine and the docs rather than left to taste:

- **No invented numbers, no overstated claims.** Output in the org's own
  brand *looks* authoritative, which raises the cost of being wrong in it.
  Unknowns wear the `.tbd` marker; real numbers cite real log lines.
- **No emoji, no gradients on type, no decorative shadows, no pill CTAs.**
  These are the tells of template graphics, and they date fast. Their
  absence is most of what makes the output read as designed rather than
  generated.
- **Depth comes from borders and one ink "dark register".** Flat surfaces
  separated by hairline borders, with a single dark tone doing the heavy
  contrast, keeps the system calm and survives compression on every social
  platform.
- **Two type registers, used consistently.** The display face carries
  headlines and card headings; tracked-uppercase labels in the primary
  accent carry structure. Hierarchy comes from role, not from improvised
  sizes.
- **The canvas contract is inviolable.** Posters live on fixed-pixel
  canvases with a fixed px type scale. A hardcoded new size breaks the
  system's rhythm; a responsive unit breaks the export geometry.
