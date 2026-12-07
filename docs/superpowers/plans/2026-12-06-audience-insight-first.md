# Audience pages, insight-first — Implementation Plan (PR 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the new-look audience page, overview and Compare so each leads with Attila's written read (summary, interests, what works, what falls flat) and two next steps, instead of near-uniform group percentages.

**Architecture:** The pure models (`src/lib/audience-next/`) gain the read's fields from data already loaded (`signature.summary`, `interest_tags`, `what_resonates`, `what_falls_flat`, the read's date); the overview loses its percent standouts; Compare gains the two reads side by side and an honest headline. The client screens (`src/components/audience-next/`) are rearranged into one reading order. No query, migration or paid call is added. Faces (spec §7) are a later PR, not this plan.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript, Tailwind v4 (container queries `@container` / `@min-[…]`), Vitest + happy-dom + Testing Library + vitest-axe.

**Spec:** `docs/superpowers/specs/2026-12-06-audience-insight-first-design.md` (§4 page, §5 overview, §6 Compare, §8 words, §9 craft, §10 testing).

## Global Constraints

- New-look code only: `src/lib/audience-next/`, `src/components/audience-next/`, `src/app/(app)/audience/`, `src/app/(app)/dev/audience/`. The flag-off app must render exactly as before.
- Every word comes from `src/lib/audience-next/audience-words.ts`. The part never says: test(s), thread, calibrat…, persona…, sync…, source, simulated, audiences (any case), nor "General" with a capital (`NEVER` in `__tests__/audience-words.test.ts`).
- Model text is shown as stored: never rewrite or summarise `summary`, `what_resonates`, `what_falls_flat`.
- Monochrome: no accent, no new colour. Use the tokens already in these files: `text-foreground`, `text-foreground-secondary`, `bg-surface`, `bg-surface-sunken`, `border-border`, `shadow-[var(--shadow-rest)]`, `rounded-3xl` (16 px card).
- Pure modules (`src/lib/audience-next/*.ts` except `read-audience-page.ts` and `read-audience-roster.ts`) import no React, Next, Supabase or repository (`__tests__/purity.test.ts`).
- No new database query and no paid call.
- Values, verbatim: `READ_STALE_DAYS = 30`, `INTERESTS_MAX = 8`, `CARD_INTERESTS = 3`, `HEADLINE_GAP_MIN = 5`, `RING_SCALE = 0.63` (the 286 ring drawn at about 180 px), page column `max-w-[720px]`, texts side by side from a container of 560, the ring beside the group rows from 600, Compare's reads in columns from 640.
- Words, verbatim: "Try a video on them", "Ideas for them", "Who they are", "In a sentence", "Interests", "Both", "Only {label}", "Their groups are within {n} points" ("1 point"), "Mostly {a} and {b}", "Read today", "Read yesterday", "Read {n} days ago", "Read {n} months ago" (from 60 days, a month = 30 days), "{n} followers" ("1 follower"), the Ideas field "Give me video ideas that would work with this audience. What works with them: {works}".
- Tests use real fixtures (`src/lib/audience-next/__tests__/audiences.ts`, `src/app/(app)/dev/audience/fixtures.ts`); mocks only for I/O and the build-time flag. Component tests start with `/** @vitest-environment happy-dom */`.
- Commands (run from the worktree root):
  - one test file: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <path>`
  - types: `node node_modules/typescript/bin/tsc --noEmit -p .`
  - lint: `node node_modules/eslint/bin/eslint.js <files>`
- Commits: `type(scope): description`, body ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. The repo's post-commit hook pushes every commit: never `git commit --amend` a commit (the pushed copy diverges and every later auto-push fails); fix forward with a new commit.

---

### Task 1: The new words

**Files:**
- Modify: `src/lib/audience-next/audience-words.ts`
- Test: `src/lib/audience-next/__tests__/audience-words.test.ts`

Additive only: old keys (`simulate`, `groups`, `closeToGeneral`) and functions (`moreGroup`, `fewerGroup`) stay until the task that removes their last user.

**Interfaces:**
- Produces (all exported from `audience-words.ts`):
  - `AUDIENCE_STRINGS.tryVideo` "Try a video on them", `.ideas` "Ideas for them", `.whoTheyAre` "Who they are", `.inASentence` "In a sentence", `.interests` "Interests", `.both` "Both"
  - `daysSince(iso: string | null | undefined, now: Date): number | null`
  - `readAgo(days: number): string`
  - `interestWord(tag: string): string | null`
  - `ideasPrompt(works: string): string`
  - `mostly(a: string, b: string | null): string`
  - `onlyOf(label: string): string`
  - `groupsClose(n: number): string`
  - `followersWord(n: number): string`
  - `factsLine(kind: AudienceKind, platform: string | null, followers: string | null): string`

- [ ] **Step 1: Write the failing tests**

In `audience-words.test.ts`, add to the import list: `daysSince, readAgo, interestWord, ideasPrompt, mostly, onlyOf, groupsClose, followersWord, factsLine`. Add to `TABLE` (the word-for-word copy of `AUDIENCE_STRINGS`), keeping every existing entry:

```ts
  tryVideo: "Try a video on them",
  ideas: "Ideas for them",
  whoTheyAre: "Who they are",
  inASentence: "In a sentence",
  interests: "Interests",
  both: "Both",
```

Append this describe block before `describe("the words never said", …)`:

```ts
describe("insight-first words (spec 2026-12-06 section 8)", () => {
  it("the read's age in whole UTC days", () => {
    expect(daysSince("2026-11-25T01:00:00Z", NOW)).toBe(0);
    expect(daysSince("2026-11-24T23:59:00Z", NOW)).toBe(1);
    expect(daysSince("2026-08-05T10:00:00Z", NOW)).toBe(112);
    expect(daysSince("2026-12-01T00:00:00Z", NOW)).toBe(0); // ahead of now: today
    expect(daysSince("", NOW)).toBeNull();
    expect(daysSince("not a date", NOW)).toBeNull();
    expect(daysSince(null, NOW)).toBeNull();
  });

  it("readAgo: today, yesterday, days, then months from 60", () => {
    expect(readAgo(0)).toBe("Read today");
    expect(readAgo(1)).toBe("Read yesterday");
    expect(readAgo(2)).toBe("Read 2 days ago");
    expect(readAgo(59)).toBe("Read 59 days ago");
    expect(readAgo(60)).toBe("Read 2 months ago");
    expect(readAgo(400)).toBe("Read 13 months ago");
  });

  it("an interest tag as words", () => {
    expect(interestWord("visual_effects")).toBe("Visual effects");
    expect(interestWord("ai_art")).toBe("AI art");
    expect(interestWord("  diy-home  ")).toBe("DIY home");
    expect(interestWord("Magic Tricks")).toBe("Magic tricks");
    expect(interestWord("___")).toBeNull();
  });

  it("the Ideas field, the fallback line, the sides, the honest headline", () => {
    expect(ideasPrompt(" Hooks that start mid-action. ")).toBe(
      "Give me video ideas that would work with this audience. What works with them: Hooks that start mid-action.",
    );
    expect(mostly("Silent viewers", "Commenters")).toBe("Mostly silent viewers and commenters");
    expect(mostly("From other niches", null)).toBe("Mostly from other niches");
    expect(onlyOf("@leo.makes")).toBe("Only @leo.makes");
    expect(groupsClose(3)).toBe("Their groups are within 3 points");
    expect(groupsClose(1)).toBe("Their groups are within 1 point");
  });

  it("followers and the identity line", () => {
    expect(followersWord(86_500_000)).toBe("86.5M followers");
    expect(followersWord(1)).toBe("1 follower");
    expect(factsLine("own", "tiktok", "86.5M followers")).toBe("TikTok · 86.5M followers");
    expect(factsLine("other", "tiktok", null)).toBe("Another creator · TikTok");
    expect(factsLine("own", "custom", null)).toBe("");
    expect(factsLine("described", "tiktok", "2K followers")).toBe("Described by you");
  });
});
```

In the `"no function's output holds one"` test, add these outputs to its `outputs` array:

```ts
      readAgo(0), readAgo(1), readAgo(12), readAgo(90),
      interestWord("ai_art")!, ideasPrompt("Hooks that start mid-action."),
      mostly("Silent viewers", "Commenters"), onlyOf("@leo.makes"), groupsClose(1), groupsClose(4),
      followersWord(1200), factsLine("other", "tiktok", "1.2K followers"),
```

- [ ] **Step 2: Run the test to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/audience-words.test.ts`
Expected: FAIL — the new imports are not exported and `AUDIENCE_STRINGS` lacks the new keys.

- [ ] **Step 3: Implement**

In `audience-words.ts`:

1. Add the import under the existing `roundRatio` import:

```ts
import { viewsWord } from "@/lib/posted/posted-words";
```

2. In `AUDIENCE_STRINGS`, after `compareLoading: "Loading the comparison",` add:

```ts
  // Insight-first (spec 2026-12-06-audience-insight-first, section 8).
  tryVideo: "Try a video on them",
  ideas: "Ideas for them",
  whoTheyAre: "Who they are",
  inASentence: "In a sentence",
  interests: "Interests",
  both: "Both",
```

3. Append at the end of the file:

```ts
const DAY_MS = 86_400_000;

/** Whole UTC days from `iso` to `now`; a date ahead of `now` is 0; null for no date or a bad one. */
export function daysSince(iso: string | null | undefined, now: Date): number | null {
  if (typeof iso !== "string" || iso.trim() === "") return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor(now.getTime() / DAY_MS) - Math.floor(ms / DAY_MS));
}

/** "Read today", "Read yesterday", "Read 12 days ago"; from 60 days "Read 2 months ago" (a month is 30 days). */
export function readAgo(days: number): string {
  if (days <= 0) return "Read today";
  if (days === 1) return "Read yesterday";
  if (days < 60) return `Read ${days} days ago`;
  return `Read ${Math.floor(days / 30)} months ago`;
}

/** Short words a tag spells in capitals. */
const ACRONYMS: Readonly<Record<string, string>> = {
  ai: "AI", asmr: "ASMR", diy: "DIY", fyp: "FYP", grwm: "GRWM", nyc: "NYC", ootd: "OOTD", pov: "POV", ugc: "UGC", vfx: "VFX",
};

/** A stored interest tag as words: "visual_effects" → "Visual effects", "ai_art" → "AI art"; nothing left is null. */
export function interestWord(tag: string): string | null {
  const words = tag.trim().toLowerCase().split(/[\s_-]+/).filter(Boolean).map((w) => ACRONYMS[w] ?? w);
  if (words.length === 0) return null;
  const [first, ...rest] = words as [string, ...string[]];
  const lead = first === first.toUpperCase() ? first : `${first[0]!.toUpperCase()}${first.slice(1)}`;
  return [lead, ...rest].join(" ");
}

/** Ideas for them's pre-filled field (Make): what works with this audience, as the read wrote it. */
export const ideasPrompt = (works: string): string =>
  `Give me video ideas that would work with this audience. What works with them: ${works.trim()}`;

const lowerFirst = (s: string): string => (s === "" ? s : `${s[0]!.toLowerCase()}${s.slice(1)}`);

/** An overview card with groups and no summary: "Mostly silent viewers and commenters"; one group: "Mostly silent viewers". */
export const mostly = (a: string, b: string | null): string =>
  b === null ? `Mostly ${lowerFirst(a)}` : `Mostly ${lowerFirst(a)} and ${lowerFirst(b)}`;

/** Compare's interests: "Only @leo.makes". */
export const onlyOf = (label: string): string => `Only ${label}`;

/** Compare's headline when no gap reaches `HEADLINE_GAP_MIN`: "Their groups are within 3 points" ("1 point"). */
export const groupsClose = (n: number): string => `Their groups are within ${n} ${n === 1 ? "point" : "points"}`;

/** "86.5M followers", "1 follower". */
export const followersWord = (n: number): string => `${viewsWord(n)} ${n === 1 ? "follower" : "followers"}`;

/**
 * The identity row's line: "TikTok · 86.5M followers"; another creator's starts "Another creator · "; a
 * description's is "Described by you"; "" when nothing is known. The overview gives no followers.
 */
export function factsLine(kind: AudienceKind, platform: string | null, followers: string | null): string {
  if (kind === "described") return S.describedBy;
  return joined([kind === "other" ? S.anotherCreator : null, platformName(platform), followers]);
}
```

- [ ] **Step 4: Run the test to see it pass**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/audience-words.test.ts`
Expected: PASS. Then `node node_modules/typescript/bin/tsc --noEmit -p .` — expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/audience-next/audience-words.ts src/lib/audience-next/__tests__/audience-words.test.ts
git commit -m "feat(audience): the insight-first words" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: The page model reads the read

**Files:**
- Modify: `src/lib/audience-next/audience-model.ts`
- Modify: `src/lib/audience-next/__tests__/audiences.ts` (the `signature()` builder)
- Test: `src/lib/audience-next/__tests__/audience-model.test.ts`

**Interfaces:**
- Consumes (Task 1): `daysSince`, `readAgo`, `interestWord`, `ideasPrompt`, `followersWord`, `factsLine`.
- Produces (exported from `audience-model.ts`):
  - `READ_STALE_DAYS = 30`, `INTERESTS_MAX = 8`
  - `interestsOf(tags: unknown): string[]`
  - `summaryOf(a: Audience): string | null`
  - `readDaysOf(a: Audience, now: Date): number | null`
  - `identityOf(a, accounts, audiences): Identity` (now exported; `Identity` exported too)
  - `AudiencePage` gains `facts: string`, `read: { words: string; stale: boolean } | null`, `summary: string | null`, `interests: string[]`, `ideasPrompt: string | null`.

- [ ] **Step 1: Extend the test builder**

In `src/lib/audience-next/__tests__/audiences.ts`, add to `SignatureSpec`:

```ts
  summary?: string;
  interests?: string[];
```

and in `signature()` replace `interest_tags: [],` with `interest_tags: spec.interests ?? [],` and `summary: "",` with `summary: spec.summary ?? "",`.

- [ ] **Step 2: Write the failing tests**

Append to `src/lib/audience-next/__tests__/audience-model.test.ts` (it already imports `* as A from "./audiences"` and `audiencePageOf`; add `READ_STALE_DAYS, INTERESTS_MAX, interestsOf, summaryOf` to its `../audience-model` import):

```ts
describe("the read, insight-first (spec 2026-12-06 section 4)", () => {
  const NOW = new Date("2026-11-25T12:00:00Z");
  const page = (audience: Parameters<typeof A.own>[0], spec: A.SignatureSpec, over: { snapshot?: ReturnType<typeof A.snapshot> | null } = {}) => {
    const a = A.own(audience, spec);
    return audiencePageOf(
      { audience: a, audiences: [a], accounts: [A.account()], defaultId: null, snapshot: over.snapshot ?? null, posts: [], pillars: [] },
      NOW,
    );
  };

  it("the summary as written, the interests as words, at most eight, each once", () => {
    const p = page({}, {
      summary: "  A made-up crowd that rewards a payoff.  ",
      interests: ["visual_effects", "ai_art", "AI_ART", "magic", "a", "b", "c", "d", "e", "f"],
    });
    expect(p.summary).toBe("A made-up crowd that rewards a payoff.");
    expect(p.interests).toEqual(["Visual effects", "AI art", "Magic", "A", "B", "C", "D", "E"]);
    expect(p.interests).toHaveLength(INTERESTS_MAX);
  });

  it("no summary and no tags: null and none", () => {
    const p = page({}, {});
    expect(p.summary).toBeNull();
    expect(p.interests).toEqual([]);
    expect(summaryOf(A.own())).toBeNull();
    expect(interestsOf("not a list")).toEqual([]);
  });

  it("the read's age, stale only past READ_STALE_DAYS", () => {
    expect(READ_STALE_DAYS).toBe(30);
    expect(page({}, { scrapedAt: "2026-10-26T09:00:00Z" }).read).toEqual({ words: "Read 30 days ago", stale: false });
    expect(page({}, { scrapedAt: "2026-10-25T09:00:00Z" }).read).toEqual({ words: "Read 31 days ago", stale: true });
    expect(page({}, { scrapedAt: "2026-08-05T09:00:00Z" }).read).toEqual({ words: "Read 3 months ago", stale: true });
  });

  it("the identity line names the platform and, with a snapshot, the followers", () => {
    expect(page({}, {}).facts).toBe("TikTok");
    expect(page({}, {}, { snapshot: A.snapshot({ follower_count: 86_500_000 }) }).facts).toBe("TikTok · 86.5M followers");
  });

  it("Ideas for them's field comes from what works; none without it", () => {
    expect(page({}, { works: "Hooks that start mid-action." }).ideasPrompt).toBe(
      "Give me video ideas that would work with this audience. What works with them: Hooks that start mid-action.",
    );
    expect(page({}, {}).ideasPrompt).toBeNull();
  });
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/audience-model.test.ts`
Expected: FAIL — `READ_STALE_DAYS`, `interestsOf`, `summaryOf` are not exported; `p.summary` is undefined.

- [ ] **Step 4: Implement**

In `audience-model.ts`:

1. Extend the words import to:

```ts
import {
  AUDIENCE_STRINGS, accountLine, choiceLine, daysSince, factsLine, followersWord, ideasPrompt, interestWord, readAgo, readOn, sourceLine,
  timesUsual, topicChip, videosTitle,
} from "./audience-words";
```

2. After `export const SETTLE_MAX_MS = 30_000; …` add:

```ts
export const READ_STALE_DAYS = 30; // a read older than this shows Read again beside its age
export const INTERESTS_MAX = 8; // interests shown under the summary
```

3. In `interface AudiencePage`, after `source: …;` add:

```ts
  facts: string; // the identity row's line (`factsLine`): "TikTok · 86.5M followers"; "" when nothing is known
  read: { words: string; stale: boolean } | null; // "Read 4 months ago", stale past READ_STALE_DAYS; null with no read date
  summary: string | null; // the read's summary as written; null when it has none
  interests: string[]; // the read's interest tags as words, its order, each once, at most INTERESTS_MAX
  ideasPrompt: string | null; // Ideas for them's pre-filled field; null without what works
```

4. After `splitFirst` (the texts section) add:

```ts
/** The read's interest tags as words, in its order, each once, at most `INTERESTS_MAX`. */
export function interestsOf(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    if (typeof tag !== "string") continue;
    const word = interestWord(tag);
    if (word === null || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase());
    out.push(word);
    if (out.length === INTERESTS_MAX) break;
  }
  return out;
}

/** Attila's summary of the audience, as written; null when the read has none. */
export const summaryOf = (a: Audience): string | null => textOf(a.signature?.summary);

/** Whole days since the read (`provenance.scraped_at`, else `calibration.scraped_at`); null with no date. */
export const readDaysOf = (a: Audience, now: Date): number | null =>
  daysSince(textOf(a.signature?.provenance?.scraped_at) ?? textOf(a.calibration?.scraped_at), now);
```

5. Export the identity: change `interface Identity {` to `export interface Identity {` and `function identityOf(` to `export function identityOf(`.

6. In `audiencePageOf`, after `const goal: GoalIntent = …;` add:

```ts
  const days = readDaysOf(a, now);
  const followers =
    kind === "described" || thin || !input.snapshot || typeof input.snapshot.follower_count !== "number" || !Number.isFinite(input.snapshot.follower_count)
      ? null
      : followersWord(input.snapshot.follower_count);
  const works = textOf(a.signature?.audience?.what_resonates);
```

and in the returned object, after `source,` add:

```ts
    facts: factsLine(kind, platform, followers),
    read: days === null ? null : { words: readAgo(days), stale: days > READ_STALE_DAYS },
    summary: summaryOf(a),
    interests: interestsOf(a.signature?.audience?.interest_tags),
    ideasPrompt: works === null ? null : ideasPrompt(works),
```

7. `withName` in `src/components/audience-next/audience-next.tsx` spreads `page`, so it carries the new fields unchanged: no edit there.

- [ ] **Step 5: Run the tests to see them pass**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next`
Expected: PASS (all audience-next model tests). Then `node node_modules/typescript/bin/tsc --noEmit -p .`. Expected: errors only where a hand-built `AudiencePage` lacks the new fields (dev fixtures and tests that write a page by hand). Fix each by spreading a real page or adding the five fields with real values (`facts: ""`, `read: null`, `summary: null`, `interests: []`, `ideasPrompt: null`), then tsc must exit 0.

- [ ] **Step 6: Commit**

```bash
git add -A src/lib/audience-next src/app/\(app\)/dev/audience src/components/audience-next
git commit -m "feat(audience): the page model carries the read's summary, interests and age" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The overview model shows the read, not percent gaps

**Files:**
- Modify: `src/lib/audience-next/overview-model.ts`
- Modify: `src/lib/audience-next/read-audience-roster.ts` (`readOverview` passes the clock)
- Modify: `src/app/(app)/dev/audience/fixtures.ts` (`DEV_OVERVIEW`, `DEV_OVERVIEW_ONE` pass `DEV_NOW`)
- Modify: `src/app/(app)/audience/__tests__/page.test.ts` (its one `overviewOf` call)
- Test: replace `src/lib/audience-next/__tests__/overview-model.test.ts` entirely

**Interfaces:**
- Consumes (Task 2): `identityOf`, `summaryOf`, `readDaysOf`, `interestsOf`, `groupsOf`, `ownAudiences`, `switcherChoicesOf`; (Task 1): `readAgo`, `mostly`, `factsLine`.
- Produces:
  - `CARD_INTERESTS = 3`
  - `OverviewCard = { id; name; line: string; face; isDefault; read: string | null; summary: string | null; interests: string[]; fallback: string | null; hasGroups: boolean }`
  - `overviewOf(audiences, accounts, defaultId, now: Date): AudienceOverview`
  - Removed: `STANDOUT_MIN`, `GroupPercent`, `Standout`, `Standouts`, `GENERAL_PERCENTS`, `standoutsOf` (the overview card's percent lines go; `overview-card.tsx` still compiles until Task 7 only if it stops reading them — so this task also stubs the card, see Step 4.5).

- [ ] **Step 1: Write the failing test (replace the whole file)**

`src/lib/audience-next/__tests__/overview-model.test.ts`:

```ts
/**
 * The overview's model (spec 2026-12-06-audience-insight-first, section 5): one card per audience of the
 * creator's own, each with the read in words (summary, interests, age) instead of percent gaps; the
 * invitation; whether Compare has anything. Real fixtures (`./audiences`), the real ring counts.
 */
import { describe, expect, it } from "vitest";
import { GENERAL_AUDIENCE, PRESET_AUDIENCES } from "@/lib/audience/audience-repo";
import { groupsOf } from "../audience-model";
import { CARD_INTERESTS, inviteOf, overviewOf } from "../overview-model";
import * as A from "./audiences";

const NOW = new Date("2026-11-25T12:00:00Z");
const ACCOUNTS = [A.account()];
const MINE = A.own({}, { summary: "A made-up crowd that rewards a payoff.", interests: ["visual_effects", "ai_art", "magic", "travel"], scrapedAt: "2026-08-05T09:00:00Z" });
const LEO = A.other({ id: A.uuid(2), name: "@leo.makes" }, { handle: "leo.makes" });
const EMPTY = A.described({ id: A.uuid(3), name: "Nobody yet" }, { personas: [] });

describe("overviewOf — the cards", () => {
  it("only the creator's own audiences, the switcher's order", () => {
    const o = overviewOf([GENERAL_AUDIENCE, ...PRESET_AUDIENCES, LEO, MINE], ACCOUNTS, null, NOW);
    expect(o.cards.map((c) => c.id)).toEqual([MINE.id, LEO.id]);
  });

  it("a card with a read: the summary as written, the first three interests, the age, the platform line", () => {
    const [card] = overviewOf([MINE], ACCOUNTS, null, NOW).cards;
    expect(card!.summary).toBe("A made-up crowd that rewards a payoff.");
    expect(CARD_INTERESTS).toBe(3);
    expect(card!.interests).toEqual(["Visual effects", "AI art", "Magic"]);
    expect(card!.read).toBe("Read 3 months ago");
    expect(card!.line).toBe("TikTok");
    expect(card!.fallback).toBeNull();
    expect(card!.hasGroups).toBe(true);
  });

  it("another creator's line, and no summary: the two largest groups in words", () => {
    const [card] = overviewOf([LEO], ACCOUNTS, null, NOW).cards;
    const [first, second] = groupsOf(LEO).groups;
    expect(card!.line).toBe("Another creator · TikTok");
    expect(card!.summary).toBeNull();
    expect(card!.fallback).toBe(`Mostly ${first!.name[0]!.toLowerCase()}${first!.name.slice(1)} and ${second!.name[0]!.toLowerCase()}${second!.name.slice(1)}`);
  });

  it("no groups: no fallback, no Compare from it", () => {
    const [card] = overviewOf([EMPTY], ACCOUNTS, null, NOW).cards;
    expect(card!.hasGroups).toBe(false);
    expect(card!.fallback).toBeNull();
    expect(card!.line).toBe("Described by you");
  });

  it("the default is marked", () => {
    expect(overviewOf([MINE, LEO], ACCOUNTS, LEO.id, NOW).cards.map((c) => c.isDefault)).toEqual([false, true]);
  });
});

describe("overviewOf — the invitation and Compare", () => {
  it("one audience asks for another creator's; more, a new audience", () => {
    expect(inviteOf(1)).toBe("creator");
    expect(overviewOf([MINE], ACCOUNTS, null, NOW).invite).toBe("creator");
    expect(overviewOf([MINE, LEO], ACCOUNTS, null, NOW).invite).toBe("new");
  });

  it("Compare needs one audience with groups", () => {
    expect(overviewOf([EMPTY], ACCOUNTS, null, NOW).canCompare).toBe(false);
    expect(overviewOf([EMPTY, MINE], ACCOUNTS, null, NOW).canCompare).toBe(true);
  });
});
```

If `A.described` with `personas: []` still yields groups (it falls back to legacy `personas`, which `BASE` holds empty), the `EMPTY` case is correct as written; check with `groupsOf(EMPTY).groups.length === 0` while writing.

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/overview-model.test.ts`
Expected: FAIL — `CARD_INTERESTS` is not exported; cards have no `summary`.

- [ ] **Step 3: Implement (replace `overview-model.ts` entirely)**

```ts
/**
 * overview-model.ts — `/audience`'s overview (spec 2026-12-06-audience-insight-first, section 5): one card
 * per audience of the creator's own, in the switcher's order, each with Attila's read in words: the summary as
 * written, its first interests, how long ago it was read. A card with groups and no summary names its two
 * largest groups. Pure (`__tests__/purity.test.ts`); the clock is given (`now`).
 */
import type { Audience } from "@/lib/audience/audience-types";
import {
  groupsOf, identityOf, interestsOf, ownAudiences, readDaysOf, summaryOf, switcherChoicesOf, type AccountRef, type Face,
} from "./audience-model";
import { factsLine, mostly, readAgo } from "./audience-words";

/** Interests a card shows (one line). */
export const CARD_INTERESTS = 3;

export interface OverviewCard {
  id: string;
  name: string;
  /** "TikTok", "Another creator · TikTok", "Described by you"; "" when nothing is known. */
  line: string;
  face: Face;
  isDefault: boolean;
  /** "Read 4 months ago"; null with no read date. */
  read: string | null;
  /** The read's summary as written; null when it has none. */
  summary: string | null;
  /** The first `CARD_INTERESTS` interests, as words. */
  interests: string[];
  /** Groups and no summary: "Mostly silent viewers and commenters"; else null. */
  fallback: string | null;
  hasGroups: boolean;
}
export type Invite = "creator" | "new";
export interface AudienceOverview {
  cards: OverviewCard[];
  invite: Invite;
  canCompare: boolean;
}
export type OverviewRead = { kind: "failed" } | { kind: "none" } | { kind: "overview"; overview: AudienceOverview };

/** The invitation card's kind: one audience asks for another creator's; any other count, a new audience. */
export function inviteOf(count: number): Invite {
  return count === 1 ? "creator" : "new";
}

export function overviewOf(
  audiences: readonly Audience[],
  accounts: readonly AccountRef[],
  defaultId: string | null,
  now: Date,
): AudienceOverview {
  const byId = new Map(ownAudiences(audiences).map((a) => [a.id, a]));
  const cards = switcherChoicesOf(audiences, accounts, defaultId).map((choice): OverviewCard => {
    const a = byId.get(choice.id)!;
    const { kind, platform } = identityOf(a, accounts, audiences);
    const { groups } = groupsOf(a);
    const days = readDaysOf(a, now);
    const summary = summaryOf(a);
    return {
      id: choice.id,
      name: choice.name,
      line: factsLine(kind, platform, null),
      face: choice.face,
      isDefault: choice.selected,
      read: days === null ? null : readAgo(days),
      summary,
      interests: interestsOf(a.signature?.audience?.interest_tags).slice(0, CARD_INTERESTS),
      fallback: summary === null && groups.length > 0 ? mostly(groups[0]!.name, groups[1]?.name ?? null) : null,
      hasGroups: groups.length > 0,
    };
  });
  return { cards, invite: inviteOf(cards.length), canCompare: cards.some((c) => c.hasGroups) };
}
```

- [ ] **Step 4: Callers pass the clock**

1. `read-audience-roster.ts`: change the signature to `export async function readOverview(s: SupabaseClient, userId: string, deps: RosterDeps = ROSTER_DEPS, now: Date = new Date()): Promise<OverviewRead>` and the call to `overviewOf(roster.audiences, roster.accounts, roster.defaultId, now)`.
2. `src/app/(app)/dev/audience/fixtures.ts`: `overviewOf(DEV_AUDIENCES, accounts, NIA.id, DEV_NOW)` and `overviewOf([NIA], accounts, NIA.id, DEV_NOW)`.
3. `src/app/(app)/audience/__tests__/page.test.ts` line ~101: `overviewOf([A.own()], [A.account()], null, new Date("2026-11-25T12:00:00Z"))`.
4. `src/components/audience-next/__tests__/overview-screen.test.tsx` line ~21: pass `new Date("2026-11-25T12:00:00Z")` as the fourth argument (its standout assertions are rewritten in Task 7; leave them failing-free by deleting only the assertions that read `standouts`/`arcs`/`MiniRing` now, and note each in the report).
5. **Keep `overview-card.tsx` compiling** until Task 7: replace its body section that reads `standouts` and `arcs` (the `MiniRing` line, the `Gap`/`Arrow` helpers and the `standouts.*` paragraphs) with:

```tsx
      <div id={`${id}-about`} className="mt-3 flex flex-col gap-1.5 text-meta">
        <p className="text-foreground-secondary">{card.summary ?? card.fallback ?? S.noGroupsYet}</p>
      </div>
```

and remove the now-unused imports (`MiniRing`, `fewerGroup`, `moreGroup`, `versusWord`, `Standout`). Task 7 replaces this card fully.

- [ ] **Step 5: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next src/app/\(app\)/audience src/app/\(app\)/dev/audience src/components/audience-next/__tests__/overview-screen.test.tsx`
Expected: PASS. Then tsc exit 0, and `grep -rn "GENERAL_PERCENTS\|standoutsOf\|STANDOUT_MIN" src/lib/audience-next src/components/audience-next src/app` prints nothing.

- [ ] **Step 6: Commit**

```bash
git add -A src/lib/audience-next src/components/audience-next src/app/\(app\)/audience src/app/\(app\)/dev/audience
git commit -m "feat(audience): overview cards carry the read, not percent gaps" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Compare's model — the two reads and an honest headline

**Files:**
- Modify: `src/lib/audience-next/compare-model.ts`
- Test: `src/lib/audience-next/__tests__/compare-model.test.ts`

**Interfaces:**
- Consumes (Task 2): `summaryOf`, `interestsOf`; `firstSentence` from `@/lib/thread-next/first-sentence`.
- Produces:
  - `HEADLINE_GAP_MIN = 5`
  - `SideRead = { sentence: string | null; works: string | null; flat: string | null; interests: string[] }`
  - `CompareSide` gains `read: SideRead`
  - `Comparison` gains `spread: number` (the largest |gap| of the rows both sides have; 0 when none); `biggest` is null unless `|biggest.gap| >= HEADLINE_GAP_MIN`
  - `SharedInterests = { both: string[]; onlyA: string[]; onlyB: string[] }`, `sharedInterests(a: SideRead, b: SideRead): SharedInterests`

- [ ] **Step 1: Write the failing tests**

Append to `compare-model.test.ts` (add `HEADLINE_GAP_MIN, sharedInterests, sidesOf, generalSide` to its `../compare-model` import if missing):

```ts
describe("Compare, insight-first (spec 2026-12-06 section 6)", () => {
  it("each side carries its read: the summary's first sentence, what works, what falls flat, interests", () => {
    const mine = A.own({}, { summary: "A made-up crowd. It rewards a payoff.", works: "Hooks mid-action.", flat: "Slow intros.", interests: ["ai_art"] });
    const [side] = sidesOf([mine], [A.account()], null);
    expect(side!.read).toEqual({ sentence: "A made-up crowd.", works: "Hooks mid-action.", flat: "Slow intros.", interests: ["AI art"] });
  });

  it("viewers in general: their own words, never the baseline's summary", () => {
    const g = generalSide();
    expect(g.read.sentence).toBe("Who Attila simulates without an audience");
    expect(g.read.works).toBe("A strong opening, a clear payoff, and something relatable, funny or genuinely useful.");
    expect(g.read.flat).toBe("A slow start, over-promising hype, or a payoff that never arrives.");
    expect(g.read.interests.length).toBeGreaterThan(0);
  });

  it("shared interests: both, then each side's own, in each side's order, case aside", () => {
    const read = (interests: string[]) => ({ sentence: null, works: null, flat: null, interests });
    expect(sharedInterests(read(["Magic", "AI art", "Travel"]), read(["Travel", "Cooking", "magic"]))).toEqual({
      both: ["Magic", "Travel"],
      onlyA: ["AI art"],
      onlyB: ["Cooking"],
    });
  });

  it("the headline names a gap only from HEADLINE_GAP_MIN points; under it, the spread", () => {
    expect(HEADLINE_GAP_MIN).toBe(5);
    const four = compareOf(side("a", [pg("high_engager", 14)]), side("b", [pg("high_engager", 10)]));
    expect(four.biggest).toBeNull();
    expect(four.spread).toBe(4);
    const five = compareOf(side("a", [pg("high_engager", 15)]), side("b", [pg("high_engager", 10)]));
    expect(five.biggest?.group).toBe("high_engager");
    expect(five.spread).toBe(5);
    const none = compareOf(side("a", [pg("saver", 10)]), side("b", [pg("saver", 10)]));
    expect(none.biggest).toBeNull();
    expect(none.spread).toBe(0);
  });
});
```

`side(id, groups)` and `pg(group, percent)` are the file's existing hand-made helpers; if `side` builds a `CompareSide` literal, add `read: { sentence: null, works: null, flat: null, interests: [] }` to it.

Existing tests: in `"the biggest gap first; equal gaps in the ring's order"` any fixture whose largest gap is under 5 points now gives `biggest === null`. Raise those fixture percents so the largest gap is at least 5 while keeping what each case checks (which group wins, and the ring-order tie-break), and record the edit in the report.

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/compare-model.test.ts`
Expected: FAIL — `HEADLINE_GAP_MIN` / `sharedInterests` not exported; `side.read` undefined.

- [ ] **Step 3: Implement**

In `compare-model.ts`:

1. Imports: add `interestsOf, summaryOf` to the `./audience-model` import and add `import { firstSentence } from "@/lib/thread-next/first-sentence";`.
2. After `export const COMPARE_HREF = "/audience/compare";` add:

```ts
/** The smallest gap, in points, the headline names; under it the headline says how close the groups are. */
export const HEADLINE_GAP_MIN = 5;

export interface SideRead {
  /** The summary's first sentence as written; viewers in general: their own line. */
  sentence: string | null;
  works: string | null;
  flat: string | null;
  interests: string[];
}
export interface SharedInterests {
  both: string[];
  onlyA: string[];
  onlyB: string[];
}
```

3. Add `read: SideRead;` to `interface CompareSide`, and `spread: number;` to `interface Comparison` (comment: `the largest gap, in points, of the rows both sides have; 0 when none`).
4. Add helpers above `generalSide`:

```ts
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

/** An audience's read for Compare. */
function readOfAudience(a: Audience): SideRead {
  const summary = summaryOf(a);
  return {
    sentence: summary === null ? null : (firstSentence(summary) ?? summary),
    works: text(a.signature?.audience?.what_resonates),
    flat: text(a.signature?.audience?.what_falls_flat),
    interests: interestsOf(a.signature?.audience?.interest_tags),
  };
}
```

5. In `generalSide()` add (the baseline's own summary speaks of calibrating, a word this part never says, so its line stands in):

```ts
    read: {
      sentence: S.viewersInGeneralLine,
      works: text(GENERAL_BASELINE_SIGNATURE.audience.what_resonates),
      flat: text(GENERAL_BASELINE_SIGNATURE.audience.what_falls_flat),
      interests: interestsOf(GENERAL_BASELINE_SIGNATURE.audience.interest_tags),
    },
```

6. In `sidesOf`, the mapped side adds `read: readOfAudience(byId.get(c.id)!)`.
7. In `compareOf`, replace the two lines computing `first`/`biggest` with:

```ts
  const first = rows[0];
  const spread = first && first.gap !== null ? Math.abs(first.gap) : 0;
  const biggest = first && first.gap !== null && Math.abs(first.gap) >= HEADLINE_GAP_MIN ? first : null;
```

and return `{ rows, biggest, scale, spread }`.
8. Append:

```ts
/** Interests both sides have, then each side's own, in each side's order; compared without case. */
export function sharedInterests(a: SideRead, b: SideRead): SharedInterests {
  const inB = new Set(b.interests.map((i) => i.toLowerCase()));
  const inA = new Set(a.interests.map((i) => i.toLowerCase()));
  return {
    both: a.interests.filter((i) => inB.has(i.toLowerCase())),
    onlyA: a.interests.filter((i) => !inB.has(i.toLowerCase())),
    onlyB: b.interests.filter((i) => !inA.has(i.toLowerCase())),
  };
}
```

- [ ] **Step 4: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next src/components/audience-next/__tests__/compare-screen.test.tsx`
Expected: model tests PASS. In `compare-screen.test.tsx`, the headline test (`"the headline is the biggest gap …"`) now expects the honest headline: replace its expectation with

```ts
    const c = compareOf(SIDES.find((s) => s.id === MINE.id)!, SIDES.find((s) => s.id === GENERAL_SIDE)!);
    const words = c.biggest ? biggestGap(c.biggest.name, c.biggest.a!, c.biggest.b!) : c.spread === 0 ? AUDIENCE_STRINGS.noGap : groupsClose(c.spread);
    expect(screen.getByText(words)).toBeInTheDocument();
```

(imports: `biggestGap`, `groupsClose`, `AUDIENCE_STRINGS` from audience-words), and the regex test on line ~32 becomes `/^Biggest gap: |^No gap between them$|^Their groups are within /`. That screen test passes only after Task 8 draws the new headline; until then mark nothing skipped — run it at Task 8. tsc must exit 0 now (dev fixtures build sides through `sidesOf`, so they carry `read`).

- [ ] **Step 5: Commit**

```bash
git add -A src/lib/audience-next src/components/audience-next/__tests__/compare-screen.test.tsx
git commit -m "feat(audience): Compare's model carries both reads and an honest headline" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The audience page, rebuilt in reading order

**Files:**
- Modify: `src/components/audience-next/audience-screen.tsx`
- Modify: `src/components/audience-next/source-card.tsx` (becomes `IdentityCard`; keeps exporting `ReadAgainIcon`, which `discover-next/creator-card.tsx` imports)
- Create: `src/components/audience-next/read-card.tsx`
- Modify: `src/components/audience-next/texts-card.tsx`, `groups-card.tsx`, `ring-card.tsx`, `figures.tsx`, `videos-card.tsx`
- Modify: `src/lib/audience-next/audience-words.ts` (remove `simulate`, `groups`) and its test's `TABLE`
- Test: `src/components/audience-next/__tests__/audience-screen.test.tsx`, rewrite `audience-desktop.test.tsx`, `audience-a11y.test.tsx`

**The page (spec §4), top to bottom at every width** — one column, `max-w-[720px]`, the DOM in this order:

| `data-block` | What |
|---|---|
| `identity` | face · `facts` · second line `read.words` and, when default, "Used for new chats" · **Read again** button only when `read.stale && readAgain && onReadAgain` · the ⋯ menu (the `menu` prop) · a description's text (as today) |
| `read` | `summary` (20/28, primary) and `interests` as wrapping chips; drawn when either exists |
| `texts` | What works with them / What falls flat, two cards, side by side from a container of 560, full text in the primary colour |
| `actions` | primary **Try a video on them** (`onTry`), secondary **Ideas for them** (`onIdeas`) only when `ideasPrompt`; side by side from 560 |
| `groups` | "Who they are" + `shareOf(whose)`, the ring at `RING_SCALE`, beside the rows from a container of 600, above them below it; the rows as today |
| `videos` | the videos card as today, with the figures as one compact row under its heading; with no videos but figures, a `figures` block holds them |

**No read** (`summary === null && texts.works === null && texts.flat === null`): the `groups` block moves up to sit right after `identity` (today's ring-first order). Header: pushed (`/audience/[id]`) on a desk shows a back link "Audience" (to `/audience`) above an `h1` of the audience's name; on a phone the header row is hidden (the shell's pushed header names the page and has Back). Not pushed (`/audience` with no audience): the opener and the `h1` "Audience" as today.

**Interfaces:**
- Consumes (Tasks 1, 2): `AUDIENCE_STRINGS.tryVideo/ideas/whoTheyAre`, `AudiencePage.facts/read/summary/interests/ideasPrompt`.
- Produces: `AudienceScreenProps` = `{ state; pushed; focus; onPickGroup(group, from); onTry(); onIdeas(); onRetry(); onReadAgain?(from); busy?: "try" | "ideas" | null; menu?; opener?; building? }` (no `onSimulate`, no `onUseForNewChats`); `RingCard` gains `scale?: number`; `GroupsCard` gains `lead?: ReactNode`; `Figures` gains `compact?: boolean`; `VideosCard` gains `figures?: readonly Figure[]`; `RING_SCALE` exported from `ring-card.tsx`.

- [ ] **Step 1: Write the failing tests**

Replace `src/components/audience-next/__tests__/audience-desktop.test.tsx` entirely:

```tsx
/** @vitest-environment happy-dom */
/**
 * Audience at every width (spec 2026-12-06-audience-insight-first, section 4): one column of 720, the DOM in
 * reading order, the inner layouts by the body's own width (container queries). Real fixtures, the real model.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { DEV_PAGES } from "@/app/(app)/dev/audience/fixtures";
import type { AudiencePage } from "@/lib/audience-next/audience-model";
import { useShellStore } from "@/stores/shell-store";

import { AudienceScreen, type AudienceScreenProps } from "../audience-screen";

afterEach(() => {
  cleanup();
  useShellStore.setState({ pushedTitle: "" });
});

const OWN = DEV_PAGES.own.page;
const props = (page: AudiencePage, over: Partial<AudienceScreenProps> = {}): AudienceScreenProps => ({
  state: { kind: "audience", page },
  pushed: true,
  focus: null,
  onPickGroup: vi.fn(),
  onTry: vi.fn(),
  onIdeas: vi.fn(),
  onRetry: vi.fn(),
  ...over,
});
const names = () => Array.from(document.querySelectorAll("[data-block]")).map((b) => b.getAttribute("data-block"));

describe("Audience: one column, reading order", () => {
  it("a read: identity, read, texts, actions, groups, videos", () => {
    const texts = { works: { first: "Hooks mid-action.", rest: null }, flat: { first: "Slow intros.", rest: null } };
    render(<AudienceScreen {...props({ ...OWN, summary: "A made-up crowd.", interests: ["Magic"], texts })} />);
    expect(names()).toEqual(["identity", "read", "texts", "actions", "groups", "videos"]);
  });

  it("no read: the groups come right after the identity", () => {
    const page: AudiencePage = { ...OWN, summary: null, interests: [], texts: { works: null, flat: null }, ideasPrompt: null };
    render(<AudienceScreen {...props(page)} />);
    expect(names()).toEqual(["identity", "groups", "actions", "videos"]);
  });

  it("the column is 720 and centred; the body is a container", () => {
    render(<AudienceScreen {...props(OWN)} />);
    const body = document.querySelector("[data-audience-body]")!;
    expect(body).toHaveClass("flex", "flex-col", "gap-3");
    expect(body.parentElement).toHaveClass("@container");
    expect(document.querySelector('[data-testid="audience-next"] > div')).toHaveClass("max-w-[720px]", "mx-auto");
  });

  it("pushed on a desk: a back link to the overview and the audience's name as the h1", () => {
    render(<AudienceScreen {...props(OWN)} />);
    const back = document.querySelector<HTMLAnchorElement>('[data-part="back"]')!;
    expect(back.getAttribute("href")).toBe("/audience");
    expect(back).toHaveClass("max-md:hidden");
    expect(document.querySelector("h1")!.textContent).toBe(OWN.name);
  });

  it("loading: the outline in the same order", () => {
    render(<AudienceScreen {...props(OWN, { state: { kind: "loading" } })} />);
    expect(names()).toEqual(["identity", "read", "actions", "groups"]);
  });
});
```

In `audience-screen.test.tsx` add (inside a new `describe("insight-first: what the page says", …)`):

```tsx
  it("the summary and interests lead; Try and Ideas are the two actions", () => {
    const page = { ...OWN, summary: "A made-up crowd that rewards a payoff.", interests: ["Visual effects", "AI art"], ideasPrompt: "Give me video ideas…" };
    const onTry = vi.fn();
    const onIdeas = vi.fn();
    showing(page, { onTry, onIdeas });
    expect(within(block("read")!).getByText("A made-up crowd that rewards a payoff.")).toBeInTheDocument();
    expect(within(block("read")!).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Visual effects", "AI art"]);
    press(within(block("actions")!).getByRole("button", { name: "Try a video on them" }));
    press(within(block("actions")!).getByRole("button", { name: "Ideas for them" }));
    expect(onTry).toHaveBeenCalledTimes(1);
    expect(onIdeas).toHaveBeenCalledTimes(1);
  });

  it("no Ideas without what works; no Use for new chats on the page (it is in More)", () => {
    showing({ ...OWN, ideasPrompt: null });
    expect(within(block("actions")!).queryByRole("button", { name: "Ideas for them" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Use for new chats" })).toBeNull();
  });

  it("the identity row: the facts, the age, Used for new chats, and Read again only when stale", () => {
    const onReadAgain = vi.fn();
    showing({ ...OWN, facts: "TikTok · 86.5M followers", read: { words: "Read 4 months ago", stale: true }, isDefault: true }, { onReadAgain });
    const row = block("identity")!;
    expect(spaced(row.textContent)).toContain("TikTok · 86.5M followers");
    expect(row.textContent).toContain("Read 4 months ago");
    expect(row.textContent).toContain("Used for new chats");
    press(within(row).getByRole("button", { name: "Read again" }));
    expect(onReadAgain).toHaveBeenCalledTimes(1);
    cleanup();
    showing({ ...OWN, read: { words: "Read 3 days ago", stale: false } }, { onReadAgain });
    expect(within(block("identity")!).queryByRole("button", { name: "Read again" })).toBeNull();
  });

  it("Who they are holds the ring, small, and the rows", () => {
    showing(OWN);
    const groups = block("groups")!;
    expect(within(groups).getByRole("heading", { name: "Who they are" })).toBeInTheDocument();
    expect(groups.querySelector("[data-ring-scaled]")).not.toBeNull();
    expect(groups.querySelectorAll("[data-group-row]").length).toBeGreaterThan(0);
  });
```

Existing assertions in `audience-screen.test.tsx` that change, and only these (keep every other assertion as it is; list each edited test name in the report):

| Old | New |
|---|---|
| `props()` passes `onSimulate`, `onUseForNewChats` | passes `onTry: vi.fn(), onIdeas: vi.fn()` |
| block names `["ring","source","figures","actions","groups","texts","videos"]` (and loading/none variants) | the orders in the desktop test above; none stays `["ring","invite"]` |
| `S.simulate` / "Simulate a video for them" | `S.tryVideo` / "Try a video on them" |
| a "Use for new chats" button in `actions` | none on the page (More has it, Task 6) |
| `block("source")`, `block("figures")` | `block("identity")`; figures inside `block("videos")` (`[data-figures]`) |
| heading "Groups" (`S.groups`) | "Who they are" (`S.whoTheyAre`) |
| the source card's round Read again icon button | the identity row's "Read again" button, only when `read.stale` |

In `audience-a11y.test.tsx`, replace `onSimulate`/`onUseForNewChats` with `onTry`/`onIdeas` and `data-block="source"` with `data-block="identity"`; the axe runs must stay clean.

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next/__tests__/audience-desktop.test.tsx src/components/audience-next/__tests__/audience-screen.test.tsx`
Expected: FAIL — no `identity`/`read` blocks, no `onTry`.

- [ ] **Step 3: Implement the parts**

**3a. `ring-card.tsx`** — add after the imports:

```tsx
/** The page's ring, drawn at this share of its 286 box (about 180 px); its layout and counts stay the model's. */
export const RING_SCALE = 0.63;
```

add `scale?: number;` to `RingCardProps` (doc: `Drawn at this share of its size; 1 by default`), and in `RingCard` destructure `scale = 1` and wrap the returned `<div className="relative shrink-0" …>` like this:

```tsx
  const ring = (
    <div className="relative shrink-0" style={{ width: layout.size, height: layout.size }}>
      {/* the existing children, unchanged */}
    </div>
  );
  if (scale === 1) return ring;
  return (
    <div data-ring-scaled="" className="relative shrink-0" style={{ width: layout.size * scale, height: layout.size * scale }}>
      <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
        {ring}
      </div>
    </div>
  );
```

**3b. `figures.tsx`** — add `compact = false` to the props (`{ figures, compact = false }: { figures: readonly Figure[]; compact?: boolean }`) and, before the existing `return`, add:

```tsx
  if (compact) {
    return (
      <dl data-figures="" className="flex flex-wrap gap-x-5 gap-y-1">
        {figures.map((figure) => (
          <div key={figure.key} className="flex items-baseline gap-1.5">
            <dd className="text-ui font-bold tabular-nums text-foreground">{figure.value}</dd>
            <dt className="text-meta text-foreground-secondary">{figure.label}</dt>
          </div>
        ))}
      </dl>
    );
  }
```

(`<dd>` before `<dt>` inside a `div` group is valid HTML; axe must stay clean — if it flags the order, swap to `<dt>` first with `order-2` on it.)

**3c. `videos-card.tsx`** — add `figures = []` to the props (`figures?: readonly Figure[]`, import `Figure` and `Figures`), and render under the heading's `div`:

```tsx
        {figures.length > 0 && (
          <div className="pb-2">
            <Figures figures={figures} compact />
          </div>
        )}
```

**3d. `groups-card.tsx`** — add `lead?: ReactNode` to `GroupsCardProps`; the heading text becomes `S.whoTheyAre`; wrap the list and its "All 10" button with the lead:

```tsx
        <div className="@min-[600px]:flex @min-[600px]:items-start @min-[600px]:gap-6">
          {lead && <div className="flex justify-center py-2 @min-[600px]:py-3">{lead}</div>}
          <div className="min-w-0 flex-1">
            {/* the existing <ul> and the All 10 button, unchanged */}
          </div>
        </div>
```

**3e. `texts-card.tsx`** — show each text whole (no More): replace `TextsCard` and `Text` with:

```tsx
function Text({ heading, text }: { heading: string; text: SplitText }) {
  const headingId = useId();
  return (
    <Card className="px-4 py-4">
      <section aria-labelledby={headingId}>
        <h2 id={headingId} className="text-title font-[650] text-foreground">
          {heading}
        </h2>
        <p className="mt-1.5 break-words text-ui text-foreground">{text.rest === null ? text.first : `${text.first} ${text.rest}`}</p>
      </section>
    </Card>
  );
}

export function TextsCard({ texts }: { texts: AudiencePage["texts"] }) {
  return (
    <div className="grid gap-3 @min-[560px]:grid-cols-2">
      {texts.works && <Text heading={S.works} text={texts.works} />}
      {texts.flat && <Text heading={S.flat} text={texts.flat} />}
    </div>
  );
}
```

Remove the now-unused imports (`useRef`, `useState`, `flushSync`, `CSSProperties`) and `NO_RING`.

**3f. `read-card.tsx`** (create):

```tsx
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";

/**
 * The read (spec 2026-12-06-audience-insight-first, 4.3): Attila's summary as written, at 20/28 in the
 * primary colour, then the read's interests as words, wrapping. Not a card: it is the page's lead text.
 */
const S = AUDIENCE_STRINGS;

export function ReadCard({ summary, interests }: { summary: string | null; interests: readonly string[] }) {
  return (
    <div className="px-1 py-2">
      {summary !== null && (
        <p data-part="summary" className="text-pretty break-words text-[20px] font-[500] leading-7 tracking-[-0.01em] text-foreground">
          {summary}
        </p>
      )}
      {interests.length > 0 && (
        <ul aria-label={S.interests} className={summary !== null ? "mt-3 flex flex-wrap gap-1.5" : "flex flex-wrap gap-1.5"}>
          {interests.map((interest) => (
            <li key={interest} className="inline-flex h-7 items-center rounded-lg bg-surface-sunken px-2.5 text-meta font-[560] text-foreground">
              {interest}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

**3g. `source-card.tsx`** — keep `ReadAgainIcon` and `Description` as they are; replace `SourceCard` with `IdentityCard`:

```tsx
export function IdentityCard({
  page,
  menu,
  onReadAgain,
}: {
  page: AudiencePage;
  menu?: ReactNode;
  onReadAgain?: (from: HTMLElement) => void;
}) {
  const factsId = useId();
  const second = [page.read?.words ?? null, page.isDefault ? S.usedForNewChats : null].filter((p): p is string => p !== null).join(" · ");
  const stale = page.read?.stale === true && page.readAgain !== null && onReadAgain !== undefined;
  return (
    <Card className="flex flex-col px-4 py-3">
      <div className="flex items-center gap-3">
        <Face face={page.face} size={40} />
        <div className="min-w-0 flex-1">
          {page.facts !== "" && (
            <p id={factsId} data-part="facts" className="break-words text-ui font-[560] text-foreground tabular-nums">
              <PlatformLine line={unbroken(page.facts)} platform={page.face.platform} />
            </p>
          )}
          {second !== "" && <p className="text-meta text-foreground-secondary">{second}</p>}
        </div>
        {stale && (
          <Button type="button" variant="secondary" size="sm" data-part="read-again" onClick={(e) => onReadAgain!(e.currentTarget)}>
            {S.readAgain}
          </Button>
        )}
        {menu}
      </div>
      {page.source.description && <Description text={page.source.description} describedBy={factsId} />}
    </Card>
  );
}
```

Imports: add `type ReactNode` from react and `Button` from `@/components/ui/button`; remove `IconButton` if unused.

**3h. `audience-words.ts`** — remove `simulate: "Simulate a video for them",` and `groups: "Groups",` from `AUDIENCE_STRINGS` and the same two rows from the test's `TABLE`; in the words test's `good` list replace `"Simulate a video for them"` with `"Try a video on them"`. Then `grep -rn "S\.simulate\|S\.groups\b" src` must print nothing.

- [ ] **Step 4: Implement the screen (`audience-screen.tsx`)**

1. Remove `RIGHT`, `LEFT`, `BELOW`, `COLUMN`, `RING_STAGE`'s use in the audience body, and `COLUMN[name]` from `Block` (it becomes `className={className}`). Keep `RING_STAGE` for `NoneBody`.
2. Replace `AudienceScreenProps`' `onSimulate(): void; onUseForNewChats(): void;` with `onTry(): void; /** Ideas for them: drawn only with the page's \`ideasPrompt\`. */ onIdeas(): void;` and `busy?: "simulate" | "default" | null` with `busy?: "try" | "ideas" | null`. Update the header doc comment's drawing to the new order (spec §4 table).
3. Replace `Actions` with:

```tsx
function Actions({ ideas, busy, onTry, onIdeas }: { ideas: boolean; busy: AudienceScreenProps["busy"]; onTry(): void; onIdeas(): void }) {
  // A busy button stays in the tab order (`aria-disabled`, not `disabled`: that would drop the focus).
  const state = (name: "try" | "ideas") => ({ "aria-busy": busy === name || undefined, "aria-disabled": busy === name || undefined });
  const unlessBusy = (name: "try" | "ideas", run: () => void) => () => {
    if (busy !== name) run();
  };
  return (
    <div className="flex flex-col gap-2 @min-[560px]:flex-row">
      <Button type="button" variant="primary" size="lg" {...state("try")} onClick={unlessBusy("try", onTry)} className="w-full aria-busy:cursor-progress aria-busy:opacity-70 @min-[560px]:flex-1">
        {S.tryVideo}
        <ArrowGlyph />
      </Button>
      {ideas && (
        <Button type="button" variant="secondary" size="lg" {...state("ideas")} onClick={unlessBusy("ideas", onIdeas)} className="w-full aria-busy:cursor-progress aria-busy:opacity-70 @min-[560px]:flex-1">
          {S.ideas}
        </Button>
      )}
    </div>
  );
}
```

4. Replace `AudienceBody` with:

```tsx
function AudienceBody({ page, props }: { page: AudiencePage; props: AudienceScreenProps }) {
  const { focus, onPickGroup } = props;
  const pickFromRing = useCallback((group: Archetype) => onPickGroup(group, null), [onPickGroup]);
  const grouped = page.groups.length > 0;
  const { works, flat } = page.texts;
  const hasRead = page.summary !== null || works !== null || flat !== null;
  const groups = (
    <Block name="groups">
      <GroupsCard
        groups={page.groups}
        whose={page.whose}
        focus={focus}
        onPick={onPickGroup}
        lead={
          grouped ? <RingCard wedges={page.wedges} groups={page.groups} focus={focus} onPick={pickFromRing} scale={RING_SCALE} /> : <PaleRing />
        }
      />
    </Block>
  );
  return (
    <>
      <Block name="identity">
        <IdentityCard page={page} menu={props.menu} onReadAgain={props.onReadAgain} />
      </Block>
      {!hasRead && groups}
      {(page.summary !== null || page.interests.length > 0) && (
        <Block name="read">
          <ReadCard summary={page.summary} interests={page.interests} />
        </Block>
      )}
      {(works || flat) && (
        <Block name="texts">
          <TextsCard texts={page.texts} />
        </Block>
      )}
      <Block name="actions">
        <Actions ideas={page.ideasPrompt !== null} busy={props.busy} onTry={props.onTry} onIdeas={props.onIdeas} />
      </Block>
      {hasRead && groups}
      {page.videos ? (
        <Block name="videos">
          <VideosCard videos={page.videos} whose={page.whose} figures={page.figures} />
        </Block>
      ) : (
        page.figures.length > 0 && (
          <Block name="figures">
            <Card className="px-4 py-3">
              <Figures figures={page.figures} compact />
            </Card>
          </Block>
        )
      )}
    </>
  );
}
```

`PaleRing` for an audience with no groups is drawn at full size inside the card; pass it through `RingCard`'s scaling by wrapping: `<div data-ring-scaled="" style={{ width: 286 * RING_SCALE, height: 286 * RING_SCALE }} className="relative"><div className="absolute left-0 top-0 origin-top-left" style={{ transform: \`scale(${RING_SCALE})\` }}><PaleRing /></div></div>` — add this as `SmallPaleRing` in `ring-card.tsx` and use it here instead of `<PaleRing />`.

5. `LoadingBody` becomes:

```tsx
function LoadingBody() {
  const quiet = "rounded-3xl bg-surface shadow-[var(--shadow-rest)]";
  return (
    <>
      <p role="status" className="sr-only">
        {S.loading}
      </p>
      <Block name="identity" className={cn("h-16", quiet)} />
      <Block name="read" className="ghost-bar h-24 rounded-2xl bg-surface-sunken" />
      <Block name="actions" className="ghost-bar h-[50px] rounded-xl bg-surface-sunken" />
      <Block name="groups" className={cn("h-[300px]", quiet)} />
    </>
  );
}
```

6. The header: the `menu` slot moves into the identity card, so delete `slots` and its `<div className="ml-auto …">`. Replace the `<header>` with:

```tsx
        <header
          className={cn(
            "flex h-11 items-center gap-3 pl-1 max-md:mt-1.5 md:h-auto md:pb-[22px] md:pl-0 md:pt-11",
            pushed && "max-md:hidden md:flex-col md:items-start md:gap-1",
          )}
        >
          {opener && !pushed && (
            <div data-part="opener" className="flex shrink-0 md:hidden">
              {opener}
            </div>
          )}
          {pushed && (
            <Link href={OVERVIEW_HREF} data-part="back" className="inline-flex items-center gap-1 text-meta font-[560] text-foreground-secondary hover:text-foreground max-md:hidden">
              <ChevronIcon size={14} strokeWidth={2.1} aria-hidden className="rotate-180" />
              {S.title}
            </Link>
          )}
          <h1 className="line-clamp-2 break-words text-3xl font-bold leading-[35px] text-foreground max-md:text-2xl" style={HEADING_STYLE}>
            {pushed && page ? page.name : S.title}
          </h1>
        </header>
```

with `const OVERVIEW_HREF = "/audience";` and `import { ChevronIcon } from "@/components/thread-next/field-icons";` (check `ChevronIcon` points right by default, as Compare's foot uses it; if it points down, use `rotate-90` instead of `rotate-180`, verified in the browser in Task 9).

7. The column: `max-w-[1012px]` becomes `max-w-[720px]`; the body `div` keeps `@container` on its parent and its own classes become `flex flex-col gap-3` (no `@min-[920px]:flow-root`).
8. `AudienceNextLoading` passes `onTry={noop} onIdeas={noop}` instead of `onSimulate`/`onUseForNewChats`.
9. Imports: add `IdentityCard` (from `./source-card`), `ReadCard` (from `./read-card`), `RING_SCALE`, `SmallPaleRing`; drop `SourceCard`, `Figures` stays (figures block).

- [ ] **Step 5: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next src/app/\(app\)/dev/audience`
Expected: PASS except `audience-next.test.tsx` (Task 6 wires the container). tsc will fail only in `audience-next.tsx` (it still passes `onSimulate`): Task 6 fixes that; do not commit a red tsc — do Task 6 Step 3 immediately after, or temporarily pass `onTry={() => void onSimulate()} onIdeas={() => {}}` in `audience-next.tsx` so this commit compiles, replaced in Task 6.

- [ ] **Step 6: Commit**

```bash
git add -A src/components/audience-next src/lib/audience-next
git commit -m "feat(audience): the audience page leads with the read, one column" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The container — Try, Ideas, and Use for new chats in More

**Files:**
- Modify: `src/components/audience-next/audience-next.tsx`
- Modify: `src/components/audience-next/audience-menu.tsx`
- Test: `src/components/audience-next/__tests__/audience-next.test.tsx`, `audience-menu.test.tsx`

**Behaviour:**
- **Try a video on them** = today's Simulate, unchanged except names: the default first when not already, then `newThreadAt(TRY_HREF)` with `TRY_HREF = buildThreadLaunchHref({ input: "", verb: "Test" })` (rename `SIMULATE_HREF` → `TRY_HREF`; `discover-next/creator-next.tsx` has its own constant and is not touched).
- **Ideas for them**: the same first step, then `newThreadAt(buildThreadLaunchHref({ input: page.ideasPrompt, verb: "Make" }))`. Never `run`. `/home` ignores `aud`, so the default step is what makes the chat use this audience.
- **Use for new chats** is an item in More, shown only when the audience is not the default. On success: the toast `newChatsUse(label)`, `setMadeDefault(id)`, `router.refresh()`. The menu closes with the focus on More before it acts (`closeThen`), so the old "focus the main button" step goes.
- Read again's return focus: the identity row's Read again button when drawn, else More.

**Interfaces:**
- Consumes (Task 5): `AudienceScreenProps.onTry/onIdeas/busy`.
- Produces: `TRY_HREF`, `ideasHref(prompt: string): string` exported from `audience-next.tsx`; `AudienceMenuProps.onUseForNewChats?(): void`.

- [ ] **Step 1: Write the failing tests**

In `audience-menu.test.tsx` add:

```tsx
it("Use for new chats: an item when given, closing the menu with the focus on More first", async () => {
  const onUseForNewChats = vi.fn();
  render(<AudienceMenu name="@nia.tests" removal={{ kind: "delete" }} onRename={vi.fn()} onRemove={vi.fn()} onUseForNewChats={onUseForNewChats} defaultOpen />);
  const item = await screen.findByRole("button", { name: "Use for new chats" });
  fireEvent.click(item);
  expect(onUseForNewChats).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "More: @nia.tests" }));
});

it("no Use for new chats item without the handler", async () => {
  render(<AudienceMenu name="@nia.tests" removal={{ kind: "delete" }} onRename={vi.fn()} onRemove={vi.fn()} defaultOpen />);
  await screen.findByRole("button", { name: "Rename" });
  expect(screen.queryByRole("button", { name: "Use for new chats" })).toBeNull();
});
```

In `audience-next.test.tsx` add (using the file's existing render helper and its `newThreadAt` / `setDefault` spies; name them as the file does):

```tsx
it("Ideas for them: makes it the default, then opens Make with the field pre-filled from what works", async () => {
  // render the page of an audience that is not the default and has `ideasPrompt`
  // press "Ideas for them"
  // expect setDefault called with the page id, then newThreadAt called once with ideasHref(page.ideasPrompt)
});
```

Write it concretely with the file's own helpers (`renderPage`/`press`/the hook mocks it already declares for Simulate): copy the existing Simulate test that covers "not the default: the default first, then Home", change the button name to "Ideas for them", and the expected URL to `ideasHref(page.ideasPrompt!)` (import `ideasHref`). Assert `new URL(href, "http://x").searchParams.get("v") === "Make"` and `.get("seed") === page.ideasPrompt`.

Existing tests that change (list each in the report; keep every other assertion):

| Old | New |
|---|---|
| button "Simulate a video for them", `SIMULATE_HREF` | "Try a video on them", `TRY_HREF` |
| clicking the page's "Use for new chats" button | open More (`moreLabel(page.name)`), click its "Use for new chats" item |
| after Use for new chats, the focus on the main button | the focus on More |
| `busy="simulate"` / `"default"` on the page | `"try"`; the menu path has no page busy state |
| Read again's focus back to `[data-block="source"]`'s icon button | the identity row's Read again when stale, else More |

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next/__tests__/audience-next.test.tsx src/components/audience-next/__tests__/audience-menu.test.tsx`
Expected: FAIL — no `onUseForNewChats` item, no Ideas.

- [ ] **Step 3: Implement**

`audience-menu.tsx`:
1. Add to `AudienceMenuProps`: `/** The audience new chats use becomes this one; the item shows only when given. */ onUseForNewChats?(): void;` and destructure it.
2. Import `ChatCircle` from `@phosphor-icons/react` and `S.useForNewChats` is already in words.
3. Add `const useForNewChats = () => closeThen(() => onUseForNewChats?.());` next to `readAgain`.
4. In the menu rows, before the Rename row, add:

```tsx
        {onUseForNewChats && (
          <MenuRow>
            <button ref={firstRef} type="button" onClick={useForNewChats} className={MENU_ITEM}>
              <ChatCircle size={18} aria-hidden className="shrink-0 text-foreground-secondary" />
              {S.useForNewChats}
            </button>
          </MenuRow>
        )}
```

and give the Rename button `ref={onUseForNewChats ? undefined : firstRef}` so the first item keeps the focus ref.

`audience-next.tsx`:
1. Replace the `SIMULATE_HREF` export with:

```ts
/** Home with Test picked: no seed, never `run`, no `aud` (the composer does not read it). */
export const TRY_HREF = buildThreadLaunchHref({ input: "", verb: "Test" });
/** Home with Make picked and the field pre-filled; never `run`. */
export const ideasHref = (prompt: string): string => buildThreadLaunchHref({ input: prompt, verb: "Make" });
```

2. `type Busy = "try" | "ideas" | "default";`
3. Delete `mainButton`; replace `readAgainButton` with:

```ts
/** Where the focus goes once a read again is over: the identity row's Read again, else More. */
const readAgainButton = () =>
  document.querySelector<HTMLElement>('[data-block="identity"] [data-part="read-again"]') ??
  document.querySelector<HTMLElement>(`[data-block="identity"] button[aria-label^="${S.more}: "]`);
```

4. Replace `onSimulate` with a shared launcher:

```ts
  /** Try or Ideas: this audience becomes the one new chats use (when it is not), then a new chat opens at `href`. */
  const launch = async (name: "try" | "ideas", href: string) => {
    if (!page || held() || removing.current === page.id) return;
    if (page.isDefault) {
      newThreadAt(href);
      return;
    }
    const { id } = page;
    holdBusy(name);
    const made = await makeDefault(id);
    holdBusy(null);
    if (!made || !mounted.current) return;
    // Now the default: should Home not open (another tap took the navigation), a press opens it again with
    // no second request, and the page answers meanwhile.
    setMadeDefault(id);
    newThreadAt(href);
  };
```

5. In `onUseForNewChats`, delete the two lines after `if (!mounted.current) return;` that `flushSync(() => setMadeDefault(id))` and focus `mainButton()`; replace them with `setMadeDefault(id);` (the `router.refresh()` stays).
6. The screen's props: `onTry={() => void launch("try", TRY_HREF)}`, `onIdeas={() => { if (page?.ideasPrompt) void launch("ideas", ideasHref(page.ideasPrompt)); }}`, `busy={busy === "default" ? null : busy}`, and remove `onSimulate`/`onUseForNewChats`.
7. The menu gets `onUseForNewChats={slotted.isDefault ? undefined : () => void onUseForNewChats()}`.
8. Update the file's header comment: "Simulate a video for them" → "Try a video on them" and add an "Ideas for them" bullet (spec §4.5); "Use for new chats" now says it is More's item.
9. Remove `flushSync` from the imports if nothing else uses it.

- [ ] **Step 4: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next src/app/\(app\)/dev/audience`
Expected: PASS. tsc exit 0. `grep -rn "SIMULATE_HREF\|onSimulate" src/components/audience-next src/app` prints nothing.

- [ ] **Step 5: Commit**

```bash
git add -A src/components/audience-next
git commit -m "feat(audience): Try and Ideas open a chat; Use for new chats moves into More" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: The overview, rebuilt around the read

**Files:**
- Modify: `src/components/audience-next/overview-card.tsx` (replace), `overview-screen.tsx`
- Delete: `src/components/audience-next/mini-ring.tsx`
- Modify: `src/lib/audience-next/audience-words.ts` (remove `closeToGeneral`, `moreGroup`, `fewerGroup`) and its test
- Test: `src/components/audience-next/__tests__/overview-screen.test.tsx`

**Interfaces:**
- Consumes (Task 3): `OverviewCard` fields `line/read/summary/interests/fallback/hasGroups`.

- [ ] **Step 1: Write the failing tests**

In `overview-screen.test.tsx` (its `showing(audiences, defaultId)` helper renders `overviewOf(…, NOW)`; add the date if Task 3 did not), replace the standout tests with:

```tsx
it("a card says the read: name, age, platform line, the summary, the first interests", () => {
  const mine = A.own({}, { summary: "A made-up crowd that rewards a payoff.", interests: ["visual_effects", "ai_art", "magic", "travel"], scrapedAt: "2026-08-05T09:00:00Z" });
  showing([mine], null);
  const card = document.querySelector<HTMLElement>(`[data-audience-card="${mine.id}"]`)!;
  expect(card.textContent).toContain("Read 3 months ago");
  expect(card.textContent).toContain("A made-up crowd that rewards a payoff.");
  expect(card.textContent).toContain("Visual effects · AI art · Magic");
  expect(card.textContent).not.toContain("Travel");
  expect(card.querySelector("svg circle")).toBeNull(); // no mini ring
});

it("no summary: the largest groups in words; no groups: No groups yet", () => {
  const leo = A.other({ id: A.uuid(2), name: "@leo.makes" }, { handle: "leo.makes" });
  const empty = A.described({ id: A.uuid(3), name: "Nobody yet" }, { personas: [] });
  showing([leo, empty], null);
  expect(document.querySelector(`[data-audience-card="${leo.id}"]`)!.textContent).toMatch(/Mostly [a-z]/);
  expect(document.querySelector(`[data-audience-card="${empty.id}"]`)!.textContent).toContain("No groups yet");
});

it("two or more audiences: New audience in the header, no invitation card", () => {
  const leo = A.other({ id: A.uuid(2), name: "@leo.makes" }, { handle: "leo.makes" });
  showing([A.own(), leo], null);
  expect(screen.getByRole("link", { name: "New audience" }).getAttribute("href")).toBe("/audience/new");
  expect(screen.queryByText("From an account or a description")).toBeNull();
});

it("one audience: the Compare with another creator invitation stays, no header New audience", () => {
  showing([A.own()], null);
  expect(screen.getByText("Compare with another creator")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "New audience" })).toBeNull();
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next/__tests__/overview-screen.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

Replace `overview-card.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useId } from "react";

import { CheckIcon } from "@/components/thread-next/answer-icons";
import type { OverviewCard as OverviewCardModel } from "@/lib/audience-next/overview-model";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";

import { Face, PlatformLine } from "./face";

/**
 * One audience on the overview (spec 2026-12-06-audience-insight-first, section 5): one link to its page,
 * nothing inside it a button. Named for the audience; its line, the read and "Used for new chats" describe it.
 *
 *   (N)  @nia.tests                    Read 3 months ago
 *        TikTok
 *   A made-up crowd that rewards a payoff, and …        (2 lines)
 *   Visual effects · AI art · Magic                      (1 line)
 *   ✓ Used for new chats
 */

const S = AUDIENCE_STRINGS;

export const audienceHref = (id: string): string => `/audience/${id}`;

export function OverviewCard({ card }: { card: OverviewCardModel }) {
  const id = useId();
  const described = [card.line !== "" ? `${id}-line` : null, card.read !== null ? `${id}-read` : null, `${id}-about`, card.isDefault ? `${id}-used` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <Link
      href={audienceHref(card.id)}
      aria-labelledby={`${id}-name`}
      aria-describedby={described}
      data-audience-card={card.id}
      className="flex h-full flex-col rounded-3xl bg-surface p-4 shadow-[var(--shadow-rest)] transition-shadow duration-150 hover:shadow-[var(--shadow-lift)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)]"
    >
      <div className="flex items-start gap-3">
        <Face face={card.face} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p id={`${id}-name`} className="truncate text-ui font-[620] text-foreground">
              {card.name}
            </p>
            {card.read !== null && (
              <span id={`${id}-read`} className="shrink-0 text-meta text-foreground-secondary tabular-nums">
                {card.read}
              </span>
            )}
          </div>
          {card.line !== "" && (
            <p id={`${id}-line`} className="truncate text-meta text-foreground-secondary">
              <PlatformLine line={card.line} platform={card.face.platform} />
            </p>
          )}
        </div>
      </div>
      <div id={`${id}-about`} className="mt-3 flex flex-1 flex-col gap-2">
        {card.summary !== null ? (
          <p className="line-clamp-2 break-words text-ui text-foreground">{card.summary}</p>
        ) : (
          <p className="text-ui text-foreground-secondary">{card.fallback ?? S.noGroupsYet}</p>
        )}
        {card.interests.length > 0 && <p className="truncate text-meta text-foreground-secondary">{card.interests.join(" · ")}</p>}
      </div>
      {card.isDefault && (
        <p id={`${id}-used`} className="mt-3 flex items-center gap-1.5 border-t border-border pt-2.5 text-meta text-foreground-secondary">
          <CheckIcon size={14} aria-hidden />
          {S.usedForNewChats}
        </p>
      )}
    </Link>
  );
}
```

`overview-screen.tsx`:
1. `Cards` becomes a container-queried grid, and the invitation card only for one audience:

```tsx
function Cards({ overview }: { overview: AudienceOverview }) {
  return (
    <div className="@container">
      <ul className="grid grid-cols-1 gap-3 @min-[720px]:grid-cols-2">
        {overview.cards.map((card) => (
          <li key={card.id}>
            <OverviewCard card={card} />
          </li>
        ))}
        {overview.invite === "creator" && (
          <li>
            <InviteCard {...INVITE.creator} />
          </li>
        )}
      </ul>
    </div>
  );
}
```

2. The header's right side: Compare when `canCompare`, then New audience when there are two or more cards:

```tsx
          {(canCompare || newInHeader) && (
            <div className="ml-auto flex items-center gap-2">
              {canCompare && (
                <Button asChild variant="secondary" size="sm">
                  <Link href={COMPARE_HREF}>{S.compare}</Link>
                </Button>
              )}
              {newInHeader && (
                <Button asChild variant="secondary" size="sm">
                  <Link href={INVITE.new.href}>{S.newAudience}</Link>
                </Button>
              )}
            </div>
          )}
```

with `const newInHeader = state.kind === "overview" && state.overview.invite === "new";`.
3. The loading outline's grid gets the same `@container` / `@min-[720px]:grid-cols-2`.
4. Update the header doc comment (spec 2026-12-06 section 5).

Words: remove `closeToGeneral` from `AUDIENCE_STRINGS` (and `TABLE`, and the overview fixed-strings `toMatchObject`), and the `moreGroup`, `fewerGroup` functions with their two `expect` lines and imports in the words test. Delete `mini-ring.tsx`. Then `grep -rn "MiniRing\|closeToGeneral\|moreGroup\|fewerGroup" src` prints nothing.

- [ ] **Step 4: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next src/lib/audience-next src/app/\(app\)/audience src/app/\(app\)/dev/audience`
Expected: PASS. tsc exit 0.

- [ ] **Step 5: Commit**

```bash
git add -A src/components/audience-next src/lib/audience-next
git commit -m "feat(audience): overview cards lead with the read; New audience in the header" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Compare, reads first

**Files:**
- Modify: `src/components/audience-next/compare-screen.tsx`
- Create: `src/components/audience-next/compare-reads.tsx`
- Test: `src/components/audience-next/__tests__/compare-screen.test.tsx`

**Interfaces:**
- Consumes (Task 4): `CompareSide.read`, `Comparison.spread`, `sharedInterests`; (Task 1): `groupsClose`, `onlyOf`, `AUDIENCE_STRINGS.inASentence/interests/both`.

- [ ] **Step 1: Write the failing tests**

Add to `compare-screen.test.tsx` (it renders `CompareScreen` with `DEV_SIDES` / the real `sidesOf`; reuse its helper):

```tsx
it("the reads come first: In a sentence, What works with them, What falls flat, each side's text or a dash", () => {
  // render the compare state for the file's made-up pair (mine vs viewers in general)
  const rows = Array.from(document.querySelectorAll("[data-read-row]")).map((r) => r.getAttribute("data-read-row"));
  expect(rows).toEqual(["sentence", "works", "flat"]);
  const works = document.querySelector('[data-read-row="works"]')!;
  expect(works.textContent).toContain("A strong opening, a clear payoff");
});

it("the interests row: Both, then Only each side, from the two reads", () => {
  // render a pair whose interests overlap (build two sides with A.own(…, { interests }) through sidesOf)
  const row = document.querySelector('[data-read-row="interests"]')!;
  expect(row.textContent).toContain("Both");
  expect(row.textContent).toMatch(/Only /);
});

it("the pickers sit centred around vs", () => {
  const vs = screen.getByText("vs");
  expect(vs.parentElement).toHaveClass("justify-center");
});
```

Write the two `// render …` lines concretely with the file's existing render helper and fixtures (`SIDES`, `MINE`, `GENERAL_SIDE`); for the interests test build two own audiences with overlapping `interests` (e.g. `["magic", "ai_art"]` and `["magic", "travel"]`) and `sidesOf([a, b], [A.account()], null)`. Also run the headline test edited in Task 4 Step 4 — it passes now.

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next/__tests__/compare-screen.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

Create `compare-reads.tsx`:

```tsx
import { Card } from "@/components/ui/card";
import type { CompareSide, SharedInterests } from "@/lib/audience-next/compare-model";
import { AUDIENCE_STRINGS, onlyOf } from "@/lib/audience-next/audience-words";

import { Face } from "./face";

/**
 * Compare's reads (spec 2026-12-06-audience-insight-first, section 6): a row per text both reads can have
 * (In a sentence, What works with them, What falls flat), each side's text as written or a dash, then the
 * interests both have and each side's own. From a container of 640 a row reads across (label, left, right);
 * narrower, each side's text is led by its face and name.
 */
const S = AUDIENCE_STRINGS;
const DASH = "—";

function Cell({ side, text }: { side: CompareSide; text: string | null }) {
  return (
    <div className="mt-2 flex min-w-0 gap-2.5 @min-[640px]:mt-0">
      <span className="@min-[640px]:hidden">
        <Face face={side.face} size={22} />
      </span>
      <p className="min-w-0 break-words text-ui text-foreground">
        <span className="sr-only @max-[639px]:not-sr-only @max-[639px]:mr-1 @max-[639px]:font-[600]">{side.name}</span>
        {text ?? DASH}
      </p>
    </div>
  );
}

export function CompareReads({ a, b, shared }: { a: CompareSide; b: CompareSide; shared: SharedInterests }) {
  const rows = [
    { key: "sentence", label: S.inASentence, a: a.read.sentence, b: b.read.sentence },
    { key: "works", label: S.works, a: a.read.works, b: b.read.works },
    { key: "flat", label: S.flat, a: a.read.flat, b: b.read.flat },
  ].filter((r) => r.a !== null || r.b !== null);
  const interestLines = [
    shared.both.length > 0 ? { head: S.both, items: shared.both } : null,
    shared.onlyA.length > 0 ? { head: onlyOf(a.name), items: shared.onlyA } : null,
    shared.onlyB.length > 0 ? { head: onlyOf(b.name), items: shared.onlyB } : null,
  ].filter((l): l is { head: string; items: string[] } => l !== null);
  if (rows.length === 0 && interestLines.length === 0) return null;
  return (
    <Card className="mt-5 px-4 py-1">
      <div className="@container divide-y divide-border">
        {rows.map((r) => (
          <div key={r.key} data-read-row={r.key} className="py-3 @min-[640px]:grid @min-[640px]:grid-cols-[132px_minmax(0,1fr)_minmax(0,1fr)] @min-[640px]:gap-4">
            <h3 className="text-meta font-[600] text-foreground-secondary">{r.label}</h3>
            <Cell side={a} text={r.a} />
            <Cell side={b} text={r.b} />
          </div>
        ))}
        {interestLines.length > 0 && (
          <div data-read-row="interests" className="py-3 @min-[640px]:grid @min-[640px]:grid-cols-[132px_minmax(0,1fr)] @min-[640px]:gap-4">
            <h3 className="text-meta font-[600] text-foreground-secondary">{S.interests}</h3>
            <div className="mt-2 flex flex-col gap-1 @min-[640px]:mt-0">
              {interestLines.map((l) => (
                <p key={l.head} className="break-words text-ui text-foreground">
                  <span className="font-[600]">{l.head}:</span> {l.items.join(", ")}
                </p>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
```

If Tailwind does not generate `@max-[639px]:not-sr-only`, drop the `sr-only` trick: render the name as a visible `<span className="mr-1 font-[600] @min-[640px]:sr-only">` instead (visible on a phone, read on a desk). Verify in the browser in Task 9.

In `compare-screen.tsx`'s `Comparison`:
1. The pickers row becomes centred:

```tsx
      <div className="flex items-center justify-center gap-3">
        <div className="flex min-w-0 max-w-[45%] justify-end">
          <Picker side="a" pair={pair} sides={sides} invite={invite} />
        </div>
        <span className="shrink-0 text-meta text-foreground-secondary">{S.versus}</span>
        <div className="flex min-w-0 max-w-[45%] justify-start">
          <Picker side="b" pair={pair} sides={sides} invite={invite} />
        </div>
      </div>
```

2. After the pickers: `<CompareReads a={a} b={b} shared={sharedInterests(a.read, b.read)} />`.
3. The headline: `const { rows, biggest, scale, spread } = compareOf(a, b);` and the `<p>` text `biggest ? biggestGap(biggest.name, biggest.a!, biggest.b!) : spread === 0 ? S.noGap : groupsClose(spread)`.
4. The column: `max-w-[1012px]` → `max-w-[720px]` (the reads read best at that measure).
5. Imports: `CompareReads`, `sharedInterests`, `groupsClose`.

- [ ] **Step 4: Run the tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next src/app/\(app\)/dev/audience`
Expected: PASS. tsc exit 0.

- [ ] **Step 5: Commit**

```bash
git add -A src/components/audience-next
git commit -m "feat(audience): Compare leads with the two reads; honest headline" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: The gallery, the checks, and a look at real data

**Files:**
- Modify: `src/app/(app)/dev/audience/fixtures.ts` (made-up `summary` and `interest_tags` on the dev audiences so every state shows the new parts), `dev-audience.tsx` / `page.tsx` only if a state name changed
- Test: `src/app/(app)/dev/audience/__tests__/*.test.ts*`, `src/components/audience-next/__tests__/audience-a11y.test.tsx`

- [ ] **Step 1: Fixtures**

In `fixtures.ts`, give the dev audiences made-up reads (no real handle or text): the own one `summary: "A made-up crowd of quick scrollers and careful savers, united by a love of a clean payoff. They reward a twist in the first two seconds."` and `interest_tags: ["visual_effects", "ai_art", "magic_tricks", "satisfying", "behind_the_scenes"]`; the other creator's a summary and three tags; leave the described one without a summary so the gallery shows the fallback and the no-read order. Keep every existing state.

- [ ] **Step 2: The gallery and accessibility tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/\(app\)/dev/audience src/components/audience-next/__tests__/audience-a11y.test.tsx`
Expected: PASS, axe clean on every gallery state. Fix any fixture count the fixtures test asserts (e.g. interests) by updating the expected value to the new fixture, never by weakening the check.

- [ ] **Step 3: The whole gate**

Run, in order:
1. `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run` — expected: green except the suite's known load flakes; any failure outside `audience-next`/`dev/audience` is re-run alone and must pass alone.
2. `node node_modules/typescript/bin/tsc --noEmit -p .` — exit 0.
3. `git diff --name-only origin/main...HEAD | grep -E '\.(ts|tsx)$' | tr '\n' '\0' | xargs -0 node node_modules/eslint/bin/eslint.js` — no errors.
4. `set -a && . /Users/davideloreti/virtuna-v1.1/.env.local && set +a && NEXT_PUBLIC_NEW_LOOK=true node node_modules/next/dist/bin/next build` — exit 0.

- [ ] **Step 4: Look at it, signed in, on real data**

Start the dev server with the flag on (`.claude/launch.json` → `audience-overview-dev`, port 3007) and, signed in, open `/audience`, an audience page, `/audience/compare`:
- at 375, 768, 1280 and 1440 wide, each in a browser context opened at that size (resizing a loaded page does not give the phone UI);
- dark, then light;
- check: no horizontal overflow (`main.scrollWidth <= main.clientWidth`), the summary clamps to 2 lines on cards, the ring is about 180 px, the back chevron points left, Compare's phone cells show the side's name, Try and Ideas open Home with Test / Make picked and the Ideas field pre-filled (do not send).
- `/audience/dev/audience` gallery: every state renders.
- Flag off (`audience-overview-flag-off`): `/audience` is the legacy list as before.
Stop the dev server when done. Screenshot the four widths of the audience page and the overview for the report.

- [ ] **Step 5: Commit**

```bash
git add -A src/app/\(app\)/dev/audience src/components/audience-next
git commit -m "test(audience): the gallery shows the read in every state" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
