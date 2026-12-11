# One current audience — Implementation Plan (PR 2)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development or superpowers:executing-plans.
> Steps use checkbox (`- [ ]`) syntax.

**Goal:** when a creator picks an audience, the whole app follows it: the picture, platform mark and handle in the menu,
sidebar, Home and Profile; Profile's follower line; and the runs of remix, read, analyze (Test) and "Read my account".

**Architecture (simpler than the spec's, same behaviour):** one server rule, `resolveCurrentAccount(supabase, userId)`:
the last-used audience (`user_settings.last_audience_id`) → its `source_account_id` → that connected account; a target
audience, General, a deleted source, or no pick → the primary account, else the oldest; none → null. `GET /api/profile`
returns that account as `account` and its picture first in `avatar`, so every face that already reads `useProfile()`
(drawer + menu button, sidebar, Home, Profile) follows with no new client hook. Picking an audience invalidates the
profile query. Spec: `docs/superpowers/specs/2026-12-11-current-audience-design.md` (PR 2). Departure from the spec,
on purpose: no `/api/audiences/current` + `useCurrentAudience()` in this PR; PR 3 (stats) adds what it needs.

**Tech stack:** Next.js route handlers, Supabase (RLS session client), react-query, vitest (happy-dom/jsdom).

## Global constraints

- Owner decisions 2026-12-11: whole app switches; a target audience keeps the main account; an old chat keeps its own
  audience (the pill shows it inside that chat); stale stats refresh is PR 3.
- `userId` is always the server-resolved session user, never from a request body (CR-01).
- Every read degrades, never throws: a failed read → the old rule (primary, else oldest).
- Tests exercise the real resolver; only the Supabase client is faked (an in-memory table fake, not mocks of our code).
- `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <paths>`; `node node_modules/typescript/bin/tsc --noEmit -p .`.
- UI copy: plain words, no em dashes, no arrows. Commits only on the owner's word (he OK'd PR 1 commit+push+PR; PR 2 asks again).

## File map

| File | Change |
|---|---|
| `src/lib/current-audience/current-account.ts` (new) | `resolveCurrentAccount` |
| `src/lib/current-audience/__tests__/current-account.test.ts` (new) | the six cases |
| `src/app/api/profile/route.ts` | `account` = current account; `avatar` = its picture → upload → creator_profiles → auth; new `photo` = the upload |
| `src/hooks/queries/use-profile.ts` | `photo` on the response type |
| `src/components/app/settings/profile-section.tsx` | shows `photo ?? avatar` (the upload stays visible there) |
| `src/lib/you/you-read.ts` | follower line + "From your account" read from the current account |
| `src/components/app/home/composer.tsx` | pick → invalidate profile + you; pill = the open chat's own pin, else last-used |
| `src/app/api/threads/open/route.ts` | returns `activeAudienceId` |
| `src/app/api/tools/remix/run/route.ts`, `tools/read/route.ts`, `lib/tools/test-card.ts`, `api/analyze/route.ts` | unpinned → `resolveThreadAudience(supabase, thread, user.id)` |
| `src/app/api/analyze/route.ts` | creator handle: the current TikTok account's handle before `creator_profiles.tiktok_handle` |
| `src/app/api/account-read/route.ts` | the personal audience on the current account first, then today's rule |

---

### Task 1: `resolveCurrentAccount` + `/api/profile` + Profile page + Settings

**Interfaces — produces:**

```ts
// src/lib/current-audience/current-account.ts
export interface CurrentAccount {
  id: string; platform: "tiktok" | "instagram" | "youtube"; handle: string;
  displayName: string | null; avatar: string | null; isPrimary: boolean;
}
export async function resolveCurrentAccount(supabase: SupabaseClient, userId: string): Promise<CurrentAccount | null>;
```

Rule: read `user_settings.last_audience_id` (maybeSingle); if set, read `audiences.source_account_id` for that id
(RLS); if that account is in the user's `connected_accounts` (`listConnectedAccounts` order: primary first, then
oldest) return it; else the first of that list; none → null. Any read error at a step → fall through to the list's
first; a list error → null.

- [ ] Tests (fake Supabase with tables `user_settings`, `audiences`, `connected_accounts`): personal audience on a
  non-primary account → that account; target audience (`source_account_id` null) → primary; General (`last_audience_id`
  null) → primary; source account deleted (id not in the list) → primary; no accounts → null; `user_settings` read
  error → primary.
- [ ] Implement; tests pass.
- [ ] `/api/profile` GET: `account = toProfileAccount(current)`; `avatar = current?.avatar || settings?.avatar_url ||
  creatorProfile?.avatar_url || user.user_metadata?.avatar_url || null`; add `photo: settings?.avatar_url ?? null`.
  Update `src/app/api/profile/__tests__/route.test.ts` (account follows `last_audience_id`; avatar order; `photo`).
- [ ] `use-profile.ts`: `photo: string | null` in `ProfileResponse`. `profile-section.tsx`: `src={profile?.photo ||
  profile?.avatar || undefined}`.
- [ ] `you-read.ts`: `readYouPage` resolves the current account id with the same rule (call `resolveCurrentAccount`)
  and passes that account (not `primary`) to `followersOf` and `readOf`. Update its tests.
- [ ] tsc + the touched suites green.

### Task 2: the client follows the pick; the pill follows the open chat

- [ ] `/api/threads/open`: add `activeAudienceId: openThread.active_audience_id ?? null` to the JSON (and its test).
- [ ] `composer.tsx`:
  - keep `lastUsedAudienceIdRef` (seeded where `data.lastAudienceId` seeds the pill, ~1985; set in
    `handleSelectAudience` for a UUID or null).
  - `handleSelectAudience`: after the PUT settles, `queryClient.invalidateQueries({ queryKey: queryKeys.profile.current() })`
    and the You page's key (find it in `query-keys.ts` / `use-you.ts`).
  - On the open-thread read (~1749 `data`): when `data.activeAudienceId` is a string and the user has not picked
    in this mount after the read started, `setSelectedAudienceId(data.activeAudienceId)`; when the thread has no pin
    or there is no thread, `setSelectedAudienceId(lastUsedAudienceIdRef.current)`.
- [ ] Tests: `composer-*` style test — open-thread answer with `activeAudienceId: X` while last-used is Y → the pill
  shows X; a pick fires the PUT and invalidates the profile query.

### Task 3: the engine follows the pick

- [ ] `remix/run`, `tools/read` (default path only; explicit `audienceIds` unchanged), `lib/tools/test-card.ts`,
  `api/analyze` (~924-940): replace the inline `active_audience_id → getAudience → GENERAL` block with
  `resolveThreadAudience(supabase, thread, user.id)` (the skills' rule, AUD-SYNC-01). Route tests: unpinned thread +
  `last_audience_id = X` → audience X; pinned → the pin.
- [ ] `api/analyze` (~677): `creator_handle` when missing: `resolveCurrentAccount` → if `platform === "tiktok"` its
  handle, else `creator_profiles.tiktok_handle` as today. Test both.
- [ ] `api/account-read` (~120): `resolveCurrentAccount`; if it has an id, prefer the personal audience whose
  `source_account_id` is that id (and has `calibration.handle`); else today's first personal audience. Test.

### Task 4: proof and PR

- [ ] tsc, the touched suites, `next build`.
- [ ] Signed-in proof (owner OK'd 12-11): connect one public TikTok handle to the e2e user (one light scrape via
  `POST /api/connected-accounts/connect`), create or point one audience at it (`source_account_id`), pick it: the
  sidebar, menu, Home and Profile show its picture, mark and handle; pick a target audience: the main account; reopen
  an old chat pinned to another audience: its pill shows that audience. Desktop 1440 (Chromium) + phone (Simulator).
- [ ] Delete the test account and audience rows; restore `last_audience_id`.
- [ ] Commit per task, PR (on the owner's word).
