# Audience page: ring first again, the read kept short (2026-12-07)

Owner, 2026-12-07: the insight-first page (#645) "is really shit compared to before": the audience is out of
focus, nobody reads walls of text, and the order is off (followers and likes under the videos). Chosen:
**ring-first + short read** — the pre-#645 layout as the base, the #645 additions kept but compressed.

Supersedes the page part of `2026-12-06-audience-insight-first-design.md` §4. The overview (§5), Compare (§6),
the group sheet, faces (#647) and the thin-read rule (thin = no read) are unchanged.

## What was measured (gallery `own`, 2026-12-07)

| | before #645 | #645 |
|---|---|---|
| phone 390: ring starts at | 62 px, full size | ~880 px (below the first screen), 0.63 scale |
| text above the ring (phone) | none | ~620 px: 4-line summary, 5 chips, two whole texts |
| desk 1440: page height | 939 (two columns) | 1,295 (one 720 column) |
| Followers / Likes / Posts | 4 tiles under the account | inline under "Your videos Attila read"; Followers twice |

## The page

Phone order (every block a direct child of the body, `data-block`, a block with nothing to show not drawn):

1. **ring** — the full ring (286) on the stage card, as before #645. Under it, the read's **first sentence**
   as a caption (centred, 15/22, primary colour, at most 3 lines, `text-balance`). No caption without a read.
   A group's sheet open: the other wedges step back, the centre names the group (the full ring's own centre).
   No groups: the pale ring, and no groups block.
2. **identity** — face, title (`source.title`: Your account / Another creator / Described by you / the
   handle), its line (`source.line`: "TikTok · read 14 Aug · 12 videos"), "Used for new chats" when it is
   the default; at the right the page's More (Use for new chats, Rename, Read again, Disconnect/Delete). A
   read past `READ_STALE_DAYS` that can be read again also shows a "Read again" button under the lines. A
   description, cut at three lines with More, as before.
   *Review change:* More stays in this row (not the header): in the header a pushed phone would get a 44 px
   row holding only More. The round ↻ is not brought back: More already holds Read again.
3. **figures** — the 4 tiles (Followers, Likes, Posts, Usual views), those known. Not repeated anywhere.
4. **actions** — "Try a video on them →" (primary) and "Ideas for them" (secondary, only with what works) in
   one wrapping row: side by side when both fit, each full width when not. Measured: 213 + 152 + 8 = 373, so
   phones (a 358 body at 390) stack them; the desk's 432 column holds one row. Trimming the padding to fit
   375 would leave 2 px: not worth a layout that breaks on the next font change.
5. **groups** — "Who they are", whose viewers, 4 rows then "All 10". No ring inside it.
6. **texts** — one card: What works with them / What falls flat, each its first sentence and an inline More
   (as before #645), then **Interests** as chips. Drawn when any of the three has something.
7. **videos** — "Your videos Attila read", 3 rows, topics. No figures in it.

Desk (a body from 920): two columns without changing the DOM order (the pre-#645 floats): right 432 —
ring, actions, groups; left — identity, figures, texts, videos. Page width back to 1012.

Loading outline: ring, identity, figures, actions, groups — in the same columns.

## Removed (dead once the page changes)

The small ring (`RING_SCALE`, `Scaled`, `SmallRingCentre`, `SmallPaleRing`, `RingCard`'s `scale`), the read
card (`read-card.tsx`), the groups card's `lead` and its "No groups yet" state, the figures' `compact` row,
the videos card's `figures`, the page model's `facts`.

## Checks

Page tests rewritten to this order; the live layout at 320, 375, 768, 1440 on the gallery states own, other,
described, few, bare, not-default, group (the full ring's centre with "From other niches" measured against
the innermost dots), and the actions row measured where it wraps.
