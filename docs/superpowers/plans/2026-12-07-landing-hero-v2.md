# Landing hero v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the attilalabs.com hero to the approved design: an announcement pill, a headline whose figure counts
up live, a line opening with TikTok's icon, a row of real viral covers, a rounder button with the price set apart, and
no chips, no terms line and no figures.

**Architecture:** Every change lives in `src/components/marketing/attila/`, the landing's own folder.
- `scale.ts` gains the dataset's growth rate and a pure `datasetAt(ms)`.
- `count-up.tsx` becomes the live `DatasetCount`.
- A new `cover-row-data.ts` holds the six real posts, and their pictures go in `public/landing/`.
- `hero.tsx`, `words.ts` and `hero/hero.module.css` reshape the hero.
- `start-link.tsx` and `landing.module.css` give every action button its new form.

**Tech Stack:** Next.js 15 (app router, server components), React 19, CSS modules, Vitest with happy-dom, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-07-landing-hero-v2-design.md` (owner approved 2026-12-07).

## Global Constraints

- **Working directory:** `/Users/davideloreti/virtuna-v1.1/.claude/worktrees/landing-page-hero-brainstorm-b6e826`,
  branch `claude/landing-page-hero-brainstorm-b6e826`. Never `cd` to the main checkout.
- **One local commit per task, never a push** (owner OK 2026-12-07, for this build). Each task ends by staging its
  files and committing with the message in its last step, ending with the line
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. No push, no PR, no merge. Never `git stash`.
- **Unit tests:** `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <path>`.
  Never `pkill -f vitest`, because other worktrees run suites too.
- **Type check:** `node node_modules/typescript/bin/tsc --noEmit -p .`
- **Figures:** they come only from `scale.ts`, `ledger-data.ts` and `cover-row-data.ts`, never typed into words.
- **Claims:** no accuracy figure, no user count, no "trusted by", no creator handle in the page's words.
- **Colour:** no accent colour in the hero. Text is never `#fff`; TikTok's icon is the one place brand hexes appear.
- **Copy, exact strings (owner-approved):**
  - Pill: tag `New`, text `Clone your audience`.
  - Headline: `viral videos you can steal`, then `to get your next post to 1 million views.` (unchanged).
  - Line: `A ${followers}-follower account hit ${views} views with one video. Stop guessing: steal what already works, make it yours, and test it on a clone of your audience before you post.`
  - Covers: `Creators are pulling millions of views with these formats`.
  - Caption: `Your audience, cloned.`, then `By a model trained on ${millions} million viral videos.`
  - Button: `Try Attila for $1`, from `priceWords().headerAction`, so it still follows `TRIAL`.
- **Counter:** 10,000 videos a day from `2026-12-06T00:00:00Z`, one tick every 8,640 ms. The server writes 10,283,914.
- **Dev server:** stop it the moment you are done looking. RAM is shared, and the owner has been angry twice about this.

---

### Task 0: Install dependencies in this worktree

A new worktree has no `node_modules`.

- [ ] **Step 1: Install**

Run: `pnpm install --frozen-lockfile`
Expected: exit 0. `ls node_modules/next` lists files.

- [ ] **Step 2: Baseline the landing suite before touching anything**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila`
Expected: all pass. Write the pass count into the task report. If anything fails here, it is pre-existing: report it,
don't fix it.

---

### Task 1: The dataset's live size (`scale.ts`)

**Files:**
- Modify: `src/components/marketing/attila/scale.ts` (the `SCALE` object and new exports after it)
- Create: `src/components/marketing/attila/__tests__/scale.test.ts`

**Interfaces:**
- Produces:
  - `SCALE.datasetSince: "2026-12-06T00:00:00Z"`
  - `SCALE.datasetPerDay: 10_000`
  - `datasetAt(ms: number): number`
  - `DATASET_TICK_MS: number` (8,640)

- [ ] **Step 1: Write the failing test**

Create `src/components/marketing/attila/__tests__/scale.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { DATASET_TICK_MS, datasetAt, SCALE } from "../scale";

const DAY = 86_400_000;
const since = Date.parse(SCALE.datasetSince);

describe("the dataset's live size", () => {
  it("is the counted figure on the day it was counted", () => {
    expect(datasetAt(since)).toBe(10_283_914);
  });

  it("grows at the low end of the owner's 10-20k a day, rounded down", () => {
    expect(SCALE.datasetPerDay).toBe(10_000);
    expect(datasetAt(since + DAY)).toBe(10_293_914);
    // two and a half videos' time: two videos
    expect(datasetAt(since + DATASET_TICK_MS * 2.5)).toBe(10_283_916);
  });

  it("never goes under the counted figure (a clock set back)", () => {
    expect(datasetAt(since - DAY)).toBe(10_283_914);
  });

  it("adds one video every 8.64 s", () => {
    expect(DATASET_TICK_MS).toBe(8_640);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/scale.test.ts`
Expected: FAIL. `datasetAt` and `DATASET_TICK_MS` are not exported.

- [ ] **Step 3: Implement**

In `scale.ts`, inside `SCALE`, directly after the `dataset: 10_283_914,` line, add:

```ts
  /** The day the owner gave `dataset` (2026-12-06): the live figure grows from here. */
  datasetSince: "2026-12-06T00:00:00Z",
  /**
   * How many videos the dataset adds a day: the owner's "10–20k" (2026-12-07), at its low end, so the live figure on
   * the page never runs ahead of the real one.
   */
  datasetPerDay: 10_000,
```

After the `SCALE` object's closing `} as const;`, add:

```ts
const DAY_MS = 86_400_000;

/**
 * The dataset's size at `ms` (epoch ms): the counted figure plus the days since it was counted at the low-end rate,
 * rounded down. Never under the counted figure, so a clock set back cannot shrink it.
 */
export function datasetAt(ms: number): number {
  const days = Math.max(0, (ms - Date.parse(SCALE.datasetSince)) / DAY_MS);
  return Math.floor(SCALE.dataset + SCALE.datasetPerDay * days);
}

/** Milliseconds between two of the dataset's videos at that rate (8,640 at 10,000 a day). */
export const DATASET_TICK_MS = DAY_MS / SCALE.datasetPerDay;
```

- [ ] **Step 4: Run the test to verify it passes**

Run the Step 2 command. Expected: PASS (4 tests).

- [ ] **Step 5: Stage**

```bash
git add src/components/marketing/attila/scale.ts src/components/marketing/attila/__tests__/scale.test.ts
```

Commit message, for when the owner says to commit: `feat(landing): the dataset's live size, 10K a day from the counted figure`

---

### Task 2: The live headline figure (`count-up.tsx`)

**Files:**
- Modify: `src/components/marketing/attila/count-up.tsx` (replace the whole file)
- Modify: `src/components/marketing/attila/landing.module.css:510` (`.figure`)
- Create: `src/components/marketing/attila/__tests__/count-up.test.tsx`

**Interfaces:**
- Consumes: `datasetAt`, `DATASET_TICK_MS`, `SCALE`, `count` from `./scale` (Task 1)
- Produces:
  - `DatasetCount()`, a client component with no props, rendering `<b class=figure><span class=vh>…</span><span aria-hidden>…</span></b>`
  - `runFrom(v: number): number`

`CountUp` has one caller, `hero.tsx:211`. Task 4 switches it to `DatasetCount`. Until then `tsc` fails on that line,
which is expected between Task 2 and Task 4.

- [ ] **Step 1: Write the failing test**

Create `src/components/marketing/attila/__tests__/count-up.test.tsx`:

```tsx
/** @vitest-environment happy-dom */
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

import { DatasetCount, runFrom } from "../count-up";
import { count, DATASET_TICK_MS, datasetAt, SCALE } from "../scale";

const DAY = 86_400_000;
/** Three days after the count: 10,313,914. */
const NOW = Date.parse(SCALE.datasetSince) + 3 * DAY;

function motion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: reduce && q.includes("prefers-reduced-motion"),
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
}
function hidden(on: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => on });
}
/** The figure a reader hears, and the one on screen. */
function parts(root: HTMLElement) {
  const [said, moving] = root.querySelectorAll("b > span");
  return { said: said!.textContent, moving: moving!.textContent, movingHidden: moving!.getAttribute("aria-hidden") };
}

beforeEach(() => {
  vi.useFakeTimers({
    now: NOW,
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
  hidden(false);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("DatasetCount", () => {
  it("is written by the server as the counted figure, never more", () => {
    const html = renderToString(<DatasetCount />);
    expect(html.split(count(SCALE.dataset)).length - 1).toBe(2);
    expect(html).not.toContain(count(datasetAt(NOW)));
  });

  it("counts up to the figure now, then grows one video at a time", () => {
    motion(false);
    const { container } = render(<DatasetCount />);
    act(() => vi.advanceTimersByTime(2600));
    expect(parts(container).moving).toBe(count(datasetAt(NOW)));
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS));
    expect(parts(container).moving).toBe(count(datasetAt(NOW) + 1));
    // a reader hears one figure, the counted one; the moving copy is hidden from them
    expect(parts(container).said).toBe(count(SCALE.dataset));
    expect(parts(container).movingHidden).toBe("true");
  });

  it("stands still while the tab is hidden and catches up on return", () => {
    motion(false);
    const { container } = render(<DatasetCount />);
    act(() => vi.advanceTimersByTime(2600));
    const before = parts(container).moving;
    hidden(true);
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS * 3));
    expect(parts(container).moving).toBe(before);
    hidden(false);
    act(() => vi.advanceTimersByTime(1000));
    expect(parts(container).moving).toBe(count(datasetAt(Date.now())));
  });

  it("with reduced motion is set once to the figure now and does not move", () => {
    motion(true);
    const { container } = render(<DatasetCount />);
    expect(parts(container).moving).toBe(count(datasetAt(NOW)));
    act(() => vi.advanceTimersByTime(DATASET_TICK_MS * 5));
    expect(parts(container).moving).toBe(count(datasetAt(NOW)));
  });

  it("runs up from the highest round figure with as many digits", () => {
    expect(runFrom(10_313_914)).toBe(10_000_000);
    expect(runFrom(999)).toBe(900);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/count-up.test.tsx`
Expected: FAIL. `DatasetCount` and `runFrom` are not exported.

- [ ] **Step 3: Implement**

Replace the whole of `count-up.tsx` with:

```tsx
"use client";

import { useEffect, useRef } from "react";

import styles from "./landing.module.css";
import { count, datasetAt, SCALE } from "./scale";

/** The run when the page opens: up to the figure now, easing out. */
const RUN_MS = 2400;
/** How often the figure checks the clock once the run is over (it changes once every DATASET_TICK_MS). */
const CHECK_MS = 1000;

/** The highest round figure under `v` with as many digits (10,313,914 → 10,000,000), so the line keeps its width. */
export function runFrom(v: number): number {
  const p = Math.pow(10, String(Math.floor(v)).length - 1);
  return Math.floor(v / p) * p;
}

/**
 * The headline's live figure: the owner's dataset, growing at its real rate (scale.ts datasetAt).
 *
 * The server writes the counted figure (10,283,914), so the number is true before any script and never more than the
 * real one; a reader hears that figure once (the moving copy is hidden from them). Once the page runs it counts up to
 * the figure now over 2.4 s, then grows by one whenever the dataset does, for as long as the page is open. A hidden tab
 * stops it and it catches up on return. With reduced motion it is set once to the figure now and stays.
 *
 * It takes the headline's own type: `.figure` sets weight and tracking to inherit (a bare <b> renders "bolder", which
 * makes a 560 headline's number 900). Tabular figures keep the centred line still while digits change.
 */
export function DatasetCount() {
  const moving = useRef<HTMLSpanElement>(null);
  const counted = count(SCALE.dataset);

  useEffect(() => {
    const el = moving.current;
    if (!el) return;
    let shown = -1;
    const write = (n: number) => {
      if (n === shown) return;
      shown = n;
      el.textContent = count(n);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      write(datasetAt(Date.now()));
      return;
    }
    const target = datasetAt(Date.now());
    const from = runFrom(target);
    const t0 = performance.now();
    let raf = 0;
    let check: ReturnType<typeof setInterval> | undefined;
    const run = (now: number) => {
      const k = Math.min(1, (now - t0) / RUN_MS);
      write(Math.round(from + (target - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) {
        raf = requestAnimationFrame(run);
        return;
      }
      check = setInterval(() => {
        if (!document.hidden) write(datasetAt(Date.now()));
      }, CHECK_MS);
    };
    raf = requestAnimationFrame(run);
    return () => {
      cancelAnimationFrame(raf);
      if (check) clearInterval(check);
    };
  }, []);

  return (
    <b className={styles.figure}>
      <span className={styles.vh}>{counted}</span>
      <span ref={moving} aria-hidden="true">
        {counted}
      </span>
    </b>
  );
}
```

In `landing.module.css`, replace line 510:

```css
.figure { font-variant-numeric: tabular-nums; white-space: nowrap; }
```

with:

```css
/* the headline's live figure (count-up.tsx): the headline's own weight and tracking, not <b>'s "bolder" */
.figure { font-weight: inherit; letter-spacing: inherit; font-variant-numeric: tabular-nums; white-space: nowrap; }
```

- [ ] **Step 4: Run the test to verify it passes**

Run the Step 2 command. Expected: PASS (5 tests).

If the motion test reads the starting figure, happy-dom's `requestAnimationFrame` isn't driven by the fake clock.
Confirm `toFake` includes `requestAnimationFrame` and `performance`; don't change the component to suit the test.

- [ ] **Step 5: Stage**

```bash
git add src/components/marketing/attila/count-up.tsx src/components/marketing/attila/landing.module.css src/components/marketing/attila/__tests__/count-up.test.tsx
```

Commit message: `feat(landing): the headline's figure counts up live, in the headline's own type`

---

### Task 3: The covers row's real posts and pictures

**Files:**
- Create: `public/landing/r1.webp` … `public/landing/r6.webp`
- Create: `src/components/marketing/attila/cover-row-data.ts`
- Create: `src/components/marketing/attila/__tests__/cover-row-data.test.ts`

**Interfaces:**
- Produces:
  - `type CoverRow = { img: string; views: number; url: string }`
  - `COVERS: readonly CoverRow[]` (6 rows)
  - `COVERS_COUNTED: string`

The six posts were picked on 2026-12-07 with a read-only query: `outlier_teardowns`, `source_pool = 'scraped'`,
`status = 'extracted'`, `views >= 1000000`, with a cover in the `covers` bucket. They were checked as a contact sheet
for legibility at 36 px.

- [ ] **Step 1: Write the failing test**

Create `src/components/marketing/attila/__tests__/cover-row-data.test.ts`:

```ts
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { COVERS } from "../cover-row-data";

const PUBLIC = fileURLToPath(new URL("../../../../../public", import.meta.url));

describe("the hero's covers row", () => {
  it("holds six real TikTok posts, each with a million views or more (its words say 'millions')", () => {
    expect(COVERS).toHaveLength(6);
    for (const c of COVERS) {
      expect(c.views).toBeGreaterThanOrEqual(1_000_000);
      expect(c.url).toMatch(/^https:\/\/www\.tiktok\.com\/@[^/]+\/video\/\d+$/);
    }
    expect(new Set(COVERS.map((c) => c.url)).size).toBe(6);
  });

  it("serves each cover from public/landing as a small square webp", () => {
    for (const c of COVERS) {
      expect(c.img).toMatch(/^\/landing\/r[1-6]\.webp$/);
      const file = `${PUBLIC}${c.img}`;
      expect(statSync(file).size).toBeLessThan(12_000);
      expect(readFileSync(file).subarray(8, 12).toString("ascii")).toBe("WEBP");
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/cover-row-data.test.ts`
Expected: FAIL. `../cover-row-data` is not found.

- [ ] **Step 3: Export the six covers**

This needs `cwebp` (`/opt/homebrew/bin/cwebp`). Run in bash, not zsh, because zsh does not split `$spec`:

```bash
bash -c '
set -e
D=$(mktemp -d)
for spec in "1 7707971933253553422 228 1080" "2 7683192334585974047 200 1080" "3 7678347984651799838 324 1080" "4 7696061059580300552 60 1048" "5 7696096160829771021 420 1080" "6 7656777630036921620 216 720"; do
  set -- $spec
  curl -sfo "$D/$2.jpg" "https://qyxvxleheckijapurisj.supabase.co/storage/v1/object/public/covers/corpus/tiktok/$2.jpg"
  cwebp -quiet -q 80 -crop 0 $3 $4 $4 -resize 112 112 "$D/$2.jpg" -o public/landing/r$1.webp
done
ls -la public/landing/r*.webp'
```

Each spec reads `<n> <post id> <crop top> <side>`: a square crop from the left edge, then 112 × 112.
Expected: six files, roughly 2.4–4.6 KB each.

- [ ] **Step 4: Write the data file**

Create `src/components/marketing/attila/cover-row-data.ts`:

```ts
/**
 * Real posts from the library, for the hero's covers row (hero.tsx), as VolumeReel shows a row of app icons.
 *
 * Every row is a public TikTok post from `outlier_teardowns` (source_pool 'scraped', status 'extracted'; the curated
 * pool was seeded from another product's corpus and is never shown), its cover from our own `covers` bucket
 * (covers/corpus/tiktok/<id>.jpg) cropped square to public/landing/r<n>.webp, and its views as counted on
 * COVERS_COUNTED. Every post here has at least a million views: the row's words say "millions".
 *
 * Rules as ledger-data.ts: real rows only, numbers as counted, no creator's name or handle in the page's words (the
 * URL is the source), and nobody is shown as a user of Attila. Replace a row whose post is taken down.
 */
export type CoverRow = { img: string; views: number; url: string };

export const COVERS_COUNTED = "Dec 7, 2026";

/** Most views first. */
export const COVERS: readonly CoverRow[] = [
  { img: "/landing/r1.webp", views: 11_700_000, url: "https://www.tiktok.com/@ketterl.goodrow/video/7707971933253553422" },
  { img: "/landing/r2.webp", views: 6_200_000, url: "https://www.tiktok.com/@seattlehanddoc/video/7683192334585974047" },
  { img: "/landing/r3.webp", views: 4_800_000, url: "https://www.tiktok.com/@issac.logan/video/7678347984651799838" },
  { img: "/landing/r4.webp", views: 3_800_000, url: "https://www.tiktok.com/@paula.eatss/video/7696061059580300552" },
  { img: "/landing/r5.webp", views: 3_600_000, url: "https://www.tiktok.com/@whatif.sim/video/7696096160829771021" },
  { img: "/landing/r6.webp", views: 2_900_000, url: "https://www.tiktok.com/@eviltrophull/video/7656777630036921620" },
];
```

- [ ] **Step 5: Run the test, then the pictures guard**

Run the Step 2 command. Expected: PASS (2 tests).

Then run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/pictures.test.ts`
Expected: PASS. The guard finds the six literal paths in `cover-row-data.ts` and the six files in `public/landing`.

- [ ] **Step 6: Stage**

```bash
git add public/landing/r1.webp public/landing/r2.webp public/landing/r3.webp public/landing/r4.webp public/landing/r5.webp public/landing/r6.webp src/components/marketing/attila/cover-row-data.ts src/components/marketing/attila/__tests__/cover-row-data.test.ts
```

Commit message: `feat(landing): six real viral covers for the hero's row`

---

### Task 4: The hero's new shape (words, markup, styles)

**Files:**
- Modify: `src/components/marketing/attila/words.ts:26-47` (the `hero` block)
- Modify: `src/components/marketing/attila/hero.tsx` (imports, `POSTS`, `Eye`, `Hero()`)
- Modify: `src/components/marketing/attila/hero/hero.module.css:22-46` and `:75-130`
- Modify: `src/components/marketing/attila/__tests__/landing.test.tsx:24-55`
- Modify: `src/components/marketing/attila/__tests__/words.test.ts:14-45`

**Interfaces:**
- Consumes: `DatasetCount` (Task 2), `COVERS` (Task 3)
- Produces:
  - `WORDS.hero.pill: { tag, text }`
  - `WORDS.hero.platform`
  - `WORDS.hero.covers: { line }`
  - `WORDS.hero.clone.line(millions: number)`
  - DOM hooks: `#clone` (the caption), `[data-covers]` (the row)
  - Removed: `WORDS.hero.badge`, `posts`, `stats`, `minutes`, and the hero's `[data-hero-figures]`

- [ ] **Step 1: Rewrite the hero test (failing)**

In `landing.test.tsx`, add `import { COVERS } from "../cover-row-data";` to the imports. Then replace the whole first
`it("leads on VolumeReel's skeleton: …", () => { … });` block (lines 24–55) with:

```tsx
  it("leads with the pill, the live count you can steal, the goal in grey, a real post opened by TikTok's icon, the covers", () => {
    render(<AttilaLanding />);
    const h1 = screen.getByRole("heading", { level: 1 });
    // the headline as a reader hears it: the dataset's counted figure (scale.ts, the owner's), what it is, the goal
    expect(h1).toHaveAccessibleName(`${count(SCALE.dataset)} ${WORDS.hero.title} ${WORDS.hero.titleEnd}`);
    expect(count(SCALE.dataset)).toBe("10,283,914");
    // (compared as written: the matcher folds the no-break space that keeps "1 million" on one line)
    expect(h1.querySelector(":scope > span")!.textContent).toBe(WORDS.hero.titleEnd);
    const hero = h1.closest("section")!;
    // the pill over the headline: the twist, one tap from the window that shows it
    const pill = within(hero).getByRole("link", { name: `${WORDS.hero.pill.tag} ${WORDS.hero.pill.text}` });
    expect(pill).toHaveAttribute("href", "#clone");
    expect(pill.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(hero.querySelector("#clone")).toHaveTextContent(WORDS.hero.clone.title);
    // the line: TikTok's icon, then the ledger's first row as counted, then the product in three verbs
    const story = LEDGER[0]!;
    const sub = within(hero).getByText(WORDS.hero.sub(count(story.followers), spoken(story.views)));
    expect(within(sub).getByRole("img", { name: WORDS.hero.platform })).toBeInTheDocument();
    // the covers row: the six real posts in order, then its words; no handle anywhere in it
    const row = hero.querySelector<HTMLElement>("[data-covers]")!;
    expect([...row.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual(COVERS.map((c) => c.img));
    expect(row.textContent).toBe(WORDS.hero.covers.line);
    expect(row.textContent).not.toMatch(/@\w/);
    // gone (owner 2026-12-07): the views chips, the terms line under the button, the three figures
    expect(hero.textContent).not.toContain("Views on real posts in the library");
    expect(hero.textContent).not.toContain(priceWords().heroTerms);
    expect(hero.querySelector("[data-hero-figures]")).toBeNull();
    // the window's caption: trained on the dataset, in whole millions rounded down
    expect(hero.textContent).toContain(WORDS.hero.clone.line(Math.floor(SCALE.dataset / 1e6)));
    // what Attila is: the footer says it beside the lockup
    expect(within(screen.getByRole("contentinfo")).getByText(WORDS.brand.line)).toBeInTheDocument();
    // no rating and no proof block while proof-data.ts holds only open slots
    expect(hero.textContent).not.toMatch(/reviews|Placeholder/);
  });
```

If `short` is then unused in `landing.test.tsx`, remove it from the `../scale` import.

In `words.test.ts`, replace line 19:

```ts
    expect(text.match(/cheat code/gi)).toEqual([WORDS.hero.badge.match(/cheat code/i)![0]]);
```

with:

```ts
    // the badge that said "cheat code" gave way to the pill (owner 2026-12-07)
    expect(text).not.toMatch(/cheat code/i);
```

Then replace lines 31–41, from `// no model is trained on the library today` through `expect(WORDS.hero.clone.line).toMatch(/1,000 simulated viewers/);`, with:

```ts
    // no outcome is promised and no count is typed here (scale.ts holds them, each with where it was counted). One line
    // names a goal: the headline's grey half, as VolumeReel names its own ("to scale your app to $10K a month+"), owner
    // 2026-12-07. It is a goal ("to get…"), never a promise ("you will get…").
    const { titleEnd, ...hero } = WORDS.hero;
    expect(titleEnd).toBe("to get your next post to 1 million views.");
    expect(JSON.stringify({ ...WORDS, hero })).not.toMatch(/trained on|guarantee|go viral|\bmillion\b|\bbillion\b|you will get/i);
    // the one "trained on": the owner's model, trained on the owner's dataset (verified outside this repository,
    // owner 2026-12-07), in the window's caption, its count from scale.ts
    expect(WORDS.hero.clone.line(10)).toBe("By a model trained on 10 million viral videos.");
```

- [ ] **Step 2: Run both tests to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/landing.test.tsx src/components/marketing/attila/__tests__/words.test.ts`
Expected: FAIL. `WORDS.hero.pill` and `WORDS.hero.covers` are undefined, and there is no `#clone`.

- [ ] **Step 3: Rewrite the words**

In `words.ts`, replace the whole `hero: { … },` block (from the comment above `hero:` at line 21 through
`example: "Example account",\n  },`) with:

```ts
  /**
   * The hero (owner 2026-12-07, v2): the announcement pill, the dataset's live count and the word "steal" in the full
   * tone, the goal in the quiet grey, then a real post opened by TikTok's icon (VolumeReel's "Pingo AI" line) and the
   * product in three verbs, the covers row, the action. Every figure comes from scale.ts, ledger-data.ts or
   * cover-row-data.ts; these are the words around them.
   */
  hero: {
    // the pill over the headline: the twist nobody else has, one tap from the window that shows it
    pill: { tag: "New", text: "Clone your audience" },
    // the headline: the dataset's live count (count-up.tsx), then these words; `titleEnd` in the quiet grey.
    title: "viral videos you can steal",
    // the goal, as VolumeReel names its own ("to scale your app to $10K a month+"): a goal, not a promise
    titleEnd: "to get your next post to 1 million views.", // "1 million" never breaks across lines
    // the line under the headline, opened by the platform's icon: a real post from the ledger (its first row), then
    // the product in three verbs: steal, make it yours, test
    sub: (followers: string, views: string) =>
      `A ${followers}-follower account hit ${views} views with one video. Stop guessing: steal what already works, make it yours, and test it on a clone of your audience before you post.`,
    // the icon's name for a screen reader
    platform: "TikTok",
    // the second button, beside the action: the tour of the app on this page
    demo: "See how it works",
    // the covers row under the line: real posts from the library (cover-row-data.ts), VolumeReel's app icons
    covers: { line: "Creators are pulling millions of views with these formats" },
    // over the app's window: what it shows, and what the clone runs on (the owner's model, trained on the dataset)
    clone: {
      title: "Your audience, cloned.",
      line: (millions: number) => `By a model trained on ${millions} million viral videos.`,
    },
    example: "Example account",
  },
```

- [ ] **Step 4: Rewrite the hero's markup**

In `hero.tsx`, change the imports:
- `import { CountUp } from "./count-up";` becomes `import { DatasetCount } from "./count-up";`
- Add `import { COVERS } from "./cover-row-data";` after it.
- Remove `import { priceWords } from "./price-words";`.
- `import { count, SCALE, short, spoken } from "./scale";` becomes `import { count, SCALE, spoken } from "./scale";`

Delete the `POSTS` constant and its comment ("The proof row: the ledger's four posts…"), and the whole `Eye()` function
with its comment.

Add this component directly before the `Hero()` doc comment:

```tsx
/**
 * TikTok's app icon, opening the line under the headline as VolumeReel's opens with Pingo AI's: the black square, the
 * note in white over its cyan and red offsets (the app's own TikTok glyph, FILLED.tiktok).
 */
function TikTokIcon() {
  const d = FILLED.tiktok[1];
  return (
    <span className={h.app} role="img" aria-label={WORDS.hero.platform}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={d} fill="#25F4EE" transform="translate(-0.7 -0.7)" />
        <path d={d} fill="#FE2C55" transform="translate(0.7 0.7)" />
        <path d={d} fill="#ffffff" />
      </svg>
    </span>
  );
}
```

In the `Hero()` doc comment, replace its first paragraph with:

```tsx
 * The hero, v2 (owner 2026-12-07; phone first, the traffic is TikTok's and Instagram's in-app browsers): the pill (the
 * twist, one tap from the window), the headline (the dataset's live count and "you can steal"; the goal in the quiet
 * grey), the line opened by TikTok's icon (a real post, then the product in three verbs), the covers row (real viral
 * posts, VolumeReel's app icons), the action with the tour beside it from 960 px, then the app's window under its
 * caption (#clone). The floating action (float-start.tsx) stands in for the button on a phone, as VolumeReel's bar does.
```

Replace the JSX from `<p className={h.badge}>{w.badge}</p>` down to the closing `</p>` of `<p className={h.clone}>`
(everything between `<HeroFilm />` and `<div className={h.hs} data-ink-half="">`) with:

```tsx
      <a href="#clone" className={h.pill}>
        <span className={h.tag}>{w.pill.tag}</span> {w.pill.text}
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </a>
      <h1 id="attila-hero" className={h.h1}>
        <DatasetCount /> {w.title} <span>{w.titleEnd}</span>
      </h1>
      <p className={h.sub}>
        <TikTokIcon />
        {w.sub(count(STORY.followers), spoken(STORY.views))}
      </p>
      <div className={h.covers} data-covers="">
        <span aria-hidden="true">
          {COVERS.map((c) => (
            // eslint-disable-next-line @next/next/no-img-element -- 3 KB squares, served as they are
            <img key={c.url} src={c.img} alt="" width={36} height={36} decoding="async" />
          ))}
        </span>
        <p>{w.covers.line}</p>
      </div>
      <div className={h.go}>
        <StartLink variant="ink" />
        <a href="#platform" className={cn(styles.btn, styles.lineBtn, h.demo)}>
          {w.demo}
        </a>
        <Rating />
      </div>
      <p id="clone" className={h.clone}>
        <b>{w.clone.title}</b> {w.clone.line(Math.floor(SCALE.dataset / 1e6))}
      </p>
```

The pill's accessible name is "New Clone your audience": the literal space after the tag's `</span>` gives it.

`styles` is still used by the demo button. If `tsc` reports `count`, `spoken` or `cn` as unused, something above was
missed. They are all still used.

- [ ] **Step 5: Rewrite the hero's styles**

In `hero/hero.module.css`:

(a) Replace the badge rule (the comment `/* the badge over the headline, where Sandcastles puts its trust line */` and
the whole `.badge { … }` block) with:

```css
/* the pill over the headline: the twist, announced, one tap from the window that shows it (owner 2026-12-07) */
.pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  margin: 0 auto 16px;
  padding: 0 10px 0 4px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
  font-size: 13px;
  line-height: 18px;
  font-weight: 500;
  letter-spacing: -0.005em;
  color: var(--text);
  text-decoration: none;
  transition: box-shadow 0.16s;
}
.pill svg { width: 14px; height: 14px; color: var(--mute); }
.tag {
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--action);
  color: var(--on-action);
  font-size: 11px;
  line-height: 16px;
  font-weight: 600;
}
@media (hover: hover) {
  .pill:hover { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16); }
}
```

(b) In `.h1 { … }`, change `font-size: 40px;` to `font-size: 36px;` and `font-weight: 600;` to `font-weight: 560;`.
This is the calm pass from earlier the same day.

(c) Directly after the `.sub { … }` block, add:

```css
/* TikTok's app icon, opening the line as VolumeReel's opens with Pingo AI's */
.app {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin-right: 6px;
  border-radius: 5px;
  background: #000;
  vertical-align: -4px;
}
.app svg { width: 13px; height: 13px; overflow: visible; }
```

(d) Replace every `.posts` rule: the comment `/* the proof row: … */`, `.posts { … }`, `.posts ul { … }`,
`.posts li { … }`, `.posts li svg { … }` and `.posts p { … }`. In their place put:

```css
/* the covers row: real viral posts as overlapping squares (squares read as videos, circles as users), its words beside */
.covers {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  max-width: 360px;
  margin: 18px auto 0;
  text-align: left;
}
.covers > span { display: flex; flex: none; }
.covers img { width: 36px; height: 36px; border-radius: 8px; object-fit: cover; box-shadow: 0 0 0 2px var(--paper); }
.covers img + img { margin-left: -8px; }
.covers p { font-size: 14px; line-height: 19px; color: var(--mute); text-wrap: balance; }
```

(e) Delete the `.terms` rule with its comment `/* under the action: no card, … */`, and every `.stats` rule with its
comment `/* MinoAI's numbers strip: … */` (`.stats`, `.stats li`, `.stats b`, `.stats span`).

(f) In `.clone { … }`, add `scroll-margin-top: 88px;`, so the pill's jump clears the header.

(g) In the `@media (min-width: 960px)` block:
- Replace `.badge { margin-bottom: 22px; padding: 6px 14px; font-size: 14px; line-height: 20px; }` with
  `.pill { margin-bottom: 22px; height: 30px; font-size: 14px; line-height: 20px; }`
- Replace `.h1 { max-width: 15em; font-size: 72px; line-height: 0.98; letter-spacing: -0.046em; }` with
  `.h1 { max-width: 15em; font-size: 60px; line-height: 1; letter-spacing: -0.044em; }`
- Replace `.posts { margin-top: 20px; }` and `.posts ul { gap: 8px; }` with
  `.covers { max-width: none; margin-top: 22px; }`, `.covers img { width: 32px; height: 32px; }` and
  `.app { width: 22px; height: 22px; } .app svg { width: 14px; height: 14px; }`
- Delete `.terms { margin-top: 4px; font-size: 14px; }` and the three `.stats …` lines.

(h) The comment above `.hero > :not(.hs)`, starting `/* Phone first (the traffic is …`, says "the headline, the proof
story and the proof row fill the first screen". Make it say "the pill, the headline, the line, the covers row and the
button fill the first screen".

- [ ] **Step 6: Run the two tests, then the whole landing folder**

Run the Step 2 command. Expected: PASS.

Then run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila`
Expected: all pass. A test outside these two that names `WORDS.hero.badge`, `.posts`, `.stats`, `.minutes` or
`heroTerms` in the hero is updated to the new hero in the same spirit, never deleted. `price.test.tsx:186`'s comment
("the trial's length is the hero's and the questions'") becomes "the questions'". Its assertion stays.

- [ ] **Step 7: Type check**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exit 0.

- [ ] **Step 8: Stage**

```bash
git add src/components/marketing/attila/words.ts src/components/marketing/attila/hero.tsx src/components/marketing/attila/hero/hero.module.css src/components/marketing/attila/__tests__/landing.test.tsx src/components/marketing/attila/__tests__/words.test.ts src/components/marketing/attila/__tests__/price.test.tsx
```

Commit message: `feat(landing): hero v2: pill, TikTok-icon line, covers row; no chips, terms or figures`

---

### Task 5: The button (every action on the page)

**Files:**
- Modify: `src/components/marketing/attila/start-link.tsx` (imports, a new `ActionWords`, the returned `<a>`)
- Modify: `src/components/marketing/attila/handle-start.tsx:64-66` (the submit button's children)
- Modify: `src/components/marketing/attila/landing.module.css:158-192` (`.btn`, `.headerBtn`)
- Modify: `src/components/marketing/attila/__tests__/start-link.test.tsx` (add two tests, extend one)

**Interfaces:**
- Produces: `ActionWords({ words: string; arrow?: boolean })`, exported from `start-link.tsx`. It renders
  `<span>words with <b class=price>$1</b></span>`, plus `<svg class=arrow aria-hidden>` when `arrow` (default true).
  The accessible name is unchanged: "Try Attila for $1".

- [ ] **Step 1: Write the failing tests**

In `start-link.test.tsx`, add `import { TRIAL } from "@/lib/pricing";` if it isn't already imported (it is, line 5).
Inside `describe("StartLink", …)`, add:

```tsx
  it("sets the price apart in its words and ends on an arrow; the header's has no arrow", () => {
    render(<StartLink variant="ink" />);
    const main = screen.getByRole("link", { name: START });
    expect(main.querySelector("b")).toHaveTextContent(TRIAL.price);
    expect(main.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    cleanup();
    render(<StartLink variant="header" />);
    const head = screen.getByRole("link", { name: START });
    expect(head.querySelector("b")).toHaveTextContent(TRIAL.price);
    expect(head.querySelector("svg")).toBeNull();
  });

  it("says a label without the price as it is", () => {
    render(<StartLink variant="line" plan="starter" annual label="Get the year" />);
    expect(screen.getByRole("link", { name: "Get the year" }).querySelector("b")).toBeNull();
  });
```

In the existing signed-in test that ends `expect(screen.getByRole("link", { name: WORDS.action.open })).toHaveAttribute("href", "/home");`
(line 38), add after it:

```tsx
    expect(screen.getByRole("link", { name: WORDS.action.open }).querySelector("b")).toBeNull();
```

- [ ] **Step 2: Run to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/start-link.test.tsx`
Expected: FAIL. No `<b>` and no `<svg>` in the link.

- [ ] **Step 3: Implement `ActionWords` and use it**

In `start-link.tsx`, add `import { TRIAL } from "@/lib/pricing";` under the `@/lib/analytics/funnel-events` import.
Above `export function StartLink`, add:

```tsx
/**
 * An action's words with the price set apart (VolumeReel's "for **$99**") and the arrow after them. The words stay one
 * string (price-words.ts); the price is found in them, so a label without it ("Get the year", "Open Attila") is said as
 * it is. The arrow is drawn, never said: the button's name is its words.
 */
export function ActionWords({ words, arrow = true }: { words: string; arrow?: boolean }) {
  const at = words.lastIndexOf(TRIAL.price);
  return (
    <>
      <span>
        {at < 0 ? (
          words
        ) : (
          <>
            {words.slice(0, at)}
            <b className={styles.price}>{TRIAL.price}</b>
            {words.slice(at + TRIAL.price.length)}
          </>
        )}
      </span>
      {arrow ? (
        <svg className={styles.arrow} viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 8h9.5M8.5 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </>
  );
}
```

In `StartLink`'s returned `<a>`, replace `{words}` with:

```tsx
      <ActionWords words={words} arrow={variant !== "header"} />
```

In `handle-start.tsx`, add `ActionWords` to an import from `./start-link` (there is none yet, so add
`import { ActionWords } from "./start-link";`), and replace the button's children `{priceWords().headerAction}` with:

```tsx
        <ActionWords words={priceWords().headerAction} />
```

- [ ] **Step 4: The button's form**

In `landing.module.css`, replace the `.btn { … }` block (from `.btn {` through its closing `}`) with:

```css
.btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 52px;
  padding: 0 26px;
  border-radius: 999px;
  font-size: 17px;
  line-height: 24px;
  font-weight: 560;
  letter-spacing: -0.012em;
  white-space: nowrap;
  text-decoration: none;
  transition: background-color 0.16s, transform 0.16s;
}
```

Directly after the existing `.btn:focus-visible { … }` line, add the lines below. They must come before `.headerBtn`,
so the header's own height wins on desktop:

```css
@media (min-width: 960px) {
  .btn { height: 48px; }
}
/* the price, set apart in the words, and the arrow after them (start-link.tsx ActionWords) */
.price { font-weight: 650; }
.arrow { flex: none; width: 16px; height: 16px; margin-right: -4px; transition: transform 0.16s; }
.btn:active .arrow { transform: translateX(2px); }
@media (hover: hover) {
  .btn:hover .arrow { transform: translateX(2px); }
}
```

In `.headerBtn { … }`, change `padding: 0 14px;` to `padding: 0 16px;` and `border-radius: 10px;` to
`border-radius: 999px;`.

- [ ] **Step 5: Run the tests**

Run the Step 2 command. Expected: PASS.

Then run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila`
Expected: all pass. `price.test.tsx`, `handle-start.test.tsx` and `float-start.test.tsx` find buttons by name or
`textContent`, and both are unchanged.

- [ ] **Step 6: Type check**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: exit 0.

- [ ] **Step 7: Stage**

```bash
git add src/components/marketing/attila/start-link.tsx src/components/marketing/attila/handle-start.tsx src/components/marketing/attila/landing.module.css src/components/marketing/attila/__tests__/start-link.test.tsx
```

Commit message: `feat(landing): round action buttons, the price set apart, an arrow that nudges`

---

### Task 6: e2e, the look on a phone, and the full gate

**Files:**
- Modify: `e2e/landing-attila.spec.ts:7`, `:447-451`, `:490`, `:498-499`, `:1549-1570`, plus a new test
- Modify: `/Users/davideloreti/virtuna-v1.1/.claude/launch.json` (gitignored; add one configuration)

**Interfaces:**
- Consumes: `datasetAt`, `DATASET_TICK_MS` (Task 1); `WORDS.hero.pill` (Task 4); `[data-covers]` (Task 4)

- [ ] **Step 1: Update the e2e spec**

Line 7 becomes:
`import { count, DATASET_TICK_MS, datasetAt, SCALE, spoken } from "../src/components/marketing/attila/scale";`

Lines 447–451 (the desktop figures check) become:

```ts
        /* desktop: the first screen is the hero's words, its covers row and its action (VolumeReel's first screen has
           no window either); the window starts just under it, within a quarter screen (owner 2026-12-07) */
        if (s.name === "desktop") {
          await expect(page.locator("[data-covers]")).toBeInViewport();
```

Line 490 (`WORDS.hero.badge`) becomes:

```ts
        await expect(page.getByRole("link", { name: `${WORDS.hero.pill.tag} ${WORDS.hero.pill.text}` })).toHaveAttribute("href", "#clone");
```

Lines 498–499 (the short terms) become:

```ts
        /* no terms line under it (owner 2026-12-07): the checkout states the price before anyone pays */
        await expect(heroSection.getByText(priceWords().heroTerms, { exact: true })).toHaveCount(0);
```

After the `test.describe("first screen", …)` block closes, add:

```ts
/* ══ the headline's live figure ══ */

test.describe("headline figure", () => {
  atSize(SIZES[0]);
  test("counts up to the dataset now, grows one video at a time, in the headline's own type", async ({ page }) => {
    await open(page);
    const fig = page.locator("#attila-hero b > span[aria-hidden]");
    const read = async () => Number((await fig.textContent())!.replace(/,/g, ""));
    await page.waitForTimeout(3000);
    const a = await read();
    expect(Math.abs(a - datasetAt(Date.now()))).toBeLessThanOrEqual(1);
    await page.waitForTimeout(DATASET_TICK_MS + 1500);
    expect(await read()).toBeGreaterThan(a);
    const type = await page.evaluate(() => {
      const h = document.querySelector("#attila-hero")!;
      const b = h.querySelector("b")!;
      return [getComputedStyle(h).fontWeight, getComputedStyle(b).fontWeight, getComputedStyle(h).letterSpacing, getComputedStyle(b).letterSpacing];
    });
    expect(type[1]).toBe(type[0]);
    expect(type[3]).toBe(type[2]);
  });
});
```

- [ ] **Step 2: A dev server for this worktree**

Check the port is free: `lsof -nP -iTCP:3012 -sTCP:LISTEN` should print nothing. Never `kill` by `lsof -ti`: it
matches clients too.

Add this configuration to the `configurations` array in `/Users/davideloreti/virtuna-v1.1/.claude/launch.json`. It
is gitignored, and the same shape as the existing `hero-steal` entry:

```json
{
  "name": "hero-v2",
  "runtimeExecutable": "bash",
  "runtimeArgs": ["-c", "cd /Users/davideloreti/virtuna-v1.1/.claude/worktrees/landing-page-hero-brainstorm-b6e826 && exec env NODE_OPTIONS=--max-old-space-size=1024 NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder node node_modules/next/dist/bin/next dev --turbopack --port 3012"],
  "port": 3012
}
```

Start it with `preview_start` using the name `hero-v2`.

- [ ] **Step 3: Run the landing e2e project (about 7 min, in the background)**

Run: `E2E_BASE_URL=http://localhost:3012 node node_modules/@playwright/test/cli.js test -c e2e/playwright.config.ts --project=landing --reporter=line`
Expected: all pass.

The page-length test (`the whole page stays within 7,250 px at 393`) prints the measured height. If it passes with
more than 150 px to spare, lower the budget to the measured height plus 100, rounded up to 50. Extend the comment at
line 1549: `; N since the hero v2 dropped its chips, terms and figures (2026-12-07)`. If it fails, report the measured
height. Do not raise the budget without the owner.

- [ ] **Step 4: Look at it on a phone and a desktop**

Write the capture script to the scratchpad, `/private/tmp/claude-501/s/896313437938/scratchpad/capture.mjs`. It makes
one browser context per viewport, created at that size and never resized:

```js
import { createRequire } from "node:module";
const req = createRequire("/Users/davideloreti/virtuna-v1.1/.claude/worktrees/landing-page-hero-brainstorm-b6e826/package.json");
const { chromium, devices } = req("@playwright/test");
const [out, tag] = process.argv.slice(2);
const browser = await chromium.launch();
for (const [name, opts] of [
  ["phone664", { ...devices["iPhone 13"], viewport: { width: 390, height: 664 } }],
  ["phone844", { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } }],
  ["desk", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }],
]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  await page.goto("http://localhost:3012/", { waitUntil: "networkidle", timeout: 120000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${out}/${tag}-${name}-1.jpg`, type: "jpeg", quality: 70, animations: "disabled", caret: "hide" });
  await page.evaluate(() => scrollTo(0, innerHeight - 40));
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${tag}-${name}-2.jpg`, type: "jpeg", quality: 70, animations: "disabled", caret: "hide" });
  await ctx.close();
}
await browser.close();
```

Run: `node /private/tmp/claude-501/s/896313437938/scratchpad/capture.mjs /private/tmp/claude-501/s/896313437938/scratchpad v2`

Read each JPEG and check:
- On a 390 × 664 first screen: pill, headline in 4 lines, the line with TikTok's icon on its baseline, the covers row,
  and the button, with no terms line under it.
- On desktop: the headline in 2 lines and the covers row in view.
- The number is the same weight as "viral videos". If it still reads as a different face, remove
  `font-variant-numeric: tabular-nums` from `.figure` and look again.
- The button is fully round, with "$1" bolder and the arrow after it. The header button is round with no arrow.
- The phone bar matches the main button.

- [ ] **Step 5: Stop the dev server**

`preview_stop` with the server id from Step 2, right after the look.

- [ ] **Step 6: The full gate**

```bash
node node_modules/typescript/bin/tsc --noEmit -p .
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila
node node_modules/next/dist/bin/next build
```

Expected: tsc exits 0, all landing unit tests pass, and the build exits 0. If the build fails with "next/font/google
queries have exactly one entry", run `rm -rf .next` and build again. That's a known cached Google answer.

- [ ] **Step 7: Tell the funnel session**

Find the funnel-redesign session with `ListAgents`. Send it, word for word:

> "Landing hero v2 (branch claude/landing-page-hero-brainstorm-b6e826, uncommitted until the owner says) no longer
> renders priceWords().heroTerms: the hero's terms line is gone (owner 2026-12-07). heroTerms itself is untouched in
> price-words.ts, so your FUNNEL_V2 rewrite of it still applies to nothing in the hero. StartLink now renders its words
> through a new ActionWords (price set apart, arrow); hasSessionCookie and the href logic are unchanged."

If no such session is listed, put the same text in the task report for the owner.

- [ ] **Step 8: Stage**

```bash
git add e2e/landing-attila.spec.ts
```

Commit message: `test(landing): e2e for hero v2 and the live headline figure`

Report: the measured page height at 393, the screenshot paths, and the gate's output (tsc, tests, build).
