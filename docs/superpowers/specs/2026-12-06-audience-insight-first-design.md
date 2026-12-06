# Audience pages, insight-first — design

**Date:** 2026-12-06 · **Status:** approved by the owner in conversation, not built ·
**Builds on:** `2026-12-05-audience-overview-design.md` (the overview and Compare, live since #639) and
`2026-11-25-audience-design.md` (the audience page). New-look code only (`NEXT_PUBLIC_NEW_LOOK`); the
flag-off app is not touched.

## 1. Why

A review of the live pages (attilalabs.com, signed in, desktop 1440 and phone 375, 2026-12-06) found that
they lead with the weakest signal and bury the strongest:

1. **The first screen is the same for every audience.** The audience page opens on the 1,000-dot ring:
   "1,000 viewers" every time, ten near-equal white wedges with no labels. On a phone it is the whole first
   screen. On the overview its small copy reads as a loading spinner.
2. **The headline numbers barely differ.** Group shares sit between 8% and 18%. Overview cards tell
   audiences apart by 3 to 8 point gaps, and on the test account all 4 cards say "Fewer Silent viewers"
   (general viewers hold 22%). Compare's "biggest gap" is 3 points (9% vs 6%).
3. **The valuable part is buried.** 10 of 11 audiences in prod hold Attila's written read (§3). The page
   shows what works and what falls flat in grey paragraphs 2 to 3 screens down on a phone, and never
   shows the summary or the interests. The overview and Compare show none of it.
4. **Nothing leads from the read to a next step.** The one action is a generic "Simulate a video for them".
5. **Identity and trust.** 6 of 7 connected accounts have no stored picture, so faces are letters, and in
   Compare's pickers the TikTok badge covers the letter. On desktop the audience page's title is always
   "Audience", with no way back to the overview (the phone shows the name and Back). 7 of 11 audience
   rows were last updated 114 to 160 days ago (the test account's @zachking read is dated 5 Aug), and a
   read's age is one grey date.
6. **Craft.** One grey 13 to 14 px voice everywhere; the desktop overview is two narrow columns of small
   cards on an empty page; on a phone the topic chips stack one per row and ⋯ sits on a row of its own;
   Compare's pickers sit at the two edges on desktop.

## 2. Decisions (owner, 2026-12-06)

- **Direction: insight-first.** Every surface leads with Attila's read in words; the numbers follow.
- **Two next steps:** "Try a video on them" (today's Simulate, renamed) and "Ideas for them" (Make, the
  field pre-filled from what works). Both only open a chat; nothing runs until the creator sends.
- **Faces: capture from now on.** Every read saves the account's picture, for the creator's own account
  and for another creator's. No paid re-reading; existing audiences get theirs on their next Read again.
- The repeated "Fewer Silent viewers" line goes with the percent lines on the overview cards (§5).

## 3. Data — what exists, measured in prod 2026-12-06

All of this is already in the `audiences` row the pages load (`signature`, `listAudiences`). The UI work
adds no query and no paid call.

| Field | Coverage | Size | Shown today |
|---|---|---|---|
| `signature.summary` | 10 of 11 | median 300, max 373 chars | nowhere |
| `signature.audience.interest_tags` | 10 of 11 | 5 to 8 snake_case tags | nowhere |
| `signature.audience.what_resonates` | 10 of 11 | median 151, max 244 | page, low |
| `signature.audience.what_falls_flat` | 10 of 11 | median 119, max 196 | page, low |
| persona `blurb` / `reaction_frame` / `evidence` | 83 to 87 of 87 | ~60 / ~90 / ~100 | page groups and sheet |
| `connected_accounts.avatar_url` | 1 of 7 | our storage copy | faces |

The general-viewers baseline (`general-baseline-signature.ts`) has its own `summary`, `what_resonates`,
`what_falls_flat` and `interest_tags`, so it can stand as a side in Compare.

Known wrinkle: a summary names its own segments ("Wonder Scrollers", "VFX Devotees") that are not the
ten fixed group names. It is shown as Attila wrote it; the UI never rewrites model text.

## 4. The audience page (`/audience/[id]`)

Order, top to bottom on a phone; on desktop (the body's container at least 920 wide, as today) the read
is the left column and "Who they are" the right.

1. **Header**, the same on desktop and phone: Back to `/audience`, the audience's name as the title, ⋯ at
   the right of the same row (no row of its own on a phone).
2. **Identity row:** face, then `TikTok · 86.5M followers · Read 4 months ago` (followers when the
   account's snapshot is known, as the figures are today; the age when the read has a date; a
   description's row starts `Described by you`). When the audience is the one new chats use,
   the row also says "Used for new chats". A read older than 30 days shows a visible **Read again**
   button in this row (only where Read again exists today: a TikTok handle, `readAgain !== null`).
3. **The read:** the summary at 20/28 in the primary text colour, then the interests as words
   ("visual_effects" → "Visual effects"), up to 8, wrapping.
4. **What works with them / What falls flat:** two cards side by side when there is room, stacked
   otherwise; body text in the primary colour.
5. **Actions:** primary **Try a video on them** (today's Simulate flow, unchanged: it makes this the
   audience new chats use, then opens Home with Test picked). Secondary **Ideas for them**: the same first
   step, then Home with Make picked and the field pre-filled (`ideasSeed`, §8). Shown only when
   `what_resonates` exists; without it, only Try.
   - `/home` does not read the launch URL's `aud` parameter today (only `thread-launch.ts` writes it), so
     both actions keep today's make-it-the-default step rather than rely on the parameter.
6. **Who they are:** the ring at about a third of its size (about 200 px desktop, 160 px phone), keeping
   its group look and dim behaviour, beside or above the top 4 groups (name, share, the quoted blurb) and
   All 10. A row opens the group's sheet, which already shows how they judge a video and the evidence.
7. **The videos card** as today (covers when a read stored them, the multiples, topics), with the topic
   chips wrapping, and the four figures (Followers, Likes, Posts, Usual views) as one compact row in its
   header: "×usual" needs Usual views beside it.

**Use for new chats** moves into ⋯ (shown when the audience is not the default).

**No read** (no summary and no texts: 1 of 11 today, and any thin read): today's order is kept: ring and
groups first, then the rest.

## 5. The overview (`/audience`)

Each card:

```
[face] @zachking                      Read 4 months ago
       TikTok
       Zach King's audience is a massive, globally distributed mix of
       Wonder Scrollers and VFX Devotees, united by a shared…          (2 lines)
       Visual effects · Magic tricks · Viral entertainment               (3 interests)
       ✓ Used for new chats
```

- The mini ring and the "More / Fewer" percent lines leave the cards (`mini-ring.tsx` is deleted;
  `standoutsOf` leaves the overview model).
- The line under the name says `TikTok` for an account's audience and `Described by you` for a
  description; the read's age sits at the right when the read has a date (`readAgo`, §8). No follower
  count on the overview: its read loads no account snapshots, and adding them is a new query (out of
  scope).
- A card with groups but no summary says **"Mostly {first group} and {second group}"**. A card with no
  groups keeps "No groups yet".
- Two columns from a container width of 720, one below; the summary is clamped to 2 lines and the
  interests to one line, so cards in a row match.
- Header: "Audience", then **Compare** (when `canCompare`) and **New audience** (from 2 audiences). With 1
  audience the "Compare with another creator" invite card stays, as now.

## 6. Compare (`/audience/compare`)

```
‹                               Compare
       [face @kanekallaway ▾]      vs      [face @zachking ▾]
In a sentence     <A: first sentence of the summary>   <B: …>
What works        <A: what_resonates>                  <B: …>
What falls flat   <A: what_falls_flat>                 <B: …>
Interests         Both: Magic tricks · Only @kanekallaway: … · Only @zachking: AI art, …
Groups            (today's side-by-side bars)
                  Open @kanekallaway ›   Open @zachking ›
```

- The pickers sit centred around "vs".
- Rows read across on desktop. On a phone each row stacks the two sides, each led by its face and name.
- A side with no read (no summary) shows "—" in those rows; "Viewers in general" has its baseline texts.
- Interests: `both`, `onlyA`, `onlyB` from the two sides' `interest_tags`, as words, in each side's order.
- Groups headline: "Biggest gap: {group}, {a}% vs {b}%" only when that gap is at least 5 points;
  otherwise **"Their groups are within {n} points"** ({n} the largest gap). `STANDOUT_MIN` (5) moves to
  `compare-model.ts`.

## 7. Faces (second PR)

- **The creator's own account:** `/api/audiences/calibrate` already saves its picture on every read
  (`persistAccountAvatar`). The 6 accounts without one predate that; they fill on their next Read again.
- **Another creator's account:** the same scrape returns `reveal.profile.avatarUrl`, and the route drops it
  when there is no connected account. It will save our copy (`rehostCreatorAvatar`, storage key
  `account/tiktok/<handle>`, the same object an own account would use) and store that URL on the audience.
- **Where:** a new nullable column `audiences.avatar_url text`. One migration, applied through Supabase's
  SQL editor (`supabase db push` is unsafe here: ledger drift). The repo's row mapping, writable schema
  and `Audience` type carry it.
- **Faces read:** the connected account's picture first, then `audiences.avatar_url`, then the letter.
- **The letter face**, redesigned: the initial on a plain tile with the platform badge outside the letter's
  box, so it never covers it (fixes Compare's pickers).
- No paid backfill.

## 8. Words

All new strings live in `audience-words.ts` and pass its words check (the part never says test, thread,
calibrate, persona, sync, source, simulated, audiences).

| Key | Text |
|---|---|
| `tryVideo` (replaces `simulate`) | Try a video on them |
| `ideas` | Ideas for them |
| `ideasSeed(works)` | Give me video ideas that would work with this audience. What works with them: {works} |
| `readAgo(days)` | Read today · Read yesterday · Read {n} days ago · Read {n} months ago (from 60 days) |
| `interestWord(tag)` | "visual_effects" → "Visual effects" |
| `mostly(a, b)` | Mostly {a} and {b} |
| `inASentence` | In a sentence |
| `interests` | Interests |
| `both` / `onlyOf(label)` | Both / Only {label} |
| `groupsClose(n)` | Their groups are within {n} points ("1 point") |
| `whoTheyAre` (replaces `groups`) | Who they are |
| `followersWord(n)` / `factsLine(…)` | {n} followers · the identity line ("TikTok · 86.5M followers") |

`works` ("What works with them") and `flat` ("What falls flat") are reused.

## 9. Craft

- Type: the summary 20/28 primary; section headings 15 semibold primary; body 15 primary; meta 13 muted.
- Monochrome as the design system requires; no accent added. The ring keeps today's tones.
- Phone: ⋯ in the header row; chips wrap; no horizontal overflow at 375.
- Dark first, then light.

## 10. Testing and verification

- Model tests (pure, no mocks): `summary`, `interests` (humanised, capped at 8), `readAgo` boundaries
  (0, 1, 2, 59, 60, 400 days), `ideasSeed`, the overview card's `mostly` fallback, Compare's interests
  sets and the honest headline at gaps 4, 5 and 0.
- Component tests (happy-dom) for the new sections and the no-read order; the words, purity and
  accessibility (axe on every gallery state) checks stay green; the dev gallery gains the new states.
- Real data: every one of the 11 prod audiences rendered at 375, 768, 1280 and 1440 to check clamping and
  wrapping (measured in a browser, never projected).
- Signed-in browser pass, desktop and phone, dark and light; flag off unchanged.
- Faces PR: a route test that another creator's read stores `avatar_url`, and a live check after the
  migration on one Read again (one paid scrape, with the owner's OK).

## 11. Rollout

1. **PR 1 — the page, the overview, Compare** (§4 to §6, §8, §9). No database change.
2. **PR 2 — faces** (§7). The migration is applied in the SQL editor before the PR merges.

Merging deploys to production, where the new look is on.

## 12. Settled while planning (2026-12-06)

The plan (`docs/superpowers/plans/2026-12-06-audience-insight-first.md`) refines §4 to §8 where the code
showed a better or a necessary way. These replace the text above where they differ:

- **One column at every width** (`max-w-[720px]`), not two on a desk. In two columns the DOM has to keep the
  phone's reading order, so "Who they are" would start halfway down the right side. Inside its card the ring
  sits beside the group rows from a container of 600.
- **The ring at 0.63 of its size** (about 180 px), drawn by scaling the same 1,000-dot layout, so the counts
  stay the model's.
- **⋯ sits in the identity row at every width.** The phone's pushed header belongs to the shell and holds New
  chat; giving it a page slot is out of scope.
- **"Who they are"** is the groups card's heading (`whoTheyAre`), replacing "Groups".
- **Viewers in general's "In a sentence"** is their existing line, "Who Attila simulates without an audience":
  the baseline's stored summary talks about calibrating, a word this part never says.
- **What works / What falls flat show their whole text** (no "More"): they are the point of the page.
- **Figures with no videos** get their own compact card; with videos they sit under the videos' heading.
- **Topic chips already wrap.** On a phone the long ones take a row each because they are wide, not because
  of a bug; no change.
- The **follower count** on the identity row comes from the account's snapshot (as the figures do), so it
  shows for the creator's own connected account, not for another creator's audience (no snapshot is loaded
  there).

## 13. Out of scope

Follower counts on overview cards; a paid backfill of pictures; rewriting or summarising model text;
showing persona display names; the `/audience/new` form; the flag-off pages; a PATCH guard on
`/api/audiences/[id]` (owner: leave it).
