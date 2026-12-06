# Audience group names Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The new look calls the ten viewer groups by plainer names (Loyal followers, Fast scrollers, Silent viewers, Searchers, Shoppers, Niche experts, From other niches; Commenters, Savers, Sharers kept), on every new-look screen and on the landing page.

**Architecture:** One new table, `GROUP_NAME: Record<Archetype, string>` in `src/lib/result/group-names.ts`, feeds `groupName()` in `src/lib/result/format.ts`, which every new-look screen already uses; `src/lib/thread-next/fallback-lines.ts` drops its private copy and uses it too. The legacy table `ARCHETYPE_DISPLAY_NAME` (`src/lib/audience/archetype-names.ts`) is not touched, so the flag-off app is unchanged. The landing page's example data (`src/components/marketing/attila/sample.ts`) carries names as plain strings and is edited by hand.

**Tech Stack:** Next.js 15, TypeScript, Vitest + Testing Library, pnpm.

**Spec:** `docs/superpowers/specs/2026-12-04-audience-group-names-design.md`

## Global Constraints

- Names exactly: `loyalist` "Loyal followers" · `cross_niche_curiosity` "From other niches" · `tough_crowd` "Fast scrollers" · `lurker` "Silent viewers" · `high_engager` "Commenters" · `saver` "Savers" · `sharer` "Sharers" · `purposeful_viewer` "Searchers" · `niche_deep_buyer` "Shoppers" · `niche_deep_scout` "Niche experts".
- Sentence case as written above; no platform-only words (For You, FYP, Reels, Explore).
- Never edit `src/lib/audience/archetype-names.ts`, `src/lib/audience/general-baseline-signature.ts`, `src/lib/tools/hooks/audience-archetype.ts`, or any prompt. Flag off must render exactly as before.
- A group name never reaches the model (F7).
- Landing copy: curly apostrophes (’) as in the rest of `sample.ts`; the `staysFor` / `scrollsWhen` fields write no contractions.
- Order never changes: the ring keeps `ARCHETYPES` order; rows keep percent or share order.
- Commits stay on branch `claude/audience-group-naming-2956eb`. No push, no PR, unless the owner asks.
- Edit files with the Edit tool, not `perl -0pi` (it double-encodes UTF-8 when the replacement holds `’`).

## File map

| File | Change |
|---|---|
| `src/lib/result/group-names.ts` | **Create.** `GROUP_NAME` table. |
| `src/lib/result/format.ts` | `groupName()` reads `GROUP_NAME`; takes any slug. |
| `src/lib/thread-next/fallback-lines.ts` | Uses the shared `groupName()`. |
| `src/lib/result/__tests__/group-names.test.ts` | **Create.** The table and `groupName()`. |
| `src/components/result/text-result.tsx:87`, `src/lib/result/audience-layout.ts:8`, `src/lib/audience-next/audience-model.ts:54` | Comments name the new names. |
| new-look tests pinning names | Updated to the new names (Task 1 step 5). |
| `src/components/marketing/attila/sample.ts` | New names; new lines for Shoppers, Niche experts, From other niches. |
| `src/components/marketing/attila/hero/film-markup.ts` | `RING_ORDER` and its comment. |
| `src/components/marketing/attila/platform/panels/audience.tsx:11`, `.../audience-engine.ts:13` | Comments. |
| landing tests pinning names | Updated (Task 2 step 1). |

---

### Task 0: Worktree setup

This worktree has no `node_modules`, and Node is 25 (its webstorage breaks jsdom suites unless disabled).

- [ ] **Step 1: Install**

Run: `pnpm install --frozen-lockfile`
Expected: completes without errors.

- [ ] **Step 2: Confirm the suite runs at all**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/result/__tests__/video-model.test.ts`
Expected: PASS (this file pins today's names, so it is green before any change).

Every later `vitest` command in this plan is run with `NODE_OPTIONS=--no-experimental-webstorage` in front.

---

### Task 1: The new-look names table

**Files:**
- Create: `src/lib/result/group-names.ts`
- Create: `src/lib/result/__tests__/group-names.test.ts`
- Modify: `src/lib/result/format.ts` (whole file, 16 lines)
- Modify: `src/lib/thread-next/fallback-lines.ts:36` and `:46-53`
- Modify (comments): `src/components/result/text-result.tsx:87`, `src/lib/result/audience-layout.ts:8`, `src/lib/audience-next/audience-model.ts:54`
- Modify (tests): `src/lib/result/__tests__/video-model.test.ts`, `src/lib/result/__tests__/text-result.test.ts`, `src/lib/result/__tests__/ring-layout.test.ts`, `src/components/result/__tests__/text-result.test.tsx`, `src/components/result/__tests__/audience-panel.test.tsx`, `src/lib/thread-next/__tests__/fallback-lines.test.ts`, `src/app/(app)/dev/answers/__tests__/dev-answers.test.tsx`, `src/app/(app)/dev/audience/__tests__/fixtures.test.ts`, `src/components/thread-next/__tests__/fixtures/answers.ts` (comment only)

**Interfaces:**
- Produces: `GROUP_NAME: Record<Archetype, string>` (from `@/lib/result/group-names`); `groupName(group: string): string` (from `@/lib/result/format`, same export name as today, widened from `Archetype` to `string`).

- [ ] **Step 1: Write the failing test**

Create `src/lib/result/__tests__/group-names.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { ARCHETYPE_DISPLAY_NAME } from "@/lib/audience/archetype-names";
import { ARCHETYPES } from "@/lib/engine/wave3/persona-registry";
import { groupName } from "../format";
import { GROUP_NAME } from "../group-names";

describe("the new look's names for the ten groups", () => {
  it("names every group, in plain words", () => {
    expect(GROUP_NAME).toEqual({
      high_engager: "Commenters",
      saver: "Savers",
      lurker: "Silent viewers",
      sharer: "Sharers",
      tough_crowd: "Fast scrollers",
      purposeful_viewer: "Searchers",
      niche_deep_buyer: "Shoppers",
      niche_deep_scout: "Niche experts",
      loyalist: "Loyal followers",
      cross_niche_curiosity: "From other niches",
    });
    expect(Object.keys(GROUP_NAME).sort()).toEqual([...ARCHETYPES].sort());
  });

  it("groupName gives the table's name for each group", () => {
    for (const a of ARCHETYPES) expect(groupName(a)).toBe(GROUP_NAME[a]);
  });

  it("a slug outside the ten keeps the old fallback, in sentence case", () => {
    expect(groupName("night_owl_viewer")).toBe("Night owl viewer");
  });

  it("leaves the flag-off names alone", () => {
    expect(ARCHETYPE_DISPLAY_NAME.lurker).toBe("Quiet Watchers");
    expect(ARCHETYPE_DISPLAY_NAME.tough_crowd).toBe("Tough Crowd");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `pnpm vitest run src/lib/result/__tests__/group-names.test.ts`
Expected: FAIL, `Failed to resolve import "../group-names"`.

- [ ] **Step 3: Create the table**

Create `src/lib/result/group-names.ts`:

```ts
import type { Archetype } from "@/lib/engine/wave3/persona-registry";

/**
 * What the new look calls the ten viewer groups (spec 2026-12-04-audience-group-names). Plain words creators use
 * about their audience, true on TikTok and Instagram alike, in sentence case as written. Three kinds of thing:
 * how a viewer knows the creator (Loyal followers, From other niches), what they do with a video (Fast scrollers,
 * Silent viewers, Commenters, Savers, Sharers), and why they are here (Searchers, Shoppers, Niche experts).
 *
 * The new look only: with the flag off the app keeps `ARCHETYPE_DISPLAY_NAME` (archetype-names.ts). A name never
 * reaches the model (F7). A `Record` over `Archetype`: an archetype without a name here is a type error.
 */
export const GROUP_NAME: Record<Archetype, string> = {
  high_engager: "Commenters",
  saver: "Savers",
  lurker: "Silent viewers",
  sharer: "Sharers",
  tough_crowd: "Fast scrollers",
  purposeful_viewer: "Searchers",
  niche_deep_buyer: "Shoppers",
  niche_deep_scout: "Niche experts",
  loyalist: "Loyal followers",
  cross_niche_curiosity: "From other niches",
};
```

- [ ] **Step 4: Point `groupName()` at it**

Replace the whole of `src/lib/result/format.ts` with:

```ts
import { archetypeDisplayName } from "@/lib/audience/archetype-names";
import { GROUP_NAME } from "./group-names";

/** Seconds as `m:ss`, rounded to the whole second. */
export function timecode(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * A viewer group's name as the new look writes it ("Fast scrollers"). Any slug: one outside the ten (stored rows
 * with such slugs exist, #282) keeps the old fallback, the slug title-cased, in sentence case.
 */
export function groupName(group: string): string {
  if (Object.prototype.hasOwnProperty.call(GROUP_NAME, group)) return GROUP_NAME[group as keyof typeof GROUP_NAME];
  return archetypeDisplayName(group)
    .split(" ")
    .map((word, i) => (i === 0 ? word : word.toLowerCase()))
    .join(" ");
}
```

- [ ] **Step 5: Use it in the thread's fallback lines**

In `src/lib/thread-next/fallback-lines.ts`:

Replace line 36:
```ts
import { archetypeDisplayName } from "@/lib/audience/archetype-names";
```
with:
```ts
import { groupName } from "@/lib/result/format";
```

Delete lines 46-53 (the `sentenceCase` helper and the private `groupName`):
```ts
/** "Quiet Watchers" → "Quiet watchers" (the product writes sentence case). */
function sentenceCase(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function groupName(archetype: string): string {
  return sentenceCase(archetypeDisplayName(archetype));
}
```

`sentenceCase` has no other caller in the file (checked 2026-12-04). Then run
`grep -n "sentenceCase\|archetypeDisplayName" src/lib/thread-next/fallback-lines.ts`. Expected: no output.

- [ ] **Step 6: Run the new test**

Run: `pnpm vitest run src/lib/result/__tests__/group-names.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 7: Update the tests that pin today's names**

Use this mapping, everywhere listed below, for sentence-case names only (`Commenters`, `Savers`, `Sharers` do not change):

| Today | New |
|---|---|
| `Regulars` | `Loyal followers` |
| `Passers-by` | `From other niches` |
| `Tough crowd` | `Fast scrollers` |
| `Quiet watchers` | `Silent viewers` |
| `Purposeful viewers` | `Searchers` |
| `Deep fans` | `Shoppers` |
| `Scouts` | `Niche experts` |

- `src/lib/result/__tests__/video-model.test.ts`: lines 219-220 become
  ```ts
        "Commenters", "Savers", "Silent viewers", "Sharers", "Fast scrollers",
        "Searchers", "Shoppers", "Niche experts", "Loyal followers", "From other niches",
  ```
  and lines 376-380 become
  ```ts
    it("writes group names in sentence case", () => {
      expect(groupName("tough_crowd")).toBe("Fast scrollers");
      expect(groupName("lurker")).toBe("Silent viewers");
      expect(groupName("cross_niche_curiosity")).toBe("From other niches");
    });
  ```
  Also apply the mapping to any other name in this file (`grep -nE "Quiet watchers|Tough crowd|Purposeful viewers|Deep fans|Scouts|Regulars|Passers-by"`).
- `src/lib/result/__tests__/text-result.test.ts` lines 26-35: the mapping. Line 37 (`not.toContain("Quiet Watchers")`) stays: it guards against the stored title-case name.
- `src/components/result/__tests__/text-result.test.tsx` lines 43-52: the mapping, inside the concatenated strings (`"Silent viewers14% of your audience52%"` and so on). Line 54 (`queryByText("Quiet Watchers")`) stays.
- `src/components/result/__tests__/audience-panel.test.tsx` lines 73-84 and 92: the mapping (`["Fast scrollers", "Left by 0:03"]`, …; line 92 becomes `toEqual(["Fast scrollers", "Searchers"])`). Any other name in the file (`dotOf("Savers")` stays).
- `src/lib/result/__tests__/ring-layout.test.ts`: line 64 comment `(Passers-by, 1.5%: 15 dots)` → `(From other niches, 1.5%: 15 dots)`; line 126 → `["Commenters", "Silent viewers", "Sharers", "Loyal followers"]`; line 131 `byName["Fast scrollers"]`; line 132 `byName["Searchers"]`.
- `src/lib/thread-next/__tests__/fallback-lines.test.ts` line 70 → `lines: ["Silent viewers · stop", "Fast scrollers · scroll"]`; line 81 → `title: "Silent viewers"`.
- `src/app/(app)/dev/answers/__tests__/dev-answers.test.tsx` line 134 → `getByText("Silent viewers")`.
- `src/app/(app)/dev/audience/__tests__/fixtures.test.ts` line 83 → `name: "Silent viewers"`.
- `src/components/thread-next/__tests__/fixtures/answers.ts` line 424 comment → `…the page shows "Silent viewers" (groupName). */`. Line 438 (`{ lurker: "Quiet Watchers" }`) stays: it models a stored name.

- [ ] **Step 8: Update the comments that name the longest group**

- `src/components/result/text-result.tsx:87`: `name under it, 12 so the longest ("Purposeful viewers") stays inside the innermost dots.` → `name under it, 12 so the longest ("From other niches") stays inside the innermost dots.`
- `src/lib/result/audience-layout.ts:8`: `"Purposeful viewers" beside "Left by 0:03", so the panel stacks (the phone's layout).` → `the longest name beside "Left by 0:03" (measured with "Purposeful viewers", longer than any name now), so the panel stacks (the phone's layout).` Leave the 570 threshold as it is.
- `src/lib/audience-next/audience-model.ts:54`: `// groupName(group): "Quiet watchers"` → `// groupName(group): "Silent viewers"`.

- [ ] **Step 9: Run every touched test, and find any pin this list missed**

Run:
```bash
NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/result src/components/result src/lib/thread-next src/lib/audience-next "src/app/(app)/dev" src/components/thread-next src/components/audience-next
```
Expected: PASS. A failure that expects an old name in a new-look test: apply the mapping. A failure in a legacy test (`src/components/audience-lens`, `src/lib/surfaces`, `src/lib/audience`): stop, the change leaked into the flag-off app.

Then: `pnpm tsc --noEmit`. Expected: no errors.

- [ ] **Step 10: Commit**

```bash
git add src/lib/result src/lib/thread-next src/components/result src/lib/audience-next "src/app/(app)/dev" src/components/thread-next
git commit -m "feat(audience): plainer names for the ten viewer groups in the new look

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The landing page

**Files:**
- Modify: `src/components/marketing/attila/sample.ts:4` (comment) and `:88-97` (groups)
- Modify: `src/components/marketing/attila/hero/film-markup.ts:139-141`
- Modify (comments): `src/components/marketing/attila/platform/panels/audience.tsx:11`, `src/components/marketing/attila/platform/panels/audience-engine.ts:13`
- Modify (tests): `src/components/marketing/attila/__tests__/film-markup.test.ts`, `audience-engine.test.ts`, `strategist-engine.test.ts`, `panels.test.tsx`, `platform.test.tsx`, `scroll-engine.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1 (the landing carries names as strings).
- Produces: `SAMPLE.groups[].name` holds the new names; `RING_ORDER` in the same positions.

The landing's order logic is name-independent: `BY_SHARE` is a stable sort by share (ties keep array order), `GROUPS` sorts by index in `RING_ORDER`, the strategist lists groups gone by 0:03 in `BY_SHARE` order. Renaming in place keeps every order.

- [ ] **Step 1: Update the landing tests to the new names (they will fail)**

Apply the Task 1 mapping to every name in these files:
- `film-markup.test.ts` line 8 → `["Commenters", "Savers", "Silent viewers", "Sharers", "Fast scrollers", "Searchers", "Shoppers", "Niche experts", "Loyal followers", "From other niches"]`; line 17 → `["Savers", "Fast scrollers", "Searchers", "From other niches"]`; line 18 → `html.indexOf("Niche experts")`.
- `audience-engine.test.ts` line 32 → `["Loyal followers", "Silent viewers", "Commenters", "Sharers", "Fast scrollers", "Savers", "Niche experts", "From other niches", "Searchers", "Shoppers"]`; every `"Tough crowd"` → `"Fast scrollers"`, `"Regulars"` → `"Loyal followers"`, `"Scouts"` → `"Niche experts"` (lines 29-93, including the `it(...)` title on line 29).
- `strategist-engine.test.ts` line 32 and `panels.test.tsx` line 30: `…four groups don’t wait: Fast scrollers, Savers, From other niches and Searchers.`
- `platform.test.tsx` lines 20-37: `/Tough crowd/` → `/Fast scrollers/`, `/^Regulars/` → `/^Loyal followers/`, `/^Tough crowd/` → `/^Fast scrollers/`.
- `scroll-engine.test.ts` line 37 → `"Fast scrollers, Savers, From other niches and Searchers are gone."`; line 39 → `"Niche experts have left."`; line 43 → `…Four groups are gone by 0:03, Sharers by 0:07, Niche experts by 0:17. 460 watch to the end.`; line 74 → `"0:03 Fast scrollers, Savers, From other niches and Searchers are gone."`.

Use the Edit tool: these lines hold `’`.

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/components/marketing/attila`
Expected: FAIL in the six files above, each expecting a new name and receiving an old one.

- [ ] **Step 3: Rename the example's groups and rewrite three of them**

In `src/components/marketing/attila/sample.ts`, replace lines 88-97 with:

```ts
    { name: "Loyal followers", share: 16, stays: 64, quote: "I make whatever she posts on Sunday for the whole week.", staysFor: "A whole week planned from one shop.", scrollsWhen: "It is one recipe with no plan around it.", goneBy: null },
    { name: "Silent viewers", share: 14, stays: 38, quote: "If the food looks good, I’ll watch it for 10 seconds.", staysFor: "Food that looks good on a small budget.", scrollsWhen: "The middle drags.", goneBy: null },
    { name: "Commenters", share: 12, stays: 45, quote: "Where do you shop? Nothing is that cheap near me!", staysFor: "A price they can argue with.", scrollsWhen: "There is nothing to answer.", goneBy: null },
    { name: "Sharers", share: 12, stays: 33, quote: "I send it to my flatmates when the price is right.", staysFor: "A total they can send to a friend.", scrollsWhen: "The price comes late.", goneBy: 7 },
    { name: "Fast scrollers", share: 9, stays: 6, quote: "Show me the food in the first second or I’m gone.", staysFor: "A finished plate in the first frame.", scrollsWhen: "Anyone says hello first.", goneBy: 3 },
    { name: "Savers", share: 9, stays: 41, quote: "Saving this so I can copy the shopping list.", staysFor: "Exact amounts and the full list.", scrollsWhen: "The list is not on screen.", goneBy: 3 },
    { name: "From other niches", share: 8, stays: 4, quote: "I don’t cook. I only stop if something grabs me right away.", staysFor: "Movement and a number in the first second.", scrollsWhen: "The first second is a face talking.", goneBy: 3 },
    { name: "Searchers", share: 7, stays: 35, quote: "I came for the recipe, not the intro.", staysFor: "Steps and quantities, fast.", scrollsWhen: "The story comes before the recipe.", goneBy: 3 },
    { name: "Shoppers", share: 4, stays: 78, quote: "I need a week of lunches for under $40. Show me the plan.", staysFor: "A full week’s plan with the total.", scrollsWhen: "There is no total.", goneBy: null },
    { name: "Niche experts", share: 9, stays: 17, quote: "I’ve prepped for years. Show me a trick I don’t know.", staysFor: "A trick they have not seen.", scrollsWhen: "It is rice and chicken again.", goneBy: 17 },
```

Shares, stays and `goneBy` are unchanged on every row.

In the same file, line 4: `…four groups gone by 0:03, Sharers by 0:07, Scouts by` → `…four groups gone by 0:03, Sharers by 0:07, Niche experts by`.

- [ ] **Step 4: Rename the ring order and the comments**

In `src/components/marketing/attila/hero/film-markup.ts`:
- line 139: `…Sharers by 0:07, Scouts by 0:17, the rest stay` → `…Sharers by 0:07, Niche experts by 0:17, the rest stay`
- line 141:
  ```ts
  const RING_ORDER = ["Commenters", "Savers", "Silent viewers", "Sharers", "Fast scrollers", "Searchers", "Shoppers", "Niche experts", "Loyal followers", "From other niches"];
  ```

`src/components/marketing/attila/platform/panels/audience.tsx:11`: `at rest on Tough crowd` → `at rest on Fast scrollers`.
`src/components/marketing/attila/platform/panels/audience-engine.ts:13`: `(Tough crowd, the people` → `(Fast scrollers, the people`.

Check nothing old is left in landing source: `grep -rnE "Quiet watchers|Tough crowd|Purposeful viewers|Deep fans|Scouts|Regulars|Passers-by" src/components/marketing --exclude-dir=__tests__`. Expected: no output.

- [ ] **Step 5: Run the landing tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/components/marketing/attila`
Expected: PASS.

Check the `’` survived: `grep -c "’" src/components/marketing/attila/sample.ts` returns the same count or higher than `git show HEAD:src/components/marketing/attila/sample.ts | grep -c "’"`, and `grep -n "â€" src/components/marketing/attila/sample.ts` returns nothing.

- [ ] **Step 6: Commit**

```bash
git add src/components/marketing/attila
git commit -m "feat(landing): the example audience uses the new group names

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Verify

**Files:** none changed, except a throwaway preview page that is deleted before the end.

- [ ] **Step 1: Typecheck, build, full suite**

Run, in order:
```bash
pnpm tsc --noEmit
```
```bash
pnpm build
```
```bash
NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run
```
Expected: tsc clean; build succeeds; suite green. The suite is known to flake 0-7 tests under full load (two families plus three `composer-*.tsx` files). For any failure, ask whether it can reach this diff (names only); rerun that file alone and record the result. Report every failure with its output.

- [ ] **Step 2: Dev server**

Copy `.env.local` from the trunk checkout (`~/virtuna-v1.1/.env.local`) into this worktree if it is missing; never print it. Check the port is free: `lsof -ti:3007`. Start: `pnpm next dev --port 3007` in the background. `NEXT_PUBLIC_NEW_LOOK=true` must be set (it is in prod; check `.env.local` has it with `grep -c NEXT_PUBLIC_NEW_LOOK=true .env.local`, which prints a count, not the value).

- [ ] **Step 3: Landing page (public)**

Open `http://localhost:3007/` in the browser pane. Scroll to the audience panel and the hero film's ring. Screenshot. Check: names read "Fast scrollers", "Loyal followers"…; the strategist panel reads "…four groups don’t wait: Fast scrollers, Savers, From other niches and Searchers."; the Shoppers, Niche experts and From other niches sheets show their new lines.

- [ ] **Step 4: Ring centre fit, signed in**

`/dev/*` is behind sign-in. Use the recipe in memory `signed-in-verification-recipe` (mint the Supabase session, write the `sb-<ref>-auth-token` cookie) or mount the components on a throwaway `src/app/zz-preview/page.tsx` outside `(app)` (delete it after).

Open `/dev/audience?state=group` (the Audience page, a group's sheet open) and `/dev/answers?state=p7` (the hook's result page) at phone (375×812, opened at that size, not resized) and desktop widths. Tap the "From other niches" row (or its wedge) so its name sits in the ring's centre. Measure instead of eyeballing:

```js
// run in the page (as a string body, no named helpers: see the recipe's __name trap).
// Measures the centre name against "Purposeful viewers", the old longest, which the ring was sized for.
(function () {
  var t = Array.prototype.find.call(document.querySelectorAll("svg text"), function (n) { return n.textContent === "From other niches"; });
  if (!t) return "centre name not found: tap the From other niches row first";
  var probe = t.cloneNode(false);
  probe.textContent = "Purposeful viewers";
  t.parentNode.appendChild(probe);
  var r = { fromOtherNiches: Math.round(t.getBBox().width), purposefulViewers: Math.round(probe.getBBox().width) };
  probe.remove();
  return r;
})()
```

Expected: `fromOtherNiches` < `purposefulViewers`, and nothing overlaps the innermost dots in the screenshot. Screenshot each state.

- [ ] **Step 5: Video result groups panel**

Open `/dev/result?fixture=early` (the video result on a recorded run) and its Audience tab. Check the groups panel rows show the new names, and that where the panel is side by side (the panel 570px wide or more), each name sits beside its "Left by 0:03" / "To the end" on one line. Screenshot phone and desktop.

- [ ] **Step 6: Flag off**

Stop the server. Start it with `NEXT_PUBLIC_NEW_LOOK=false pnpm next dev --port 3007`. Open a legacy screen that names groups (the old `/audience` page, signed in). Expected: "Quiet Watchers", "Tough Crowd" as before. Screenshot. Stop the server.

- [ ] **Step 7: Clean up and report**

Delete `src/app/zz-preview/` if it was made. Stop every dev server started here. `git status` shows a clean tree. Report to the owner: what was checked, the screenshots, the measured widths, any suite failures with output. Push and PR only if the owner asks.
