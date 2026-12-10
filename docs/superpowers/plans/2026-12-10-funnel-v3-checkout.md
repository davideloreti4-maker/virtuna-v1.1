# Funnel v3, part 1 (Try for $1 → 2 questions → locked → 2-step checkout) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Behind a new `FUNNEL_V3` switch, `/start` becomes the v6 prototype's pre-pay funnel: goal → account → locked → a white 2-step checkout (email, then Whop's form with the email locked) → `/home?funnel=paid`, with the answers and email stored on the server, a day-2 trial reminder and one abandoned-checkout mail, and one `funnel_events` step per screen.

**Architecture:** The flow is a client component on the existing public `/start` route (step in the address, answers in local storage, `/start`'s header and parts). Three things run behind the screens, each started by a tap: the anonymous session, the `funnel_leads` row (`POST /api/funnel/lead`, service-client writes) and the Whop checkout session (prepared on the locked screen). Mails go through Resend from one 15-minute cron that claims due rows atomically in SQL. The webhook calls `onTrialStarted` (paid_at, whop_email, a server `trial_started` event), which part 2 extends.

**Tech Stack:** Next.js 16 app router, React 19, TypeScript, Tailwind v4 (new look tokens), Supabase (Postgres, RLS, auth anonymous sessions), Whop Elements 1.10.0 (`@whop/elements-react`), Resend (new), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-10-funnel-v3-checkout-design.md` (approved 2026-12-10). Part 2's plan: `docs/superpowers/plans/2026-12-10-funnel-v3-first-run.md`.

## Global Constraints

- **Commit locally only; never push.** The repo auto-pushes to a PUBLIC remote; the owner says when. Never `git add -A`; add the files named in the task.
- Never open, print or source any `.env*` file. Env vars are named, never read from disk.
- Dev servers: `next dev -H 127.0.0.1 -p 30XX` (a free port, `lsof -ti:30XX -sTCP:LISTEN` first); stop every server you start before the task ends.
- Tests: `NODE_OPTIONS=--no-experimental-webstorage npx vitest run <path>` (Node 25 breaks jsdom localStorage without the flag). Never `pkill -f vitest`. Real logic in tests; mocks only at network / third-party edges (Supabase client, Whop, Resend, `fetch`).
- Migrations: a file in `supabase/migrations/`, applied by the owner (or on his word) through the Supabase SQL editor, never `supabase db push`. Each comes with a `supabase/checks/*.sql` that runs inside `begin; … rollback;`.
- `FUNNEL_V3` = `off` | `preview` | `on`; `/?funnel=v3` opts a browser in under `preview` (cookie `funnel_v3=1`, 30 days, readable by script). With v3 off, every page renders exactly as today.
- Copy is the spec's, verbatim. "Test" for actions and objects; "simulated" only as a descriptor; no "Simulate"/"simulate" in any new string. Buttons: the landing's stay as they are (hero/close/plan cards `priceWords().headerAction` = "Try for $1", top bar `barAction` = "Try Attila for $1"), locked "Build my audience for $1", step 1 "Continue", step 2 is Whop's own button (D1).
- The checkout is white (light tokens, `WHITE_SHEET`); the app and the pre-pay screens are dark. No accent colour on buttons; coral only for "who left" in the Example ring (`--color-below`).
- Trial: `TRIAL.days` = 3; reminder date = today + (`TRIAL.days` − 1), charge date = today + `TRIAL.days`.
- Proof on the locked screen: only the labelled Example and the Sierra pair (`FLOP_TO_VIRAL`), "Built on 10,283,914 analyzed videos" (`count(SCALE.dataset)`). No review slot, no testimonial, no persona account.
- Nothing before payment waits on the network; nothing is created on page load (crawlers and prefetch create no users or rows).
- Phone frames: never `h-screen` on a frame (`min-h-dvh` as `/start` does). Inputs ≥ 16 px (17 px `FIELD_INPUT`).

## File structure

| File | Responsibility |
|---|---|
| `src/lib/funnel-next/switch.ts` (modify) | v2 and v3 switch logic, pure; v2 yields to v3 |
| `src/lib/funnel-next/proxy-cookie.ts` (modify) | sets/clears both cookies |
| `src/lib/funnel-next/server-switch.ts` (modify) | `isFunnelOn()` (v2, yields), `isFunnelV3On()` |
| `src/lib/funnel-next/use-funnel-on.ts` (modify) | `useFunnelOn()` (v2, yields), `useFunnelV3On()` |
| `supabase/migrations/20261210120000_funnel_v3_leads.sql` | `funnel_leads`, `trial_reminder_sent_at`, two claim functions |
| `supabase/checks/20261210_funnel_v3_leads_check.sql` | proves the migration (rolled back) |
| `src/lib/funnel-v3/lead.ts` | `FunnelLeadRow`, `readLead` |
| `src/lib/funnel-v3/lead-input.ts` | `parseLeadPatch` (validation of the lead route's body) |
| `src/lib/funnel-v3/answers.ts` | the browser's kept answers (`attila.funnel.v3`) |
| `src/lib/funnel-v3/steps.ts` | step resolver, address helpers |
| `src/lib/funnel-v3/words.ts` | `V3_WORDS`, price words |
| `src/lib/funnel-v3/timeline.ts` | the dated trial timeline |
| `src/lib/funnel-v3/events.ts` | `FunnelV3Step`, `trackStep` |
| `src/lib/funnel-v3/return.ts` | `FUNNEL_V3_RETURN_PATH` |
| `src/lib/funnel-v3/on-trial-started.ts` | the webhook's hook |
| `src/lib/funnel-v3/mail-words.ts` | the two mails' words |
| `src/lib/funnel-v3/abandoned-mail.ts`, `trial-reminder.ts`, `cron-jobs.ts` | cron jobs |
| `src/lib/analytics/server-event.ts` | `recordServerEvent` |
| `src/lib/email/send.ts`, `layout.ts`, `unsubscribe.ts` | Resend sender, HTML/text layout, unsubscribe tokens |
| `src/app/api/funnel/lead/route.ts` | `POST` the lead |
| `src/app/api/cron/funnel-mail/route.ts` | the 15-minute cron |
| `src/app/api/email/unsubscribe/route.ts` | `GET`/`POST` unsubscribe |
| `src/components/checkout/whop-checkout.tsx` | Whop's element, white sheet constants (moved from the modal) |
| `src/components/funnel-v3/*` | the flow, header, goal, account, locked, example, checkout sheet, prepared hook |
| `src/app/(funnel)/start/page.tsx` (modify) | renders the v3 flow when v3 is on |
| `src/app/api/whop/checkout/route.ts` (modify) | `funnel: "v3"` return; lead email in metadata |
| `src/app/api/webhooks/whop/route.ts` (modify) | calls `onTrialStarted` |
| `src/lib/analytics/funnel-events.ts` (modify) | `funnel_step`, `trial_started` |
| `e2e/funnel-v3.spec.ts` + `e2e/playwright.config.ts` (modify) | the flow in a real browser |

---

### Task 1: The `FUNNEL_V3` switch (v2 yields to v3)

**Files:**
- Modify: `src/lib/funnel-next/switch.ts`, `src/lib/funnel-next/proxy-cookie.ts`, `src/lib/funnel-next/server-switch.ts`, `src/lib/funnel-next/use-funnel-on.ts`
- Test: `src/lib/funnel-next/__tests__/switch.test.ts`, `src/lib/funnel-next/__tests__/proxy-cookie.test.ts`

**Interfaces:**
- Produces: `FUNNEL_V3_COOKIE = "funnel_v3"`, `FUNNEL_V3_PREVIEW_PARAM = "v3"`, `cookieSaysV3On(cookie: string): boolean`, `funnelV3OnInRequest(cookieHeader: string | null, mode?: FunnelMode): boolean`, `isFunnelV3On(): Promise<boolean>`, `useFunnelV3On(): boolean | null`. `cookieAction(mode, param, cookieValue, previewParam = FUNNEL_PREVIEW_PARAM)`. v2's `cookieSaysOn`, `funnelOnInRequest`, `isFunnelOn`, `useFunnelOn` answer false whenever v3 is on.

- [ ] **Step 1: Write the failing tests** (append to `switch.test.ts`)

```ts
import { FUNNEL_V3_COOKIE, cookieSaysV3On, funnelV3OnInRequest } from "../switch";

describe("v3", () => {
  it("preview sets the v3 cookie only for ?funnel=v3", () => {
    expect(cookieAction("preview", "v3", undefined, "v3")).toBe("set");
    expect(cookieAction("preview", "v2", undefined, "v3")).toBe("keep");
  });
  it("reads the v3 cookie", () => {
    expect(cookieSaysV3On(`a=1; ${FUNNEL_V3_COOKIE}=1`)).toBe(true);
    expect(cookieSaysV3On(`${FUNNEL_V3_COOKIE}=0`)).toBe(false);
    expect(cookieSaysV3On("funnel_v2=1")).toBe(false);
  });
  it("answers a request from its header and mode", () => {
    expect(funnelV3OnInRequest(null, "on")).toBe(true);
    expect(funnelV3OnInRequest(`${FUNNEL_V3_COOKIE}=1`, "preview")).toBe(true);
    expect(funnelV3OnInRequest(null, "preview")).toBe(false);
    expect(funnelV3OnInRequest(`${FUNNEL_V3_COOKIE}=1`, "off")).toBe(false);
  });
  it("v2 yields to v3 in the browser", () => {
    expect(cookieSaysOn(`${FUNNEL_COOKIE}=1`)).toBe(true);
    expect(cookieSaysOn(`${FUNNEL_COOKIE}=1; ${FUNNEL_V3_COOKIE}=1`)).toBe(false);
  });
  it("v2 yields to v3 in a request", () => {
    expect(funnelOnInRequest("on", `${FUNNEL_V3_COOKIE}=1`, "preview")).toBe(false);
    expect(funnelOnInRequest("on", null, "on")).toBe(false);
    expect(funnelOnInRequest("on", null, "off")).toBe(true);
  });
});
```

Append to `proxy-cookie.test.ts`:

```ts
describe("applyFunnelCookie, v3", () => {
  it("preview: /?funnel=v3 sets funnel_v3, not funnel_v2", () => {
    vi.stubEnv("FUNNEL_V2", "preview");
    vi.stubEnv("FUNNEL_V3", "preview");
    const res = applyFunnelCookie(at("/?funnel=v3"), NextResponse.next());
    expect(res.cookies.get("funnel_v3")?.value).toBe("1");
    expect(res.cookies.get("funnel_v2")).toBeUndefined();
  });
  it("off: an old v3 cookie is cleared; v2 untouched", () => {
    vi.stubEnv("FUNNEL_V2", "on");
    vi.stubEnv("FUNNEL_V3", "off");
    const res = applyFunnelCookie(at("/", "funnel_v2=1; funnel_v3=1"), NextResponse.next());
    expect(res.cookies.get("funnel_v3")?.value).toBe("");
    expect(res.cookies.get("funnel_v2")).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** (`FUNNEL_V3_COOKIE` is not exported)

Run: `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-next/__tests__/switch.test.ts src/lib/funnel-next/__tests__/proxy-cookie.test.ts`

- [ ] **Step 3: Implement**

In `switch.ts`, keep every existing export and add:

```ts
export const FUNNEL_V3_COOKIE = "funnel_v3";
/** `/?funnel=v3` opts a browser in while FUNNEL_V3 is `preview`. */
export const FUNNEL_V3_PREVIEW_PARAM = "v3";

/** `previewParam`: which `?funnel=` value opts in (v2's by default). */
export function cookieAction(
  mode: FunnelMode,
  param: string | null,
  cookieValue: string | undefined,
  previewParam: string = FUNNEL_PREVIEW_PARAM,
): "set" | "clear" | "keep" {
  if (mode === "off") return cookieValue !== undefined ? "clear" : "keep";
  if (mode === "on") return cookieValue === "1" ? "keep" : "set";
  return param === previewParam && cookieValue !== "1" ? "set" : "keep";
}

const ON_V3 = new RegExp(`(?:^|;\\s*)${FUNNEL_V3_COOKIE}=1(?:;|$)`);

export function cookieSaysV3On(cookie: string): boolean {
  return ON_V3.test(cookie);
}

/** v3's answer for a route handler. `mode` defaults to the server's FUNNEL_V3. */
export function funnelV3OnInRequest(cookieHeader: string | null, mode: FunnelMode = funnelModeOf(process.env.FUNNEL_V3)): boolean {
  return funnelOnFor(mode, cookieSaysV3On(cookieHeader ?? "") ? "1" : undefined);
}
```

Change v2's browser and request answers so v3 wins:

```ts
/** The browser's v2 answer: its cookie, unless v3 is on (v3 replaces the handle-first funnel). */
export function cookieSaysOn(cookie: string): boolean {
  return ON.test(cookie) && !cookieSaysV3On(cookie);
}

/** A route handler's v2 answer; false whenever v3 is on for the request. */
export function funnelOnInRequest(
  mode: FunnelMode,
  cookieHeader: string | null,
  v3Mode: FunnelMode = funnelModeOf(process.env.FUNNEL_V3),
): boolean {
  if (funnelV3OnInRequest(cookieHeader, v3Mode)) return false;
  return funnelOnFor(mode, ON.test(cookieHeader ?? "") ? "1" : undefined);
}
```

`proxy-cookie.ts`: apply both flags.

```ts
import type { NextRequest, NextResponse } from "next/server";
import {
  FUNNEL_COOKIE,
  FUNNEL_COOKIE_MAX_AGE,
  FUNNEL_PREVIEW_PARAM,
  FUNNEL_V3_COOKIE,
  FUNNEL_V3_PREVIEW_PARAM,
  cookieAction,
  funnelModeOf,
} from "./switch";

const FLAGS = [
  { env: "FUNNEL_V2", cookie: FUNNEL_COOKIE, param: FUNNEL_PREVIEW_PARAM },
  { env: "FUNNEL_V3", cookie: FUNNEL_V3_COOKIE, param: FUNNEL_V3_PREVIEW_PARAM },
] as const;

/** Sets or clears `funnel_v2` and `funnel_v3` on whatever response the proxy built. */
export function applyFunnelCookie(request: NextRequest, response: NextResponse): NextResponse {
  for (const flag of FLAGS) {
    const action = cookieAction(
      funnelModeOf(process.env[flag.env]),
      request.nextUrl.searchParams.get("funnel"),
      request.cookies.get(flag.cookie)?.value,
      flag.param,
    );
    if (action === "set") {
      response.cookies.set({ name: flag.cookie, value: "1", path: "/", sameSite: "lax", secure: true, httpOnly: false, maxAge: FUNNEL_COOKIE_MAX_AGE });
    } else if (action === "clear") {
      response.cookies.set({ name: flag.cookie, value: "", path: "/", maxAge: 0 });
    }
  }
  return response;
}
```

`server-switch.ts`:

```ts
import "server-only";
import { cookies } from "next/headers";
import { FUNNEL_COOKIE, FUNNEL_V3_COOKIE, funnelModeOf, funnelOnFor } from "./switch";

export async function isFunnelV3On(): Promise<boolean> {
  const store = await cookies();
  return funnelOnFor(funnelModeOf(process.env.FUNNEL_V3), store.get(FUNNEL_V3_COOKIE)?.value);
}

/** The handle-first funnel (v2); off whenever v3 is on. */
export async function isFunnelOn(): Promise<boolean> {
  if (await isFunnelV3On()) return false;
  const store = await cookies();
  return funnelOnFor(funnelModeOf(process.env.FUNNEL_V2), store.get(FUNNEL_COOKIE)?.value);
}
```

`use-funnel-on.ts`: keep `useFunnelOn` (it calls `cookieSaysOn`, which now yields) and add:

```ts
import { cookieSaysOn, cookieSaysV3On } from "./switch";

/** v3 on / off once the page runs; null while server-rendering. */
export function useFunnelV3On(): boolean | null {
  return useSyncExternalStore<boolean | null>(stay, () => cookieSaysV3On(document.cookie), () => null);
}
```

- [ ] **Step 4: Run the tests, expect PASS** (same command; the existing v2 cases must stay green)

- [ ] **Step 5: Check the callers still type** — `npx tsc --noEmit -p .` (the calibrate route and the state route call `funnelOnInRequest(mode, header)`; the new third argument has a default).

- [ ] **Step 6: Commit**

```bash
git add src/lib/funnel-next/switch.ts src/lib/funnel-next/proxy-cookie.ts src/lib/funnel-next/server-switch.ts src/lib/funnel-next/use-funnel-on.ts src/lib/funnel-next/__tests__/switch.test.ts src/lib/funnel-next/__tests__/proxy-cookie.test.ts
git commit -m "feat(funnel-v3): FUNNEL_V3 switch; the handle-first funnel yields to it"
```

---

### Task 2: `funnel_leads`, the reminder column, the claim functions

**Files:**
- Create: `supabase/migrations/20261210120000_funnel_v3_leads.sql`, `supabase/checks/20261210_funnel_v3_leads_check.sql`, `src/lib/funnel-v3/lead.ts`
- Modify: `src/types/database.types.ts` (add the table, the column, the two functions in the `public` schema's `Tables` / `Functions`, same shape as `funnel_events`)
- Test: `src/lib/funnel-v3/__tests__/lead.test.ts`

**Interfaces:**
- Produces: table `public.funnel_leads`; `user_subscriptions.trial_reminder_sent_at`; SQL `claim_abandoned_mails(p_before timestamptz, p_limit int) returns setof funnel_leads`; SQL `claim_trial_reminders(p_now timestamptz, p_limit int) returns table(user_id uuid, trial_ends_at timestamptz, virtuna_tier text, email text)`; TS `FunnelLeadRow`, `readLead(db, userId): Promise<FunnelLeadRow | null>` (throws on a read error).

- [ ] **Step 1: Write the migration**

```sql
-- Funnel v3 (spec docs/superpowers/specs/2026-12-10-funnel-v3-checkout-design.md): the answers and the email the
-- browser alone held before, so the server can build after payment (part 2) and send the two mails.

create table if not exists public.funnel_leads (
  user_id uuid primary key references auth.users (id) on delete cascade,
  goal text check (goal in ('grow', 'sell')),
  platform text check (platform in ('tiktok', 'instagram')),
  handle text check (handle ~ '^[a-z0-9._]{1,50}$'),
  no_account boolean not null default false,
  email text check (email is null or (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  email_at timestamptz,
  funnel_session_id uuid,
  paid_at timestamptz,
  abandoned_mail_at timestamptz,
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.funnel_leads enable row level security;
drop policy if exists "funnel_leads: own row" on public.funnel_leads;
create policy "funnel_leads: own row" on public.funnel_leads for select to authenticated using (user_id = auth.uid());
-- No insert/update/delete policy: only the server (service role) writes.
revoke insert, update, delete, truncate on public.funnel_leads from anon, authenticated;

create index if not exists funnel_leads_abandoned_due_idx on public.funnel_leads (email_at)
  where email is not null and paid_at is null and abandoned_mail_at is null and unsubscribed_at is null;

alter table public.user_subscriptions add column if not exists trial_reminder_sent_at timestamptz;

-- The abandoned-checkout mail: picks the due rows and stamps them in one statement, so two cron runs never take the
-- same row. Paying rule = payingRow (src/lib/billing/free-build.ts).
create or replace function public.claim_abandoned_mails(p_before timestamptz, p_limit int)
returns setof public.funnel_leads
language sql
security definer
set search_path = public
as $$
  update public.funnel_leads l
     set abandoned_mail_at = now()
   where l.user_id in (
     select f.user_id
       from public.funnel_leads f
      where f.email is not null
        and f.email_at <= p_before
        and f.paid_at is null
        and f.abandoned_mail_at is null
        and f.unsubscribed_at is null
        and not exists (
          select 1 from public.user_subscriptions s
           where s.user_id = f.user_id
             and (s.virtuna_tier in ('starter', 'pro', 'studio')
                  or (s.trial_started_at <= now() and s.trial_ends_at > now()))
        )
      order by f.email_at
      limit p_limit
      for update skip locked
   )
  returning l.*;
$$;

-- The trial reminder (every $1 trial): due within 24 h, not sent. The address: the confirmed account email, else the
-- funnel's, else Whop's buyer email.
create or replace function public.claim_trial_reminders(p_now timestamptz, p_limit int)
returns table (user_id uuid, trial_ends_at timestamptz, virtuna_tier text, email text)
language sql
security definer
set search_path = public
as $$
  with due as (
    select s.user_id
      from public.user_subscriptions s
     where s.trial_ends_at > p_now
       and s.trial_ends_at <= p_now + interval '24 hours'
       and s.trial_started_at <= p_now
       and s.trial_reminder_sent_at is null
     order by s.trial_ends_at
     limit p_limit
     for update skip locked
  ), stamped as (
    update public.user_subscriptions s
       set trial_reminder_sent_at = p_now
      from due
     where s.user_id = due.user_id
    returning s.user_id, s.trial_ends_at, s.virtuna_tier, s.whop_email
  )
  select st.user_id, st.trial_ends_at, st.virtuna_tier,
         coalesce(
           (select u.email from auth.users u where u.id = st.user_id and u.email_confirmed_at is not null and u.email is not null),
           (select l.email from public.funnel_leads l where l.user_id = st.user_id and l.unsubscribed_at is null),
           st.whop_email
         ) as email
    from stamped st;
$$;

revoke execute on function public.claim_abandoned_mails(timestamptz, int) from public, anon, authenticated;
revoke execute on function public.claim_trial_reminders(timestamptz, int) from public, anon, authenticated;
```

- [ ] **Step 2: Write the check** (`supabase/checks/20261210_funnel_v3_leads_check.sql`)

```sql
-- Proves 20261210120000_funnel_v3_leads.sql on the real schema. Everything is rolled back.
begin;

insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at, email_confirmed_at)
values
  ('00000000-0000-4000-8000-00000000f301', 'authenticated', 'authenticated', null, true, now(), now(), null),
  ('00000000-0000-4000-8000-00000000f302', 'authenticated', 'authenticated', null, true, now(), now(), null),
  ('00000000-0000-4000-8000-00000000f303', 'authenticated', 'authenticated', 'kept@example.com', false, now(), now(), now());

insert into public.funnel_leads (user_id, goal, platform, handle, email, email_at)
values
  ('00000000-0000-4000-8000-00000000f301', 'grow', 'tiktok', 'sierra', 'a@example.com', now() - interval '2 hours'),
  ('00000000-0000-4000-8000-00000000f302', 'sell', 'instagram', 'bo', 'b@example.com', now() - interval '10 minutes');

insert into public.user_subscriptions (user_id, virtuna_tier, status, is_trial, trial_started_at, trial_ends_at)
values ('00000000-0000-4000-8000-00000000f303', 'starter', 'active', true, now() - interval '50 hours', now() + interval '22 hours');

do $$
declare n int;
begin
  select count(*) into n from public.claim_abandoned_mails(now() - interval '60 minutes', 10);
  assert n = 1, 'only the lead whose email is over an hour old is due';
  select count(*) into n from public.claim_abandoned_mails(now() - interval '60 minutes', 10);
  assert n = 0, 'a claimed row is never claimed twice';
  assert (select email from public.claim_trial_reminders(now(), 10)) = 'kept@example.com', 'the confirmed account email first';
  select count(*) into n from public.claim_trial_reminders(now(), 10);
  assert n = 0, 'a reminder is claimed once';
end $$;

-- RLS: an anonymous user reads only their own row and cannot write.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-00000000f301","role":"authenticated"}';
do $$
declare n int;
begin
  select count(*) into n from public.funnel_leads;
  assert n = 1, 'one own row visible';
  begin
    update public.funnel_leads set paid_at = now();
    assert false, 'authenticated must not update';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
```

- [ ] **Step 3: Write the failing test for `readLead`** (`src/lib/funnel-v3/__tests__/lead.test.ts`)

```ts
import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { readLead } from "../lead";

/** A one-table stub: answers what a `maybeSingle()` on funnel_leads would. */
function db(answer: { data: unknown; error: { message: string } | null }, seen: string[] = []) {
  return {
    from: (table: string) => {
      seen.push(table);
      const q = { select: () => q, eq: (_c: string, v: string) => (seen.push(v), q), maybeSingle: async () => answer };
      return q;
    },
  } as unknown as SupabaseClient;
}

describe("readLead", () => {
  it("reads the user's row", async () => {
    const seen: string[] = [];
    const row = { user_id: "u1", goal: "grow", platform: "tiktok", handle: "sierra", no_account: false };
    expect(await readLead(db({ data: row, error: null }, seen), "u1")).toEqual(row);
    expect(seen).toEqual(["funnel_leads", "u1"]);
  });
  it("answers null when there is none", async () => {
    expect(await readLead(db({ data: null, error: null }), "u1")).toBeNull();
  });
  it("throws on a read error (never a confident 'none')", async () => {
    await expect(readLead(db({ data: null, error: { message: "down" } }), "u1")).rejects.toThrow("down");
  });
});
```

- [ ] **Step 4: Run it, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/lead.test.ts`

- [ ] **Step 5: Implement `src/lib/funnel-v3/lead.ts`**

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

/** A `public.funnel_leads` row (migration 20261210120000). Part 2 adds its build and mail columns. */
export interface FunnelLeadRow {
  user_id: string;
  goal: "grow" | "sell" | null;
  platform: "tiktok" | "instagram" | null;
  handle: string | null;
  no_account: boolean;
  email: string | null;
  email_at: string | null;
  funnel_session_id: string | null;
  paid_at: string | null;
  abandoned_mail_at: string | null;
  unsubscribed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** The user's lead, or null. A read error throws: a caller must never act on a "none" it did not read. */
export async function readLead(db: SupabaseClient, userId: string): Promise<FunnelLeadRow | null> {
  const { data, error } = await db.from("funnel_leads").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`funnel_leads read failed: ${error.message}`);
  return (data as FunnelLeadRow | null) ?? null;
}
```

- [ ] **Step 6: Add the types** to `src/types/database.types.ts`: a `funnel_leads` entry under `public.Tables` (Row / Insert / Update with the columns above, `Relationships: []`), `trial_reminder_sent_at: string | null` on `user_subscriptions` Row/Insert/Update, and the two functions under `public.Functions` (`Args` and `Returns` as declared). Match the file's existing formatting.

- [ ] **Step 7: Run the test (PASS) and `npx tsc --noEmit -p .`**

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/20261210120000_funnel_v3_leads.sql supabase/checks/20261210_funnel_v3_leads_check.sql src/lib/funnel-v3/lead.ts src/lib/funnel-v3/__tests__/lead.test.ts src/types/database.types.ts
git commit -m "feat(funnel-v3): funnel_leads, the trial reminder stamp and their claim functions"
```

- [ ] **Step 9: Owner gate (not a code step).** The migration and the check are applied in the Supabase SQL editor on the owner's word, check first (it must end with no assertion error), then the migration. Record the date in the plan's progress notes.

---

### Task 3: The browser's answers and the step resolver

**Files:**
- Create: `src/lib/funnel-v3/answers.ts`, `src/lib/funnel-v3/steps.ts`
- Test: `src/lib/funnel-v3/__tests__/answers.test.ts`, `src/lib/funnel-v3/__tests__/steps.test.ts`

**Interfaces:**
- Produces:
  - `FUNNEL_V3_ANSWERS_KEY = "attila.funnel.v3"`; `interface FunnelV3Answers { userId?: string; goal?: "grow" | "sell"; platform?: "tiktok" | "instagram"; handle?: string; noAccount?: true; email?: string }`; `readV3Answers(store): FunnelV3Answers`; `writeV3Answers(store, patch): FunnelV3Answers` (an `undefined` value removes a key; another `userId` starts clean); `clearV3Answers(store)`.
  - `type V3Step = "goal" | "account" | "locked"`; `type V3Pay = "email" | "card" | null`; `V3_STEPS`; `firstOpenStep(a)`; `resolveStep(requested: V3Step | null, a): V3Step`; `resolvePay(requested: V3Pay, step: V3Step, a): V3Pay`; `previousStep(step): V3Step | null`; `stepParamOf(v: string | null): V3Step | null`; `payParamOf(v: string | null): V3Pay`; `v3Href(step: V3Step, pay?: V3Pay, extra?: Record<string, string>): string`; `filledOf(step: V3Step): 1 | 2 | 3`.

- [ ] **Step 1: Write the failing tests**

`steps.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { filledOf, firstOpenStep, payParamOf, previousStep, resolvePay, resolveStep, stepParamOf, v3Href } from "../steps";

describe("steps", () => {
  it("opens at the first unanswered question", () => {
    expect(firstOpenStep({})).toBe("goal");
    expect(firstOpenStep({ goal: "grow" })).toBe("account");
    expect(firstOpenStep({ goal: "grow", handle: "sierra", platform: "tiktok" })).toBe("locked");
    expect(firstOpenStep({ goal: "sell", noAccount: true })).toBe("locked");
  });
  it("never opens past the first unanswered question", () => {
    expect(resolveStep("locked", { goal: "grow" })).toBe("account");
    expect(resolveStep("goal", { goal: "grow", noAccount: true })).toBe("goal");
    expect(resolveStep(null, { goal: "grow", noAccount: true })).toBe("locked");
  });
  it("the sheet only on the locked screen, and the card step only with an email", () => {
    expect(resolvePay("email", "account", {})).toBeNull();
    expect(resolvePay("card", "locked", { goal: "grow", noAccount: true })).toBe("email");
    expect(resolvePay("card", "locked", { goal: "grow", noAccount: true, email: "a@b.co" })).toBe("card");
    expect(resolvePay(null, "locked", {})).toBeNull();
  });
  it("reads and writes the address", () => {
    expect(stepParamOf("account")).toBe("account");
    expect(stepParamOf("platform")).toBeNull();
    expect(payParamOf("card")).toBe("card");
    expect(payParamOf("x")).toBeNull();
    expect(v3Href("locked", "email")).toBe("/start?step=locked&pay=email");
    expect(v3Href("goal")).toBe("/start?step=goal");
    expect(v3Href("locked", null, { payment: "failed" })).toBe("/start?step=locked&payment=failed");
  });
  it("Back and the header's segments", () => {
    expect(previousStep("goal")).toBeNull();
    expect(previousStep("locked")).toBe("account");
    expect([filledOf("goal"), filledOf("account"), filledOf("locked")]).toEqual([1, 2, 3]);
  });
});
```

`answers.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { FUNNEL_V3_ANSWERS_KEY, clearV3Answers, readV3Answers, writeV3Answers } from "../answers";

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}
const U1 = "00000000-0000-4000-8000-000000000001";
const U2 = "00000000-0000-4000-8000-000000000002";

describe("v3 answers", () => {
  it("keeps only valid answers", () => {
    const s = memory();
    s.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify({ goal: "grow", platform: "x", handle: "Bad Handle", email: "no", userId: "nope" }));
    expect(readV3Answers(s)).toEqual({ goal: "grow" });
  });
  it("merges a patch; undefined removes", () => {
    const s = memory();
    writeV3Answers(s, { goal: "sell", handle: "sierra", platform: "tiktok" });
    expect(writeV3Answers(s, { handle: undefined, noAccount: true })).toEqual({ goal: "sell", platform: "tiktok", noAccount: true });
  });
  it("another user's answers start clean; the first id adopts anonymous ones", () => {
    const s = memory();
    writeV3Answers(s, { goal: "grow" });
    expect(writeV3Answers(s, { userId: U1 })).toEqual({ goal: "grow", userId: U1 });
    expect(writeV3Answers(s, { userId: U2, goal: "sell" })).toEqual({ goal: "sell", userId: U2 });
  });
  it("lower-cases and trims the email", () => {
    const s = memory();
    expect(writeV3Answers(s, { email: "  Ana@Example.COM " }).email).toBe("ana@example.com");
  });
  it("clears", () => {
    const s = memory();
    writeV3Answers(s, { goal: "grow" });
    clearV3Answers(s);
    expect(readV3Answers(s)).toEqual({});
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/steps.test.ts src/lib/funnel-v3/__tests__/answers.test.ts`

- [ ] **Step 3: Implement `answers.ts`**

```ts
/** The v3 visitor's answers, kept in this browser across reloads and the Whop round-trip. */
export const FUNNEL_V3_ANSWERS_KEY = "attila.funnel.v3";

export interface FunnelV3Answers {
  /** Whose answers these are (the session's user): another user's are dropped. */
  userId?: string;
  goal?: "grow" | "sell";
  platform?: "tiktok" | "instagram";
  handle?: string;
  /** "I don't have an account yet". */
  noAccount?: true;
  email?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HANDLE = /^[a-z0-9._]{1,50}$/;
export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** The email rule of the checkout's step 1: trimmed, lower-cased, ≤ 254, one @ and a dot after it. */
export function cleanEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  return e.length <= 254 && EMAIL.test(e) ? e : null;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function clean(raw: unknown): FunnelV3Answers {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: FunnelV3Answers = {};
  if (typeof r.userId === "string" && UUID.test(r.userId)) out.userId = r.userId;
  if (r.goal === "grow" || r.goal === "sell") out.goal = r.goal;
  if (r.platform === "tiktok" || r.platform === "instagram") out.platform = r.platform;
  if (typeof r.handle === "string" && HANDLE.test(r.handle)) out.handle = r.handle;
  if (r.noAccount === true) out.noAccount = true;
  const email = cleanEmail(r.email);
  if (email) out.email = email;
  return out;
}

export function readV3Answers(store: Pick<Storage, "getItem"> | null): FunnelV3Answers {
  if (!store) return {};
  try {
    return clean(JSON.parse(store.getItem(FUNNEL_V3_ANSWERS_KEY) ?? "null"));
  } catch {
    return {};
  }
}

export function writeV3Answers(store: Store | null, patch: Partial<Record<keyof FunnelV3Answers, unknown>>): FunnelV3Answers {
  const kept = readV3Answers(store);
  const otherUser = typeof patch.userId === "string" && kept.userId !== undefined && kept.userId !== patch.userId;
  const merged: Record<string, unknown> = { ...(otherUser ? {} : kept) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete merged[k];
    else merged[k] = v;
  }
  if (patch.userId === undefined && kept.userId !== undefined && !otherUser) merged.userId = kept.userId;
  const next = clean(merged);
  try {
    store?.setItem(FUNNEL_V3_ANSWERS_KEY, JSON.stringify(next));
  } catch (e) {
    console.warn("[funnel-v3] answers not kept", e);
  }
  return next;
}

export function clearV3Answers(store: Pick<Storage, "removeItem"> | null): void {
  store?.removeItem(FUNNEL_V3_ANSWERS_KEY);
}
```

Note: `writeV3Answers(s, { handle: undefined })` removes `handle` because `undefined` deletes the key; a patch without `userId` keeps the kept one.

- [ ] **Step 4: Implement `steps.ts`**

```ts
import type { FunnelV3Answers } from "./answers";

export const V3_STEPS = ["goal", "account", "locked"] as const;
export type V3Step = (typeof V3_STEPS)[number];
export type V3Pay = "email" | "card" | null;

export function firstOpenStep(a: FunnelV3Answers): V3Step {
  if (!a.goal) return "goal";
  if (!a.handle && !a.noAccount) return "account";
  return "locked";
}

/** The step to show: the one asked for, never past the first unanswered question. */
export function resolveStep(requested: V3Step | null, a: FunnelV3Answers): V3Step {
  const open = firstOpenStep(a);
  if (requested === null) return open;
  return V3_STEPS.indexOf(requested) <= V3_STEPS.indexOf(open) ? requested : open;
}

/** The checkout sheet's step: only over the locked screen; the card step only once an email is kept. */
export function resolvePay(requested: V3Pay, step: V3Step, a: FunnelV3Answers): V3Pay {
  if (step !== "locked" || requested === null) return null;
  return requested === "card" && !a.email ? "email" : requested;
}

export function previousStep(step: V3Step): V3Step | null {
  const i = V3_STEPS.indexOf(step);
  return i > 0 ? V3_STEPS[i - 1]! : null;
}

export function stepParamOf(v: string | null): V3Step | null {
  return (V3_STEPS as readonly string[]).includes(v ?? "") ? (v as V3Step) : null;
}

export function payParamOf(v: string | null): V3Pay {
  return v === "email" || v === "card" ? v : null;
}

export function v3Href(step: V3Step, pay: V3Pay = null, extra: Record<string, string> = {}): string {
  const q = new URLSearchParams({ step });
  if (pay) q.set("pay", pay);
  for (const [k, v] of Object.entries(extra)) q.set(k, v);
  return `/start?${q.toString()}`;
}

/** The header's filled segments: one per screen of the three. */
export function filledOf(step: V3Step): 1 | 2 | 3 {
  return (V3_STEPS.indexOf(step) + 1) as 1 | 2 | 3;
}
```

- [ ] **Step 5: Run the tests, expect PASS**

- [ ] **Step 6: Commit**

```bash
git add src/lib/funnel-v3/answers.ts src/lib/funnel-v3/steps.ts src/lib/funnel-v3/__tests__/answers.test.ts src/lib/funnel-v3/__tests__/steps.test.ts
git commit -m "feat(funnel-v3): kept answers and the step resolver"
```

---

### Task 4: Words, price words and the dated timeline

**Files:**
- Create: `src/lib/funnel-v3/words.ts`, `src/lib/funnel-v3/timeline.ts`
- Test: `src/lib/funnel-v3/__tests__/words.test.ts`, `src/lib/funnel-v3/__tests__/timeline.test.ts`

**Interfaces:**
- Consumes: `TRIAL`, `getPlan`, `Plan`, `PaidPlanId` (`src/lib/pricing.ts`); `count`, `SCALE` (`src/components/marketing/attila/scale.ts`).
- Produces: `V3_WORDS` (every string below); `lockedPrice(plan: Plan, trialApplied: boolean): { button: string; line: string }`; `trialTimeline(now: Date, plan: Plan, noAccount: boolean, locale?: string): Array<{ when: string; title: string; line: string }>`; `addDays(d: Date, n: number): Date`.

- [ ] **Step 1: Write the failing tests**

`timeline.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { getPlan } from "@/lib/pricing";
import { addDays, trialTimeline } from "../timeline";

describe("trialTimeline", () => {
  const creator = getPlan("starter");
  it("today, the reminder on day 2, the charge on day 3", () => {
    const rows = trialTimeline(new Date("2026-12-10T15:00:00"), creator, false, "en-US");
    expect(rows.map((r) => r.when)).toEqual(["Today", "Dec 12", "Dec 13"]);
    expect(rows[0]).toMatchObject({ title: "Everything unlocked for $1", line: "Your 1,000 simulated viewers built and your latest post tested." });
    expect(rows[1]).toMatchObject({ title: "A reminder email", line: "The day before your trial ends." });
    expect(rows[2]).toMatchObject({ title: "Creator, $49/mo", line: "Only if you keep it. Cancel before and you pay nothing more." });
  });
  it("crosses a month end", () => {
    expect(trialTimeline(new Date("2026-12-30T10:00:00"), creator, false, "en-US").map((r) => r.when)).toEqual(["Today", "Jan 1", "Jan 2"]);
  });
  it("no account: the first video, not the latest post", () => {
    expect(trialTimeline(new Date("2026-12-10T10:00:00"), creator, true, "en-US")[0]!.line).toBe(
      "Your 1,000 simulated viewers built and your first video tested.",
    );
  });
  it("addDays keeps the wall-clock time", () => {
    expect(addDays(new Date("2026-03-28T12:00:00"), 2).getDate()).toBe(30);
  });
});
```

`words.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { getPlan } from "@/lib/pricing";
import { V3_WORDS, lockedPrice } from "../words";

const all = (o: unknown): string[] =>
  typeof o === "string" ? [o] : typeof o === "function" ? [] : o && typeof o === "object" ? Object.values(o).flatMap(all) : [];

describe("V3_WORDS", () => {
  it("never says Simulate as a verb or a name", () => {
    for (const s of all(V3_WORDS)) expect(s).not.toMatch(/\bsimulat(e|es|ing|ion)\b/i);
  });
  it("the buttons the owner approved", () => {
    expect(V3_WORDS.locked.button).toBe("Build my audience for $1");
    expect(V3_WORDS.checkout.continue).toBe("Continue");
    expect(V3_WORDS.locked.firstLine(true)).toBe("First Test: see your result");
  });
  it("price words: the trial, and a refused trial at the plan's price", () => {
    const creator = getPlan("starter");
    expect(lockedPrice(creator, true)).toEqual({ button: "Build my audience for $1", line: "3-day trial, then $49/mo. Cancel anytime." });
    expect(lockedPrice(creator, false)).toEqual({ button: "Get Creator for $49/mo", line: "Your account has used its $1 trial. Cancel anytime." });
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/words.test.ts src/lib/funnel-v3/__tests__/timeline.test.ts`

- [ ] **Step 3: Implement `words.ts`**

```ts
import { TRIAL, type Plan } from "@/lib/pricing";
import { count, SCALE } from "@/components/marketing/attila/scale";

/** Every word of part 1's screens (spec 2026-12-10, v6 prototype). */
export const V3_WORDS = {
  header: { back: "Back", label: "2 quick questions" },
  goal: {
    title: "What do you want from your next post?",
    line: "Attila sets up your first Test around it.",
    grow: { title: "More views", line: "Reach more people with every post." },
    sell: { title: "More sales", line: "Turn the people who watch into buyers." },
  },
  account: {
    title: "What's your account?",
    line: "Attila reads your public videos and builds 1,000 simulated viewers who watch like your audience.",
    tiktok: "TikTok",
    instagram: "Instagram",
    fieldLabel: "Your @",
    placeholder: "yourhandle",
    echo: (platform: string) => `${platform} · Attila reads your latest videos`,
    readOnly: "Read only. Attila never posts for you.",
    continue: "Continue",
    noAccount: "I don't have an account yet",
    invalid: "That doesn't look like a handle. Type it as it shows on your profile.",
  },
  locked: {
    title: "Your audience is ready to build",
    readyLine: (noAccount: boolean) => `1,000 simulated viewers, built from your ${noAccount ? "niche" : "videos"}.`,
    ringLabel: "1,000 viewers",
    setUp: "Set up for you",
    accountTitle: (handle: string | null) => (handle ? `@${handle}` : "Your niche"),
    accountLine: (platform: string | null) => (platform ? `Your account · ${platform}` : "Add it after you unlock"),
    goalLine: "Your goal",
    firstTitle: (named: boolean) => (named ? "Your latest post" : "Your first video"),
    firstLine: (named: boolean) => (named ? "First Test: see your result" : "First Test: add one after you unlock"),
    builtOn: `Built on ${count(SCALE.dataset)} analyzed videos`,
    button: "Build my audience for $1",
    preparing: "Getting your trial ready",
    failed: "Something went wrong on our side. Try again.",
    paymentFailed: "The payment didn't go through. Nothing was charged.",
    example: {
      label: "What a Test shows you",
      tag: "Example",
      desktopLine: "One video, played to 1,000 simulated viewers",
      at: "0:03",
      title: "A third have left by 0:03",
      line: "No food on screen yet, and fast scrollers don't wait.",
      fix: "Fix: open on the finished meal.",
    },
    pair: { title: "Same hook. Posted twice.", by: "on TikTok", first: "Posted first", again: "Posted again", views: (v: string) => `${v} views` },
  },
  checkout: {
    howTitle: "How your trial works",
    today: "Today",
    todayTitle: "Everything unlocked for $1",
    todayLine: (noAccount: boolean) => `Your 1,000 simulated viewers built and your ${noAccount ? "first video" : "latest post"} tested.`,
    reminderTitle: "A reminder email",
    reminderLine: "The day before your trial ends.",
    chargeTitle: (plan: Plan) => `${plan.name}, ${plan.price}${plan.priceSuffix}`,
    chargeLine: "Only if you keep it. Cancel before and you pay nothing more.",
    emailLabel: "Email",
    emailHelp: "Your login and the reminder go here.",
    continue: "Continue",
    cardTitle: "Start your trial",
    changeEmail: "Change email",
    secured: "Secured by Whop. Cancel anytime in Settings.",
    failed: "Checkout didn't open. Try again in a minute.",
    close: "Close",
  },
} as const;

/** The locked screen's button and line: the trial's, or the plan's when the prepared checkout refused the trial. */
export function lockedPrice(plan: Plan, trialApplied: boolean): { button: string; line: string } {
  if (trialApplied) return { button: V3_WORDS.locked.button, line: `${TRIAL.days}-day trial, then ${plan.price}${plan.priceSuffix}. Cancel anytime.` };
  return { button: `Get ${plan.name} for ${plan.price}${plan.priceSuffix}`, line: `Your account has used its ${TRIAL.price} trial. Cancel anytime.` };
}
```

- [ ] **Step 4: Implement `timeline.ts`**

```ts
import { TRIAL, type Plan } from "@/lib/pricing";
import { V3_WORDS } from "./words";

const W = V3_WORDS.checkout;

export function addDays(d: Date, n: number): Date {
  const out = new Date(d);
  out.setDate(out.getDate() + n);
  return out;
}

const day = (d: Date, locale?: string) => d.toLocaleDateString(locale, { month: "short", day: "numeric" });

/** Step 1's dated timeline: today, the reminder the day before the trial ends, the first charge. */
export function trialTimeline(now: Date, plan: Plan, noAccount: boolean, locale?: string) {
  return [
    { when: W.today, title: W.todayTitle, line: W.todayLine(noAccount) },
    { when: day(addDays(now, TRIAL.days - 1), locale), title: W.reminderTitle, line: W.reminderLine },
    { when: day(addDays(now, TRIAL.days), locale), title: W.chargeTitle(plan), line: W.chargeLine },
  ];
}
```

- [ ] **Step 5: Run the tests, expect PASS**

- [ ] **Step 6: Commit**

```bash
git add src/lib/funnel-v3/words.ts src/lib/funnel-v3/timeline.ts src/lib/funnel-v3/__tests__/words.test.ts src/lib/funnel-v3/__tests__/timeline.test.ts
git commit -m "feat(funnel-v3): words, price words and the dated trial timeline"
```

---

### Task 5: Events (`funnel_step`, `trial_started`) and the server recorder

**Files:**
- Modify: `src/lib/analytics/funnel-events.ts` (add `"funnel_step"` and `"trial_started"` to `FUNNEL_EVENTS`, after `checkout_paid`, each with a one-line comment)
- Create: `src/lib/funnel-v3/events.ts`, `src/lib/analytics/server-event.ts`
- Test: `src/lib/funnel-v3/__tests__/events.test.ts`, `src/lib/analytics/__tests__/server-event.test.ts`

**Interfaces:**
- Produces: `type FunnelV3Step = "goal" | "account" | "locked" | "checkout_email" | "checkout_card"` (part 2 widens it); `trackStep(step: FunnelV3Step, payload?: Record<string, unknown>): void`; `recordServerEvent(db, e: { event: FunnelEvent; sessionId: string | null; userId: string; payload?: Record<string, unknown> }): Promise<void>` (never throws).

- [ ] **Step 1: Write the failing tests**

`events.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";

const track = vi.fn();
vi.mock("@/lib/analytics/funnel-events", async (orig) => ({ ...(await orig<object>()), track }));

import { trackStep } from "../events";

describe("trackStep", () => {
  it("records funnel_step with the flow and the answers, never the handle or email", () => {
    trackStep("locked", { goal: "grow", platform: "tiktok", noAccount: false, handle: "sierra", email: "a@b.co" } as Record<string, unknown>);
    expect(track).toHaveBeenCalledWith("funnel_step", { step: "locked", flow: "v3", goal: "grow", platform: "tiktok", noAccount: false });
  });
});
```

`server-event.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordServerEvent } from "../server-event";

function db(result: { error: { message: string } | null } | Error) {
  const inserted: unknown[] = [];
  const client = {
    from: (t: string) => ({
      insert: async (row: unknown) => {
        inserted.push([t, row]);
        if (result instanceof Error) throw result;
        return result;
      },
    }),
  } as unknown as SupabaseClient;
  return { client, inserted };
}

describe("recordServerEvent", () => {
  it("writes the row with the browser's session id", async () => {
    const { client, inserted } = db({ error: null });
    await recordServerEvent(client, { event: "trial_started", sessionId: "11111111-1111-4111-8111-111111111111", userId: "u1", payload: { flow: "v3" } });
    expect(inserted).toEqual([
      ["funnel_events", { event: "trial_started", session_id: "11111111-1111-4111-8111-111111111111", user_id: "u1", payload: { flow: "v3" }, origin: "server", path: null }],
    ]);
  });
  it("mints a session id when none is known", async () => {
    const { client, inserted } = db({ error: null });
    await recordServerEvent(client, { event: "trial_started", sessionId: null, userId: "u1" });
    expect((inserted[0] as [string, { session_id: string }])[1].session_id).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("never throws", async () => {
    const warn = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(recordServerEvent(db(new Error("down")).client, { event: "trial_started", sessionId: null, userId: "u1" })).resolves.toBeUndefined();
    await expect(recordServerEvent(db({ error: { message: "rls" } }).client, { event: "trial_started", sessionId: null, userId: "u1" })).resolves.toBeUndefined();
    warn.mockRestore();
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/events.test.ts src/lib/analytics/__tests__/server-event.test.ts`

- [ ] **Step 3: Implement**

In `funnel-events.ts` add to `FUNNEL_EVENTS` after `"checkout_paid"`:

```ts
  // funnel v3 (2026-12-10): one step per screen, `{ step, flow: "v3", ...answers }`; never a handle or an email
  "funnel_step",
  // funnel v3: the webhook's trial grant, recorded by the server with the browser's session id (the paid count that
  // does not depend on the page)
  "trial_started",
```

`src/lib/funnel-v3/events.ts`:

```ts
import { track } from "@/lib/analytics/funnel-events";

/** Part 1's screens. Part 2 widens this union with its own. */
export type FunnelV3Step = "goal" | "account" | "locked" | "checkout_email" | "checkout_card";

const KEPT = ["goal", "platform", "noAccount", "trialApplied", "notice"] as const;

/** One `funnel_step` per screen shown. Only the named answers travel: never the handle or the email. */
export function trackStep(step: FunnelV3Step, payload: Record<string, unknown> = {}): void {
  const kept: Record<string, unknown> = {};
  for (const k of KEPT) if (payload[k] !== undefined) kept[k] = payload[k];
  track("funnel_step", { step, flow: "v3", ...kept });
}
```

`src/lib/analytics/server-event.ts`:

```ts
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { FunnelEvent } from "./funnel-events";

/** A funnel event the server records (no browser involved). Never throws: analytics never fails a webhook. */
export async function recordServerEvent(
  db: SupabaseClient,
  e: { event: FunnelEvent; sessionId: string | null; userId: string; payload?: Record<string, unknown> },
): Promise<void> {
  try {
    const { error } = await db.from("funnel_events").insert({
      event: e.event,
      session_id: e.sessionId ?? randomUUID(),
      user_id: e.userId,
      payload: e.payload ?? {},
      origin: "server",
      path: null,
    });
    if (error) console.error("[funnel] server event not recorded", e.event, error.message);
  } catch (err) {
    console.error("[funnel] server event not recorded", e.event, err);
  }
}
```

- [ ] **Step 4: Run the tests, expect PASS**; also run `src/lib/analytics/__tests__` whole (the event list has tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/analytics/funnel-events.ts src/lib/funnel-v3/events.ts src/lib/analytics/server-event.ts src/lib/funnel-v3/__tests__/events.test.ts src/lib/analytics/__tests__/server-event.test.ts
git commit -m "feat(funnel-v3): funnel_step and trial_started events, a server recorder"
```

---

### Task 6: `POST /api/funnel/lead`

**Files:**
- Create: `src/lib/funnel-v3/lead-input.ts`, `src/app/api/funnel/lead/route.ts`
- Modify: `src/lib/http/rate-limit.ts` (add `"funnel-lead": 30` to `ROUTE_MAX`)
- Test: `src/lib/funnel-v3/__tests__/lead-input.test.ts`, `src/app/api/funnel/lead/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `readHandle` (`src/lib/funnel-next/handle.ts`), `cleanEmail` (Task 3), `rateLimitGuard`, `createClient` (server), `createServiceClient`.
- Produces: `parseLeadPatch(body: unknown): { ok: true; patch: LeadPatch } | { ok: false; error: string }` where `LeadPatch = { goal?: "grow" | "sell"; platform?: "tiktok" | "instagram"; handle?: string | null; no_account?: boolean; email?: string; funnel_session_id?: string }`; route `POST /api/funnel/lead` → 204 / 400 / 401 / 429 / 500.

- [ ] **Step 1: Write the failing tests**

`lead-input.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseLeadPatch } from "../lead-input";

describe("parseLeadPatch", () => {
  it("reads the answers", () => {
    expect(parseLeadPatch({ goal: "grow", platform: "tiktok", handle: "@Sierra" })).toEqual({ ok: true, patch: { goal: "grow", platform: "tiktok", handle: "sierra", no_account: false } });
  });
  it("a pasted profile link names its platform", () => {
    expect(parseLeadPatch({ handle: "https://www.instagram.com/bo.cooks/" })).toEqual({ ok: true, patch: { platform: "instagram", handle: "bo.cooks", no_account: false } });
  });
  it("no account clears the handle", () => {
    expect(parseLeadPatch({ noAccount: true })).toEqual({ ok: true, patch: { no_account: true, handle: null } });
  });
  it("the email, trimmed and lower-cased", () => {
    expect(parseLeadPatch({ email: " A@B.co " })).toEqual({ ok: true, patch: { email: "a@b.co" } });
  });
  it("refuses what is not an answer", () => {
    expect(parseLeadPatch({ goal: "followers" }).ok).toBe(false);
    expect(parseLeadPatch({ handle: "not a handle!" }).ok).toBe(false);
    expect(parseLeadPatch({ email: "nope" }).ok).toBe(false);
    expect(parseLeadPatch({ funnelSessionId: "x" }).ok).toBe(false);
    expect(parseLeadPatch(null).ok).toBe(false);
    expect(parseLeadPatch({}).ok).toBe(false);
  });
});
```

`route.test.ts` (house style: stub the two Supabase clients at the edge):

```ts
/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from "vitest";

let user: { id: string; email?: string | null; is_anonymous?: boolean } | null = { id: "u1", email: null, is_anonymous: true };
const upserts: Array<Record<string, unknown>> = [];
let upsertError: { message: string } | null = null;

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user }, error: user ? null : { message: "no" } }) } }),
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({ from: () => ({ upsert: async (row: Record<string, unknown>) => (upserts.push(row), { error: upsertError }) }) }),
}));
vi.mock("@/lib/http/rate-limit", () => ({ rateLimitGuard: async () => null }));

import { POST } from "../route";

const post = (body: unknown) => POST(new Request("https://x/api/funnel/lead", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  user = { id: "u1", email: null, is_anonymous: true };
  upserts.length = 0;
  upsertError = null;
});

describe("POST /api/funnel/lead", () => {
  it("upserts the caller's row", async () => {
    const res = await post({ goal: "sell", platform: "instagram", handle: "bo" });
    expect(res.status).toBe(204);
    expect(upserts[0]).toMatchObject({ user_id: "u1", goal: "sell", platform: "instagram", handle: "bo", no_account: false });
  });
  it("stamps email_at with the email", async () => {
    await post({ email: "a@b.co" });
    expect(upserts[0]).toMatchObject({ user_id: "u1", email: "a@b.co" });
    expect(typeof upserts[0]!.email_at).toBe("string");
  });
  it("ignores an email for a signed-in account with its own", async () => {
    user = { id: "u2", email: "me@x.co", is_anonymous: false };
    const res = await post({ email: "other@b.co", goal: "grow" });
    expect(res.status).toBe(204);
    expect(upserts[0]).not.toHaveProperty("email");
  });
  it("401 signed out, 400 on a bad body, 500 on a failed write", async () => {
    user = null;
    expect((await post({ goal: "grow" })).status).toBe(401);
    user = { id: "u1" };
    expect((await post({ goal: "x" })).status).toBe(400);
    upsertError = { message: "down" };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await post({ goal: "grow" })).status).toBe(500);
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/lead-input.test.ts src/app/api/funnel/lead/__tests__/route.test.ts`

- [ ] **Step 3: Implement `lead-input.ts`**

```ts
import { readHandle } from "@/lib/funnel-next/handle";

import { cleanEmail } from "./answers";

export interface LeadPatch {
  goal?: "grow" | "sell";
  platform?: "tiktok" | "instagram";
  handle?: string | null;
  no_account?: boolean;
  email?: string;
  funnel_session_id?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The lead route's body: every key optional, each one valid or the whole body is refused. */
export function parseLeadPatch(body: unknown): { ok: true; patch: LeadPatch } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "body" };
  const b = body as Record<string, unknown>;
  const patch: LeadPatch = {};
  if (b.goal !== undefined) {
    if (b.goal !== "grow" && b.goal !== "sell") return { ok: false, error: "goal" };
    patch.goal = b.goal;
  }
  if (b.platform !== undefined) {
    if (b.platform !== "tiktok" && b.platform !== "instagram") return { ok: false, error: "platform" };
    patch.platform = b.platform;
  }
  if (b.noAccount === true) {
    patch.no_account = true;
    patch.handle = null;
  } else if (b.handle !== undefined) {
    const read = typeof b.handle === "string" ? readHandle(b.handle, patch.platform) : null;
    if (!read) return { ok: false, error: "handle" };
    patch.handle = read.handle;
    if (read.platform) patch.platform = read.platform;
    patch.no_account = false;
  }
  if (b.email !== undefined) {
    const email = cleanEmail(b.email);
    if (!email) return { ok: false, error: "email" };
    patch.email = email;
  }
  if (b.funnelSessionId !== undefined) {
    if (typeof b.funnelSessionId !== "string" || !UUID.test(b.funnelSessionId)) return { ok: false, error: "funnelSessionId" };
    patch.funnel_session_id = b.funnelSessionId;
  }
  return Object.keys(patch).length ? { ok: true, patch } : { ok: false, error: "empty" };
}
```

Note: `readHandle(raw, undefined)` keeps no platform for a bare handle; with `platform` in the same body the caller's pick applies (`readHandle(raw, picked)`). The test `{ goal, platform: "tiktok", handle: "@Sierra" }` expects `"sierra"`: `parseHandle` lower-cases and strips `@` (verify in `src/lib/platform/video-link.ts`; if it does not lower-case, lower-case `b.handle` before reading).

- [ ] **Step 4: Implement the route** (`src/app/api/funnel/lead/route.ts`)

```ts
import { rateLimitGuard } from "@/lib/http/rate-limit";
import { parseLeadPatch } from "@/lib/funnel-v3/lead-input";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * Funnel v3: the caller's answers and email, kept on the server (spec part 1, "funnel_leads"). The session decides
 * whose row it is; only the server writes the table. A signed-in account's own email wins over a typed one.
 */
export async function POST(request: Request): Promise<Response> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  const user = data?.user;
  if (error || !user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const limited = await rateLimitGuard(user.id, "funnel-lead");
  if (limited) return limited;

  const parsed = parseLeadPatch(await request.json().catch(() => null));
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });

  const now = new Date().toISOString();
  const { email, ...rest } = parsed.patch;
  const ownEmail = !user.is_anonymous && Boolean(user.email);
  const row = { user_id: user.id, ...rest, ...(email && !ownEmail ? { email, email_at: now } : {}), updated_at: now };

  const { error: writeError } = await createServiceClient().from("funnel_leads").upsert(row, { onConflict: "user_id" });
  if (writeError) {
    console.error("[funnel-v3] lead not written", writeError.message);
    return Response.json({ error: "write" }, { status: 500 });
  }
  return new Response(null, { status: 204 });
}
```

Add `"funnel-lead": 30,` to `ROUTE_MAX` in `rate-limit.ts` with a comment `// funnel v3: one write per answer`.

- [ ] **Step 5: Run the tests, expect PASS**

- [ ] **Step 6: Commit**

```bash
git add src/lib/funnel-v3/lead-input.ts src/app/api/funnel/lead/route.ts src/lib/http/rate-limit.ts src/lib/funnel-v3/__tests__/lead-input.test.ts src/app/api/funnel/lead/__tests__/route.test.ts
git commit -m "feat(funnel-v3): POST /api/funnel/lead keeps the answers and the email on the server"
```

---

### Task 7: The checkout route for v3

**Files:**
- Create: `src/lib/funnel-v3/return.ts`
- Modify: `src/app/api/whop/checkout/route.ts`
- Test: `src/app/api/whop/checkout/__tests__/route.v3.test.ts`

**Interfaces:**
- Produces: `FUNNEL_V3_RETURN_PATH = "/home?funnel=paid"`. The route accepts `funnel: "v3"`: `redirect_url` = `${APP_URL}/home?funnel=paid`; `metadata.supabase_email` = the user's email, else the lead's.

- [ ] **Step 1: Write the failing test** (`route.v3.test.ts`; same edge stubs as `route.test.ts`, an anonymous user with no email, and the lead's row)

```ts
/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PRODUCT_STARTER = "prod_full_starter";
const TRIAL_STARTER = "plan_trial_starter";
let leadRow: { email: string | null } | null = null;
let leadError: { message: string } | null = null;

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "u1", email: null, is_anonymous: true } }, error: null })) },
    from: vi.fn((table: string) => {
      const chain = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        maybeSingle: vi.fn(async () =>
          table === "funnel_leads" ? { data: leadError ? null : leadRow, error: leadError } : { data: null, error: null },
        ),
      };
      return chain;
    }),
  })),
}));
// Earn's referral lookup: no referrer (as route.test.ts does; copy its mock of "@/lib/earn/referrer-of" if it has one).

function mockWhopFetch() {
  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    return Response.json({ id: "ch_v3" });
  }));
  return calls;
}

import { POST } from "../route";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
  vi.stubEnv("WHOP_API_KEY", "k");
  // the env names route.test.ts stubs for the starter plan and its trial SKU (lib/whop/config.ts:29-63):
  vi.stubEnv("WHOP_TRIAL_PLAN_ID_STARTER", TRIAL_STARTER);
  vi.stubEnv("WHOP_PRODUCT_ID_STARTER", PRODUCT_STARTER);
  leadRow = null;
  leadError = null;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("funnel v3", () => {
  it("returns to Home's first run and carries the lead's email", async () => {
    leadRow = { email: "lead@b.co" };
    const calls = mockWhopFetch();
    const res = await POST(new Request("https://x/api/whop/checkout", { method: "POST", body: JSON.stringify({ planId: "starter", trial: true, funnel: "v3" }) }));
    expect(res.status).toBe(200);
    expect(calls[0]!.body.redirect_url).toBe("https://attilalabs.com/home?funnel=paid");
    expect((calls[0]!.body.metadata as Record<string, unknown>).supabase_email).toBe("lead@b.co");
  });
  it("a lead read failure never blocks the checkout", async () => {
    leadRow = null;
    leadError = { message: "down" };
    const calls = mockWhopFetch();
    const res = await POST(new Request("https://x/api/whop/checkout", { method: "POST", body: JSON.stringify({ planId: "starter", trial: true, funnel: "v3" }) }));
    expect(res.status).toBe(200);
    expect((calls[0]!.body.metadata as Record<string, unknown>).supabase_email).toBeNull();
  });
});
```

(Before running: open `route.test.ts` and copy any other module it mocks (Earn's referrer lookup, the trial-history read) so the route reaches Whop; the env names must be the ones `src/lib/whop/config.ts:29-63` reads.)

- [ ] **Step 2: Run, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/app/api/whop/checkout/__tests__/route.v3.test.ts`

- [ ] **Step 3: Implement**

`src/lib/funnel-v3/return.ts`:

```ts
/** Where Whop sends a v3 buyer: Home's first run (part 2 reads `funnel=paid` and Whop's `status`). */
export const FUNNEL_V3_RETURN_PATH = "/home?funnel=paid";
```

In the route, after `const funnelReturn = …` add:

```ts
    // Funnel v3 (spec 2026-12-10 part 1): Home's first run. A server literal; nothing from the request.
    const v3Return = funnel === "v3" ? FUNNEL_V3_RETURN_PATH : null;
    // The anonymous buyer has no email; the funnel's step 1 kept one. Whop charges the address locked in its form,
    // which is the same one. A read failure never blocks a purchase.
    let buyerEmail: string | null = user.email ?? null;
    if (!buyerEmail && funnel === "v3") {
      const { data: lead, error: leadError } = await supabase.from("funnel_leads").select("email").eq("user_id", user.id).maybeSingle();
      if (leadError) console.error("[checkout] funnel lead read failed; no email in metadata", leadError.message);
      buyerEmail = (lead as { email: string | null } | null)?.email ?? null;
    }
```

and change the body: `supabase_email: buyerEmail,` and the redirect expression to `funnelReturn ?? v3Return ?? (funnel === true ? "/home?checkout=success" : "/settings?tab=billing&checkout=success")`. Import `FUNNEL_V3_RETURN_PATH`.

- [ ] **Step 4: Run the new test and the existing checkout tests, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/app/api/whop/checkout`

- [ ] **Step 5: Commit**

```bash
git add src/lib/funnel-v3/return.ts src/app/api/whop/checkout/route.ts src/app/api/whop/checkout/__tests__/route.v3.test.ts
git commit -m "feat(funnel-v3): the checkout returns v3 buyers to Home and carries the lead's email"
```

---

### Task 8: The webhook's `onTrialStarted`

**Files:**
- Create: `src/lib/funnel-v3/on-trial-started.ts`
- Modify: `src/app/api/webhooks/whop/route.ts` (the `membership.went_valid` branch, after a successful upsert)
- Test: `src/lib/funnel-v3/__tests__/on-trial-started.test.ts`, and one case in `src/app/api/webhooks/whop/__tests__/trial-stamping.test.ts`

**Interfaces:**
- Consumes: `readLead` (Task 2), `recordServerEvent` (Task 5).
- Produces: `onTrialStarted(db: SupabaseClient, userId: string, now: Date): Promise<void>` — never throws; part 2 extends it to queue the build.

- [ ] **Step 1: Write the failing test** (`on-trial-started.test.ts`)

```ts
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { onTrialStarted } from "../on-trial-started";

type Call = { table: string; op: string; values?: unknown; filters: Array<[string, string, unknown]> };

function stub(lead: Record<string, unknown> | null) {
  const calls: Call[] = [];
  const client = {
    from: (table: string) => {
      const call: Call = { table, op: "", filters: [] };
      calls.push(call);
      const q = {
        select: () => ((call.op = "select"), q),
        update: (values: unknown) => ((call.op = "update"), (call.values = values), q),
        insert: async (values: unknown) => ((call.op = "insert"), (call.values = values), { error: null }),
        eq: (c: string, v: unknown) => (call.filters.push(["eq", c, v]), q),
        is: (c: string, v: unknown) => (call.filters.push(["is", c, v]), q),
        maybeSingle: async () => ({ data: lead, error: null }),
        then: (ok: (v: { error: null }) => unknown) => ok({ error: null }),
      };
      return q;
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

const NOW = new Date("2026-12-10T12:00:00Z");

describe("onTrialStarted", () => {
  it("stamps paid_at, writes whop_email, records trial_started", async () => {
    const { client, calls } = stub({ user_id: "u1", email: "a@b.co", funnel_session_id: "s1", goal: "grow", platform: "tiktok", no_account: false });
    await onTrialStarted(client, "u1", NOW);
    expect(calls.find((c) => c.table === "funnel_leads" && c.op === "update")).toMatchObject({ values: { paid_at: NOW.toISOString(), updated_at: NOW.toISOString() } });
    expect(calls.find((c) => c.table === "user_subscriptions")).toMatchObject({ op: "update", values: { whop_email: "a@b.co" }, filters: [["eq", "user_id", "u1"], ["is", "whop_email", null]] });
    expect(calls.find((c) => c.table === "funnel_events")).toMatchObject({ op: "insert", values: { event: "trial_started", session_id: "s1", user_id: "u1" } });
  });
  it("does nothing without a lead (a buyer from the old paths)", async () => {
    const { client, calls } = stub(null);
    await onTrialStarted(client, "u1", NOW);
    expect(calls.map((c) => c.table)).toEqual(["funnel_leads"]);
  });
  it("never throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { from: () => { throw new Error("down"); } } as unknown as SupabaseClient;
    await expect(onTrialStarted(broken, "u1", NOW)).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 2: Run, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/on-trial-started.test.ts`

- [ ] **Step 3: Implement `on-trial-started.ts`**

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

import { recordServerEvent } from "@/lib/analytics/server-event";

import { readLead } from "./lead";

/**
 * A $1 trial was granted (the Whop webhook, after its upsert, once per membership). For a v3 buyer: the lead is paid
 * (no abandoned mail), Whop's buyer email is the lead's (step 2 locked it), which turns on the plan move, and the
 * server records `trial_started`. Part 2 queues the build here. Never throws: the grant already stands.
 */
export async function onTrialStarted(db: SupabaseClient, userId: string, now: Date): Promise<void> {
  try {
    const lead = await readLead(db, userId);
    if (!lead) return;
    const at = now.toISOString();
    await db.from("funnel_leads").update({ paid_at: at, updated_at: at }).eq("user_id", userId).is("paid_at", null);
    if (lead.email) await db.from("user_subscriptions").update({ whop_email: lead.email }).eq("user_id", userId).is("whop_email", null);
    await recordServerEvent(db, {
      event: "trial_started",
      sessionId: lead.funnel_session_id,
      userId,
      payload: { flow: "v3", goal: lead.goal, platform: lead.platform, noAccount: lead.no_account },
    });
  } catch (e) {
    console.error("[funnel-v3] onTrialStarted failed", e);
  }
}
```

- [ ] **Step 4: Call it from the webhook.** In `src/app/api/webhooks/whop/route.ts`, `membership.went_valid` branch, right after the `if (error) { … return 500 }` block:

```ts
        // Funnel v3: the first grant of a trial window (never a renewal, never a full-price plan).
        if (isTrial && !alreadyStamped) await onTrialStarted(supabase, userId, now);
```

and `import { onTrialStarted } from "@/lib/funnel-v3/on-trial-started";`.

Add to `trial-stamping.test.ts`, at the top with the other mocks:

```ts
const onTrialStarted = vi.fn(async () => {});
vi.mock("@/lib/funnel-v3/on-trial-started", () => ({ onTrialStarted: (...a: unknown[]) => onTrialStarted(...a) }));
```

and, inside its main `describe`, using the file's own helpers for a delivery (`deliver(...)` / the existing `went_valid` payload builder: reuse whatever the file's other cases call):

```ts
describe("funnel v3 hook", () => {
  beforeEach(() => onTrialStarted.mockClear());
  it("a first trial grant calls onTrialStarted once", async () => {
    existingRow = null;
    await deliverWentValid({ sku: TRIAL_SKU, membership: MEMBERSHIP });
    expect(onTrialStarted).toHaveBeenCalledTimes(1);
    expect(onTrialStarted.mock.calls[0]![1]).toBe(USER);
    expect(onTrialStarted.mock.calls[0]![2]).toBeInstanceOf(Date);
  });
  it("a renewal of the same membership does not", async () => {
    existingRow = { whop_membership_id: MEMBERSHIP, trial_started_at: "2026-12-01T00:00:00Z" };
    await deliverWentValid({ sku: TRIAL_SKU, membership: MEMBERSHIP });
    expect(onTrialStarted).not.toHaveBeenCalled();
  });
  it("a full-price grant does not", async () => {
    existingRow = null;
    await deliverWentValid({ sku: FULL_SKU, membership: MEMBERSHIP });
    expect(onTrialStarted).not.toHaveBeenCalled();
  });
});
```

`deliverWentValid` stands for the file's existing way of posting a `membership_went_valid` delivery for USER with a SKU and a membership id; if the file has no such helper, add this one next to its stubs:

```ts
async function deliverWentValid({ sku, membership }: { sku: string; membership: string }) {
  const { POST } = await import("../route");
  const body = JSON.stringify({ type: "membership_went_valid", data: { id: membership, user_id: "user_whop", plan: { id: sku }, metadata: { supabase_user_id: USER } } });
  return POST(new Request("https://x/api/webhooks/whop", { method: "POST", body, headers: { "content-type": "application/json" } }));
}
```

(Read `skuIdOf` / `supabaseUserIdOf` (`route.ts:85-112`) first and shape `data` the way they read it.)

- [ ] **Step 5: Run both test files, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/on-trial-started.test.ts src/app/api/webhooks/whop/__tests__`

- [ ] **Step 6: Commit**

```bash
git add src/lib/funnel-v3/on-trial-started.ts src/lib/funnel-v3/__tests__/on-trial-started.test.ts src/app/api/webhooks/whop/route.ts src/app/api/webhooks/whop/__tests__/trial-stamping.test.ts
git commit -m "feat(funnel-v3): the webhook marks the lead paid, writes whop_email, records trial_started"
```

---

### Task 9: Mail: the Resend sender, the layout, unsubscribe

**Files:**
- Modify: `package.json` (`npm install resend` — pins the current version in `package-lock.json`)
- Create: `src/lib/email/send.ts`, `src/lib/email/layout.ts`, `src/lib/email/unsubscribe.ts`, `src/app/api/email/unsubscribe/route.ts`
- Test: `src/lib/email/__tests__/send.test.ts`, `src/lib/email/__tests__/layout.test.ts`, `src/lib/email/__tests__/unsubscribe.test.ts`, `src/app/api/email/unsubscribe/__tests__/route.test.ts`

**Interfaces:**
- Produces: `MAIL_FROM`; `type MailTag = "abandoned" | "trial_reminder" | "ready"`; `type SendResult = { sent: true; id: string } | { sent: false; reason: "no_key" | "error" }`; `mailConfigured(): boolean`; `sendMail(m: { to: string; subject: string; html: string; text: string; tag: MailTag; key?: string; unsubscribeHref?: string | null }): Promise<SendResult>`; `mailPostalAddress(): string | null` (env `MAIL_POSTAL_ADDRESS`); `mailLayout(m: { preheader: string; title: string; lines: string[]; button: { label: string; href: string }; footer: { unsubscribeHref: string | null } }): { html: string; text: string }`; `appUrl(path: string): string`; `unsubscribeToken(userId)`, `userIdOfUnsubscribeToken(token): string | null`, `unsubscribeHref(userId): string`; `GET`/`POST /api/email/unsubscribe?t=`.

- [ ] **Step 1: Install** — `npm install resend` (record the version; `node node_modules/.bin/tsc` later proves the types).

- [ ] **Step 2: Write the failing tests**

`send.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

const send = vi.fn();
vi.mock("resend", () => ({ Resend: vi.fn().mockImplementation(() => ({ emails: { send } })) }));

import { __resetMailClient, sendMail } from "../send";

const MAIL = { to: "a@b.co", subject: "S", html: "<p>h</p>", text: "h", tag: "abandoned" as const };

afterEach(() => {
  vi.unstubAllEnvs();
  __resetMailClient();
  send.mockReset();
});

describe("sendMail", () => {
  it("without RESEND_API_KEY sends nothing and says so", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await sendMail(MAIL)).toEqual({ sent: false, reason: "no_key" });
    expect(send).not.toHaveBeenCalled();
  });
  it("sends from Attila with the tag, the idempotency key and the unsubscribe headers", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    send.mockResolvedValue({ data: { id: "em_1" }, error: null });
    const r = await sendMail({ ...MAIL, key: "abandoned/u1", unsubscribeHref: "https://attilalabs.com/api/email/unsubscribe?t=x" });
    expect(r).toEqual({ sent: true, id: "em_1" });
    expect(send).toHaveBeenCalledWith(
      {
        from: "Attila <hello@attilalabs.com>",
        to: ["a@b.co"],
        subject: "S",
        html: "<p>h</p>",
        text: "h",
        tags: [{ name: "kind", value: "abandoned" }],
        headers: { "List-Unsubscribe": "<https://attilalabs.com/api/email/unsubscribe?t=x>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      },
      { idempotencyKey: "abandoned/u1" },
    );
  });
  it("an API error or a throw is a failed send, never a throw", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.spyOn(console, "error").mockImplementation(() => {});
    send.mockResolvedValueOnce({ data: null, error: { message: "bad" } });
    expect(await sendMail(MAIL)).toEqual({ sent: false, reason: "error" });
    send.mockRejectedValueOnce(new Error("net"));
    expect(await sendMail(MAIL)).toEqual({ sent: false, reason: "error" });
  });
});
```

`layout.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { mailLayout } from "../layout";

afterEach(() => vi.unstubAllEnvs());

describe("mailLayout", () => {
  const m = { preheader: "P", title: "Your <audience>", lines: ["Line & one"], button: { label: "Go", href: "https://attilalabs.com/start?step=locked&x=1" }, footer: { unsubscribeHref: "https://u" } };
  it("escapes text and keeps the link", () => {
    const { html } = mailLayout(m);
    expect(html).toContain("Your &lt;audience&gt;");
    expect(html).toContain("Line &amp; one");
    expect(html).toContain('href="https://attilalabs.com/start?step=locked&amp;x=1"');
    expect(html).toContain('href="https://u"');
  });
  it("a text version with the link and the unsubscribe", () => {
    const { text } = mailLayout(m);
    expect(text).toContain("Your <audience>");
    expect(text).toContain("Go: https://attilalabs.com/start?step=locked&x=1");
    expect(text).toContain("Unsubscribe: https://u");
  });
  it("the postal address when set", () => {
    vi.stubEnv("MAIL_POSTAL_ADDRESS", "Attila Labs, 1 Main St, City");
    expect(mailLayout(m).text).toContain("Attila Labs, 1 Main St, City");
  });
});
```

`unsubscribe.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unsubscribeHref, unsubscribeToken, userIdOfUnsubscribeToken } from "../unsubscribe";

const U = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://attilalabs.com");
});
afterEach(() => vi.unstubAllEnvs());

describe("unsubscribe tokens", () => {
  it("round-trips", () => {
    expect(userIdOfUnsubscribeToken(unsubscribeToken(U))).toBe(U);
  });
  it("refuses a forged or altered token", () => {
    const t = unsubscribeToken(U);
    expect(userIdOfUnsubscribeToken(t.slice(0, -2) + "xx")).toBeNull();
    expect(userIdOfUnsubscribeToken(`00000000-0000-4000-8000-000000000002.${t.split(".")[1]}`)).toBeNull();
    expect(userIdOfUnsubscribeToken("junk")).toBeNull();
  });
  it("the link", () => {
    expect(unsubscribeHref(U)).toMatch(/^https:\/\/attilalabs\.com\/api\/email\/unsubscribe\?t=/);
  });
  it("no secret: no token that verifies", () => {
    const t = unsubscribeToken(U);
    vi.stubEnv("CRON_SECRET", "");
    expect(userIdOfUnsubscribeToken(t)).toBeNull();
  });
});
```

`src/app/api/email/unsubscribe/__tests__/route.test.ts`:

```ts
/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updates: Array<{ values: unknown; user: unknown }> = [];
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: () => ({
      update: (values: unknown) => ({ eq: (_c: string, user: unknown) => ({ is: async () => (updates.push({ values, user }), { error: null }) }) }),
    }),
  }),
}));

import { unsubscribeToken } from "@/lib/email/unsubscribe";
import { GET, POST } from "../route";

const U = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  updates.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("unsubscribe route", () => {
  it("GET with a valid token unsubscribes and says so", async () => {
    const res = await GET(new Request(`https://x/api/email/unsubscribe?t=${encodeURIComponent(unsubscribeToken(U))}`));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("You're unsubscribed");
    expect(updates).toEqual([{ values: { unsubscribed_at: expect.any(String) }, user: U }]);
  });
  it("one-click POST", async () => {
    const res = await POST(new Request(`https://x/api/email/unsubscribe?t=${encodeURIComponent(unsubscribeToken(U))}`, { method: "POST" }));
    expect(res.status).toBe(200);
    expect(updates).toHaveLength(1);
  });
  it("a bad token changes nothing", async () => {
    expect((await GET(new Request("https://x/api/email/unsubscribe?t=junk"))).status).toBe(400);
    expect((await POST(new Request("https://x/api/email/unsubscribe?t=junk", { method: "POST" }))).status).toBe(400);
    expect(updates).toEqual([]);
  });
});
```

- [ ] **Step 3: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/email src/app/api/email`

- [ ] **Step 4: Implement `send.ts`**

```ts
import { Resend } from "resend";

export const MAIL_FROM = "Attila <hello@attilalabs.com>";
export type MailTag = "abandoned" | "trial_reminder" | "ready";
export type SendResult = { sent: true; id: string } | { sent: false; reason: "no_key" | "error" };

let client: Resend | null | undefined;
function resend(): Resend | null {
  if (client === undefined) {
    const key = process.env.RESEND_API_KEY?.trim();
    client = key ? new Resend(key) : null;
  }
  return client;
}
/** Tests only: forget the client so a new env is read. */
export function __resetMailClient(): void {
  client = undefined;
}

export function mailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

const redact = (to: string) => to.replace(/^(.).*(@.*)$/, "$1…$2");

/** One mail through Resend. Never throws. No key (owner setup pending): logs and sends nothing. */
export async function sendMail(m: { to: string; subject: string; html: string; text: string; tag: MailTag; key?: string; unsubscribeHref?: string | null }): Promise<SendResult> {
  const r = resend();
  if (!r) {
    console.warn(`[mail] RESEND_API_KEY not set: the ${m.tag} mail to ${redact(m.to)} was not sent`);
    return { sent: false, reason: "no_key" };
  }
  try {
    const { data, error } = await r.emails.send(
      {
        from: MAIL_FROM,
        to: [m.to],
        subject: m.subject,
        html: m.html,
        text: m.text,
        tags: [{ name: "kind", value: m.tag }],
        ...(m.unsubscribeHref
          ? { headers: { "List-Unsubscribe": `<${m.unsubscribeHref}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
          : {}),
      },
      m.key ? { idempotencyKey: m.key } : undefined,
    );
    if (error || !data) {
      console.error(`[mail] ${m.tag} to ${redact(m.to)} failed`, error?.message);
      return { sent: false, reason: "error" };
    }
    return { sent: true, id: data.id };
  } catch (e) {
    console.error(`[mail] ${m.tag} to ${redact(m.to)} failed`, e);
    return { sent: false, reason: "error" };
  }
}
```

(If the installed SDK's second argument differs from `{ idempotencyKey }`, follow its type and keep the test's intent.)

- [ ] **Step 5: Implement `layout.ts`**

```ts
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function mailPostalAddress(): string | null {
  return process.env.MAIL_POSTAL_ADDRESS?.trim() || null;
}

export function appUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_APP_URL || "https://attilalabs.com"}${path}`;
}

/** Dark ink on white, one button, the app's words. Plain HTML tables (mail clients), and a text version. */
export function mailLayout(m: { preheader: string; title: string; lines: string[]; button: { label: string; href: string }; footer: { unsubscribeHref: string | null } }): { html: string; text: string } {
  const address = mailPostalAddress();
  const p = (s: string) => `<p style="margin:0 0 14px;font:16px/24px -apple-system,Segoe UI,Inter,Arial,sans-serif;color:#191918">${esc(s)}</p>`;
  const small = (s: string) => `<p style="margin:0 0 6px;font:12px/18px -apple-system,Segoe UI,Inter,Arial,sans-serif;color:rgba(25,25,24,.64)">${s}</p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#ffffff">
<span style="display:none;max-height:0;overflow:hidden">${esc(m.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 20px">
<table role="presentation" width="100%" style="max-width:480px" cellpadding="0" cellspacing="0"><tr><td>
<p style="margin:0 0 24px;font:600 15px/20px -apple-system,Segoe UI,Inter,Arial,sans-serif;color:#191918">Attila</p>
<h1 style="margin:0 0 16px;font:700 24px/30px -apple-system,Segoe UI,Inter,Arial,sans-serif;color:#191918">${esc(m.title)}</h1>
${m.lines.map(p).join("\n")}
<p style="margin:24px 0 32px"><a href="${esc(m.button.href)}" style="display:inline-block;background:#191918;color:#ffffff;text-decoration:none;font:600 16px/20px -apple-system,Segoe UI,Inter,Arial,sans-serif;padding:16px 24px;border-radius:14px">${esc(m.button.label)}</a></p>
${address ? small(esc(address)) : ""}
${m.footer.unsubscribeHref ? small(`<a href="${esc(m.footer.unsubscribeHref)}" style="color:rgba(25,25,24,.64)">Unsubscribe</a>`) : ""}
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    m.title,
    "",
    ...m.lines,
    "",
    `${m.button.label}: ${m.button.href}`,
    "",
    ...(address ? [address] : []),
    ...(m.footer.unsubscribeHref ? [`Unsubscribe: ${m.footer.unsubscribeHref}`] : []),
  ].join("\n");
  return { html, text };
}
```

- [ ] **Step 6: Implement `unsubscribe.ts`**

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

import { appUrl } from "./layout";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Signed with CRON_SECRET (server-only, already set in production): no new secret to set up. */
function sign(userId: string, secret: string): string {
  return createHmac("sha256", secret).update(`unsubscribe:${userId}`).digest("base64url");
}

export function unsubscribeToken(userId: string): string {
  return `${userId}.${sign(userId, process.env.CRON_SECRET ?? "")}`;
}

export function userIdOfUnsubscribeToken(token: string): string | null {
  const secret = process.env.CRON_SECRET;
  const [userId, mac] = token.split(".");
  if (!secret || !userId || !mac || !UUID.test(userId)) return null;
  const want = Buffer.from(sign(userId, secret));
  const got = Buffer.from(mac);
  return want.length === got.length && timingSafeEqual(want, got) ? userId : null;
}

export function unsubscribeHref(userId: string): string {
  return appUrl(`/api/email/unsubscribe?t=${encodeURIComponent(unsubscribeToken(userId))}`);
}
```

- [ ] **Step 7: Implement the route** (`src/app/api/email/unsubscribe/route.ts`)

```ts
import { userIdOfUnsubscribeToken } from "@/lib/email/unsubscribe";
import { createServiceClient } from "@/lib/supabase/service";

async function unsubscribe(request: Request): Promise<string | null> {
  const t = new URL(request.url).searchParams.get("t") ?? "";
  const userId = userIdOfUnsubscribeToken(t);
  if (!userId) return null;
  const { error } = await createServiceClient()
    .from("funnel_leads")
    .update({ unsubscribed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("unsubscribed_at", null);
  if (error) console.error("[mail] unsubscribe not written", error.message);
  return userId;
}

const PAGE = (body: string) =>
  `<!doctype html><meta name="viewport" content="width=device-width"><title>Attila</title><body style="font:16px/24px -apple-system,Inter,Arial,sans-serif;padding:40px 20px;max-width:480px;margin:auto">${body}</body>`;

export async function GET(request: Request): Promise<Response> {
  const ok = await unsubscribe(request);
  return new Response(PAGE(ok ? "<h1>You're unsubscribed.</h1><p>Attila won't send you reminders about this checkout again.</p>" : "<h1>This link doesn't work.</h1>"), {
    status: ok ? 200 : 400,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

/** RFC 8058 one-click unsubscribe (mail clients POST here). */
export async function POST(request: Request): Promise<Response> {
  return new Response(null, { status: (await unsubscribe(request)) ? 200 : 400 });
}
```

Note: the trial reminder is transactional (it keeps a promise of the timeline) and does not carry an unsubscribe; only the abandoned mail does.

- [ ] **Step 8: Run the tests, expect PASS**; then `npx tsc --noEmit -p .`

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json src/lib/email src/app/api/email
git commit -m "feat(mail): Resend sender, a plain layout, signed one-click unsubscribe"
```

---

### Task 10: The two mails and the 15-minute cron

**Files:**
- Create: `src/lib/funnel-v3/mail-words.ts`, `src/lib/funnel-v3/abandoned-mail.ts`, `src/lib/funnel-v3/trial-reminder.ts`, `src/lib/funnel-v3/cron-jobs.ts`, `src/app/api/cron/funnel-mail/route.ts`
- Modify: `vercel.json` (crons + functions)
- Test: `src/lib/funnel-v3/__tests__/abandoned-mail.test.ts`, `src/lib/funnel-v3/__tests__/trial-reminder.test.ts`, `src/app/api/cron/funnel-mail/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `sendMail`, `mailConfigured`, `mailLayout`, `appUrl`, `mailPostalAddress`, `unsubscribeHref` (Task 9); the SQL functions (Task 2); `getPlan`, `isPaidPlanId`.
- Produces: `interface CronJob { name: string; run(db: SupabaseClient, now: Date): Promise<number> }`; `abandonedMailJob`, `trialReminderJob`; `FUNNEL_CRON_JOBS: CronJob[]` (part 2 appends); `GET /api/cron/funnel-mail` → `{ ran: Record<string, number | "failed"> }`.

- [ ] **Step 1: Write the failing tests**

`abandoned-mail.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const sendMail = vi.fn();
vi.mock("@/lib/email/send", () => ({ sendMail: (m: unknown) => sendMail(m), mailConfigured: () => process.env.RESEND_API_KEY === "re_test" }));

import { abandonedMailJob } from "../abandoned-mail";

const NOW = new Date("2026-12-10T12:00:00Z");
function db(rows: Array<Record<string, unknown>>) {
  const rpc = vi.fn(async () => ({ data: rows, error: null }));
  const unstamps: unknown[] = [];
  const client = {
    rpc,
    from: () => {
      const q = { update: (v: unknown) => (unstamps.push(v), q), eq: () => q, then: (ok: (v: { error: null }) => unknown) => ok({ error: null }) };
      return q;
    },
  } as unknown as SupabaseClient;
  return { client, rpc, unstamps };
}

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("MAIL_POSTAL_ADDRESS", "Attila Labs, 1 Main St");
  vi.stubEnv("CRON_SECRET", "s");
  sendMail.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("abandonedMailJob", () => {
  it("claims leads older than an hour and sends one mail each", async () => {
    const { client, rpc } = db([{ user_id: "00000000-0000-4000-8000-000000000001", email: "a@b.co", no_account: false }]);
    sendMail.mockResolvedValue({ sent: true, id: "1" });
    expect(await abandonedMailJob.run(client, NOW)).toBe(1);
    expect(rpc).toHaveBeenCalledWith("claim_abandoned_mails", { p_before: "2026-12-10T11:00:00.000Z", p_limit: 50 });
    expect(sendMail.mock.calls[0]![0]).toMatchObject({ to: "a@b.co", tag: "abandoned", subject: "Your audience is still ready to build", key: "abandoned/00000000-0000-4000-8000-000000000001" });
    expect(sendMail.mock.calls[0]![0].html).toContain("/start?step=locked");
  });
  it("a failed send un-stamps the row for the next run", async () => {
    const { client, unstamps } = db([{ user_id: "00000000-0000-4000-8000-000000000001", email: "a@b.co", no_account: false }]);
    sendMail.mockResolvedValue({ sent: false, reason: "error" });
    expect(await abandonedMailJob.run(client, NOW)).toBe(0);
    expect(unstamps).toEqual([{ abandoned_mail_at: null }]);
  });
  it("claims nothing without the mail key or the postal address (D2)", async () => {
    vi.stubEnv("MAIL_POSTAL_ADDRESS", "");
    const { client, rpc } = db([]);
    expect(await abandonedMailJob.run(client, NOW)).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });
});
```

`trial-reminder.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

const sendMail = vi.fn();
vi.mock("@/lib/email/send", () => ({ sendMail: (m: unknown) => sendMail(m), mailConfigured: () => process.env.RESEND_API_KEY === "re_test" }));

import { trialReminderJob } from "../trial-reminder";

const NOW = new Date("2026-12-10T12:00:00Z");
const U = "00000000-0000-4000-8000-000000000001";
function db(rows: Array<Record<string, unknown>>) {
  const rpc = vi.fn(async () => ({ data: rows, error: null }));
  const unstamps: unknown[] = [];
  const client = {
    rpc,
    from: () => {
      const q = { update: (v: unknown) => (unstamps.push(v), q), eq: () => q, then: (ok: (v: { error: null }) => unknown) => ok({ error: null }) };
      return q;
    },
  } as unknown as SupabaseClient;
  return { client, rpc, unstamps };
}

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_test");
  sendMail.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("trialReminderJob", () => {
  it("one reminder the day before, with the date, the plan and Settings", async () => {
    const { client, rpc } = db([{ user_id: U, trial_ends_at: "2026-12-11T09:00:00Z", virtuna_tier: "starter", email: "a@b.co" }]);
    sendMail.mockResolvedValue({ sent: true, id: "1" });
    expect(await trialReminderJob.run(client, NOW)).toBe(1);
    expect(rpc).toHaveBeenCalledWith("claim_trial_reminders", { p_now: NOW.toISOString(), p_limit: 50 });
    const mail = sendMail.mock.calls[0]![0];
    expect(mail).toMatchObject({ to: "a@b.co", tag: "trial_reminder", subject: "Your trial ends tomorrow", key: `trial_reminder/${U}/2026-12-11T09:00:00Z` });
    expect(mail.text).toContain("Dec 11: Creator, $49/mo, only if you keep it.");
    expect(mail.text).toContain("/settings?tab=billing");
    expect(mail.unsubscribeHref).toBeUndefined();
  });
  it("no address: skipped and un-stamped", async () => {
    const { client, unstamps } = db([{ user_id: U, trial_ends_at: "2026-12-11T09:00:00Z", virtuna_tier: "starter", email: null }]);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await trialReminderJob.run(client, NOW)).toBe(0);
    expect(sendMail).not.toHaveBeenCalled();
    expect(unstamps).toEqual([{ trial_reminder_sent_at: null }]);
  });
  it("a failed send un-stamps", async () => {
    const { client, unstamps } = db([{ user_id: U, trial_ends_at: "2026-12-11T09:00:00Z", virtuna_tier: "pro", email: "a@b.co" }]);
    sendMail.mockResolvedValue({ sent: false, reason: "error" });
    expect(await trialReminderJob.run(client, NOW)).toBe(0);
    expect(unstamps).toEqual([{ trial_reminder_sent_at: null }]);
  });
  it("no mail key: nothing claimed", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const { client, rpc } = db([]);
    expect(await trialReminderJob.run(client, NOW)).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });
});
```

`src/app/api/cron/funnel-mail/__tests__/route.test.ts`:

```ts
/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/funnel-v3/cron-jobs", () => ({
  FUNNEL_CRON_JOBS: [
    { name: "a", run: async () => 2 },
    { name: "b", run: async () => { throw new Error("boom"); } },
  ],
}));

import { GET } from "../route";

beforeEach(() => vi.stubEnv("CRON_SECRET", "s"));
afterEach(() => vi.unstubAllEnvs());

describe("cron/funnel-mail", () => {
  it("refuses without the bearer", async () => {
    expect((await GET(new Request("https://x/api/cron/funnel-mail"))).status).toBe(401);
  });
  it("runs every job; one failure does not stop the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await GET(new Request("https://x/api/cron/funnel-mail", { headers: { authorization: "Bearer s" } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ran: { a: 2, b: "failed" } });
  });
});
```

- [ ] **Step 2: Run them, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/lib/funnel-v3/__tests__/abandoned-mail.test.ts src/lib/funnel-v3/__tests__/trial-reminder.test.ts src/app/api/cron/funnel-mail`

- [ ] **Step 3: Implement `mail-words.ts`**

```ts
export const MAIL_WORDS = {
  abandoned: {
    subject: "Your audience is still ready to build",
    preheader: "1,000 simulated viewers, set up for you. $1 for 3 days.",
    title: "Your audience is still ready to build",
    lines: (noAccount: boolean) => [
      `Attila set up 1,000 simulated viewers who watch like your ${noAccount ? "niche" : "audience"}, and your first Test.`,
      "Build it for $1. The trial runs 3 days; cancel before and you pay nothing more.",
    ],
    button: "Build my audience for $1",
  },
  reminder: {
    subject: "Your trial ends tomorrow",
    preheader: "Cancel in Settings if you don't want to keep Attila.",
    title: "Your trial ends tomorrow",
    lines: (date: string, plan: string, price: string) => [`${date}: ${plan}, ${price}, only if you keep it.`, "Cancel in Settings before then and you pay nothing more."],
    button: "Cancel in Settings",
  },
} as const;
```

- [ ] **Step 4: Implement `cron-jobs.ts`, `abandoned-mail.ts`, `trial-reminder.ts`**

`cron-jobs.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

import { abandonedMailJob } from "./abandoned-mail";
import { trialReminderJob } from "./trial-reminder";

export interface CronJob {
  name: string;
  /** Does what is due at `now`; answers how many it did. */
  run(db: SupabaseClient, now: Date): Promise<number>;
}

/** Run in order every 15 minutes by /api/cron/funnel-mail. Part 2 appends its jobs. */
export const FUNNEL_CRON_JOBS: CronJob[] = [abandonedMailJob, trialReminderJob];
```

`abandoned-mail.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

import { appUrl, mailLayout, mailPostalAddress } from "@/lib/email/layout";
import { mailConfigured, sendMail } from "@/lib/email/send";
import { unsubscribeHref } from "@/lib/email/unsubscribe";

import type { CronJob } from "./cron-jobs";
import type { FunnelLeadRow } from "./lead";
import { MAIL_WORDS } from "./mail-words";

const W = MAIL_WORDS.abandoned;
const AFTER_MS = 60 * 60_000;
const BATCH = 50;

/** One mail to a lead who gave an email at step 1 and has not paid an hour later (spec part 1, "Mails"; D2: US rules,
 *  so only with an unsubscribe and the postal address). */
export const abandonedMailJob: CronJob = {
  name: "abandoned",
  async run(db: SupabaseClient, now: Date): Promise<number> {
    if (!mailConfigured() || !mailPostalAddress()) return 0;
    const { data, error } = await db.rpc("claim_abandoned_mails", { p_before: new Date(now.getTime() - AFTER_MS).toISOString(), p_limit: BATCH });
    if (error) throw new Error(`claim_abandoned_mails: ${error.message}`);
    let sent = 0;
    for (const lead of (data ?? []) as FunnelLeadRow[]) {
      if (!lead.email) continue;
      const unsub = unsubscribeHref(lead.user_id);
      const { html, text } = mailLayout({
        preheader: W.preheader,
        title: W.title,
        lines: [...W.lines(lead.no_account)],
        button: { label: W.button, href: appUrl("/start?step=locked") },
        footer: { unsubscribeHref: unsub },
      });
      const r = await sendMail({ to: lead.email, subject: W.subject, html, text, tag: "abandoned", key: `abandoned/${lead.user_id}`, unsubscribeHref: unsub });
      if (r.sent) sent += 1;
      else await db.from("funnel_leads").update({ abandoned_mail_at: null }).eq("user_id", lead.user_id);
    }
    return sent;
  },
};
```

`trial-reminder.ts`:

```ts
import type { SupabaseClient } from "@supabase/supabase-js";

import { appUrl, mailLayout } from "@/lib/email/layout";
import { mailConfigured, sendMail } from "@/lib/email/send";
import { getPlan, isPaidPlanId } from "@/lib/pricing";

import type { CronJob } from "./cron-jobs";
import { MAIL_WORDS } from "./mail-words";

const W = MAIL_WORDS.reminder;
type Due = { user_id: string; trial_ends_at: string; virtuna_tier: string; email: string | null };

/** The day before any $1 trial ends (the timeline promises it). Transactional: no unsubscribe. */
export const trialReminderJob: CronJob = {
  name: "trial_reminder",
  async run(db: SupabaseClient, now: Date): Promise<number> {
    if (!mailConfigured()) return 0;
    const { data, error } = await db.rpc("claim_trial_reminders", { p_now: now.toISOString(), p_limit: 50 });
    if (error) throw new Error(`claim_trial_reminders: ${error.message}`);
    let sent = 0;
    for (const due of (data ?? []) as Due[]) {
      const unstamp = () => db.from("user_subscriptions").update({ trial_reminder_sent_at: null }).eq("user_id", due.user_id);
      if (!due.email) {
        console.warn("[mail] trial reminder: no address for", due.user_id);
        await unstamp();
        continue;
      }
      const plan = getPlan(isPaidPlanId(due.virtuna_tier) ? due.virtuna_tier : "starter");
      const date = new Date(due.trial_ends_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
      const { html, text } = mailLayout({
        preheader: W.preheader,
        title: W.title,
        lines: [...W.lines(date, plan.name, `${plan.price}${plan.priceSuffix}`)],
        button: { label: W.button, href: appUrl("/settings?tab=billing") },
        footer: { unsubscribeHref: null },
      });
      const r = await sendMail({ to: due.email, subject: W.subject, html, text, tag: "trial_reminder", key: `trial_reminder/${due.user_id}/${due.trial_ends_at}` });
      if (r.sent) sent += 1;
      else await unstamp();
    }
    return sent;
  },
};
```

Note: a row with no address is un-stamped and will be claimed again every run until its window passes; that is a log line every 15 minutes for at most 24 h, acceptable and visible.

- [ ] **Step 5: Implement the cron route** (`src/app/api/cron/funnel-mail/route.ts`)

```ts
import { NextResponse } from "next/server";

import { verifyCronAuth } from "@/lib/cron-auth";
import { FUNNEL_CRON_JOBS } from "@/lib/funnel-v3/cron-jobs";
import { createServiceClient } from "@/lib/supabase/service";

export const maxDuration = 60;

/** Every 15 minutes (vercel.json): each funnel job in order, each in its own try, so one failure never stops the rest. */
export async function GET(request: Request) {
  const denied = verifyCronAuth(request);
  if (denied) return denied;
  const db = createServiceClient();
  const now = new Date();
  const ran: Record<string, number | "failed"> = {};
  for (const job of FUNNEL_CRON_JOBS) {
    try {
      ran[job.name] = await job.run(db, now);
    } catch (e) {
      console.error(`[cron/funnel-mail] ${job.name} failed`, e);
      ran[job.name] = "failed";
    }
  }
  return NextResponse.json({ ran });
}
```

`vercel.json`: add to `crons` `{ "path": "/api/cron/funnel-mail", "schedule": "*/15 * * * *" }` and to `functions` `"src/app/api/cron/funnel-mail/route.ts": { "maxDuration": 60 }`.

- [ ] **Step 6: Run the tests, expect PASS**

- [ ] **Step 7: Commit**

```bash
git add src/lib/funnel-v3/mail-words.ts src/lib/funnel-v3/abandoned-mail.ts src/lib/funnel-v3/trial-reminder.ts src/lib/funnel-v3/cron-jobs.ts src/app/api/cron/funnel-mail vercel.json src/lib/funnel-v3/__tests__/abandoned-mail.test.ts src/lib/funnel-v3/__tests__/trial-reminder.test.ts
git commit -m "feat(funnel-v3): abandoned-checkout mail and trial reminder on a 15-minute cron"
```

---

### Task 11: `WhopCheckout` as its own part, with the email locked

**Files:**
- Create: `src/components/checkout/whop-checkout.tsx`
- Modify: `src/components/app/checkout-modal.tsx` (import the moved parts; no behaviour change)
- Test: `src/components/checkout/__tests__/whop-checkout.test.tsx`

**Interfaces:**
- Produces: `WhopCheckout({ sessionId, returnUrl?, buyerEmail?, lockBuyerEmail?, onPaid, onFail })`, `WHOP_APPEARANCE`, `WHITE_SHEET`, `CHECKOUT_FAILED`.

- [ ] **Step 1: Write the failing test** (Whop's script is a third party loaded from the network: mocking its React wrapper is the edge)

```tsx
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const seen: { checkout?: Record<string, unknown>; element?: Record<string, unknown> } = {};
vi.mock("@whop/elements", () => ({ loadWhop: vi.fn(() => ({})) }));
vi.mock("@whop/elements-react", () => ({
  WhopElements: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Checkout: (p: Record<string, unknown> & { children: React.ReactNode }) => ((seen.checkout = p), <>{p.children}</>),
  CheckoutElement: (p: Record<string, unknown>) => ((seen.element = p), null),
}));

import { WhopCheckout } from "../whop-checkout";

describe("WhopCheckout", () => {
  it("passes the prepared session, the return and the locked email", () => {
    render(<WhopCheckout sessionId="ch_1" returnUrl="https://a/home?funnel=paid" buyerEmail="a@b.co" lockBuyerEmail onPaid={() => {}} onFail={() => {}} />);
    expect(seen.checkout).toMatchObject({ checkoutConfiguration: "ch_1", returnUrl: "https://a/home?funnel=paid" });
    expect(seen.element).toMatchObject({ buyerEmail: "a@b.co", lockBuyerEmail: true });
  });
  it("no email: no buyerEmail keys at all (Whop spreads every prop)", () => {
    render(<WhopCheckout sessionId="ch_2" onPaid={() => {}} onFail={() => {}} />);
    expect(seen.element).not.toHaveProperty("buyerEmail");
    expect(seen.checkout).not.toHaveProperty("returnUrl");
  });
  it("only a payment counts as paid", () => {
    const onPaid = vi.fn();
    render(<WhopCheckout sessionId="ch_3" onPaid={onPaid} onFail={() => {}} />);
    (seen.checkout!.onComplete as (c: { result: string }) => void)({ result: "waitlist_entry" });
    (seen.checkout!.onComplete as (c: { result: string }) => void)({ result: "payment" });
    expect(onPaid).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/checkout`

- [ ] **Step 3: Implement** — move `WHOP_APPEARANCE`, `WHITE_SHEET`, `CHECKOUT_FAILED` and `WhopCheckout` (with their comments) from `checkout-modal.tsx` into `src/components/checkout/whop-checkout.tsx` (`"use client"`), export them, and extend `WhopCheckout`:

```tsx
export function WhopCheckout({
  sessionId,
  returnUrl,
  buyerEmail,
  lockBuyerEmail = false,
  onPaid,
  onFail,
}: {
  sessionId: string;
  returnUrl?: string;
  /** Funnel v3 step 1's email: prefilled and, with `lockBuyerEmail`, not editable (Whop Elements 1.10 props). */
  buyerEmail?: string;
  lockBuyerEmail?: boolean;
  onPaid: () => void;
  onFail: (reason: string) => void;
}) {
  const [elements] = useState(loadWhop);
  return (
    <WhopElements elements={elements} appearance={WHOP_APPEARANCE} onLoadError={(e) => onFail(e.message)}>
      <Checkout
        checkoutConfiguration={sessionId}
        {...(returnUrl ? { returnUrl } : {})}
        onComplete={(completion) => {
          if (completion.result === "payment") onPaid();
        }}
      >
        <CheckoutElement {...(buyerEmail ? { buyerEmail, lockBuyerEmail } : {})} onError={(e) => onFail(e.message)} />
      </Checkout>
    </WhopElements>
  );
}
```

In `checkout-modal.tsx` delete the moved code and import `{ CHECKOUT_FAILED, WHITE_SHEET, WhopCheckout }` from `@/components/checkout/whop-checkout`.

- [ ] **Step 4: Run the new test and the modal's existing tests, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/checkout src/components/app` and `npx tsc --noEmit -p .`

- [ ] **Step 5: Commit**

```bash
git add src/components/checkout src/components/app/checkout-modal.tsx
git commit -m "refactor(checkout): WhopCheckout on its own, with buyerEmail and lockBuyerEmail"
```

---

### Task 12: `/start` under v3: the flow, its header, goal and account

**Files:**
- Create: `src/components/funnel-v3/funnel-v3.tsx`, `src/components/funnel-v3/v3-header.tsx`, `src/components/funnel-v3/goal-screen.tsx`, `src/components/funnel-v3/account-screen.tsx`
- Modify: `src/app/(funnel)/start/page.tsx`
- Test: `src/components/funnel-v3/__tests__/funnel-v3.test.tsx`

**Interfaces:**
- Consumes: Tasks 3, 4, 5; `StepTitle`, `Push`, `FIELD_BOX`, `FIELD_INPUT`, `PICKED`, `REST`, `FieldError` (`src/components/start/start-parts.tsx`); `IconButton`, `BackIcon`, `Button`; `readHandle`; `browserStorage("local")`; `pickedPlanOf`, `writePickedPlan`; `usePrepared` (Task 13, a stub-able hook passed in for this task's test: the flow takes `prepared` from `usePrepared()`).
- Produces: `<FunnelV3 member={boolean} />` (client); the page renders it when `isFunnelV3On()`.

- [ ] **Step 1: Write the failing test**

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const track = vi.fn();
vi.mock("@/lib/analytics/funnel-events", async (o) => ({ ...(await o<object>()), track }));
const prepared = { ensureSession: vi.fn(), writeLead: vi.fn(), prepareCheckout: vi.fn(), session: "idle", checkout: null, retry: vi.fn() };
vi.mock("../use-prepared", () => ({ usePrepared: () => prepared }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

import { FunnelV3 } from "../funnel-v3";

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/start");
  track.mockClear();
  vi.useFakeTimers();
});

describe("FunnelV3", () => {
  it("goal → account → locked, one funnel_step per screen, the address follows", async () => {
    render(<FunnelV3 member={false} />);
    expect(screen.getByRole("heading", { name: "What do you want from your next post?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /More views/ }));
    expect(prepared.ensureSession).toHaveBeenCalled();
    await act(async () => void vi.advanceTimersByTime(400));
    expect(window.location.search).toBe("?step=account");
    fireEvent.change(screen.getByLabelText("Your @"), { target: { value: "@sierra" } });
    expect(screen.getByText("@sierra")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(window.location.search).toBe("?step=locked");
    expect(track.mock.calls.map((c) => c[1].step)).toEqual(["goal", "account", "locked"]);
    expect(prepared.writeLead).toHaveBeenCalledWith(expect.objectContaining({ goal: "grow" }));
    expect(prepared.writeLead).toHaveBeenCalledWith(expect.objectContaining({ handle: "sierra", platform: "tiktok" }));
  });
  it("I don't have an account yet goes on without a handle", async () => {
    localStorage.setItem("attila.funnel.v3", JSON.stringify({ goal: "sell" }));
    window.history.replaceState(null, "", "/start?step=account");
    render(<FunnelV3 member={false} />);
    fireEvent.click(screen.getByRole("button", { name: "I don't have an account yet" }));
    expect(window.location.search).toBe("?step=locked");
    expect(prepared.writeLead).toHaveBeenCalledWith(expect.objectContaining({ noAccount: true }));
  });
  it("an address past the first unanswered question is corrected", () => {
    window.history.replaceState(null, "", "/start?step=locked");
    render(<FunnelV3 member={false} />);
    expect(window.location.search).toBe("?step=goal");
  });
  it("Continue stays disabled until the handle reads", () => {
    localStorage.setItem("attila.funnel.v3", JSON.stringify({ goal: "grow" }));
    window.history.replaceState(null, "", "/start?step=account");
    render(<FunnelV3 member={false} />);
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
```

- [ ] **Step 2: Run, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/funnel-v3`

- [ ] **Step 3: Implement `v3-header.tsx`**

```tsx
"use client";

import { BackIcon } from "@/components/shell/icons";
import { IconButton } from "@/components/ui/icon-button";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import { cn } from "@/lib/utils";

const W = V3_WORDS.header;

/** The app's round Back, "2 quick questions" and three segments (goal, account, locked). */
export function V3Header({ onBack, filled }: { onBack: () => void; filled: 1 | 2 | 3 }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-3.5">
      <IconButton aria-label={W.back} onClick={onBack}>
        <BackIcon aria-hidden />
      </IconButton>
      <div className="flex flex-1 flex-col gap-1.5">
        <span className="text-meta font-[560] text-foreground-secondary">{W.label}</span>
        <div role="progressbar" aria-label={W.label} aria-valuemin={1} aria-valuemax={3} aria-valuenow={filled} className="grid grid-cols-3 gap-1.5">
          {[1, 2, 3].map((i) => (
            <span key={i} data-segment={i <= filled ? "on" : "off"} className={cn("h-1 rounded-full", i <= filled ? "bg-action" : "bg-track")} />
          ))}
        </div>
      </div>
    </header>
  );
}
```

- [ ] **Step 4: Implement `goal-screen.tsx`**

```tsx
"use client";

import { useEffect, useRef, useState } from "react";

import { StepTitle } from "@/components/start/start-parts";
import { PICKED, REST } from "@/components/start/start-parts";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import { cn } from "@/lib/utils";

const W = V3_WORDS.goal;
/** The pick shows, then the flow moves on (prototype: 360 ms). */
export const GOAL_ADVANCE_MS = 360;

export function GoalScreen({ value, onPick, onDone }: { value: "grow" | "sell" | undefined; onPick(goal: "grow" | "sell"): void; onDone(goal: "grow" | "sell"): void }) {
  const [picked, setPicked] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const pick = (goal: "grow" | "sell") => {
    setPicked(goal);
    onPick(goal);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onDone(goal), GOAL_ADVANCE_MS);
  };
  return (
    <fieldset className="flex flex-1 flex-col">
      <StepTitle title={W.title} line={W.line} />
      <legend className="sr-only">{W.title}</legend>
      <div className="mt-6 flex flex-col gap-2.5">
        {(["grow", "sell"] as const).map((g) => (
          <label key={g} className={cn("flex min-h-[76px] cursor-pointer items-center gap-3.5 rounded-3xl bg-surface px-[18px] py-3", picked === g ? PICKED : REST)}>
            <input type="radio" name="v3-goal" value={g} checked={picked === g} onChange={() => pick(g)} className="sr-only" aria-label={`${W[g].title}. ${W[g].line}`} />
            <span className="flex flex-col">
              <span className={cn("text-title text-foreground", picked === g ? "font-[640]" : "font-[560]")}>{W[g].title}</span>
              <span className="text-ui text-foreground-secondary">{W[g].line}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
```

- [ ] **Step 5: Implement `account-screen.tsx`**

```tsx
"use client";

import { useId, useState } from "react";

import { FIELD_BOX, FIELD_INPUT, FieldError, StepTitle } from "@/components/start/start-parts";
import { Button } from "@/components/ui/button";
import { readHandle } from "@/lib/funnel-next/handle";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import { cn } from "@/lib/utils";

const W = V3_WORDS.account;
type Platform = "tiktok" | "instagram";

export function AccountScreen({
  handle: kept,
  platform: keptPlatform,
  onDone,
  onNoAccount,
}: {
  handle?: string;
  platform?: Platform;
  onDone(a: { handle: string; platform: Platform }): void;
  onNoAccount(): void;
}) {
  const id = useId();
  const [platform, setPlatform] = useState<Platform>(keptPlatform ?? "tiktok");
  const [raw, setRaw] = useState(kept ?? "");
  const [error, setError] = useState(false);
  const read = raw.trim().length >= 2 ? readHandle(raw, platform) : null;
  const shown = read?.platform ?? platform;
  const label = shown === "instagram" ? W.instagram : W.tiktok;
  return (
    <form
      noValidate
      className="flex flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (!read) return setError(raw.includes("/"));
        onDone({ handle: read.handle, platform: read.platform ?? platform });
      }}
    >
      <StepTitle title={W.title} line={W.line} />
      <div role="radiogroup" className="mt-6 grid grid-cols-2 rounded-2xl bg-surface-sunken p-1">
        {(["tiktok", "instagram"] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={shown === p}
            onClick={() => setPlatform(p)}
            className={cn("h-10 rounded-xl text-ui font-[560]", shown === p ? "bg-surface text-foreground shadow-[var(--shadow-rest)]" : "text-foreground-secondary")}
          >
            {p === "tiktok" ? W.tiktok : W.instagram}
          </button>
        ))}
      </div>
      <label htmlFor={id} className="sr-only">
        {W.fieldLabel}
      </label>
      <div className={cn(FIELD_BOX, "mt-3")}>
        <span aria-hidden className="text-[17px] text-foreground-muted">@</span>
        <input
          id={id}
          aria-label={W.fieldLabel}
          className={FIELD_INPUT}
          value={raw}
          onChange={(e) => {
            setRaw(e.target.value.replace(/^@+/, ""));
            setError(false);
          }}
          placeholder={W.placeholder}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={120}
          aria-invalid={error || undefined}
        />
      </div>
      {error ? <FieldError id={`${id}-e`}>{W.invalid}</FieldError> : null}
      {read ? (
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-[var(--shadow-rest)]">
          <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-surface-sunken text-ui font-[640] text-foreground">
            {read.handle[0]!.toUpperCase()}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-ui font-[640] text-foreground">@{read.handle}</span>
            <span className="text-meta text-foreground-secondary">{W.echo(label)}</span>
          </span>
        </div>
      ) : null}
      <p className="mt-3 text-meta text-foreground-secondary">{W.readOnly}</p>
      <Button type="submit" variant="primary" size="xl" className="mt-4 w-full" disabled={!read}>
        {W.continue}
      </Button>
      <button type="button" onClick={onNoAccount} className="mt-3 h-11 text-ui font-[560] text-foreground-secondary underline-offset-4 hover:underline">
        {W.noAccount}
      </button>
    </form>
  );
}
```

(Continue sits directly under the field, so it stays above the phone keyboard; no `Push` on this screen.)

- [ ] **Step 6: Implement `funnel-v3.tsx`** (the flow; the locked screen and the sheet come in Tasks 14–15, this task renders a placeholder-free `LockedScreen` import that Task 14 creates — to keep this task's test independent, render `null` for `locked` until Task 14 lands and replace it there)

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { readV3Answers, writeV3Answers, type FunnelV3Answers } from "@/lib/funnel-v3/answers";
import { trackStep } from "@/lib/funnel-v3/events";
import { filledOf, payParamOf, previousStep, resolvePay, resolveStep, stepParamOf, v3Href, type V3Pay, type V3Step } from "@/lib/funnel-v3/steps";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { pickedPlanOf, writePickedPlan } from "@/lib/paywall/picked-plan";

import { AccountScreen } from "./account-screen";
import { GoalScreen } from "./goal-screen";
import { usePrepared } from "./use-prepared";
import { V3Header } from "./v3-header";

const stay = () => () => {};
const useInBrowser = () => useSyncExternalStore(stay, () => true, () => false);

/** /start under FUNNEL_V3 (spec part 1): goal → account → locked → the checkout sheet. Drawn once in the browser. */
export function FunnelV3({ member }: { member: boolean }) {
  const inBrowser = useInBrowser();
  return <main className="min-h-dvh bg-background text-foreground">{inBrowser ? <Body member={member} /> : null}</main>;
}

function readAddress(): { step: V3Step | null; pay: V3Pay; payment: string | null } {
  const q = new URLSearchParams(window.location.search);
  return { step: stepParamOf(q.get("step")), pay: payParamOf(q.get("pay")), payment: q.get("payment") };
}

function Body({ member }: { member: boolean }) {
  const router = useRouter();
  const [first] = useState(() => {
    const answers = readV3Answers(browserStorage("local"));
    const at = readAddress();
    const pick = pickedPlanOf(new URLSearchParams(window.location.search));
    const step = resolveStep(at.step, answers);
    return { answers, step, pay: resolvePay(at.pay, step, answers), payment: at.payment, pick };
  });
  const [answers, setAnswers] = useState<FunnelV3Answers>(first.answers);
  const [step, setStep] = useState<V3Step>(first.step);
  const [pay, setPay] = useState<V3Pay>(first.pay);
  const [notice] = useState(first.payment === "failed" ? "payment-failed" : null);
  const prepared = usePrepared(answers);
  const latest = useRef(answers);
  latest.current = answers;

  useEffect(() => {
    if (first.pick) writePickedPlan(browserStorage("local"), first.pick);
    window.history.replaceState(null, "", v3Href(first.step, first.pay));
  }, [first]);

  useEffect(() => {
    const onPop = () => {
      const at = readAddress();
      const s = resolveStep(at.step, latest.current);
      setStep(s);
      setPay(resolvePay(at.pay, s, latest.current));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const a = latest.current;
    trackStep(step, { goal: a.goal, platform: a.platform, noAccount: a.noAccount === true });
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("main h1")?.focus({ preventScroll: true });
  }, [step]);

  const answer = (patch: Partial<FunnelV3Answers> & Record<string, unknown>) => {
    const next = writeV3Answers(browserStorage("local"), patch);
    setAnswers(next);
    return next;
  };
  const go = (s: V3Step, p: V3Pay = null) => {
    setStep(s);
    setPay(p);
    window.history.pushState(null, "", v3Href(s, p));
  };
  const back = () => {
    const prev = previousStep(step);
    if (prev === null) return router.push("/");
    setStep(prev);
    setPay(null);
    window.history.replaceState(null, "", v3Href(prev));
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col px-5 pb-[calc(env(safe-area-inset-bottom)+28px)] md:min-h-0 md:py-16 lg:max-w-[1040px]">
      <div className="lg:mx-auto lg:w-full lg:max-w-[440px]">
        <V3Header onBack={back} filled={filledOf(step)} />
      </div>
      {step === "goal" ? (
        <div className="flex flex-1 flex-col lg:mx-auto lg:w-full lg:max-w-[440px]">
          <GoalScreen
            value={answers.goal}
            onPick={(goal) => {
              answer({ goal });
              prepared.ensureSession();
              prepared.writeLead({ goal });
            }}
            onDone={() => go("account")}
          />
        </div>
      ) : null}
      {step === "account" ? (
        <div className="flex flex-1 flex-col lg:mx-auto lg:w-full lg:max-w-[440px]">
          <AccountScreen
            handle={answers.handle}
            platform={answers.platform}
            onDone={({ handle, platform }) => {
              answer({ handle, platform, noAccount: undefined });
              prepared.ensureSession();
              prepared.writeLead({ handle, platform, goal: latest.current.goal });
              go("locked");
            }}
            onNoAccount={() => {
              answer({ noAccount: true, handle: undefined });
              prepared.ensureSession();
              prepared.writeLead({ noAccount: true, goal: latest.current.goal });
              go("locked");
            }}
          />
        </div>
      ) : null}
      {/* Task 14 renders the locked screen here; Task 15 the checkout sheet over it. */}
      {step === "locked" ? null : null}
      {member ? null : null}
      {pay ? null : null}
      {notice ? null : null}
    </div>
  );
}
```

The four `null` lines are replaced in Tasks 14–15 (they keep `pay`, `notice`, `member` referenced so lint passes in between). `member` is true for a signed-in account without a plan (no anonymous session is made: `usePrepared` reuses the session).

- [ ] **Step 7: The page** — in `src/app/(funnel)/start/page.tsx`, before the v2 redirect:

```tsx
  if (await isFunnelV3On()) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user && !user.is_anonymous) {
      const { data: sub } = await supabase.from("user_subscriptions").select("*").eq("user_id", user.id).maybeSingle();
      if (payingRow(sub as Record<string, unknown> | null, new Date())) redirect("/home");
    }
    return <FunnelV3 member={Boolean(user && !user.is_anonymous)} />;
  }
```

Imports: `isFunnelV3On` from `@/lib/funnel-next/server-switch`, `payingRow` from `@/lib/billing/free-build`, `FunnelV3` from `@/components/funnel-v3/funnel-v3`. A temporary `src/components/funnel-v3/use-prepared.ts` exporting a no-op `usePrepared` is created in this task so the page builds; Task 13 replaces it.

```ts
"use client";
// Replaced in Task 13.
export function usePrepared(_: unknown) {
  return { session: "idle" as const, checkout: null, ensureSession() {}, writeLead(_p: Record<string, unknown>) {}, prepareCheckout() {}, retry() {} };
}
```

- [ ] **Step 8: Run the tests, expect PASS**; `npx tsc --noEmit -p .`

- [ ] **Step 9: Commit**

```bash
git add src/components/funnel-v3 src/app/\(funnel\)/start/page.tsx
git commit -m "feat(funnel-v3): /start's goal and account screens under FUNNEL_V3"
```

---

### Task 13: What runs behind the screens (`usePrepared`)

**Files:**
- Modify: `src/components/funnel-v3/use-prepared.ts` (replaces the stub)
- Test: `src/components/funnel-v3/__tests__/use-prepared.test.tsx`

**Interfaces:**
- Consumes: `ensureAnonymousSession` (`src/lib/auth/anonymous.ts`), `funnelSessionId` (`src/lib/analytics/funnel-sink.ts`), `readPickedPlan`, `loadWhop` (`@whop/elements`), `POST /api/funnel/lead`, `POST /api/whop/checkout`.
- Produces: `usePrepared(answers: FunnelV3Answers): { session: "idle" | "pending" | "ready" | "failed"; checkout: { id: string; trialApplied: boolean; planId: PaidPlanId } | null; checkoutState: "idle" | "pending" | "ready" | "failed"; ensureSession(): void; writeLead(patch: Record<string, unknown>): void; prepareCheckout(): Promise<{ id: string; trialApplied: boolean } | null>; retry(): void }`.

Rules (spec part 1, "Prepared behind the screens"): the session starts on the first tap and is shared; the lead is written once the session exists and again on each later answer (writes that arrive before the session wait for it, in order; the email write is not awaited by the UI); the checkout is prepared once per visit when `prepareCheckout()` is called (the locked screen calls it on mount) and the session is ready; a failed preparation is tried again on the next call; `loadWhop()` runs once with the first preparation.

- [ ] **Step 1: Write the failing test**

```tsx
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ensureAnonymousSession = vi.fn();
vi.mock("@/lib/auth/anonymous", () => ({ ensureAnonymousSession: () => ensureAnonymousSession() }));
vi.mock("@/lib/analytics/funnel-sink", () => ({ funnelSessionId: () => "11111111-1111-4111-8111-111111111111" }));
const loadWhop = vi.fn(() => ({}));
vi.mock("@whop/elements", () => ({ loadWhop: () => loadWhop() }));

import { usePrepared } from "../use-prepared";

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  ensureAnonymousSession.mockReset();
  loadWhop.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  localStorage.clear();
});

const ok204 = () => new Response(null, { status: 204 });
const okCheckout = () => Response.json({ checkoutConfigId: "ch_1", trialApplied: true, planId: "starter" });

describe("usePrepared", () => {
  it("one session for many taps; lead writes wait for it, in order, with the funnel session id", async () => {
    let resolve!: (v: unknown) => void;
    ensureAnonymousSession.mockReturnValue(new Promise((r) => (resolve = r)));
    fetchMock.mockResolvedValue(ok204());
    const { result } = renderHook(() => usePrepared({}));
    act(() => {
      result.current.ensureSession();
      result.current.ensureSession();
      result.current.writeLead({ goal: "grow" });
      result.current.writeLead({ handle: "sierra", platform: "tiktok" });
    });
    expect(ensureAnonymousSession).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => resolve({ ok: true, userId: "u1", created: true }));
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse(c[1].body));
    expect(bodies).toEqual([
      { goal: "grow", funnelSessionId: "11111111-1111-4111-8111-111111111111" },
      { handle: "sierra", platform: "tiktok", funnelSessionId: "11111111-1111-4111-8111-111111111111" },
    ]);
    expect(result.current.session).toBe("ready");
  });
  it("prepares the checkout once, after the session; loads Whop's script", async () => {
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: "u1", created: false });
    fetchMock.mockImplementation(async (url: string) => (url === "/api/whop/checkout" ? okCheckout() : ok204()));
    const { result } = renderHook(() => usePrepared({ goal: "grow", noAccount: true }));
    await act(async () => void (await result.current.prepareCheckout()));
    await act(async () => void (await result.current.prepareCheckout()));
    const checkoutCalls = fetchMock.mock.calls.filter((c) => c[0] === "/api/whop/checkout");
    expect(checkoutCalls).toHaveLength(1);
    expect(JSON.parse(checkoutCalls[0]![1].body)).toEqual({ planId: "starter", trial: true, funnel: "v3" });
    expect(result.current.checkout).toEqual({ id: "ch_1", trialApplied: true, planId: "starter" });
    expect(loadWhop).toHaveBeenCalledTimes(1);
  });
  it("a failed preparation is tried again on the next call", async () => {
    ensureAnonymousSession.mockResolvedValue({ ok: true, userId: "u1", created: false });
    fetchMock.mockResolvedValueOnce(new Response("no", { status: 500 })).mockResolvedValueOnce(okCheckout());
    const { result } = renderHook(() => usePrepared({}));
    await act(async () => void (await result.current.prepareCheckout()));
    expect(result.current.checkoutState).toBe("failed");
    await act(async () => void (await result.current.prepareCheckout()));
    expect(result.current.checkout?.id).toBe("ch_1");
  });
  it("a failed session is said, and retry asks again", async () => {
    ensureAnonymousSession.mockResolvedValueOnce({ ok: false, error: "x" }).mockResolvedValueOnce({ ok: true, userId: "u1", created: true });
    const { result } = renderHook(() => usePrepared({}));
    await act(async () => result.current.ensureSession());
    expect(result.current.session).toBe("failed");
    await act(async () => result.current.retry());
    expect(result.current.session).toBe("ready");
  });
});
```

- [ ] **Step 2: Run, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/funnel-v3/__tests__/use-prepared.test.tsx`

- [ ] **Step 3: Implement `use-prepared.ts`**

```ts
"use client";

import { loadWhop } from "@whop/elements";
import { useCallback, useRef, useState } from "react";

import { funnelSessionId } from "@/lib/analytics/funnel-sink";
import { ensureAnonymousSession } from "@/lib/auth/anonymous";
import type { FunnelV3Answers } from "@/lib/funnel-v3/answers";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { readPickedPlan } from "@/lib/paywall/picked-plan";
import type { PaidPlanId } from "@/lib/pricing";

type State = "idle" | "pending" | "ready" | "failed";
export type PreparedCheckout = { id: string; trialApplied: boolean; planId: PaidPlanId };

/**
 * What runs behind the pre-pay screens (spec part 1): the anonymous session (a tap starts it; ~3 s measured), the lead
 * writes (queued until the session exists, sent in order), and the Whop checkout session (once per visit, on the
 * locked screen). Nothing here runs on page load.
 */
export function usePrepared(_answers: FunnelV3Answers) {
  const [session, setSession] = useState<State>("idle");
  const [checkoutState, setCheckoutState] = useState<State>("idle");
  const [checkout, setCheckout] = useState<PreparedCheckout | null>(null);
  const sessionRun = useRef<Promise<boolean> | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const checkoutRun = useRef<Promise<PreparedCheckout | null> | null>(null);
  const whopLoaded = useRef(false);

  const startSession = useCallback((): Promise<boolean> => {
    sessionRun.current ??= (async () => {
      setSession("pending");
      const r = await ensureAnonymousSession();
      if (!r.ok) {
        console.error("[funnel-v3] session not made", r.error);
        sessionRun.current = null;
        setSession("failed");
        return false;
      }
      setSession("ready");
      return true;
    })();
    return sessionRun.current;
  }, []);

  const ensureSession = useCallback(() => void startSession(), [startSession]);
  const retry = useCallback(() => {
    sessionRun.current = null;
    void startSession();
  }, [startSession]);

  const writeLead = useCallback(
    (patch: Record<string, unknown>) => {
      const body = JSON.stringify({ ...patch, funnelSessionId: funnelSessionId() });
      writes.current = writes.current.then(async () => {
        if (!(await startSession())) return;
        const res = await fetch("/api/funnel/lead", { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(() => null);
        if (!res?.ok) console.error("[funnel-v3] lead not written", res?.status ?? "network");
      });
    },
    [startSession],
  );

  const prepareCheckout = useCallback((): Promise<PreparedCheckout | null> => {
    if (!whopLoaded.current) {
      whopLoaded.current = true;
      try {
        loadWhop();
      } catch (e) {
        console.warn("[funnel-v3] Whop's script not preloaded", e);
      }
    }
    checkoutRun.current ??= (async () => {
      setCheckoutState("pending");
      const planId = readPickedPlan(browserStorage("local"))?.plan ?? "starter";
      const ready = (await startSession()) ? await fetch("/api/whop/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, trial: true, funnel: "v3" }),
      }).catch(() => null) : null;
      const data = ready?.ok ? ((await ready.json().catch(() => null)) as { checkoutConfigId?: string; trialApplied?: boolean } | null) : null;
      if (!data?.checkoutConfigId) {
        console.error("[funnel-v3] checkout not prepared", ready?.status ?? "no session");
        checkoutRun.current = null;
        setCheckoutState("failed");
        return null;
      }
      const prepared = { id: data.checkoutConfigId, trialApplied: Boolean(data.trialApplied), planId };
      setCheckout(prepared);
      setCheckoutState("ready");
      return prepared;
    })();
    return checkoutRun.current;
  }, [startSession]);

  /** Whop refused the prepared session when it mounted: one new one. */
  const renewCheckout = useCallback(() => {
    checkoutRun.current = null;
    setCheckout(null);
    return prepareCheckout();
  }, [prepareCheckout]);

  return { session, checkout, checkoutState, ensureSession, writeLead, prepareCheckout, renewCheckout, retry };
}
```

(The test's first case asserts `planId: "starter"` and `trial: true` from a clean store; `loadWhop()` is called only for the side effect of loading the script: Whop's `WhopElements` later calls it again and gets the loaded one.)

- [ ] **Step 4: Run, expect PASS**; also run Task 12's test (the flow still mocks the hook).

- [ ] **Step 5: Commit**

```bash
git add src/components/funnel-v3/use-prepared.ts src/components/funnel-v3/__tests__/use-prepared.test.tsx
git commit -m "feat(funnel-v3): session, lead and checkout prepared behind the screens"
```

---

### Task 14: The locked screen (phone and desktop)

**Files:**
- Create: `src/components/funnel-v3/locked-screen.tsx`, `src/components/funnel-v3/example-result.tsx`
- Modify: `src/components/funnel-v3/funnel-v3.tsx` (render it for `step === "locked"`)
- Test: `src/components/funnel-v3/__tests__/locked-screen.test.tsx`

**Interfaces:**
- Consumes: `PaleRing` (`src/components/audience-next/ring-card.tsx`), `FLOP_TO_VIRAL` (`src/components/marketing/attila/flop-to-viral-data.ts`), `V3_WORDS`, `lockedPrice`, `getPlan`, `readPickedPlan`, `usePrepared`'s result.
- Produces: `<LockedScreen answers prepared notice onBuild />`; `<ExampleResult />`.

Layout (v6 boards): phone — one column; above the fold the ring (232 px wide, `PaleRing` scaled with a `transform: scale()` wrapper so its 286 px layout fits) with a padlock badge and "1,000 viewers"; the title, the ready line, the Set-up card (three rows, the last padlocked); "Built on 10,283,914 analyzed videos"; a pinned bottom bar (sticky, `bottom: 0`, the page's ground behind it) with the button and the price line. Below the fold: the Example card and the Sierra pair, captions under the stills. Desktop ≥ 1024 px: two columns (ring left 1fr, content right 440 px), the Example and the pair below in two columns, the button repeated after them; no sticky bar.

- [ ] **Step 1: Write the failing test**

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/audience-next/ring-card", () => ({ PaleRing: () => <div data-testid="pale-ring" /> }));

import { LockedScreen } from "../locked-screen";

const prepared = (over: Record<string, unknown> = {}) => ({ session: "ready", checkout: { id: "ch", trialApplied: true, planId: "starter" }, checkoutState: "ready", prepareCheckout: vi.fn(async () => null), retry: vi.fn(), ...over });

describe("LockedScreen", () => {
  it("named: the account, the goal, the first Test, the price, the proof", () => {
    render(<LockedScreen answers={{ goal: "grow", handle: "sierra", platform: "tiktok" }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    expect(screen.getByRole("heading", { name: "Your audience is ready to build" })).toBeTruthy();
    expect(screen.getByText("1,000 simulated viewers, built from your videos.")).toBeTruthy();
    expect(screen.getByText("@sierra")).toBeTruthy();
    expect(screen.getByText("Your account · TikTok")).toBeTruthy();
    expect(screen.getByText("More views")).toBeTruthy();
    expect(screen.getByText("First Test: see your result")).toBeTruthy();
    expect(screen.getByText("Built on 10,283,914 analyzed videos")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Build my audience for $1" }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("3-day trial, then $49/mo. Cancel anytime.").length).toBeGreaterThan(0);
    expect(screen.getByText("Example")).toBeTruthy();
    expect(screen.getByText("2M views")).toBeTruthy();
    expect(screen.getByText("Posted first")).toBeTruthy();
    expect(screen.queryByText(/MOCK/)).toBeNull();
  });
  it("no account: the niche and the first video", () => {
    render(<LockedScreen answers={{ goal: "sell", noAccount: true }} prepared={prepared() as never} notice={null} onBuild={() => {}} />);
    expect(screen.getByText("1,000 simulated viewers, built from your niche.")).toBeTruthy();
    expect(screen.getByText("Your niche")).toBeTruthy();
    expect(screen.getByText("Add it after you unlock")).toBeTruthy();
    expect(screen.getByText("First Test: add one after you unlock")).toBeTruthy();
  });
  it("prepares the checkout on mount; a refused trial shows the plan's price", () => {
    const p = prepared({ checkout: { id: "ch", trialApplied: false, planId: "starter" } });
    render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={p as never} notice={null} onBuild={() => {}} />);
    expect(p.prepareCheckout).toHaveBeenCalled();
    expect(screen.getAllByRole("button", { name: "Get Creator for $49/mo" }).length).toBeGreaterThan(0);
  });
  it("a failed payment's sentence; a failed session's sentence and retry", () => {
    const p = prepared({ session: "failed" });
    render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={p as never} notice="payment-failed" onBuild={() => {}} />);
    expect(screen.getByText("The payment didn't go through. Nothing was charged.")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Build my audience for $1" })[0]!);
    expect(p.retry).toHaveBeenCalled();
  });
  it("the button opens the sheet", () => {
    const onBuild = vi.fn();
    render(<LockedScreen answers={{ goal: "grow", noAccount: true }} prepared={prepared() as never} notice={null} onBuild={onBuild} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Build my audience for $1" })[0]!);
    expect(onBuild).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/funnel-v3/__tests__/locked-screen.test.tsx`

- [ ] **Step 3: Implement `example-result.tsx`** (the prototype's ten arcs, two kept, eight left in the app's "who left" coral)

```tsx
import { V3_WORDS } from "@/lib/funnel-v3/words";

const W = V3_WORDS.locked.example;
/** Two wedges stayed to the end, eight swiped away (the Example's story). */
const LEFT = [false, false, true, true, true, true, true, true, true, true];

function arcs(c: number, r: number, gapDeg: number): string[] {
  const G = 10, gap = (gapDeg * Math.PI) / 180, th = (2 * Math.PI) / G - gap;
  return Array.from({ length: G }, (_, g) => {
    const a = -Math.PI / 2 + gap / 2 + g * (th + gap), b = a + th;
    return `M${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}A${r} ${r} 0 0 1 ${(c + r * Math.cos(b)).toFixed(2)} ${(c + r * Math.sin(b)).toFixed(2)}`;
  });
}
const PATHS = arcs(32, 27, 5);

/** "What a Test shows you · Example" (owner: keep the examples, labelled). */
export function ExampleResult({ wide = false }: { wide?: boolean }) {
  return (
    <section className="rounded-3xl bg-surface p-5 shadow-[var(--shadow-rest)]">
      <div className="flex items-center justify-between">
        <h2 className="text-ui font-[640] text-foreground">{W.label}</h2>
        <span className="rounded-full bg-surface-sunken px-2.5 py-1 text-meta font-[560] text-foreground-secondary">{W.tag}</span>
      </div>
      {wide ? <p className="mt-1 text-meta text-foreground-secondary">{W.desktopLine}</p> : null}
      <div className="mt-4 flex items-center gap-4">
        <svg viewBox="0 0 64 64" className="size-16 shrink-0" aria-hidden>
          {PATHS.map((d, i) => (
            <path key={i} d={d} fill="none" strokeWidth={6} strokeLinecap="round" style={{ stroke: LEFT[i] ? "var(--color-below)" : "var(--color-foreground)" }} />
          ))}
        </svg>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-meta font-[560] tabular-nums text-foreground-secondary">{W.at}</span>
          <span className="text-title font-[640] text-foreground">{W.title}</span>
          <span className="text-ui text-foreground-secondary">{W.line}</span>
          <span className="text-ui font-[560] text-foreground">{W.fix}</span>
        </div>
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Implement `locked-screen.tsx`**

```tsx
"use client";

import { useEffect } from "react";

import { PaleRing } from "@/components/audience-next/ring-card";
import { FLOP_TO_VIRAL } from "@/components/marketing/attila/flop-to-viral-data";
import { handleOf } from "@/components/marketing/attila/ledger-data";
import { Button } from "@/components/ui/button";
import type { FunnelV3Answers } from "@/lib/funnel-v3/answers";
import { lockedPrice, V3_WORDS } from "@/lib/funnel-v3/words";
import { getPlan } from "@/lib/pricing";
import { cn } from "@/lib/utils";

import type { usePrepared } from "./use-prepared";
import { ExampleResult } from "./example-result";

const W = V3_WORDS.locked;
type Prepared = ReturnType<typeof usePrepared>;

function Lock() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden>
      <path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <rect x="3" y="7" width="10" height="7" rx="2" fill="currentColor" />
    </svg>
  );
}

function Row({ title, line, locked = false, initial }: { title: string; line: string; locked?: boolean; initial?: string }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-ui font-[640] text-foreground">
        {initial ?? (locked ? <Lock /> : "✓")}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-ui font-[640] text-foreground">{title}</span>
        <span className="text-meta text-foreground-secondary">{line}</span>
      </span>
      {locked ? <span className="text-foreground-muted"><Lock /></span> : null}
    </li>
  );
}

export function LockedScreen({ answers, prepared, notice, onBuild }: { answers: FunnelV3Answers; prepared: Prepared; notice: "payment-failed" | null; onBuild(): void }) {
  const named = Boolean(answers.handle) && !answers.noAccount;
  const platform = answers.platform === "instagram" ? "Instagram" : "TikTok";
  const plan = getPlan(prepared.checkout?.planId ?? "starter");
  const price = lockedPrice(plan, prepared.checkout?.trialApplied ?? true);
  const { prepareCheckout } = prepared;
  useEffect(() => void prepareCheckout(), [prepareCheckout]);

  const press = () => (prepared.session === "failed" ? prepared.retry() : onBuild());
  const busy = prepared.session === "pending" || prepared.session === "idle";
  const action = (className?: string) => (
    <div className={cn("flex flex-col gap-2", className)}>
      {notice === "payment-failed" ? <p role="alert" className="text-ui font-[560] text-foreground">{W.paymentFailed}</p> : null}
      {prepared.session === "failed" ? <p role="alert" className="text-ui font-[560] text-foreground">{W.failed}</p> : null}
      <Button variant="primary" size="xl" className="w-full" onClick={press} aria-busy={busy || undefined}>
        {price.button}
      </Button>
      <p className="text-center text-meta text-foreground-secondary">{price.line}</p>
    </div>
  );

  return (
    <div className="flex flex-1 flex-col">
      <div className="lg:grid lg:grid-cols-[1fr_440px] lg:items-center lg:gap-16">
        <div className="relative mx-auto mt-4 flex size-[232px] items-center justify-center lg:size-[320px]">
          <div className="origin-center scale-[0.81] lg:scale-[1.12]">
            <PaleRing />
          </div>
          <span className="absolute flex flex-col items-center gap-1 text-foreground">
            <span className="flex size-10 items-center justify-center rounded-full bg-surface shadow-[var(--shadow-rest)]"><Lock /></span>
            <span className="text-meta font-[560] text-foreground-secondary">{W.ringLabel}</span>
          </span>
        </div>
        <div>
          <h1 tabIndex={-1} className="mt-6 text-3xl font-bold leading-[35px] text-foreground outline-none" style={{ letterSpacing: "-0.035em" }}>
            {W.title}
          </h1>
          <p className="mt-2 text-ui text-foreground-secondary">{W.readyLine(!named)}</p>
          <section className="mt-5 rounded-3xl bg-surface px-4 py-1 shadow-[var(--shadow-rest)]">
            <h2 className="sr-only">{W.setUp}</h2>
            <p aria-hidden className="pt-3 text-meta font-[560] text-foreground-secondary">{W.setUp}</p>
            <ul className="divide-y divide-border">
              <Row title={W.accountTitle(named ? answers.handle! : null)} line={W.accountLine(named ? platform : null)} initial={named ? answers.handle![0]!.toUpperCase() : undefined} />
              <Row title={answers.goal === "sell" ? V3_WORDS.goal.sell.title : V3_WORDS.goal.grow.title} line={W.goalLine} />
              <Row title={W.firstTitle(named)} line={W.firstLine(named)} locked />
            </ul>
          </section>
          <p className="mt-4 text-center text-meta text-foreground-secondary lg:text-left">{W.builtOn}</p>
          {action("mt-3 hidden lg:flex")}
        </div>
      </div>

      <div className="mt-10 grid gap-4 lg:grid-cols-2">
        <ExampleResult />
        <section className="rounded-3xl bg-surface p-5 shadow-[var(--shadow-rest)]">
          <h2 className="text-ui font-[640] text-foreground">{W.pair.title}</h2>
          <p className="text-meta text-foreground-secondary">@{handleOf(FLOP_TO_VIRAL.hit.url)} {W.pair.by}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {[
              { run: FLOP_TO_VIRAL.hit, when: W.pair.first },
              { run: FLOP_TO_VIRAL.flop, when: W.pair.again },
            ].map(({ run, when }) => (
              <figure key={run.url} className="flex flex-col gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- the landing's own stills, already sized */}
                <img src={run.still} alt="" loading="lazy" fetchPriority="low" className="aspect-[9/16] w-full rounded-2xl object-cover" />
                <figcaption className="flex flex-col">
                  <span className="text-ui font-[640] text-foreground">{W.pair.views(run.views)}</span>
                  <span className="text-meta text-foreground-secondary">{when}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      </div>
      {action("mt-6 hidden lg:flex lg:mx-auto lg:w-[440px]")}

      <div className="sticky bottom-0 -mx-5 mt-6 bg-background px-5 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-3 lg:hidden">{action()}</div>
    </div>
  );
}
```

Check before writing: `FLOP_TO_VIRAL.hit` is the 2M post (posted first), `.flop` the 604 (posted again): confirm against `flop-to-viral-data.ts:32-60` and `inOrder`.

In `funnel-v3.tsx` replace the locked placeholder with:

```tsx
      {step === "locked" ? (
        <LockedScreen answers={answers} prepared={prepared} notice={notice} onBuild={() => go("locked", "email")} />
      ) : null}
```

(and remove the `{member ? null : null}`-style placeholders that Task 14 and 15 no longer need; keep `member` passed to the sheet in Task 15).

- [ ] **Step 5: Run the tests, expect PASS**

- [ ] **Step 6: Commit**

```bash
git add src/components/funnel-v3/locked-screen.tsx src/components/funnel-v3/example-result.tsx src/components/funnel-v3/funnel-v3.tsx src/components/funnel-v3/__tests__/locked-screen.test.tsx
git commit -m "feat(funnel-v3): the locked screen, phone and desktop"
```

---

### Task 15: The checkout sheet (step 1 email, step 2 Whop)

**Files:**
- Create: `src/components/funnel-v3/checkout-sheet.tsx`
- Modify: `src/components/funnel-v3/funnel-v3.tsx`
- Test: `src/components/funnel-v3/__tests__/checkout-sheet.test.tsx`

**Interfaces:**
- Consumes: `WhopCheckout`, `WHITE_SHEET` (Task 11), `trialTimeline` (Task 4), `cleanEmail` (Task 3), `trackStep`, `track("checkout_open")`, `FUNNEL_V3_RETURN_PATH`, `usePrepared`'s `checkout` / `prepareCheckout` / `renewCheckout` / `writeLead`.
- Produces: `<CheckoutSheet pay answers prepared onEmail onCard onClose onPaid />`.

Behaviour: phone — a white bottom sheet (rounded top 24, max-height `calc(100dvh - 24px)`, scrolls inside) over a dimmed locked screen; desktop ≥ 1024 — a centred white dialog 480 px. A `Dialog` from `@/components/ui/dialog` with the `WHITE_SHEET` style (as the modal) covers focus trap and Esc. Step 1: the timeline, the email field (`type="email"`, `autoComplete="email"`, `inputMode="email"`), Continue (disabled until `cleanEmail` reads); Continue → `onEmail(email)` (the flow keeps it, writes the lead, moves to `pay=card` at once). Step 2: title "Start your trial", "Change email" (back to step 1), `WhopCheckout` with the prepared id (`prepareCheckout()` awaited if not ready; Whop's skeleton shows meanwhile), `buyerEmail`, `lockBuyerEmail`, `returnUrl = origin + FUNNEL_V3_RETURN_PATH`; `onFail` → `renewCheckout()` once, a second failure → "Checkout didn't open. Try again in a minute."; `onPaid` → `track("checkout_paid", { planId, trial, funnel: "v3" })` then `onPaid()` (the flow `window.location.assign(FUNNEL_V3_RETURN_PATH)`; Whop may navigate first). `checkout_open` on the sheet's first open; `funnel_step` `checkout_email` / `checkout_card` per step shown. The footer line "Secured by Whop. Cancel anytime in Settings." under step 2.

- [ ] **Step 1: Write the failing test**

```tsx
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const track = vi.fn();
vi.mock("@/lib/analytics/funnel-events", async (o) => ({ ...(await o<object>()), track }));
const whop: Array<Record<string, unknown>> = [];
vi.mock("@/components/checkout/whop-checkout", async (o) => ({
  ...(await o<object>()),
  WhopCheckout: (p: Record<string, unknown>) => (whop.push(p), <div data-testid="whop" />),
}));

import { CheckoutSheet } from "../checkout-sheet";

const prepared = () => ({
  checkout: { id: "ch_1", trialApplied: true, planId: "starter" },
  prepareCheckout: vi.fn(async () => ({ id: "ch_1", trialApplied: true, planId: "starter" })),
  renewCheckout: vi.fn(async () => ({ id: "ch_2", trialApplied: true, planId: "starter" })),
});

beforeEach(() => {
  whop.length = 0;
  track.mockClear();
  // Only the clock: Radix's dialog uses real timers for its focus scope.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-10T15:00:00"));
});

describe("CheckoutSheet", () => {
  it("step 1: the dated timeline, the email, Continue", () => {
    const onEmail = vi.fn();
    render(<CheckoutSheet pay="email" answers={{ goal: "grow", handle: "sierra", platform: "tiktok" }} prepared={prepared() as never} onEmail={onEmail} onCard={() => {}} onClose={() => {}} onPaid={() => {}} />);
    expect(screen.getByText("How your trial works")).toBeTruthy();
    expect(screen.getByText("Dec 12")).toBeTruthy();
    expect(screen.getByText("Dec 13")).toBeTruthy();
    expect(screen.getByText("Creator, $49/mo")).toBeTruthy();
    const cont = screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
    expect(cont.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: " Ana@Example.com " } });
    fireEvent.click(cont);
    expect(onEmail).toHaveBeenCalledWith("ana@example.com");
    expect(track).toHaveBeenCalledWith("checkout_open", expect.anything());
    expect(track).toHaveBeenCalledWith("funnel_step", expect.objectContaining({ step: "checkout_email" }));
  });
  it("step 2: Whop's form with the prepared session and the email locked", () => {
    render(<CheckoutSheet pay="card" answers={{ goal: "grow", noAccount: true, email: "ana@example.com" }} prepared={prepared() as never} onEmail={() => {}} onCard={() => {}} onClose={() => {}} onPaid={() => {}} />);
    expect(screen.getByRole("heading", { name: "Start your trial" })).toBeTruthy();
    expect(whop[0]).toMatchObject({ sessionId: "ch_1", buyerEmail: "ana@example.com", lockBuyerEmail: true });
    expect(String(whop[0]!.returnUrl)).toMatch(/\/home\?funnel=paid$/);
    expect(screen.getByText("Secured by Whop. Cancel anytime in Settings.")).toBeTruthy();
  });
  it("a refused session is made again once, then the sentence", async () => {
    const p = prepared();
    render(<CheckoutSheet pay="card" answers={{ goal: "grow", noAccount: true, email: "a@b.co" }} prepared={p as never} onEmail={() => {}} onCard={() => {}} onClose={() => {}} onPaid={() => {}} />);
    await act(async () => (whop.at(-1)!.onFail as (r: string) => void)("expired"));
    expect(p.renewCheckout).toHaveBeenCalledTimes(1);
    await act(async () => (whop.at(-1)!.onFail as (r: string) => void)("expired"));
    expect(screen.getByText("Checkout didn't open. Try again in a minute.")).toBeTruthy();
  });
  it("paid: checkout_paid, then onPaid", () => {
    const onPaid = vi.fn();
    render(<CheckoutSheet pay="card" answers={{ goal: "grow", noAccount: true, email: "a@b.co" }} prepared={prepared() as never} onEmail={() => {}} onCard={() => {}} onClose={() => {}} onPaid={onPaid} />);
    (whop[0]!.onPaid as () => void)();
    expect(track).toHaveBeenCalledWith("checkout_paid", { planId: "starter", trial: true, funnel: "v3" });
    expect(onPaid).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run, expect FAIL** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/funnel-v3/__tests__/checkout-sheet.test.tsx`

- [ ] **Step 3: Implement `checkout-sheet.tsx`**

```tsx
"use client";

import { useEffect, useId, useRef, useState } from "react";

import { WHITE_SHEET, WhopCheckout } from "@/components/checkout/whop-checkout";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { track } from "@/lib/analytics/funnel-events";
import { cleanEmail, type FunnelV3Answers } from "@/lib/funnel-v3/answers";
import { trackStep } from "@/lib/funnel-v3/events";
import { FUNNEL_V3_RETURN_PATH } from "@/lib/funnel-v3/return";
import { trialTimeline } from "@/lib/funnel-v3/timeline";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import { getPlan } from "@/lib/pricing";

import type { usePrepared } from "./use-prepared";

const W = V3_WORDS.checkout;
type Prepared = Pick<ReturnType<typeof usePrepared>, "checkout" | "prepareCheckout" | "renewCheckout">;

export function CheckoutSheet({
  pay,
  answers,
  prepared,
  onEmail,
  onCard,
  onClose,
  onPaid,
}: {
  pay: "email" | "card";
  answers: FunnelV3Answers;
  prepared: Prepared;
  onEmail(email: string): void;
  onCard(): void;
  onClose(): void;
  onPaid(): void;
}) {
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      track("checkout_open", { planId: prepared.checkout?.planId ?? "starter", trial: true });
    }
  }, [prepared.checkout?.planId]);
  useEffect(() => trackStep(pay === "email" ? "checkout_email" : "checkout_card", { goal: answers.goal, noAccount: answers.noAccount === true }), [pay, answers.goal, answers.noAccount]);

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent
        size="lg"
        style={WHITE_SHEET}
        className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:top-auto max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl max-h-[calc(100dvh-24px)] overflow-y-auto p-0 lg:w-[480px]"
        aria-describedby={undefined}
      >
        {pay === "email" ? <EmailStep answers={answers} onEmail={onEmail} /> : <CardStep answers={answers} prepared={prepared} onChange={onCard} onPaid={onPaid} />}
      </DialogContent>
    </Dialog>
  );
}

function EmailStep({ answers, onEmail }: { answers: FunnelV3Answers; onEmail(email: string): void }) {
  const id = useId();
  const [raw, setRaw] = useState(answers.email ?? "");
  const email = cleanEmail(raw);
  const plan = getPlan("starter");
  const rows = trialTimeline(new Date(), plan, answers.noAccount === true);
  return (
    <form
      noValidate
      className="flex flex-col gap-5 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (email) onEmail(email);
      }}
    >
      <DialogTitle className="text-title font-[640] text-foreground">{W.howTitle}</DialogTitle>
      <ol className="flex flex-col gap-4">
        {rows.map((r) => (
          <li key={r.title} className="grid grid-cols-[72px_1fr] gap-3">
            <span className="text-meta font-[640] text-foreground">{r.when}</span>
            <span className="flex flex-col">
              <span className="text-ui font-[640] text-foreground">{r.title}</span>
              <span className="text-meta text-foreground-secondary">{r.line}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-meta font-[560] text-foreground">{W.emailLabel}</label>
        <input
          id={id}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          className="h-14 rounded-2xl border border-border bg-surface px-4 text-[17px] text-foreground outline-none focus:shadow-[0_0_0_2px_var(--color-foreground)]"
          aria-describedby={`${id}-help`}
        />
        <p id={`${id}-help`} className="text-meta text-foreground-secondary">{W.emailHelp}</p>
      </div>
      <Button type="submit" variant="primary" size="xl" className="w-full" disabled={!email}>
        {W.continue}
      </Button>
    </form>
  );
}

function CardStep({ answers, prepared, onChange, onPaid }: { answers: FunnelV3Answers; prepared: Prepared; onChange(): void; onPaid(): void }) {
  const [id, setId] = useState<string | null>(prepared.checkout?.id ?? null);
  const [failed, setFailed] = useState(false);
  const renewed = useRef(false);
  useEffect(() => {
    if (id) return;
    let live = true;
    void prepared.prepareCheckout().then((c) => live && (c ? setId(c.id) : setFailed(true)));
    return () => {
      live = false;
    };
  }, [id, prepared]);
  const fail = async (reason: string) => {
    console.error("[funnel-v3] Whop refused the checkout", reason);
    if (renewed.current) return setFailed(true);
    renewed.current = true;
    const next = await prepared.renewCheckout();
    if (next) setId(next.id);
    else setFailed(true);
  };
  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex items-center justify-between">
        <DialogTitle asChild>
          <h2 className="text-title font-[640] text-foreground">{W.cardTitle}</h2>
        </DialogTitle>
        <button type="button" onClick={onChange} className="text-meta font-[560] text-foreground-secondary underline-offset-4 hover:underline">
          {W.changeEmail}
        </button>
      </div>
      {failed ? <p role="alert" className="text-ui text-foreground">{W.failed}</p> : null}
      {id && !failed ? (
        <WhopCheckout
          key={id}
          sessionId={id}
          returnUrl={`${window.location.origin}${FUNNEL_V3_RETURN_PATH}`}
          buyerEmail={answers.email}
          lockBuyerEmail
          onFail={(r) => void fail(r)}
          onPaid={() => {
            track("checkout_paid", { planId: prepared.checkout?.planId ?? "starter", trial: prepared.checkout?.trialApplied ?? true, funnel: "v3" });
            onPaid();
          }}
        />
      ) : null}
      <p className="text-center text-meta text-foreground-secondary">{W.secured}</p>
    </div>
  );
}
```

Check `DialogTitle`'s props in `src/components/ui/dialog.tsx` (Radix: `asChild` is supported); if `DialogContent` has no `size` prop or its classes fight the bottom-sheet classes, follow `checkout-modal.tsx`'s usage and adjust only the classes. `FUNNEL_EVENTS`'s `checkout_paid` payload type: the existing call passes `{ planId, trial, funnel }`; `funnel: "v3"` is a string, check the payload type allows it (widen the type if it is `boolean | "v2"`).

- [ ] **Step 4: Wire it in `funnel-v3.tsx`**

```tsx
      {step === "locked" && pay ? (
        <CheckoutSheet
          pay={pay}
          answers={answers}
          prepared={prepared}
          onEmail={(email) => {
            answer({ email });
            prepared.writeLead({ email });
            go("locked", "card");
          }}
          onCard={() => go("locked", "email")}
          onClose={() => go("locked")}
          onPaid={() => window.location.assign(FUNNEL_V3_RETURN_PATH)}
        />
      ) : null}
```

Remove the remaining placeholder lines from Task 12. `go("locked")` from the sheet pushes the address, so Back reopens it: acceptable and matches the browser's model.

- [ ] **Step 5: Run every funnel-v3 test, expect PASS** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/funnel-v3 src/lib/funnel-v3`

- [ ] **Step 6: Commit**

```bash
git add src/components/funnel-v3/checkout-sheet.tsx src/components/funnel-v3/funnel-v3.tsx src/components/funnel-v3/__tests__/checkout-sheet.test.tsx
git commit -m "feat(funnel-v3): the white 2-step checkout sheet, email then Whop's form"
```

---

### Task 16: The landing under v3

**Files:**
- Test: `src/components/marketing/attila/__tests__/start-link.v3.test.tsx`
- Modify only if the test fails: `src/components/marketing/attila/start-link.tsx`, `handle-field.tsx`, `float-start.tsx`

**Interfaces:**
- Consumes: Task 1 (v2 yields in the browser).
- Produces: with the `funnel_v3=1` cookie, every visitor's start button is a link to `/start` (a plan card's to `/start?plan=…`), the hero and close show their "Try for $1" buttons (no @ field), `landing_start` is tracked.

- [ ] **Step 1: Write the test**

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const track = vi.fn();
vi.mock("@/lib/analytics/funnel-events", async (o) => ({ ...(await o<object>()), track }));

import { HandleField } from "../handle-field";
import { StartLink } from "../start-link";

afterEach(() => {
  document.cookie = "funnel_v2=; max-age=0";
  document.cookie = "funnel_v3=; max-age=0";
});

describe("landing under v3", () => {
  it("the hero's field is a plain button to /start when v3 is on, even with v2's cookie", () => {
    document.cookie = "funnel_v2=1";
    document.cookie = "funnel_v3=1";
    render(<HandleField variant="ink" where="hero" />);
    const link = screen.getByRole("link", { name: /Try for \$1/ });
    expect(link.getAttribute("href")).toBe("/start");
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(link);
    expect(track).toHaveBeenCalledWith("landing_start", expect.objectContaining({ where: "main" }));
  });
  it("a plan card keeps its pick in the address", () => {
    document.cookie = "funnel_v3=1";
    render(<StartLink variant="ink" plan="pro" label="Try Pro for $1" />);
    expect(screen.getByRole("link", { name: /Try Pro for \$1/ }).getAttribute("href")).toBe("/start?plan=pro");
  });
});
```

(`priceWords().headerAction` is "Try for $1" and `startHref("pro")` is `/start?plan=pro` at `33981de1`; if either changed, assert what the code says and note it.)

- [ ] **Step 2: Run it** — `NODE_OPTIONS=--no-experimental-webstorage npx vitest run src/components/marketing/attila/__tests__/start-link.v3.test.tsx`. Expected: PASS already (Task 1 made `useFunnelOn()` false under v3, so `HandleField` renders `StartLink` and `StartLink` links to `startHref`). If it fails, fix the component that still reads the v2 cookie directly and run again.

- [ ] **Step 3: Commit**

```bash
git add src/components/marketing/attila/__tests__/start-link.v3.test.tsx
git commit -m "test(funnel-v3): the landing's start buttons lead to /start under v3"
```

---

### Task 17: The flow in a real browser (Playwright, production build)

**Files:**
- Create: `e2e/funnel-v3.spec.ts`
- Modify: `e2e/playwright.config.ts` (a `funnel-v3` project: `testMatch: /funnel-v3\.spec\.ts/`, no storage state; add `/funnel-v3\.spec\.ts/` to the `chromium` project's `testIgnore`)

**Interfaces:**
- Consumes: everything above. Whop and the two app routes that cost or write (`/api/whop/checkout`, `/api/funnel/lead`) are stubbed with `page.route`; Supabase's anonymous sign-in is stubbed too (`**/auth/v1/signup` → a fake session JSON), so the run creates no users.

- [ ] **Step 1: Write the spec**

```ts
import { expect, test, type Page } from "@playwright/test";

/*
 * Funnel v3 on a production build, its server on preview:
 *   NEXT_PUBLIC_NEW_LOOK=true npm run build && FUNNEL_V3=preview npx next start -H 127.0.0.1 -p 3048
 *   E2E_BASE_URL=http://127.0.0.1:3048 npx playwright test --config=e2e/playwright.config.ts --project=funnel-v3
 * One browser context per viewport. Nothing real is created: sign-in, the lead and the checkout are stubbed here.
 */

const VIEWPORTS = [
  { name: "phone", viewport: { width: 390, height: 844 } },
  { name: "desktop", viewport: { width: 1440, height: 900 } },
] as const;

async function stub(page: Page) {
  const leads: unknown[] = [];
  await page.route("**/auth/v1/signup**", (r) =>
    r.fulfill({
      json: {
        access_token: "e2e",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: "e2e",
        user: { id: "00000000-0000-4000-8000-0000000000e2", aud: "authenticated", role: "authenticated", is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
      },
    }),
  );
  await page.route("**/api/funnel/lead", async (r) => (leads.push(JSON.parse(r.request().postData() ?? "{}")), r.fulfill({ status: 204 })));
  await page.route("**/api/whop/checkout", (r) => r.fulfill({ json: { checkoutConfigId: "ch_e2e", planId: "starter", trialApplied: true, trialDenied: false } }));
  await page.route("**/js.whop.com/**", (r) => r.fulfill({ status: 200, contentType: "text/javascript", body: "" }));
  return leads;
}

for (const v of VIEWPORTS) {
  test.describe(`funnel v3 (${v.name})`, () => {
    test.use({ viewport: v.viewport });

    test("landing → goal → account → locked → email → card", async ({ page }) => {
      const leads = await stub(page);
      await page.goto("/?funnel=v3");
      await page.getByRole("link", { name: /Try (Attila )?for \$1/ }).first().click();
      await expect(page).toHaveURL(/\/start\?step=goal$/);
      await page.screenshot({ path: `test-results/funnel-v3-${v.name}-1-goal.png` });
      await page.getByText("More views").click();
      await expect(page).toHaveURL(/step=account/);
      await page.getByLabel("Your @").fill("sierra");
      await page.screenshot({ path: `test-results/funnel-v3-${v.name}-2-account.png` });
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "Your audience is ready to build" })).toBeVisible();
      await expect(page.getByText("First Test: see your result")).toBeVisible();
      await page.screenshot({ path: `test-results/funnel-v3-${v.name}-3-locked.png`, fullPage: true });
      await page.getByRole("button", { name: "Build my audience for $1" }).first().click();
      await expect(page).toHaveURL(/pay=email/);
      await page.getByLabel("Email").fill("e2e+v3@example.com");
      await page.screenshot({ path: `test-results/funnel-v3-${v.name}-4-email.png` });
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page).toHaveURL(/pay=card/);
      await expect(page.getByRole("heading", { name: "Start your trial" })).toBeVisible();
      await page.screenshot({ path: `test-results/funnel-v3-${v.name}-5-card.png` });
      expect(leads).toEqual(
        expect.arrayContaining([expect.objectContaining({ goal: "grow" }), expect.objectContaining({ handle: "sierra" }), expect.objectContaining({ email: "e2e+v3@example.com" })]),
      );
    });

    test("Back walks the sheet, then the steps; a reload keeps the step", async ({ page }) => {
      await stub(page);
      await page.goto("/?funnel=v3");
      await page.goto("/start");
      await page.getByText("More sales").click();
      await page.getByRole("button", { name: "I don't have an account yet" }).click();
      await expect(page.getByText("Your niche")).toBeVisible();
      await page.reload();
      await expect(page.getByText("Your niche")).toBeVisible();
      await page.getByRole("button", { name: "Build my audience for $1" }).first().click();
      await page.goBack();
      await expect(page).toHaveURL(/step=locked$/);
    });

    test("a failed off-site payment comes back to the locked screen with the sentence", async ({ page }) => {
      await stub(page);
      await page.goto("/?funnel=v3");
      await page.goto("/start");
      await page.getByText("More views").click();
      await page.getByRole("button", { name: "I don't have an account yet" }).click();
      await page.goto("/start?step=locked&payment=failed");
      await expect(page.getByText("The payment didn't go through. Nothing was charged.")).toBeVisible();
    });
  });
}

test("FUNNEL_V3 off for this browser: the landing is as today", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("form[data-handle-field]").or(page.getByRole("link", { name: /Try (Attila )?for \$1/ })).first()).toBeVisible();
});
```

- [ ] **Step 2: Build and run** (one server, stopped afterwards):

```bash
NEXT_PUBLIC_NEW_LOOK=true npm run build
FUNNEL_V3=preview npx next start -H 127.0.0.1 -p 3048 &   # note the PID
E2E_BASE_URL=http://127.0.0.1:3048 npx playwright test --config=e2e/playwright.config.ts --project=funnel-v3
kill <PID>; lsof -ti:3048 -sTCP:LISTEN   # must print nothing
```

Expected: all tests pass. Fix and re-run on failure (no `test.only`, no retries added).

- [ ] **Step 3: Look at the screenshots** in `test-results/funnel-v3-*.png` next to the v6 boards (artifact `Pn1ZwmEujxsTc8QbEqe8oj`, `Main.dc.html` / `Desktop.dc.html` states): the ring, the Set-up card, the pinned button on the phone, the two columns on desktop, the white sheet. Note every visible difference in the progress notes; fix the ones that are bugs (spacing, cut text, overflow), list the rest for the owner.

- [ ] **Step 4: Commit**

```bash
git add e2e/funnel-v3.spec.ts e2e/playwright.config.ts
git commit -m "test(funnel-v3): the pre-pay flow on a production build, phone and desktop"
```

---

### Task 18: Final verification

- [ ] **Step 1:** `npx tsc --noEmit -p .` → no errors.
- [ ] **Step 2:** `NEXT_PUBLIC_NEW_LOOK=true npm run build` → succeeds (a `next build` can fail where `tsc` passes).
- [ ] **Step 3:** The full suite: `NODE_OPTIONS=--no-experimental-webstorage npx vitest run` → green; the known flakes (`suite-flakes-scraping-omni`) are re-run alone before being called flakes.
- [ ] **Step 4:** `npm run lint` → no new errors in the touched files.
- [ ] **Step 5:** Task 17's Playwright run once more on the final build, and the landing suite with `FUNNEL_V3` unset (`--project=landing`, its own instructions) → the landing as today.
- [ ] **Step 6:** Report: the commits, the test counts, the screenshots, what was not verified (the live Whop form, real mail, the cron on Vercel, the migration in production: all "Later" or owner-gated). No push.

---

## Later (owner, from the spec; not tasks here)

1. Apply Task 2's migration + check in the SQL editor (owner's word).
2. Resend account, DNS for attilalabs.com, `RESEND_API_KEY` + redeploy; `MAIL_POSTAL_ADDRESS` (the abandoned mail sends nothing until both are set).
3. `LANDING_MOCK_PROOF=off` + redeploy before `FUNNEL_V3=on`; the live walk in TikTok's in-app browser under `preview`.
4. The Attila Vercel team on Pro after 2026-12-17 (the 15-minute cron).
5. Whether Whop mails its own trial reminder; Apple Pay domain on Whop.
6. The cleanup PR (spec "Removed"), after a week on `FUNNEL_V3=on`, on the owner's word: its file list is taken
   from `knip` / grep at that time.
