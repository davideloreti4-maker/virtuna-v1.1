# Remix page — design (2026-12-11)

**Status:** direction approved by the owner on screenshots (variant **C**, `/dev/remix?v=c`); this spec was then
self-reviewed and improved on his word ("review and improve then handoff after for execution"). Nothing here is
built for production yet. Reference build of the look: `src/components/remix-page/variant-c/` (dev-only, uncommitted
in `~/virtuna-skill-cards-b`, copied to `~/virtuna-worktree-archive/remix-page-design-2026-12-11/`).

## Why

Remix (and simulation) are the product's core mechanics. Three remix designs approved in words were rejected on
sight (12-10 → 12-11: card grammar + panel, PR B's sheets, the "artifact model"); then a cinematic TikTok-story
sketch was rejected as "not our platform or style"; then variant B (the simulation page's frame with the remix in a
tab) as "1:1 with a remix part". The owner picked **C**: a page dedicated to the remix, built from the simulation
result page's own parts.

## Owner rulings that bind (2026-12-11 unless dated)

- Style anchor = the simulation result page (`src/components/result/`); the remix page is its sibling, never a TikTok
  story look, never type laid over the video.
- The page is dedicated to the remix. The audience verdict is ONE compact card that links to the full simulation.
- Every number appears once on the page (he noticed the simulation page repeats its end number: score, "457 of
  1,000", Finish; that page gets its own pass).
- Easy to read on phone and desktop is the first bar: reading text ≥ 15px (your line 18px), labels 13–14px, no
  reading text under 4.5:1, two greys at most.
- Monochrome; the coral (`--color-below`) only ever means "who left". No em dashes, no arrows in buttons, plain words.
- A remix copies the original ~1:1 and swaps the subject (`remix-is-a-1to1-copy.md`).
- Projected never claims measured; no audience number goes live before he has looked at test-run numbers
  (`retention-groups-of-100.md`); measure repeat runs of one file before showing a score
  (`video-headline-is-ten-viewers.md`).
- Phone = Claude iOS chrome, desktop = Claude desktop chrome (`ui-language-per-platform-2026-12-10.md`).
- Commit / push / PR / merge only on his word; a normal commit in this repo auto-pushes to a PUBLIC remote.

## 1. Where it lives

- **Page:** `/remix/[blueprintId]` (version in `?v=0|1|2`, default the card's `blueprintVariant`), new look only,
  signed in, owner-only (RLS: the blueprint's `user_id`). Desktop: the shell's sidebar + the result page's header
  (back + title "Remix of @handle"). Phone: a pushed page with the Claude iOS top bar, like `/simulation/[id]`.
- **Entry:** the remix card in the thread becomes a **pointer card**: the original's still, "Remix of @handle",
  "39.8M views" (as the proof holds it), the first line of your version, and an Open button (`#740`'s card grammar
  if #740 merges first, else main's card frame). It opens the page on phone and desktop. No sheet, no side panel, no
  dialog for remix anymore.
- **Versions:** a run writes up to 3 versions (`script[0..2]`, card pager `p11b`). The page's main card has a quiet
  switcher in its header ("Version 1 of 3", previous / next). Each version has its own lines, shots and verdict.
- **Old local work:** PR B's remix sheet and the artifact model (`c660c7d0c`, `c2050eb3d`, branch
  `snapshot/remix-docs-artifact-1211`) are not carried. Carry only their real bug fix: re-read the beats after the
  chat's `revise_remix` (`use-blueprint-beats.ts` at `c2050eb3d`: re-reads on `RemixRefreshContext`'s counter).

## 2. The page (variant C, finished)

Layout = the result page's frame: desktop `WideFrame`-like grid (video tile left, sticky; cards right, 980 grid,
372/588 columns), phone `PHONE_COLUMN` with the video card on top. Reuse `src/components/result/` constants and
components read-only; copy classes where a component is tied to `VideoModel`.

1. **Video card.** The original in the result's 9:16 tile, silent, looping, the result's play mark. Under it, in the
   `UNDER_LINE` style: "39.8M views on @tom's original" (views only from the run's proof; likes once data fix 5.6
   lands, in the same line: "39.8M views, 2.4M likes").
   Media: the beat clips (silent, ≤ 4 s from each beat's start) played beat by beat, else the beat's still. The app
   never holds the original's full file or its sound. "Watch with sound" = a small text link that opens the post on
   its platform (new tab); the in-card embed is out of scope.
2. **Main card: the remix.** Header row: label "Why it went viral" left, "Remixed for <madeFor>" right (from
   `whoItsFor`, trimmed to a short noun phrase by the runner, data fix 5.7), the version switcher under it when
   there is more than one version. Then the whole-video line at 22px (`sourceDecode.whyPlain`, one sentence; when a run has none, the line is left out, never filled from the longer decode prose).
   Then ONE row per beat:
   - the original's still for the beat (56×100, the strip-tile radius) with "0:00–0:04" under it;
   - the beat name (ink) and its `why` (secondary, one plain sentence, data fix 5.1);
   - label column (13px, quiet): **@handle** their line (secondary; "Same words" when identical to yours),
     **You** your line (ink, 18px; changed words on the soft fill `bg-active`, word diff), **Swap** (only when the
     beat swaps a thing: "Diapers for a raw onion"), **Shot**.
   - Silent beats: the on-screen text stands in for the line ("On screen: DAMN"); never an empty "You" line.
   - The current beat (video playhead) is marked lightly: ink outline on the still. Non-current names stay ink
     (variant C's grey names read as disabled). Tap a row = play from that beat.
   - Phone: the pinned mini player (variant C's) stays: still/clip + beat name + beat progress, under the top bar.
3. **Verdict card (compact).** "Your audience"; "**47** of 100 watch yours to the end" (number style, 30px count);
   "**41** for @tom's original" (quieter); "Projected for your audience, before you film."; a row link "See how your
   audience reacts" (opens the simulation of this version's script, section 4); actions **Film it** (primary; opens
   the shoot plan, today's "How to film it" content, as a sheet on phone / dialog on desktop until a filming mode
   exists) and **Script it** (secondary; the existing script handoff with this version). No curve, no per-beat grid.
   Before the verdict exists: the card shows only the actions and a quiet "Your audience is still reacting" line
   while it runs, or nothing when the verdict is off (flag, section 4).
4. Every number once: views once, each verdict number once, times only in the rows (the page title is
   "Remix of @handle", no duration).

## 3. Live run: the wow is the wait

The remix run takes ~2 minutes. Instead of a spinner, the page fills in in the order the pipeline delivers:

| when (measured on 2 runs) | what lands | on the page |
|---|---|---|
| ~20 s (actor return) | cover, handle, views, duration | video card + caption |
| ~30 s (frame job) | stills | the beat rows' stills, names greyed until the decode |
| ~40 s (decode done) | beats, per-beat `why`, whyPlain | rows get names + why; @handle lines fill in |
| ~110 s (adapt done) | the versions' lines and shots | "You" lines write in, beat by beat (fade 300 ms each) |
| +20–30 s (verdict) | the projected numbers | the verdict card lands last |

Needs: two new SSE events on `POST /api/tools/remix/run` (`beats` after decode with timing + why + their lines +
frame paths; `scripts` after adapt), then the existing `content`/`score`/`done`, plus `verdict` (section 4).

**Run ownership (OWNER TO CONFIRM at the start of execution; architecture).** Today the run is a POST SSE owned by
whoever started it (`use-remix-stream.ts`, Discover's `use-remix-launch.ts`, the chat's skill run), and nothing
between resolve and the final row is persisted, so a page cannot show a run it did not start.
- **Recommended (R1): a client run store above the routes.** The stream is held in a store in the app shell (keyed by
  a client run id), so the thread's pointer card and the page read the same live run in the same tab. Starting a
  remix opens `/remix/run/[clientRunId]`, which swaps its URL to `/remix/[blueprintId]` at `done`. A reload mid-run
  shows "This remix is still being made. It will be in your chat." No migration. Cost ~1–1.5 days.
- R2: the live reveal plays only in the thread's pointer card; the page opens when done. Cheapest (~0.5 day), but
  the wow is card-sized.
- R3: persist progress server-side (a `remix_runs` row the runner updates; the page polls). Survives reloads and
  other devices; needs a table (SQL editor by the owner; `supabase db push` is unsafe here). ~2 days.

## 4. The verdict: original vs yours on the creator's audience

- **What runs:** the video simulation's audience (`runFold`, 3 plays, middle per viewer) on TEXT, once per version
  and once for the original, on the creator's audience. Both sides use the **same representation** (fairness): a
  scene per beat with its timing, the spoken line put into `audio_event` (≤ 200 chars) and the visual/shot text into
  `visual_event`. The original's from the blueprint (their line + visual_event), yours from the version (line +
  shot). An existing script does a text-only fold: `scripts/fold-repaint-ab.ts`.
- **Output kept:** still watching (of 100) at each beat end and at the end, per side; the scene most left at.
- **Stability gate (before any UI shows it):** 5 repeats × 2 real remixes (the @tom remix row (id in the local handoff, not in this public repo) and one
  more), paid, small (≈ 5 × 2 × 4 runs × 0.3¢ ≈ 12¢; ask the owner before spending). Show the END number only if
  the 5 repeats' spread is ≤ 6 points; else the card falls back to the HOOK only ("78 of 100 stop for yours, 72 for
  @tom's original"), which the 12-07 records show holds within ~3 points.
- **Owner checkpoint:** he looks at the test-run numbers before `REMIX_VERDICT` is turned on in production.
- **Provenance:** `provenance: "projected"`; copy says "Projected for your audience, before you film."
- **Cost / time:** ≈ 0.6¢ per remix for original + one version, ≈ 1.2¢ for three versions; +20–30 s after the
  scripts; part of the paid remix run (no extra credit).
- "See how your audience reacts" opens the existing text simulation page for this version's script opener until a
  script-level simulation page exists (say so in the plan; do not build a new simulation page here).

## 5. Data fixes the page needs (runner/blueprint; new runs; old rows handled at read)

1. **A `why` per beat.** One plain sentence (≤ 90 chars, no em dashes, about that beat's events, not the whole
   video) written in the decode step from the beat's spoken/visual/audio events. Old rows: no `why` → the row shows
   only the name.
2. **Overlap dedupe at beat boundaries.** The model writes a cumulative transcript (49% of 76 real beats start with
   the previous beat's words). Strip from beat N's start the LONGEST run of ≥ 3 words that equals the END of beat
   N−1. Never touch repeats elsewhere (the format's own repeats, "Catch it, you keep it", stay). Apply at blueprint
   build and at read for old rows. Unit-test on the 11 real rows' text.
3. **Merge beats shorter than 1.5 s** into the neighbour with the same role (else the previous beat), BEFORE the
   adapt call, so the versions are written per merged beat. Old rows: merge at read and join their script lines.
4. **No empty or cut lines.** Silent beats get their on-screen text as the line; the adapt output is checked for
   lines ending mid-sentence ("You can...") and retried once per variant; never the product's own name in a script.
5. **Covers that do not expire:** use the run's first scrub frame as the cover (we hold it), not the platform URL.
6. **Keep likes** (and comments, shares, saves) from the same Apify item at resolve; show likes only.
7. **`madeFor`:** a short noun phrase ("Home cooks") written by the adapt step next to `whoItsFor`.
8. **The 7-day clip deletion never ran** (52 clips since 2026-08-21 still stored): find out why and fix it; it was
   part of the legal safeguard for keeping silent clips.

## 6. Not in this round

The script page (same layout without the @handle column, later); the simulation page's repeated end number (its
own pass); the original's sound in the app (legal call); a filming mode behind Film it; a "best version" badge;
Instagram embeds.

## 7. Risks

- iOS may pause a muted autoplay video once it scrolls off screen; the pinned player then freezes (tap resumes).
  Check in the iOS Simulator (`ios-simulator-safari-recipe.md`; never while the owner uses the Mac).
- The text-only fold was eyeball-fit; the verdict can be unstable: the gate in section 4 decides what shows.
- Beat timings move between runs of the same video (±1 s; the turn moved 14 s → 19 s once): the page shows times,
  never claims "the second people scroll".
- 0 genuine creators have run a remix; all 11 real rows are the owner's or the e2e account's.

## 8. Verification (each PR)

tsc; the suites the change can reach (thread-next, lib/thread-next, (app)/dev, result, shell, app/__tests__,
`src/components/__tests__`, radius-scale); `next build`; phone (WebKit 390×844) + desktop (1440×900) screenshots of
every state next to the simulation result page, dark and light; a measured text table (size / weight / contrast)
for the page; one real paid run on the owner's OK before the verdict flag goes on.
