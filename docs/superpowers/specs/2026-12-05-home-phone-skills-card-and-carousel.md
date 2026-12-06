# Home on a phone — the skills card and the carousel (2026-12-05)

New look only (`NEXT_PUBLIC_NEW_LOOK`). Flag off renders exactly as before.
Owner rulings of 2026-12-05, from a live review of phone Home ("the skills buttons are cutting off the
recent chats", "as a new user I feel a bit lost even though there are so many high value actions").

Supersedes, for the new look: spec 2026-12-04 §1's chip row in the dock, §2's chips in New chat, and §4
(New chat's middle). First on a phone; later the same day **on a desk too** (ruling 2a): desktop Home
no longer has the dock's chip row or More.

| # | Question | Ruling |
|---|----------|--------|
| 1 | Where do the skills live on a phone's Home | **Under the greeting, scrolling with the page.** The dock is the field alone (180 → 136 px of an 844 screen). |
| 2 | How are the skills shown (phone Home, New chat at every width) | **One card** (`SkillGuide`): three numbered steps as a switch — **1 Find · 2 Plan · 3 Post** (full names Find what works · Plan a video · Before you post, used as accessible names) — and the step's skills as rows: icon, name, what it does. All eight skills, no More. |
| 2a | Desktop Home | **The same card**, in the page under the greeting, in the field's 720 column (as the carousel and Recent). The dock is the field alone at every width; the field's own Skills button still opens the Skills sheet. The desk chip row (`SkillChips`), its panel (`SkillStarters`) and the More chip are gone, and Home no longer reads the screen's width. |
| 3 | What does a tap on a skill do | Arms it (as a chip did) and the card **becomes that skill in place**: Back, its name and line, its starters, a hint ("Or type your own topic below."). Back disarms. The card follows the armed skill however it was armed, and comes back on that skill's step. |
| 4 | The words | Every skill's line starts with what the creator gets to do and fits one line at 360 — the same in the card, the Skills sheet and "/" (see below). |
| 5 | Carousel cards | **Discover's own card** (`VideoCardFace` in `CARD_BOX`, 152 wide, 2 by 3): the score badge at the top left, the spoken line and "@handle · views" at its foot, a full-width Remix under it. Drawn from Discover's own read of the row (`toCorpusVideo` → `toCardVideo`), so the two never differ. |
| 5a | The outlier score ("it doesn't show the outlier score") | **Discover's badge** ("▲ 27×", "100×+" past 100) for a multiple against the creator's average **or their followers**; never the niche's (2026-12-04, views only). Supersedes the 12-04 carousel rule ("N× usual", average only), which left 4 of the day's 6 without a score. **Only videos with that badge are picked**: 118 of 154 pickable TikTok rows on 2026-12-05 (the 36 left are niche-measured), about 20 days of sixes. |
| 5b | A line in another script | Not picked: a card's line must be in the Latin script (Home is English; an Urdu line led the row on 2026-12-05, 1 of 118 rows). A Latin-script language other than English still shows: curation. |
| 5c | An explicit line | Not picked (`isCleanLine`: profanity, sexual words and slurs, whole words only). Home is the first screen and its row opened on an explicit lyric; 3 of the 95 scored lines matched, all explicit, nothing else. Discover still shows them. |
| 6 | A tap on a carousel card | **An in-app preview** (bottom sheet on a phone, dialog from md up): the line in quotes, the still, views, the score with what it is measured against ("their average", "their followers"), the creator, "Open on TikTok" (new tab), "Remix this video". It used to open TikTok in a new tab from the still. |
| 6a | The picks' address | `/api/surfaces/outlier-picks?shape=card`: a browser keeps the answer an hour, and an old-shape copy must never reach the new card; a pick without its card is dropped too. |
| 7 | Section heads | The carousel and Recent share one head: title, and a way to the rest ("Discover ›", "Library ›"). |
| 8 | The greeting on a phone | Sized to the screen, 24–30 px, so a usual name stays on one line; 36 from md up as before. |

## The skill lines (`SKILL_MENU`, `SLASH_SKILLS`)

| Skill | Line |
|-------|------|
| Explore | Find outliers in your niche |
| Remix | Rebuild a proven video |
| My account (Read my account) | See what works on your account |
| Ideas | Get ideas for your audience |
| Hooks | Write scroll-stopping openings |
| Script | Write a full script, timed |
| Simulate | See how your audience reacts |
| Edit | Turn a raw take into a video |

The landing hero (`components/marketing/attila/hero.tsx`) still draws the old lines; it is marketing's.

## Focus

A pick is the field's to follow (`thread-field.tsx`: the text, or + for a video skill), so the card
takes no focus then. Back unmounts itself and hands focus to the step the card comes back on.

## Not changed

- What a carousel pick shows as its line: the source's spoken line (curation, not layout); explicit
  lines are no longer picked (5c).
- "$0 of $65k earned" in the line under the greeting (ruling 2026-12-04 §3).

## Verification

tsc, the Home/thread-next/composer suites and the guards (radius, type scale, no pills, tokens,
contrast), a production build, and a signed-in look at phone Home and New chat at 390×844 and
360×740, light and dark, plus desktop New chat at 1280×800.
