# Brand assets

Everything in this directory is a placeholder your organization replaces.

## The marks

- `mark-dark.svg` — dark-ink mark, used in the `.foot` lockup on **light**
  posters.
- `mark-light.svg` — light mark, used on **dark** (`.poster.dark`) and
  photo-scrim posters.

Both are an original Pressroom placeholder (three broadcast arcs radiating
from a point). Swap in your organization's mark, keeping both variants —
posters use whichever contrasts with their background. The foot lockup
renders marks at 64px tall with automatic width, so a roughly square
viewBox works best. Prefer SVG: the build inlines it losslessly as a data
URI, and it stays crisp at every export scale.

## Adding more assets

- Photography and other raster art for `.poster-bg` layers also lives here.
  Recompress before committing (about 1600px on the long edge, quality ~70)
  — assets are inlined into the standalone HTML, so size adds up fast.
- Reference assets from campaign HTML with relative paths
  (`../brand/assets/<file>`). `collateral/build.mjs` fails loudly if a
  reference cannot be resolved and inlined.
- Filenames are kebab-case, no spaces or parentheses.
- Self-hosted font binaries go in `../fonts/` (sibling directory), wired up
  by `@font-face` blocks at the top of `../tokens.css`.
