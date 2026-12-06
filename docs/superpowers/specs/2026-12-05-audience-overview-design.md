# Audience overview: every audience, read against the others (Audience, part 2)

Date: 2026-12-05 · Status: approved by the owner 2026-12-05 (sections 1–4 as presented; §8 as recommended)
· Plan: `docs/superpowers/plans/2026-12-05-audience-overview.md` · Behind `NEXT_PUBLIC_NEW_LOOK` · Builds on `2026-11-25-audience-design.md` (the detail page,
building, More) and `2026-12-04-audience-group-names-design.md` (the ten names). Where this spec and the
2026-11-25 spec disagree about `/audience` or the title pill, this one wins.

## 1. What this is

With the flag on, `/audience` today shows one audience, the one new chats use, and a pill in the title switches
to another. A creator cannot see their audiences side by side, and nothing says how one audience differs from
another or from the general viewers Attila uses when there is none.

`/audience` becomes an overview: one card per audience, each saying in two lines what stands out about it
against general viewers. A Compare page puts any two side by side, group by group. The page of one audience
stays as built and is reached from its card.

The overview's job is to compare. Navigation and managing audiences come with it, but a card holds no actions.

## 2. Rulings and facts it rests on

- Owner, 2026-12-05: the overview's main job is **Compare**. A creator with one audience compares it **against
  general viewers**. Layout: **cards on the overview (A), a pick-two Compare page (C)**. The one-table layout
  (B) was looked at and set aside.
- Reverses one line of the 2026-11-25 spec (§5): "The list page with its zones: replaced by the pill." The
  pill goes; the overview replaces it.
- Still standing: ten viewer groups by their ten names (2026-11-18, names 2026-12-04); monochrome, no accent
  (CLAUDE.md, accent dosage); green and coral say only "against your usual" (DESIGN-SYSTEM, next look); "Simulate",
  never "Test"; connected accounts live on Profile; no database change.
- Measured on prod, 2026-12-05 (shapes only):
  - 12 creators hold 17 audiences of their own. 10 creators have exactly 1, one has 2, one has 5.
  - 8 audiences carry all ten groups, 3 described audiences carry only 3 or 4 groups (shares still add up to
    100%), and **6 carry no groups at all** (all `personal`, no account behind them, created 2026-08-05). Those 6
    turned out to be anonymous test sessions, not creators (investigated 2026-12-05; see §9), and were deleted
    with the owner's OK the same day (a backup of the rows is kept; the anonymous users were left alone): the real
    count is 6 creators holding 11 audiences.
  - Group shares differ a lot between audiences: Commenters 5–50%, From other niches 8–35%, Fast scrollers
    3–30%. The 2026-11-25 spec's "about 9% to 14%" no longer holds.
  - Against general viewers, the largest gap above runs +4 to +40 points, the largest below −2 to −11 (one
    3-group audience has no group below). With a bar of 5 points, all 11 audiences with groups show at
    least one line, and 8 of 11 show both; with 8 points, 3 would show none.
- General viewers have a 10-group mix in code: `GENERAL_BASELINE_SIGNATURE`
  (`src/lib/audience/general-baseline-signature.ts`), shares in whole percents adding up to 100 (Silent viewers
  22, Fast scrollers 14, Commenters 10, Shoppers 10, Niche experts 10, Loyal followers 10, Savers 8, Sharers 6,
  Searchers 5, From other niches 5). Its groups have no one-line description (`blurb`), only "how they judge a
  video" (`reaction_frame`).
- The guided first look (funnel spec 3.3) treats `/audience` and `/audience/<anything>` as its screen 2 and
  sends the creator to `/audience` (`AUDIENCE_HREF`) from the build's toast, from the guided build's end and from
  Home's Resume card. Its coach card there says "These are your 1,000 viewers, in 10 groups, built from …".

## 3. The screens

### 3.1 Addresses

| Address | Shows |
|---|---|
| `/audience` | The overview (3.2). With no audience of the creator's own: the invitation, as today (2026-11-25 §3.7). |
| `/audience/[id]` | The audience's page as built, pushed (the shell's Back). The title pill is gone (3.5). |
| `/audience/compare?a=…&b=…` | Compare (3.4), pushed. `a` and `b` are audience ids or `general`. |
| `/audience/current` | No page: a server redirect to the page of the audience new chats use, chosen as `/audience` chooses today (`pickAudience`); with none, to `/audience`. |
| `/audience/new` | As built. A finished build now opens the new audience's page (3.6). |

`compare` and `current` are fixed folders under `src/app/(app)/audience/`, so they are matched before `[id]`.
Every old address keeps working: `?tab=account`, an account's id under `/audience/`, `/analytics`, `/grow`.

### 3.2 The overview

Top to bottom, phone (desktop the same in one column as wide as Library's):

1. **Title row.** "Audience" (the page's `<h1>`, as Library's), the drawer's opener on a phone as today, and at
   the right a quiet button **Compare** (secondary, not ink) that opens `/audience/compare` with no parameters.
   It is drawn only when at least one audience has groups.
2. **The cards** (3.3), one per audience of the creator's own, in the switcher's order today
   (`switcherChoicesOf`): the creator's own account first, then the rest. One column on a phone; two from 768.
3. **The invitation card**, last in the grid, dashed hairline, no fill, a "+" over two lines. Its words depend
   on how many audiences the creator has:
   - exactly one: "Compare with another creator" over "Any public TikTok account"; it opens
     `/audience/new?door=handle` (the Another creator row chosen);
   - two or more: "New audience" over "From an account or a description"; it opens `/audience/new`.

No main (ink) button on the overview. Loading is the screen's own outline (the title row and two card shapes),
as Library's. A failed read: "Couldn't load this page." and "Try again".

### 3.3 A card

```
┌──────────────────────────────────────────────┐
│ (N)  @nia.cooks                         ( ◔ ) │  face · name · mini ring
│      TikTok · 12 videos read                  │  the switcher's line
│                                               │
│ ↗ More Commenters               24% vs 10%    │
│ ↘ Fewer Fast scrollers           6% vs 14%    │
│ ───────────────────────────────────────────── │
│ ✓ Used for new chats                          │  the default only
└──────────────────────────────────────────────┘
```

- **The whole card is one link** to `/audience/[id]`. Nothing inside it is a button. Its accessible name is
  the audience's name; the line and the two lines below describe it.
- **Face, name, line:** the switcher's (`SwitcherChoice`): picture or initial, the name, and "TikTok · 12 videos
  read", "Another creator · TikTok" or "Described by you".
- **Mini ring**, 44 px, at the right: one ink arc per group, as wide as its share, largest first, clockwise
  from the top, the same order as the big ring, with a hairline gap between arcs. Decorative (`aria-hidden`).
- **What stands out** against general viewers, at most two lines:
  - Each group's percent is the one the audience's page shows (the ring's own count, `round(count / 10)`);
    general viewers' percent comes from `GENERAL_BASELINE_SIGNATURE` through the same function.
  - The gap is in **percentage points** (24% vs 10% is +14), never a ratio: a ratio makes 2% against 5% read
    as a large difference.
  - Only the groups the audience has are compared.
  - "More {group}" is the group with the largest gap above, "Fewer {group}" the largest gap below; each is
    shown only when its gap is **5 points or more**. At the right of each: "{audience}% vs {general}%".
  - Equal gaps: the group that comes first in the ring's order (`ARCHETYPES`).
  - Neither gap reaches 5: one line, "Close to general viewers".
- **No groups** (the 6 rows in §2): the face, name and line, then "No groups yet". No ring, no lines. The card
  still opens the audience's page.
- **Used for new chats:** under a hairline, a check and the words, on the default's card only. No other card
  has a footer.

### 3.4 Compare

A pushed page (the shell's Back, title "Compare"), one column as wide as Library's on a desk.

```
[ (N) @nia.cooks ⌄ ]      vs      [ (G) General viewers ⌄ ]

Biggest gap: Commenters, 24% vs 10%

     24% ████████    Commenters       ███          10%
      6% ██          Fast scrollers   █████        14%
     15% █████       Silent viewers   ███████      22%
      …  all ten groups, the biggest gap first

Open @nia.cooks                                       ›
```

- **Which two.** Without parameters, or with ones that cannot be shown: `a` is the audience new chats use,
  else the first card that has groups; `b` is the first other audience with groups in the overview's order,
  else `general`. The server
  canonicalises the address with `redirect()` (an unknown id, an audience without groups, `a` equal to `b`).
  With no audience that has groups the page redirects to `/audience`.
- **The pickers.** Two pills at the top, each with a face and a name, "vs" between them. A pill opens the
  switcher's list (phone: a sheet from the bottom; from 768: a menu under the pill), titled "Compare" over "Two
  side by side, group by group". The rows: the creator's audiences that have groups, in the overview's order, then
  "Viewers in general" (face "V", line "Who Attila simulates without an audience"; never "General viewers": a
  capital "General" names the General audience, which is not offered, 2026-11-16, and the words guard refuses
  it), then the invitation row with the invitation card's words (3.2).
  The row on that side is checked. Picking the audience the other side shows **swaps** the two. A pick
  changes the address with `router.replace`, so the browser's Back leaves Compare in one step, not once per pick
  (the shell's Back always pushes `/audience`).
- **The headline.** "Biggest gap: {group}, {a}% vs {b}%", over the rows. With no gap at all: "No gap between
  them".
- **The rows.** All ten groups, sorted by the size of the gap, largest first; equal gaps in the ring's order.
  Each row: the left side's percent and bar (bars grow toward the middle), the group's name in the middle, the
  right side's bar and percent. Bars are scaled to the largest percent on the page, so a 50% group never
  overflows. In each row the larger bar is full ink and the smaller one faint (`--color-foreground` at 0.3).
  No colour.
- **A group only one side has** (the 3- and 4-group audiences): that side shows "—" and no bar; the row sorts
  after every row both sides have; it is never the headline.
- **Opening a row.** A row is a button (`aria-expanded`). Tapping it opens, in place under it, each side's own
  words for that group: the group's line when the read wrote one, else how they judge a video. A side with
  neither shows nothing. One row open at a time. A row with no words on either side is not a button.
- **The foot.** One quiet row per side that has a page: "Open {name}" with a chevron, to `/audience/[id]`.
  Viewers in general have none. No main button: what to do with an audience is done on its page.
- **Screen reader:** each row reads "{group}: {a name} {a}%, {b name} {b}%". The bars are `aria-hidden`.

### 3.5 The audience's page

As built (2026-11-25 §3.2–3.9), with three changes:

- **No title pill.** The overview is the way between audiences. More stays where it is. The pushed header
  names the audience, as today.
- With the pill go its pick handler and what serves it (the switch's state, the focus owed to the pill,
  `AFTER_SWITCH_HREF`). "Use for new chats" and "Simulate a video for them" stay as they are.
- Delete or disconnect returns to `/audience`, now the overview, as today.

### 3.6 Building, and the guided first look

- An unguided build that finishes and becomes the one new chats use opens **the new audience's page**
  (`/audience/{id}`), not `/audience`. The failure paths stay as built.
- The guided first look reaches screen 2 through `/audience/current`: its toast's Open, the guided build's end
  in `new-audience-next.tsx`, and Home's Resume (`resumeHrefOf`) all go there, so the coach card's "These are
  your 1,000 viewers, in 10 groups" stands over the ring it names. A new constant (`CURRENT_AUDIENCE_HREF`) holds
  the address. `AUDIENCE_HREF` stays `/audience` for the places that mean the overview (the build's failure
  path builds `/audience/{id}` from it).
- `/start`'s guided arrival for a creator who already has an audience (`AUDIENCE_GUIDE_HREF`,
  `src/lib/onboarding/start-profile.ts`, today `/audience?guide=1`) becomes `/audience/current?guide=1`. The
  redirect keeps `guide=1`, so the arrival still starts the guide on the page it lands on.
- `guideScreenOf` counts `/audience` and `/audience/<segment>` as screen 2 except `new`, `compare` and
  `current`.
- "Use general viewers" still opens `/audience`.

## 4. Data and code

No table, column or row changes. No new request to the database beyond what `/audience` already makes: the
overview and Compare read the audiences, the connected accounts and the default (three calls). The overview no
longer reads snapshots, posts or topics, which `/audience` reads today.

New units, each with one job:

| Unit | Job |
|---|---|
| `src/lib/audience-next/overview-model.ts` (pure) | `overviewOf(audiences, accounts, defaultId)`: the cards (identity from `switcherChoicesOf`, the mini ring's shares, what stands out, the default flag) and the invitation's kind. `standoutsOf(groups, baseline)`: the rule in 3.3. |
| `src/lib/audience-next/compare-model.ts` (pure) | `compareOf(a, b)`: the rows in order, the headline, the bars' scale. `resolveCompare(params, options, defaultId)`: the two sides, or the canonical address to redirect to. |
| `src/lib/audience-next/read-audience-roster.ts` (server) | The three calls, shared by the overview, Compare and `/audience/current`, with `deps` handed in as `read-audience-page.ts` does. |
| `src/components/audience-next/overview-screen.tsx`, `overview-card.tsx`, `mini-ring.tsx` | 3.2 and 3.3. |
| `src/components/audience-next/compare-screen.tsx`, `compare-row.tsx` | 3.4. |
| `src/components/audience-next/audience-switcher.tsx` (changed) | With the pill gone from the audience's page, Compare's two pickers are its only users. It takes the layer's title and line, a face in the pill, the pill's spoken name and the last row's words as props, each defaulting to today's. |
| `src/app/(app)/audience/compare/page.tsx` + `loading.tsx` | The route. Its own `loading.tsx`, or `/audience`'s outline would show. |
| `src/app/(app)/audience/current/page.tsx` | The redirect. |

Changed: `/audience`'s page and `loading.tsx` (new look only), `read-audience-page.ts` (the `index` route moves
to the overview; `id` stays), `audience-next.tsx` and `audience-screen.tsx` (no pill), `new-audience-next.tsx`
and `guide-build-provider.tsx` (3.6), `guide-steps.ts` and `start-profile.ts` (3.6), `audience-words.ts` (the words in §6),
the dev gallery `/dev/audience` (the overview and Compare with the fixtures).

Both sides of every percent come from one function over a list of groups, so a percent on a card, on Compare
and on the audience's page is the same number. The general side is `GENERAL_BASELINE_SIGNATURE`'s groups put
through it.

Flag off: nothing changes. `/audience` stays the old list. `/audience/compare` redirects to `/audience`.
`/audience/current` redirects as in 3.1 in both looks (the old `[id]` page shows an audience).

## 5. Not offered

- The one-table comparison of every group across every audience (layout B).
- Comparing more than two at once; sorting or filtering cards; figures (followers, usual views) on cards;
  actions on cards; any change over time; a reason for a gap beyond the groups' own words.
- Hiding audiences that have no groups (§8.1).

## 6. Words

New: "Compare", "vs", "More {group}", "Fewer {group}", "{a}% vs {b}%", "Close to general viewers", "No groups
yet", "Used for new chats", "Compare with another creator", "Any public TikTok account", "New audience", "From an
account or a description", "Viewers in general", "Who Attila simulates without an audience", "Two side by side, group
by group", "Biggest gap: {group}, {a}% vs {b}%", "No gap between them", "Open {name}", "Couldn't load your
audiences.", "Try again".

Group names only through `groupName()`. Not used: persona, calibrate, sync, simulated, source, test, baseline
(on screen).

## 7. Done when

- Unit (real fixtures, no stand-ins for our own code):
  - `standoutsOf`: a gap of exactly 5 shown and 4 not; equal gaps in ring order; "close"; no groups;
    3 groups adding up to 100%; percents equal to the audience page's (`groupsOf`).
  - `compareOf`: order by gap; a group one side lacks ("—", sorted last, never the headline); the scale with a
    50% group; no gap at all.
  - `resolveCompare`: no parameters; an unknown id; an audience without groups; `a` equal to `b`; both
    `general`; one audience; none with groups.
  - `guideScreenOf`: `compare` and `current` are not screen 2; `/audience` and an id are.
- The readers tested with stand-ins only at the Supabase boundary, as `read-audience-page.test.ts` does.
- Components: a card is one link with the audience's name; a row's `aria-expanded`; the pickers' swap.
- In the browser, flag on, signed in as the real test account:
  - phone (a browser context opened at phone size, not a resized page) and desktop, light and dark;
  - a creator with one audience (Compare against general viewers, the "Compare with another creator" card)
    and with several (swap, a row opened, Back after picks, a card into its page and back);
  - a 3-group audience on Compare; a card with no groups;
  - the guided first look's toast landing on the audience's page with the coach card;
  - a screenshot of each.
- Flag off: `/audience` as before.
- `tsc`, the whole suite, lint, `npm run build`.

## 8. Ruled by the owner (2026-12-05, both as recommended)

1. **The 6 audiences with no groups** are shown as cards that say "No groups yet", as the switcher lists them
   today, and are left out of Compare. The 6 rows were later found to belong to anonymous test sessions from
   2026-08-05, not to creators (§9); the card stays for any audience a failed build leaves without groups.
2. **The coach card on the overview** stays: a guided creator who opens Audience from the drawer sees the
   overview with screen 2's coach card. The guide's own links land on the audience's page, where its words fit.

## 9. As built (2026-12-05): where it differs, this section wins

- **Three words.** "Audiences" is never on screen (the 2026-11-25 words rule, which the words guard enforces
  case-insensitively): the failed read says "Couldn't load this page.", the loading line "Loading the overview",
  and Compare's picker "Two side by side, group by group".
- **`/audience/current` redirects in the browser, not in the HTTP status.** `/audience`'s `loading.tsx` wraps the
  route, so the response starts streaming before `redirect()` runs and a plain `fetch` sees a 200; a browser lands
  on the audience's page (checked live, `?guide=1` kept).
- **Measured on prod through the real `overviewOf` (12 creators, 14 cards):** 8 cards have groups (5 show both
  lines, 3 only "Fewer", none "Close to general viewers"), 6 show "No groups yet". Those 6 are the only audiences
  of 6 anonymous test sessions from 2026-08-05, not creators: `POST /api/audiences` still accepts an audience with
  no groups, though the new-look build flow no longer makes one. The 3 described audiences with
  3 or 4 groups (§2) are `mode: "general"` rows, which `ownAudiences` has never counted as a creator's own, so they
  are on neither the overview nor the switcher. **6 of the 8 "Fewer" lines name Silent viewers**: general viewers'
  baseline holds 22% of them, more than nearly any read audience, so that line repeats from card to card.
- **Checked live, flag on (a signed-in account with one audience), desktop and phone, light and dark:** the
  overview, the invitation, Compare (canonical address, swap by `replace`, Back to the overview, a row opened and
  closed rows hidden), the audience's page without the pill, `/audience/current?guide=1` with the coach card, no
  sideways scroll on the phone. Several audiences: the dev gallery's `overview` state. Not seen live: a card with
  no groups (the account has none). Flag off: `/audience` the old list, `/audience/compare` back to it.
- **Seen, left as is:** on a phone Compare's bars top out around 50 px beside the 132 px name column, and the right
  pill cuts "Viewers in general" to "Viewers i…"; the desk menu cuts "Who Attila simulates without an audience".
