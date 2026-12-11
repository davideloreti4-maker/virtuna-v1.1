# Popup polish, part 1: the $1/limit wall and the in-thread input cards

Owner 2026-12-10: popups look bad, bring them to "something refined that Claude would release". Scope he chose: the
$1/limit wall first, then one desktop dialog + menu look, then the old-look leftovers. 2026-12-11 he added the
in-thread input card ("Name a niche or a competitor to scan — or leave it blank… / Scan it →") and the words: "these
texts and CTAs look like AI slop, and the em dashes also". Then: "review in detail and continue with your
recommendation" (this spec is that recommendation, decided, not waiting on a second OK).

Measured references: project memory `claude-desktop-dialogs-measured-2026-12-11` (his 15 Claude desktop screenshots,
`~/Downloads/Sources/Claude Desktop Screenshots/`). No iPhone shot of a limit or upgrade screen yet: the phone wall is
built on the phone-sheets base (merged #742/#743) and corrected when his iPhone usage-limit shot arrives.

## 1. The desktop dialog (new: `src/components/shell/desktop-dialog.tsx`)

Claude desktop's small dialog ("Delete session?"), 1:1, in CSS px:

| Part | Value |
|---|---|
| Width | 400, never wider than the screen less 32 |
| Surface | `bg-float` (#303030 dark), radius 16, an inset 1px line at white 4% (dark) / the look's border (light), the floating layer's soft fall |
| Scrim | black 50% in dark (measured #191919 → #0c0c0c), the look's scrim in light; no blur |
| Padding | 24 |
| Title | 15/21 (`text-ui`) semibold, `text-foreground` |
| Body | 14/20 (`text-sm`) `text-foreground-secondary`, 2 under the title |
| Actions | right-aligned, 24 under the body, 8 apart; buttons 28 tall, radius 8, 10 side padding, 14 medium |
| Primary | `bg-action` / `text-action-foreground` (#efefef on #191919) |
| Secondary | `bg-active` (white 15%: #4f4f4f on #303030, as measured) |
| ✕ | none (Claude's small dialog has none). Escape, the scrim and the secondary button close it |
| Focus on open | the dialog itself (no ring on any button; the handoff's heavy white ring on Close is gone). Tab reaches the buttons; their ring is 1px at 1px offset in the button's own tone, as Claude's Delete |

Exports: `DesktopDialog` (root + portal + scrim + content), `DesktopDialogTitle`, `DesktopDialogBody`,
`DesktopDialogActions`, `desktopDialogButton(tone)`. Part 2 (later, after the phone-sheets and skill-cards sessions
land) moves the three hand-rolled desktop dialogs (`answer-sheet`, `sheet-shell`, `posted-sheet`) onto it.
Why a new part and not `ui/dialog`: `ui/dialog` also draws the checkout (funnel-v3's, stays white) and other dialogs;
changing it would restyle them under other sessions. No new CSS token (funnel-v3 is editing `globals.css`).

## 2. The wall (`src/components/app/reading-limit-dialog.tsx`)

**Words move to one pure function**, `wallView()` in `src/lib/paywall/wall-words.ts`: from the refusal (tier,
trial, reason, reset, percent), `trialUsed`, the plan picked on the landing and the time zone, it returns the
variant, title, body, the usage row (or none), and the primary (label + plan + trial or not). The component keeps
every behaviour and only draws. The wall stops showing the server's sentence (`quota.message`): the server's
sentences carry em dashes and live in `credit-gate.ts`, which funnel-v3 is editing; the refusal already carries every
fact the words need, and its `reason` is a closed union (a new reason is a type error here, not a silent wall).

Words (every price and day from `pricing.ts`; `$49` is the door plan's price, the landing's pick or Creator):

| Wall | Title | Body | Buttons (desktop) |
|---|---|---|---|
| Plan's week used (Creator, Pro) | You've hit this week's limit | usage row (This week · Resets Monday 1:00 AM · 100% used), then "Pro has 5× Creator's usage, $99 a month." | Not now · Upgrade to Pro |
| Studio's week used | You've hit this week's limit | usage row | Close |
| Trial's usage used | You've used your trial's usage | "Your Creator plan starts Thursday 6:12 PM." (no date: "…starts when the trial ends.") | Close |
| No plan, trial unused (also the "just activated" creator) | Start your trial to keep going | "Every skill, tested on your audience. $1 for 3 days, then $49 a month. Cancel anytime." | Not now · Start for $1 |
| Free test used (/go) | That was your free test | "Start your trial to see the full verdict and use every skill. $1 for 3 days, then $49 a month. Cancel anytime." | Not now · Start for $1 |
| Skill not in the free test (/go) | This needs the trial | as "No plan, trial unused" | Not now · Start for $1 |
| Free builds from this connection used (`ip_daily_cap`) | Today's free builds are used | "Start your trial to build your audience now. $1 for 3 days, then $49 a month. Cancel anytime." | Not now · Start for $1 |
| No plan, trial used before | You don't have a plan | "Creator is $49 a month. Cancel anytime." | Not now · Start Creator |
| Paid, waiting for the plan | Unlocking your trial… / Unlocking your plan… | "Payment received. This takes a few seconds." | Close |
| Paid, plan late | Payment received | "Your plan is still activating. Try again in a moment." | Close |

Gone: "9 more people to write for", "That card was written for one of the 10 people…" (it fired on any refused
action, e.g. a plain chat question), "Write for all 10 — $1", "You don't have a plan yet" as the trial door's title.

Kept exactly: the order of the walls (trial spent, trial required, demo, just activated, no plan, plan spent),
`activation_wall_shown` (fired for the just-activated creator, as now), `openPaywall`'s kept action
(`paywallPaid` / `paywallClosed`), the trial vs full-price checkout, the picked plan and its clearing on payment,
the CheckoutModal (not ours, untouched).

**Containers** (`useWide`, from 768): desktop = §1's dialog. Phone = the phone-sheets base: `Sheet side="bottom"`
with `PhoneSheetBar` (glass ✕ left, the title centred, 17 semibold), the body in `text-ui` secondary, the usage row in a
card (`bg-surface`, radius 24 as `SheetGroup`), one full-width primary (`Button` primary `lg`, 50 tall) when there is
an action; no "Not now" on the phone (the ✕ is it). Focus on open: the sheet's content, not the ✕.

**Usage row:** Settings' `UsageRow` (plan-card.tsx), exported and reused: ink bar on the quiet track, never accent.

**Preview:** `/dev/wall?state=…&w=` renders the surface for each wall on fixed facts (nothing sends), for captures.

## 3. The in-thread input cards (`src/components/thread/input-request-block.tsx`, `src/lib/tools/skill-capabilities.ts`)

**Look (new look only; flag off renders as before):** Claude's in-chat card (measured: #202020 on #191919, no line,
radius 12): `next:` card at foreground 3%, no border, radius 12, padding 16. Label 14/20 `text-foreground`. The field:
foreground 5% fill, no border, radius 8, 36 tall. The button: the shared cream primary, 36 tall, radius 8.

**Words:** no em dash, no →, no line the card cannot know is true. The `when` strings are the model's instructions,
not the creator's, and are not touched.

| Where | Before | After |
|---|---|---|
| Explore label | Name a niche or a competitor to scan — or leave it blank to pull your niche. | Which niche or account should I scan? Leave it empty to use your niche. |
| Explore placeholder | e.g. fitness coaches, @creator… | fitness coaches, @creator |
| Field buttons | Scan it → · Adapt it → · Read it → · Read them → · Predict it → · Test it → · Read my account → | Scan · Adapt · Read · Read · Predict · Test · Read my account |
| Card actions (`cardAction`) | Adapt a video → · Read my account → · Scan the niche → · Run this past my audience → · Predict an outcome → · Read a person → · Test a video → | Adapt a video · Read my account · Scan a niche · Test on my audience · Predict an outcome · Read a person · Test a video |
| Done receipts | Pulled — the outliers are in the thread above. (and 6 like it) | Done. The outliers are in the thread above. (same pattern) |
| Errors | Something went wrong — try again. · Couldn't open that link — check it's… · Couldn't adapt that one — give it… · Analyzed — but couldn't build… · Still finishing the analysis — give it… · Your session expired — sign in again. · Couldn't upload that video — try again. | Something went wrong. Try again. · Couldn't open that link. Check it's a public video URL and try again. · Couldn't adapt that one. Try again or use a different video. · Analyzed, but couldn't build the result card. · Still finishing the analysis. Try again in a moment. · Your session expired. Sign in again. · Couldn't upload that video. Try again. |
| Test field link | Analyzed your video — open the full frame-by-frame breakdown: / See the full breakdown → | Your video is analyzed. / See the full breakdown |

## 4. Not in this part

The app-wide em-dash sweep (~2,100 lines): planned with the owner separately. Part 2 (one desktop dialog for every
desktop popup, one menu look) waits for the phone-sheets (`answer-sheet`, `posted-sheet`, `row-menu-layer` in flight)
and skill-cards sessions. ⌘K, toasts, Explore's popover: part 3, needs his shots (⌘K, toast, tooltip, account menu,
Rename dialog). The session-expired dialog: part 2.

## 5. Proof

- Unit: `wallView()` per wall (titles, bodies, buttons, plan, trial flag, prices read from pricing); the component's
  existing tests updated to the new words and still asserting the behaviours (kept action, tracking, checkout trial
  flag, unlocking states); the input card tests on the new labels.
- `tsc`, the type-scale, dark-weights, reskin-matte and design-token guards green; the touched suites one at a time.
- Captures, dark, before/after: every wall at 1440×900 and 393×852 from `/dev/wall`; the Explore card from
  `/dev/cards`. Side by side with Claude's "Delete session?" dialog.
