# The hero's phone window: the test story (B1.2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On phones (under 960 px), replace the hero's shrunk app window with B1.2: two real app screens at 1:1 (the result page playing to 0:03, then Back to the chat where she asks why and the answer ends on the fix), with the page's $1 button under it.

**Architecture:** A pure timeline (`story-script.ts`, `storyAt(t)`) feeds an imperative DOM engine (`story-engine.ts`) that a small client player (`story-player.tsx`) runs while the window is in view. The window's markup (`story.tsx`) is server-rendered at 0:00: screen 1 is new markup in `story.module.css`; screen 2 is the tour's own chat parts (`platform/panels/chat.tsx`, styled by `platform/app.module.css`). From 960 px the film stays as it is.

**Tech Stack:** Next.js 15 (server components), React 19, CSS modules, Vitest (happy-dom), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-08-hero-test-story-design.md`.

> **Revised after the build (2026-12-08, spec §8):** the server now draws the hold (0:03, 670), not 0:00, and each play starts at 0:01.5; the desktop film lost its Brain beat. The code blocks below are the plan as first built: read the source and its tests for the current shape.

## Global Constraints

- Only screens that are really in the app (owner 2026-12-08). No subtitles, no landing-only layouts inside the window.
- Words: caption "Your audience, cloned." / "Test your video on them before you post."; ASK "Why did they scroll at 0:03?"; P1 "A third left before any food was on screen. You say hello first, and Fast scrollers don’t wait."; P2 "Open on the finished meals, and say hello after."
- Timeline (s): clip 0–3.0, holds at 0:03 (670); back pressed 3.2–3.55; slide 3.5–3.9; typing 4.1–4.6; send pressed 4.6–4.8; her bubble 4.8; P1 5.2–6.1; P2 6.2–6.7; chips 6.8; fade out 11.0–11.3; start fades in 11.3–11.6; loop 11.6.
- Window: 584 px tall, radius 20, `#191919`, hairline `rgba(255,255,255,0.1)`, max-width 430, inside the hero's gutters; `display: none` from 960 px.
- Never an empty window: the server draws screen 1 at 0:00 whole. Reduced motion: the last frame (chat with the fix), still.
- No `tan(atan2())`, no scaling inside the phone window.
- Colours: the app's dark tokens; coral (`#ff5f4c`) only on the named scene (who left). Never `#fff` on the page chrome.
- Tests on Node 25: `NODE_OPTIONS=--no-experimental-webstorage`. Never `pkill` vitest. Run binaries as `node node_modules/<bin>`.
- Commits: `type(scope): description`, never amend (the post-commit hook pushes). No merge without the owner.

## File structure

| File | Responsibility |
|---|---|
| `src/components/marketing/attila/platform/panels/strategist-words.ts` (new) | ASK, P1, P2, LABEL as plain strings (server-safe; `strategist.tsx` is `"use client"`) |
| `src/components/marketing/attila/hero/story-script.ts` (new) | `STORY` timings, `StoryFrame`, `storyAt(t)`, `STORY_END`, `typedAt` |
| `src/components/marketing/attila/hero/story.tsx` (new) | The window's server markup and its screen-reader label |
| `src/components/marketing/attila/hero/story.module.css` (new) | Screen 1, the bands, the window, the chat's container |
| `src/components/marketing/attila/hero/story-engine.ts` (new) | `createStory(win, {reduced})`: writes `storyAt(t)` to the nodes, runs the clip |
| `src/components/marketing/attila/hero/story-player.tsx` (new) | Client: in view / pause / reduced motion → the engine |
| `hero.tsx`, `hero/hero.module.css`, `band.tsx`, `landing.module.css`, `float-start.tsx`, `words.ts`, `platform/panels/strategist.tsx` | Wiring, the caption line, the button under the window, the bar's blockers, the shared answer |
| `__tests__/story-script.test.ts`, `__tests__/story.test.tsx` (new); `landing.test.tsx`, `words.test.ts`, `panels.test.tsx`, `float-start.test.tsx` | Unit tests |
| `e2e/landing-attila.spec.ts` | Film tests desktop-only; new phone story tests |

---

### Task 1: The shared answer and the caption line

**Files:**
- Create: `src/components/marketing/attila/platform/panels/strategist-words.ts`
- Modify: `src/components/marketing/attila/platform/panels/strategist.tsx:13-20` (words move out, re-exported)
- Modify: `src/components/marketing/attila/words.ts:57-60` (`clone.line` becomes a string)
- Modify: `src/components/marketing/attila/hero.tsx` (`w.clone.line(...)` → `w.clone.line`)
- Test: `__tests__/words.test.ts:50-53`, `__tests__/landing.test.tsx:79-80`, `__tests__/panels.test.tsx:31`

**Interfaces:**
- Produces: `ASK`, `P1`, `P2`, `LABEL`, `AT` (strings) from `strategist-words.ts`; `strategist.tsx` keeps exporting `ASK`, `P1`, `P2`. `WORDS.hero.clone.line: string`.

- [ ] **Step 1: Update the tests first**

`__tests__/words.test.ts`, replace the "trained on" expectation (line ~53):
```ts
    expect(WORDS.hero.clone.line).toBe("Test your video on them before you post.");
```
and in the banned-words regex check above it, the hero no longer carries "trained on": keep the regex, drop the exception comment if it only existed for `clone.line`.

`__tests__/landing.test.tsx` lines 79-80:
```ts
    // the window's caption: what the visitor does with the clone (the dataset is the headline's)
    expect(hero.textContent).toContain(WORDS.hero.clone.line);
```
`__tests__/panels.test.tsx` line 31:
```ts
    expect(p2!.textContent).toBe("Open on the finished meals, and say hello after.");
```
Add to `__tests__/strategist-engine.test.ts` inside the first describe:
```ts
  it("names who left and a fix the video can show", () => {
    expect(P1).toBe("A third left before any food was on screen. You say hello first, and Fast scrollers don’t wait.");
    expect(P2).toBe("Open on the finished meals, and say hello after.");
  });
```

- [ ] **Step 2: Run them, see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/words.test.ts src/components/marketing/attila/__tests__/landing.test.tsx src/components/marketing/attila/__tests__/panels.test.tsx src/components/marketing/attila/__tests__/strategist-engine.test.ts`
Expected: FAIL on the four new expectations.

- [ ] **Step 3: Write `strategist-words.ts`**

```ts
/**
 * Her question under her video's result, and the app's answer (the tour's "Ask why they left" and the hero's window on
 * phones say the same). Plain strings with no client code, so a server component can draw them. The answer names the
 * largest group gone by the first drop, and a fix her video can show (owner 2026-12-08: "the receipt" named nothing on
 * screen).
 */
import { BY_SHARE, FIRST_GONE, NAME, SENTENCE, tc } from "../panel-kit";

/** The groups gone by the first drop (0:03), largest first. */
export const GONE = BY_SHARE.filter((g) => g.goneBy === FIRST_GONE).map((g) => g.name);
export const AT = tc(FIRST_GONE);
export const ASK = `Why did they scroll at ${AT}?`;
export const P1 = `A third left before any food was on screen. You say hello first, and ${GONE[0]} don’t wait.`;
export const P2 = "Open on the finished meals, and say hello after.";
export const LABEL = `A chat in the app, under the result of ${NAME}’s last video (${SENTENCE}). She asks why her viewers scrolled at ${AT}. The answer: a third left before any food was on screen, while she said hello, and ${GONE[0]} did not wait. It suggests opening on the finished meals.`;
```

- [ ] **Step 4: Point `strategist.tsx` at it**

Replace its lines 13-20 (the `GONE`, `AT`, `ASK`, `P1`, `P2`, `LABEL` block) with:
```ts
import { ASK, LABEL, P1, P2 } from "./strategist-words";

export { ASK, P1, P2 };
```
(move the import up with the others; remove now-unused imports `BY_SHARE, countWord, FIRST_GONE, listOf, NAME, SENTENCE, tc` from `../panel-kit` if tsc flags them).

- [ ] **Step 5: The caption line**

`words.ts` inside `hero.clone`:
```ts
      title: "Your audience, cloned.",
      // what the visitor does with the clone, before posting (owner 2026-12-08; the dataset is the headline's)
      line: "Test your video on them before you post.",
```
`hero.tsx`: `<b>{w.clone.title}</b> {w.clone.line}`.

- [ ] **Step 6: Run the tests and tsc**

Run the vitest command from Step 2, then `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: PASS, no type errors.

- [ ] **Step 7: Commit**

```bash
git add src/components/marketing/attila
git commit -m "feat(landing): the answer names Fast scrollers and a fix her video shows; caption says test before you post"
```

---

### Task 2: The story's timeline

**Files:**
- Create: `src/components/marketing/attila/hero/story-script.ts`
- Test: `src/components/marketing/attila/__tests__/story-script.test.ts`

**Interfaces:**
- Consumes: `ASK, P1, P2` (strategist-words.ts); `at, fmt, tcode, CLIP` (film-script.ts).
- Produces:
```ts
export const STORY: { loop: 11.6; hold: 3; back: [3.2, 3.55]; slide: [3.5, 3.9]; type: [4.1, 4.6]; send: [4.6, 4.8]; ask: 4.8; p1: [5.2, 6.1]; p2: [6.2, 6.7]; chips: 6.8; fadeOut: [11.0, 11.3] };
export type StoryFrame = { vt: number; playing: boolean; count: string; readout: string; x: number; bandLit: boolean; momentLit: boolean; backPressed: boolean; slide: number; typed: string; sendPressed: boolean; asked: boolean; p1: string; p2: string; chips: boolean; fade: number };
export function storyAt(clock: number): StoryFrame;
export const STORY_END: StoryFrame;
export function typedAt(s: string, t: number, span: readonly [number, number]): string;
```

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";

import { ASK, P1, P2 } from "../platform/panels/strategist-words";
import { shareWord } from "../hero/film-script";
import { STORY, STORY_END, storyAt, typedAt } from "../hero/story-script";

describe("the hero's story on phones: the result, then the chat", () => {
  it("starts on the result page at 0:00, the whole audience watching", () => {
    const f = storyAt(0);
    expect(f).toMatchObject({ vt: 0, playing: true, count: "1,000", readout: "100% · 0:00", x: 0, slide: 0, typed: "", asked: false, p1: "", p2: "", chips: false, fade: 1 });
    expect(f.momentLit).toBe(false);
  });

  it("plays to exactly 0:03 and holds on 670: a third gone, as the sentence says", () => {
    expect(storyAt(2.9).playing).toBe(true);
    for (const t of [3, 3.3, 3.8]) expect(storyAt(t)).toMatchObject({ vt: 3, playing: false, count: "670" });
    expect(shareWord(1 - 0.67)).toBe("A third");
  });

  it("lights the named scene and the moment as the drop comes", () => {
    expect(storyAt(1.8).bandLit).toBe(false);
    expect(storyAt(1.95).bandLit).toBe(true);
    expect(storyAt(1.99).momentLit).toBe(false);
    expect(storyAt(2).momentLit).toBe(true);
  });

  it("presses Back, then slides to the chat", () => {
    expect(storyAt(3.1).backPressed).toBe(false);
    expect(storyAt(3.3).backPressed).toBe(true);
    expect(storyAt(3.6).backPressed).toBe(false);
    expect(storyAt(3.5).slide).toBe(0);
    expect(storyAt(3.7).slide).toBeGreaterThan(0);
    expect(storyAt(3.7).slide).toBeLessThan(1);
    expect(storyAt(3.9).slide).toBe(1);
  });

  it("types her question a word at a time, sends it, and it lands", () => {
    const mid = storyAt(4.35).typed;
    expect(ASK.startsWith(mid)).toBe(true);
    expect(mid.length).toBeGreaterThan(0);
    expect(mid).not.toBe(ASK);
    expect(storyAt(4.7)).toMatchObject({ typed: ASK, sendPressed: true, asked: false });
    expect(storyAt(4.85)).toMatchObject({ typed: "", sendPressed: false, asked: true });
  });

  it("writes the answer, the fix whole by 6.7 s, then the chips", () => {
    expect(storyAt(5.2).p1).toBe("");
    expect(P1.startsWith(storyAt(5.6).p1)).toBe(true);
    expect(storyAt(6.1).p1).toBe(P1);
    expect(storyAt(6.2).p2).toBe("");
    expect(storyAt(6.7)).toMatchObject({ p1: P1, p2: P2, chips: false });
    expect(storyAt(6.8).chips).toBe(true);
  });

  it("fades out, comes back at 0:00, and loops", () => {
    expect(storyAt(10.9).fade).toBe(1);
    expect(storyAt(11.15).fade).toBeGreaterThan(0);
    expect(storyAt(11.15).fade).toBeLessThan(1);
    const back = storyAt(11.45);
    expect(back).toMatchObject({ count: "1,000", slide: 0, p2: "", vt: 0 });
    expect(back.fade).toBeGreaterThan(0);
    expect(back.fade).toBeLessThan(1);
    for (const [a, b] of [[STORY.loop + 1.5, 1.5], [-0.5, STORY.loop - 0.5]] as const) {
      const [x, y] = [storyAt(a), storyAt(b)];
      expect(x.count).toBe(y.count);
      expect(x.readout).toBe(y.readout);
      expect(x.x).toBeCloseTo(y.x, 9);
      expect(x.fade).toBeCloseTo(y.fade, 9);
    }
  });

  it("ends, for reduced motion, on the chat with the fix", () => {
    expect(STORY_END).toMatchObject({ slide: 1, asked: true, p1: P1, p2: P2, chips: true, count: "670", fade: 1, playing: false });
  });

  it("never cuts a word", () => {
    for (let t = 5.2; t <= 6.1; t += 0.05) {
      const s = typedAt(P1, t, [5.2, 6.1]);
      expect(s === "" || P1.startsWith(s + " ") || s === P1).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run it, see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/story-script.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Write `story-script.ts`**

```ts
/**
 * The hero's window on phones, as data (spec 2026-12-08-hero-test-story-design.md): two real screens of the app for the
 * example account, in turn. The result page plays her video from 0:00 to 0:03 and holds there (670 of 1,000 still
 * watching: a third gone); Back takes her to the chat, where she asks why and the answer ends on the fix. No DOM here:
 * story-engine.ts writes these values to story.tsx's markup.
 */
import { ASK, P1, P2 } from "../platform/panels/strategist-words";
import { at, CLIP, fmt, tcode } from "./film-script";

/** The loop, in seconds. Spans are [from, to). */
export const STORY = {
  loop: 11.6,
  /** the clip plays from 0:00 and holds here: a third have left */
  hold: 3,
  back: [3.2, 3.55],
  slide: [3.5, 3.9],
  type: [4.1, 4.6],
  send: [4.6, 4.8],
  ask: 4.8,
  p1: [5.2, 6.1],
  p2: [6.2, 6.7],
  chips: 6.8,
  fadeOut: [11.0, 11.3],
} as const;

/** Everything the two screens show at one moment. */
export type StoryFrame = {
  /** the clip's playhead (s), and whether it runs */
  vt: number;
  playing: boolean;
  /** "N of 1,000 still watching": N, as the app writes it */
  count: string;
  /** the playhead's readout over the line, "70% · 0:03" (shown while the clip runs) */
  readout: string;
  /** the playhead across the line, 0..1 */
  x: number;
  /** the named scene (0:02–0:03) lit on the line; the moment row lit */
  bandLit: boolean;
  momentLit: boolean;
  backPressed: boolean;
  /** 0: the result page; 1: the chat */
  slide: number;
  /** her question in the field as typed so far ("": the field's placeholder) */
  typed: string;
  sendPressed: boolean;
  /** her question has landed in the thread */
  asked: boolean;
  /** the answer's two sentences as written so far */
  p1: string;
  p2: string;
  /** the next-step chips under the answer */
  chips: boolean;
  /** the whole window's opacity (the loop's fade) */
  fade: number;
};

const ramp = (t: number, [a, b]: readonly [number, number]) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const inOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

/** A sentence written a word at a time between two moments: never half a word. */
export function typedAt(s: string, t: number, [a, b]: readonly [number, number]): string {
  if (t <= a) return "";
  if (t >= b) return s;
  const cut = s.slice(0, Math.round((s.length * (t - a)) / (b - a)));
  const sp = cut.lastIndexOf(" ");
  return sp > 0 ? cut.slice(0, sp) : "";
}

/** The story at `clock` seconds (any number: the loop comes round). Its last 0.3 s draw the start fading back in. */
export function storyAt(clock: number): StoryFrame {
  const L = STORY.loop;
  const c = ((clock % L) + L) % L;
  const back = c >= STORY.fadeOut[1];
  const t = back ? 0 : c;
  const vt = Math.min(STORY.hold, t);
  const share = at(vt);
  const typing = t >= STORY.type[0] && t < STORY.send[1];
  return {
    vt,
    playing: t < STORY.hold,
    count: fmt(share * 1000),
    readout: `${Math.round(share * 100)}% · ${tcode(vt)}`,
    x: vt / CLIP,
    bandLit: vt >= 1.9,
    momentLit: vt >= 2,
    backPressed: t >= STORY.back[0] && t < STORY.back[1],
    slide: inOut(ramp(t, STORY.slide)),
    typed: typing ? typedAt(ASK, t, STORY.type) : "",
    sendPressed: t >= STORY.send[0] && t < STORY.send[1],
    asked: t >= STORY.ask,
    p1: typedAt(P1, t, STORY.p1),
    p2: typedAt(P2, t, STORY.p2),
    chips: t >= STORY.chips,
    fade: back ? ramp(c, [STORY.fadeOut[1], L]) : 1 - ramp(c, STORY.fadeOut),
  };
}

/** The last frame, held for reduced motion: the chat, the fix written, the chips under it. */
export const STORY_END = storyAt(STORY.chips + 1);
```

- [ ] **Step 4: Run the test**

Run the Step 2 command. Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/components/marketing/attila/hero/story-script.ts src/components/marketing/attila/__tests__/story-script.test.ts
git commit -m "feat(landing): the phone window's story as a timeline: plays to 0:03, Back, the question, the fix"
```

---

### Task 3: The window's markup and styles

**Files:**
- Create: `src/components/marketing/attila/hero/story.tsx`
- Create: `src/components/marketing/attila/hero/story.module.css`
- Test: `src/components/marketing/attila/__tests__/story.test.tsx`

**Interfaces:**
- Consumes: `STORY_END` is not used here (the server draws 0:00). `SaidVideo, VideoCard, Said, Part, Tail, Field, CHIPS` from `../platform/panels/chat`; `app` from `../platform/app.module.css`; `ASK, P1, P2, GONE` from strategist-words; `TITLE, SENTENCE, SCENE_LINE, lineY` from `./film-data`; `SCENES, CURVE, CLIP` from `./film-script`; `PICS` from `./film-markup`; `SAMPLE` from `../sample`; `BackIcon`, `MenuIcon`, `ComposeIcon` from `@/components/shell/icons` (plain SVG, server-safe).
- Produces: `export function Story(): JSX.Element` and `export function storyLabel(): string`. Data attributes the engine reads: `[data-story-window]`, `[data-story-fade]`, `[data-story-s1]`, `[data-story-s2]`, `[data-story-tile]`, `[data-story-clip]` (video), `[data-story-count]`, `[data-story-plot]`, `[data-story-readout]`, `[data-story-moment]`, `[data-story-back]`, `.ax-part[data-k="ask"]`, `.ax-part[data-k="answer"]`, `[data-story-p1]`, `[data-story-p2]`, `.ax-tail`, `.ax-field > p`, `.ax-send`.

- [ ] **Step 1: Write the failing test**

```tsx
/** @vitest-environment happy-dom */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Story, storyLabel } from "../hero/story";
import { ASK, P1, P2 } from "../platform/panels/strategist-words";
import { SENTENCE } from "../hero/film-data";

describe("the hero's window on phones", () => {
  it("is drawn whole by the server at 0:00: the result page, her video, the count, the line, the moment", () => {
    const { container } = render(<Story />);
    const win = container.querySelector<HTMLElement>("[data-story-window]")!;
    expect(win.getAttribute("role")).toBe("img");
    expect(win.getAttribute("aria-label")).toBe(storyLabel());
    const s1 = win.querySelector("[data-story-s1]")!;
    expect(s1.textContent).toContain("Video · 0:29");
    expect(win.querySelector("[data-story-count]")!.textContent).toBe("1,000");
    expect(s1.textContent).toContain("of 1,000 still watching");
    expect(s1.textContent).toContain(SENTENCE);
    expect(s1.querySelectorAll("img").length).toBeGreaterThanOrEqual(2);
    expect(win.querySelector("[data-story-clip]")!.tagName).toBe("VIDEO");
    expect(win.querySelector("[data-story-clip]")!.getAttribute("src")).toBeNull();
  });

  it("holds the chat with the app's own parts: her tile, the video card, her question, the answer, the field", () => {
    const { container } = render(<Story />);
    const s2 = container.querySelector("[data-story-s2]")!;
    expect(s2.textContent).toContain("My last video");
    expect(s2.textContent).toContain("For @nia-preps-daily");
    expect(s2.querySelector(".ax-tile")).not.toBeNull();
    expect(s2.querySelector(".ax-card .ax-say")!.textContent).toBe("A third leave by 0:03.");
    expect(s2.querySelector('.ax-part[data-k="ask"]')!.textContent).toBe(ASK);
    expect(s2.querySelector("[data-story-p1]")!.textContent).toBe(P1);
    expect(s2.querySelector("[data-story-p2]")!.textContent).toBe(P2);
    expect([...s2.querySelectorAll(".ax-chips span")].map((c) => c.textContent)).toEqual(["Give me ideas", "Write hooks", "Draft a script"]);
    expect(s2.querySelector(".ax-field > p")!.textContent).toBe("Reply…");
  });

  it("tells the whole story to a screen reader, and hides the moving parts", () => {
    expect(storyLabel()).toContain("670");
    expect(storyLabel()).toContain(P2);
    const { container } = render(<Story />);
    expect(container.querySelector("[data-story-fade]")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("has no link, no button and no field a visitor could reach inside the picture", () => {
    const { container } = render(<Story />);
    const win = container.querySelector("[data-story-window]")!;
    expect(win.querySelectorAll("a, button, input, textarea, [tabindex]")).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run it, see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/story.test.tsx`
Expected: FAIL (module not found).

- [ ] **Step 3: Write `story.tsx`**

```tsx
/**
 * The hero's window on phones (under 960 px; spec 2026-12-08-hero-test-story-design.md): two of the app's own screens
 * for the example account, at 1:1. Screen 1 is the result page (/simulation/[id]) as a phone draws it: the band, her
 * video, the count, the line, the moment. Screen 2 is her chat: her video's tile, the video card, her question, the
 * answer and the field: the tour's own parts (platform/panels/chat.tsx), so they stay the app's.
 *
 * The server draws screen 1 at 0:00, whole: never an empty window, with or without scripts. story-engine.ts moves it
 * (story-player.tsx runs it while it is on screen). Nothing inside is a link or a control: it is a picture.
 */
import { BackIcon, ComposeIcon, MenuIcon } from "@/components/shell/icons";
import { cn } from "@/lib/utils";

import app from "../platform/app.module.css";
import { CHIPS, Field, Part, Said, SaidVideo, Tail, VideoCard } from "../platform/panels/chat";
import { ASK, GONE, P1, P2 } from "../platform/panels/strategist-words";
import { SAMPLE } from "../sample";
import { lineY, SCENE_LINE, SENTENCE, TITLE } from "./film-data";
import { PICS } from "./film-markup";
import { CLIP, CURVE, SCENES } from "./film-script";
import s from "./story.module.css";

/** The chat's title, as her thread is named in the app's recents. */
const THREAD = "My last video";

/* the line (result/curve.tsx), drawn to stretch to its box: x in thousandths of the clip, y in the box's 70 px */
const W = 1000;
const H = 70;
const BASE = H - 4;
const xAt = (t: number) => (t / CLIP) * W;
const LINE = CURVE.map((v, t) => `${t ? "L" : "M"}${xAt(t).toFixed(1)} ${lineY(v * 100, H).toFixed(1)}`).join("");
const [N0, N1] = SCENES[1]!;

/** The shell's phone band (shell/pushed-header.tsx in next-shell.tsx): Back (or the chat's menu), the title, New chat. */
function Band({ title, sub, back }: { title: string; sub?: string; back?: boolean }) {
  return (
    <div className={s.band}>
      <span className={s.btn} data-story-back={back ? "" : undefined}>
        {back ? <BackIcon aria-hidden /> : <MenuIcon aria-hidden />}
      </span>
      <span className={s.title}>
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
      <span className={s.btn}>
        <ComposeIcon aria-hidden />
      </span>
    </div>
  );
}

/** The window's words for a screen reader: the whole story, from the example's numbers. */
export function storyLabel(): string {
  return (
    `Attila on a phone, with an example account’s last video. The video plays to 1,000 simulated viewers: at 0:03, ` +
    `670 are still watching. ${SENTENCE} She asks: ${ASK} The answer: ${P1} ${P2}`
  );
}

export function Story() {
  return (
    <div className={s.win} data-story-window="" role="img" aria-label={storyLabel()}>
      <div className={s.fade} data-story-fade="" aria-hidden="true">
        <div className={s.screen} data-story-s1="">
          <Band title={TITLE} back />
          <div className={s.page}>
            <div className={s.card}>
              <div className={s.tile} data-story-tile="">
                {/* eslint-disable-next-line @next/next/no-img-element -- the clip's own first frame, served as it is */}
                <img src={PICS.poster} width={432} height={768} alt="" loading="lazy" decoding="async" />
                <video data-story-clip="" muted playsInline preload="none" />
              </div>
              <p className={s.count}>
                <span className={s.n} data-story-count="">
                  1,000
                </span>
                <span>of 1,000 still watching</span>
              </p>
              <div className={s.plot} data-story-plot="">
                <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                  <defs>
                    <clipPath id="attila-story-band">
                      <rect x={xAt(N0)} y={-6} width={xAt(N1) - xAt(N0)} height={H + 12} />
                    </clipPath>
                  </defs>
                  <path d={`M0 ${BASE}H${W}`} stroke="rgba(255,255,255,0.14)" />
                  <rect className={s.named} x={xAt(N0)} y={0} width={xAt(N1) - xAt(N0)} height={BASE} />
                  <path d={`${LINE}L${W} ${BASE}L0 ${BASE}Z`} fill="rgba(255,255,255,0.06)" />
                  <path d={SCENES.slice(1).map(([t0]) => `M${xAt(t0).toFixed(1)} ${BASE}v-5`).join("")} stroke="rgba(255,255,255,0.4)" />
                  <path d={LINE} fill="none" stroke="#efefef" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                  <path d={LINE} fill="none" stroke="#ff5f4c" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" clipPath="url(#attila-story-band)" />
                </svg>
                <span className={s.ph} />
                <span className={s.chip} data-story-readout="">
                  100% · 0:00
                </span>
              </div>
              <p className={s.times}>
                <span>0:00</span>
                <span>0:29</span>
              </p>
            </div>
            <div className={s.moment} data-story-moment="">
              {/* eslint-disable-next-line @next/next/no-img-element -- the named scene's frame, served as it is */}
              <img src={PICS.moment} width={360} height={640} alt="" loading="lazy" decoding="async" />
              <span>
                <b>{SENTENCE}</b>
                <span>{SCENE_LINE}</span>
              </span>
            </div>
          </div>
        </div>

        <div className={cn(s.screen, s.chat)} data-story-s2="">
          <Band title={THREAD} sub={`For ${SAMPLE.creator.handle}`} />
          <div className={cn(app.app, s.thread)}>
            <div className="ax-thread">
              <div className="ax-view">
                <div className="ax-col">
                  <SaidVideo />
                  <div className="ax-turn">
                    <VideoCard id="attila-story-line" />
                  </div>
                  <Part k="ask">
                    <Said>{ASK}</Said>
                  </Part>
                  <Part k="answer">
                    <div className="ax-turn">
                      <div className="ax-txt">
                        <p data-story-p1="">{P1}</p>
                        <p data-story-p2="">{P2}</p>
                      </div>
                      <Tail chips={CHIPS.chat} copy last />
                    </div>
                  </Part>
                </div>
              </div>
              <Field />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** For tests: who the answer names. */
export const STORY_GROUP = GONE[0];
```

- [ ] **Step 4: Write `story.module.css`**

```css
/*
 * The hero's window on phones (story.tsx): two of the app's screens at 1:1, one after the other. The values are the
 * app's dark tokens and sizes (globals.css next look, dark; the shell's band; result/first-block.tsx, curve.tsx,
 * moment.tsx), restated so the page stays dark whatever look a visitor chose in the app. The chat is the tour's
 * own parts under app.module.css's .app. From 960 px the film stands here instead (hero.module.css .stage).
 */
.wrap { position: relative; z-index: 2; }
@media (min-width: 960px) { .wrap { display: none; } }

.win {
  position: relative;
  height: 584px;
  max-width: 430px;
  margin: 0 auto;
  overflow: hidden;
  isolation: isolate;
  border-radius: 20px;
  background: #191919;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1), 0 40px 70px -36px rgba(0, 0, 0, 0.6);
  color: #efefef;
  text-align: left;
  -webkit-user-select: none;
  user-select: none;
}
.fade { position: absolute; inset: 0; }
.screen { position: absolute; inset: 0; display: flex; flex-direction: column; background: #191919; will-change: transform; }
.chat { transform: translateX(-100%); }

/* the shell's phone band: the 40 px pushed header (38 px buttons, 16 px title at the dark 560) in a 52 px band */
.band { flex: none; height: 52px; display: grid; grid-template-columns: 38px minmax(0, 1fr) 38px; column-gap: 8px; align-items: center; padding: 0 10px; }
.btn { width: 38px; height: 38px; display: grid; place-items: center; border-radius: 8px; background: #1f1f1f; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1); color: #efefef; transition: background-color 0.12s ease; }
.btn svg { width: 18px; height: 18px; }
.btn[data-press] { background: #303030; }
.title { min-width: 0; text-align: center; }
.title b { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 16px; line-height: 20px; font-weight: 560; letter-spacing: -0.014em; }
.title small { display: block; margin-top: 2px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 12px; line-height: 14px; font-weight: 500; color: rgba(255, 255, 255, 0.57); }

/* the result page's first card (result/first-block.tsx), compact: her video, the count, the line */
.page { padding: 0 12px; }
.card { padding: 14px 14px 12px; border-radius: 16px; background: #1f1f1f; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1); }
.tile { position: relative; width: 120px; height: 213px; margin: 0 auto; overflow: hidden; border-radius: 12px; background: #000; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1); }
.tile img, .tile video { position: absolute; inset: 0; width: 100%; height: 100%; max-width: none; object-fit: cover; }
.tile video { opacity: 0; }
.tile[data-play] video { opacity: 1; }
.count { margin: 12px 0 0; display: flex; align-items: baseline; justify-content: center; column-gap: 8px; white-space: nowrap; font-size: 15px; line-height: 22px; color: rgba(255, 255, 255, 0.57); }
.n { font-size: 30px; line-height: 34px; font-weight: 620; letter-spacing: -0.04em; color: #efefef; font-variant-numeric: tabular-nums; }
.plot { --x: 0; position: relative; height: 70px; margin-top: 30px; }
.plot svg { display: block; width: 100%; height: 100%; overflow: visible; }
.plot path { vector-effect: non-scaling-stroke; }
.named { fill: #ff5f4c; opacity: 0.16; transition: opacity 0.2s ease; }
.plot[data-lit] .named { opacity: 0.42; }
.ph { position: absolute; top: 0; bottom: 4px; left: calc(var(--x) * 100%); width: 1.5px; margin-left: -0.75px; background: #efefef; visibility: hidden; }
.chip { position: absolute; top: -25px; left: clamp(46px, calc(var(--x) * 100%), calc(100% - 46px)); transform: translateX(-50%); padding: 2px 7px; border-radius: 6px; background: #efefef; color: #191919; font-size: 12px; line-height: 18px; font-weight: 500; white-space: nowrap; font-variant-numeric: tabular-nums; visibility: hidden; }
.plot[data-play] .ph, .plot[data-play] .chip { visibility: visible; }
.times { display: flex; justify-content: space-between; margin: 6px 0 0; font-size: 12px; line-height: 16px; color: rgba(255, 255, 255, 0.4); font-variant-numeric: tabular-nums; }

/* the moment (result/moment.tsx): the named scene's frame, the sentence, what happens in the scene */
.moment { display: flex; gap: 14px; margin-top: 14px; padding: 4px 4px 2px; transition: opacity 0.35s ease; }
.moment[data-dim] { opacity: 0.35; }
.moment img { flex: none; width: 54px; height: 96px; object-fit: cover; border-radius: 8px; box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.1); }
.moment b { display: block; font-size: 19px; line-height: 25px; font-weight: 560; letter-spacing: -0.015em; }
.moment span span { display: block; margin-top: 4px; font-size: 15px; line-height: 21px; color: rgba(255, 255, 255, 0.57); }

/* the chat: the thread fills the screen under the band; what she types stands in the foreground ink */
.thread { position: relative; flex: 1; min-height: 0; overflow: hidden; background: #191919; }
.thread > :global(.ax-thread) { height: 100%; }
.thread :global(.ax-field > p[data-typed]) { color: #efefef; }
.thread :global(.ax-send) { transition: transform 0.12s ease; }
.thread :global(.ax-send[data-ready]) { background: #efefef; color: #191919; }
.thread :global(.ax-send[data-press]) { transform: scale(0.88); }
```

- [ ] **Step 5: Run the test**

Run the Step 2 command. Expected: PASS (4 tests). If `.ax-say`/`.ax-send` class names differ in `chat.tsx`, read `VideoCard` and `Field` there and correct the test's selectors to what the tour's parts really carry (never add classes to `chat.tsx` for the test).

- [ ] **Step 6: Commit**

```bash
git add src/components/marketing/attila/hero/story.tsx src/components/marketing/attila/hero/story.module.css src/components/marketing/attila/__tests__/story.test.tsx
git commit -m "feat(landing): the phone window's markup: the result page and her chat, the app's own parts at 1:1"
```

---

### Task 4: The engine and the player

**Files:**
- Create: `src/components/marketing/attila/hero/story-engine.ts`
- Create: `src/components/marketing/attila/hero/story-player.tsx`
- Test: add to `src/components/marketing/attila/__tests__/story.test.tsx`

**Interfaces:**
- Consumes: `storyAt, STORY, STORY_END, StoryFrame` (Task 2); the data attributes (Task 3); `EXAMPLE_CLIP` from `../sample`; `useInView, usePrefersReducedMotion` from `../use-in-view`; `usePaused` from `../pause`.
- Produces: `createStory(win: HTMLElement, opts: { reduced: boolean }): StoryHandle` where `type StoryHandle = { apply(f: StoryFrame): void; play(): void; pause(): void; restart(): void; preload(): void; finalFrame(): void; destroy(): void }`; `win.dataset.t` = the loop's clock (2 decimals) while it runs; `StoryPlayer` (client component, renders `<span hidden data-story-anchor />` as the window's previous sibling).

- [ ] **Step 1: Write the failing test (append to story.test.tsx)**

```tsx
import { act } from "react";
import { vi, beforeEach, afterEach } from "vitest";
import { createStory } from "../hero/story-engine";
import { STORY_END, storyAt } from "../hero/story-script";

describe("the phone window's engine", () => {
  let win: HTMLElement;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    const { container } = render(<Story />);
    win = container.querySelector<HTMLElement>("[data-story-window]")!;
  });
  afterEach(() => vi.useRealTimers());

  const read = () => ({
    count: win.querySelector("[data-story-count]")!.textContent,
    readout: win.querySelector("[data-story-readout]")!.textContent,
    s1: (win.querySelector("[data-story-s1]") as HTMLElement).style.transform,
    s2: (win.querySelector("[data-story-s2]") as HTMLElement).style.transform,
    field: win.querySelector(".ax-field > p")!.textContent,
    asked: win.querySelector('.ax-part[data-k="ask"]')!.classList.contains("in"),
    answered: win.querySelector('.ax-part[data-k="answer"]')!.classList.contains("in"),
    p2: win.querySelector("[data-story-p2]")!.textContent,
    chips: !(win.querySelector(".ax-tail") as HTMLElement).hidden,
  });

  it("writes any moment of the story to the markup", () => {
    const st = createStory(win, { reduced: false });
    st.apply(storyAt(0));
    expect(read()).toMatchObject({ count: "1,000", s1: "translateX(0%)", s2: "translateX(-100%)", field: "Reply…", asked: false, answered: false, chips: false });
    st.apply(storyAt(3.3));
    expect(read().count).toBe("670");
    expect(win.querySelector("[data-story-back]")!.hasAttribute("data-press")).toBe(true);
    st.apply(storyAt(4.7));
    expect(read()).toMatchObject({ s1: "translateX(100%)", s2: "translateX(0%)", field: "Why did they scroll at 0:03?" });
    st.apply(storyAt(6.9));
    expect(read()).toMatchObject({ asked: true, answered: true, p2: "Open on the finished meals, and say hello after.", chips: true });
    st.destroy();
  });

  it("runs its own clock while it plays, and holds it while paused", () => {
    const st = createStory(win, { reduced: false });
    st.play();
    act(() => vi.advanceTimersByTime(3500));
    expect(Number(win.dataset.t)).toBeGreaterThan(3.3);
    expect(read().count).toBe("670");
    st.pause();
    const held = win.dataset.t;
    act(() => vi.advanceTimersByTime(2000));
    expect(win.dataset.t).toBe(held);
    st.restart();
    expect(read().count).toBe("1,000");
    st.destroy();
  });

  it("holds the last frame for reduced motion: the chat with the fix", () => {
    const st = createStory(win, { reduced: true });
    st.finalFrame();
    expect(read()).toMatchObject({ s2: "translateX(0%)", asked: true, p2: STORY_END.p2, chips: true });
    st.destroy();
  });

  it("fetches the clip only when asked to get ready", () => {
    const st = createStory(win, { reduced: false });
    const clip = win.querySelector<HTMLVideoElement>("[data-story-clip]")!;
    expect(clip.getAttribute("src")).toBeNull();
    st.preload();
    expect(clip.getAttribute("src")).toBe("/landing/creator.mp4");
    st.destroy();
  });
});
```

- [ ] **Step 2: Run it, see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/story.test.tsx`
Expected: FAIL (module `../hero/story-engine` not found).

- [ ] **Step 3: Write `story-engine.ts`**

```ts
/**
 * Moves the hero's phone window (story.tsx) through its story (story-script.ts): one clock, every node written from
 * `storyAt(t)` on each frame, nothing built or rebuilt. The clip runs from 0:00 to 0:03 and holds there; it is fetched
 * only when the window is near (`preload`). If the phone will not play it (iOS Low Power Mode refuses autoplay), her
 * first frame stays and the count, the line and the chat run on. `destroy` puts the server's 0:00 back.
 */
import { EXAMPLE_CLIP } from "../sample";
import { STORY, STORY_END, storyAt, type StoryFrame } from "./story-script";

export type StoryHandle = {
  apply(f: StoryFrame): void;
  play(): void;
  pause(): void;
  restart(): void;
  preload(): void;
  finalFrame(): void;
  destroy(): void;
};

export function createStory(win: HTMLElement, { reduced }: { reduced: boolean }): StoryHandle {
  const q = <T extends Element = HTMLElement>(sel: string) => win.querySelector<T>(sel);
  const fade = q("[data-story-fade]")!;
  const s1 = q("[data-story-s1]")!;
  const s2 = q("[data-story-s2]")!;
  const tile = q("[data-story-tile]")!;
  const clip = q<HTMLVideoElement>("[data-story-clip]");
  const count = q("[data-story-count]")!;
  const plot = q("[data-story-plot]")!;
  const readout = q("[data-story-readout]")!;
  const moment = q("[data-story-moment]")!;
  const back = q("[data-story-back]")!;
  const field = q(".ax-field > p")!;
  const send = q(".ax-send");
  const ask = q('.ax-part[data-k="ask"]')!;
  const answer = q('.ax-part[data-k="answer"]')!;
  const p1 = q("[data-story-p1]")!;
  const p2 = q("[data-story-p2]")!;
  const tail = q(".ax-tail")!;
  const placeholder = field.textContent ?? "";

  let raf = 0;
  let t0 = 0;
  let elapsed = 0;
  let running = false;
  let fetched = false;
  let lastVt = -1;

  const part = (el: Element, on: boolean) => {
    el.classList.toggle("in", on);
    el.classList.toggle("on", on);
  };

  const runClip = (f: StoryFrame) => {
    if (!clip) return;
    const ready = fetched && clip.readyState >= 2;
    if (f.vt < lastVt && fetched) clip.currentTime = 0;
    lastVt = f.vt;
    if (f.playing && running && fetched) {
      if (clip.paused) {
        if (Math.abs(clip.currentTime - f.vt) > 0.25) clip.currentTime = f.vt;
        void clip.play()?.catch(() => {});
      }
    } else if (!clip.paused) {
      clip.pause();
      if (f.vt >= STORY.hold) clip.currentTime = STORY.hold;
    }
    tile.toggleAttribute("data-play", ready && f.vt > 0);
  };

  const apply = (f: StoryFrame) => {
    fade.style.opacity = String(f.fade);
    count.textContent = f.count;
    plot.style.setProperty("--x", f.x.toFixed(4));
    plot.toggleAttribute("data-play", f.playing);
    plot.toggleAttribute("data-lit", f.bandLit);
    readout.textContent = f.readout;
    moment.toggleAttribute("data-dim", !f.momentLit && f.playing);
    back.toggleAttribute("data-press", f.backPressed);
    s1.style.transform = `translateX(${Math.round(f.slide * 100)}%)`;
    s2.style.transform = `translateX(${Math.round((f.slide - 1) * 100)}%)`;
    field.textContent = f.typed || placeholder;
    field.toggleAttribute("data-typed", f.typed !== "");
    send?.toggleAttribute("data-ready", f.typed !== "");
    send?.toggleAttribute("data-press", f.sendPressed);
    part(ask, f.asked);
    part(answer, f.p1 !== "");
    p1.textContent = f.p1;
    p2.textContent = f.p2;
    tail.hidden = !f.chips;
    runClip(f);
  };

  const tick = (now: number) => {
    const t = elapsed + (now - t0) / 1000;
    win.dataset.t = (((t % STORY.loop) + STORY.loop) % STORY.loop).toFixed(2);
    apply(storyAt(t));
    raf = requestAnimationFrame(tick);
  };

  const preload = () => {
    if (fetched || !clip) return;
    fetched = true;
    clip.muted = true;
    clip.preload = "auto";
    clip.src = EXAMPLE_CLIP;
  };

  const handle: StoryHandle = {
    apply,
    preload,
    play() {
      if (running || reduced) return;
      preload();
      running = true;
      t0 = performance.now();
      raf = requestAnimationFrame(tick);
    },
    pause() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
      elapsed += (performance.now() - t0) / 1000;
      clip?.pause();
    },
    restart() {
      elapsed = 0;
      t0 = performance.now();
      win.dataset.t = "0.00";
      apply(storyAt(0));
    },
    finalFrame() {
      apply(STORY_END);
    },
    destroy() {
      cancelAnimationFrame(raf);
      running = false;
      clip?.pause();
      apply(storyAt(0));
      delete win.dataset.t;
    },
  };
  apply(storyAt(0));
  return handle;
}
```

Note: `apply(storyAt(0))` at creation clears screen 2 (the server draws it landed so a no-JS page still holds the words), then the player decides.

- [ ] **Step 4: Write `story-player.tsx`**

```tsx
"use client";

import { useCallback, useEffect, useRef } from "react";

import { usePaused } from "../pause";
import { usePrefersReducedMotion, useInView } from "../use-in-view";
import { createStory, type StoryHandle } from "./story-engine";

/**
 * Runs the hero's phone window (story.tsx) while it is on screen and the page is not paused (pause.ts). It starts from
 * 0:00 when the window comes up past 40% of the screen, and again each time it comes back after leaving, so a visitor
 * never joins halfway. The clip is fetched a screen ahead. With reduced motion it holds the last frame: the chat with
 * the fix.
 */
export function StoryPlayer() {
  const winRef = useRef<HTMLElement | null>(null);
  const attach = useCallback((a: HTMLSpanElement | null) => {
    winRef.current = a?.parentElement?.querySelector<HTMLElement>("[data-story-window]") ?? null;
  }, []);
  const reduced = usePrefersReducedMotion();
  const inView = useInView(winRef, "0px 0px -40% 0px");
  const near = useInView(winRef, "100% 0px 100% 0px");
  const paused = usePaused();
  const storyRef = useRef<StoryHandle | null>(null);
  const wasOut = useRef(true);

  useEffect(() => {
    const win = winRef.current;
    if (!win) return;
    const st = createStory(win, { reduced });
    if (reduced) st.finalFrame();
    storyRef.current = st;
    wasOut.current = true;
    return () => {
      st.destroy();
      storyRef.current = null;
    };
  }, [reduced]);

  useEffect(() => {
    if (near) storyRef.current?.preload();
  }, [near]);

  useEffect(() => {
    const st = storyRef.current;
    if (!st || reduced) return;
    if (inView && !paused) {
      if (wasOut.current) st.restart();
      wasOut.current = false;
      st.play();
    } else {
      st.pause();
      if (!inView) wasOut.current = true;
    }
  }, [inView, paused, reduced]);

  return <span ref={attach} hidden data-story-anchor="" />;
}
```

- [ ] **Step 5: Run the tests**

Run the Step 2 command. Expected: PASS (8 tests). happy-dom's `HTMLMediaElement.play` may be missing or throw: `void clip.play()?.catch(...)` must not throw; if happy-dom lacks `play`, guard with `typeof clip.play === "function"`.

- [ ] **Step 6: Commit**

```bash
git add src/components/marketing/attila/hero/story-engine.ts src/components/marketing/attila/hero/story-player.tsx src/components/marketing/attila/__tests__/story.test.tsx
git commit -m "feat(landing): the phone window's engine: one clock in view, the clip a screen ahead, the last frame for reduced motion"
```

---

### Task 5: Wire it into the hero; the button under the window; the bar's blockers

**Files:**
- Modify: `src/components/marketing/attila/hero.tsx` (render `StoryPlayer` + `Story` inside `.hs` after the stage)
- Modify: `src/components/marketing/attila/hero/hero.module.css` (the film's stage hidden under 960 px)
- Modify: `src/components/marketing/attila/band.tsx:204` (the main button after "Example account", phones only)
- Modify: `src/components/marketing/attila/landing.module.css` (`.noteGo`)
- Modify: `src/components/marketing/attila/float-start.tsx:6` (BLOCKERS)
- Test: `__tests__/landing.test.tsx`, `__tests__/float-start.test.tsx`

**Interfaces:**
- Consumes: `Story` (Task 3), `StoryPlayer` (Task 4), `StartLink` (`./start-link`), `story.module.css` `.wrap`.
- Produces: on phones the hero shows the story window; `[data-story-window]` blocks the floating bar; a second `a[data-start-main]` under the window inside `#why`.

- [ ] **Step 1: Failing tests**

`__tests__/landing.test.tsx`, in the hero describe:
```tsx
  it("holds the phone window (the story) beside the film, and the main button after the example's label", () => {
    const { container } = render(<Landing />);
    const hero = container.querySelector('section[aria-labelledby="attila-hero"]')!;
    expect(hero.querySelector("[data-story-window]")).not.toBeNull();
    expect(hero.querySelector("[data-film-window]")).not.toBeNull();
    const why = container.querySelector("#why")!;
    const note = why.querySelector("p")!;
    expect(note.textContent).toBe("Example account");
    expect(note.nextElementSibling!.matches("a[data-start-main]")).toBe(true);
  });
```
(use the file's existing render helper/import for `Landing` if it differs.)

`__tests__/float-start.test.tsx`: add a case mirroring its `[data-film-window]` one, with `[data-story-window]`: the bar hides while the story window is on screen. Copy the existing test's IntersectionObserver mock pattern and swap the selector.

- [ ] **Step 2: Run, see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/landing.test.tsx src/components/marketing/attila/__tests__/float-start.test.tsx`
Expected: FAIL on the new cases.

- [ ] **Step 3: hero.tsx**

Add imports:
```ts
import { Story } from "./hero/story";
import st from "./hero/story.module.css";
import { StoryPlayer } from "./hero/story-player";
```
Inside `<div className={h.hs} data-ink-half="">`, after the film's stage `</div>`:
```tsx
        <div className={st.wrap}>
          <StoryPlayer />
          <Story />
        </div>
```
Update the component's doc comment: on phones the window is the story (story.tsx); from 960 px the film.

- [ ] **Step 4: hero.module.css**

After the `.stage` rule block (before `@media (min-width: 960px)` that re-sizes it), add:
```css
/* under 960 px the window is the test story (story.tsx); the film is the wide window's */
@media (max-width: 959.98px) {
  .stage { display: none; }
}
```

- [ ] **Step 5: band.tsx and landing.module.css**

band.tsx (import `StartLink` from `./start-link` if not imported):
```tsx
        <p className={styles.note}>{WORDS.hero.example}</p>
        {/* phones: the action right under the window's fix (the floating bar hides while the window is on screen) */}
        <StartLink variant="ink" className={styles.noteGo} />
```
landing.module.css, after `.note`:
```css
/* the action under the hero's phone window (band.tsx): full width up to 380, gone from 960 px (the film has none) */
.noteGo { display: flex; width: 100%; max-width: 380px; margin: 14px auto 0; }
@media (min-width: 960px) { .noteGo { display: none; } }
```

- [ ] **Step 6: float-start.tsx**

```ts
/** What the floating button never sits on: a main button, the hero's window (the app; on phones the story) and the price cards (a number). */
const BLOCKERS = "[data-start-main], [data-film-window], [data-story-window], [data-price-card]";
```

- [ ] **Step 7: Run the landing suite and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila` then `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: all PASS. Any test counting `a[data-start-main]` in the page or reading the band's children may need the new button accounted for: update the count with a comment naming the button under the window.

- [ ] **Step 8: Commit**

```bash
git add src/components/marketing/attila
git commit -m "feat(landing): on phones the hero's window is the test story, with the action under it"
```

---

### Task 6: e2e on phones, the prod build, and a look

**Files:**
- Modify: `e2e/landing-attila.spec.ts`

**Interfaces:**
- Consumes: `[data-story-window]`, `win.dataset.t`, `[data-story-count]`, `[data-story-p2]`, `#why a[data-start-main]`.

- [ ] **Step 1: The film's tests become desktop-only**

In `e2e/landing-attila.spec.ts`, the "hero film" describe (and any other describe that drives `[data-film-window]`'s film on `SIZES`) iterates only the desktop size:
```ts
  for (const s of SIZES.filter((x) => x.name === "desktop")) {
```
The first-screen test that reads `[data-film-window]`'s top on phones (line ~461) reads the visible window instead:
```ts
          const top = await page.locator(s.name === "phone" ? "[data-story-window]" : "[data-film-window]").evaluate((el) => el.getBoundingClientRect().top / innerHeight);
```

- [ ] **Step 2: New describe "phone window (the test story)"**

```ts
/* ══ the hero's window on phones: the test story ══ */
test.describe("phone window (the test story)", () => {
  for (const vp of [{ width: 344, height: 780 }, { width: 360, height: 640 }, { width: 390, height: 664 }, { width: 393, height: 852 }, { width: 430, height: 932 }]) {
    test.describe(`${vp.width} × ${vp.height}`, () => {
      test.use({ viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

      test("is drawn at first paint, never empty, and nothing in it runs off the side", async ({ page }) => {
        await ready(page);
        const win = page.locator("[data-story-window]");
        await expect(win).toBeVisible();
        await expect(page.locator("[data-film-window]")).toBeHidden();
        const m = await win.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const s1 = el.querySelector("[data-story-s1]")!;
          const out = [...s1.querySelectorAll("*")].filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && (b.left < r.left - 0.5 || b.right > r.right + 0.5); }).length;
          return { h: r.height, text: s1.textContent ?? "", imgs: s1.querySelectorAll("img").length, out, scroll: document.documentElement.scrollWidth - innerWidth };
        });
        expect(m.h).toBe(584);
        expect(m.text).toContain("of 1,000 still watching");
        expect(m.imgs).toBeGreaterThanOrEqual(2);
        expect(m.out, "parts of the result page past the window's sides").toBe(0);
        expect(m.scroll, "sideways scroll").toBeLessThanOrEqual(0);
      });

      test("fits under the sticky header on a 664-tall in-app screen", async ({ page }) => {
        test.skip(vp.height > 700, "the short screens only");
        await ready(page);
        const room = await page.evaluate(() => innerHeight - document.querySelector("header")!.getBoundingClientRect().height);
        const h = await page.locator("[data-story-window]").evaluate((el) => el.getBoundingClientRect().height);
        expect(h).toBeLessThanOrEqual(room);
      });
    });
  }

  test.describe("393 × 852, its clock", () => {
    test.use({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

    test("plays when in view: 670 at the hold, then the chat ends on the fix, then the button under it", async ({ page }) => {
      await ready(page);
      const win = page.locator("[data-story-window]");
      await win.scrollIntoViewIfNeeded();
      await expect(win).toHaveAttribute("data-t", /\d/, { timeout: 4000 });
      await expect(page.locator("[data-story-count]")).toHaveText("670", { timeout: 6000 });
      await expect(page.locator("[data-story-p2]")).toHaveText("Open on the finished meals, and say hello after.", { timeout: 8000 });
      const go = page.locator("#why a[data-start-main]");
      await expect(go).toBeVisible();
      const gap = await page.evaluate(() => document.querySelector("#why a[data-start-main]")!.getBoundingClientRect().top - document.querySelector("[data-story-window]")!.getBoundingClientRect().bottom);
      expect(gap).toBeLessThan(80);
    });

    test("the floating bar stays away while the window is on screen", async ({ page }) => {
      await ready(page);
      await page.locator("[data-story-window]").scrollIntoViewIfNeeded();
      await expect(page.locator("[data-float-start]")).toHaveAttribute("inert", "");
    });
  });

  test.describe("reduced motion", () => {
    test.use({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, reducedMotion: "reduce" });

    test("holds the last frame: the chat with the fix, nothing moving", async ({ page }) => {
      await ready(page);
      await page.locator("[data-story-window]").scrollIntoViewIfNeeded();
      await expect(page.locator("[data-story-p2]")).toHaveText("Open on the finished meals, and say hello after.");
      const a = await page.locator("[data-story-window]").getAttribute("data-t");
      await page.waitForTimeout(1200);
      expect(await page.locator("[data-story-window]").getAttribute("data-t")).toBe(a);
    });
  });
});
```

- [ ] **Step 3: Run the e2e on dev**

Start the dev server with the `hero-v2` launch config (port 3012) via the Browser pane's `preview_start`, then:
`PLAYWRIGHT_BASE_URL=http://localhost:3012 node node_modules/@playwright/test/cli.js test e2e/landing-attila.spec.ts --project=chromium`
(use the project/baseURL flags the repo's playwright config expects; read `playwright.config.ts` first.)
Expected: all PASS. Fix what fails in the code, not the test's expectations, unless the expectation contradicts the spec.

- [ ] **Step 4: Prod build and the e2e on it**

```bash
rm -rf .next && NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=preview-only-not-a-key node node_modules/next/dist/bin/next build
```
Start `hero-v2-prod` (port 3013, `next start`), run the same e2e against it. Expected: PASS.

- [ ] **Step 5: WebKit (owner's OK needed for the 76 MB download)**

`node node_modules/@playwright/test/cli.js install webkit`, then run the phone describes with `--project=webkit` (add a webkit project to the run via CLI or a temporary config, not committed if the repo has none). Expected: PASS. Then a 1440 × 900 WebKit screenshot of the desktop film: if its window is empty, add Task 7 (the measured `--fx-s` scale) before any PR.

- [ ] **Step 6: Look at it**

In the Browser pane at 390 × 844 and 390 × 664: screenshot the window at 0.5 s, 2.8 s, 4.5 s, 7.5 s (record with the scratchpad's `capture.mjs` pattern, one context per viewport). At 1440 × 900 confirm the film is unchanged. Stop every server when done.

- [ ] **Step 7: Commit**

```bash
git add e2e/landing-attila.spec.ts
git commit -m "test(landing): the phone window's story end to end; the film's tests are desktop's"
```

---

## Self-review

- Spec §2 (screens, timeline) → Tasks 2-4; §3.1 button → Task 5; §3.2 caption → Task 1; §3.3 hold at 0:03 → Task 2 test; §3.4 words → Task 1; §3.5 664 fit → Task 6; §3.6 in view/restart/pause/reduced → Task 4 player + Task 6; §3.7 lazy clip/pictures → Tasks 3-4; §3.8 Low Power Mode → Task 4 engine (`play()` rejection swallowed, poster stays); §3.9 narrow phones → Task 6; §4 desktop + WebKit → Task 6 Step 5; §5 shared words → Task 1; §7 tests → Tasks 1-6.
- Not in this plan (follow-ups, said in the spec): removing the film's phone layout (dead on phones now); the tour's repeated chapters.
- Names checked across tasks: `storyAt`, `STORY`, `STORY_END`, `StoryFrame`, `typedAt`, `createStory`, `StoryHandle`, `StoryPlayer`, `Story`, `storyLabel`, data attributes as listed in Task 3.
