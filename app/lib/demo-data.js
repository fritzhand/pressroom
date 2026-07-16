/* Pressroom DEMO seed data — Orbital Collective, a fictional community lab
   (telescope club meets hackerspace). Every person, number, and event in
   this file is invented for the demo. app/backends/demo.js loads it into
   memory; nothing here is ever written to disk or to a server.

   Shape notes:
   - settings mirrors pressroom.config.json (org + cadence + sections),
     reusing DEFAULT_SECTIONS so the demo never drifts from the shipped
     defaults.
   - members mirror the Firestore members/{uid} docs. Exactly one admin —
     Mara Voss — who is also the instant sign-in persona in demo mode.
   - logs mirror the Firestore log fields minus id/path (the adapter
     derives id = "<period>-<author-slug>"). Eight logs across three
     weekly periods (2026-W23..W25, all mapping to month 2026-06 by the
     ISO Thursday rule). Exactly ONE log is visibility: internal — it
     exists to prove the exclusion path: compile counts it and keeps its
     content out of every output.
   - compilations seed one approved month (2026-06). `input`,
     `includedCount`, and `excludedCount` are left empty here on purpose:
     the demo adapter reassembles them from the logs above at boot, so
     the compile input can never drift from the seed logs. */

import { DEFAULT_SECTIONS } from './defaults.js';

const SETTINGS = {
  org: {
    name: 'Orbital Collective',
    tagline: 'A community lab for people who build things together',
    website: 'https://orbital-collective.example.org',
  },
  cadence: 'weekly',
  sections: DEFAULT_SECTIONS,
};

const MEMBERS = [
  { uid: 'demo-mara', name: 'Mara Voss', email: 'mara@orbital-collective.example.org', role: 'admin' },
  { uid: 'demo-dev', name: 'Dev Chandran', email: 'dev@orbital-collective.example.org', role: 'member' },
  { uid: 'demo-iris', name: 'Iris Kowalczyk', email: 'iris@orbital-collective.example.org', role: 'member' },
];

const LOGS = [
  /* ── 2026-W23 (01-Jun-2026 to 07-Jun-2026) ─────────────────────────── */
  {
    uid: 'demo-mara',
    author: 'Mara Voss',
    role: 'Lead',
    period: '2026-W23',
    date: '2026-06-07',
    status: 'submitted',
    visibility: 'public',
    sections: {
      highlights: 'The refurbished 8-inch Dobsonian saw first light from the workshop roof: Saturn, rings and all, through an eyepiece we reground ourselves.',
      progress: 'Mirror cell rebuild finished; collimation holds after transport up the stairwell. Roof access checklist written and taped to the door.',
      people: 'Six visitors from the Tuesday electronics meetup stayed for the roof session.',
      upcoming: 'Open night on 19-Jun-2026 — still need two volunteers for the door rota.',
      publicLine: 'A telescope that spent a decade in a garage showed us Saturn this week.',
    },
  },
  {
    uid: 'demo-dev',
    author: 'Dev Chandran',
    role: 'Member',
    period: '2026-W23',
    date: '2026-06-07',
    status: 'submitted',
    visibility: 'public',
    sections: {
      highlights: 'The receive chain heard its first clean weather-satellite pass — audio only, but unmistakable.',
      progress: 'Second revision of the low-noise amplifier board soldered and tested; the ground-plane fix killed the oscillation from rev one.',
      learned: 'Ground planes are not optional. The first board taught me that twice.',
      publicLine: 'Our home-built roof antenna can now hear weather satellites passing overhead.',
    },
  },
  {
    uid: 'demo-iris',
    author: 'Iris Kowalczyk',
    role: 'Member',
    period: '2026-W23',
    date: '2026-06-06',
    status: 'submitted',
    visibility: 'public',
    sections: {
      progress: 'Laser cutter exhaust rerouted; cut quality on 3 mm plywood is back to clean edges.',
      people: 'Ran the beginners soldering evening: nine people came, eight left with a working blinky badge.',
      upcoming: 'Sketching a PCB design workshop for July.',
    },
  },

  /* ── 2026-W24 (08-Jun-2026 to 14-Jun-2026) ─────────────────────────── */
  {
    uid: 'demo-mara',
    author: 'Mara Voss',
    role: 'Lead',
    period: '2026-W24',
    date: '2026-06-14',
    status: 'submitted',
    visibility: 'public',
    sections: {
      highlights: 'Open night is locked in: 19-Jun-2026, doors 20:00, roof from 21:30 weather permitting.',
      progress: 'Visitor safety briefing written; June sky maps printed and laminated.',
      people: 'Met the city planetarium education officer about co-hosting a school visit in the autumn.',
      publicLine: 'Open night is on 19-Jun-2026 — bring a jacket, the roof gets cold.',
    },
  },
  /* The one internal log. Its content must never appear in a compile
     input, newsletter, social post, or brief — only in the excluded
     count. If you can read the grant details anywhere downstream, the
     exclusion path is broken. */
  {
    uid: 'demo-dev',
    author: 'Dev Chandran',
    role: 'Member',
    period: '2026-W24',
    date: '2026-06-13',
    status: 'submitted',
    visibility: 'internal',
    sections: {
      highlights: 'Equipment grant application drafted — spectrometer build plus roof weatherproofing.',
      progress: 'Budget sheet finalized with the committee; figures stay off the public feed until the application is submitted on 30-Jun-2026.',
      learned: 'Grant portals strip paragraph breaks. Write plain, short lines.',
    },
  },

  /* ── 2026-W25 (15-Jun-2026 to 21-Jun-2026) ─────────────────────────── */
  {
    uid: 'demo-mara',
    author: 'Mara Voss',
    role: 'Lead',
    period: '2026-W25',
    date: '2026-06-21',
    status: 'submitted',
    visibility: 'public',
    sections: {
      highlights: 'Open night happened: 41 visitors counted at the door, clear sky until midnight, and a queue at the Dobsonian all evening.',
      people: 'Three visitors asked about membership; two joined the mailing list on the spot.',
      learned: 'A queue marshal matters more than a second telescope.',
      publicLine: 'Forty-one neighbours queued on our roof to see the Moon up close.',
    },
  },
  {
    uid: 'demo-dev',
    author: 'Dev Chandran',
    role: 'Member',
    period: '2026-W25',
    date: '2026-06-21',
    status: 'submitted',
    visibility: 'public',
    sections: {
      highlights: 'First full satellite image decoded end to end on 20-Jun-2026: one pass, one picture of clouds over the coast.',
      progress: 'Wrote the pass-scheduling script; the ground station now records passes unattended.',
      upcoming: 'Automatic image posting to the club feed, after human review.',
      publicLine: 'We decoded our first picture from orbit with an antenna built on the workshop bench.',
    },
  },
  /* Still marked draft — compile includes it but flags it, which is the
     behaviour the demo should show. */
  {
    uid: 'demo-iris',
    author: 'Iris Kowalczyk',
    role: 'Member',
    period: '2026-W25',
    date: '2026-06-20',
    status: 'draft',
    visibility: 'public',
    sections: {
      progress: 'PCB workshop materials half-written; ordered ten practice boards.',
      upcoming: 'PCB design workshop on the first two Saturdays of July — dates to confirm with the calendar.',
    },
  },
];

/* ── Compiled month 2026-06: approved outputs ─────────────────────────
   Every fact below traces to a public log above; the internal grant log
   is represented only by the excluded count. */

const NEWSLETTER = `<!-- compiled-from: 7 happenings -->
<!-- approved-by: Mara Voss -->

June was the month the roof earned its keep: first light for a rescued telescope, a first picture from orbit, and forty-one neighbours queueing under a clear sky.

## First light, twice

The donated 8-inch Dobsonian is alive. After the mirror-cell rebuild and a reground eyepiece, it showed us Saturn from the workshop roof in the first week of June — and it held collimation after transport, which was the part we were worried about.

Two weeks later the ground station matched it. Dev's second-revision low-noise amplifier fixed the oscillation that haunted the first board, and on 20-Jun-2026 the receive chain decoded a full weather-satellite image end to end: one pass, one picture of clouds over the coast. The pass-scheduling script now records satellites unattended.

> Forty-one neighbours queued on our roof to see the Moon up close.

## Open night, 19-Jun-2026

The June open night filled the roof: 41 visitors counted at the door, clear sky until midnight, and a queue at the Dobsonian all evening. Three visitors asked about membership and two joined the mailing list on the spot. Lesson recorded for next time: a queue marshal matters more than a second telescope.

---

## Workshop floor

The laser cutter exhaust was rerouted and cut quality on 3 mm plywood is back to clean edges. The beginners soldering evening drew nine people; eight left with a working blinky badge, which is a respectable yield for first-time soldering.

## Coming up in July

- PCB design workshop on the first two Saturdays of July — materials in progress, dates to be confirmed.
- Automatic posting of decoded satellite images to the club feed, after human review.
- Follow-up with the city planetarium education officer about a school visit in the autumn.
`;

const SOCIAL = `A telescope that spent a decade in a garage showed 41 neighbours the Moon this month — from our own roof.

Same June: the home-built ground station decoded its first weather-satellite image, and eight first-time solderers went home with a working badge.

That is Orbital Collective in one month. Come by on a Tuesday evening and see for yourself.
`;

const BRIEF = `# Collateral brief — 2026-06

Poster-worthy facts with sources. Formats and recipes per docs/components.md.

1. The big number — 41 visitors at open night.
   Format: default 4:5. Recipe: stat block ("41") + support line + org foot.
   Source: Mara Voss, 2026-W25.

2. Quote card — "A telescope that spent a decade in a garage showed us Saturn this week."
   Format: .sq 1:1. Recipe: pull-quote + attribution line.
   Source: Mara Voss, 2026-W23 public line.

3. First picture from orbit — the ground station's first decoded weather-satellite image.
   Format: .story 9:16. Recipe: dark register, image slot [TBD: decoded image, needs an export from Dev], caption + date 20-Jun-2026.
   Source: Dev Chandran, 2026-W25.

4. July workshops strip — PCB design workshop, first two Saturdays of July.
   Format: .wide 16:9. Recipe: few big blocks, dates + one-line pitch per block.
   Source: Iris Kowalczyk, 2026-W25 (log still marked draft — confirm dates before export).
`;

const COMPILATIONS = [
  {
    month: '2026-06',
    status: 'approved',
    approvedBy: 'Mara Voss',
    updatedAt: '2026-07-02',
    input: '', // reassembled from LOGS by the demo adapter at boot
    includedCount: 0, // recomputed at boot
    excludedCount: 0, // recomputed at boot
    outputs: { newsletter: NEWSLETTER, social: SOCIAL, brief: BRIEF },
  },
];

export const DEMO = {
  settings: SETTINGS,
  members: MEMBERS,
  logs: LOGS,
  compilations: COMPILATIONS,
};
