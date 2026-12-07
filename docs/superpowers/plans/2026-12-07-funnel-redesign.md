# The $1 funnel, handle first: their own audience before the price — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A visitor types their TikTok (later Instagram) handle on the landing, lands in the app anonymous and blurred, answers two question cards whose answers set up the build, watches their own audience build for free, sees the ring of that audience with the rest locked, pays $1 in Whop's white checkout, saves the account with an email code while their latest post is tested, and the result opens.

**Architecture:** One server setting (`FUNNEL_V2` = off / preview / on, Tasks 1–7) carried to the browser by a `funnel_v2` cookie. Pure decision code in `src/lib/funnel-next/` (`funnelStep`: facts + kept answers → one stage; words; handle reading; the per-IP free-build bucket). One client component, `FunnelFlow`, mounted by two existing pages when the funnel is on: `/audience/new?funnel=1` (the build behind cards 2–4) and `/audience/[id]` (the locked reveal, card 7, the Test). The build is today's `POST /api/audiences/calibrate` stream, started from the app page after cards 2 and 3 (card 3's answer is its `goalIntent`), with two additive fields (`nicheFallback: false` in, `unreadable` out) and a per-IP daily cap. The reveal is the ring-first audience page with a `locked` prop. Everything else reuses what exists: anonymous sessions, the white Whop checkout, the webhook grant, the plan move, Test by link.

**Tech Stack:** Next.js 16 (App Router, `src/proxy.ts`), React 19, TypeScript, Tailwind v4 (new look: `next:` variant, semantic tokens), Supabase (`@supabase/ssr`, Postgres, RLS), `@radix-ui/react-dialog`, Whop Elements (`@whop/elements-react` 1.10.0), Upstash (`@upstash/ratelimit` 2.0.8, `@upstash/redis` 1.38.0), Vitest (+ happy-dom pragma), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-07-funnel-redesign-design.md` at `bd46760da` (handle-first, approved section by section by the owner 2026-12-07 evening). It replaced the teaser-first spec (`267870307`) for which Tasks 1–7 below were written and built.

## Global Constraints

- New look only. With `FUNNEL_V2=off` (production today) every screen is byte-identical to `main`: the landing, `/start`, `/audience/new`, `/audience/[id]`, the checkout's returns, the build route.
- The funnel never edits `src/components/marketing/attila/start-link.tsx`, `hero.tsx` or `close.tsx` (the landing session's hero v2 changes them). `HandleField` is a drop-in for `StartLink`; the landing session places it.
- Never change an existing `@theme` value. In new-look code write `shadow-[var(--shadow-float)]`, never `shadow-float`.
- No accent colour on any button; primary actions are `Button` variant `primary` (ink under the new look). Inter only.
- Any blur is a React inline style (`filter` / `backdropFilter` + `WebkitBackdropFilter`), never a class: Lightning CSS strips `backdrop-filter` from classes.
- The checkout stays Whop's white form (`checkout-modal.tsx` look unchanged). The $1 trial is 3 days.
- Prices and trial terms only from `TRIAL` (`src/lib/pricing.ts`) / `price-words.ts`. `src/lib/funnel-next/words.ts` holds no digit and no spelled-out number (test-guarded); every number a card shows comes from data.
- Card words: "Build my audience, free"; "Is @x you?" / "Yes, it's me" / "No, a creator I look up to"; "What do you want from your next post?" / "More views" / "More sales"; "Your latest post, played to them — $1" (creator path "Test your first video on them — $1"); "Your audience builds the moment you start — $1"; "No posts yet? Use a creator you'd like to grow like"; "Unlocking your trial…"; "The payment didn't go through. Nothing was charged."; "The Test didn't finish." / "Try again"; "Already paid? Sign in"; "Open Attila". Creator path: "@creator's audience", never "your audience".
- The per-IP daily free-build cap is `FREE_BUILDS_PER_IP_PER_DAY = 3`, a constant (the owner may change it).
- Card order (owner ruling 2026-12-07): "Is @x you?" → "What do you want from your next post?" → the build starts with that goal ("More views" → `goalIntent: "grow"`, "More sales" → `"sell"`) → the live build. Pay-first asks both too; the build after payment uses the same goal. Nothing stores the goal on the audience afterwards, and the first Test takes no lens.
- Card 7's email code needs Supabase "Confirm email" ON (the owner flips it; dev and prod share the project). Off, an anonymous user's `updateUser({ email })` applies the email at once and sends no code (supabase/auth `user.go` `UserUpdate`, `Mailer.Autoconfirm`, measured 2026-12-07). Task 19 prerequisite 0.
- Instagram: the option exists behind `INSTAGRAM_IN_FUNNEL = false` until Instagram parity PR1 is on `main` (Task 17 turns it on). `FUNNEL_V2=on` waits for that.
- No anonymous user without a submit: the session is created in the browser on submit (crawlers and link prefetching mint nobody).
- Tests exercise real behaviour; mocks only at I/O boundaries (network `fetch`, the Supabase client, Apify's client, Upstash, Whop, Next's router). A suite green on mocks of our own code proves nothing.
- supabase-js returns errors and does not throw: every read and write reads its `{ error }`.
- Vitest: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <paths>`. tsc: `node node_modules/typescript/bin/tsc --noEmit -p .`. Build with placeholder env: `env NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder node node_modules/next/dist/bin/next build`.
- Never name `.env.local` in a command from a worktree. Real-env scripts and e2e run through `/Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh`.
- Branch `feat/funnel-v2` (worktree `~/virtuna-v1.1/.claude/worktrees/funnel-redesign`). Every commit on it is pushed (`.githooks/post-commit` pushes each commit), so `main` comes in with `git merge origin/main`, never a rebase. Each commit step starts with `git fetch -q origin`.
- Merges (= production deploys), migrations (pasted into the Supabase SQL editor, never `supabase db push`), paid runs (live builds, live Tests) and any `FUNNEL_V2` change happen only on the owner's word.
- The buyer-email write (`whop_email`) is not in this plan: it waits for the owner's real Whop delivery JSON (spec prerequisite 2). Until it lands, `move_paid_anonymous_plan` finds nothing, so the plan-move path ships off (`PLAN_MOVE_READY = false`, Task 16).
- Sub-agents: Opus only.

## Measured facts this plan stands on (2026-12-07, branch at `bd46760da`)

- `POST /api/audiences/calibrate` (`src/app/api/audiences/calibrate/route.ts`): body `{ handle?, type: "personal"|"target", platform, goalIntent: "grow"|"sell"|"authority"|"nurture", name, audienceId?, description? }`, SSE frames `status`, `stage`, `evidence`, `fallback`, `error { message, retry }`, `done { audience, reveal }`. `maxDuration = 300`. The `send` helper drops frames on a closed stream and the build goes on (Vercel cancellation is opt-in: no `supportsCancellation` in `vercel.json` or `next.config.ts`), so a visitor who returns mid-build polls for the finished audience.
- A `personal` build connects the account (`getOrCreateConnectedAccount`, route.ts:286) and stores its posts in `account_posts` (route.ts:436); a `target` build stores neither. Hence card 2 ("Is @x you?") picks the build's type before the build starts.
- `CalibrationEvidence` (`src/lib/audience/calibration.ts:158`) carries `handle, displayName, avatarUrl, followerCount, heartCount, videoCount, verified?, videos[{ coverUrl, views }]`. `readBuildStream` (`src/lib/audience-next/build-stream.ts`) keeps only `handle`, the picture, the covers and the count: Task 12 adds `name` and `followers`.
- A failed read: `ApifyFailureKind` = `not_found_or_private` | `provider_unavailable` | `timed_out` (`src/lib/scraping/apify-provider.ts:307`); the route words "ours vs your handle" in `loadFailureMessage` (route.ts:94) but sends only `{ message, retry }`: Task 12 adds `unreadable`.
- **A thin TikTok account is not "unreadable" today:** `calibrateFromScrape` (calibration.ts:349-360) runs a niche search for a thin account with a handle and builds an audience from strangers' videos (`calibration.source: "description"`, `reveal.posts: []`), which also spends the free build. Only when the niche is thin too does it return `{ fallback: "general", reason: "thin" }` (the SSE `fallback` frame). The Instagram parity PR1 sends a thin Instagram account straight to `fallback` (its plan Task 20). The funnel asks for no niche stand-in (`nicheFallback: false`, Task 12) so a thin own account reaches the unreadable card with the free build still theirs.
- Free-build gate: `src/lib/billing/free-build.ts`, `FREE_AUDIENCE_BUILDS = 1`; a free user outside a trial who owns a calibrated audience gets the 402 credit-wall body, reason `trial_required`; a failed or thin read makes no audience; only while `BILLING_ENFORCE_QUOTA` is on (on in prod); fails open on read errors.
- `rateLimitGuard` (`src/lib/http/rate-limit.ts`) is per USER on Upstash and fails open without `UPSTASH_REDIS_REST_URL` / `_TOKEN` (production's are empty, memory `maven-env-0821-batch-was-empty`: spec prerequisite 4). A new anonymous session is a new user, so the per-IP bucket is new code. Installed `@upstash/ratelimit` 2.0.8 has `Ratelimit.fixedWindow(tokens, window)`, `limit(id)` and `getRemaining(id) → { remaining, reset, limit }`.
- Vercel's client IP: `x-forwarded-for` is overwritten by Vercel and external IPs are not forwarded (spoofing guard); `x-vercel-forwarded-for` is identical and survives a proxy in front (vercel.com/docs/headers/request-headers, read via Context7 2026-12-07).
- `src/lib/audience-next/build-request.ts` types a handle build as `platform: "tiktok"` only; Instagram parity PR1 widens it (its plan Task 26).
- Card 3 is the build's goal (owner ruling 2026-12-07): "More views" → `goalIntent: "grow"`, "More sales" → `"sell"`, sent with the build, so it shapes the audience at calibration time (goal-intent weights and the repaint suffix, `src/lib/audience/intent-lens.ts` header). The first Test takes no lens (`/api/analyze`'s schema, `src/lib/engine/types.ts:164-194`) and the plan adds none.
- `/api/analyze` takes its audience from the most recently touched open thread's `active_audience_id` (route.ts:586-594, 880-890), and answers JSON with `Accept: application/json` (route.ts:606-617).
- The landing (`origin/main` `d6d4860e6`): `StartLink` is used by the header, the floating button, the hero (`hero.tsx:227`), the plan cards and `HandleStart` (`handle-start.tsx`, the close). `buildPriceWords().actionTerms` (price-words.ts:288) already says the free part first, then "$1 at your first test".
- The checkout route promises server-side literals only for `redirect_url` ("never client-supplied", `checkout/route.ts:137`); `FUNNEL_RETURN_PATH` is a constant (`whop-return.ts:5`, used at `route.ts:147`, pinned in `checkout/__tests__/route.test.ts:193`).

## Spec vs code, for the owner's eye

1. **Cards 2–3, then the build (owner ruling 2026-12-07).** The spec's §1 starts the build on card 2's answer and gives card 3 to the first Test; the owner moved the build after card 3, whose answer is the build's `goalIntent`. The first Test takes no lens.
2. **The blur.** The spec blurs "the app" with an inline `filter`. The app's sidebar sits outside the page, so the cards' scrim carries an inline `backdropFilter` over the whole screen (the old plan's deviation, unchanged); the locked reveal blurs its own blocks with an inline `filter`.
3. **`StartLink` stays as it is** (the landing session's file): with the funnel on, its header / floating / plan-card buttons still read an anonymous session cookie as "signed in" and say "Open Attila". Owed by the landing session once hero v2 merges (one check: `is_anonymous`); listed in Task 19's gate.

## File structure

| File | Responsibility |
|---|---|
| `src/lib/funnel-next/switch.ts` (T1, Task 9) | `FUNNEL_V2` modes, the cookie rule by value, `funnelOnInRequest` (route handlers) |
| `src/lib/funnel-next/proxy-cookie.ts` (T1) | Sets / clears the `funnel_v2` cookie on a proxy response |
| `src/lib/funnel-next/server-switch.ts`, `use-funnel-on.ts` (T1) | Server components / client: "is the funnel on here" |
| `src/lib/funnel-next/step.ts` (Task 9) | `FunnelAnswers`, `FunnelFacts`, `funnelStep(f)` → stage (pure) |
| `src/lib/funnel-next/answers.ts` (Task 9) | The answers in localStorage, per user |
| `src/lib/funnel-next/whop-return.ts` (Task 9) | Whop's `status` on a `funnel=paid` return; `funnelReturnPath(audienceId)` |
| `src/lib/funnel-next/words.ts` (Task 10) | Every card word, no digit |
| `src/lib/funnel-next/actions.ts` (Task 10) | The words that carry the price (`TRIAL`) |
| `src/lib/funnel-next/handle.ts` (Task 10) | `readHandle(raw, platform)`: a handle or a profile link → `{ platform, handle }` |
| `src/lib/funnel-next/platforms.ts` (Task 10) | `INSTAGRAM_IN_FUNNEL` |
| `src/lib/funnel-next/in-app.ts` (Task 10) | TikTok / Instagram / Facebook in-app browser detection |
| `src/lib/funnel-next/client-ip.ts` (Task 11) | The visitor's IP from Vercel's headers |
| `src/lib/funnel-next/ip-bucket.ts` (Task 11) | Per-IP daily free builds on Upstash (spend / peek), the pay-first 402 body |
| `src/lib/funnel-next/facts.ts` (Task 11) | Server facts: anonymous, plan, the newest own audience, the newest result, free or pay-first |
| `src/app/api/funnel/state/route.ts` (Task 11) | GET the server facts |
| `src/lib/funnel-next/build.ts` (Task 12) | The funnel's build request and its runner over the SSE stream |
| `src/lib/funnel-next/claim-code.ts` (Task 16) | Card 7: save the account with an email code |
| `src/lib/funnel-next/restore.ts` (Task 16) | Sign in with a code and move the paid plan (off until the buyer email lands) |
| `src/lib/funnel-next/first-test.ts` (Task 17) | Thread + audience pin + the first Test (link or upload) |
| `src/components/marketing/attila/handle-field.tsx` (+ `.module.css`) (Task 13) | The landing's field; `StartLink` when the funnel is off |
| `src/components/funnel-next/funnel-flow.tsx` (Tasks 14–17) | The stage switch over either page, the build runner, navigation |
| `src/components/funnel-next/funnel-overlay.tsx` (Task 14) | The blurred scrim and the card sheet |
| `src/components/funnel-next/use-funnel.ts` (Task 14) | Facts + answers + Whop's return, `answer()`, `refresh()` |
| `src/components/funnel-next/funnel-checkout.tsx` (Task 14) | Whop's white checkout with the funnel's return |
| `src/components/funnel-next/funnel-audience.tsx` (Task 15) | The audience page inside the flow (client: builds the page's render with the lock) |
| `src/components/funnel-next/funnel-restore.tsx` (Task 16) | "Already paid? Sign in": the plan move for a signed-in account (off until the buyer email lands) |
| `src/lib/funnel-next/navigate.ts` (Task 13) | `goTo(href)`, a navigation seam tests replace |
| `src/components/funnel-next/cards/*.tsx` (Tasks 14–17) | One file per card |
| `src/components/audience-next/locked-card.tsx` (Task 15) | The reveal's one locked card |
| `supabase/migrations/20261209090000_funnel_v2_drop_niche_teasers.sql` (Task 8) | Drops `niche_teasers` |
| `e2e/funnel-v2.spec.ts` (Task 18) | Playwright on a production build |

Modified: `src/lib/http/rate-limit.ts` (export the Redis client), `src/lib/billing/free-build.ts` (`payingRow`, `payingNow`), `src/lib/audience/calibration.ts` + `src/app/api/audiences/calibrate/route.ts` (`nicheFallback`, `unreadable`, the IP cap), `src/lib/audience-next/build-stream.ts`, `src/components/audience-next/audience-screen.tsx` + `audience-next.tsx` (`locked`), `src/app/(app)/audience/new/page.tsx`, `src/app/(app)/audience/[id]/page.tsx`, `src/app/api/whop/checkout/route.ts` (+ test), `src/components/app/checkout-modal.tsx`, `src/lib/paywall/open.ts` (`waitForPlan`), `src/lib/onboarding/claim-account.ts`, `src/app/(funnel)/start/page.tsx`, `e2e/playwright.config.ts`, `supabase/checks/20261208_funnel_v2_check.sql`.

Removed (Task 8): `src/lib/funnel-next/tiles.ts`, `teasers.ts`, `teaser-words.ts` and their tests; `scripts/precompute-niche-teasers.ts`; `scripts/tsconfig.precompute.json`.

## Order and dependencies

Tasks 1–7 are built. Then: **8** → **9** → **10** → **11** → **12** → **13** (starts with `git merge origin/main`) → **14** → **15** → **16** → **17** (starts after Instagram parity PR1 is on `main`) → **18** (needs Task 17, and the landing session's placement of `HandleField` on `main`) → **19**. Tasks 8–16 need nothing from the Instagram session; the funnel runs TikTok only until 17.
---

## Tasks 1–7: built (the teaser-first plan's text, kept as the record)

The text below is what was built for the teaser-first spec. Read it as the record of the code on the branch; what the handle-first spec changes in it is done by Tasks 8–16.

### Task 1: The `FUNNEL_V2` switch and its cookie

**Status: DONE: commits 831f1cdaa..cf70ac4a1, reviewed.** Deferred minors fixed in Task 9.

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

**Status: DONE: commits cf70ac4a1..aff973641, reviewed.** `funnelStep` and the answers are rewritten for handle-first in Task 9.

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

**Status: DONE: commits c7534c642..c714274be, reviewed. Removed by the handle-first spec (see Task 8).**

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

**Status: DONE: commits fc7b9f3bd..dacefe140, reviewed.** `FUNNEL_WORDS` is rewritten in Task 10; `teaser-words.ts` is removed in Task 8.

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

**Status: DONE: commits dacefe140..14bcf2bae, reviewed (migration applied to prod DB).** `niche_teasers` is dropped by Task 8's migration, on the owner's word.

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

**Status: DONE: commits 32a0107cb..1afc9e63d, reviewed. Removed by the handle-first spec (see Task 8).**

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

**Status: DONE: commits 1afc9e63d..3d8d3e5f3 (review in progress, the buyer-email part deferred).** Its return address moves in Task 14; its own fix round (restore gate, `ownerOfMembership` error, `returnUrl` test) is separate.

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

## Tasks 8–19: the handle-first funnel

### Task 8: Remove the niche path

The handle-first spec has no niche path (owner ruling 2, 2026-12-07 evening): no tiles, no teaser, no precompute. Nothing outside these files imports them (`git grep` 2026-12-07).

**Files:**
- Delete: `src/lib/funnel-next/tiles.ts`, `src/lib/funnel-next/teasers.ts`, `src/lib/funnel-next/teaser-words.ts`, `src/lib/funnel-next/__tests__/tiles.test.ts`, `src/lib/funnel-next/__tests__/teasers.test.ts`, `src/lib/funnel-next/__tests__/teaser-words.test.ts`, `scripts/precompute-niche-teasers.ts`, `scripts/tsconfig.precompute.json`
- Create: `supabase/migrations/20261209090000_funnel_v2_drop_niche_teasers.sql`
- Modify: `supabase/checks/20261208_funnel_v2_check.sql:90-96`

**Interfaces:**
- Consumes: nothing.
- Produces: no `niche_teasers` table once the owner has applied the migration; no `pickTiles`, `getNicheTeasers`, `teaserLine`, `feedLine`, `teaserAction` anywhere.

- [ ] **Step 1: Prove nothing else imports the niche files**

Run: `git grep -n -E "funnel-next/(tiles|teasers|teaser-words)|precompute-niche|tsconfig.precompute" -- . ':!src/lib/funnel-next/tiles.ts' ':!src/lib/funnel-next/teasers.ts' ':!src/lib/funnel-next/teaser-words.ts' ':!src/lib/funnel-next/__tests__' ':!scripts/precompute-niche-teasers.ts' ':!scripts/tsconfig.precompute.json' ':!docs'`
Expected: no output. If anything prints, stop and report it.

- [ ] **Step 2: Delete them**

```bash
git rm src/lib/funnel-next/tiles.ts src/lib/funnel-next/teasers.ts src/lib/funnel-next/teaser-words.ts \
  src/lib/funnel-next/__tests__/tiles.test.ts src/lib/funnel-next/__tests__/teasers.test.ts \
  src/lib/funnel-next/__tests__/teaser-words.test.ts scripts/precompute-niche-teasers.ts scripts/tsconfig.precompute.json
```

- [ ] **Step 3: Write the drop migration**

`supabase/migrations/20261209090000_funnel_v2_drop_niche_teasers.sql`:
```sql
-- The handle-first funnel (spec docs/superpowers/specs/2026-12-07-funnel-redesign-design.md, §2) has no niche
-- path. niche_teasers (20261208090000_funnel_v2.sql, part 1) was applied 2026-12-07 and never filled.
-- whop_email and move_paid_anonymous_plan stay.
-- Applied only on the owner's word, by pasting this file into the Supabase SQL editor (never `supabase db push`).
drop table if exists public.niche_teasers;
```

- [ ] **Step 4: Update the rolled-back check**

In `supabase/checks/20261208_funnel_v2_check.sql`, replace lines 90-96 (the `insert into public.niche_teasers …` block through `reset role;`) with:
```sql
-- 20261209090000_funnel_v2_drop_niche_teasers.sql: the table is gone (run this check after applying it).
do $$ begin assert to_regclass('public.niche_teasers') is null, 'niche_teasers is dropped'; end $$;
```
Keep `rollback;` as the last line.

- [ ] **Step 5: Run the funnel suite and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next`
Expected: PASS (switch, proxy-cookie, step, answers, whop-return, words).
Run: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: exit 0, no output.

- [ ] **Step 6: Commit**

```bash
git fetch -q origin
git add -A src/lib/funnel-next scripts supabase/migrations/20261209090000_funnel_v2_drop_niche_teasers.sql supabase/checks/20261208_funnel_v2_check.sql
git commit -m "chore(funnel): remove the niche path (tiles, teasers, precompute); drop-niche_teasers migration"
```

- [ ] **Step 7: Apply, only on the owner's word**

Ask: "Drop `niche_teasers` from the shared database (applied 2026-12-07, empty; nothing reads it)?" Only on yes: check it is still empty (`select count(*) from public.niche_teasers;` → 0; if not 0, stop and report), paste the migration into the Supabase SQL editor (project `qyxvxleheckijapurisj`) and run it, then run the whole check file the same way.
Expected: the check ends with `ROLLBACK` and no `assert` error.

---

### Task 9: The decision code: `funnelStep`, the kept answers, Whop's return, the cookie by value

Rewrites Task 2's `funnelStep` and answers for the handle-first order, and folds in the deferred minors of Tasks 1–2: `cookieAction` reads the cookie's value, not its presence; `proxy-cookie.test.ts` uses `vi.stubEnv`; the first result is a Test made in this funnel, not any Test; answers belong to one user and are cleared for another; `whopReturnOf` reads `status` only on a `funnel=paid` address; `addressWithoutReturn` keeps the hash; a failed `setItem` and a dropped value are logged, not silent.

**Files:**
- Modify: `src/lib/funnel-next/step.ts` (rewrite), `src/lib/funnel-next/answers.ts` (rewrite), `src/lib/funnel-next/whop-return.ts`, `src/lib/funnel-next/switch.ts`, `src/lib/funnel-next/proxy-cookie.ts`
- Test: `src/lib/funnel-next/__tests__/step.test.ts` (rewrite), `answers.test.ts` (rewrite), `whop-return.test.ts`, `switch.test.ts`, `proxy-cookie.test.ts`

**Interfaces:**
- Consumes: `IntentLens` (`src/lib/audience/intent-lens.ts`).
- Produces:
  - `type FunnelPlatform = "tiktok" | "instagram"`
  - `interface FunnelAnswers { userId?: string; handle?: string; platform?: FunnelPlatform; isOwn?: boolean; lens?: IntentLens; unreadable?: true; buildStartedAt?: number; audienceId?: string; paidAt?: number; testStartedAt?: number }`
  - `type WhopStatus = "succeeded" | "failed" | "canceled"`
  - `interface FunnelFacts { anonymous: boolean; hasPlan: boolean; audience: { id: string; createdAt: number } | null; latestResult: { id: string; createdAt: number } | null; freeBuild: "free" | "pay-first"; answers: FunnelAnswers; returned: WhopStatus | null; now: number }`
  - `type FunnelStage = "none" | "is-it-you" | "lens" | "building" | "build-failed" | "unreadable" | "pay-first" | "reveal" | "unlocking" | "upload" | "account" | "testing" | "test-failed" | "done"`
  - `interface FunnelView { stage: FunnelStage; notice: "payment-failed" | null; audienceId: string | null; resultId: string | null }`
  - `funnelStep(f: FunnelFacts): FunnelView`; `funnelAudienceOf(f: Pick<FunnelFacts, "audience" | "answers">): string | null`; `isRunning(since: number | undefined, now: number, ms: number): boolean`
  - `RESUME_BUILD_MS = 360_000`, `RESUME_TEST_MS = 360_000`, `CLOCK_SKEW_MS = 300_000`
  - `FUNNEL_ANSWERS_KEY = "attila.funnel.v2"`; `readAnswers(store: Pick<Storage, "getItem">): FunnelAnswers`; `writeAnswers(store: Pick<Storage, "getItem" | "setItem">, patch: FunnelAnswers): FunnelAnswers`; `clearAnswers(store: Pick<Storage, "removeItem">): void`; `answersFor(answers: FunnelAnswers, userId: string): FunnelAnswers`
  - `whopReturnOf(params: URLSearchParams): { status: WhopStatus | null; paymentId: string | null }`; `addressWithoutReturn(url: URL): string`; `funnelReturnPath(audienceId: string | null): string`; `FUNNEL_ENTRY = "/audience/new?funnel=1"`. (`FUNNEL_RETURN_PATH` stays until Task 14 removes its last user.)
  - `cookieAction(mode: FunnelMode, param: string | null, cookieValue: string | undefined): "set" | "clear" | "keep"`; `funnelOnInRequest(mode: FunnelMode, cookieHeader: string | null): boolean`

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-next/__tests__/step.test.ts` (replace the file):
```ts
import { describe, expect, it } from "vitest";
import { CLOCK_SKEW_MS, RESUME_BUILD_MS, RESUME_TEST_MS, funnelAudienceOf, funnelStep, type FunnelFacts } from "../step";

const NOW = 1_765_100_000_000;
const fresh: FunnelFacts = {
  anonymous: true,
  hasPlan: false,
  audience: null,
  latestResult: null,
  freeBuild: "free",
  answers: { handle: "nia.tests", platform: "tiktok" },
  returned: null,
  now: NOW,
};
const at = (f: Partial<FunnelFacts>) => funnelStep({ ...fresh, ...f }).stage;
const asked = { handle: "nia.tests", platform: "tiktok" as const, isOwn: true, lens: "grow" as const };
const built = { id: "aud-1", createdAt: NOW - 1_000 };

describe("funnelStep: before paying", () => {
  it("no handle typed on the landing: no cards", () => {
    expect(at({ answers: {} })).toBe("none");
  });
  it("asks is-it-you, then the goal; a build runs only after both", () => {
    expect(at({})).toBe("is-it-you");
    expect(at({ answers: { ...asked, lens: undefined } })).toBe("lens");
    expect(at({ answers: { ...asked, buildStartedAt: NOW - 5_000 } })).toBe("building");
  });
  it("a build left longer than it can run, with no audience, failed", () => {
    expect(at({ answers: { ...asked, buildStartedAt: NOW - RESUME_BUILD_MS } })).toBe("build-failed");
    expect(at({ answers: asked })).toBe("build-failed");
  });
  it("an unreadable own handle shows its card (the free build is still theirs)", () => {
    expect(at({ answers: { ...asked, unreadable: true, buildStartedAt: NOW - 5_000 } })).toBe("unreadable");
  });
  it("over the free builds: the pay-first card after cards 2 and 3", () => {
    expect(at({ freeBuild: "pay-first", answers: { ...asked, lens: undefined } })).toBe("lens");
    expect(at({ freeBuild: "pay-first", answers: asked })).toBe("pay-first");
  });
  it("the audience made: the locked reveal", () => {
    const view = funnelStep({ ...fresh, audience: built, answers: { ...asked, buildStartedAt: NOW - 90_000 } });
    expect(view).toEqual({ stage: "reveal", notice: null, audienceId: "aud-1", resultId: null });
  });
  it("Whop failed or canceled: the reveal with one sentence; no notice without a return", () => {
    const f = { ...fresh, audience: built, answers: { ...asked, buildStartedAt: NOW - 90_000 } };
    expect(funnelStep({ ...f, returned: "failed" }).notice).toBe("payment-failed");
    expect(funnelStep({ ...f, returned: "canceled" }).notice).toBe("payment-failed");
    expect(funnelStep(f).notice).toBeNull();
  });
});

describe("funnelStep: after paying", () => {
  const ready = { ...fresh, audience: built, answers: { ...asked, buildStartedAt: NOW - 90_000 } };
  it("paid but the plan has not landed: unlocking (a succeeded return or a kept paidAt, never the price again)", () => {
    expect(funnelStep({ ...ready, returned: "succeeded" }).stage).toBe("unlocking");
    expect(funnelStep({ ...ready, answers: { ...ready.answers, paidAt: NOW - 1_000 } }).stage).toBe("unlocking");
  });
  it("own path: the plan landed, an anonymous buyer saves the account while the Test runs, then it runs on", () => {
    expect(funnelStep({ ...ready, hasPlan: true }).stage).toBe("account");
    const saved = { ...ready, hasPlan: true, anonymous: false, answers: { ...ready.answers, paidAt: NOW - 60_000 } };
    expect(funnelStep(saved).stage).toBe("testing");
    expect(funnelStep({ ...saved, answers: { ...saved.answers, testStartedAt: NOW - RESUME_TEST_MS } }).stage).toBe("test-failed");
  });
  it("creator path: upload first, then the account", () => {
    const creator = { ...ready, hasPlan: true, answers: { ...ready.answers, isOwn: false } };
    expect(funnelStep(creator).stage).toBe("upload");
    expect(funnelStep({ ...creator, answers: { ...creator.answers, testStartedAt: NOW - 1_000 } }).stage).toBe("account");
  });
  it("pay-first: after paying the build runs, under the account card while anonymous", () => {
    const payFirst = { ...fresh, freeBuild: "pay-first" as const, hasPlan: true, answers: { ...asked, paidAt: NOW - 1_000 } };
    expect(funnelStep(payFirst).stage).toBe("account");
    expect(funnelStep({ ...payFirst, anonymous: false }).stage).toBe("building");
  });
  it("the first result made in this funnel ends it; an older Test does not", () => {
    const saved = { ...ready, hasPlan: true, anonymous: false, answers: { ...ready.answers, paidAt: NOW - 60_000, testStartedAt: NOW - 30_000 } };
    expect(funnelStep({ ...saved, latestResult: { id: "res-1", createdAt: NOW - 1_000 } })).toEqual({
      stage: "done", notice: null, audienceId: "aud-1", resultId: "res-1",
    });
    expect(funnelStep({ ...saved, latestResult: { id: "old", createdAt: NOW - 30_000 - CLOCK_SKEW_MS - 1 } }).stage).toBe("testing");
  });
});

describe("funnelStep: who never sees cards", () => {
  it("a member with a plan who did not pay in this funnel", () => {
    expect(at({ anonymous: false, hasPlan: true, answers: asked })).toBe("none");
  });
  it("a signed-in visitor without a plan gets the cards", () => {
    expect(at({ anonymous: false })).toBe("is-it-you");
  });
});

describe("funnelAudienceOf", () => {
  it("the id the build's done frame named here wins", () => {
    expect(funnelAudienceOf({ audience: null, answers: { audienceId: "aud-9" } })).toBe("aud-9");
  });
  it("else the newest own audience made after this browser started the build (with clock slack)", () => {
    const answers = { buildStartedAt: NOW };
    expect(funnelAudienceOf({ audience: { id: "a", createdAt: NOW - CLOCK_SKEW_MS + 1 }, answers })).toBe("a");
    expect(funnelAudienceOf({ audience: { id: "a", createdAt: NOW - CLOCK_SKEW_MS - 1 }, answers })).toBeNull();
    expect(funnelAudienceOf({ audience: { id: "a", createdAt: NOW }, answers: {} })).toBeNull();
  });
});
```

`src/lib/funnel-next/__tests__/answers.test.ts` (replace the file):
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { FUNNEL_ANSWERS_KEY, answersFor, clearAnswers, readAnswers, writeAnswers } from "../answers";

function memory(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}
const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";

afterEach(() => vi.restoreAllMocks());

describe("answers", () => {
  it("reads nothing as empty answers", () => {
    expect(readAnswers(memory())).toEqual({});
  });
  it("merges a patch and keeps every answer of the handle-first funnel", () => {
    const s = memory();
    writeAnswers(s, { userId: USER, handle: "nia.tests", platform: "tiktok" });
    writeAnswers(s, { isOwn: false, lens: "sell", unreadable: true, buildStartedAt: 1, audienceId: AUD, paidAt: 2, testStartedAt: 3 });
    expect(readAnswers(s)).toEqual({
      userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: false, lens: "sell",
      unreadable: true, buildStartedAt: 1, audienceId: AUD, paidAt: 2, testStartedAt: 3,
    });
  });
  it("drops what is not an answer, and says so in the log", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const s = memory({ [FUNNEL_ANSWERS_KEY]: JSON.stringify({ platform: "youtube", handle: "Not A Handle", lens: "authority", isOwn: "yes", paidAt: "soon", niche: "comedy" }) });
    expect(readAnswers(s)).toEqual({});
    expect(warn).toHaveBeenCalledWith("[funnel] kept answers dropped", ["platform", "handle", "lens", "isOwn", "paidAt", "niche"]);
  });
  it("survives broken JSON", () => {
    expect(readAnswers(memory({ [FUNNEL_ANSWERS_KEY]: "{" }))).toEqual({});
  });
  it("a store that refuses to write (Safari private mode) keeps the answers for this page and logs it", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const full = { getItem: () => null, setItem: () => { throw new DOMException("quota", "QuotaExceededError"); } };
    expect(writeAnswers(full, { handle: "nia.tests" })).toEqual({ handle: "nia.tests" });
    expect(warn).toHaveBeenCalledWith("[funnel] answers not kept", expect.any(DOMException));
  });
  it("clears", () => {
    const s = memory();
    writeAnswers(s, { handle: "nia.tests" });
    clearAnswers(s);
    expect(readAnswers(s)).toEqual({});
  });
});

describe("answersFor", () => {
  it("another user's answers are not this user's", () => {
    expect(answersFor({ userId: USER, handle: "a" }, "someone-else")).toEqual({});
    expect(answersFor({ userId: USER, handle: "a" }, USER)).toEqual({ userId: USER, handle: "a" });
    expect(answersFor({ handle: "a" }, USER)).toEqual({ handle: "a" });
  });
});
```

`src/lib/funnel-next/__tests__/whop-return.test.ts` (replace the file):
```ts
import { describe, expect, it } from "vitest";
import { addressWithoutReturn, funnelReturnPath, whopReturnOf } from "../whop-return";

describe("whopReturnOf", () => {
  it("reads Whop's status and payment on the funnel's return address", () => {
    expect(whopReturnOf(new URLSearchParams("funnel=paid&payment=pay_1&status=succeeded"))).toEqual({ status: "succeeded", paymentId: "pay_1" });
    expect(whopReturnOf(new URLSearchParams("funnel=paid&status=failed")).status).toBe("failed");
    expect(whopReturnOf(new URLSearchParams("funnel=paid&status=canceled")).status).toBe("canceled");
  });
  it("a status without funnel=paid, or an unknown one, is no return", () => {
    expect(whopReturnOf(new URLSearchParams("status=succeeded"))).toEqual({ status: null, paymentId: null });
    expect(whopReturnOf(new URLSearchParams("funnel=paid&status=paid"))).toEqual({ status: null, paymentId: null });
  });
});

describe("addressWithoutReturn", () => {
  it("drops payment and status, marks the funnel, keeps other params and the hash", () => {
    const u = new URL("https://attilalabs.com/audience/aud-1?funnel=paid&tab=x&payment=pay_1&status=succeeded#top");
    expect(addressWithoutReturn(u)).toBe("/audience/aud-1?funnel=1&tab=x#top");
  });
});

describe("funnelReturnPath", () => {
  it("the audience page when the build made one, the build page before", () => {
    expect(funnelReturnPath("0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa")).toBe("/audience/0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa?funnel=paid");
    expect(funnelReturnPath(null)).toBe("/audience/new?funnel=paid");
  });
});
```

In `src/lib/funnel-next/__tests__/switch.test.ts`, replace the `describe("cookieAction", …)` block and add one block:
```ts
describe("cookieAction", () => {
  it("off clears a cookie left from before and sets none", () => {
    expect(cookieAction("off", "v2", "1")).toBe("clear");
    expect(cookieAction("off", "v2", "0")).toBe("clear");
    expect(cookieAction("off", "v2", undefined)).toBe("keep");
  });
  it("on sets the cookie until it reads 1", () => {
    expect(cookieAction("on", null, undefined)).toBe("set");
    expect(cookieAction("on", null, "0")).toBe("set");
    expect(cookieAction("on", null, "1")).toBe("keep");
  });
  it("preview sets it only for ?funnel=v2", () => {
    expect(cookieAction("preview", "v2", undefined)).toBe("set");
    expect(cookieAction("preview", "v2", "0")).toBe("set");
    expect(cookieAction("preview", null, undefined)).toBe("keep");
    expect(cookieAction("preview", "1", undefined)).toBe("keep");
    expect(cookieAction("preview", null, "1")).toBe("keep");
  });
});

describe("funnelOnInRequest", () => {
  it("reads the request's cookie header (route handlers: no next/headers)", () => {
    expect(funnelOnInRequest("on", null)).toBe(true);
    expect(funnelOnInRequest("preview", `a=1; ${FUNNEL_COOKIE}=1`)).toBe(true);
    expect(funnelOnInRequest("preview", `${FUNNEL_COOKIE}=0`)).toBe(false);
    expect(funnelOnInRequest("preview", null)).toBe(false);
    expect(funnelOnInRequest("off", `${FUNNEL_COOKIE}=1`)).toBe(false);
  });
});
```
and add `funnelOnInRequest` to that file's import from `"../switch"`.

`src/lib/funnel-next/__tests__/proxy-cookie.test.ts`: replace the imports and `afterEach` with
```ts
/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { applyFunnelCookie } from "../proxy-cookie";

const at = (path: string, cookie?: string) =>
  new NextRequest(`https://attilalabs.com${path}`, cookie ? { headers: { cookie } } : undefined);

afterEach(() => {
  vi.unstubAllEnvs();
});
```
replace every `process.env.FUNNEL_V2 = "<mode>";` with `vi.stubEnv("FUNNEL_V2", "<mode>");`, and add inside the `describe`:
```ts
  it("on: a cookie that does not read 1 is set again (server and browser agree)", () => {
    vi.stubEnv("FUNNEL_V2", "on");
    const res = applyFunnelCookie(at("/", "funnel_v2=0"), NextResponse.next());
    expect(res.cookies.get("funnel_v2")?.value).toBe("1");
  });
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next`
Expected: FAIL (missing exports `funnelAudienceOf`, `answersFor`, `funnelReturnPath`, `funnelOnInRequest`; old stage names).

- [ ] **Step 3: Implement**

`src/lib/funnel-next/step.ts` (replace the file):
```ts
/**
 * Which stage the handle-first funnel is at (spec 2026-12-07 handle-first, §1 "Resume" and §3). Pure: the
 * server's facts and the answers kept in this browser in, one stage out, so leaving at any point and coming
 * back reopens the same card.
 */
import type { IntentLens } from "@/lib/audience/intent-lens";

export type FunnelPlatform = "tiktok" | "instagram";

export interface FunnelAnswers {
  /** Whose answers these are: another user's are cleared (`answersFor`). */
  userId?: string;
  handle?: string;
  platform?: FunnelPlatform;
  /** Card 2: their own account (`personal` build) or a creator they look up to (`target`). */
  isOwn?: boolean;
  /** Card 3: the build's goal ("More views" → grow, "More sales" → sell); the build starts only after it. */
  lens?: IntentLens;
  /** The last build read nothing usable (private, unknown, no posts, too few to build from). */
  unreadable?: true;
  /** When this browser started the build (ms since epoch). */
  buildStartedAt?: number;
  /** The audience the build's `done` frame named, read here. */
  audienceId?: string;
  /** Whop returned `status=succeeded` here, or the modal reported the payment (ms). Grants nothing. */
  paidAt?: number;
  /** When this browser started the first Test (ms). */
  testStartedAt?: number;
}

export type WhopStatus = "succeeded" | "failed" | "canceled";

export interface FunnelFacts {
  anonymous: boolean;
  /** A paid plan or a running trial on this user. */
  hasPlan: boolean;
  /** The newest audience of their own (not General, not a preset). */
  audience: { id: string; createdAt: number } | null;
  /** The newest Test result. */
  latestResult: { id: string; createdAt: number } | null;
  /** Whether the next build may run before payment (the free-build gate and the per-IP bucket, unspent). */
  freeBuild: "free" | "pay-first";
  answers: FunnelAnswers;
  /** Whop's `status` on a `funnel=paid` return, read once. */
  returned: WhopStatus | null;
  now: number;
}

export type FunnelStage =
  | "none"
  | "is-it-you"
  | "lens"
  | "building"
  | "build-failed"
  | "unreadable"
  | "pay-first"
  | "reveal"
  | "unlocking"
  | "upload"
  | "account"
  | "testing"
  | "test-failed"
  | "done";

export interface FunnelView {
  stage: FunnelStage;
  notice: "payment-failed" | null;
  audienceId: string | null;
  resultId: string | null;
}

/** A build started less than this long ago may still be running (calibrate's maxDuration is 300 s). */
export const RESUME_BUILD_MS = 6 * 60_000;
/** A Test started less than this long ago may still be running (analyze's maxDuration is 300 s). */
export const RESUME_TEST_MS = 6 * 60_000;
/** Browser and database clocks differ: times compared across them get this much slack. */
export const CLOCK_SKEW_MS = 5 * 60_000;

const NONE: FunnelView = { stage: "none", notice: null, audienceId: null, resultId: null };

export function isRunning(since: number | undefined, now: number, ms: number): boolean {
  return since !== undefined && now - since < ms;
}

/**
 * The audience this funnel made: the one the build's `done` frame named here, else the newest own audience made
 * after this browser started the build (it finished while the visitor was away). An older audience is not it.
 */
export function funnelAudienceOf(f: Pick<FunnelFacts, "audience" | "answers">): string | null {
  if (f.answers.audienceId) return f.answers.audienceId;
  const started = f.answers.buildStartedAt;
  if (!f.audience || started === undefined) return null;
  return f.audience.createdAt >= started - CLOCK_SKEW_MS ? f.audience.id : null;
}

const noticeOf = (f: FunnelFacts): FunnelView["notice"] =>
  f.returned === "failed" || f.returned === "canceled" ? "payment-failed" : null;

export function funnelStep(f: FunnelFacts): FunnelView {
  const a = f.answers;
  if (a.handle === undefined) return NONE;
  const paid = f.hasPlan || f.returned === "succeeded" || a.paidAt !== undefined;
  // A member with a plan who did not pay in this funnel never gets its cards.
  if (!f.anonymous && f.hasPlan && a.paidAt === undefined && f.returned !== "succeeded") return NONE;

  const audienceId = funnelAudienceOf(f);
  const at = (stage: FunnelStage, notice: FunnelView["notice"] = null): FunnelView => ({ stage, notice, audienceId, resultId: null });

  // The first result: a Test made after this funnel's Test (or payment) started; an older Test is not it.
  const since = a.testStartedAt ?? a.paidAt;
  if (audienceId && f.latestResult && since !== undefined && f.latestResult.createdAt >= since - CLOCK_SKEW_MS) {
    return { stage: "done", notice: null, audienceId, resultId: f.latestResult.id };
  }

  // Cards 2 and 3 come before any build: card 3's answer is the build's goal (owner ruling 2026-12-07).
  if (a.isOwn === undefined) return at("is-it-you");
  if (a.lens === undefined) return at("lens");

  if (!audienceId) {
    if (a.unreadable) return at("unreadable");
    if (paid) {
      if (!f.hasPlan) return at("unlocking");
      // Pay-first: the build runs after payment, under "Save your account" while the buyer is anonymous.
      return at(f.anonymous ? "account" : "building");
    }
    if (isRunning(a.buildStartedAt, f.now, RESUME_BUILD_MS)) return at("building");
    if (f.freeBuild === "pay-first") return at("pay-first", noticeOf(f));
    return at("build-failed");
  }

  if (!paid) return at("reveal", noticeOf(f));
  if (!f.hasPlan) return at("unlocking");
  if (a.isOwn === false && a.testStartedAt === undefined) return at("upload");
  if (f.anonymous) return at("account");
  if (a.testStartedAt !== undefined && !isRunning(a.testStartedAt, f.now, RESUME_TEST_MS)) return at("test-failed");
  return at("testing");
}
```

`src/lib/funnel-next/answers.ts` (replace the file):
```ts
import type { FunnelAnswers } from "./step";

/** The visitor's answers, kept in this browser across reloads and the Whop round-trip. `v2`: the handle-first
 *  answers (the teaser-first `v1` never shipped). */
export const FUNNEL_ANSWERS_KEY = "attila.funnel.v2";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** TikTok's handle rule (`HANDLE_PATTERN`, posted.ts:32) covers Instagram's (`[a-z0-9._]{1,30}`). */
const HANDLE = /^[a-z0-9._]{1,50}$/;
const time = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function clean(raw: unknown): FunnelAnswers {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: FunnelAnswers = {};
  if (typeof r.userId === "string" && UUID.test(r.userId)) out.userId = r.userId;
  if (typeof r.handle === "string" && HANDLE.test(r.handle)) out.handle = r.handle;
  if (r.platform === "tiktok" || r.platform === "instagram") out.platform = r.platform;
  if (typeof r.isOwn === "boolean") out.isOwn = r.isOwn;
  if (r.lens === "grow" || r.lens === "sell") out.lens = r.lens;
  if (r.unreadable === true) out.unreadable = true;
  if (time(r.buildStartedAt)) out.buildStartedAt = r.buildStartedAt;
  if (typeof r.audienceId === "string" && UUID.test(r.audienceId)) out.audienceId = r.audienceId;
  if (time(r.paidAt)) out.paidAt = r.paidAt;
  if (time(r.testStartedAt)) out.testStartedAt = r.testStartedAt;
  return out;
}

export function readAnswers(store: Pick<Storage, "getItem">): FunnelAnswers {
  let raw: unknown;
  try {
    raw = JSON.parse(store.getItem(FUNNEL_ANSWERS_KEY) ?? "null");
  } catch {
    return {};
  }
  const kept = clean(raw);
  if (raw && typeof raw === "object") {
    const dropped = Object.keys(raw as object).filter((k) => !(k in kept) && (raw as Record<string, unknown>)[k] !== undefined);
    if (dropped.length) console.warn("[funnel] kept answers dropped", dropped);
  }
  return kept;
}

/** Merges a patch (an `undefined` value removes that answer). A store that refuses to write keeps the answers
 *  for this page only, and says so in the log. */
export function writeAnswers(store: Pick<Storage, "getItem" | "setItem">, patch: FunnelAnswers): FunnelAnswers {
  const next = clean({ ...readAnswers(store), ...patch });
  try {
    store.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn("[funnel] answers not kept", e);
  }
  return next;
}

export function clearAnswers(store: Pick<Storage, "removeItem">): void {
  store.removeItem(FUNNEL_ANSWERS_KEY);
}

/** Answers kept for another user are not this user's (a shared browser, another sign-in). */
export function answersFor(answers: FunnelAnswers, userId: string): FunnelAnswers {
  return answers.userId !== undefined && answers.userId !== userId ? {} : answers;
}
```
(`JSON.stringify` drops `undefined` values, so `writeAnswers(store, { unreadable: undefined })` removes that answer.)

`src/lib/funnel-next/whop-return.ts` (replace the file):
```ts
import type { WhopStatus } from "./step";

/** Teaser-first's return. Its last user (the checkout route) moves to `funnelReturnPath` in Task 14. */
export const FUNNEL_RETURN_PATH = "/feed?funnel=paid";

/** Where the landing's field opens the app: the build page, under the cards. */
export const FUNNEL_ENTRY = "/audience/new?funnel=1";

/** Where Whop sends the funnel's buyer back: the audience the build made, or the build page (pay-first). The
 *  checkout route passes only an id it read from the caller's own row (Task 14). */
export function funnelReturnPath(audienceId: string | null): string {
  return audienceId ? `/audience/${encodeURIComponent(audienceId)}?funnel=paid` : "/audience/new?funnel=paid";
}

const STATUSES: readonly WhopStatus[] = ["succeeded", "failed", "canceled"];
const NO_RETURN = { status: null, paymentId: null } as const;

/** Whop appends `payment` and `status` to the return address; read only on the funnel's own (`funnel=paid`). */
export function whopReturnOf(params: URLSearchParams): { status: WhopStatus | null; paymentId: string | null } {
  if (params.get("funnel") !== "paid") return NO_RETURN;
  const status = params.get("status");
  if (!STATUSES.includes(status as WhopStatus)) return NO_RETURN;
  return { status: status as WhopStatus, paymentId: params.get("payment") };
}

/** The address with Whop's marks gone, so a reload does not read the return twice. */
export function addressWithoutReturn(url: URL): string {
  const kept = [...new URLSearchParams(url.search)].filter(([k]) => k !== "payment" && k !== "status" && k !== "funnel");
  return `${url.pathname}?${new URLSearchParams([["funnel", "1"], ...kept]).toString()}${url.hash}`;
}
```

`src/lib/funnel-next/switch.ts` — replace `cookieAction` and add `funnelOnInRequest` at the end:
```ts
/** What the proxy does with the cookie on a response, from the cookie's value (not its presence: the server
 *  and the browser both read "1", so any other value must not count as on). */
export function cookieAction(mode: FunnelMode, param: string | null, cookieValue: string | undefined): "set" | "clear" | "keep" {
  if (mode === "off") return cookieValue !== undefined ? "clear" : "keep";
  if (mode === "on") return cookieValue === "1" ? "keep" : "set";
  return param === FUNNEL_PREVIEW_PARAM && cookieValue !== "1" ? "set" : "keep";
}
```
```ts
/** A route handler's answer, from the request's own `cookie` header (no `next/headers` needed). */
export function funnelOnInRequest(mode: FunnelMode, cookieHeader: string | null): boolean {
  return funnelOnFor(mode, cookieSaysOn(cookieHeader ?? "") ? "1" : undefined);
}
```

`src/lib/funnel-next/proxy-cookie.ts` — the third argument becomes the value:
```ts
  const action = cookieAction(
    funnelModeOf(process.env.FUNNEL_V2),
    request.nextUrl.searchParams.get("funnel"),
    request.cookies.get(FUNNEL_COOKIE)?.value,
  );
```

- [ ] **Step 4: Run the tests and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next src/lib/supabase/__tests__`
Expected: PASS. tsc: exit 0 (the checkout route still imports `FUNNEL_RETURN_PATH`, which stays).

- [ ] **Step 5: Commit**

```bash
git fetch -q origin
git add src/lib/funnel-next
git commit -m "feat(funnel): handle-first funnelStep and answers; Whop return only on funnel=paid; cookie read by value"
```

---

### Task 10: The words, the handle reader, in-app browsers

Rewrites Task 4's `FUNNEL_WORDS` (keeps its no-digit guard, adds a spelled-number guard: the deferred "about two minutes" finding), reads a handle or a pasted profile link with the platform switch, and detects the in-app browsers where Google sign-in is refused.

**Files:**
- Modify: `src/lib/funnel-next/words.ts` (rewrite)
- Create: `src/lib/funnel-next/actions.ts`, `src/lib/funnel-next/handle.ts`, `src/lib/funnel-next/platforms.ts`, `src/lib/funnel-next/in-app.ts`
- Test: `src/lib/funnel-next/__tests__/words.test.ts`, `__tests__/actions.test.ts`, `__tests__/handle.test.ts`, `__tests__/in-app.test.ts`

**Interfaces:**
- Consumes: `TRIAL` (`src/lib/pricing.ts`); `normalizeHandle` (`src/lib/schemas/competitor.ts:9`); `HANDLE_PATTERN` (`src/lib/posted/posted.ts:32`); `FunnelPlatform` (Task 9).
- Produces: `FUNNEL_WORDS` (shape below; functions take a bare handle); `lockedAction(isOwn: boolean): string`; `payFirstAction(): string`; `interface FunnelHandle { platform: FunnelPlatform; handle: string }`; `readHandle(raw: string, picked: FunnelPlatform): FunnelHandle | null`; `linkPlatformOf(raw: string): FunnelPlatform | null`; `INSTAGRAM_IN_FUNNEL: boolean` (false); `isInAppBrowser(ua: string): boolean`.

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-next/__tests__/words.test.ts` (replace the file):
```ts
import { describe, expect, it } from "vitest";
import { FUNNEL_WORDS } from "../words";

function leaves(v: unknown, path = "FUNNEL_WORDS"): [string, string][] {
  if (typeof v === "string") return [[path, v]];
  if (typeof v === "function") return [[path, String(v("x"))]];
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => leaves(x, `${path}.${k}`));
  return [];
}

describe("FUNNEL_WORDS", () => {
  it("holds no typed number: every number on a card comes from data", () => {
    expect(leaves(FUNNEL_WORDS).filter(([, s]) => /\d/.test(s))).toEqual([]);
  });
  it("holds no spelled-out number either (a guess like 'about two minutes' is a typed number)", () => {
    const spelled = /\b(one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|hundred|thousand)\b/i;
    expect(leaves(FUNNEL_WORDS).filter(([, s]) => spelled.test(s))).toEqual([]);
  });
  it("the creator path never says 'your audience'", () => {
    expect(FUNNEL_WORDS.audienceOf("nia.tests", false)).toBe("@nia.tests's audience");
    expect(FUNNEL_WORDS.audienceOf("nia.tests", true)).toBe("your audience");
  });
});
```

`src/lib/funnel-next/__tests__/actions.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { TRIAL } from "@/lib/pricing";
import { lockedAction, payFirstAction } from "../actions";

describe("the words that carry the price", () => {
  it("come from TRIAL, never typed", () => {
    expect(lockedAction(true)).toBe(`Your latest post, played to them — ${TRIAL.price}`);
    expect(lockedAction(false)).toBe(`Test your first video on them — ${TRIAL.price}`);
    expect(payFirstAction()).toBe(`Your audience builds the moment you start — ${TRIAL.price}`);
  });
});
```

`src/lib/funnel-next/__tests__/handle.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { linkPlatformOf, readHandle } from "../handle";

describe("readHandle with the platform switch", () => {
  it("a handle typed with or without @ takes the switch's platform", () => {
    expect(readHandle("@Nia.Tests", "tiktok")).toEqual({ platform: "tiktok", handle: "nia.tests" });
    expect(readHandle(" nia_tests ", "instagram")).toEqual({ platform: "instagram", handle: "nia_tests" });
  });
  it("a pasted profile link sets the platform, whatever the switch says", () => {
    expect(readHandle("https://www.tiktok.com/@zachking?lang=en", "instagram")).toEqual({ platform: "tiktok", handle: "zachking" });
    expect(readHandle("tiktok.com/@zachking/video/7312345678901234567", "instagram")).toEqual({ platform: "tiktok", handle: "zachking" });
    expect(readHandle("https://www.instagram.com/zachking/?igsh=abc", "tiktok")).toEqual({ platform: "instagram", handle: "zachking" });
    expect(readHandle("instagram.com/zachking", "tiktok")).toEqual({ platform: "instagram", handle: "zachking" });
  });
  it("not a handle", () => {
    expect(readHandle("", "tiktok")).toBeNull();
    expect(readHandle("two words", "tiktok")).toBeNull();
    expect(readHandle("https://www.instagram.com/reel/C9xYz/", "tiktok")).toBeNull();
    expect(readHandle("a".repeat(31), "instagram")).toBeNull();
    expect(readHandle("https://evil-tiktok.com/@x", "instagram")).toEqual(null);
  });
});

describe("linkPlatformOf", () => {
  it("names the platform of a pasted profile link only", () => {
    expect(linkPlatformOf("https://www.instagram.com/zachking/")).toBe("instagram");
    expect(linkPlatformOf("m.tiktok.com/@zachking")).toBe("tiktok");
    expect(linkPlatformOf("zachking")).toBeNull();
  });
});
```
(`https://evil-tiktok.com/@x` with the Instagram switch: not a TikTok host, and `https://evil-tiktok.com/@x` is not an Instagram handle either, so null.)

`src/lib/funnel-next/__tests__/in-app.test.ts` — the old plan's Task 9 test, verbatim:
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
These strings are of the published forms; they are not captured from a device. Task 19's live walk records the real TikTok and Instagram strings on the owner's iPhone and adds them here.

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next/__tests__/words.test.ts src/lib/funnel-next/__tests__/actions.test.ts src/lib/funnel-next/__tests__/handle.test.ts src/lib/funnel-next/__tests__/in-app.test.ts`
Expected: FAIL (unresolved imports; `audienceOf` missing).

- [ ] **Step 3: Implement**

`src/lib/funnel-next/words.ts` (replace the file):
```ts
/**
 * Every word the funnel says (spec 2026-12-07 handle-first, §1 and §3). No digit and no spelled-out number may
 * appear here (words.test.ts): counts come from data, the price from TRIAL (actions.ts). Functions take a bare
 * handle (no "@").
 */
export const FUNNEL_WORDS = {
  dialogTitle: "Set up Attila",
  audienceOf: (handle: string, isOwn: boolean) => (isOwn ? "your audience" : `@${handle}'s audience`),
  field: {
    label: "Your handle",
    at: "@",
    placeholder: "yourhandle",
    platform: "Where you post",
    tiktok: "TikTok",
    instagram: "Instagram",
    go: "Build my audience, free",
    alreadyPaid: "Already paid? Sign in",
    open: "Open Attila",
    invalid: "That doesn't look like a handle. Type it as it shows on your profile.",
    noSession: "Attila couldn't start just now. Try again in a moment.",
  },
  isItYou: {
    title: (handle: string) => `Is @${handle} you?`,
    yes: "Yes, it's me",
    no: "No, a creator I look up to",
  },
  lens: { title: "What do you want from your next post?", views: "More views", sales: "More sales" },
  building: {
    title: (handle: string, isOwn: boolean) => (isOwn ? "Building your audience" : `Building @${handle}'s audience`),
    followers: "followers",
    reading: (handle: string) => `Reading @${handle}…`,
  },
  unreadable: {
    lead: (handle: string) => `We couldn't read @${handle}. It may be private, or have no posts yet.`,
    offer: "No posts yet? Use a creator you'd like to grow like",
    go: "Build their audience",
  },
  buildFailed: { lead: "The build stopped before it finished. Nothing was charged.", retry: "Try again" },
  reveal: { paymentFailed: "The payment didn't go through. Nothing was charged." },
  unlocking: {
    title: "Unlocking your trial…",
    still: "Payment received. Your trial is still on its way; this page keeps checking.",
  },
  account: {
    title: "Save your account",
    lead: "Your trial is on. Save it to this email so you never lose it.",
    email: "Email",
    send: "Send code",
    code: "The code from your email",
    save: "Save",
    resend: "Send again",
    otherEmail: "Use a different email",
    google: "Continue with Google",
    failed: "That didn't work. Check the code and try again.",
    unavailable: "Saving is unavailable right now.",
    taken: "This email already has an account. Use a different email.",
    restoreTitle: "Sign in to your account",
    restoreLead: "Sign in with the email you paid with. Your trial moves to that account.",
    restoreTaken: "This email already has an account. We sent a code to sign in, and your trial moves there.",
    verifyEmail: "Sign in with an email code to restore",
    targetHasPlan: "That account already has a plan, so your new trial stays where it is.",
  },
  upload: {
    title: "Upload your video",
    missingLatest: "We couldn't find your latest post. Upload it here instead.",
    creatorLead: (handle: string) => `Upload a video to test it on @${handle}'s audience.`,
    pick: "Choose a video",
    uploading: "Uploading…",
    failed: "The upload didn't finish. Try again.",
  },
  testing: {
    title: (isOwn: boolean) => (isOwn ? "Testing your latest post" : "Testing your video"),
    running: "Playing it to the audience…",
    failed: "The Test didn't finish.",
    retry: "Try again",
  },
} as const;
```
(`words.test.ts` calls each function with `"x"`; the two-argument ones read `undefined` as falsy, which the test only scans for digits.)

`src/lib/funnel-next/actions.ts`:
```ts
import { TRIAL } from "@/lib/pricing";

/** The reveal's locked card (spec §1, screen 5): the own path tests their latest post, the creator path a video they upload. */
export function lockedAction(isOwn: boolean): string {
  return `${isOwn ? "Your latest post, played to them" : "Test your first video on them"} — ${TRIAL.price}`;
}

/** The pay-first card (spec §1 "Pay-first"). */
export function payFirstAction(): string {
  return `Your audience builds the moment you start — ${TRIAL.price}`;
}
```

`src/lib/funnel-next/platforms.ts`:
```ts
/** Instagram in the funnel: hidden until Instagram parity PR1 is on main (spec §3, last row). Task 17 sets it true. */
export const INSTAGRAM_IN_FUNNEL = false;
```

`src/lib/funnel-next/handle.ts`:
```ts
import { HANDLE_PATTERN } from "@/lib/posted/posted";
import { normalizeHandle } from "@/lib/schemas/competitor";

import type { FunnelPlatform } from "./step";

/**
 * A handle typed into the landing's field, or a pasted profile link (spec §1, screen 1): the link's site sets the
 * platform; a bare handle takes the switch's. TikTok keeps the app's own rule (`HANDLE_PATTERN`); Instagram's is
 * `[a-z0-9._]{1,30}` (the Instagram parity spec §1.1). Replaced by that session's `parseHandle` in Task 17.
 */
export interface FunnelHandle {
  platform: FunnelPlatform;
  handle: string;
}

const IG_HANDLE = /^[a-z0-9._]{1,30}$/;
const IG_NOT_A_PROFILE = new Set(["p", "reel", "reels", "tv", "stories", "explore", "accounts"]);

function urlOf(raw: string): URL | null {
  const t = raw.trim();
  if (!/^(https?:\/\/)?[^\s/]+\.[a-z]{2,}\//i.test(t)) return null;
  try {
    return new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    return null;
  }
}

const onSite = (host: string, site: string) => host === site || host.endsWith(`.${site}`);

/** The platform of a pasted profile link; null for anything else (a bare handle included). */
export function linkPlatformOf(raw: string): FunnelPlatform | null {
  const url = urlOf(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (onSite(host, "tiktok.com")) return "tiktok";
  if (onSite(host, "instagram.com")) return "instagram";
  return null;
}

function tiktok(raw: string): FunnelHandle | null {
  const handle = normalizeHandle(raw);
  return HANDLE_PATTERN.test(handle) ? { platform: "tiktok", handle } : null;
}

function instagram(handle: string): FunnelHandle | null {
  return IG_HANDLE.test(handle) ? { platform: "instagram", handle } : null;
}

export function readHandle(raw: string, picked: FunnelPlatform): FunnelHandle | null {
  const site = linkPlatformOf(raw);
  if (site === "tiktok") return tiktok(raw);
  if (site === "instagram") {
    const first = urlOf(raw)!.pathname.split("/").filter(Boolean)[0]?.toLowerCase() ?? "";
    return IG_NOT_A_PROFILE.has(first) ? null : instagram(first);
  }
  if (urlOf(raw)) return null; // a link to anywhere else
  return picked === "tiktok" ? tiktok(raw) : instagram(raw.trim().replace(/^@/, "").toLowerCase());
}
```
(`normalizeHandle` reads `tiktok.com/@name` out of a link and strips a leading `@` from a bare handle, lower case.)

`src/lib/funnel-next/in-app.ts` — the old plan's Task 9 code, verbatim:
```ts
/** TikTok, Instagram and Facebook open links in their own web views. Google refuses sign-in there
 *  (`disallowed_useragent`), so card 7 hides the Google button in them. */
const IN_APP = /musical_ly|BytedanceWebview|trill_|\bInstagram\b|FBAN|FBAV/;

export function isInAppBrowser(ua: string): boolean {
  return IN_APP.test(ua);
}
```

- [ ] **Step 4: Run the tests and tsc** — same command as Step 2, then the whole `src/lib/funnel-next` folder, then tsc. Expected: PASS; exit 0.

- [ ] **Step 5: Commit**

```bash
git fetch -q origin
git add src/lib/funnel-next
git commit -m "feat(funnel): handle-first words (no digits, no spelled numbers); handle and profile-link reader; in-app browsers"
```

---

### Task 11: The server facts and the per-IP free-build bucket

**Files:**
- Create: `src/lib/funnel-next/client-ip.ts`, `src/lib/funnel-next/ip-bucket.ts`, `src/lib/funnel-next/facts.ts`, `src/app/api/funnel/state/route.ts`
- Modify: `src/lib/http/rate-limit.ts` (export the Redis client), `src/lib/billing/free-build.ts` (`payingRow`, `payingNow`)
- Test: `src/lib/funnel-next/__tests__/client-ip.test.ts`, `__tests__/ip-bucket.test.ts`, `__tests__/facts.test.ts`, `src/app/api/funnel/state/__tests__/route.test.ts`, `src/lib/billing/__tests__/free-build.test.ts` (add cases)

**Interfaces:**
- Consumes: `freeBuildRefusal` (`src/lib/billing/free-build.ts`); `Ratelimit` (`@upstash/ratelimit` 2.0.8: `fixedWindow`, `limit`, `getRemaining`); `funnelModeOf`, `funnelOnInRequest` (Task 9).
- Produces:
  - `clientIpOf(headers: Pick<Headers, "get">): string | null`
  - `FREE_BUILDS_PER_IP_PER_DAY = 3`; `type IpBucketAnswer = "free" | "over" | "open"`; `interface IpLimiter { limit(id: string): Promise<{ success: boolean }>; getRemaining(id: string): Promise<{ remaining: number }> }`; `spendFreeBuild(ip: string | null, limiter?: IpLimiter | null): Promise<IpBucketAnswer>`; `peekFreeBuild(ip: string | null, limiter?: IpLimiter | null): Promise<IpBucketAnswer>`; `PAY_FIRST_REFUSAL = { error: "free_build_cap", reason: "ip_daily_cap", message: string }`
  - `upstashRedis(): Redis | null` (rate-limit.ts)
  - `payingRow(row: Record<string, unknown> | null, now: Date): boolean`; `payingNow(supabase: SupabaseClient, userId: string, now?: Date): Promise<boolean>`
  - `interface ServerFacts { userId: string; anonymous: boolean; hasPlan: boolean; audience: { id: string; createdAt: number } | null; latestResult: { id: string; createdAt: number } | null; freeBuild: "free" | "pay-first" }`; `loadServerFacts(supabase: SupabaseClient, user: { id: string; is_anonymous?: boolean }, ip: string | null, deps?: { now?: Date; peek?: (ip: string | null) => Promise<IpBucketAnswer> }): Promise<ServerFacts>`
  - `GET /api/funnel/state` → 200 `ServerFacts` · 401 · 404 (funnel off for this browser)

The bucket's rule (spec §1, §3): every build a visitor starts before paying spends one of the IP's three a day, a failed or thin read included (each one costs a scrape); the per-user gate (`freeBuildRefusal`) still decides whether the read that succeeded was their one free audience. It applies only while the funnel is on for that browser and only to a user without a plan or trial. It fails open (no store, no IP, a store error), like `rateLimitGuard`: production's Upstash variables are empty today (spec prerequisite 4), so the cap is not enforced in production until the owner sets them.

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-next/__tests__/client-ip.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { clientIpOf } from "../client-ip";

describe("clientIpOf (Vercel's headers)", () => {
  it("prefers x-vercel-forwarded-for, then the first x-forwarded-for entry, then x-real-ip", () => {
    expect(clientIpOf(new Headers({ "x-vercel-forwarded-for": "203.0.113.7", "x-forwarded-for": "198.51.100.1" }))).toBe("203.0.113.7");
    expect(clientIpOf(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe("198.51.100.1");
    expect(clientIpOf(new Headers({ "x-real-ip": "192.0.2.4" }))).toBe("192.0.2.4");
  });
  it("none: null (local dev)", () => {
    expect(clientIpOf(new Headers())).toBeNull();
    expect(clientIpOf(new Headers({ "x-forwarded-for": " " }))).toBeNull();
  });
});
```

`src/lib/funnel-next/__tests__/ip-bucket.test.ts` (the limiter is Upstash, a network store: faked at that boundary):
```ts
import { describe, expect, it, vi } from "vitest";
import { FREE_BUILDS_PER_IP_PER_DAY, peekFreeBuild, spendFreeBuild, type IpLimiter } from "../ip-bucket";

/** Upstash's fixed window, in memory: `max` per id. */
function store(max = FREE_BUILDS_PER_IP_PER_DAY): IpLimiter & { used: Map<string, number> } {
  const used = new Map<string, number>();
  return {
    used,
    async limit(id) {
      const n = (used.get(id) ?? 0) + 1;
      used.set(id, n);
      return { success: n <= max };
    },
    async getRemaining(id) {
      return { remaining: Math.max(0, max - (used.get(id) ?? 0)) };
    },
  };
}

describe("the per-IP free-build bucket", () => {
  it("three builds a day per IP, the fourth is over; another IP is its own", async () => {
    const s = store();
    expect(FREE_BUILDS_PER_IP_PER_DAY).toBe(3);
    for (let i = 0; i < 3; i++) expect(await spendFreeBuild("203.0.113.7", s)).toBe("free");
    expect(await spendFreeBuild("203.0.113.7", s)).toBe("over");
    expect(await spendFreeBuild("198.51.100.1", s)).toBe("free");
  });
  it("peeking spends nothing", async () => {
    const s = store();
    await spendFreeBuild("203.0.113.7", s);
    await spendFreeBuild("203.0.113.7", s);
    expect(await peekFreeBuild("203.0.113.7", s)).toBe("free");
    expect(await peekFreeBuild("203.0.113.7", s)).toBe("free");
    await spendFreeBuild("203.0.113.7", s);
    expect(await peekFreeBuild("203.0.113.7", s)).toBe("over");
    expect(s.used.get("203.0.113.7")).toBe(3);
  });
  it("fails open: no IP, no store, a store error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await spendFreeBuild(null, store())).toBe("open");
    expect(await spendFreeBuild("203.0.113.7", null)).toBe("open");
    const down: IpLimiter = { limit: async () => { throw new Error("ECONNRESET"); }, getRemaining: async () => { throw new Error("ECONNRESET"); } };
    expect(await spendFreeBuild("203.0.113.7", down)).toBe("open");
    expect(await peekFreeBuild("203.0.113.7", down)).toBe("open");
  });
});
```

Add to `src/lib/billing/__tests__/free-build.test.ts` (keep every existing case; reuse its Supabase stub for `payingNow`'s read if it has one, else the inline stub below):
```ts
import { payingNow, payingRow } from "../free-build";

describe("payingRow", () => {
  const now = new Date("2026-12-08T12:00:00Z");
  it("a paid tier or a running trial pays; free or no row does not", () => {
    expect(payingRow({ virtuna_tier: "starter" }, now)).toBe(true);
    expect(payingRow({ virtuna_tier: "free", trial_started_at: "2026-12-07T12:00:00Z", trial_ends_at: "2026-12-10T12:00:00Z" }, now)).toBe(true);
    expect(payingRow({ virtuna_tier: "free", trial_started_at: "2026-12-01T12:00:00Z", trial_ends_at: "2026-12-04T12:00:00Z" }, now)).toBe(false);
    expect(payingRow(null, now)).toBe(false);
  });
});

describe("payingNow", () => {
  const db = (result: { data: unknown; error: unknown }) =>
    ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => result }) }) }) }) as never;
  it("reads the row", async () => {
    expect(await payingNow(db({ data: { virtuna_tier: "pro" }, error: null }), "u1")).toBe(true);
    expect(await payingNow(db({ data: null, error: null }), "u1")).toBe(false);
  });
  it("a read error counts as paying, so the per-IP bucket stays out of a buyer's way", async () => {
    expect(await payingNow(db({ data: null, error: { code: "57014", message: "timeout" } }), "u1")).toBe(true);
  });
});
```
If `isTrialActive` reads other fields than `trialStartedAt` / `trialEndsAt` (check `src/lib/billing/quota.ts`), set the trial row's fields to what it reads.

`src/lib/funnel-next/__tests__/facts.test.ts` (Supabase is the I/O boundary: a table-keyed stub):
```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadServerFacts } from "../facts";

type Rows = Partial<Record<"user_subscriptions" | "audiences" | "analysis_results", unknown>>;
/** Answers every chain the facts and the free-build gate build, per table; `count` for the gate's head read. */
function db(rows: Rows, count = 0) {
  return {
    from(table: keyof Rows) {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "is", "order", "limit"]) chain[m] = () => chain;
      chain.maybeSingle = async () => ({ data: rows[table] ?? null, error: null });
      chain.then = (ok: (v: unknown) => void) => ok({ data: rows[table] ?? [], error: null, count });
      return chain;
    },
  } as never;
}
const user = { id: "u1", is_anonymous: true };
const now = new Date("2026-12-08T12:00:00Z");

afterEach(() => vi.unstubAllEnvs());

describe("loadServerFacts", () => {
  it("a new anonymous visitor: no plan, nothing built, free", async () => {
    expect(await loadServerFacts(db({}), user, "203.0.113.7", { now, peek: async () => "free" })).toEqual({
      userId: "u1", anonymous: true, hasPlan: false, audience: null, latestResult: null, freeBuild: "free",
    });
  });
  it("reads the newest own audience and the newest result with their times", async () => {
    const f = await loadServerFacts(
      db({ audiences: [{ id: "aud-1", created_at: "2026-12-08T11:58:00Z" }], analysis_results: [{ id: "res-1", created_at: "2026-12-08T11:59:00Z" }] }),
      user, null, { now, peek: async () => "open" },
    );
    expect(f.audience).toEqual({ id: "aud-1", createdAt: Date.parse("2026-12-08T11:58:00Z") });
    expect(f.latestResult).toEqual({ id: "res-1", createdAt: Date.parse("2026-12-08T11:59:00Z") });
  });
  it("pay-first over the IP's free builds", async () => {
    expect((await loadServerFacts(db({}), user, "203.0.113.7", { now, peek: async () => "over" })).freeBuild).toBe("pay-first");
  });
  it("pay-first for a second build after a successful one (the free-build gate, while enforced)", async () => {
    vi.stubEnv("BILLING_ENFORCE_QUOTA", "true");
    expect((await loadServerFacts(db({}, 1), user, null, { now, peek: async () => "free" })).freeBuild).toBe("pay-first");
  });
  it("a plan: hasPlan, and the bucket is never read", async () => {
    const peek = vi.fn(async () => "over" as const);
    const f = await loadServerFacts(db({ user_subscriptions: { virtuna_tier: "starter" } }), user, "203.0.113.7", { now, peek });
    expect(f).toMatchObject({ hasPlan: true, freeBuild: "free" });
    expect(peek).not.toHaveBeenCalled();
  });
});
```

`src/app/api/funnel/state/__tests__/route.test.ts`:
```ts
/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from "vitest";

let user: { id: string; is_anonymous: boolean } | null = null;
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user } }) },
    from() {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "is", "order", "limit"]) chain[m] = () => chain;
      chain.maybeSingle = async () => ({ data: null, error: null });
      chain.then = (ok: (v: unknown) => void) => ok({ data: [], error: null, count: 0 });
      return chain;
    },
  }),
}));

import { GET } from "../route";

const req = (cookie?: string) => new Request("https://attilalabs.com/api/funnel/state", cookie ? { headers: { cookie } } : undefined);

afterEach(() => {
  vi.unstubAllEnvs();
  user = null;
});

describe("GET /api/funnel/state", () => {
  it("404 while the funnel is off for this browser", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    expect((await GET(req())).status).toBe(404);
  });
  it("401 signed out", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    expect((await GET(req())).status).toBe(401);
  });
  it("the facts, never cached", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    user = { id: "u1", is_anonymous: true };
    const res = await GET(req("funnel_v2=1"));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ userId: "u1", anonymous: true, hasPlan: false, audience: null, freeBuild: "free" });
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next src/app/api/funnel/state src/lib/billing/__tests__/free-build.test.ts`
Expected: FAIL (unresolved imports).

- [ ] **Step 3: Implement**

`src/lib/funnel-next/client-ip.ts`:
```ts
/**
 * The visitor's public IP as Vercel gives it. Vercel overwrites `x-forwarded-for` and does not forward external
 * IPs (its spoofing guard); `x-vercel-forwarded-for` is the same value and survives a proxy in front
 * (vercel.com/docs/headers/request-headers). Null off Vercel without the headers: the bucket then fails open.
 */
const HEADERS = ["x-vercel-forwarded-for", "x-forwarded-for", "x-real-ip"] as const;

export function clientIpOf(headers: Pick<Headers, "get">): string | null {
  for (const name of HEADERS) {
    const first = headers.get(name)?.split(",")[0]?.trim();
    if (first) return first;
  }
  return null;
}
```

`src/lib/http/rate-limit.ts` — after `getRedis`, add:
```ts
/** The shared Upstash client, or null when the store is not configured (fail open). The funnel's per-IP bucket
 *  (src/lib/funnel-next/ip-bucket.ts) keeps its counts in the same store. */
export function upstashRedis(): Redis | null {
  return getRedis();
}
```

`src/lib/funnel-next/ip-bucket.ts`:
```ts
import { Ratelimit } from "@upstash/ratelimit";

import { upstashRedis } from "@/lib/http/rate-limit";

/** Free builds per IP per day before payment (spec 2026-12-07 handle-first; the owner may change it). */
export const FREE_BUILDS_PER_IP_PER_DAY = 3;

/** free: under the cap · over: the cap is reached · open: not counted (no store, no IP, a store error). */
export type IpBucketAnswer = "free" | "over" | "open";

/** The part of Upstash's Ratelimit the bucket uses. */
export interface IpLimiter {
  limit(id: string): Promise<{ success: boolean }>;
  getRemaining(id: string): Promise<{ remaining: number }>;
}

/** The 402 a build over the cap gets: the card shows the pay-first card (spec §3). Not the credit wall's body. */
export const PAY_FIRST_REFUSAL = {
  error: "free_build_cap",
  reason: "ip_daily_cap",
  message: "Today's free builds from this connection are used. Your audience builds the moment you start.",
} as const;

let shared: Ratelimit | null = null;

function bucket(): IpLimiter | null {
  if (shared) return shared;
  const redis = upstashRedis();
  if (!redis) return null;
  shared = new Ratelimit({
    redis,
    limiter: Ratelimit.fixedWindow(FREE_BUILDS_PER_IP_PER_DAY, "1 d"),
    prefix: "rl:funnel:free-build-ip",
    analytics: false,
  });
  return shared;
}

/** Spends one of the IP's free builds (the build route, before a pre-payment build). */
export async function spendFreeBuild(ip: string | null, limiter: IpLimiter | null = bucket()): Promise<IpBucketAnswer> {
  if (!ip || !limiter) return "open";
  try {
    return (await limiter.limit(ip)).success ? "free" : "over";
  } catch (e) {
    console.error("[funnel] free-build bucket unreachable, failing open", e);
    return "open";
  }
}

/** Reads without spending (the server facts: the cards show pay-first before any build). */
export async function peekFreeBuild(ip: string | null, limiter: IpLimiter | null = bucket()): Promise<IpBucketAnswer> {
  if (!ip || !limiter) return "open";
  try {
    return (await limiter.getRemaining(ip)).remaining > 0 ? "free" : "over";
  } catch (e) {
    console.error("[funnel] free-build bucket unreachable, failing open", e);
    return "open";
  }
}
```

`src/lib/billing/free-build.ts` — add after `toDate`, and use it in `freeBuildRefusal`:
```ts
/** A paid plan or a running trial, from a `user_subscriptions` row (null: no row). */
export function payingRow(row: Record<string, unknown> | null, now: Date): boolean {
  const tier = typeof row?.virtuna_tier === "string" ? row.virtuna_tier : "free";
  const trial = { trialStartedAt: toDate(row?.trial_started_at), trialEndsAt: toDate(row?.trial_ends_at) };
  return isPaidPlanId(tier) || isTrialActive(trial, now);
}

/** Whether the user pays now. A read error answers true: the funnel's per-IP bucket then stays out of a buyer's
 *  way (it fails open, as this file's gate does). */
export async function payingNow(supabase: SupabaseClient, userId: string, now: Date = new Date()): Promise<boolean> {
  const { data, error } = await supabase.from("user_subscriptions").select("*").eq("user_id", userId).maybeSingle();
  if (error) {
    log.error("paying read failed, counting the user as paying", { code: (error as { code?: unknown }).code ?? null });
    return true;
  }
  return payingRow(data as Record<string, unknown> | null, now);
}
```
In `freeBuildRefusal`, replace the three lines from `const tier = …` to `if (isPaidPlanId(tier) || isTrialActive(trial, now)) return null;` with:
```ts
    if (payingRow(row, now)) return null;
```

`src/lib/funnel-next/facts.ts`:
```ts
import type { SupabaseClient } from "@supabase/supabase-js";

import { freeBuildRefusal, payingRow } from "@/lib/billing/free-build";

import { peekFreeBuild, type IpBucketAnswer } from "./ip-bucket";

/** What the server knows that decides the funnel's card (spec §1 "Resume"). */
export interface ServerFacts {
  userId: string;
  anonymous: boolean;
  /** A paid plan or a running trial (the free-build gate's own rule). */
  hasPlan: boolean;
  /** The newest audience of their own (not General, not a preset, built). */
  audience: { id: string; createdAt: number } | null;
  /** The newest Test result. */
  latestResult: { id: string; createdAt: number } | null;
  /** Whether the next build may run before payment, read without spending the IP's bucket. */
  freeBuild: "free" | "pay-first";
}

const timed = (row: unknown): { id: string; createdAt: number } | null => {
  const r = row as { id?: unknown; created_at?: unknown } | null;
  if (!r || typeof r.id !== "string" || typeof r.created_at !== "string") return null;
  const createdAt = Date.parse(r.created_at);
  return Number.isFinite(createdAt) ? { id: r.id, createdAt } : null;
};

export async function loadServerFacts(
  supabase: SupabaseClient,
  user: { id: string; is_anonymous?: boolean },
  ip: string | null,
  deps: { now?: Date; peek?: (ip: string | null) => Promise<IpBucketAnswer> } = {},
): Promise<ServerFacts> {
  const now = deps.now ?? new Date();
  const peek = deps.peek ?? peekFreeBuild;
  const [sub, audience, result] = await Promise.all([
    supabase.from("user_subscriptions").select("*").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("audiences")
      .select("id, created_at")
      .eq("user_id", user.id)
      .eq("is_general", false)
      .eq("is_preset", false)
      .not("signature", "is", null)
      .order("created_at", { ascending: false })
      .limit(1),
    supabase
      .from("analysis_results")
      .select("id, created_at")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);
  if (sub.error) console.error("[funnel] facts: subscription read failed", sub.error);
  if (audience.error) console.error("[funnel] facts: audience read failed", audience.error);
  if (result.error) console.error("[funnel] facts: result read failed", result.error);

  const hasPlan = payingRow(sub.error ? null : (sub.data as Record<string, unknown> | null), now);
  let freeBuild: ServerFacts["freeBuild"] = "free";
  if (!hasPlan) {
    if (await freeBuildRefusal(supabase, user, now)) freeBuild = "pay-first";
    else if ((await peek(ip)) === "over") freeBuild = "pay-first";
  }
  return {
    userId: user.id,
    anonymous: user.is_anonymous === true,
    hasPlan,
    audience: timed(audience.data?.[0] ?? null),
    latestResult: timed(result.data?.[0] ?? null),
    freeBuild,
  };
}
```

`src/app/api/funnel/state/route.ts`:
```ts
import { NextResponse } from "next/server";

import { clientIpOf } from "@/lib/funnel-next/client-ip";
import { loadServerFacts } from "@/lib/funnel-next/facts";
import { funnelModeOf, funnelOnInRequest } from "@/lib/funnel-next/switch";
import { createClient } from "@/lib/supabase/server";

/** GET the funnel's server facts. 404 while the funnel is off for this browser (FUNNEL_V2 off: nothing new answers). */
export async function GET(request: Request): Promise<Response> {
  if (!funnelOnInRequest(funnelModeOf(process.env.FUNNEL_V2), request.headers.get("cookie"))) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const facts = await loadServerFacts(supabase, user, clientIpOf(request.headers));
  return NextResponse.json(facts, { headers: { "Cache-Control": "no-store" } });
}
```

- [ ] **Step 4: Run the tests, the billing and rate-limit suites, and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next src/app/api/funnel src/lib/billing src/lib/http`
Expected: PASS. tsc: exit 0.

- [ ] **Step 5: Commit**

```bash
git fetch -q origin
git add src/lib/funnel-next src/app/api/funnel/state src/lib/http/rate-limit.ts src/lib/billing/free-build.ts src/lib/billing/__tests__/free-build.test.ts
git commit -m "feat(funnel): server facts (plan, newest audience and result, free or pay-first) and the per-IP free-build bucket"
```

---

### Task 12: The build: no niche stand-in, `unreadable` on the stream, the IP cap in the route, the funnel's runner

**Files:**
- Modify: `src/lib/audience/calibration.ts:94-102` (`CalibrationInput`), `:349-351` (the thin branch); `src/app/api/audiences/calibrate/route.ts` (schema, the IP cap after the free-build gate, the error frame); `src/lib/audience-next/build-stream.ts` (evidence `name` / `followers`, error `unreadable`)
- Create: `src/lib/funnel-next/build.ts`
- Test: `src/lib/audience/__tests__/calibration.test.ts` (add), `src/app/api/audiences/calibrate/__tests__/route.load-failure.test.ts` (add), `src/app/api/audiences/calibrate/__tests__/funnel-gate.test.ts` (new), `src/lib/audience-next/__tests__/build-stream.funnel.test.ts` (new), `src/lib/funnel-next/__tests__/build.test.ts` (new)

**Coordination (agreed with the Instagram parity session, 2026-12-07):** their PR1 adds, on the route's same `send("error", …)` line, `...(kind === "not_found_or_private" ? { unreadable: true } : {})`; this task adds the identical line, so whichever branch lands second only merges. PR1 leaves the thin path to the funnel: `nicheFallback: false` and turning a thin read into `error` + `unreadable: true` are this task's. PR1 also edits `calibration.ts`'s thin branch (its Task 20): keep both early returns in the same `if`. **If PR1 is on `main` before this task starts, run `git fetch -q origin && git merge origin/main` first and keep PR1's line.** Tell that session when this task is committed.

**Interfaces:**
- Consumes: `spendFreeBuild`, `PAY_FIRST_REFUSAL`, `clientIpOf`, `payingNow` (Task 11); `funnelModeOf`, `funnelOnInRequest` (Task 9); `startBuild`, `applyEvent`, `endOfStream`, `BuildState` (`src/lib/audience-next/build-state.ts`); `readBuildStream`, `BuildEvent` (`build-stream.ts`); `FunnelPlatform` (Task 9); `IntentLens` (`src/lib/audience/intent-lens.ts`).
- Produces:
  - `CalibrationInput.nicheFallback?: boolean` (default true); route body `nicheFallback?: boolean`
  - SSE `error` frame `{ message, retry: true, unreadable: true }` for an account the scrape found missing or private (`not_found_or_private`) and, with `nicheFallback: false`, for a thin read (otherwise still the `fallback` frame); every other error frame stays `{ message, retry }`
  - `BuildEvent` evidence gains `name: string | null; followers: number | null`; error gains `unreadable: boolean`
  - A 402 `PAY_FIRST_REFUSAL` from the route over the per-IP cap (funnel on for that browser, user without a plan or trial)
  - `interface FunnelBuildRequest { handle: string; type: "personal" | "target"; platform: FunnelPlatform; goalIntent: IntentLens; name: string; nicheFallback: false }`; `funnelBuildRequest(handle: string, platform: FunnelPlatform, isOwn: boolean, goal: IntentLens): FunnelBuildRequest`
  - `interface FunnelEvidence { handle: string; name: string | null; followers: number | null; picture: string | null; covers: string[] }`
  - `type FunnelBuildOutcome = { kind: "made"; audienceId: string } | { kind: "unreadable" } | { kind: "ours"; sentence: string | null } | { kind: "pay-first" } | { kind: "lost" }`
  - `interface FunnelBuildListener { state(s: BuildState): void; evidence(e: FunnelEvidence): void; made(audienceId: string): void }`; `runFunnelBuild(request: FunnelBuildRequest, on: FunnelBuildListener, fetcher?: typeof fetch): Promise<FunnelBuildOutcome>`

- [ ] **Step 1: Write the failing tests**

Add to `src/lib/audience/__tests__/calibration.test.ts`:
```ts
describe("calibrateFromScrape — the funnel asks for no niche stand-in (nicheFallback: false)", () => {
  it("a thin own account is the thin fallback, with no niche search and no enrichment", async () => {
    const deps = makeDeps({ scrapeBundle: vi.fn(async () => makeBundle(0, 3)) });
    const result = await calibrateFromScrape({ ...BASE_INPUT, nicheFallback: false }, deps);
    expect(result).toEqual({ fallback: "general", reason: "thin" });
    expect(deps.scrapeNiche).not.toHaveBeenCalled();
    expect(deps.enrich).not.toHaveBeenCalled();
  });
  it("without it a thin account still takes the niche search (today's /audience/new, unchanged)", async () => {
    const deps = makeDeps({ scrapeBundle: vi.fn(async () => makeBundle(0, 3)) });
    const result = await calibrateFromScrape(BASE_INPUT, deps);
    expect(deps.scrapeNiche).toHaveBeenCalled();
    expect("audience" in result).toBe(true);
  });
});
```
If `makeBundle(0, 3)` is not thin (`getFollowerTier(0)` not null), use the bundle the file's existing thin case (`describe("calibrateFromScrape — thin fallback …")`, line ~181) builds.

In `src/app/api/audiences/calibrate/__tests__/route.load-failure.test.ts`, widen `errorFrame`'s return type to `Promise<{ message: string; retry: unknown; unreadable?: unknown }>` and add:
```ts
describe("the funnel reads the failure's kind, not its words (unreadable)", () => {
  it("an account the run found missing or private is unreadable", async () => {
    vi.useFakeTimers();
    fake.run = { defaultDatasetId: "ds-1", status: "SUCCEEDED" };
    expect((await errorFrame(PERSONAL, 3_100)).unreadable).toBe(true);
  });
  it("a failure that is ours is not", async () => {
    fake.clientError = HARD_LIMIT();
    expect("unreadable" in (await errorFrame(PERSONAL))).toBe(false);
  });
});
```

`src/app/api/audiences/calibrate/__tests__/funnel-gate.test.ts` (Upstash, Supabase and the paid calibration are the I/O edges):
```ts
/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const upstash = vi.hoisted(() => ({ success: true, calls: [] as string[] }));
vi.mock("@upstash/redis", () => ({ Redis: class {} }));
vi.mock("@upstash/ratelimit", () => {
  class Ratelimit {
    static fixedWindow() { return {}; }
    static slidingWindow() { return {}; }
    async limit(id: string) {
      upstash.calls.push(id);
      return { success: upstash.success, limit: 3, remaining: 0, reset: 0, pending: Promise.resolve() };
    }
    async getRemaining() {
      return { remaining: upstash.success ? 1 : 0, reset: 0, limit: 3 };
    }
  }
  return { Ratelimit };
});

const db = vi.hoisted(() => ({ subscription: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "anon-1", is_anonymous: true } }, error: null }) },
    from() {
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "is", "order", "limit"]) chain[m] = () => chain;
      chain.maybeSingle = async () => ({ data: db.subscription, error: null });
      return chain;
    },
  }),
}));
// The paid read itself (Apify + the model): out of scope for the gate; it ends the stream at once.
const calibrate = vi.hoisted(() => vi.fn(async () => ({ error: "scrape_failed", message: "x" })));
vi.mock("@/lib/audience/calibration", () => ({ calibrateFromScrape: calibrate }));

import { POST } from "../route";
import { PAY_FIRST_REFUSAL } from "@/lib/funnel-next/ip-bucket";

const build = (cookie?: string) =>
  POST(
    new Request("https://attilalabs.com/api/audiences/calibrate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": "203.0.113.7", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ handle: "nia.tests", type: "personal", platform: "tiktok", goalIntent: "grow", name: "@nia.tests", nicheFallback: false }),
    }),
  );

beforeEach(() => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://upstash.example");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "token");
  upstash.success = true;
  upstash.calls = [];
  db.subscription = null;
  calibrate.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("the funnel's per-IP cap in the build route", () => {
  it("funnel on, over the cap: the pay-first 402, and nothing is read", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    upstash.success = false;
    const res = await build();
    expect(res.status).toBe(402);
    expect(await res.json()).toEqual(PAY_FIRST_REFUSAL);
    expect(calibrate).not.toHaveBeenCalled();
  });
  it("funnel on, under the cap: one of the IP's builds is spent and the read runs, asked for no niche stand-in", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    const res = await build("funnel_v2=1");
    expect(res.status).toBe(200);
    await res.text();
    expect(upstash.calls).toEqual(["203.0.113.7"]);
    expect(calibrate.mock.calls[0]![0]).toMatchObject({ handle: "nia.tests", nicheFallback: false });
  });
  it("funnel off (or not previewed here): the bucket is never touched", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    await (await build()).text();
    vi.stubEnv("FUNNEL_V2", "off");
    await (await build("funnel_v2=1")).text();
    expect(upstash.calls).toEqual([]);
  });
  it("a paying user is never capped", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    upstash.success = false;
    db.subscription = { virtuna_tier: "starter" };
    expect((await build()).status).toBe(200);
    expect(upstash.calls).toEqual([]);
  });
});

describe("a thin read in the funnel is unreadable", () => {
  it("nicheFallback: false turns the thin fallback into the unreadable error frame; without it, today's fallback frame", async () => {
    calibrate.mockResolvedValueOnce({ fallback: "general", reason: "thin" } as never);
    const funnel = await (await build()).text();
    expect(funnel).toContain("event: error");
    expect(funnel).toContain('"unreadable":true');
    expect(funnel).not.toContain("event: fallback");
    calibrate.mockResolvedValueOnce({ fallback: "general", reason: "thin" } as never);
    const plain = await POST(
      new Request("https://attilalabs.com/api/audiences/calibrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handle: "nia.tests", type: "personal", platform: "tiktok", goalIntent: "grow", name: "@nia.tests" }),
      }),
    );
    const today = await plain.text();
    expect(today).toContain("event: fallback");
    expect(today).not.toContain("unreadable");
  });
});
```
(`BILLING_ENFORCE_QUOTA` is unset in the test, so `freeBuildRefusal` lets every build through, as in production before 2026-12-07.)

`src/lib/audience-next/__tests__/build-stream.funnel.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { readBuildStream, type BuildEvent } from "../build-stream";

async function eventsOf(text: string): Promise<BuildEvent[]> {
  const out: BuildEvent[] = [];
  for await (const e of readBuildStream(new Response(text).body!)) out.push(e);
  return out;
}

describe("readBuildStream: what the funnel's card 4 and its unreadable card read", () => {
  it("evidence keeps the account's name and followers", async () => {
    const [e] = await eventsOf(
      'event: evidence\ndata: {"handle":"nia.tests","displayName":"Nia","avatarUrl":"https://x.example/a.jpg","followerCount":12400,"videos":[{"coverUrl":"https://x.example/c.jpg","views":5}]}\n\n',
    );
    expect(e).toEqual({ type: "evidence", handle: "nia.tests", name: "Nia", followers: 12400, picture: "https://x.example/a.jpg", covers: ["https://x.example/c.jpg"], count: 1 });
  });
  it("no name or a non-number follower count: null", async () => {
    const [e] = await eventsOf('event: evidence\ndata: {"handle":"nia.tests","displayName":"","followerCount":"12k","videos":[]}\n\n');
    expect(e).toMatchObject({ name: null, followers: null });
  });
  it("an error says whether the account was unreadable", async () => {
    const events = await eventsOf(
      'event: error\ndata: {"message":"Calibration failed. Check the handle and try again.","retry":true,"unreadable":true}\n\n' +
        'event: error\ndata: {"message":"That is on our side.","retry":true}\n\n',
    );
    expect(events).toEqual([
      { type: "error", message: "Calibration failed. Check the handle and try again.", unreadable: true },
      { type: "error", message: "That is on our side.", unreadable: false },
    ]);
  });
});
```

`src/lib/funnel-next/__tests__/build.test.ts` (the network is faked; the real stream reader and state reducer run):
```ts
import { describe, expect, it, vi } from "vitest";
import { funnelBuildRequest, runFunnelBuild, type FunnelEvidence } from "../build";

const sse = (...frames: [string, unknown][]) =>
  new Response(frames.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });

function listener() {
  const evidence: FunnelEvidence[] = [];
  const made: string[] = [];
  const phases: string[] = [];
  return { evidence, made, phases, on: { state: (s: { phase: string }) => phases.push(s.phase), evidence: (e: FunnelEvidence) => evidence.push(e), made: (id: string) => made.push(id) } };
}

const REQUEST = funnelBuildRequest("nia.tests", "tiktok", true, "grow");

describe("funnelBuildRequest", () => {
  it("card 2 picks the type, card 3 the goal; never a niche stand-in", () => {
    expect(REQUEST).toEqual({ handle: "nia.tests", type: "personal", platform: "tiktok", goalIntent: "grow", name: "@nia.tests", nicheFallback: false });
    expect(funnelBuildRequest("zachking", "tiktok", false, "sell")).toMatchObject({ type: "target", goalIntent: "sell" });
  });
});

describe("runFunnelBuild", () => {
  it("made: the evidence for card 4, the audience id the moment done is read, then made", async () => {
    const l = listener();
    const fetcher = vi.fn(async () =>
      sse(
        ["stage", { name: "Reading your followers", status: "active" }],
        ["evidence", { handle: "nia.tests", displayName: "Nia", avatarUrl: "https://x.example/a.jpg", followerCount: 12400, videos: [{ coverUrl: "https://x.example/c.jpg", views: 5 }] }],
        ["done", { audience: { id: "aud-1" }, reveal: null }],
      ),
    ) as unknown as typeof fetch;
    expect(await runFunnelBuild(REQUEST, l.on, fetcher)).toEqual({ kind: "made", audienceId: "aud-1" });
    expect(l.evidence).toEqual([{ handle: "nia.tests", name: "Nia", followers: 12400, picture: "https://x.example/a.jpg", covers: ["https://x.example/c.jpg"] }]);
    expect(l.made).toEqual(["aud-1"]);
    expect(l.phases.at(-1)).toBe("done");
    const [url, init] = (fetcher as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]!;
    expect(url).toBe("/api/audiences/calibrate");
    expect(JSON.parse(String(init.body))).toEqual(REQUEST);
  });
  it("a thin read and a missing or private account are unreadable", async () => {
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => sse(["fallback", { reason: "thin", message: "m" }])) as unknown as typeof fetch)).toEqual({ kind: "unreadable" });
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => sse(["error", { message: "m", retry: true, unreadable: true }])) as unknown as typeof fetch)).toEqual({ kind: "unreadable" });
  });
  it("a failure that is ours keeps the route's sentence", async () => {
    const said = "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => sse(["error", { message: said, retry: true, unreadable: false }])) as unknown as typeof fetch)).toEqual({ kind: "ours", sentence: said });
  });
  it("a 402 (a second build, or the IP's free builds used) is pay-first", async () => {
    const fetcher = (async () => new Response(JSON.stringify({ error: "free_build_cap" }), { status: 402 })) as unknown as typeof fetch;
    expect(await runFunnelBuild(REQUEST, listener().on, fetcher)).toEqual({ kind: "pay-first" });
  });
  it("no word from the server is lost", async () => {
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => { throw new TypeError("network"); }) as unknown as typeof fetch)).toEqual({ kind: "lost" });
    expect(await runFunnelBuild(REQUEST, listener().on, (async () => sse()) as unknown as typeof fetch)).toEqual({ kind: "lost" });
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience/__tests__/calibration.test.ts src/app/api/audiences/calibrate src/lib/audience-next/__tests__/build-stream.funnel.test.ts src/lib/funnel-next/__tests__/build.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/lib/audience/calibration.ts`:
- In `CalibrationInput` add:
```ts
  /**
   * false: a thin account with a handle is the thin fallback, with no niche search standing in for it. The funnel
   * (spec 2026-12-07 handle-first, §3) treats a thin own account as unreadable, and a niche-built audience would
   * spend the visitor's one free build on strangers' videos. Default true (today's /audience/new).
   */
  nicheFallback?: boolean;
```
- In the thin branch (`if (isThin(bundle.profile, bundle.videos)) {`), first line inside it:
```ts
        if (input.nicheFallback === false) return { fallback: "general", reason: "thin" };
```

`src/app/api/audiences/calibrate/route.ts`:
- Imports:
```ts
import { freeBuildRefusal, payingNow } from "@/lib/billing/free-build";
import { clientIpOf } from "@/lib/funnel-next/client-ip";
import { PAY_FIRST_REFUSAL, spendFreeBuild } from "@/lib/funnel-next/ip-bucket";
import { funnelModeOf, funnelOnInRequest } from "@/lib/funnel-next/switch";
```
(the existing `import { freeBuildRefusal } from "@/lib/billing/free-build";` line is replaced by the first one).
- `CalibrateSchema`: add `nicheFallback: z.boolean().optional(),`.
- Destructure it: `const { audienceId, handle, type, platform, goalIntent, name, description, nicheFallback } = parsed.data;`
- After `if (refusal) return Response.json(refusal, { status: 402 });`, add:
```ts
  // ── (2c) The funnel's per-IP daily free builds (spec 2026-12-07 handle-first). A new anonymous session is a new
  //    user, so the per-user gate above cannot cap a visitor who clears their cookies. Only while the funnel is on
  //    for this browser, and only before payment; every build started spends one, a failed read included (each is
  //    a scrape). Fails open, like rateLimitGuard.
  if (
    funnelOnInRequest(funnelModeOf(process.env.FUNNEL_V2), request.headers.get("cookie")) &&
    !(await payingNow(supabase, user.id)) &&
    (await spendFreeBuild(clientIpOf(request.headers))) === "over"
  ) {
    return Response.json(PAY_FIRST_REFUSAL, { status: 402 });
  }
```
- The calibration call: `calibrateFromScrape({ handle, type, platform, goalIntent, name, description, nicheFallback }, { … })`.
- The `send("error", { message: synthesisFailed ? … : loadFailureMessage(kind, Boolean(handle)), retry: true })` call gains exactly the spread agreed with the Instagram parity session (their PR1 adds the same line), after `retry: true,`:
```ts
            ...(kind === "not_found_or_private" ? { unreadable: true } : {}),
```
  Every other error frame stays `{ message, retry }`.
- The thin path: first lines inside `if ("fallback" in calibrationResult) {`:
```ts
          // The funnel (nicheFallback: false) reads a thin account as unreadable: the same frame as a missing or
          // private one (agreed with the Instagram parity session, 2026-12-07). Every other caller keeps `fallback`.
          if (nicheFallback === false) {
            send("error", {
              message: `We couldn't read enough from @${handle ?? name} to build an audience from it.`,
              retry: true,
              unreadable: true,
            });
            return;
          }
```

`src/lib/audience-next/build-stream.ts`:
- `BuildEvent`'s evidence and error members become:
```ts
  | { type: "evidence"; handle: string; name: string | null; followers: number | null; picture: string | null; covers: string[]; count: number }
  | { type: "error"; message: string | null; unreadable: boolean }
```
- In `eventOf`, the evidence case returns:
```ts
      const followers = typeof data.followerCount === "number" && Number.isFinite(data.followerCount) ? data.followerCount : null;
      return { type: "evidence", handle, name: textOf(data.displayName), followers, picture: httpsOf(data.avatarUrl), covers, count: videos.length };
```
  and the error case:
```ts
    case "error":
      return { type: "error", message: isObject(data) ? textOf(data.message) : null, unreadable: isObject(data) && data.unreadable === true };
```
`build-state.ts` reads neither new field; nothing else changes there.

`src/lib/funnel-next/build.ts`:
```ts
import type { IntentLens } from "@/lib/audience/intent-lens";
import type { BuildRequest } from "@/lib/audience-next/build-request";
import { applyEvent, endOfStream, startBuild, type BuildState } from "@/lib/audience-next/build-state";
import { readBuildStream } from "@/lib/audience-next/build-stream";

import type { FunnelPlatform } from "./step";

/**
 * The funnel's build (spec 2026-12-07 handle-first, §1 screens 2–4): today's calibrate stream, started from the app
 * page after cards 2 and 3 (card 3's answer is its goal, owner ruling 2026-12-07), so the landing's navigation
 * cannot cut it. No niche stand-in for a thin account.
 */
export interface FunnelBuildRequest {
  handle: string;
  type: "personal" | "target";
  platform: FunnelPlatform;
  /** Card 3: "More views" → grow, "More sales" → sell. */
  goalIntent: IntentLens;
  name: string;
  nicheFallback: false;
}

export function funnelBuildRequest(handle: string, platform: FunnelPlatform, isOwn: boolean, goal: IntentLens): FunnelBuildRequest {
  return { handle, type: isOwn ? "personal" : "target", platform, goalIntent: goal, name: `@${handle}`, nicheFallback: false };
}

/** Card 4's account: what the stream's `evidence` frame says. */
export interface FunnelEvidence {
  handle: string;
  name: string | null;
  followers: number | null;
  picture: string | null;
  covers: string[];
}

export type FunnelBuildOutcome =
  | { kind: "made"; audienceId: string }
  | { kind: "unreadable" }
  | { kind: "ours"; sentence: string | null }
  | { kind: "pay-first" }
  | { kind: "lost" };

export interface FunnelBuildListener {
  state(s: BuildState): void;
  evidence(e: FunnelEvidence): void;
  /** The `done` frame was read: the audience exists (the route still stores the account's posts until it closes). */
  made(audienceId: string): void;
}

/** The building view's request: it reads only the handle and the step names. `BuildRequest` is TikTok-only until
 *  Instagram parity PR1 widens it (Task 17 passes the platform through). */
function shownRequest(r: FunnelBuildRequest): BuildRequest {
  return { handle: r.handle, type: r.type, platform: "tiktok", goalIntent: r.goalIntent, name: r.name };
}

export async function runFunnelBuild(request: FunnelBuildRequest, on: FunnelBuildListener, fetcher: typeof fetch = fetch): Promise<FunnelBuildOutcome> {
  let s = startBuild(shownRequest(request));
  on.state(s);
  let res: Response;
  try {
    res = await fetcher("/api/audiences/calibrate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch {
    return { kind: "lost" };
  }
  if (res.status === 402) return { kind: "pay-first" };
  if (!res.ok || !res.body) return { kind: "ours", sentence: null };

  let made: string | null = null;
  let unreadable = false;
  let sentence: string | null = null;
  try {
    for await (const e of readBuildStream(res.body)) {
      if (e.type === "evidence") on.evidence({ handle: e.handle, name: e.name, followers: e.followers, picture: e.picture, covers: e.covers });
      if (e.type === "fallback") unreadable = true;
      if (e.type === "error") {
        unreadable = e.unreadable;
        sentence = e.message;
      }
      s = applyEvent(s, e);
      on.state(s);
      if (e.type === "done" && made === null) {
        made = e.audienceId;
        on.made(made);
      }
    }
  } catch {
    return made ? { kind: "made", audienceId: made } : { kind: "lost" };
  }
  on.state(endOfStream(s));
  if (made) return { kind: "made", audienceId: made };
  if (unreadable) return { kind: "unreadable" };
  if (sentence !== null) return { kind: "ours", sentence };
  return { kind: "lost" };
}
```

- [ ] **Step 4: Run the new tests, then every suite that reads the stream or the route**

Run: same command as Step 2. Expected: PASS.
Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience src/lib/audience-next src/hooks/queries src/components/audience-next src/app/api/audiences`
Expected: PASS. Where an existing assertion `toEqual`s an evidence event or an error event, add `name` and `followers` (the values its frame carries, else `null`) / `unreadable: false` to the expected object; change nothing else.
tsc: exit 0.

- [ ] **Step 5: Commit, then tell the Instagram parity session**

```bash
git fetch -q origin
git add src/lib/audience src/app/api/audiences/calibrate src/lib/audience-next src/lib/funnel-next
git commit -m "feat(funnel): build with no niche stand-in, unreadable on the stream, the per-IP cap; the funnel's build runner"
```
Send that session the commit and the two conflict spots named under "Coordination".

---

### Task 13: `HandleField` on the landing, and `/start` retired

Starts by bringing `main` in (it moved since the branch was cut: #668 changed `price-words.ts`; hero v2 is on its way).

The landing session places this part (coordinated 2026-12-07): `HandleField` is a drop-in for `StartLink` with the same `variant` prop, and renders `StartLink` itself (or what `off` names, e.g. today's `HandleStart` in the close) when the funnel is off or not previewed. The funnel edits no landing file (`start-link.tsx`, `hero.tsx`, `close.tsx` stay theirs); their change is a one-line swap in the hero (between the covers row and the button) and in the close. Not `StartLink` rendering the field itself: `StartLink` is also the header's, the floating button's and the plan cards' button (`git grep StartLink origin/main`), which must stay buttons.

**Files:**
- Create: `src/components/marketing/attila/handle-field.tsx`, `src/components/marketing/attila/handle-field.module.css`, `src/lib/funnel-next/navigate.ts`
- Modify: `src/app/(funnel)/start/page.tsx`
- Test: `src/components/marketing/attila/__tests__/handle-field.test.tsx`, `src/app/(funnel)/start/__tests__/funnel-retired.test.ts`, `src/lib/funnel-next/__tests__/landing-terms.test.ts`

**Interfaces:**
- Consumes: `useFunnelOn` (Task 1); `readHandle`, `linkPlatformOf`, `INSTAGRAM_IN_FUNNEL`, `FUNNEL_WORDS` (Task 10); `writeAnswers`, `clearAnswers`, `readAnswers`, `answersFor` (Task 9); `FUNNEL_ENTRY` (Task 9); `GET /api/funnel/state` → `ServerFacts` (Task 11); `ensureAnonymousSession` (`src/lib/auth/anonymous.ts`); `StartLink`, `hasSessionCookie` (`start-link.tsx`, read only); `track` (`src/lib/analytics/funnel-events`); `isFunnelOn` (Task 1); `priceWords` (`price-words.ts`); `TRIAL`.
- Produces: `HandleField({ variant, where, className?, off? }: { variant: "ink" | "cream"; where: "hero" | "close"; className?: string; off?: ReactNode })`; `goTo(href: string): void`; `/start` → `/` while the funnel is on.

- [ ] **Step 1: Bring `main` in**

```bash
git fetch -q origin
git rev-list --count HEAD..origin/main
git merge origin/main
```
Resolve any conflict by keeping both sides' intent; never take "ours" wholesale on a landing file. Then run `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing src/lib/funnel-next src/app/api/whop` and tsc; both must pass before going on. The merge commit is pushed by the hook.

- [ ] **Step 2: Write the failing tests**

`src/lib/funnel-next/__tests__/landing-terms.test.ts` (the spec expects no change to the landing's terms; this pins why):
```ts
import { describe, expect, it } from "vitest";
import { priceWords } from "@/components/marketing/attila/price-words";
import { TRIAL } from "@/lib/pricing";

describe("the landing's terms already match the handle-first funnel", () => {
  it("the free part first, then the dollar at the first Test", () => {
    const terms = priceWords().actionTerms;
    expect(terms).toContain(`${TRIAL.price} at your first test`);
    expect(terms.indexOf(TRIAL.price)).toBeGreaterThan(0);
  });
});
```

`src/components/marketing/attila/__tests__/handle-field.test.tsx`:
```tsx
/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/auth/anonymous", () => ({ ensureAnonymousSession: vi.fn() }));
vi.mock("@/lib/funnel-next/navigate", () => ({ goTo: vi.fn() }));
vi.mock("@/lib/analytics/funnel-events", () => ({ track: vi.fn() }));

import { ensureAnonymousSession } from "@/lib/auth/anonymous";
import { goTo } from "@/lib/funnel-next/navigate";
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { priceWords } from "../price-words";
import { HandleField } from "../handle-field";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const w = FUNNEL_WORDS.field;
const facts = (f: Record<string, unknown>) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ userId: USER, anonymous: true, hasPlan: false, audience: null, latestResult: null, freeBuild: "free", ...f })));

beforeEach(() => {
  localStorage.clear();
  document.cookie = "funnel_v2=1; path=/";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.mocked(ensureAnonymousSession).mockReset();
  vi.mocked(goTo).mockReset();
  for (const c of ["funnel_v2", "sb-x-auth-token"]) document.cookie = `${c}=; path=/; max-age=0`;
});

describe("HandleField with the funnel off", () => {
  it("is today's StartLink (or what `off` names), byte for byte", () => {
    document.cookie = "funnel_v2=; path=/; max-age=0";
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.getByRole("link", { name: priceWords().headerAction })).toBeTruthy();
    cleanup();
    render(<HandleField variant="cream" where="close" off={<p>today's close</p>} />);
    expect(screen.getByText("today's close")).toBeTruthy();
  });
});

describe("HandleField with the funnel on", () => {
  it("a field and the button; not a handle: one line, no session", async () => {
    render(<HandleField variant="ink" where="hero" />);
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "two words" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    expect(await screen.findByText(w.invalid)).toBeTruthy();
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
  });
  it("a handle: an anonymous session on submit, the answers kept for that user, the app opens", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "https://www.tiktok.com/@Nia.Tests" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!)).toEqual({ userId: USER, handle: "nia.tests", platform: "tiktok" });
  });
  it("the session could not start: one line, nothing kept", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: false, error: "Anonymous sign-ins are disabled" });
    render(<HandleField variant="ink" where="hero" />);
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "nia.tests" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    expect(await screen.findByText(w.noSession)).toBeTruthy();
    expect(goTo).not.toHaveBeenCalled();
  });
  it("Instagram is hidden until parity: no switch, and an Instagram link is not taken", async () => {
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.queryByRole("button", { name: w.instagram })).toBeNull();
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "https://www.instagram.com/zachking/" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    expect(await screen.findByText(w.invalid)).toBeTruthy();
  });
  it("'Already paid? Sign in' sits under the field", () => {
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.getByRole("link", { name: w.alreadyPaid }).getAttribute("href")).toBe("/login");
  });
  it("a member with a plan sees Open Attila", async () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    facts({ anonymous: false, hasPlan: true });
    render(<HandleField variant="ink" where="hero" />);
    expect((await screen.findByRole("link", { name: w.open })).getAttribute("href")).toBe("/home");
  });
  it("a signed-in visitor without a plan gets the field and keeps their own account (no anonymous session)", async () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    facts({ anonymous: false, hasPlan: false });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect((screen.getByRole("button", { name: w.go }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "nia.tests" } });
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
    expect(ensureAnonymousSession).not.toHaveBeenCalled();
  });
  it("an anonymous visitor who started returns to their card (spec §1 Resume)", async () => {
    document.cookie = "sb-x-auth-token=abc; path=/";
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok" }));
    facts({ anonymous: true });
    render(<HandleField variant="ink" where="hero" />);
    await waitFor(() => expect(goTo).toHaveBeenCalledWith(FUNNEL_ENTRY));
  });
});
```

`src/app/(funnel)/start/__tests__/funnel-retired.test.ts`:
```ts
/** @vitest-environment node */
import { afterEach, describe, expect, it, vi } from "vitest";

const jar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (jar.value ? { value: jar.value } : undefined) }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => { throw new Error("today's /start"); } }));

import StartPage from "../page";

afterEach(() => {
  vi.unstubAllEnvs();
  jar.value = undefined;
});

describe("/start with the funnel on", () => {
  it("sends the visitor to the landing's field", async () => {
    vi.stubEnv("FUNNEL_V2", "on");
    await expect(StartPage()).rejects.toThrow("redirect:/");
  });
  it("off, or preview without the cookie: today's /start runs", async () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    await expect(StartPage()).rejects.toThrow("today's /start");
    vi.stubEnv("FUNNEL_V2", "off");
    jar.value = "1";
    await expect(StartPage()).rejects.toThrow("today's /start");
  });
});
```
If `StartPage` takes props, pass the same shape its existing tests in `src/app/(funnel)/start/__tests__/` pass.

- [ ] **Step 3: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing/attila/__tests__/handle-field.test.tsx "src/app/(funnel)/start/__tests__/funnel-retired.test.ts" src/lib/funnel-next/__tests__/landing-terms.test.ts`
Expected: FAIL (no `handle-field`, no redirect); `landing-terms` passes already (it pins existing words).

- [ ] **Step 4: Implement**

`src/lib/funnel-next/navigate.ts`:
```ts
/** A seam tests replace: the test DOM cannot navigate. */
export function goTo(href: string): void {
  window.location.assign(href);
}
```

`src/components/marketing/attila/handle-field.module.css`:
```css
/* The funnel's field on the landing (dark). Layout of the row comes from landing.module.css's .handle. */
.wrap { display: flex; flex-direction: column; gap: 10px; width: 100%; }
.switch { display: inline-flex; gap: 4px; padding: 3px; border-radius: 999px; background: rgb(255 255 255 / 0.06); align-self: flex-start; }
.switch button { height: 32px; padding: 0 14px; border-radius: 999px; font: inherit; font-size: 14px; font-weight: 600; color: inherit; opacity: 0.6; }
.switch button[aria-pressed="true"] { background: rgb(255 255 255 / 0.1); opacity: 1; }
.line { font-size: 14px; line-height: 20px; opacity: 0.75; }
.under { font-size: 14px; line-height: 20px; opacity: 0.75; text-decoration: underline; text-underline-offset: 3px; align-self: flex-start; }
```

`src/components/marketing/attila/handle-field.tsx`:
```tsx
"use client";

import { useEffect, useId, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";

import { track } from "@/lib/analytics/funnel-events";
import { ensureAnonymousSession } from "@/lib/auth/anonymous";
import { answersFor, clearAnswers, readAnswers, writeAnswers } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { linkPlatformOf, readHandle } from "@/lib/funnel-next/handle";
import { goTo } from "@/lib/funnel-next/navigate";
import { INSTAGRAM_IN_FUNNEL } from "@/lib/funnel-next/platforms";
import type { FunnelPlatform } from "@/lib/funnel-next/step";
import { useFunnelOn } from "@/lib/funnel-next/use-funnel-on";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { cn } from "@/lib/utils";

import f from "./handle-field.module.css";
import styles from "./landing.module.css";
import { hasSessionCookie, StartLink } from "./start-link";

const w = FUNNEL_WORDS.field;
const stay = () => () => {};

/**
 * The funnel's field (spec 2026-12-07 handle-first, §1 screen 1), owned by the funnel and placed by the landing
 * session in the hero and the close as a drop-in for `StartLink`. Funnel off or not previewed: `off`, else
 * today's `StartLink`. On: the platform switch (TikTok first; Instagram once parity ships; a pasted profile link
 * sets it), "@yourhandle", "Build my audience, free", "Already paid? Sign in". A member with a plan gets
 * "Open Attila"; an anonymous visitor who already started goes back to their card. The anonymous session is
 * made on submit only (crawlers and prefetching mint nobody). The field's type is 16.5 px (`.handleField`):
 * under 16 px iOS zooms on focus.
 *
 * When hero v2 is on main, render the button's words with its `ActionWords` (`start-link.tsx`); until then plain.
 */
export function HandleField({
  variant,
  where,
  className,
  off,
}: {
  variant: "ink" | "cream";
  where: "hero" | "close";
  className?: string;
  off?: ReactNode;
}) {
  const on = useFunnelOn() === true;
  if (!on) return <>{off ?? <StartLink variant={variant} className={className} />}</>;
  return <Field variant={variant} where={where} className={className} />;
}

function Field({ variant, where, className }: { variant: "ink" | "cream"; where: "hero" | "close"; className?: string }) {
  const id = useId();
  const signedIn = useSyncExternalStore(stay, () => hasSessionCookie(document.cookie), () => false);
  const [facts, setFacts] = useState<ServerFacts | null>(null);
  const [platform, setPlatform] = useState<FunnelPlatform>("tiktok");
  const [value, setValue] = useState("");
  const [line, setLine] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // While a signed-in visitor's facts are being read, the button waits (a submit then must not mint a session).
  const [reading, setReading] = useState(false);

  // Signed in (a member, or an anonymous visitor from an earlier visit): who, and whether they already started.
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    setReading(true);
    void (async () => {
      try {
        const res = await fetch("/api/funnel/state", { cache: "no-store" }).catch(() => null);
        if (!live || !res?.ok) return;
        const known = (await res.json()) as ServerFacts;
        setFacts(known);
        const store = browserStorage("local");
        const kept = store ? answersFor(readAnswers(store), known.userId) : {};
        if (known.anonymous && kept.handle) goTo(FUNNEL_ENTRY);
      } finally {
        if (live) setReading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [signedIn]);

  if (facts && !facts.anonymous && facts.hasPlan) {
    return (
      <a href="/home" className={cn(styles.btn, variant === "ink" ? styles.inkBtn : styles.creamBtn, className)} data-start-main="">
        {w.open}
      </a>
    );
  }

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const ref = readHandle(value, platform);
    if (!ref || (ref.platform === "instagram" && !INSTAGRAM_IN_FUNNEL)) {
      setLine(w.invalid);
      return;
    }
    track("landing_start", { where, handle: true });
    setBusy(true);
    setLine(null);
    let userId = facts?.userId;
    if (!userId) {
      const session = await ensureAnonymousSession();
      if (!session.ok) {
        console.error("[funnel] anonymous session failed", session.error);
        setLine(w.noSession);
        setBusy(false);
        return;
      }
      userId = session.userId;
    }
    const store = browserStorage("local");
    if (store) {
      clearAnswers(store);
      writeAnswers(store, { userId, handle: ref.handle, platform: ref.platform });
    }
    goTo(FUNNEL_ENTRY);
  };

  return (
    <form className={cn(f.wrap, className)} onSubmit={(e) => void submit(e)} data-handle-field={where} noValidate>
      {INSTAGRAM_IN_FUNNEL && (
        <div className={f.switch} role="group" aria-label={w.platform}>
          {(["tiktok", "instagram"] as const).map((p) => (
            <button key={p} type="button" aria-pressed={platform === p} onClick={() => setPlatform(p)}>
              {p === "tiktok" ? w.tiktok : w.instagram}
            </button>
          ))}
        </div>
      )}
      <div className={styles.handle}>
        <label htmlFor={id} className={styles.vh}>
          {w.label}
        </label>
        <span className={styles.handleField}>
          <span aria-hidden="true">{w.at}</span>
          <input
            id={id}
            name="handle"
            type="text"
            inputMode="text"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={120}
            placeholder={w.placeholder}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setLine(null);
              const site = linkPlatformOf(e.target.value);
              if (site && (site === "tiktok" || INSTAGRAM_IN_FUNNEL)) setPlatform(site);
            }}
          />
        </span>
        <button type="submit" disabled={busy || reading} className={cn(styles.btn, variant === "ink" ? styles.inkBtn : styles.creamBtn)} data-start-main="">
          {w.go}
        </button>
      </div>
      {line && (
        <p role="status" className={f.line}>
          {line}
        </p>
      )}
      <a href="/login" className={f.under}>
        {w.alreadyPaid}
      </a>
    </form>
  );
}
```
(`maxLength` 120: a pasted profile link is longer than a handle. "Already paid? Sign in" opens the app's sign-in page (`src/app/(onboarding)/login`); Task 16 points it at the restore card once the plan move can find a buyer.)

`src/app/(funnel)/start/page.tsx` — add the import and, right after `if (!NEW_LOOK_ENABLED) redirect("/home");`:
```ts
import { isFunnelOn } from "@/lib/funnel-next/server-switch";
```
```ts
  // The handle-first funnel starts on the landing's field (spec 2026-12-07, §2): /start is retired while it is on.
  if (await isFunnelOn()) redirect("/");
```

- [ ] **Step 5: Run the landing suite, the funnel suite and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/marketing "src/app/(funnel)" src/lib/funnel-next`
Expected: PASS, every pre-existing landing test included. tsc: exit 0.

- [ ] **Step 6: Commit, then send the landing session the placement**

```bash
git fetch -q origin
git add src/components/marketing/attila/handle-field.tsx src/components/marketing/attila/handle-field.module.css src/components/marketing/attila/__tests__/handle-field.test.tsx src/lib/funnel-next "src/app/(funnel)/start"
git commit -m "feat(funnel): HandleField, a drop-in for StartLink that is the handle field while the funnel is on; /start retired when on"
```
Message to the landing session ("Attila landing page rebuild", worktree `~/virtuna-hero-steal`): the component is `HandleField` in `src/components/marketing/attila/handle-field.tsx`, props `{ variant: "ink" | "cream"; where: "hero" | "close"; className?: string; off?: ReactNode }`; hero: `<HandleField variant="ink" where="hero" />` in place of `<StartLink variant="ink" />` (between the covers row and the button); close: `<HandleField variant="cream" where="close" off={<HandleStart variant="cream" where="close" />} />` (or their close's current element as `off`). With `FUNNEL_V2` off nothing they render changes. Ask for one more line from them once hero v2 merges: `StartLink`'s `signedIn` should exclude an anonymous session (Supabase `is_anonymous`) so the header and floating buttons do not say "Open Attila" to a funnel visitor.

---

### Task 14: The build page: the overlay, cards 2–4, the unreadable and pay-first cards, the checkout's funnel return

> **Errata (controller, after Tasks 9–10 were built and reviewed; these override the text below):**
> - `payFirstAction` is now `payFirstAction(isOwn: boolean, handle: string): string` (`7190782a1`..`e5895830b`, `src/lib/funnel-next/actions.ts`). Every `payFirstAction()` below passes the kept answers' `isOwn` and `handle` (the creator path reads "@x's audience builds…"). The pay-first card takes both as props.
> - `FUNNEL_WORDS.unreadable.field` (`{ label, placeholder }`) is the creator field's words; never reuse the own-handle field's words there.
> - Since Task 12's fix round (`30b29cba0`), `PAY_FIRST_REFUSAL` is the credit-wall body (the same shape `freeBuildRefusal` returns) with `reason: "ip_daily_cap"`, not `{ error: "free_build_cap" }`. Tests that fake the cap's 402 import `PAY_FIRST_REFUSAL` from `@/lib/funnel-next/ip-bucket` instead of typing a body. `runFunnelBuild` maps any 402 to `pay-first`, ends every error frame as `ours` (sentence may be null), and always hands the listener a final state. After a pay-first payment, start the build only once the plan has landed (the facts say `hasPlan`), or the route refuses it again.
> - After Task 13 (`42db0f51f`): `FUNNEL_WORDS.field.open` is unused (a member's "Open Attila" is `StartLink`'s `WORDS.action.open`); delete it from `words.ts` and point `handle-field.test.tsx`'s four `w.open` queries at `WORDS.action.open`. Task 13 also changed `src/app/api/funnel/state/route.ts` (an auth outage is a 503) — a client reading it treats 401 as "signed out" and 503 as "retry".
> - Merge safety with Instagram parity PR1 (its Task 27 edits `src/app/(app)/audience/new/page.tsx`: the `doorOf` import line, a new `initialPlatform` prop on `<NewAudienceNext>` inside the `if (NEW_LOOK_ENABLED)` block, and a new `ownPlatform()` function at the end of the file). This task's change to that page is ONE self-contained early branch at the top of the page function, before the `NEW_LOOK_ENABLED` block, plus its own NEW import lines (never edit the existing `doorOf` import line, the `NEW_LOOK_ENABLED` block or the end of the file). Without `funnel=1` and the switch on, the page renders exactly as before.
> - From Task 12's re-review (fix these here, each with a test): (1) `src/lib/funnel-next/build.ts`'s `catch` ignores `failed`/`unreadable`: an `error` or `fallback` frame followed by a broken connection ends as `lost` while the listener's last state is `failed`/`thin` — leave the read loop once `s.phase` is `thin` or `failed` (as `use-audience-next.ts` does), so the outcome is `ours`/`unreadable`, never `lost`. (2) On a 402, `runFunnelBuild`'s final listener state is `endOfStream(running)` ("Account not found. Check the handle…"); the build card never renders that state's sentence (the pay-first card replaces it) — give the 402 path the reducer's idle/initial state instead, as the hook does for a credit 402. (3) `src/components/…/reading-limit-dialog.tsx:156-157,178`: add `quota.reason !== "ip_daily_cap"` to `justActivated`, so an IP-cap refusal never shows the activation title or fires `activation_wall_shown` (find it with `git grep -n justActivated src`). (4) A 401 from the build (the anonymous session cookie is gone) is not "ours": the page recreates the anonymous session (`ensureAnonymousSession()`) once and retries; a second 401 shows the build-failed card. The runner's `ours` mapping stays; the page checks the status it needs (add a `status` to the `ours` outcome if required, with a test).
> - Since Task 11's fix round (`be3e3bc8d`), `loadServerFacts` THROWS `FactsUnavailableError` (from `src/lib/funnel-next/facts.ts`) when a subscription, audience or result read fails, and `GET /api/funnel/state` answers 503 `{ error: "facts_unavailable" }`. Any server component that calls `loadServerFacts` (this task's build page) catches exactly that class and renders without the funnel cards (the page itself must never go to the error boundary over it); any other error propagates. A client that fetches `/api/funnel/state` treats 503 as "retry" (a short backoff, then the last kept answers), never as "nothing". Test both.
> - From Task 9's reviews: (1) every `writeAnswers` patch after a session exists carries `userId: facts.userId` (the two-tab case); keep the stored `userId` unless a patch carries a different VALID one — fix that in `answers.ts` here (`answers.ts:58-60`, a patch with an undefined/invalid `userId` strips the stored owner tag), with a test. (2) In `funnelStep`'s paid branch, `buildStartedAt < paidAt` is a pre-payment attempt and means "start now", not `build-failed` (`step.ts:139-140`), with a test. (3) Write `lens` and `buildStartedAt` in one patch; a build refused with 402, or ended without an audience, clears `buildStartedAt`; recording a pay-first payment clears it too. (4) The creator retry from `unreadable` clears `unreadable` and sets `isOwn: false`. (5) `f.now` is the browser's `Date.now()`. (6) Handles are written lowercased, without `@` (use `readHandle`'s output).

**Files:**
- Create: `src/components/funnel-next/use-funnel.ts`, `src/components/funnel-next/funnel-overlay.tsx`, `src/components/funnel-next/funnel-flow.tsx`, `src/components/funnel-next/funnel-checkout.tsx`, `src/components/funnel-next/cards/is-it-you-card.tsx`, `cards/lens-card.tsx`, `cards/building-card.tsx`, `cards/unreadable-card.tsx`, `cards/build-failed-card.tsx`, `cards/pay-first-card.tsx`
- Modify: `src/app/(app)/audience/new/page.tsx`, `src/app/api/whop/checkout/route.ts:37-39, 134-151`, `src/components/app/checkout-modal.tsx:27-31` + its body, `src/lib/funnel-next/whop-return.ts` (drop `FUNNEL_RETURN_PATH`)
- Test: `src/components/funnel-next/__tests__/funnel-build.test.tsx`, `src/app/api/whop/checkout/__tests__/route.test.ts`

**Interfaces:**
- Consumes: Tasks 9–12 (`funnelStep`, `FunnelView`, answers, `funnelReturnPath`, `FUNNEL_ENTRY`, `addressWithoutReturn`, `whopReturnOf`, `FUNNEL_WORDS`, `payFirstAction`, `readHandle`, `ServerFacts`, `loadServerFacts`, `clientIpOf`, `runFunnelBuild`, `funnelBuildRequest`, `FunnelEvidence`); `isFunnelOn` (Task 1); `BuildingView` (`src/components/audience-next/building-view.tsx`); `startBuild`, `stepsOf`, `BuildState` (`build-state.ts`); `initialOf` (`audience-model.ts:452`); `formatCount` (`src/lib/result/count.ts:33`); `CheckoutModal` (Task 7); `readPickedPlan` (`src/lib/paywall/picked-plan.ts`); `browserStorage`; `Button`.
- Produces:
  - `useFunnel(first: ServerFacts): { facts: ServerFacts; answers: FunnelAnswers | null; view: FunnelView | null; answer(patch: FunnelAnswers): void; refresh(): Promise<void>; markPayFirst(): void }`
  - `FunnelOverlay({ card, notice, children }: { card: string; notice?: string | null; children: ReactNode })`
  - `FunnelFlow({ facts, place }: { facts: ServerFacts; place: FunnelPlace })`; `type FunnelPlace = { kind: "build" } | { kind: "audience"; audienceId: string; render(lock: AudienceLock | null): ReactNode }` (`AudienceLock` arrives in Task 15; this task declares `render(lock: null): ReactNode` and Task 15 widens it)
  - `FunnelCheckout({ audienceId, onClose, onPaid }: { audienceId: string | null; onClose(): void; onPaid(): void })`
  - checkout body `funnelAudienceId?: string` → `redirect_url = <APP_URL>` + `funnelReturnPath(<id read back from the caller's own audiences row> | null)`; `CheckoutModal` prop `funnelAudienceId?: string`

- [ ] **Step 1: Write the failing tests**

In `src/app/api/whop/checkout/__tests__/route.test.ts`, replace the case `"funnel v2: Whop returns the buyer to the funnel page"` with the two below. Extend the file's `createClient` stub so `from("audiences").select(…).eq(…).eq(…).maybeSingle()` answers `{ data: audienceRow, error: null }`, where `audienceRow` is a `let` declared next to the stub and reset to `null` in the file's `beforeEach`; keep every other case.
```ts
it("funnel v2: Whop returns the buyer to the audience their build made, read back from their own row", async () => {
  const calls = mockWhopFetch();
  audienceRow = { id: "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa" };
  await post({ planId: "starter", trial: true, funnel: "v2", funnelAudienceId: "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa" });
  expect(calls[0]!.body.redirect_url).toBe("http://localhost:3000/audience/0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa?funnel=paid");
});

it("funnel v2: an id that is not the caller's, not an id, or none returns to the build page, never echoed", async () => {
  const calls = mockWhopFetch();
  audienceRow = null; // no row of the caller's holds it
  await post({ planId: "starter", trial: true, funnel: "v2", funnelAudienceId: "11111111-2222-4333-8444-555555555555" });
  await post({ planId: "starter", trial: true, funnel: "v2", funnelAudienceId: "../../settings" });
  await post({ planId: "starter", trial: true, funnel: "v2" });
  for (const c of calls) expect(c.body.redirect_url).toBe("http://localhost:3000/audience/new?funnel=paid");
});
```

`src/components/funnel-next/__tests__/funnel-build.test.tsx` (network, the router and Whop's checkout are the faked edges; the real answers, `funnelStep`, the stream reader and the cards run):
```tsx
/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/app/checkout-modal", () => ({
  CheckoutModal: ({ open, returnUrl, funnelAudienceId }: { open: boolean; returnUrl?: string; funnelAudienceId?: string }) =>
    open ? <div role="dialog" aria-label="checkout" data-return={returnUrl} data-audience={funnelAudienceId ?? ""} /> : null,
}));

import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import { payFirstAction } from "@/lib/funnel-next/actions";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { formatCount } from "@/lib/result/count";
import { FunnelFlow } from "../funnel-flow";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
const W = FUNNEL_WORDS;
const FACTS: ServerFacts = { userId: USER, anonymous: true, hasPlan: false, audience: null, latestResult: null, freeBuild: "free" };
const sse = (...frames: [string, unknown][]) =>
  new Response(frames.map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join(""), { headers: { "Content-Type": "text/event-stream" } });

let calibrate: () => Response;
let state: ServerFacts;
const posted: unknown[] = [];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok" }));
  window.history.replaceState(null, "", "/audience/new?funnel=1");
  state = FACTS;
  posted.length = 0;
  calibrate = () =>
    sse(
      ["evidence", { handle: "nia.tests", displayName: "Nia", avatarUrl: "https://x.example/a.jpg", followerCount: 12400, videos: [{ coverUrl: "https://x.example/c.jpg", views: 5 }] }],
      ["done", { audience: { id: AUD }, reveal: null }],
    );
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/audiences/calibrate") {
      posted.push(JSON.parse(String(init?.body)));
      return calibrate();
    }
    if (url === "/api/funnel/state") return new Response(JSON.stringify(state));
    return new Response("{}", { status: 404 });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  router.replace.mockReset();
});

const kept = () => JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!);

describe("the build page under the cards", () => {
  it("cards 2 and 3 first; the build starts with the goal they chose; card 4 shows the account", async () => {
    calibrate = () => sse(["evidence", { handle: "nia.tests", displayName: "Nia", avatarUrl: "https://x.example/a.jpg", followerCount: 12400, videos: [] }]);
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.yes }));
    expect(posted).toEqual([]);
    fireEvent.click(await screen.findByRole("button", { name: W.lens.sales }));
    await waitFor(() => expect(posted).toEqual([{ handle: "nia.tests", type: "personal", platform: "tiktok", goalIntent: "sell", name: "@nia.tests", nicheFallback: false }]));
    expect(kept()).toMatchObject({ isOwn: true, lens: "sell", buildStartedAt: expect.any(Number) });
    expect(await screen.findByText("Nia")).toBeTruthy();
    expect(screen.getByText(`${formatCount(12400)} ${W.building.followers}`)).toBeTruthy();
  });
  it("a creator they look up to is a target build, named as theirs", async () => {
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.no }));
    fireEvent.click(await screen.findByRole("button", { name: W.lens.views }));
    await waitFor(() => expect(posted[0]).toMatchObject({ type: "target", handle: "nia.tests", goalIntent: "grow" }));
  });
  it("the audience made: kept here, the facts read again, and the audience page opens", async () => {
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    state = { ...FACTS, audience: { id: AUD, createdAt: Date.now() } };
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.yes }));
    fireEvent.click(await screen.findByRole("button", { name: W.lens.views }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(`/audience/${AUD}?funnel=1`));
    expect(kept().audienceId).toBe(AUD);
  });
  it("an unreadable own handle: one sentence, then a creator's @ builds their audience instead", async () => {
    calibrate = () => sse(["fallback", { reason: "thin", message: "m" }]);
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.yes }));
    fireEvent.click(await screen.findByRole("button", { name: W.lens.views }));
    expect(await screen.findByText(W.unreadable.lead("nia.tests"))).toBeTruthy();
    expect(screen.getByText(W.unreadable.offer)).toBeTruthy();
    calibrate = () => sse(["done", { audience: { id: AUD }, reveal: null }]);
    fireEvent.change(screen.getByLabelText(W.field.label), { target: { value: "@zachking" } });
    fireEvent.click(screen.getByRole("button", { name: W.unreadable.go }));
    await waitFor(() => expect(posted[1]).toMatchObject({ handle: "zachking", type: "target" }));
    expect(kept()).toMatchObject({ handle: "zachking", isOwn: false });
    expect(kept().unreadable).toBeUndefined();
  });
  it("a failure that is ours: the route's sentence and Try again", async () => {
    const said = "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
    calibrate = () => sse(["error", { message: said, retry: true, unreadable: false }]);
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.yes }));
    fireEvent.click(await screen.findByRole("button", { name: W.lens.views }));
    expect(await screen.findByText(said)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: W.buildFailed.retry }));
    await waitFor(() => expect(posted).toHaveLength(2));
  });
  it("pay-first: no build before paying; cards 2–3, then the pay-first card opens the white checkout back to the build page", async () => {
    render(<FunnelFlow facts={{ ...FACTS, freeBuild: "pay-first" }} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.yes }));
    fireEvent.click(await screen.findByRole("button", { name: W.lens.views }));
    fireEvent.click(await screen.findByRole("button", { name: payFirstAction() }));
    const checkout = await screen.findByRole("dialog", { name: "checkout" });
    expect(checkout.getAttribute("data-return")).toBe(`${window.location.origin}/audience/new?funnel=paid`);
    expect(posted).toEqual([]);
  });
  it("a 402 from the build (another tab spent the free builds) turns into the pay-first card", async () => {
    calibrate = () => new Response(JSON.stringify({ error: "free_build_cap" }), { status: 402 });
    render(<FunnelFlow facts={FACTS} place={{ kind: "build" }} />);
    fireEvent.click(await screen.findByRole("button", { name: W.isItYou.yes }));
    fireEvent.click(await screen.findByRole("button", { name: W.lens.views }));
    expect(await screen.findByRole("button", { name: payFirstAction() })).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/funnel-next src/app/api/whop`
Expected: FAIL.

- [ ] **Step 3: The checkout's funnel return (server-derived)**

`src/app/api/whop/checkout/route.ts`:
- Imports: replace `import { FUNNEL_RETURN_PATH } from "@/lib/funnel-next/whop-return";` with `import { funnelReturnPath } from "@/lib/funnel-next/whop-return";`.
- Body: `const { planId, trial, funnel, funnelAudienceId } = body;`
- Above `POST`, add:
```ts
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The funnel buyer's audience id, read back from their own row; null for anything else. The return address
 *  carries only this id, never a value from the request. */
async function ownAudienceId(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, raw: unknown): Promise<string | null> {
  if (typeof raw !== "string" || !UUID.test(raw)) return null;
  const { data, error } = await supabase.from("audiences").select("id").eq("id", raw).eq("user_id", userId).maybeSingle();
  if (error) {
    console.error("[checkout] funnel audience read failed; returning to the build page", error);
    return null;
  }
  return (data as { id: string } | null)?.id ?? null;
}
```
- Before the Whop `fetch`, add:
```ts
    const funnelReturn = funnel === "v2" ? funnelReturnPath(await ownAudienceId(supabase, user.id, funnelAudienceId)) : null;
```
- Replace the comment lines from `// The funnel's buyer is an anonymous visitor mid-drill:` through the `// funnel "v2" …` line, and the `redirect_url` expression, with:
```ts
            // The funnel's buyer is an anonymous visitor: any full-page redirect out of the embed must land them back
            // in the app, not on /settings. Every path is a server-side literal; the handle-first funnel's ("v2",
            // spec 2026-12-07) carries only an audience id read back from the caller's own row (`ownAudienceId`),
            // never a value from the request, so no open-redirect surface is added. It lands on that audience's
            // page (the locked reveal), or the build page before an audience exists (pay-first).
            // Keep it (restored 2026-12-07, revert of #662). Without a redirect_url a buyer whose email is new to
            // Whop is sent to whop.com/checkout/return, then to Whop's own hub, and never comes back here.
            redirect_url: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}${
              funnelReturn ?? (funnel === true ? "/home?checkout=success" : "/settings?tab=billing&checkout=success")
            }`,
```
(If the route's client is not named `supabase`, use its name.)

`src/components/app/checkout-modal.tsx`:
- The `funnel` prop's comment ends: "`"v2"` is the handle-first funnel: Whop's redirect lands on the audience its build made (or the build page before one exists)."
- Add the prop:
```ts
  /** The handle-first funnel's audience: the checkout route reads it back from the caller's own row to build the
   *  return address. Sent only with `funnel: "v2"`. */
  funnelAudienceId?: string;
```
- Destructure it in `CheckoutModal` and send it: `body: JSON.stringify({ planId, trial, funnel, ...(funnelAudienceId ? { funnelAudienceId } : {}) })`.

`src/lib/funnel-next/whop-return.ts`: delete `FUNNEL_RETURN_PATH` and its comment (`git grep -n FUNNEL_RETURN_PATH -- src` must print nothing).

- [ ] **Step 4: The hook, the overlay, the checkout and the cards**

`src/components/funnel-next/use-funnel.ts`:
```ts
"use client";

import { useCallback, useEffect, useState } from "react";

import { answersFor, clearAnswers, readAnswers, writeAnswers } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { funnelStep, type FunnelAnswers, type FunnelView, type WhopStatus } from "@/lib/funnel-next/step";
import { addressWithoutReturn, whopReturnOf } from "@/lib/funnel-next/whop-return";
import { browserStorage } from "@/lib/onboarding/browser-storage";

/** How often the stage is re-derived with a fresh clock (a build or a Test past its resume window). */
const TICK_MS = 15_000;

/**
 * The funnel's state on a page: the server's facts (read again on `refresh`), the answers kept in this browser
 * (another user's are cleared), and Whop's return, read once. A succeeded return keeps `paidAt`, so a reload
 * before the webhook lands never shows the price again; a failed or canceled one shows the notice once.
 */
export function useFunnel(first: ServerFacts) {
  const [facts, setFacts] = useState(first);
  const [answers, setAnswers] = useState<FunnelAnswers | null>(null);
  const [returned, setReturned] = useState<WhopStatus | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const store = browserStorage("local");
    const read = store ? readAnswers(store) : {};
    let kept = answersFor(read, first.userId);
    if (store && kept !== read) clearAnswers(store);
    const back = whopReturnOf(new URLSearchParams(window.location.search));
    if (back.status === "succeeded") kept = store ? writeAnswers(store, { paidAt: Date.now() }) : { ...kept, paidAt: Date.now() };
    setAnswers(kept);
    if (back.status) {
      setReturned(back.status);
      window.history.replaceState(null, "", addressWithoutReturn(new URL(window.location.href)));
    }
  }, [first.userId]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(t);
  }, []);

  const answer = useCallback((patch: FunnelAnswers) => {
    const store = browserStorage("local");
    setAnswers((a) => (store ? writeAnswers(store, patch) : { ...a, ...patch }));
    setNow(Date.now());
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/funnel/state", { cache: "no-store" }).catch(() => null);
    if (res?.ok) setFacts((await res.json()) as ServerFacts);
    else console.error("[funnel] facts read failed", res?.status ?? "network");
    setNow(Date.now());
  }, []);

  /** The build route answered 402: whatever the facts said, this visitor pays first now. */
  const markPayFirst = useCallback(() => setFacts((f) => ({ ...f, freeBuild: "pay-first" })), []);

  const view: FunnelView | null = answers ? funnelStep({ ...facts, answers, returned, now }) : null;
  return { facts, answers, view, answer, refresh, markPayFirst };
}
```

`src/components/funnel-next/funnel-overlay.tsx` (the old plan's Task 8 overlay):
```tsx
"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import type { ReactNode } from "react";

import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

/** The app behind the cards, blurred over the whole screen (the sidebar sits outside the page, so a filter on
 *  the page would miss it). Inline: Lightning CSS strips backdrop-filter from classes. */
const SCRIM_STYLE = { backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" } as const;

/** One card over the blurred, inert app: a modal sheet on a phone, a centred card on a desk. It cannot be
 *  dismissed: the card's own buttons move the funnel on. */
export function FunnelOverlay({ card, notice, children }: { card: string; notice?: string | null; children: ReactNode }) {
  return (
    <DialogPrimitive.Root open modal>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-modal-backdrop)] bg-scrim" style={SCRIM_STYLE} />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          data-funnel-card={card}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          className="fixed inset-x-0 bottom-0 z-[var(--z-modal)] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-t-4xl bg-float px-5 pb-[max(28px,env(safe-area-inset-bottom))] pt-6 text-foreground shadow-[var(--shadow-float)] md:inset-x-auto md:bottom-auto md:left-1/2 md:top-1/2 md:w-[440px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-4xl md:p-6"
        >
          <DialogPrimitive.Title className="sr-only">{FUNNEL_WORDS.dialogTitle}</DialogPrimitive.Title>
          {notice && (
            <p role="status" className="mb-3 text-ui text-foreground-secondary">
              {notice}
            </p>
          )}
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
```

`src/components/funnel-next/funnel-checkout.tsx`:
```tsx
"use client";

import { CheckoutModal } from "@/components/app/checkout-modal";
import { funnelReturnPath } from "@/lib/funnel-next/whop-return";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { readPickedPlan } from "@/lib/paywall/picked-plan";

/** Whop's white checkout (unchanged look) with the funnel's return: the audience page, or the build page before
 *  an audience exists. `onPaid`: the payment finished inside the modal (Whop may also navigate to the return). */
export function FunnelCheckout({ audienceId, onClose, onPaid }: { audienceId: string | null; onClose(): void; onPaid(): void }) {
  const plan = readPickedPlan(browserStorage("local") ?? { getItem: () => null })?.plan ?? "starter";
  return (
    <CheckoutModal
      open
      onClose={onClose}
      onComplete={onPaid}
      planId={plan}
      trial
      funnel="v2"
      funnelAudienceId={audienceId ?? undefined}
      returnUrl={`${window.location.origin}${funnelReturnPath(audienceId)}`}
    />
  );
}
```
(Check `readPickedPlan`'s signature in `src/lib/paywall/picked-plan.ts` and call it as it is declared.)

The cards (each a plain presentational component; a heading in `text-[22px] font-[640] tracking-[-0.01em]`, primary actions `variant="primary"`):

`src/components/funnel-next/cards/is-it-you-card.tsx`:
```tsx
import { Button } from "@/components/ui/button";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

const w = FUNNEL_WORDS.isItYou;

export function IsItYouCard({ handle, onAnswer }: { handle: string; onAnswer(isOwn: boolean): void }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title(handle)}</h2>
      <Button variant="primary" size="lg" onClick={() => onAnswer(true)}>{w.yes}</Button>
      <Button variant="secondary" size="lg" onClick={() => onAnswer(false)}>{w.no}</Button>
    </div>
  );
}
```

`src/components/funnel-next/cards/lens-card.tsx`:
```tsx
import { Button } from "@/components/ui/button";
import type { IntentLens } from "@/lib/audience/intent-lens";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

const w = FUNNEL_WORDS.lens;

export function LensCard({ onAnswer }: { onAnswer(lens: IntentLens): void }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title}</h2>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={() => onAnswer("grow")}>{w.views}</Button>
        <Button variant="secondary" size="lg" onClick={() => onAnswer("sell")}>{w.sales}</Button>
      </div>
    </div>
  );
}
```

`src/components/funnel-next/cards/building-card.tsx`:
```tsx
import { Button } from "@/components/ui/button";
import { stepsOf, type BuildState } from "@/lib/audience-next/build-state";
import type { FunnelEvidence } from "@/lib/funnel-next/build";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { formatCount } from "@/lib/result/count";

const w = FUNNEL_WORDS.building;
const COVERS = 4;

/** Card 4 (spec §1): their picture, name, followers and latest covers from the stream's evidence, and the
 *  ring's stages (the server's own step names). A failure that is ours: the route's sentence and Try again. */
export function BuildingCard({
  handle,
  isOwn,
  state,
  evidence,
  ours,
  onRetry,
}: {
  handle: string;
  isOwn: boolean;
  state: BuildState | null;
  evidence: FunnelEvidence | null;
  ours: string | null;
  onRetry(): void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title(handle, isOwn)}</h2>
      {evidence ? (
        <div className="flex items-center gap-3">
          {evidence.picture && (
            // eslint-disable-next-line @next/next/no-img-element -- the scraped picture, as the building view draws it
            <img src={evidence.picture} alt="" className="h-12 w-12 shrink-0 self-start rounded-full object-cover" />
          )}
          <div className="min-w-0">
            {evidence.name && <p className="truncate text-[17px] font-[640]">{evidence.name}</p>}
            {evidence.followers !== null && (
              <p className="text-ui tabular-nums text-foreground-secondary">{`${formatCount(evidence.followers)} ${w.followers}`}</p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-ui text-foreground-secondary">{w.reading(handle)}</p>
      )}
      {evidence && evidence.covers.length > 0 && (
        <div className="flex gap-2">
          {evidence.covers.slice(0, COVERS).map((c) => (
            <div key={c} className="relative aspect-[9/16] w-[64px] shrink-0 self-start overflow-hidden rounded-lg bg-surface-sunken">
              {/* eslint-disable-next-line @next/next/no-img-element -- the scraped covers */}
              <img src={c} alt="" className="absolute inset-0 h-full w-full object-cover" />
            </div>
          ))}
        </div>
      )}
      {state && (
        <ol className="flex flex-col gap-1.5 text-ui">
          {stepsOf(state).map((s) => (
            <li key={s.name} className={s.at === "next" ? "text-foreground-secondary" : "text-foreground"} aria-current={s.at === "now" ? "step" : undefined}>
              {s.name}
            </li>
          ))}
        </ol>
      )}
      {ours && (
        <>
          <p role="alert" className="text-ui text-foreground">{ours}</p>
          <Button variant="primary" size="lg" onClick={onRetry}>{FUNNEL_WORDS.buildFailed.retry}</Button>
        </>
      )}
    </div>
  );
}
```
(`self-start` on the cover and the picture: a flex item with `aspect-ratio` otherwise stretches to its row.)

`src/components/funnel-next/cards/unreadable-card.tsx`:
```tsx
"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { readHandle, type FunnelHandle } from "@/lib/funnel-next/handle";
import { INSTAGRAM_IN_FUNNEL } from "@/lib/funnel-next/platforms";
import type { FunnelPlatform } from "@/lib/funnel-next/step";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

const w = FUNNEL_WORDS.unreadable;
const INPUT = "h-12 w-full rounded-lg border border-[var(--color-border)] bg-transparent px-3 text-[16px] outline-none focus-visible:ring-2";

/** Their own handle could not be read (private, unknown, no posts, too few): one sentence, then a creator's @.
 *  The failed read made no audience, so the free build is still theirs (spec §1, §3). */
export function UnreadableCard({ handle, platform, onCreator }: { handle: string; platform: FunnelPlatform; onCreator(ref: FunnelHandle): void }) {
  const id = useId();
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const go = () => {
    const ref = readHandle(value, platform);
    if (!ref || (ref.platform === "instagram" && !INSTAGRAM_IN_FUNNEL)) return setInvalid(true);
    onCreator(ref);
  };
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="text-[17px] font-[600]">{w.lead(handle)}</p>
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.offer}</h2>
      <label htmlFor={id} className="sr-only">{FUNNEL_WORDS.field.label}</label>
      <input
        id={id}
        className={INPUT}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        placeholder={FUNNEL_WORDS.field.placeholder}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setInvalid(false);
        }}
      />
      <Button variant="primary" size="lg" disabled={value.trim().length === 0} onClick={go}>{w.go}</Button>
      {invalid && <p role="status" className="text-ui text-foreground-secondary">{FUNNEL_WORDS.field.invalid}</p>}
    </div>
  );
}
```
Before writing `INPUT`, open `src/components/start/` (the `/start` flow's email step) and use its input's class string instead, so the field matches the app.

`src/components/funnel-next/cards/build-failed-card.tsx`:
```tsx
import { Button } from "@/components/ui/button";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

/** A build left longer than it can run, with no audience (spec §3 "Leaves during the build", the build lost). */
export function BuildFailedCard({ onRetry }: { onRetry(): void }) {
  return (
    <div className="flex flex-col gap-4">
      <p role="alert" className="text-ui text-foreground">{FUNNEL_WORDS.buildFailed.lead}</p>
      <Button variant="primary" size="lg" onClick={onRetry}>{FUNNEL_WORDS.buildFailed.retry}</Button>
    </div>
  );
}
```

`src/components/funnel-next/cards/pay-first-card.tsx`:
```tsx
import { Button } from "@/components/ui/button";
import { payFirstAction } from "@/lib/funnel-next/actions";

/** Over the per-IP daily cap, or a second build after a successful one (spec §1 "Pay-first"). */
export function PayFirstCard({ onPay }: { onPay(): void }) {
  return (
    <div className="flex flex-col gap-4">
      <Button variant="primary" size="xl" onClick={onPay}>{payFirstAction()}</Button>
    </div>
  );
}
```

`src/components/funnel-next/funnel-flow.tsx`:
```tsx
"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { BuildingView } from "@/components/audience-next/building-view";
import type { IntentLens } from "@/lib/audience/intent-lens";
import { initialOf } from "@/lib/audience-next/audience-model";
import { startBuild, type BuildState } from "@/lib/audience-next/build-state";
import { funnelBuildRequest, runFunnelBuild, type FunnelEvidence } from "@/lib/funnel-next/build";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import type { FunnelHandle } from "@/lib/funnel-next/handle";
import { isRunning, RESUME_BUILD_MS } from "@/lib/funnel-next/step";
import { FUNNEL_ENTRY } from "@/lib/funnel-next/whop-return";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { BuildFailedCard } from "./cards/build-failed-card";
import { BuildingCard } from "./cards/building-card";
import { IsItYouCard } from "./cards/is-it-you-card";
import { LensCard } from "./cards/lens-card";
import { PayFirstCard } from "./cards/pay-first-card";
import { UnreadableCard } from "./cards/unreadable-card";
import { FunnelCheckout } from "./funnel-checkout";
import { FunnelOverlay } from "./funnel-overlay";
import { useFunnel } from "./use-funnel";

/** Where the flow is mounted: the build page (`/audience/new?funnel=1`), or an audience page that draws itself. */
export type FunnelPlace = { kind: "build" } | { kind: "audience"; audienceId: string; render(lock: null): ReactNode };

/** Read the facts again this often while a build runs on the server and this page is not reading its stream. */
const POLL_MS = 5_000;

export function FunnelFlow({ facts: first, place }: { facts: ServerFacts; place: FunnelPlace }) {
  const router = useRouter();
  const { facts, answers, view, answer, refresh, markPayFirst } = useFunnel(first);
  const [build, setBuild] = useState<BuildState | null>(null);
  const [evidence, setEvidence] = useState<FunnelEvidence | null>(null);
  const [ours, setOurs] = useState<string | null>(null);
  const [checkout, setCheckout] = useState(false);
  const running = useRef(false);

  const platform = answers?.platform ?? "tiktok";
  const start = useCallback(
    async (handle: string, isOwn: boolean, goal: IntentLens) => {
      if (running.current) return;
      running.current = true;
      setOurs(null);
      setEvidence(null);
      answer({ buildStartedAt: Date.now(), unreadable: undefined, audienceId: undefined });
      const outcome = await runFunnelBuild(funnelBuildRequest(handle, platform, isOwn, goal), {
        state: setBuild,
        evidence: setEvidence,
        made: (audienceId) => answer({ audienceId }),
      });
      running.current = false;
      if (outcome.kind === "unreadable") answer({ unreadable: true });
      else if (outcome.kind === "ours") setOurs(outcome.sentence ?? FUNNEL_WORDS.buildFailed.lead);
      else if (outcome.kind === "pay-first") {
        answer({ buildStartedAt: undefined });
        markPayFirst();
      }
      // made: read the facts again (the stage moves on); lost: the server may still be building, the stage keeps
      // "building" until RESUME_BUILD_MS and the poll below finds the audience.
      await refresh();
    },
    [answer, markPayFirst, platform, refresh],
  );

  const stage = view?.stage ?? null;
  const audienceId = view?.audienceId ?? null;

  // The right page for the stage: an audience exists → its page; none → the build page.
  useEffect(() => {
    if (!view) return;
    if (view.stage === "none") {
      // Not in the funnel: the build page becomes today's /audience/new; an audience page just draws itself (a
      // replace to the same page would mount this flow again and loop).
      if (place.kind === "build") router.replace("/audience/new");
      return;
    }
    if (place.kind === "build" && audienceId) router.replace(`/audience/${encodeURIComponent(audienceId)}?funnel=1`);
    if (place.kind === "audience" && audienceId !== place.audienceId) {
      router.replace(audienceId ? `/audience/${encodeURIComponent(audienceId)}?funnel=1` : FUNNEL_ENTRY);
    }
  }, [view, audienceId, place, router]);

  // A build running on the server that this page is not reading (a return mid-build): poll for its audience.
  useEffect(() => {
    if (stage !== "building" || running.current) return;
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [stage, refresh]);

  // Paid with no audience yet (pay-first): the build runs now, under the account card while anonymous.
  useEffect(() => {
    if (!answers || running.current || audienceId || answers.unreadable) return;
    if (stage !== "building" && stage !== "account") return;
    if (!facts.hasPlan || isRunning(answers.buildStartedAt, Date.now(), RESUME_BUILD_MS)) return;
    if (answers.handle && answers.isOwn !== undefined && answers.lens) void start(answers.handle, answers.isOwn, answers.lens);
  }, [stage, answers, audienceId, facts.hasPlan, start]);

  if (!answers || !view || stage === "none") return place.kind === "audience" ? <>{place.render(null)}</> : null;

  const handle = answers.handle ?? "";
  const isOwn = answers.isOwn ?? true;
  const goal: IntentLens = answers.lens ?? "grow";
  const shown = build ?? startBuild({ handle, type: isOwn ? "personal" : "target", platform: "tiktok", goalIntent: goal, name: `@${handle}` });
  const background =
    place.kind === "build" ? (
      <div className="mx-auto w-full max-w-[520px] px-4 pt-6" inert>
        <BuildingView
          state={shown}
          slow={false}
          mode="new"
          whose={isOwn ? "your" : "their"}
          initial={initialOf(handle)}
          // Never shown: the cards answer for the build while the funnel runs.
          onTryAgain={() => {}}
          keepOpen={null}
        />
      </div>
    ) : (
      place.render(null)
    );

  if (checkout) {
    return (
      <>
        {background}
        <FunnelCheckout
          audienceId={audienceId}
          onClose={() => setCheckout(false)}
          onPaid={() => {
            setCheckout(false);
            answer({ paidAt: Date.now() });
            void refresh();
          }}
        />
      </>
    );
  }

  let card: ReactNode = null;
  if (stage === "is-it-you")
    card = (
      <IsItYouCard
        handle={handle}
        onAnswer={(own) => answer({ isOwn: own })}
      />
    );
  else if (stage === "lens")
    card = (
      <LensCard
        onAnswer={(lens) => {
          answer({ lens });
          // The goal is the build's (owner ruling 2026-12-07): the build starts now, with it. Pay-first waits.
          if (facts.freeBuild === "free") void start(handle, isOwn, lens);
        }}
      />
    );
  else if (stage === "building")
    card = <BuildingCard handle={handle} isOwn={isOwn} state={build} evidence={evidence} ours={ours} onRetry={() => void start(handle, isOwn, goal)} />;
  else if (stage === "unreadable")
    card = (
      <UnreadableCard
        handle={handle}
        platform={platform}
        onCreator={(ref: FunnelHandle) => {
          answer({ handle: ref.handle, platform: ref.platform, isOwn: false, unreadable: undefined });
          void start(ref.handle, false, goal);
        }}
      />
    );
  else if (stage === "build-failed")
    card = ours ? (
      <BuildingCard handle={handle} isOwn={isOwn} state={build} evidence={evidence} ours={ours} onRetry={() => void start(handle, isOwn, goal)} />
    ) : (
      <BuildFailedCard onRetry={() => void start(handle, isOwn, goal)} />
    );
  else if (stage === "pay-first") card = <PayFirstCard onPay={() => setCheckout(true)} />;
  // Task 15 adds: reveal (no card: the page locks), unlocking. Task 16: account. Task 17: upload, testing, test-failed, done.

  if (!card) return <>{background}</>;
  const notice = view.notice === "payment-failed" ? FUNNEL_WORDS.reveal.paymentFailed : null;
  return (
    <>
      {background}
      <FunnelOverlay card={stage ?? "none"} notice={notice}>
        {card}
      </FunnelOverlay>
    </>
  );
}
```
(A failure that is ours ends the run with no audience; when `buildStartedAt` is still inside its window the stage stays `building` and `BuildingCard` shows the sentence, after it `build-failed` shows the same until a reload clears `ours`.)

- [ ] **Step 5: Mount it on `/audience/new?funnel=1`**

`src/app/(app)/audience/new/page.tsx`:
- Add `funnel?: string;` to the `searchParams` type.
- Imports:
```ts
import { headers } from "next/headers";
import { FunnelFlow } from "@/components/funnel-next/funnel-flow";
import { clientIpOf } from "@/lib/funnel-next/client-ip";
import { loadServerFacts } from "@/lib/funnel-next/facts";
import { isFunnelOn } from "@/lib/funnel-next/server-switch";
```
- First lines inside `if (NEW_LOOK_ENABLED) {`:
```ts
    // The handle-first funnel's build page (spec 2026-12-07, §1 screens 1–4): the building view, blurred, under the
    // cards. Only with ?funnel and the funnel on for this browser; otherwise the page is exactly as before.
    if (sp.funnel !== undefined && (await isFunnelOn())) {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) return <FunnelFlow facts={await loadServerFacts(supabase, user, clientIpOf(await headers()))} place={{ kind: "build" }} />;
    }
```

- [ ] **Step 6: Run the tests, the audience pages' tests and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/funnel-next src/app/api/whop "src/app/(app)/audience" src/components/app src/lib/funnel-next`
Expected: PASS. tsc: exit 0. `git grep -n FUNNEL_RETURN_PATH -- src` prints nothing.

- [ ] **Step 7: Commit**

```bash
git fetch -q origin
git add src/components/funnel-next src/lib/funnel-next "src/app/(app)/audience/new/page.tsx" src/app/api/whop src/components/app/checkout-modal.tsx
git commit -m "feat(funnel): the build page under cards 2-4, unreadable and pay-first cards; checkout returns to the funnel's own audience"
```

---

### Task 15: The reveal: the audience page's `locked` mode, the locked card, Whop's return, "Unlocking your trial…"

> **Errata (controller, after Task 11 was built and reviewed; these override the text below):**
> - Since `be3e3bc8d`, `loadServerFacts` THROWS `FactsUnavailableError` (from `src/lib/funnel-next/facts.ts`) on a failed subscription / audience / result read. The `audience/[id]` page below catches exactly that class around its `loadServerFacts` call and renders the page WITHOUT the funnel (no locked mode, no cards): a read error must never send an anonymous visitor's audience page to the error boundary. Any other error propagates. Test it.
> - After Task 14 (`9529ae0d2`..`d6ffb6c74`): reuse what it built — `useFunnel` (`src/components/funnel-next/use-funnel.ts`: `markPaid`, `paidPatch`, `refresh` with 503 = retry, `dismissNotice`, `renewSession`), `FunnelCheckout`, `FunnelOverlay`, `CardTitle` + `focusOnMount` (every new card focuses its title or button on mount; a card whose stage can change in place is keyed so it remounts), always-mounted live regions. The unlock checkout calls `dismissNotice()` when it opens (`noticeOf` also fires on `reveal`, so a closed checkout must not bring the payment-failed notice back). The `unlocking` stage gets its card and its plan poll here (`waitForPlan`); the build page's poll keys on `building` today.
> - Task 9's contract: write `paidAt` (with `userId`) BEFORE `history.replaceState` strips Whop's `status` (a `funnel=paid` + `succeeded` return) and in the checkout modal's `onComplete`; recording a pay-first payment clears `buildStartedAt`. A signed-in pay-first buyer sees the reveal unblurred before the Test.

The ring-first audience page (`/audience/[id]`, `audience-screen.tsx`) gains a `locked` prop: a prop, not a redesign (spec §2). Tell the audience session before this lands (spec "Coordination").

**Files:**
- Create: `src/components/audience-next/locked-card.tsx`, `src/components/funnel-next/funnel-audience.tsx`, `src/components/funnel-next/cards/unlocking-card.tsx`
- Modify: `src/components/audience-next/audience-screen.tsx` (`AudienceScreenProps.locked`, `Block`, `RingHero`, `AudienceBody`), `src/components/audience-next/audience-next.tsx` (pass `locked`; no More and no Read again while locked), `src/app/(app)/audience/[id]/page.tsx`, `src/components/funnel-next/funnel-flow.tsx` (`place.render(lock)`, reveal, unlocking), `src/lib/paywall/open.ts` (`planLanded` → exported `waitForPlan`)
- Test: `src/components/audience-next/__tests__/audience-screen.test.tsx` (add), `src/components/funnel-next/__tests__/funnel-reveal.test.tsx` (new)

**Interfaces:**
- Consumes: Task 14 (`FunnelFlow`, `FunnelCheckout`, `useFunnel`, `FunnelOverlay`); `lockedAction` (Task 10); `loadServerFacts`, `clientIpOf` (Task 11); `isFunnelOn` (Task 1); `AudienceNext`, `AudienceNextRead` (`audience-next.tsx:87,107`).
- Produces:
  - `interface AudienceLock { action: string; notice: string | null; onUnlock(): void }`; `LockedCard({ lock }: { lock: AudienceLock })`
  - `AudienceScreenProps.locked?: AudienceLock | null`; `AudienceNext({ read, locked }: { read: AudienceNextRead; locked?: AudienceLock | null })`
  - `FunnelPlace` widened: `{ kind: "audience"; audienceId: string; render(lock: AudienceLock | null): ReactNode }`
  - `FunnelAudience({ facts, read }: { facts: ServerFacts; read: AudienceNextRead })`
  - `waitForPlan(wanted: () => boolean): Promise<boolean>` (open.ts; was the private `planLanded`)
  - `UnlockingCard({ onLanded }: { onLanded(): void })`

- [ ] **Step 1: Write the failing tests**

Add to `src/components/audience-next/__tests__/audience-screen.test.tsx` (it already has `OWN`, `showing`, `block`):
```tsx
describe("locked: the funnel's reveal (spec 2026-12-07 handle-first, §1 screen 5)", () => {
  const lock = (over: Partial<{ notice: string | null }> = {}) => ({ action: "Your latest post, played to them — $1", notice: null, onUnlock: vi.fn(), ...over });

  it("the ring and its caption stay sharp; the figures, groups, texts and videos are blurred inline and inert", () => {
    showing(OWN, { locked: lock() });
    expect(block("ring")!.style.filter).toBe("");
    for (const name of ["figures", "groups", "texts", "videos"]) {
      const el = block(name);
      if (!el) continue;
      expect(el.style.filter).toBe("blur(8px)");
      expect(el.hasAttribute("inert")).toBe(true);
    }
  });
  it("one locked card under the ring opens the checkout; no main buttons, no More, no group sheets", () => {
    const l = lock();
    showing(OWN, { locked: l, menu: <button type="button">More</button> });
    expect(block("actions")).toBeNull();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    fireEvent.click(within(block("ring")!).getByRole("button", { name: l.action }));
    expect(l.onUnlock).toHaveBeenCalled();
  });
  it("a payment that did not go through: one sentence on the card", () => {
    showing(OWN, { locked: lock({ notice: "The payment didn't go through. Nothing was charged." }) });
    expect(within(block("ring")!).getByText("The payment didn't go through. Nothing was charged.")).toBeTruthy();
  });
});
```

`src/components/funnel-next/__tests__/funnel-reveal.test.tsx` (the audience page is stood in for by the `render` prop: its own locked drawing is tested above; Whop's checkout, the router, the network and the plan poll are the faked edges):
```tsx
/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/app/checkout-modal", () => ({
  CheckoutModal: (p: { open: boolean; returnUrl?: string; funnelAudienceId?: string; onClose(): void; onComplete(): void }) =>
    p.open ? (
      <div role="dialog" aria-label="checkout" data-return={p.returnUrl} data-audience={p.funnelAudienceId}>
        <button onClick={p.onClose}>close checkout</button>
        <button onClick={p.onComplete}>pay inside</button>
      </div>
    ) : null,
}));
// The 25 s plan poll (GET /api/subscription, lib/paywall/open.ts): its answer is the test's.
const plan = vi.hoisted(() => ({ landed: false }));
vi.mock("@/lib/paywall/open", () => ({ waitForPlan: vi.fn(async () => plan.landed) }));

import type { AudienceLock } from "@/components/audience-next/locked-card";
import { lockedAction } from "@/lib/funnel-next/actions";
import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { FunnelFlow } from "../funnel-flow";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
const FACTS: ServerFacts = { userId: USER, anonymous: true, hasPlan: false, audience: { id: AUD, createdAt: Date.now() }, latestResult: null, freeBuild: "free" };
const page = (lock: AudienceLock | null) =>
  lock ? (
    <div>
      {lock.notice && <p>{lock.notice}</p>}
      <button onClick={lock.onUnlock}>{lock.action}</button>
    </div>
  ) : (
    <p>the audience, unlocked</p>
  );
const place = { kind: "audience" as const, audienceId: AUD, render: page };
const kept = () => JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!);

beforeEach(() => {
  plan.landed = false;
  localStorage.clear();
  localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow", audienceId: AUD, buildStartedAt: Date.now() - 90_000 }));
  window.history.replaceState(null, "", `/audience/${AUD}?funnel=1`);
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(FACTS)));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the reveal", () => {
  it("own path: the page locks with 'Your latest post, played to them — $1', which opens the white checkout back here", async () => {
    render(<FunnelFlow facts={FACTS} place={place} />);
    fireEvent.click(await screen.findByRole("button", { name: lockedAction(true) }));
    const checkout = await screen.findByRole("dialog", { name: "checkout" });
    expect(checkout.getAttribute("data-return")).toBe(`${window.location.origin}/audience/${AUD}?funnel=paid`);
    expect(checkout.getAttribute("data-audience")).toBe(AUD);
  });
  it("creator path: 'Test your first video on them — $1'", async () => {
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ ...kept(), isOwn: false }));
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByRole("button", { name: lockedAction(false) })).toBeTruthy();
  });
  it("closing the checkout is not a failed payment: no sentence", async () => {
    render(<FunnelFlow facts={FACTS} place={place} />);
    fireEvent.click(await screen.findByRole("button", { name: lockedAction(true) }));
    fireEvent.click(await screen.findByRole("button", { name: "close checkout" }));
    expect(await screen.findByRole("button", { name: lockedAction(true) })).toBeTruthy();
    expect(screen.queryByText(FUNNEL_WORDS.reveal.paymentFailed)).toBeNull();
  });
  it("Whop failed or canceled: the reveal with one sentence, and the marks leave the address", async () => {
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&payment=pay_1&status=failed`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(FUNNEL_WORDS.reveal.paymentFailed)).toBeTruthy();
    expect(window.location.search).toBe("?funnel=1");
  });
});

describe("after paying", () => {
  it("Whop succeeded before the webhook: 'Unlocking your trial…', paidAt kept, and a reload never shows the price", async () => {
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&payment=pay_1&status=succeeded`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(FUNNEL_WORDS.unlocking.title)).toBeTruthy();
    expect(kept().paidAt).toEqual(expect.any(Number));
    cleanup();
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=1`);
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText(FUNNEL_WORDS.unlocking.title)).toBeTruthy();
    expect(screen.queryByRole("button", { name: lockedAction(true) })).toBeNull();
  });
  it("paid inside the modal: the same", async () => {
    render(<FunnelFlow facts={FACTS} place={place} />);
    fireEvent.click(await screen.findByRole("button", { name: lockedAction(true) }));
    fireEvent.click(await screen.findByRole("button", { name: "pay inside" }));
    expect(await screen.findByText(FUNNEL_WORDS.unlocking.title)).toBeTruthy();
    expect(kept().paidAt).toEqual(expect.any(Number));
  });
  it("the plan lands: the facts are read again and the page unlocks", async () => {
    plan.landed = true;
    window.history.replaceState(null, "", `/audience/${AUD}?funnel=paid&status=succeeded`);
    const paid = { ...FACTS, hasPlan: true, anonymous: false };
    vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify(paid)));
    render(<FunnelFlow facts={FACTS} place={place} />);
    expect(await screen.findByText("the audience, unlocked")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(FUNNEL_WORDS.unlocking.title)).toBeNull());
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next/__tests__/audience-screen.test.tsx src/components/funnel-next`
Expected: FAIL.

- [ ] **Step 3: Implement the locked page**

`src/components/audience-next/locked-card.tsx`:
```tsx
import { Button } from "@/components/ui/button";

/** The funnel's reveal (spec 2026-12-07 handle-first, §1 screen 5): the one action, its price in its words. */
export interface AudienceLock {
  action: string;
  /** "The payment didn't go through. Nothing was charged." after a failed or canceled Whop return; else null. */
  notice: string | null;
  onUnlock(): void;
}

export function LockedCard({ lock }: { lock: AudienceLock }) {
  return (
    <div data-locked-card="" className="mx-auto mt-5 flex w-full max-w-[400px] flex-col gap-3 px-1">
      {lock.notice && (
        <p role="status" className="text-center text-ui text-foreground-secondary">
          {lock.notice}
        </p>
      )}
      <Button type="button" variant="primary" size="lg" className="w-full" onClick={lock.onUnlock}>
        {lock.action}
      </Button>
    </div>
  );
}
```

`src/components/audience-next/audience-screen.tsx`:
- Imports: `import type { CSSProperties } from "react";` (merge into the existing react import) and `import { LockedCard, type AudienceLock } from "./locked-card";`.
- `AudienceScreenProps` gains:
```ts
  /** The funnel's reveal: the ring and its caption sharp, the rest blurred and inert, one locked card under the
   *  ring in place of the main buttons. Null or absent: the page exactly as before. */
  locked?: AudienceLock | null;
```
- Above `Block`:
```ts
/** Inline, never a class: the build's CSS pipeline strips filter effects it does not know from classes. */
const LOCK_BLUR: CSSProperties = { filter: "blur(8px)" };
```
- `Block` takes `locked?: boolean` and renders `<div data-block={name} className={cn(COLUMN[name], className)} style={locked ? LOCK_BLUR : undefined} inert={locked || undefined} aria-hidden={locked || undefined}>`.
- `RingHero` takes `lock: AudienceLock | null` and renders `{lock && <LockedCard lock={lock} />}` after the caption.
- `AudienceBody`:
```tsx
function AudienceBody({ page, props }: { page: AudiencePage; props: AudienceScreenProps }) {
  const { focus, onPickGroup } = props;
  const lock = props.locked ?? null;
  // Locked: a wedge opens no sheet (the groups are part of what the dollar unlocks).
  const pickFromRing = useCallback((group: Archetype) => { if (!lock) onPickGroup(group, null); }, [onPickGroup, lock]);
  const { works, flat } = page.texts;
  return (
    <>
      <Block name="ring" className={RING_STAGE}>
        <RingHero page={page} focus={focus} onPick={pickFromRing} lock={lock} />
      </Block>
      <Block name="identity">
        <IdentityCard page={page} menu={lock ? undefined : props.menu} onReadAgain={lock ? undefined : props.onReadAgain} />
      </Block>
      {page.figures.length > 0 && (
        <Block name="figures" locked={!!lock}>
          <Figures figures={page.figures} />
        </Block>
      )}
      {!lock && (
        <Block name="actions">
          <Actions ideas={page.ideasPrompt !== null} busy={props.busy} onTry={props.onTry} onIdeas={props.onIdeas} />
        </Block>
      )}
      {page.groups.length > 0 && (
        <Block name="groups" locked={!!lock}>
          <GroupsCard groups={page.groups} whose={page.whose} focus={focus} onPick={onPickGroup} />
        </Block>
      )}
      {(works || flat || page.interests.length > 0) && (
        <Block name="texts" locked={!!lock}>
          <TextsCard texts={page.texts} interests={page.interests} />
        </Block>
      )}
      {page.videos && (
        <Block name="videos" locked={!!lock}>
          <VideosCard videos={page.videos} whose={page.whose} />
        </Block>
      )}
    </>
  );
}
```
(Only the `lock` lines are new; keep any prop the current `AudienceBody` passes that this listing omits.)

`src/components/audience-next/audience-next.tsx`:
- Signature: `export function AudienceNext({ read, locked = null }: { read: AudienceNextRead; locked?: AudienceLock | null })`, with `import type { AudienceLock } from "./locked-card";`.
- On `<AudienceScreen …>`: add `locked={locked}`, and make the existing `menu={…}` and `onReadAgain={…}` props `undefined` while `locked` (`menu={locked ? undefined : …}`, `onReadAgain={locked ? undefined : …}`).

- [ ] **Step 4: `waitForPlan` and the unlocking card**

`src/lib/paywall/open.ts` — rename `planLanded` to `waitForPlan`, export it, update its one caller (`paywallPaid`):
```ts
/** True once the plan or the trial shows; false when the time is up, or when `wanted` says nobody waits. */
export async function waitForPlan(wanted: () => boolean): Promise<boolean> {
```

`src/components/funnel-next/cards/unlocking-card.tsx`:
```tsx
"use client";

import { useEffect, useState } from "react";

import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { waitForPlan } from "@/lib/paywall/open";

const w = FUNNEL_WORDS.unlocking;
/** After the 25 s check, quiet re-checks this far apart until the webhook's plan lands (spec §3 "Slow webhook"). */
const QUIET_MS = 10_000;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function UnlockingCard({ onLanded }: { onLanded(): void }) {
  const [still, setStill] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      let landed = await waitForPlan(() => alive);
      while (!landed && alive) {
        setStill(true);
        await sleep(QUIET_MS);
        landed = alive && (await waitForPlan(() => alive));
      }
      if (alive && landed) onLanded();
    })();
    return () => {
      alive = false;
    };
  }, [onLanded]);
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title}</h2>
      {still && <p role="status" className="text-ui text-foreground-secondary">{w.still}</p>}
    </div>
  );
}
```

- [ ] **Step 5: The flow's reveal and unlocking, and the page mount**

`src/components/funnel-next/funnel-flow.tsx`:
- `FunnelPlace`'s audience member becomes `{ kind: "audience"; audienceId: string; render(lock: AudienceLock | null): ReactNode }` (`import type { AudienceLock } from "@/components/audience-next/locked-card";`, `import { lockedAction } from "@/lib/funnel-next/actions";`, `import { UnlockingCard } from "./cards/unlocking-card";`).
- Before `const background = …`, add:
```tsx
  const notice = view.notice === "payment-failed" ? FUNNEL_WORDS.reveal.paymentFailed : null;
  // The reveal: no card; the audience page locks itself (spec §1 screen 5).
  const lock: AudienceLock | null =
    stage === "reveal" ? { action: lockedAction(isOwn), notice, onUnlock: () => setCheckout(true) } : null;
```
  and the audience branch of `background` becomes `place.render(lock)`. Remove the later `const notice = …` line (the overlay keeps using `notice`).
- In the card chain, after `pay-first`:
```tsx
  else if (stage === "unlocking") card = <UnlockingCard onLanded={() => void refresh()} />;
```
  (`refresh` is stable, so `UnlockingCard`'s effect runs once.)
- The pay-first card shows the same `notice` (the overlay already passes it); the reveal's notice rides on the lock.

`src/components/funnel-next/funnel-audience.tsx`:
```tsx
"use client";

import { AudienceNext, type AudienceNextRead } from "@/components/audience-next/audience-next";
import type { ServerFacts } from "@/lib/funnel-next/facts";

import { FunnelFlow } from "./funnel-flow";

/** The audience page inside the funnel: the flow decides the lock; the page draws itself with it. */
export function FunnelAudience({ facts, read }: { facts: ServerFacts; read: AudienceNextRead }) {
  const audienceId = read.kind === "audience" ? read.page.id : "";
  return <FunnelFlow facts={facts} place={{ kind: "audience", audienceId, render: (lock) => <AudienceNext read={read} locked={lock} /> }} />;
}
```

`src/app/(app)/audience/[id]/page.tsx`:
- Imports:
```ts
import { headers } from "next/headers";
import { FunnelAudience } from "@/components/funnel-next/funnel-audience";
import { clientIpOf } from "@/lib/funnel-next/client-ip";
import { loadServerFacts } from "@/lib/funnel-next/facts";
import { isFunnelOn } from "@/lib/funnel-next/server-switch";
```
- `searchParams` type gains `funnel?: string`; the default export reads it: `const { edit, funnel } = await searchParams;` before the `NEW_LOOK_ENABLED` line, and calls `newLook(id, funnel)`.
- `newLook(id: string, funnel: string | undefined)` ends with:
```tsx
  const key = read.kind === "audience" ? read.page.id : read.kind;
  // The funnel's reveal and its after-payment cards (spec 2026-12-07 handle-first): an anonymous visitor, or an
  // address with ?funnel, while the funnel is on for this browser. Otherwise the page exactly as before.
  if (read.kind === "audience" && (funnel !== undefined || user.is_anonymous) && (await isFunnelOn())) {
    const facts = await loadServerFacts(supabase, user, clientIpOf(await headers()));
    return <FunnelAudience key={key} facts={facts} read={read} />;
  }
  return <AudienceNext key={key} read={read} />;
```
(`isFunnelOn()` is checked last, so the page reads no cookie on the default path.)

- [ ] **Step 6: Run the tests, the audience suites and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/audience-next src/components/funnel-next src/lib/paywall "src/app/(app)/audience" src/lib/funnel-next`
Expected: PASS (every existing audience test unchanged: `locked` absent draws the page as before). tsc: exit 0.

- [ ] **Step 7: Commit, then tell the audience session**

```bash
git fetch -q origin
git add src/components/audience-next src/components/funnel-next "src/app/(app)/audience/[id]/page.tsx" src/lib/paywall/open.ts
git commit -m "feat(funnel): the locked reveal on the ring-first audience page; Whop's return and Unlocking your trial"
```
Tell the audience session: `AudienceScreen` / `AudienceNext` take `locked?: AudienceLock | null` (`locked-card.tsx`); absent, nothing changes.

---

### Task 16: Card 7: save the account with an email code; the plan-move path (off until the buyer email lands)

> **Errata (controller, after Task 10 was built and reviewed; these override the text below):**
> - There is ONE in-app detector: `src/lib/auth/in-app-browser.ts` (the login forms use it; Threads added in `e5895830b`). `src/lib/funnel-next/in-app.ts` no longer exists. Card 7 imports `isGoogleOAuthAvailable(userAgent: string | null | undefined): boolean` from `@/lib/auth/in-app-browser` and reads it in a `useEffect` into a `boolean | null` state, as `src/components/…/login-next.tsx:58-69` does (find it with `git grep -n isGoogleOAuthAvailable src`), never during render (a server/browser mismatch, and a flash of the Google button). While the state is `null`, Google is not shown. Every `isInAppBrowser` / `navigator.userAgent` line below is replaced by this.
> - Since Task 11's fix round (`be3e3bc8d`), `loadServerFacts` THROWS `FactsUnavailableError` on a failed read. Every server component in this task (and Task 15's `audience/[id]` page, if it calls it) catches exactly that class and renders the page without the funnel — an anonymous visitor's audience page must never fall to the error boundary over the funnel's facts; any other error propagates. Test it.
> - After Tasks 14–15 (`d6ffb6c74`, `d4d4e6357`), the account stage must also: (1) poll while a paid anonymous buyer's build runs under it (a lost stream or a reload mid-build; the build page's poll keys on `building` today), and refresh when the save is done; (2) show the build-failed state when that post-payment build fails or gets a 401 (the buyer's session is never replaced, `renewSession` refuses); (3) appear for a paid anonymous visitor even with NO kept answers (decide from the facts: `anonymous && hasPlan`), so the save always comes before the result. Reuse Task 14–15's pieces (`useFunnel`, `CardTitle` + `focusOnMount`, always-mounted live regions, `dismissNotice`); the `/audience/[id]` and `/audience/new` pages already catch `FactsUnavailableError`.
> - From Task 9's reviews: write `paidAt` (with `userId`) BEFORE `history.replaceState` strips Whop's `status`, and BEFORE the account save (both the `funnel=paid` + `succeeded` return and the checkout modal's `onComplete`). The save keeps the user id (`updateUser` + `verifyOtp({ type: "email_change" })`, or `linkIdentity`). The own-path Test effect checks `view.resultId` as well as `testStartedAt`, so an `account` stage carrying a `resultId` never starts a second Test.

Owner ruling (2026-12-07): a plan moves only to a session signed in by a method that proves the inbox. The restore route is final at `e9d281b08` (Task 7's fix round; `git show e9d281b08 -- src/app/api/funnel/restore/route.ts`): 200 `{ outcome: "moved" | "none" | "target-has-plan" }`; 401 (signed out, anonymous, no email, or claims whose `sub` is not the caller); **403 `{ error: "verify_email" }` unless the verified access token's `amr` holds `otp` or `magiclink`, or `oauth` with a Google identity whose email is the account's**; 500 (claims unverifiable, or the move failed). `restorePlan` consumes exactly that: 403 `verify_email` → the card says "Sign in with an email code to restore"; any other non-200 → an error, never a silent "none". The card's own sign-in for a taken email is an email code (`sendOtp` / `verifyOtp`, `amr` `otp`), so it passes.

Card 7's code path assumes Supabase "Confirm email" is ON (Task 19 prerequisite 0): then an anonymous user's `updateUser({ email })` keeps the address as `new_email`, sets `email_change_sent_at` and sends the 6-digit code. If it comes back with the email already applied (no pending `new_email`, no `email_change_sent_at`), the setting is off: the card does not claim the email is proven, logs `confirm_email_off` and shows "Saving is unavailable right now."

The plan-move path ships off (`PLAN_MOVE_READY = false`): until the webhook writes `whop_email` (owner's delivery JSON, not in this plan), `move_paid_anonymous_plan` finds nothing, and signing a buyer into their existing account would leave their paid anonymous session behind with no plan moved. While off, an email that already has an account gets "This email already has an account. Use a different email." and "Already paid? Sign in" opens the plain sign-in page.

**Files:**
- Create: `src/lib/funnel-next/claim-code.ts`, `src/lib/funnel-next/restore.ts`, `src/components/funnel-next/cards/account-card.tsx`, `src/components/funnel-next/funnel-restore.tsx`
- Modify: `src/lib/onboarding/claim-account.ts` (export `stampOnboardingComplete`; `googleLinkRedirectUrl(origin, next = "/home?claimed=1")`; `beginGoogleLink(origin, next?)`), `src/components/funnel-next/funnel-flow.tsx` (the account stage), `src/app/(app)/audience/new/page.tsx` (`?funnel=restore`), `src/components/marketing/attila/handle-field.tsx` (the sign-in link)
- Test: `src/lib/funnel-next/__tests__/claim-code.test.ts`, `__tests__/restore.test.ts`, `src/components/funnel-next/__tests__/account-card.test.tsx`

**Interfaces:**
- Consumes: `sendOtp`, `verifyOtp` (`src/lib/auth/otp.ts`, `OtpResult { ok; error? }`); `createClient` (`@/lib/supabase/client`); `POST /api/funnel/restore` (Task 7 + its fix round); `isInAppBrowser` (Task 10); `FUNNEL_WORDS.account` (Task 10).
- Produces: `type ClaimStep = { ok: true } | { ok: false; taken: boolean; error: string }`; `sendClaimCode(email: string): Promise<ClaimStep>`; `verifyClaimCode(email: string, token: string): Promise<ClaimStep>`; `PLAN_MOVE_READY = false`; `type RestoreOutcome = "moved" | "none" | "target-has-plan" | "verify-email" | "error"`; `RESTORE_RETRY = { tries: 10, gapMs: 3_000 }`; `restorePlan(fetcher?: typeof fetch, retry?: { tries: number; gapMs: number }): Promise<RestoreOutcome>`; `AccountCard({ next, onDone }: { next: string; onDone(notice?: string): void })`; `FunnelRestore()`.

- [ ] **Step 1: Write the failing tests**

`src/lib/funnel-next/__tests__/claim-code.test.ts` — the old plan's Task 9 test, with the email-change answer Supabase gives while "Confirm email" is ON, plus the case for OFF (Supabase's browser client is the faked edge):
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
  it("stamps onboarding, then asks Supabase to send the email-change code ('Confirm email' on: the address waits)", async () => {
    updateUser.mockResolvedValue({ data: { user: { id: "anon-1", email: null, new_email: "buyer@example.com", email_change_sent_at: "2026-12-08T10:00:00Z" } }, error: null });
    expect(await sendClaimCode(" Buyer@Example.com ")).toEqual({ ok: true });
    expect(upsert).toHaveBeenCalled();
    expect(updateUser).toHaveBeenCalledWith({ email: "buyer@example.com" });
  });
  it("an email that already has an account is 'taken', not a dead end", async () => {
    updateUser.mockResolvedValue({ data: { user: null }, error: { code: "email_exists", message: "A user with this email address has already been registered" } });
    expect(await sendClaimCode("buyer@example.com")).toMatchObject({ ok: false, taken: true });
  });
  it("'Confirm email' off: Supabase applied the email with no code, so nothing is proven and the card says so", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    updateUser.mockResolvedValue({ data: { user: { id: "anon-1", email: "buyer@example.com" } }, error: null });
    expect(await sendClaimCode("buyer@example.com")).toEqual({ ok: false, taken: false, unavailable: true, error: "confirm_email_off" });
    expect(log).toHaveBeenCalledWith("[funnel] confirm_email_off", { userId: "anon-1" });
    log.mockRestore();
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

`src/lib/funnel-next/__tests__/restore.test.ts`:
```ts
import { describe, expect, it, vi } from "vitest";
import { PLAN_MOVE_READY, restorePlan } from "../restore";

const answers = (...bodies: [number, unknown][]) => {
  const fetcher = vi.fn(async () => {
    const [status, body] = bodies.length > 1 ? bodies.shift()! : bodies[0]!;
    return new Response(JSON.stringify(body), { status });
  });
  return fetcher as unknown as typeof fetch & { mock: { calls: unknown[] } };
};
const quick = { tries: 3, gapMs: 0 };

describe("restorePlan", () => {
  it("moved, or the account already has a plan", async () => {
    expect(await restorePlan(answers([200, { outcome: "moved" }]), quick)).toBe("moved");
    expect(await restorePlan(answers([200, { outcome: "target-has-plan" }]), quick)).toBe("target-has-plan");
  });
  it("'none' is asked again while the grant may still be landing, then answered", async () => {
    const f = answers([200, { outcome: "none" }], [200, { outcome: "none" }], [200, { outcome: "moved" }]);
    expect(await restorePlan(f, quick)).toBe("moved");
    const never = answers([200, { outcome: "none" }]);
    expect(await restorePlan(never, quick)).toBe("none");
    expect(never.mock.calls).toHaveLength(3);
  });
  it("a password session is refused: the card asks for an email code (owner ruling 2026-12-07)", async () => {
    expect(await restorePlan(answers([403, { error: "verify_email" }]), quick)).toBe("verify-email");
  });
  it("anything else is an error, never a silent 'none'", async () => {
    expect(await restorePlan(answers([500, { error: "x" }]), quick)).toBe("error");
    expect(await restorePlan(answers([200, { outcome: "surprise" }]), quick)).toBe("error");
    expect(await restorePlan((async () => { throw new TypeError("network"); }) as unknown as typeof fetch, quick)).toBe("error");
  });
  it("ships off until the webhook writes the buyer email", () => {
    expect(PLAN_MOVE_READY).toBe(false);
  });
});
```

`src/components/funnel-next/__tests__/account-card.test.tsx` (Supabase's browser client is the faked edge; the real `claim-code.ts` runs):
```tsx
/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const supa = vi.hoisted(() => ({ updateUser: vi.fn(), verifyOtp: vi.fn(), upsert: vi.fn(async () => ({ error: null })) }));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { updateUser: supa.updateUser, verifyOtp: supa.verifyOtp, getUser: async () => ({ data: { user: { id: "anon-1" } } }) },
    from: () => ({ upsert: supa.upsert }),
  }),
}));
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { AccountCard } from "../cards/account-card";

const w = FUNNEL_WORDS.account;
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const TIKTOK = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_35.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/GB isDarkMode/1 WKWebView/1 RevealType/Dialog BytedanceWebview/d8a21c6";
const as = (ua: string) => Object.defineProperty(window.navigator, "userAgent", { value: ua, configurable: true });
/** Supabase's answer while "Confirm email" is ON: the address waits and the code went out. */
const PENDING = { data: { user: { id: "anon-1", email: null, new_email: "buyer@example.com", email_change_sent_at: "2026-12-08T10:00:00Z" } }, error: null };

afterEach(() => {
  cleanup();
  supa.updateUser.mockReset();
  supa.verifyOtp.mockReset();
});

describe("AccountCard (card 7)", () => {
  it("email, then the six-digit code; saved", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue(PENDING);
    supa.verifyOtp.mockResolvedValue({ error: null });
    const onDone = vi.fn();
    render(<AccountCard next="/audience/a?funnel=1" onDone={onDone} />);
    fireEvent.change(screen.getByLabelText(w.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: w.send }));
    fireEvent.change(await screen.findByLabelText(w.code), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: w.save }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith(undefined));
    expect(supa.updateUser).toHaveBeenCalledWith({ email: "buyer@example.com" });
    expect(supa.verifyOtp).toHaveBeenCalledWith({ email: "buyer@example.com", token: "123456", type: "email_change" });
  });
  it("Google outside the in-app browsers, never inside TikTok's", () => {
    as(SAFARI);
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    expect(screen.getByRole("button", { name: w.google })).toBeTruthy();
    cleanup();
    as(TIKTOK);
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    expect(screen.queryByRole("button", { name: w.google })).toBeNull();
  });
  it("an email that already has an account: one sentence, back to the email (the plan move is off)", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue({ error: { code: "email_exists", message: "A user with this email address has already been registered" } });
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(w.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: w.send }));
    expect(await screen.findByText(w.taken)).toBeTruthy();
    expect(screen.getByLabelText(w.email)).toBeTruthy();
  });
  it("'Confirm email' off: no code field, and the card says saving is unavailable", async () => {
    as(SAFARI);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    supa.updateUser.mockResolvedValue({ data: { user: { id: "anon-1", email: "buyer@example.com" } }, error: null });
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(w.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: w.send }));
    expect(await screen.findByText(w.unavailable)).toBeTruthy();
    expect(screen.queryByLabelText(w.code)).toBeNull();
    log.mockRestore();
  });
  it("a wrong code: one sentence; 'Send again' and 'Use a different email' are there", async () => {
    as(SAFARI);
    supa.updateUser.mockResolvedValue(PENDING);
    supa.verifyOtp.mockResolvedValue({ error: { message: "Token has expired or is invalid" } });
    render(<AccountCard next="/x" onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(w.email), { target: { value: "buyer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: w.send }));
    fireEvent.change(await screen.findByLabelText(w.code), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: w.save }));
    expect(await screen.findByText(w.failed)).toBeTruthy();
    expect(screen.getByRole("button", { name: w.resend })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: w.otherEmail }));
    expect(screen.getByLabelText(w.email)).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next/__tests__/claim-code.test.ts src/lib/funnel-next/__tests__/restore.test.ts src/components/funnel-next/__tests__/account-card.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/lib/onboarding/claim-account.ts`:
- `async function stampOnboardingComplete(` → `export async function stampOnboardingComplete(`.
- `export function googleLinkRedirectUrl(origin: string, next = "/home?claimed=1"): string { return \`${origin}/auth/callback?next=${encodeURIComponent(next)}\`; }`
- `export async function beginGoogleLink(origin: string, next?: string): Promise<ClaimLinkResult>` passing `googleLinkRedirectUrl(origin, next)`.

`src/lib/funnel-next/claim-code.ts` — the old plan's Task 9 code, verbatim:
```ts
import { stampOnboardingComplete } from "@/lib/onboarding/claim-account";
import { createClient } from "@/lib/supabase/client";

/**
 * Card 7 (spec §3): the anonymous buyer keeps their user id and gains an email, with a 6-digit code typed into
 * the card. A confirmation LINK would open Safari, a different cookie jar from TikTok's in-app browser, and lose
 * the paid anonymous session. Needs the Supabase "Change email address" template to carry {{ .Token }}.
 */
export type ClaimStep = { ok: true } | { ok: false; taken: boolean; unavailable?: true; error: string };

const TAKEN = /already (been )?registered|already exists/i;

export async function sendClaimCode(rawEmail: string): Promise<ClaimStep> {
  const email = rawEmail.trim().toLowerCase();
  const supabase = createClient();
  await stampOnboardingComplete(supabase);
  const { data, error } = await supabase.auth.updateUser({ email });
  if (!error) {
    // "Confirm email" ON: the address waits as `new_email` and the code went out (`email_change_sent_at`). OFF:
    // Supabase applied it at once and sent nothing (supabase/auth user.go UserUpdate, Mailer.Autoconfirm), so the
    // address is unproven: never say it is saved.
    const user = data?.user ?? null;
    if (user?.new_email?.toLowerCase() === email || Boolean(user?.email_change_sent_at)) return { ok: true };
    console.error("[funnel] confirm_email_off", { userId: user?.id ?? null });
    return { ok: false, taken: false, unavailable: true, error: "confirm_email_off" };
  }
  const taken = (error as { code?: string }).code === "email_exists" || TAKEN.test(error.message);
  return { ok: false, taken, error: error.message };
}

export async function verifyClaimCode(rawEmail: string, token: string): Promise<ClaimStep> {
  const email = rawEmail.trim().toLowerCase();
  const { error } = await createClient().auth.verifyOtp({ email, token: token.trim(), type: "email_change" });
  return error ? { ok: false, taken: false, error: error.message } : { ok: true };
}
```

`src/lib/funnel-next/restore.ts`:
```ts
/**
 * Moving a paid anonymous plan to the account whose email paid (spec §3, "Email already has an account" and
 * "the paid anonymous session is lost"), through POST /api/funnel/restore (final at e9d281b08): 403 `verify_email`
 * unless the session's `amr` holds `otp` / `magiclink`, or `oauth` with a Google identity holding the account's email.
 *
 * Off until the webhook writes Whop's buyer email (owner's delivery JSON): before that the move finds nothing.
 */
export const PLAN_MOVE_READY = false;

export type RestoreOutcome = "moved" | "none" | "target-has-plan" | "verify-email" | "error";

/** Paid in this browser a moment ago: the grant may still be on its way, so "none" is asked again ~30 s. */
export const RESTORE_RETRY = { tries: 10, gapMs: 3_000 } as const;
const ONCE = { tries: 1, gapMs: 0 } as const;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function restorePlan(fetcher: typeof fetch = fetch, retry: { tries: number; gapMs: number } = ONCE): Promise<RestoreOutcome> {
  for (let attempt = 0; attempt < retry.tries; attempt++) {
    const res = await fetcher("/api/funnel/restore", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    if (!res) return "error";
    if (res.status === 403) {
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      return body?.error === "verify_email" ? "verify-email" : "error";
    }
    if (!res.ok) return "error";
    const { outcome } = ((await res.json().catch(() => ({}))) as { outcome?: unknown });
    if (outcome === "moved" || outcome === "target-has-plan") return outcome;
    if (outcome !== "none") return "error";
    if (attempt < retry.tries - 1) await sleep(retry.gapMs);
  }
  return "none";
}
```

`src/components/funnel-next/cards/account-card.tsx`:
```tsx
"use client";

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { sendOtp, verifyOtp } from "@/lib/auth/otp";
import { readAnswers } from "@/lib/funnel-next/answers";
import { sendClaimCode, verifyClaimCode } from "@/lib/funnel-next/claim-code";
import { isInAppBrowser } from "@/lib/funnel-next/in-app";
import { PLAN_MOVE_READY, RESTORE_RETRY, restorePlan } from "@/lib/funnel-next/restore";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { beginGoogleLink } from "@/lib/onboarding/claim-account";

const w = FUNNEL_WORDS.account;
const INPUT = "h-12 w-full rounded-lg border border-[var(--color-border)] bg-transparent px-3 text-[16px] outline-none focus-visible:ring-2";
type Phase = "email" | "code" | "taken-code";

/**
 * Card 7 (spec §1 screen 7, §3): "Save your account" over the running Test (or the pay-first build). An email
 * code keeps the anonymous user id (claim-code.ts). Google only outside TikTok's and Instagram's in-app browsers
 * (Google refuses web views). An email that already has an account: with the plan move on, a sign-in code and the
 * move (asked again ~30 s while a fresh grant lands); off, one sentence and back to the email.
 */
export function AccountCard({ next, onDone }: { next: string; onDone(notice?: string): void }) {
  const emailId = useId();
  const codeId = useId();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<Phase>("email");
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const google = typeof navigator !== "undefined" && !isInAppBrowser(navigator.userAgent);
  const clean = () => email.trim().toLowerCase();

  const send = async () => {
    setBusy(true);
    setLine(null);
    const r = await sendClaimCode(email);
    if (r.ok) setPhase("code");
    else if (r.unavailable) setLine(w.unavailable);
    else if (r.taken && PLAN_MOVE_READY) {
      const s = await sendOtp(clean());
      if (s.ok) {
        setPhase("taken-code");
        setLine(w.restoreTaken);
      } else setLine(s.error ?? w.failed);
    } else if (r.taken) {
      setPhase("email");
      setLine(w.taken);
    } else setLine(r.error);
    setBusy(false);
  };

  const save = async () => {
    setBusy(true);
    setLine(null);
    if (phase === "code") {
      const r = await verifyClaimCode(email, code);
      setBusy(false);
      if (r.ok) onDone(undefined);
      else setLine(w.failed);
      return;
    }
    const r = await verifyOtp(clean(), code.trim());
    if (!r.ok) {
      setBusy(false);
      setLine(w.failed);
      return;
    }
    const store = browserStorage("local");
    const paidHere = store ? readAnswers(store).paidAt !== undefined : false;
    const outcome = await restorePlan(fetch, paidHere ? RESTORE_RETRY : undefined);
    setBusy(false);
    if (outcome === "verify-email") setLine(w.verifyEmail);
    else onDone(outcome === "target-has-plan" ? w.targetHasPlan : undefined);
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title}</h2>
        <p className="mt-1 text-ui text-foreground-secondary">{w.lead}</p>
      </div>
      {phase === "email" ? (
        <>
          <label htmlFor={emailId} className="flex flex-col gap-1.5 text-ui">
            {w.email}
          </label>
          <input id={emailId} className={INPUT} type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button variant="primary" size="lg" disabled={busy || !email.includes("@")} onClick={() => void send()}>{w.send}</Button>
          {google && (
            <Button variant="secondary" size="lg" disabled={busy} onClick={() => void beginGoogleLink(window.location.origin, next)}>
              {w.google}
            </Button>
          )}
        </>
      ) : (
        <>
          <label htmlFor={codeId} className="text-ui">
            {w.code}
          </label>
          <input id={codeId} className={INPUT} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          <Button variant="primary" size="lg" disabled={busy || code.length !== 6} onClick={() => void save()}>{w.save}</Button>
          <div className="flex justify-between text-ui">
            <button type="button" className="text-foreground-secondary underline" disabled={busy} onClick={() => void send()}>{w.resend}</button>
            <button type="button" className="text-foreground-secondary underline" disabled={busy} onClick={() => { setPhase("email"); setCode(""); setLine(null); }}>{w.otherEmail}</button>
          </div>
        </>
      )}
      {line && <p role="status" className="text-ui text-foreground-secondary">{line}</p>}
    </div>
  );
}
```
Before writing `INPUT`, use the input class string of `src/components/start/`'s email step, as in Task 14.

`src/components/funnel-next/funnel-restore.tsx` (reached only while `PLAN_MOVE_READY`; the visitor signs in on the app's own sign-in page first, and the route refuses a password session):
```tsx
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { restorePlan, type RestoreOutcome } from "@/lib/funnel-next/restore";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { FunnelOverlay } from "./funnel-overlay";

const w = FUNNEL_WORDS.account;
const SAID: Record<Exclude<RestoreOutcome, "moved">, string> = {
  none: w.restoreNone,
  "target-has-plan": w.targetHasPlan,
  "verify-email": w.verifyEmail,
  error: w.failed,
};

/** "Already paid? Sign in" (spec §3): signed in on /login, the paid anonymous plan moves to this account. */
export function FunnelRestore() {
  const [outcome, setOutcome] = useState<RestoreOutcome | null>(null);
  useEffect(() => {
    void restorePlan().then((o) => {
      if (o === "moved") window.location.assign("/home");
      else setOutcome(o);
    });
  }, []);
  return (
    <FunnelOverlay card="restore">
      <div className="flex flex-col gap-4">
        <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.restoreTitle}</h2>
        {outcome === null ? (
          <p className="text-ui text-foreground-secondary">{w.restoreLead}</p>
        ) : (
          <p role="status" className="text-ui text-foreground">{SAID[outcome]}</p>
        )}
        {outcome === "verify-email" && (
          <Link href={`/login?next=${encodeURIComponent("/audience/new?funnel=restore")}`} className="text-ui underline">
            {w.restoreTitle}
          </Link>
        )}
      </div>
    </FunnelOverlay>
  );
}
```
Add to `FUNNEL_WORDS.account` (Task 10's file): `restoreNone: "We found no trial paid with this account's email.",` (no digit; re-run `words.test.ts`).

`src/components/funnel-next/funnel-flow.tsx` — import `AccountCard`, and in the card chain:
```tsx
  else if (stage === "account")
    card = (
      <AccountCard
        next={place.kind === "audience" ? `/audience/${place.audienceId}?funnel=1` : FUNNEL_ENTRY}
        onDone={(said) => {
          if (said) setSaid(said);
          void refresh();
        }}
      />
    );
```
with `const [said, setSaid] = useState<string | null>(null);` next to the other state, and the overlay's notice becomes `notice ?? said`.

`src/app/(app)/audience/new/page.tsx` — inside the funnel block from Task 14, before the `FunnelFlow` return:
```tsx
      if (user && sp.funnel === "restore" && PLAN_MOVE_READY) return <FunnelRestore />;
```
with `import { FunnelRestore } from "@/components/funnel-next/funnel-restore";` and `import { PLAN_MOVE_READY } from "@/lib/funnel-next/restore";`.

`src/components/marketing/attila/handle-field.tsx` — the sign-in link's `href`:
```tsx
      <a href={PLAN_MOVE_READY ? `/login?next=${encodeURIComponent("/audience/new?funnel=restore")}` : "/login"} className={f.under}>
```
with `import { PLAN_MOVE_READY } from "@/lib/funnel-next/restore";` (its test's `/login` expectation holds while the constant is false).

- [ ] **Step 4: Run the tests (claim-account's own suite must stay green) and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next src/components/funnel-next src/lib/onboarding src/components/onboarding src/components/marketing/attila "src/app/(app)/audience"`
Expected: PASS. tsc: exit 0.

- [ ] **Step 5: Commit**

```bash
git fetch -q origin
git add src/lib/funnel-next src/lib/onboarding/claim-account.ts src/components/funnel-next src/components/marketing/attila/handle-field.tsx "src/app/(app)/audience/new/page.tsx"
git commit -m "feat(funnel): card 7 saves the account with an email code (Google outside in-app browsers); plan-move path off until the buyer email"
```

**Turning the plan move on (not in this plan's tasks):** once the buyer-email write lands (its own task from the owner's delivery JSON) and one live restore works, set `PLAN_MOVE_READY = true`, update `restore.test.ts`'s last case and `handle-field.test.tsx`'s sign-in link case, on the owner's word.

**Accepted (owner 2026-12-07):** the move carries the plan only (`move_paid_anonymous_plan` re-keys the `user_subscriptions` row); an audience built in the other browser stays with that anonymous user, and the buyer builds again, free under the trial.

---

### Task 17: The first Test and the result (starts after Instagram parity PR1 is on `main`)

> **Errata (controller; these override the text below):**
> - Instagram parity PR1 (`1f6e9fc54` on `feat/instagram-parity-pr1`) makes the calibrate route write `account_posts` BEFORE it sends `done` (a route test locks the order). So the first Test fetches `GET /api/account-posts/latest?platform=…` as soon as the build's `done` arrives — no wait for the stream to close, no retry loop for "posts not written yet". A personal build's `done` comes a few seconds later than today (re-hosting up to 12 covers).
> - From Tasks 14–16: the own-path Test effect checks `view.resultId` as well as `testStartedAt`, so an `account` stage carrying a `resultId` never starts a second Test; the result opens only after the account save (owner ruling); reuse `useFunnel`, `CardTitle` + `focusOnMount`, always-mounted live regions; every `writeAnswers` patch carries `userId`; `INSTAGRAM_IN_FUNNEL` flips to true here (and Task 13's switch gets its `radiogroup` + cursor polish).

**Starts only after Instagram parity PR1 is on `main`.** This task consumes that session's files and writes none of them (two sessions would collide): `parseHandle` (`src/lib/platform/video-link.ts`), `getLatestPost` / `GET /api/account-posts/latest?platform=` → 200 `{ url, coverUrl, postedAt }` / 404 `{ error: "no_posts" }`, `POST /api/analyze` `{ input_mode: "video_url", video_url }` and `{ input_mode: "video_upload", video_storage_path, platform }`, the build's `platform: "instagram"` (own and `target`, confirmed by that session 2026-12-07), `BuildRequest` widened to `"tiktok" | "instagram"`.

**Files:**
- Create: `src/lib/funnel-next/first-test.ts`, `src/components/funnel-next/cards/upload-card.tsx`, `src/components/funnel-next/cards/testing-card.tsx`
- Modify: `src/components/funnel-next/funnel-flow.tsx` (the Test under the account card; upload, testing, test-failed, done), `src/lib/funnel-next/platforms.ts` (`INSTAGRAM_IN_FUNNEL = true`), `src/lib/funnel-next/handle.ts` (on `parseHandle`), `src/lib/funnel-next/build.ts` (the platform passes through)
- Create (check): `supabase/checks/20261209_funnel_anon_reads_check.sql` (spec §4: the free-build gate and the latest-post read against an anonymous user's rows, rolled back)
- Test: `src/lib/funnel-next/__tests__/first-test.test.ts`, `src/components/funnel-next/__tests__/funnel-test.test.tsx`, `src/lib/funnel-next/__tests__/handle.test.ts` (Instagram on), `src/components/marketing/attila/__tests__/handle-field.test.tsx` (the switch shows)

**Interfaces:**
- Consumes: the PR1 interfaces above; `useVideoUpload` (`src/hooks/use-video-upload.ts`: `upload(file, userId) → storagePath`); `resultHref` (`src/lib/result/href.ts:9`); `clearAnswers` (Task 9); `POST /api/threads/new` → `{ threadId }`; `PATCH /api/threads/[id]` `{ active_audience_id }` (exist).
- Produces: `type FirstTestInput = { kind: "link"; url: string } | { kind: "upload"; storagePath: string; platform: FunnelPlatform }`; `latestPostUrl(platform: FunnelPlatform, fetcher?: typeof fetch): Promise<string | null>`; `runFirstTest(audienceId: string, input: FirstTestInput, fetcher?: typeof fetch): Promise<void>`; `UploadCard({ lead, userId, onUploaded })`; `TestingCard({ isOwn, failed, onRetry })`.

- [ ] **Step 1: Check PR1 is on `main`, then bring `main` in**

```bash
git fetch -q origin
for f in src/lib/platform/video-link.ts src/lib/account-metrics/latest-post.ts src/app/api/account-posts/latest/route.ts; do
  git cat-file -e "origin/main:$f" && echo "ok $f" || echo "MISSING $f"
done
git show origin/main:src/lib/engine/types.ts | grep -n '"video_url"'
git show origin/main:src/lib/audience-next/build-request.ts | grep -n '"instagram"'
```
Expected: three `ok` lines and both greps print a line. Anything else: stop and ask the Instagram parity session; do not guess or write their files. Then `git merge origin/main`, and run `src/lib/funnel-next src/components/funnel-next src/app/api/audiences` tests and tsc before going on.

- [ ] **Step 2: Write the failing tests**

`src/lib/funnel-next/__tests__/first-test.test.ts` (the network is faked; built on the old plan's Task 10 test):
```ts
import { describe, expect, it, vi } from "vitest";
import { latestPostUrl, runFirstTest } from "../first-test";

function fakeFetch(analyzeStatus = 200) {
  const calls: Array<[string, RequestInit | undefined]> = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push([url, init]);
    if (url === "/api/threads/new") return new Response(JSON.stringify({ threadId: "th1" }));
    if (url === "/api/threads/th1" || url.startsWith("/api/audiences/")) return new Response("{}");
    if (url === "/api/analyze") return new Response(JSON.stringify({ overall_score: 70 }), { status: analyzeStatus });
    return new Response("{}", { status: 404 });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

describe("runFirstTest", () => {
  it("their latest post: a new thread pinned to the new audience, the link tested there", async () => {
    const { fetcher, calls } = fakeFetch();
    await runFirstTest("aud1", { kind: "link", url: "https://www.tiktok.com/@me/video/9" }, fetcher);
    expect(calls.map(([u]) => u)).toEqual(["/api/threads/new", "/api/threads/th1", "/api/analyze"]);
    expect(JSON.parse(String(calls[1]![1]!.body))).toEqual({ active_audience_id: "aud1" });
    expect(JSON.parse(String(calls[2]![1]!.body))).toEqual({ input_mode: "video_url", video_url: "https://www.tiktok.com/@me/video/9", content_type: "video", thread_id: "th1" });
  });
  it("creator path: an uploaded video, as Reels on an Instagram creator's audience", async () => {
    const { fetcher, calls } = fakeFetch();
    await runFirstTest("aud1", { kind: "upload", storagePath: "u1/abc.mp4", platform: "instagram" }, fetcher);
    expect(JSON.parse(String(calls.at(-1)![1]!.body))).toEqual({ input_mode: "video_upload", video_storage_path: "u1/abc.mp4", content_type: "video", thread_id: "th1", platform: "instagram" });
  });
  it("throws when the Test fails, so the card can offer Try again", async () => {
    await expect(runFirstTest("aud1", { kind: "link", url: "https://www.tiktok.com/@me/video/9" }, fakeFetch(500).fetcher)).rejects.toThrow();
  });
});

describe("latestPostUrl", () => {
  it("the latest post's link, null when there is none, a throw for anything else", async () => {
    const ok = (async () => new Response(JSON.stringify({ url: "https://www.tiktok.com/@me/video/9", coverUrl: null, postedAt: null }))) as unknown as typeof fetch;
    expect(await latestPostUrl("tiktok", ok)).toBe("https://www.tiktok.com/@me/video/9");
    const none = (async () => new Response(JSON.stringify({ error: "no_posts" }), { status: 404 })) as unknown as typeof fetch;
    expect(await latestPostUrl("instagram", none)).toBeNull();
    const broken = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
    await expect(latestPostUrl("tiktok", broken)).rejects.toThrow();
  });
});
```

`src/components/funnel-next/__tests__/funnel-test.test.tsx` (router, network, the plan poll and the upload's storage are the faked edges):
```tsx
/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/paywall/open", () => ({ waitForPlan: vi.fn(async () => true) }));
vi.mock("@/hooks/use-video-upload", () => ({ useVideoUpload: () => ({ progress: undefined, upload: vi.fn(async () => "u1/abc.mp4"), abort: vi.fn(), reset: vi.fn() }) }));

import { FUNNEL_ANSWERS_KEY } from "@/lib/funnel-next/answers";
import type { ServerFacts } from "@/lib/funnel-next/facts";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { resultHref } from "@/lib/result/href";
import { FunnelFlow } from "../funnel-flow";

const USER = "6f0c1b9e-1d7a-4a39-9b1e-0a6f5d1c2b3a";
const AUD = "0b7d6a52-55a3-4f53-a3c1-8b3cf3e1f0aa";
const PAID: ServerFacts = { userId: USER, anonymous: true, hasPlan: true, audience: { id: AUD, createdAt: Date.now() }, latestResult: null, freeBuild: "free" };
const place = { kind: "audience" as const, audienceId: AUD, render: () => <p>the audience</p> };
let latest: Response;
let facts: ServerFacts;
const urls: string[] = [];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ userId: USER, handle: "nia.tests", platform: "tiktok", isOwn: true, lens: "grow", audienceId: AUD, buildStartedAt: Date.now() - 90_000, paidAt: Date.now() - 5_000 }));
  latest = new Response(JSON.stringify({ url: "https://www.tiktok.com/@nia.tests/video/9", coverUrl: null, postedAt: null }));
  facts = PAID;
  urls.length = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    if (url.startsWith("/api/account-posts/latest")) return latest.clone();
    if (url === "/api/threads/new") return new Response(JSON.stringify({ threadId: "th1" }));
    if (url === "/api/funnel/state") return new Response(JSON.stringify(facts));
    return new Response("{}");
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  router.push.mockReset();
});

describe("after paying: the Test runs while the account is saved", () => {
  it("own path: the latest post is tested on the new audience under 'Save your account'", async () => {
    render(<FunnelFlow facts={PAID} place={place} />);
    expect(await screen.findByRole("heading", { name: FUNNEL_WORDS.account.title })).toBeTruthy();
    await waitFor(() => expect(urls).toContain("/api/analyze"));
    expect(urls).toContain("/api/account-posts/latest?platform=tiktok");
  });
  it("the latest post is missing: the upload card instead", async () => {
    latest = new Response(JSON.stringify({ error: "no_posts" }), { status: 404 });
    render(<FunnelFlow facts={PAID} place={place} />);
    expect(await screen.findByText(FUNNEL_WORDS.upload.missingLatest)).toBeTruthy();
    expect(urls).not.toContain("/api/analyze");
  });
  it("creator path: 'Upload your video' comes first, then the Test of that upload", async () => {
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!), isOwn: false }));
    render(<FunnelFlow facts={PAID} place={place} />);
    expect(await screen.findByText(FUNNEL_WORDS.upload.creatorLead("nia.tests"))).toBeTruthy();
    const file = new File(["x"], "clip.mp4", { type: "video/mp4" });
    fireEvent.change(screen.getByLabelText(FUNNEL_WORDS.upload.pick), { target: { files: [file] } });
    await waitFor(() => expect(urls).toContain("/api/analyze"));
    expect(urls.some((u) => u.startsWith("/api/account-posts/latest"))).toBe(false);
  });
  it("the result made in this funnel opens, and the answers are cleared", async () => {
    const saved = { ...PAID, anonymous: false, latestResult: { id: "res-1", createdAt: Date.now() } };
    localStorage.setItem(FUNNEL_ANSWERS_KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!), testStartedAt: Date.now() - 10_000 }));
    render(<FunnelFlow facts={saved} place={place} />);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(resultHref("res-1")));
    expect(localStorage.getItem(FUNNEL_ANSWERS_KEY)).toBeNull();
  });
});
```

In `src/lib/funnel-next/__tests__/handle.test.ts`, keep every case. In `handle-field.test.tsx`, replace "Instagram is hidden until parity" with:
```tsx
  it("the switch: TikTok first; a pasted Instagram link picks Instagram", async () => {
    vi.mocked(ensureAnonymousSession).mockResolvedValue({ ok: true, userId: USER, created: true });
    render(<HandleField variant="ink" where="hero" />);
    expect(screen.getByRole("button", { name: w.tiktok }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.change(screen.getByLabelText(w.label), { target: { value: "https://www.instagram.com/zachking/" } });
    expect(screen.getByRole("button", { name: w.instagram }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: w.go }));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(FUNNEL_ANSWERS_KEY)!)).toMatchObject({ handle: "zachking", platform: "instagram" }));
  });
```

- [ ] **Step 3: Run them to see them fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next src/components/funnel-next src/components/marketing/attila/__tests__/handle-field.test.tsx`
Expected: FAIL.

- [ ] **Step 4: Implement**

`src/lib/funnel-next/first-test.ts`:
```ts
import type { FunnelPlatform } from "./step";

/**
 * The first Test (spec §1 screen 7): in a new thread whose active audience is the funnel's, because /api/analyze
 * takes its audience from the most recently touched open thread (analyze route ~586-594, 880-890). The result is
 * found by the facts (`latestResult`), not here. Card 3's goal already shaped the audience at its build.
 */
export type FirstTestInput = { kind: "link"; url: string } | { kind: "upload"; storagePath: string; platform: FunnelPlatform };

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

/** Their newest post's link (Instagram parity PR1's route); null when the account has none. */
export async function latestPostUrl(platform: FunnelPlatform, fetcher: typeof fetch = fetch): Promise<string | null> {
  const res = await fetcher(`/api/account-posts/latest?platform=${platform}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`latest ${res.status}`);
  return ((await res.json()) as { url: string }).url;
}

export async function runFirstTest(audienceId: string, input: FirstTestInput, fetcher: typeof fetch = fetch): Promise<void> {
  const made = await fetcher("/api/threads/new", { method: "POST", headers: JSON_HEADERS, body: "{}" });
  if (!made.ok) throw new Error(`thread ${made.status}`);
  const { threadId } = (await made.json()) as { threadId: string };

  const pinned = await fetcher(`/api/threads/${threadId}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ active_audience_id: audienceId }) });
  if (!pinned.ok) throw new Error(`pin ${pinned.status}`);

  const body =
    input.kind === "link"
      ? { input_mode: "video_url", video_url: input.url, content_type: "video", thread_id: threadId }
      : {
          input_mode: "video_upload",
          video_storage_path: input.storagePath,
          content_type: "video",
          thread_id: threadId,
          ...(input.platform === "instagram" ? { platform: "instagram" } : {}),
        };
  const tested = await fetcher("/api/analyze", { method: "POST", headers: { ...JSON_HEADERS, Accept: "application/json" }, body: JSON.stringify(body) });
  if (!tested.ok) throw new Error(`test ${tested.status}`);
}
```

`src/components/funnel-next/cards/upload-card.tsx`:
```tsx
"use client";

import { useId, useState } from "react";

import { useVideoUpload } from "@/hooks/use-video-upload";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

const w = FUNNEL_WORDS.upload;

/** The creator path's first Test, and the own path's when the latest post is missing (spec §1, §3). */
export function UploadCard({ lead, userId, onUploaded }: { lead: string; userId: string; onUploaded(storagePath: string): void }) {
  const id = useId();
  const { upload } = useVideoUpload();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setFailed(false);
    try {
      onUploaded(await upload(file, userId));
    } catch (e) {
      console.error("[funnel] upload failed", e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title}</h2>
      <p className="text-ui text-foreground-secondary">{lead}</p>
      <label htmlFor={id} className="flex h-[50px] cursor-pointer items-center justify-center rounded-xl bg-action text-ui font-[620] text-action-foreground">
        {busy ? w.uploading : w.pick}
      </label>
      <input id={id} type="file" accept="video/*" className="sr-only" disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} />
      {failed && <p role="status" className="text-ui text-foreground-secondary">{w.failed}</p>}
    </div>
  );
}
```
(The label is the ink button: primary actions are `--color-action`, never accent.)

`src/components/funnel-next/cards/testing-card.tsx`:
```tsx
import { Button } from "@/components/ui/button";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

const w = FUNNEL_WORDS.testing;

export function TestingCard({ isOwn, failed, onRetry }: { isOwn: boolean; failed: boolean; onRetry(): void }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-[22px] font-[640] tracking-[-0.01em]">{w.title(isOwn)}</h2>
      {failed ? (
        <>
          <p role="alert" className="text-ui text-foreground">{w.failed}</p>
          <Button variant="primary" size="lg" onClick={onRetry}>{w.retry}</Button>
        </>
      ) : (
        <p role="status" className="text-ui text-foreground-secondary">{w.running}</p>
      )}
    </div>
  );
}
```

`src/components/funnel-next/funnel-flow.tsx` — imports `clearAnswers`, `browserStorage`, `resultHref`, `latestPostUrl`, `runFirstTest`, `type FirstTestInput`, `UploadCard`, `TestingCard`, `RESUME_TEST_MS`; then:
```tsx
  const [testFailed, setTestFailed] = useState(false);
  const [missingLatest, setMissingLatest] = useState(false);
  const testing = useRef(false);

  const runTest = useCallback(
    async (input: FirstTestInput | "latest") => {
      if (testing.current || !audienceId || !answers) return;
      testing.current = true;
      setTestFailed(false);
      try {
        let chosen: FirstTestInput;
        if (input === "latest") {
          const url = await latestPostUrl(platform);
          if (!url) {
            setMissingLatest(true);
            return;
          }
          chosen = { kind: "link", url };
        } else chosen = input;
        answer({ testStartedAt: Date.now() });
        await runFirstTest(audienceId, chosen);
        await refresh();
      } catch (e) {
        console.error("[funnel] first Test failed", e);
        setTestFailed(true);
      } finally {
        testing.current = false;
      }
    },
    [audienceId, answers, answer, platform, refresh],
  );

  // Own path: the Test starts the moment the plan lands, under the account card (spec §1 screen 7).
  useEffect(() => {
    if (!answers || answers.isOwn !== true || answers.testStartedAt !== undefined || missingLatest) return;
    if (stage === "account" || stage === "testing") void runTest("latest");
  }, [stage, answers, missingLatest, runTest]);

  // A Test running on the server that this page is not waiting for (a reload mid-Test): poll for its result.
  useEffect(() => {
    if ((stage !== "testing" && stage !== "account") || testing.current || answers?.testStartedAt === undefined) return;
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [stage, answers?.testStartedAt, refresh]);

  // The first result: the blur is gone everywhere; the funnel is over.
  useEffect(() => {
    if (view?.stage !== "done" || !view.resultId) return;
    const store = browserStorage("local");
    if (store) clearAnswers(store);
    router.push(resultHref(view.resultId));
  }, [view, router]);
```
In the card chain, before the `account` branch (an upload comes before the account save):
```tsx
  else if ((stage === "upload" || stage === "account" || stage === "testing") && missingLatest && answers.testStartedAt === undefined)
    card = (
      <UploadCard
        lead={FUNNEL_WORDS.upload.missingLatest}
        userId={facts.userId}
        onUploaded={(storagePath) => void runTest({ kind: "upload", storagePath, platform })}
      />
    );
  else if (stage === "upload")
    card = (
      <UploadCard
        lead={FUNNEL_WORDS.upload.creatorLead(handle)}
        userId={facts.userId}
        onUploaded={(storagePath) => void runTest({ kind: "upload", storagePath, platform })}
      />
    );
```
and after the `account` branch:
```tsx
  else if (stage === "testing") card = <TestingCard isOwn={isOwn} failed={testFailed} onRetry={() => void runTest("latest")} />;
  else if (stage === "test-failed")
    card = (
      <TestingCard
        isOwn={isOwn}
        failed
        onRetry={() => {
          answer({ testStartedAt: undefined });
          if (isOwn) void runTest("latest");
        }}
      />
    );
```
(The creator path's retry clears `testStartedAt`, so the stage returns to `upload`.) While the account card is up, a failed Test shows after the save, on the `testing` stage.

`src/lib/funnel-next/platforms.ts`: `export const INSTAGRAM_IN_FUNNEL = true;` and its comment says parity PR1 is on main.

`src/lib/funnel-next/handle.ts`: keep `readHandle`'s and `linkPlatformOf`'s signatures and make them call PR1's `parseHandle(raw, platform?)` (`{ platform: "tiktok" | "instagram" | null; handle } | null`):
```ts
import { parseHandle } from "@/lib/platform/video-link";

export function linkPlatformOf(raw: string): FunnelPlatform | null {
  return parseHandle(raw)?.platform ?? null;
}

export function readHandle(raw: string, picked: FunnelPlatform): FunnelHandle | null {
  const ref = parseHandle(raw, picked);
  return ref ? { platform: ref.platform ?? picked, handle: ref.handle } : null;
}
```
If a `handle.test.ts` case fails on `parseHandle` (a reel link read as a handle, `evil-tiktok.com`), keep this task's guard for that case in front of the call, and send the case to the Instagram parity session; do not edit their file.

`src/lib/funnel-next/build.ts`: `shownRequest` passes `platform: r.platform` (and its comment drops the narrowing); `funnel-flow.tsx`'s pale `startBuild(…)` passes `platform` the same way.

- [ ] **Step 5: Run the tests and tsc**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/funnel-next src/components/funnel-next src/components/marketing/attila "src/app/(app)/audience"`
Expected: PASS. tsc: exit 0.

- [ ] **Step 6: The rolled-back check of an anonymous user's reads (spec §4)**

`supabase/checks/20261209_funnel_anon_reads_check.sql` (read `src/lib/account-metrics/latest-post.ts` on `main` first and mirror `getLatestPost`'s `where` and `order` exactly in the last assert; if it differs from below, its version wins):
```sql
-- Spec 2026-12-07 handle-first, §4: the free-build gate's read and getLatestPost's read, as an ANONYMOUS user sees
-- them under RLS, on the real schema. Everything is rolled back. Run only on the owner's word (SQL editor).
begin;

insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
values
  ('00000000-0000-4000-8000-0000000000d1', 'authenticated', 'authenticated', null, true, now(), now()),
  ('00000000-0000-4000-8000-0000000000e1', 'authenticated', 'authenticated', 'other@example.com', false, now(), now());

-- One built audience each (the gate counts: not General, not a preset, with a signature).
insert into public.audiences (user_id, name, type, platform, mode, is_general, is_preset, signature)
values
  ('00000000-0000-4000-8000-0000000000d1', '@nia.tests', 'personal', 'tiktok', 'socials', false, false, '{}'::jsonb),
  ('00000000-0000-4000-8000-0000000000e1', '@other', 'personal', 'tiktok', 'socials', false, false, '{}'::jsonb);

-- The anonymous user's connected account and three posts: the oldest, the newest unpinned, a newer pinned one.
insert into public.connected_accounts (id, user_id, platform, handle)
values ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'nia.tests');
insert into public.account_posts (account_id, user_id, platform, post_id, posted_at, is_pinned)
values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'oldest', now() - interval '3 days', false),
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'newest', now() - interval '2 days', false),
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000d1', 'tiktok', 'pinned', now() - interval '1 day', true);

-- From here on, the anonymous user's own session (RLS applies).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated","is_anonymous":true}', true);

do $$
begin
  -- free-build.ts: the subscription read sees no plan, and the count sees the anonymous user's one audience only.
  assert (select count(*) from public.user_subscriptions where user_id = '00000000-0000-4000-8000-0000000000d1') = 0,
    'no plan row for the anonymous user';
  assert (select count(*) from public.audiences
           where user_id = '00000000-0000-4000-8000-0000000000d1' and is_general = false and is_preset = false and signature is not null) = 1,
    'the gate counts the anonymous user''s one built audience';
  assert (select count(*) from public.audiences where user_id = '00000000-0000-4000-8000-0000000000e1') = 0,
    'RLS hides another user''s audience';
  -- getLatestPost: the newest unpinned post of the account.
  assert (select post_id from public.account_posts
           where user_id = '00000000-0000-4000-8000-0000000000d1' and platform = 'tiktok' and is_pinned = false
           order by posted_at desc limit 1) = 'newest',
    'the latest post is the newest unpinned one';
end $$;

reset role;
rollback;
```
Ask the owner: "Run the rolled-back anonymous-reads check on the shared database (inserts two users, two audiences, an account and three posts, then rolls everything back)?" Only on yes: paste it into the Supabase SQL editor. Expected: ends with `ROLLBACK`, no `assert` error. If an insert fails on a NOT NULL column, add that column with a constant value to the fixture rows and rerun; never weaken an `assert`.

- [ ] **Step 7: Commit**

```bash
git fetch -q origin
git add src/lib/funnel-next src/components/funnel-next src/components/marketing/attila/__tests__/handle-field.test.tsx supabase/checks/20261209_funnel_anon_reads_check.sql
git commit -m "feat(funnel): the first Test (latest post, or an upload) under the account save; Instagram in the funnel"
```

- [ ] **Step 8: Live builds, each on the owner's word (spec §4)**

Ask the owner for each, one at a time (memory `owner-wants-small-paid-samples`): one real public TikTok handle (own path), one private handle, one creator handle, each as a fresh anonymous user through the funnel on a production build (Task 18's server, `FUNNEL_V2=preview`). For each, record the build's real cost (the Apify run's `usageTotalUsd`, read from the run in the Apify console or API) and its duration (first `stage` frame to `done`), and the outcome card. Expected: the public handle → the locked reveal; the private one → the unreadable card with the free build still theirs (a creator build then runs without the pay-first card); the creator → "@creator's audience" everywhere. Report the three numbers; do not run more.

---

### Task 18: Playwright on a production build, one phone context

**Depends on:** Task 17, and the landing session's placement of `HandleField` in the hero and the close being on `main` (check `git grep -n "HandleField" origin/main -- src/components/marketing/attila/hero.tsx src/components/marketing/attila/close.tsx`; empty → wait, then `git merge origin/main`).

**Files:**
- Create: `e2e/funnel-v2.spec.ts`
- Modify: `e2e/playwright.config.ts` (a `funnel` project)

**Interfaces:**
- Consumes: everything above; the real (shared) Supabase through `run-with-env.sh`; the e2e account's audience row as the copied stand-in for a build (Whop and Apify are never called: the checkout and the build are routed in the browser).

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
 * The handle-first $1 funnel on a production build with FUNNEL_V2=preview and the real (shared) Supabase project.
 *   env NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=… pnpm build   (or the placeholder build of Global Constraints for a dry compile)
 *   /Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh env FUNNEL_V2=preview node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3048
 *   /Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh env E2E_BASE_URL=http://localhost:3048 node node_modules/@playwright/test/cli.js test --config=e2e/playwright.config.ts --project=funnel
 * One phone context per test, opened at 390×844. Never waits for networkidle. The build and Whop are routed in the
 * browser: no Apify run, no Whop session, nothing charged. Every anonymous user it makes, and their audiences, are
 * deleted in afterAll.
 */
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';

const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
const started = new Date();
const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const HANDLE = 'nia.tests';

/** A built audience for `userId`: a copy of the e2e account's newest own audience (real shape, no Apify run). */
async function seedAudience(userId: string): Promise<string> {
  const db = admin();
  const { data: e2e, error: findError } = await db.auth.admin.listUsers({ page: 1, perPage: 200 });
  if (findError) throw findError;
  const owner = e2e.users.find((u) => u.email === process.env.E2E_USER_EMAIL);
  if (!owner) throw new Error('E2E_USER_EMAIL is not a user here (read e2e/auth.setup.ts for the variable it uses)');
  const { data: source, error } = await db.from('audiences').select('*').eq('user_id', owner.id).eq('is_general', false).not('signature', 'is', null).order('created_at', { ascending: false }).limit(1).single();
  if (error) throw error;
  const { id: _id, created_at: _c, updated_at: _u, source_account_id: _s, ...row } = source as Record<string, unknown>;
  const { data: made, error: insertError } = await db.from('audiences').insert({ ...row, user_id: userId, name: `@${HANDLE}` }).select('id').single();
  if (insertError) throw insertError;
  return (made as { id: string }).id;
}

test.afterAll(async () => {
  const db = admin();
  for (let page = 1; page < 20; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const mine = data.users.filter((u) => u.is_anonymous && new Date(u.created_at) >= started);
    for (const u of mine) {
      const { error: audError } = await db.from('audiences').delete().eq('user_id', u.id);
      if (audError) throw audError;
      const { error: userError } = await db.auth.admin.deleteUser(u.id);
      if (userError) throw userError;
    }
    if (data.users.length < 200) break;
  }
});

async function phone(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext(PHONE);
  // Whop never loads: its script and the session request are refused in the browser.
  await ctx.route(/whop\.com/, (r) => r.abort());
  await ctx.route('**/api/whop/checkout', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"stubbed"}' }));
  return ctx.newPage();
}

const userIdOf = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('attila.funnel.v2') ?? '{}').userId as string);

/** The build route answers as a finished build of a seeded audience. */
async function routeBuild(page: Page, onUser: (userId: string) => Promise<string>) {
  await page.route('**/api/audiences/calibrate', async (r) => {
    const id = await onUser(await userIdOf(page));
    const frames = [
      ['evidence', { handle: HANDLE, displayName: 'Nia', avatarUrl: '', followerCount: 12400, videos: [] }],
      ['done', { audience: { id }, reveal: null }],
    ].map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
    await r.fulfill({ status: 200, contentType: 'text/event-stream', body: frames });
  });
}

async function enter(page: Page) {
  await page.goto('/?funnel=v2', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Your handle').first().fill(HANDLE);
  await page.getByRole('button', { name: 'Build my audience, free' }).first().click();
  await page.waitForURL(/\/audience\/new\?funnel=1/);
}

test('field → cards → locked reveal → white checkout; Whop failed, then succeeded', async ({ browser }) => {
  const page = await phone(browser);
  let audienceId = '';
  await routeBuild(page, async (userId) => (audienceId = await seedAudience(userId)));
  await enter(page);
  const sent = page.waitForRequest('**/api/audiences/calibrate');
  await page.getByRole('button', { name: "Yes, it's me" }).click();
  await page.getByRole('button', { name: 'More views' }).click();
  // The build starts only after card 3, with its goal (owner ruling 2026-12-07).
  expect((await sent).postDataJSON()).toMatchObject({ handle: HANDLE, type: 'personal', goalIntent: 'grow', nicheFallback: false });
  await page.waitForURL(/\/audience\/[0-9a-f-]{36}\?funnel=1/, { timeout: 30_000 });
  const locked = page.getByRole('button', { name: /Your latest post, played to them/ });
  await expect(locked).toBeVisible({ timeout: 20_000 });
  expect(await page.locator('[data-block="groups"]').evaluate((el) => getComputedStyle(el).filter)).toContain('blur');
  await locked.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.goto(`/audience/${audienceId}?funnel=paid&payment=pay_e2e&status=failed`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText("The payment didn't go through. Nothing was charged.")).toBeVisible({ timeout: 20_000 });
  await expect(page).not.toHaveURL(/status=/);
  await page.goto(`/audience/${audienceId}?funnel=paid&payment=pay_e2e&status=succeeded`, { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('Unlocking your trial…')).toBeVisible({ timeout: 20_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: /Your latest post, played to them/ })).toHaveCount(0);
  await page.context().close();
});

test('a reload mid-build resumes the build card, then the reveal once the server has the audience', async ({ browser }) => {
  const page = await phone(browser);
  await page.route('**/api/audiences/calibrate', () => {}); // never answers: the server is "still building"
  await enter(page);
  await page.getByRole('button', { name: "Yes, it's me" }).click();
  await page.getByRole('button', { name: 'More views' }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Building your audience' })).toBeVisible({ timeout: 20_000 });
  await seedAudience(await userIdOf(page)); // the server's build finishes
  await page.waitForURL(/\/audience\/[0-9a-f-]{36}\?funnel=1/, { timeout: 30_000 });
  await expect(page.getByRole('button', { name: /Your latest post, played to them/ })).toBeVisible({ timeout: 20_000 });
  await page.context().close();
});

test("without the preview cookie the landing is today's", async ({ browser }) => {
  const page = await phone(browser);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Build my audience, free' })).toHaveCount(0);
  const href = await page.getByRole('link', { name: /for \$/ }).first().getAttribute('href');
  expect(href).toMatch(/^\/start/);
  await page.context().close();
});
```
If the seeded copy is refused by a constraint, read the error (supabase-js returns it), drop the column it names from the copy, and say so in the commit message.

- [ ] **Step 3: Build, start, run (the three commands in the spec's header)**

Expected: 3 passed. Before starting, `lsof -ti:3048 -sTCP:LISTEN` must print nothing (else read `ps -p <pid>` and stop only that listener). Stop the server the moment the run ends.

- [ ] **Step 4: Commit**

```bash
git fetch -q origin
git add e2e/funnel-v2.spec.ts e2e/playwright.config.ts
git commit -m "test(funnel): Playwright on a production build at 390x844 (field, cards, locked reveal, Whop return, resume, flag off)"
```

---

### Task 19: Ship gates, real Mobile Safari, and the owner's live walk

> **Errata (controller):** the recorded TikTok / Instagram / Threads (iOS) user-agent strings go into `src/lib/auth/__tests__/in-app-browser.test.ts` (the one detector since `e5895830b`), not a funnel test file. Ship gate added by the owner (via the landing session, 2026-12-07): `StartLink` treats an anonymous session as signed out while `FUNNEL_V2` is on (the landing session's small PR) must be on `main` before `preview`.

**Files:** none new (the in-app test gains the strings recorded in Step 6).

- [ ] **Step 1: Owner prerequisites** (spec "Prerequisites"). Ask the owner to confirm, and do not go past Step 4 until each is confirmed:
  0. Supabase "Confirm email" ON (Authentication → Sign In / Providers → Email; dev and prod share the project). Card 7's code depends on it (Global Constraints). Then one live check, on the owner's word: a throwaway anonymous user adds a NEW `+alias` email; expect `email_change_sent_at` set, `new_email` = the alias and `email` unchanged (null) until `verifyOtp`, and a 6-digit code in that inbox. Script in the scratch folder (not committed), run as `/Users/davideloreti/virtuna-v1.1/scripts/run-with-env.sh node <scratch>/confirm-email-check.mjs <alias>`:
```js
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const alias = process.argv[2];
const anon = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data: signed, error: signError } = await anon.auth.signInAnonymously();
if (signError) throw signError;
const { error: changeError } = await anon.auth.updateUser({ email: alias });
if (changeError) throw changeError;
const { data: read, error: readError } = await admin.auth.admin.getUserById(signed.user.id);
if (readError) throw readError;
console.log({ email: read.user.email ?? null, new_email: read.user.new_email ?? null, email_change_sent_at: read.user.email_change_sent_at ?? null });
const { error: deleteError } = await admin.auth.admin.deleteUser(signed.user.id);
if (deleteError) throw deleteError;
```
     Expected: `{ email: null, new_email: "<alias>", email_change_sent_at: "<a time>" }` and the code in the inbox. `email` set to the alias with no `email_change_sent_at`: the setting is still off; stop.
  1. A paid Apify plan (before `FUNNEL_V2=on`).
  2. Supabase dashboard: "Allow anonymous sign-ins" on; "Allow manual linking" on; the "Change email address" template carries `{{ .Token }}` ("Your code is {{ .Token }}").
  3. Upstash in production: `UPSTASH_REDIS_REST_URL` / `_TOKEN` set on Vercel project `maven` (they are empty today; without them the per-IP cap does not hold). Then probe: two pre-payment builds from one IP on a preview deploy cannot become four.
  4. The landing session's one-line `StartLink` fix (an anonymous session is not "signed in") is on `main`, or the owner accepts its absence for the preview.

- [ ] **Step 2: Full gate on the branch**

```bash
git fetch -q origin && git rev-list --count HEAD..origin/main
```
Non-zero: `git merge origin/main` (never a rebase), then:
```bash
node node_modules/typescript/bin/tsc --noEmit -p .
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run
env NEXT_PUBLIC_NEW_LOOK=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder node node_modules/next/dist/bin/next build
```
Expected: tsc exit 0; vitest green except the known load flakes (memory `suite-flakes-scraping-omni`: rerun a red file alone; it must pass alone); build exit 0. Then Task 18's e2e: 3 passed.

- [ ] **Step 3: Real Mobile Safari** — start the production build on port 3048 (Task 18), attach the iOS Simulator (iPhone 17), open `http://localhost:3048/?funnel=v2`, type a handle with the on-screen keyboard (check the field is not covered and the page does not zoom), walk to card 4 and to the locked reveal (Task 18's routed build is not available here: use the seeded path by running Task 18's `seedAudience` for the simulator's anonymous user from a one-off script through `run-with-env.sh`, or stop at card 4 and say so). Screenshot card 2 (blur behind), card 4 and the locked reveal. Stop the server.

- [ ] **Step 4: PR, then the owner's merge word** — open a PR from `feat/funnel-v2` with the gate results, the three live-build numbers (Task 17 Step 8) and the open owner items (the buyer-email delivery JSON, `PLAN_MOVE_READY`). Production keeps `FUNNEL_V2` unset (= off), so merging changes nothing a visitor sees; still merge only on the owner's word, then confirm a Production row (`vercel ls maven --scope attila16`) and that `https://attilalabs.com/` still shows today's buttons.

- [ ] **Step 5: Preview on production, on the owner's word** — set `FUNNEL_V2=preview` on Vercel project `maven` (Production) and redeploy (env changes need a redeploy). Check: `https://attilalabs.com/?funnel=v2` sets the cookie and shows the field; a fresh browser without it sees today's landing.

- [ ] **Step 6: The owner's live walk** — on their iPhone: send `https://attilalabs.com/?funnel=v2` to themselves in a TikTok DM, open it inside TikTok, with a NEW `+alias` email Whop has never seen: handle → cards → reveal → $1 (note whether Apple Pay shows inside TikTok's web view) → back in Attila on "Unlocking your trial…" (not whop.com) → email code (no Google button) → the result. Record `navigator.userAgent` inside TikTok and inside Instagram (a page that prints it, e.g. the browser console via Safari's Web Inspector) and add both strings to `src/lib/funnel-next/__tests__/in-app.test.ts`. Then one abandoned checkout (the reveal stays locked, no notice) and one declined card (Whop shows the reason inside the checkout). The owner cancels the trial in Whop afterwards. Record what happened at each step.

- [ ] **Step 7: Turning it on** — only after the walk passes, Instagram parity has shipped (PR1 on `main`, one Instagram buyer walk done as in Step 6) and the paid Apify plan is live: owner's word → `FUNNEL_V2=on` → redeploy → confirm a fresh browser gets the cookie and the field.

---

## Self-review against the spec (2026-12-07, `bd46760da`)

**Spec coverage.**

| Spec | Task |
|---|---|
| §1 screen 1: switch (TikTok first, a pasted link sets it), "@yourhandle", "Build my audience, free", anonymous session on submit | 13 (Instagram shown in 17) |
| §1 screen 2: "Is @x you?" picks the build's type, `personal` / `target` | 14 (request: 12) |
| §1 screen 3: More views / More sales, then the build starts with it as `goalIntent` (owner ruling 2026-12-07) | 9, 12 (request), 14, 18 |
| §1 screen 4: avatar, name, followers, covers, the ring's stages | 12 (stream fields), 14 |
| §1 screen 5: ring + caption sharp, the rest blurred, one locked card ($1 words per path) | 15 |
| §1 screen 6: Whop's white checkout, unchanged | 14 (`FunnelCheckout`), 15 |
| §1 screen 7: "Unlocking your trial…", then the Test under "Save your account"; creator path upload first | 15, 16, 17 |
| §1 screen 8: the result opens, no blur | 17 |
| Own handle unreadable → creator @, free build still theirs | 12 (`nicheFallback: false`, `unreadable`), 14 |
| Creator path words; `video_upload` Test | 10, 14, 15, 17 |
| Pay-first (per-IP cap or a second build) → build after payment under the account card → unblurred reveal → Test | 9, 11, 12, 14, 16, 17 |
| Resume from server facts + kept answers; landing reopens the card | 9, 11, 13, 14 |
| Members: "Open Attila"; "Already paid? Sign in"; signed-in without a plan: field, no anonymous session | 13, 16 |
| No anonymous user without a submit | 13 |
| Per-IP cap = 3, a constant; Upstash; server-side | 11, 12 |
| §2 removals (Tasks 3, 6), `FUNNEL_WORDS` rewrite + no-digit guard, drop `niche_teasers` on the owner's word | 8, 10 |
| §2 return address moves to the audience page | 9, 14 |
| §3 every row | 9 (`funnelStep`), 12, 14, 15, 16, 17; the plan move: 16 (off until the buyer email) |
| §4 unit, rolled-back checks (migration: 8; anonymous reads: 17 Step 6), live builds, Playwright 390×844, iOS Simulator, live preview walk, gates before merge | 8–17, 17 Steps 6 and 8, 18, 19 |
| Prerequisites 1–4, plus "Confirm email" ON (owner, 2026-12-07) | 19 Step 1 (0 is Confirm email; 2 → the buyer-email write, outside this plan) |
| Coordination (landing, Instagram parity, audience page) | 12, 13, 15, 17, 18 |

Not mapped to a task: the buyer-email write and the plan move turned on (owner's delivery JSON; noted under Task 16).

**Placeholder scan:** every code step carries its code. Steps that depend on code this plan has not seen in full say exactly what to read and what to match: the checkout test's Supabase stub (Task 14), `readPickedPlan`'s signature (Task 14), the `/start` input class (Tasks 14, 16), the restore route's 403 body from Task 7's fix round (Task 16), the e2e account's email variable (Task 18).

**Type consistency:** `FunnelAnswers`, `FunnelFacts`, `FunnelView`, `FunnelStage` (Task 9) are the only state types; `ServerFacts` (Task 11) has no `answers`/`returned`/`now`, which `useFunnel` adds. `FunnelPlace.render` takes `null` in Task 14 and `AudienceLock | null` from Task 15. `runFunnelBuild`'s outcome kinds match `FunnelFlow`'s branches; `FunnelEvidence` matches `BuildEvent`'s evidence fields after Task 12. `funnelReturnPath(string | null)` is used by the checkout route and `FunnelCheckout` alike. `PLAN_MOVE_READY`, `restorePlan`, `RESTORE_RETRY` (Task 16) are read by `AccountCard`, `FunnelRestore` and `HandleField`.
