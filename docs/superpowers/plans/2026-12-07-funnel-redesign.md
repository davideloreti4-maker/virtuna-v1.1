# The $1 funnel, in the app from the first tap — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A visitor taps "Try Attila for $1", lands in the app (Discover) blurred under question cards, sees a precomputed teaser for their niche, pays $1, saves their account with an email code, gives their handle, and gets their latest post tested on their own audience.

**Architecture:** One server setting (`FUNNEL_V2` = off / preview / on) carried to the browser by a `funnel_v2` cookie that `src/proxy.ts` sets. Pure decision code in `src/lib/funnel-next/` (which card, which tiles, which words); one client component `FunnelCards` mounted on `/feed` over `DiscoverNext`; a `niche_teasers` table filled once by a script; a Postgres function that moves a paid anonymous plan to an account. Everything else reuses what exists: anonymous sessions, the white Whop checkout, the webhook grant, the audience build stream, Test by link.

**Tech Stack:** Next.js 16 (App Router, `src/proxy.ts`), React 19, TypeScript, Tailwind v4 (new look: `next:` variant, semantic tokens), Supabase (`@supabase/ssr`, Postgres, RLS), `@radix-ui/react-dialog`, Whop Elements (`@whop/elements-react` 1.10.0), Vitest (+ happy-dom pragma), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-07-funnel-redesign-design.md` (approved by the owner 2026-12-07).

## Global Constraints

- New look only. With `FUNNEL_V2=off` today's flow is byte-identical: `/start`, the landing buttons, the checkout's `/home` and `/settings` returns, `/feed` without cards.
- Never change an existing `@theme` value. In new-look code write `shadow-[var(--shadow-float)]`, never `shadow-float`.
- No accent colour on any button; primary actions use `Button` variant `primary` (ink under the new look). Inter only.
- Any blur is a React inline style (`backdropFilter` + `WebkitBackdropFilter`): Lightning CSS strips `backdrop-filter` from classes.
- The checkout stays the white Whop form (`checkout-modal.tsx` look unchanged).
- Prices and trial terms only from `TRIAL` in `src/lib/pricing.ts` / `price-words.ts` (`$1`, 3 days). Never type a price or "3 days".
- Every number a card shows comes from data (counts from `niche_teasers`, the teaser sentence from the stored Test via `audienceOf` + `pastOpening`). `src/lib/funnel-next/words.ts` holds no digit.
- Tests exercise real behaviour; mocks only at I/O boundaries (network, Supabase client, Whop). Run vitest as `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <path>` (Node 25; PR #603 unmerged). Typecheck with `node node_modules/typescript/bin/tsc --noEmit -p .`.
- `.githooks/post-commit` pushes every commit: run `git fetch -q origin && git rev-parse origin/main` before each commit and rebase first if `main` moved. Work on branch `feat/funnel-v2` cut from `origin/main`.
- Merging deploys to production: never merge without the owner's word.
- The database is shared by dev and prod. Migrations are applied by pasting the file into the Supabase SQL editor (`supabase db push` is unsafe here), each one only on the owner's word.
- Paid runs (Apify, engine) only on the owner's word: the precompute script runs `--dry-run` first, then `--niche <key>`, then `--all`.
- Sub-agents: Opus only.
- Never name `.env.local` in a shell command from a worktree. Scripts and e2e that need real env run through `/Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh` (it sources trunk's env file itself).

## File structure

| File | Responsibility |
|---|---|
| `src/lib/funnel-next/switch.ts` | `FUNNEL_V2` modes, the cookie rule, server and client "is it on" checks (pure) |
| `src/lib/funnel-next/proxy-cookie.ts` | Sets / clears the `funnel_v2` cookie on a proxy response |
| `src/lib/funnel-next/use-funnel-on.ts` | Client hook: the cookie says on / off / not known yet |
| `src/lib/funnel-next/server-switch.ts` | Server: `isFunnelOn()` from env + request cookie |
| `src/lib/funnel-next/step.ts` | `funnelStep(facts)`: which card to show (pure) |
| `src/lib/funnel-next/answers.ts` | The visitor's answers (platform, niche, feed seen) in localStorage |
| `src/lib/funnel-next/whop-return.ts` | Reads Whop's `payment` / `status` on the return address, strips them |
| `src/lib/funnel-next/in-app.ts` | TikTok / Instagram / Facebook in-app browser detection |
| `src/lib/funnel-next/tiles.ts` | Which niches get a tile, their counts, covers and teaser video (pure) |
| `src/lib/funnel-next/teaser-words.ts` | The teaser sentence from a stored Test |
| `src/lib/funnel-next/words.ts` | Every card's words (no digits) |
| `src/lib/funnel-next/teasers.ts` | Server read of `niche_teasers` |
| `src/lib/funnel-next/facts.ts` | Server facts: anonymous, plan, audience, first result, Whop email |
| `src/lib/funnel-next/claim-code.ts` | Card 7: save the account with an email code |
| `src/lib/funnel-next/first-test.ts` | Card 9: thread + audience + Test of a link |
| `src/components/funnel-next/funnel-cards.tsx` | The blurred overlay and the card switch |
| `src/components/funnel-next/cards/*.tsx` | One file per card |
| `src/app/api/funnel/state/route.ts` | GET server facts |
| `src/app/api/funnel/restore/route.ts` | POST: move a paid anonymous plan to the signed-in account |
| `src/app/api/funnel/niche-audience/route.ts` | POST: copy a niche's precomputed audience to the buyer |
| `supabase/migrations/20261208090000_funnel_v2.sql` | `niche_teasers`, `user_subscriptions.whop_email`, `move_paid_anonymous_plan` |
| `supabase/checks/20261208_funnel_v2_check.sql` | Rolled-back transaction that proves the migration on the real schema |
| `scripts/precompute-niche-teasers.ts` | Fills `niche_teasers` (dry run / one niche / all) |
| `e2e/funnel-v2.spec.ts` | Playwright on a production build |

Modified: `src/proxy.ts`, `src/app/(app)/feed/page.tsx`, `src/app/api/whop/checkout/route.ts` (+ test), `src/components/app/checkout-modal.tsx`, `src/app/api/webhooks/whop/route.ts` (+ test), `src/lib/paywall/open.ts`, `src/lib/onboarding/claim-account.ts`, `src/components/marketing/attila/start-link.tsx` (+ test), `src/components/marketing/attila/price-words.ts` (+ test), `src/app/(funnel)/start/page.tsx`, `e2e/playwright.config.ts`.

**Depends on the Instagram parity work (session "Instagram parity across the platform", its PR1).** Agreed
interfaces, 2026-12-07: the personal build takes `platform: "instagram"` on the same `POST /api/audiences/calibrate`
stream; `parseHandle(raw)` in `src/lib/platform/video-link.ts`; `GET /api/account-posts/latest?platform=tiktok|instagram`
→ `{ url, coverUrl, postedAt }` or 404 `{ error: "no_posts" }` (server helper `getLatestPost(supabase, userId, platform)`
in `src/lib/account-metrics/latest-post.ts`); `POST /api/analyze` with `{ input_mode: "video_url", video_url }`
(TikTok or Instagram, read from the link; `tiktok_url` stays accepted). **Execution order: Tasks 1–9, 11, 12, then
Task 10 once PR1 is on `main`, then 13.** Before Task 10, `git fetch` and check those four exist on `origin/main`
(`git cat-file -e origin/main:src/lib/account-metrics/latest-post.ts`); if they differ, ask that session, do not guess.

**Deviation from the spec, for the owner's eye:** the spec blurs "the page container". The sidebar lives outside `<main>`, so the plan blurs with one full-screen overlay carrying an inline `backdrop-filter` instead (same look, sidebar included). The precompute's "all niches" run needs an explicit `--all` flag instead of "no flag", so a bare run never spends money.

---

### Task 1: The `FUNNEL_V2` switch and its cookie

**Files:**
- Create: `src/lib/funnel-next/switch.ts`, `src/lib/funnel-next/proxy-cookie.ts`, `src/lib/funnel-next/use-funnel-on.ts`, `src/lib/funnel-next/server-switch.ts`
- Modify: `src/proxy.ts`
- Test: `src/lib/funnel-next/__tests__/switch.test.ts`, `src/lib/funnel-next/__tests__/proxy-cookie.test.ts`

**Interfaces:**
- Produces: `type FunnelMode = "off" | "preview" | "on"`; `FUNNEL_COOKIE = "funnel_v2"`; `funnelModeOf(raw: string | undefined): FunnelMode`; `cookieAction(mode, param: string | null, hasCookie: boolean): "set" | "clear" | "keep"`; `funnelOnFor(mode, cookieValue: string | undefined): boolean`; `cookieSaysOn(cookie: string): boolean`; `applyFunnelCookie(request: NextRequest, response: NextResponse): NextResponse`; `useFunnelOn(): boolean | null`; `isFunnelOn(): Promise<boolean>`.

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-next/__tests__/switch.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { FUNNEL_COOKIE, cookieAction, cookieSaysOn, funnelModeOf, funnelOnFor } from "../switch";

describe("funnelModeOf", () => {
  it("reads on and preview, anything else is off", () => {
    expect(funnelModeOf("on")).toBe("on");
    expect(funnelModeOf("preview")).toBe("preview");
    expect(funnelModeOf(undefined)).toBe("off");
    expect(funnelModeOf("true")).toBe("off");
    expect(funnelModeOf("ON")).toBe("off");
  });
});

describe("cookieAction", () => {
  it("off clears a cookie left from before and sets none", () => {
    expect(cookieAction("off", "v2", true)).toBe("clear");
    expect(cookieAction("off", "v2", false)).toBe("keep");
  });
  it("on sets the cookie for every browser once", () => {
    expect(cookieAction("on", null, false)).toBe("set");
    expect(cookieAction("on", null, true)).toBe("keep");
  });
  it("preview sets it only for ?funnel=v2", () => {
    expect(cookieAction("preview", "v2", false)).toBe("set");
    expect(cookieAction("preview", null, false)).toBe("keep");
    expect(cookieAction("preview", "1", false)).toBe("keep");
    expect(cookieAction("preview", null, true)).toBe("keep");
  });
});

describe("funnelOnFor", () => {
  it("on is on for everyone, preview only with the cookie, off never", () => {
    expect(funnelOnFor("on", undefined)).toBe(true);
    expect(funnelOnFor("preview", "1")).toBe(true);
    expect(funnelOnFor("preview", undefined)).toBe(false);
    expect(funnelOnFor("off", "1")).toBe(false);
  });
});

describe("cookieSaysOn", () => {
  it("finds the cookie among others, exactly", () => {
    expect(cookieSaysOn(`a=1; ${FUNNEL_COOKIE}=1; b=2`)).toBe(true);
    expect(cookieSaysOn(`${FUNNEL_COOKIE}=1`)).toBe(true);
    expect(cookieSaysOn(`x${FUNNEL_COOKIE}=1`)).toBe(false);
    expect(cookieSaysOn(`${FUNNEL_COOKIE}=0`)).toBe(false);
    expect(cookieSaysOn("")).toBe(false);
  });
});
```

`src/lib/funnel-next/__tests__/proxy-cookie.test.ts`:
```ts
/** @vitest-environment node */
import { afterEach, describe, expect, it } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { applyFunnelCookie } from "../proxy-cookie";

const at = (path: string, cookie?: string) =>
  new NextRequest(`https://attilalabs.com${path}`, cookie ? { headers: { cookie } } : undefined);

afterEach(() => {
  delete process.env.FUNNEL_V2;
});

describe("applyFunnelCookie", () => {
  it("preview: /?funnel=v2 sets a readable cookie for 30 days", () => {
    process.env.FUNNEL_V2 = "preview";
    const res = applyFunnelCookie(at("/?funnel=v2"), NextResponse.next());
    const c = res.cookies.get("funnel_v2");
    expect(c?.value).toBe("1");
    expect(c?.httpOnly).toBe(false);
    expect(c?.maxAge).toBe(60 * 60 * 24 * 30);
    expect(c?.path).toBe("/");
  });
  it("preview: a plain visit sets nothing", () => {
    process.env.FUNNEL_V2 = "preview";
    const res = applyFunnelCookie(at("/"), NextResponse.next());
    expect(res.cookies.get("funnel_v2")).toBeUndefined();
  });
  it("off: an old cookie is cleared", () => {
    process.env.FUNNEL_V2 = "off";
    const res = applyFunnelCookie(at("/", "funnel_v2=1"), NextResponse.next());
    expect(res.cookies.get("funnel_v2")?.value).toBe("");
  });
  it("keeps a redirect a redirect", () => {
    process.env.FUNNEL_V2 = "on";
    const redirect = NextResponse.redirect("https://attilalabs.com/login");
    const res = applyFunnelCookie(at("/home"), redirect);
    expect(res.status).toBe(307);
    expect(res.cookies.get("funnel_v2")?.value).toBe("1");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next/__tests__/switch.test.ts src/lib/funnel-next/__tests__/proxy-cookie.test.ts`
Expected: FAIL, "Failed to resolve import ../switch" / "../proxy-cookie".

- [ ] **Step 3: Implement**

`src/lib/funnel-next/switch.ts`:
```ts
/**
 * The new funnel's switch (spec 2026-12-07 §2). `FUNNEL_V2` is a server setting: `off` (today's flow),
 * `preview` (only a browser that opened `/?funnel=v2`), `on` (everyone). The proxy carries the answer to the
 * browser in the `funnel_v2` cookie, readable by client code (StartLink, the terms line). Pure.
 */
export type FunnelMode = "off" | "preview" | "on";

export const FUNNEL_COOKIE = "funnel_v2";
/** `/?funnel=v2` opts a browser in while the mode is `preview`. */
export const FUNNEL_PREVIEW_PARAM = "v2";
export const FUNNEL_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

export function funnelModeOf(raw: string | undefined): FunnelMode {
  return raw === "on" || raw === "preview" ? raw : "off";
}

/** What the proxy does with the cookie on a response. */
export function cookieAction(mode: FunnelMode, param: string | null, hasCookie: boolean): "set" | "clear" | "keep" {
  if (mode === "off") return hasCookie ? "clear" : "keep";
  if (mode === "on") return hasCookie ? "keep" : "set";
  return param === FUNNEL_PREVIEW_PARAM && !hasCookie ? "set" : "keep";
}

/** The server's answer for one request. */
export function funnelOnFor(mode: FunnelMode, cookieValue: string | undefined): boolean {
  if (mode === "on") return true;
  return mode === "preview" && cookieValue === "1";
}

const ON = new RegExp(`(?:^|;\\s*)${FUNNEL_COOKIE}=1(?:;|$)`);

/** The browser's answer, from `document.cookie`. */
export function cookieSaysOn(cookie: string): boolean {
  return ON.test(cookie);
}
```

`src/lib/funnel-next/proxy-cookie.ts`:
```ts
import type { NextRequest, NextResponse } from "next/server";
import { FUNNEL_COOKIE, FUNNEL_COOKIE_MAX_AGE, cookieAction, funnelModeOf } from "./switch";

/** Sets or clears `funnel_v2` on whatever response the proxy built (a pass-through or a redirect). */
export function applyFunnelCookie(request: NextRequest, response: NextResponse): NextResponse {
  const action = cookieAction(
    funnelModeOf(process.env.FUNNEL_V2),
    request.nextUrl.searchParams.get("funnel"),
    request.cookies.has(FUNNEL_COOKIE),
  );
  if (action === "set") {
    response.cookies.set({
      name: FUNNEL_COOKIE,
      value: "1",
      path: "/",
      sameSite: "lax",
      secure: true,
      httpOnly: false,
      maxAge: FUNNEL_COOKIE_MAX_AGE,
    });
  } else if (action === "clear") {
    response.cookies.set({ name: FUNNEL_COOKIE, value: "", path: "/", maxAge: 0 });
  }
  return response;
}
```

`src/lib/funnel-next/use-funnel-on.ts`:
```ts
"use client";
import { useSyncExternalStore } from "react";
import { cookieSaysOn } from "./switch";

const stay = () => () => {};

/** On / off once the page runs; null while server-rendering (render nothing that depends on it then). */
export function useFunnelOn(): boolean | null {
  return useSyncExternalStore<boolean | null>(stay, () => cookieSaysOn(document.cookie), () => null);
}
```

`src/lib/funnel-next/server-switch.ts`:
```ts
import "server-only";
import { cookies } from "next/headers";
import { FUNNEL_COOKIE, funnelModeOf, funnelOnFor } from "./switch";

export async function isFunnelOn(): Promise<boolean> {
  const store = await cookies();
  return funnelOnFor(funnelModeOf(process.env.FUNNEL_V2), store.get(FUNNEL_COOKIE)?.value);
}
```

`src/proxy.ts` — replace the body of `proxy`:
```ts
import { type NextRequest } from "next/server";
import { applyFunnelCookie } from "@/lib/funnel-next/proxy-cookie";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return applyFunnelCookie(request, await updateSession(request));
}
```
(Keep `export const config` exactly as it is.)

- [ ] **Step 4: Run the tests, the existing proxy/middleware suites, and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next src/lib/supabase/__tests__`
Expected: all PASS.
Run: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/funnel-next src/proxy.ts
git commit -m "feat(funnel): FUNNEL_V2 switch carried by a funnel_v2 cookie (off / preview / on)"
```

---

### Task 2: Which card shows (`funnelStep`), the kept answers, Whop's return

**Files:**
- Create: `src/lib/funnel-next/step.ts`, `src/lib/funnel-next/answers.ts`, `src/lib/funnel-next/whop-return.ts`
- Test: `src/lib/funnel-next/__tests__/step.test.ts`, `__tests__/answers.test.ts`, `__tests__/whop-return.test.ts`

**Interfaces:**
- Produces:
  - `type FunnelPlatform = "tiktok" | "instagram"`; `interface FunnelAnswers { platform?: FunnelPlatform; niche?: string; feedSeen?: true; buildStartedAt?: number }`
  - `type WhopStatus = "succeeded" | "failed" | "canceled"`
  - `interface FunnelFacts { anonymous: boolean; hasPlan: boolean; hasAudience: boolean; firstResultId: string | null; entered: boolean; answers: FunnelAnswers; returned: WhopStatus | null }`
  - `type FunnelCard = "platform" | "niche" | "feed" | "teaser" | "account" | "handle" | "result" | "none"`; `interface FunnelView { card: FunnelCard; notice: "payment-failed" | null }`; `funnelStep(f: FunnelFacts): FunnelView`
  - `FUNNEL_ANSWERS_KEY = "attila.funnel.v1"`; `readAnswers(store: Pick<Storage, "getItem">): FunnelAnswers`; `writeAnswers(store: Pick<Storage, "getItem" | "setItem">, patch: FunnelAnswers): FunnelAnswers`; `clearAnswers(store: Pick<Storage, "removeItem">): void`
  - `whopReturnOf(params: URLSearchParams): { status: WhopStatus | null; paymentId: string | null }`; `addressWithoutReturn(url: URL): string`
  - `FUNNEL_RETURN_PATH = "/feed?funnel=paid"`

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-next/__tests__/step.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { funnelStep, type FunnelFacts } from "../step";

const fresh: FunnelFacts = {
  anonymous: true,
  hasPlan: false,
  hasAudience: false,
  firstResultId: null,
  entered: true,
  answers: {},
  returned: null,
};
const card = (f: Partial<FunnelFacts>) => funnelStep({ ...fresh, ...f }).card;

describe("funnelStep: before paying", () => {
  it("asks platform, then niche, then shows the feed, then the teaser", () => {
    expect(card({})).toBe("platform");
    expect(card({ answers: { platform: "tiktok" } })).toBe("niche");
    expect(card({ answers: { platform: "tiktok", niche: "comedy" } })).toBe("feed");
    expect(card({ answers: { platform: "tiktok", niche: "comedy", feedSeen: true } })).toBe("teaser");
  });
  it("a failed or cancelled payment returns to the teaser with a notice", () => {
    const done = { platform: "tiktok" as const, niche: "comedy", feedSeen: true as const };
    expect(funnelStep({ ...fresh, answers: done, returned: "failed" })).toEqual({ card: "teaser", notice: "payment-failed" });
    expect(funnelStep({ ...fresh, answers: done, returned: "canceled" })).toEqual({ card: "teaser", notice: "payment-failed" });
  });
});

describe("funnelStep: after paying", () => {
  it("an anonymous buyer saves the account first, even before the webhook lands", () => {
    expect(card({ hasPlan: true })).toBe("account");
    expect(card({ returned: "succeeded" })).toBe("account");
  });
  it("a saved buyer gives the handle, then the first Test runs", () => {
    const started = { answers: { platform: "tiktok" as const, niche: "comedy", feedSeen: true as const } };
    expect(card({ ...started, anonymous: false, hasPlan: true })).toBe("handle");
    expect(card({ ...started, anonymous: false, hasPlan: true, hasAudience: true })).toBe("result");
    expect(card({ ...started, anonymous: false, hasPlan: true, hasAudience: true, firstResultId: "abc" })).toBe("none");
  });
});

describe("funnelStep: who never sees cards", () => {
  it("a signed-in visitor who never started the funnel", () => {
    expect(card({ anonymous: false, entered: false })).toBe("none");
  });
  it("a signed-in visitor with a plan who did not come through the funnel", () => {
    expect(card({ anonymous: false, hasPlan: true, entered: true })).toBe("none");
  });
  it("anyone whose first result exists", () => {
    expect(card({ firstResultId: "abc" })).toBe("none");
  });
});
```

`src/lib/funnel-next/__tests__/answers.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { FUNNEL_ANSWERS_KEY, clearAnswers, readAnswers, writeAnswers } from "../answers";

function memory(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe("answers", () => {
  it("reads nothing as empty answers", () => {
    expect(readAnswers(memory())).toEqual({});
  });
  it("merges a patch and keeps it", () => {
    const s = memory();
    writeAnswers(s, { platform: "tiktok" });
    expect(writeAnswers(s, { niche: "comedy" })).toEqual({ platform: "tiktok", niche: "comedy" });
    expect(readAnswers(s)).toEqual({ platform: "tiktok", niche: "comedy" });
  });
  it("drops what is not an answer", () => {
    const s = memory({ [FUNNEL_ANSWERS_KEY]: JSON.stringify({ platform: "youtube", niche: 4, feedSeen: "yes", extra: 1 }) });
    expect(readAnswers(s)).toEqual({});
  });
  it("survives broken JSON", () => {
    expect(readAnswers(memory({ [FUNNEL_ANSWERS_KEY]: "{" }))).toEqual({});
  });
  it("keeps when the build started (card 8 resumes a running build)", () => {
    const s = memory();
    expect(writeAnswers(s, { buildStartedAt: 1765100000000 })).toEqual({ buildStartedAt: 1765100000000 });
    expect(readAnswers(memory({ [FUNNEL_ANSWERS_KEY]: JSON.stringify({ buildStartedAt: "soon" }) }))).toEqual({});
  });
  it("clears", () => {
    const s = memory();
    writeAnswers(s, { platform: "instagram" });
    clearAnswers(s);
    expect(readAnswers(s)).toEqual({});
  });
});
```

`src/lib/funnel-next/__tests__/whop-return.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { addressWithoutReturn, whopReturnOf } from "../whop-return";

describe("whopReturnOf", () => {
  it("reads Whop's status and payment", () => {
    expect(whopReturnOf(new URLSearchParams("funnel=paid&payment=pay_1&status=succeeded"))).toEqual({ status: "succeeded", paymentId: "pay_1" });
    expect(whopReturnOf(new URLSearchParams("status=failed")).status).toBe("failed");
    expect(whopReturnOf(new URLSearchParams("status=canceled")).status).toBe("canceled");
  });
  it("anything else is no return", () => {
    expect(whopReturnOf(new URLSearchParams("status=paid"))).toEqual({ status: null, paymentId: null });
    expect(whopReturnOf(new URLSearchParams(""))).toEqual({ status: null, paymentId: null });
  });
});

describe("addressWithoutReturn", () => {
  it("drops payment and status, keeps the funnel and the niche", () => {
    const u = new URL("https://attilalabs.com/feed?funnel=paid&niche=comedy&payment=pay_1&status=succeeded");
    expect(addressWithoutReturn(u)).toBe("/feed?funnel=1&niche=comedy");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next/__tests__/step.test.ts src/lib/funnel-next/__tests__/answers.test.ts src/lib/funnel-next/__tests__/whop-return.test.ts`
Expected: FAIL, unresolved imports.

- [ ] **Step 3: Implement**

`src/lib/funnel-next/step.ts`:
```ts
/** Which card the funnel shows (spec §1). Pure: facts in, one card out. */
export type FunnelPlatform = "tiktok" | "instagram";
export interface FunnelAnswers {
  platform?: FunnelPlatform;
  niche?: string;
  feedSeen?: true;
  /** When card 8 started the audience build (ms since epoch): a return mid-build waits instead of asking again. */
  buildStartedAt?: number;
}
export type WhopStatus = "succeeded" | "failed" | "canceled";

export interface FunnelFacts {
  anonymous: boolean;
  /** A paid plan or a running trial on this user. */
  hasPlan: boolean;
  /** Any audience of their own (built or copied). */
  hasAudience: boolean;
  firstResultId: string | null;
  /** The address carried `?funnel=` (the landing button or Whop's return). */
  entered: boolean;
  answers: FunnelAnswers;
  /** Whop's `status` on the return address, read once. */
  returned: WhopStatus | null;
}

export type FunnelCard = "platform" | "niche" | "feed" | "teaser" | "account" | "handle" | "result" | "none";
export interface FunnelView {
  card: FunnelCard;
  notice: "payment-failed" | null;
}

const NONE: FunnelView = { card: "none", notice: null };

export function funnelStep(f: FunnelFacts): FunnelView {
  const started = f.anonymous || f.answers.niche !== undefined;
  if (!started && !f.entered) return NONE;
  if (f.firstResultId) return NONE;
  // A member who did not come through the funnel never gets its cards.
  if (!f.anonymous && f.hasPlan && f.answers.niche === undefined) return NONE;

  if (f.hasPlan || f.returned === "succeeded") {
    if (f.anonymous) return { card: "account", notice: null };
    if (!f.hasAudience) return { card: "handle", notice: null };
    return { card: "result", notice: null };
  }

  const notice = f.returned === "failed" || f.returned === "canceled" ? "payment-failed" : null;
  if (!f.answers.platform) return { card: "platform", notice };
  if (!f.answers.niche) return { card: "niche", notice };
  if (!f.answers.feedSeen) return { card: "feed", notice };
  return { card: "teaser", notice };
}
```

`src/lib/funnel-next/answers.ts`:
```ts
import type { FunnelAnswers } from "./step";

/** The visitor's answers, kept in this browser across reloads and the Whop round-trip (not per user:
 *  they must survive the anonymous → account switch). */
export const FUNNEL_ANSWERS_KEY = "attila.funnel.v1";

function clean(raw: unknown): FunnelAnswers {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: FunnelAnswers = {};
  if (r.platform === "tiktok" || r.platform === "instagram") out.platform = r.platform;
  if (typeof r.niche === "string" && /^[a-z0-9-]{1,40}$/.test(r.niche)) out.niche = r.niche;
  if (r.feedSeen === true) out.feedSeen = true;
  if (typeof r.buildStartedAt === "number" && Number.isFinite(r.buildStartedAt)) out.buildStartedAt = r.buildStartedAt;
  return out;
}

export function readAnswers(store: Pick<Storage, "getItem">): FunnelAnswers {
  try {
    return clean(JSON.parse(store.getItem(FUNNEL_ANSWERS_KEY) ?? "null"));
  } catch {
    return {};
  }
}

export function writeAnswers(store: Pick<Storage, "getItem" | "setItem">, patch: FunnelAnswers): FunnelAnswers {
  const next = clean({ ...readAnswers(store), ...patch });
  store.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify(next));
  return next;
}

export function clearAnswers(store: Pick<Storage, "removeItem">): void {
  store.removeItem(FUNNEL_ANSWERS_KEY);
}
```

`src/lib/funnel-next/whop-return.ts`:
```ts
import type { WhopStatus } from "./step";

/** Where Whop sends the funnel's buyer back (the checkout configuration's redirect_url and the element's
 *  returnUrl). Whop appends `payment` and `status`. */
export const FUNNEL_RETURN_PATH = "/feed?funnel=paid";

const STATUSES: readonly WhopStatus[] = ["succeeded", "failed", "canceled"];

export function whopReturnOf(params: URLSearchParams): { status: WhopStatus | null; paymentId: string | null } {
  const status = params.get("status");
  if (!STATUSES.includes(status as WhopStatus)) return { status: null, paymentId: null };
  return { status: status as WhopStatus, paymentId: params.get("payment") };
}

/** The address with Whop's marks gone, so a reload does not read the return twice. */
export function addressWithoutReturn(url: URL): string {
  const kept = [...new URLSearchParams(url.search)].filter(([k]) => k !== "payment" && k !== "status" && k !== "funnel");
  return `${url.pathname}?${new URLSearchParams([["funnel", "1"], ...kept]).toString()}`;
}
```

- [ ] **Step 4: Run the tests**

Run: same command as Step 2. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/funnel-next
git commit -m "feat(funnel): funnelStep, kept answers, Whop return reader"
```

---

### Task 3: Niche tiles (pure)

**Files:**
- Create: `src/lib/funnel-next/tiles.ts`
- Test: `src/lib/funnel-next/__tests__/tiles.test.ts`

**Interfaces:**
- Consumes: `nicheKeyOf`, `nicheLabel` (`src/lib/discover-next/niches.ts`); `basisOf`, `timesLabel` (`src/lib/multiple-words.ts`).
- Produces: `interface TeardownRow { id: string; platform: string | null; video_url: string | null; cover_url: string | null; niche: string | null; views: number | null; outlier_multiplier: number | null; baseline_label: string | null }`; `interface TileCover { teardownId: string; coverUrl: string; badge: string }`; `interface Tile { niche: string; label: string; count: number; covers: TileCover[]; teaser: TeardownRow; sort: number }`; `SOMETHING_ELSE = "something-else"`; `OUTLIER_MIN = 2`; `TILE_MIN = 6`; `COVERS_PER_TILE = 8`; `isOutlier(row: TeardownRow, ownHost: string): boolean`; `pickTiles(rows: TeardownRow[], ownHost: string): Tile[]`.

- [ ] **Step 1: Write the failing test**

`src/lib/funnel-next/__tests__/tiles.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { COVERS_PER_TILE, SOMETHING_ELSE, isOutlier, pickTiles, type TeardownRow } from "../tiles";

const HOST = "abc.supabase.co";
let n = 0;
function row(p: Partial<TeardownRow>): TeardownRow {
  n += 1;
  return {
    id: `t${n}`,
    platform: "tiktok",
    video_url: `https://www.tiktok.com/@a/video/${n}`,
    cover_url: `https://${HOST}/storage/v1/object/public/covers/${n}.jpg`,
    niche: "comedy",
    views: 1000 * n,
    outlier_multiplier: 5,
    baseline_label: "vs followers",
    ...p,
  };
}

describe("isOutlier", () => {
  it("needs 2x or more on the creator's own numbers, with a cover in our bucket", () => {
    expect(isOutlier(row({}), HOST)).toBe(true);
    expect(isOutlier(row({ baseline_label: "vs their usual views", outlier_multiplier: 2 }), HOST)).toBe(true);
    expect(isOutlier(row({ outlier_multiplier: 1.9 }), HOST)).toBe(false);
    expect(isOutlier(row({ baseline_label: "vs niche" }), HOST)).toBe(false);
    expect(isOutlier(row({ baseline_label: null }), HOST)).toBe(false);
    expect(isOutlier(row({ cover_url: "https://p16-sign.tiktokcdn-us.com/x.jpg" }), HOST)).toBe(false);
  });
});

describe("pickTiles", () => {
  it("gives a niche with six outliers a tile; the rest fall into Something else", () => {
    const rows = [
      ...Array.from({ length: 6 }, () => row({ niche: "comedy" })),
      ...Array.from({ length: 2 }, () => row({ niche: "travel" })),
    ];
    const tiles = pickTiles(rows, HOST);
    expect(tiles.map((t) => t.niche)).toEqual(["comedy", SOMETHING_ELSE]);
    expect(tiles[0]!.count).toBe(6);
    expect(tiles[1]!.count).toBe(8);
  });
  it("counts comedy-entertainment as comedy (Discover's SAME_AS)", () => {
    const rows = [
      ...Array.from({ length: 3 }, () => row({ niche: "comedy" })),
      ...Array.from({ length: 3 }, () => row({ niche: "comedy-entertainment" })),
    ];
    expect(pickTiles(rows, HOST)[0]).toMatchObject({ niche: "comedy", label: "Comedy", count: 6 });
  });
  it("orders tiles by count, keeps at most eight covers, strongest first, with Discover's badge", () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, i) => row({ niche: "business", outlier_multiplier: 3 + i })),
      ...Array.from({ length: 6 }, () => row({ niche: "comedy" })),
    ];
    const [first] = pickTiles(rows, HOST);
    expect(first!.niche).toBe("business");
    expect(first!.covers).toHaveLength(COVERS_PER_TILE);
    expect(first!.covers[0]!.badge).toBe("12×");
  });
  it("teaser = the TikTok outlier with the highest multiple", () => {
    const rows = [
      ...Array.from({ length: 5 }, () => row({ niche: "food", outlier_multiplier: 4 })),
      row({ niche: "food", outlier_multiplier: 40, platform: "instagram" }),
      row({ niche: "food", outlier_multiplier: 9, id: "best-tiktok" }),
    ];
    expect(pickTiles(rows, HOST)[0]!.teaser.id).toBe("best-tiktok");
  });
  it("a tile with no TikTok outlier takes the most viewed TikTok row with a stored cover", () => {
    const rows = [
      ...Array.from({ length: 6 }, () => row({ niche: "beauty-fashion", platform: "instagram" })),
      row({ niche: "beauty-fashion", baseline_label: "vs niche", views: 9_000_000, id: "fallback" }),
    ];
    expect(pickTiles(rows, HOST)[0]!.teaser.id).toBe("fallback");
  });
  it("drops a tile that has no TikTok video at all; its outliers still count in Something else", () => {
    const rows = [
      ...Array.from({ length: 6 }, () => row({ niche: "art-design", platform: "instagram" })),
      row({ niche: "travel" }),
    ];
    const tiles = pickTiles(rows, HOST);
    expect(tiles.map((t) => t.niche)).toEqual([SOMETHING_ELSE]);
    expect(tiles[0]!.count).toBe(7);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next/__tests__/tiles.test.ts`
Expected: FAIL, unresolved import.

- [ ] **Step 3: Implement**

`src/lib/funnel-next/tiles.ts`:
```ts
import { nicheKeyOf, nicheLabel } from "@/lib/discover-next/niches";
import { basisOf, timesLabel } from "@/lib/multiple-words";

/** One library row, as the precompute reads it (`outlier_teardowns`). */
export interface TeardownRow {
  id: string;
  platform: string | null;
  video_url: string | null;
  cover_url: string | null;
  niche: string | null;
  views: number | null;
  outlier_multiplier: number | null;
  baseline_label: string | null;
}
export interface TileCover {
  teardownId: string;
  coverUrl: string;
  /** Discover's badge words for the multiple ("12×"). */
  badge: string;
}
export interface Tile {
  niche: string;
  label: string;
  count: number;
  covers: TileCover[];
  teaser: TeardownRow;
  sort: number;
}

export const SOMETHING_ELSE = "something-else";
export const SOMETHING_ELSE_LABEL = "Something else";
/** An outlier did at least this multiple of its creator's own numbers (spec §1, Niche tiles). */
export const OUTLIER_MIN = 2;
/** A niche needs this many outliers for its own tile. */
export const TILE_MIN = 6;
export const COVERS_PER_TILE = 8;

function storedIn(url: string | null, ownHost: string): boolean {
  if (!url) return false;
  try {
    return new URL(url).host === ownHost;
  } catch {
    return false;
  }
}

/** ≥2× on a basis that names the creator's own numbers ("their average" / "their followers"), cover stored. */
export function isOutlier(row: TeardownRow, ownHost: string): boolean {
  return (
    basisOf(row.baseline_label) !== null &&
    (row.outlier_multiplier ?? 0) >= OUTLIER_MIN &&
    storedIn(row.cover_url, ownHost)
  );
}

const byMultiple = (a: TeardownRow, b: TeardownRow) => (b.outlier_multiplier ?? 0) - (a.outlier_multiplier ?? 0);
const byViews = (a: TeardownRow, b: TeardownRow) => (b.views ?? 0) - (a.views ?? 0);
const isTikTok = (r: TeardownRow) => r.platform === "tiktok" && !!r.video_url;

function teaserOf(outliers: TeardownRow[], all: TeardownRow[], ownHost: string): TeardownRow | null {
  const best = outliers.filter(isTikTok).sort(byMultiple)[0];
  if (best) return best;
  return all.filter((r) => isTikTok(r) && storedIn(r.cover_url, ownHost)).sort(byViews)[0] ?? null;
}

function tileOf(niche: string, label: string, outliers: TeardownRow[], all: TeardownRow[], ownHost: string): Omit<Tile, "sort"> | null {
  const teaser = teaserOf(outliers, all, ownHost);
  if (!teaser) return null;
  const covers = [...outliers].sort(byMultiple).slice(0, COVERS_PER_TILE).map((r) => ({
    teardownId: r.id,
    coverUrl: r.cover_url!,
    badge: timesLabel(r.outlier_multiplier!),
  }));
  return { niche, label, count: outliers.length, covers, teaser };
}

export function pickTiles(rows: TeardownRow[], ownHost: string): Tile[] {
  const byNiche = new Map<string, TeardownRow[]>();
  for (const r of rows) {
    const key = nicheKeyOf(r.niche) ?? "other";
    byNiche.set(key, [...(byNiche.get(key) ?? []), r]);
  }
  const tiles: Omit<Tile, "sort">[] = [];
  for (const [key, group] of byNiche) {
    const outliers = group.filter((r) => isOutlier(r, ownHost));
    if (key === "other" || outliers.length < TILE_MIN) continue;
    const tile = tileOf(key, nicheLabel(key), outliers, group, ownHost);
    if (tile) tiles.push(tile);
  }
  tiles.sort((a, b) => b.count - a.count);
  // "Something else" shows the whole library (spec §1): every outlier, the overall top TikTok video.
  const allOutliers = rows.filter((r) => isOutlier(r, ownHost));
  const other = tileOf(SOMETHING_ELSE, SOMETHING_ELSE_LABEL, allOutliers, rows, ownHost);
  const ordered = other ? [...tiles, other] : tiles;
  return ordered.map((t, i) => ({ ...t, sort: i }));
}
```

- [ ] **Step 4: Run the test** — Expected: PASS. If `timesLabel(12)` prints differently from `"12×"`, read `src/lib/multiple-words.ts:34` and set the test's expected badge to what `timesLabel` returns for 12 (the badge must be Discover's own words).

- [ ] **Step 5: Commit**

```bash
git add src/lib/funnel-next/tiles.ts src/lib/funnel-next/__tests__/tiles.test.ts
git commit -m "feat(funnel): niche tiles from the library (>=2x on the creator's own numbers, stored covers)"
```

---

### Task 4: Words and the teaser sentence

**Files:**
- Create: `src/lib/funnel-next/words.ts`, `src/lib/funnel-next/teaser-words.ts`
- Test: `src/lib/funnel-next/__tests__/words.test.ts`, `__tests__/teaser-words.test.ts`

**Interfaces:**
- Consumes: `audienceOf` (`src/lib/result/curve.ts`), `pastOpening`, `VIEWERS`, `OPENING_S`, `formatCount` (`src/lib/result/count.ts`), `ResultRow` (`src/lib/result/types.ts`), `TRIAL` (`src/lib/pricing.ts`).
- Produces: `FUNNEL_WORDS` (shape below); `feedLine(count: number, label: string): string`; `teaserLine(row: ResultRow): string | null`; `teaserAction(): string`.

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-next/__tests__/words.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { FUNNEL_WORDS } from "../words";

function leaves(v: unknown, path = "FUNNEL_WORDS"): [string, string][] {
  if (typeof v === "string") return [[path, v]];
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => leaves(x, `${path}.${k}`));
  return [];
}

describe("FUNNEL_WORDS", () => {
  it("holds no typed number: every number on a card comes from data", () => {
    const typed = leaves(FUNNEL_WORDS).filter(([, s]) => /\d/.test(s));
    expect(typed).toEqual([]);
  });
});
```

`src/lib/funnel-next/__tests__/teaser-words.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { audienceOf } from "@/lib/result/curve";
import { VIEWERS, pastOpening } from "@/lib/result/count";
import type { ResultRow } from "@/lib/result/types";
import opening from "@/lib/result/__tests__/fixtures/opening.json";
import ending from "@/lib/result/__tests__/fixtures/ending.json";
import { feedLine, teaserLine } from "../teaser-words";

describe("teaserLine", () => {
  it("counts who left by 0:03 from the stored Test, nothing typed", () => {
    for (const fixture of [opening, ending]) {
      const row = fixture as unknown as ResultRow;
      const left = VIEWERS - pastOpening(audienceOf(row)!);
      expect(teaserLine(row)).toBe(`${left.toLocaleString("en-US")} of 1,000 viewers left by 0:03`);
    }
  });
  it("says nothing for a row without a simulated audience", () => {
    expect(teaserLine({ id: "x", heatmap: null } as ResultRow)).toBeNull();
  });
});

describe("feedLine", () => {
  it("prints the count and the niche", () => {
    expect(feedLine(104, "Content creation")).toBe("104 outliers in Content creation");
    expect(feedLine(1, "Food")).toBe("1 outlier in Food");
  });
});
```
If `opening.json` / `ending.json` hold no stored audience (`audienceOf` returns null), use the fixture `count.test.ts` builds its `modelOf` from and say which in the commit message.

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next/__tests__/words.test.ts src/lib/funnel-next/__tests__/teaser-words.test.ts`
Expected: FAIL, unresolved imports.

- [ ] **Step 3: Implement**

`src/lib/funnel-next/words.ts`:
```ts
/**
 * Every word the funnel's cards say (spec §1). No digit may appear here (words.test.ts): counts, prices and
 * the teaser sentence are built from data by functions in teaser-words.ts.
 */
export const FUNNEL_WORDS = {
  dialogTitle: "Set up Attila",
  platform: { title: "Where do you post?", tiktok: "TikTok", instagram: "Instagram", alreadyPaid: "Already paid? Sign in" },
  niche: { title: "Your niche", hint: "We'll show you what's working in it." },
  feed: { title: "Your feed is ready", next: "Next" },
  teaser: {
    title: "Your niche's top video, played to its audience",
    paymentFailed: "The payment didn't go through. Nothing was charged.",
  },
  account: {
    title: "Save your account",
    lead: "Your trial is on. Save it to this email so you never lose it.",
    restoreLead: "Sign in with the email you paid with. Your trial moves to that account.",
    email: "Email",
    send: "Send code",
    code: "The code from your email",
    save: "Save",
    resend: "Send again",
    otherEmail: "Use a different email",
    google: "Continue with Google",
    taken: "This email already has an account. We sent a code to sign in, and your trial moves there.",
    targetHasPlan: "That account already has a plan, so your new trial stays on this one.",
    failed: "That didn't work. Check the code and try again.",
  },
  handle: {
    title: "Your handle",
    tiktok: "Your TikTok handle",
    instagram: "Your Instagram handle",
    go: "Build my audience",
    unlocking: "Unlocking your trial…",
    stillBuilding: "Still building your audience. This takes about two minutes.",
    invalid: "That doesn't look like a handle. Type it as it shows on your profile.",
    stillUnlocking: "Payment received. Your trial is still on its way; this page keeps checking.",
    unreadable: "We couldn't read that account. It may be private, or have no posts yet.",
    fallbackLead: "You can still test today, on an audience built for your niche:",
    upload: "Upload your latest video",
    topVideo: "Test my niche's top video instead",
  },
  result: { title: "Testing your latest post", running: "Playing it to your audience…", failed: "The Test didn't finish.", retry: "Try again" },
} as const;
```

`src/lib/funnel-next/teaser-words.ts`:
```ts
import { TRIAL } from "@/lib/pricing";
import { audienceOf } from "@/lib/result/curve";
import { OPENING_S, VIEWERS, formatCount, pastOpening } from "@/lib/result/count";
import type { ResultRow } from "@/lib/result/types";

const clock = (s: number) => `0:${String(s).padStart(2, "0")}`;

/** "334 of 1,000 viewers left by 0:03", from the stored Test only; null without a simulated audience. */
export function teaserLine(row: ResultRow): string | null {
  const audience = audienceOf(row);
  if (!audience) return null;
  const left = VIEWERS - pastOpening(audience);
  return `${formatCount(left)} of ${formatCount(VIEWERS)} viewers left by ${clock(OPENING_S)}`;
}

/** Card 4's line. */
export function feedLine(count: number, label: string): string {
  return `${formatCount(count)} ${count === 1 ? "outlier" : "outliers"} in ${label}`;
}

/** Card 5's button, in the price's words. */
export function teaserAction(): string {
  return `See it for your audience — ${TRIAL.price}`;
}
```

- [ ] **Step 4: Run the tests** — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/funnel-next
git commit -m "feat(funnel): card words with no typed numbers; teaser sentence from the stored Test"
```

---

### Task 5: Database: `niche_teasers`, the Whop buyer email, the plan move

**Files:**
- Create: `supabase/migrations/20261208090000_funnel_v2.sql`, `supabase/checks/20261208_funnel_v2_check.sql`, `src/lib/funnel-next/teasers.ts`
- Test: `src/lib/funnel-next/__tests__/teasers.test.ts`

**Interfaces:**
- Produces: table `public.niche_teasers`; column `public.user_subscriptions.whop_email text`; function `public.move_paid_anonymous_plan(p_to uuid, p_email text) returns text` ('moved' | 'none' | 'target-has-plan'), executable by `service_role` only; `interface NicheTeaser { niche: string; label: string; outlierCount: number; covers: TileCover[]; teaser: { teardownId: string; coverUrl: string; videoUrl: string }; result: ResultRow; sort: number }`; `teaserOfRow(row: NicheTeaserRow): NicheTeaser`; `getNicheTeasers(supabase: SupabaseClient): Promise<NicheTeaser[]>`.

- [ ] **Step 1: Write the migration**

`supabase/migrations/20261208090000_funnel_v2.sql`:
```sql
-- The $1 funnel in the app (spec docs/superpowers/specs/2026-12-07-funnel-redesign-design.md).

-- 1. One precomputed teaser per niche tile (+ 'something-else'). Filled by scripts/precompute-niche-teasers.ts.
create table if not exists public.niche_teasers (
  niche text primary key check (niche ~ '^[a-z0-9-]{1,40}$'),
  label text not null,
  outlier_count integer not null check (outlier_count >= 0),
  covers jsonb not null,
  teaser_teardown_id uuid not null,
  teaser_cover_url text not null,
  teaser_video_url text not null,
  result jsonb not null,
  audience jsonb not null,
  sort integer not null,
  engine_version text not null,
  computed_at timestamptz not null default now()
);
alter table public.niche_teasers enable row level security;
drop policy if exists "niche_teasers are readable by anyone" on public.niche_teasers;
create policy "niche_teasers are readable by anyone"
  on public.niche_teasers for select to anon, authenticated using (true);
-- No insert/update/delete policy: only the service role writes.

-- 2. Whop's buyer email on the grant (the webhook writes it).
alter table public.user_subscriptions add column if not exists whop_email text;
create index if not exists user_subscriptions_whop_email_idx on public.user_subscriptions (lower(whop_email));

-- 3. Move a paid plan from an unclaimed anonymous user to the signed-in account whose email paid for it.
create or replace function public.move_paid_anonymous_plan(p_to uuid, p_email text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  src public.user_subscriptions%rowtype;
  dst public.user_subscriptions%rowtype;
begin
  if p_to is null or p_email is null or length(trim(p_email)) = 0 then
    return 'none';
  end if;

  select s.* into src
    from public.user_subscriptions s
    join auth.users u on u.id = s.user_id
   where u.is_anonymous
     and s.user_id <> p_to
     and lower(s.whop_email) = lower(trim(p_email))
     and s.status = 'active'
     and s.virtuna_tier <> 'free'
   order by s.updated_at desc
   limit 1
   for update of s;
  if not found then
    return 'none';
  end if;

  select * into dst from public.user_subscriptions where user_id = p_to for update;
  if found then
    if dst.status = 'active' and dst.virtuna_tier <> 'free' then
      return 'target-has-plan';
    end if;
    delete from public.user_subscriptions where id = dst.id;
  end if;

  update public.user_subscriptions set user_id = p_to, updated_at = now() where id = src.id;
  return 'moved';
end;
$$;
revoke all on function public.move_paid_anonymous_plan(uuid, text) from public, anon, authenticated;
grant execute on function public.move_paid_anonymous_plan(uuid, text) to service_role;
```

- [ ] **Step 2: Write the rolled-back check**

`supabase/checks/20261208_funnel_v2_check.sql`:
```sql
-- Proves 20261208090000_funnel_v2.sql on the real schema. Everything is rolled back.
begin;

insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values
  ('00000000-0000-4000-8000-0000000000a1', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-0000000000b1', 'authenticated', 'authenticated', 'buyer@example.com', false, now(), now()),
  ('00000000-0000-4000-8000-0000000000c1', 'authenticated', 'authenticated', 'member@example.com', false, now(), now());

insert into public.user_subscriptions (user_id, virtuna_tier, status, is_trial, whop_email)
values
  ('00000000-0000-4000-8000-0000000000a1', 'starter', 'active', true, 'Buyer@Example.com'),
  ('00000000-0000-4000-8000-0000000000c1', 'pro', 'active', false, 'member@example.com');

do $$
begin
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000c1', 'buyer@example.com') = 'target-has-plan',
    'an account with a plan keeps it';
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000b1', 'nobody@example.com') = 'none',
    'no matching purchase';
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000b1', ' BUYER@example.com ') = 'moved',
    'case and spaces do not matter';
  assert (select user_id from public.user_subscriptions where whop_email = 'Buyer@Example.com')
    = '00000000-0000-4000-8000-0000000000b1', 'the row moved';
  assert public.move_paid_anonymous_plan('00000000-0000-4000-8000-0000000000b1', 'buyer@example.com') = 'none',
    'a moved plan is not moved twice';
end $$;

insert into public.niche_teasers (niche, label, outlier_count, covers, teaser_teardown_id, teaser_cover_url,
  teaser_video_url, result, audience, sort, engine_version)
values ('comedy', 'Comedy', 80, '[]', gen_random_uuid(), 'https://x/c.jpg', 'https://www.tiktok.com/@a/video/1',
  '{}', '{}', 0, 'check');
set local role anon;
do $$ begin assert (select count(*) from public.niche_teasers where niche = 'comedy') = 1, 'anon can read'; end $$;
reset role;

rollback;
```

- [ ] **Step 3: Get the owner's word, then apply**

Ask the owner: "Apply `supabase/migrations/20261208090000_funnel_v2.sql` to the shared database (adds a table, a nullable column, a function; changes no existing row)?" Only on yes: paste the migration into `https://supabase.com/dashboard/project/qyxvxleheckijapurisj/sql/new` and run it (or `mcp__supabase__apply_migration` with name `funnel_v2`). Then run the check file the same way (or `mcp__supabase__execute_sql`).
Expected: the check finishes with `ROLLBACK` and no `assert` error. If `insert into auth.users` fails on a NOT NULL column, add that column with a constant value to the three fixture rows and rerun; never weaken an `assert`.

- [ ] **Step 4: Write the failing test for the read**

`src/lib/funnel-next/__tests__/teasers.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { teaserOfRow } from "../teasers";

describe("teaserOfRow", () => {
  it("maps a stored row to what the cards read, without the audience", () => {
    const t = teaserOfRow({
      niche: "comedy",
      label: "Comedy",
      outlier_count: 80,
      covers: [{ teardownId: "a", coverUrl: "https://x/a.jpg", badge: "38×" }],
      teaser_teardown_id: "b",
      teaser_cover_url: "https://x/b.jpg",
      teaser_video_url: "https://www.tiktok.com/@a/video/1",
      result: { id: "teaser-comedy", heatmap: null },
      sort: 0,
    });
    expect(t).toEqual({
      niche: "comedy",
      label: "Comedy",
      outlierCount: 80,
      covers: [{ teardownId: "a", coverUrl: "https://x/a.jpg", badge: "38×" }],
      teaser: { teardownId: "b", coverUrl: "https://x/b.jpg", videoUrl: "https://www.tiktok.com/@a/video/1" },
      result: { id: "teaser-comedy", heatmap: null },
      sort: 0,
    });
    expect("audience" in t).toBe(false);
  });
});
```

- [ ] **Step 5: Implement**

`src/lib/funnel-next/teasers.ts`:
```ts
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResultRow } from "@/lib/result/types";
import type { TileCover } from "./tiles";

/** What the cards read. The niche audience stays on the server (niche-audience route). */
export interface NicheTeaser {
  niche: string;
  label: string;
  outlierCount: number;
  covers: TileCover[];
  teaser: { teardownId: string; coverUrl: string; videoUrl: string };
  result: ResultRow;
  sort: number;
}

export interface NicheTeaserRow {
  niche: string;
  label: string;
  outlier_count: number;
  covers: TileCover[];
  teaser_teardown_id: string;
  teaser_cover_url: string;
  teaser_video_url: string;
  result: ResultRow;
  sort: number;
}

const COLUMNS = "niche, label, outlier_count, covers, teaser_teardown_id, teaser_cover_url, teaser_video_url, result, sort";

export function teaserOfRow(r: NicheTeaserRow): NicheTeaser {
  return {
    niche: r.niche,
    label: r.label,
    outlierCount: r.outlier_count,
    covers: r.covers,
    teaser: { teardownId: r.teaser_teardown_id, coverUrl: r.teaser_cover_url, videoUrl: r.teaser_video_url },
    result: r.result,
    sort: r.sort,
  };
}

export async function getNicheTeasers(supabase: SupabaseClient): Promise<NicheTeaser[]> {
  const { data, error } = await supabase.from("niche_teasers").select(COLUMNS).order("sort");
  if (error) {
    console.error("[funnel] niche_teasers read failed", error);
    return [];
  }
  return (data as NicheTeaserRow[]).map(teaserOfRow);
}
```

- [ ] **Step 6: Run the test and tsc** — Expected: PASS; tsc exit 0.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20261208090000_funnel_v2.sql supabase/checks/20261208_funnel_v2_check.sql src/lib/funnel-next
git commit -m "feat(funnel): niche_teasers, Whop buyer email, move_paid_anonymous_plan (+ rolled-back check)"
```

---

### Task 6: The precompute script

**Files:**
- Create: `scripts/precompute-niche-teasers.ts`

**Interfaces:**
- Consumes: `pickTiles`, `TeardownRow`, `Tile` (Task 3); `teaserLine` (Task 4); `calibrateFromScrape` (`src/lib/audience/calibration.ts:261`); `resolvePack` (`src/lib/engine/packs/index.ts:24`); `AnalysisInput` (`src/lib/engine/types.ts`).
- Produces: rows in `niche_teasers`.

- [ ] **Step 1: Write the script**

`scripts/precompute-niche-teasers.ts`:
```ts
/**
 * Fills niche_teasers (spec §1 card 5): per tile, a niche audience built from a description and one real Test
 * of the tile's teaser video on it. Paid (Apify + engine): run only on the owner's word.
 *
 *   /Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh npx tsx scripts/precompute-niche-teasers.ts --dry-run
 *   … --niche comedy
 *   … --all
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { register } from "tsconfig-paths";

const tsconfig = JSON.parse(readFileSync(resolve(__dirname, "../tsconfig.json"), "utf8"));
register({ baseUrl: resolve(__dirname, ".."), paths: tsconfig.compilerOptions.paths });

import { createClient } from "@supabase/supabase-js";

const DESCRIPTIONS: Record<string, string> = {
  "content-creation": "Creators who post about making content: filming, editing, growth tactics and the creator life.",
  comedy: "Short comedy: sketches, skits, relatable bits and characters people send to friends.",
  business: "Business and entrepreneurship: founders, side hustles, selling, marketing and money lessons.",
  "self-improvement": "Self-improvement: discipline, mindset, habits, productivity and becoming a better version of yourself.",
  "health-fitness": "Fitness and health: workouts, gym progress, nutrition and body transformation.",
  tech: "Tech: gadgets, apps, AI tools, setups and how-to tips for everyday technology.",
  "relationships-family": "Relationships and family: couples, parenting, dating and family life moments.",
  "education-science": "Education and science: explainers, facts, history and learning something new in a minute.",
  lifestyle: "Lifestyle: day-in-the-life, routines, home, aesthetics and everyday moments.",
  "art-design": "Art and design: drawing, painting, crafts, design process and creative work.",
  "beauty-fashion": "Beauty and fashion: makeup, skincare, outfits, hauls and style tips.",
  food: "Food: recipes, cooking, eating out, food reviews and kitchen hacks.",
  "something-else": "A broad short-form audience on TikTok and Instagram Reels across every popular niche.",
};

type Mode = { kind: "dry" } | { kind: "one"; niche: string } | { kind: "all" };
function modeOf(argv: string[]): Mode | null {
  if (argv.includes("--dry-run")) return { kind: "dry" };
  const i = argv.indexOf("--niche");
  if (i >= 0 && argv[i + 1]) return { kind: "one", niche: argv[i + 1]! };
  if (argv.includes("--all")) return { kind: "all" };
  return null;
}

async function main() {
  const mode = modeOf(process.argv.slice(2));
  if (!mode) {
    console.log("usage: --dry-run | --niche <key> | --all");
    process.exit(2);
  }
  const { pickTiles } = await import("../src/lib/funnel-next/tiles");
  const { teaserLine } = await import("../src/lib/funnel-next/teaser-words");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

  const { data: rows, error } = await db
    .from("outlier_teardowns")
    .select("id, platform, video_url, cover_url, niche, views, outlier_multiplier, baseline_label")
    .eq("status", "extracted")
    .order("id")
    .limit(5000);
  if (error) throw error;
  // Postgres numeric/bigint arrive as strings from PostgREST: make them numbers, or badges and order break.
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const typed = (rows ?? []).map((r) => ({ ...r, outlier_multiplier: num(r.outlier_multiplier), views: num(r.views) }));
  const tiles = pickTiles(typed, new URL(url).host);

  console.table(
    tiles.map((t) => ({ niche: t.niche, count: t.count, covers: t.covers.length, teaser: t.teaser.video_url, x: t.teaser.outlier_multiplier })),
  );
  const missing = tiles.filter((t) => !DESCRIPTIONS[t.niche]).map((t) => t.niche);
  if (missing.length) throw new Error(`no description for: ${missing.join(", ")}`);

  if (mode.kind === "dry") {
    const { data: recent } = await db
      .from("analysis_results")
      .select("cost_cents")
      .eq("input_mode", "tiktok_url")
      .not("cost_cents", "is", null)
      .order("created_at", { ascending: false })
      .limit(50);
    const cents = (recent ?? []).map((r) => Number(r.cost_cents)).sort((a, b) => a - b);
    const median = cents.length ? cents[Math.floor(cents.length / 2)]! : NaN;
    console.log(`${tiles.length} tiles. Engine per Test, median of the last ${cents.length}: ${median.toFixed(2)} cents.`);
    console.log(`Tests: ~${((median * tiles.length) / 100).toFixed(2)} USD. Each niche audience adds one Apify search + its LLM calls (measured on the first --niche run).`);
    return;
  }

  const chosen = mode.kind === "one" ? tiles.filter((t) => t.niche === mode.niche) : tiles;
  if (chosen.length === 0) throw new Error(`no tile "${(mode as { niche: string }).niche}"`);

  const { calibrateFromScrape } = await import("../src/lib/audience/calibration");
  const { resolvePack } = await import("../src/lib/engine/packs");
  const pack = resolvePack("socials");

  for (const tile of chosen) {
    const started = Date.now();
    const built = await calibrateFromScrape({
      type: "target",
      platform: "custom",
      goalIntent: "grow",
      name: `${tile.label} audience`,
      description: DESCRIPTIONS[tile.niche]!,
    });
    if (!("audience" in built) || !built.audience) throw new Error(`${tile.niche}: audience build failed: ${JSON.stringify(built).slice(0, 300)}`);

    const input = { input_mode: "tiktok_url", tiktok_url: tile.teaser.video_url!, content_type: "video", mode: "score" } as const;
    const pipeline = await pack.run(input as never, { requestId: `teaser-${tile.niche}`, bypassCache: true, audience: { ...built.audience, id: `teaser-${tile.niche}` } as never });
    const result = await pack.scoring.run(pipeline, undefined);
    const row = { id: `teaser-${tile.niche}`, heatmap: result.heatmap ?? null, engine_version: result.engine_version ?? null };
    const line = teaserLine(row as never);
    if (!line) throw new Error(`${tile.niche}: the Test has no simulated audience, so no teaser sentence`);

    const { error: upsertError } = await db.from("niche_teasers").upsert({
      niche: tile.niche,
      label: tile.label,
      outlier_count: tile.count,
      covers: tile.covers,
      teaser_teardown_id: tile.teaser.id,
      teaser_cover_url: tile.teaser.cover_url!,
      teaser_video_url: tile.teaser.video_url!,
      result: row,
      audience: built.audience,
      sort: tile.sort,
      engine_version: String(result.engine_version ?? "unknown"),
      computed_at: new Date().toISOString(),
    });
    if (upsertError) throw upsertError;
    console.log(`${tile.niche}: "${line}" · engine ${result.cost_cents ?? "?"} cents · ${Math.round((Date.now() - started) / 1000)} s`);
  }
  // Remove tiles that no longer qualify, only after a full run.
  if (mode.kind === "all") {
    const keep = tiles.map((t) => t.niche);
    const { error: pruneError } = await db.from("niche_teasers").delete().not("niche", "in", `(${keep.join(",")})`);
    if (pruneError) throw pruneError;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
```

- [ ] **Step 2: Typecheck** — `node node_modules/typescript/bin/tsc --noEmit -p .` Expected: exit 0. If `PredictionResult` has no `engine_version`, read it from `pipeline` (find the field with `grep -n engine_version src/lib/engine/types.ts`) and keep the column filled.

- [ ] **Step 3: Dry run (free)**

Run: `/Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh npx tsx scripts/precompute-niche-teasers.ts --dry-run`
Expected: a table of ~13 tiles matching the spec's measured counts (Content creation ~104 … Food ~6, plus something-else) and a USD estimate. Show the owner the table and the estimate.

- [ ] **Step 4: One niche, on the owner's word**

Ask: "Run the teaser for one niche (comedy) — about <estimate> + one Apify search?" On yes:
Run: `/Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh npx tsx scripts/precompute-niche-teasers.ts --niche comedy`
Expected: `comedy: "N of 1,000 viewers left by 0:03" · engine X cents · T s`. Check the row: `select niche, outlier_count, jsonb_array_length(covers), result->'heatmap' is not null from niche_teasers;` Show the owner the sentence and cost.

- [ ] **Step 5: All niches, on the owner's word** — `… --all`. Expected: one line per tile, no error.

- [ ] **Step 6: Commit**

```bash
git add scripts/precompute-niche-teasers.ts
git commit -m "feat(funnel): precompute-niche-teasers script (dry run, one niche, all)"
```

---

### Task 7: Checkout returns to the funnel; the webhook keeps the buyer email; the plan move route

**Files:**
- Modify: `src/app/api/whop/checkout/route.ts:37-38, 134-149`, `src/components/app/checkout-modal.tsx`, `src/app/api/webhooks/whop/route.ts:61-72, 239-254`
- Create: `src/app/api/funnel/restore/route.ts`
- Test: `src/app/api/whop/checkout/__tests__/route.test.ts`, `src/app/api/webhooks/whop/__tests__/` (the existing upsert test file), `src/app/api/funnel/restore/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `FUNNEL_RETURN_PATH` (Task 2); `move_paid_anonymous_plan` (Task 5); `csrfGuard` (`src/lib/http/csrf-guard`); `createClient` (`@/lib/supabase/server`); `createServiceClient` (`@/lib/supabase/service`).
- Produces: checkout body `funnel: "v2"` → `redirect_url = <APP_URL>/feed?funnel=paid`; `CheckoutModal` prop `returnUrl?: string` (passed to `<Checkout returnUrl>`) and `funnel?: boolean | "v2"`; `buyerEmailOf(data: WhopWebhookData): string | null`; `POST /api/funnel/restore` → `{ outcome: "moved" | "none" | "target-has-plan" }`.

- [ ] **Step 1: Find where Whop puts the buyer's email (measure, don't guess)**

Ask the owner to open Whop → Developer → Webhooks → the `attilalabs.com/api/webhooks/whop` endpoint → one delivery of the 2026-12-07 purchases, and paste its JSON with the email replaced by `buyer@example.com`. Save it as `src/app/api/webhooks/whop/__tests__/fixtures/delivery-2026-12-07.json`. Find the path to `buyer@example.com` in it (e.g. `data.user.email`).
If the delivery holds no email: stop and tell the owner; the email then has to come from Whop's API by `data.user_id`, which needs its own small design note before Step 4.

- [ ] **Step 2: Write the failing tests**

In `src/app/api/whop/checkout/__tests__/route.test.ts`, next to the existing "redirect_url" cases, add (reuse that file's existing request helper and its captured-`fetch` body helper, the same ones the `funnel === true` case uses):
```ts
it("funnel v2: Whop returns the buyer to the funnel page", async () => {
  const body = await whopBodyFor({ planId: "starter", trial: true, funnel: "v2" });
  expect(body.redirect_url).toBe("http://localhost:3000/feed?funnel=paid");
});
it("the old funnel and a plain checkout keep their returns", async () => {
  expect((await whopBodyFor({ planId: "starter", trial: true, funnel: true })).redirect_url).toBe("http://localhost:3000/home?checkout=success");
  expect((await whopBodyFor({ planId: "starter", trial: true })).redirect_url).toBe("http://localhost:3000/settings?tab=billing&checkout=success");
});
```
(`whopBodyFor` = the helper in that file that posts to the route and returns the JSON body sent to Whop; if it is named differently, use its name.)

In the webhook's test file, add a case that posts the Step 1 fixture (signed the way that file's other cases sign) and asserts the upsert carried `whop_email: "buyer@example.com"`; and a case whose payload has no email asserting the upsert has no `whop_email` key (an old value is never wiped).

Also add the re-keying cases (review of Task 5: after `move_paid_anonymous_plan`, the membership's row belongs to the account, but every later Whop event still carries the anonymous `supabase_user_id` in its metadata):
- a `went_valid` (renewal) whose metadata names anonymous user A, while a row with `whop_membership_id = data.id` belongs to account B: the write lands on B's row (`user_id` B), and no second row is created for A;
- a `went_invalid` (cancel/refund) in the same situation updates B's row;
- with no row holding that membership, the metadata user id is used exactly as today.
Use the same Supabase stub the file already uses; extend it so the membership lookup is answered.

`src/app/api/funnel/restore/__tests__/route.test.ts`:
```ts
/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";

let user: { id: string; email: string | null; is_anonymous: boolean } | null = null;
const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ rpc }) }));

import { POST } from "../route";

const req = () =>
  new Request("https://attilalabs.com/api/funnel/restore", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://attilalabs.com" },
    body: "{}",
  });

beforeEach(() => {
  user = null;
  rpc.mockReset();
});

describe("POST /api/funnel/restore", () => {
  it("refuses an anonymous or signed-out caller", async () => {
    expect((await POST(req())).status).toBe(401);
    user = { id: "u", email: null, is_anonymous: true };
    expect((await POST(req())).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("moves by the caller's own verified email, never one from the body", async () => {
    user = { id: "u1", email: "buyer@example.com", is_anonymous: false };
    rpc.mockResolvedValue({ data: "moved", error: null });
    const res = await POST(req());
    expect(rpc).toHaveBeenCalledWith("move_paid_anonymous_plan", { p_to: "u1", p_email: "buyer@example.com" });
    expect(await res.json()).toEqual({ outcome: "moved" });
  });
  it("a database error is a 500, not a silent 'none'", async () => {
    user = { id: "u1", email: "buyer@example.com", is_anonymous: false };
    rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect((await POST(req())).status).toBe(500);
  });
});
```
If `csrfGuard` needs other headers, copy the request headers from `src/app/api/threads/new/__tests__` (the threads route uses the same guard).

- [ ] **Step 3: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/whop src/app/api/webhooks/whop src/app/api/funnel`
Expected: the new cases FAIL.

- [ ] **Step 4: Implement**

`src/app/api/whop/checkout/route.ts` — replace the `redirect_url` expression:
```ts
            redirect_url: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}${
              funnel === "v2"
                ? FUNNEL_RETURN_PATH
                : funnel === true
                  ? "/home?checkout=success"
                  : "/settings?tab=billing&checkout=success"
            }`,
```
and add `import { FUNNEL_RETURN_PATH } from "@/lib/funnel-next/whop-return";`. Keep the comment block above it; add one line: `// funnel "v2" (the in-app funnel, spec 2026-12-07): back to /feed, whose cards read Whop's status.`

`src/components/app/checkout-modal.tsx`:
- In the props interface change `funnel?: boolean;` to `funnel?: boolean | "v2";` and add:
```ts
  /**
   * Where Whop sends the tab once the payment is done (and after an off-site bank step, with `payment` and
   * `status`). Only the in-app funnel sets it; without it the buyer stays on this page.
   */
  returnUrl?: string;
```
- Pass it down: `function WhopCheckout({ …, returnUrl }: {…; returnUrl?: string })` and on the element `<Checkout checkoutConfiguration={sessionId} returnUrl={returnUrl} onComplete={…}>`. Forward `returnUrl` from `CheckoutModal` to `WhopCheckout`.
- Body: `body: JSON.stringify({ planId, trial, funnel })` (it already sends `funnel`; `"v2"` passes through).

`src/app/api/webhooks/whop/route.ts`:
- Add the field Step 1 found to `WhopWebhookData` (e.g. `user?: { email?: string | null } | null;`).
- Add:
```ts
/** Whop's buyer email on this event (the path measured from a real delivery, 2026-12-07); null without one. */
export function buyerEmailOf(data: WhopWebhookData): string | null {
  const email = data.user?.email; // ← the path from Step 1
  return typeof email === "string" && email.includes("@") ? email.trim() : null;
}
```
- In the upsert object add `...(buyerEmailOf(data) ? { whop_email: buyerEmailOf(data) } : {}),` after `...trialFields,`.
- Re-key by membership: add
```ts
/** The user a membership's events belong to. After a funnel plan move (move_paid_anonymous_plan) the row moved
 *  from the anonymous buyer to their account, while Whop keeps sending the anonymous id in the metadata. The row
 *  holding the membership wins; the metadata id only when no row holds it yet (the first grant). */
async function ownerOfMembership(
  supabase: ReturnType<typeof createServiceClient>,
  membershipId: string,
  metadataUserId: string,
): Promise<string> {
  const { data, error } = await supabase
    .from("user_subscriptions")
    .select("user_id")
    .eq("whop_membership_id", membershipId)
    .limit(1)
    .maybeSingle();
  if (error) console.error("[whop] membership owner lookup failed; using metadata user", error);
  return (data as { user_id: string } | null)?.user_id ?? metadataUserId;
}
```
  and in every branch that writes by user (the grant upsert and the `went_invalid` / `past_due` / cancel branches, today keyed on the metadata `supabase_user_id` near lines 183, 223-227, 271-278, 316-322), replace that id with `await ownerOfMembership(supabase, data.id, supabaseUserId)`. Read each branch first; if a branch is keyed differently, say so in the report.

`src/app/api/funnel/restore/route.ts`:
```ts
import { NextResponse } from "next/server";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Moves a paid anonymous plan to the signed-in account whose verified email paid for it (spec §3: "email
 * already registered" and "lost the in-app session"). The email is the session's, never the request's.
 *   200 { outcome: "moved" | "none" | "target-has-plan" } · 401 · 4xx via csrfGuard · 500
 */
export async function POST(request: Request): Promise<Response> {
  const guard = csrfGuard(request);
  if (guard) return guard;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.is_anonymous || !user.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { data, error } = await createServiceClient().rpc("move_paid_anonymous_plan", {
    p_to: user.id,
    p_email: user.email,
  });
  if (error) {
    console.error("[funnel/restore] move failed", error);
    return NextResponse.json({ error: "Could not move the plan." }, { status: 500 });
  }
  return NextResponse.json({ outcome: data });
}
```

- [ ] **Step 5: Run the tests and tsc** — same command as Step 3, then tsc. Expected: PASS, exit 0.

- [ ] **Step 6: Commit**

```bash
git add src/app/api/whop src/components/app/checkout-modal.tsx src/app/api/webhooks/whop src/app/api/funnel/restore
git commit -m "feat(funnel): checkout returns to /feed for funnel v2; webhook keeps the buyer email; plan move route"
```

---

### Task 8: Server facts, the overlay, cards 2–5 on `/feed`

**Files:**
- Create: `src/lib/funnel-next/facts.ts`, `src/app/api/funnel/state/route.ts`, `src/components/funnel-next/funnel-cards.tsx`, `src/components/funnel-next/cards/platform-card.tsx`, `cards/niche-card.tsx`, `cards/feed-card.tsx`, `cards/teaser-card.tsx`
- Modify: `src/app/(app)/feed/page.tsx`
- Test: `src/components/funnel-next/__tests__/funnel-cards.test.tsx`

**Interfaces:**
- Consumes: Tasks 1–5; `CheckoutModal` (Task 7); `readPickedPlan` (`src/lib/paywall/picked-plan.ts`); `browserStorage` (`src/lib/onboarding/browser-storage.ts`); `Button` (`src/components/ui/button.tsx`).
- Produces: `interface ServerFacts { anonymous: boolean; hasPlan: boolean; hasAudience: boolean; audienceId: string | null; firstResultId: string | null; whopEmail: string | null }`; `loadServerFacts(supabase: SupabaseClient, user: { id: string; is_anonymous?: boolean }): Promise<ServerFacts>`; `GET /api/funnel/state` → `ServerFacts`; `<FunnelCards facts entered teasers />`; card components each `({ … }) => JSX` as below. Task 9 and 10 add `account`, `handle`, `result` cards into the same switch.

- [ ] **Step 1: Write the failing component test**

`src/components/funnel-next/__tests__/funnel-cards.test.tsx`:
```tsx
/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import type { NicheTeaser } from "@/lib/funnel-next/teasers";
import opening from "@/lib/result/__tests__/fixtures/opening.json";

vi.mock("@/components/app/checkout-modal", () => ({
  CheckoutModal: ({ open, returnUrl }: { open: boolean; returnUrl?: string }) =>
    open ? <div role="dialog" aria-label="checkout" data-return={returnUrl} /> : null,
}));

import { FunnelCards } from "../funnel-cards";

const teasers: NicheTeaser[] = [
  { niche: "comedy", label: "Comedy", outlierCount: 80, covers: [{ teardownId: "a", coverUrl: "https://x/a.jpg", badge: "38×" }],
    teaser: { teardownId: "b", coverUrl: "https://x/b.jpg", videoUrl: "https://www.tiktok.com/@a/video/1" }, result: opening as never, sort: 0 },
  { niche: "something-else", label: "Something else", outlierCount: 400, covers: [],
    teaser: { teardownId: "c", coverUrl: "https://x/c.jpg", videoUrl: "https://www.tiktok.com/@a/video/2" }, result: opening as never, sort: 1 },
];
const facts = { anonymous: true, hasPlan: false, hasAudience: false, audienceId: null, firstResultId: null, whopEmail: null };

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/feed?funnel=1");
});
afterEach(cleanup);

describe("FunnelCards before paying", () => {
  it("walks platform → niche → feed → teaser and keeps every answer", async () => {
    render(<FunnelCards facts={facts} entered teasers={teasers} />);
    fireEvent.click(await screen.findByRole("button", { name: "TikTok" }));
    fireEvent.click(await screen.findByRole("button", { name: /Comedy/ }));
    expect(window.location.search).toContain("niche=comedy");
    expect(await screen.findByText("80 outliers in Comedy")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText(/of 1,000 viewers left by 0:03/)).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!)).toEqual({ platform: "tiktok", niche: "comedy", feedSeen: true });
  });
  it("opens the white checkout with the funnel's return address", async () => {
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ platform: "tiktok", niche: "comedy", feedSeen: true }));
    render(<FunnelCards facts={facts} entered teasers={teasers} />);
    fireEvent.click(await screen.findByRole("button", { name: /See it for your audience/ }));
    const checkout = await screen.findByRole("dialog", { name: "checkout" });
    expect(checkout.getAttribute("data-return")).toBe(`${window.location.origin}/feed?funnel=paid`);
  });
  it("a failed payment comes back to the teaser with one sentence, and the marks leave the address", async () => {
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ platform: "tiktok", niche: "comedy", feedSeen: true }));
    window.history.replaceState(null, "", "/feed?funnel=paid&payment=pay_1&status=failed");
    render(<FunnelCards facts={facts} entered teasers={teasers} />);
    expect(await screen.findByText("The payment didn't go through. Nothing was charged.")).toBeTruthy();
    expect(window.location.search).not.toContain("status=");
  });
  it("a successful return is kept, so a reload before the webhook never shows the price again", async () => {
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ platform: "tiktok", niche: "comedy", feedSeen: true }));
    window.history.replaceState(null, "", "/feed?funnel=paid&payment=pay_1&status=succeeded");
    render(<FunnelCards facts={facts} entered teasers={teasers} />);
    await waitFor(() => expect(JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!).paidAt).toEqual(expect.any(Number)));
    expect(screen.queryByRole("button", { name: /See it for your audience/ })).toBeNull();
    cleanup();
    window.history.replaceState(null, "", "/feed?funnel=1");
    render(<FunnelCards facts={facts} entered teasers={teasers} />);
    await Promise.resolve();
    expect(screen.queryByRole("button", { name: /See it for your audience/ })).toBeNull();
  });
  it("shows nothing to a member who never started", async () => {
    const { container } = render(<FunnelCards facts={{ ...facts, anonymous: false }} entered={false} teasers={teasers} />);
    await Promise.resolve();
    expect(container.innerHTML).toBe("");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
```

Use the same result fixture Task 4's `teaser-words.test.ts` settled on (one whose `audienceOf` is not null).

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/funnel-next`
Expected: FAIL, unresolved import `../funnel-cards`.

- [ ] **Step 3: Implement the server facts and the state route**

`src/lib/funnel-next/facts.ts`:
```ts
import type { SupabaseClient } from "@supabase/supabase-js";

/** What the server knows that decides the card (spec §1 "Resume"). */
export interface ServerFacts {
  anonymous: boolean;
  hasPlan: boolean;
  hasAudience: boolean;
  /** Their newest audience of their own: card 9 tests on it (also after a reload mid-Test). */
  audienceId: string | null;
  firstResultId: string | null;
  /** Whop's buyer email on this user's grant: prefills card 7. */
  whopEmail: string | null;
}

export async function loadServerFacts(
  supabase: SupabaseClient,
  user: { id: string; is_anonymous?: boolean },
): Promise<ServerFacts> {
  const [sub, audience, result] = await Promise.all([
    supabase.from("user_subscriptions").select("virtuna_tier, status, whop_email").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("audiences")
      .select("id")
      .eq("user_id", user.id)
      .eq("is_general", false)
      .order("created_at", { ascending: false })
      .limit(1),
    supabase
      .from("analysis_results")
      .select("id")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);
  for (const r of [sub, audience, result]) if (r.error) console.error("[funnel] facts read failed", r.error);
  const row = sub.data as { virtuna_tier: string; status: string; whop_email: string | null } | null;
  return {
    anonymous: user.is_anonymous === true,
    hasPlan: !!row && row.status === "active" && row.virtuna_tier !== "free",
    hasAudience: (audience.data?.length ?? 0) > 0,
    audienceId: (audience.data?.[0] as { id: string } | undefined)?.id ?? null,
    firstResultId: (result.data?.[0] as { id: string } | undefined)?.id ?? null,
    whopEmail: row?.whop_email ?? null,
  };
}
```

`src/app/api/funnel/state/route.ts`:
```ts
import { NextResponse } from "next/server";
import { loadServerFacts } from "@/lib/funnel-next/facts";
import { createClient } from "@/lib/supabase/server";

export async function GET(): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await loadServerFacts(supabase, user), { headers: { "Cache-Control": "no-store" } });
}
```

- [ ] **Step 4: Implement the overlay**

`src/components/funnel-next/funnel-cards.tsx`:
```tsx
"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useCallback, useEffect, useState, type ReactNode } from "react";

import { CheckoutModal } from "@/components/app/checkout-modal";
import { readAnswers, writeAnswers } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { funnelStep, type FunnelAnswers, type WhopStatus } from "@/lib/funnel-next/step";
import type { NicheTeaser } from "@/lib/funnel-next/teasers";
import { FUNNEL_RETURN_PATH, addressWithoutReturn, whopReturnOf } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { readPickedPlan } from "@/lib/paywall/picked-plan";

import { FeedCard } from "./cards/feed-card";
import { NicheCard } from "./cards/niche-card";
import { PlatformCard } from "./cards/platform-card";
import { TeaserCard } from "./cards/teaser-card";

/** The app behind the cards, blurred (inline: Lightning CSS strips backdrop-filter from classes). */
const SCRIM_STYLE = {
  backdropFilter: "blur(14px)",
  WebkitBackdropFilter: "blur(14px)",
} as const;

export interface FunnelCardsProps {
  facts: ServerFacts;
  /** The address carried `?funnel=`. */
  entered: boolean;
  teasers: NicheTeaser[];
}

export function FunnelCards({ facts: firstFacts, entered, teasers }: FunnelCardsProps) {
  const [facts, setFacts] = useState(firstFacts);
  const [answers, setAnswers] = useState<FunnelAnswers | null>(null);
  const [returned, setReturned] = useState<WhopStatus | null>(null);
  const [checkout, setCheckout] = useState(false);

  useEffect(() => {
    const store = browserStorage("local");
    const back = whopReturnOf(new URLSearchParams(window.location.search));
    let kept: FunnelAnswers = store ? readAnswers(store) : {};
    // Keep the success: a reload before the webhook lands must never show the price again (spec §3).
    if (back.status === "succeeded") kept = store ? writeAnswers(store, { paidAt: Date.now() }) : { ...kept, paidAt: Date.now() };
    setAnswers(kept);
    if (back.status) {
      setReturned(back.status);
      window.history.replaceState(null, "", addressWithoutReturn(new URL(window.location.href)));
    }
  }, []);

  const answer = useCallback((patch: FunnelAnswers) => {
    const store = browserStorage("local");
    setAnswers((now) => (store ? writeAnswers(store, patch) : { ...now, ...patch }));
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/funnel/state", { cache: "no-store" });
    if (res.ok) setFacts((await res.json()) as ServerFacts);
  }, []);

  if (!answers) return null;
  const view = funnelStep({ ...facts, entered, answers, returned });
  if (view.card === "none") return null;

  const pickNiche = (niche: string) => {
    answer({ niche });
    const params = new URLSearchParams(window.location.search);
    params.set("funnel", "1");
    if (niche === "something-else") params.delete("niche");
    else params.set("niche", niche);
    window.history.replaceState(null, "", `/feed?${params.toString()}`);
  };
  const tile = teasers.find((t) => t.niche === answers.niche) ?? teasers.find((t) => t.niche === "something-else") ?? null;
  const plan = readPickedPlan(browserStorage("local") ?? { getItem: () => null })?.plan ?? "starter";

  if (checkout) {
    return (
      <CheckoutModal
        open
        onClose={() => setCheckout(false)}
        onComplete={() => {
          // Paid inside the modal (Whop then also navigates to returnUrl): same as a succeeded return.
          setCheckout(false);
          setReturned("succeeded");
          answer({ paidAt: Date.now() });
        }}
        planId={plan}
        trial
        funnel="v2"
        returnUrl={`${window.location.origin}${FUNNEL_RETURN_PATH}`}
      />
    );
  }

  let card: ReactNode = null;
  if (view.card === "platform") card = <PlatformCard onPick={(platform) => answer({ platform })} />;
  else if (view.card === "niche") card = <NicheCard teasers={teasers} onPick={pickNiche} />;
  else if (view.card === "feed" && tile) card = <FeedCard tile={tile} onNext={() => answer({ feedSeen: true })} />;
  else if (view.card === "teaser" && tile)
    card = <TeaserCard tile={tile} notice={view.notice} onPay={() => setCheckout(true)} />;
  // Tasks 9 and 10 add: account, handle, result (they call `refresh` and `answer`).
  void refresh;

  return (
    <DialogPrimitive.Root open modal>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-modal-backdrop)] bg-scrim" style={SCRIM_STYLE} />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          data-funnel-card={view.card}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          className="fixed inset-x-0 bottom-0 z-[var(--z-modal)] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-t-4xl bg-float px-5 pb-[max(28px,env(safe-area-inset-bottom))] pt-6 text-foreground shadow-[var(--shadow-float)] md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[440px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-4xl md:p-6"
        >
          <DialogPrimitive.Title className="sr-only">{FUNNEL_WORDS.dialogTitle}</DialogPrimitive.Title>
          {card}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
```
(Remove the `void refresh;` line in Task 9, when the account card first uses it.)

- [ ] **Step 5: Implement cards 2–5**

`src/components/funnel-next/cards/platform-card.tsx`:
```tsx
import { Button } from "@/components/ui/button";
import type { FunnelPlatform } from "@/lib/funnel-next/step";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

export function PlatformCard({ onPick, onAlreadyPaid }: { onPick: (p: FunnelPlatform) => void; onAlreadyPaid?: () => void }) {
  const w = FUNNEL_WORDS.platform;
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title}</h2>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={() => onPick("tiktok")}>{w.tiktok}</Button>
        <Button variant="secondary" size="lg" onClick={() => onPick("instagram")}>{w.instagram}</Button>
      </div>
      {onAlreadyPaid && (
        <button type="button" className="self-center text-ui text-foreground-secondary underline" onClick={onAlreadyPaid}>
          {w.alreadyPaid}
        </button>
      )}
    </div>
  );
}
```

`src/components/funnel-next/cards/niche-card.tsx`:
```tsx
import type { NicheTeaser } from "@/lib/funnel-next/teasers";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

export function NicheCard({ teasers, onPick }: { teasers: NicheTeaser[]; onPick: (niche: string) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{FUNNEL_WORDS.niche.title}</h2>
        <p className="mt-1 text-ui text-foreground-secondary">{FUNNEL_WORDS.niche.hint}</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {teasers.map((t) => (
          <button
            key={t.niche}
            type="button"
            onClick={() => onPick(t.niche)}
            className="group relative aspect-[3/4] self-start overflow-hidden rounded-xl bg-scrim text-left"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- stored covers, same as Discover */}
            <img src={t.teaser.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-2 text-[13px] font-[600] text-white">
              {t.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
```
(`self-start` on the tile: a flex/grid item with `aspect-ratio` otherwise stretches to its row.)

`src/components/funnel-next/cards/feed-card.tsx`:
```tsx
import { Button } from "@/components/ui/button";
import type { NicheTeaser } from "@/lib/funnel-next/teasers";
import { feedLine } from "@/lib/funnel-next/teaser-words";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

export function FeedCard({ tile, onNext }: { tile: NicheTeaser; onNext: () => void }) {
  const label = tile.niche === "something-else" ? "the library" : tile.label;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{FUNNEL_WORDS.feed.title}</h2>
        <p className="mt-1 text-ui text-foreground-secondary">{feedLine(tile.outlierCount, label)}</p>
      </div>
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:px-0">
        {tile.covers.map((c) => (
          <div key={c.teardownId} className="relative aspect-[9/16] w-[88px] shrink-0 self-start overflow-hidden rounded-lg bg-scrim">
            {/* eslint-disable-next-line @next/next/no-img-element -- stored covers */}
            <img src={c.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
            {c.badge && (
              <span className="absolute left-1 top-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-[640] tabular-nums text-white">{c.badge}</span>
            )}
          </div>
        ))}
      </div>
      <Button variant="primary" size="lg" onClick={onNext}>{FUNNEL_WORDS.feed.next}</Button>
    </div>
  );
}
```

`src/components/funnel-next/cards/teaser-card.tsx`:
```tsx
import { Button } from "@/components/ui/button";
import type { NicheTeaser } from "@/lib/funnel-next/teasers";
import { teaserAction, teaserLine } from "@/lib/funnel-next/teaser-words";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

export function TeaserCard({ tile, notice, onPay }: { tile: NicheTeaser; notice: "payment-failed" | null; onPay: () => void }) {
  const line = teaserLine(tile.result);
  return (
    <div className="flex flex-col gap-4">
      {notice === "payment-failed" && (
        <p role="status" className="text-ui text-foreground-secondary">{FUNNEL_WORDS.teaser.paymentFailed}</p>
      )}
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{FUNNEL_WORDS.teaser.title}</h2>
      <div className="flex items-center gap-3">
        <div className="relative aspect-[9/16] w-[72px] shrink-0 self-start overflow-hidden rounded-lg bg-scrim">
          {/* eslint-disable-next-line @next/next/no-img-element -- stored cover */}
          <img src={tile.teaser.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
        </div>
        {line && <p className="text-[17px] font-[600] tabular-nums">{line}</p>}
      </div>
      <Button variant="primary" size="xl" onClick={onPay}>{teaserAction()}</Button>
    </div>
  );
}
```

- [ ] **Step 6: Mount on `/feed`**

`src/app/(app)/feed/page.tsx`:
- Widen the props: `searchParams: Promise<{ tab?: string; guide?: string; funnel?: string }>`.
- Add imports:
```ts
import { FunnelCards } from "@/components/funnel-next/funnel-cards";
import { loadServerFacts } from "@/lib/funnel-next/facts";
import { isFunnelOn } from "@/lib/funnel-next/server-switch";
import { getNicheTeasers } from "@/lib/funnel-next/teasers";
```
- Replace the new-look return (lines ~60-63) with:
```tsx
    const hub = nextHub(supabase, { userId: user.id, guide: guide === "1" });
    if (!(await isFunnelOn())) return hub;
    const [facts, teasers] = await Promise.all([loadServerFacts(supabase, user), getNicheTeasers(supabase)]);
    return (
      <>
        {hub}
        <FunnelCards facts={facts} entered={funnel !== undefined} teasers={teasers} />
      </>
    );
```
(destructure `funnel` from `await searchParams` next to `tab` and `guide`). If `nextHub` is `async`, `await` it as the current code does.

- [ ] **Step 7: Run the component test, the feed tests and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/funnel-next src/app/\(app\)/feed src/lib/funnel-next`
Expected: PASS. Then tsc exit 0.

- [ ] **Step 8: Commit**

```bash
git add src/lib/funnel-next src/app/api/funnel/state src/components/funnel-next src/app/\(app\)/feed/page.tsx
git commit -m "feat(funnel): blurred card overlay on /feed with platform, niche, feed and teaser cards"
```

---

### Task 9: Card 7, save the account with an email code

**Files:**
- Create: `src/lib/funnel-next/in-app.ts`, `src/lib/funnel-next/claim-code.ts`, `src/components/funnel-next/cards/account-card.tsx`
- Modify: `src/lib/onboarding/claim-account.ts` (export `stampOnboardingComplete`; `googleLinkRedirectUrl(origin, next = "/home?claimed=1")`, `beginGoogleLink(origin, next?)`), `src/components/funnel-next/funnel-cards.tsx`
- Test: `src/lib/funnel-next/__tests__/in-app.test.ts`, `__tests__/claim-code.test.ts`

**Interfaces:**
- Consumes: `sendOtp`, `verifyOtp` (`src/lib/auth/otp.ts`); `createClient` (`@/lib/supabase/client`); `POST /api/funnel/restore` (Task 7).
- Produces: `isInAppBrowser(ua: string): boolean`; `type ClaimStep = { ok: true } | { ok: false; taken: boolean; error: string }`; `sendClaimCode(email: string): Promise<ClaimStep>`; `verifyClaimCode(email: string, token: string): Promise<ClaimStep>`; `<AccountCard whopEmail restore onDone />` (`restore`: the "Already paid? Sign in" path for a buyer whose paid session is in another browser, spec §3).

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-next/__tests__/in-app.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { isInAppBrowser } from "../in-app";

describe("isInAppBrowser", () => {
  it("TikTok on iPhone and Android", () => {
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_35.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/GB isDarkMode/1 WKWebView/1 RevealType/Dialog BytedanceWebview/d8a21c6")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.6367.179 Mobile Safari/537.36 trill_350104 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/35.1.4 ByteLocale/en BytedanceWebview/d8a21c6")).toBe(true);
  });
  it("Instagram and Facebook", () => {
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 334.0.4.32.98 (iPhone15,2; iOS 17_5; en_GB; en; scale=3.00; 1179x2556; 612283447)")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0.0.43.109;FBBV/617335617]")).toBe(true);
  });
  it("Safari and Chrome are not", () => {
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1")).toBe(false);
    expect(isInAppBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")).toBe(false);
  });
});
```

`src/lib/funnel-next/__tests__/claim-code.test.ts`:
```ts
import { beforeEach, describe, expect, it, vi } from "vitest";

const updateUser = vi.fn();
const verifyOtp = vi.fn();
const upsert = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { updateUser, verifyOtp, getUser: async () => ({ data: { user: { id: "anon-1" } } }) },
    from: () => ({ upsert }),
  }),
}));

import { sendClaimCode, verifyClaimCode } from "../claim-code";

beforeEach(() => {
  updateUser.mockReset();
  verifyOtp.mockReset();
  upsert.mockClear();
});

describe("sendClaimCode", () => {
  it("stamps onboarding, then asks Supabase to send the email-change code", async () => {
    updateUser.mockResolvedValue({ error: null });
    expect(await sendClaimCode(" Buyer@Example.com ")).toEqual({ ok: true });
    expect(upsert).toHaveBeenCalled();
    expect(updateUser).toHaveBeenCalledWith({ email: "buyer@example.com" });
  });
  it("an email that already has an account is 'taken', not a dead end", async () => {
    updateUser.mockResolvedValue({ error: { code: "email_exists", message: "A user with this email address has already been registered" } });
    expect(await sendClaimCode("buyer@example.com")).toMatchObject({ ok: false, taken: true });
  });
});

describe("verifyClaimCode", () => {
  it("verifies the six digits as an email change", async () => {
    verifyOtp.mockResolvedValue({ error: null });
    expect(await verifyClaimCode("buyer@example.com", "123456")).toEqual({ ok: true });
    expect(verifyOtp).toHaveBeenCalledWith({ email: "buyer@example.com", token: "123456", type: "email_change" });
  });
  it("a wrong code is an error the card can show", async () => {
    verifyOtp.mockResolvedValue({ error: { message: "Token has expired or is invalid" } });
    expect(await verifyClaimCode("buyer@example.com", "000000")).toMatchObject({ ok: false, taken: false });
  });
});
```

- [ ] **Step 2: Run them to see them fail** — `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next/__tests__/in-app.test.ts src/lib/funnel-next/__tests__/claim-code.test.ts` → FAIL, unresolved imports.

- [ ] **Step 3: Implement**

`src/lib/funnel-next/in-app.ts`:
```ts
/** TikTok, Instagram and Facebook open links in their own web views. Google refuses sign-in there
 *  (`disallowed_useragent`), so card 7 hides the Google button in them. */
const IN_APP = /musical_ly|BytedanceWebview|trill_|\bInstagram\b|FBAN|FBAV/;

export function isInAppBrowser(ua: string): boolean {
  return IN_APP.test(ua);
}
```

`src/lib/onboarding/claim-account.ts`:
- `async function stampOnboardingComplete(` → `export async function stampOnboardingComplete(`.
- `export function googleLinkRedirectUrl(origin: string, next = "/home?claimed=1"): string { return \`${origin}/auth/callback?next=${encodeURIComponent(next)}\`; }`
- `export async function beginGoogleLink(origin: string, next?: string)` and pass `googleLinkRedirectUrl(origin, next)`.

`src/lib/funnel-next/claim-code.ts`:
```ts
import { stampOnboardingComplete } from "@/lib/onboarding/claim-account";
import { createClient } from "@/lib/supabase/client";

/**
 * Card 7 (spec §3): the anonymous buyer keeps their user id and gains an email, with a 6-digit code typed into
 * the card. A confirmation LINK would open Safari, a different cookie jar from TikTok's in-app browser, and lose
 * the paid anonymous session. Needs the Supabase "Change email address" template to carry {{ .Token }}.
 */
export type ClaimStep = { ok: true } | { ok: false; taken: boolean; error: string };

const TAKEN = /already (been )?registered|already exists/i;

export async function sendClaimCode(rawEmail: string): Promise<ClaimStep> {
  const email = rawEmail.trim().toLowerCase();
  const supabase = createClient();
  await stampOnboardingComplete(supabase);
  const { error } = await supabase.auth.updateUser({ email });
  if (!error) return { ok: true };
  const taken = (error as { code?: string }).code === "email_exists" || TAKEN.test(error.message);
  return { ok: false, taken, error: error.message };
}

export async function verifyClaimCode(rawEmail: string, token: string): Promise<ClaimStep> {
  const email = rawEmail.trim().toLowerCase();
  const { error } = await createClient().auth.verifyOtp({ email, token: token.trim(), type: "email_change" });
  return error ? { ok: false, taken: false, error: error.message } : { ok: true };
}
```

`src/components/funnel-next/cards/account-card.tsx`:
```tsx
"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { sendOtp, verifyOtp } from "@/lib/auth/otp";
import { sendClaimCode, verifyClaimCode } from "@/lib/funnel-next/claim-code";
import { readAnswers } from "@/lib/funnel-next/answers";
import { isInAppBrowser } from "@/lib/funnel-next/in-app";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { beginGoogleLink } from "@/lib/onboarding/claim-account";

type Phase = "email" | "code" | "taken-code";
/** This browser's kept `paidAt` (Task 2): set when Whop returned `status=succeeded` here. */
function readPaidAt(): number | undefined {
  const store = browserStorage("local");
  return store ? readAnswers(store).paidAt : undefined;
}
/** `restore`: a buyer who paid in another browser (spec §3 "lost the in-app session") signs in to their email
 *  and the plan moves to it; no anonymous claim is attempted. */
const w = FUNNEL_WORDS.account;
const INPUT = "h-12 w-full rounded-lg border border-[var(--color-border)] bg-transparent px-3 text-[16px] outline-none focus-visible:ring-2";

export function AccountCard({ whopEmail, restore = false, onDone }: { whopEmail: string | null; restore?: boolean; onDone: (notice?: string) => void }) {
  const [email, setEmail] = useState(whopEmail ?? "");
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<Phase>("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const google = typeof navigator !== "undefined" && !isInAppBrowser(navigator.userAgent);

  const send = async () => {
    setBusy(true);
    setError(null);
    if (restore) {
      const s = await sendOtp(email.trim().toLowerCase());
      if (s.ok) setPhase("taken-code");
      else setError(s.error ?? w.failed);
      setBusy(false);
      return;
    }
    const r = await sendClaimCode(email);
    if (r.ok) setPhase("code");
    else if (r.taken) {
      const s = await sendOtp(email.trim().toLowerCase());
      if (s.ok) {
        setPhase("taken-code");
        setError(w.taken);
      } else setError(s.error ?? w.failed);
    } else setError(r.error);
    setBusy(false);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    if (phase === "code") {
      const r = await verifyClaimCode(email, code);
      setBusy(false);
      if (r.ok) onDone();
      else setError(w.failed);
      return;
    }
    const r = await verifyOtp(email.trim().toLowerCase(), code.trim());
    if (!r.ok) {
      setBusy(false);
      setError(w.failed);
      return;
    }
    // Paid in this browser a moment ago: the grant may not have landed yet, so 'none' is retried briefly
    // (the plan move only finds a row the webhook has written).
    const paidHere = readPaidAt() !== undefined;
    let outcome = "error";
    for (let attempt = 0; attempt < (paidHere ? 10 : 1); attempt++) {
      const res = await fetch("/api/funnel/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      outcome = res.ok ? ((await res.json()) as { outcome: string }).outcome : "error";
      if (outcome !== "none") break;
      await new Promise((r) => setTimeout(r, 3_000));
    }
    setBusy(false);
    onDone(outcome === "target-has-plan" ? w.targetHasPlan : undefined);
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title}</h2>
        <p className="mt-1 text-ui text-foreground-secondary">{restore ? w.restoreLead : w.lead}</p>
      </div>
      {phase === "email" ? (
        <>
          <label className="flex flex-col gap-1.5 text-ui">
            {w.email}
            <input className={INPUT} type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <Button variant="primary" size="lg" disabled={busy || !email.includes("@")} onClick={send}>{w.send}</Button>
          {google && !restore && (
            <Button variant="secondary" size="lg" disabled={busy} onClick={() => void beginGoogleLink(window.location.origin, "/feed?funnel=1")}>
              {w.google}
            </Button>
          )}
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1.5 text-ui">
            {w.code}
            <input className={INPUT} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          </label>
          <Button variant="primary" size="lg" disabled={busy || code.length !== 6} onClick={save}>{w.save}</Button>
          <div className="flex justify-between text-ui">
            <button type="button" className="text-foreground-secondary underline" disabled={busy} onClick={send}>{w.resend}</button>
            <button type="button" className="text-foreground-secondary underline" disabled={busy} onClick={() => { setPhase("email"); setCode(""); setError(null); }}>{w.otherEmail}</button>
          </div>
        </>
      )}
      {error && <p role="status" className="text-ui text-foreground-secondary">{error}</p>}
    </div>
  );
}
```
Before writing `INPUT`, open `src/components/start/` (the `/start` flow's email step) and copy its input's class string instead, so the field matches the app.

Wire it in `funnel-cards.tsx`: import `AccountCard`, add `const [notice, setNotice] = useState<string | null>(null);` and `const [restoring, setRestoring] = useState(false);`, remove `void refresh;`, give the platform card its link, and add the account card:
```tsx
  if (restoring)
    card = (
      <AccountCard
        whopEmail={null}
        restore
        onDone={(n) => {
          if (n) setNotice(n);
          setRestoring(false);
          // The answers stayed in the other browser: continue at card 8 here.
          answer({ niche: answers.niche ?? "something-else", feedSeen: true });
          void refresh();
        }}
      />
    );
  else if (view.card === "platform")
    card = <PlatformCard onPick={(platform) => answer({ platform })} onAlreadyPaid={() => setRestoring(true)} />;
  …
  else if (view.card === "account")
    card = <AccountCard whopEmail={facts.whopEmail} onDone={(n) => { if (n) setNotice(n); void refresh(); }} />;
```
(the `restoring` branch goes first; the existing `platform` line is replaced by the one above.) After a restore the user is no longer anonymous and has a plan, so `funnelStep` gives `handle`; if the outcome was `none`, `facts.hasPlan` stays false and the visitor continues at the platform card as a signed-in member.

Add to `funnel-cards.test.tsx`:
```tsx
  it("'Already paid? Sign in' opens the account card in restore mode", async () => {
    render(<FunnelCards facts={facts} entered teasers={teasers} />);
    fireEvent.click(await screen.findByRole("button", { name: "Already paid? Sign in" }));
    expect(await screen.findByRole("heading", { name: "Save your account" })).toBeTruthy();
    expect(screen.getByText("Sign in with the email you paid with. Your trial moves to that account.")).toBeTruthy();
  });
```
Render `{notice && <p role="status" className="mb-3 text-ui text-foreground-secondary">{notice}</p>}` above `{card}`.

- [ ] **Step 4: Run the tests and tsc** — the two new test files plus `src/lib/onboarding src/components/onboarding` (claim-account's existing tests must stay green). Expected: PASS; tsc exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/funnel-next src/lib/onboarding/claim-account.ts src/components/funnel-next
git commit -m "feat(funnel): card 7 saves the account with an email code; Google only outside in-app browsers"
```

---

### Task 10: Card 8 (handle, build, fallback) and card 9 (first result)

**Files:**
Blocked on the Instagram parity PR1 being on `main` (see "Depends on" above).

- Create: `src/lib/funnel-next/first-test.ts`, `src/app/api/funnel/niche-audience/route.ts`, `src/components/funnel-next/cards/handle-card.tsx`, `src/components/funnel-next/cards/result-card.tsx`
- Modify: `src/lib/paywall/open.ts` (export `waitForPlan`), `src/components/funnel-next/funnel-cards.tsx`
- Test: `src/lib/funnel-next/__tests__/first-test.test.ts`, `src/app/api/funnel/niche-audience/__tests__/route.test.ts`

**Interfaces:**
- Consumes: from the Instagram parity PR1: `parseHandle` (`src/lib/platform/video-link.ts`), `GET /api/account-posts/latest?platform=`, `input_mode: "video_url"`, the build's `platform: "instagram"`; `useAudienceBuild` (`src/hooks/queries/use-audience-next.ts:172`); `BuildingView` (`src/components/audience-next/building-view.tsx`); `BuildRequest` (`src/lib/audience-next/build-request.ts`); `createAudience` (`src/lib/audience/audience-repo.ts:461`); `resultHref` (`src/lib/result/href.ts`); `clearAnswers` (Task 2).
- Produces: `RESUME_BUILD_MS = 6 * 60_000`; `export async function waitForPlan(wanted: () => boolean): Promise<boolean>` (open.ts, the former private `planLanded`); `POST /api/funnel/niche-audience { niche, platform? }` → `{ audienceId: string }` (platform "instagram" makes the copy an Instagram audience); `runFirstTest(audienceId: string, url: string, fetcher?: typeof fetch): Promise<string>` (resolves the new result id); `<HandleCard platform niche buildStartedAt onBuildStart onPoll onBuilt onFallback />`; `<ResultCard audienceId platform videoUrl? />`.

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-next/__tests__/first-test.test.ts`:
```ts
import { describe, expect, it, vi } from "vitest";
import { runFirstTest } from "../first-test";

function fakeFetch(): { fetcher: typeof fetch; calls: Array<[string, RequestInit | undefined]> } {
  const calls: Array<[string, RequestInit | undefined]> = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push([url, init]);
    if (url === "/api/threads/new") return new Response(JSON.stringify({ threadId: "th1" }));
    if (url === "/api/threads/th1") return new Response(JSON.stringify({ threadId: "th1" }));
    if (url === "/api/analyze") return new Response(JSON.stringify({ overall_score: 70 }));
    if (url === "/api/funnel/state") return new Response(JSON.stringify({ firstResultId: "res1" }));
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

describe("runFirstTest", () => {
  it("opens a thread, pins the audience, tests the link there, returns the new result", async () => {
    const { fetcher, calls } = fakeFetch();
    expect(await runFirstTest("aud1", "https://www.tiktok.com/@me/video/9", fetcher)).toBe("res1");
    expect(calls.map(([u]) => u)).toEqual(["/api/threads/new", "/api/threads/th1", "/api/analyze", "/api/funnel/state"]);
    expect(JSON.parse(String(calls[1]![1]!.body))).toEqual({ active_audience_id: "aud1" });
    expect(JSON.parse(String(calls[2]![1]!.body))).toEqual({
      input_mode: "video_url",
      video_url: "https://www.tiktok.com/@me/video/9",
      content_type: "video",
      thread_id: "th1",
    });
  });
  it("an Instagram reel goes through the same call", async () => {
    const { fetcher, calls } = fakeFetch();
    await runFirstTest("aud1", "https://www.instagram.com/reel/C9xYz/", fetcher);
    expect(JSON.parse(String(calls[2]![1]!.body))).toMatchObject({ input_mode: "video_url", video_url: "https://www.instagram.com/reel/C9xYz/" });
  });
  it("throws when the Test fails, so the card can offer a retry", async () => {
    const fetcher = vi.fn(async (url: string) =>
      url === "/api/analyze" ? new Response("{}", { status: 500 }) : new Response(JSON.stringify({ threadId: "th1" })),
    ) as unknown as typeof fetch;
    await expect(runFirstTest("aud1", "https://www.tiktok.com/@me/video/9", fetcher)).rejects.toThrow();
  });
});
```

`src/app/api/funnel/niche-audience/__tests__/route.test.ts`:
```ts
/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";

let user: { id: string } | null = { id: "u1" };
let stored: { label: string; audience: Record<string, unknown> } | null = null;
const createAudience = vi.fn(async (_s: unknown, input: Record<string, unknown>) => ({ id: "aud-new", ...input }));
vi.mock("@/lib/audience/audience-repo", () => ({ createAudience }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) } }) }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: stored, error: null }) }) }) }) }),
}));

import { POST } from "../route";

const req = (body: unknown) =>
  new Request("https://attilalabs.com/api/funnel/niche-audience", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://attilalabs.com" },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  user = { id: "u1" };
  stored = { label: "Comedy", audience: { type: "target", platform: "custom", personas: [] } };
  createAudience.mockClear();
});

describe("POST /api/funnel/niche-audience", () => {
  it("copies the niche's precomputed audience into the buyer's own row", async () => {
    const res = await POST(req({ niche: "comedy" }));
    expect(await res.json()).toEqual({ audienceId: "aud-new" });
    expect(createAudience.mock.calls[0]![1]).toMatchObject({ type: "target", platform: "custom", name: "Comedy audience" });
  });
  it("an Instagram buyer's copy is an Instagram audience (uploads then run as Reels)", async () => {
    await POST(req({ niche: "comedy", platform: "instagram" }));
    expect(createAudience.mock.calls[0]![1]).toMatchObject({ platform: "instagram", name: "Comedy audience" });
  });
  it("404 for an unknown niche, 400 for a bad key, 401 signed out", async () => {
    stored = null;
    expect((await POST(req({ niche: "comedy" }))).status).toBe(404);
    expect((await POST(req({ niche: "../x" }))).status).toBe(400);
    user = null;
    expect((await POST(req({ niche: "comedy" }))).status).toBe(401);
  });
});
```

- [ ] **Step 2: Run them to see them fail** — `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next/__tests__/first-test.test.ts src/app/api/funnel/niche-audience` → FAIL.

Confirmed by the Instagram parity session (2026-12-07): `parseHandle(raw, platform?)` returns `HandleRef | null` with `HandleRef = { platform: "tiktok" | "instagram" | null; handle: string }` (`handle` bare, lowercased, no `@`; null = invalid for that platform); PR1 widens `BuildRequest`'s handle variant to `platform: "tiktok" | "instagram"`. If `main` differs from that, stop and ask that session; do not widen their types here.

- [ ] **Step 3: Implement the libs and routes**

`src/lib/paywall/open.ts` — rename `planLanded` to `waitForPlan`, export it, and update its one caller in the same file:
```ts
/** True once the plan or the trial shows; false when the time is up, or when `wanted` says nobody waits. */
export async function waitForPlan(wanted: () => boolean): Promise<boolean> {
```

`src/lib/funnel-next/first-test.ts`:
```ts
/**
 * Card 9 (spec §1): the first Test runs in a new thread whose active audience is the buyer's own, because
 * /api/analyze takes its audience from the most recently touched open thread (route.ts ~587-594).
 * Resolves the new result's id.
 */
const JSON_HEADERS = { "Content-Type": "application/json" } as const;

export async function runFirstTest(audienceId: string, url: string, fetcher: typeof fetch = fetch): Promise<string> {
  const made = await fetcher("/api/threads/new", { method: "POST", headers: JSON_HEADERS, body: "{}" });
  if (!made.ok) throw new Error(`thread ${made.status}`);
  const { threadId } = (await made.json()) as { threadId: string };

  const pinned = await fetcher(`/api/threads/${threadId}`, {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify({ active_audience_id: audienceId }),
  });
  if (!pinned.ok) throw new Error(`pin ${pinned.status}`);

  const tested = await fetcher("/api/analyze", {
    method: "POST",
    headers: { ...JSON_HEADERS, Accept: "application/json" },
    body: JSON.stringify({ input_mode: "video_url", video_url: url, content_type: "video", thread_id: threadId }),
  });
  if (!tested.ok) throw new Error(`test ${tested.status}`);

  const state = await fetcher("/api/funnel/state", { cache: "no-store" });
  const { firstResultId } = (await state.json()) as { firstResultId: string | null };
  if (!firstResultId) throw new Error("no result row");
  return firstResultId;
}
```

`src/app/api/funnel/niche-audience/route.ts`:
```ts
import { NextResponse } from "next/server";
import { createAudience } from "@/lib/audience/audience-repo";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

/** Spec §3 fallback: the niche's precomputed audience, copied into the buyer's own row (no Apify run). */
export async function POST(request: Request): Promise<Response> {
  const guard = csrfGuard(request);
  if (guard) return guard;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { niche, platform } = (await request.json().catch(() => ({}))) as { niche?: unknown; platform?: unknown };
  if (typeof niche !== "string" || !/^[a-z0-9-]{1,40}$/.test(niche)) {
    return NextResponse.json({ error: "bad_niche" }, { status: 400 });
  }
  const { data, error } = await createServiceClient()
    .from("niche_teasers")
    .select("label, audience")
    .eq("niche", niche)
    .maybeSingle();
  if (error) return NextResponse.json({ error: "read_failed" }, { status: 500 });
  if (!data) return NextResponse.json({ error: "unknown_niche" }, { status: 404 });
  const row = data as { label: string; audience: Record<string, unknown> };
  // An Instagram buyer's copy is an Instagram audience, so an upload tested on it runs as Reels (analyze reads
  // the audience's platform for `video_upload` when it is "instagram"; Instagram parity PR1).
  const made = await createAudience(supabase, {
    ...row.audience,
    ...(platform === "instagram" ? { platform: "instagram" } : {}),
    name: `${row.label} audience`,
  });
  return NextResponse.json({ audienceId: made.id });
}
```

- [ ] **Step 4: Run the tests** — same as Step 2. Expected: PASS. Then run `src/lib/paywall` tests (the rename must keep them green).

- [ ] **Step 5: Implement the two cards**

`src/components/funnel-next/cards/handle-card.tsx`:
```tsx
"use client";

import { useEffect, useRef, useState } from "react";

import { BuildingView } from "@/components/audience-next/building-view";
import { Button } from "@/components/ui/button";
import { useAudienceBuild } from "@/hooks/queries/use-audience-next";
import { parseHandle } from "@/lib/platform/video-link";
import type { FunnelPlatform } from "@/lib/funnel-next/step";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { waitForPlan } from "@/lib/paywall/open";

const w = FUNNEL_WORDS.handle;
type Phase = "ask" | "unlocking" | "building" | "fallback";

/** A build started less than this long ago is still running on the server (calibrate's maxDuration is 300 s). */
export const RESUME_BUILD_MS = 6 * 60_000;

export function HandleCard({
  platform,
  niche,
  buildStartedAt,
  onBuildStart,
  onPoll,
  onBuilt,
  onFallback,
}: {
  platform: FunnelPlatform;
  niche: string;
  /** From the kept answers: a build this browser started earlier. */
  buildStartedAt?: number;
  onBuildStart: () => void;
  /** Re-reads the server facts (the overlay moves on once an audience exists). */
  onPoll: () => void;
  onBuilt: (audienceId: string) => void;
  /** The buyer chose: "upload" (their own video, in the app) or "top" (the niche's top video). */
  onFallback: (audienceId: string, choice: "upload" | "top") => void;
}) {
  const canBuild = true;
  const resuming = buildStartedAt !== undefined && Date.now() - buildStartedAt < RESUME_BUILD_MS;
  const [phase, setPhase] = useState<Phase | "resuming">(resuming ? "resuming" : canBuild ? "ask" : "fallback");
  const [handle, setHandle] = useState("");
  const [stillUnlocking, setStillUnlocking] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  const build = useAudienceBuild(undefined, (audienceId) => onBuilt(audienceId));

  useEffect(() => {
    if (build.state?.phase === "failed" || build.state?.phase === "thin") setPhase("fallback");
  }, [build.state?.phase]);

  // Back mid-build (spec §3 "Leaves during the build"): the server keeps building; poll until the audience
  // exists, and ask again only once the build would have ended.
  useEffect(() => {
    if (phase !== "resuming") return;
    const poll = setInterval(onPoll, 5_000);
    const giveUp = setTimeout(() => setPhase(canBuild ? "ask" : "fallback"), Math.max(0, buildStartedAt! + RESUME_BUILD_MS - Date.now()));
    return () => {
      clearInterval(poll);
      clearTimeout(giveUp);
    };
  }, [phase, onPoll, buildStartedAt, canBuild]);

  /** The route's own words when it said why (a private handle and a cap-out read differently there). */
  const serverSaid = build.state?.phase === "failed" ? build.state.sentence : null;

  const go = async () => {
    setPhase("unlocking");
    let paid = await waitForPlan(() => alive.current);
    while (!paid && alive.current) {
      setStillUnlocking(true);
      paid = await waitForPlan(() => alive.current);
    }
    if (!alive.current) return;
    const ref = parseHandle(handle, platform);
    if (!ref) {
      setPhase("ask");
      setInvalid(true);
      return;
    }
    const clean = ref.handle;
    if (build.start({ handle: clean, type: "personal", platform, goalIntent: "grow", name: `@${clean}` })) onBuildStart();
    setPhase("building");
  };

  const fallback = async (choice: "upload" | "top") => {
    const res = await fetch("/api/funnel/niche-audience", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ niche, platform }),
    });
    if (res.ok) onFallback(((await res.json()) as { audienceId: string }).audienceId, choice);
  };

  if (phase === "building" && build.state) {
    return (
      <BuildingView
        state={build.state}
        slow={build.slow}
        mode="new"
        whose={null}
        initial={(parseHandle(handle, platform)?.handle ?? "").charAt(0).toUpperCase()}
        onTryAgain={() => setPhase("ask")}
      />
    );
  }

  if (phase === "resuming") {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title}</h2>
        <p role="status" className="text-ui text-foreground-secondary">{w.stillBuilding}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title}</h2>
      {phase === "fallback" ? (
        <>
          {canBuild && <p role="status" className="text-ui text-foreground-secondary">{serverSaid ?? w.unreadable}</p>}
          <p className="text-ui text-foreground-secondary">{w.fallbackLead}</p>
          <Button variant="primary" size="lg" onClick={() => void fallback("upload")}>{w.upload}</Button>
          <Button variant="secondary" size="lg" onClick={() => void fallback("top")}>{w.topVideo}</Button>
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1.5 text-ui">
            {platform === "tiktok" ? w.tiktok : w.instagram}
            <input
              className="h-12 w-full rounded-lg border border-[var(--color-border)] bg-transparent px-3 text-[16px] outline-none focus-visible:ring-2"
              autoCapitalize="none"
              autoCorrect="off"
              value={handle}
              onChange={(e) => {
                setHandle(e.target.value);
                setInvalid(false);
              }}
            />
          </label>
          <Button variant="primary" size="lg" disabled={phase === "unlocking" || handle.trim().length < 2} onClick={() => void go()}>
            {phase === "unlocking" ? w.unlocking : w.go}
          </Button>
          {stillUnlocking && <p role="status" className="text-ui text-foreground-secondary">{w.stillUnlocking}</p>}
          {invalid && <p role="status" className="text-ui text-foreground-secondary">{w.invalid}</p>}
        </>
      )}
    </div>
  );
}
```
Use the same input class string as the account card (Task 9 copies it from `src/components/start/`).

Check `applyEvent` in `src/lib/audience-next/build-state.ts` for the stream's `error` event: if the failed state does not keep the server's `message` in `sentence`, add that (one line) with a case in `src/lib/audience-next/__tests__/build-state.test.ts` asserting the failed state's `sentence` equals the event's message (use the event shape `build-stream.ts` produces). The route already words a private handle ("Check the handle…") and a cap-out ("That's on our side…") differently and logs the Apify failure kind (`apifyFailureKind`); the card must show those words, not one generic line.

`src/components/funnel-next/cards/result-card.tsx`:
```tsx
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { clearAnswers } from "@/lib/funnel-next/answers";
import { runFirstTest } from "@/lib/funnel-next/first-test";
import type { FunnelPlatform } from "@/lib/funnel-next/step";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { resultHref } from "@/lib/result/href";

const w = FUNNEL_WORDS.result;

/** Runs the first Test once and opens its result: the buyer's latest post, or `videoUrl` when given. */
export function ResultCard({ audienceId, platform, videoUrl }: { audienceId: string; platform: FunnelPlatform; videoUrl?: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);

  const run = async () => {
    setFailed(false);
    try {
      let url = videoUrl;
      if (!url) {
        const res = await fetch(`/api/account-posts/latest?platform=${platform}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`latest ${res.status}`);
        url = ((await res.json()) as { url: string }).url;
      }
      const id = await runFirstTest(audienceId, url);
      const store = browserStorage("local");
      if (store) clearAnswers(store);
      router.push(resultHref(id));
    } catch (e) {
      console.error("[funnel] first Test failed", e);
      setFailed(true);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void run();
  });

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title}</h2>
      {failed ? (
        <>
          <p role="status" className="text-ui text-foreground-secondary">{w.failed}</p>
          <Button variant="primary" size="lg" onClick={() => void run()}>{w.retry}</Button>
        </>
      ) : (
        <p className="text-ui text-foreground-secondary">{w.running}</p>
      )}
    </div>
  );
}
```
Wire both into `funnel-cards.tsx`:
```tsx
  const [audienceId, setAudienceId] = useState<string | null>(null);
  const [topVideo, setTopVideo] = useState<string | undefined>(undefined);
  …
  else if (view.card === "handle")
    card = (
      <HandleCard
        platform={answers.platform ?? "tiktok"}
        niche={answers.niche ?? "something-else"}
        buildStartedAt={answers.buildStartedAt}
        onBuildStart={() => answer({ buildStartedAt: Date.now() })}
        onPoll={() => void refresh()}
        onBuilt={(id) => { setAudienceId(id); void refresh(); }}
        onFallback={(id, choice) => {
          if (choice === "upload") {
            const store = browserStorage("local");
            if (store) clearAnswers(store);
            void runUploadHandoff(id);
            return;
          }
          setAudienceId(id);
          setTopVideo(tile?.teaser.videoUrl);
          void refresh();
        }}
      />
    );
  else if (view.card === "result" && (audienceId ?? facts.audienceId))
    card = <ResultCard audienceId={(audienceId ?? facts.audienceId)!} platform={answers.platform ?? "tiktok"} videoUrl={topVideo} />;
```
with, in the same file:
```tsx
/** "Upload your latest video": pin the copied audience on a fresh thread, then open the app's own Test-a-video
 *  screen (Home's composer), which tests on the most recently touched open thread's audience. */
async function runUploadHandoff(audienceId: string) {
  const made = await fetch("/api/threads/new", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  if (made.ok) {
    const { threadId } = (await made.json()) as { threadId: string };
    await fetch(`/api/threads/${threadId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ active_audience_id: audienceId }) });
  }
  window.location.assign("/home");
}
```
A reload on the "result" card (state lost) falls back to `facts.audienceId` (Task 8), the buyer's newest own audience.

- [ ] **Step 6: Run everything in the funnel and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next src/components/funnel-next src/app/api/funnel src/lib/paywall src/components/audience-next`
Expected: PASS. tsc exit 0.

- [ ] **Step 7: Commit**

```bash
git add src/lib src/app/api/funnel src/components/funnel-next
git commit -m "feat(funnel): card 8 builds the audience (fallback: niche audience + upload or top video); card 9 tests the latest post"
```

---

### Task 11: The landing's shared pieces and `/start`

**Files:**
- Modify: `src/components/marketing/attila/start-link.tsx`, `src/components/marketing/attila/price-words.ts`, `src/app/(funnel)/start/page.tsx`
- Test: `src/components/marketing/attila/__tests__/start-link.test.tsx`, `__tests__/price-words.test.ts`

**Interfaces:**
- Consumes: `useFunnelOn` (Task 1), `ensureAnonymousSession` (`src/lib/auth/anonymous.ts`), `writePickedPlan` (`src/lib/paywall/picked-plan.ts`), `isFunnelOn` (Task 1), `createClient` (`@/lib/supabase/client`).
- Produces: `PriceWords.funnelTerms: string` (the terms line once the $1 comes first; the landing session's `heroTerms` and the close's `actionTerms` pick it when `useFunnelOn()` is true); `StartLink` behaviour below.

Coordinate first: message the landing session ("Attila landing page rebuild", worktree `~/virtuna-hero-steal`) that this task edits only `start-link.tsx` and `price-words.ts`, with the diff when done. Their tree adds `heroTerms`; whoever lands second rebases.

- [ ] **Step 1: Write the failing tests**

Add to `src/components/marketing/attila/__tests__/price-words.test.ts`:
```ts
it("funnelTerms: the $1 comes first, then the plan; no free-setup promise", () => {
  const w = priceWords();
  expect(w.funnelTerms).toContain(TRIAL.price);
  expect(w.funnelTerms).toContain(`${TRIAL.days} days`);
  expect(w.funnelTerms).not.toMatch(/no card|free setup/i);
});
```
(import `TRIAL` from `@/lib/pricing` if the file doesn't already.)

Add to `src/components/marketing/attila/__tests__/start-link.test.tsx` (it is a happy-dom file; reuse its render helpers):
```tsx
describe("StartLink with the new funnel on", () => {
  beforeEach(() => {
    document.cookie = "funnel_v2=1; path=/";
  });
  afterEach(() => {
    document.cookie = "funnel_v2=; path=/; max-age=0";
    document.cookie = "sb-x-auth-token=; path=/; max-age=0";
  });

  it("a visitor's tap starts an anonymous session and opens the app's cards", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: "a", created: true });
    render(<StartLink variant="ink" />);
    fireEvent.click(screen.getByRole("link"));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/feed?funnel=1"));
    expect(ensureAnonymousSession).toHaveBeenCalled();
  });
  it("an anonymous session is not 'signed in': the visitor keeps the action words", async () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    vi.mocked(readSessionKind).mockResolvedValue("anonymous");
    render(<StartLink variant="ink" />);
    expect(await screen.findByRole("link", { name: priceWords().headerAction })).toBeTruthy();
  });
  it("a real member still gets Open Attila", async () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    vi.mocked(readSessionKind).mockResolvedValue("member");
    render(<StartLink variant="ink" />);
    expect(await screen.findByRole("link", { name: WORDS.action.open })).toBeTruthy();
  });
});
```
At the top of the file (file-wide; the existing cases never reach these modules because their cookie is off):
```tsx
vi.mock("@/lib/auth/anonymous", () => ({ ensureAnonymousSession: vi.fn() }));
vi.mock("@/lib/funnel-next/navigate", () => ({ goTo: vi.fn() }));
vi.mock("@/lib/funnel-next/session-kind", () => ({ readSessionKind: vi.fn() }));
import { ensureAnonymousSession } from "@/lib/auth/anonymous";
import { goTo } from "@/lib/funnel-next/navigate";
import { readSessionKind } from "@/lib/funnel-next/session-kind";
```
Add `vi.clearAllMocks()` to the new block's `afterEach`. Keep every existing case: with no `funnel_v2` cookie, StartLink behaves exactly as today.

- [ ] **Step 2: Run them to see them fail** — `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/start-link.test.tsx src/components/marketing/attila/__tests__/price-words.test.ts` → FAIL.

- [ ] **Step 3: Implement**

Create `src/lib/funnel-next/navigate.ts` (a seam the test can replace; jsdom-like envs cannot navigate):
```ts
export function goTo(href: string): void {
  window.location.assign(href);
}
```
Create `src/lib/funnel-next/session-kind.ts`:
```ts
import { createClient } from "@/lib/supabase/client";

/** "member" (a real account), "anonymous" (the funnel's visitor) or "none". */
export async function readSessionKind(): Promise<"member" | "anonymous" | "none"> {
  const { data } = await createClient().auth.getSession();
  const user = data.session?.user;
  if (!user) return "none";
  return user.is_anonymous ? "anonymous" : "member";
}
```

`src/components/marketing/attila/price-words.ts` — in `buildPriceWords`, next to `actionTerms` (line ~286), add and return:
```ts
    /** The terms line once the $1 comes before the personal build (in-app funnel, spec 2026-12-07). */
    funnelTerms: `${TRIAL.price} for ${TRIAL.days} days, then ${monthly} a month. ${cancel}.`,
```
and add `funnelTerms: string;` to the `PriceWords` type.

`src/components/marketing/attila/start-link.tsx` — keep today's code path untouched when the cookie is off; add the funnel path:
```tsx
import { useEffect, useState, useSyncExternalStore, type ComponentPropsWithoutRef } from "react";
import { ensureAnonymousSession } from "@/lib/auth/anonymous";
import { goTo } from "@/lib/funnel-next/navigate";
import { readSessionKind } from "@/lib/funnel-next/session-kind";
import { useFunnelOn } from "@/lib/funnel-next/use-funnel-on";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { writePickedPlan } from "@/lib/paywall/picked-plan";
…
export function StartLink({ className, variant, plan, annual, label, onClick, ...rest }: StartLinkProps) {
  const cookieSession = useSyncExternalStore(stay, () => hasSessionCookie(document.cookie), () => false);
  const funnel = useFunnelOn() === true;
  const [kind, setKind] = useState<"member" | "anonymous" | "none" | null>(null);
  useEffect(() => {
    if (funnel && cookieSession) void readSessionKind().then(setKind);
  }, [funnel, cookieSession]);
  // With the funnel on, only a real account is "signed in"; an anonymous visitor resumes their cards.
  const signedIn = funnel ? cookieSession && kind === "member" : cookieSession;

  const count: typeof onClick = (e) => {
    onClick?.(e);
    if (signedIn) return;
    track("landing_start", { where: plan ? "plan" : variant === "ink" || variant === "cream" || variant === "line" ? "main" : variant, ...(plan ? { plan } : {}), ...(annual ? { cycle: "annual" } : {}) });
    if (!funnel) return;
    e.preventDefault();
    const store = browserStorage("local");
    if (plan && store) writePickedPlan(store, { plan, annual: annual === true });
    void ensureAnonymousSession().then((r) => goTo(r.ok ? "/feed?funnel=1" : startHref(plan, annual)));
  };
  …the rest as today (words, href, className, data-start-main).
```
If `LandingPlanId` is not assignable to `PickedPlanId`, map it with the same function `/start` uses to keep the pick (`pickedPlanOf(new URLSearchParams(startHref(plan, annual).split("?")[1]))`).

`src/app/(funnel)/start/page.tsx` — first line of the component body after the `NEW_LOOK_ENABLED` check:
```ts
  if (await isFunnelOn()) redirect("/");
```
with `import { isFunnelOn } from "@/lib/funnel-next/server-switch";`.

- [ ] **Step 4: Run the landing suite and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing src/app/\(funnel\) src/lib/funnel-next`
Expected: PASS (every pre-existing landing test too). tsc exit 0.

- [ ] **Step 5: Commit, then send the landing session the diff of the two files**

```bash
git add src/components/marketing/attila/start-link.tsx src/components/marketing/attila/price-words.ts src/components/marketing/attila/__tests__ src/lib/funnel-next src/app/\(funnel\)/start/page.tsx
git commit -m "feat(funnel): StartLink opens the in-app funnel (anonymous is not signed in); funnelTerms; /start retired when on"
```

---

### Task 12: Playwright on a production build

**Files:**
- Create: `e2e/funnel-v2.spec.ts`
- Modify: `e2e/playwright.config.ts` (a `funnel` project)

**Interfaces:**
- Consumes: everything above; real Supabase (shared DB) through `run-with-env.sh`; rows in `niche_teasers` (Task 6).

- [ ] **Step 1: Add the project**

In `e2e/playwright.config.ts` `projects`, after `landing`:
```ts
    {
      name: 'funnel',
      testMatch: /funnel-v2\.spec\.ts/,
      use: { channel: 'chromium' },
    },
```

- [ ] **Step 2: Write the spec**

`e2e/funnel-v2.spec.ts`:
```ts
/**
 * The in-app $1 funnel, on a production build with FUNNEL_V2=preview and the real (shared) Supabase project.
 *   NEXT_PUBLIC_NEW_LOOK=true pnpm build
 *   /Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh env FUNNEL_V2=preview pnpm exec next start -H 127.0.0.1 -p 3048
 *   /Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh env E2E_BASE_URL=http://localhost:3048 node node_modules/@playwright/test/cli.js test --config=e2e/playwright.config.ts --project=funnel
 * Anonymous users this spec creates are deleted in afterAll. Never waits for networkidle.
 */
import { createClient } from '@supabase/supabase-js';
import { expect, test, type BrowserContext } from '@playwright/test';

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const started = new Date();

test.afterAll(async () => {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  for (let page = 1; page < 20; page++) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const mine = data.users.filter((u) => u.is_anonymous && new Date(u.created_at) >= started);
    for (const u of mine) await admin.auth.admin.deleteUser(u.id);
    if (data.users.length < 200) break;
  }
});

async function phone(browser: import('@playwright/test').Browser): Promise<BrowserContext> {
  return browser.newContext(PHONE);
}

test('preview: ?funnel=v2 sets the cookie and the button opens the cards', async ({ browser }) => {
  const ctx = await phone(browser);
  const page = await ctx.newPage();
  await page.goto('/?funnel=v2', { waitUntil: 'domcontentloaded' });
  expect((await ctx.cookies()).find((c) => c.name === 'funnel_v2')?.value).toBe('1');
  await page.getByRole('link', { name: / for \$/ }).first().click();
  await page.waitForURL(/\/feed\?funnel=1/);
  await expect(page.getByRole('heading', { name: 'Where do you post?' })).toBeVisible({ timeout: 20_000 });
  await ctx.close();
});

test('cards 2 to 5, then the checkout opens; leaving and coming back resumes at the teaser', async ({ browser }) => {
  const ctx = await phone(browser);
  const page = await ctx.newPage();
  await page.goto('/?funnel=v2', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: / for \$/ }).first().click();
  await page.getByRole('button', { name: 'TikTok' }).click();
  await page.getByRole('button', { name: /Comedy/ }).click();
  await expect(page).toHaveURL(/niche=comedy/);
  await expect(page.getByText(/outliers in Comedy/)).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText(/of 1,000 viewers left by 0:03/)).toBeVisible();
  await page.getByRole('button', { name: /See it for your audience/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goto('/feed?funnel=1', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(/of 1,000 viewers left by 0:03/)).toBeVisible({ timeout: 20_000 });
  await ctx.close();
});

test("Whop's return: failed → teaser with one sentence; succeeded → save your account", async ({ browser }) => {
  const ctx = await phone(browser);
  const page = await ctx.newPage();
  await page.goto('/?funnel=v2', { waitUntil: 'domcontentloaded' });
  await page.getByRole('link', { name: / for \$/ }).first().click();
  await page.getByRole('button', { name: 'TikTok' }).click();
  await page.getByRole('button', { name: /Comedy/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.goto('/feed?funnel=paid&payment=pay_e2e&status=failed', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText("The payment didn't go through. Nothing was charged.")).toBeVisible({ timeout: 20_000 });
  await expect(page).not.toHaveURL(/status=/);
  await page.goto('/feed?funnel=paid&payment=pay_e2e&status=succeeded', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Save your account' })).toBeVisible({ timeout: 20_000 });
  await ctx.close();
});

test('without the preview cookie the landing is today\'s', async ({ browser }) => {
  const ctx = await phone(browser);
  const page = await ctx.newPage();
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const href = await page.getByRole('link', { name: /for \$/ }).first().getAttribute('href');
  expect(href).toMatch(/^\/start/);
  await ctx.close();
});
```

- [ ] **Step 3: Build, start, run (three commands from the spec's header)**

Expected: 4 passed. If `next start` is still running from an earlier run, check `lsof -ti:3048 -sTCP:LISTEN` and stop only that listener. Stop the server the moment the run ends.

- [ ] **Step 4: Commit**

```bash
git add e2e/funnel-v2.spec.ts e2e/playwright.config.ts
git commit -m "test(funnel): Playwright on a production build (preview cookie, cards 2-5, Whop return, flag off)"
```

---

### Task 13: Ship gates, real Safari, and the live $1 walk

**Files:** none new. This task is verification and the owner's walk.

- [ ] **Step 1: Owner prerequisites (dashboard)** — ask the owner to confirm in the Supabase dashboard: Authentication → Sign In / Providers → "Allow anonymous sign-ins" ON; "Allow manual linking" ON; Authentication → Emails → "Change email address" template contains `{{ .Token }}` (and says "Your code is {{ .Token }}"). Do not continue until all three are confirmed.

- [ ] **Step 2: Full gate on the branch**

```bash
git fetch -q origin && git rev-list --count HEAD..origin/main
```
Rebase if non-zero. Then:
```bash
node node_modules/typescript/bin/tsc --noEmit -p .
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run
env NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder node node_modules/next/dist/bin/next build
```
Expected: tsc exit 0; vitest green except the known load flakes listed in memory `suite-flakes-scraping-omni` (rerun any red file alone; it must pass alone); build exit 0. Then Task 12's e2e: 4 passed.

- [ ] **Step 3: Real Mobile Safari** — start the production build on port 3048 (Task 12 Step 3), attach the iOS Simulator (iPhone 17), open `http://localhost:3048/?funnel=v2`, walk cards 1→5, screenshot the niche card and the teaser card (blur visible behind), stop the server.

- [ ] **Step 4: PR, then the owner's merge word** — open a PR from `feat/funnel-v2` with the gate results. Production keeps `FUNNEL_V2` unset (= off), so merging changes nothing a visitor sees; still merge only on the owner's word, then confirm a Production row (`vercel ls maven --scope attila16`) and that `https://attilalabs.com/` still links to `/start`.

- [ ] **Step 5: Preview on production, on the owner's word** — set `FUNNEL_V2=preview` on Vercel project `maven` (Production) and redeploy (env changes need a redeploy). Check: `https://attilalabs.com/?funnel=v2` sets the cookie; a fresh browser without it sees today's landing.

- [ ] **Step 6: The owner's live walk** — on their iPhone: send `https://attilalabs.com/?funnel=v2` to themselves in a TikTok DM, open it inside TikTok, with a NEW `+alias` email Whop has never seen: cards → $1 (note whether Apple Pay shows inside TikTok's web view) → back in Attila on card 7 (not whop.com) → email code → handle → first result. Then one abandoned checkout and one declined card (Whop's test decline is not available live; use a card the bank declines, or skip and say so). Record what happened at each step. The owner cancels the trial in Whop afterwards.

- [ ] **Step 7: Turning it on** — only after the walk passes AND the Instagram parity work has shipped (PR1 on `main`; one Instagram buyer walk done the same way as Step 6): owner's word → `FUNNEL_V2=on` → redeploy → confirm a fresh browser gets the cookie and the cards.
