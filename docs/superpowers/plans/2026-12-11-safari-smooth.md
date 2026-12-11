# Safari on a phone, smooth — Implementation Plan (PR 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (inline, recommended here: every fix needs
> a proof in the one iOS Simulator) or superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** the page and the composer stop moving on their own in Safari on an iPhone: no bounce of the whole frame, no
zoom on focus, one movement per focus, the field glued to the keyboard, no thread jump on blur, no page left high.

**Architecture:** CSS and focus fixes on the existing keyboard system (`use-keyboard-viewport.ts`, the
`kb-open`/`--kb-inset` rules in `globals.css`, the composer's dock). Each fix starts from a reproduction in Safari on
the iOS 26.2 Simulator and ends with the same steps showing it gone. A suspected cause the Simulator does not show is
dropped from the PR and named in the PR body.

**Tech Stack:** Next.js 16 (Turbopack dev), React 19, Tailwind v4, vitest + jsdom, iOS 26.2 Simulator Safari driven by
`safaridriver` (WebDriver; no synthetic taps on the Mac).

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-11-current-audience-design.md` → "PR 1".
- Never undo the measured rounds in `use-keyboard-viewport.ts` (rounds 3-5) or `body:has(> [data-app-frame])
  { min-height: 0 }`; never `h-screen` on the frame.
- New-look only (`NEXT_PUBLIC_NEW_LOOK`); flag off renders as before.
- Type sizes only through role tokens (`text-lead` = 17, `text-title` = 16); the type guard bans `text-[NNpx]`.
- Run `src/components/__tests__` + `src/components/thread/__tests__/radius-scale*` with this PR (#755).
- Tests: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run <paths>`.
- Dev server: `pnpm exec next dev -H 127.0.0.1 --port 3047`; stop it when done. Open pages at `http://localhost:3047`.
- Commits only on the owner's word; the post-commit hook pushes to a PUBLIC repo.

## File map

| File | Change |
|---|---|
| `src/app/globals.css` | overscroll rules; `kb-steady` (no transition after the open); field-reserve timing hook |
| `src/components/shell/next-shell.tsx` | `<main>`: `overscroll-contain` |
| `src/components/app/home/composer.tsx` | thread scroller `overscroll-contain`; `preventScroll` on 4 focus calls; reserve waits for the keyboard |
| `src/components/thread-next/ask-panel.tsx` | `preventScroll` on `focusComposer` |
| `src/lib/shell/use-keyboard-viewport.ts` | `kb-steady` class after the open settles; a window `scroll` listener while settling |
| `src/components/thread/input-request-block.tsx` | field `max-md:text-lead` |
| `src/components/primitives/CommandPalette.tsx` | field `max-md:text-lead` |
| `src/components/editor/editor-field.tsx` | field `max-md:text-lead` |
| `src/lib/shell/__tests__/use-keyboard-viewport*.test.ts` | `kb-steady` + window-scroll cases |
| `scripts/sim/` (gitignored `.scratch/sim/` if not wanted in the repo) | the WebDriver harness |

---

### Task 0: Harness — signed-in Safari in the Simulator, driven without taps

**Files:** Create `.scratch/sim/drive.mjs` (gitignored scratch), `.scratch/sim/README.md`.

- [ ] **Step 1:** `pnpm install --frozen-lockfile` in the worktree. Owner runs
  `! cp ~/virtuna-v1.1/.env.local /Users/davideloreti/virtuna-v1.1/.claude/worktrees/safari-smooth/.env.local`
  (env reads are denied to the agent).
- [ ] **Step 2:** Boot the iPhone 17 (`8E1851C4-C3D0-45E9-99A6-F41FC6D5DDEE`), turn on Safari's Remote Automation
  (`xcrun simctl spawn booted defaults write com.apple.mobilesafari RemoteAutomationEnabled -bool YES`; if the key is
  wrong, Settings → Safari → Advanced → Remote Automation, which needs one tap: ask the owner first).
- [ ] **Step 3:** `safaridriver --port 4444` (it may ask once for `safaridriver --enable`: owner's password, ask).
  `drive.mjs`: POST `/session` with `{ capabilities: { alwaysMatch: { platformName: "iOS", browserName: "safari",
  "safari:useSimulator": true, "safari:deviceUDID": "<udid>" } } }`; helpers `go(url)`, `exec(js)`, `click(css)`,
  `shot(name)` (`xcrun simctl io booted screenshot`), `film(name, ms)` (`xcrun simctl io booted recordVideo`).
- [ ] **Step 4:** Sign in: mint the e2e session (signed-in recipe), serve a throwaway `public/zz-cookie.html` that
  sets the `sb-…-auth-token` cookie and `location.replace("/home")`. Delete the file before any commit.
- [ ] **Step 5:** Prove the harness: `click("[data-keyboard-dock] textarea")` brings the software keyboard
  (Simulator: I/O → Keyboard → Connect Hardware Keyboard OFF), `shot("kb-up")` shows it. If WebDriver's click does
  not raise the keyboard, stop and ask the owner for a window where synthetic taps are allowed.

### Task 1: Reproduce, before any change

- [ ] **Step 1:** For each symptom, the steps and a film (`film`) + the numbers (`exec` reading `scrollY`,
  `visualViewport.offsetTop/height`, `--kb-inset`, the dock's `getBoundingClientRect().top`) into
  `.scratch/sim/before/`:
  1. Bounce: on Home and at a thread's end, a WebDriver touch drag (`/actions` pointerType touch) downward past the
     end; does the band / dock move?
  2. Zoom: Search in the menu (CommandPalette), an in-thread input card, the editor field: focus, read
     `visualViewport.scale`.
  3. Double movement: Home starter fill (`composer.tsx:5925`), New chat on a blank Home (`:4840`), send from Home
     (`:4774`), `:4812`, ask-panel Skip (`ask-panel.tsx:120`): `scrollY`/`offsetTop` during the 400 ms after.
  4. Dock lag: keyboard up, then a drag on the thread that pans the visual viewport; the band's and the dock's top
     every frame (rAF log via `exec`).
  5. Thread jump: keyboard up in a thread at its end, then blur (✓ / tap outside): the last message's top before and
     600 ms after.
  6. Page high: open and close the keyboard 10× on Home and in a thread; `scrollY` 1 s after each close.
- [ ] **Step 2:** Write the table (symptom → reproduced yes/no → number) into `.scratch/sim/before/RESULTS.md`.
  Fixes below run only for the rows marked yes.

### Task 2: No bounce of the whole frame (symptom 1)

**Files:** `src/app/globals.css:1101-1104`, `src/components/shell/next-shell.tsx` (`<main>` class list),
`src/components/app/home/composer.tsx` (thread scroller near `:6010`).

- [ ] **Step 1: Failing test** — `src/components/shell/__tests__/overscroll.test.ts`:

```ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");
const shell = readFileSync("src/components/shell/next-shell.tsx", "utf8");

describe("Safari: the frame does not rubber-band", () => {
  it("html and body stop overscroll", () => {
    const base = css.slice(css.indexOf("html,\nbody {"), css.indexOf("}", css.indexOf("html,\nbody {")));
    expect(base).toMatch(/overscroll-behavior:\s*none/);
  });
  it("<main> keeps its overscroll to itself", () => {
    expect(shell).toMatch(/<main[\s\S]{0,400}overscroll-contain/);
  });
});
```

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Add `overscroll-behavior: none;` to the `html, body` block; `overscroll-contain` to `<main>`'s first
  class string in `next-shell.tsx`; `overscroll-contain` on the thread scroller's class list in `composer.tsx`.
- [ ] **Step 4:** Run → PASS. Simulator: repeat Task 1 symptom 1, film into `.scratch/sim/after/`.

### Task 3: No zoom on focus (symptom 2)

**Files:** `src/components/thread/input-request-block.tsx:63-64` (`INPUT_CLASS`),
`src/components/primitives/CommandPalette.tsx:350-353`, `src/components/editor/editor-field.tsx:107`.

- [ ] **Step 1: Census** in the Simulator (and Playwright WebKit 390×844 as a cross-check) on `/home`, a thread,
  `/discover`, `/library`, `/audience`, `/settings`, the menu's Search, the input cards (`/dev/cards`): every visible
  `input, textarea, select` with `parseFloat(getComputedStyle(el).fontSize) < 16`. Add every hit to this task's file
  list.
- [ ] **Step 2: Failing test** — `src/components/thread/__tests__/input-request-phone-size.test.tsx`: render one input
  card, assert its `<input>` class list contains `max-md:text-lead`. Same assertion for CommandPalette's input and
  `EditorField`'s textarea.
- [ ] **Step 3:** Add `max-md:text-lead` to each field's class (17, the composer's and iOS's body). After `next:text-sm`
  in `INPUT_CLASS` so the phone rule wins below `md`.
- [ ] **Step 4:** Tests PASS; type guard (`src/lib/__tests__/type-scale*` / `src/components/__tests__/type-scale.test.ts`)
  green; census again: zero hits; `visualViewport.scale` stays 1 on focus.

### Task 4: One movement per focus (symptom 3)

**Files:** `src/components/app/home/composer.tsx:4774, 4812, 4840, 5925`, `src/components/thread-next/ask-panel.tsx:120`.

- [ ] **Step 1: Failing test** — `src/components/app/home/__tests__/composer-focus-no-pan.test.ts`: read
  `composer.tsx` and `ask-panel.tsx` as text; assert no `.focus()` call without an argument on a text field
  (`/(textarea|field)\??\.focus\(\)/` has no match).
- [ ] **Step 2:** Run → FAIL (5 matches).
- [ ] **Step 3:** Each becomes `.focus({ preventScroll: true })`. The field is in the dock; the dock is raised by
  `use-keyboard-viewport` (round 5), so nothing needs Safari's pan.
- [ ] **Step 4:** Test PASS; composer suites (`src/components/app/home/__tests__`) green; Simulator symptom 3: `scrollY`
  and `offsetTop` stay 0.

### Task 5: The dock eases only on open and close (symptom 4)

**Files:** `src/lib/shell/use-keyboard-viewport.ts` (`apply`, `clear`), `src/app/globals.css:1664-1677`,
`src/lib/shell/__tests__/use-keyboard-viewport.test.ts` (create if absent).

- [ ] **Step 1: Failing test** (jsdom with a fake `visualViewport` EventTarget whose `height/offsetTop/scale` the test
  sets; fake timers):

```ts
it("marks the keyboard steady once its open has played, and clears it with the keyboard", () => {
  // layout 714, keyboard 337 → kb-open
  setViewport({ height: 377, offsetTop: 0 });
  focusTextarea();
  vv.dispatchEvent(new Event("resize"));
  expect(root.classList.contains("kb-open")).toBe(true);
  expect(root.classList.contains("kb-steady")).toBe(false);
  vi.advanceTimersByTime(320);
  expect(root.classList.contains("kb-steady")).toBe(true);
  blurTextarea();
  setViewport({ height: 714, offsetTop: 0 });
  vv.dispatchEvent(new Event("resize"));
  expect(root.classList.contains("kb-steady")).toBe(false);
});
```

- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** In `apply`, when it first adds `kb-open` (it was not there), start `steadyTimer = setTimeout(() =>
  root.classList.add("kb-steady"), 320)` (290 ms + 20 ms delay + 10). `clear()` clears the timer and removes
  `kb-steady`. In `globals.css`, inside the phone motion block:

```css
html.kb-open.kb-steady [data-keyboard-dock],
html.kb-open.kb-steady [data-part="keyboard-room"] {
  transition: none;
}
```

  (two selectors, no pseudo-element, so Lightning CSS keeps them.)
- [ ] **Step 4:** Test PASS; Simulator symptom 4: the dock's top follows the band's in the same frame.

### Task 6: The thread does not jump when the field opens or closes (symptom 5)

**Files:** `src/components/app/home/composer.tsx:3970-3992` (`setNextFieldHeight` observer),
`src/components/thread-next/thread-field.tsx:117-124`.

- [ ] **Step 1:** From the Task 1 film, decide which of the two is seen: (a) the 52 → 96 open in the keyboard's frames,
  (b) the 96 → 52 close 320 ms after blur re-padding and re-pinning the thread. Write which into RESULTS.md.
- [ ] **Step 2: Failing test** (for the one seen) in `src/components/app/home/__tests__/use-thread-autoscroll.test.ts`:
  with the view pinned to the end, a field-height drop of 44 while `kb-open` was just cleared keeps the last
  message's `offsetTop - scrollTop` within 1 px across the change.
- [ ] **Step 3:** The reserve follows the field's height only once the keyboard is still: while `<html>` has `kb-open`
  without `kb-steady`, or within 320 ms after `kb-open` went, the observer stores the new height and applies it on the
  next `transitionend` of the dock (or after 320 ms), keeping the pinned view pinned.
- [ ] **Step 4:** Test PASS; Simulator symptom 5: last message within 1 px before/after.

### Task 7: The page does not stay high after the keyboard (symptom 6)

**Files:** `src/lib/shell/use-keyboard-viewport.ts`.

- [ ] **Step 1:** From Task 1's ten closes: how often `scrollY > 0` 1 s after, and whether a `visualViewport` event
  came after Safari's last scroll.
- [ ] **Step 2: Failing test:** after a close (`settling` true), a `window` `scroll` event with `scrollY = 30` and no
  field focused → `window.scrollTo(0, 0)` called; with a field focused → not called.
- [ ] **Step 3:** While `settling`, also listen to `window` `scroll` (passive) and run the same put-back; remove the
  listener when settling ends and in cleanup.
- [ ] **Step 4:** Test PASS; Simulator: ten closes, `scrollY` 0 every time.

### Task 8: Whole check and the PR

- [ ] **Step 1:** `pnpm exec tsc --noEmit`; `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run
  src/components/__tests__ src/components/thread/__tests__/radius-scale src/components/app/home src/lib/shell
  src/components/shell src/components/thread-next`; `pnpm build`.
- [ ] **Step 2:** Simulator: all six symptoms again on the final tree, films into `.scratch/sim/after/`; Playwright
  Chromium 390×844 + desktop 1440: Home and a thread unchanged (screenshots).
- [ ] **Step 3:** Delete `public/zz-cookie.html`; stop the dev server, safaridriver, the Simulator.
- [ ] **Step 4:** Show the owner the before/after; on his word: commit per task (`fix(phone): …`), push, PR with the
  RESULTS table and the dropped suspects.
