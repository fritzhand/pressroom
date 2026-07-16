# Prompt — refine the brand skin against the real organization

`collateral/extract.mjs` gets `collateral/brand/tokens.css` about 80% right
mechanically; every uncertain judgment carries a `TODO(spot-check)` comment.
The last 20% — is that really the brand's accent, is the dark register
actually theirs — is judgment. This prompt packages that judgment pass for
an AI session (or a careful human) working in this repo. Replace
`<SITE-URL>` with the org's website before pasting.

---

Work through `collateral/brand/tokens.css` top to bottom. Two hard rules up
front:

- **Keep provenance.** For every colour and font you settle on, be ready to
  say exactly where it came from: a CSS value on the site, a sampled pixel
  of which element, an entry in the extraction report. "Why this colour?"
  is always answered with evidence, not taste.
- **Delete a `TODO(spot-check)` only when it is resolved**, and state the
  evidence (in the commit message or the final scorecard).

## 1. Put the site and the evidence side by side

Open the live site (<SITE-URL>) — homepage plus one or two inner pages —
next to the extractor's report (`collateral/brand/brand-report.json`, if
extraction produced one). If you cannot browse, ask for screenshots of the
homepage (top and footer) before changing any colour.

## 2. Resolve every `TODO(spot-check)`

The questions that matter, in the order they are usually wrong:

- **Is `--color-primary` the brand's real accent** — the colour of their
  logo, their buttons, the thing they would call "our colour" — and not a
  default link-blue, a framework stock swatch, or one random banner? If the
  sampled value is too light to hold tracked-uppercase labels on white,
  deepen it and keep the brighter original as `--color-primary-tint` for
  the dark register.
- **Do `--accent-2/3/4` come from the brand's actual supporting hues** — a
  secondary logo colour, an illustration palette, a recurring photo tone —
  not colours you would merely like them to have? If the brand genuinely
  has one colour, derive the support accents from it (deep/tint variants)
  rather than importing strangers.
- **Is the dark register (`--dark-bg/text/muted/border`, `--stage-bg/fg`)
  sampled from the site's own dark surfaces** — footer, hero, nav — rather
  than a generic near-black? The board stage should feel like their site at
  night, not like anyone's.
- **Should `--font-mono` be a real monospace or the brand's label face?**
  Look at how the site sets small uppercase labels, eyebrows, and nav
  items. If the brand has no mono, point `--font-mono` at that label face;
  a code-y brand that actually uses a mono keeps a mono.
- Sanity-check the rest: `--color-warning` (the `.tbd` marker) must read as
  amber and stay distinct from the brand accents; `--radius-*` and
  `--dot-radius` should echo the site's corner language; `--grid-line`
  should be barely-there on `--color-background`.

## 3. Replace placeholder assets

In `collateral/brand/assets/`: the real logo (pull the file from the site —
never redraw or restyle a logo), a light/white variant for the dark
register, and any cover photography in the brand's own subject matter and
lighting — not stock that merely matches the palette. Recompress everything:
~1600px long edge, quality ~70. If the fonts are licensed files, remember
they stay in this repo and off public hosting.

## 4. Verify the tokens contract is complete

Check `tokens.css` defines **every** variable in the contract list in
`CLAUDE.md` — a missing var breaks a component silently (transparent chip
dot, invisible accent), not loudly.

## 5. Walk the starter board — after this pass and after every future skin change

Open `collateral/starter/index.html`, walk every poster at 100%, in all
four formats, and check: chip dots show all four accents, `.card.feature`
has a visible wash, `.tbd` markers are loud, dark-register text is legible,
scrims hold headline contrast, the foot lockup reads on both registers.

## 6. Side-by-side check

The poster set next to the live site. The primary must match the site's
own, not a plausible neighbour; the dark register must feel like theirs.

## 7. Finish with an honest scorecard

- Colour calls made with **low confidence**, with the evidence for each.
- Every `TODO(spot-check)` you could not resolve, and why.
- Assets still placeholder or poor quality (blurry logo, wrong-lighting
  photo).
- Any contract variable you had to guess.

The skin is done when the scorecard is empty and the approver says so — do
not present it as finished before that.
