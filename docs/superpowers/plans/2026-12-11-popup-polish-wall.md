# Popup polish, part 1 (the wall + the input cards) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The $1/limit wall drawn as Claude desktop's small dialog (desktop) and the Claude iOS sheet (phone) with plain words, and the in-thread input cards in Claude's card look with plain words.

**Architecture:** The wall's words move to one pure function (`wallView`, lib/paywall/wall-words.ts); a new `DesktopDialog` part (shell/) draws Claude's measured small dialog; a `WallSurface` (components/app/wall-surface.tsx) picks the dialog (≥768) or the phone sheet; `ReadingLimitDialog` keeps every behaviour and renders `WallSurface`. The input cards get `next:` classes and new strings in place.

**Tech Stack:** Next.js 15, React, TypeScript, Tailwind v4 (`next:` and `dark:` custom variants), Radix Dialog (`radix-ui`), Vitest + Testing Library (happy-dom).

Spec: `docs/superpowers/specs/2026-12-11-popup-polish-wall-design.md`.

## Global Constraints

- Worktree `/Users/davideloreti/virtuna-v1.1/.claude/worktrees/popup-polish`, branch `claude/popup-polish`. **No commit, push or PR without the owner's word**; when he gives it: `git -c core.hooksPath=/dev/null commit` (the post-commit hook pushes to a PUBLIC repo).
- Do not touch: `app/checkout-modal.tsx`, `funnel-v3/*`, `lib/billing/credit-gate.ts`, `src/app/globals.css` (funnel-v3), `ui/sheet.tsx`, `shell/phone-sheet.tsx`, `thread-next/answer-sheet.tsx`, `posted-next/posted-sheet.tsx`, `library-next/row-menu-layer.tsx`, `discover-next/sheet-shell.tsx`, `thread/card-primitives.tsx`, `ui/dialog.tsx`, `ui/button.tsx`.
- UI words: no em dash (—), no → in any button or label, no line the screen cannot know is true. Prices and days only from `src/lib/pricing.ts` (`TRIAL`, `getPlan`, `usageVsCreator`).
- Flag off (`NEXT_PUBLIC_NEW_LOOK` off) must render exactly as before: new looks go in `next:` variants or new-look-only parts.
- Guarded dirs (`shell`, `thread`, `thread-next`, …): no `text-[Npx]`; use `text-sm` (14/20), `text-ui` (15/21), `text-meta` (13/18), `text-lead` (17). Weights only from the mapped list (`font-[560]`, `font-[600]`, `font-[640]`, …).
- Shadows: write `shadow-[var(--shadow-float)]`, never `shadow-float`.
- Tests: `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run <file>`; one suite at a time; never `pkill -f vitest`. `type-scale.test.ts` already fails on main (place-top-bar, phone-sheet `text-[17px]`): not ours, must not get worse.
- Sub-agents: `model: "opus"`.

## File map

| File | Responsibility |
|---|---|
| Create `src/lib/paywall/wall-words.ts` | `wallView(facts)`: which wall, its words, its usage row, its primary (plan + trial flag) |
| Create `src/lib/paywall/__tests__/wall-words.test.ts` | every wall's words and doors |
| Create `src/components/shell/desktop-dialog.tsx` | Claude desktop's small dialog, measured |
| Create `src/components/shell/__tests__/desktop-dialog.test.tsx` | focus on open, no ✕, Escape/scrim/secondary close |
| Create `src/components/settings-next/usage-row.tsx` | `UsageRow` moved out of plan-card (shared by Settings and the wall) |
| Modify `src/components/settings-next/plan-card.tsx` | import `UsageRow` from its new file |
| Create `src/components/app/wall-surface.tsx` | the wall drawn: desktop dialog or phone sheet |
| Modify `src/components/app/reading-limit-dialog.tsx` | behaviour only; words from `wallView`, drawing by `WallSurface` |
| Modify `src/lib/paywall/words.ts` | drop `trialOfferMessage` (its only reader was the wall) |
| Modify `src/components/app/__tests__/reading-limit-dialog{,.paid}.test.tsx` | new words, same behaviours |
| Create `src/app/(app)/dev/wall/page.tsx`, `dev-wall.tsx` | every wall on fixed facts, for captures |
| Modify `src/components/thread/input-request-block.tsx` | card look (`next:`) and words |
| Modify `src/lib/tools/skill-capabilities.ts` | labels, card actions, placeholders (not `when`) |
| Modify tests that name the old strings | `input-request-block.test.tsx`, `composed-card-block.test.tsx`, `chain-handoff.test.ts`, `dev/cards/page.tsx` |

---

### Task 1: `wallView()`, the wall's words

**Files:** Create `src/lib/paywall/wall-words.ts`, `src/lib/paywall/__tests__/wall-words.test.ts`

**Interfaces — Produces:**
```ts
export type WallKind = "trialSpent" | "trialRequired" | "demoUsed" | "ipCap" | "trialDoor" | "noPlan" | "planSpent";
export interface WallFacts { quota: CreditQuotaExceeded; trialUsed: boolean; hasAudience: boolean; pickedPlan: PaidPlanId | null; timeZone?: string }
export interface WallUsage { label: string; when: string | null; used: string; percent: number }
export interface WallAction { label: string; plan: PaidPlanId; trial: boolean }
export interface WallView { kind: WallKind; title: string; body: string | null; usage: WallUsage | null; primary: WallAction | null; dismiss: "Not now" | "Close"; activation: boolean }
export function wallView(facts: WallFacts): WallView;
```

- [ ] **Step 1: Write the failing test** (`wall-words.test.ts`, node env, no mocks):

```ts
import { describe, expect, it } from "vitest";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { TRIAL, getPlan } from "@/lib/pricing";
import { wallView, type WallFacts } from "../wall-words";

const quota = (over: Partial<CreditQuotaExceeded> = {}): CreditQuotaExceeded => ({
  message: "server sentence — never shown", tier: "starter", inTrial: false, reason: "allowance",
  percentUsed: 100, resetsAt: "2026-12-14T00:00:00.000Z", ...over,
});
const facts = (q: Partial<CreditQuotaExceeded> = {}, over: Partial<WallFacts> = {}): WallFacts => ({
  quota: quota(q), trialUsed: false, hasAudience: false, pickedPlan: null, timeZone: "Europe/Zurich", ...over,
});
const price = (plan: "starter" | "pro" | "studio") => `${TRIAL.price} for ${TRIAL.days} days, then ${getPlan(plan).price} a month. Cancel anytime.`;

describe("wallView", () => {
  it("a spent Creator: this week's limit, the usage row, Pro with its usage and price", () => {
    const v = wallView(facts());
    expect(v).toMatchObject({ kind: "planSpent", title: "You've hit this week's limit", dismiss: "Not now",
      body: "Pro has 5× Creator's usage, $99 a month.", primary: { label: "Upgrade to Pro", plan: "pro", trial: false } });
    expect(v.usage).toEqual({ label: "This week", when: "Resets Monday 1:00 AM", used: "100% used", percent: 100 });
  });
  it("a spent Studio: the usage row and Close, nothing to buy", () => {
    const v = wallView(facts({ tier: "studio" }));
    expect(v).toMatchObject({ kind: "planSpent", body: null, primary: null, dismiss: "Close" });
  });
  it("the trial's usage: the day the plan starts, never a checkout", () => {
    const v = wallView(facts({ inTrial: true, resetsAt: "2026-12-10T17:12:00.000Z" }));
    expect(v).toMatchObject({ kind: "trialSpent", title: "You've used your trial's usage", primary: null, dismiss: "Close",
      body: "Your Creator plan starts Thursday 6:12 PM.", usage: null });
    expect(wallView(facts({ inTrial: true, resetsAt: null })).body).toBe("Your Creator plan starts when the trial ends.");
  });
  it("no plan, the trial unused: the $1 door on the landing's pick, Creator without one", () => {
    expect(wallView(facts({ tier: "free", resetsAt: null }))).toMatchObject({ kind: "trialDoor",
      title: "Start your trial to keep going", body: `Every skill, tested on your audience. ${price("starter")}`,
      primary: { label: `Start for ${TRIAL.price}`, plan: "starter", trial: true }, dismiss: "Not now", usage: null });
    expect(wallView(facts({ tier: "free" }, { pickedPlan: "pro" })).primary).toEqual({ label: "Start for $1", plan: "pro", trial: true });
  });
  it("the just-activated creator is the trial door, counted as activation; no claim about a card", () => {
    const v = wallView(facts({ tier: "free" }, { hasAudience: true }));
    expect(v).toMatchObject({ kind: "trialDoor", activation: true });
    expect(`${v.title} ${v.body}`).not.toMatch(/card|people|write for/i);
  });
  it("the /go doors: free test used, needs the trial, today's free builds", () => {
    expect(wallView(facts({ tier: "free", reason: "demo_used", resetsAt: null }, { hasAudience: true }))).toMatchObject({
      kind: "demoUsed", title: "That was your free test", activation: false,
      body: `Start your trial to see the full verdict and use every skill. ${price("starter")}` });
    expect(wallView(facts({ tier: "free", reason: "trial_required", resetsAt: null }))).toMatchObject({
      kind: "trialRequired", title: "This needs the trial", body: `Every skill, tested on your audience. ${price("starter")}` });
    expect(wallView(facts({ tier: "free", reason: "ip_daily_cap", resetsAt: null }, { hasAudience: true }))).toMatchObject({
      kind: "ipCap", title: "Today's free builds are used", activation: false,
      body: `Start your trial to build your audience now. ${price("starter")}` });
  });
  it("no plan, the trial used before: Creator at full price, whatever was picked or asked", () => {
    for (const reason of ["allowance", "trial_required"] as const) {
      expect(wallView(facts({ tier: "free", reason, resetsAt: null }, { trialUsed: true, pickedPlan: "pro" }))).toMatchObject({
        kind: "noPlan", title: "You don't have a plan", body: "Creator is $49 a month. Cancel anytime.",
        primary: { label: "Start Creator", plan: "starter", trial: false } });
    }
  });
  it("never an em dash, an arrow, a credit, or the server's sentence", () => {
    const all = [facts(), facts({ tier: "pro" }), facts({ tier: "studio" }), facts({ inTrial: true }), facts({ tier: "free" }),
      facts({ tier: "free", reason: "demo_used" }), facts({ tier: "free", reason: "trial_required" }),
      facts({ tier: "free", reason: "ip_daily_cap" }), facts({ tier: "free" }, { trialUsed: true })].map(wallView);
    for (const v of all) {
      const words = [v.title, v.body, v.primary?.label, v.dismiss, v.usage?.when].join(" ");
      expect(words).not.toMatch(/—|→|credit|server sentence/i);
    }
  });
});
```

- [ ] **Step 2: Run it, see it fail** — `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/lib/paywall/__tests__/wall-words.test.ts` → FAIL (module not found).

- [ ] **Step 3: Implement** `src/lib/paywall/wall-words.ts`:

```ts
/**
 * The wall's words (spec 2026-12-11 §2): which wall a refusal is, what it says, and which door it opens. Pure: the
 * dialog (reading-limit-dialog.tsx) keeps the behaviour and draws this. Every price and day is pricing's. The server's
 * sentence (`quota.message`) is not shown: the refusal carries every fact the words need.
 */
import { localWhen } from "@/lib/billing/local-when";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { PLANS, TRIAL, getPlan, isPaidPlanId, usageVsCreator, type PaidPlanId, type Plan } from "@/lib/pricing";

export type WallKind = "trialSpent" | "trialRequired" | "demoUsed" | "ipCap" | "trialDoor" | "noPlan" | "planSpent";

export interface WallFacts {
  quota: CreditQuotaExceeded;
  /** A trial was started before (it survives cancelling): the $1 door is closed to them. */
  trialUsed: boolean;
  /** A calibrated audience on file: with no plan and no trial, the creator who just finished onboarding. */
  hasAudience: boolean;
  /** The plan picked on the landing; the trial starts on it. */
  pickedPlan: PaidPlanId | null;
  timeZone?: string;
}

export interface WallUsage { label: string; when: string | null; used: string; percent: number }
export interface WallAction { label: string; plan: PaidPlanId; trial: boolean }
export interface WallView {
  kind: WallKind;
  title: string;
  body: string | null;
  usage: WallUsage | null;
  primary: WallAction | null;
  /** "Not now" beside a door, "Close" alone. */
  dismiss: "Not now" | "Close";
  /** The just-activated creator's wall: `activation_wall_shown`. */
  activation: boolean;
}

/** The next plan up from `tier`, or null at the top (Studio) or off-plan. */
function nextPlanUp(tier: string): PaidPlanId | null {
  if (!isPaidPlanId(tier)) return null;
  const next = PLANS[PLANS.findIndex((p) => p.id === tier) + 1];
  return next ? next.id : null;
}

const priceLine = (plan: Plan) => `${TRIAL.price} for ${TRIAL.days} days, then ${plan.price} a month. Cancel anytime.`;

export function wallView({ quota, trialUsed, hasAudience, pickedPlan, timeZone }: WallFacts): WallView {
  const plan = isPaidPlanId(quota.tier) ? getPlan(quota.tier) : null;
  const resetAt = localWhen(quota.resetsAt, timeZone);
  const base = { usage: null, primary: null, dismiss: "Close" as const, activation: false, body: null };

  // In the trial they have paid: the answer is a date, never a second purchase.
  if (quota.inTrial) {
    const who = plan ? `Your ${plan.name} plan` : "Your plan";
    return { ...base, kind: "trialSpent", title: "You've used your trial's usage",
      body: resetAt ? `${who} starts ${resetAt}.` : `${who} starts when the trial ends.` };
  }

  if (!plan) {
    // No plan and a trial before (it survives cancelling): the plan at full price, Creator.
    if (trialUsed) {
      const door = getPlan("starter");
      return { ...base, kind: "noPlan", title: "You don't have a plan", body: `${door.name} is ${door.price} a month. Cancel anytime.`,
        primary: { label: `Start ${door.name}`, plan: door.id, trial: false }, dismiss: "Not now" };
    }
    const door = getPlan(pickedPlan ?? "starter");
    const primary = { label: `Start for ${TRIAL.price}`, plan: door.id, trial: true };
    const open = { ...base, primary, dismiss: "Not now" as const };
    switch (quota.reason) {
      case "demo_used":
        return { ...open, kind: "demoUsed", title: "That was your free test",
          body: `Start your trial to see the full verdict and use every skill. ${priceLine(door)}` };
      case "trial_required":
        return { ...open, kind: "trialRequired", title: "This needs the trial", body: `Every skill, tested on your audience. ${priceLine(door)}` };
      case "ip_daily_cap":
        return { ...open, kind: "ipCap", title: "Today's free builds are used",
          body: `Start your trial to build your audience now. ${priceLine(door)}` };
      default:
        return { ...open, kind: "trialDoor", title: "Start your trial to keep going",
          body: `Every skill, tested on your audience. ${priceLine(door)}`, activation: hasAudience };
    }
  }

  // A plan's week is used: the usage, and the plan above it (none above Studio).
  const percent = quota.percentUsed ?? 100;
  const usage = { label: "This week", when: resetAt ? `Resets ${resetAt}` : null, used: `${percent}% used`, percent };
  const up = nextPlanUp(quota.tier);
  if (!up) return { ...base, kind: "planSpent", title: "You've hit this week's limit", usage };
  const upPlan = getPlan(up);
  return { ...base, kind: "planSpent", title: "You've hit this week's limit", usage, dismiss: "Not now",
    body: `${upPlan.name} has ${usageVsCreator(upPlan)}, ${upPlan.price} a month.`,
    primary: { label: `Upgrade to ${upPlan.name}`, plan: up, trial: false } };
}
```

- [ ] **Step 4: Run it, see it pass** (same command) → PASS. If `localWhen` renders the Zurich time differently from "Monday 1:00 AM" / "Thursday 6:12 PM", read `src/lib/billing/local-when.ts` and correct the test's expectation to its format, not the code.

### Task 2: `DesktopDialog`, Claude desktop's small dialog

**Files:** Create `src/components/shell/desktop-dialog.tsx`, `src/components/shell/__tests__/desktop-dialog.test.tsx`

**Interfaces — Produces:** `DesktopDialog({ open, onOpenChange, children, describedBy? })`, `DesktopDialogTitle`, `DesktopDialogBody` (Radix Description), `DesktopDialogActions`, `desktopDialogButton(tone: "primary" | "secondary"): string`.

- [ ] **Step 1: Failing test** (happy-dom):

```tsx
/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DesktopDialog, DesktopDialogActions, DesktopDialogBody, DesktopDialogTitle, desktopDialogButton } from "../desktop-dialog";

function Probe({ onOpenChange = vi.fn() }: { onOpenChange?: (open: boolean) => void }) {
  return (
    <DesktopDialog open onOpenChange={onOpenChange}>
      <DesktopDialogTitle>Delete session?</DesktopDialogTitle>
      <DesktopDialogBody>This can't be undone.</DesktopDialogBody>
      <DesktopDialogActions>
        <button type="button" className={desktopDialogButton("secondary")} onClick={() => onOpenChange(false)}>Cancel</button>
        <button type="button" className={desktopDialogButton("primary")}>Delete</button>
      </DesktopDialogActions>
    </DesktopDialog>
  );
}

describe("DesktopDialog", () => {
  it("is a named dialog with its description, and no ✕", () => {
    render(<Probe />);
    const dialog = screen.getByRole("dialog", { name: "Delete session?" });
    expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /close|✕/i })).toBeNull();
  });
  it("opens with the focus on itself, not on a button (no ring on open)", () => {
    render(<Probe />);
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });
  it("Escape asks to close", () => {
    const onOpenChange = vi.fn();
    render(<Probe onOpenChange={onOpenChange} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
  it("buttons are Claude's: 28 tall, radius 8; primary the action fill, secondary white 15%", () => {
    expect(desktopDialogButton("primary")).toMatch(/\bh-7\b.*\brounded-lg\b.*\bbg-action\b/);
    expect(desktopDialogButton("secondary")).toMatch(/\bbg-active\b/);
  });
});
```

- [ ] **Step 2: Run it, see it fail** — `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/components/shell/__tests__/desktop-dialog.test.tsx`.

- [ ] **Step 3: Implement** `desktop-dialog.tsx`:

```tsx
"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";

/*
 * Claude desktop's small dialog ("Delete session?"), measured on the owner's screenshots 2026-12-11 (project memory
 * claude-desktop-dialogs-measured-2026-12-11): 400 wide, radius 16, the floating tone (#303030 in dark) with an
 * inset line at white 4%, 24 in; the title 15 semibold, the body 14/20 in the secondary grey 2 under it; the
 * buttons at the right, 24 under the body, 8 apart, 28 tall, radius 8. No ✕. The page dims to black 50% in dark,
 * no blur. It opens with the focus on itself, not on a button, so no ring shows until the keyboard moves it; a
 * button's ring is 1px at 1px in its own tone, as Claude's.
 */
const SCRIM =
  "fixed inset-0 z-[var(--z-modal-backdrop)] bg-scrim dark:bg-black/50 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0";
const SURFACE = cn(
  "fixed left-1/2 top-1/2 z-[var(--z-modal)] w-[400px] max-w-[calc(100vw-32px)] max-h-[calc(100dvh-48px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto",
  "rounded-2xl bg-float p-6 text-foreground focus-visible:outline-none!",
  "shadow-[var(--shadow-float)] dark:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04),0_4px_8px_rgba(0,0,0,0.08),0_12px_28px_-2px_rgba(0,0,0,0.24)]",
  "motion-safe:duration-150 motion-safe:data-[state=open]:animate-in motion-safe:data-[state=open]:fade-in-0 motion-safe:data-[state=open]:zoom-in-95",
  "motion-safe:data-[state=closed]:animate-out motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=closed]:zoom-out-95",
);
const BUTTON =
  "inline-flex h-7 items-center justify-center rounded-lg px-2.5 text-sm font-[560] whitespace-nowrap transition-colors duration-150 focus-visible:outline-1! focus-visible:outline-offset-1! disabled:opacity-40";

export function desktopDialogButton(tone: "primary" | "secondary"): string {
  return cn(
    BUTTON,
    tone === "primary"
      ? "bg-action text-action-foreground hover:bg-action/90 focus-visible:outline-action!"
      : "bg-active text-foreground hover:bg-foreground/20 focus-visible:outline-foreground/40!",
  );
}

export function DesktopDialog({
  open,
  onOpenChange,
  describedBy = true,
  children,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** False when the dialog has no `DesktopDialogBody` (Radix then needs `aria-describedby` cleared). */
  describedBy?: boolean;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay data-desktop-dialog="scrim" className={SCRIM} />
        <DialogPrimitive.Content
          data-desktop-dialog="dialog"
          {...(describedBy ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus();
          }}
          className={SURFACE}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function DesktopDialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn("text-ui font-[600] text-foreground", className)} {...props} />;
}

export function DesktopDialogBody({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn("mt-0.5 text-sm text-foreground-secondary", className)} {...props} />;
}

export function DesktopDialogActions({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mt-6 flex justify-end gap-2", className)} {...props} />;
}
```

- [ ] **Step 4: Run it, see it pass.** If happy-dom leaves `document.activeElement` on body because Radix's FocusScope runs the auto-focus in a microtask, wrap the assertion in `await waitFor(...)`.

### Task 3: the wall drawn by `WallSurface`, words from `wallView`

**Files:** Create `src/components/settings-next/usage-row.tsx`, `src/components/app/wall-surface.tsx`; Modify `src/components/settings-next/plan-card.tsx` (UsageRow moves out, imported back), `src/components/app/reading-limit-dialog.tsx`, `src/lib/paywall/words.ts` (delete `trialOfferMessage` and its doc), both wall test files.

**Interfaces — Consumes:** `wallView`, `WallUsage` (Task 1); `DesktopDialog*`, `desktopDialogButton` (Task 2); `Sheet`, `SheetContent` (`ui/sheet`, `bar`, `onHandleDismiss`, `showCloseButton`), `PhoneSheetBar` (`shell/phone-sheet`), `useWide` (`discover-next/use-wide`), `Button` (`variant="primary" size="lg"`), `USAGE_METER_LABEL` (`settings-next/settings-words`).
**Produces:** `UsageRow` (same props as today, exported), `WallSurface(props: { open; onClose(): void; title: string; body: string | null; usage: WallUsage | null; primary: { label: string; onClick(): void } | null; dismiss: "Not now" | "Close" })`.

- [ ] **Step 1: Move `UsageRow`.** Cut `function UsageRow` (plan-card.tsx, the block under "The weekly usage meter's row") into `usage-row.tsx` as `export function UsageRow`, with its imports (`cn`, the `usageRow` return type via `import type { usageRow } from "./settings-words"`). In plan-card.tsx add `import { UsageRow } from "./usage-row";`. Run `NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run src/components/settings-next/__tests__/settings-next.test.tsx` → still PASS.

- [ ] **Step 2: `wall-surface.tsx`:**

```tsx
"use client";

import { useWide } from "@/components/discover-next/use-wide";
import { PhoneSheetBar } from "@/components/shell/phone-sheet";
import { DesktopDialog, DesktopDialogActions, DesktopDialogBody, DesktopDialogTitle, desktopDialogButton } from "@/components/shell/desktop-dialog";
import { USAGE_METER_LABEL } from "@/components/settings-next/settings-words";
import { UsageRow } from "@/components/settings-next/usage-row";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import type { WallUsage } from "@/lib/paywall/wall-words";

/**
 * The wall drawn (spec 2026-12-11 §2): from 768 Claude desktop's small dialog (title, the usage row, the words, "Not
 * now" and the door at the right); on a phone the Claude app's sheet (its ✕ and the title in its bar, the words, the
 * usage in a card, the door full width; the ✕ is the "Not now"). Presentational: the dialog owns the behaviour.
 */
export interface WallSurfaceProps {
  open: boolean;
  onClose(): void;
  title: string;
  body: string | null;
  usage: WallUsage | null;
  primary: { label: string; onClick(): void } | null;
  dismiss: "Not now" | "Close";
}

export function WallSurface({ open, onClose, title, body, usage, primary, dismiss }: WallSurfaceProps) {
  const wide = useWide();
  const change = (next: boolean) => {
    if (!next) onClose();
  };
  const meter = usage && (
    <UsageRow row={{ label: usage.label, when: usage.when, used: usage.used, meterLabel: USAGE_METER_LABEL.week }} percent={usage.percent} withMeter className="" />
  );

  if (wide) {
    return (
      <DesktopDialog open={open} onOpenChange={change} describedBy={Boolean(body)}>
        <DesktopDialogTitle>{title}</DesktopDialogTitle>
        {meter && <div className="mt-4">{meter}</div>}
        {body && <DesktopDialogBody aria-live="polite" className={meter ? "mt-4" : undefined}>{body}</DesktopDialogBody>}
        <DesktopDialogActions>
          <button type="button" className={desktopDialogButton("secondary")} onClick={onClose}>{dismiss}</button>
          {primary && <button type="button" className={desktopDialogButton("primary")} onClick={primary.onClick}>{primary.label}</button>}
        </DesktopDialogActions>
      </DesktopDialog>
    );
  }

  return (
    <Sheet open={open} onOpenChange={change}>
      <SheetContent
        side="bottom"
        data-wall="sheet"
        aria-describedby={undefined}
        showCloseButton={false}
        onHandleDismiss={onClose}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement | null)?.focus();
        }}
        bar={<PhoneSheetBar title={title} />}
        bodyClassName="[&>:first-child]:mt-0"
      >
        {meter && <div className="rounded-3xl bg-surface px-5 py-4">{meter}</div>}
        {body && <p aria-live="polite" className="mt-4 text-ui text-foreground-secondary">{body}</p>}
        {primary && <Button variant="primary" size="lg" className="mt-6 w-full" onClick={primary.onClick}>{primary.label}</Button>}
      </SheetContent>
    </Sheet>
  );
}
```

- [ ] **Step 3: Rewire `reading-limit-dialog.tsx`.** Keep the header comment's six-walls story but replace its JUST ACTIVATED paragraph's claim ("quotes those back") with: the just-activated creator gets the trial door and is counted as `activation_wall_shown`; the wall no longer claims a card was written (it fired on any refused action). Body of the component:

```tsx
export function ReadingLimitDialog({ quota, open, onClose }: ReadingLimitDialogProps) {
  // The door the creator opened: its plan, and whether it is the $1 trial (a plan's upgrade or a used trial is not).
  const [checkout, setCheckout] = useState<{ plan: PaidPlanId; trial: boolean } | null>(null);
  const walled = useRef(false);
  const [picked] = useState(() => readPickedPlan(browserStorage("local")));
  const [paid, setPaid] = useState<{ wall: CreditQuotaExceeded; trial: boolean; state: "unlocking" | "activating" } | null>(null);
  const { trialUsed } = useSubscription();
  const { audience: calibrated } = useCalibratedAudience();
  const view = wallView({ quota, trialUsed, hasAudience: Boolean(calibrated), pickedPlan: picked?.plan ?? null });
  const personaCount = calibrated?.personas?.length ?? 0;

  useEffect(() => {
    if (!open || !view.activation || walled.current) return;
    walled.current = true;
    track("activation_wall_shown", { personaCount });
  }, [open, view.activation, personaCount]);

  const close = () => {
    paywallClosed(quota);
    onClose();
  };

  const onPaid = () => {
    const bought = checkout;
    setCheckout(null);
    if (bought?.trial) clearPickedPlan(browserStorage("local"));
    const landing = paywallPaid(quota, onClose);
    if (!landing) {
      onClose();
      return;
    }
    setPaid({ wall: quota, trial: Boolean(bought?.trial), state: "unlocking" });
    void landing.then((outcome) => {
      if (outcome === "activating") setPaid({ wall: quota, trial: Boolean(bought?.trial), state: "activating" });
    });
  };

  if (paid?.wall === quota) {
    const unlocking = paid.state === "unlocking";
    return (
      <WallSurface open={open} onClose={close} usage={null} primary={null} dismiss="Close"
        title={unlocking ? (paid.trial ? UNLOCKING_TRIAL : UNLOCKING_PLAN) : PAID}
        body={unlocking ? UNLOCKING : STILL_ACTIVATING} />
    );
  }

  return (
    <>
      <WallSurface open={open} onClose={close} title={view.title} body={view.body} usage={view.usage} dismiss={view.dismiss}
        primary={view.primary && { label: view.primary.label, onClick: () => setCheckout({ plan: view.primary!.plan, trial: view.primary!.trial }) }} />
      {checkout && (
        <CheckoutModal open onClose={() => setCheckout(null)} planId={checkout.plan} trial={checkout.trial} onComplete={onPaid} />
      )}
    </>
  );
}
```

Remove the now-unused imports (`Button`, `Dialog*`, `PLANS`, `TRIAL`, `getPlan`, `isPaidPlanId`, `usageVsCreator`, `localWhen`, `trialOfferMessage`, `nextPlanUp`); import `wallView` and `WallSurface`. Keep `UNLOCKING_TRIAL`, `UNLOCKING_PLAN`, `UNLOCKING`, `PAID`, `STILL_ACTIVATING`. In `src/lib/paywall/words.ts` delete `trialOfferMessage` (and the doc line in `trialRequiredMessage` that names it); `git grep trialOfferMessage` must be empty after.

- [ ] **Step 4: Update the wall tests to the new words, same behaviours.** In both files: `matchMedia` is real in happy-dom (1024 wide → the dialog). Replacements:
  - "shows the server's human message, never the slug" → "never the slug, nor the server's sentence": assert `queryByText(/credit_quota_exceeded|reading_quota_exceeded/)` null and `queryByText("Upgrade to keep going now, or wait for the reset.")` null.
  - `/start for \$1/i` stays (the trial door's button is "Start for $1").
  - "does not say the same sentence twice": keep, now asserting the title "Start your trial to keep going" appears once and the server sentence zero times.
  - `/don't have a plan/` headings for the /go visitor: the assertion stays a `queryByRole(... ) === null`; the positive heading is `/free test/i` ("That was your free test") and `/needs the trial/i`.
  - Every `/write for all/i`, `/written for one of the/i`, `/more people to write for|your audience is ready/i`: the just-activated wall's heading is now "Start your trial to keep going" and its button "Start for $1"; assert `queryByText(/written for|write for all|more people/i)` is null, and that `activation_wall_shown` is still tracked once (`__funnelBuffer()`).
  - `"Pro gives you 5× Creator's usage for $99/mo."` → `"Pro has 5× Creator's usage, $99 a month."`; Studio → `"Studio has 20× Creator's usage, $499 a month."`; `/gives you/` → `/ has \d+× /`.
  - `/^Resets /` → `/^Resets /` on the usage row's `when` (it renders "Resets Monday …").
  - `/\$1 unlocks the whole platform for 3 days — the simulation verdict included/` → `/^Start your trial to see the full verdict and use every skill\. \$1 for 3 days, then \$49 a month\. Cancel anytime\.$/`.
  - paid file, "what the trial's wall says": `/^Test your videos on your audience for \$1…/` → `/^Every skill, tested on your audience\. \$1 for \d+ days, then \$49 a month\. Cancel anytime\.$/`; "has no em dash" keeps asserting no `—` anywhere in the dialog's text.
  - A used trial: button `"Start Creator"` (was "Upgrade · $49/month").
  Run each file alone → PASS.

- [ ] **Step 5:** `pnpm exec tsc --noEmit -p .` → no new errors in touched files.

### Task 4: `/dev/wall`, every wall on fixed facts

**Files:** Create `src/app/(app)/dev/wall/page.tsx`, `src/app/(app)/dev/wall/dev-wall.tsx`

- [ ] **Step 1: `page.tsx`** (server):

```tsx
import { notFound } from "next/navigation";

import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

import { DevWall, WALL_STATES, type DevWallState } from "./dev-wall";

/**
 * /dev/wall — the $1/limit wall (spec 2026-12-11 §2) in each state on fixed facts; nothing sends, the door does nothing.
 *   /dev/wall?state=plan-spent|pro-spent|studio-spent|trial-spent|trial-door|trial-door-pro|demo|trial-required|ip-cap|no-plan-used|unlocking|activating
 * The width picks the look: open it at 1440 for the desktop dialog, 393 for the phone sheet.
 */
type Params = Record<string, string | string[] | undefined>;

export default async function DevWallPage({ searchParams }: { searchParams: Promise<Params> }) {
  if (!NEW_LOOK_ENABLED) notFound();
  const raw = (await searchParams).state;
  const state = (Array.isArray(raw) ? raw[0] : raw) as DevWallState | undefined;
  return <DevWall state={state && WALL_STATES.includes(state) ? state : "plan-spent"} />;
}
```

- [ ] **Step 2: `dev-wall.tsx`** (client):

```tsx
"use client";

import { WallSurface } from "@/components/app/wall-surface";
import type { CreditQuotaExceeded } from "@/lib/billing/quota-error";
import { wallView, type WallFacts } from "@/lib/paywall/wall-words";

export const WALL_STATES = ["plan-spent", "pro-spent", "studio-spent", "trial-spent", "trial-door", "trial-door-pro", "demo",
  "trial-required", "ip-cap", "no-plan-used", "unlocking", "activating"] as const;
export type DevWallState = (typeof WALL_STATES)[number];

const RESET = "2026-12-14T00:00:00.000Z";
const q = (over: Partial<CreditQuotaExceeded>): CreditQuotaExceeded => ({
  message: "", tier: "starter", inTrial: false, reason: "allowance", percentUsed: 100, resetsAt: RESET, ...over,
});
const FACTS: Record<Exclude<DevWallState, "unlocking" | "activating">, WallFacts> = {
  "plan-spent": { quota: q({}), trialUsed: true, hasAudience: true, pickedPlan: null },
  "pro-spent": { quota: q({ tier: "pro" }), trialUsed: true, hasAudience: true, pickedPlan: null },
  "studio-spent": { quota: q({ tier: "studio" }), trialUsed: true, hasAudience: true, pickedPlan: null },
  "trial-spent": { quota: q({ inTrial: true, resetsAt: "2026-12-17T17:12:00.000Z" }), trialUsed: true, hasAudience: true, pickedPlan: null },
  "trial-door": { quota: q({ tier: "free", resetsAt: null }), trialUsed: false, hasAudience: true, pickedPlan: null },
  "trial-door-pro": { quota: q({ tier: "free", resetsAt: null }), trialUsed: false, hasAudience: true, pickedPlan: "pro" },
  demo: { quota: q({ tier: "free", reason: "demo_used", resetsAt: null }), trialUsed: false, hasAudience: false, pickedPlan: null },
  "trial-required": { quota: q({ tier: "free", reason: "trial_required", resetsAt: null }), trialUsed: false, hasAudience: false, pickedPlan: null },
  "ip-cap": { quota: q({ tier: "free", reason: "ip_daily_cap", resetsAt: null }), trialUsed: false, hasAudience: false, pickedPlan: null },
  "no-plan-used": { quota: q({ tier: "free", resetsAt: null }), trialUsed: true, hasAudience: true, pickedPlan: null },
};

export function DevWall({ state }: { state: DevWallState }) {
  const keep = () => {};
  if (state === "unlocking" || state === "activating") {
    const unlocking = state === "unlocking";
    return (
      <WallSurface open onClose={keep} usage={null} primary={null} dismiss="Close"
        title={unlocking ? "Unlocking your trial…" : "Payment received"}
        body={unlocking ? "Payment received. This takes a few seconds." : "Your plan is still activating. Try again in a moment."} />
    );
  }
  const v = wallView(FACTS[state]);
  return (
    <WallSurface open onClose={keep} title={v.title} body={v.body} usage={v.usage} dismiss={v.dismiss}
      primary={v.primary && { label: v.primary.label, onClick: keep }} />
  );
}
```

- [ ] **Step 3:** `pnpm exec tsc --noEmit -p .` → clean for these files. If the dev-routing test (`routing-cut.test.ts` or a /dev catalog test) lists every /dev page, add `wall` where it asks.

### Task 5: the input cards, look and words

**Files:** Modify `src/components/thread/input-request-block.tsx`, `src/lib/tools/skill-capabilities.ts`, `src/components/thread/__tests__/input-request-block.test.tsx`, `src/components/thread/__tests__/composed-card-block.test.tsx`, `src/lib/tools/__tests__/chain-handoff.test.ts`, `src/app/(app)/dev/cards/page.tsx` (its copy of the explore label).

- [ ] **Step 1: Look (new look only), in input-request-block.tsx:**

```ts
const SHELL_CLASS =
  'flex flex-col gap-3 rounded-xl border border-white/[0.06] bg-surface-sunken px-4 py-4 next:rounded-xl next:border-0 next:bg-foreground/[0.03] next:p-4';
const INPUT_CLASS =
  'min-w-0 flex-1 rounded-md border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-body text-foreground placeholder:text-foreground-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/20 next:rounded-lg next:border-0 next:bg-foreground/[0.05] next:text-sm next:placeholder:text-foreground-muted';
/** The field's label: under the new look Claude's card text, 14 in the full ink. */
const LABEL_CLASS = 'text-body font-medium text-foreground-secondary next:text-sm next:font-normal next:text-foreground';
/** The field's button under the new look: the cream primary, 36 tall, radius 8 (CardPrimaryAction is shared; its look stays). */
const FIELD_ACTION = 'shrink-0 next:rounded-lg next:border-0 next:bg-action next:px-3.5 next:text-sm next:font-[560] next:text-action-foreground next:hover:border-0 next:hover:bg-action/90';
```

Every `<label … className="text-body font-medium text-foreground-secondary">` → `className={LABEL_CLASS}`; every field `<CardPrimaryAction … className="shrink-0">` → `className={FIELD_ACTION}`; `DoneReceipt`'s div gets the same `next:` additions as `SHELL_CLASS` (`next:border-0 next:bg-foreground/[0.03] next:px-4 next:py-3`).

- [ ] **Step 2: Words.** In input-request-block.tsx replace (exact):

| Line (today) | Before | After |
|---|---|---|
| 170, 256, 391, 466, 509 | `'Something went wrong — try again.'` | `'Something went wrong. Try again.'` |
| 176 | `Predicted — your panel's forecast is in the thread above.` | `Done. Your panel's forecast is in the thread above.` |
| 204 | `Predict it →` | `Predict` |
| 262 | `Read — the profile is in the thread above.` | `Done. The profile is in the thread above.` |
| 290 | `Read them →` | `Read` |
| 329 | `Adapted — your remix is in the thread above.` | `Done. Your remix is in the thread above.` |
| 360 | `Adapt it →` | `Adapt` |
| 385 | `Couldn't open that link — check it's a public video URL and try again.` | `Couldn't open that link. Check it's a public video URL and try again.` |
| 389 | `Couldn't adapt that one — give it another go, or try a different video.` | `Couldn't adapt that one. Try again or use a different video.` |
| 421 | `Pulled — the outliers are in the thread above.` | `Done. The outliers are in the thread above.` |
| 446 | `'A niche or a competitor — or leave blank…'` | `'fitness coaches, @creator'` |
| 450 | `Scan it →` | `Scan` |
| 515 | `Read — your audience's take is in the thread above.` | `Done. Your audience's take is in the thread above.` |
| 546 | `Read it →` | `Read` |
| 584 | `Read — your account read is in the thread above.` | `Done. Your account read is in the thread above.` |
| 607 | `Read my account →` | `Read my account` |
| 706 | `'Still finishing the analysis — give it a moment and try again.'` | `'Still finishing the analysis. Try again in a moment.'` |
| 707, 720 | `"Analyzed — but couldn't build the result card."` | `"Analyzed, but couldn't build the result card."` |
| 749 | `'Your session expired — sign in again.'` | `'Your session expired. Sign in again.'` |
| 759 | `"Couldn't upload that video — try again."` | `"Couldn't upload that video. Try again."` |
| 789 | `Tested — your result is in the thread above.` | `Done. Your result is in the thread above.` |
| 797 | `Analyzed your video — open the full frame-by-frame breakdown:` | `Your video is analyzed.` |
| 803 | `See the full breakdown →` | `See the full breakdown` |
| 850 | `Test it →` | `Test` |
| 869 | `'Something went wrong testing that video — try again.'` | `'Something went wrong testing that video. Try again.'` |

In skill-capabilities.ts (labels, `cardAction`, placeholders only; never `when`):

| Key | Field | After |
|---|---|---|
| remix | cardAction | `Adapt a video` |
| account | cardAction | `Read my account` |
| explore | label | `Which niche or account should I scan? Leave it empty to use your niche.` |
| explore | cardAction | `Scan a niche` |
| explore | placeholder | `fitness coaches, @creator` |
| read | cardAction | `Test on my audience` |
| predict | cardAction | `Predict an outcome` |
| profile | cardAction | `Read a person` |
| (video test) | cardAction | `Test a video` |

Then `grep -nE "—|→" src/components/thread/input-request-block.tsx src/lib/tools/skill-capabilities.ts | grep -vE "^\S+:[0-9]+:\s*(//|\*|/\*|\{/\*)"` lists only comments and `when` strings.

- [ ] **Step 3: Tests.** `git grep -nE "Scan it →|Scan the niche →|Adapt a video →|Read my account →|Run this past my audience →|Predict an outcome →|Read a person →|Test a video →|Adapt it →|Read it →|Read them →|Predict it →|Test it →|See the full breakdown →|leave it blank to pull|Pulled —|Adapted —|Predicted —|Tested —|Read —" -- src` and update each test and the /dev/cards copy to the new strings (the label in `dev/cards/page.tsx` becomes the new explore label). A test asserting a card action ends in "→" (if any) now asserts it has none. Run each touched suite alone → PASS.

### Task 6: proof

- [ ] **Step 1: Guards, one at a time:** `src/components/__tests__/type-scale.test.ts` (same failures as main only), `src/app/__tests__/next-look-dark-weights.test.ts` (or `git grep -l "dark-weights" -- src`), `reading/__tests__/reskin-matte.test.ts`, `src/app/__tests__/design-token-drift.test.ts`, the settings-next suites.
- [ ] **Step 2:** `pnpm exec tsc --noEmit -p .` clean; `pnpm lint` on touched files.
- [ ] **Step 3: Captures** (dev server `pnpm exec next dev -H 127.0.0.1 --port 3041`, check the port first; sign in via `/login` → password → the e2e account from project memory `e2e-auth-state-is-dead.md`): every `/dev/wall?state=…` at 1440×900 and 393×852, dark, `animations: 'disabled'`, clipped to the dialog/sheet; before = `~/.playwright-mcp/popups-before/`; the Explore card on `/dev/cards`. Put the desktop wall beside Claude's "Delete session?" (scratch crop) and compare size, radius, type, buttons. Stop the dev server after.
