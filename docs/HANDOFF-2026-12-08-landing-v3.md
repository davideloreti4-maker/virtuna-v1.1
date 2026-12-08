# Handoff 2026-12-08: landing v3, the page under the hero

- **Worktree:** `~/virtuna-v1.1/.claude/worktrees/landing-v3-full-page-1e5cc8`
- **Branch:** `claude/landing-v3-full-page-1e5cc8` (from `main` `7e404f312`, the hero B1.2 merge, #683).
- **Design:** page-sketch canvas https://claude.ai/artifact/Cc7Uzd7nXcuTyxNbQyXZb8 (round 2), plus the owner's ask of
  2026-12-08: put proof further up; build with mock proof until the real material arrives.
- **Never merge without the owner:** merging deploys attilalabs.com.

## The page now (phone, top to bottom)

1. Hero (unchanged, B1.2) with a **trust line under its $1 button** (`trust.tsx`): faces, five stars, score, source.
2. Band: "Example account" and the $1 button under the phone window. The two cards and the logo wall are gone.
3. **Results** (`results.tsx`): one card per creator, before → after, swipe only, the next card peeking, dots.
   Moved up from the sketch's section 3 to right under the hero band (owner: proof further up).
4. **Steal** (`steal/`): one app window. Discover → the video's page → Remix this → the sheet → the new chat → the
   remix card → "Simulate the hook" → 64 would stop to watch, then the view closes in (13 s loop).
5. **Your 1,000 viewers** (`viewers.tsx`, `platform/panels/audience*.ts(x)`): the app's Audience page; Fast
   scrollers' sheet up, closed, the page scrolls to Who they are (four rows + All 10), back up (13 s loop).
6. **Their videos** (`voices.tsx`, `voice-card.tsx`): 9:16 cards; a tap plays in place, muted, captions; a second tap,
   sound. Nothing fetched before the tap.
7. **Offer** (`offer.tsx`, `offer-card.tsx`): one card, $1 for 3 days first, plan rows (Pro picked, Best value), one $1
   button, every plan compared folded under it. The dataset line uses `datasetAt` (the hero's figure).
8. **Founder** (`founder.tsx`), **Questions** (five), **Close** (the button alone).

Both app windows are drawn empty by the server and filled in the browser a screen before they come into view
(`app-window.tsx`); they play only in view, honour the page's pause, and hold a final frame for reduced motion.

## Proof: one file, mock until real

- `proof-data.ts` holds every entry: the rating, the remix strip, results, videos and founder.
  - All are `mock: true` today and fictional: hyphen handles, no faces, generated media in `public/landing/mock/`.
- **Mock proof is live on production** (owner 2026-12-08: "ship with mock", not launched to real users).
  - `proof-gate.ts` draws mocks in production while `LANDING_MOCK_PROOF` is not `off`. It is on by default.
  - Every mock carries a visible MOCK tag; the guard `__tests__/proof.test.tsx` checks that nothing fake stands outside a marked mock.
- **To take the mocks off the live page:** set `LANDING_MOCK_PROOF=off` on Vercel and redeploy, or flip the default in `proof-gate.ts`.
  - `/` is prerendered, so either takes effect at build time.
- **To go live with real proof:** replace the entries (drop `mock`), put real media in `public/landing/`, and delete `public/landing/mock/` once nothing points at it.

## Gates and traps

Same commands as `docs/HANDOFF-2026-12-08-landing-hero-b12.md`. New:

- `pnpm install` (this repo's lockfile is pnpm), not `npm install`.
- The browser pane is signed in on both `localhost` and `127.0.0.1` here: use Playwright with a fresh context for any
  signed-out look.
- A turbopack dev server with a 1.5 GB heap crashed on this page; 3 GB held.

## Clean-UX pass (2026-12-08, branch `claude/landing-clean-ux`)

Owner: "price cards are still old … remove the top bar in the animations … too much going on, users don't really
understand, stuff seems squeezed together. volumereel.com and sandcastles ai as reference."

- **No top bar in any window:** the hero story (both screens, 584 → 532 px), the steal window (Discover's header, the
  video's band, the chat's band) and the desktop film (`hf-tb`). Each opens on the app's page itself.
- **Offer card:** the dollar and what it holds, "After 3 days" and the three plan rows (Pro picked, Best value), one
  $1 button, the terms in one line under it. The checklist went. "Compare plans" folds `price/plan-table.tsx`: price,
  videos tested, credits, support, one column per plan, then a line for what every plan has and one for what credits
  buy. The old ~1,600 px tick table, its phone switcher and its builder (`priceWords().compare`) are deleted.
- **Cut:** the hero pill; the hero line's "Stop guessing. Steal what already works…" (the close says it); the results
  stats row and note; the videos' tap note and the platform word on their chip; the founder's posts and counted note;
  the "See the account / post" links on mock cards (their url was `#`; a real entry keeps its link).
- **Rhythm** (measured at 390 in WebKit: VolumeReel 144 px above every headline, Sandcastles ~105 between sections,
  16–32 headline → content): 112 px between sections on a phone (96 over, 16 under; was 56), 24 px headline → visual.
- `/pricing` is not rebuilt here: it carries the trial-eligibility logic (a signed-in account with a spent trial sees
  the monthly price on the button) that the landing card does not know.

## Follow-ups

- `/pricing`: rebuild from the same card, with its eligibility logic (second PR).
- `landing.module.css` holds ~26 classes no part uses (old proof, ledger, wall, rating layouts): dead on `main` too.
- Real proof material from the owner (see the PR's mock-slot list).
