# Handoff 2026-12-08: landing hero B1.2 (the phone test story) + the rest-of-page sketch

Written because the previous session ran out of context; updated by the session that opened the PR.

## Where it stands (updated 2026-12-08, second session)

- **Worktree:** `~/virtuna-v1.1/.claude/worktrees/landing-page-hero-brainstorm-b6e826`
- **Branch:** `claude/landing-page-hero-brainstorm-b6e826`.
- **Owner said yes to the PR (2026-12-08).** `origin/main` `4cbf12bc2` (chat piece 3, #680) is merged in (`853c32928`,
  clean). The PR is open; **not merged**. No merge without the owner: merging deploys attilalabs.com.
- **Owner: fix the chat tail in this PR (2026-12-08).** Since #680 the app's last chat turn carries Copy · Try again
  under the answer and an Edit pencil beside the question (always on touch, hover-only with a mouse). The landing now
  draws the same (`platform/panels/chat.tsx` `Tail retry`, `Said edit`, `TurnActions`; CSS `.ax-ta`, `.ax-edit`):
  - hero phone chat + tour strategist: Copy · Try again; pencil beside "Why did they scroll at 0:03?";
  - tour remix: Try again alone under the hooks (a run's closing line takes no Copy); pencil on the two typed asks,
    none on the link's turn;
  - the pencil shows only while its answer's tail stands (CSS `:has`), and never with a fine pointer.
  - Guard: `__tests__/turn-actions.test.tsx`. Checked in Chromium + WebKit at 390×844 (touch) and 1440 (mouse).
- **Sketch answers (owner 2026-12-08):** founder proof material: later; floating bar hides over the new app windows
  (sections 1, 2, 6); Studio goes back into the offer. The parent session reworks the canvas itself.

## What B1.2 is (owner-approved through sketch rounds A1 → B → B1.1 → B1.2)

Under 960 px, the hero's window is no longer the desktop film. It is two real app screens for the example account,
moving through one ~11.6 s story:

1. **The result page.** Her clip plays to 0:03 and holds there. The count falls from 1,000 to 670; the line's coral band
   lights; "A third leave by 0:03."
2. **Back to her chat ("My last video").** She types "Why did they scroll at 0:03?". The answer names Fast scrollers and
   ends with the fix: "Open on the finished meals, and say hello after." The app's chips follow.

The $1 button sits under the window, after "Example account" (`band.tsx` `noteGo`, phones only).
The caption line is "Test your video on them before you post."

From 960 px the desktop film is unchanged, except for the Safari fix below.

**Owner's hard rule (2026-12-08):** only screens that really exist in the app may appear inside app windows. No
landing-only layouts, no subtitles. B2 was rejected for exactly this.

## The bug it also fixed: WebKit (iPhone and desktop Safari)

- **Cause:** the old `.hf-win { transform: scale(tan(atan2(100cqw, 1292px))) }`.
- **What WebKit computed:** −1.18 on a 414 px phone, so the window was drawn mirrored and outside its frame (the
  owner's "empty window" screenshot); 0.04 on 1440, so desktop Safari drew the window at 52×41 px.
- **Fix:** `hero-film.tsx` measures `--fx-s` with a ResizeObserver; the CSS fallback is 0.774.
- **Guard:** `film-markup.test.ts` bans `tan|atan2|sin|cos(` in `hero.module.css`.
- **Proof:** Playwright WebKit (installed with the owner's OK) shows the phone story at 390×844, 390×664 and 360×640,
  and the desktop window at 1000×777.

## Files (all under `src/components/marketing/attila/` unless noted)

**Phone story**

- `hero/story-script.ts`: the pure timeline. `STORY` timings, `storyAt(t)`, `STORY_END`.
- `hero/story.tsx`: the server component. It draws screen 1 whole at 0:00 (never an empty window, scripts or not)
  plus screen 2's band and an empty `[data-story-thread]`. The window is `role="img"`, with a full-story
  `aria-label`.
- `hero/story-chat.tsx`: the chat thread, built from the tour's own parts (`platform/panels/chat.tsx`). Client-only,
  lazy, portalled into the thread when the window is near. As server markup it cost ~40 ms of slow-phone LCP, because
  RSC sends the markup twice.
- `hero/story-engine.ts`: an imperative DOM engine with one rAF clock. The clip's `src` is set only on `preload()`.
- `hero/story-player.tsx`: two IntersectionObservers (in view at `0px 0px -40% 0px`, near at `100% 0px 100% 0px`),
  plus `usePaused`. It restarts from 0 on re-entry and holds the final frame for reduced motion.
- `hero/story.module.css`

**Touched**

- `hero.tsx`
- `hero/hero.module.css`: `.stage` hidden under 960; `scale(var(--fx-s, 0.774))`.
- `hero/hero-film.tsx`
- `band.tsx`
- `landing.module.css`: `.noteGo`; band `padding-bottom: 20px` on phones.
- `float-start.tsx`: `BLOCKERS` includes `[data-story-window]`.
- `words.ts`
- `platform/panels/strategist-words.ts` (new: server-safe ASK/P1/P2/LABEL) and `strategist.tsx`.

**Spec and plan**

- `docs/superpowers/specs/2026-12-08-hero-test-story-design.md`
- `docs/superpowers/plans/2026-12-08-hero-test-story.md`

**Tests**

- `__tests__/story-script.test.ts`, `story.test.tsx`, `film-markup.test.ts` (hero markup < 48 kB, trig ban),
  `landing.test.tsx`, `float-start.test.tsx`, `panels.test.tsx`, `words.test.ts`, `strategist-engine.test.ts`
- `e2e/landing-attila.spec.ts`: a new describe, "phone window (the test story)", at 344/360/390×664/393/430. The old
  phone-film describe is `test.describe.skip`.

## Gates at handoff (all green on `2c6391318`)

- Units: 290/290 (`NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila`)
- tsc: clean (`node node_modules/typescript/bin/tsc --noEmit`)
- Production build:
  `NODE_OPTIONS=--max-old-space-size=4096 NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder node node_modules/next/dist/bin/next build`
  This worktree has no `.env.local`; the placeholders are enough for `/`.
- Full landing e2e against `next start`: **81 passed, 5 skipped** (the dead phone-film tests). It takes ~7 min; run it
  in the background:
  `E2E_BASE_URL=http://localhost:<port> node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=landing --reporter=line`
- **Page height at 393: 6,998 px. The owner's budget is 7,000; keep it, don't raise it.**
- **Slow-phone LCP: 1,940–1,996 ms. The bar is 2,000; the margin is thin.**

### Traps hit while doing this

- **Port 3013** (`hero-v2-prod` in `.claude/launch.json`) is **taken by another worktree's server**
  (`production-ui-refinement-d63744`). Use a free port; check with `lsof -nP -iTCP -sTCP:LISTEN`. Don't kill other
  sessions' servers.
- **The dev-server reaper** kills `next-server` after 600 s with no ESTABLISHED connection, which can be mid-e2e. Run
  `node keepalive.mjs <port> <minutes>` next to the suite.
- **Stop every server the moment you are done.** This is an owner rule.
- **Screenshots:** one Playwright context per viewport, created at that size. Never resize a loaded page.

### Scripts and sketch sources

Copied out of the old session's scratchpad (which may be wiped) to the shared notes folder:
`~/Library/Application Support/Claude/side-session-notes/local_ae520da7-7102-429f-b1e9-fdb254ef9dff/landing-b12-handoff/`

- `scripts/`: `keepalive.mjs`; `webkit-check*.mjs` (WebKit phone and desktop checks); `story-look.mjs` (story frames);
  `bandgap.mjs`; `sections.mjs` (page height and section heights); `capture.mjs`; `dcshim.mjs` (renders `.dc.html`
  canvases locally).
- `hero-sketch/project/`: the hero canvas, https://claude.ai/artifact/QEGbfdUswnCJz5Pxysh42d (boards A2, B, B11, B12, B2,
  Home, Today).
- `page-sketch/project/`: the rest-of-page canvas, plus its render and measure scripts.

## The rest-of-page sketch (not yet reviewed by the owner)

**Canvas:** https://claude.ai/artifact/Cc7Uzd7nXcuTyxNbQyXZb8. It was built by an Opus sub-agent from volumereel.com,
sandcastles.ai and Attio.

**Sections, 8 (8.03 phone screens):**

1. Steal
2. Make it yours
3. I did it myself first
4. Before/After
5. Testimonials
6. Offer: "Test 5 videos for $1"
7. Questions
8. Close

All proof is marked PLACEHOLDER slots. The owner has the real proof (account transformations, money, views,
testimonials), but not on this laptop.

**Fact-check, to raise with the owner before anything is built from it:**

- "Test 5 videos for $1" is true: the trial is 50 credits and a test costs 10.
- "Your clones are built free, before you pay" is true **only once funnel v2 is live**. It is not live yet; see
  memory `funnel-redesign-2026-12-07`.
- The sketch's offer **drops Studio**. That contradicts the owner's 12-06 ruling that Studio stays on the landing.

**Open owner questions:**

1. Founder proof material: whose accounts, and which numbers?
2. Should the floating bar hide over the new app windows in sections 1, 2 and 6?
3. Studio in the offer (the conflict above).

## Next steps, in order

1. **The B1.2 PR is open; the owner decides when to merge.** Never merge without the owner. Re-run the gates if
   `main` moves (`git rev-list --count HEAD..origin/main`).
2. **The page sketch:** answered (see "Where it stands"); the parent session is reworking the canvas. Building the
   sections is its own spec → plan → build lane, after founder proof material arrives.
3. **Check after a deploy (or on a preview URL):** a real iPhone, inside the TikTok and Instagram in-app browsers.
   Playwright WebKit is the same engine but not those browsers.

## Follow-ups (not started)

- ~~**Remove the film's dead phone layout.**~~ — done on `chore/hero-film-drop-phone` (2026-12-08): the film has one
  layout (`FILM`, `frameAt(f)`, `WIN`/`PLOT` single), no width switch in the engine, the skipped e2e describe deleted.
  Hero markup 36,878 → 30,180 chars; the desktop film's computed styles are identical old vs new.
- **The tour's chapters now repeat the hero's story.** Decide whether the tour changes.
- ~~Check the landing's chat tail against the app after chat piece 3~~ — done in this PR (see "Where it stands").
- **The anonymous-session StartLink PR.**
- **The three funnel decisions,** once HandleField reaches main.
- **A dataset recount** before 2027-03-06.

Memory: `landing-hero-steal-2026-12-08-b12-built.md` (indexed in MEMORY.md).
