# Audience overview and Compare Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With `NEXT_PUBLIC_NEW_LOOK` on, `/audience` becomes an overview of every audience (each card says what stands out against general viewers), a pushed `/audience/compare` puts any two side by side, the audience page loses its title pill, and the guided first look lands on the audience's own page through `/audience/current`.

**Architecture:** Two new pure models in `src/lib/audience-next/` (`overview-model.ts`, `compare-model.ts`) build on the existing `audience-model.ts` (identity, ring counts). One new server module (`read-audience-roster.ts`) reads the three things they need. New client screens in `src/components/audience-next/` render them; the existing `AudienceSwitcher` becomes Compare's picker. Routes under `src/app/(app)/audience/` wire it up. No database change.

**Tech Stack:** Next.js 15 App Router (server components, `redirect()`), React 19, TypeScript, Tailwind v4, Vitest + Testing Library (jsdom), Supabase (only through existing repository functions).

**Spec:** `docs/superpowers/specs/2026-12-05-audience-overview-design.md` (read it first; section numbers below refer to it). The page it builds on: `docs/superpowers/specs/2026-11-25-audience-design.md`.

## Global Constraints

- Flag off must render exactly as before. Every change to an existing route is inside its `NEW_LOOK_ENABLED` branch, except `/audience/current`, a new address that works in both looks.
- No database, column or row change. No new Supabase call beyond `listAudiences`, `listConnectedAccounts`, `resolveUserAudience`.
- Monochrome. No `--color-accent`, no green/coral (`--color-above`/`--color-below`: they mean "against your usual" only). Bars are `bg-foreground` and `bg-foreground/30`.
- In new-look code write `shadow-[var(--shadow-rest)]`, never `shadow-rest`. In the new look `rounded-3xl` is 16 px (card) and `rounded-2xl` 12 px (tile).
- Every word on screen comes from `src/lib/audience-next/audience-words.ts`. Never on screen: persona, calibrate, sync, source, simulated, test, thread, Audiences, and "General" with a capital G (`audience-words.test.ts` scans for them). The baseline is called "Viewers in general"; lower-case "general viewers" is fine.
- Group names only through `groupName()` (`src/lib/result/format.ts`), which the pure models already call.
- The pure modules in `src/lib/audience-next/` import nothing from React, Next, Supabase, a `-repo` module or the server reads (`__tests__/purity.test.ts`).
- Tests exercise real behaviour: stand-ins only at the Supabase/repository boundary and for Next's router. Never mock our own models.
- Commit format `type(scope): description`, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Before each commit that changes code (not docs or tests only), run the `simplify` skill on the task's diff.
- Commands (this machine runs Node 25; npx swallows output, so binaries are called directly):
  - one test file: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <path>`
  - types: `node node_modules/typescript/bin/tsc --noEmit -p .`
  - lint: `node node_modules/eslint/bin/eslint.js <paths>`
  - build: `node node_modules/next/dist/bin/next build`

---

## File map

| File | Status | Responsibility |
|---|---|---|
| `src/lib/audience-next/audience-model.ts` | modify | export `groupsOfPersonas` (groups of any persona list); drop `choices` from `AudienceRead` |
| `src/lib/audience-next/audience-words.ts` | modify | the new words |
| `src/lib/audience-next/overview-model.ts` | create | `GENERAL_PERCENTS`, `standoutsOf`, `inviteOf`, `overviewOf`, overview types |
| `src/lib/audience-next/compare-model.ts` | create | `generalSide`, `sidesOf`, `resolveCompare`, `compareOf`, `swapPick`, `compareHref` |
| `src/lib/audience-next/read-audience-roster.ts` | create | server: `readRoster`, `readOverview`, `readCompare`, `readCurrentHref`, `refOf` |
| `src/lib/audience-next/read-audience-page.ts` | modify | use the roster's `refOf`; no `choices` |
| `src/components/audience-next/audience-next.tsx`, `audience-screen.tsx` | modify | no pill |
| `src/components/audience-next/audience-switcher.tsx` | modify | props for Compare's pickers |
| `src/components/audience-next/mini-ring.tsx`, `overview-card.tsx`, `overview-screen.tsx` | create | the overview |
| `src/components/audience-next/compare-row.tsx`, `compare-screen.tsx` | create | Compare |
| `src/app/(app)/audience/page.tsx`, `loading.tsx` | modify | the overview route (new look) |
| `src/app/(app)/audience/compare/page.tsx`, `loading.tsx` | create | Compare's route |
| `src/app/(app)/audience/current/page.tsx` | create | redirect to the audience new chats use |
| `src/lib/guide/guide-steps.ts`, `src/lib/onboarding/start-profile.ts`, `src/components/guide/guide-build-provider.tsx`, `src/components/audience-next/new-audience-next.tsx` | modify | where the guide and a finished build land |
| `src/app/(app)/dev/audience/*` | modify | no switcher state; overview and compare states |

---

### Task 0: Workspace

**Files:** none committed.

- [ ] **Step 1: Install and bring the env file**

This worktree has no `node_modules` and no `.env.local` (neither is shared between worktrees).

```bash
cd /Users/davideloreti/virtuna-v1.1/.claude/worktrees/attila-audience-overview-ux-30ef05
pnpm install --frozen-lockfile
cp /Users/davideloreti/virtuna-v1.1/.env.local .env.local
```

- [ ] **Step 2: Baseline the part's tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next src/components/audience-next src/app/\(app\)/audience src/app/\(app\)/dev/audience src/lib/guide src/components/guide`
Expected: all pass. If anything fails here, stop and report it: it is not this plan's to fix.

---

### Task 1: Groups for any list of personas

The overview and Compare need general viewers' percents through the same ring counts as an audience's (spec §4: "Both sides of every percent come from one function").

**Files:**
- Modify: `src/lib/audience-next/audience-model.ts` (`rosterOf` ~line 204, `groupsOf` ~line 241)
- Test: `src/lib/audience-next/__tests__/audience-model.test.ts`

**Interfaces:**
- Produces: `export type RosterRow = SignaturePersona | CalibratedPersona;` and `export function groupsOfPersonas(personas: readonly RosterRow[]): { wedges: WedgeInput[]; groups: PageGroup[] }`. `groupsOf(a)` is unchanged in behaviour.

- [ ] **Step 1: Write the failing test** (append to `audience-model.test.ts`; add `groupsOfPersonas` to the existing `../audience-model` import, and this import at the top)

```ts
import { GENERAL_BASELINE_SIGNATURE } from "@/lib/audience/general-baseline-signature";

describe("groupsOfPersonas — the groups of a list that is no stored audience", () => {
  it("general viewers' baseline: ten groups at the percents of its shares, 1,000 dots", () => {
    const { groups } = groupsOfPersonas(GENERAL_BASELINE_SIGNATURE.audience.personas);
    expect(Object.fromEntries(groups.map((g) => [g.group, g.percent]))).toEqual({
      lurker: 22,
      tough_crowd: 14,
      high_engager: 10,
      niche_deep_buyer: 10,
      niche_deep_scout: 10,
      loyalist: 10,
      saver: 8,
      sharer: 6,
      purposeful_viewer: 5,
      cross_niche_curiosity: 5,
    });
    expect(groups.reduce((sum, g) => sum + g.count, 0)).toBe(1000);
  });

  it("a stored audience's personas give exactly what groupsOf gives", () => {
    const a = A.own();
    expect(groupsOfPersonas(a.signature!.audience.personas)).toEqual(groupsOf(a));
  });
});
```

- [ ] **Step 2: Run it**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/audience-model.test.ts`
Expected: FAIL, `groupsOfPersonas` is not exported.

- [ ] **Step 3: Implement**

In `audience-model.ts`, replace `type RosterRow = …` and `function rosterOf` with:

```ts
export type RosterRow = SignaturePersona | CalibratedPersona;

/**
 * The rows of a persona list that can be drawn: known groups only, the first good row of each, finite shares
 * above 0; largest share first, equal shares in the app's group order. Nothing when no share is left.
 */
function drawable(roster: readonly RosterRow[]): RosterRow[] {
  const seen = new Set<string>();
  const rows: RosterRow[] = [];
  for (const p of roster) {
    if (!p || typeof p.archetype !== "string" || !GROUP_ORDER.has(p.archetype)) continue;
    if (typeof p.share !== "number" || !Number.isFinite(p.share) || p.share <= 0) continue;
    if (seen.has(p.archetype)) continue;
    seen.add(p.archetype);
    rows.push(p);
  }
  return rows.sort((x, y) => y.share - x.share || GROUP_ORDER.get(x.archetype)! - GROUP_ORDER.get(y.archetype)!);
}

/** The read's groups that can be drawn: the signature's personas when it has any, else the legacy `personas`. */
function rosterOf(a: Audience): RosterRow[] {
  const signed = a.signature?.audience?.personas ?? [];
  return drawable(signed.length > 0 ? signed : (a.personas ?? []));
}
```

Rename the body of `groupsOf` into a private `groupsOfRoster(rows: RosterRow[])` (same code, starting at `if (rows.length === 0)`), and define:

```ts
/** The ring's wedges and the page's groups, in one order, each group's count the ring's own. */
export function groupsOf(a: Audience): { wedges: WedgeInput[]; groups: PageGroup[] } {
  return groupsOfRoster(rosterOf(a));
}

/** The same for a persona list that is no stored audience (general viewers' baseline). */
export function groupsOfPersonas(personas: readonly RosterRow[]): { wedges: WedgeInput[]; groups: PageGroup[] } {
  return groupsOfRoster(drawable(personas));
}
```

- [ ] **Step 4: Run the model's tests**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/audience-model.test.ts src/lib/audience-next/__tests__/purity.test.ts`
Expected: PASS, the old tests included. If the baseline's percents come out other than listed, the ring moved a dot: report the numbers, do not change the expectation to match without saying so.

- [ ] **Step 5: Commit**

```bash
git add src/lib/audience-next/audience-model.ts src/lib/audience-next/__tests__/audience-model.test.ts
git commit -m "refactor(audience): groups of any persona list, for general viewers' baseline"
```

---

### Task 2: The words

**Files:**
- Modify: `src/lib/audience-next/audience-words.ts`
- Test: `src/lib/audience-next/__tests__/audience-words.test.ts`

**Interfaces:**
- Produces (in `AUDIENCE_STRINGS`): `compare`, `compareLine`, `versus`, `closeToGeneral`, `noGroupsYet`, `usedForNewChats`, `inviteCreator`, `viewersInGeneral`, `viewersInGeneralLine`, `noGap`, `overviewLoadFailed`, `overviewLoading`, `compareLoading`. Functions: `percentWord(n: number | null): string`, `versusWord(a: number | null, b: number | null): string`, `moreGroup(name: string): string`, `fewerGroup(name: string): string`, `biggestGap(name: string, a: number, b: number): string`, `openAudience(name: string): string`, `compareRowLabel(group: string, aName: string, a: number | null, bName: string, b: number | null): string`, `pickerLabel(side: "a" | "b", name: string): string`.

- [ ] **Step 1: Write the failing test** (add the new functions to the file's import from `../audience-words`)

```ts
describe("the overview's and Compare's words (spec 2026-12-05 §6)", () => {
  it("fixed strings", () => {
    expect(AUDIENCE_STRINGS).toMatchObject({
      compare: "Compare",
      compareLine: "Two audiences, group by group",
      versus: "vs",
      closeToGeneral: "Close to general viewers",
      noGroupsYet: "No groups yet",
      usedForNewChats: "Used for new chats",
      inviteCreator: "Compare with another creator",
      viewersInGeneral: "Viewers in general",
      viewersInGeneralLine: "Who Attila simulates without an audience",
      noGap: "No gap between them",
      overviewLoadFailed: "Couldn't load your audiences.",
      overviewLoading: "Loading your audiences",
      compareLoading: "Loading the comparison",
    });
  });

  it("percents, gaps and labels", () => {
    expect(percentWord(24)).toBe("24%");
    expect(percentWord(null)).toBe("—");
    expect(versusWord(24, 10)).toBe("24% vs 10%");
    expect(versusWord(null, 42)).toBe("— vs 42%");
    expect(moreGroup("Commenters")).toBe("More Commenters");
    expect(fewerGroup("Fast scrollers")).toBe("Fewer Fast scrollers");
    expect(biggestGap("Commenters", 24, 10)).toBe("Biggest gap: Commenters, 24% vs 10%");
    expect(openAudience("@leo.makes")).toBe("Open @leo.makes");
    expect(compareRowLabel("Commenters", "@leo.makes", 24, "Viewers in general", 10)).toBe("Commenters: @leo.makes 24%, Viewers in general 10%");
    expect(compareRowLabel("Searchers", "@leo.makes", null, "Viewers in general", 5)).toBe("Searchers: @leo.makes —, Viewers in general 5%");
    expect(pickerLabel("a", "@leo.makes")).toBe("Compare, left: @leo.makes");
    expect(pickerLabel("b", "Viewers in general")).toBe("Compare, right: Viewers in general");
  });
});
```

And in the existing test `"no function's output holds one"`, add to `outputs`:

```ts
      percentWord(24),
      versusWord(24, null),
      moreGroup("Commenters"),
      fewerGroup("Fast scrollers"),
      biggestGap("Commenters", 24, 10),
      openAudience("@leo.makes"),
      compareRowLabel("Commenters", "@leo.makes", 24, "Viewers in general", 10),
      pickerLabel("a", "@leo.makes"),
```

- [ ] **Step 2: Run it**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/audience-words.test.ts`
Expected: FAIL (missing exports).

- [ ] **Step 3: Implement**

Add to `AUDIENCE_STRINGS`, before the closing `} as const;`:

```ts
  // The overview and Compare (spec 2026-12-05-audience-overview, §6).
  compare: "Compare",
  compareLine: "Two audiences, group by group",
  versus: "vs",
  closeToGeneral: "Close to general viewers",
  noGroupsYet: "No groups yet",
  usedForNewChats: "Used for new chats",
  inviteCreator: "Compare with another creator",
  // Never "General viewers": a capital "General" names the General audience, which is not offered.
  viewersInGeneral: "Viewers in general",
  viewersInGeneralLine: "Who Attila simulates without an audience",
  noGap: "No gap between them",
  overviewLoadFailed: "Couldn't load your audiences.",
  overviewLoading: "Loading your audiences",
  compareLoading: "Loading the comparison",
```

Append at the end of the file:

```ts
/** "24%"; "—" for a group the audience does not have. */
export const percentWord = (n: number | null): string => (n === null ? "—" : `${n}%`);

/** "24% vs 10%". */
export const versusWord = (a: number | null, b: number | null): string => `${percentWord(a)} ${S.versus} ${percentWord(b)}`;

/** A card's line for the largest gap above general viewers: "More Commenters". */
export const moreGroup = (name: string): string => `More ${name}`;

/** A card's line for the largest gap below: "Fewer Fast scrollers". */
export const fewerGroup = (name: string): string => `Fewer ${name}`;

/** Compare's headline: "Biggest gap: Commenters, 24% vs 10%". */
export const biggestGap = (name: string, a: number, b: number): string => `Biggest gap: ${name}, ${versusWord(a, b)}`;

/** Compare's foot: "Open @leo.makes". */
export const openAudience = (name: string): string => `Open ${name}`;

/** A Compare row for screen readers: "Commenters: @leo.makes 24%, Viewers in general 10%". */
export const compareRowLabel = (group: string, aName: string, a: number | null, bName: string, b: number | null): string =>
  `${group}: ${aName} ${percentWord(a)}, ${bName} ${percentWord(b)}`;

/** A Compare picker's spoken name: "Compare, left: @leo.makes". */
export const pickerLabel = (side: "a" | "b", name: string): string => `${S.compare}, ${side === "a" ? "left" : "right"}: ${name}`;
```

- [ ] **Step 4: Run it**

Run: same as Step 2. Expected: PASS (the never-said scan included).

- [ ] **Step 5: Commit**

```bash
git add src/lib/audience-next/audience-words.ts src/lib/audience-next/__tests__/audience-words.test.ts
git commit -m "feat(audience): words for the overview and Compare"
```

---

### Task 3: The overview's model

**Files:**
- Create: `src/lib/audience-next/overview-model.ts`
- Test: `src/lib/audience-next/__tests__/overview-model.test.ts`

**Interfaces:**
- Consumes: `groupsOf`, `groupsOfPersonas`, `ownAudiences`, `switcherChoicesOf`, `AccountRef`, `Face` from `./audience-model` (Task 1).
- Produces:

```ts
export const STANDOUT_MIN = 5;
export interface GroupPercent { group: Archetype; name: string; percent: number }
export interface Standout { group: Archetype; name: string; mine: number; general: number }
export type Standouts = { kind: "none" } | { kind: "close" } | { kind: "gaps"; more: Standout | null; fewer: Standout | null };
export interface OverviewCard { id: string; name: string; line: string; face: Face; isDefault: boolean; arcs: GroupPercent[]; standouts: Standouts }
export type Invite = "creator" | "new";
export interface AudienceOverview { cards: OverviewCard[]; invite: Invite; canCompare: boolean }
export type OverviewRead = { kind: "failed" } | { kind: "none" } | { kind: "overview"; overview: AudienceOverview };
export const GENERAL_PERCENTS: ReadonlyMap<Archetype, number>;
export function standoutsOf(groups: readonly GroupPercent[]): Standouts;
export function inviteOf(count: number): Invite;
export function overviewOf(audiences: readonly Audience[], accounts: readonly AccountRef[], defaultId: string | null): AudienceOverview;
```

- [ ] **Step 1: Write the failing test**

```ts
/**
 * The overview's model (spec 2026-12-05-audience-overview, 3.2 and 3.3): the cards, what stands out against
 * general viewers, the invitation. Real fixtures (`./audiences`), the real ring counts.
 */
import { describe, expect, it } from "vitest";
import { GENERAL_AUDIENCE, PRESET_AUDIENCES } from "@/lib/audience/audience-repo";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";
import { groupName } from "@/lib/result/format";
import { groupsOf } from "../audience-model";
import { GENERAL_PERCENTS, STANDOUT_MIN, inviteOf, overviewOf, standoutsOf, type GroupPercent } from "../overview-model";
import * as A from "./audiences";

const g = (group: Archetype, percent: number): GroupPercent => ({ group, name: groupName(group), percent });
/** A group `gap` points away from general viewers. */
const at = (group: Archetype, gap: number): GroupPercent => g(group, GENERAL_PERCENTS.get(group)! + gap);

describe("standoutsOf — what stands out against general viewers", () => {
  it("general viewers' percents come from their baseline", () => {
    expect(GENERAL_PERCENTS.get("lurker")).toBe(22);
    expect(GENERAL_PERCENTS.get("purposeful_viewer")).toBe(5);
    expect(GENERAL_PERCENTS.size).toBe(10);
  });

  it("a gap of exactly 5 points is shown, 4 is not", () => {
    expect(STANDOUT_MIN).toBe(5);
    expect(standoutsOf([at("purposeful_viewer", 5), at("sharer", 4), at("lurker", -4)])).toEqual({
      kind: "gaps",
      more: { group: "purposeful_viewer", name: "Searchers", mine: 10, general: 5 },
      fewer: null,
    });
  });

  it("the largest gap below is Fewer", () => {
    expect(standoutsOf([at("lurker", -11), at("tough_crowd", -6), at("saver", 2)])).toEqual({
      kind: "gaps",
      more: null,
      fewer: { group: "lurker", name: "Silent viewers", mine: 11, general: 22 },
    });
  });

  it("both at once", () => {
    const s = standoutsOf([at("high_engager", 14), at("tough_crowd", -8)]);
    expect(s.kind === "gaps" && [s.more?.group, s.fewer?.group]).toEqual(["high_engager", "tough_crowd"]);
  });

  it("equal gaps go to the ring's order, not the list's", () => {
    const s = standoutsOf([at("saver", 10), at("high_engager", 10)]);
    expect(s.kind === "gaps" && s.more?.group).toBe("high_engager");
  });

  it("neither gap reaches 5: close to general viewers", () => {
    expect(standoutsOf([at("lurker", -4), at("saver", 4), at("sharer", 0)])).toEqual({ kind: "close" });
  });

  it("no groups: none", () => {
    expect(standoutsOf([])).toEqual({ kind: "none" });
  });

  it("an audience with three groups compares only those (nothing below general viewers here)", () => {
    expect(standoutsOf([g("purposeful_viewer", 40), g("saver", 35), g("loyalist", 25)])).toEqual({
      kind: "gaps",
      more: { group: "purposeful_viewer", name: "Searchers", mine: 40, general: 5 },
      fewer: null,
    });
  });
});

describe("overviewOf — the cards", () => {
  const MINE = A.own();
  const LEO = A.other();
  const EMPTY = A.described({ id: A.uuid(7), name: "Empty", signature: null, personas: [] });
  const ACCOUNTS = [A.account()];

  it("one card per audience of the creator's own, their own account first; General and the presets left out", () => {
    const o = overviewOf([GENERAL_AUDIENCE, ...PRESET_AUDIENCES, LEO, MINE], ACCOUNTS, null);
    expect(o.cards.map((c) => c.id)).toEqual([MINE.id, LEO.id]);
    expect(o.cards[0]).toMatchObject({ name: "@nia.tests", line: "TikTok · 12 videos read" });
  });

  it("a card's arcs are the audience page's groups (the ring's own counts), and its lines come from them", () => {
    const [card] = overviewOf([MINE], ACCOUNTS, null).cards;
    expect(card!.arcs).toEqual(groupsOf(MINE).groups.map(({ group, name, percent }) => ({ group, name, percent })));
    expect(card!.standouts).toEqual(standoutsOf(card!.arcs));
  });

  it("the audience new chats use is marked", () => {
    expect(overviewOf([MINE, LEO], ACCOUNTS, LEO.id).cards.map((c) => c.isDefault)).toEqual([false, true]);
  });

  it("an audience with no groups is still a card: no arcs, nothing stands out", () => {
    const o = overviewOf([MINE, EMPTY], ACCOUNTS, null);
    expect(o.cards[1]).toMatchObject({ id: EMPTY.id, arcs: [], standouts: { kind: "none" } });
  });

  it("the invitation: one audience asks for another creator; two or more, a new audience", () => {
    expect(overviewOf([MINE], ACCOUNTS, null).invite).toBe("creator");
    expect(overviewOf([MINE, LEO], ACCOUNTS, null).invite).toBe("new");
    expect(inviteOf(0)).toBe("new");
  });

  it("Compare is offered only when some card has groups", () => {
    expect(overviewOf([EMPTY], ACCOUNTS, null).canCompare).toBe(false);
    expect(overviewOf([EMPTY, MINE], ACCOUNTS, null).canCompare).toBe(true);
  });
});
```

- [ ] **Step 2: Run it**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/overview-model.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** `src/lib/audience-next/overview-model.ts`

```ts
/**
 * overview-model.ts — `/audience`'s overview (spec 2026-12-05-audience-overview, 3.2 and 3.3): one card per
 * audience of the creator's own, in the switcher's order, each saying what stands out against general viewers.
 *
 * Pure (`__tests__/purity.test.ts`). A percent is the one the audience's page shows: the ring's own count
 * (`groupsOf`), `round(count / 10)`. General viewers' percents are their baseline put through the same function.
 * Gaps are in percentage points, never a ratio (2% against 5% is not a large difference).
 */
import type { Audience } from "@/lib/audience/audience-types";
import { GENERAL_BASELINE_SIGNATURE } from "@/lib/audience/general-baseline-signature";
import { ARCHETYPES, type Archetype } from "@/lib/engine/wave3/persona-registry";
import { groupsOf, groupsOfPersonas, ownAudiences, switcherChoicesOf, type AccountRef, type Face } from "./audience-model";

/** The smallest gap, in points, a card names (measured on prod 2026-12-05: every audience with groups shows a line). */
export const STANDOUT_MIN = 5;

export interface GroupPercent {
  group: Archetype;
  name: string;
  percent: number;
}
export interface Standout {
  group: Archetype;
  name: string;
  mine: number;
  general: number;
}
export type Standouts = { kind: "none" } | { kind: "close" } | { kind: "gaps"; more: Standout | null; fewer: Standout | null };
export interface OverviewCard {
  id: string;
  name: string;
  line: string;
  face: Face;
  isDefault: boolean;
  /** The groups the mini ring draws, largest first; empty for an audience with no groups. */
  arcs: GroupPercent[];
  standouts: Standouts;
}
export type Invite = "creator" | "new";
export interface AudienceOverview {
  cards: OverviewCard[];
  invite: Invite;
  canCompare: boolean;
}
export type OverviewRead = { kind: "failed" } | { kind: "none" } | { kind: "overview"; overview: AudienceOverview };

const RING_ORDER: ReadonlyMap<string, number> = new Map(ARCHETYPES.map((group, i) => [group, i]));

/** General viewers' percent per group. */
export const GENERAL_PERCENTS: ReadonlyMap<Archetype, number> = new Map(
  groupsOfPersonas(GENERAL_BASELINE_SIGNATURE.audience.personas).groups.map((g) => [g.group, g.percent]),
);

const gapOf = (s: Standout) => s.mine - s.general;
const sooner = (x: Standout, y: Standout) => RING_ORDER.get(x.group)! < RING_ORDER.get(y.group)!;

/** The largest gap above general viewers and the largest below, each from `STANDOUT_MIN` points. */
export function standoutsOf(groups: readonly GroupPercent[]): Standouts {
  if (groups.length === 0) return { kind: "none" };
  let more: Standout | null = null;
  let fewer: Standout | null = null;
  for (const g of groups) {
    const general = GENERAL_PERCENTS.get(g.group);
    if (general === undefined) continue;
    const s: Standout = { group: g.group, name: g.name, mine: g.percent, general };
    const gap = gapOf(s);
    if (gap >= STANDOUT_MIN && (more === null || gap > gapOf(more) || (gap === gapOf(more) && sooner(s, more)))) more = s;
    if (gap <= -STANDOUT_MIN && (fewer === null || gap < gapOf(fewer) || (gap === gapOf(fewer) && sooner(s, fewer)))) fewer = s;
  }
  return more === null && fewer === null ? { kind: "close" } : { kind: "gaps", more, fewer };
}

/** The invitation card's kind: one audience asks for another creator's; any other count, a new audience. */
export function inviteOf(count: number): Invite {
  return count === 1 ? "creator" : "new";
}

export function overviewOf(audiences: readonly Audience[], accounts: readonly AccountRef[], defaultId: string | null): AudienceOverview {
  const byId = new Map(ownAudiences(audiences).map((a) => [a.id, a]));
  const cards = switcherChoicesOf(audiences, accounts, defaultId).map((choice): OverviewCard => {
    const arcs = groupsOf(byId.get(choice.id)!).groups.map(({ group, name, percent }) => ({ group, name, percent }));
    return { id: choice.id, name: choice.name, line: choice.line, face: choice.face, isDefault: choice.selected, arcs, standouts: standoutsOf(arcs) };
  });
  return { cards, invite: inviteOf(cards.length), canCompare: cards.some((c) => c.arcs.length > 0) };
}
```

- [ ] **Step 4: Run it, and the purity guard**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/overview-model.test.ts src/lib/audience-next/__tests__/purity.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/audience-next/overview-model.ts src/lib/audience-next/__tests__/overview-model.test.ts
git commit -m "feat(audience): the overview's model — cards read against general viewers"
```

---

### Task 4: Compare's model

**Files:**
- Create: `src/lib/audience-next/compare-model.ts`
- Test: `src/lib/audience-next/__tests__/compare-model.test.ts`

**Interfaces:**
- Consumes: `groupsOf`, `groupsOfPersonas`, `initialOf`, `ownAudiences`, `switcherChoicesOf`, `AccountRef`, `Face`, `PageGroup` (Task 1); `AUDIENCE_STRINGS` (Task 2); `Invite` (Task 3).
- Produces:

```ts
export const GENERAL_SIDE = "general";
export const COMPARE_HREF = "/audience/compare";
export interface CompareSide { id: string; name: string; line: string; face: Face; groups: PageGroup[]; hasPage: boolean }
export interface Words { text: string; quoted: boolean }
export interface CompareRow { group: Archetype; name: string; a: number | null; b: number | null; gap: number | null; aWords: Words | null; bWords: Words | null }
export interface Comparison { rows: CompareRow[]; biggest: CompareRow | null; scale: number }
export interface Pair { a: string; b: string }
export type CompareParams = { a?: string | string[]; b?: string | string[] };
export type CompareRead = { kind: "redirect"; to: string } | { kind: "failed" } | { kind: "compare"; sides: CompareSide[]; pair: Pair; invite: Invite };
export function compareHref(pair: Pair): string;
export function generalSide(): CompareSide;
export function sidesOf(audiences: readonly Audience[], accounts: readonly AccountRef[], defaultId: string | null): CompareSide[];
export function resolveCompare(params: CompareParams, sides: readonly CompareSide[], defaultId: string | null): Pair | null;
export function compareOf(a: CompareSide, b: CompareSide): Comparison;
export function swapPick(pair: Pair, side: "a" | "b", id: string): Pair;
```

- [ ] **Step 1: Write the failing test**

```ts
/**
 * Compare's model (spec 2026-12-05-audience-overview, 3.4): which two, the rows in order, the headline, the
 * bars' scale, the swap. Real fixtures (`./audiences`) for the sides; hand-made groups for the row rules.
 */
import { describe, expect, it } from "vitest";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";
import { groupName } from "@/lib/result/format";
import type { PageGroup } from "../audience-model";
import { GENERAL_SIDE, compareHref, compareOf, generalSide, resolveCompare, sidesOf, swapPick, type CompareSide } from "../compare-model";
import * as A from "./audiences";

const MINE = A.own();
const LEO = A.other();
const PARENTS = A.described();
const EMPTY = A.described({ id: A.uuid(7), name: "Empty", signature: null, personas: [] });
const ACCOUNTS = [A.account()];
const SIDES = sidesOf([MINE, LEO, PARENTS, EMPTY], ACCOUNTS, MINE.id);

const pg = (group: Archetype, percent: number, line: string | null = null, judge: string | null = null): PageGroup => ({
  group,
  name: groupName(group),
  line,
  count: percent * 10,
  percent,
  judge,
  seen: null,
});
const side = (id: string, groups: PageGroup[]): CompareSide => ({ id, name: id, line: "", face: { initial: "X", picture: null }, groups, hasPage: true });

describe("sidesOf — what can be compared", () => {
  it("the audiences with groups in the overview's order, then viewers in general", () => {
    expect(SIDES.map((s) => s.id)).toEqual([MINE.id, LEO.id, PARENTS.id, GENERAL_SIDE]);
    expect(SIDES.at(-1)).toMatchObject({
      name: "Viewers in general",
      line: "Who Attila simulates without an audience",
      hasPage: false,
      face: { initial: "V", picture: null, platform: null },
    });
    expect(SIDES.at(-1)!.groups).toHaveLength(10);
  });
});

describe("resolveCompare — which two", () => {
  it("no parameters: the audience new chats use against the next audience", () => {
    expect(resolveCompare({}, SIDES, MINE.id)).toEqual({ a: MINE.id, b: LEO.id });
  });
  it("no default among them: the first card", () => {
    expect(resolveCompare({}, SIDES, null)).toEqual({ a: MINE.id, b: LEO.id });
  });
  it("one audience with groups: against viewers in general", () => {
    expect(resolveCompare({}, sidesOf([MINE, EMPTY], ACCOUNTS, MINE.id), MINE.id)).toEqual({ a: MINE.id, b: GENERAL_SIDE });
  });
  it("two it knows: those, an id in capitals too", () => {
    expect(resolveCompare({ a: LEO.id.toUpperCase(), b: GENERAL_SIDE }, SIDES, MINE.id)).toEqual({ a: LEO.id, b: GENERAL_SIDE });
  });
  it("an unknown id, an audience without groups, a repeated parameter: the default", () => {
    expect(resolveCompare({ a: "nope", b: LEO.id }, SIDES, MINE.id)).toEqual({ a: MINE.id, b: LEO.id });
    expect(resolveCompare({ a: EMPTY.id }, SIDES, MINE.id)).toEqual({ a: MINE.id, b: LEO.id });
    expect(resolveCompare({ a: [LEO.id, MINE.id] }, SIDES, MINE.id)).toEqual({ a: MINE.id, b: LEO.id });
  });
  it("the same on both sides: the right side falls back to the first other", () => {
    expect(resolveCompare({ a: LEO.id, b: LEO.id }, SIDES, MINE.id)).toEqual({ a: LEO.id, b: MINE.id });
    expect(resolveCompare({ a: GENERAL_SIDE, b: GENERAL_SIDE }, SIDES, MINE.id)).toEqual({ a: GENERAL_SIDE, b: MINE.id });
  });
  it("no audience with groups: nothing to compare", () => {
    expect(resolveCompare({}, sidesOf([EMPTY], ACCOUNTS, null), null)).toBeNull();
  });
  it("the address", () => {
    expect(compareHref({ a: MINE.id, b: GENERAL_SIDE })).toBe(`/audience/compare?a=${MINE.id}&b=general`);
  });
});

describe("compareOf — the rows", () => {
  it("the biggest gap first; equal gaps in the ring's order", () => {
    const c = compareOf(
      side("a", [pg("lurker", 15), pg("high_engager", 24), pg("saver", 12)]),
      side("b", [pg("lurker", 22), pg("high_engager", 10), pg("saver", 5)]),
    );
    expect(c.rows.map((r) => [r.group, r.gap])).toEqual([["high_engager", 14], ["saver", 7], ["lurker", -7]]);
    expect(c.biggest?.group).toBe("high_engager");
  });

  it("a group one side lacks: a dash, after every shared row, never the headline", () => {
    const c = compareOf(side("a", [pg("purposeful_viewer", 40), pg("saver", 60)]), side("b", [pg("saver", 58), pg("lurker", 42)]));
    expect(c.rows.map((r) => [r.group, r.a, r.b, r.gap])).toEqual([
      ["saver", 60, 58, 2],
      ["lurker", null, 42, null],
      ["purposeful_viewer", 40, null, null],
    ]);
    expect(c.biggest?.group).toBe("saver");
  });

  it("bars are scaled to the largest percent on the page", () => {
    expect(compareOf(side("a", [pg("high_engager", 50)]), side("b", [pg("high_engager", 10)])).scale).toBe(50);
  });

  it("no gap at all: no headline", () => {
    const same = [pg("lurker", 50), pg("saver", 50)];
    expect(compareOf(side("a", same), side("b", same)).biggest).toBeNull();
  });

  it("each side's words: its line, quoted; else how they judge a video; else none", () => {
    const [row] = compareOf(side("a", [pg("saver", 20, "Saving this", "Judges by the recipe")]), side("b", [pg("saver", 8, null, "Saves what pays off")])).rows;
    expect(row).toMatchObject({ aWords: { text: "Saving this", quoted: true }, bWords: { text: "Saves what pays off", quoted: false } });
    expect(compareOf(side("a", [pg("saver", 20)]), side("b", [pg("saver", 8)])).rows[0]).toMatchObject({ aWords: null, bWords: null });
  });

  it("viewers in general carry how they judge a video for every group", () => {
    expect(generalSide().groups.every((g) => g.judge !== null)).toBe(true);
  });
});

describe("swapPick", () => {
  it("the other side's audience swaps the two; another sets that side; the same changes nothing", () => {
    expect(swapPick({ a: "x", b: "y" }, "a", "y")).toEqual({ a: "y", b: "x" });
    expect(swapPick({ a: "x", b: "y" }, "b", "z")).toEqual({ a: "x", b: "z" });
    expect(swapPick({ a: "x", b: "y" }, "a", "x")).toEqual({ a: "x", b: "y" });
  });
});
```

- [ ] **Step 2: Run it**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/compare-model.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** `src/lib/audience-next/compare-model.ts`

```ts
/**
 * compare-model.ts — Compare (spec 2026-12-05-audience-overview, 3.4): two sides, each an audience of the
 * creator's own that has groups or viewers in general; the rows by the size of their gap; the headline; the
 * bars' scale. Pure (`__tests__/purity.test.ts`).
 *
 * Every percent is the ring's own count (`groupsOf` / `groupsOfPersonas`), as on the audience's page and the
 * overview. A group only one side has shows a dash and sorts after every shared row.
 */
import type { Audience } from "@/lib/audience/audience-types";
import { GENERAL_BASELINE_SIGNATURE } from "@/lib/audience/general-baseline-signature";
import { ARCHETYPES, type Archetype } from "@/lib/engine/wave3/persona-registry";
import { groupsOf, groupsOfPersonas, initialOf, ownAudiences, switcherChoicesOf, type AccountRef, type Face, type PageGroup } from "./audience-model";
import { AUDIENCE_STRINGS } from "./audience-words";
import type { Invite } from "./overview-model";

export const GENERAL_SIDE = "general";
export const COMPARE_HREF = "/audience/compare";

export interface CompareSide {
  id: string;
  name: string;
  line: string;
  face: Face;
  groups: PageGroup[];
  /** An audience has a page; viewers in general have none. */
  hasPage: boolean;
}
export interface Words {
  text: string;
  /** The read's one-liner (drawn in quotes); else how they judge a video. */
  quoted: boolean;
}
export interface CompareRow {
  group: Archetype;
  name: string;
  a: number | null;
  b: number | null;
  /** a − b in points; null when a side lacks the group. */
  gap: number | null;
  aWords: Words | null;
  bWords: Words | null;
}
export interface Comparison {
  rows: CompareRow[];
  biggest: CompareRow | null;
  scale: number;
}
export interface Pair {
  a: string;
  b: string;
}
export type CompareParams = { a?: string | string[]; b?: string | string[] };
export type CompareRead =
  | { kind: "redirect"; to: string }
  | { kind: "failed" }
  | { kind: "compare"; sides: CompareSide[]; pair: Pair; invite: Invite };

const S = AUDIENCE_STRINGS;
const RING_ORDER: ReadonlyMap<string, number> = new Map(ARCHETYPES.map((group, i) => [group, i]));

export const compareHref = ({ a, b }: Pair): string => `${COMPARE_HREF}?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`;

/** Viewers in general: what Attila simulates without an audience. */
export function generalSide(): CompareSide {
  return {
    id: GENERAL_SIDE,
    name: S.viewersInGeneral,
    line: S.viewersInGeneralLine,
    face: { initial: initialOf(S.viewersInGeneral), picture: null, platform: null },
    groups: groupsOfPersonas(GENERAL_BASELINE_SIGNATURE.audience.personas).groups,
    hasPage: false,
  };
}

/** The audiences of the creator's own that have groups, in the overview's order, then viewers in general. */
export function sidesOf(audiences: readonly Audience[], accounts: readonly AccountRef[], defaultId: string | null): CompareSide[] {
  const byId = new Map(ownAudiences(audiences).map((a) => [a.id, a]));
  const mine = switcherChoicesOf(audiences, accounts, defaultId)
    .map((c): CompareSide => ({ id: c.id, name: c.name, line: c.line, face: c.face, groups: groupsOf(byId.get(c.id)!).groups, hasPage: true }))
    .filter((s) => s.groups.length > 0);
  return [...mine, generalSide()];
}

/** One parameter as an id: a single value, lower case (ids are stored in lower case); a repeated one is none. */
const one = (value: string | string[] | undefined): string | null => (typeof value === "string" ? value.toLowerCase() : null);

/**
 * The two sides an address asks for, or the defaults (spec 3.4): `a` the audience new chats use, else the
 * first; `b` the first other side (the next audience, else viewers in general). Null with no audience that has
 * groups.
 */
export function resolveCompare(params: CompareParams, sides: readonly CompareSide[], defaultId: string | null): Pair | null {
  const mine = sides.filter((s) => s.id !== GENERAL_SIDE);
  if (mine.length === 0) return null;
  const known = (id: string | null) => (id !== null && sides.some((s) => s.id === id) ? id : null);
  const a = known(one(params.a)) ?? (mine.find((s) => s.id === defaultId) ?? mine[0]!).id;
  const asked = known(one(params.b));
  const b = asked !== null && asked !== a ? asked : sides.find((s) => s.id !== a)!.id;
  return { a, b };
}

const wordsOf = (g: PageGroup | undefined): Words | null => {
  if (!g) return null;
  if (g.line !== null) return { text: g.line, quoted: true };
  return g.judge !== null ? { text: g.judge, quoted: false } : null;
};

export function compareOf(a: CompareSide, b: CompareSide): Comparison {
  const left = new Map(a.groups.map((g) => [g.group, g]));
  const right = new Map(b.groups.map((g) => [g.group, g]));
  const rows: CompareRow[] = [];
  for (const group of ARCHETYPES) {
    const x = left.get(group);
    const y = right.get(group);
    if (!x && !y) continue;
    const ap = x?.percent ?? null;
    const bp = y?.percent ?? null;
    rows.push({ group, name: (x ?? y)!.name, a: ap, b: bp, gap: ap !== null && bp !== null ? ap - bp : null, aWords: wordsOf(x), bWords: wordsOf(y) });
  }
  rows.sort((r, s) => {
    if ((r.gap === null) !== (s.gap === null)) return r.gap === null ? 1 : -1;
    const by = Math.abs(s.gap ?? 0) - Math.abs(r.gap ?? 0);
    return by !== 0 ? by : RING_ORDER.get(r.group)! - RING_ORDER.get(s.group)!;
  });
  const first = rows[0];
  const biggest = first && first.gap !== null && first.gap !== 0 ? first : null;
  const scale = Math.max(1, ...rows.flatMap((r) => [r.a ?? 0, r.b ?? 0]));
  return { rows, biggest, scale };
}

/** A pick on one side: the other side's audience swaps the two (spec 3.4). */
export function swapPick(pair: Pair, side: "a" | "b", id: string): Pair {
  const other = side === "a" ? pair.b : pair.a;
  if (id === other) return { a: pair.b, b: pair.a };
  return side === "a" ? { a: id, b: pair.b } : { a: pair.a, b: id };
}
```

- [ ] **Step 4: Run it, and the purity guard**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/compare-model.test.ts src/lib/audience-next/__tests__/purity.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/audience-next/compare-model.ts src/lib/audience-next/__tests__/compare-model.test.ts
git commit -m "feat(audience): Compare's model — two sides, rows by gap"
```

---

### Task 5: The server reads

**Files:**
- Create: `src/lib/audience-next/read-audience-roster.ts`
- Modify: `src/lib/audience-next/read-audience-page.ts` (use the roster's `refOf`)
- Modify: `src/lib/audience-next/__tests__/purity.test.ts` (two server reads)
- Test: `src/lib/audience-next/__tests__/read-audience-roster.test.ts`

**Interfaces:**
- Consumes: `overviewOf`, `inviteOf`, `OverviewRead` (Task 3); `sidesOf`, `resolveCompare`, `compareHref`, `CompareParams`, `CompareRead` (Task 4); `pickAudience`, `ownAudiences`, `AccountRef` (existing).
- Produces:

```ts
export interface RosterDeps {
  listAudiences(s: SupabaseClient): Promise<Audience[]>;
  listConnectedAccounts(s: SupabaseClient, userId: string): Promise<ConnectedAccount[]>;
  resolveUserAudience(s: SupabaseClient, userId: string): Promise<Audience>;
}
export const ROSTER_DEPS: RosterDeps;
export interface Roster { audiences: Audience[]; accounts: AccountRef[]; defaultId: string | null }
export const refOf: (a: ConnectedAccount) => AccountRef;
export function readRoster(s: SupabaseClient, userId: string, deps?: RosterDeps): Promise<Roster | null>;
export function readOverview(s: SupabaseClient, userId: string, deps?: RosterDeps): Promise<OverviewRead>;
export function readCompare(s: SupabaseClient, userId: string, params: CompareParams, deps?: RosterDeps): Promise<CompareRead>;
export function readCurrentHref(s: SupabaseClient, userId: string, deps?: RosterDeps): Promise<string>;
```

- [ ] **Step 1: Write the failing test**

```ts
/**
 * The overview's, Compare's and `/audience/current`'s server read (spec 2026-12-05-audience-overview, §4). The
 * repository functions are the boundary: stand-ins here (`vi.fn`); the models underneath are the real ones.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { GENERAL_AUDIENCE, PRESET_AUDIENCES } from "@/lib/audience/audience-repo";
import type { Audience } from "@/lib/audience/audience-types";
import type { ConnectedAccount } from "@/lib/connected-accounts/connected-accounts-repo";
import { GENERAL_SIDE, compareHref } from "../compare-model";
import { readCompare, readCurrentHref, readOverview, readRoster, type RosterDeps } from "../read-audience-roster";
import * as A from "./audiences";

const CLIENT = { stand: "in" } as unknown as SupabaseClient;
const USER = "u-1";
const NIA: ConnectedAccount = {
  id: A.uuid(100),
  user_id: USER,
  platform: "tiktok",
  handle: "nia.tests",
  display_name: null,
  avatar_url: null,
  is_primary: true,
  connection_method: "scrape",
  last_synced_at: null,
};
const MINE = A.own();
const LEO = A.other();
const EMPTY = A.described({ id: A.uuid(7), name: "Empty", signature: null, personas: [] });
const SOMEONE_ELSES = A.other({ id: A.uuid(8), user_id: "u-2" });

function depsOf(list: Audience[], over: Partial<RosterDeps> = {}): RosterDeps {
  return {
    listAudiences: vi.fn(async () => [GENERAL_AUDIENCE, ...PRESET_AUDIENCES, ...list]),
    listConnectedAccounts: vi.fn(async () => [NIA]),
    resolveUserAudience: vi.fn(async () => MINE),
    ...over,
  };
}

describe("readRoster", () => {
  it("the creator's own rows only, their accounts, the default", async () => {
    const r = await readRoster(CLIENT, USER, depsOf([MINE, SOMEONE_ELSES]));
    expect(r!.audiences.map((a) => a.id)).toContain(MINE.id);
    expect(r!.audiences.map((a) => a.id)).not.toContain(SOMEONE_ELSES.id);
    expect(r!.accounts).toEqual([{ id: NIA.id, handle: "nia.tests", platform: "tiktok", is_primary: true, picture: null }]);
    expect(r!.defaultId).toBe(MINE.id);
  });
  it("General in use is no default; a failed account or default read degrades", async () => {
    const r = await readRoster(CLIENT, USER, depsOf([MINE], {
      listConnectedAccounts: vi.fn(async () => { throw new Error("down"); }),
      resolveUserAudience: vi.fn(async () => GENERAL_AUDIENCE),
    }));
    expect(r).toMatchObject({ accounts: [], defaultId: null });
  });
  it("a failed audience read is no roster", async () => {
    expect(await readRoster(CLIENT, USER, depsOf([], { listAudiences: vi.fn(async () => { throw new Error("down"); }) }))).toBeNull();
  });
});

describe("readOverview", () => {
  it("the cards", async () => {
    const r = await readOverview(CLIENT, USER, depsOf([MINE, LEO]));
    expect(r.kind === "overview" && r.overview.cards.map((c) => c.id)).toEqual([MINE.id, LEO.id]);
  });
  it("no audience of the creator's own: none", async () => {
    expect(await readOverview(CLIENT, USER, depsOf([]))).toEqual({ kind: "none" });
  });
  it("a failed read: failed", async () => {
    expect(await readOverview(CLIENT, USER, depsOf([], { listAudiences: vi.fn(async () => { throw new Error("down"); }) }))).toEqual({ kind: "failed" });
  });
});

describe("readCompare", () => {
  it("the canonical address: the two sides", async () => {
    const r = await readCompare(CLIENT, USER, { a: MINE.id, b: LEO.id }, depsOf([MINE, LEO]));
    expect(r).toMatchObject({ kind: "compare", pair: { a: MINE.id, b: LEO.id }, invite: "new" });
  });
  it("no parameters, or ones it cannot show: a redirect to the canonical address", async () => {
    expect(await readCompare(CLIENT, USER, {}, depsOf([MINE]))).toEqual({ kind: "redirect", to: compareHref({ a: MINE.id, b: GENERAL_SIDE }) });
    expect(await readCompare(CLIENT, USER, { a: MINE.id.toUpperCase(), b: GENERAL_SIDE }, depsOf([MINE]))).toEqual({
      kind: "redirect",
      to: compareHref({ a: MINE.id, b: GENERAL_SIDE }),
    });
  });
  it("one audience: the invitation asks for another creator", async () => {
    const r = await readCompare(CLIENT, USER, { a: MINE.id, b: GENERAL_SIDE }, depsOf([MINE]));
    expect(r.kind === "compare" && r.invite).toBe("creator");
  });
  it("no audience with groups: back to the overview", async () => {
    expect(await readCompare(CLIENT, USER, {}, depsOf([EMPTY]))).toEqual({ kind: "redirect", to: "/audience" });
  });
  it("a failed read: failed", async () => {
    expect(await readCompare(CLIENT, USER, {}, depsOf([], { listAudiences: vi.fn(async () => { throw new Error("down"); }) }))).toEqual({ kind: "failed" });
  });
});

describe("readCurrentHref", () => {
  it("the page of the audience new chats use", async () => {
    expect(await readCurrentHref(CLIENT, USER, depsOf([MINE, LEO], { resolveUserAudience: vi.fn(async () => LEO) }))).toBe(`/audience/${LEO.id}`);
  });
  it("none of the creator's own, or a failed read: the overview", async () => {
    expect(await readCurrentHref(CLIENT, USER, depsOf([]))).toBe("/audience");
    expect(await readCurrentHref(CLIENT, USER, depsOf([], { listAudiences: vi.fn(async () => { throw new Error("down"); }) }))).toBe("/audience");
  });
});
```

- [ ] **Step 2: Run it**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/read-audience-roster.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** `src/lib/audience-next/read-audience-roster.ts`

```ts
/**
 * read-audience-roster.ts — the overview's, Compare's and `/audience/current`'s one server read (spec
 * 2026-12-05-audience-overview, §4): the creator's audiences, their connected accounts and the audience new
 * chats use. Three calls; no snapshots, posts or topics. SERVER ONLY, through the caller's session client (row
 * level security scopes every table to its owner). The repository functions are handed in as `deps` so the
 * tests can stand in at that boundary; the models are `overview-model.ts` and `compare-model.ts`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { listAudiences, SENTINEL_IDS } from "@/lib/audience/audience-repo";
import type { Audience } from "@/lib/audience/audience-types";
import { resolveUserAudience } from "@/lib/audience/resolve-user-audience";
import { listConnectedAccounts, type ConnectedAccount } from "@/lib/connected-accounts/connected-accounts-repo";
import { ownAudiences, pickAudience, type AccountRef } from "./audience-model";
import { compareHref, resolveCompare, sidesOf, type CompareParams, type CompareRead } from "./compare-model";
import { inviteOf, overviewOf, type OverviewRead } from "./overview-model";

export interface RosterDeps {
  listAudiences(s: SupabaseClient): Promise<Audience[]>;
  listConnectedAccounts(s: SupabaseClient, userId: string): Promise<ConnectedAccount[]>;
  resolveUserAudience(s: SupabaseClient, userId: string): Promise<Audience>;
}

/** The real functions. */
export const ROSTER_DEPS: RosterDeps = { listAudiences, listConnectedAccounts, resolveUserAudience };

export interface Roster {
  audiences: Audience[];
  accounts: AccountRef[];
  defaultId: string | null;
}

const INDEX = "/audience";

/** A connected account as the models read it. */
export const refOf = (a: ConnectedAccount): AccountRef => ({
  id: a.id,
  handle: a.handle,
  platform: a.platform,
  is_primary: a.is_primary,
  picture: a.avatar_url ?? null,
});

/** A call as a promise, also when the function throws before it returns one. */
const call = async <T>(fn: () => Promise<T>): Promise<T> => fn();

/** What a model makes, or null when it throws on what was stored. */
function modelled<T>(make: () => T): T | null {
  try {
    return make();
  } catch {
    return null;
  }
}

/** The three reads; null when the audiences could not be read (the accounts and the default degrade). */
export async function readRoster(s: SupabaseClient, userId: string, deps: RosterDeps = ROSTER_DEPS): Promise<Roster | null> {
  const [listed, connected, lastUsed] = await Promise.allSettled([
    call(() => deps.listAudiences(s)),
    call(() => deps.listConnectedAccounts(s, userId)),
    call(() => deps.resolveUserAudience(s, userId)),
  ]);
  if (listed.status === "rejected") return null;
  // Row level security already scopes the list; this is a second lock, as `read-audience-page.ts` keeps.
  const audiences = listed.value.filter((a) => SENTINEL_IDS.has(a.id) || a.user_id === userId);
  const accounts = connected.status === "fulfilled" ? connected.value.map(refOf) : [];
  const used = lastUsed.status === "fulfilled" ? lastUsed.value : null;
  return { audiences, accounts, defaultId: used && !used.is_general ? used.id : null };
}

export async function readOverview(s: SupabaseClient, userId: string, deps: RosterDeps = ROSTER_DEPS): Promise<OverviewRead> {
  const roster = await readRoster(s, userId, deps);
  if (!roster) return { kind: "failed" };
  const overview = modelled(() => overviewOf(roster.audiences, roster.accounts, roster.defaultId));
  if (!overview) return { kind: "failed" };
  return overview.cards.length === 0 ? { kind: "none" } : { kind: "overview", overview };
}

export async function readCompare(
  s: SupabaseClient,
  userId: string,
  params: CompareParams,
  deps: RosterDeps = ROSTER_DEPS,
): Promise<CompareRead> {
  const roster = await readRoster(s, userId, deps);
  if (!roster) return { kind: "failed" };
  const made = modelled(() => {
    const sides = sidesOf(roster.audiences, roster.accounts, roster.defaultId);
    return { sides, pair: resolveCompare(params, sides, roster.defaultId), invite: inviteOf(ownAudiences(roster.audiences).length) };
  });
  if (!made) return { kind: "failed" };
  if (!made.pair) return { kind: "redirect", to: INDEX };
  // The address names exactly the two shown, or the page is asked for again at the one that does.
  if (params.a !== made.pair.a || params.b !== made.pair.b) return { kind: "redirect", to: compareHref(made.pair) };
  return { kind: "compare", sides: made.sides, pair: made.pair, invite: made.invite };
}

/** `/audience/current`: the page of the audience new chats use (as `/audience` chose before), else the overview. */
export async function readCurrentHref(s: SupabaseClient, userId: string, deps: RosterDeps = ROSTER_DEPS): Promise<string> {
  const roster = await readRoster(s, userId, deps);
  if (!roster) return INDEX;
  const picked = modelled(() => pickAudience(roster.audiences, roster.accounts, roster.defaultId));
  return picked ? `${INDEX}/${picked.id}` : INDEX;
}
```

In `read-audience-page.ts`, delete the local `refOf` and import it: `import { refOf } from "./read-audience-roster";`.

- [ ] **Step 4: Teach the purity guard there are two server reads**

In `src/lib/audience-next/__tests__/purity.test.ts`:
- line 18: `const SERVER_READS = ["read-audience-page.ts", "read-audience-roster.ts"];`
- line 42: `/(?:^|\/)read-audience-(?:page|roster)(?:\.ts)?$/,`
- line 45: `const readsServer = (src: string) => modulesOf(src).filter((m) => /(?:^|\/)read-audience-(?:page|roster)(?:\.ts)?$/.test(m));`
- line 80: `expect(names).toEqual(expect.arrayContaining(["audience-model.ts", "audience-words.ts", ...SERVER_READS]));`
- line 85: `if (SERVER_READS.some((read) => file.endsWith(`/${read}`))) continue;`
- In the scan's refusal samples (~line 58), add `'import { readOverview } from "./read-audience-roster";'`.
- Update the header comment's "but the server read" to "but the two server reads".

- [ ] **Step 5: Run**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next`
Expected: PASS (the page read's own tests included).

- [ ] **Step 6: Commit**

```bash
git add src/lib/audience-next/read-audience-roster.ts src/lib/audience-next/read-audience-page.ts src/lib/audience-next/__tests__/read-audience-roster.test.ts src/lib/audience-next/__tests__/purity.test.ts
git commit -m "feat(audience): the roster read for the overview, Compare and the current audience"
```

---

### Task 6: The audience's page without the pill

Spec 3.5. The pill and everything that serves it leave; More, Use for new chats and Simulate stay.

**Files:**
- Modify: `src/lib/audience-next/audience-model.ts` (`AudienceRead`), `src/lib/audience-next/read-audience-page.ts` (no `choices`)
- Modify: `src/components/audience-next/audience-next.tsx`, `src/components/audience-next/audience-screen.tsx`
- Modify: `src/app/(app)/dev/audience/dev-audience.tsx`, `fixtures.ts`, `page.tsx` (the `switcher` state goes)
- Tests: `src/components/audience-next/__tests__/audience-next.test.tsx`, `audience-a11y.test.tsx`, `audience-desktop.test.tsx`, `audience-screen.test.tsx`, `src/app/(app)/dev/audience/__tests__/dev-audience.test.tsx`, `src/app/(app)/audience/__tests__/page.test.ts`, `src/app/(app)/audience/[id]/__tests__/page.test.ts`, `src/lib/audience-next/__tests__/read-audience-page.test.ts`

**Interfaces:**
- Produces: `AudienceRead`'s audience kind is `{ kind: "audience"; pushed: boolean; page: AudiencePage }` (no `choices`). `AudienceScreenProps` has no `switcher`. `DevPage` has no `choices`.

- [ ] **Step 1: Change the tests first**

- `audience-next.test.tsx`: write this test in place of `"an audience has the pill in the header beside More; none yet and a failed read have none"`:

```ts
  it("an audience has More in the header and no pill; none yet and a failed read have neither", () => {
    show(readWith("own"));
    expect(document.querySelector("[data-audience-pill]")).toBeNull();
    expect(screen.getByRole("button", { name: moreLabel(OWN.name) })).toBeInTheDocument();
  });
```

  (Use the file's own helpers `show`, `readWith`, `OWN`; import `moreLabel` from `@/lib/audience-next/audience-words` if it is not imported.) Delete these tests, which test the pill: `"a rename shows in the pill and in the audience's row at once"` (keep a rename test only if another one checks the pushed title; otherwise rewrite it to check the source card's title), `"while a switch is out the pill says so (busy, its name dimmed); a refusal frees it"`, `"once answered, the old page holds until the next read arrives: nothing more is sent from it, the pill stays busy"`, `"when the read after a switch never comes (the refresh failed), the hold lets go after 8 seconds: the pill is free, the page answers again"`, and any other test whose body opens `[data-audience-pill]` or picks a switcher row (search the file for `data-audience-pill`, `switcher` and `onPick`). In `"while it runs the building view stands in for the page: the title stays, no pill and no More; the view has the focus"` keep the "no More" assertion and drop the pill one. Remove `choices` from every read literal (`readOf` at line 130, and the literals around lines 721, 963, 976, 1370, 1449).
- `audience-a11y.test.tsx`: the Tab order test becomes `"Tab goes More, Read again, Simulate, the four rows, All 10, then the two texts' More"`; drop the pill from its expected order.
- `audience-desktop.test.tsx`: `"in Library's 1012 column: the h1 at the left, More at the right, 44 above"`; drop the pill assertion.
- `audience-screen.test.tsx`: any test passing `switcher=` drops that prop.
- `dev-audience.test.tsx`: delete `"switcher: the own page with the pill's layer open on its rows; a pick only closes it, nothing is sent"`; change `"every audience state has the pill in its header, named for the page; it opens the layer"` to assert there is no `[data-audience-pill]` and More is there; `"none, loading and failed have no pill"` stays as written if it still holds, else assert no More.
- `src/app/(app)/audience/__tests__/page.test.ts` line 55 and `[id]/__tests__/page.test.ts` line 65: drop `choices: DEV_PAGES.own.choices`.
- `read-audience-page.test.ts`: remove every assertion on `.choices` (search `choices`).

- [ ] **Step 2: Run them**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next src/app/\(app\)/dev/audience src/app/\(app\)/audience src/lib/audience-next`
Expected: FAIL: the pill is still drawn, and TypeScript-level `choices` is still produced (the no-pill assertions fail).

- [ ] **Step 3: Implement**

`audience-model.ts`: the union member becomes `| { kind: "audience"; pushed: boolean; page: AudiencePage };`.

`read-audience-page.ts`: drop `switcherChoicesOf` from the imports, and build `made` as:

```ts
  const made = modelled(() => ({
    page: audiencePageOf({ audience: chosen, audiences, accounts, defaultId, snapshot, posts, pillars }, now),
  }));
```

`audience-screen.tsx`:
- remove `switcher?: ReactNode;` from `AudienceScreenProps` (and its doc line), and in `AudienceScreen` take `menu` only: `const slots = page && menu ? { menu } : null;` and render `{slots.menu}` alone inside the right-hand `div`.
- update the ASCII header line in the file comment to `Audience ··················· (···)` and drop "the switcher" from the slot comments.

`audience-next.tsx`, remove:
- the import of `AudienceSwitcher`, and `SwitcherChoice` from the model import;
- `AFTER_SWITCH_HREF`, `NEW_AUDIENCE_HREF`, `audienceHref`, `PILL_FOCUS_WITHIN_MS`, `owedPillFocus`, `choicesShown`;
- the state `switcherOpen`, `switching`; the ref `landedOn`; `sending` becomes `useRef<Busy | null>(null)`;
- in the `read !== lastRead` block, the `switching` line;
- `const choices = …`;
- in the effect on `[read, dropWaitTimer, leaveReading]`, the `sending.current === "switch"` block (keep the `doneOn` line);
- the effect that focuses `[data-audience-pill]`;
- `onPick` and `onNew`;
- the `switcher={…}` prop.
- In the file comment, delete the "The switcher (the pill in the title): …" bullet and the pill mentions in the Read again bullet ("under the title alone (no More…)").
- `NEXT_READ_MAX_MS` stays (Read again uses it); its comment loses "after a switch (the page held, the pill busy) and".

Dev gallery:
- `fixtures.ts`: remove `choices` from `DevPage` and from `devPage()`; drop the `switcherChoicesOf` import if unused.
- `dev-audience.tsx`: remove `"switcher"` from `ScreenDevState` and `ON_OWN`, the `AudienceSwitcher` import, `switcherOpen`, the `switcher={…}` prop, `choices` from `screenStateOf`'s return (and the `SwitcherChoice` import); in the file comment, remove the pill sentence.
- `page.tsx`: remove `"switcher"` from `STATES` and from the doc comment's list.

- [ ] **Step 4: Run them, and the types**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next src/app/\(app\)/dev/audience src/app/\(app\)/audience src/lib/audience-next`
Expected: PASS.
Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: no errors. (An error naming `choices` or `AudienceSwitcher` points at a use the steps above missed: remove it.)

- [ ] **Step 5: Commit**

```bash
git add -A src/lib/audience-next src/components/audience-next src/app/\(app\)/dev/audience src/app/\(app\)/audience
git commit -m "refactor(audience): the audience's page without the title pill"
```

---

### Task 7: The switcher as Compare's picker

With the pill gone from the audience's page, `AudienceSwitcher` is free to serve Compare. It takes its layer's words, a face in the pill, the pill's spoken name and the last row's words as props, each defaulting to today's.

**Files:**
- Modify: `src/components/audience-next/audience-switcher.tsx`
- Test: `src/components/audience-next/__tests__/audience-switcher.test.tsx`

**Interfaces:**
- Produces (added to `AudienceSwitcherProps`):

```ts
  /** The layer's title and line (defaults: "Audience", "Whose viewers Attila simulates"). */
  title?: string;
  subtitle?: string;
  /** The pill's spoken name (default `pillLabel(name)`). */
  label?: string;
  /** A face before the name in the pill. */
  face?: FaceModel;
  /** The last row's words (default "New audience", "From an account or a description"). */
  newRow?: { name: string; line: string };
```

- [ ] **Step 1: Write the failing test** (append to `audience-switcher.test.tsx`; it already renders with `render`, `screen`, `fireEvent` and has `CHOICES`, `NAME`)

```ts
describe("AudienceSwitcher — as Compare's picker", () => {
  const props = {
    name: "@leo.makes",
    choices: CHOICES,
    open: true,
    onOpenChange: vi.fn(),
    onPick: vi.fn(),
    onNew: vi.fn(),
    title: "Compare",
    subtitle: "Two audiences, group by group",
    label: "Compare, left: @leo.makes",
    face: { initial: "L", picture: null, platform: "tiktok" as const },
    newRow: { name: "Compare with another creator", line: "Any public TikTok account" },
  };

  it("takes its words, the pill's name and a face from the caller", () => {
    render(<AudienceSwitcher {...props} />);
    expect(screen.getByRole("button", { name: "Compare, left: @leo.makes" })).toBeInTheDocument();
    expect(screen.getByText("Two audiences, group by group")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compare with another creator" })).toBeInTheDocument();
    expect(document.querySelector("[data-audience-pill] [data-face-wrap], [data-audience-pill] span[aria-hidden]")).not.toBeNull();
  });

  it("without them, today's words", () => {
    render(<AudienceSwitcher name={NAME} choices={CHOICES} open onOpenChange={vi.fn()} onPick={vi.fn()} onNew={vi.fn()} />);
    expect(screen.getByText("Whose viewers Attila simulates")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New audience" })).toBeInTheDocument();
  });
});
```

(If the file runs its renders under a phone/desk `view` helper, use the same helper as its other describe blocks.)

- [ ] **Step 2: Run it**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next/__tests__/audience-switcher.test.tsx`
Expected: FAIL (unknown props have no effect: the words stay today's).

- [ ] **Step 3: Implement**

- `NewRow` takes `{ onNew, name, line }` and renders `name` and `line` in place of `S.newAudience` / `S.newAudienceLine`.
- `AudienceSwitcher` destructures `title = S.switcherTitle, subtitle = S.switcherLine, label, face, newRow = { name: S.newAudience, line: S.newAudienceLine }`.
- The pill: `aria-label={label ?? pillLabel(name)}`, and before the name span: `{face && <Face face={face} size={22} />}` (with `gap-1.5` already on the pill).
- `body(…)` renders `<NewRow onNew={onNew} name={newRow.name} line={newRow.line} />`; the desk branch's `<h2>` shows `{title}` and the `<p>` `{subtitle}`; the phone branch's `SheetTitle` and `SheetDescription` the same.
- The file comment's first paragraph becomes: "The switch between a creator's audiences, as a pill and the list it opens: on a phone a bottom sheet, from 768 a menu under the pill. Compare's two pickers use it (spec 2026-12-05-audience-overview, 3.4); its words, the pill's face and the last row are the caller's. Presentational: the container picks."

- [ ] **Step 4: Run it**

Run: same as Step 2. Expected: PASS, the old tests included.

- [ ] **Step 5: Commit**

```bash
git add src/components/audience-next/audience-switcher.tsx src/components/audience-next/__tests__/audience-switcher.test.tsx
git commit -m "refactor(audience): the switcher takes its words and face, for Compare's pickers"
```

---

### Task 8: The overview screen and `/audience`

**Files:**
- Create: `src/components/audience-next/mini-ring.tsx`, `overview-card.tsx`, `overview-screen.tsx`
- Modify: `src/app/(app)/audience/page.tsx`, `src/app/(app)/audience/loading.tsx`
- Test: `src/components/audience-next/__tests__/overview-screen.test.tsx`, `src/app/(app)/audience/__tests__/page.test.ts`

**Interfaces:**
- Consumes: `AudienceOverview`, `OverviewCard`, `Standout`, `Invite`, `OverviewRead` (Task 3); `COMPARE_HREF` (Task 4); `readOverview` (Task 5); words (Task 2).
- Produces:

```ts
// mini-ring.tsx
export function MiniRing({ arcs, size }: { arcs: readonly { percent: number }[]; size?: number }): React.JSX.Element;
// overview-card.tsx
export const audienceHref: (id: string) => string;
export function OverviewCard({ card }: { card: OverviewCardModel }): React.JSX.Element;
// overview-screen.tsx
export type OverviewState = { kind: "loading" } | { kind: "failed" } | { kind: "overview"; overview: AudienceOverview };
export const INVITE: Record<Invite, { name: string; line: string; href: string }>;
export function OverviewScreen({ state }: { state: OverviewState }): React.JSX.Element;
```

- [ ] **Step 1: Write the failing component test** `src/components/audience-next/__tests__/overview-screen.test.tsx`

```tsx
/**
 * The overview (spec 2026-12-05-audience-overview, 3.2 and 3.3), on the real model from the made-up rows.
 * Stand-in: Next's router (Try again).
 */
import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { overviewOf } from "@/lib/audience-next/overview-model";
import * as A from "@/lib/audience-next/__tests__/audiences";
import { OverviewScreen } from "../overview-screen";

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/audience" }));

const MINE = A.own();
const LEO = A.other();
const EMPTY = A.described({ id: A.uuid(7), name: "Empty", signature: null, personas: [] });
const ACCOUNTS = [A.account()];
const show = (audiences: Parameters<typeof overviewOf>[0], defaultId: string | null = MINE.id) =>
  render(<OverviewScreen state={{ kind: "overview", overview: overviewOf(audiences, ACCOUNTS, defaultId) }} />);

beforeEach(() => router.refresh.mockClear());

describe("OverviewScreen", () => {
  it("the title, Compare, one link per audience to its page, the invitation last", () => {
    show([MINE, LEO]);
    expect(screen.getByRole("heading", { level: 1, name: "Audience" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Compare" })).toHaveAttribute("href", "/audience/compare");
    expect(screen.getByRole("link", { name: "@nia.tests" })).toHaveAttribute("href", `/audience/${MINE.id}`);
    expect(screen.getByRole("link", { name: "@leo.makes" })).toHaveAttribute("href", `/audience/${LEO.id}`);
    const items = screen.getAllByRole("listitem");
    expect(within(items.at(-1)!).getByRole("link")).toHaveAttribute("href", "/audience/new");
    expect(items.at(-1)).toHaveTextContent("New audience");
  });

  it("a card holds no button, and says what stands out or that it is close", () => {
    show([MINE]);
    const card = screen.getByRole("link", { name: "@nia.tests" });
    expect(within(card).queryByRole("button")).toBeNull();
    expect(card.textContent).toMatch(/More |Fewer |Close to general viewers/);
  });

  it("the default's card says it is used for new chats; the others do not", () => {
    show([MINE, LEO], LEO.id);
    expect(screen.getByRole("link", { name: "@leo.makes" })).toHaveTextContent("Used for new chats");
    expect(screen.getByRole("link", { name: "@nia.tests" })).not.toHaveTextContent("Used for new chats");
  });

  it("one audience: the invitation asks for another creator, on the Another creator row", () => {
    show([MINE]);
    const invite = screen.getByRole("link", { name: /Compare with another creator/ });
    expect(invite).toHaveAttribute("href", "/audience/new?door=handle");
    expect(invite).toHaveTextContent("Any public TikTok account");
  });

  it("no audience with groups: no Compare; the card says No groups yet", () => {
    show([EMPTY], null);
    expect(screen.queryByRole("link", { name: "Compare" })).toBeNull();
    expect(screen.getByRole("link", { name: "Empty" })).toHaveTextContent("No groups yet");
  });

  it("a failed read: the alert and Try again", () => {
    render(<OverviewScreen state={{ kind: "failed" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load your audiences.");
    screen.getByRole("button", { name: "Try again" }).click();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("loading: the outline, busy, said once", () => {
    render(<OverviewScreen state={{ kind: "loading" }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your audiences");
  });
});
```

(If `MenuButton` needs a provider in tests, copy how `audience-screen.test.tsx` renders `opener`: it may pass `<MenuButton variant="picture" />` under a mocked shell hook. Mock the same module the same way.)

- [ ] **Step 2: Run it**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next/__tests__/overview-screen.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement the three components**

`src/components/audience-next/mini-ring.tsx`:

```tsx
/**
 * An audience's ring, small (spec 2026-12-05-audience-overview, 3.3): one ink arc per group, as wide as its
 * share, largest first, clockwise from the top, a hairline gap between arcs. The big ring's order, without its
 * 1,000 dots. Decorative: the card's words say what matters.
 */
export function MiniRing({ arcs, size = 44 }: { arcs: readonly { percent: number }[]; size?: number }) {
  const c = size / 2;
  const r = c - 4;
  const around = 2 * Math.PI * r;
  const gap = arcs.length > 1 ? 1.5 : 0;
  const total = arcs.reduce((sum, a) => sum + a.percent, 0) || 1; // percents may add up to 99 or 101
  let offset = 0;
  return (
    <svg aria-hidden width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 text-foreground">
      {arcs.map((a, i) => {
        const length = (a.percent / total) * around;
        const arc = (
          <circle
            key={i}
            cx={c}
            cy={c}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={6}
            strokeDasharray={`${Math.max(length - gap, 0.5)} ${around}`}
            strokeDashoffset={-offset}
            transform={`rotate(-90 ${c} ${c})`}
          />
        );
        offset += length;
        return arc;
      })}
    </svg>
  );
}
```

`src/components/audience-next/overview-card.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useId } from "react";

import { CheckIcon } from "@/components/thread-next/answer-icons";
import type { OverviewCard as OverviewCardModel, Standout } from "@/lib/audience-next/overview-model";
import { AUDIENCE_STRINGS, fewerGroup, moreGroup, versusWord } from "@/lib/audience-next/audience-words";

import { Face, PlatformLine } from "./face";
import { MiniRing } from "./mini-ring";

/**
 * One audience on the overview (spec 2026-12-05-audience-overview, 3.3): one link to its page, nothing inside
 * it a button. Named for the audience; its line, what stands out and "Used for new chats" describe it.
 *
 *   (N)  @nia.tests                         ( ◔ )
 *        TikTok · 12 videos read
 *   ↗ More Commenters                24% vs 10%
 *   ↘ Fewer Fast scrollers            6% vs 14%
 *   ─────────────────────────────────────────
 *   ✓ Used for new chats
 */

const S = AUDIENCE_STRINGS;

export const audienceHref = (id: string): string => `/audience/${id}`;

function Arrow({ up }: { up: boolean }) {
  return (
    <svg aria-hidden width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="mr-1.5 inline-block shrink-0 -translate-y-px">
      {up ? <path d="M7 17 17 7M9 7h8v8" /> : <path d="M7 7l10 10M17 9v8H9" />}
    </svg>
  );
}

function Gap({ words, s, up }: { words: string; s: Standout; up: boolean }) {
  return (
    <p className="flex items-baseline justify-between gap-3">
      <span className="flex min-w-0 items-baseline truncate text-foreground">
        <Arrow up={up} />
        {words}
      </span>
      <span className="shrink-0 tabular-nums text-foreground-secondary">{versusWord(s.mine, s.general)}</span>
    </p>
  );
}

export function OverviewCard({ card }: { card: OverviewCardModel }) {
  const id = useId();
  const { standouts } = card;
  const described = [card.line !== "" ? `${id}-line` : null, `${id}-about`, card.isDefault ? `${id}-used` : null].filter(Boolean).join(" ");
  return (
    <Link
      href={audienceHref(card.id)}
      aria-labelledby={`${id}-name`}
      aria-describedby={described}
      data-audience-card={card.id}
      className="flex h-full flex-col rounded-3xl bg-surface p-4 shadow-[var(--shadow-rest)] transition-shadow duration-150 hover:shadow-[var(--shadow-lift)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)]"
    >
      <div className="flex items-center gap-3">
        <Face face={card.face} size={36} />
        <div className="min-w-0 flex-1">
          <p id={`${id}-name`} className="truncate text-ui font-[560] text-foreground">
            {card.name}
          </p>
          {card.line !== "" && (
            <p id={`${id}-line`} className="truncate text-meta text-foreground-secondary">
              <PlatformLine line={card.line} platform={card.face.platform} />
            </p>
          )}
        </div>
        {card.arcs.length > 0 && <MiniRing arcs={card.arcs} />}
      </div>
      <div id={`${id}-about`} className="mt-3 flex flex-col gap-1.5 text-meta">
        {standouts.kind === "none" && <p className="text-foreground-secondary">{S.noGroupsYet}</p>}
        {standouts.kind === "close" && <p className="text-foreground-secondary">{S.closeToGeneral}</p>}
        {standouts.kind === "gaps" && standouts.more && <Gap words={moreGroup(standouts.more.name)} s={standouts.more} up />}
        {standouts.kind === "gaps" && standouts.fewer && <Gap words={fewerGroup(standouts.fewer.name)} s={standouts.fewer} up={false} />}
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

`src/components/audience-next/overview-screen.tsx`:

```tsx
"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { PlusIcon } from "@/components/shell/icons";
import { MenuButton } from "@/components/shell/menu-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import { COMPARE_HREF } from "@/lib/audience-next/compare-model";
import type { AudienceOverview, Invite } from "@/lib/audience-next/overview-model";

import { OverviewCard } from "./overview-card";

/**
 * `/audience` (spec 2026-12-05-audience-overview, 3.2): the title row (the drawer's opener on a phone, the
 * page's `h1`, Compare when some audience has groups), one card per audience, then the invitation. No main
 * button. One column on a phone, two from 768, in Library's 1012 column. States: the overview, loading (the
 * outline), failed (one card and Try again). No audience at all is not this screen: the route shows the
 * audience page's invitation (`AudienceNext`, `none`).
 */

const S = AUDIENCE_STRINGS;

/** The global `h1` tracking is unlayered and beats a utility: set inline (Library's). */
const HEADING_STYLE: CSSProperties = { letterSpacing: "-0.035em" };

export const INVITE: Record<Invite, { name: string; line: string; href: string }> = {
  creator: { name: S.inviteCreator, line: S.doorOtherLine, href: "/audience/new?door=handle" },
  new: { name: S.newAudience, line: S.newAudienceLine, href: "/audience/new" },
};

export type OverviewState = { kind: "loading" } | { kind: "failed" } | { kind: "overview"; overview: AudienceOverview };

function InviteCard({ name, line, href }: { name: string; line: string; href: string }) {
  return (
    <Link
      href={href}
      className="flex h-full min-h-[132px] flex-col items-center justify-center gap-1 rounded-3xl border border-dashed border-border-hover p-4 text-center transition-colors duration-150 hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)]"
    >
      <PlusIcon size={18} strokeWidth={2} aria-hidden className="text-foreground-secondary" />
      <span className="text-ui font-[560] text-foreground">{name}</span>
      <span className="text-meta text-foreground-secondary">{line}</span>
    </Link>
  );
}

function Cards({ overview }: { overview: AudienceOverview }) {
  return (
    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {overview.cards.map((card) => (
        <li key={card.id}>
          <OverviewCard card={card} />
        </li>
      ))}
      <li>
        <InviteCard {...INVITE[overview.invite]} />
      </li>
    </ul>
  );
}

function Loading() {
  return (
    <>
      <p role="status" className="sr-only">
        {S.overviewLoading}
      </p>
      <div aria-hidden className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="h-[132px] rounded-3xl bg-surface shadow-[var(--shadow-rest)]" />
        <div className="h-[132px] rounded-3xl bg-surface shadow-[var(--shadow-rest)]" />
      </div>
    </>
  );
}

function Failed({ onRetry }: { onRetry(): void }) {
  return (
    <Card className="p-[18px]">
      <p role="alert" className="text-ui text-foreground">
        {S.overviewLoadFailed}
      </p>
      <Chip surface="card" onClick={onRetry} className="mt-3">
        {S.tryAgain}
      </Chip>
    </Card>
  );
}

export function OverviewScreen({ state }: { state: OverviewState }) {
  const router = useRouter();
  const canCompare = state.kind === "overview" && state.overview.canCompare;
  return (
    <div data-testid="audience-overview" className="flex w-full flex-1 flex-col max-md:-mt-[var(--mobile-nav-band)]">
      <div className="mx-auto flex w-full max-w-[1012px] flex-col px-4 pb-6 md:pb-12">
        <header className="flex h-11 items-center gap-3 pl-1 max-md:mt-1.5 md:h-auto md:pb-[22px] md:pl-0 md:pt-11">
          <div data-part="opener" className="flex shrink-0 md:hidden">
            <MenuButton variant="picture" />
          </div>
          <h1 className="shrink-0 text-3xl font-bold leading-[35px] text-foreground max-md:text-2xl" style={HEADING_STYLE}>
            {S.title}
          </h1>
          {canCompare && (
            <Button asChild variant="secondary" size="sm" className="ml-auto">
              <Link href={COMPARE_HREF}>{S.compare}</Link>
            </Button>
          )}
        </header>
        <div className="mt-3 md:mt-0" aria-busy={state.kind === "loading" || undefined}>
          {state.kind === "overview" && <Cards overview={state.overview} />}
          {state.kind === "loading" && <Loading />}
          {state.kind === "failed" && <Failed onRetry={() => router.refresh()} />}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Run the component test**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next/__tests__/overview-screen.test.tsx`
Expected: PASS.

- [ ] **Step 5: Change the route test** `src/app/(app)/audience/__tests__/page.test.ts`

Add a stand-in for the roster read beside the page read:

```ts
let overview: OverviewRead = { kind: "none" };
const readOverview = vi.fn(async (..._args: unknown[]) => overview);
```

In `load()`: `vi.doMock("@/lib/audience-next/read-audience-roster", () => ({ readOverview }));` and return `OverviewScreen: (await import("@/components/audience-next/overview-screen")).OverviewScreen` too; in `afterEach`, `vi.doUnmock("@/lib/audience-next/read-audience-roster");`; in `beforeEach`, `overview = { kind: "none" }; readOverview.mockClear();`. Add these imports at the top:

```ts
import { overviewOf, type OverviewRead } from "@/lib/audience-next/overview-model";
import * as A from "@/lib/audience-next/__tests__/audiences";
```

Replace the flag-on describe's first three tests (`"%s: the new screen with the read as it is…"`, `"reads the page once…"`, and keep `"the old ?tab=account address and its account reach the read"`) with:

```ts
  it("the overview: the overview screen with what was read, through the session client", async () => {
    overview = { kind: "overview", overview: overviewOf([A.own()], [A.account()], null) };
    const { Page, OverviewScreen } = await load(true);
    const element = (await Page(search())) as ReactElement<{ state?: unknown }>;
    expect(element.type).toBe(OverviewScreen);
    expect(element.props.state).toBe(overview);
    expect(readOverview).toHaveBeenCalledWith(client, "u-1");
    expect(readAudiencePage).not.toHaveBeenCalled();
  });

  it("a failed read: the overview screen's failed state", async () => {
    overview = { kind: "failed" };
    const { Page, OverviewScreen } = await load(true);
    const element = (await Page(search())) as ReactElement<{ state?: unknown }>;
    expect(element.type).toBe(OverviewScreen);
    expect(element.props.state).toEqual({ kind: "failed" });
  });

  it("no audience of the creator's own: the audience page's invitation", async () => {
    overview = { kind: "none" };
    const { Page, AudienceNext } = await load(true);
    const element = (await Page(search())) as Element;
    expect(element.type).toBe(AudienceNext);
    expect(element.props.read).toEqual({ kind: "none", pushed: false });
  });
```

The test `"a redirect from the read is Next's redirect to that address"` stays (it passes `tab: "account"`). `"signed out: nothing, and nothing read"` also asserts `expect(readOverview).not.toHaveBeenCalled()`.

- [ ] **Step 6: Run it**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/\(app\)/audience/__tests__/page.test.ts`
Expected: FAIL (the route still renders `AudienceNext` for everything).

- [ ] **Step 7: Implement the route**

In `src/app/(app)/audience/page.tsx`, import `{ OverviewScreen }` from `@/components/audience-next/overview-screen` and `{ readOverview }` from `@/lib/audience-next/read-audience-roster`, and replace `newLook`:

```tsx
/**
 * New look (spec 2026-12-05-audience-overview, 3.1): the overview of every audience. The old `?tab=account`
 * address still redirects to that account's audience (the page read decides where). With no audience of the
 * creator's own, the audience page's invitation.
 */
async function newLook({ tab, account }: { tab?: string; account?: string }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  if (tab === "account") {
    const read = await readAudiencePage(supabase, user.id, { route: "index", tab, account }, new Date());
    if (read.kind === "redirect") redirect(read.to); // outside any try: redirect() throws
  }
  const read = await readOverview(supabase, user.id);
  if (read.kind === "none") return <AudienceNext key="none" read={{ kind: "none", pushed: false }} />;
  return <OverviewScreen state={read} />;
}
```

(`read` there is `{ kind: "failed" } | { kind: "overview"; … }`, which `OverviewState` accepts.)

In `src/app/(app)/audience/loading.tsx`, the new-look line becomes `if (NEW_LOOK_ENABLED) return <OverviewScreen state={{ kind: "loading" }} />;` (import it; drop the `AudienceNextLoading` import if unused), and its doc comment says the new look shows the overview's outline.

- [ ] **Step 8: Run the route and the part**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/\(app\)/audience src/components/audience-next`
Expected: PASS. (`src/app/(app)/audience/__tests__/loading.test.ts` may assert the old loading screen under the flag: change it to expect `OverviewScreen` with `{ kind: "loading" }`.)

- [ ] **Step 9: Commit**

```bash
git add src/components/audience-next/mini-ring.tsx src/components/audience-next/overview-card.tsx src/components/audience-next/overview-screen.tsx src/components/audience-next/__tests__/overview-screen.test.tsx src/app/\(app\)/audience/page.tsx src/app/\(app\)/audience/loading.tsx src/app/\(app\)/audience/__tests__
git commit -m "feat(audience): /audience is the overview of every audience"
```

---

### Task 9: Compare

**Files:**
- Create: `src/components/audience-next/compare-row.tsx`, `compare-screen.tsx`
- Create: `src/app/(app)/audience/compare/page.tsx`, `loading.tsx`
- Test: `src/components/audience-next/__tests__/compare-screen.test.tsx`, `src/app/(app)/audience/compare/__tests__/page.test.ts`

**Interfaces:**
- Consumes: `CompareSide`, `CompareRow`, `Pair`, `compareOf`, `compareHref`, `swapPick` (Task 4); `readCompare` (Task 5); `AudienceSwitcher` with the Task 7 props; `INVITE` (Task 8); `audienceHref` (Task 8).
- Produces:

```ts
// compare-row.tsx
export function CompareRowView(props: { row: CompareRow; aName: string; bName: string; scale: number; open: boolean; onToggle(): void }): React.JSX.Element;
// compare-screen.tsx
export type CompareState = { kind: "loading" } | { kind: "failed" } | { kind: "compare"; sides: CompareSide[]; pair: Pair; invite: Invite };
export function CompareScreen({ state }: { state: CompareState }): React.JSX.Element;
```

- [ ] **Step 1: Write the failing component test** `src/components/audience-next/__tests__/compare-screen.test.tsx`

```tsx
/**
 * Compare (spec 2026-12-05-audience-overview, 3.4) on the real model from the made-up rows. Stand-ins:
 * Next's router, the pushed title, and the width (a phone: the pickers open sheets).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GENERAL_SIDE, compareHref, sidesOf } from "@/lib/audience-next/compare-model";
import * as A from "@/lib/audience-next/__tests__/audiences";
import { CompareScreen } from "../compare-screen";

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/audience/compare" }));
vi.mock("@/components/result/use-pushed-title", () => ({ usePushedTitle: () => {} }));
vi.mock("@/hooks/useMediaQuery", () => ({ useMediaQuery: () => false }));

const MINE = A.own();
const LEO = A.other();
const SIDES = sidesOf([MINE, LEO], [A.account()], MINE.id);
const show = (a = MINE.id, b = LEO.id) => render(<CompareScreen state={{ kind: "compare", sides: SIDES, pair: { a, b }, invite: "new" }} />);

beforeEach(() => {
  router.replace.mockClear();
  router.push.mockClear();
});

describe("CompareScreen", () => {
  it("two pickers, the headline, a row per group, a way to each page", () => {
    show();
    expect(screen.getByRole("button", { name: "Compare, left: @nia.tests" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compare, right: @leo.makes" })).toBeInTheDocument();
    expect(screen.getByText(/^Biggest gap: |^No gap between them$/)).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(10);
    expect(screen.getByRole("link", { name: "Open @nia.tests" })).toHaveAttribute("href", `/audience/${MINE.id}`);
    expect(screen.getByRole("link", { name: "Open @leo.makes" })).toHaveAttribute("href", `/audience/${LEO.id}`);
  });

  it("viewers in general have no page to open", () => {
    show(MINE.id, GENERAL_SIDE);
    expect(screen.queryByRole("link", { name: /Open Viewers in general/ })).toBeNull();
  });

  it("a row is named with both percents, and opens each side's words in place", () => {
    show();
    const row = screen.getAllByRole("button", { name: /: @nia\.tests \d+%, @leo\.makes \d+%$/ })[0]!;
    expect(row).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    const words = document.getElementById(row.getAttribute("aria-controls")!)!;
    expect(words).toBeVisible();
    expect(words).toHaveTextContent("@nia.tests");
  });

  it("one row open at a time", () => {
    show();
    const [first, second] = screen.getAllByRole("button", { name: /: @nia\.tests \d+%, @leo\.makes \d+%$/ });
    fireEvent.click(first!);
    fireEvent.click(second!);
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(second).toHaveAttribute("aria-expanded", "true");
  });

  it("picking the other side's audience swaps the two, replacing the address", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Compare, left: @nia.tests" }));
    const sheet = screen.getByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "@leo.makes" }));
    expect(router.replace).toHaveBeenCalledWith(compareHref({ a: LEO.id, b: MINE.id }));
  });

  it("the picker lists viewers in general and the invitation", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Compare, right: @leo.makes" }));
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByRole("button", { name: "Viewers in general" })).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole("button", { name: "New audience" }));
    expect(router.push).toHaveBeenCalledWith("/audience/new");
  });

  it("a failed read: the alert and Try again", () => {
    render(<CompareScreen state={{ kind: "failed" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load your audiences.");
  });
});
```

- [ ] **Step 2: Run it**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next/__tests__/compare-screen.test.tsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement the row** `src/components/audience-next/compare-row.tsx`

```tsx
"use client";

import { useId } from "react";

import type { CompareRow, Words } from "@/lib/audience-next/compare-model";
import { compareRowLabel, percentWord } from "@/lib/audience-next/audience-words";
import { cn } from "@/lib/utils";

/**
 * One group on Compare (spec 2026-12-05-audience-overview, 3.4): the left side's percent and bar (growing toward
 * the middle), the group's name, the right side's bar and percent. The larger bar is full ink, the smaller faint;
 * a side without the group shows a dash and no bar. A row with words on either side is a button that opens them
 * in place; the bars are hidden from screen readers, the row's name says both percents.
 */

function Side({ value, scale, faint, inward }: { value: number | null; scale: number; faint: boolean; inward: "left" | "right" }) {
  const toRight = inward === "right"; // the left side's bar grows toward the middle, on its right
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", toRight && "flex-row-reverse")}>
      <span className={cn("flex h-2 min-w-0 flex-1", toRight ? "justify-end" : "justify-start")}>
        {value !== null && (
          <span className={cn("h-2 rounded-[3px]", faint ? "bg-foreground/30" : "bg-foreground")} style={{ width: `${(value / scale) * 100}%` }} />
        )}
      </span>
      <span className={cn("w-9 shrink-0 tabular-nums text-meta text-foreground-secondary", toRight ? "text-left" : "text-right")}>{percentWord(value)}</span>
    </span>
  );
}

function Said({ name, words }: { name: string; words: Words | null }) {
  if (!words) return null;
  return (
    <p>
      <span className="font-[560] text-foreground">{name}</span> {words.quoted ? `“${words.text}”` : words.text}
    </p>
  );
}

export function CompareRowView({
  row,
  aName,
  bName,
  scale,
  open,
  onToggle,
}: {
  row: CompareRow;
  aName: string;
  bName: string;
  scale: number;
  open: boolean;
  onToggle(): void;
}) {
  const id = useId();
  const hasWords = row.aWords !== null || row.bWords !== null;
  const label = compareRowLabel(row.name, aName, row.a, bName, row.b);
  const larger = row.a === null || row.b === null || row.a === row.b ? null : row.a > row.b ? "a" : "b";
  const line = (
    <span aria-hidden className="grid w-full grid-cols-[minmax(0,1fr)_minmax(96px,132px)_minmax(0,1fr)] items-center gap-2">
      <Side value={row.a} scale={scale} faint={larger === "b"} inward="right" />
      <span className="truncate text-center text-meta text-foreground">{row.name}</span>
      <Side value={row.b} scale={scale} faint={larger === "a"} inward="left" />
    </span>
  );
  return (
    <li data-compare-row={row.group}>
      {hasWords ? (
        <button type="button" aria-expanded={open} aria-controls={`${id}-words`} aria-label={label} onClick={onToggle} className="flex min-h-11 w-full items-center py-1.5 text-left">
          {line}
        </button>
      ) : (
        <div role="group" aria-label={label} className="flex min-h-11 items-center py-1.5">
          {line}
        </div>
      )}
      {hasWords && (
        <div id={`${id}-words`} hidden={!open} className="flex flex-col gap-1.5 pb-3 text-meta text-foreground-secondary">
          <Said name={aName} words={row.aWords} />
          <Said name={bName} words={row.bWords} />
        </div>
      )}
    </li>
  );
}
```

- [ ] **Step 4: Implement the screen** `src/components/audience-next/compare-screen.tsx`

```tsx
"use client";

import { useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { usePushedTitle } from "@/components/result/use-pushed-title";
import { ChevronIcon } from "@/components/thread-next/field-icons";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import type { SwitcherChoice } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS, biggestGap, openAudience, pickerLabel } from "@/lib/audience-next/audience-words";
import { compareHref, compareOf, swapPick, type CompareSide, type Pair } from "@/lib/audience-next/compare-model";
import type { Invite } from "@/lib/audience-next/overview-model";
import type { Archetype } from "@/lib/engine/wave3/persona-registry";

import { AudienceSwitcher } from "./audience-switcher";
import { CompareRowView } from "./compare-row";
import { audienceHref } from "./overview-card";
import { INVITE } from "./overview-screen";

/**
 * Compare (spec 2026-12-05-audience-overview, 3.4), a pushed page: two pickers ("vs" between them), the
 * headline, the ten groups by the size of their gap, a way to each side's page. A pick replaces the address
 * (`router.replace`), so the shell's Back still goes where the creator came from; the server reads the new
 * pair. In Library's 1012 column; the phone's pushed header names the page, the `h1` is for a desk.
 */

const S = AUDIENCE_STRINGS;
const HEADING_STYLE: CSSProperties = { letterSpacing: "-0.035em" };

export type CompareState = { kind: "loading" } | { kind: "failed" } | { kind: "compare"; sides: CompareSide[]; pair: Pair; invite: Invite };

function Picker({
  side,
  pair,
  sides,
  invite,
}: {
  side: "a" | "b";
  pair: Pair;
  sides: CompareSide[];
  invite: Invite;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const current = sides.find((s) => s.id === pair[side])!;
  const choices: SwitcherChoice[] = sides.map((s) => ({ id: s.id, name: s.name, label: s.name, line: s.line, face: s.face, selected: s.id === current.id }));
  const words = INVITE[invite];
  return (
    <AudienceSwitcher
      name={current.name}
      face={current.face}
      label={pickerLabel(side, current.name)}
      title={S.compare}
      subtitle={S.compareLine}
      choices={choices}
      open={open}
      onOpenChange={setOpen}
      onPick={(choice) => {
        setOpen(false);
        const next = swapPick(pair, side, choice.id);
        if (next.a !== pair.a || next.b !== pair.b) router.replace(compareHref(next));
      }}
      newRow={{ name: words.name, line: words.line }}
      onNew={() => {
        setOpen(false);
        router.push(words.href);
      }}
    />
  );
}

function Comparison({ sides, pair, invite }: { sides: CompareSide[]; pair: Pair; invite: Invite }) {
  const [openRow, setOpenRow] = useState<Archetype | null>(null);
  const a = sides.find((s) => s.id === pair.a)!;
  const b = sides.find((s) => s.id === pair.b)!;
  const { rows, biggest, scale } = compareOf(a, b);
  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <div className="flex min-w-0 justify-start">
          <Picker side="a" pair={pair} sides={sides} invite={invite} />
        </div>
        <span className="text-meta text-foreground-secondary">{S.versus}</span>
        <div className="flex min-w-0 justify-end">
          <Picker side="b" pair={pair} sides={sides} invite={invite} />
        </div>
      </div>
      <p className="mt-5 text-title font-[640] text-foreground">{biggest ? biggestGap(biggest.name, biggest.a!, biggest.b!) : S.noGap}</p>
      <Card className="mt-3 px-4 py-1">
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <CompareRowView
              key={row.group}
              row={row}
              aName={a.name}
              bName={b.name}
              scale={scale}
              open={openRow === row.group}
              onToggle={() => setOpenRow((now) => (now === row.group ? null : row.group))}
            />
          ))}
        </ul>
      </Card>
      <div className="mt-3 flex flex-col">
        {[a, b]
          .filter((s) => s.hasPage)
          .map((s) => (
            <Link key={s.id} href={audienceHref(s.id)} className="flex h-12 items-center justify-between rounded-xl px-1 text-ui font-[560] text-foreground transition-colors hover:bg-hover">
              {openAudience(s.name)}
              <ChevronIcon size={16} strokeWidth={2.1} aria-hidden className="text-foreground-muted" />
            </Link>
          ))}
      </div>
    </>
  );
}

export function CompareScreen({ state }: { state: CompareState }) {
  const router = useRouter();
  usePushedTitle(S.compare);
  return (
    <div data-testid="audience-compare" className="flex w-full flex-1 flex-col">
      <div className="mx-auto flex w-full max-w-[1012px] flex-col px-4 pb-6 md:pb-12">
        <h1 className="hidden text-3xl font-bold leading-[35px] text-foreground md:block md:pb-[22px] md:pt-11" style={HEADING_STYLE}>
          {S.compare}
        </h1>
        <div className="mt-3 md:mt-0" aria-busy={state.kind === "loading" || undefined}>
          {state.kind === "compare" && <Comparison key={`${state.pair.a}:${state.pair.b}`} sides={state.sides} pair={state.pair} invite={state.invite} />}
          {state.kind === "loading" && (
            <>
              <p role="status" className="sr-only">
                {S.compareLoading}
              </p>
              <div aria-hidden className="h-[420px] rounded-3xl bg-surface shadow-[var(--shadow-rest)]" />
            </>
          )}
          {state.kind === "failed" && (
            <Card className="p-[18px]">
              <p role="alert" className="text-ui text-foreground">
                {S.overviewLoadFailed}
              </p>
              <Chip surface="card" onClick={() => router.refresh()} className="mt-3">
                {S.tryAgain}
              </Chip>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Run the component test**

Run: same as Step 2. Expected: PASS. If the sheet has no `role="dialog"` in jsdom, query it the way `audience-switcher.test.tsx` does.

- [ ] **Step 6: Write the route test** `src/app/(app)/audience/compare/__tests__/page.test.ts`

```ts
/**
 * /audience/compare under each build of the flag. Stand-ins: the session client and the roster read.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import type { CompareRead } from "@/lib/audience-next/compare-model";

vi.setConfig({ testTimeout: 60_000 });

let user: { id: string } | null = { id: "u-1" };
let served: CompareRead = { kind: "failed" };
const readCompare = vi.fn(async (..._args: unknown[]) => served);
const client = { auth: { getUser: async () => ({ data: { user } }) } };

async function load(flag: boolean) {
  vi.resetModules();
  vi.doMock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: flag }));
  vi.doMock("@/lib/supabase/server", () => ({ createClient: async () => client }));
  vi.doMock("@/lib/audience-next/read-audience-roster", () => ({ readCompare }));
  const page = await import("../page");
  return { Page: page.default, CompareScreen: (await import("@/components/audience-next/compare-screen")).CompareScreen };
}
const search = (params: Record<string, string> = {}) => ({ searchParams: Promise.resolve(params) });
async function thrown(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
  return "nothing thrown";
}

beforeEach(() => {
  user = { id: "u-1" };
  served = { kind: "failed" };
  readCompare.mockClear();
});
afterEach(() => {
  vi.doUnmock("@/lib/flags/new-look");
  vi.doUnmock("@/lib/supabase/server");
  vi.doUnmock("@/lib/audience-next/read-audience-roster");
  vi.resetModules();
});

describe("/audience/compare", () => {
  it("flag off: back to /audience, nothing read", async () => {
    const { Page } = await load(false);
    expect(await thrown(() => Page(search()))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience;/);
    expect(readCompare).not.toHaveBeenCalled();
  });

  it("a canonicalising redirect replaces the address", async () => {
    served = { kind: "redirect", to: "/audience/compare?a=x&b=general" };
    const { Page } = await load(true);
    expect(await thrown(() => Page(search()))).toMatch(/^NEXT_REDIRECT;replace;\/audience\/compare\?a=x&b=general;/);
    expect(readCompare).toHaveBeenCalledWith(client, "u-1", {});
  });

  it("the comparison: the screen with what was read", async () => {
    served = { kind: "compare", sides: [], pair: { a: "x", b: "general" }, invite: "creator" };
    const { Page, CompareScreen } = await load(true);
    const element = (await Page(search({ a: "x", b: "general" }))) as ReactElement<{ state?: unknown }>;
    expect(element.type).toBe(CompareScreen);
    expect(element.props.state).toBe(served);
  });

  it("signed out: nothing", async () => {
    user = null;
    const { Page } = await load(true);
    expect(await Page(search())).toBeNull();
  });
});
```

- [ ] **Step 7: Implement the route**

`src/app/(app)/audience/compare/page.tsx`:

```tsx
/**
 * /audience/compare — two audiences side by side, group by group (spec 2026-12-05-audience-overview, 3.4). A
 * pushed page. The address names the two (`?a=…&b=…`, an audience id or `general`); one that cannot be shown
 * is redirected to the one that is (Next's `redirect()` replaces the address). New look only: with the flag off
 * it goes back to /audience.
 */
import { redirect } from "next/navigation";
import { CompareScreen } from "@/components/audience-next/compare-screen";
import { readCompare } from "@/lib/audience-next/read-audience-roster";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Compare | Attila" };

export default async function AudienceComparePage({ searchParams }: { searchParams: Promise<{ a?: string | string[]; b?: string | string[] }> }) {
  if (!NEW_LOOK_ENABLED) redirect("/audience");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const read = await readCompare(supabase, user.id, await searchParams);
  if (read.kind === "redirect") redirect(read.to); // outside any try: redirect() throws
  return <CompareScreen state={read} />;
}
```

`src/app/(app)/audience/compare/loading.tsx`:

```tsx
import { CompareScreen } from "@/components/audience-next/compare-screen";

/** /audience/compare's outline (its own: without it, /audience's overview outline would show). */
export default function AudienceCompareLoading() {
  return <CompareScreen state={{ kind: "loading" }} />;
}
```

- [ ] **Step 8: Run**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/\(app\)/audience src/components/audience-next`
Expected: PASS. If the canonicalising test shows `push` instead of `replace`, stop: the spec's Back behaviour depends on it; report the digest.

- [ ] **Step 9: Commit**

```bash
git add src/components/audience-next/compare-row.tsx src/components/audience-next/compare-screen.tsx src/components/audience-next/__tests__/compare-screen.test.tsx src/app/\(app\)/audience/compare
git commit -m "feat(audience): Compare — two audiences side by side, group by group"
```

---

### Task 10: `/audience/current`, the guide and a finished build

Spec 3.1 (`current`) and 3.6.

**Files:**
- Create: `src/app/(app)/audience/current/page.tsx`
- Test: `src/app/(app)/audience/current/__tests__/page.test.ts`
- Modify: `src/lib/guide/guide-steps.ts`, `src/lib/onboarding/start-profile.ts`, `src/components/guide/guide-build-provider.tsx`, `src/components/audience-next/new-audience-next.tsx`
- Tests: `src/lib/guide/__tests__/guide-steps.test.ts`, `src/components/guide/__tests__/guide-build-provider.test.tsx`, `src/components/audience-next/__tests__/new-audience-next.test.tsx`, `new-audience-next.guided.test.tsx`, and any test of `start-profile.ts` that names `/audience?guide=1` (find with `grep -rn "audience?guide=1" src`)

**Interfaces:**
- Consumes: `readCurrentHref` (Task 5).
- Produces: `export const CURRENT_AUDIENCE_HREF = "/audience/current";` in `guide-steps.ts`; `AUDIENCE_GUIDE_HREF === "/audience/current?guide=1"`.

- [ ] **Step 1: Write the failing tests**

`src/app/(app)/audience/current/__tests__/page.test.ts`:

```ts
/** /audience/current: a server redirect to the page of the audience new chats use, `guide=1` kept. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let user: { id: string } | null = { id: "u-1" };
let href = "/audience/aud-7";
const readCurrentHref = vi.fn(async (..._args: unknown[]) => href);
const client = { auth: { getUser: async () => ({ data: { user } }) } };

async function load() {
  vi.resetModules();
  vi.doMock("@/lib/supabase/server", () => ({ createClient: async () => client }));
  vi.doMock("@/lib/audience-next/read-audience-roster", () => ({ readCurrentHref }));
  return (await import("../page")).default;
}
const search = (params: Record<string, string> = {}) => ({ searchParams: Promise.resolve(params) });
async function thrown(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
  return "nothing thrown";
}

beforeEach(() => {
  user = { id: "u-1" };
  href = "/audience/aud-7";
  readCurrentHref.mockClear();
});
afterEach(() => {
  vi.doUnmock("@/lib/supabase/server");
  vi.doUnmock("@/lib/audience-next/read-audience-roster");
  vi.resetModules();
});

describe("/audience/current", () => {
  it("redirects to the audience's page", async () => {
    const Page = await load();
    expect(await thrown(() => Page(search()))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience\/aud-7;/);
    expect(readCurrentHref).toHaveBeenCalledWith(client, "u-1");
  });
  it("keeps guide=1", async () => {
    const Page = await load();
    expect(await thrown(() => Page(search({ guide: "1" })))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience\/aud-7\?guide=1;/);
  });
  it("none: the overview, guide=1 kept", async () => {
    href = "/audience";
    const Page = await load();
    expect(await thrown(() => Page(search({ guide: "1" })))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience\?guide=1;/);
  });
  it("signed out: the overview, nothing read", async () => {
    user = null;
    const Page = await load();
    expect(await thrown(() => Page(search()))).toMatch(/^NEXT_REDIRECT;[a-z]+;\/audience;/);
    expect(readCurrentHref).not.toHaveBeenCalled();
  });
});
```

In `guide-steps.test.ts`: add to the `it.each` table of `guideScreenOf`

```ts
    ["/audience/compare", "", null],
    ["/audience/current", "guide=1", null],
```

replace the Resume test's two `AUDIENCE_HREF` expectations with `CURRENT_AUDIENCE_HREF` (import it), and replace the body of `"BUILDING_HREF and the Audience arrival are /start's"` with:

```ts
    const start = await import("@/lib/onboarding/start-profile");
    expect(BUILDING_HREF).toBe(start.BUILDING_HREF);
    expect(start.AUDIENCE_GUIDE_HREF).toBe(`${CURRENT_AUDIENCE_HREF}?guide=1`);
```

In `guide-build-provider.test.tsx` line 151: expect `CURRENT_AUDIENCE_HREF` (import it from `@/lib/guide/guide-steps`).

In `new-audience-next.guided.test.tsx` line 173: expect `"/audience/current"`.

In `new-audience-next.test.tsx`: read the tests at lines ~358, ~369, ~398 and ~550. A test where the build finished and its default write succeeded now expects `` `/audience/${<the audience id the test's stream reports>}` ``; a test of "Use general viewers" keeps `"/audience"`; line 369's `not.toHaveBeenCalledWith("/audience")` stays as it is if it is about a creator who left.

- [ ] **Step 2: Run them**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/\(app\)/audience/current src/lib/guide src/components/guide src/components/audience-next/__tests__/new-audience-next.test.tsx src/components/audience-next/__tests__/new-audience-next.guided.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/app/(app)/audience/current/page.tsx`:

```tsx
/**
 * /audience/current — no page: a redirect to the page of the audience new chats use (spec
 * 2026-12-05-audience-overview, 3.1), chosen as `/audience` chose before it became the overview; with none, to
 * `/audience`. `?guide=1` is kept, so /start's guided arrival starts the guide where it lands. Both looks.
 */
import { redirect } from "next/navigation";
import { readCurrentHref } from "@/lib/audience-next/read-audience-roster";
import { createClient } from "@/lib/supabase/server";

export default async function CurrentAudiencePage({ searchParams }: { searchParams: Promise<{ guide?: string | string[] }> }) {
  const { guide } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const to = user ? await readCurrentHref(supabase, user.id) : "/audience";
  redirect(guide === "1" ? `${to}?guide=1` : to);
}
```

`guide-steps.ts`:

```ts
export const AUDIENCE_HREF = "/audience";
/** The page of the audience new chats use: a server redirect (`/audience` with none). Where the guide lands. */
export const CURRENT_AUDIENCE_HREF = "/audience/current";
```

and in `guideScreenOf`, replace the `AUDIENCE_ID` line and its use:

```ts
/** An address under /audience that is not an audience's page. */
const NOT_AN_AUDIENCE = new Set(["new", "compare", "current"]);
const AUDIENCE_PAGE = /^\/audience\/([^/]+)$/;
```

```ts
  const page = AUDIENCE_PAGE.exec(pathname);
  if (pathname === "/audience" || (page !== null && !NOT_AN_AUDIENCE.has(page[1]!))) return 2;
```

`resumeHrefOf`: `if (p.step <= 1) return p.hasAudience ? CURRENT_AUDIENCE_HREF : BUILDING_HREF;` and `if (p.step === 2) return CURRENT_AUDIENCE_HREF;`.

`src/lib/onboarding/start-profile.ts` line 100: `export const AUDIENCE_GUIDE_HREF = "/audience/current?guide=1";` with a one-line comment that the redirect keeps `guide=1`.

`guide-build-provider.tsx`: import `CURRENT_AUDIENCE_HREF` in place of `AUDIENCE_HREF`; the toast's Open does `router.push(CURRENT_AUDIENCE_HREF)`.

`new-audience-next.tsx`: import `CURRENT_AUDIENCE_HREF` too. The guided finish effect does `router.push(CURRENT_AUDIENCE_HREF)`. In the done effect, the success branch becomes:

```ts
      if (outcome.ok) {
        // The new audience's own page (spec 2026-12-05-audience-overview, 3.6): `/audience` is the overview now.
        router.push(`${AUDIENCE_HREF}/${encodeURIComponent(audienceId)}`);
        router.refresh();
        return;
      }
```

`onUseGeneral` keeps `router.push(AUDIENCE_HREF)`. Update the file comment's "then `/audience` shows it" to "then the new audience's page shows it".

- [ ] **Step 4: Run them**

Run: same as Step 2. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/\(app\)/audience/current src/lib/guide src/lib/onboarding/start-profile.ts src/components/guide src/components/audience-next/new-audience-next.tsx src/components/audience-next/__tests__ src/lib/onboarding
git commit -m "feat(audience): the guide and a finished build land on the audience's own page"
```

---

### Task 11: The dev gallery's overview and Compare

**Files:**
- Modify: `src/app/(app)/dev/audience/fixtures.ts`, `dev-audience.tsx`, `page.tsx`
- Test: `src/app/(app)/dev/audience/__tests__/dev-audience.test.tsx`

**Interfaces:**
- Consumes: `overviewOf` (Task 3), `sidesOf`, `GENERAL_SIDE` (Task 4), `OverviewScreen` (Task 8), `CompareScreen` (Task 9).
- Produces: `/dev/audience?state=overview|overview-one|compare|compare-general`.

- [ ] **Step 1: Write the failing test** (append to `dev-audience.test.tsx`, which renders `<DevAudience state=… />`)

```tsx
describe("the overview and Compare in the gallery", () => {
  it("overview: a card per made-up audience and the invitation", () => {
    render(<DevAudience state="overview" />);
    expect(screen.getByRole("link", { name: "@nia.tests" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /New audience/ })).toBeInTheDocument();
  });
  it("overview-one: one audience asks for another creator", () => {
    render(<DevAudience state="overview-one" />);
    expect(screen.getByRole("link", { name: /Compare with another creator/ })).toBeInTheDocument();
  });
  it("compare and compare-general: the two pickers", () => {
    render(<DevAudience state="compare-general" />);
    expect(screen.getByRole("button", { name: "Compare, right: Viewers in general" })).toBeInTheDocument();
  });
});
```

(Use the test file's existing router and pushed-title stand-ins; add `vi.mock("@/hooks/useMediaQuery", …)` only if the file has none.)

- [ ] **Step 2: Run it**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/\(app\)/dev/audience`
Expected: FAIL (unknown states).

- [ ] **Step 3: Implement**

`fixtures.ts`, after `DEV_PAGES`:

```ts
/** The overview of the made-up audiences (spec 2026-12-05-audience-overview, 3.2), the own one the default. */
export const DEV_OVERVIEW = overviewOf(DEV_AUDIENCES, [DEV_ACCOUNT], NIA.id);
/** One audience only: the invitation asks for another creator's. */
export const DEV_OVERVIEW_ONE = overviewOf([NIA], [DEV_ACCOUNT], NIA.id);
/** Compare's sides for the made-up audiences. */
export const DEV_SIDES = sidesOf(DEV_AUDIENCES, [DEV_ACCOUNT], NIA.id);
```

(import `overviewOf` from `@/lib/audience-next/overview-model` and `sidesOf` from `@/lib/audience-next/compare-model`.)

`dev-audience.tsx`: add `type OverviewDevState = "overview" | "overview-one" | "compare" | "compare-general";`, include it in `DevAudienceState`, and route it before the others:

```tsx
const OVERVIEW_STATES: readonly string[] = ["overview", "overview-one", "compare", "compare-general"] satisfies OverviewDevState[];
const isOverview = (state: DevAudienceState): state is OverviewDevState => OVERVIEW_STATES.includes(state);

function DevOverview({ state }: { state: OverviewDevState }) {
  if (state === "overview") return <OverviewScreen state={{ kind: "overview", overview: DEV_OVERVIEW }} />;
  if (state === "overview-one") return <OverviewScreen state={{ kind: "overview", overview: DEV_OVERVIEW_ONE }} />;
  const b = state === "compare" ? DEV_SIDES[1]!.id : GENERAL_SIDE;
  return <CompareScreen state={{ kind: "compare", sides: DEV_SIDES, pair: { a: DEV_SIDES[0]!.id, b }, invite: "new" }} />;
}

export function DevAudience({ state }: { state: DevAudienceState }) {
  if (isOverview(state)) return <DevOverview state={state} />;
  return isNewAudience(state) ? <DevNewAudience state={state} /> : <DevAudienceScreen state={state} />;
}
```

(A pick in the gallery's Compare calls the real `router.replace` to `/audience/compare…`, a real page: acceptable in a dev gallery, and said in the file comment.)

`page.tsx`: add the four states to `STATES` and to the doc comment:

```
 * - overview: the three made-up audiences as cards · overview-one: one audience (the invitation asks for another creator)
 * - compare: @nia.tests against @leo.makes · compare-general: @nia.tests against viewers in general (a pick opens the real Compare)
```

- [ ] **Step 4: Run it**

Run: same as Step 2. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/app/\(app\)/dev/audience
git commit -m "feat(audience): the overview and Compare in the dev gallery"
```

---

### Task 12: Verify, measure, record

**Files:**
- Modify: `docs/superpowers/specs/2026-12-05-audience-overview-design.md` (an "As built" section, only where the build differs)

- [ ] **Step 1: The whole of it**

Run, in order, each to the end:

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run
node node_modules/eslint/bin/eslint.js src/lib/audience-next src/components/audience-next src/app/\(app\)/audience src/app/\(app\)/dev/audience src/lib/guide src/components/guide src/lib/onboarding
node node_modules/next/dist/bin/next build
```

Expected: no type errors, lint clean, build succeeds. The full suite has known flakes (0–7 tests in two families plus three `composer-*.tsx` under load, see memory `suite-flakes-scraping-omni.md`): for any failure, re-run that file alone; one that passes alone and cannot reach this diff is a flake; say so with its name. Anything else is a real failure: fix it.

- [ ] **Step 2: In the browser, flag on, signed in**

Follow the memory recipe `signed-in-verification-recipe.md` (sign in through the auth REST endpoint with the test account from `e2e-auth-state-is-dead.md`, write the chunked cookie). Start the dev server on a free port (`lsof -ti:3000`; pass `--port 300X`). Open a browser context **at** phone size (375×812) for the phone checks, not a resized page (`screenshot-viewport-must-be-native.md`), and one at desktop size; light and dark. Use raw Playwright with `animations: 'disabled'` and `caret: 'hide'` for screenshots. Check, with a screenshot of each:

1. `/audience` with the test account's audiences: the cards, the mini rings, the lines, "Used for new chats" on the default, the invitation, Compare. Measure `main.scrollWidth` against its `clientWidth` on the phone (no sideways scroll), and read the screenshot, not only the number (`overflow-check-false-pass.md`).
2. A card into its page: no pill in the title; More there; Back to the overview.
3. Compare: the default against the next (or viewers in general), a row opened, a swap through a picker (the address changes and Back still returns to the overview), viewers in general picked, a 3- or 4-group audience if the account has one (the dashes sort last).
4. A creator with one audience (the dev gallery's `overview-one` and `compare-general` stand in if the account has several): the "Compare with another creator" card opens `/audience/new` on Another creator.
5. A card with no groups ("No groups yet") if the account has one; else `/dev/audience` is not enough for this: say it was not seen live.
6. `/audience/current` and `/audience/current?guide=1` land on the audience's page (the second with the coach card if the guide is active for the account; if it is not, say so).
7. Flag off (`NEXT_PUBLIC_NEW_LOOK` unset, server restarted): `/audience` is the old list, unchanged.

Stop the dev server when done (`stop-dev-server-when-idle.md`).

- [ ] **Step 3: Measure on prod (read only)**

With `.env.local`'s service key, count how many of the creators' audiences with groups show at least one line at `STANDOUT_MIN` and how many show "Close to general viewers", through the real `overviewOf` (a script in the scratchpad that imports the model with `tsx` and reads `audiences` through PostgREST with `select=*` filtered to `is_general=false&is_preset=false&user_id=not.is.null`). Report the counts only, no names or handles. Expected: about 11 audiences with groups, every one with a line.

- [ ] **Step 4: Record**

If anything was built differently from the spec, add a section "## 9. As built (2026-12-05): where it differs, this section wins" to the spec, one bullet per difference. Note anything not verified live, and why.

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/specs/2026-12-05-audience-overview-design.md
git commit -m "docs(audience): the overview as built"
```

Then re-check `git rev-list --count HEAD..origin/main` before any PR (main moves under parallel sessions).
