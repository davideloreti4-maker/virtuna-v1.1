# Audience group names (2026-12-04)

## 1. What this is

The ten viewer groups keep their engine keys and what they mean. The new look gets new names for them.

Today's names read as if a model wrote them ("Purposeful viewers", "Quiet watchers"). Two are words creators
don't use about their audience ("Scouts", "Passers-by"). One names the wrong group: "Deep fans" are people
shopping for a solution in the niche (`niche_deep_buyer`), not fans.

## 2. Rulings and facts it rests on

- Owner, 2026-12-04: keep the ten groups; better wording only. The names must say, accurately and logically,
  who these viewers are on TikTok and Instagram.
- Looked at and set aside the same day: names written per creator by the read, and 3 to 5 groups per creator
  split by why they watch. The ten stay.
- Still standing: ten viewer groups everywhere (2026-11-18). A group's name never reaches the model
  (F7, `src/lib/audience/archetype-names.ts`).
- Project rule: with `NEXT_PUBLIC_NEW_LOOK` off the app renders exactly as before, so legacy screens keep
  today's names.
- The new look draws every group name through `groupName()` (`src/lib/result/format.ts`), except
  `src/lib/thread-next/fallback-lines.ts`, which has its own copy. Both resolve the name from the archetype at
  render, so stored results show the new names without a data change.

## 3. The names

Three kinds of thing are in the ten: how a viewer knows the creator, what they do with a video, and why
they are here. A name makes its kind plain.

| Kind | Archetype | Today | New | What it means |
|---|---|---|---|---|
| How they know you | `loyalist` | Regulars | Loyal followers | Follow you and watch because it's you |
| | `cross_niche_curiosity` | Passers-by | From other niches | Shown your video from a nearby topic |
| What they do | `tough_crowd` | Tough crowd | Fast scrollers | Give you two seconds, then swipe |
| | `lurker` | Quiet watchers | Silent viewers | Watch, often to the end, never react |
| | `high_engager` | Commenters | Commenters | Like, comment, tag friends |
| | `saver` | Savers | Savers | Save it to come back to |
| | `sharer` | Sharers | Sharers | Send it to friends in DMs |
| Why they're here | `purposeful_viewer` | Purposeful viewers | Searchers | Looking for something specific: a recipe, a fix, a review |
| | `niche_deep_buyer` | Deep fans | Shoppers | Shopping for a solution in your niche, and picky |
| | `niche_deep_scout` | Scouts | Niche experts | Know the topic well, spot a cliché instantly |

"What it means" is for this review; it is not shown in this part (section 6).

Rules for any later name: a word creators use about their audience; nothing that exists on one platform only
(For You, FYP, Reels, Explore); sentence case; short enough to sit inside the ring's innermost dots at 12px
(today's longest, "Purposeful viewers", is 18 characters; the new longest, "From other niches", is 17).

Order does not change: the ring keeps `ARCHETYPES` order, rows keep their percent or share order.

## 4. What changes

- A new table `GROUP_NAME: Record<Archetype, string>` in `src/lib/result/group-names.ts`, written in sentence
  case. `groupName()` returns from it. A `Record` over `Archetype` makes a new archetype without a name a type
  error. `groupName()` takes any slug: one outside the ten keeps today's fallback (the slug title-cased, then
  sentence case), because stored rows with such slugs exist (#282).
- `fallback-lines.ts` drops its own `groupName` and uses the shared one.
- Through `groupName()` this reaches: the text result page, the video result's groups panel
  (`group-state.ts`), the Audience page (rows, the ring's centre, the group sheet's title) and the thread's
  fallback lines.
- The landing page at `/` (`src/components/marketing/attila/sample.ts`, `hero/film-markup.ts` `RING_ORDER`)
  takes the new names. Three sample groups change meaning, so their lines change too (the example creator
  does meal prep for students; shares, stays and leave times unchanged):

  | Group | Quote | Stays for | Scrolls when |
  |---|---|---|---|
  | Shoppers | "I need a week of lunches for under $40. Show me the plan." | A full week’s plan with the total. | There is no total. |
  | Niche experts | "I’ve prepped for years. Show me a trick I don’t know." | A trick they have not seen. | It is rice and chicken again. |
  | From other niches | "I don’t cook. I only stop if something grabs me right away." | Movement and a number in the first second. | The first second is a face talking. |

  Apostrophes are curly (’), as in the rest of `sample.ts`; the two short fields write no contractions, as the
  other groups' do ("It is one recipe…", "The list is not on screen.").

- Comments that name the longest group (`src/components/result/text-result.tsx:87`,
  `src/lib/result/audience-layout.ts:8`) name the new one.

Not changed:

- `ARCHETYPE_DISPLAY_NAME`, `archetypeDisplayName()` and every legacy screen (flag off).
- `general-baseline-signature.ts` display names (the new look does not read them).
- The hook tag words in `src/lib/tools/hooks/audience-archetype.ts` ("the skeptic", "the silent watcher"):
  they are prompt input for script writing and are not shown in the new look.
- Read prompts, stored audiences, stored simulations, the engine.

## 5. Checks

- Unit: `GROUP_NAME` covers all ten archetypes; `groupName()` returns the table's names; `fallback-lines` uses
  them. Tests that pin a name are updated to the new name, asserting real rendered output.
- Browser, flag on, phone and desktop: the Audience page (rows; a tapped group's name in the ring's centre;
  the sheet), a text result page, a video result's groups panel, the landing ring. A screenshot of each. The
  longest name sits inside the ring's innermost dots (measure, don't assume from character counts).
- Browser, flag off: one legacy screen still shows today's names.
- `tsc`, `npm run build`, the full suite.

## 6. Not in this part

- Showing "what it means" under a group's name in its sheet.
- Per-group results landing at 0% or 100% (a separate session works on it).
- Names written per creator; regrouping the audience.
