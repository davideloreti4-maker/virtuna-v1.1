# Loading states and card depth, old look vs new: design

Owner request, 2026-12-05: test, verify and improve every loading animation and state; compare the old
look's skill cards and simulation tab with the new look's for what to add back. Audit page (captures,
gap tables, proposals): https://claude.ai/artifact/XmeDbse7VPpx8wpdbtHeyy. Owner picked batches A and B
(nothing that touches a ruling). Batch C is open: see the end.

## Where the old look is archived

- `~/virtuna-v1.1/.scratch/audit-2026-11-16/` (78 shots of the real app, two days before the new-look
  ruling, with timed loading for a sim run, a typed hooks run and a remix) and
  `~/virtuna-v1.1/.scratch/walk-2026-10-21/` (28, one per page). Gitignored: that folder is the only copy
  on disk. Its Engagement and Audience tab shots are copies of the Brain tab.
- All 238 captures (those, plus today's old-look `/dev/cards` gallery at full length, every Read state,
  a real `/analyze` Read, and the new look's `/dev/answers`, `/dev/result` and real pages) are files of
  the audit page above. Owner: page plus `.scratch` is enough; nothing committed.

## What the audit found (the parts this change acts on)

- The shared `.skeleton-shimmer` is cream literals made for charcoal. Under the light new look it is
  1 to 3 colour units off the page: the shell's first paint (AuthGuard), every thread open and the two
  route fallbacks were blank to the eye.
- `/home/loading.tsx` and `(app)/loading.tsx` ignore the flag (old home, dashboard grid). `/profile`,
  `/earn`, `/simulation/[id]`, `/simulation/hook/…` and `/edit/[id]` have no loading file, so they drew
  that grid, then their own placeholder.
- Every new-look page placeholder stood still; only the thread outline had its slow light.
- The sidebar's Recent popped in from nothing; the account said "Account" and "?" while loading.
- `input-request` fields (the legacy renderer, kept in the new thread) drew the legacy spine: a coral
  dot and cream lines invisible on light.
- The running simulation received `source` (author, views), `roster` and `filmstrip_plan` and drew
  only the cover; its sentence card stayed empty.
- The account read's stream sends its two real phases and the profile and covers; the composer passed
  neither to the run (either look).
- A link-run video card showed a grey tile though the post's cover is on the stream.
- Card actions dropped with no written decision: remix Copy, the link to the original and the
  cover-only source row, Save on script and remix and account, account video links, idea proof, and
  idea → hooks.

## Rulings kept

No counting clock during a wait; no stage that does not happen ("Simulating your audience" on a
generation); no score, band, confidence or "usual" on the result page; no handle, number or link in the
thread's evidence row; accent none; flag off renders as before; legacy screens are not patched to look
right inside the flag (seams with a legacy default instead).

## What changed

**A · broken waits**
1. `[data-look="next"] .skeleton-shimmer`: the sunken token with a light from the ink, both themes;
   still under reduced motion. Legacy rule untouched (guard: `new-look-skeleton-tone.test.ts`).
2. `AuthGuard` takes an optional `fallback`; the new shell passes `NextShellSkeleton`
   (`shell/shell-ghosts.tsx`): the sidebar in its own tone and width (the rail below 1100px), its rows
   as ghosts, the page empty. No fallback = the legacy skeleton, as before.
3. Route fallbacks: `(app)/loading.tsx` and `home/loading.tsx` draw nothing in the new look; `/profile`,
   `/earn` and `/simulation/[id]` get loading files that draw the screen's own placeholder
   (`YouLoading`, `EarnLoading`, `ResultPage` loading), so each route has one loading look.
4. The slow light (`.ghost-bar`) on the placeholders of Profile, Earn, Library, Settings, Audience,
   New audience and Discover (videos, collection, creator, video, pull). The result page uses its own
   `result-*` keyframes behind `motion-safe:` (its motion guard): the loading frame's tile gets the
   running screen's sweep and its strip seven shimmering tiles (`ShimmerBox` in `first-block.tsx`); the
   hook result's three empty cards get shimmering boxes where the text, gauge, ring and rows will be.
5. Sidebar: ghost rows for Recent while the list loads, a ghost name and empty picture while the
   profile loads (`isLoading`, so a failed load still falls back to "Account").
6. Field waits: `FieldWait` (`thread/field-wait.tsx`) draws the legacy spine unless a
   `FieldWaitContext` says otherwise; the new thread sets it to its status line and evidence row, with
   `fieldWaitWords` (a remix or explore run's own words, else the stage's own creator-facing name).
7. `<Spinner>` stands still under reduced motion in the new look (`next:motion-reduce:animate-none`);
   legacy unchanged (it still spins: a legacy bug left for its own change).

**B · data already on the wire**
1. Running simulation: `RunProgress` keeps `post` (handle, views) and `scenes` (`filmstrip_plan`). The
   sentence card (a card under the first on a phone) says "Reading @handle · 12.4M views" for a link,
   then "Who is watching" with the roster by the Audience panel's group names, fading in once, ghost
   pills until the roster lands. Who is in the run, never how they react. The strip draws as many
   tiles as the plan names from the start.
2. Account read: the composer passes its stages and evidence in the new look only; `statusWords` says
   "Finding your profile" / "Reading your recent posts"; `outlineOf("account")` draws the card's
   outline: the who row (real picture, handle and followers once the profile lands, kept after the
   posts' evidence replaces it), the posts' covers under "Your recent posts", the two groups as bars.
3. Video run card: a link run shows the post's cover (else its first frame) from the run's evidence.
4. Restored actions (new look only): remix Copy hook, source row links to the original
   (`outboundUrl`: http(s) or same-site paths only), the cover-only source row, Save on remix, script
   and account read, account video rows link out, the idea sheet's "Proven" row and a quiet
   "Write hooks" that sends "Write hooks for idea N." with the hooks skill and the idea as its card.

Dev pages: `/dev/result` takes `handle`, `views`, `groups=1`, `scenes`; `/dev/answers` gains `wa` and
`wap` (the account wait before and after its evidence) and shows Save / Write hooks / the idea's proof.

## Batch C: the owner's call, not built

1. "Took 0:32" under a landed answer (no clock during the wait).
2. The video craft read (what works, what doesn't, the director's fixes with frames) in a sheet, no
   score. Its fixes come from the Apollo grader whose score swung 29 to 82 on one clip.
3. A new-look composed card for chat, and stop hiding the chat's prose next to one
   (`answer-parts.ts:60`).
4. On the result page: the words spoken at the moment viewers left (`verbatim`), and copyable hook
   rewrites (`variants.apollo.rewrites`).

Also seen, not acted on: on run `8QBkt3UapnoJ` the old Read says finish rate 0% / retention 20 and the
new page says 843 of 1,000 watched to the end (attention curve vs scene-leave count). Engine-accuracy
track.
