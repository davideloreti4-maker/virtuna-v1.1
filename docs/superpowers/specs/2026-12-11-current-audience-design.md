# One current audience, a Home stats line, a smooth Safari

Owner ask (2026-12-11): when a creator picks an audience the whole platform follows it (picture, profile,
everything); a clean stats line on Home with the account's most important numbers; Safari on a phone bugs out
around the composer (the page and the field move around) and the experience is not smooth yet.

Owner decisions (2026-12-11, all four recommended options):

1. **The whole app switches** to the picked audience: picture, handle and stats on Home, menu, sidebar and Profile,
   and the Test / Read / remix / analyze runs.
2. **A target audience (no account behind it) keeps the creator's main account** for picture and stats; the pill
   shows the target audience's name.
3. **An old chat keeps its own audience**; the pill inside it shows that audience. New chats and the rest of the
   app use the current one.
4. **Stats refresh when stale**: an account last counted more than 24 h ago gets one light profile scrape in the
   background; the stored numbers show meanwhile.

Also approved: the signed-in proof may add one connected account + one audience to the e2e user in prod and must
delete both afterwards.

Three pull requests, in this order: Safari (PR 1), current audience (PR 2), stats line (PR 3).

## What is wrong today (measured on `origin/main` 64c0ba86a)

- The pick is local state in the composer (`composer.tsx` `selectedAudienceId`), seeded from `/api/audiences`
  `lastAudienceId`, saved by `PUT /api/settings/last-audience` and the thread's `active_audience_id`. Nothing else
  reads it.
- `/api/profile` returns `account` = the primary connected account (else the oldest) and `avatar` = uploaded photo
  → that account's picture. Every face reads it: menu button + phone drawer (`accountFace`), desktop sidebar, Home
  (`faceOf`), Profile (`you-next.tsx`). Profile's follower line reads the primary's snapshot (`you-read.ts`).
- Engine reads that ignore the pick:
  - `/api/tools/remix/run`, `/api/tools/read`, `/api/analyze`, `lib/tools/test-card.ts`: an unpinned thread runs
    against **General**, not the last-used audience the pill shows.
  - `/api/analyze` creator baseline: `creator_profiles.tiktok_handle` → followers / engagement.
  - `/api/account-read`: the oldest personal audience with a handle.
- `composer.tsx` never reads an open thread's `active_audience_id` back: reopening an old chat shows the last-used
  audience in the pill while the server uses the chat's pin.
- Prod (2026-12-11): 14 audiences, 8 `personal` with a source account (2 on a non-primary account), 6 `target`
  without one. 9 connected accounts, 5 without a stored picture. The daily snapshot refresh is not running: most
  accounts have 1-2 snapshots, the newest 2026-12-07, several from August.

## PR 1 — Safari on a phone (`fix/safari-smooth`)

Fixes the code shows plainly; each is proven before/after in Safari on the iOS 26.2 Simulator (taps only while the
owner's Mac is free). A suspected cause that the Simulator does not confirm is dropped, not shipped.

1. **No rubber-band of the whole frame.** `overscroll-behavior: none` on `html`/`body`; `overscroll-behavior: contain`
   on `<main>` (`next-shell.tsx`) and the thread scroller (`composer.tsx`).
2. **No zoom on focus.** Every input / textarea at 16 px or more below `md`: the in-thread input cards
   (`input-request-block.tsx`), the command palette (`CommandPalette.tsx`, opened by the phone menu's Search), the
   editor field (`editor-field.tsx`). A zoomed page also makes `use-keyboard-viewport.ts` treat the keyboard as
   closed (`vv.scale >= 1.01`), so the field sat under the keyboard.
3. **One movement per focus.** `focus({ preventScroll: true })` on the five bare `.focus()` calls that run while the
   keyboard can open: `composer.tsx` (Home starter fill, New chat on a blank Home, refocus after sending from Home,
   the fourth call at ~4812) and `ask-panel.tsx` `focusComposer`.
4. **The dock eases only on open and close.** Today the 290 ms transition applies to every `--kb-inset` change while
   `kb-open` is set, so during a pan the band moves at once and the field floats behind it. The transition stays on
   the open/close step only; later changes apply at once.
5. **The field's open/close does not jump the thread.** The 52 → 96 change re-pads the thread and scrolls it to the
   end in the frames the keyboard moves; on blur the thread jumps 44 after the keyboard closed. The reserve follows
   the field only once the keyboard has settled (or the field's change is animated in step with it).
6. **The page does not stay ~30 pt high after the keyboard closes** (open since 2026-12-10). Candidates: a `window`
   scroll listener that undoes a leftover scroll while no field is focused, or a frame that leftover scroll cannot
   move. Keep only what the Simulator proves.

Not in PR 1 (named, priced later): the stacked backdrop blurs (8-10 layers per scroll frame), the per-keystroke
re-render of the whole thread, the guessed first keyboard height, iPad keyboard handling, blank route loads.

Proof: before/after Simulator screenshots per fix; `src/components/__tests__` + `thread/__tests__/radius-scale`
guards (they missed a UI PR before, #755); the composer and shell suites.

## PR 2 — one current audience (`feat/current-audience`)

### Server

`src/lib/current-audience/resolve-current.ts`:

```ts
resolveCurrentAudience(supabase, userId, opts?: { threadId?: string }): Promise<CurrentAudience>

interface CurrentAudience {
  audience: { id: string | null; name: string; type: "personal" | "target" | "general" };
  /** The audience's own account; a target audience or General: the creator's main account; none: null. */
  account: { id: string; platform: "tiktok" | "instagram" | "youtube"; handle: string;
             displayName: string | null; avatar: string | null } | null;
  /** From the account's newest snapshot and its last 12 posts; null without an account or a snapshot. */
  stats: { followers: number | null; likes: number | null; posts: number | null;
           avgViews: number | null; engagement: number | null; countedOn: string } | null;
  /** The account was last counted more than 24 h ago. */
  stale: boolean;
}
```

- Audience: a thread's pin when `threadId` is given and pinned; else `resolveUserAudience` (last-used); else General.
- Account: `audience.source_account_id` → `connected_accounts`; else the primary; else the oldest; else null.
- Engagement: (likes + comments + shares) / views over the last 12 posts with views > 0; null when none.
- Every read degrades to null fields, never throws (the `resolveUserAudience` rule).

`GET /api/audiences/current` (auth-first, session user only) returns it. `useCurrentAudience()` (react-query key
`queryKeys.audiences.current()`) reads it. Picking an audience (`composer.tsx` `handleSelectAudience`) updates the
query at once (optimistic), then saves `last_audience_id` as today, and invalidates it.

### Readers moved onto it

- Faces: menu button + phone drawer (`accountFace`), desktop sidebar (picture, platform badge, `@handle`), Home
  (`faceOf`), Profile (`you-next.tsx` picture; `you-read.ts` follower line from the current account).
- The pill: inside an open thread it shows the thread's own audience (reads `active_audience_id` back); outside a
  thread, the current one.
- Picture order for the faces: the current account's picture → the uploaded photo → initials. (The uploaded photo
  wins only when the account has none.) Settings keeps showing the uploaded photo.
- `/api/profile` keeps name, email and settings; its `account` field stays for its other readers.

### Engine

- `remix/run`, `read`, `analyze`, `test-card`: an unpinned thread → `resolveThreadAudience(supabase, thread, userId)`
  (last-used), as the skill routes already do.
- `/api/analyze` creator baseline: followers and engagement from the current account's snapshot + posts; falls back
  to `creator_profiles` when there is none.
- `/api/account-read`: the current audience's account; falls back to today's rule.
- `creator_profiles` (niche, goal, wins/flops) stays one row per user. Per-account creator facts are a separate step.

### Tests

The real resolver with only the Supabase client faked, cases: personal audience on a non-primary account; target
audience (→ main account); General; a pinned old chat with a different last-used; a deleted source account (FK set
null → main account); no accounts at all. Route tests for the four engine routes' unpinned case. Signed-in proof on
the e2e user: connect one public TikTok handle (one light scrape), point an audience at it, pick it, see picture,
handle and Profile switch; pick a target audience, see the main account; reopen an old chat, see its own audience.
Then delete both rows.

## PR 3 — the Home stats line (`feat/home-stats-line`)

- Content: `@handle · 12.4K followers · 38K avg views · 6.1% engagement`, platform-honest labels (Instagram: no likes;
  YouTube: subscribers / videos). A figure that is null is left out; no account → no line.
- Three real variants on Home behind `?stats=a|b|c`, captured at 390 × 844, 375 × 667 and desktop 1440, for the owner
  to pick before anything else is built:
  - (a) one quiet line under the greeting;
  - (b) three small figures in a row under the greeting;
  - (c) the handle with its platform mark, the figures beside it.
- Phone room: Home on a phone is one screen that does not scroll; the line costs ~20 px. Measure the carousel's card
  size at 375 × 667 and 393 × 659 (Safari with its toolbar) with the line in.
- Freshness: when `stale`, Home sends one `POST /api/connected-accounts/[id]/refresh` in the background: the light
  `scrapeProfile` per platform, a new snapshot for today, and the picture rehosted when the account has none. The
  server refuses a second refresh of the same account within 24 h. The query refetches after it.
- Copy: plain words, no em dashes, no arrows (owner 2026-12-11).
