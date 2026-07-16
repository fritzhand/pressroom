<!-- pressroom-meta
     compiled-from: 7
     approved-by: Priya Raman, 03-Jul-2026

     Fictional sample issue for Orbital Collective, the pressroom demo org.
     Every name, date, and figure below is invented for demonstration.
     It exercises the full markdown subset the newsletter renderer supports:
     sections, sub-labels, both list kinds, a pull-quote, links, emphasis,
     a divider, and a [TBD] marker.

     Render it:  node newsletter/build.mjs --sample [--out <path>]        -->

# The June 2026 update

June belonged to the ground station. After a spring of antenna builds and
receiver tests that mostly taught us what does not work, the station decoded
its first packet from the balloon payload on 14-Jun-2026 — and the club
spent the rest of the month learning what to do with a radio that suddenly
listens.

## Highlights

- On 14-Jun-2026 the home-built ground station decoded its first packet from
  the balloon payload: a 12-byte beacon sent from roughly 30 km up.
- The open workshop night ran twice and drew **eleven first-time visitors**
  across the two evenings, the most since the series started.
- The member logs behind this issue are archived on the
  [public site](https://orbital-collective.example.org).

## Progress

Three threads moved this month: the ground station reached its first working
end-to-end pass, the workshop series settled into a repeatable shape, and the
payload team closed out the last of the pre-flight checklist items.

### Ground station

Jordan Lee rebuilt the low-noise amplifier mount after the second failed
receive test, which turned out to be *the quietest, hardest part of the whole
chain*. With the mount stiffened and the connector reseated, the station held
a stable signal through the full 14-Jun-2026 pass.

### Workshop series

The June sessions followed one arc, from theory to hardware:

1. Antenna basics, 04-Jun-2026 — how a length of wire becomes an ear.
2. Receiver chains, 11-Jun-2026 — filters, amplifiers, and where noise hides.
3. Build night, 18-Jun-2026 — every attendee left with a working whip antenna.

## People and meetings

A visiting robotics group toured the lab on 20-Jun-2026 and stayed for the
build night that followed; two of them have since asked about membership.
The group's name is still being confirmed with their coordinator —
[TBD confirm the visiting group's name before publishing].

> Our home-built antenna heard a whisper from 30 km up.
>
> — Jordan Lee, from their 2026-W24 log

## Learned

The failure that mattered most was not in the radio-frequency chain at all.
Two weeks of dropped packets traced back to **one loose ground connector**
that every checklist had skipped because it looked too simple to fail. The
pre-flight list now starts with the boring parts.

---

## Coming up

- The July flight window opens on 18-Jul-2026, weather permitting; the
  payload is sealed and the checklist is frozen.
- Workshop nights continue on 02-Jul-2026 and 16-Jul-2026, same format:
  a short talk, then benches.
- The next issue compiles in early August from the July member logs.

Questions, corrections, and visitors are all welcome — reply to this update
or come by on a workshop night.
