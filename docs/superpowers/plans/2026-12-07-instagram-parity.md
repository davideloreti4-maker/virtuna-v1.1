# Instagram Parity (shared layer + PR1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Instagram creator can build their own audience from their handle, get their latest post picked, and
Test any Instagram reel by link, exactly as a TikTok creator can (PR1 of the approved spec).

**Architecture:** One shared platform layer first: a single link/handle parser (`src/lib/platform/video-link.ts`)
that replaces nine TikTok-only checks, an Instagram scraper (`src/lib/scraping/instagram.ts`, actor
`apify/instagram-reel-scraper`) behind the existing provider methods, which now dispatch on platform, and honest
nulls for the engagement Instagram hides (shares, saves). The audience build, latest-post helper and Test-by-link
then consume that layer, and the engine names "Instagram Reels" for Instagram runs while every TikTok prompt stays
byte-identical.

**Tech Stack:** Next.js 15 (App Router) + TypeScript, Supabase (Postgres + Storage), Apify (`apify-client`),
Vitest, Playwright (raw, for prod-build screenshots), Tailwind v4 new-look tokens.

**Spec:** `docs/superpowers/specs/2026-12-07-instagram-parity-design.md` (owner-approved 2026-12-07). Real probe
items: `docs/superpowers/specs/2026-12-07-instagram-parity-probe.json`.

**Scope of this plan:** spec Section 1 (shared layer) + Section 2 (PR1). PR2–PR4 each get their own plan, written
when the previous PR merges (outline at the end of this file so nothing is lost).

## Global Constraints

- Every file:line in this plan is from `origin/main` = `3890f562c` (2026-12-07). Main has moved since (#668–#670
  touched `composer.tsx`, `src/lib/result/*`). Find each "current" quote by its CONTENT; if a quote no longer
  matches, stop and re-read the file before editing, never force the old text in.

- New worktree: run `npm install` and copy `.env.local` from trunk before anything (`CLAUDE.md` → Worktrees). One dev
  server per port; check `lsof -ti:3007 -sTCP:LISTEN` first; stop the server the moment you are done looking.
- Platforms in this PR: `"tiktok" | "instagram"` (`VideoPlatform`). YouTube stays refused everywhere, with today's copy.
- Instagram actor: `apify/instagram-reel-scraper`, no paid add-ons (no `includeSharesCount`, `includeTranscript`,
  `includeDownloadedVideo`). Profiles: `apify/instagram-profile-scraper` (existing).
- Bundle input `{ username: [handle], resultsLimit: 12, skipPinnedPosts: true }`; single-reel input
  `{ username: [canonicalUrl], resultsLimit: 1 }`; canonical Instagram link `https://www.instagram.com/reel/{code}/`.
- Instagram handle rule `/^[a-z0-9._]{1,30}$/` (lowercased); TikTok keeps `HANDLE_PATTERN` (`src/lib/posted/posted.ts:32`).
- `VideoData.shares` / `saves` are `number | null`; Instagram always null, TikTok always a number. Nothing draws a
  rate or a "0" for a null.
- The Apify token is sent ONLY to `*.apify.com` hosts (`fetchVideoMedia`). Instagram media hosts allowed:
  `.cdninstagram.com`, `.fbcdn.net` (HTTPS, labelled subdomain only).
- Every Instagram actor call has a hard deadline; a hang is `scrape_failed`, never awaited forever.
- Copy (exact): "Paste a TikTok or Instagram video link." · composer placeholder "Paste a TikTok or Instagram link or
  drop a video…" · composer error "Paste a TikTok or Instagram video link, or upload the file." · "Your TikTok or
  Instagram account" · "We couldn't read @x on Instagram. Check the account is public." · "That post is a photo.
  Paste a reel link." · "We couldn't open that reel. It may be private or deleted." · "Couldn't read the video.
  Nothing was charged." · "Attila can't read videos right now. Nothing was charged." · YouTube refusal "YouTube can't
  be read into an audience yet." · On a TikTok link the §4 sentences say "video" where Instagram's say "reel".
- Engine: for TikTok runs every prompt is byte-identical to before (guard test, Task 41). Instagram runs name
  "Instagram Reels" (feed) / "Instagram Reel" (one video).
- Analyze: `input_mode: "video_url"` + `video_url`; `"tiktok_url"` stays accepted.
- New-look code only; never edit a legacy flag-off screen. New-look shadows: `shadow-[var(--shadow-float)]`. No accent
  colour on chips or buttons (CLAUDE.md → Accent dosage).
- Migrations are applied by the OWNER in the Supabase SQL editor, one at a time, before the PR merges. Never
  `supabase db push`. The file is also committed under `supabase/migrations/` for the record.
- Paid runs (Apify, DashScope) only with the owner's yes in chat, one run per case, hard-capped in the script.
  dev and prod share ONE Supabase project: test rows are written to prod, so remove them afterwards.
- Tests: Vitest; mocks only at the Apify client / `fetch` / Supabase boundaries. Run with
  `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run <path>` (Node 25 + `npx` swallow
  output). Types: `node node_modules/typescript/bin/tsc --noEmit -p .`.
- Commits: `type(scope): description` + `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
  `.githooks/post-commit` pushes every commit: run `git fetch && git rev-list --count HEAD..origin/main` before
  committing and rebase first if main moved. Merging deploys to production: never merge without the owner's word.
- Before opening the PR: full `tsc`, full suite, `next build` (a green Vercel check is not a build).

## File map

| File | Responsibility | Tasks |
|---|---|---|
| `src/lib/platform/video-link.ts` (new) | parse any TikTok/Instagram video link or handle; platform labels | 1 |
| `src/lib/scraping/fetch-video-media.ts` (new; `fetch-apify-media.ts` deleted) | download a video file; Apify token only to Apify hosts | 2 |
| `src/lib/scraping/apify-errors.ts` (new), `src/lib/scraping/types.ts` | classify an Apify failure (cap/402 → `upstream_limit`); new error kinds | 3 |
| `src/lib/net/run-failure.ts` + build-path routes | the cap and a failed download say the spec's sentence | 4 |
| `VideoData` consumers + `supabase/migrations/20261207120000_*.sql` | `shares`/`saves` may be null; migration M1 | 5 |
| `src/lib/scraping/instagram.ts` (new) | Instagram reel remap + reels, bundle, single-reel resolve, post metrics | 6–7 |
| `src/lib/scraping/apify-provider.ts` | dispatch on platform | 8 |
| `src/lib/audience/calibration.ts`, `enrich-signature.ts` | Instagram calibration, watch, ranking, reveal | 20–22 |
| `src/app/api/audiences/calibrate/route.ts` | Instagram account, picture, reels into `account_posts` | 23 |
| `src/lib/account-metrics/latest-post.ts` (new), `src/app/api/account-posts/latest/route.ts` (new) | latest post | 24–25 |
| `src/lib/audience-next/*`, `src/components/audience-next/new-audience-screen.tsx` | build requests + TikTok/Instagram choice on /audience/new | 26–27 |
| `src/lib/account-read/account-read.ts`, `src/app/api/account-read/route.ts` | account read on Instagram | 28 |
| (manual) | one paid Instagram build | 29 |
| `src/lib/net/run-failure.ts` | the account-read failure copy stops naming TikTok | 30 |
| `src/lib/engine/qwen/transcribe.ts` (new) + `enrich-signature.ts` | Instagram speech → transcript (`qwen3-asr-flash`) | 31 |
| `src/lib/engine/platform-frame.ts` (new) + Test-path prompt builders | `PLATFORM_FRAME`, `resolveRunPlatform`, "Instagram Reels" naming, TikTok byte-identical guard | 40–43 |
| `src/lib/engine/types.ts`, hooks, `supabase/migrations/20261207120100_*.sql` | `video_url` + `platform` input; migration M2 | 44 |
| `src/lib/engine/cache/prediction-cache.ts` | cache keys for `video_url` and Instagram uploads | 45 |
| `src/lib/engine/pipeline.ts` | one link branch; platform into every prompt; a failed link read ends the run | 46–47 |
| `src/app/api/analyze/route.ts`, `run-failure.ts`, `use-analysis-stream.ts` | link gate; failure copy; never billed | 48–49 |
| playback / history files | `video_url` plays back | 50 |
| thread prefill, test-from, discover-next `testOffered`, composer, thread field, offer hero, simulate intake | every link field takes Instagram; `src/lib/tiktok-url.ts` deleted | 51–53 |
| (manual) | 2-reel paid check + composer browser check | 54 |

Task numbers are grouped (1–8 shared layer, 20–31 build, 40–54 Test) so the three groups read apart; execute in
numeric order.

---

### Task 1: One link and handle parser — `src/lib/platform/video-link.ts`

**Files:**
- Create: `src/lib/platform/video-link.ts`
- Test: `src/lib/platform/__tests__/video-link.test.ts`

**Interfaces:**
- Consumes: `parseSourceUrl(raw: string | null | undefined): ParsedSource | null` from `src/lib/remix/source-platform.ts:49` (unchanged; it already parses every Instagram post form and rejects `evil-tiktok.com`); `HANDLE_PATTERN` (`/^[a-z0-9._]{1,50}$/`) from `src/lib/posted/posted.ts:32` (a pure module with type-only imports, safe in client bundles).
- Produces (fixed names, used by every later task and by Parts B and C):
  - `type VideoPlatform = "tiktok" | "instagram"`
  - `interface VideoLink { platform: VideoPlatform; id: string | null; canonicalUrl: string }`
  - `parseVideoLink(raw: string | null | undefined): VideoLink | null`
  - `interface HandleRef { platform: VideoPlatform | null; handle: string }`
  - `parseHandle(raw: string | null | undefined, platform?: VideoPlatform): HandleRef | null`
  - `PLATFORM_LABEL: Record<VideoPlatform, string>` = `{ tiktok: "TikTok", instagram: "Instagram" }`
  - `INSTAGRAM_HANDLE_PATTERN = /^[a-z0-9._]{1,30}$/`

Context: today the TikTok link check lives in two places that disagree: `TIKTOK_URL_PATTERN` (`src/lib/tiktok-url.ts:20`, `/^https?:\/\/(www\.|vm\.)?tiktok\.com\//`, used by `/api/analyze` and the composer) and `isTikTokHost` (`src/lib/tiktok-url.ts:33`, used by the Remix route, accepts `vt.`/`m.` hosts). This task only ADDS the shared parser; do not touch `tiktok-url.ts` or any of its importers (Part C replaces them). Every TikTok form those two accept for a real video today must parse here (rows in the first `describe`), including the exact links Part C's suites send: `vm.tiktok.com/{code}/`, `vt.tiktok.com/{code}/` (id null), `m.tiktok.com/v/{id}.html` (id = the number), `tiktok.com/@h/video/{id}` without `www.`, and `www.tiktok.com/t/{code}` (id null).

- [ ] **Step 1: Write the failing test**

Create `src/lib/platform/__tests__/video-link.test.ts`:

```ts
/**
 * Real link shapes only: every string is a form a creator pastes, the corpus holds, or an attack
 * the old gates were written against (posted.test.ts AGREE table, source-platform.test.ts). Pure
 * unit, no stand-ins.
 */
import { describe, expect, it } from "vitest";

import { PLATFORM_LABEL, parseHandle, parseVideoLink, type HandleRef, type VideoLink } from "../video-link";

const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";
const reel = (id = "DgkqUK1xkF0"): VideoLink => ({
  platform: "instagram",
  id,
  canonicalUrl: `https://www.instagram.com/reel/${id}/`,
});

describe("parseVideoLink — TikTok (every form /api/analyze or Remix accepts today keeps working)", () => {
  it.each<[string, VideoLink]>([
    [
      "https://www.tiktok.com/@zachking/video/7386776370245815560",
      { platform: "tiktok", id: "7386776370245815560", canonicalUrl: "https://www.tiktok.com/@zachking/video/7386776370245815560" },
    ],
    [
      "https://www.tiktok.com/@a.b_c/video/7386776370245815560/?is_from_webapp=1&sender_device=pc",
      { platform: "tiktok", id: "7386776370245815560", canonicalUrl: "https://www.tiktok.com/@a.b_c/video/7386776370245815560" },
    ],
    ["https://tiktok.com/@x/video/123456789", { platform: "tiktok", id: "123456789", canonicalUrl: "https://www.tiktok.com/@x/video/123456789" }],
    ["http://www.tiktok.com/@x/video/123456789", { platform: "tiktok", id: "123456789", canonicalUrl: "https://www.tiktok.com/@x/video/123456789" }],
    ["https://WWW.TIKTOK.COM/@x/video/123456789", { platform: "tiktok", id: "123456789", canonicalUrl: "https://www.tiktok.com/@x/video/123456789" }],
    ["https://m.tiktok.com/@x/video/123456789", { platform: "tiktok", id: "123456789", canonicalUrl: "https://www.tiktok.com/@x/video/123456789" }],
    [
      "https://m.tiktok.com/v/7301444403323456789.html",
      { platform: "tiktok", id: "7301444403323456789", canonicalUrl: "https://m.tiktok.com/v/7301444403323456789.html" },
    ],
    ["https://vm.tiktok.com/ZMhKQwPqR/", { platform: "tiktok", id: null, canonicalUrl: "https://vm.tiktok.com/ZMhKQwPqR/" }],
    ["https://vt.tiktok.com/ZSmadeup2/", { platform: "tiktok", id: null, canonicalUrl: "https://vt.tiktok.com/ZSmadeup2/" }],
    ["https://www.tiktok.com/t/ZTRabcdef/", { platform: "tiktok", id: null, canonicalUrl: "https://www.tiktok.com/t/ZTRabcdef/" }],
    ["  https://vm.tiktok.com/ZMhKQwPqR/  ", { platform: "tiktok", id: null, canonicalUrl: "https://vm.tiktok.com/ZMhKQwPqR/" }],
    // The exact links the remix route, composer, discover-next/remix and sim-door suites send today.
    ["https://vm.tiktok.com/ZMabc123/", { platform: "tiktok", id: null, canonicalUrl: "https://vm.tiktok.com/ZMabc123/" }],
    ["https://vt.tiktok.com/ZSabc123/", { platform: "tiktok", id: null, canonicalUrl: "https://vt.tiktok.com/ZSabc123/" }],
    [
      "https://m.tiktok.com/v/7301234567890123456.html",
      { platform: "tiktok", id: "7301234567890123456", canonicalUrl: "https://m.tiktok.com/v/7301234567890123456.html" },
    ],
    [
      "https://tiktok.com/@braedan.health/video/1",
      { platform: "tiktok", id: "1", canonicalUrl: "https://www.tiktok.com/@braedan.health/video/1" },
    ],
  ])("%s", (raw, expected) => {
    expect(parseVideoLink(raw)).toEqual(expected);
  });
});

describe("parseVideoLink — Instagram", () => {
  it.each<[string, VideoLink]>([
    [REEL, reel()],
    ["https://www.instagram.com/reels/DgkqUK1xkF0/", reel()],
    ["https://www.instagram.com/p/DgkqUK1xkF0/", reel()],
    ["https://www.instagram.com/tv/DgkqUK1xkF0/", reel()],
    ["https://www.instagram.com/zachking/reel/DgkqUK1xkF0/", reel()],
    ["https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==", reel()],
    ["https://instagram.com/reel/DgkqUK1xkF0", reel()],
    ["http://www.instagram.com/p/DgAng-EhZZ6/", reel("DgAng-EhZZ6")],
    ["https://www.instagram.com/reel/DgRkKApBhG_/", reel("DgRkKApBhG_")],
  ])("%s", (raw, expected) => {
    expect(parseVideoLink(raw)).toEqual(expected);
  });
});

describe("parseVideoLink — everything else is null", () => {
  it.each([
    "https://evil-tiktok.com/@x/video/123456789",
    "https://www.tiktok.com.evil.io/@x/video/123456789",
    "https://tiktok.com.example.org/@creator/video/1",
    "https://www.tiktok.com./@x/video/123456789",
    "https://www.instagram.com.evil.io/reel/DgkqUK1xkF0/",
    "https://evil-instagram.com/reel/DgkqUK1xkF0/",
    "https://www.tiktok.com/@zachking",
    "https://www.tiktok.com/@x/photo/7386776370245815560",
    "https://www.tiktok.com/",
    "https://www.instagram.com/zachking/",
    "https://www.instagram.com/explore/",
    "https://www.youtube.com/shorts/abc123DEF45",
    "https://youtu.be/abc123DEF45",
    "javascript:alert(1)",
    "javascript://www.tiktok.com/%0Aalert(1)",
    "data:text/html,https://www.tiktok.com/",
    "ftp://www.tiktok.com/@x/video/123456789",
    "www.tiktok.com/@x/video/123456789",
    "https://www.tik\ntok.com/@x/video/123456789",
    "https://www.instagram.com/reel/DgkqUK1xkF0/ and more",
    "not a link",
    "",
    "   ",
  ])("%j", (raw) => {
    expect(parseVideoLink(raw)).toBeNull();
  });

  it("null and undefined", () => {
    expect(parseVideoLink(null)).toBeNull();
    expect(parseVideoLink(undefined)).toBeNull();
  });
});

describe("parseHandle", () => {
  it.each<[string, "tiktok" | "instagram" | undefined, HandleRef]>([
    ["@zachking", undefined, { platform: null, handle: "zachking" }],
    ["zachking", "instagram", { platform: "instagram", handle: "zachking" }],
    ["@Zach.King_", "instagram", { platform: "instagram", handle: "zach.king_" }],
    ["  @ZachKing ", "tiktok", { platform: "tiktok", handle: "zachking" }],
    ["https://www.tiktok.com/@zachking", undefined, { platform: "tiktok", handle: "zachking" }],
    ["https://www.tiktok.com/@zachking/video/7386776370245815560", undefined, { platform: "tiktok", handle: "zachking" }],
    // The URL's platform wins over the argument.
    ["tiktok.com/@zachking", "instagram", { platform: "tiktok", handle: "zachking" }],
    ["https://www.instagram.com/zachking/", undefined, { platform: "instagram", handle: "zachking" }],
    ["instagram.com/ZachKing?igsh=abc", "tiktok", { platform: "instagram", handle: "zachking" }],
    ["a".repeat(31), "tiktok", { platform: "tiktok", handle: "a".repeat(31) }],
  ])("%j (%s)", (raw, platform, expected) => {
    expect(parseHandle(raw, platform)).toEqual(expected);
  });

  it.each<[string, "tiktok" | "instagram" | undefined]>([
    ["a".repeat(31), "instagram"], // Instagram allows 30
    ["a".repeat(51), "tiktok"], // TikTok's HANDLE_PATTERN allows 50
    ["zach king", undefined],
    ["zach-king", "instagram"],
    ["@", undefined],
    ["", undefined],
    ["https://www.instagram.com/reel/DgkqUK1xkF0/", undefined], // a reel link is not an account
    ["https://www.instagram.com/p/DgkqUK1xkF0/", undefined],
    ["https://www.tiktok.com/t/ZTRabcdef/", undefined],
    ["https://www.youtube.com/@mkbhd", undefined],
    ["https://evil-instagram.com/zachking", undefined],
    ["javascript:alert(1)", undefined],
  ])("refuses %j (%s)", (raw, platform) => {
    expect(parseHandle(raw, platform)).toBeNull();
  });
});

describe("PLATFORM_LABEL", () => {
  it("names both platforms the way the copy does", () => {
    expect(PLATFORM_LABEL).toEqual({ tiktok: "TikTok", instagram: "Instagram" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/platform/__tests__/video-link.test.ts`
Expected: FAIL with `Failed to resolve import "../video-link" from "src/lib/platform/__tests__/video-link.test.ts"`

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/platform/video-link.ts`:

```ts
/**
 * video-link.ts — the ONE answer to "which platform is this video link / handle on?".
 *
 * Client and server import this same function (composer, thread field, offer hero, simulate intake,
 * /api/analyze, the scraper's dispatch), so the two sides cannot drift the way `TIKTOK_URL_PATTERN`
 * and the remix route's `isTikTokHost` did. Built on `parseSourceUrl` (remix/source-platform.ts),
 * which stays the embed parser; this file adds the rules for a link we will SCRAPE:
 *
 *   - https/http only; exact-or-subdomain host (`evil-tiktok.com`, `instagram.com.evil.io` are not ours);
 *     no space, line break or control character inside (the URL parser drops a line break silently,
 *     so "https://www.tik\ntok.com/…" would otherwise read as tiktok.com).
 *   - TikTok: `/@h/video/{id}` on any TikTok host, the old mobile `/v/{id}.html`, and the shortlinks
 *     `/t/{code}` and `vm.`/`vt.tiktok.com/{code}` (id null: the actor follows the redirect). A profile,
 *     a photo post or the home page is not a video link.
 *   - Instagram: `/reel/`, `/reels/`, `/p/`, `/tv/`, optionally after a username, any query dropped.
 *     `canonicalUrl` is always `https://www.instagram.com/reel/{code}/`.
 *   - YouTube and everything else: null.
 */

import { parseSourceUrl } from "@/lib/remix/source-platform";
import { HANDLE_PATTERN } from "@/lib/posted/posted";

export type VideoPlatform = "tiktok" | "instagram";

export interface VideoLink {
  platform: VideoPlatform;
  /** TikTok's numeric id or Instagram's shortcode. null on a TikTok shortlink (the id is not in the URL). */
  id: string | null;
  /** The link handed to the scraper and hashed by the cache: https, no query, no fragment. */
  canonicalUrl: string;
}

export interface HandleRef {
  /** From the URL when there was one, else the caller's argument, else null (a bare handle). */
  platform: VideoPlatform | null;
  /** Lowercased, no "@". */
  handle: string;
}

export const PLATFORM_LABEL: Record<VideoPlatform, string> = {
  tiktok: "TikTok",
  instagram: "Instagram",
};

/** Instagram's own username rule: 1–30 of a-z, 0-9, "." and "_" (lowercased before the test). */
export const INSTAGRAM_HANDLE_PATTERN = /^[a-z0-9._]{1,30}$/;

const MAX_CHARS = 2048;
/** A space, a line break or another control character inside the text. */
const INNER_BREAK = /[\s\u0000-\u001f\u007f]/;
const TIKTOK_ID = /^\d+$/;
const TIKTOK_MOBILE_PAGE = /^(\d+)\.html$/;
/** First path segments on instagram.com that are pages, not accounts. */
const INSTAGRAM_NOT_A_HANDLE = new Set(["p", "reel", "reels", "tv", "explore", "stories", "accounts", "direct"]);

/** Exact host match against the registrable domain (same rule as source-platform.ts). */
function hostIs(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

/** The text trimmed, when it may be read as a link or handle at all; else null. */
function cleanText(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (text === "" || text.length > MAX_CHARS || INNER_BREAK.test(text)) return null;
  return text;
}

function tiktokLink(url: URL): VideoLink | null {
  const host = url.hostname.toLowerCase();
  const seg = url.pathname.split("/").filter(Boolean);
  const plain = `https://${host}${url.pathname}`;

  // /@handle/video/{id} — anchored on the literal "video" marker, as parseSourceUrl does.
  const v = seg.indexOf("video");
  const id = v >= 0 ? seg[v + 1] : undefined;
  if (id && TIKTOK_ID.test(id)) {
    const owner = v > 0 && seg[v - 1]!.startsWith("@") ? seg[v - 1] : null;
    return {
      platform: "tiktok",
      id,
      canonicalUrl: owner ? `https://www.tiktok.com/${owner}/video/${id}` : plain,
    };
  }

  // m.tiktok.com/v/{id}.html — the old mobile share page.
  const mobile = seg.length === 2 && seg[0] === "v" ? TIKTOK_MOBILE_PAGE.exec(seg[1]!) : null;
  if (mobile) return { platform: "tiktok", id: mobile[1]!, canonicalUrl: plain };

  // Shortlinks: real TikTok, the id is not in the URL, the actor follows the redirect.
  if (seg.length === 2 && seg[0] === "t") return { platform: "tiktok", id: null, canonicalUrl: plain };
  if ((host === "vm.tiktok.com" || host === "vt.tiktok.com") && seg.length === 1) {
    return { platform: "tiktok", id: null, canonicalUrl: plain };
  }

  return null;
}

/**
 * The platform and post a pasted video link points at, or null when it is not a TikTok or
 * Instagram video link. Never throws.
 */
export function parseVideoLink(raw: string | null | undefined): VideoLink | null {
  const text = cleanText(raw);
  if (!text) return null;
  const parsed = parseSourceUrl(text);
  if (!parsed || parsed.platform === "youtube") return null;
  if (parsed.platform === "instagram") {
    if (!parsed.videoId) return null;
    return {
      platform: "instagram",
      id: parsed.videoId,
      canonicalUrl: `https://www.instagram.com/reel/${parsed.videoId}/`,
    };
  }
  // parseSourceUrl already parsed this text, so the constructor cannot throw here.
  return tiktokLink(new URL(text));
}

function handleFits(handle: string, platform: VideoPlatform | null): boolean {
  return platform === "instagram" ? INSTAGRAM_HANDLE_PATTERN.test(handle) : HANDLE_PATTERN.test(handle);
}

/**
 * A creator handle from `@name`, `name`, `tiktok.com/@name` or `instagram.com/name` (scheme optional).
 * The platform comes from the URL when there is one, else from `platform`; a bare handle with no
 * `platform` comes back with `platform: null`. Returns null for anything that is not a handle.
 */
export function parseHandle(raw: string | null | undefined, platform?: VideoPlatform): HandleRef | null {
  const text = cleanText(raw);
  if (!text) return null;

  if (!text.includes("/")) {
    const handle = text.replace(/^@/, "").toLowerCase();
    const p = platform ?? null;
    return handleFits(handle, p) ? { platform: p, handle } : null;
  }

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  const first = url.pathname.split("/").filter(Boolean)[0];
  if (!first) return null;

  if (hostIs(host, "tiktok.com")) {
    if (!first.startsWith("@")) return null;
    const handle = first.slice(1).toLowerCase();
    return handleFits(handle, "tiktok") ? { platform: "tiktok", handle } : null;
  }
  if (hostIs(host, "instagram.com")) {
    const handle = first.toLowerCase();
    if (INSTAGRAM_NOT_A_HANDLE.has(handle)) return null;
    return handleFits(handle, "instagram") ? { platform: "instagram", handle } : null;
  }
  return null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/platform/__tests__/video-link.test.ts` — Expected: PASS (71 tests).
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/platform/video-link.ts src/lib/platform/__tests__/video-link.test.ts
git commit -m "feat(platform): one video-link and handle parser for TikTok and Instagram

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: `fetchVideoMedia` — the Apify token goes to Apify hosts only

**Files:**
- Create: `src/lib/scraping/fetch-video-media.ts`
- Test: `src/lib/scraping/__tests__/fetch-video-media.test.ts`
- Modify: `src/lib/engine/pipeline.ts:34` and `:532-533`
- Modify: `src/lib/engine/remix/resolve-and-rehost.ts:27` and `:87-88`
- Delete: `src/lib/scraping/fetch-apify-media.ts`, `src/lib/scraping/__tests__/fetch-apify-media.test.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: `fetchVideoMedia(url: string, init?: RequestInit): Promise<Response>` — `init` passes through to `fetch` (its `signal` included); the headers always reach `fetch` as a PLAIN OBJECT (the caller's own, whatever form they came in) plus `Authorization: Bearer $APIFY_TOKEN` ONLY when the URL is `https:` on `apify.com` or a subdomain of it. Callers check `res.ok` themselves. (Part B's watch-media download passes a `signal` and its test stub reads `init.headers` as an object.)

Context: `fetchApifyMedia` (`src/lib/scraping/fetch-apify-media.ts:12-15`) sends the full-access Apify token to ANY URL. An Instagram reel's file is on Instagram's CDN (`scontent-*.cdninstagram.com`, `*.fna.fbcdn.net`), so the old function would hand the token to Meta on every Instagram Test. There are exactly two call sites (`grep -rn fetchApifyMedia src`): `engine/pipeline.ts:533` and `engine/remix/resolve-and-rehost.ts:88`. `audience/enrich-signature.ts` has its own `downloadBundleMp4` that is only reached for Apify hosts; it is Part B's file and is not changed here.

- [ ] **Step 1: Write the failing test**

Create `src/lib/scraping/__tests__/fetch-video-media.test.ts`:

```ts
/** @vitest-environment node */

/**
 * fetchVideoMedia sends the Apify token to Apify and to nobody else. `fetch` is the network boundary
 * and is the only thing stood in for: it records what would have gone over the wire.
 *
 * The CDN links are the real hosts from the 2026-12-07 Instagram probe (paths trimmed).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchVideoMedia } from "../fetch-video-media";

const TOKEN = "apify_api_test_token";
const sent: Array<{ url: string; auth: string | null }> = [];

function recordFetch(status = 200) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    sent.push({ url: String(input), auth: new Headers(init?.headers).get("authorization") });
    return new Response("mp4-bytes", { status, headers: { "Content-Type": "video/mp4" } });
  });
}

afterEach(() => {
  sent.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const RECORD = "https://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4?signature=abc";

describe("fetchVideoMedia", () => {
  it("sends the token to Apify's key-value store in the header, never in the URL", async () => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    recordFetch();
    const res = await fetchVideoMedia(RECORD);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("mp4-bytes");
    expect(sent).toEqual([{ url: RECORD, auth: `Bearer ${TOKEN}` }]);
  });

  it.each([
    "https://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4?oe=6B18B1F4",
    "https://instagram.flov2-1.fna.fbcdn.net/v/t16/Dgh9rnOB1TS.mp4?oe=6B18B1F4",
    "https://p16-sign.tiktokcdn-us.com/obj/video-1.mp4",
    "https://api.apify.com.evil.io/v2/key-value-stores/kv1/records/video-1.mp4",
    "https://evilapify.com/v2/key-value-stores/kv1/records/video-1.mp4",
    "https://evil.example.com/video.mp4?host=api.apify.com",
    "http://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4",
  ])("never sends the token to %s", async (url) => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    recordFetch();
    await fetchVideoMedia(url);
    expect(sent).toEqual([{ url, auth: null }]);
    expect(sent[0]!.url).not.toContain(TOKEN);
  });

  it("sends no header at all when no token is set", async () => {
    vi.stubEnv("APIFY_TOKEN", "");
    recordFetch();
    await fetchVideoMedia(RECORD);
    expect(sent).toEqual([{ url: RECORD, auth: null }]);
  });

  it("passes the caller's signal and headers through, as a plain object, with the token added for Apify", async () => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("mp4-bytes"));
    const controller = new AbortController();
    await fetchVideoMedia(RECORD, { signal: controller.signal, headers: { Range: "bytes=0-" } });
    const init = spy.mock.calls[0]![1]!;
    expect(init.signal).toBe(controller.signal);
    expect(init.headers).toEqual({ Range: "bytes=0-", Authorization: `Bearer ${TOKEN}` });
  });

  it("to any other host the caller's headers go as they are, and no token is added", async () => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("mp4-bytes"));
    const ig = "https://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4?oe=6B18B1F4";
    await fetchVideoMedia(ig, { headers: new Headers({ Range: "bytes=0-" }) });
    expect(spy.mock.calls[0]![1]!.headers).toEqual({ range: "bytes=0-" });
  });

  it("hands back the response as it came: a refused download stays a 403 for the caller to name", async () => {
    vi.stubEnv("APIFY_TOKEN", TOKEN);
    recordFetch(403);
    expect((await fetchVideoMedia(RECORD)).status).toBe(403);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping/__tests__/fetch-video-media.test.ts`
Expected: FAIL with `Failed to resolve import "../fetch-video-media"`

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/scraping/fetch-video-media.ts`:

```ts
/**
 * Download a scraped video file, server-side.
 *
 * Two kinds of file reach here: a TikTok video the clockworks actor stored in Apify's key-value store
 * (`api.apify.com/v2/key-value-stores/…/records/….mp4`, readable only with the Apify token), and an
 * Instagram reel's own CDN file (`scontent-*.cdninstagram.com`, `*.fna.fbcdn.net`: signed in its
 * query, no auth). The token goes ONLY to an Apify host, over https. The old `fetchApifyMedia` sent it
 * to any URL it was handed, which would have given a full-access Apify token to Instagram's CDN on
 * every Instagram Test.
 *
 * The token rides in the Authorization header, never in the URL: the record URL carries its own
 * `?signature=…`, and `${url}?token=` made a second `?` that Apify never read (403, measured
 * 2026-11-30). A header also cannot reach a log line or a later hop.
 */

/** api.apify.com and any other *.apify.com host; not `evilapify.com`, not `apify.com.evil.io`. */
const APIFY_HOST = /(^|\.)apify\.com$/;

function isApifyHost(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return u.protocol === "https:" && APIFY_HOST.test(u.hostname.toLowerCase());
}

/** The caller's headers as a plain object, whatever form they came in. */
function plainHeaders(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return { ...headers };
}

/**
 * `init` passes through to `fetch` (its `signal` included). The headers always reach `fetch` as a
 * plain object: the caller's own, plus `Authorization: Bearer <APIFY_TOKEN>` when, and only when,
 * the URL is https on an Apify host.
 */
export function fetchVideoMedia(url: string, init: RequestInit = {}): Promise<Response> {
  const token = process.env.APIFY_TOKEN ?? "";
  const headers = plainHeaders(init.headers);
  if (token && isApifyHost(url)) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { ...init, headers });
}
```

Replace the two call sites.

`src/lib/engine/pipeline.ts:34` — before:
```ts
import { fetchApifyMedia } from "@/lib/scraping/fetch-apify-media";
```
after:
```ts
import { fetchVideoMedia } from "@/lib/scraping/fetch-video-media";
```

`src/lib/engine/pipeline.ts:532-533` — before:
```ts
      // The token rides in a header: the record URL carries its own `?signature=` (fetch-apify-media.ts).
      const fetchResp = await fetchApifyMedia(resolved.mp4Url);
```
after:
```ts
      // The token rides in a header and goes to Apify hosts only (fetch-video-media.ts).
      const fetchResp = await fetchVideoMedia(resolved.mp4Url);
```

`src/lib/engine/remix/resolve-and-rehost.ts:27` — before:
```ts
import { fetchApifyMedia } from "@/lib/scraping/fetch-apify-media";
```
after:
```ts
import { fetchVideoMedia } from "@/lib/scraping/fetch-video-media";
```

`src/lib/engine/remix/resolve-and-rehost.ts:87-88` — before:
```ts
  // The token rides in a header: the record URL carries its own `?signature=` (fetch-apify-media.ts).
  const fetchResp = await fetchApifyMedia(resolved.mp4Url);
```
after:
```ts
  // The token rides in a header and goes to Apify hosts only (fetch-video-media.ts).
  const fetchResp = await fetchVideoMedia(resolved.mp4Url);
```

Last, delete the old function once nothing imports it. First confirm there is no importer left:

```bash
grep -rn "fetch-apify-media\"" src --include=*.ts --include=*.tsx
```
Expected: exactly one line, the old test's own import (`src/lib/scraping/__tests__/fetch-apify-media.test.ts: import { fetchApifyMedia } from "../fetch-apify-media";`). Then delete both (the old test's "header, never `?token=`" case is the first test in the new file):

```bash
git rm src/lib/scraping/fetch-apify-media.ts src/lib/scraping/__tests__/fetch-apify-media.test.ts
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping/__tests__/fetch-video-media.test.ts src/lib/engine/__tests__/tiktok-url-branch.test.ts src/app/api/analyze/__tests__/derive-and-drop.test.ts` — Expected: PASS (12 + 3 + 4 tests; the two pipeline suites download from `api.apify.com` and must stay green).
Then: `grep -rn "fetchApifyMedia\|fetch-apify-media" src` — Expected: one line only, the history note inside `src/lib/scraping/fetch-video-media.ts`.
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scraping/fetch-video-media.ts src/lib/scraping/__tests__/fetch-video-media.test.ts src/lib/engine/pipeline.ts src/lib/engine/remix/resolve-and-rehost.ts
git commit -m "fix(scraping): send the Apify token to Apify hosts only (fetchVideoMedia)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: `apify-errors.ts` — `upstream_limit` and `download_failed`

**Files:**
- Create: `src/lib/scraping/apify-errors.ts`
- Modify: `src/lib/scraping/apify-provider.ts:11-18` (imports), `:297-454` (moved out), `:837-839` and `:928-930` (catch sites)
- Modify: `src/lib/scraping/types.ts:118-132`
- Modify: `src/lib/engine/remix/resolve-and-rehost.ts:89-95`
- Modify: `src/lib/engine/pipeline.ts:534-536`
- Modify (tests): `src/lib/scraping/__tests__/apify-failure-kinds.test.ts:51-56`, `:151-164`, `:335-343`; `src/lib/engine/__tests__/tiktok-url-branch.test.ts:417` (insert before)
- Test: `src/lib/scraping/__tests__/apify-errors.test.ts`, `src/lib/engine/remix/__tests__/resolve-and-rehost.test.ts`

**Interfaces:**
- Consumes: `IngestError` (`src/lib/scraping/types.ts:135`); `fetchVideoMedia` (Task 2).
- Produces (all from `src/lib/scraping/apify-errors.ts`):
  - `classifyApifyError(err: unknown): "upstream_limit" | "scrape_failed"` (fixed interface)
  - `apifyClientErrorKind(err: unknown): ApifyFailureKind` — the 2026-12-06 raw-client classifier, RENAMED from `classifyApifyError` (that name is now the fixed interface above)
  - moved unchanged: `type ApifyFailureKind`, `class ApifyRunError`, `classifyApifyRun`, `apifyFailureKind`; newly exported (were module-private): `asApifyRunError`, `nothingUsable`, `emptyDatasetCause`
  - `apify-provider.ts` re-exports `ApifyRunError`, `apifyClientErrorKind`, `apifyFailureKind`, `classifyApifyRun`, `type ApifyFailureKind` (its five importers — calibrate, account-read, outcomes/signature, connected-accounts/connect routes and two tests — keep working unchanged)
  - `IngestErrorKind` gains `"upstream_limit" | "download_failed"`

Context: since 2026-12-06 the provider already classifies Apify failures (`ApifyFailureKind`, `quota` = the usage cap) and writes the kind into the message as `[apify:<kind>]`. The single-video pulls (`resolveVideoUrl`, `scrapeSinglePostMetrics`) still throw `IngestError("scrape_failed")` for the cap. This task makes them throw `upstream_limit`, gives a failed mp4 download its own `download_failed`, and moves the classification into its own module so `instagram.ts` (Task 6) can use it without importing the provider (the provider will import `instagram.ts` in Task 7, so the reverse import would be a cycle). The two real refusals (memory `apify-free-plan-hard-limit`): `403 {"type":"platform-feature-disabled","message":"Monthly usage hard limit exceeded"}` and `402 not-enough-usage-to-run-paid-actor — "Your remaining usage of $0.307117 this billing cycle isn't enough for this run."`.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/scraping/__tests__/apify-errors.test.ts`:

```ts
/** @vitest-environment node */

/**
 * The usage cap is `upstream_limit` whichever layer wrapped it. The two refusals are the measured
 * ones (memory apify-free-plan-hard-limit: 403 platform-feature-disabled "Monthly usage hard limit
 * exceeded" on 2026-08-01, 402 not-enough-usage-to-run-paid-actor on 2026-11-26). Pure unit.
 */
import { describe, expect, it } from "vitest";

import { ApifyRunError, apifyFailureKind, classifyApifyError } from "../apify-errors";
import { IngestError } from "../types";

const apiError = (statusCode: number, type: string, message: string) =>
  Object.assign(new Error(message), { name: "ApifyApiError", statusCode, type });
const HARD_LIMIT = () => apiError(403, "platform-feature-disabled", "Monthly usage hard limit exceeded");
const NOT_ENOUGH_USAGE = () =>
  apiError(
    402,
    "not-enough-usage-to-run-paid-actor",
    "Your remaining usage of $0.307117 this billing cycle isn't enough for this run.",
  );
const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";

describe("classifyApifyError — the usage cap is upstream_limit on any layer", () => {
  it("as the client throws it", () => {
    expect(classifyApifyError(HARD_LIMIT())).toBe("upstream_limit");
    expect(classifyApifyError(NOT_ENOUGH_USAGE())).toBe("upstream_limit");
  });

  it("after the provider typed it", () => {
    expect(classifyApifyError(new ApifyRunError("quota", "Monthly usage hard limit exceeded"))).toBe("upstream_limit");
  });

  it("when only the message survived", () => {
    const text = new ApifyRunError("quota", "Monthly usage hard limit exceeded").message;
    expect(classifyApifyError(text)).toBe("upstream_limit");
    expect(classifyApifyError(new Error(text))).toBe("upstream_limit");
  });

  it("through a cause", () => {
    expect(classifyApifyError(new IngestError("scrape_failed", REEL, NOT_ENOUGH_USAGE()))).toBe("upstream_limit");
  });

  it("everything else is scrape_failed", () => {
    expect(classifyApifyError(apiError(500, "internal-server-error", "boom"))).toBe("scrape_failed");
    expect(classifyApifyError(apiError(401, "user-or-token-not-found", "bad token"))).toBe("scrape_failed");
    expect(classifyApifyError(new TypeError("fetch failed"))).toBe("scrape_failed");
    expect(classifyApifyError(new ApifyRunError("timed_out", "no answer within 180s"))).toBe("scrape_failed");
    expect(classifyApifyError(new ApifyRunError("provider_unavailable", "Bad Gateway"))).toBe("scrape_failed");
    expect(classifyApifyError("not even an error")).toBe("scrape_failed");
    expect(classifyApifyError(undefined)).toBe("scrape_failed");
    expect(classifyApifyError(null)).toBe("scrape_failed");
  });
});

describe("apifyFailureKind — the two new IngestError kinds read back as ours", () => {
  it("upstream_limit is the quota, with or without its cause", () => {
    expect(apifyFailureKind(new IngestError("upstream_limit", REEL))).toBe("quota");
    expect(apifyFailureKind(new IngestError("upstream_limit", REEL, new ApifyRunError("quota", "x")))).toBe("quota");
  });

  it("download_failed is the provider's failure, never the link's", () => {
    const err = new IngestError("download_failed", REEL, new Error("mp4 download failed: HTTP 403"));
    expect(apifyFailureKind(err)).toBe("provider_unavailable");
  });

  it("the kinds about the link are unchanged", () => {
    expect(apifyFailureKind(new IngestError("not_found", REEL))).toBe("not_found_or_private");
    expect(apifyFailureKind(new IngestError("no_media_url", REEL))).toBe("not_found_or_private");
    expect(apifyFailureKind(new IngestError("scrape_failed", REEL))).toBe("provider_unavailable");
  });
});
```

Create `src/lib/engine/remix/__tests__/resolve-and-rehost.test.ts`:

```ts
/** @vitest-environment node */

/**
 * A video file that will not download is `download_failed` (spec 2026-12-07 §4), not
 * `scrape_failed`: the post WAS found. The provider and this helper run for real; the Apify
 * client, the storage bucket and `fetch` are the I/O boundaries and are stood in for.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const uploads = vi.hoisted(() => [] as string[]);

vi.mock("apify-client", () => {
  class ApifyClient {
    actor() {
      return { call: async () => ({ defaultDatasetId: "ds-1", status: "SUCCEEDED" }) };
    }
    dataset() {
      return {
        listItems: async () => ({
          items: [
            {
              id: "7386776370245815560",
              webVideoUrl: "https://www.tiktok.com/@zachking/video/7386776370245815560",
              text: "caption",
              createTime: 1_717_000_000,
              playCount: 50_000,
              diggCount: 1_000,
              shareCount: 100,
              commentCount: 200,
              collectCount: 300,
              hashtags: [],
              videoMeta: { duration: 20 },
              mediaUrls: ["https://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4?signature=abc"],
            },
          ],
        }),
      };
    }
  }
  return { ApifyClient };
});

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    storage: {
      from: () => ({
        upload: async (path: string) => {
          uploads.push(path);
          return { error: null };
        },
        createSignedUrl: async () => ({ data: { signedUrl: "https://proj.supabase.co/signed.mp4" }, error: null }),
        remove: async () => ({ error: null }),
      }),
    },
  }),
}));

import { resolveAndRehost } from "../resolve-and-rehost";
import { IngestError } from "@/lib/scraping/types";

const POST = "https://www.tiktok.com/@zachking/video/7386776370245815560";

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
  uploads.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("resolveAndRehost — the download step", () => {
  it("a file that answers 403 is download_failed, and nothing is uploaded", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("denied", { status: 403 }));
    const err = await resolveAndRehost(POST, "req-1").then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(IngestError);
    expect((err as IngestError).kind).toBe("download_failed");
    expect(String((err as IngestError).cause)).toContain("HTTP 403");
    expect(uploads).toEqual([]);
  });

  it("a file that downloads is re-hosted at the temp path", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("mp4-bytes", { status: 200 }));
    const result = await resolveAndRehost(POST, "req-2");
    expect(uploads).toEqual(["remix-temp/req-2.mp4"]);
    expect(result.signedUrl).toBe("https://proj.supabase.co/signed.mp4");
  });
});
```

In `src/lib/engine/__tests__/tiktok-url-branch.test.ts`, insert this test immediately before line 417 (`it("RED-03: re-host temp object is deleted in finally after successful Omni run", ...`):

```ts
  it("RED-04: an mp4 download that answers 403 is recorded as download_failed, and the run completes", async () => {
    mockFetch.mockImplementation(async (url: unknown) =>
      String(url).includes("api.apify.com")
        ? { ok: false, status: 403, arrayBuffer: async () => new ArrayBuffer(0) }
        : mockFetchResponse,
    );

    const result = await runPredictionPipeline(tiktokInput);

    expect(result.requestId).toBe("tiktok-test-req");
    expect(result.warnings.some((w) => w.includes("[download_failed]"))).toBe(true);
    expect(mockStorageUpload).not.toHaveBeenCalled();
  });

```

In `src/lib/scraping/__tests__/apify-failure-kinds.test.ts`:

Lines 51-56 — before:
```ts
import {
  ApifyScrapingProvider,
  apifyFailureKind,
  classifyApifyError,
  classifyApifyRun,
} from "../apify-provider";
```
after:
```ts
import {
  ApifyScrapingProvider,
  apifyClientErrorKind,
  apifyFailureKind,
  classifyApifyRun,
} from "../apify-provider";
```

Lines 151-164 — before:
```ts
describe("classifyApifyError — a thrown client error", () => {
  it("names the usage cap, in both shapes Apify refuses with", () => {
    expect(classifyApifyError(HARD_LIMIT())).toBe("quota");
    expect(classifyApifyError(NOT_ENOUGH_USAGE())).toBe("quota");
    expect(classifyApifyError(apiError(402, "whatever", "Payment required"))).toBe("quota");
  });

  it("calls everything else the provider being unavailable — never the creator's mistake", () => {
    expect(classifyApifyError(apiError(500, "internal-server-error", "boom"))).toBe("provider_unavailable");
    expect(classifyApifyError(apiError(401, "user-or-token-not-found", "bad token"))).toBe("provider_unavailable");
    expect(classifyApifyError(new TypeError("fetch failed"))).toBe("provider_unavailable");
    expect(classifyApifyError("not even an error")).toBe("provider_unavailable");
  });
});
```
after:
```ts
describe("apifyClientErrorKind — a thrown client error", () => {
  it("names the usage cap, in both shapes Apify refuses with", () => {
    expect(apifyClientErrorKind(HARD_LIMIT())).toBe("quota");
    expect(apifyClientErrorKind(NOT_ENOUGH_USAGE())).toBe("quota");
    expect(apifyClientErrorKind(apiError(402, "whatever", "Payment required"))).toBe("quota");
  });

  it("calls everything else the provider being unavailable — never the creator's mistake", () => {
    expect(apifyClientErrorKind(apiError(500, "internal-server-error", "boom"))).toBe("provider_unavailable");
    expect(apifyClientErrorKind(apiError(401, "user-or-token-not-found", "bad token"))).toBe("provider_unavailable");
    expect(apifyClientErrorKind(new TypeError("fetch failed"))).toBe("provider_unavailable");
    expect(apifyClientErrorKind("not even an error")).toBe("provider_unavailable");
  });
});
```

Lines 335-343 — before:
```ts
  it("a refused run is still `scrape_failed`, and now says it was the quota", async () => {
    fake.clientError = NOT_ENOUGH_USAGE();
    for (const run of [provider().resolveVideoUrl(POST), provider().scrapeSinglePostMetrics(POST)]) {
      const { err, kind } = await kindOf(run);
      expect(err).toBeInstanceOf(IngestError);
      expect((err as IngestError).kind).toBe("scrape_failed");
      expect(kind).toBe("quota");
    }
  });
```
after:
```ts
  it("the usage cap is `upstream_limit` (spec 2026-12-07 §4), and still reads back as the quota", async () => {
    for (const refusal of [NOT_ENOUGH_USAGE, HARD_LIMIT]) {
      fake.clientError = refusal();
      for (const run of [provider().resolveVideoUrl(POST), provider().scrapeSinglePostMetrics(POST)]) {
        const { err, kind } = await kindOf(run);
        expect(err).toBeInstanceOf(IngestError);
        expect((err as IngestError).kind).toBe("upstream_limit");
        expect(kind).toBe("quota");
      }
    }
  });

  it("any other refused run is still `scrape_failed`, and ours", async () => {
    fake.clientError = apiError(502, "bad-gateway", "Bad Gateway");
    for (const run of [provider().resolveVideoUrl(POST), provider().scrapeSinglePostMetrics(POST)]) {
      const { err, kind } = await kindOf(run);
      expect((err as IngestError).kind).toBe("scrape_failed");
      expect(kind).toBe("provider_unavailable");
    }
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping/__tests__/apify-errors.test.ts src/lib/scraping/__tests__/apify-failure-kinds.test.ts src/lib/engine/remix/__tests__/resolve-and-rehost.test.ts src/lib/engine/__tests__/tiktok-url-branch.test.ts`
Expected: FAIL — `Failed to resolve import "../apify-errors"`; in apify-failure-kinds `apifyClientErrorKind is not a function` and `expected 'scrape_failed' to be 'upstream_limit'`; in resolve-and-rehost `expected 'scrape_failed' to be 'download_failed'`; RED-04 `expected false to be true`.

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/scraping/apify-errors.ts`. Everything from `ApifyFailureKind` to `emptyDatasetCause` is MOVED verbatim from `apify-provider.ts:297-453`, with four changes: the raw classifier is renamed `apifyClientErrorKind` and its regex hoisted to `USAGE_CAP_WORDS` (same pattern); `asApifyRunError`, `nothingUsable`, `emptyDatasetCause` gain `export`; `apifyFailureKind`'s IngestError branch knows the two new kinds; `classifyApifyError` is new.

```ts
/**
 * apify-errors.ts — why an Apify call produced nothing usable, in the words each caller needs.
 *
 * Two vocabularies, one module:
 *   - `ApifyFailureKind`, carried as `[apify:<kind>]` in a message (2026-12-06): what the calibrate,
 *     account-read, connect and outcomes routes read back with `apifyFailureKind`.
 *   - `classifyApifyError` (2026-12-07, spec §4): the `IngestErrorKind` for a single-video pull that
 *     threw — `upstream_limit` when Apify refused because the account's usage is spent, else
 *     `scrape_failed`.
 *
 * Moved out of apify-provider.ts so the TikTok provider and the Instagram scraper (instagram.ts)
 * share it without importing each other. apify-provider.ts re-exports the names it always exported.
 */

// ── Why a pull produced nothing usable ────────────────────────────────────────
/**
 * `.call()` resolves after `waitSecs` WHATEVER state the run is in, and a refused run throws a
 * client error. Until 2026-12-06 nothing here looked at either: the monthly usage cap, a crashed
 * actor, a run still going when the wait ended and a genuinely private account all came out as
 * "No profile data returned for handle" (or as an empty list), and every route printed that as
 * "Check the handle and try again" — sending the creator to re-enter a correct handle.
 *
 * Only `not_found_or_private` is about what the creator typed. The other three are ours.
 */
export type ApifyFailureKind =
  /** The run SUCCEEDED and had nothing usable: no such account or post, or it is private. */
  | "not_found_or_private"
  /** The run FAILED / was ABORTED, the API answered an error, or the network dropped. */
  | "provider_unavailable"
  /** The run was still READY / RUNNING when the wait ended, or the platform timed it out. */
  | "timed_out"
  /** The usage cap: HTTP 402, or the platform's monthly hard-limit refusal. */
  | "quota";

const APIFY_FAILURE_KINDS: readonly string[] = [
  "not_found_or_private",
  "provider_unavailable",
  "timed_out",
  "quota",
];

/** `[apify:<kind>]` — how the kind rides in a message (see ApifyRunError). */
const KIND_TAG = /\[apify:([a-z_]+)\]/;

/** The usage cap in the API's own words: both measured refusals (see apifyClientErrorKind). */
const USAGE_CAP_WORDS = /usage hard limit|not-enough-usage|remaining usage/i;

function taggedKind(message: string): ApifyFailureKind | null {
  const kind = KIND_TAG.exec(message)?.[1];
  return kind && APIFY_FAILURE_KINDS.includes(kind) ? (kind as ApifyFailureKind) : null;
}

/**
 * A pull that produced nothing usable, with the reason. Thrown only where this provider already
 * threw (and where a failed run used to pass for an empty result); success returns are untouched.
 *
 * The kind is ALSO written into the message, because two callers this file does not own keep
 * only the text: calibration.ts and account-read.ts both return `{ error: "scrape_failed",
 * message: err.message }`. `apifyFailureKind` reads it back from either form.
 */
export class ApifyRunError extends Error {
  readonly kind: ApifyFailureKind;

  constructor(kind: ApifyFailureKind, message: string, cause?: unknown) {
    super(`${message} [apify:${kind}]`);
    this.name = "ApifyRunError";
    this.kind = kind;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

/**
 * Classify a finished `.call()` result. `usable` is how many items the caller could actually
 * use: anything usable is `ok` whatever the run's state (a run cut short that still wrote rows
 * keeps them). With nothing usable, the run's own status says whose failure it was. A run that
 * reports no status at all reads as SUCCEEDED — nothing in hand accuses the provider.
 */
export function classifyApifyRun(
  run: { status?: string } | null | undefined,
  usable: number,
): "ok" | ApifyFailureKind {
  if (usable > 0) return "ok";
  switch (run?.status) {
    case "FAILED":
    case "ABORTING":
    case "ABORTED":
      return "provider_unavailable";
    case "READY":
    case "RUNNING":
    case "TIMING-OUT":
    case "TIMED-OUT":
      return "timed_out";
    default:
      return "not_found_or_private";
  }
}

/**
 * Classify an error the Apify client threw. The usage cap arrives in two measured shapes: HTTP 402
 * `not-enough-usage-to-run-paid-actor` ("Your remaining usage … isn't enough for this run") and
 * HTTP 403 `platform-feature-disabled` ("Monthly usage hard limit exceeded"). Everything else — a
 * 5xx, a bad token, a dropped connection — is the provider being unavailable. A thrown error is
 * never the creator's mistake: a missing account is an empty dataset, not an exception.
 *
 * (Named `classifyApifyError` until 2026-12-07; that name now belongs to the IngestError answer below.)
 */
export function apifyClientErrorKind(err: unknown): ApifyFailureKind {
  const e = (err && typeof err === "object" ? err : {}) as {
    statusCode?: unknown;
    type?: unknown;
    message?: unknown;
  };
  const said = `${typeof e.type === "string" ? e.type : ""} ${typeof e.message === "string" ? e.message : ""}`;
  if (e.statusCode === 402 || USAGE_CAP_WORDS.test(said)) {
    return "quota";
  }
  return "provider_unavailable";
}

/**
 * The IngestError kind for a single-video pull whose actor call threw (spec 2026-12-07 §4):
 * `upstream_limit` when Apify refused to run because the account's usage is spent — the monthly hard
 * limit (403 `platform-feature-disabled`, "Monthly usage hard limit exceeded") or the pre-run
 * reservation (402 `not-enough-usage-to-run-paid-actor`) — and `scrape_failed` for anything else.
 *
 * It reads the raw client error, an `ApifyRunError` the provider already typed (its `kind`, or its
 * `[apify:quota]` tag when only the text survived), and the `cause` chain, so the answer does not
 * depend on which layer wrapped the error first. Both platforms' single-video pulls use it.
 */
export function classifyApifyError(err: unknown): "upstream_limit" | "scrape_failed" {
  return isUsageCap(err, 0) ? "upstream_limit" : "scrape_failed";
}

function isUsageCap(err: unknown, depth: number): boolean {
  if (depth > 4 || err === null || err === undefined) return false;
  if (typeof err === "string") return taggedKind(err) === "quota" || USAGE_CAP_WORDS.test(err);
  if (typeof err !== "object") return false;
  const e = err as { kind?: unknown; message?: unknown; cause?: unknown };
  if (e.kind === "quota" || e.kind === "upstream_limit") return true;
  if (apifyClientErrorKind(err) === "quota") return true;
  if (typeof e.message === "string" && taggedKind(e.message) === "quota") return true;
  return isUsageCap(e.cause, depth + 1);
}

/**
 * The kind behind a failed pull: from the error this provider threw, from an IngestError
 * (whose own `kind` is unchanged — the reason rides on its `cause`), or from a message that kept
 * only the text. `null` means this provider never classified it; a caller must then say nothing
 * about the handle.
 */
export function apifyFailureKind(err: unknown): ApifyFailureKind | null {
  if (typeof err === "string") return taggedKind(err);
  if (!err || typeof err !== "object") return null;
  const e = err as { name?: unknown; kind?: unknown; message?: unknown; cause?: unknown };
  const own = typeof e.message === "string" ? taggedKind(e.message) : null;
  if (own) return own;
  // Matched by name, not `instanceof`, so the check survives a duplicated module.
  if (e.name === "IngestError") {
    // `upstream_limit` is the usage cap; `scrape_failed` (the actor call threw) and `download_failed`
    // (the file would not download) are ours; every other kind is about the link itself (deleted,
    // private, not a video, not an allowed address) unless a cause says otherwise.
    const byKind: ApifyFailureKind =
      e.kind === "upstream_limit"
        ? "quota"
        : e.kind === "scrape_failed" || e.kind === "download_failed"
          ? "provider_unavailable"
          : "not_found_or_private";
    return apifyFailureKind(e.cause) ?? byKind;
  }
  return null;
}

/** A thrown client error, typed. The message is the API's own words; the token is never in it. */
export function asApifyRunError(cause: unknown): ApifyRunError {
  if (cause instanceof ApifyRunError) return cause;
  return new ApifyRunError(
    apifyClientErrorKind(cause),
    cause instanceof Error && cause.message ? cause.message : "Apify request failed",
    cause,
  );
}

/**
 * The error for a pull with nothing usable in it: `notFound` when the run succeeded (the account
 * or post is not there to read), the run's own state when it did not.
 */
export function nothingUsable(
  run: { status?: string } | null | undefined,
  notFound: string,
): ApifyRunError {
  return emptyDatasetCause(run) ?? new ApifyRunError("not_found_or_private", notFound);
}

/**
 * The cause to hang on an `empty_dataset` IngestError: nothing when the run succeeded (the old
 * shape — the link simply returned no rows), the run's own failure when it did not.
 */
export function emptyDatasetCause(run: { status?: string } | null | undefined): ApifyRunError | undefined {
  const kind = classifyApifyRun(run, 0);
  // `usable` is 0, so "ok" cannot come back; the first test only narrows the type.
  if (kind === "ok" || kind === "not_found_or_private") return undefined;
  return new ApifyRunError(kind, `Apify run status ${run?.status}: nothing to read`);
}
```

In `src/lib/scraping/apify-provider.ts`, delete lines 297-454: from the line `// ── Why a pull produced nothing usable ────────────────────────────────────────` through the closing `}` of `emptyDatasetCause` (line 453, the line after `  return new ApifyRunError(kind, \`Apify run status ${run?.status}: nothing to read\`);`) and the blank line after it, so the next line is `export class ApifyScrapingProvider implements ScrapingProvider {`.

`src/lib/scraping/apify-provider.ts:11-18` — before:
```ts
import type {
  ProfileData,
  VideoData,
  ScrapingProvider,
  ResolvedVideo,
  ProfileBundle,
} from "./types";
import { IngestError } from "./types";
```
after:
```ts
import type {
  ProfileData,
  VideoData,
  ScrapingProvider,
  ResolvedVideo,
  ProfileBundle,
} from "./types";
import { IngestError } from "./types";
import {
  ApifyRunError,
  asApifyRunError,
  classifyApifyError,
  classifyApifyRun,
  emptyDatasetCause,
  nothingUsable,
} from "./apify-errors";

// Moved to apify-errors.ts (2026-12-07); re-exported so every existing importer keeps working.
export {
  ApifyRunError,
  apifyClientErrorKind,
  apifyFailureKind,
  classifyApifyRun,
  type ApifyFailureKind,
} from "./apify-errors";
```

The two single-video catch sites (`resolveVideoUrl`, originally `:837-839`; `scrapeSinglePostMetrics`, originally `:928-930`) are identical text — replace BOTH. Before:
```ts
    } catch (cause) {
      throw new IngestError("scrape_failed", url, cause);
    }
```
after:
```ts
    } catch (cause) {
      // The usage cap is `upstream_limit` (spec §4); any other refusal stays `scrape_failed`.
      throw new IngestError(classifyApifyError(cause), url, cause);
    }
```

`src/lib/scraping/types.ts:124-132` — before:
```ts
 * - ssrf_rejected   : Resolved mp4 host is not in the HTTPS TikTok/Apify-CDN allowlist
 * - scrape_failed   : Actor call threw (network, timeout, actor crash)
 */
export type IngestErrorKind =
  | "empty_dataset"
  | "no_media_url"
  | "not_found"
  | "ssrf_rejected"
  | "scrape_failed";
```
after:
```ts
 * - ssrf_rejected   : Resolved mp4 host is not in the HTTPS TikTok/Apify-CDN allowlist
 * - scrape_failed   : Actor call threw (network, timeout, actor crash)
 * - upstream_limit  : Apify refused to run: the account's usage is spent (403 monthly hard limit,
 *                     402 pre-run reservation). Nothing ran, nothing was charged (spec 2026-12-07 §4)
 * - download_failed : The post was found but its video file would not download (logged with the
 *                     HTTP status)
 */
export type IngestErrorKind =
  | "empty_dataset"
  | "no_media_url"
  | "not_found"
  | "ssrf_rejected"
  | "scrape_failed"
  | "upstream_limit"
  | "download_failed";
```

`src/lib/engine/remix/resolve-and-rehost.ts:88-95` — before:
```ts
  const fetchResp = await fetchVideoMedia(resolved.mp4Url);
  if (!fetchResp.ok) {
    throw new IngestError(
      "scrape_failed",
      tiktokUrl,
      new Error(`mp4 download failed: HTTP ${fetchResp.status}`),
    );
  }
```
after:
```ts
  const fetchResp = await fetchVideoMedia(resolved.mp4Url);
  if (!fetchResp.ok) {
    // The post was found; its file would not download (spec 2026-12-07 §4). Logged with the status:
    // a 403 from Instagram's CDN on Vercel is the risk the first prod Instagram Test checks.
    log.warn("mp4_download_failed", { status: fetchResp.status, host: new URL(resolved.mp4Url).hostname });
    throw new IngestError(
      "download_failed",
      tiktokUrl,
      new Error(`mp4 download failed: HTTP ${fetchResp.status}`),
    );
  }
```

`src/lib/engine/pipeline.ts:533-536` (the `log` in scope is the pipeline logger created at `:388`) — before:
```ts
      const fetchResp = await fetchVideoMedia(resolved.mp4Url);
      if (!fetchResp.ok) {
        throw new Error(`mp4 download failed: HTTP ${fetchResp.status}`);
      }
```
after:
```ts
      const fetchResp = await fetchVideoMedia(resolved.mp4Url);
      if (!fetchResp.ok) {
        log.warn("mp4_download_failed", { status: fetchResp.status });
        throw new IngestError(
          "download_failed",
          validated.tiktok_url,
          new Error(`mp4 download failed: HTTP ${fetchResp.status}`),
        );
      }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping src/lib/engine/remix/__tests__/resolve-and-rehost.test.ts src/lib/engine/__tests__/tiktok-url-branch.test.ts src/lib/net src/app/api/account-read src/app/api/audiences/calibrate src/app/api/outcomes src/app/api/connected-accounts src/lib/posted` — Expected: PASS (every importer of the moved names still resolves them through the re-export).
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scraping/apify-errors.ts src/lib/scraping/apify-provider.ts src/lib/scraping/types.ts src/lib/scraping/__tests__/apify-errors.test.ts src/lib/scraping/__tests__/apify-failure-kinds.test.ts src/lib/engine/remix/resolve-and-rehost.ts src/lib/engine/remix/__tests__/resolve-and-rehost.test.ts src/lib/engine/pipeline.ts src/lib/engine/__tests__/tiktok-url-branch.test.ts
git commit -m "feat(scraping): upstream_limit and download_failed ingest kinds, apify-errors module

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: The usage cap and a failed download say the spec's sentence

**Files:**
- Modify: `src/lib/net/run-failure.ts:23-44`, `:83-93`, `:195-200`
- Modify: `src/app/api/audiences/calibrate/route.ts:44`, `:95-97`
- Modify: `src/app/api/account-read/route.ts:39`, `:186-188`
- Modify (tests): `src/lib/net/__tests__/run-failure.test.ts:10-17`, `:228-229`, `:260-261`, append; `src/app/api/audiences/calibrate/__tests__/route.load-failure.test.ts:113-127`, `:148-155`; `src/app/api/account-read/__tests__/route.test.ts:302`

**Interfaces:**
- Consumes: the `[apify:quota]` message tag (`ApifyRunError`, Task 3) and `IngestError`'s message form `IngestError[<kind>]: <url>` (`src/lib/scraping/types.ts:140`).
- Produces (from `src/lib/net/run-failure.ts`, client- and server-safe):
  - `RunFailureCause` gains `"upstreamLimit" | "downloadFailed"`, with sentinels `maven:run-failure/upstream-limit` and `maven:run-failure/download-failed`
  - `UPSTREAM_LIMIT_MESSAGE = "Attila can't read videos right now. Nothing was charged."`
  - `DOWNLOAD_FAILED_MESSAGE = "Couldn't read the video. Nothing was charged."`
  - a hook may name either cause with a flag (`{ upstreamLimit: true }`, `{ downloadFailed: true }`), as `sourceUnavailable` is named today

Context: where copy is chosen for these failures today (grep `apifyFailureKind`, `IngestError`, `RUN_FAILURE_SENTINEL`): (1) `src/lib/net/run-failure.ts` — the client classifier every stream hook uses (`resolveRunError` → `runErrorCopy`); `[apify:quota]` currently reads as `sourceUnavailable` ("That's on our side… Try again in a few minutes"); (2) per-route server copy keyed on `apifyFailureKind`: calibrate `loadFailureMessage` (`route.ts:95-103`), account-read (`route.ts:186-194`), connected-accounts connect (`route.ts:39-46`), outcomes signature (`route.ts:91`). No surface maps an `IngestError` kind to copy today: the remix runner flattens every resolve failure to `resolve_failed`, and the analyze pipeline turns it into a warning (Part C owns those). This task adds the two spec sentences to (1) and uses them in the two routes on the build path (calibrate, account read). Exact copy, spec §4: "Attila can't read videos right now. Nothing was charged." and "Couldn't read the video. Nothing was charged."

- [ ] **Step 1: Write the failing test**

`src/lib/net/__tests__/run-failure.test.ts:10-17` — before:
```ts
import {
  classifyRunFailure,
  isAbort,
  resolveRunError,
  runErrorCopy,
  RUN_FAILURE_SENTINEL,
} from "@/lib/net/run-failure";
import { ApifyRunError } from "@/lib/scraping/apify-provider";
```
after:
```ts
import {
  classifyRunFailure,
  DOWNLOAD_FAILED_MESSAGE,
  isAbort,
  resolveRunError,
  runErrorCopy,
  RUN_FAILURE_SENTINEL,
  UPSTREAM_LIMIT_MESSAGE,
} from "@/lib/net/run-failure";
import { ApifyRunError } from "@/lib/scraping/apify-provider";
import { IngestError } from "@/lib/scraping/types";
```

`:228-229` — before:
```ts
  it.each(["quota", "provider_unavailable", "timed_out"] as const)(
    "a %s failure the route forwarded is ours: no 'check the handle', and it says so",
```
after:
```ts
  it.each(["provider_unavailable", "timed_out"] as const)(
    "a %s failure the route forwarded is ours: no 'check the handle', and it says so",
```

`:260-261` — before:
```ts
  it("never shows the creator the machine tag, the vendor's name, or the word 'scrape'", () => {
    for (const cause of ["sourceUnavailable", "sourceNotFound", "accountScrape"] as const) {
```
after:
```ts
  it("never shows the creator the machine tag, the vendor's name, or the word 'scrape'", () => {
    for (const cause of ["sourceUnavailable", "sourceNotFound", "accountScrape", "upstreamLimit", "downloadFailed"] as const) {
```

Append at the end of the file:
```ts
/**
 * Spec 2026-12-07 §4: the usage cap and a video file that would not download each have their own
 * sentence. The cap is no one's handle or link, and it does not lift in a few minutes.
 */
describe("the usage cap and a failed download are their own causes", () => {
  const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";

  it("a forwarded quota failure is the usage cap, not 'try again in a few minutes'", () => {
    const forwarded = new Error(new ApifyRunError("quota", "Monthly usage hard limit exceeded").message);
    expect(classifyRunFailure(forwarded)).toBe("upstreamLimit");
    const copy = runErrorCopy(resolveRunError(forwarded, "Explore stream error"), "explore");
    expect(`${copy.headline} ${copy.body}`).toBe(UPSTREAM_LIMIT_MESSAGE);
    expect(UPSTREAM_LIMIT_MESSAGE).toBe("Attila can't read videos right now. Nothing was charged.");
    expect(copy.body).not.toMatch(/check|handle|few minutes/i);
  });

  it("an IngestError's own message names either kind", () => {
    expect(classifyRunFailure(new Error(new IngestError("upstream_limit", REEL).message))).toBe("upstreamLimit");
    expect(classifyRunFailure(new Error(new IngestError("download_failed", REEL).message))).toBe("downloadFailed");
    expect(classifyRunFailure(new Error(new IngestError("not_found", REEL).message))).toBeNull();
  });

  it("a hook can name either by flag", () => {
    expect(classifyRunFailure({ upstreamLimit: true })).toBe("upstreamLimit");
    expect(classifyRunFailure({ downloadFailed: true })).toBe("downloadFailed");
  });

  it("a failed download says the spec's sentence", () => {
    const copy = runErrorCopy(RUN_FAILURE_SENTINEL.downloadFailed, "remix");
    expect(`${copy.headline} ${copy.body}`).toBe(DOWNLOAD_FAILED_MESSAGE);
    expect(DOWNLOAD_FAILED_MESSAGE).toBe("Couldn't read the video. Nothing was charged.");
  });
});
```

`src/app/api/audiences/calibrate/__tests__/route.load-failure.test.ts:113-127` — before:
```ts
describe("a failure that is ours is not blamed on the handle", () => {
  it.each([
    ["the monthly usage cap (403)", HARD_LIMIT],
    ["the pre-run usage reservation (402)", NOT_ENOUGH_USAGE],
  ])("%s", async (_name, refusal) => {
    fake.clientError = refusal();
    const frame = await errorFrame(PERSONAL);

    expect(fake.started).toBe(1); // the real provider really was asked
    expect(frame.message).not.toMatch(/check the handle/i);
    expect(frame.message).toMatch(/on our side/i);
    expect(frame.message).toMatch(/nothing was charged/i);
    expect(frame.message).toMatch(/try again/i);
    expect(frame.retry).toBe(true);
  });
```
after:
```ts
describe("a failure that is ours is not blamed on the handle", () => {
  it.each([
    ["the monthly usage cap (403)", HARD_LIMIT],
    ["the pre-run usage reservation (402)", NOT_ENOUGH_USAGE],
  ])("%s says the usage-cap sentence (spec 2026-12-07 §4)", async (_name, refusal) => {
    fake.clientError = refusal();
    const frame = await errorFrame(PERSONAL);

    expect(fake.started).toBe(1); // the real provider really was asked
    expect(frame.message).toBe("Attila can't read videos right now. Nothing was charged.");
    expect(frame.retry).toBe(true);
  });
```

`:148-155` — before:
```ts
  it("a niche search with no handle never mentions a handle at all", async () => {
    fake.clientError = HARD_LIMIT();
    const frame = await errorFrame(DESCRIBED);

    expect(frame.message).not.toMatch(/handle/i);
    expect(frame.message).toMatch(/on our side/i);
    expect(frame.message).toMatch(/nothing was charged/i);
  });
```
after:
```ts
  it("a niche search with no handle never mentions a handle at all", async () => {
    fake.clientError = HARD_LIMIT();
    const frame = await errorFrame(DESCRIBED);

    expect(frame.message).not.toMatch(/handle/i);
    expect(frame.message).toBe("Attila can't read videos right now. Nothing was charged.");
  });
```

`src/app/api/account-read/__tests__/route.test.ts:302` — before:
```ts
  it.each(["quota", "provider_unavailable", "timed_out"] as const)("%s", async (kind) => {
```
after:
```ts
  it("quota: the usage-cap sentence (spec 2026-12-07 §4), still not `scrape_failed`", async () => {
    mockGenerate.mockResolvedValue({
      error: "scrape_failed",
      message: new ApifyRunError("quota", "Monthly usage hard limit exceeded").message,
    });
    const data = await errorData();

    expect(data.message).toBe("Attila can't read videos right now. Nothing was charged.");
    expect(data.cause).toBe("source_unavailable");
    expect(data.retry).toBe(true);
    expect(mockBillUsage).not.toHaveBeenCalled();
  });

  it.each(["provider_unavailable", "timed_out"] as const)("%s", async (kind) => {
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/net/__tests__/run-failure.test.ts src/app/api/audiences/calibrate/__tests__/route.load-failure.test.ts src/app/api/account-read/__tests__/route.test.ts`
Expected: FAIL — in run-failure.test.ts `expected 'sourceUnavailable' to be 'upstreamLimit'` (and the new constants import as `undefined`); in both route suites the cap still gets the old "…on our side… Try again in a few minutes." sentence where `Attila can't read videos right now. Nothing was charged.` is expected.

- [ ] **Step 3: Write minimal implementation**

`src/lib/net/run-failure.ts:23-44` — before:
```ts
export type RunFailureCause =
  | "offline"
  | "session"
  | "accountScrape"
  | "sourceUnavailable"
  | "sourceNotFound"
  | "noResults"
  | "unsupportedLink";

/**
 * What a hook writes into its `error` state. Namespaced so it can never collide with a real
 * engine message, and so a sentinel leaking to the glass is obvious rather than plausible.
 */
export const RUN_FAILURE_SENTINEL: Record<RunFailureCause, string> = {
  offline: "maven:run-failure/offline",
  session: "maven:run-failure/session",
  accountScrape: "maven:run-failure/account-scrape",
  sourceUnavailable: "maven:run-failure/source-unavailable",
  sourceNotFound: "maven:run-failure/source-not-found",
  noResults: "maven:run-failure/no-results",
  unsupportedLink: "maven:run-failure/unsupported-link",
};
```
after:
```ts
export type RunFailureCause =
  | "offline"
  | "session"
  | "accountScrape"
  | "sourceUnavailable"
  | "sourceNotFound"
  | "noResults"
  | "unsupportedLink"
  | "upstreamLimit"
  | "downloadFailed";

/**
 * What a hook writes into its `error` state. Namespaced so it can never collide with a real
 * engine message, and so a sentinel leaking to the glass is obvious rather than plausible.
 */
export const RUN_FAILURE_SENTINEL: Record<RunFailureCause, string> = {
  offline: "maven:run-failure/offline",
  session: "maven:run-failure/session",
  accountScrape: "maven:run-failure/account-scrape",
  sourceUnavailable: "maven:run-failure/source-unavailable",
  sourceNotFound: "maven:run-failure/source-not-found",
  noResults: "maven:run-failure/no-results",
  unsupportedLink: "maven:run-failure/unsupported-link",
  upstreamLimit: "maven:run-failure/upstream-limit",
  downloadFailed: "maven:run-failure/download-failed",
};

/**
 * The two sentences of spec 2026-12-07 §4, for a server route that sends its own message (calibrate,
 * account read). `CAUSE_COPY` below draws the same words, split at the full stop.
 *   - the usage cap (`upstream_limit` / `[apify:quota]`): Apify refused to start, so nothing ran;
 *   - a video file that would not download (`download_failed`) after the post was found.
 */
export const UPSTREAM_LIMIT_MESSAGE = "Attila can't read videos right now. Nothing was charged.";
export const DOWNLOAD_FAILED_MESSAGE = "Couldn't read the video. Nothing was charged.";
```

`:83-93` — before:
```ts
const SOURCE_KIND_TAG = /\[apify:(not_found_or_private|provider_unavailable|timed_out|quota)\]/;

function sourceFailureOf(err: unknown): "sourceUnavailable" | "sourceNotFound" | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { sourceUnavailable?: unknown; sourceNotFound?: unknown; message?: unknown };
  if (e.sourceNotFound === true) return "sourceNotFound";
  if (e.sourceUnavailable === true) return "sourceUnavailable";
  const kind = typeof e.message === "string" ? SOURCE_KIND_TAG.exec(e.message)?.[1] : undefined;
  if (!kind) return null;
  return kind === "not_found_or_private" ? "sourceNotFound" : "sourceUnavailable";
}
```
after:
```ts
const SOURCE_KIND_TAG = /\[apify:(not_found_or_private|provider_unavailable|timed_out|quota)\]/;
/** `IngestError[<kind>]: <url>` — an IngestError's own message, for the two kinds with their own copy. */
const INGEST_KIND_TAG = /IngestError\[(upstream_limit|download_failed)\]/;

type SourceFailure = "sourceUnavailable" | "sourceNotFound" | "upstreamLimit" | "downloadFailed";

function sourceFailureOf(err: unknown): SourceFailure | null {
  if (!err || typeof err !== "object") return null;
  const e = err as {
    sourceUnavailable?: unknown;
    sourceNotFound?: unknown;
    upstreamLimit?: unknown;
    downloadFailed?: unknown;
    message?: unknown;
  };
  if (e.upstreamLimit === true) return "upstreamLimit";
  if (e.downloadFailed === true) return "downloadFailed";
  if (e.sourceNotFound === true) return "sourceNotFound";
  if (e.sourceUnavailable === true) return "sourceUnavailable";
  if (typeof e.message !== "string") return null;
  const ingest = INGEST_KIND_TAG.exec(e.message)?.[1];
  if (ingest) return ingest === "upstream_limit" ? "upstreamLimit" : "downloadFailed";
  const kind = SOURCE_KIND_TAG.exec(e.message)?.[1];
  if (!kind) return null;
  // The usage cap does not lift in a few minutes, so it is not "try again in a few minutes".
  if (kind === "quota") return "upstreamLimit";
  return kind === "not_found_or_private" ? "sourceNotFound" : "sourceUnavailable";
}
```

`:195-200` (the last entry of `CAUSE_COPY` and its closing brace) — before:
```ts
  unsupportedLink: {
    headline: "Remix works with TikTok links for now.",
    body: "Paste a TikTok video link. Nothing was charged.",
    retryLabel: "Retry",
  },
};
```
after:
```ts
  unsupportedLink: {
    headline: "Remix works with TikTok links for now.",
    body: "Paste a TikTok video link. Nothing was charged.",
    retryLabel: "Retry",
  },
  // The usage cap (spec 2026-12-07 §4): Apify refused to start the run, so nothing ran. Ours, and
  // it does not lift in minutes, so the label does not promise a quick retry.
  upstreamLimit: {
    headline: "Attila can't read videos right now.",
    body: "Nothing was charged.",
    retryLabel: "Try again later",
  },
  // The post was found and its video file would not download (spec 2026-12-07 §4).
  downloadFailed: {
    headline: "Couldn't read the video.",
    body: "Nothing was charged.",
    retryLabel: "Retry",
  },
};
```

`src/app/api/audiences/calibrate/route.ts:44` — before:
```ts
import { apifyFailureKind, type ApifyFailureKind } from "@/lib/scraping/apify-provider";
```
after:
```ts
import { apifyFailureKind, type ApifyFailureKind } from "@/lib/scraping/apify-provider";
import { UPSTREAM_LIMIT_MESSAGE } from "@/lib/net/run-failure";
```

`src/app/api/audiences/calibrate/route.ts:95-96` — before:
```ts
function loadFailureMessage(kind: ApifyFailureKind | null, hasHandle: boolean): string {
  if (!hasHandle) {
```
after:
```ts
function loadFailureMessage(kind: ApifyFailureKind | null, hasHandle: boolean): string {
  // The usage cap (spec 2026-12-07 §4): nothing ran, and it is no one's handle.
  if (kind === "quota") return UPSTREAM_LIMIT_MESSAGE;
  if (!hasHandle) {
```

`src/app/api/account-read/route.ts:39` — before:
```ts
import { apifyFailureKind } from "@/lib/scraping/apify-provider";
```
after:
```ts
import { apifyFailureKind } from "@/lib/scraping/apify-provider";
import { UPSTREAM_LIMIT_MESSAGE } from "@/lib/net/run-failure";
```

`src/app/api/account-read/route.ts:187-188` — before:
```ts
          const kind = apifyFailureKind(result.message);
          if (kind === "quota" || kind === "provider_unavailable" || kind === "timed_out") {
```
after:
```ts
          const kind = apifyFailureKind(result.message);
          if (kind === "quota") {
            // The usage cap (spec 2026-12-07 §4): nothing ran, nothing was charged.
            send("error", { message: UPSTREAM_LIMIT_MESSAGE, cause: "source_unavailable", retry: true });
            return;
          }
          if (kind === "provider_unavailable" || kind === "timed_out") {
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/net src/app/api/audiences/calibrate src/app/api/account-read src/components/thread src/components/app/home` — Expected: PASS.
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/net/run-failure.ts src/lib/net/__tests__/run-failure.test.ts src/app/api/audiences/calibrate/route.ts src/app/api/audiences/calibrate/__tests__/route.load-failure.test.ts src/app/api/account-read/route.ts src/app/api/account-read/__tests__/route.test.ts
git commit -m "feat(copy): say the usage cap and a failed download in the spec's words

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: `shares` / `saves` may be null — the type, every reader, and migration M1

**Files:**
- Modify: `src/lib/scraping/types.ts:33-34`
- Modify: `src/lib/audience/calibration.ts:442-443`, `:451-452`
- Modify: `src/lib/audience/enrich-signature.ts:251`, `:334-335`, `:678`, `:706-707`
- Modify: `src/lib/channels/compute-channel-metrics.ts:52`
- Modify: `src/lib/discover/explore-rank.ts:150-151`
- Modify: `src/lib/discover/outlier-compute.ts:79-80`
- Modify: `src/lib/grounding/orchestrator.ts:88`
- Modify: `src/types/database.types.ts:33-34`, `:54-55`, `:75-76` (table `account_posts`)
- Create: `supabase/migrations/20261207120000_account_posts_shares_saves_nullable.sql`
- Test: the type checker (this task's deliverable is a type change) plus the existing suites of every touched file

**Interfaces:**
- Consumes: nothing new.
- Produces: `VideoData.shares: number | null`, `VideoData.saves: number | null` (null = the platform does not expose it; Instagram). `account_posts.shares` / `saves` nullable in the generated types and, once the owner applies M1, in the database.

Context: Instagram's reel scraper returns no shares and no saves (spec §1.3). Every reader below does arithmetic on them; each fix is the minimal null-safe form `(x ?? 0)`, which is byte-for-byte the old value for TikTok (TikTok always fills a number). What Instagram should SHOW instead (ranking without shares/saves, no "0% saves") is Part B's job; this task only keeps the build green and TikTok unchanged. The list of readers is the type checker's own list, measured against this commit (`origin/main` 3890f562c + spec), not a grep. `account_posts` reads go through an untyped client (`account-posts-repo.ts:20`), so the generated-type change breaks no reader.

- [ ] **Step 1: Make the type change**

`src/lib/scraping/types.ts:33-34` — before:
```ts
  shares: number;
  saves: number;
```
after:
```ts
  /** null when the platform does not expose it (Instagram): an honest gap, never a 0. */
  shares: number | null;
  /** null when the platform does not expose it (Instagram): an honest gap, never a 0. */
  saves: number | null;
```

- [ ] **Step 2: Run the type checker to verify it fails**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .`
Expected: FAIL with exactly these errors (measured):
```
src/lib/audience/calibration.ts(442,19): error TS18047: 'a.saves' is possibly 'null'.
src/lib/audience/calibration.ts(442,29): error TS18047: 'a.shares' is possibly 'null'.
src/lib/audience/calibration.ts(443,19): error TS18047: 'b.saves' is possibly 'null'.
src/lib/audience/calibration.ts(443,29): error TS18047: 'b.shares' is possibly 'null'.
src/lib/audience/calibration.ts(451,28): error TS18047: 'v.saves' is possibly 'null'.
src/lib/audience/calibration.ts(452,29): error TS18047: 'v.shares' is possibly 'null'.
src/lib/audience/enrich-signature.ts(251,11): error TS18047: 'v.saves' is possibly 'null'.
src/lib/audience/enrich-signature.ts(251,21): error TS18047: 'v.shares' is possibly 'null'.
src/lib/audience/enrich-signature.ts(678,103): error TS18047: 'v.saves' is possibly 'null'.
src/lib/audience/enrich-signature.ts(678,155): error TS18047: 'v.shares' is possibly 'null'.
src/lib/audience/enrich-signature.ts(698,5): error TS2322: Type '{ ... share: number | null; save: number | null; ... }[]' is not assignable to type '{ ... share: number; save: number; ... }[]'.
src/lib/audience/enrich-signature.ts(706,28): error TS18047: 'v.saves' is possibly 'null'.
src/lib/audience/enrich-signature.ts(707,29): error TS18047: 'v.shares' is possibly 'null'.
src/lib/channels/compute-channel-metrics.ts(52,59): error TS18047: 'v.shares' is possibly 'null'.
src/lib/discover/explore-rank.ts(150,20): error TS18047: 'tile.saves' is possibly 'null'.
src/lib/discover/explore-rank.ts(151,21): error TS18047: 'tile.shares' is possibly 'null'.
src/lib/discover/outlier-compute.ts(79,9): error TS18047: 'b.saves' is possibly 'null'.
src/lib/discover/outlier-compute.ts(79,36): error TS18047: 'a.saves' is possibly 'null'.
src/lib/discover/outlier-compute.ts(80,9): error TS18047: 'b.shares' is possibly 'null'.
src/lib/discover/outlier-compute.ts(80,37): error TS18047: 'a.shares' is possibly 'null'.
src/lib/grounding/orchestrator.ts(88,34): error TS18047: 'v.shares' is possibly 'null'.
```
If your list differs, `main` moved: fix every listed site the same way (`?? 0` in arithmetic) and note the extra site in the commit body.

- [ ] **Step 3: Fix every reader**

`src/lib/audience/calibration.ts:442-443` — before:
```ts
      const ea = (a.saves + a.shares) / (a.views > 0 ? a.views : 1);
      const eb = (b.saves + b.shares) / (b.views > 0 ? b.views : 1);
```
after:
```ts
      const ea = ((a.saves ?? 0) + (a.shares ?? 0)) / (a.views > 0 ? a.views : 1);
      const eb = ((b.saves ?? 0) + (b.shares ?? 0)) / (b.views > 0 ? b.views : 1);
```

`src/lib/audience/calibration.ts:451-452` — before:
```ts
        saveRate: Number(((v.saves / plays) * 100).toFixed(2)),
        shareRate: Number(((v.shares / plays) * 100).toFixed(2)),
```
after:
```ts
        saveRate: Number((((v.saves ?? 0) / plays) * 100).toFixed(2)),
        shareRate: Number((((v.shares ?? 0) / plays) * 100).toFixed(2)),
```

`src/lib/audience/enrich-signature.ts:251` — before:
```ts
  return (v.saves + v.shares) / plays;
```
after:
```ts
  return ((v.saves ?? 0) + (v.shares ?? 0)) / plays;
```

`src/lib/audience/enrich-signature.ts:334-335` (inside `interface SynthPayload`, the `videos` element type: the payload is JSON for the model, so a null reaches it as `null`, never a fabricated 0) — before:
```ts
    share: number;
    save: number;
```
after:
```ts
    share: number | null;
    save: number | null;
```

`src/lib/audience/enrich-signature.ts:678` — before:
```ts
          const ctx = `Engagement: plays=${v.views} saves=${v.saves} shares=${v.shares} (saveRate ${((v.saves / plays) * 100).toFixed(2)}%, shareRate ${((v.shares / plays) * 100).toFixed(2)}%).`;
```
after:
```ts
          const ctx = `Engagement: plays=${v.views} saves=${v.saves} shares=${v.shares} (saveRate ${(((v.saves ?? 0) / plays) * 100).toFixed(2)}%, shareRate ${(((v.shares ?? 0) / plays) * 100).toFixed(2)}%).`;
```

`src/lib/audience/enrich-signature.ts:706-707` — before:
```ts
        saveRate: Number(((v.saves / plays) * 100).toFixed(3)),
        shareRate: Number(((v.shares / plays) * 100).toFixed(3)),
```
after:
```ts
        saveRate: Number((((v.saves ?? 0) / plays) * 100).toFixed(3)),
        shareRate: Number((((v.shares ?? 0) / plays) * 100).toFixed(3)),
```

`src/lib/channels/compute-channel-metrics.ts:52` — before:
```ts
    engagementRate: v.views > 0 ? (v.likes + v.comments + v.shares) / v.views : 0,
```
after:
```ts
    engagementRate: v.views > 0 ? (v.likes + v.comments + (v.shares ?? 0)) / v.views : 0,
```

`src/lib/discover/explore-rank.ts:150-151` — before:
```ts
  const saveRate = tile.saves / views; // typically 0..~0.3
  const shareRate = tile.shares / views;
```
after:
```ts
  const saveRate = (tile.saves ?? 0) / views; // typically 0..~0.3
  const shareRate = (tile.shares ?? 0) / views;
```

`src/lib/discover/outlier-compute.ts:79-80` — before:
```ts
        b.saves / (b.views || 1) - a.saves / (a.views || 1) || // saves/views tiebreak
        b.shares / (b.views || 1) - a.shares / (a.views || 1), // shares/views tiebreak
```
after:
```ts
        (b.saves ?? 0) / (b.views || 1) - (a.saves ?? 0) / (a.views || 1) || // saves/views tiebreak
        (b.shares ?? 0) / (b.views || 1) - (a.shares ?? 0) / (a.views || 1), // shares/views tiebreak
```

`src/lib/grounding/orchestrator.ts:88` — before:
```ts
  return (v.likes + v.comments + v.shares) / v.views;
```
after:
```ts
  return (v.likes + v.comments + (v.shares ?? 0)) / v.views;
```

`src/types/database.types.ts` — table `account_posts` only (the first table in the file). `Row`, lines 33-34 — before:
```ts
          saves: number
          shares: number
```
after:
```ts
          saves: number | null
          shares: number | null
```
`Insert`, lines 54-55, and `Update`, lines 75-76 — before (each):
```ts
          saves?: number
          shares?: number
```
after (each):
```ts
          saves?: number | null
          shares?: number | null
```

- [ ] **Step 4: Run the type checker and the touched suites to verify they pass**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no output, exit 0.
Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience src/lib/channels src/lib/discover src/lib/grounding src/lib/scraping src/lib/account-metrics src/lib/content-pillars src/app/api/audiences` — Expected: PASS (TikTok values are numbers, so every TikTok assertion is unchanged).

- [ ] **Step 5: Write migration M1 (the OWNER applies it)**

Create `supabase/migrations/20261207120000_account_posts_shares_saves_nullable.sql`:

```sql
-- =========================================================================
-- account_posts.shares / saves may be NULL — Instagram does not expose them.
--
-- The Instagram reel scraper (apify/instagram-reel-scraper, probe 2026-12-07,
-- docs/superpowers/specs/2026-12-07-instagram-parity-probe.json) returns views,
-- likes and comments, and no shares and no saves (shares stayed absent even
-- with the paid add-on). An Instagram post is stored with NULL in both: an
-- honest gap, never a 0 that reads as "nobody shared it". TikTok rows keep
-- writing numbers, so nothing they hold changes. DEFAULT 0 stays, so an insert
-- that omits the column still gets 0.
--
-- Spec: docs/superpowers/specs/2026-12-07-instagram-parity-design.md, M1.
--
-- Apply in the Supabase SQL editor (owner). Never `supabase db push` here: the
-- migration ledger has drifted. Safe to re-run.
-- =========================================================================

ALTER TABLE public.account_posts
  ALTER COLUMN shares DROP NOT NULL,
  ALTER COLUMN saves DROP NOT NULL;

COMMENT ON COLUMN public.account_posts.shares IS
  'Shares of the post. NULL when the platform does not expose it (Instagram); never 0 for unknown.';
COMMENT ON COLUMN public.account_posts.saves IS
  'Saves of the post. NULL when the platform does not expose it (Instagram); never 0 for unknown.';
```

Do NOT run `supabase db push` (the migration ledger has drifted; memory `supabase-migration-ledger-drift`) and do not apply it yourself. Hand the owner this, to paste into the Supabase SQL editor of project `virtuna-v1.1` (dev and prod share it). It must be applied before the PR that writes Instagram `account_posts` rows merges (Part B):

```sql
ALTER TABLE public.account_posts
  ALTER COLUMN shares DROP NOT NULL,
  ALTER COLUMN saves DROP NOT NULL;
```

and this verification query, whose answer must be two rows, both `is_nullable = YES`, `column_default = 0`:

```sql
SELECT column_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'account_posts' AND column_name IN ('saves', 'shares')
ORDER BY column_name;
```

The file is committed for the record only; it is safe to re-run (dropping NOT NULL twice is a no-op).

- [ ] **Step 6: Commit**

```bash
git add src/lib/scraping/types.ts src/lib/audience/calibration.ts src/lib/audience/enrich-signature.ts src/lib/channels/compute-channel-metrics.ts src/lib/discover/explore-rank.ts src/lib/discover/outlier-compute.ts src/lib/grounding/orchestrator.ts src/types/database.types.ts supabase/migrations/20261207120000_account_posts_shares_saves_nullable.sql
git commit -m "feat(scraping): shares and saves may be null (Instagram hides them), migration M1

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Instagram reels — `remapInstagramReel` and `scrapeInstagramReels`

**Files:**
- Create: `src/lib/scraping/instagram.ts`
- Create: `src/lib/scraping/__tests__/fixtures/instagram-reels.json` (a copy of the probe file)
- Test: `src/lib/scraping/__tests__/instagram.test.ts`

**Interfaces:**
- Consumes: `ApifyRunError`, `asApifyRunError`, `classifyApifyRun` (Task 3, `./apify-errors`); `VideoData` with nullable `shares`/`saves` (Task 5); `ApifyClient` from `apify-client` (same `actor(id).call(input, { waitSecs })` + `dataset(id).listItems()` calls `apify-provider.ts` makes).
- Produces (from `src/lib/scraping/instagram.ts`):
  - `IG_REEL_ACTOR = "apify/instagram-reel-scraper"`
  - `remapInstagramReel(item: unknown): VideoData | null`
  - `scrapeInstagramReels(handle: string, limit: number, deps?: { client?: ApifyClient }): Promise<VideoData[]>`
  - helpers Task 7 uses: `WAIT_SECS` (150), `DEADLINE_MS` (180 000), `type ApifyDeps`, `parseInstagramReelItem`, `type InstagramReelItem`, `instagramReelUrl`, `defaultApifyClient`, `runInstagramActor`, `type ActorRead`

Context: the actor and every field below were measured on 2026-12-07 (spec "What was measured"; real items in `docs/superpowers/specs/2026-12-07-instagram-parity-probe.json`). The reel actor returns NO shares, saves or subtitles, and its order mixes pinned reels in. Every call gets a hard deadline (`.call()` waits at most 150 s, an outer timer at 180 s rejects a call that never returns): a hung run is reported, never awaited forever. Input for a creator's reels: `{ username: [handle], resultsLimit: limit, skipPinnedPosts: true }`.

- [ ] **Step 1: Write the failing test**

Copy the real probe items into a fixture (the file is used as-is; tests read `run1_profile.items`, 11 reels of @zachking, 2 pinned, and `run2_single_reel.items`, 1 reel):

```bash
mkdir -p src/lib/scraping/__tests__/fixtures
cp docs/superpowers/specs/2026-12-07-instagram-parity-probe.json src/lib/scraping/__tests__/fixtures/instagram-reels.json
```

Create `src/lib/scraping/__tests__/instagram.test.ts`:

```ts
/** @vitest-environment node */

/**
 * The Instagram scraper on the REAL items of the 2026-12-07 probe (fixtures/instagram-reels.json,
 * a copy of docs/superpowers/specs/2026-12-07-instagram-parity-probe.json). The Apify client is the
 * network boundary and is the only thing stood in for: `fakeApify` answers per actor and records
 * every call.
 */
import type { ApifyClient } from "apify-client";
import { afterEach, describe, expect, it, vi } from "vitest";

import probe from "./fixtures/instagram-reels.json";
import { apifyFailureKind, classifyApifyError } from "../apify-errors";
import { DEADLINE_MS, IG_REEL_ACTOR, remapInstagramReel, scrapeInstagramReels } from "../instagram";

const REELS: unknown[] = probe.run1_profile.items;
const ONE_REEL: unknown[] = probe.run2_single_reel.items;

type ActorAnswer = { items?: unknown[]; run?: Record<string, unknown>; error?: unknown; hang?: boolean };

/** A stand-in Apify client: each actor answers as told; the dataset id names the actor. */
function fakeApify(answers: Record<string, ActorAnswer>) {
  const calls: Array<{ actorId: string; input: Record<string, unknown>; options: unknown }> = [];
  const client = {
    actor: (actorId: string) => ({
      call: (input: Record<string, unknown>, options: unknown) => {
        calls.push({ actorId, input, options });
        const a = answers[actorId] ?? {};
        if (a.hang) return new Promise(() => {});
        if (a.error) return Promise.reject(a.error);
        return Promise.resolve(a.run ?? { defaultDatasetId: `ds:${actorId}`, status: "SUCCEEDED" });
      },
    }),
    dataset: (id: string) => ({
      listItems: async () => ({ items: answers[id.replace(/^ds:/, "")]?.items ?? [] }),
    }),
  };
  return { client: client as unknown as ApifyClient, calls };
}

const apiError = (statusCode: number, type: string, message: string) =>
  Object.assign(new Error(message), { name: "ApifyApiError", statusCode, type });

const withChanges = (item: unknown, changes: Record<string, unknown>) => ({ ...(item as object), ...changes });
const without = (item: unknown, key: string) => {
  const copy = { ...(item as Record<string, unknown>) };
  delete copy[key];
  return copy;
};

afterEach(() => {
  vi.useRealTimers();
});

describe("remapInstagramReel — the probe's real items", () => {
  it("maps every field of a real reel; shares and saves are null, not 0", () => {
    expect(remapInstagramReel(ONE_REEL[0])).toEqual({
      platformVideoId: "DgkqUK1xkF0",
      videoUrl: "https://www.instagram.com/reel/DgkqUK1xkF0/",
      caption: "#behindthescenes of old Hollywood",
      views: 10628594,
      likes: 57238,
      comments: 64,
      shares: null,
      saves: null,
      hashtags: ["behindthescenes"],
      durationSeconds: 13.179847,
      postedAt: new Date("2026-12-05T16:02:17.000Z"),
      isPinned: false,
      coverUrl: "https://scontent-fra3-1.cdninstagram.com/v/t51/DgkqUK1xkF0.jpg",
      mediaUrl: "https://scontent-fra3-1.cdninstagram.com/v/t16/DgkqUK1xkF0.mp4?oe=6B18B1F4",
      author: { handle: "zachking", fans: 0, heart: 0, videoCount: 0 },
    });
  });

  it("keeps all 11 probe reels, pinned ones flagged", () => {
    const reels = REELS.map(remapInstagramReel);
    expect(reels.every((r) => r !== null && r.shares === null && r.saves === null)).toBe(true);
    expect(reels.filter((r) => r?.isPinned).map((r) => r?.platformVideoId)).toEqual(["DXYSzTsEhzM", "DgaOujUholS"]);
  });

  it("rejects a photo or a carousel", () => {
    expect(remapInstagramReel(withChanges(REELS[0], { type: "Image" }))).toBeNull();
    expect(remapInstagramReel(withChanges(REELS[0], { type: "Sidecar" }))).toBeNull();
  });

  it("rejects a reel with no post time rather than stamping the scrape time", () => {
    expect(remapInstagramReel(without(REELS[0], "timestamp"))).toBeNull();
    expect(remapInstagramReel(withChanges(REELS[0], { timestamp: "not a date" }))).toBeNull();
  });

  it("rejects a reel with no shortcode or no play count", () => {
    expect(remapInstagramReel(without(REELS[0], "shortCode"))).toBeNull();
    expect(remapInstagramReel(without(REELS[0], "videoPlayCount"))).toBeNull();
    expect(remapInstagramReel(withChanges(REELS[0], { videoPlayCount: "1709124" }))).toBeNull();
    expect(remapInstagramReel(withChanges(REELS[0], { videoPlayCount: -1 }))).toBeNull();
  });

  it("a hidden like count is 0, never negative", () => {
    expect(remapInstagramReel(withChanges(REELS[0], { likesCount: -1 }))?.likes).toBe(0);
  });

  it("rejects what is not an item at all", () => {
    expect(remapInstagramReel(null)).toBeNull();
    expect(remapInstagramReel("reel")).toBeNull();
  });
});

describe("scrapeInstagramReels", () => {
  it("asks the reel actor for the handle's latest reels, pinned ones skipped, under the 150 s wait", async () => {
    const { client, calls } = fakeApify({ [IG_REEL_ACTOR]: { items: REELS } });
    await scrapeInstagramReels("@ZachKing", 12, { client });
    expect(calls).toEqual([
      {
        actorId: IG_REEL_ACTOR,
        input: { username: ["zachking"], resultsLimit: 12, skipPinnedPosts: true },
        options: { waitSecs: 150 },
      },
    ]);
  });

  it("returns the reels newest first (the actor's own order is mixed)", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: REELS } });
    const reels = await scrapeInstagramReels("zachking", 12, { client });
    expect(reels.map((r) => r.platformVideoId)).toEqual([
      "DgkqUK1xkF0",
      "Dgibu5_vifM",
      "Dgh9rnOB1TS",
      "Dgh9RgKBJN2",
      "Dgcxpt0BzzT",
      "DgbyzARBWHX",
      "DgaOujUholS",
      "DgRkKApBhG_",
      "DgAng-EhZZ6",
      "DgAeVJVB1rC",
      "DXYSzTsEhzM",
    ]);
  });

  it("a finished run with no reels is an empty list (a public account with nothing posted)", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: [] } });
    await expect(scrapeInstagramReels("quiet", 12, { client })).resolves.toEqual([]);
  });

  it("a FAILED run with nothing in it is the provider's failure, not an empty account", async () => {
    const { client } = fakeApify({
      [IG_REEL_ACTOR]: { run: { defaultDatasetId: `ds:${IG_REEL_ACTOR}`, status: "FAILED" } },
    });
    const err = await scrapeInstagramReels("zachking", 12, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("provider_unavailable");
  });

  it("the usage cap is the quota, and upstream_limit to a single-video pull", async () => {
    const { client } = fakeApify({
      [IG_REEL_ACTOR]: { error: apiError(403, "platform-feature-disabled", "Monthly usage hard limit exceeded") },
    });
    const err = await scrapeInstagramReels("zachking", 12, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("quota");
    expect(classifyApifyError(err)).toBe("upstream_limit");
  });

  it("a call that never comes back is cut off at the deadline as timed_out", async () => {
    vi.useFakeTimers();
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { hang: true } });
    const pending = scrapeInstagramReels("zachking", 12, { client }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(DEADLINE_MS + 1);
    const err = await pending;
    expect(apifyFailureKind(err)).toBe("timed_out");
    expect(classifyApifyError(err)).toBe("scrape_failed");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping/__tests__/instagram.test.ts`
Expected: FAIL with `Failed to resolve import "../instagram"`

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/scraping/instagram.ts`:

```ts
/**
 * instagram.ts — every Instagram scrape: a creator's reels, their profile + reels as one bundle, and
 * one reel resolved to a downloadable file.
 *
 * Actor `apify/instagram-reel-scraper` (official, pay per event; free tier: $0.001 a start, $0.0026 a
 * reel). Probed 2026-12-07 — real items in docs/superpowers/specs/2026-12-07-instagram-parity-probe.json:
 *   - present: shortCode, type, caption, hashtags, videoPlayCount, likesCount, commentsCount,
 *     timestamp, videoDuration, isPinned, ownerUsername, videoUrl (signed CDN mp4, ~1.5 days),
 *     displayUrl;
 *   - ABSENT: shares, saves, subtitles, videoViewCount (shares stayed absent even with the paid
 *     `includeSharesCount` add-on). So an Instagram VideoData carries `shares: null, saves: null`, an
 *     honest gap, never a 0; and a bundle's `subCoverage` is "none".
 *   - order is NOT newest-first: pinned reels are mixed in (2 of 11, one from April).
 * No paid add-on is ever requested here.
 *
 * Every actor call has a hard deadline: `.call()` waits at most WAIT_SECS, and an outer timer rejects
 * a call that never comes back (the clockworks lesson: a run that hangs is reported, never awaited
 * forever). The deadline surfaces as `timed_out`, which a single-video pull reports as `scrape_failed`.
 */
import { ApifyClient } from "apify-client";
import { z } from "zod";

import { ApifyRunError, asApifyRunError, classifyApifyRun } from "./apify-errors";
import type { VideoData } from "./types";

export const IG_REEL_ACTOR = "apify/instagram-reel-scraper";

/** How long `.call()` waits for a run (the probe's runs took 48–59 s). */
export const WAIT_SECS = 150;
/** The outer deadline: `.call()` plus the dataset read. A call still open after this has hung. */
export const DEADLINE_MS = (WAIT_SECS + 30) * 1_000;

export type ApifyDeps = { client?: ApifyClient };

/** The fields the reel remap reads. Everything optional: a missing field is judged by the remap. */
const igReelSchema = z.object({
  type: z.string().nullish(),
  shortCode: z.string().nullish(),
  caption: z.string().nullish(),
  hashtags: z.array(z.string()).nullish(),
  videoPlayCount: z.number().nullish(),
  likesCount: z.number().nullish(),
  commentsCount: z.number().nullish(),
  timestamp: z.string().nullish(),
  videoDuration: z.number().nullish(),
  isPinned: z.boolean().nullish(),
  ownerUsername: z.string().nullish(),
  videoUrl: z.string().nullish(),
  displayUrl: z.string().nullish(),
});

export type InstagramReelItem = z.infer<typeof igReelSchema>;

/** Parse one raw actor item, or null when it is not an object of the expected field types. */
export function parseInstagramReelItem(item: unknown): InstagramReelItem | null {
  const parsed = igReelSchema.safeParse(item);
  return parsed.success ? parsed.data : null;
}

/** The one permalink form we store and hand back: `/reel/{code}/` (Instagram serves it for every video). */
export function instagramReelUrl(shortCode: string): string {
  return `https://www.instagram.com/reel/${shortCode}/`;
}

/** A count Instagram may hide (absent, or negative when hidden): 0 then, never negative. */
function countOf(n: number | null | undefined): number {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * One reel-scraper item onto VideoData, or null when it is not a usable reel:
 *   - `type !== "Video"` (a photo or a carousel);
 *   - no `shortCode`, or no parseable `timestamp` (a reel with no post time is dropped, never stamped
 *     with the scrape time, so "latest post" cannot be wrong);
 *   - `videoPlayCount` missing, not a number, or negative.
 * `shares` and `saves` are null: the actor does not return them. `author` carries the handle only;
 * its fans/heart/videoCount are 0 because a reel item holds no account counters, and every reader of
 * those fields treats 0 as "unknown" (followerBaseline, accountMultiplier, computeAuthorBaseline).
 */
export function remapInstagramReel(item: unknown): VideoData | null {
  const r = parseInstagramReelItem(item);
  if (!r || r.type !== "Video") return null;
  if (!r.shortCode || !r.timestamp) return null;
  if (typeof r.videoPlayCount !== "number" || !Number.isFinite(r.videoPlayCount) || r.videoPlayCount < 0) {
    return null;
  }
  const postedAt = new Date(r.timestamp);
  if (Number.isNaN(postedAt.getTime())) return null;

  return {
    platformVideoId: r.shortCode,
    videoUrl: instagramReelUrl(r.shortCode),
    caption: r.caption ?? "",
    views: r.videoPlayCount,
    likes: countOf(r.likesCount),
    comments: countOf(r.commentsCount),
    shares: null,
    saves: null,
    hashtags: r.hashtags ?? [],
    durationSeconds: r.videoDuration ?? 0,
    postedAt,
    isPinned: r.isPinned === true,
    ...(r.displayUrl ? { coverUrl: r.displayUrl } : {}),
    ...(r.videoUrl ? { mediaUrl: r.videoUrl } : {}),
    ...(r.ownerUsername
      ? { author: { handle: r.ownerUsername.toLowerCase(), fans: 0, heart: 0, videoCount: 0 } }
      : {}),
  };
}

/** The Apify client from the environment. Refuses to start with no token (an opaque 401 later). */
export function defaultApifyClient(): ApifyClient {
  const token = process.env.APIFY_TOKEN;
  if (!token) {
    throw new Error(
      "instagram.ts: no Apify token — set APIFY_TOKEN (refusing to start with an empty token, which would 401 opaquely).",
    );
  }
  return new ApifyClient({ token });
}

async function withDeadline<T>(work: Promise<T>, ms: number, ctx: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new ApifyRunError("timed_out", `Apify ${ctx}: no answer within ${Math.round(ms / 1_000)}s`)),
      ms,
    );
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export type ActorRead = { run: { status?: string; defaultDatasetId?: string }; items: unknown[] };

/**
 * Run one actor and read its dataset, under the hard deadline. A refused start (the usage cap) or a
 * failed dataset read throws a typed ApifyRunError; a run with no dataset throws `timed_out` or
 * `provider_unavailable` (never "not found": a run with no dataset says nothing about the account).
 */
export async function runInstagramActor(
  client: ApifyClient,
  actorId: string,
  input: Record<string, unknown>,
  ctx: string,
): Promise<ActorRead> {
  const work = (async (): Promise<ActorRead> => {
    let run: { status?: string; defaultDatasetId?: string };
    try {
      run = await client.actor(actorId).call(input, { waitSecs: WAIT_SECS });
    } catch (cause) {
      throw asApifyRunError(cause);
    }
    if (!run.defaultDatasetId) {
      throw new ApifyRunError(
        classifyApifyRun(run, 0) === "timed_out" ? "timed_out" : "provider_unavailable",
        `Apify ${ctx}: actor run returned no defaultDatasetId (the run likely failed or timed out).`,
      );
    }
    try {
      const { items } = await client.dataset(run.defaultDatasetId).listItems();
      return { run, items };
    } catch (cause) {
      throw asApifyRunError(cause);
    }
  })();
  return withDeadline(work, DEADLINE_MS, ctx);
}

/**
 * A creator's latest reels, newest first (the actor's own order mixes pinned reels in). Pinned reels
 * are asked away (`skipPinnedPosts`) but kept if the actor returns them anyway, flagged `isPinned`.
 * An empty list is a real answer only from a run that finished; a failed or unfinished run throws.
 */
export async function scrapeInstagramReels(
  handle: string,
  limit: number,
  deps: ApifyDeps = {},
): Promise<VideoData[]> {
  const clean = handle.replace(/^@/, "").trim().toLowerCase();
  const { run, items } = await runInstagramActor(
    deps.client ?? defaultApifyClient(),
    IG_REEL_ACTOR,
    { username: [clean], resultsLimit: limit, skipPinnedPosts: true },
    "instagram-reels",
  );
  const reels = items.map((item) => remapInstagramReel(item)).filter((v): v is VideoData => v !== null);
  const outcome = classifyApifyRun(run, reels.length);
  if (outcome !== "ok" && outcome !== "not_found_or_private") {
    throw new ApifyRunError(outcome, `Apify run status ${run.status}: nothing to read`);
  }
  return reels.sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime());
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping/__tests__/instagram.test.ts` — Expected: PASS (13 tests).
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scraping/instagram.ts src/lib/scraping/__tests__/instagram.test.ts src/lib/scraping/__tests__/fixtures/instagram-reels.json
git commit -m "feat(scraping): Instagram reel remap and reel scrape

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Instagram bundle, reel resolver and post metrics (+ one mp4 allow-list)

**Files:**
- Create: `src/lib/scraping/media-hosts.ts`
- Test: `src/lib/scraping/__tests__/media-hosts.test.ts`
- Modify: `src/lib/scraping/instagram.ts` (imports; `IG_PROFILE_ACTOR`; `remapInstagramProfile` moved in; append bundle, resolver, metrics)
- Modify: `src/lib/scraping/apify-provider.ts` — originally `:7` (`instagramProfileSchema` import), `:42-50` (IG actor constant), `:52-80` (mp4 allow-list), `:109-130` (`isAllowedMp4Host`), `:253-271` (`remapInstagramProfile`)
- Modify: `src/lib/scraping/types.ts:1` (import), `:114-116` (`ResolvedVideo`)
- Test: `src/lib/scraping/__tests__/instagram.test.ts` (imports + appended describes)

**Interfaces:**
- Consumes: `parseVideoLink`, `VideoLink` (Task 1); `classifyApifyError`, `ApifyRunError`, `classifyApifyRun`, `nothingUsable`, `emptyDatasetCause` (Task 3); `IngestError` kinds incl. `upstream_limit` (Task 3); Task 6's `runInstagramActor`, `scrapeInstagramReels`, `parseInstagramReelItem`, `remapInstagramReel`, `defaultApifyClient`, `ApifyDeps`, `ActorRead`, `IG_REEL_ACTOR`.
- Produces:
  - `src/lib/scraping/instagram.ts`: `IG_PROFILE_ACTOR`; `remapInstagramProfile(item: unknown): ProfileData` (moved, unchanged; `heartCount` stays 0); `scrapeInstagramBundle(handle: string, limit?: number, onPartial?: ScrapePartial, deps?: { client?: ApifyClient }): Promise<ProfileBundle>`; `resolveInstagramVideo(url: string, deps?: { client?: ApifyClient }): Promise<ResolvedVideo>`; `scrapeInstagramPostMetrics(url: string, deps?: { client?: ApifyClient }): Promise<VideoData | null>`
  - `src/lib/scraping/media-hosts.ts`: `SSRF_ALLOWLIST_SUFFIXES` (gains `.cdninstagram.com`, `.fbcdn.net`), `PRIVATE_IP_PATTERNS`, `isAllowedMp4Host(mp4Url: string): boolean`
  - `src/lib/scraping/types.ts`: `ResolvedVideo.platform?: VideoPlatform` (absent = TikTok); `type ScrapePartial = (partial: { profile: ProfileData | null; videos: VideoData[] }) => void`
  - `apify-provider.ts` re-exports `remapInstagramProfile` (for `multiplatform-remap.test.ts`)

Context: the bundle runs `apify/instagram-profile-scraper` (`{ usernames: [handle] }`, the input `scrapeInstagramProfile` already uses) and the reel actor in parallel; `videos` drops pinned reels; `subCoverage` is `"none"`. The single-reel input is `{ username: [canonicalUrl], resultsLimit: 1 }` with `canonicalUrl = https://www.instagram.com/reel/{code}/` from `parseVideoLink`. Error mapping (spec §4): empty single → `not_found`; not a `Video` → `no_media_url`; actor error → `classifyApifyError` (`upstream_limit` | `scrape_failed`); a missing or private-and-empty account → `ApifyRunError("not_found_or_private", "No profile data returned for handle: …")` (the sentence `channels/ingest.ts:123` keys on). `ApifyRunError` writes its kind into the message, so that error's message carries `[apify:not_found_or_private]` — the very marker the TikTok bundle's empty account already carries (`nothingUsable`, Task 3), which the calibrate route reads back with `apifyFailureKind` (Part B maps it to "We couldn't read @x on Instagram. Check the account is public."). No new constant is needed; the tests assert the marker. A profile run that FAILED stays `provider_unavailable` (ours, never "check the account"). `remapInstagramProfile` and the allow-list move OUT of `apify-provider.ts` because the provider imports `instagram.ts` (Task 8): keeping them there would make a cycle.

- [ ] **Step 1: Write the failing tests**

Create `src/lib/scraping/__tests__/media-hosts.test.ts`:

```ts
/**
 * The mp4 allow-list both resolvers check. Real hosts: Apify's key-value store, TikTok's CDNs, and
 * the two Instagram CDNs the 2026-12-07 probe's `videoUrl`s came from. Pure unit.
 */
import { describe, expect, it } from "vitest";

import { isAllowedMp4Host } from "../media-hosts";

describe("isAllowedMp4Host", () => {
  it.each([
    "https://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4?signature=abc",
    "https://v16-webapp.tiktokcdn.com/video-1.mp4",
    "https://v16m.tiktokcdn-us.com/video-1.mp4",
    "https://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4?oe=6B18B1F4",
    "https://instagram.flov2-1.fna.fbcdn.net/v/t16/Dgh9rnOB1TS.mp4?oe=6B18B1F4",
  ])("allows %s", (url) => {
    expect(isAllowedMp4Host(url)).toBe(true);
  });

  it.each([
    "http://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4",
    "https://cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4",
    "https://fbcdn.net/v/t16/Dgh9RgKBJN2.mp4",
    "https://evil-fbcdn.net/v/t16/x.mp4",
    "https://scontent.cdninstagram.com.evil.io/x.mp4",
    "https://www.instagram.com/reel/DgkqUK1xkF0/",
    "https://127.0.0.1/video.mp4",
    "https://192.168.1.1/video.mp4",
    "file:///etc/passwd",
    "not a url",
  ])("refuses %s", (url) => {
    expect(isAllowedMp4Host(url)).toBe(false);
  });
});
```

In `src/lib/scraping/__tests__/instagram.test.ts`, the import of `../instagram` — before:
```ts
import { DEADLINE_MS, IG_REEL_ACTOR, remapInstagramReel, scrapeInstagramReels } from "../instagram";
```
after:
```ts
import {
  DEADLINE_MS,
  IG_PROFILE_ACTOR,
  IG_REEL_ACTOR,
  remapInstagramReel,
  resolveInstagramVideo,
  scrapeInstagramBundle,
  scrapeInstagramPostMetrics,
  scrapeInstagramReels,
} from "../instagram";
import { IngestError } from "../types";
```

Append at the end of `src/lib/scraping/__tests__/instagram.test.ts`:

```ts
// The real @nasa item of the 2026-07-07 profile-actor probe (multiplatform-remap.test.ts). The bundle
// does not cross-check the reels' owner against the profile, so one real item per actor is enough.
const PROFILE = {
  id: "528817151",
  username: "nasa",
  fullName: "NASA",
  biography: "Making the seemingly impossible, possible. ✨",
  verified: true,
  private: false,
  followersCount: 104_352_987,
  followsCount: 91,
  postsCount: 4200,
  profilePicUrl: "https://scontent.cdninstagram.com/pic.jpg",
  profilePicUrlHD: "https://scontent.cdninstagram.com/pic_hd.jpg",
};
const REEL_LINK = "https://www.instagram.com/zachking/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";
const CANONICAL = "https://www.instagram.com/reel/DgkqUK1xkF0/";

const kindOf = async (p: Promise<unknown>) => {
  const err = await p.then(
    () => {
      throw new Error("expected a failure");
    },
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(IngestError);
  return (err as IngestError).kind;
};

describe("scrapeInstagramBundle", () => {
  it("runs the profile actor and the reel actor, and returns 9 unpinned reels newest first", async () => {
    const { client, calls } = fakeApify({
      [IG_PROFILE_ACTOR]: { items: [PROFILE] },
      [IG_REEL_ACTOR]: { items: REELS },
    });
    const bundle = await scrapeInstagramBundle("@NASA", 12, undefined, { client });

    expect(calls.map((c) => [c.actorId, c.input])).toEqual([
      [IG_PROFILE_ACTOR, { usernames: ["nasa"] }],
      [IG_REEL_ACTOR, { username: ["nasa"], resultsLimit: 12, skipPinnedPosts: true }],
    ]);
    expect(bundle.profile).toMatchObject({ handle: "nasa", followerCount: 104_352_987, heartCount: 0 });
    expect(bundle.videos.map((v) => v.platformVideoId)).toEqual([
      "DgkqUK1xkF0",
      "Dgibu5_vifM",
      "Dgh9rnOB1TS",
      "Dgh9RgKBJN2",
      "Dgcxpt0BzzT",
      "DgbyzARBWHX",
      "DgRkKApBhG_",
      "DgAng-EhZZ6",
      "DgAeVJVB1rC",
    ]);
    expect(bundle.videos.every((v) => v.shares === null && v.saves === null && !v.isPinned)).toBe(true);
    expect(bundle.subCoverage).toBe("none");
  });

  it("keeps the TikTok bundle's 10–20 limit cap", async () => {
    const { client, calls } = fakeApify({ [IG_PROFILE_ACTOR]: { items: [PROFILE] } });
    await scrapeInstagramBundle("nasa", 50, undefined, { client });
    await scrapeInstagramBundle("nasa", 3, undefined, { client });
    expect(calls.filter((c) => c.actorId === IG_REEL_ACTOR).map((c) => c.input.resultsLimit)).toEqual([20, 10]);
  });

  it("onPartial: the profile first, then the reels; a throwing listener never fails the build", async () => {
    const { client } = fakeApify({ [IG_PROFILE_ACTOR]: { items: [PROFILE] }, [IG_REEL_ACTOR]: { items: REELS } });
    const seen: Array<[string | undefined, number]> = [];
    const bundle = await scrapeInstagramBundle(
      "nasa",
      12,
      ({ profile, videos }) => {
        seen.push([profile?.handle, videos.length]);
        throw new Error("listener bug");
      },
      { client },
    );
    expect(seen).toEqual([
      ["nasa", 0],
      ["nasa", 9],
    ]);
    expect(bundle.videos).toHaveLength(9);
  });

  it("a public account with no reels comes back empty (the caller's thin rule decides)", async () => {
    const { client } = fakeApify({ [IG_PROFILE_ACTOR]: { items: [PROFILE] }, [IG_REEL_ACTOR]: { items: [] } });
    await expect(scrapeInstagramBundle("nasa", 12, undefined, { client })).resolves.toMatchObject({ videos: [] });
  });

  // The calibrate route reads `[apify:not_found_or_private]` off the message (apifyFailureKind), the
  // same marker the TikTok bundle's empty account carries; channels/ingest.ts keys on the sentence.
  it.each([
    ["no profile item", []],
    ["an error item", [{ error: "not_found", username: "ghost" }]],
  ])("a missing account (%s) is not_found_or_private, with the TikTok bundle's marker", async (_name, items) => {
    const { client } = fakeApify({ [IG_PROFILE_ACTOR]: { items }, [IG_REEL_ACTOR]: { items: [] } });
    const err = await scrapeInstagramBundle("ghost", 12, undefined, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("not_found_or_private");
    expect((err as Error).message).toContain("[apify:not_found_or_private]");
    expect((err as Error).message).toMatch(/No profile data returned for handle: ghost/);
  });

  it("a private account with no readable reels is not_found_or_private, same marker", async () => {
    const { client } = fakeApify({
      [IG_PROFILE_ACTOR]: { items: [{ ...PROFILE, private: true }] },
      [IG_REEL_ACTOR]: { items: [] },
    });
    const err = await scrapeInstagramBundle("nasa", 12, undefined, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("not_found_or_private");
    expect((err as Error).message).toContain("[apify:not_found_or_private]");
  });

  it("a profile run that FAILED is ours, never 'check the account'", async () => {
    const { client } = fakeApify({
      [IG_PROFILE_ACTOR]: { run: { defaultDatasetId: `ds:${IG_PROFILE_ACTOR}`, status: "FAILED" } },
      [IG_REEL_ACTOR]: { items: REELS },
    });
    const err = await scrapeInstagramBundle("nasa", 12, undefined, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("provider_unavailable");
  });

  it("the usage cap on either actor is the quota", async () => {
    const { client } = fakeApify({
      [IG_PROFILE_ACTOR]: { items: [PROFILE] },
      [IG_REEL_ACTOR]: {
        error: apiError(402, "not-enough-usage-to-run-paid-actor", "Your remaining usage of $0.307117 this billing cycle isn't enough for this run."),
      },
    });
    const err = await scrapeInstagramBundle("nasa", 12, undefined, { client }).catch((e: unknown) => e);
    expect(apifyFailureKind(err)).toBe("quota");
  });
});

describe("resolveInstagramVideo", () => {
  it("asks the reel actor for the canonical link and returns its CDN file and receipt", async () => {
    const { client, calls } = fakeApify({ [IG_REEL_ACTOR]: { items: ONE_REEL } });
    const resolved = await resolveInstagramVideo(REEL_LINK, { client });

    expect(calls).toEqual([
      { actorId: IG_REEL_ACTOR, input: { username: [CANONICAL], resultsLimit: 1 }, options: { waitSecs: 150 } },
    ]);
    expect(resolved).toEqual({
      mp4Url: "https://scontent-fra3-1.cdninstagram.com/v/t16/DgkqUK1xkF0.mp4?oe=6B18B1F4",
      durationSeconds: 13.179847,
      coverUrl: "https://scontent-fra3-1.cdninstagram.com/v/t51/DgkqUK1xkF0.jpg",
      handle: "zachking",
      views: 10628594,
      videoUrl: CANONICAL,
      platform: "instagram",
    });
  });

  it("a deleted or private reel (a finished run with nothing) is not_found", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: [] } });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client }))).toBe("not_found");
  });

  it("an error item is not_found", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: [{ error: "not_found", url: CANONICAL }] } });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client }))).toBe("not_found");
  });

  it("a photo or carousel post is no_media_url", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: [withChanges(ONE_REEL[0], { type: "Image" })] } });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client }))).toBe("no_media_url");
  });

  it("a file on a host off the allow-list is ssrf_rejected", async () => {
    const { client } = fakeApify({
      [IG_REEL_ACTOR]: { items: [withChanges(ONE_REEL[0], { videoUrl: "https://evil.example.com/x.mp4" })] },
    });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client }))).toBe("ssrf_rejected");
  });

  it("a link that is not an Instagram reel never reaches the actor", async () => {
    const { client, calls } = fakeApify({});
    expect(await kindOf(resolveInstagramVideo("https://www.instagram.com/zachking/", { client }))).toBe("ssrf_rejected");
    expect(await kindOf(resolveInstagramVideo("https://www.tiktok.com/@x/video/123456789", { client }))).toBe("ssrf_rejected");
    expect(calls).toEqual([]);
  });

  it("the usage cap is upstream_limit; any other refusal is scrape_failed", async () => {
    const capped = fakeApify({
      [IG_REEL_ACTOR]: { error: apiError(403, "platform-feature-disabled", "Monthly usage hard limit exceeded") },
    });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client: capped.client }))).toBe("upstream_limit");
    const down = fakeApify({ [IG_REEL_ACTOR]: { error: apiError(502, "bad-gateway", "Bad Gateway") } });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client: down.client }))).toBe("scrape_failed");
  });

  it("a FAILED run with nothing in it is scrape_failed, not the reel's fault", async () => {
    const { client } = fakeApify({
      [IG_REEL_ACTOR]: { run: { defaultDatasetId: `ds:${IG_REEL_ACTOR}`, status: "FAILED" } },
    });
    expect(await kindOf(resolveInstagramVideo(REEL_LINK, { client }))).toBe("scrape_failed");
  });

  it("a call that never comes back is scrape_failed at the deadline", async () => {
    vi.useFakeTimers();
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { hang: true } });
    const pending = kindOf(resolveInstagramVideo(REEL_LINK, { client }));
    await vi.advanceTimersByTimeAsync(DEADLINE_MS + 1);
    expect(await pending).toBe("scrape_failed");
  });
});

describe("scrapeInstagramPostMetrics", () => {
  it("returns the reel's public numbers with shares and saves null", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: ONE_REEL } });
    await expect(scrapeInstagramPostMetrics(REEL_LINK, { client })).resolves.toMatchObject({
      platformVideoId: "DgkqUK1xkF0",
      views: 10628594,
      likes: 57238,
      comments: 64,
      shares: null,
      saves: null,
    });
  });

  it("a deleted or private reel is null (never zero-filled)", async () => {
    const { client } = fakeApify({ [IG_REEL_ACTOR]: { items: [] } });
    await expect(scrapeInstagramPostMetrics(REEL_LINK, { client })).resolves.toBeNull();
  });

  it("a FAILED run is empty_dataset with the run's cause", async () => {
    const { client } = fakeApify({
      [IG_REEL_ACTOR]: { run: { defaultDatasetId: `ds:${IG_REEL_ACTOR}`, status: "FAILED" } },
    });
    const err = await scrapeInstagramPostMetrics(REEL_LINK, { client }).catch((e: unknown) => e);
    expect((err as IngestError).kind).toBe("empty_dataset");
    expect(apifyFailureKind(err)).toBe("provider_unavailable");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping/__tests__/instagram.test.ts src/lib/scraping/__tests__/media-hosts.test.ts`
Expected: FAIL — `Failed to resolve import "../media-hosts"`, and in instagram.test.ts `scrapeInstagramBundle is not a function` / `resolveInstagramVideo is not a function` / `scrapeInstagramPostMetrics is not a function` (the 13 Task 6 tests still pass).

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/scraping/media-hosts.ts` (the list and the function are MOVED from `apify-provider.ts:52-80` and `:109-130`, plus the two Instagram CDN suffixes):

```ts
/**
 * media-hosts.ts — where a scraped video file may be fetched from (the SSRF allow-list), shared by the
 * TikTok resolver (apify-provider.ts) and the Instagram one (instagram.ts). Moved out of
 * apify-provider.ts on 2026-12-07 so both check ONE list.
 *
 *   - .apify.com            — spike 2026-06-01: mediaUrls[0] is a private Apify KV-store record
 *   - .apifyusercontent.com — Apify public CDN (additive resilience)
 *   - .tiktokcdn.com        — TikTok CDN suffix (fallback resilience)
 *   - .tiktokcdn-us.com     — TikTok US CDN suffix (fallback resilience)
 *   - .cdninstagram.com     — probe 2026-12-07: reel `videoUrl` on scontent-*.cdninstagram.com
 *   - .fbcdn.net            — probe 2026-12-07: reel `videoUrl` on instagram.*.fna.fbcdn.net
 *
 * HTTPS only, a labelled subdomain only (never the bare apex), never a private address.
 */
export const SSRF_ALLOWLIST_SUFFIXES = [
  ".apify.com",
  ".apifyusercontent.com",
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".cdninstagram.com",
  ".fbcdn.net",
] as const;

/** Internal IP ranges and loopback that must never reach the fetcher. */
export const PRIVATE_IP_PATTERNS = [
  /^127\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^::1$/,
  /^fc00:/,
  /^fe80:/,
  /^localhost$/i,
];

export function isAllowedMp4Host(mp4Url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(mp4Url);
  } catch {
    return false;
  }

  // Require HTTPS
  if (parsed.protocol !== "https:") return false;

  const host = parsed.hostname;

  // Reject private/internal IPs
  if (PRIVATE_IP_PATTERNS.some((re) => re.test(host))) return false;

  // Must match an allowlisted suffix as a labeled subdomain.
  // #9: require `endsWith(".apify.com")` — resolved mp4 hosts are always subdomains
  // (api.apify.com, vXX.tiktokcdn.com); reject the bare apex (apify.com / tiktokcdn.com),
  // which the old `host === suffix.slice(1)` clause needlessly permitted.
  return SSRF_ALLOWLIST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}
```

`src/lib/scraping/types.ts:1` — before:
```ts
export interface ProfileData {
```
after:
```ts
import type { VideoPlatform } from "@/lib/platform/video-link";

export interface ProfileData {
```

`src/lib/scraping/types.ts:114-116` (end of `interface ResolvedVideo`) — before:
```ts
  /** Canonical post permalink (`webVideoUrl`) — makes the receipt clickable back to source. */
  videoUrl?: string;
}
```
after:
```ts
  /** Canonical post permalink (`webVideoUrl`) — makes the receipt clickable back to source. */
  videoUrl?: string;
  /** Which platform the post is on. Set by the Instagram resolver; absent means TikTok. */
  platform?: VideoPlatform;
}

/**
 * Called with the profile and posts as a bundle scrape lands them (same run(s), no extra spend).
 * The same shape `scrapeProfileBundle`'s `onPartial` has always had (calibration.ts names it too).
 */
export type ScrapePartial = (partial: { profile: ProfileData | null; videos: VideoData[] }) => void;
```

`src/lib/scraping/instagram.ts`, the import block — before:
```ts
import { ApifyClient } from "apify-client";
import { z } from "zod";

import { ApifyRunError, asApifyRunError, classifyApifyRun } from "./apify-errors";
import type { VideoData } from "./types";
```
after:
```ts
import { ApifyClient } from "apify-client";
import { z } from "zod";

import { parseVideoLink, type VideoLink } from "@/lib/platform/video-link";
import { instagramProfileSchema } from "@/lib/schemas/competitor";
import {
  ApifyRunError,
  asApifyRunError,
  classifyApifyError,
  classifyApifyRun,
  emptyDatasetCause,
  nothingUsable,
} from "./apify-errors";
import { isAllowedMp4Host } from "./media-hosts";
import { IngestError } from "./types";
import type { ProfileBundle, ProfileData, ResolvedVideo, ScrapePartial, VideoData } from "./types";
```

`src/lib/scraping/instagram.ts` — before:
```ts
export const IG_REEL_ACTOR = "apify/instagram-reel-scraper";
```
after:
```ts
export const IG_REEL_ACTOR = "apify/instagram-reel-scraper";
/** Profile counters (followers, following, posts). Probe-verified plan-compatible 2026-07-07. */
export const IG_PROFILE_ACTOR = "apify/instagram-profile-scraper";
```

`src/lib/scraping/instagram.ts` — insert immediately before the line `/** The Apify client from the environment. Refuses to start with no token (an opaque 401 later). */` (moved verbatim from `apify-provider.ts:253-271`):
```ts
/**
 * Remap one apify/instagram-profile-scraper item onto ProfileData. IG exposes no
 * profile-level total-likes (heartCount:0 — honest, dropped by the analytics tiles, never
 * shown as "Likes: 0") and no profile view total (viewCount left undefined → no Views tile).
 */
export function remapInstagramProfile(item: unknown): ProfileData {
  const p = instagramProfileSchema.parse(item);
  return {
    handle: p.username,
    displayName: p.fullName || p.username,
    bio: p.biography,
    avatarUrl: p.profilePicUrlHD ?? p.profilePicUrl ?? "",
    verified: p.verified,
    followerCount: p.followersCount,
    followingCount: p.followsCount,
    heartCount: 0,
    videoCount: p.postsCount,
  };
}

```

Append at the end of `src/lib/scraping/instagram.ts`:

```ts
/** A progressive nicety must never fail the build it decorates (same rule as runWithPartials). */
function emitSafely(onPartial: ScrapePartial | undefined, partial: Parameters<ScrapePartial>[0]): void {
  if (!onPartial) return;
  try {
    onPartial(partial);
  } catch {
    // Swallowed on purpose.
  }
}

/**
 * The Instagram counterpart of the TikTok profile bundle: the profile actor and the reel actor run in
 * parallel. `videos` = the reels newest first with pinned ones removed (the actor is asked to skip
 * them, and any it returns anyway are dropped here). `subCoverage` is "none": Instagram has no
 * subtitle track. `onPartial` fires with the profile when it lands, then with the reels.
 *
 * Throws ApifyRunError: `not_found_or_private` when the account is missing, or private with no reels
 * we can read; the run's own failure kind otherwise. A public account with few or no reels returns
 * them as they are (the caller's thin rule decides).
 */
export async function scrapeInstagramBundle(
  handle: string,
  limit = 12,
  onPartial?: ScrapePartial,
  deps: ApifyDeps = {},
): Promise<ProfileBundle> {
  const client = deps.client ?? defaultApifyClient();
  const clean = handle.replace(/^@/, "").trim().toLowerCase();
  const capped = Math.min(Math.max(limit, 10), 20); // the TikTok bundle's 10–20 cap

  const profileRead = runInstagramActor(client, IG_PROFILE_ACTOR, { usernames: [clean] }, "instagram-profile").then(
    ({ run, items }) => {
      const first = items[0] as Record<string, unknown> | undefined;
      if (!first || first.error !== undefined) {
        throw nothingUsable(run, `No profile data returned for handle: ${clean}`);
      }
      const profile = remapInstagramProfile(first);
      emitSafely(onPartial, { profile, videos: [] });
      return { profile, isPrivate: first.private === true };
    },
  );
  const reelsRead = scrapeInstagramReels(clean, capped, { client });

  const [{ profile, isPrivate }, reels] = await Promise.all([profileRead, reelsRead]);
  const videos = reels.filter((v) => !v.isPinned);
  if (isPrivate && videos.length === 0) {
    throw new ApifyRunError("not_found_or_private", `No profile data returned for handle: ${clean} (private account)`);
  }
  emitSafely(onPartial, { profile, videos });
  return { profile, videos, subCoverage: "none" };
}

/** Run the reel actor on ONE reel link (already parsed). Shared by the resolver and the metrics read. */
async function readOneReel(url: string, deps: ApifyDeps, ctx: string): Promise<{ link: VideoLink; read: ActorRead }> {
  const link = parseVideoLink(url);
  if (!link || link.platform !== "instagram") throw new IngestError("ssrf_rejected", url);
  try {
    const read = await runInstagramActor(
      deps.client ?? defaultApifyClient(),
      IG_REEL_ACTOR,
      { username: [link.canonicalUrl], resultsLimit: 1 },
      ctx,
    );
    return { link, read };
  } catch (cause) {
    throw new IngestError(classifyApifyError(cause), url, cause);
  }
}

/**
 * Resolve ONE Instagram reel link to its downloadable mp4 (the reel's own signed CDN file, ~1.5 days;
 * download it right after). Throws IngestError (spec 2026-12-07 §4):
 *   - `not_found`      — the run finished with nothing, or an error item: a deleted or private reel;
 *   - `no_media_url`   — the post is a photo or a carousel, or carries no video file;
 *   - `ssrf_rejected`  — not an Instagram reel link, or the file is not on an allowed host;
 *   - `upstream_limit` — the usage cap; `scrape_failed` — any other refusal, a failed run, a hang.
 */
export async function resolveInstagramVideo(url: string, deps: ApifyDeps = {}): Promise<ResolvedVideo> {
  const { link, read } = await readOneReel(url, deps, "instagram-reel");
  const { run, items } = read;
  if (items.length === 0) {
    if (classifyApifyRun(run, 0) === "not_found_or_private") throw new IngestError("not_found", url);
    throw new IngestError("scrape_failed", url, emptyDatasetCause(run));
  }
  const raw = items[0] as Record<string, unknown>;
  if (raw.error !== undefined || raw.errorCode !== undefined) throw new IngestError("not_found", url);
  const r = parseInstagramReelItem(raw);
  if (!r || r.type !== "Video" || !r.videoUrl) throw new IngestError("no_media_url", url);
  if (!isAllowedMp4Host(r.videoUrl)) throw new IngestError("ssrf_rejected", url);

  return {
    mp4Url: r.videoUrl,
    durationSeconds: r.videoDuration ?? 0,
    ...(r.displayUrl ? { coverUrl: r.displayUrl } : {}),
    ...(r.ownerUsername ? { handle: r.ownerUsername.toLowerCase() } : {}),
    ...(typeof r.videoPlayCount === "number" && r.videoPlayCount > 0 ? { views: r.videoPlayCount } : {}),
    videoUrl: link.canonicalUrl,
    platform: "instagram",
  };
}

/**
 * Public numbers for ONE posted Instagram reel (the "Posted it?" read, PR4). null for a deleted or
 * private reel (the run finished with nothing, or an error item) and for a post that is not a usable
 * reel; throws IngestError when the run itself failed (same contract as the TikTok read).
 */
export async function scrapeInstagramPostMetrics(url: string, deps: ApifyDeps = {}): Promise<VideoData | null> {
  const { read } = await readOneReel(url, deps, "instagram-reel-metrics");
  const { run, items } = read;
  if (items.length === 0) {
    if (classifyApifyRun(run, 0) === "not_found_or_private") return null;
    throw new IngestError("empty_dataset", url, emptyDatasetCause(run));
  }
  const raw = items[0] as Record<string, unknown>;
  if (raw.error !== undefined || raw.errorCode !== undefined) return null;
  return remapInstagramReel(raw);
}
```

Now `src/lib/scraping/apify-provider.ts`:

1. In the `@/lib/schemas/competitor` import (originally `:2-10`), delete the line `  instagramProfileSchema,` (it is only used by `remapInstagramProfile`, which moved).
2. Originally `:49` — before:
```ts
const IG_PROFILE_ACTOR = "apify/instagram-profile-scraper";
const YT_CHANNEL_ACTOR = "streamers/youtube-scraper";
```
after:
```ts
// IG_PROFILE_ACTOR = "apify/instagram-profile-scraper" lives in instagram.ts (imported above).
const YT_CHANNEL_ACTOR = "streamers/youtube-scraper";
```
3. Originally `:52-80` — delete the whole block from `/**\n * SSRF allowlist for resolved mp4 URLs.` through the closing `];` of `PRIVATE_IP_PATTERNS` (the `/^localhost$/i,` entry and `];`), and put in its place:
```ts
// The mp4 SSRF allow-list (SSRF_ALLOWLIST_SUFFIXES, PRIVATE_IP_PATTERNS, isAllowedMp4Host) lives in
// media-hosts.ts since 2026-12-07, shared with the Instagram resolver.
```
4. Originally `:109-130` — delete the whole function `function isAllowedMp4Host(mp4Url: string): boolean { … }` (it now lives in `media-hosts.ts`, identical).
5. Originally `:253-271` — delete `remapInstagramProfile` and its doc comment (it now lives in `instagram.ts`, identical).
6. Directly after the `} from "./apify-errors";` import added in Task 3 (before the `// Moved to apify-errors.ts …` re-export), add:
```ts
import { IG_PROFILE_ACTOR, remapInstagramProfile } from "./instagram";
import { PRIVATE_IP_PATTERNS, isAllowedMp4Host } from "./media-hosts";

// Moved to instagram.ts (2026-12-07); re-exported for multiplatform-remap.test.ts and any other importer.
export { remapInstagramProfile } from "./instagram";
```

`isAllowedPostUrl` keeps using `PRIVATE_IP_PATTERNS` (now imported), `scrapeInstagramProfile` keeps using `IG_PROFILE_ACTOR` and `remapInstagramProfile` (now imported), and `resolveVideoUrl` keeps using `isAllowedMp4Host` (now imported). No behaviour changes for TikTok except that the shared mp4 list also admits the two Instagram CDNs.

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping` — Expected: PASS (incl. `instagram.test.ts` 34 tests, `media-hosts.test.ts` 15, `multiplatform-remap.test.ts` and both `resolve-video*` suites unchanged).
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no output, exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scraping/instagram.ts src/lib/scraping/media-hosts.ts src/lib/scraping/apify-provider.ts src/lib/scraping/types.ts src/lib/scraping/__tests__/instagram.test.ts src/lib/scraping/__tests__/media-hosts.test.ts
git commit -m "feat(scraping): Instagram bundle, reel resolver and post metrics

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Dispatch — the provider routes Instagram to the Instagram scraper

**Files:**
- Modify: `src/lib/scraping/apify-provider.ts` — imports; `scrapeProfileBundle` signature (originally `:670-675`); `resolveVideoUrl` (originally `:828`); `scrapeSinglePostMetrics` (originally `:913-917`)
- Modify: `src/lib/scraping/types.ts` — `ScrapingProvider.scrapeProfileBundle` (originally `:170-186`), `resolveVideoUrl` and `scrapeSinglePostMetrics` docs (originally `:207-221`)
- Test: `src/lib/scraping/__tests__/platform-dispatch.test.ts`

**Interfaces:**
- Consumes: `parseVideoLink`, `VideoPlatform` (Task 1); `scrapeInstagramBundle`, `resolveInstagramVideo`, `scrapeInstagramPostMetrics`, `IG_PROFILE_ACTOR`, `IG_REEL_ACTOR` (Tasks 6-7); `ScrapePartial` (Task 7).
- Produces (fixed interface): `ScrapingProvider.scrapeProfileBundle(handle, limit?, onPartial?: ScrapePartial, opts?: { downloadVideos?: boolean; platform?: VideoPlatform })` — `platform` defaults to `"tiktok"`; `ApifyScrapingProvider.resolveVideoUrl(url)` and `scrapeSinglePostMetrics(url)` dispatch on `parseVideoLink(url)?.platform === "instagram"`. Callers (`engine/pipeline.ts:506`, `engine/remix/resolve-and-rehost.ts:82`, `audience/calibration.ts:270`) need no change to keep TikTok; Part B passes `{ platform }` to the bundle.

Context: every TikTok path must stay byte-identical: the dispatch only diverts a link `parseVideoLink` reads as Instagram, so any other link (including the existing tests' non-numeric `…/video/vid_001` URLs) reaches the clockworks actor with exactly today's input. The pasted-post SSRF gate `isAllowedPostUrl` / `POST_URL_ALLOWLIST_SUFFIXES` is deliberately NOT widened to `.instagram.com`: an Instagram link is gated by `parseVideoLink` (exact `instagram.com` host or subdomain, a reel/post path and a shortcode) and only the canonical URL we build reaches the actor; widening the TikTok gate would also break the parity table in `src/lib/posted/__tests__/posted.test.ts:66-95`, which holds `isAllowedPostUrl` and `parsePostLink` to the same answers (row `["https://www.instagram.com/reel/madeup/", false]`) until "Posted it?" accepts Instagram (PR4). The mp4 allow-list gained the Instagram CDNs in Task 7. `MP4_HOST_SUFFIXES` in `src/lib/audience/enrich-signature.ts` is Part B's.

- [ ] **Step 1: Write the failing test**

Create `src/lib/scraping/__tests__/platform-dispatch.test.ts`:

```ts
/** @vitest-environment node */

/**
 * ApifyScrapingProvider routes by platform at the boundary: an Instagram reel link or
 * `{ platform: "instagram" }` reaches the Instagram actors; every TikTok call goes where it went
 * before, with the same input. Real provider and real instagram.ts; only the Apify client (the
 * network boundary) is stood in for, answering per actor with the real probe items.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import probe from "./fixtures/instagram-reels.json";

const fake = vi.hoisted(() => ({
  items: {} as Record<string, unknown[]>,
  calls: [] as Array<{ actorId: string; input: Record<string, unknown> }>,
}));

vi.mock("apify-client", () => {
  class ApifyClient {
    actor(actorId: string) {
      return {
        call: async (input: Record<string, unknown>) => {
          fake.calls.push({ actorId, input });
          return { defaultDatasetId: `ds:${actorId}`, status: "SUCCEEDED" };
        },
      };
    }
    dataset(id: string) {
      return { listItems: async () => ({ items: fake.items[id.replace(/^ds:/, "")] ?? [] }) };
    }
  }
  return { ApifyClient };
});

import { ApifyScrapingProvider } from "../apify-provider";
import { IG_PROFILE_ACTOR, IG_REEL_ACTOR } from "../instagram";

const TIKTOK_ACTOR = "clockworks/tiktok-scraper";
const TIKTOK_PROFILE_ACTOR = "clockworks/tiktok-profile-scraper";
const REEL_LINK = "https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";
const CANONICAL = "https://www.instagram.com/reel/DgkqUK1xkF0/";
const PROFILE = {
  username: "nasa",
  fullName: "NASA",
  biography: "",
  verified: true,
  private: false,
  followersCount: 104_352_987,
  followsCount: 91,
  postsCount: 4200,
  profilePicUrl: "https://scontent.cdninstagram.com/pic.jpg",
};
const TIKTOK_ITEM = {
  id: "7386776370245815560",
  webVideoUrl: "https://www.tiktok.com/@zachking/video/7386776370245815560",
  text: "caption",
  createTime: 1_717_000_000,
  playCount: 50_000,
  diggCount: 1_000,
  shareCount: 100,
  commentCount: 200,
  collectCount: 300,
  hashtags: [],
  videoMeta: { duration: 20 },
  mediaUrls: ["https://api.apify.com/v2/key-value-stores/kv1/records/video-1.mp4"],
  authorMeta: { name: "zachking", nickName: "Zach King", signature: "", verified: true, fans: 1, following: 1, heart: 1, video: 1 },
};

const provider = () => new ApifyScrapingProvider("apify_api_test_token");

beforeEach(() => {
  fake.calls.length = 0;
  fake.items = {
    [IG_REEL_ACTOR]: probe.run2_single_reel.items,
    [IG_PROFILE_ACTOR]: [PROFILE],
    [TIKTOK_ACTOR]: [TIKTOK_ITEM],
    [TIKTOK_PROFILE_ACTOR]: [TIKTOK_ITEM],
  };
});

describe("resolveVideoUrl", () => {
  it("an Instagram reel link goes to the reel actor, with the canonical link", async () => {
    const resolved = await provider().resolveVideoUrl(REEL_LINK);
    expect(fake.calls).toEqual([{ actorId: IG_REEL_ACTOR, input: { username: [CANONICAL], resultsLimit: 1 } }]);
    expect(resolved).toMatchObject({ platform: "instagram", videoUrl: CANONICAL, handle: "zachking" });
    expect(resolved.mp4Url).toMatch(/^https:\/\/scontent-fra3-1\.cdninstagram\.com\//);
  });

  it.each([
    "https://www.tiktok.com/@zachking/video/7386776370245815560",
    "https://vt.tiktok.com/ZSmadeup2/",
    "https://m.tiktok.com/v/7301444403323456789.html",
  ])("a TikTok link (%s) goes where it always went, with the same input", async (url) => {
    const resolved = await provider().resolveVideoUrl(url);
    expect(fake.calls).toEqual([
      { actorId: TIKTOK_ACTOR, input: { postURLs: [url], resultsPerPage: 1, shouldDownloadVideos: true } },
    ]);
    expect(resolved.platform).toBeUndefined();
  });
});

describe("scrapeProfileBundle", () => {
  it("platform instagram runs the Instagram profile and reel actors", async () => {
    fake.items[IG_REEL_ACTOR] = probe.run1_profile.items;
    const bundle = await provider().scrapeProfileBundle("nasa", 12, undefined, { platform: "instagram" });
    expect(fake.calls.map((c) => c.actorId)).toEqual([IG_PROFILE_ACTOR, IG_REEL_ACTOR]);
    expect(bundle.videos).toHaveLength(9);
    expect(bundle.subCoverage).toBe("none");
  });

  it("no platform is TikTok, exactly as before", async () => {
    await provider().scrapeProfileBundle("zachking");
    expect(fake.calls).toEqual([
      {
        actorId: TIKTOK_PROFILE_ACTOR,
        input: {
          profiles: ["zachking"],
          resultsPerPage: 12,
          profileSorting: "latest",
          excludePinnedPosts: true,
          shouldDownloadVideos: true,
          shouldDownloadCovers: false,
          downloadSubtitlesOptions: "DOWNLOAD_SUBTITLES",
        },
      },
    ]);
  });
});

describe("scrapeSinglePostMetrics", () => {
  it("an Instagram reel reads the reel actor: real numbers, shares and saves null", async () => {
    const video = await provider().scrapeSinglePostMetrics(REEL_LINK);
    expect(fake.calls.map((c) => c.actorId)).toEqual([IG_REEL_ACTOR]);
    expect(video).toMatchObject({ views: 10628594, likes: 57238, comments: 64, shares: null, saves: null });
  });

  it("a TikTok post still reads clockworks, numbers intact", async () => {
    const video = await provider().scrapeSinglePostMetrics("https://www.tiktok.com/@zachking/video/7386776370245815560");
    expect(fake.calls.map((c) => c.actorId)).toEqual([TIKTOK_ACTOR]);
    expect(video).toMatchObject({ views: 50_000, shares: 100, saves: 300 });
  });

  it("a look-alike host reaches no actor", async () => {
    await expect(provider().scrapeSinglePostMetrics("https://evil-instagram.com/reel/DgkqUK1xkF0/")).rejects.toMatchObject({
      kind: "ssrf_rejected",
    });
    expect(fake.calls).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping/__tests__/platform-dispatch.test.ts`
Expected: FAIL — the three Instagram cases: `expected [ { actorId: 'clockworks/tiktok-scraper', … } ] to deeply equal [ { actorId: 'apify/instagram-reel-scraper', … } ]` and `expected [ 'clockworks/tiktok-profile-scraper' ] to deeply equal [ 'apify/instagram-profile-scraper', 'apify/instagram-reel-scraper' ]`; the TikTok and look-alike cases already pass.

- [ ] **Step 3: Write minimal implementation**

`src/lib/scraping/apify-provider.ts`, the type import (originally `:11-17`) — before:
```ts
import type {
  ProfileData,
  VideoData,
  ScrapingProvider,
  ResolvedVideo,
  ProfileBundle,
} from "./types";
```
after:
```ts
import type {
  ProfileData,
  VideoData,
  ScrapingProvider,
  ResolvedVideo,
  ProfileBundle,
  ScrapePartial,
} from "./types";
import { parseVideoLink, type VideoPlatform } from "@/lib/platform/video-link";
```

The `./instagram` import added in Task 7 — before:
```ts
import { IG_PROFILE_ACTOR, remapInstagramProfile } from "./instagram";
```
after:
```ts
import {
  IG_PROFILE_ACTOR,
  remapInstagramProfile,
  resolveInstagramVideo,
  scrapeInstagramBundle,
  scrapeInstagramPostMetrics,
} from "./instagram";
```

`scrapeProfileBundle` (originally `:670-676`) — before:
```ts
  async scrapeProfileBundle(
    handle: string,
    limit = 12,
    onPartial?: (partial: { profile: ProfileData | null; videos: VideoData[] }) => void,
    opts: { downloadVideos?: boolean } = {},
  ): Promise<ProfileBundle> {
    const capped = Math.min(Math.max(limit, 10), 20); // §P.10b 10-20 cap
```
after:
```ts
  async scrapeProfileBundle(
    handle: string,
    limit = 12,
    onPartial?: ScrapePartial,
    opts: { downloadVideos?: boolean; platform?: VideoPlatform } = {},
  ): Promise<ProfileBundle> {
    // Instagram runs its own two actors (instagram.ts). `downloadVideos` does not apply there: a
    // reel's file is its own CDN link, on every item, at no extra cost.
    if (opts.platform === "instagram") {
      return scrapeInstagramBundle(handle, limit, onPartial, { client: this.client });
    }
    const capped = Math.min(Math.max(limit, 10), 20); // §P.10b 10-20 cap
```

`resolveVideoUrl` (originally `:828-829`) — before:
```ts
  async resolveVideoUrl(url: string): Promise<ResolvedVideo> {
    let run: { defaultDatasetId: string; status?: string };
```
after:
```ts
  async resolveVideoUrl(url: string): Promise<ResolvedVideo> {
    // An Instagram reel goes to the reel actor. Every other link keeps today's TikTok path exactly
    // (callers gate the platform before this; the clockworks actor judges what it is handed).
    if (parseVideoLink(url)?.platform === "instagram") {
      return resolveInstagramVideo(url, { client: this.client });
    }

    let run: { defaultDatasetId: string; status?: string };
```

`scrapeSinglePostMetrics` (originally `:913-914`) — before:
```ts
  async scrapeSinglePostMetrics(url: string): Promise<VideoData | null> {
    // SSRF guard on the untrusted paste-URL input (T-10-05) BEFORE the actor call.
```
after:
```ts
  async scrapeSinglePostMetrics(url: string): Promise<VideoData | null> {
    // An Instagram reel goes to the reel actor. parseVideoLink is its SSRF gate: an exact
    // instagram.com host and a reel path, and only the canonical link we build reaches the actor.
    if (parseVideoLink(url)?.platform === "instagram") {
      return scrapeInstagramPostMetrics(url, { client: this.client });
    }

    // SSRF guard on the untrusted paste-URL input (T-10-05) BEFORE the actor call.
```

`src/lib/scraping/types.ts`, inside `interface ScrapingProvider` (originally `:179-186`) — before:
```ts
   * Default true.
   */
  scrapeProfileBundle?(
    handle: string,
    limit?: number,
    onPartial?: (partial: { profile: ProfileData | null; videos: VideoData[] }) => void,
    opts?: { downloadVideos?: boolean },
  ): Promise<ProfileBundle>;
```
after:
```ts
   * Default true. `opts.platform` (default "tiktok"): "instagram" runs the Instagram profile + reel
   * actors instead (instagram.ts `scrapeInstagramBundle`); `downloadVideos` does not apply there.
   */
  scrapeProfileBundle?(
    handle: string,
    limit?: number,
    onPartial?: ScrapePartial,
    opts?: { downloadVideos?: boolean; platform?: VideoPlatform },
  ): Promise<ProfileBundle>;
```

`src/lib/scraping/types.ts` (originally `:207-210`) — before:
```ts
  /**
   * Resolve ONE non-owned TikTok URL to a fetchable mp4 URL.
   * Throws IngestError on any failure class.
   */
```
after:
```ts
  /**
   * Resolve ONE non-owned TikTok or Instagram video URL to a fetchable mp4 URL. Dispatches on
   * `parseVideoLink(url).platform`: Instagram → the reel actor (`platform: "instagram"` on the
   * result); anything else → the TikTok path, unchanged. Throws IngestError on any failure class.
   */
```

`src/lib/scraping/types.ts` (originally `:213-214`) — before:
```ts
  /**
   * Scrape PUBLIC METRICS for ONE posted TikTok URL (outcome capture, FLYWHEEL-01).
```
after:
```ts
  /**
   * Scrape PUBLIC METRICS for ONE posted TikTok or Instagram URL (outcome capture, FLYWHEEL-01).
   * Instagram (by `parseVideoLink`) reads the reel actor: `shares`/`saves` come back null.
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/scraping src/lib/posted src/lib/channels src/lib/audience src/lib/engine/__tests__/tiktok-url-branch.test.ts src/app/api/audiences src/app/api/account-read src/app/api/outcomes src/app/api/connected-accounts src/app/api/analyze` — Expected: PASS.
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no output, exit 0.
Then the full suite once: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run` — Expected: PASS apart from the known pre-existing flakes (memory `suite-flakes-scraping-omni`: 0-7 tests in two families + three `composer-*.tsx` under full-suite load); re-run any red file alone and confirm it is green before calling it a flake.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scraping/apify-provider.ts src/lib/scraping/types.ts src/lib/scraping/__tests__/platform-dispatch.test.ts
git commit -m "feat(scraping): route Instagram links and bundles to the Instagram scraper

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 20: Calibration reads an Instagram handle on Instagram

Spec §2-A. Today `calibrateFromScrape` refuses every platform but TikTok and `custom` (`calibration.ts:302-307`), and the
bundle scrape takes no platform, so `platform: "instagram"` would read a TikTok account of the same name. After this task
YouTube alone is refused, the bundle is asked for the input's platform, and a thin Instagram account falls back to General
without the niche search (that search is TikTok's discover actor: it would build an "Instagram" audience from strangers'
TikToks).

Spec §2-A (settled 2026-12-07): a thin TikTok account WITH a handle keeps falling back to a TikTok niche search
(`calibration.ts:349-360`); a thin Instagram account returns `{ fallback: "general", reason: "thin" }` directly. YouTube's
refusal takes the spec's corrected words, "YouTube can't be read into an audience yet."

**Files:**
- Modify: `src/lib/audience/calibration.ts:29` (imports), `:118-125` (`CalibrationDeps.scrapeBundle`), `:148-156` (the local `ScrapePartial`, now imported), `:267-270` (default `scrapeBundle`), `:278-307` (platform guard), `:347` (bundle call), `:349-351` (thin branch) — line numbers on `main`; Part A's Task 5 changed only lines inside the reveal block, line for line
- Test: `src/lib/audience/__tests__/calibration.test.ts`

**Interfaces:**
- Consumes: `VideoPlatform` from `@/lib/platform/video-link` (Part A, Task 1); `ScrapePartial` from `@/lib/scraping/types` (Part A, Task 7 — the same shape as calibration.ts's own `ScrapePartial`, which this task deletes so the type has one definition); `ApifyScrapingProvider.scrapeProfileBundle(handle, limit?, onPartial?: ScrapePartial, opts?: { downloadVideos?: boolean; platform?: VideoPlatform })` (Part A, Task 8: Instagram routes to `scrapeInstagramBundle`); `VideoData.shares/saves: number | null` (Part A, Task 5).
- Produces: `ScrapePartial` re-exported from `calibration.ts` (no local definition left); `CalibrationDeps.scrapeBundle?: (handle: string, limit?: number, onPartial?: ScrapePartial, opts?: { platform: VideoPlatform }) => Promise<ProfileBundle>`; inside `calibrateFromScrape` a local `const scrapePlatform: VideoPlatform` (Task 21 passes it to enrichment). Test fixtures `makeIgVideos(count)`, `makeIgBundle(followerCount, videoCount)`, `IG_INPUT` in `calibration.test.ts` (Task 22 reuses them).

- [ ] **Step 1: Write the failing test**

In `src/lib/audience/__tests__/calibration.test.ts`:

(a) After `makeBundle` (lines 57-60) add:

```ts
/** Reels as the Instagram remap writes them: no shares or saves (null, never 0), the real post time. */
function makeIgVideos(count: number): VideoData[] {
  return Array.from({ length: count }, (_, i) => ({
    platformVideoId: `DgIg${String(i).padStart(3, "0")}`,
    videoUrl: `https://www.instagram.com/reel/DgIg${String(i).padStart(3, "0")}/`,
    caption: `Reel ${i}`,
    views: 10_000,
    likes: 100 * (count - i), // Reel 0 is the most liked
    comments: 10,
    shares: null,
    saves: null,
    hashtags: [],
    durationSeconds: 20,
    postedAt: new Date(Date.UTC(2026, 10, 1 + i)),
    isPinned: false,
    coverUrl: `https://scontent-fco2-1.cdninstagram.com/v/t51/DgIg${i}.jpg`,
    mediaUrl: `https://scontent-fco2-1.cdninstagram.com/v/t16/DgIg${i}.mp4?oe=6B18B1F4`,
  }));
}

function makeIgBundle(followerCount: number, videoCount: number): ProfileBundle {
  return {
    profile: { ...makeProfile(followerCount), heartCount: 0 }, // Instagram publishes no account-level likes
    videos: makeIgVideos(videoCount),
    subCoverage: "none",
  };
}
```

(b) After `BASE_INPUT` (starts line 101) add:

```ts
const IG_INPUT = { ...BASE_INPUT, platform: "instagram" as const };
```

(c) The bundle call now carries the platform. Change these two existing assertions (the third, line 303, sits in the guard block that (d) replaces):

- line 156 `expect(deps.scrapeBundle).toHaveBeenCalledWith("testcreator", undefined, undefined);` →
  `expect(deps.scrapeBundle).toHaveBeenCalledWith("testcreator", undefined, undefined, { platform: "tiktok" });`
- line 211 `expect(deps.scrapeBundle).toHaveBeenCalledWith("refcreator", undefined, undefined);` →
  `expect(deps.scrapeBundle).toHaveBeenCalledWith("refcreator", undefined, undefined, { platform: "tiktok" });`

(d) Replace the whole `describe("calibrateFromScrape — platform guard", …)` block (lines 277-311, the one with
`for (const platform of ["instagram", "youtube"] as const)`) with:

```ts
describe("calibrateFromScrape — platform guard", () => {
  it("refuses youtube WITHOUT scraping — no Apify spend, no TikTok data", async () => {
    const deps = makeDeps();

    const result = await calibrateFromScrape({ ...BASE_INPUT, platform: "youtube" }, deps);

    expect(result).toMatchObject({ error: "platform_unsupported" });
    // THE assertion: nothing was scraped.
    expect(deps.scrapeBundle).not.toHaveBeenCalled();
    expect(deps.scrapeNiche).not.toHaveBeenCalled();
    expect(deps.enrich).not.toHaveBeenCalled();
  });

  it("says the spec's YouTube words (§2-A) — never \"check the handle\", never \"only TikTok\"", async () => {
    const result = await calibrateFromScrape({ ...BASE_INPUT, platform: "youtube" }, makeDeps());
    expect(result).toEqual({
      error: "platform_unsupported",
      message: "YouTube can't be read into an audience yet.",
    });
  });

  it("still calibrates TikTok — the guard does not break the path that works", async () => {
    const deps = makeDeps();
    const result = await calibrateFromScrape({ ...BASE_INPUT, platform: "tiktok" }, deps);
    expect("audience" in result).toBe(true);
    expect(deps.scrapeBundle).toHaveBeenCalledWith("testcreator", undefined, undefined, { platform: "tiktok" });
  });

  it("still allows `custom` — the DESCRIBED path claims no platform provenance", async () => {
    const deps = makeDeps();
    const result = await calibrateFromScrape({ ...BASE_INPUT, platform: "custom" }, deps);
    expect("error" in result).toBe(false);
  });
});

describe("calibrateFromScrape — Instagram (spec 2026-12-07 §2-A)", () => {
  it("reads the handle ON INSTAGRAM and labels the audience instagram", async () => {
    const deps = makeDeps({ scrapeBundle: vi.fn(async () => makeIgBundle(50_000, 11)) });

    const result = await calibrateFromScrape(IG_INPUT, deps);

    expect(deps.scrapeBundle).toHaveBeenCalledWith("testcreator", undefined, undefined, { platform: "instagram" });
    expect(deps.scrapeNiche).not.toHaveBeenCalled();
    expect(deps.enrich).toHaveBeenCalledTimes(1);
    const { audience } = result as {
      audience: { platform: string; type: string; calibration: { source: string; handle: string } };
    };
    expect(audience.platform).toBe("instagram");
    expect(audience.type).toBe("personal");
    expect(audience.calibration).toMatchObject({ source: "scrape", handle: "testcreator" });
  });

  it("hands the raw Instagram bundle to persistence (onBundle), as TikTok's is", async () => {
    const onBundle = vi.fn();
    const bundle = makeIgBundle(50_000, 11);
    await calibrateFromScrape(IG_INPUT, makeDeps({ scrapeBundle: vi.fn(async () => bundle), onBundle }));
    expect(onBundle).toHaveBeenCalledWith(bundle);
  });

  it("a THIN Instagram account falls back to General and NEVER runs the TikTok niche search", async () => {
    const onBundle = vi.fn();
    const deps = makeDeps({
      scrapeBundle: vi.fn(async () => makeIgBundle(0, THIN_MIN_VIDEOS - 1)),
      scrapeNiche: vi.fn(async () => makeVideos(20)), // rich: a TikTok account would build from these
      onBundle,
    });

    const result = await calibrateFromScrape(IG_INPUT, deps);

    expect(result).toEqual({ fallback: "general", reason: "thin" });
    expect(deps.scrapeNiche).not.toHaveBeenCalled();
    expect(deps.enrich).not.toHaveBeenCalled();
    expect(onBundle).not.toHaveBeenCalled();
  });

  it("an Instagram scrape that throws is scrape_failed, carrying the error's own text", async () => {
    const deps = makeDeps({
      scrapeBundle: vi.fn(async () => {
        throw new Error("[apify:not_found_or_private] no reels for testcreator");
      }),
    });
    expect(await calibrateFromScrape(IG_INPUT, deps)).toEqual({
      error: "scrape_failed",
      message: "[apify:not_found_or_private] no reels for testcreator",
    });
  });

  it("`custom` with a handle is still read on TikTok", async () => {
    const deps = makeDeps();
    await calibrateFromScrape({ ...BASE_INPUT, platform: "custom" }, deps);
    expect(deps.scrapeBundle).toHaveBeenCalledWith("testcreator", undefined, undefined, { platform: "tiktok" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience/__tests__/calibration.test.ts`
Expected: FAIL — `expected "spy" to be called with arguments: [ 'testcreator', undefined, undefined, { platform: 'tiktok' } ]` (the call has 3 arguments), and in the Instagram block `expected { error: 'platform_unsupported', … } to deeply equal { fallback: 'general', reason: 'thin' }`.

- [ ] **Step 3: Write minimal implementation**

In `src/lib/audience/calibration.ts`:

(a) Imports — line 29, before:

```ts
import type { ProfileData, VideoData, ProfileBundle } from "@/lib/scraping/types";
```

after:

```ts
import type { ProfileData, VideoData, ProfileBundle, ScrapePartial } from "@/lib/scraping/types";
import type { VideoPlatform } from "@/lib/platform/video-link";
```

(a2) Lines 148-156: the local `ScrapePartial` goes; Part A's Task 7 exports the identical type from `@/lib/scraping/types`
(imported above), and it is re-exported so `@/lib/audience/calibration` still offers the name. Before:

```ts
/** What the scrape actually pulled — shown during the wait, not just used and hidden. */
/**
 * Called with the account and posts as the scraper WRITES them, before the run finishes — the
 * hook that lets the ~2 minute wait show real material instead of an empty card.
 */
export type ScrapePartial = (partial: {
  profile: ProfileData | null;
  videos: VideoData[];
}) => void;
```

after:

```ts
/** What the scrape actually pulled — shown during the wait, not just used and hidden. */
// `ScrapePartial` (the bundle's onPartial) has one definition since 2026-12-07: @/lib/scraping/types.
export type { ScrapePartial } from "@/lib/scraping/types";
```

(b) Lines 118-125, before:

```ts
/** Injection points for tests — defaults wire to the real Apify + enrichment stack. */
export interface CalibrationDeps {
  scrapeBundle?: (
    handle: string,
    limit?: number,
    onPartial?: ScrapePartial,
  ) => Promise<ProfileBundle>;
```

after:

```ts
/** Injection points for tests — defaults wire to the real Apify + enrichment stack. */
export interface CalibrationDeps {
  /** One profile bundle, read on `opts.platform` (TikTok's profile scraper, or Instagram's profile + reel actors). */
  scrapeBundle?: (
    handle: string,
    limit?: number,
    onPartial?: ScrapePartial,
    opts?: { platform: VideoPlatform },
  ) => Promise<ProfileBundle>;
```

(c) Lines 267-270, before:

```ts
  const scrapeBundle =
    deps.scrapeBundle ??
    ((h: string, limit?: number, onPartial?: ScrapePartial) =>
      new ApifyScrapingProvider().scrapeProfileBundle(h, limit, onPartial));
```

after:

```ts
  const scrapeBundle =
    deps.scrapeBundle ??
    ((h: string, limit?: number, onPartial?: ScrapePartial, opts?: { platform: VideoPlatform }) =>
      new ApifyScrapingProvider().scrapeProfileBundle(h, limit, onPartial, opts));
```

(d) Replace lines 278-307 (from `// ── PLATFORM guard — the whole scrape stack below is TikTok-ONLY ──` through the closing `}` of the
`if (platform !== "tiktok" && platform !== "custom")` block) with:

```ts
  // ── PLATFORM guard — YouTube has no post scraper ───────────────────────────────────────
  //
  // Live, before the first guard (2026-07-14): calibrating @zachking with platform:"instagram" ran the
  // TikTok scraper and returned a full audience labelled Instagram, built from TikTok's numbers. A handle
  // is NOT one identity across platforms (@foo on Instagram and @foo on TikTok are usually different
  // people), so that built a stranger's audience and called it the user's own.
  //
  // Instagram now has its own reel scraper (`scrapeInstagramBundle`, spec 2026-12-07 §1.2) and the
  // platform is passed to the scrape below, so the account read is the account named. YouTube still has
  // a profile actor only (no videos), and enrichment needs videos: refuse it — an honest "not yet" beats
  // a confident fabrication. Its words are the spec's (§2-A): the old "only … from a TikTok account" stops being
  // true. `custom` stays allowed: it is the DESCRIBED path, which claims no platform provenance; a handle given
  // with it is read on TikTok.
  if (platform === "youtube") {
    return {
      error: "platform_unsupported",
      message: "YouTube can't be read into an audience yet.",
    };
  }
  const scrapePlatform: VideoPlatform = platform === "instagram" ? "instagram" : "tiktok";
```

(e) Line 347, before:

```ts
      const bundle = await scrapeBundle(handle, undefined, emitPartial);
```

after:

```ts
      const bundle = await scrapeBundle(handle, undefined, emitPartial, { platform: scrapePlatform });
```

(f) Lines 349-350, before:

```ts
      if (isThin(bundle.profile, bundle.videos)) {
        // Thin account → niche fallback (§P.4 — never dead-end to General yet).
```

after:

```ts
      if (isThin(bundle.profile, bundle.videos)) {
        // The niche search is TikTok's discover actor: for an Instagram account it would build from
        // strangers' TikToks under an Instagram label. A thin Instagram account is told so, as a TikTok
        // account is when its niche is thin too (spec 2026-12-07 §2-A).
        if (scrapePlatform === "instagram") return { fallback: "general", reason: "thin" };
        // Thin account → niche fallback (§P.4 — never dead-end to General yet).
```

(g) Module comment, line 5, before: ` * audience: ONE \`tiktok-profile-scraper\` bundle → omni-flash enrichment → frozen`
after: ` * audience: ONE profile bundle (TikTok's profile scraper, or Instagram's profile + reel actors) → enrichment → frozen`

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience/__tests__/calibration.test.ts src/lib/audience/__tests__/calibration-partials.test.ts`
Expected: PASS (both files; `calibration-partials` still finds `onPartial` at argument index 2).
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/audience/calibration.ts src/lib/audience/__tests__/calibration.test.ts
git commit -m "feat(audience): build an audience from an Instagram handle

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 21: The watch reads Instagram reels, from our own copy, named as Reels

Spec §1.4 and §2-A. Three things change in `enrich-signature.ts`, all on the watch step:

1. Instagram's video CDNs (`*.cdninstagram.com`, `*.fbcdn.net`, labelled subdomain only) join the mp4 allow-list.
2. Their files are downloaded here and re-hosted to the private `videos` bucket like an Apify record (signed links that
   expire in ~1.5 days, from a CDN the model provider may not reach), and the download goes through Part A's
   `fetchVideoMedia`, which sends the Apify token to Apify hosts only. Today `downloadBundleMp4` attaches the token to
   whatever it fetches; it was safe only because it only fetched Apify.
3. The watcher's system prompt names the platform. TikTok's text stays byte for byte (a test pins it); Instagram's says
   "ONE Instagram Reel". The account's likes total goes to the synthesis as `null` for Instagram (its profile remap writes
   0, which the model would read as "nobody liked anything").

Not changed: the watch model is deaf (`QWEN_WATCH_MODEL` = qwen3.7-flash, `engine/qwen/client.ts:153`) and Instagram has no
subtitles, so an Instagram watch note's `audio` reads "unknown" (spec §2-A says so; whether to route Instagram watches to
the hearing omni model is an owner decision, see Open questions).

**Files:**
- Modify: `src/lib/audience/enrich-signature.ts:50` (imports), `:115` (after `WATCH_SYSTEM`), `:303` (`EnrichDeps.watchVideo`), `:312-318` (`EnrichInput`), `:324` (`SynthPayload.accountStats.heart`), `:348-352` (host lists), `:372` (allow check), `:377-399` (`downloadBundleMp4`), `:401-418` (`withWatchableUrl`), `:446-479` (`defaultWatchVideo`, `watchHostedVideo`), `:636`, `:679`, `:693` (`enrichSignature`)
- Modify: `src/lib/audience/calibration.ts:406-413` (enrich call; 415-422 on main, moved by Task 20)
- Test: `src/lib/audience/__tests__/enrich-signature.watch-media.test.ts`, `src/lib/audience/__tests__/enrich-signature.test.ts`, `src/lib/audience/__tests__/calibration.test.ts`

**Interfaces:**
- Consumes: `fetchVideoMedia(url: string, init?: RequestInit): Promise<Response>` from `@/lib/scraping/fetch-video-media` (Part A, Task 2: `init.signal` passes through to `fetch`; the headers reach `fetch` as a plain object, with `Authorization: Bearer $APIFY_TOKEN` only for an https `*.apify.com` URL, so the test's `fetch` stub reads them with `new Headers(init.headers)`); `VideoPlatform`; `scrapePlatform` local in `calibrateFromScrape` (Task 20); `IG_INPUT`, `makeIgBundle` fixtures (Task 20).
- Produces: `export function watchSystemFor(platform: VideoPlatform): string`; `EnrichInput.platform?: VideoPlatform`; `EnrichDeps.watchVideo?: (mp4Url, ctx, transcript?, platform?: VideoPlatform) => Promise<WatchNote | null>`; `SynthPayload.accountStats.heart: number | null`.

- [ ] **Step 1: Write the failing test**

(a) `src/lib/audience/__tests__/enrich-signature.watch-media.test.ts`:

Change the import line 61 to:

```ts
import { enrichSignature, watchSystemFor, type EnrichInput } from "../enrich-signature";
import type { VideoPlatform } from "@/lib/platform/video-link";
```

Change `makeInput` (lines 101-118) so a platform can be given:

```ts
function makeInput(videos: VideoData[], platform?: VideoPlatform): EnrichInput {
  return {
    handle: "testcreator",
    profile: {
      handle: "testcreator",
      displayName: "Test Creator",
      bio: "bio",
      avatarUrl: "https://example.com/a.jpg",
      verified: false,
      followerCount: 142_000,
      followingCount: 300,
      heartCount: 3_200_000,
      videoCount: 87,
    },
    videos,
    subCoverage: "0/0",
    goalIntent: "grow",
    ...(platform ? { platform } : {}),
  };
}
```

Append at the end of the file:

```ts
describe("an Instagram reel is watched from our own signed copy (spec 2026-12-07 §1.4)", () => {
  const IG_A = "https://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4?oe=6B18B1F4";
  const IG_B = "https://instagram.fflr2-1.fna.fbcdn.net/o1/v/t16/f2/m86/Dgcxpt0BzzT.mp4?oe=6B18B1F4";

  it("downloads it server-side with NO token, re-hosts it, hands the model the signed copy, deletes the copy", async () => {
    const sig = await enrichSignature(makeInput([makeVideo(0, IG_A), makeVideo(1, IG_B)], "instagram"), otherStages);

    expect(downloads.map((d) => d.url).sort()).toEqual([IG_A, IG_B].sort());
    expect(downloads.every((d) => d.authorization === null)).toBe(true); // the Apify token never reaches Meta
    expect(storage.uploads).toHaveLength(2);
    expect(storage.uploads.every((u) => u.bucket === "videos" && u.path.startsWith("calibrate-temp/"))).toBe(true);
    for (const url of watchedUrls()) {
      expect(url).toMatch(/^https:\/\/project\.supabase\.co\/storage\/v1\/object\/sign\/videos\/calibrate-temp\//);
    }
    expect([...storage.removed].sort()).toEqual(storage.uploads.map((u) => u.path).sort());
    expect(JSON.stringify(model.create.mock.calls)).not.toContain(TOKEN);
    expect(sig.provenance.videos_watched).toBe(2);
  });

  it("a CDN refusal watches nothing and stores nothing", async () => {
    downloadResponse = () => new Response("", { status: 403 });
    const sig = await enrichSignature(makeInput([makeVideo(0, IG_A)], "instagram"), otherStages);

    expect(storage.uploads).toHaveLength(0);
    expect(model.create).not.toHaveBeenCalled();
    expect(sig.provenance.videos_watched).toBe(0);
  });

  it("names the platform to the watcher: an Instagram Reel; TikTok's prompt untouched", async () => {
    await enrichSignature(makeInput([makeVideo(0, IG_A)], "instagram"), otherStages);
    await enrichSignature(makeInput([makeVideo(1)]), otherStages);

    const systems = model.create.mock.calls.map(
      (call) => (call[0] as { messages: Array<{ content: unknown }> }).messages[0]!.content,
    );
    expect(systems).toEqual([watchSystemFor("instagram"), watchSystemFor("tiktok")]);
  });
});

describe("Instagram's CDN is on the list as a labelled subdomain only", () => {
  it("the bare domain, look-alikes and plain http are never fetched or watched", async () => {
    await enrichSignature(
      makeInput(
        [
          makeVideo(0, "https://cdninstagram.com/v.mp4"),
          makeVideo(1, "https://fbcdn.net/v.mp4"),
          makeVideo(2, "https://evilcdninstagram.com/v.mp4"),
          makeVideo(3, "https://scontent.cdninstagram.com.evil.io/v.mp4"),
          makeVideo(4, "http://scontent-fco2-1.cdninstagram.com/v.mp4"),
        ],
        "instagram",
      ),
      otherStages,
    );
    expect(downloads).toHaveLength(0);
    expect(model.create).not.toHaveBeenCalled();
  });
});
```

(b) `src/lib/audience/__tests__/enrich-signature.test.ts`: add `watchSystemFor` to the import from `"../enrich-signature"`, then
append:

```ts
describe("watchSystemFor — the watcher's system prompt names the platform", () => {
  it("TikTok's is byte for byte the prompt it was (cache prefix, D-17)", () => {
    expect(watchSystemFor("tiktok")).toBe(`You analyze ONE TikTok to model the CREATOR's style and WHY their audience rewards it.
WATCH the visuals. You CANNOT hear this video — any speech is supplied to you as a transcript.
Return ONLY JSON, concrete, no preamble:
{"content","format","visual_style","audio","hook_type","why_it_works","creator_voice_1liner"}
("audio" = how they speak, judged ONLY from the supplied transcript: "no speech" if the video
carries none, "unknown" if no transcript was supplied. NEVER guess music, sound effects or tone
of voice from the picture.)`);
  });

  it("Instagram's names a Reel and differs in that phrase only", () => {
    const instagram = watchSystemFor("instagram");
    expect(instagram).toBe(watchSystemFor("tiktok").replace("ONE TikTok", "ONE Instagram Reel"));
    expect(instagram).toContain("You analyze ONE Instagram Reel to model");
    expect(instagram).not.toContain("TikTok");
  });
});

describe("enrichSignature — what the synthesis is told about the account", () => {
  it("Instagram's likes total is null (Instagram publishes none); TikTok's is its number", async () => {
    const synth = vi.fn(async (_p: SynthPayload) => makeSynth());
    const deps: EnrichDeps = { watchVideo: vi.fn(async () => WATCH_NOTE), fetchSubtitle: vi.fn(async () => null), synthesize: synth };

    await enrichSignature(
      { ...makeInput([makeVideo(0, 10_000, 400, 100)]), profile: { ...makeProfile(), heartCount: 0 }, platform: "instagram" },
      deps,
    );
    await enrichSignature(makeInput([makeVideo(0, 10_000, 400, 100)]), deps);

    expect(synth.mock.calls[0]![0].accountStats.heart).toBeNull();
    expect(synth.mock.calls[1]![0].accountStats.heart).toBe(3_200_000);
  });

  it("hands the platform to each watch", async () => {
    const watch = vi.fn(async () => WATCH_NOTE);
    const deps: EnrichDeps = { watchVideo: watch, fetchSubtitle: vi.fn(async () => null), synthesize: vi.fn(async () => makeSynth()) };

    await enrichSignature({ ...makeInput([makeVideo(0, 10_000, 400, 100)]), platform: "instagram" }, deps);
    await enrichSignature(makeInput([makeVideo(0, 10_000, 400, 100)]), deps);

    expect((watch.mock.calls[0] as unknown as unknown[])[3]).toBe("instagram");
    expect((watch.mock.calls[1] as unknown as unknown[])[3]).toBe("tiktok");
  });
});
```

(c) `src/lib/audience/__tests__/calibration.test.ts`: append inside `describe("calibrateFromScrape — Instagram (spec 2026-12-07 §2-A)", …)` (added in Task 20):

```ts
  it("tells enrichment the platform it read (Instagram's watch names a Reel)", async () => {
    const ig = makeDeps({ scrapeBundle: vi.fn(async () => makeIgBundle(50_000, 11)) });
    await calibrateFromScrape(IG_INPUT, ig);
    expect(ig.enrich).toHaveBeenCalledWith(expect.objectContaining({ platform: "instagram" }), expect.anything());

    const tiktok = makeDeps();
    await calibrateFromScrape(BASE_INPUT, tiktok);
    expect(tiktok.enrich).toHaveBeenCalledWith(expect.objectContaining({ platform: "tiktok" }), expect.anything());
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience/__tests__/enrich-signature.watch-media.test.ts src/lib/audience/__tests__/enrich-signature.test.ts src/lib/audience/__tests__/calibration.test.ts`
Expected: FAIL — `SyntaxError: The requested module '../enrich-signature' does not provide an export named 'watchSystemFor'` (both enrich files); once that exists, the Instagram watch test fails with `expected [] to deeply equal [ 'https://instagram.fflr2-1…', 'https://scontent-fco2-1…' ]` (the CDN hosts are not on the list), and the calibration test with `expected "spy" to be called with arguments: [ ObjectContaining { platform: 'instagram' }, Anything ]`.

- [ ] **Step 3: Write minimal implementation**

In `src/lib/audience/enrich-signature.ts`:

(a) After line 50 `import type { ProfileData, VideoData } from "@/lib/scraping/types";` add:

```ts
import type { VideoPlatform } from "@/lib/platform/video-link";
import { fetchVideoMedia } from "@/lib/scraping/fetch-video-media";
```

(b) After the `WATCH_SYSTEM` constant (ends line 115) add:

```ts
/**
 * Call A's system prompt for the platform the posts came from. TikTok's is WATCH_SYSTEM byte for byte (the
 * cache prefix, D-17; a test pins it); Instagram's names a Reel and changes nothing else (spec 2026-12-07 §2-A).
 */
export function watchSystemFor(platform: VideoPlatform): string {
  return platform === "instagram" ? WATCH_SYSTEM.replace("ONE TikTok", "ONE Instagram Reel") : WATCH_SYSTEM;
}
```

(c) Line 303, before:

```ts
  watchVideo?: (mp4Url: string, ctx: string, transcript?: string | null) => Promise<WatchNote | null>;
```

after:

```ts
  watchVideo?: (
    mp4Url: string,
    ctx: string,
    transcript?: string | null,
    /** Names the video to the watcher (`watchSystemFor`). Absent: TikTok. */
    platform?: VideoPlatform,
  ) => Promise<WatchNote | null>;
```

(d) Lines 312-318, before:

```ts
export interface EnrichInput {
  handle: string;
  profile: ProfileData;
  videos: VideoData[];
  subCoverage: string;
  goalIntent: GoalIntent;
}
```

after:

```ts
export interface EnrichInput {
  handle: string;
  profile: ProfileData;
  videos: VideoData[];
  subCoverage: string;
  goalIntent: GoalIntent;
  /** The platform the account was read on: names the video to the watcher, and says which totals exist. Absent: TikTok. */
  platform?: VideoPlatform;
}
```

(e) Line 324, before: `    heart: number;` — after:

```ts
    /** The account's total likes; null on Instagram, which publishes none (its profile remap writes 0). */
    heart: number | null;
```

(f) Lines 348-352, before:

```ts
/** Hosts a scraped mp4 may live on (Apify KV record or TikTok CDN fallback). */
const MP4_HOST_SUFFIXES = [".apify.com", ".apifyusercontent.com", ".tiktokcdn.com", ".tiktokcdn-us.com"];

/** The hosts whose records are PRIVATE: readable only with the Apify token. */
const APIFY_API_HOST = /(^|\.)apify\.com$/;
```

after:

```ts
/** Hosts a scraped mp4 may live on: an Apify KV record, TikTok's CDN, or Instagram's (the reel scraper's `videoUrl`). */
const MP4_HOST_SUFFIXES = [
  ".apify.com",
  ".apifyusercontent.com",
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".cdninstagram.com",
  ".fbcdn.net",
];

/** Instagram's CDNs count only as a labelled subdomain (`scontent-fco2-1.cdninstagram.com`), never the bare domain (spec 2026-12-07 §1.4). */
const LABELLED_ONLY = new Set([".cdninstagram.com", ".fbcdn.net"]);

/**
 * The hosts whose files are downloaded here and handed to the model as a short-lived signed copy of our own:
 * Apify's records (PRIVATE, readable only with the token) and Instagram's CDN (signed links that expire in
 * ~1.5 days, from a CDN the model provider may not be able to reach). Only a request to Apify carries the
 * token (`fetchVideoMedia`).
 */
const REHOSTED_HOST = /(^|\.)apify\.com$|\.cdninstagram\.com$|\.fbcdn\.net$/;
```

(g) Line 372, before:

```ts
  const allowed = MP4_HOST_SUFFIXES.some((s) => host === s.slice(1) || host.endsWith(s));
```

after:

```ts
  const allowed = MP4_HOST_SUFFIXES.some((s) => host.endsWith(s) || (host === s.slice(1) && !LABELLED_ONLY.has(s)));
```

(h) Replace `downloadBundleMp4` (lines 377-399, from `/** Download one private bundle mp4 SERVER-SIDE.` to its closing `}`) with:

```ts
/**
 * Download one bundle mp4 SERVER-SIDE through `fetchVideoMedia`, which puts the Apify token on a request to Apify
 * only, so an Instagram CDN file is fetched with no credential at all (spec 2026-12-07 §1.4). The 30s ceiling
 * aborts the request itself (`signal`, passed through by `fetchVideoMedia`).
 */
async function downloadBundleMp4(mediaUrl: string): Promise<ArrayBuffer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WATCH_MEDIA_FETCH_TIMEOUT_MS);
  try {
    const res = await fetchVideoMedia(mediaUrl, { signal: controller.signal });
    if (!res.ok) throw new Error(`mp4 download failed: HTTP ${res.status}`);
    if (Number(res.headers.get("content-length") ?? "0") > WATCH_MEDIA_MAX_BYTES) {
      throw new Error("mp4 download refused: over the size cap");
    }
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > WATCH_MEDIA_MAX_BYTES) {
      throw new Error("mp4 download refused: empty or over the size cap");
    }
    return bytes;
  } finally {
    clearTimeout(timer);
  }
}
```

(i) `withWatchableUrl` docblock lines 404-412, replace the paragraph starting `* A private Apify record is downloaded here with the token` and the one starting `* Anything else on the allow-list` with:

```ts
 * A private Apify record, or an Instagram CDN file, is downloaded here (`downloadBundleMp4`: the token goes
 * to Apify only), re-hosted to the private `videos` bucket at a temp path, and handed over as a short-lived
 * signed URL — the arrangement engine/pipeline.ts and engine/remix/resolve-and-rehost.ts already run, for the
 * reason the pipeline states: the token on the URL "leaks a full-access Apify token to DashScope".
 * Derive-and-drop: the temp copy is removed in `finally`, whether the upload, the signing or the watch failed.
 *
 * A TikTok CDN file carries no credential and passes straight through.
```

and line 418, before:

```ts
  if (!APIFY_API_HOST.test(new URL(safeUrl).hostname)) return watch(safeUrl);
```

after:

```ts
  if (!REHOSTED_HOST.test(new URL(safeUrl).hostname)) return watch(safeUrl);
```

(j) Lines 446-452 (`defaultWatchVideo`), before:

```ts
async function defaultWatchVideo(
  mp4Url: string,
  ctx: string,
  transcript?: string | null,
): Promise<WatchNote | null> {
  try {
    return await withWatchableUrl(mp4Url, (url) => watchHostedVideo(url, ctx, transcript));
```

after:

```ts
async function defaultWatchVideo(
  mp4Url: string,
  ctx: string,
  transcript?: string | null,
  platform: VideoPlatform = "tiktok",
): Promise<WatchNote | null> {
  try {
    return await withWatchableUrl(mp4Url, (url) => watchHostedVideo(url, ctx, transcript, platform));
```

(k) Lines 461-465 (`watchHostedVideo` signature), before:

```ts
async function watchHostedVideo(
  mp4Url: string,
  ctx: string,
  transcript?: string | null,
): Promise<WatchNote | null> {
```

after:

```ts
async function watchHostedVideo(
  mp4Url: string,
  ctx: string,
  transcript: string | null | undefined,
  platform: VideoPlatform,
): Promise<WatchNote | null> {
```

and line 479, before: `          { role: "system", content: WATCH_SYSTEM },` — after: `          { role: "system", content: watchSystemFor(platform) },`

(l) In `enrichSignature`: line 636, before `  const { handle, profile, videos, subCoverage, goalIntent } = input;` — after:

```ts
  const { handle, profile, videos, subCoverage, goalIntent, platform = "tiktok" } = input;
```

line 679, before `          return await watchVideo(mp4, ctx, transcripts.get(v.platformVideoId) ?? null);` — after:

```ts
          return await watchVideo(mp4, ctx, transcripts.get(v.platformVideoId) ?? null, platform);
```

line 693, before `      heart: profile.heartCount,` — after:

```ts
      heart: platform === "instagram" ? null : profile.heartCount,
```

In `src/lib/audience/calibration.ts`, lines 406-413 (the `enrich(` input object, after Task 20), before:

```ts
    signature = await enrich(
      {
        handle: scrapedHandle ?? normalizeHandle(name),
        profile,
        videos,
        subCoverage,
        goalIntent,
      },
```

after:

```ts
    signature = await enrich(
      {
        handle: scrapedHandle ?? normalizeHandle(name),
        profile,
        videos,
        subCoverage,
        goalIntent,
        platform: scrapePlatform,
      },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience/__tests__/enrich-signature.watch-media.test.ts src/lib/audience/__tests__/enrich-signature.test.ts src/lib/audience/__tests__/calibration.test.ts`
Expected: PASS, including the unchanged "downloads server-side with the token in a header" and "sends the token only to Apify: a public CDN file goes to the model as it is" tests.
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/audience/enrich-signature.ts src/lib/audience/calibration.ts src/lib/audience/__tests__/enrich-signature.watch-media.test.ts src/lib/audience/__tests__/enrich-signature.test.ts src/lib/audience/__tests__/calibration.test.ts
git commit -m "feat(audience): watch Instagram reels from a re-hosted copy, named as Reels

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 22: The build ranks and reports Instagram reels without shares or saves

Spec §1.3 and §2-A ("top-video ranking uses views, likes and comments when shares/saves are null"; "save/share rates are
not drawn for Instagram posts"). Part A made `VideoData.shares/saves` `number | null` and patched every reader null-safe
(e.g. `v.saves ?? 0`) with TikTok unchanged. That patch ranks every Instagram reel at 0 (all tied) and reports "0% saves".
This task gives Instagram its own honest answer and keeps TikTok's numbers byte for byte:

- ranking (watch selection and the reveal): `(saves + shares) / views` for TikTok, `(likes + comments) / views` when
  shares/saves are null;
- the watch's engagement line: TikTok's text unchanged; a reel names likes and comments;
- the synthesis payload: `share`, `save`, `saveRate`, `shareRate` are `null` for a reel (same keys, same order);
- the reveal: `saveRate` / `shareRate` are `null` for a reel, never 0.

The legacy flag-off reveal (`src/components/audience/audience-reveal.tsx:188`) prints `{p.saveRate}%`; it is not edited
(legacy screens are out of scope; prod runs the new look, which does not draw `reveal.posts`).

**Files:**
- Modify: `src/lib/audience/enrich-signature.ts:258-262` (`engagementScore`), `:349-360` (`SynthPayload.videos`), `:711-712` (watch line), `:732-748` (payload rows) — line numbers after Task 21; the code in them is Part A's Task 5 null-safe form
- Modify: `src/lib/audience/calibration.ts:32-37` (import), `:209` (`RevealData.posts`), `:431-447` (reveal) — line numbers after Tasks 20–21
- Test: `src/lib/audience/__tests__/enrich-signature.test.ts`, `src/lib/audience/__tests__/calibration.test.ts`

**Interfaces:**
- Consumes: `VideoData.shares/saves: number | null` and the `?? 0` compile fixes it made in both files (Part A, Task 5 — replaced here by the Instagram-aware forms); Instagram CDN hosts on the watch allow-list (Task 21); `IG_INPUT`, `makeIgBundle` (Task 20).
- Produces: `export function engagementScore(v: VideoData): number`; `export function watchContext(v: VideoData): string` (both in `enrich-signature.ts`); `SynthPayload.videos[i].share/save/saveRate/shareRate: number | null`; `RevealData.posts[i].saveRate/shareRate: number | null`.

- [ ] **Step 1: Write the failing test**

(a) `src/lib/audience/__tests__/enrich-signature.test.ts`: add `engagementScore` and `watchContext` to the import from
`"../enrich-signature"`; after `makeVideo` (ends line 56) add:

```ts
/** An Instagram reel as the remap writes it: shares and saves null. */
function makeReel(i: number, views: number, likes: number, comments: number): VideoData {
  return {
    platformVideoId: `DgReel${i}`,
    videoUrl: `https://www.instagram.com/reel/DgReel${i}/`,
    caption: `Reel ${i}`,
    views,
    likes,
    comments,
    shares: null,
    saves: null,
    hashtags: [],
    durationSeconds: 20,
    postedAt: new Date("2026-12-01T10:00:00Z"),
    mediaUrl: `https://scontent-fco2-1.cdninstagram.com/v/t16/DgReel${i}.mp4?oe=6B18B1F4`,
  };
}
```

and append:

```ts
describe("engagementScore — Instagram publishes no shares or saves", () => {
  it("TikTok: (saves + shares) / views, as before", () => {
    expect(engagementScore(makeVideo(0, 10_000, 400, 100))).toBe(0.05);
  });

  it("a post without shares/saves is ranked on (likes + comments) / views", () => {
    expect(engagementScore(makeReel(0, 1_709_124, 51_371, 354))).toBeCloseTo((51_371 + 354) / 1_709_124, 12);
  });

  it("selectTopVideos orders reels by likes + comments per view (never all tied at 0)", () => {
    const reels = [
      makeReel(0, 10_000, 100, 0), // 0.01
      makeReel(1, 10_000, 900, 50), // 0.095
      makeReel(2, 1_000, 300, 10), // 0.31
      makeReel(3, 10_000, 500, 0), // 0.05
    ];
    expect(selectTopVideos(reels).map((v) => v.platformVideoId)).toEqual(["DgReel2", "DgReel1", "DgReel3", "DgReel0"]);
  });
});

describe("watchContext — the engagement line each watched post carries", () => {
  it("TikTok's line is unchanged", () => {
    expect(watchContext(makeVideo(0, 10_000, 80, 10))).toBe(
      "Engagement: plays=10000 saves=80 shares=10 (saveRate 0.80%, shareRate 0.10%).",
    );
  });

  it("a reel names likes and comments, never saves=null", () => {
    expect(watchContext(makeReel(0, 1_709_124, 51_371, 354))).toBe(
      "Engagement: plays=1709124 likes=51371 comments=354 (likeRate 3.01%, commentRate 0.02%).",
    );
  });

  it("is the line each watch is handed", async () => {
    const watch = vi.fn(async () => WATCH_NOTE);
    await enrichSignature(
      { ...makeInput([makeReel(0, 1_709_124, 51_371, 354)]), platform: "instagram" },
      { watchVideo: watch, fetchSubtitle: vi.fn(async () => null), synthesize: vi.fn(async () => makeSynth()) },
    );
    expect((watch.mock.calls[0] as unknown as unknown[])[1]).toBe(
      "Engagement: plays=1709124 likes=51371 comments=354 (likeRate 3.01%, commentRate 0.02%).",
    );
  });
});

describe("the synthesis payload — null for what the platform does not publish", () => {
  it("a reel's row: share, save and both rates null, the same keys in the same order", async () => {
    const synth = vi.fn(async (_p: SynthPayload) => makeSynth());
    await enrichSignature(
      { ...makeInput([makeReel(0, 1_709_124, 51_371, 354)]), platform: "instagram" },
      { watchVideo: vi.fn(async () => WATCH_NOTE), fetchSubtitle: vi.fn(async () => null), synthesize: synth },
    );
    expect(JSON.stringify(synth.mock.calls[0]![0].videos[0])).toBe(
      JSON.stringify({
        play: 1_709_124, like: 51_371, comment: 354, share: null, save: null,
        saveRate: null, shareRate: null, dur: 20, caption: "Reel 0",
      }),
    );
  });

  it("TikTok's row is byte for byte what it was", async () => {
    const synth = vi.fn(async (_p: SynthPayload) => makeSynth());
    await enrichSignature(makeInput([makeVideo(0, 10_000, 400, 100)]), {
      watchVideo: vi.fn(async () => WATCH_NOTE),
      fetchSubtitle: vi.fn(async () => "If you want more views it's called hook alignment"),
      synthesize: synth,
    });
    expect(JSON.stringify(synth.mock.calls[0]![0].videos[0])).toBe(
      JSON.stringify({
        play: 10_000, like: 500, comment: 100, share: 100, save: 400, saveRate: 4, shareRate: 1, dur: 30,
        caption: "Caption 0 #adhd #productivity", subtitleText: "If you want more views it's called hook alignment",
      }),
    );
  });
});
```

(b) `src/lib/audience/__tests__/calibration.test.ts`: change the import (lines 19-22) to

```ts
import {
  calibrateFromScrape,
  THIN_MIN_VIDEOS,
  type RevealData,
} from "../calibration";
```

and append:

```ts
describe("calibrateFromScrape — the reveal draws no rate a platform does not publish", () => {
  it("Instagram: top reels by likes + comments per view; saveRate and shareRate null", async () => {
    const result = await calibrateFromScrape(IG_INPUT, makeDeps({ scrapeBundle: vi.fn(async () => makeIgBundle(50_000, 11)) }));
    const { reveal } = result as { reveal: RevealData };

    expect(reveal.posts.map((p) => p.caption)).toEqual(["Reel 0", "Reel 1", "Reel 2", "Reel 3", "Reel 4", "Reel 5"]);
    expect(reveal.posts[0]).toEqual({ plays: 10_000, saveRate: null, shareRate: null, caption: "Reel 0" });
    expect(reveal.posts.every((p) => p.saveRate === null && p.shareRate === null)).toBe(true);
  });

  it("TikTok: unchanged — the top post by (saves + shares) per view, with both rates", async () => {
    const result = await calibrateFromScrape(BASE_INPUT, makeDeps());
    const { reveal } = result as { reveal: RevealData };
    // makeVideos(15): vid_14 has views 2400, saves 17, shares 19 → 0.71% / 0.79%.
    expect(reveal.posts[0]).toEqual({ plays: 2400, saveRate: 0.71, shareRate: 0.79, caption: "Video caption 14 #content #creator" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience/__tests__/enrich-signature.test.ts src/lib/audience/__tests__/calibration.test.ts`
Expected: FAIL — `does not provide an export named 'engagementScore'`; once exported, `expected [ 'DgReel0', 'DgReel1', … ] to deeply equal [ 'DgReel2', 'DgReel1', 'DgReel3', 'DgReel0' ]` and in calibration `expected { plays: 10000, saveRate: 0, shareRate: 0, … } to deeply equal { plays: 10000, saveRate: null, shareRate: null, … }`.

- [ ] **Step 3: Write minimal implementation**

In `src/lib/audience/enrich-signature.ts`:

(a) Lines 258-262 (`engagementScore` and its one-line doc, as Part A's Task 5 left it), before:

```ts
/** Engagement weight = saveRate + shareRate (the §P.13 "top performers" lever). */
function engagementScore(v: VideoData): number {
  const plays = v.views > 0 ? v.views : 1;
  return ((v.saves ?? 0) + (v.shares ?? 0)) / plays;
}
```

after:

```ts
/**
 * Engagement weight for ranking a creator's posts: saveRate + shareRate (the §P.13 "top performers" lever).
 * Instagram publishes neither (null, never 0), so a post without them is ranked on what it does publish:
 * (likes + comments) per view. One account is one platform, so one formula ranks a whole list. Exported:
 * the reveal ranks with it too (calibration.ts).
 */
export function engagementScore(v: VideoData): number {
  const plays = v.views > 0 ? v.views : 1;
  if (v.saves === null || v.shares === null) return (v.likes + v.comments) / plays;
  return (v.saves + v.shares) / plays;
}

/** The engagement line each watched post carries. TikTok's is unchanged; a post without saves/shares names what it has. */
export function watchContext(v: VideoData): string {
  const plays = v.views > 0 ? v.views : 1;
  const pct = (n: number) => ((n / plays) * 100).toFixed(2);
  if (v.saves === null || v.shares === null) {
    return `Engagement: plays=${v.views} likes=${v.likes} comments=${v.comments} (likeRate ${pct(v.likes)}%, commentRate ${pct(v.comments)}%).`;
  }
  return `Engagement: plays=${v.views} saves=${v.saves} shares=${v.shares} (saveRate ${pct(v.saves)}%, shareRate ${pct(v.shares)}%).`;
}
```

(b) `SynthPayload.videos` (lines 349-360; Part A's Task 5 already made `share`/`save` nullable), before:

```ts
  videos: Array<{
    play: number;
    like: number;
    comment: number;
    share: number | null;
    save: number | null;
    saveRate: number;
    shareRate: number;
    dur: number;
    caption: string;
    subtitleText?: string;
  }>;
```

after:

```ts
  videos: Array<{
    play: number;
    like: number;
    comment: number;
    /** share/save and their rates: null where the platform publishes none (Instagram) — "not published", never "0". */
    share: number | null;
    save: number | null;
    saveRate: number | null;
    shareRate: number | null;
    dur: number;
    caption: string;
    subtitleText?: string;
  }>;
```

(c) The watch loop (lines 711-712, the template as Part A's Task 5 made it null-safe), before:

```ts
          const plays = v.views > 0 ? v.views : 1;
          const ctx = `Engagement: plays=${v.views} saves=${v.saves} shares=${v.shares} (saveRate ${(((v.saves ?? 0) / plays) * 100).toFixed(2)}%, shareRate ${(((v.shares ?? 0) / plays) * 100).toFixed(2)}%).`;
```

after:

```ts
          const ctx = watchContext(v);
```

(d) The payload rows (lines 732-748, as Part A's Task 5 left them), before:

```ts
    videos: videos.map((v) => {
      const plays = v.views > 0 ? v.views : 1;
      return {
        play: v.views,
        like: v.likes,
        comment: v.comments,
        share: v.shares,
        save: v.saves,
        saveRate: Number((((v.saves ?? 0) / plays) * 100).toFixed(3)),
        shareRate: Number((((v.shares ?? 0) / plays) * 100).toFixed(3)),
        dur: v.durationSeconds,
        caption: v.caption,
        ...(transcripts.has(v.platformVideoId)
          ? { subtitleText: transcripts.get(v.platformVideoId) }
          : {}),
      };
    }),
```

after:

```ts
    videos: videos.map((v) => {
      const plays = v.views > 0 ? v.views : 1;
      return {
        play: v.views,
        like: v.likes,
        comment: v.comments,
        // Instagram publishes neither: null tells the model "not published", where 0 would say "nobody did".
        share: v.shares,
        save: v.saves,
        saveRate: v.saves === null ? null : Number(((v.saves / plays) * 100).toFixed(3)),
        shareRate: v.shares === null ? null : Number(((v.shares / plays) * 100).toFixed(3)),
        dur: v.durationSeconds,
        caption: v.caption,
        ...(transcripts.has(v.platformVideoId)
          ? { subtitleText: transcripts.get(v.platformVideoId) }
          : {}),
      };
    }),
```

In `src/lib/audience/calibration.ts`:

(e) Lines 32-37 (after Task 20's import line), before:

```ts
import {
  enrichSignature,
  type EnrichInput,
  type EnrichDeps,
  type EnrichStage,
} from "./enrich-signature";
```

after:

```ts
import {
  engagementScore,
  enrichSignature,
  type EnrichInput,
  type EnrichDeps,
  type EnrichStage,
} from "./enrich-signature";
```

(f) Line 209, before: `  posts: Array<{ plays: number; saveRate: number; shareRate: number; caption: string }>;` — after:

```ts
  /** saveRate / shareRate: null where the platform publishes no saves or shares (Instagram), never drawn as 0%. */
  posts: Array<{ plays: number; saveRate: number | null; shareRate: number | null; caption: string }>;
```

(g) The reveal block (lines 431-447, from `// ── Reveal payload (§P.5)` through the `});` that closes `.map(...)`, as
Part A's Task 5 left it), before:

```ts
  // ── Reveal payload (§P.5) — the real account + its top posts by engagement ────────
  const topPosts = [...videos]
    .sort((a, b) => {
      const ea = ((a.saves ?? 0) + (a.shares ?? 0)) / (a.views > 0 ? a.views : 1);
      const eb = ((b.saves ?? 0) + (b.shares ?? 0)) / (b.views > 0 ? b.views : 1);
      return eb - ea;
    })
    .slice(0, 6)
    .map((v) => {
      const plays = v.views > 0 ? v.views : 1;
      return {
        plays: v.views,
        saveRate: Number((((v.saves ?? 0) / plays) * 100).toFixed(2)),
        shareRate: Number((((v.shares ?? 0) / plays) * 100).toFixed(2)),
        caption: v.caption,
      };
    });
```

after:

```ts
  // ── Reveal payload (§P.5) — the real account + its top posts by engagement ────────
  // Ranked as the watch ranks them (`engagementScore`). A rate the platform does not publish (Instagram's
  // saves and shares) is null, never drawn as 0%.
  const rate = (n: number | null, plays: number) => (n === null ? null : Number(((n / plays) * 100).toFixed(2)));
  const topPosts = [...videos]
    .sort((a, b) => engagementScore(b) - engagementScore(a))
    .slice(0, 6)
    .map((v) => {
      const plays = v.views > 0 ? v.views : 1;
      return {
        plays: v.views,
        saveRate: rate(v.saves, plays),
        shareRate: rate(v.shares, plays),
        caption: v.caption,
      };
    });
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience/__tests__/enrich-signature.test.ts src/lib/audience/__tests__/calibration.test.ts src/lib/audience/__tests__/enrich-signature.watch-media.test.ts src/components/audience/__tests__/reveal-profile-card.test.tsx`
Expected: PASS (the last two are untouched neighbours that read the same code).
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/audience/enrich-signature.ts src/lib/audience/calibration.ts src/lib/audience/__tests__/enrich-signature.test.ts src/lib/audience/__tests__/calibration.test.ts
git commit -m "feat(audience): rank and report Instagram reels without shares or saves

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 23: The calibrate route persists an Instagram build: account, picture, reels

Spec §2-A (route) and §4 (the private-account copy). The route is already platform-generic for the own account
(`getOrCreateConnectedAccount`, `persistAccountAvatar`, `upsertAccountSnapshot`, `upsertAccountPosts` all take the
connected account's platform). Three gaps:

1. `upsertAccountPosts` writes `shares: v.shares ?? 0` — an Instagram reel would store 0 shares and 0 saves. It stores
   `null` now (migration M1 dropped NOT NULL). `post_id` is already the shortcode, `posted_at` the real time, `is_pinned`
   the flag and `cover_url` our rehosted copy (Instagram CDNs are on the cover allow-list, `rehost-cover.ts:28-34`) —
   pinned by a test. The read side (`normalizePost`) keeps reading null as 0: the only consumer that sums shares/saves
   is the pillar builder's per-account rate, where 0 for every post of one account equals skipping it.
2. "Another creator's picture" (`route.ts:316`) is TikTok-only; it allows Instagram, stored under `account/instagram/<handle>`.
3. A private or missing Instagram account (`[apify:not_found_or_private]`) says "We couldn't read @x on Instagram. Check
   the account is public." TikTok keeps "Calibration failed. Check the handle and try again."

**Files:**
- Modify: `src/lib/account-metrics/account-posts-repo.ts:126-127`
- Modify: `src/app/api/audiences/calibrate/route.ts:25` (import), `:96-106` (`loadFailureMessage`), `:139-147` (`rehostedPicture`), `:260-264` (call), `:313-321` (another creator's picture) — line numbers after Part A's Task 4, which added an import at `:45` and the usage-cap line to `loadFailureMessage`
- Test: `src/lib/account-metrics/__tests__/account-posts-repo.test.ts`, `src/app/api/audiences/calibrate/__tests__/other-creator-picture.test.ts`, `src/app/api/audiences/calibrate/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `UPSTREAM_LIMIT_MESSAGE` and the `kind === "quota"` first line of `loadFailureMessage` (Part A, Task 4 — kept as they are); `VideoData.shares/saves: number | null` (Part A); migration M1 (`account_posts.shares/saves` nullable — Part A); `rehostAccountAvatar(service, sourceUrl, platform, handle)` from `@/lib/scraping/rehost-cover` (exists); an empty Instagram read throws an error whose message carries `[apify:not_found_or_private]` (Part A's `scrapeInstagramBundle`, via `ApifyRunError`), read back by `apifyFailureKind` (exists).
- Produces: `account_posts` rows for Instagram: `platform: "instagram"`, `post_id` = shortcode, real `posted_at`, `is_pinned`, `cover_url` under `covers/account/instagram/`, `shares: null`, `saves: null`. Task 24 reads them.

- [ ] **Step 1: Write the failing test**

(a) `src/lib/account-metrics/__tests__/account-posts-repo.test.ts` — append:

```ts
describe("upsertAccountPosts — an Instagram reel (spec 2026-12-07 §2-A)", () => {
  it("stores platform instagram, the shortcode, the real post time, the pinned flag, OUR cover, and null shares/saves", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(imageResponse());
    const { db, upserts } = makeDb();
    const { storage, uploads } = makeStorage();
    const reel = video("Dgh9RgKBJN2", {
      videoUrl: "https://www.instagram.com/reel/Dgh9RgKBJN2/",
      caption: "Christmas Decoration hack 🎄",
      views: 1_709_124,
      likes: 51_371,
      comments: 354,
      shares: null,
      saves: null,
      postedAt: new Date("2026-12-04T14:50:41.000Z"),
      isPinned: false,
      coverUrl: "https://scontent-fco2-1.cdninstagram.com/v/t51/Dgh9RgKBJN2.jpg",
    });

    await upsertAccountPosts(db, "acc-ig", "u-1", "instagram", "@ZachKing", [reel], { storage });

    expect(uploads).toEqual(["covers/account/instagram/Dgh9RgKBJN2.jpg"]);
    const [row] = upserts.flat();
    expect(row).toMatchObject({
      account_id: "acc-ig",
      user_id: "u-1",
      platform: "instagram",
      handle: "zachking",
      post_id: "Dgh9RgKBJN2",
      posted_at: "2026-12-04T14:50:41.000Z",
      views: 1_709_124,
      likes: 51_371,
      comments: 354,
      shares: null,
      saves: null,
      is_pinned: false,
      cover_url: PUBLIC("account/instagram/Dgh9RgKBJN2.jpg"),
    });
  });

  it("a TikTok post keeps its numbers, 0 included", async () => {
    const { db, upserts } = makeDb();
    await upsertAccountPosts(db, "acc-1", "u-1", "tiktok", "nia", [video("7391234567890", { shares: 0, saves: 12 })], { storage: null });
    expect(upserts.flat()[0]).toMatchObject({ shares: 0, saves: 12 });
  });
});
```

(b) `src/app/api/audiences/calibrate/__tests__/other-creator-picture.test.ts` — append inside the `describe`:

```ts
  it("another creator on Instagram: our copy under account/instagram/<handle>", async () => {
    const igPicture = "https://scontent-fco2-1.cdninstagram.com/v/t51.2885-19/zachking.jpg?oe=6B18B1F4";
    const read = readOf("zachking", igPicture);
    mockCalibrate.mockResolvedValue({ ...read, audience: { ...read.audience, platform: "instagram" } });

    const frames = await post({ ...OTHER, platform: "instagram" });

    expect(fetchMock).toHaveBeenCalledWith(igPicture, expect.anything());
    expect(storage.uploads).toEqual([{ bucket: "avatars", path: "account/instagram/zachking.jpg", contentType: "image/jpeg" }]);
    const [row] = [...db.rows.values()];
    expect(row?.avatar_url).toBe(`${STORAGE}/avatars/account/instagram/zachking.jpg`);
    expect(frames.some((f) => f.event === "done")).toBe(true);
  });

  it("an own Instagram account's picture goes on its instagram connected account", async () => {
    const igPicture = "https://scontent-fco2-1.cdninstagram.com/v/t51.2885-19/zachking.jpg?oe=6B18B1F4";
    const read = readOf("zachking", igPicture);
    mockCalibrate.mockResolvedValue({ ...read, audience: { ...read.audience, type: "personal", platform: "instagram" } });

    const frames = await post({ ...OTHER, type: "personal", platform: "instagram" });

    expect(frames.some((f) => f.event === "done")).toBe(true);
    const [account] = [...db.tableOf("connected_accounts").values()];
    expect(account).toMatchObject({
      platform: "instagram",
      handle: "zachking",
      avatar_url: `${STORAGE}/avatars/account/instagram/zachking.jpg`,
    });
  });
```

(c) `src/app/api/audiences/calibrate/__tests__/route.test.ts`:

After `makeBundle` (ends line 116) add:

```ts
/** An Instagram bundle as `scrapeInstagramBundle` returns it: reels by shortcode, no shares/saves, no hearts. */
function makeIgBundle(): ProfileBundle {
  const bundle = makeBundle(3);
  return {
    profile: { ...bundle.profile, heartCount: 0 },
    videos: bundle.videos.map((v, i) => ({
      ...v,
      platformVideoId: `DgIg${i}xkF0`,
      videoUrl: `https://www.instagram.com/reel/DgIg${i}xkF0/`,
      shares: null,
      saves: null,
      isPinned: false,
    })),
    subCoverage: "none",
  };
}
```

In `describe("POST /api/audiences/calibrate — success path (SSE)", …)` add:

```ts
  it("an Instagram build connects the instagram account and archives its reels under it", async () => {
    const igBundle = makeIgBundle();
    mockGetOrCreateAccount.mockResolvedValue({ id: "acct-ig", platform: "instagram", handle: "zachking", is_primary: false });
    mockCalibrate.mockImplementation(async (_input, deps) => {
      deps?.onBundle?.(igBundle);
      return { ...SUCCESS_RESULT, audience: { ...SUCCESS_RESULT.audience, platform: "instagram" } };
    });

    const frames = await readSse(await callPOST({ ...PERSONAL_BODY, platform: "instagram" }));

    expect(frames.map((f) => f.event)).toContain("done");
    expect(mockCalibrate.mock.calls[0]![0]).toMatchObject({ handle: "zachking", type: "personal", platform: "instagram" });
    expect(mockGetOrCreateAccount).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: "user-1", platform: "instagram", handle: "zachking" }),
    );
    const [, accountId, userId, platform, handle, videos] = mockUpsertPosts.mock.calls[0]!;
    expect([accountId, userId, platform, handle]).toEqual(["acct-ig", "user-1", "instagram", "zachking"]);
    expect(videos).toBe(igBundle.videos);
    expect(mockUpsertSnapshot).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accountId: "acct-ig", platform: "instagram" }),
    );
  });
```

In `describe("POST /api/audiences/calibrate — failure shapes", …)`: in the test "platform_unsupported → error with retry:false
and the domain's own message", change `await callPOST({ ...PERSONAL_BODY, platform: "instagram" })` to
`await callPOST({ ...PERSONAL_BODY, platform: "youtube" })`, and add:

```ts
  it("Instagram, nothing found (private or missing): names the account and the platform", async () => {
    mockCalibrate.mockResolvedValue({ error: "scrape_failed", message: "[apify:not_found_or_private] no reels" });
    const frames = await readSse(await callPOST({ ...PERSONAL_BODY, platform: "instagram" }));
    expect(frames.at(-1)).toEqual({
      event: "error",
      data: { message: "We couldn't read @zachking on Instagram. Check the account is public.", retry: true },
    });
  });

  it("TikTok, nothing found: the words it always had", async () => {
    mockCalibrate.mockResolvedValue({ error: "scrape_failed", message: "[apify:not_found_or_private] no posts" });
    const frames = await readSse(await callPOST(PERSONAL_BODY));
    expect(frames.at(-1)!.data.message).toBe("Calibration failed. Check the handle and try again.");
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/account-metrics/__tests__/account-posts-repo.test.ts src/app/api/audiences/calibrate/__tests__/`
Expected: FAIL — `expected { …, shares: 0, saves: 0, … } to match object { …, shares: null, saves: null, … }`; `expected [] to deeply equal [ { bucket: 'avatars', path: 'account/instagram/zachking.jpg', … } ]`; `expected 'Calibration failed. Check the handle and try again.' to deeply equal 'We couldn't read @zachking on Instagram. Check the account is public.'`. (The "an Instagram build connects…" and "own Instagram account's picture" tests already pass: they pin wiring that is platform-generic today.)

- [ ] **Step 3: Write minimal implementation**

(a) `src/lib/account-metrics/account-posts-repo.ts` lines 126-127, before:

```ts
    shares: v.shares ?? 0,
    saves: v.saves ?? 0,
```

after:

```ts
    // Instagram publishes no shares or saves: stored as null (migration M1 dropped NOT NULL), never as a 0 that
    // reads "nobody shared it". TikTok always has numbers, stored as before.
    shares: v.shares === null ? null : (v.shares ?? 0),
    saves: v.saves === null ? null : (v.saves ?? 0),
```

(b) `src/app/api/audiences/calibrate/route.ts` line 25, before:

```ts
import { persistAccountAvatar, rehostCreatorAvatar } from "@/lib/connected-accounts/account-media";
```

after:

```ts
import { persistAccountAvatar } from "@/lib/connected-accounts/account-media";
import { rehostAccountAvatar } from "@/lib/scraping/rehost-cover";
```

(c) Lines 96-106 (`loadFailureMessage`, with the usage-cap line Part A's Task 4 added), before:

```ts
function loadFailureMessage(kind: ApifyFailureKind | null, hasHandle: boolean): string {
  // The usage cap (spec 2026-12-07 §4): nothing ran, and it is no one's handle.
  if (kind === "quota") return UPSTREAM_LIMIT_MESSAGE;
  if (!hasHandle) {
    return "Attila couldn't load videos for this niche right now. That's on our side, and nothing was charged. Try again in a few minutes.";
  }
  if (kind === "not_found_or_private") {
    return "Calibration failed. Check the handle and try again.";
  }
  return "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
}
```

after:

```ts
function loadFailureMessage(kind: ApifyFailureKind | null, handle: string | undefined, platform: string): string {
  // The usage cap (spec 2026-12-07 §4): nothing ran, and it is no one's handle.
  if (kind === "quota") return UPSTREAM_LIMIT_MESSAGE;
  if (!handle) {
    return "Attila couldn't load videos for this niche right now. That's on our side, and nothing was charged. Try again in a few minutes.";
  }
  if (kind === "not_found_or_private") {
    // Instagram's words name the account and the platform (spec 2026-12-07 §4): a private account is the
    // common cause there, and a creator may have typed their TikTok handle under Instagram.
    return platform === "instagram"
      ? `We couldn't read @${handle} on Instagram. Check the account is public.`
      : "Calibration failed. Check the handle and try again.";
  }
  return "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
}
```

(d) Lines 139-147 (`rehostedPicture`), before:

```ts
/** Our storage copy of a scraped TikTok picture, or null. Never throws (a missing service key included). */
async function rehostedPicture(rawUrl: string, tiktokHandle: string): Promise<string | null> {
  try {
    return await rehostCreatorAvatar(createServiceClient(), rawUrl, tiktokHandle);
  } catch (e) {
```

after:

```ts
/**
 * Our storage copy of a scraped account picture, under `account/<platform>/<handle>` (the object an own account
 * with that handle would use), or null. Never throws (a missing service key included).
 */
async function rehostedPicture(rawUrl: string, platform: "tiktok" | "instagram", handle: string): Promise<string | null> {
  try {
    return await rehostAccountAvatar(createServiceClient(), rawUrl, platform, handle);
  } catch (e) {
```

(e) Lines 260-264, before:

```ts
          send("error", {
            message: synthesisFailed
              ? `We read @${handle ?? name} fine — building the audience from it is what failed. Nothing is wrong with the handle; try again.`
              : loadFailureMessage(kind, Boolean(handle)),
            retry: true,
          });
```

after:

```ts
          send("error", {
            message: synthesisFailed
              ? `We read @${handle ?? name} fine — building the audience from it is what failed. Nothing is wrong with the handle; try again.`
              : loadFailureMessage(kind, handle, platform),
            retry: true,
          });
```

(f) Lines 313-321, before:

```ts
        // Another creator's handle has no connected account to keep its picture on, so the audience keeps it
        // (spec 2026-12-06 §7): our copy under `account/tiktok/<handle>`, the object an own account with that
        // handle would use. Rehosted while the row is written below, stored after it in a write of its own.
        // A thin read's profile is made up and carries no picture, so it never gets one.
        const pictureHandle = reveal?.profile?.handle || handle;
        const otherPicture =
          !connectedAccount && platform === "tiktok" && reveal?.profile?.avatarUrl && pictureHandle
            ? rehostedPicture(reveal.profile.avatarUrl, pictureHandle)
            : null;
```

after:

```ts
        // Another creator's handle has no connected account to keep its picture on, so the audience keeps it
        // (spec 2026-12-06 §7): our copy under `account/<platform>/<handle>`, the object an own account with that
        // handle would use — TikTok or Instagram (spec 2026-12-07 §2-A). Rehosted while the row is written
        // below, stored after it in a write of its own. A thin read's profile is made up and carries no
        // picture, so it never gets one.
        const pictureHandle = reveal?.profile?.handle || handle;
        const picturePlatform = platform === "tiktok" || platform === "instagram" ? platform : null;
        const otherPicture =
          !connectedAccount && picturePlatform && reveal?.profile?.avatarUrl && pictureHandle
            ? rehostedPicture(reveal.profile.avatarUrl, picturePlatform, pictureHandle)
            : null;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/account-metrics/__tests__/account-posts-repo.test.ts src/app/api/audiences/calibrate/__tests__/`
Expected: PASS (all three route files, `route.load-failure.test.ts` included).
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors (`rehostCreatorAvatar` still has its other importers; it is not removed).

- [ ] **Step 5: Commit**

```bash
git add src/lib/account-metrics/account-posts-repo.ts src/app/api/audiences/calibrate/route.ts src/lib/account-metrics/__tests__/account-posts-repo.test.ts src/app/api/audiences/calibrate/__tests__/other-creator-picture.test.ts src/app/api/audiences/calibrate/__tests__/route.test.ts
git commit -m "feat(audiences): persist an Instagram build's account, picture and reels

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 24: `getLatestPost` — the newest unpinned post of a connected account

Spec §2-B. A new pure-read module: the newest `account_posts` row with `is_pinned = false` (and a post time) on the
user's connected account of that platform, as a link the funnel can test. Which account, when a user has several of one
platform: the one synced last (the build just touched it, `touchAccountSynced`), then the newest created; never-synced
accounts sort last (`nullsFirst: false` — PostgREST puts nulls FIRST in a descending order otherwise).

URL rule: Instagram `https://www.instagram.com/reel/{post_id}/` (post_id must look like a shortcode); TikTok via the
existing `postHref(handle, postId)` (`src/lib/posted/posted.ts:165`, `https://www.tiktok.com/@{handle}/video/{post_id}`,
both validated). A row that fails its rule gives no link (null), never a malformed URL.

**Files:**
- Create: `src/lib/account-metrics/latest-post.ts`
- Create: `src/lib/account-metrics/__tests__/fake-postgrest.ts` (test helper; Task 25 reuses it)
- Test: `src/lib/account-metrics/__tests__/latest-post.test.ts`

**Interfaces:**
- Consumes: `VideoPlatform` (Part A); `postHref` from `@/lib/posted/posted` (exists); Instagram `account_posts` rows (Task 23).
- Produces:
  - `export interface LatestPost { url: string; coverUrl: string | null; postedAt: string }`
  - `export async function getLatestPost(supabase: SupabaseClient, userId: string, platform: VideoPlatform): Promise<LatestPost | null>` — throws on a database error.
  - `export function postUrlOf(platform: VideoPlatform, handle: string, postId: string): string | null`
  - test helper `fakePostgrest(tables: Record<string, Row[]>, opts?: { failOn?: string }): { from(table: string): …; queries: Array<{ table: string; columns: string }> }` and `type Row`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/account-metrics/__tests__/fake-postgrest.ts`:

```ts
/**
 * A small in-memory PostgREST for the account-metrics reads: the supabase-js chain `getLatestPost` uses
 * (select · eq · not(col, "is", null) · order · limit · maybeSingle), keeping PostgREST's own rules where they
 * decide the answer — a descending order puts nulls FIRST unless told otherwise, and a column the table does not
 * have is an error, never an empty answer. Rows are plain objects; dates are ISO strings.
 */
export type Row = Record<string, unknown>;

/** The live columns (migrations 20260706130000_account_posts, 20260707140000_connected_accounts, 20261126120000_account_media). */
const SCHEMA: Record<string, readonly string[]> = {
  connected_accounts: [
    "id", "user_id", "platform", "handle", "display_name", "avatar_url", "is_primary", "connection_method",
    "created_at", "last_synced_at",
  ],
  account_posts: [
    "id", "account_id", "user_id", "platform", "handle", "post_id", "caption", "posted_at", "views", "likes",
    "comments", "shares", "saves", "hashtags", "is_pinned", "pillar_id", "cover_url", "created_at", "updated_at",
  ],
};

type Answer = { data: Row[] | null; error: { message: string } | null };

export function fakePostgrest(tables: Record<string, Row[]>, opts: { failOn?: string } = {}) {
  const queries: Array<{ table: string; columns: string }> = [];

  function from(table: string) {
    const q = { table, columns: "*" };
    queries.push(q);
    const filters: Array<(r: Row) => boolean> = [];
    const named: string[] = [];
    const orders: Array<{ column: string; ascending: boolean; nullsFirst: boolean }> = [];
    let limit: number | null = null;

    const run = (): Answer => {
      if (opts.failOn === table) return { data: null, error: { message: "connection reset by peer" } };
      const known = SCHEMA[table];
      if (!known) return { data: null, error: { message: `relation "public.${table}" does not exist` } };
      const selected = q.columns === "*" ? [] : q.columns.split(",").map((c) => c.trim());
      const unknown = [...selected, ...named, ...orders.map((o) => o.column)].find((c) => !known.includes(c));
      if (unknown) return { data: null, error: { message: `column ${table}.${unknown} does not exist` } };
      const rows = (tables[table] ?? [])
        .filter((r) => filters.every((f) => f(r)))
        .sort((a, b) => {
          for (const o of orders) {
            const av = a[o.column] == null ? null : String(a[o.column]);
            const bv = b[o.column] == null ? null : String(b[o.column]);
            if (av === bv) continue;
            if (av === null) return o.nullsFirst ? -1 : 1;
            if (bv === null) return o.nullsFirst ? 1 : -1;
            return (av < bv ? -1 : 1) * (o.ascending ? 1 : -1);
          }
          return 0;
        });
      const kept = limit === null ? rows : rows.slice(0, limit);
      return {
        data: kept.map((r) => (selected.length ? Object.fromEntries(selected.map((c) => [c, r[c] ?? null])) : { ...r })),
        error: null,
      };
    };

    const builder = {
      select(columns: string) {
        q.columns = columns;
        return builder;
      },
      eq(column: string, value: unknown) {
        named.push(column);
        filters.push((r) => (r[column] ?? null) === value);
        return builder;
      },
      not(column: string, operator: string, value: unknown) {
        if (operator !== "is" || value !== null) throw new Error(`stand-in: no not.${operator}.${String(value)}`);
        named.push(column);
        filters.push((r) => (r[column] ?? null) !== null);
        return builder;
      },
      order(column: string, o: { ascending?: boolean; nullsFirst?: boolean } = {}) {
        const ascending = o.ascending ?? true;
        // PostgREST / Postgres: ascending puts nulls last, descending puts them FIRST, unless told.
        orders.push({ column, ascending, nullsFirst: o.nullsFirst ?? !ascending });
        return builder;
      },
      limit(n: number) {
        limit = n;
        return builder;
      },
      async maybeSingle(): Promise<{ data: Row | null; error: { message: string } | null }> {
        const answer = run();
        if (answer.error) return { data: null, error: answer.error };
        if (answer.data!.length > 1) return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned" } };
        return { data: answer.data![0] ?? null, error: null };
      },
    };
    return builder;
  }

  return { from, queries };
}
```

Create `src/lib/account-metrics/__tests__/latest-post.test.ts`:

```ts
/**
 * getLatestPost (spec 2026-12-07 §2-B): the newest unpinned post of the user's connected account of a platform,
 * as a link the funnel can test. Real: `getLatestPost` and its link rule. Stood in for: the database, by a small
 * in-memory PostgREST (`./fake-postgrest`) that keeps PostgREST's ordering rules and refuses unknown columns.
 * Ids, handles and times are made up; the Instagram shortcodes are real reels from the probe
 * (`docs/superpowers/specs/2026-12-07-instagram-parity-probe.json`).
 */
import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

import { getLatestPost, postUrlOf } from "../latest-post";
import { fakePostgrest, type Row } from "./fake-postgrest";

const ME = "user-1";
const IG: Row = {
  id: "acct-ig", user_id: ME, platform: "instagram", handle: "zachking", is_primary: false,
  created_at: "2026-12-07T09:00:00+00:00", last_synced_at: "2026-12-07T09:02:00+00:00",
};
const TT: Row = {
  id: "acct-tt", user_id: ME, platform: "tiktok", handle: "nia.tests", is_primary: true,
  created_at: "2026-08-01T09:00:00+00:00", last_synced_at: "2026-12-06T09:00:00+00:00",
};
const COVER = (id: string) => `https://proj.supabase.co/storage/v1/object/public/covers/account/instagram/${id}.jpg`;

function post(account: Row, postId: string, postedAt: string | null, extra: Row = {}): Row {
  return {
    id: `${String(account.id)}:${postId}`,
    account_id: account.id,
    user_id: account.user_id,
    platform: account.platform,
    handle: account.handle,
    post_id: postId,
    posted_at: postedAt,
    is_pinned: false,
    cover_url: null,
    ...extra,
  };
}

const dbOf = (tables: Record<string, Row[]>, opts?: { failOn?: string }) =>
  fakePostgrest(tables, opts) as unknown as SupabaseClient;

describe("getLatestPost — Instagram", () => {
  it("the newest UNPINNED reel with a post time, as its reel link, with our cover and its post time", async () => {
    const supabase = dbOf({
      connected_accounts: [IG],
      account_posts: [
        post(IG, "DXYSzTsEhzM", "2026-12-05T08:00:00+00:00", { is_pinned: true }), // pinned: on top whatever its date
        post(IG, "Dgh9RgKBJN2", "2026-12-04T14:50:41+00:00", { cover_url: COVER("Dgh9RgKBJN2") }),
        post(IG, "Dgcxpt0BzzT", "2026-12-02T14:33:17+00:00"),
        post(IG, "DgNoTime000", null), // a descending order would put this first
      ],
    });

    expect(await getLatestPost(supabase, ME, "instagram")).toEqual({
      url: "https://www.instagram.com/reel/Dgh9RgKBJN2/",
      coverUrl: COVER("Dgh9RgKBJN2"),
      postedAt: "2026-12-04T14:50:41.000Z",
    });
  });

  it("only that platform's account: a newer TikTok post never answers for Instagram", async () => {
    const supabase = dbOf({
      connected_accounts: [IG, TT],
      account_posts: [
        post(TT, "7391234567890123456", "2026-12-06T20:00:00+00:00"),
        post(IG, "Dgcxpt0BzzT", "2026-12-02T14:33:17+00:00"),
      ],
    });
    expect((await getLatestPost(supabase, ME, "instagram"))?.url).toBe("https://www.instagram.com/reel/Dgcxpt0BzzT/");
  });

  it("only the user's own: another user's newer reel is never theirs", async () => {
    const theirs: Row = { ...IG, id: "acct-other", user_id: "user-2", last_synced_at: "2026-12-07T10:00:00+00:00" };
    const supabase = dbOf({
      connected_accounts: [IG, theirs],
      account_posts: [post(theirs, "DgTheirs001", "2026-12-06T20:00:00+00:00"), post(IG, "Dgh9RgKBJN2", "2026-12-04T14:50:41+00:00")],
    });
    expect((await getLatestPost(supabase, ME, "instagram"))?.url).toBe("https://www.instagram.com/reel/Dgh9RgKBJN2/");
  });

  it("of two Instagram accounts, the one synced last; one never synced loses", async () => {
    const older: Row = { ...IG, id: "acct-ig-old", handle: "nia.old", created_at: "2026-09-01T00:00:00+00:00", last_synced_at: "2026-11-01T00:00:00+00:00" };
    const never: Row = { ...IG, id: "acct-ig-never", handle: "nia.never", created_at: "2026-12-07T10:00:00+00:00", last_synced_at: null };
    const supabase = dbOf({
      connected_accounts: [older, never, IG],
      account_posts: [
        post(older, "DgOlder0001", "2026-12-06T23:00:00+00:00"),
        post(never, "DgNever0001", "2026-12-06T23:30:00+00:00"),
        post(IG, "Dgh9RgKBJN2", "2026-12-04T14:50:41+00:00"),
      ],
    });
    expect((await getLatestPost(supabase, ME, "instagram"))?.url).toBe("https://www.instagram.com/reel/Dgh9RgKBJN2/");
  });
});

describe("getLatestPost — TikTok", () => {
  it("the video link on the account's handle", async () => {
    const supabase = dbOf({
      connected_accounts: [TT],
      account_posts: [post(TT, "7391234567890123456", "2026-12-06T20:00:00+00:00")],
    });
    expect(await getLatestPost(supabase, ME, "tiktok")).toEqual({
      url: "https://www.tiktok.com/@nia.tests/video/7391234567890123456",
      coverUrl: null,
      postedAt: "2026-12-06T20:00:00.000Z",
    });
  });
});

describe("getLatestPost — nothing to test", () => {
  it.each([
    ["no account of that platform", { connected_accounts: [TT], account_posts: [post(TT, "7391234567890123456", "2026-12-06T20:00:00+00:00")] }],
    ["only pinned posts", { connected_accounts: [IG], account_posts: [post(IG, "DXYSzTsEhzM", "2026-04-21T04:03:23+00:00", { is_pinned: true })] }],
    ["no post time", { connected_accounts: [IG], account_posts: [post(IG, "DgNoTime000", null)] }],
    ["no posts at all", { connected_accounts: [IG], account_posts: [] }],
    ["a post id that is not a shortcode", { connected_accounts: [IG], account_posts: [post(IG, "../evil", "2026-12-04T14:50:41+00:00")] }],
  ])("%s → null", async (_case, tables) => {
    expect(await getLatestPost(dbOf(tables as Record<string, Row[]>), ME, "instagram")).toBeNull();
  });

  it("a database error throws (the route answers 500, never 'no posts')", async () => {
    await expect(
      getLatestPost(dbOf({ connected_accounts: [IG], account_posts: [] }, { failOn: "account_posts" }), ME, "instagram"),
    ).rejects.toThrow(/account_posts read failed/);
  });
});

describe("postUrlOf", () => {
  it.each([
    ["instagram", "zachking", "Dgh9RgKBJN2", "https://www.instagram.com/reel/Dgh9RgKBJN2/"],
    ["tiktok", "nia.tests", "7391234567890123456", "https://www.tiktok.com/@nia.tests/video/7391234567890123456"],
    ["instagram", "zachking", "../evil", null],
    ["instagram", "zachking", "", null],
    ["tiktok", "nia.tests", "abc", null],
    ["tiktok", "Bad Handle", "7391234567890123456", null],
  ] as const)("%s %s %s → %s", (platform, handle, postId, url) => {
    expect(postUrlOf(platform, handle, postId)).toBe(url);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/account-metrics/__tests__/latest-post.test.ts`
Expected: FAIL — `Error: Failed to load url ../latest-post (resolved id: ../latest-post)` / `Cannot find module '../latest-post'`.

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/account-metrics/latest-post.ts`:

```ts
/**
 * latest-post.ts — the creator's latest post, as a link the funnel can test (spec 2026-12-07 §2-B).
 *
 * The newest `account_posts` row with `is_pinned = false` and a post time, on the user's connected account of the
 * platform: of several accounts of one platform, the one synced last (a build stamps `last_synced_at`), then the
 * newest created; one never synced sorts last. Pinned posts stay on top of a profile whatever their age, so they
 * are never "latest". RLS scopes both reads to the caller; `user_id` is filtered too, so a service client could not
 * cross users either. A database error throws (the route answers 500); nothing to test is null (404).
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import type { VideoPlatform } from "@/lib/platform/video-link";
import { postHref } from "@/lib/posted/posted";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UntypedClient = { from: (t: string) => any };

export interface LatestPost {
  url: string;
  coverUrl: string | null;
  postedAt: string;
}

/** An Instagram shortcode, as `account_posts.post_id` stores it for a reel. */
const SHORTCODE = /^[A-Za-z0-9_-]{5,40}$/;

/** A post's own address, built from a valid handle and id; null when either fails its platform's rule. */
export function postUrlOf(platform: VideoPlatform, handle: string, postId: string): string | null {
  if (platform === "instagram") return SHORTCODE.test(postId) ? `https://www.instagram.com/reel/${postId}/` : null;
  return postHref(handle, postId);
}

export async function getLatestPost(
  supabase: SupabaseClient,
  userId: string,
  platform: VideoPlatform,
): Promise<LatestPost | null> {
  const db = supabase as unknown as UntypedClient;

  const { data: account, error: accountError } = await db
    .from("connected_accounts")
    .select("id, handle")
    .eq("user_id", userId)
    .eq("platform", platform)
    .order("last_synced_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (accountError) throw new Error(`connected_accounts read failed: ${accountError.message}`);
  if (!account) return null;

  const { data: post, error: postError } = await db
    .from("account_posts")
    .select("post_id, posted_at, cover_url")
    .eq("account_id", account.id)
    .eq("user_id", userId)
    .eq("is_pinned", false)
    .not("posted_at", "is", null)
    .order("posted_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (postError) throw new Error(`account_posts read failed: ${postError.message}`);
  if (!post) return null;

  const url = postUrlOf(platform, String(account.handle), String(post.post_id));
  if (!url) return null;
  return {
    url,
    coverUrl: typeof post.cover_url === "string" && post.cover_url ? post.cover_url : null,
    postedAt: new Date(String(post.posted_at)).toISOString(),
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/account-metrics/__tests__/latest-post.test.ts`
Expected: PASS.
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/account-metrics/latest-post.ts src/lib/account-metrics/__tests__/fake-postgrest.ts src/lib/account-metrics/__tests__/latest-post.test.ts
git commit -m "feat(account-metrics): getLatestPost, the newest unpinned post of a connected account

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 25: `GET /api/account-posts/latest`

Spec §2-B and "Interface the funnel uses": `GET /api/account-posts/latest?platform=tiktok|instagram`, signed in, own rows
only: 200 `{ url, coverUrl, postedAt }`, 404 `{ error: "no_posts" }`, 400 on a bad platform, 401 signed out. Auth is the
repo's usual session client (`createClient` from `@/lib/supabase/server`, then `auth.getUser()`, as `src/app/api/you/route.ts`
does). Auth runs first, so a signed-out caller with a bad platform gets 401 and no table is read. A database error is
500 `{ error: "server_error" }`, its text in the server log only. Per-user answer: `Cache-Control: no-store`. Not
flag-gated: the funnel calls it.

**Files:**
- Create: `src/app/api/account-posts/latest/route.ts`
- Test: `src/app/api/account-posts/latest/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `getLatestPost(supabase, userId, platform)` and `LatestPost` (Task 24); test helper `fakePostgrest` (Task 24).
- Produces: `GET /api/account-posts/latest?platform=…` → 200 `LatestPost` | 404 `{ error: "no_posts" }` | 400 `{ error: "invalid_platform" }` | 401 `{ error: "unauthorized" }` | 500 `{ error: "server_error" }`.

- [ ] **Step 1: Write the failing test**

Create `src/app/api/account-posts/latest/__tests__/route.test.ts`:

```ts
/** @vitest-environment node */
/**
 * GET /api/account-posts/latest (spec 2026-12-07 §2-B, the funnel's "latest post"). Real: the route and
 * `getLatestPost`. Stood in for: the Supabase session client (`createClient`), with the in-memory PostgREST of the
 * account-metrics tests behind it.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { fakePostgrest, type Row } from "@/lib/account-metrics/__tests__/fake-postgrest";

import { GET } from "../route";

const mockCreateClient = createClient as unknown as ReturnType<typeof vi.fn>;
const ME = "user-1";
const IG: Row = {
  id: "acct-ig", user_id: ME, platform: "instagram", handle: "zachking", is_primary: true,
  created_at: "2026-12-07T09:00:00+00:00", last_synced_at: "2026-12-07T09:02:00+00:00",
};
const REEL: Row = {
  id: "p-1", account_id: "acct-ig", user_id: ME, platform: "instagram", handle: "zachking", post_id: "Dgh9RgKBJN2",
  posted_at: "2026-12-04T14:50:41+00:00", is_pinned: false,
  cover_url: "https://proj.supabase.co/storage/v1/object/public/covers/account/instagram/Dgh9RgKBJN2.jpg",
};

let db: ReturnType<typeof fakePostgrest>;

function session(userId: string | null, tables: Record<string, Row[]>, opts?: { failOn?: string }) {
  db = fakePostgrest(tables, opts);
  mockCreateClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }) },
    from: db.from,
  });
}

const get = (query: string) => GET(new Request(`http://localhost/api/account-posts/latest${query}`));

describe("GET /api/account-posts/latest", () => {
  it("200: the newest unpinned reel of the caller's Instagram account, never cached", async () => {
    session(ME, { connected_accounts: [IG], account_posts: [REEL] });
    const res = await get("?platform=instagram");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      url: "https://www.instagram.com/reel/Dgh9RgKBJN2/",
      coverUrl: REEL.cover_url,
      postedAt: "2026-12-04T14:50:41.000Z",
    });
  });

  it("404 no_posts: nothing to test on that platform", async () => {
    session(ME, { connected_accounts: [IG], account_posts: [REEL] });
    const res = await get("?platform=tiktok");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "no_posts" });
  });

  it.each(["?platform=youtube", "?platform=TikTok", "?platform=", ""])("400 invalid_platform for %j", async (query) => {
    session(ME, { connected_accounts: [IG], account_posts: [REEL] });
    const res = await get(query);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_platform" });
    expect(db.queries).toHaveLength(0);
  });

  it("401 signed out, before anything else: no table is read", async () => {
    session(null, { connected_accounts: [IG], account_posts: [REEL] });
    const res = await get("?platform=youtube");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
    expect(db.queries).toHaveLength(0);
  });

  it("500 on a database error, whose text never reaches the caller", async () => {
    session(ME, { connected_accounts: [IG], account_posts: [REEL] }, { failOn: "account_posts" });
    const res = await get("?platform=instagram");
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body).toEqual({ error: "server_error" });
    expect(JSON.stringify(body)).not.toContain("connection reset");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run "src/app/api/account-posts/latest/__tests__/route.test.ts"`
Expected: FAIL — `Failed to load url ../route` (the route does not exist).

- [ ] **Step 3: Write minimal implementation**

Create `src/app/api/account-posts/latest/route.ts`:

```ts
/**
 * GET /api/account-posts/latest?platform=tiktok|instagram — the signed-in creator's latest post, as a link to test
 * (spec 2026-12-07 §2-B; the funnel calls it after a build). Own rows only (session client + RLS).
 *
 *   200 { url, coverUrl, postedAt } · 404 { error: "no_posts" } · 400 { error: "invalid_platform" }
 *   401 { error: "unauthorized" }   · 500 { error: "server_error" } (the database's text goes to the log only)
 *
 * Auth first: a signed-out caller is answered before the platform is read. Read-only GET: no csrfGuard.
 */
import { getLatestPost } from "@/lib/account-metrics/latest-post";
import type { VideoPlatform } from "@/lib/platform/video-link";
import { createClient } from "@/lib/supabase/server";

const PLATFORMS: ReadonlySet<string> = new Set<VideoPlatform>(["tiktok", "instagram"]);
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

  const platform = new URL(request.url).searchParams.get("platform");
  if (platform === null || !PLATFORMS.has(platform)) {
    return Response.json({ error: "invalid_platform" }, { status: 400, headers: NO_STORE });
  }

  try {
    const latest = await getLatestPost(supabase, user.id, platform as VideoPlatform);
    if (!latest) return Response.json({ error: "no_posts" }, { status: 404, headers: NO_STORE });
    return Response.json(latest, { headers: NO_STORE });
  } catch (err) {
    console.error("[account-posts/latest] read failed:", err instanceof Error ? err.message : String(err));
    return Response.json({ error: "server_error" }, { status: 500, headers: NO_STORE });
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run "src/app/api/account-posts/latest/__tests__/route.test.ts"`
Expected: PASS.
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/account-posts/latest/route.ts "src/app/api/account-posts/latest/__tests__/route.test.ts"
git commit -m "feat(api): GET /api/account-posts/latest, the creator's latest post on a platform

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 26: Build requests for your own account on TikTok or Instagram (pure model)

Spec §2-A, the new-look `/audience/new` and Read again. Pure modules only here (`src/lib/audience-next/`, held pure by
`__tests__/purity.test.ts`); Task 27 draws it.

- `BuildRequest.platform` becomes `VideoPlatform` (`"tiktok" | "instagram"`) on the handle branch.
- `buildRequestOf(door, field, platform = "tiktok")`: the "own" door reads the handle on `platform`, except that a pasted
  link names its own platform (`ownPlatformOf`). Instagram handles are validated by `parseHandle(field, "instagram")`
  (1 to 30 of `a-z0-9._`, lowercased). TikTok keeps the door's rule exactly as today (`normalizeHandle` +
  `HANDLE_PATTERN`), so a pasted TikTok video link still gives its handle and every existing TikTok case is unchanged.
- The "other" door stays TikTok (spec: Instagram target builds switch on in PR3 with follow).
- `defaultOwnPlatform(accounts)`: the platform of the creator's connected account (the list comes primary first), else TikTok.
- Read again: `AudiencePage.readAgain` carries the audience's own platform; it is offered for TikTok and Instagram
  audiences (YouTube has no read). "Likes" (`audience-model.ts:316`) is already TikTok-only and pinned by the existing test
  "Likes only for a TikTok account" — no change.

**Files:**
- Modify: `src/lib/audience-next/build-request.ts` (whole file; 72 lines)
- Modify: `src/lib/audience-next/audience-model.ts:18` (import after it), `:104` (`readAgain` type), `:525` (after `const written`), `:553-558` (`readAgain`)
- Test: `src/lib/audience-next/__tests__/build-request.test.ts`, `src/lib/audience-next/__tests__/audience-model.test.ts`

**Interfaces:**
- Consumes: `parseHandle(raw, platform?)`, `VideoPlatform` from `@/lib/platform/video-link` (Part A).
- Produces (in `build-request.ts`):
  - `export const OWN_PLATFORMS: readonly VideoPlatform[]` (`["tiktok", "instagram"]`)
  - `export type BuildRequest = { handle; type: "personal" | "target"; platform: VideoPlatform; goalIntent; name; audienceId? } | { description; type: "target"; platform: "custom"; goalIntent: "grow"; name }`
  - `export function buildRequestOf(door: NewDoor, field: string, platform?: VideoPlatform): BuildRequest | null`
  - `export function ownPlatformOf(field: string, chosen: VideoPlatform): VideoPlatform`
  - `export function defaultOwnPlatform(accounts: readonly { platform: string }[]): VideoPlatform`
  - (in `audience-model.ts`) `AudiencePage.readAgain: { audienceId; handle; platform: VideoPlatform; type; goalIntent; name } | null`

- [ ] **Step 1: Write the failing test**

(a) `src/lib/audience-next/__tests__/build-request.test.ts`: change the import (line 10) to

```ts
import {
  buildRequestOf,
  defaultOwnPlatform,
  doorOf,
  nameFromDescription,
  ownPlatformOf,
  readAgainRequestOf,
} from "../build-request";
```

and add after the `describe("buildRequestOf: a handle", …)` block:

```ts
describe("buildRequestOf: your own account on Instagram (spec 2026-12-07 §2-A)", () => {
  it("personal, instagram, grow, named by the handle", () => {
    expect(buildRequestOf("own", "@Nia.Tests", "instagram")).toEqual({
      handle: "nia.tests",
      type: "personal",
      platform: "instagram",
      goalIntent: "grow",
      name: "@nia.tests",
    });
  });

  it("Instagram's own rule: 1 to 30 of a-z 0-9 . _", () => {
    expect(buildRequestOf("own", "a".repeat(30), "instagram")).toMatchObject({ handle: "a".repeat(30) });
    expect(buildRequestOf("own", "a".repeat(31), "instagram")).toBeNull();
    expect(buildRequestOf("own", "nia-tests", "instagram")).toBeNull();
    expect(buildRequestOf("own", "", "instagram")).toBeNull();
  });

  it("a pasted instagram.com link reads on Instagram whatever is chosen", () => {
    expect(buildRequestOf("own", "https://www.instagram.com/nia.tests/", "tiktok")).toMatchObject({
      handle: "nia.tests",
      platform: "instagram",
    });
  });

  it("a pasted tiktok.com link reads on TikTok whatever is chosen", () => {
    expect(buildRequestOf("own", "https://www.tiktok.com/@nia.tests", "instagram")).toMatchObject({
      handle: "nia.tests",
      platform: "tiktok",
    });
  });

  it("TikTok, chosen or by default, is exactly as before", () => {
    expect(buildRequestOf("own", "@Nia.Tests", "tiktok")).toEqual(buildRequestOf("own", "@Nia.Tests"));
    expect(buildRequestOf("own", "a".repeat(50), "tiktok")).toMatchObject({ handle: "a".repeat(50), platform: "tiktok" });
  });

  it("another creator stays TikTok in this release, whatever is chosen", () => {
    expect(buildRequestOf("other", "leo.makes", "instagram")).toEqual(buildRequestOf("other", "leo.makes"));
    expect(buildRequestOf("other", "leo.makes", "instagram")).toMatchObject({ platform: "tiktok" });
  });
});

describe("ownPlatformOf", () => {
  it.each([
    ["", "tiktok", "tiktok"],
    ["@nia.tests", "instagram", "instagram"],
    ["nia.tests", "tiktok", "tiktok"],
    ["https://www.instagram.com/nia.tests/", "tiktok", "instagram"],
    ["https://www.tiktok.com/@nia.tests", "instagram", "tiktok"],
  ] as const)("%j with %s chosen → %s", (field, chosen, platform) => {
    expect(ownPlatformOf(field, chosen)).toBe(platform);
  });
});

describe("defaultOwnPlatform: where your own account's choice starts", () => {
  it.each([
    [[], "tiktok"],
    [[{ platform: "instagram" }], "instagram"],
    [[{ platform: "tiktok" }, { platform: "instagram" }], "tiktok"],
    [[{ platform: "youtube" }, { platform: "instagram" }], "instagram"],
    [[{ platform: "youtube" }], "tiktok"],
  ] as const)("%j → %s", (accounts, platform) => {
    expect(defaultOwnPlatform(accounts)).toBe(platform);
  });
});
```

In `describe("readAgainRequestOf", …)` add:

```ts
  it("an Instagram audience is read again on Instagram", () => {
    expect(
      readAgainRequestOf({
        audienceId: "00000000-0000-4000-8000-000000000001",
        handle: "nia.tests",
        platform: "instagram",
        type: "personal",
        goalIntent: "grow",
        name: "@nia.tests",
      }),
    ).toMatchObject({ platform: "instagram", handle: "nia.tests", audienceId: "00000000-0000-4000-8000-000000000001" });
  });
```

(b) `src/lib/audience-next/__tests__/audience-model.test.ts`: replace the test "Read again: an account's audience with a
handle on TikTok; the goal defaults to grow" (lines 584-600) with:

```ts
  it("Read again: an account's audience with a handle on TikTok or Instagram, on its own platform; the goal defaults to grow", () => {
    expect(ownPage().readAgain).toEqual({
      audienceId: A.uuid(1),
      handle: "nia.tests",
      platform: "tiktok",
      type: "personal",
      goalIntent: "grow",
      name: "@nia.tests",
    });
    expect(ownPage({ audience: A.own({ goal_intent: "sell" }) }).readAgain?.goalIntent).toBe("sell");
    expect(pageOf({ audience: A.other() }).readAgain).toEqual({
      audienceId: A.uuid(2),
      handle: "leo.makes",
      platform: "tiktok",
      type: "target",
      goalIntent: "grow",
      name: "@leo.makes",
    });
    expect(pageOf({ audience: A.described() }).readAgain).toBeNull();
    const handleless = A.own({ source_account_id: null, calibration: { source: "scrape" }, signature: A.signature({ handle: "" }) });
    expect(pageOf({ audience: handleless }).kind).toBe("own");
    expect(pageOf({ audience: handleless }).readAgain).toBeNull();
    const ig = A.account({ platform: "instagram" });
    expect(pageOf({ audience: A.own({ platform: "instagram" }), accounts: [ig] }).readAgain).toEqual({
      audienceId: A.uuid(1),
      handle: "nia.tests",
      platform: "instagram",
      type: "personal",
      goalIntent: "grow",
      name: "@nia.tests",
    });
    const yt = A.account({ platform: "youtube" });
    expect(pageOf({ audience: A.own({ platform: "youtube" }), accounts: [yt] }).readAgain).toBeNull();
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/build-request.test.ts src/lib/audience-next/__tests__/audience-model.test.ts`
Expected: FAIL — `does not provide an export named 'defaultOwnPlatform'`; in audience-model `expected { audienceId: …, handle: 'nia.tests', … } to deeply equal { …, platform: 'tiktok', … }`.

- [ ] **Step 3: Write minimal implementation**

(a) Replace `src/lib/audience-next/build-request.ts` with:

```ts
/**
 * build-request.ts — what `/audience/new` and Read again send to `POST /api/audiences/calibrate`.
 *
 * Pure. Three doors: your own TikTok or Instagram account (`personal`), another creator's TikTok account
 * (`target`; Instagram comes with follow, spec 2026-12-07 PR3), or a description (`target` on the `custom`
 * platform, read as a niche). A door and its field make a request, or none when the field could not be read: the
 * screen then sends nothing. The route takes a handle of at most 50 characters, a name of 1 to 80 and a
 * description of at most 500, so nothing made here is one it would refuse.
 */
import type { GoalIntent } from "@/lib/audience/audience-types";
import { parseHandle, type VideoPlatform } from "@/lib/platform/video-link";
import { HANDLE_PATTERN } from "@/lib/posted/posted";
import { normalizeHandle } from "@/lib/schemas/competitor";

import type { AudiencePage } from "./audience-model";

export type NewDoor = "own" | "other" | "describe";

/** The platforms your own account can be read on, in the order the choice shows them: TikTok first. */
export const OWN_PLATFORMS: readonly VideoPlatform[] = ["tiktok", "instagram"];

export type BuildRequest =
  | { handle: string; type: "personal" | "target"; platform: VideoPlatform; goalIntent: GoalIntent; name: string; audienceId?: string }
  | { description: string; type: "target"; platform: "custom"; goalIntent: "grow"; name: string };

/** The longest description the route takes. */
export const DESCRIPTION_MAX = 500;

// A Map, not an object: an address can say `?door=constructor`, and an object would answer with what it inherits.
const DOORS: ReadonlyMap<string, NewDoor> = new Map([
  ["connect", "own"],
  ["handle", "other"],
  ["describe", "describe"],
]);

/**
 * The row an address chooses. The old addresses keep working: `?door=connect|handle|describe`, the connect
 * flow's `?source=account&handle=…` (your own account) and `?mode=general` (a description); anything else is
 * your own account.
 */
export function doorOf(p: { door?: string; source?: string; mode?: string }): NewDoor {
  const door = typeof p.door === "string" ? DOORS.get(p.door) : undefined;
  if (door) return door;
  if (p.source === "account") return "own";
  if (p.mode === "general") return "describe";
  return "own";
}

/** A name from a description: its first words, on one line (the old screen's rule, `audience-create.tsx`). */
export function nameFromDescription(description: string): string {
  const trimmed = description.trim().replace(/\s+/g, " ");
  if (trimmed.length <= 60) return trimmed;
  const cut = trimmed.slice(0, 60);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 20 ? cut.slice(0, lastSpace) : cut).trim();
}

/**
 * The platform your own account's field is read on: a pasted link names its own (an instagram.com link is read
 * on Instagram whatever is chosen), else the one chosen.
 */
export function ownPlatformOf(field: string, chosen: VideoPlatform): VideoPlatform {
  return parseHandle(field, chosen)?.platform ?? chosen;
}

/** Where your own account's choice starts: the platform of your connected account (the list comes primary first), else TikTok. */
export function defaultOwnPlatform(accounts: readonly { platform: string }[]): VideoPlatform {
  const found = accounts.find((a) => a.platform === "tiktok" || a.platform === "instagram");
  return found?.platform === "instagram" ? "instagram" : "tiktok";
}

/** A TikTok handle by the door's rule: typed with its "@" or pasted as a TikTok link, read lower case. */
function tiktokHandleOf(field: string): string | null {
  const handle = normalizeHandle(field);
  return HANDLE_PATTERN.test(handle) ? handle : null;
}

/**
 * The request a door and its field make, or null. Your own account is read on `platform` (or on the platform a
 * pasted link names): an Instagram handle by Instagram's rule (`parseHandle`), a TikTok handle by the door's rule
 * as before. Another creator is read on TikTok. A description is read with its spaces collapsed and must keep 1
 * to 500 characters.
 */
export function buildRequestOf(door: NewDoor, field: string, platform: VideoPlatform = "tiktok"): BuildRequest | null {
  if (door === "describe") {
    const description = field.replace(/\s+/g, " ").trim();
    if (description.length === 0 || description.length > DESCRIPTION_MAX) return null;
    return { description, type: "target", platform: "custom", goalIntent: "grow", name: nameFromDescription(description) };
  }
  if (door === "other") {
    const handle = tiktokHandleOf(field);
    return handle === null ? null : { handle, type: "target", platform: "tiktok", goalIntent: "grow", name: `@${handle}` };
  }
  const on = ownPlatformOf(field, platform);
  const handle = on === "instagram" ? (parseHandle(field, "instagram")?.handle ?? null) : tiktokHandleOf(field);
  return handle === null ? null : { handle, type: "personal", platform: on, goalIntent: "grow", name: `@${handle}` };
}

/** Read again: the audience's account read once more, on its own platform, into the same audience (`audienceId`). */
export function readAgainRequestOf(r: NonNullable<AudiencePage["readAgain"]>): BuildRequest {
  return { handle: r.handle, type: r.type, platform: r.platform, goalIntent: r.goalIntent, name: r.name, audienceId: r.audienceId };
}
```

(b) `src/lib/audience-next/audience-model.ts`:

After line 18 `import { ARCHETYPES, type Archetype } from "@/lib/engine/wave3/persona-registry";` add:

```ts
import type { VideoPlatform } from "@/lib/platform/video-link";
```

Line 104, before:

```ts
  readAgain: { audienceId: string; handle: string; type: "personal" | "target"; goalIntent: GoalIntent; name: string } | null;
```

after:

```ts
  readAgain: { audienceId: string; handle: string; platform: VideoPlatform; type: "personal" | "target"; goalIntent: GoalIntent; name: string } | null;
```

After line 525 `  const written = writtenReadOf(a);` add:

```ts
  // Read again reads the account on its own platform: TikTok or Instagram (spec 2026-12-07 §2-A). YouTube has no read.
  const readPlatform: VideoPlatform | null = platform === "tiktok" || platform === "instagram" ? platform : null;
```

Lines 553-558, before:

```ts
    // Not for the creator's own audience with no account behind it: they disconnected it, and a read of a
    // personal audience connects its account again.
    readAgain:
      kind !== "described" && handle !== null && platform === "tiktok" && (kind === "other" || account !== undefined)
        ? { audienceId: a.id, handle, type: a.type === "personal" ? "personal" : "target", goalIntent: goal, name }
        : null,
```

after:

```ts
    // Not for the creator's own audience with no account behind it: they disconnected it, and a read of a
    // personal audience connects its account again.
    readAgain:
      kind !== "described" && handle !== null && readPlatform !== null && (kind === "other" || account !== undefined)
        ? { audienceId: a.id, handle, platform: readPlatform, type: a.type === "personal" ? "personal" : "target", goalIntent: goal, name }
        : null,
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/ "src/app/(app)/dev/audience/__tests__/" src/lib/onboarding/`
Expected: PASS — the whole `audience-next` lib folder (`purity.test.ts` included: `@/lib/platform/video-link` is a pure import), the dev audience fixtures, and onboarding (`firstBuildRequestOf` / `takeFirstBuild` call `buildRequestOf("own", handle)`, still TikTok by default).
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/audience-next/build-request.ts src/lib/audience-next/audience-model.ts src/lib/audience-next/__tests__/build-request.test.ts src/lib/audience-next/__tests__/audience-model.test.ts
git commit -m "feat(audience-next): own-account build requests on TikTok or Instagram

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 27: `/audience/new` — the TikTok / Instagram choice for your own account

Spec §2-A: the new-look "own account" door gets two `chip.tsx` chips, TikTok first; the default is the platform of the
user's connected account if any, else TikTok; the handle field is validated by `parseHandle` (Task 26); copy "Your
TikTok or Instagram account". "Another creator" and "Describe them" show no chips. New look only (`NEW_LOOK_ENABLED`
branch); the legacy `AudienceCreate` is not touched.

Design rules (CLAUDE.md): chips from `src/components/ui/chip.tsx` (selected = `bg-action`, the neutral ink fill; never
the accent); no new shadow utilities. A pasted link of the other platform moves the shown chip (`ownPlatformOf`), so
the chip never disagrees with the request.

Copy. Spec string: `doorOwn` "Your TikTok or Instagram account". Three strings the spec does not give (see Open
questions): field label "Your Instagram handle" (Instagram chosen), the chip group's accessible name "Where you post",
and the footnote "YouTube can't be read into an audience yet." (was "Instagram and YouTube can't be read into an
audience yet.", now untrue; key renamed `onlyTikTok` → `noYouTube`).

**Files:**
- Modify: `src/lib/audience-next/audience-words.ts:56` (`doorOwn`), `:65` (`ownField` + two new), `:70` (`onlyTikTok` → `noYouTube`)
- Modify: `src/components/audience-next/new-audience-screen.tsx:1-197` (imports, header drawing, props, `Platforms`, body)
- Modify: `src/components/audience-next/new-audience-next.tsx:12` (import), `:86-96` (props), `:150-152` (state), `:226-232` (screen props)
- Modify: `src/app/(app)/audience/new/page.tsx:9-15` (imports), `:41-51` (new-look branch), end of file (new `ownPlatform()`)
- Modify: `src/app/(app)/dev/audience/dev-new-audience.tsx:3-9` (imports), `:59-70` (the screen's props) — it renders `NewAudienceScreen`, whose props become required
- Test: `src/lib/audience-next/__tests__/audience-words.test.ts`, `src/components/audience-next/__tests__/new-audience-screen.test.tsx`, `src/components/audience-next/__tests__/new-audience-next.test.tsx`, `src/app/(app)/audience/new/__tests__/page.test.ts`

**Interfaces:**
- Consumes: `buildRequestOf(door, field, platform?)`, `ownPlatformOf`, `defaultOwnPlatform`, `OWN_PLATFORMS` (Task 26); `PLATFORM_LABEL`, `VideoPlatform` (Part A); `Chip` (`src/components/ui/chip.tsx`); `listConnectedAccounts(supabase, userId)` (`src/lib/connected-accounts/connected-accounts-repo.ts:58`, primary first).
- Produces: `NewAudienceScreenProps.platform: VideoPlatform` and `onPlatform(platform: VideoPlatform): void` (required); `NewAudienceNext` prop `initialPlatform?: VideoPlatform` (default `"tiktok"`); `AUDIENCE_STRINGS.ownFieldInstagram`, `.ownPlatform`, `.noYouTube`.

- [ ] **Step 1: Write the failing test**

(a) `src/lib/audience-next/__tests__/audience-words.test.ts`, in `TABLE`: change `doorOwn: "Your TikTok account",` to
`doorOwn: "Your TikTok or Instagram account",`; after `ownField: "Your TikTok handle",` add
`ownFieldInstagram: "Your Instagram handle",` and `ownPlatform: "Where you post",`; replace
`onlyTikTok: "Instagram and YouTube can't be read into an audience yet.",` with
`noYouTube: "YouTube can't be read into an audience yet.",`.

(b) `src/components/audience-next/__tests__/new-audience-screen.test.tsx`:

Line 9: `import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";`
After line 19 add: `import type { VideoPlatform } from "@/lib/platform/video-link";`

Replace `Form` and `show` (lines 30-41) with:

```tsx
/** The screen with its door, field and platform held as a container would hold them. */
function Form({
  initialDoor = "own",
  initialField = "",
  initialPlatform = "tiktok",
  onSubmit,
}: {
  initialDoor?: NewDoor;
  initialField?: string;
  initialPlatform?: VideoPlatform;
  onSubmit(r: BuildRequest): void;
}) {
  const [door, setDoor] = useState<NewDoor>(initialDoor);
  const [field, setField] = useState(initialField);
  const [platform, setPlatform] = useState<VideoPlatform>(initialPlatform);
  return (
    <NewAudienceScreen
      door={door}
      field={field}
      platform={platform}
      onDoor={setDoor}
      onField={setField}
      onPlatform={setPlatform}
      onSubmit={onSubmit}
    />
  );
}

function show(props: { initialDoor?: NewDoor; initialField?: string; initialPlatform?: VideoPlatform } = {}) {
  const onSubmit = vi.fn();
  const view = render(<Form {...props} onSubmit={onSubmit} />);
  return { ...view, onSubmit };
}
```

In the test "About two minutes. Free.; TikTok only, and Connect them on You" replace
`expect(screen.getByText(S.onlyTikTok, { exact: false })).toBeInTheDocument();` with
`expect(screen.getByText(S.noYouTube, { exact: false })).toBeInTheDocument();`.

In "building replaces the form in place", add `platform="tiktok" onPlatform={vi.fn()}` to the rendered `NewAudienceScreen`.

Append:

```tsx
describe("NewAudienceScreen: your own account's platform (spec 2026-12-07 §2-A)", () => {
  const chips = () => within(screen.getByRole("group", { name: S.ownPlatform })).getAllByRole("button");

  it("two chips under your own account, TikTok first, the chosen one pressed", () => {
    show();
    expect(chips().map((c) => c.textContent)).toEqual(["TikTok", "Instagram"]);
    expect(screen.getByRole("button", { name: "TikTok" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Instagram" })).toHaveAttribute("aria-pressed", "false");
  });

  it("starts on the platform it is given", () => {
    show({ initialPlatform: "instagram" });
    expect(screen.getByRole("button", { name: "Instagram" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("textbox", { name: S.ownFieldInstagram })).toBeInTheDocument();
  });

  it("Instagram: the field asks for the Instagram handle, and Build hands out an Instagram request", () => {
    const { onSubmit } = show();
    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    fireEvent.change(screen.getByRole("textbox", { name: S.ownFieldInstagram }), { target: { value: "@Nia.Tests" } });
    fireEvent.click(build());
    expect(onSubmit).toHaveBeenCalledWith({
      handle: "nia.tests",
      type: "personal",
      platform: "instagram",
      goalIntent: "grow",
      name: "@nia.tests",
    });
  });

  it("an Instagram handle over 30 characters makes no request", () => {
    const { onSubmit } = show({ initialPlatform: "instagram" });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "a".repeat(31) } });
    expect(build()).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(build());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("a pasted instagram.com link reads on Instagram whatever is chosen, and its chip shows it", () => {
    const { onSubmit } = show();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "https://www.instagram.com/nia.tests/" } });
    expect(screen.getByRole("button", { name: "Instagram" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(build());
    expect(onSubmit).toHaveBeenCalledWith(buildRequestOf("own", "nia.tests", "instagram"));
  });

  it("no chips for another creator (TikTok in this release) or a description", () => {
    show({ initialDoor: "other" });
    expect(screen.queryByRole("group", { name: S.ownPlatform })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: S.doorDescribe }));
    expect(screen.queryByRole("group", { name: S.ownPlatform })).toBeNull();
  });

  it("the chosen chip is the neutral ink fill, never the accent", () => {
    show();
    const pressed = screen.getByRole("button", { name: "TikTok" });
    expect(pressed.className).toContain("bg-action");
    expect(pressed.className).not.toMatch(/accent|coral/);
  });

  it("the form with the chips is clean (axe)", async () => {
    const { container } = show({ initialPlatform: "instagram" });
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});
```

(c) `src/components/audience-next/__tests__/new-audience-next.test.tsx`:

After line 24 add `import type { VideoPlatform } from "@/lib/platform/video-link";`. Replace `show` (lines 106-116) with:

```tsx
function show(initialDoor: NewDoor = "own", prefill = "", inUse = false, initialPlatform: VideoPlatform = "tiktok") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <NewAudienceNext initialDoor={initialDoor} prefill={prefill} inUse={inUse} initialPlatform={initialPlatform} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}
```

In `describe("NewAudienceNext: the form", …)` add:

```tsx
  it("your own account on Instagram: the read is sent with platform instagram", async () => {
    show("own", "", false, "instagram");
    expect(screen.getByRole("button", { name: "Instagram" })).toHaveAttribute("aria-pressed", "true");
    type("@Nia.Tests");
    press();
    await settle();
    expect(calls.map((c) => c.key)).toEqual([CALIBRATE]);
    expect(calls[0]!.body).toEqual(buildRequestOf("own", "nia.tests", "instagram"));
  });

  it("the chips change the platform the read is sent on", async () => {
    show("own");
    fireEvent.click(screen.getByRole("button", { name: "Instagram" }));
    type("nia.tests");
    press();
    await settle();
    expect(calls[0]!.body).toMatchObject({ platform: "instagram", handle: "nia.tests" });
  });
```

(d) `src/app/(app)/audience/new/__tests__/page.test.ts`:

After line 25 (`});` closing `beforeEach`) add:

```ts
let connected: Array<{ platform: string; is_primary: boolean }>;
let connectedFails: boolean;
const listConnectedAccounts = vi.fn(async () => {
  if (connectedFails) throw new Error("connection reset");
  return connected;
});
beforeEach(() => {
  connected = [];
  connectedFails = false;
  listConnectedAccounts.mockClear();
});
```

In `load()`, after the `resolve-user-audience` doMock add:

```ts
  vi.doMock("@/lib/connected-accounts/connected-accounts-repo", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/connected-accounts/connected-accounts-repo")>()),
    listConnectedAccounts,
  }));
```

In `afterEach` add `vi.doUnmock("@/lib/connected-accounts/connected-accounts-repo");`. In the `Element` type's props add
`initialPlatform?: unknown;`. In the flag-off test "reads nothing" add
`expect(listConnectedAccounts).not.toHaveBeenCalled();`. In `describe("/audience/new, flag on: the new page", …)` add:

```ts
  it.each([
    [[], "tiktok"],
    [[{ platform: "instagram", is_primary: true }], "instagram"],
    [[{ platform: "tiktok", is_primary: true }, { platform: "instagram", is_primary: false }], "tiktok"],
    [[{ platform: "youtube", is_primary: true }, { platform: "instagram", is_primary: false }], "instagram"],
  ] as const)("connected %j: your own account starts on %s", async (accounts, platform) => {
    connected = accounts.map((a) => ({ ...a }));
    const { Page } = await load(true);
    expect(((await Page(search())) as Element).props).toMatchObject({ initialPlatform: platform });
    expect(listConnectedAccounts).toHaveBeenCalledWith(expect.anything(), "u-1");
  });

  it.each([
    ["signed out", () => {
      user = null;
    }],
    ["the read fails", () => {
      connectedFails = true;
    }],
  ] as const)("%s: TikTok", async (_case, given) => {
    connected = [{ platform: "instagram", is_primary: true }];
    given();
    const { Page } = await load(true);
    expect(((await Page(search())) as Element).props).toMatchObject({ initialPlatform: "tiktok" });
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/audience-words.test.ts src/components/audience-next/__tests__/new-audience-screen.test.tsx src/components/audience-next/__tests__/new-audience-next.test.tsx "src/app/(app)/audience/new/__tests__/page.test.ts"`
Expected: FAIL — `expected { …, doorOwn: 'Your TikTok account', … } to deeply equal { …, doorOwn: 'Your TikTok or Instagram account', … }`; `Unable to find an accessible element with the role "group" and name "Where you post"`; page test `expected { initialDoor: 'own', … } to match object { initialPlatform: 'tiktok' }`.

- [ ] **Step 3: Write minimal implementation**

(a) `src/lib/audience-next/audience-words.ts`: line 56 `  doorOwn: "Your TikTok account",` → `  doorOwn: "Your TikTok or Instagram account",`.
After line 65 `  ownField: "Your TikTok handle",` add:

```ts
  ownFieldInstagram: "Your Instagram handle",
  // The two chips' group, for a screen reader (spec 2026-12-07 §2-A: TikTok / Instagram under your own account).
  ownPlatform: "Where you post",
```

Line 70 `  onlyTikTok: "Instagram and YouTube can't be read into an audience yet.",` →
`  noYouTube: "YouTube can't be read into an audience yet.",`

(b) `src/components/audience-next/new-audience-screen.tsx`:

Imports (lines 9-13), before:

```tsx
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import { buildRequestOf, DESCRIPTION_MAX, type BuildRequest, type NewDoor } from "@/lib/audience-next/build-request";
```

after:

```tsx
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { IconButton } from "@/components/ui/icon-button";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import {
  buildRequestOf,
  DESCRIPTION_MAX,
  OWN_PLATFORMS,
  ownPlatformOf,
  type BuildRequest,
  type NewDoor,
} from "@/lib/audience-next/build-request";
import { PLATFORM_LABEL, type VideoPlatform } from "@/lib/platform/video-link";
```

Header drawing (lines 20-28), before:

```tsx
 *   ‹  New audience                         desk only: the phone has the shell's Back and title
 *   ( ) Your TikTok account                 one card of three native radio rows
 *       Built from your own videos
 *   ( ) Another creator / ( ) Describe them
 *   [ @yourhandle ]                         the one field: a handle, or three lines of description
 *   [ Build audience ]                      the ink button: a press with no request sends nothing
 *   About two minutes. Free.
 *   Instagram and YouTube can't be read …   TikTok only, quietly, and where the others connect
```

after:

```tsx
 *   ‹  New audience                         desk only: the phone has the shell's Back and title
 *   ( ) Your TikTok or Instagram account    one card of three native radio rows
 *       Built from your own videos
 *   ( ) Another creator / ( ) Describe them
 *   [TikTok] [Instagram]                    your own account only: two chips, the chosen one in ink
 *   [ @yourhandle ]                         the one field: a handle, or three lines of description
 *   [ Build audience ]                      the ink button: a press with no request sends nothing
 *   About two minutes. Free.
 *   YouTube can't be read into an …         quietly, and where it connects
```

Props (lines 32-43), before:

```tsx
export interface NewAudienceScreenProps {
  door: NewDoor;
  field: string;
  onDoor(door: NewDoor): void;
  onField(value: string): void;
```

after:

```tsx
export interface NewAudienceScreenProps {
  door: NewDoor;
  field: string;
  /** Your own account's platform as chosen; a pasted link of the other platform outweighs it (`ownPlatformOf`). */
  platform: VideoPlatform;
  onDoor(door: NewDoor): void;
  onField(value: string): void;
  onPlatform(platform: VideoPlatform): void;
```

After the `Doors` component (ends line 132) add:

```tsx
/** Your own account's platform: two chips, TikTok first; the chosen one takes the ink fill (never the accent). */
function Platforms({ shown, onPlatform }: { shown: VideoPlatform; onPlatform(platform: VideoPlatform): void }) {
  return (
    <div role="group" aria-label={S.ownPlatform} className="flex gap-2 px-1">
      {OWN_PLATFORMS.map((p) => (
        <Chip key={p} selected={shown === p} onClick={() => onPlatform(p)}>
          {PLATFORM_LABEL[p]}
        </Chip>
      ))}
    </div>
  );
}
```

`NewAudienceScreen` (lines 134-135), before:

```tsx
export function NewAudienceScreen({ door, field, onDoor, onField, onSubmit, fieldRef, building }: NewAudienceScreenProps) {
  const request = buildRequestOf(door, field);
```

after:

```tsx
export function NewAudienceScreen({
  door,
  field,
  platform,
  onDoor,
  onField,
  onPlatform,
  onSubmit,
  fieldRef,
  building,
}: NewAudienceScreenProps) {
  const request = buildRequestOf(door, field, platform);
  // The chip that shows: a pasted link names its own platform, else the one chosen — never one the request disagrees with.
  const shown = ownPlatformOf(field, platform);
```

Line 147, before: `        <Doors door={door} onDoor={onDoor} />` — after:

```tsx
        <Doors door={door} onDoor={onDoor} />
        {door === "own" && <Platforms shown={shown} onPlatform={onPlatform} />}
```

Line 167, before: `            aria-label={door === "own" ? S.ownField : S.otherField}` — after:

```tsx
            aria-label={door === "own" ? (shown === "instagram" ? S.ownFieldInstagram : S.ownField) : S.otherField}
```

Line 189, before: `          {S.onlyTikTok}{" "}` — after: `          {S.noYouTube}{" "}`

(c) `src/components/audience-next/new-audience-next.tsx`:

After line 12 add `import type { VideoPlatform } from "@/lib/platform/video-link";`.

Lines 86-96, before:

```tsx
export function NewAudienceNext({
  initialDoor,
  prefill,
  inUse,
  guided = false,
}: {
  initialDoor: NewDoor;
  prefill: string;
  inUse: boolean;
  guided?: boolean;
}) {
```

after:

```tsx
export function NewAudienceNext({
  initialDoor,
  prefill,
  inUse,
  initialPlatform = "tiktok",
  guided = false,
}: {
  initialDoor: NewDoor;
  prefill: string;
  inUse: boolean;
  /** Where your own account's choice starts: the platform of your connected account (the page reads it), else TikTok. */
  initialPlatform?: VideoPlatform;
  guided?: boolean;
}) {
```

After line 151 `  const [handle, setHandle] = useState(prefill);` add:

```tsx
  const [platform, setPlatform] = useState<VideoPlatform>(initialPlatform);
```

Lines 226-231, before:

```tsx
    <NewAudienceScreen
      door={door}
      field={field}
      onDoor={setDoor}
      onField={setField}
```

after:

```tsx
    <NewAudienceScreen
      door={door}
      field={field}
      platform={platform}
      onDoor={setDoor}
      onField={setField}
      onPlatform={setPlatform}
```

(d) `src/app/(app)/audience/new/page.tsx`:

After line 13 `import { doorOf } from "@/lib/audience-next/build-request";` — replace that line with:

```tsx
import { defaultOwnPlatform, doorOf } from "@/lib/audience-next/build-request";
import { listConnectedAccounts } from "@/lib/connected-accounts/connected-accounts-repo";
import type { VideoPlatform } from "@/lib/platform/video-link";
```

Lines 41-51, before:

```tsx
  if (NEW_LOOK_ENABLED) {
    return (
      <NewAudienceNext
        initialDoor={doorOf(sp)}
        prefill={typeof sp.handle === "string" ? sp.handle : ""}
        inUse={await audienceInUse()}
        guided={sp.guide === "1"}
      />
    );
  }
```

after:

```tsx
  if (NEW_LOOK_ENABLED) {
    const [inUse, initialPlatform] = await Promise.all([audienceInUse(), ownPlatform()]);
    return (
      <NewAudienceNext
        initialDoor={doorOf(sp)}
        prefill={typeof sp.handle === "string" ? sp.handle : ""}
        inUse={inUse}
        initialPlatform={initialPlatform}
        guided={sp.guide === "1"}
      />
    );
  }
```

At the end of the file add:

```tsx
/**
 * The new look's page: where your own account's choice starts — the platform of your connected account (the
 * primary first), else TikTok (spec 2026-12-07 §2-A). Signed out, or a read that fails: TikTok.
 */
async function ownPlatform(): Promise<VideoPlatform> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return "tiktok";
    return defaultOwnPlatform(await listConnectedAccounts(supabase, user.id));
  } catch {
    return "tiktok";
  }
}
```

(e) `src/app/(app)/dev/audience/dev-new-audience.tsx`: after line 9 add
`import type { VideoPlatform } from "@/lib/platform/video-link";`; after line 61 `  const [handle, setHandle] = useState("");`
add `  const [platform, setPlatform] = useState<VideoPlatform>("tiktok");`; in the `<NewAudienceScreen` props (lines 70-75)
add `platform={platform}` after `field=…` and `onPlatform={setPlatform}` after `onField=…`.

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/audience-next/__tests__/ src/components/audience-next/__tests__/ "src/app/(app)/audience/new/__tests__/" "src/app/(app)/dev/audience/__tests__/"`
Expected: PASS (the purity test included: the screen imports no server read; the words scan finds none of its banned words in "Where you post").
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 6: Verify in a browser on a prod build (phone 390, desk 1440)**

Nothing here costs money: the script never presses Build audience. Read `CLAUDE.md` "Playwright screenshots hang here"
and memory `signed-in-verification-recipe.md` first.

1. Preconditions: `node_modules` installed in this worktree (`pnpm install --prefer-offline`, then
   `git checkout -- pnpm-lock.yaml` if it rewrote it); port free: `lsof -nP -iTCP:3007 -sTCP:LISTEN` prints nothing.
2. Build and start (env sourced from the trunk, never copied):

```bash
set -a; . ~/virtuna-v1.1/.env.local; set +a
export NEXT_PUBLIC_NEW_LOOK=true
node node_modules/next/dist/bin/next build
node node_modules/next/dist/bin/next start -p 3007   # run in the background
```

   If the build fails with "next/font/google queries have exactly one entry": `rm -rf .next` and build again.
3. In your session scratchpad (`export SCRATCH=<its absolute path>` and `export WORKTREE=$(pwd)`), write
   `$SCRATCH/audience-new-check.mjs`:

```js
// /audience/new's platform choice on a prod build, phone 390 and desk 1440. Never presses Build audience.
const { chromium } = await import(`${process.env.WORKTREE}/node_modules/@playwright/test/index.mjs`);
const BASE = "http://localhost:3007";
const OUT = process.env.SCRATCH;
const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anon, E2E_USER_EMAIL: email, E2E_USER_PASSWORD: password } = process.env;

// A session for the e2e user, stored the way @supabase/ssr stores it.
const auth = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: anon, Authorization: `Bearer ${anon}`, "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
});
if (!auth.ok) throw new Error(`sign-in failed: HTTP ${auth.status}`);
const value = "base64-" + Buffer.from(JSON.stringify(await auth.json())).toString("base64url");
if (value.length > 3180) throw new Error("the session cookie needs chunking (.0/.1): extend this script");
const cookie = { name: `sb-${new URL(url).hostname.split(".")[0]}-auth-token`, value, domain: "localhost", path: "/", secure: false, sameSite: "Lax" };

const browser = await chromium.launch();
const report = [];
for (const [name, viewport, mobile] of [["phone", { width: 390, height: 844 }, true], ["desk", { width: 1440, height: 900 }, false]]) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  await context.addCookies([cookie]);
  const page = await context.newPage();
  await page.goto(`${BASE}/audience/new`, { waitUntil: "domcontentloaded" });
  const form = page.getByTestId("new-audience");
  await form.waitFor({ timeout: 30_000 });
  const group = page.getByRole("group", { name: "Where you post" });
  const build = page.getByRole("button", { name: "Build audience" });
  const pressed = () => group.locator('button[aria-pressed="true"]').textContent();
  const shot = (step) => form.screenshot({ path: `${OUT}/audience-new-${name}-${step}.png`, animations: "disabled", caret: "hide" });
  const r = { name };
  r.ownDoorChecked = await page.getByRole("radio", { name: "Your TikTok or Instagram account" }).isChecked();
  r.chips = await group.getByRole("button").allTextContents();
  r.startsOn = await pressed();
  r.chipFill = await group.locator('button[aria-pressed="true"]').evaluate((el) => getComputedStyle(el).backgroundColor);
  r.buildFill = await build.evaluate((el) => getComputedStyle(el).backgroundColor);
  r.chipRowRight = await group.evaluate((el) => Math.round(el.getBoundingClientRect().right));
  r.viewportWidth = viewport.width;
  await shot("1-default");
  await group.getByRole("button", { name: "Instagram" }).click();
  r.fieldOnInstagram = await page.getByRole("textbox").getAttribute("aria-label");
  await page.getByRole("textbox").fill("@zachking");
  r.buildReadyOnInstagram = (await build.getAttribute("aria-disabled")) === null;
  await shot("2-instagram");
  await page.getByRole("textbox").fill("a".repeat(31));
  r.buildRefuses31 = (await build.getAttribute("aria-disabled")) === "true";
  await group.getByRole("button", { name: "TikTok" }).click();
  await page.getByRole("textbox").fill("https://www.instagram.com/zachking/");
  r.linkMovesChip = await pressed();
  await page.getByRole("radio", { name: "Another creator" }).check();
  r.chipsOnOther = await page.getByRole("group", { name: "Where you post" }).count();
  r.footnote = await page.getByText("YouTube can't be read into an audience yet.").count();
  await shot("3-other");
  report.push(r);
  await context.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 2));
```

4. Run it with the e2e credentials from memory `e2e-auth-state-is-dead.md` inline (never write them into a tracked file):
   `E2E_USER_EMAIL=… E2E_USER_PASSWORD=… node $SCRATCH/audience-new-check.mjs` (the trunk env is already sourced).
5. Pass, per viewport: `ownDoorChecked` true; `chips` `["TikTok","Instagram"]`; `startsOn` = the platform of the e2e
   account's connected account, "TikTok" if it has none (check: `select platform, is_primary from connected_accounts where
   user_id = '<e2e user id>' order by is_primary desc, created_at`); `chipFill === buildFill` and neither is
   `rgb(255, 99, 99)` (ink, never the accent); `chipRowRight <= viewportWidth`; `fieldOnInstagram` "Your Instagram
   handle"; `buildReadyOnInstagram` true; `buildRefuses31` true; `linkMovesChip` "Instagram"; `chipsOnOther` 0;
   `footnote` 1.
6. Look at the six screenshots (`audience-new-{phone,desk}-{1-default,2-instagram,3-other}.png`), and say what you saw:
   the chips sit between the door card and the field, in one row, left edge in line with the field's text; the pressed
   chip is the ink fill, the other a white chip on its hairline; "Your TikTok or Instagram account" wraps no worse than
   two lines at 390; the field's label/placeholder reads correctly; no colour accent anywhere on the screen; the desk
   column is the 560 column centred under the title row.
7. Stop the server: `lsof -nP -iTCP:3007 -sTCP:LISTEN` → read the PID's `ps -p <pid> -o command=` (it must be `next start`)
   → `kill <pid>`. Never `lsof -ti:3007 | xargs kill` (it kills clients too).

If any check fails, fix the code, re-run Step 4, then this step. Report the JSON and what the screenshots showed.

- [ ] **Step 7: Commit**

```bash
git add src/lib/audience-next/audience-words.ts src/components/audience-next/new-audience-screen.tsx src/components/audience-next/new-audience-next.tsx "src/app/(app)/audience/new/page.tsx" "src/app/(app)/dev/audience/dev-new-audience.tsx" src/lib/audience-next/__tests__/audience-words.test.ts src/components/audience-next/__tests__/new-audience-screen.test.tsx src/components/audience-next/__tests__/new-audience-next.test.tsx "src/app/(app)/audience/new/__tests__/page.test.ts"
git commit -m "feat(audience-next): TikTok / Instagram choice for your own account on /audience/new

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 28: Account read reads an Instagram account with the reel bundle

Spec §2-A "Account read". Today `generateAccountRead` runs TikTok's `scrapeProfile` + `scrapeVideos(handle, 30)` whatever
the account (`account-read.ts:438,450`), and the route resolves the handle from the personal audience but not its
platform (`route.ts:112-122`). After this task the route passes the personal audience's platform, and an Instagram
account is read with ONE `scrapeProfileBundle(handle, 30, onPartial, { platform: "instagram" })` (profile + reels in
parallel, Part A). TikTok keeps its two scrapes byte for byte. 30 reels matches TikTok's 30-post read (~$0.08 per
Instagram read on the free tier; depth settled 2026-12-07). The two loading rows close as the bundle reports: the profile row
when the profile lands (`onPartial`), the posts row when the reels are in.

**Files:**
- Modify: `src/lib/account-read/account-read.ts:30-31` (imports), `:64` (constant after it), `:154-168` (`AccountReadDeps`), `:232-236` (`AccountScrapeProvider`), `:435-456` (scrape block), plus a new `readInstagram` helper above `generateAccountRead`
- Modify: `src/app/api/account-read/route.ts:40` (import, after the one Part A's Task 4 added), `:113-123` (handle + platform), `:169-176` (call) — line numbers after Part A's Task 4
- Test: `src/lib/account-read/__tests__/account-read.test.ts`, `src/app/api/account-read/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `ScrapingProvider.scrapeProfileBundle(handle, limit?, onPartial?: ScrapePartial, opts?: { downloadVideos?: boolean; platform?: VideoPlatform })` (Part A, Task 8; Instagram → `scrapeInstagramBundle`, pinned reels removed, `subCoverage: "none"`); `ScrapePartial` from `@/lib/scraping/types` (Part A, Task 7); `VideoPlatform` (Part A, Task 1).
- Produces: `AccountReadDeps.platform?: VideoPlatform`; `AccountScrapeProvider.scrapeProfileBundle?(…)`.

- [ ] **Step 1: Write the failing test**

(a) `src/lib/account-read/__tests__/account-read.test.ts`: change the scraping-types import (line 26) to

```ts
import type { ProfileBundle, ProfileData, VideoData } from "@/lib/scraping/types";
import type { VideoPlatform } from "@/lib/platform/video-link";
```

and append:

```ts
// ─── Instagram (spec 2026-12-07 §2-A) ────────────────────────────────────────

const IG_PROFILE = makeProfile({
  handle: "zachking",
  displayName: "Zach King",
  avatarUrl: "https://scontent-fco2-1.cdninstagram.com/v/t51.2885-19/zachking.jpg",
  followerCount: 34_000_000,
  heartCount: 0,
});

function makeReels(n: number): VideoData[] {
  return Array.from({ length: n }, (_, i) =>
    makeVideo({
      platformVideoId: `DgReel${String(i).padStart(3, "0")}`,
      videoUrl: `https://www.instagram.com/reel/DgReel${String(i).padStart(3, "0")}/`,
      caption: i % 2 === 0 ? "How I made this trick" : "Is it too soon for Christmas?",
      views: 1_000_000 + i * 10_000,
      shares: null,
      saves: null,
      durationSeconds: i % 2 === 0 ? 19 : 41,
      coverUrl: `https://scontent-fco2-1.cdninstagram.com/v/t51/DgReel${i}.jpg`,
    }),
  );
}

/** A provider whose TikTok scrapes refuse to run: an Instagram read must use the bundle alone. */
function makeInstagramProvider(opts: { profile?: ProfileData; videos?: VideoData[]; throws?: boolean } = {}) {
  const bundleCalls: Array<{ handle: string; limit?: number; opts?: { platform?: VideoPlatform } }> = [];
  const provider = {
    async scrapeProfile(): Promise<ProfileData> {
      throw new Error("the TikTok profile scrape ran for an Instagram account");
    },
    async scrapeVideos(): Promise<VideoData[]> {
      throw new Error("the TikTok video scrape ran for an Instagram account");
    },
    async scrapeProfileBundle(
      handle: string,
      limit?: number,
      onPartial?: (p: { profile: ProfileData | null; videos: VideoData[] }) => void,
      o?: { platform?: VideoPlatform },
    ): Promise<ProfileBundle> {
      bundleCalls.push({ handle, limit, opts: o });
      if (opts.throws) throw new Error("[apify:not_found_or_private] no reels");
      const profile = opts.profile ?? IG_PROFILE;
      onPartial?.({ profile, videos: [] });
      return { profile, videos: opts.videos ?? makeReels(12), subCoverage: "none" };
    },
  };
  return { provider, bundleCalls };
}

describe("generateAccountRead — an Instagram account", () => {
  it("is read with ONE bundle of 30 reels on Instagram, never TikTok's two scrapes", async () => {
    const { provider, bundleCalls } = makeInstagramProvider();
    const result = await generateAccountRead("zachking", "u1", { ...RICH_DEPS(), platform: "instagram" }, provider);

    expect(bundleCalls).toEqual([{ handle: "zachking", limit: 30, opts: { platform: "instagram" } }]);
    expect("patterns" in result).toBe(true);
    const read = result as Extract<AccountReadResult, { patterns: unknown }>;
    expect(read.profile).toMatchObject({ handle: "zachking", displayName: "Zach King", followerCount: 34_000_000 });
    expect(read.analyzedVideos).toHaveLength(12);
    expect(read.analyzedVideos.every((v) => v.videoUrl.startsWith("https://www.instagram.com/reel/"))).toBe(true);
    expect(read.patterns.recurringHooks.length).toBeGreaterThan(0);
  });

  it("closes the profile row when the profile lands, then the posts row", async () => {
    const { provider } = makeInstagramProvider();
    const stages: string[] = [];
    const evidence: Array<{ step?: string }> = [];
    await generateAccountRead(
      "zachking",
      "u1",
      {
        ...RICH_DEPS(),
        platform: "instagram",
        onStage: (name, status) => stages.push(`${name}:${status}`),
        onEvidence: (e) => evidence.push(e as { step?: string }),
      },
      provider,
    );
    const [profileRow, postsRow] = ACCOUNT_READ_PLAN;
    expect(stages).toEqual([`${profileRow}:active`, `${postsRow}:active`, `${profileRow}:done`, `${postsRow}:done`]);
    expect(evidence.map((e) => e.step)).toEqual([profileRow, postsRow]);
  });

  it("a thin Instagram account is thin (P7 rule)", async () => {
    const { provider } = makeInstagramProvider({ profile: makeProfile({ followerCount: 0 }), videos: makeReels(3) });
    expect(await generateAccountRead("zachking", "u1", { ...RICH_DEPS(), platform: "instagram" }, provider)).toEqual({
      fallback: "thin",
    });
  });

  it("an Instagram read that fails is scrape_failed, with the error's own words", async () => {
    const { provider } = makeInstagramProvider({ throws: true });
    expect(await generateAccountRead("zachking", "u1", { ...RICH_DEPS(), platform: "instagram" }, provider)).toEqual({
      error: "scrape_failed",
      message: "[apify:not_found_or_private] no reels",
    });
  });

  it("no platform: TikTok's two scrapes, and the bundle never runs", async () => {
    const tiktok = makeProvider({ profile: makeProfile(), videos: makeRichVideos() });
    const provider = {
      ...tiktok,
      async scrapeProfileBundle(): Promise<ProfileBundle> {
        throw new Error("the bundle ran for a TikTok account");
      },
    };
    const result = await generateAccountRead("creator", "u1", RICH_DEPS(), provider);
    expect("patterns" in result).toBe(true);
  });
});
```

(b) `src/app/api/account-read/__tests__/route.test.ts`: append:

```ts
describe("POST /api/account-read — the account is read on its own platform (spec 2026-12-07 §2-A)", () => {
  it("a personal audience with no platform on file is read on TikTok", async () => {
    await drain(await POST(req()));
    expect(mockGenerate.mock.calls[0]![2]).toMatchObject({ platform: "tiktok" });
  });

  it("an Instagram personal audience is read on Instagram", async () => {
    mockListAudiences.mockResolvedValue([{ ...PERSONAL_AUDIENCE, platform: "instagram" }]);
    await drain(await POST(req()));
    expect(mockGenerate.mock.calls[0]![0]).toBe("zachking");
    expect(mockGenerate.mock.calls[0]![2]).toMatchObject({ platform: "instagram" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/account-read/__tests__/account-read.test.ts src/app/api/account-read/__tests__/route.test.ts`
Expected: FAIL — `expected { error: 'scrape_failed', message: 'the TikTok profile scrape ran for an Instagram account' } …` (the lib runs TikTok's scrapes); the route test `expected { reconciliations: [], onStage: [Function], … } to match object { platform: 'tiktok' }`.

- [ ] **Step 3: Write minimal implementation**

(a) `src/lib/account-read/account-read.ts`, lines 30-31, before:

```ts
import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";
import type { ProfileData, VideoData } from "@/lib/scraping/types";
```

after:

```ts
import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";
import type { ProfileBundle, ProfileData, ScrapePartial, VideoData } from "@/lib/scraping/types";
import type { VideoPlatform } from "@/lib/platform/video-link";
```

After line 64 (`const SHORT_FORM_MAX_SECONDS = 30;`) add:

```ts
/**
 * The reels an Instagram read pulls: the same 30 TikTok's read pulls (`scrapeVideos(handle, 30)`), from the reel
 * bundle (~$0.08 on the free tier: $0.0026 a reel + the profile).
 */
const INSTAGRAM_READ_POSTS = 30;
```

In `AccountReadDeps` (lines 154-168), after the `onStage?` member (line 167) add:

```ts
  /**
   * The platform the creator's own account is on: their personal audience's (the route reads it). Instagram is
   * read with ONE reel bundle (`scrapeProfileBundle`, profile + reels); TikTok keeps its two scrapes. Absent: TikTok.
   */
  platform?: VideoPlatform;
```

Lines 232-236, before:

```ts
/** Minimal scraping surface — injectable for tests (mirrors calibration.ts). */
export interface AccountScrapeProvider {
  scrapeProfile(handle: string): Promise<ProfileData>;
  scrapeVideos(handle: string, limit?: number): Promise<VideoData[]>;
}
```

after:

```ts
/** Minimal scraping surface — injectable for tests (mirrors calibration.ts). */
export interface AccountScrapeProvider {
  scrapeProfile(handle: string): Promise<ProfileData>;
  scrapeVideos(handle: string, limit?: number): Promise<VideoData[]>;
  /** The Instagram read (`AccountReadDeps.platform`). Optional so a TikTok-only provider stays valid. */
  scrapeProfileBundle?(
    handle: string,
    limit?: number,
    onPartial?: ScrapePartial,
    opts?: { platform?: VideoPlatform },
  ): Promise<ProfileBundle>;
}
```

Above the `// ─── Main ───` banner (before line 391) add:

```ts
/**
 * The Instagram read: ONE reel bundle (Part A's `scrapeInstagramBundle`, the profile and reel actors in parallel)
 * instead of TikTok's two scrapes. The profile row closes the moment the bundle reports the profile; the posts row
 * when the reels are in. Evidence is emitted as for TikTok, each payload tagged with its own row.
 */
async function readInstagram(
  provider: AccountScrapeProvider,
  handle: string,
  deps: AccountReadDeps,
): Promise<[ProfileData, VideoData[]]> {
  if (!provider.scrapeProfileBundle) throw new Error("this provider cannot read Instagram (no scrapeProfileBundle)");
  let profileShown = false;
  const showProfile = (p: ProfileData) => {
    if (profileShown) return;
    profileShown = true;
    deps.onStage?.(ACCOUNT_READ_PLAN[0]!, 'done');
    emitEvidenceSafely(deps, () => withStep(buildProfileFrame(p), ACCOUNT_READ_PLAN[0]!));
  };
  const bundle = await provider.scrapeProfileBundle(
    handle,
    INSTAGRAM_READ_POSTS,
    ({ profile: p }) => {
      if (p) showProfile(p);
    },
    { platform: "instagram" },
  );
  showProfile(bundle.profile);
  deps.onStage?.(ACCOUNT_READ_PLAN[1]!, 'done');
  emitEvidenceSafely(deps, () => withStep(buildAccountPostFrames(bundle.videos), ACCOUNT_READ_PLAN[1]!));
  return [bundle.profile, bundle.videos];
}
```

The scrape block inside `generateAccountRead` (lines 435-456), before:

```ts
    deps.onStage?.(ACCOUNT_READ_PLAN[0]!, 'active');
    deps.onStage?.(ACCOUNT_READ_PLAN[1]!, 'active');

    const profileP = provider.scrapeProfile(handle).then((p) => {
```

… through …

```ts
    [profile, videos] = await Promise.all([profileP, videosP]);
  } catch (err) {
```

after (the TikTok lines move unchanged into the `else` branch):

```ts
    deps.onStage?.(ACCOUNT_READ_PLAN[0]!, 'active');
    deps.onStage?.(ACCOUNT_READ_PLAN[1]!, 'active');

    if (deps.platform === "instagram") {
      [profile, videos] = await readInstagram(provider, handle, deps);
    } else {
      const profileP = provider.scrapeProfile(handle).then((p) => {
        // The phase boundary is a fact about the PIPELINE and must not depend on whether there is
        // something pretty to show: an account with no avatar and no handle produces no evidence,
        // and gating the transition on it left the spine stuck on step 1 for the whole run.
        deps.onStage?.(ACCOUNT_READ_PLAN[0]!, 'done');
        // The FIRST producer of kind:'profile' — the rail has always supported the avatar disc and
        // nothing emitted one until now. Tagged with its row: with two rows live, "hangs off the
        // active row" would put it on whichever is first in the plan rather than the one it is of.
        emitEvidenceSafely(deps, () => withStep(buildProfileFrame(p), ACCOUNT_READ_PLAN[0]!));
        return p;
      });

      const videosP = provider.scrapeVideos(handle, 30).then((v) => {
        deps.onStage?.(ACCOUNT_READ_PLAN[1]!, 'done');
        emitEvidenceSafely(deps, () => withStep(buildAccountPostFrames(v), ACCOUNT_READ_PLAN[1]!));
        return v;
      });

      [profile, videos] = await Promise.all([profileP, videosP]);
    }
  } catch (err) {
```

(b) `src/app/api/account-read/route.ts`: after line 40 (`import { UPSTREAM_LIMIT_MESSAGE } from "@/lib/net/run-failure";`, added by
Part A's Task 4 under `import { apifyFailureKind } …`) add `import type { VideoPlatform } from "@/lib/platform/video-link";`.

Lines 113-123, before:

```ts
  let ownHandle: string | null = null;
  let personalAudienceId: string | null = null;
  try {
    const audiences = await listAudiences(supabase);
    const personal = audiences.find(
      (a) => a.type === "personal" && a.calibration?.handle,
    );
    if (personal) {
      ownHandle = personal.calibration?.handle ?? null;
      personalAudienceId = personal.id;
    }
```

after:

```ts
  let ownHandle: string | null = null;
  let ownPlatform: VideoPlatform = "tiktok";
  let personalAudienceId: string | null = null;
  try {
    const audiences = await listAudiences(supabase);
    const personal = audiences.find(
      (a) => a.type === "personal" && a.calibration?.handle,
    );
    if (personal) {
      ownHandle = personal.calibration?.handle ?? null;
      // Read on the platform the audience was built from: an Instagram build reads Instagram (spec 2026-12-07 §2-A).
      ownPlatform = personal.platform === "instagram" ? "instagram" : "tiktok";
      personalAudienceId = personal.id;
    }
```

Lines 169-176, before:

```ts
        const result = await generateAccountRead(ownHandle, user.id, {
          reconciliations,
```

after:

```ts
        const result = await generateAccountRead(ownHandle, user.id, {
          reconciliations,
          platform: ownPlatform,
```

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/account-read/__tests__/account-read.test.ts src/app/api/account-read/__tests__/route.test.ts`
Expected: PASS (all existing TikTok cases unchanged).
Then: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors (`ApifyScrapingProvider` still satisfies `AccountScrapeProvider`: its `scrapeProfileBundle` takes the same arguments).

- [ ] **Step 5: Commit**

```bash
git add src/lib/account-read/account-read.ts src/app/api/account-read/route.ts src/lib/account-read/__tests__/account-read.test.ts src/app/api/account-read/__tests__/route.test.ts
git commit -m "feat(account-read): read an Instagram account with the reel bundle

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 29: Paid live check — ONE Instagram build on the e2e account (owner-approved, hard cap 1)

Spec §5 "Paid live runs": PR1, one Instagram build (~$0.035). This proves on real Apify + real Supabase what the unit
tests cannot: the reel actor's real items through the remap, the Instagram CDN download + re-host + watch, the rows the
build writes, and the latest-post read on them. Nothing in the repo changes; there is no commit.

Hard rules: ask the owner first and wait for a yes in chat. ONE run, even if it fails (a failure is reported, not
retried; a second run needs a second yes). The e2e account is a REAL production account on the shared Supabase project
(memory `e2e-auth-state-is-dead.md`); the credentials come from that memory and go inline on the command line only,
never into a tracked file. Never touch rows that existed before the run.

**Files:**
- Create (scratchpad only, not the repo): `$SCRATCH/ig-build-once.mjs`, `$SCRATCH/ig-build-frames.jsonl`, `$SCRATCH/ig-build-once.ran`

**Interfaces:**
- Consumes: everything in Tasks 1–8 (Part A) and 20–28 on the branch; migration M1 applied in the database; `POST /api/audiences/calibrate` with `{ handle, type: "personal", platform: "instagram", goalIntent, name }`; `GET /api/account-posts/latest`.
- Produces: a pass/fail report with the SSE frames, the SQL answers and the cost, for the PR description.

- [ ] **Step 1: Ask the owner (and wait)**

Send exactly this, then stop until the owner answers yes:

> One paid Instagram build for PR1: @zachking on the e2e test account, against a local prod build of this branch.
> Cost ~$0.035 Apify (1 profile + up to 12 reels) + ~$0.01 model. Hard cap: one run, even if it fails. Afterwards I
> delete the audience and the connected account it creates (its posts, snapshot and pillars cascade), remove the covers
> and picture it stored, and restore the e2e profile if the build filled it. Run it?

- [ ] **Step 2: Free pre-checks (stop and report if any fails)**

1. Supabase project `virtuna-v1.1` is not paused (Supabase MCP `list_projects`).
2. M1 is applied — SQL (Supabase MCP `execute_sql`, read-only):

```sql
select column_name, is_nullable from information_schema.columns
where table_schema = 'public' and table_name = 'account_posts' and column_name in ('shares', 'saves');
```

   Expected: both `YES`. If `NO`, stop: the account_posts write would fail (it is logged, not thrown, so the run would
   look fine and store nothing).
3. Apify headroom (free GET; the token is never printed):

```bash
set -a; . ~/virtuna-v1.1/.env.local; set +a
curl -s -H "Authorization: Bearer $APIFY_TOKEN" https://api.apify.com/v2/users/me/limits \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const d=JSON.parse(s).data;console.log({used:d.current.monthlyUsageUsd,cap:d.limits.maxMonthlyUsageUsd})})'
```

   Expected: `cap - used >= 0.10`. Otherwise stop (memory `apify-free-plan-hard-limit.md`: a capped account reads as a failure).
4. The e2e account's state BEFORE (save the answers; cleanup restores to exactly this):

```sql
select id, platform, handle, is_primary from connected_accounts where user_id = '<e2e user id>' order by created_at;
select id, name, platform, type from audiences where user_id = '<e2e user id>' order by created_at;
select niche, niche_source, display_name from creator_profiles where user_id = '<e2e user id>';
select count(*) from connected_accounts where platform = 'instagram' and handle = 'zachking';
select count(*) from audiences where avatar_url like '%/avatars/account/instagram/zachking.%';
```

   If the e2e account already has a `(instagram, zachking)` connected account, STOP and ask the owner: the build would
   reuse and overwrite it, and cleanup could not tell old rows from new.

- [ ] **Step 3: Build and start a local prod server**

```bash
set -a; . ~/virtuna-v1.1/.env.local; set +a
export NEXT_PUBLIC_NEW_LOOK=true
node node_modules/next/dist/bin/next build
lsof -nP -iTCP:3007 -sTCP:LISTEN          # must print nothing
BILLING_ENFORCE_QUOTA=false node node_modules/next/dist/bin/next start -p 3007   # in the background
```

`BILLING_ENFORCE_QUOTA=false` on this local server only: the e2e account may already hold its one free build, and the
free-build wall is not what is under test. It changes nothing on Vercel.

- [ ] **Step 4: Write the one-shot script**

`export SCRATCH=<your session scratchpad, absolute path>`, then write `$SCRATCH/ig-build-once.mjs`:

```js
// ONE paid Instagram build (spec 2026-12-07 §5, PR1). Refuses to run twice.
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SCRATCH = process.env.SCRATCH;
if (!SCRATCH) throw new Error("export SCRATCH first");
const BASE = "http://localhost:3007";
const GUARD = join(SCRATCH, "ig-build-once.ran");
const FRAMES = join(SCRATCH, "ig-build-frames.jsonl");
if (existsSync(GUARD)) throw new Error(`already ran once (${GUARD}): the cap is one paid run; ask the owner`);

const env = process.env;
const need = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "E2E_USER_EMAIL", "E2E_USER_PASSWORD", "E2E_USER_ID"];
for (const k of need) if (!env[k]) throw new Error(`missing ${k}`);
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// 1. A session for the e2e user, stored the way @supabase/ssr stores it (memory signed-in-verification-recipe.md).
const auth = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: anon, Authorization: `Bearer ${anon}`, "Content-Type": "application/json" },
  body: JSON.stringify({ email: env.E2E_USER_EMAIL, password: env.E2E_USER_PASSWORD }),
});
if (!auth.ok) throw new Error(`sign-in failed: HTTP ${auth.status}`);
const session = await auth.json();
if (session.user?.id !== env.E2E_USER_ID) throw new Error(`signed in as ${session.user?.id}, not the e2e user`);
const value = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
if (value.length > 3180) throw new Error("the session cookie needs chunking (.0/.1): extend this script");
const cookie = `sb-${new URL(url).hostname.split(".")[0]}-auth-token=${value}`;

// 2. The one paid run. The guard is written BEFORE the request, so a crash mid-run cannot buy a second one.
writeFileSync(GUARD, new Date().toISOString());
const startedAt = new Date().toISOString();
console.log("run started", startedAt);
const res = await fetch(`${BASE}/api/audiences/calibrate`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: cookie, Origin: BASE },
  body: JSON.stringify({ handle: "zachking", type: "personal", platform: "instagram", goalIntent: "grow", name: "@zachking" }),
});
console.log("calibrate HTTP", res.status);
if (!res.ok || !res.body) throw new Error(`calibrate refused: ${res.status} ${await res.text()}`);
const t0 = Date.now();
const decoder = new TextDecoder();
const frames = [];
let buffer = "";
for await (const chunk of res.body) {
  buffer += decoder.decode(chunk, { stream: true });
  let cut;
  while ((cut = buffer.indexOf("\n\n")) !== -1) {
    const block = buffer.slice(0, cut);
    buffer = buffer.slice(cut + 2);
    const event = block.split("\n").find((l) => l.startsWith("event: "))?.slice(7).trim();
    const data = block.split("\n").find((l) => l.startsWith("data: "))?.slice(6);
    if (!event || data === undefined) continue;
    const frame = { ms: Date.now() - t0, event, data: JSON.parse(data) };
    frames.push(frame);
    appendFileSync(FRAMES, JSON.stringify(frame) + "\n");
    console.log(frame.ms, event, event === "done" ? "(audience + reveal: see the frames file)" : data.slice(0, 200));
  }
}

// 3. The latest post: signed in, a bad platform, signed out.
const latest = async (query, signedIn = true) => {
  const r = await fetch(`${BASE}/api/account-posts/latest${query}`, { headers: signedIn ? { Cookie: cookie } : {} });
  return { status: r.status, body: await r.json().catch(() => null) };
};
console.log("latest instagram ", JSON.stringify(await latest("?platform=instagram")));
console.log("latest youtube   ", JSON.stringify(await latest("?platform=youtube")));
console.log("latest signed out", JSON.stringify(await latest("?platform=instagram", false)));

// 4. One evidence cover, asked for as a browser on another site would. Measured 2026-12-07: CORP cross-origin, ACAO *;
//    this re-checks it on the run's own covers.
const evidence = frames.find((f) => f.event === "evidence" && f.data.videos?.some((v) => v.coverUrl));
const cover = evidence?.data.videos.find((v) => v.coverUrl)?.coverUrl;
if (cover) {
  const c = await fetch(cover, { headers: { Referer: `${BASE}/`, "Sec-Fetch-Dest": "image", "Sec-Fetch-Mode": "no-cors", "Sec-Fetch-Site": "cross-site" } });
  console.log("evidence cover", c.status, "cross-origin-resource-policy:", c.headers.get("cross-origin-resource-policy"));
}
console.log("started", startedAt, "· frames in", FRAMES);
```

- [ ] **Step 5: Run it, once**

```bash
E2E_USER_EMAIL=… E2E_USER_PASSWORD=… E2E_USER_ID=… node $SCRATCH/ig-build-once.mjs
```

(values from memory `e2e-auth-state-is-dead.md`; the trunk env is already sourced). Do not re-run, whatever happens.

- [ ] **Step 6: Check the result (read-only)**

SSE (from `$SCRATCH/ig-build-frames.jsonl`) — pass when all hold:
- no `error` and no `fallback` frame;
- first frame `status` `{ "message": "Reading your followers…" }`, then `stage` `{ "name": "Reading your followers", "status": "active" }`;
- at least one `evidence` frame with `handle` "zachking", `followerCount > 0`, `heartCount` 0, and `videos` whose `coverUrl` hosts end in `.cdninstagram.com` or `.fbcdn.net`;
- `status` "Watching your videos…" and "Building your audience profile…"; the last `stage` is `{ "name": "Building your audience profile", "status": "done" }`;
- the final `done`: `audience.platform` "instagram", `audience.type` "personal", `audience.signature.provenance.videos_watched >= 1` (the Instagram CDN download + re-host + watch worked from this machine), `audience.signature.provenance.sub_coverage` "none"; `reveal.posts` non-empty with every `saveRate === null` and `shareRate === null`.

SQL (`<started_at>` = the script's "run started"; `<acct>` = the account id from the second query):

```sql
select id, platform, type, calibration->>'handle' as handle, signature is not null as has_signature, source_account_id
from audiences where user_id = '<e2e user id>' and created_at >= '<started_at>';
-- exactly 1 row: instagram · personal · zachking · true · source_account_id = <acct>

select id, platform, handle, is_primary, last_synced_at, avatar_url from connected_accounts
where user_id = '<e2e user id>' and platform = 'instagram' and handle = 'zachking';
-- 1 row: last_synced_at >= started_at; avatar_url like '%/avatars/account/instagram/zachking.%'

select follower_count, heart_count, video_count from account_snapshots where account_id = '<acct>';
-- follower_count > 0, heart_count = 0

select count(*) as n,
       count(*) filter (where platform = 'instagram') as instagram,
       count(*) filter (where post_id ~ '^[A-Za-z0-9_-]{6,}$') as shortcodes,
       count(*) filter (where posted_at is not null and posted_at < '<started_at>') as real_times,
       count(*) filter (where is_pinned) as pinned,
       count(*) filter (where shares is null and saves is null) as null_rates,
       count(*) filter (where cover_url like '%/covers/account/instagram/%') as our_covers
from account_posts where account_id = '<acct>';
-- n = the evidence frame's video count; instagram = shortcodes = real_times = null_rates = n; pinned = 0;
-- our_covers >= n - 1 (a cover may fail and is retried by the next write). real_times = n proves no post was stamped
-- with the scrape time.

select post_id, posted_at, cover_url from account_posts
where account_id = '<acct>' and is_pinned = false and posted_at is not null
order by posted_at desc limit 1;
```

Latest post — pass when: `latest instagram` is `200` with `url` = `https://www.instagram.com/reel/<post_id>/` of the last
query's row, `postedAt` = that `posted_at` as ISO (`…Z`), `coverUrl` = that `cover_url`; `latest youtube` is
`400 {"error":"invalid_platform"}`; `latest signed out` is `401 {"error":"unauthorized"}`. Open the `url` in a browser
tab and confirm it is a zachking reel and not pinned on his profile.

Record for the PR: total wall time (last frame's `ms`), the evidence cover's status and `cross-origin-resource-policy`
header (expected `200` and `cross-origin`, as measured on 2026-12-07 together with `Access-Control-Allow-Origin: *`, so
the building screen draws the raw covers; anything else is a change on Instagram's side to report, not an expected
outcome), and the Apify cost of the two runs:

```bash
curl -s -H "Authorization: Bearer $APIFY_TOKEN" "https://api.apify.com/v2/actor-runs?desc=1&limit=3" \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).data.items.map(r=>({actId:r.actId,startedAt:r.startedAt,status:r.status,usd:r.usageTotalUsd}))))'
```

- [ ] **Step 7: Clean up (only what this run created)**

The owner's yes in Step 1 covered this deletion; still list the ids in chat before running it.

1. Collect the stored objects first (they are named in the rows about to go):

```sql
select cover_url from account_posts where account_id = '<acct>' and cover_url is not null;
select avatar_url from connected_accounts where id = '<acct>';
```

2. Delete the rows (the connected account cascades `account_posts`, `account_snapshots`, `content_pillars`):

```sql
delete from audiences where id = '<new audience id>' and user_id = '<e2e user id>';
delete from connected_accounts where id = '<acct>' and user_id = '<e2e user id>';
```

3. Remove the stored covers (paths = each `cover_url` after `/object/public/covers/`), with the service key from the
   sourced env, never printed:

```bash
curl -s -X DELETE "$NEXT_PUBLIC_SUPABASE_URL/storage/v1/object/covers" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"prefixes":["account/instagram/<post_id_1>.jpg","account/instagram/<post_id_2>.jpg"]}'
```

   The picture `avatars/account/instagram/zachking.<ext>`: remove it the same way (bucket `avatars`) ONLY if both Step 2's
   last two counts were 0 before the run and are 0 again now (no other account or audience points at that object).
4. If `creator_profiles.niche` or `display_name` differ from Step 2's saved answer (`fillProfileFromBuild` fills empty
   ones), set them back to the saved values with an `update … where user_id = '<e2e user id>'`.
5. Confirm: re-run Step 2's five queries; every answer equals the saved one. Confirm the `videos` bucket holds no
   `calibrate-temp/` object from the run (the watch deletes its own copies).
6. Stop the server: `lsof -nP -iTCP:3007 -sTCP:LISTEN` → `ps -p <pid> -o command=` (must be `next start`) → `kill <pid>`.

- [ ] **Step 8: Report**

Post the pass/fail of every check above with its actual value (frames, SQL answers, latest-post answers, cost, the
cover header), plainly, including anything that failed. No commit.

---

### Task 30: The account-read failure copy stops naming TikTok

**Files:**
- Modify: `src/lib/net/run-failure.ts` (the `accountScrape` entry of `CAUSE_COPY`, ~line 167-171; find it by content, line numbers shift after Tasks 4 and 49)
- Test: `src/lib/net/__tests__/run-failure.test.ts` (~line 193), `src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx` (~line 584), `src/app/api/account-read/__tests__/route.test.ts` (comment ~line 313)

**Interfaces:**
- Consumes: nothing new.
- Produces: `runErrorCopy("accountScrape").body` = "We couldn’t load your posts this time. Try again in a few minutes. Nothing was charged." (typographic apostrophe, like the rest of `CAUSE_COPY`).

Why: from Task 28 the account read also reads Instagram accounts, and its failure body says "TikTok didn’t let us load your posts this time." An Instagram creator would be told TikTok failed. The neutral sentence is true on both platforms.

- [ ] **Step 1: Write the failing test**

`src/lib/net/__tests__/run-failure.test.ts`, current (~line 193):
```ts
    expect(copy.body).toBe("TikTok didn’t let us load your posts this time. Try again in a few minutes. Nothing was charged.");
```
New:
```ts
    expect(copy.body).toBe("We couldn’t load your posts this time. Try again in a few minutes. Nothing was charged.");
```

`src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx`, current (~line 584):
```ts
    expect(screen.getByText(/TikTok didn’t let us load your posts this time/)).toBeInTheDocument();
```
New:
```ts
    expect(screen.getByText(/We couldn’t load your posts this time/)).toBeInTheDocument();
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/net/__tests__/run-failure.test.ts src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx`
Expected: FAIL — `expected "TikTok didn’t let us load your posts…" to be "We couldn’t load your posts…"` and `Unable to find an element with the text: /We couldn’t load your posts this time/`.

- [ ] **Step 3: Write minimal implementation**

`src/lib/net/run-failure.ts`, current:
```ts
  accountScrape: {
    headline: "Couldn’t read your account just now.",
    body: "TikTok didn’t let us load your posts this time. Try again in a few minutes. Nothing was charged.",
    retryLabel: "Retry the account read",
  },
```
New:
```ts
  accountScrape: {
    headline: "Couldn’t read your account just now.",
    // Platform-neutral since the account read also reads Instagram (spec 2026-12-07 §2-A).
    body: "We couldn’t load your posts this time. Try again in a few minutes. Nothing was charged.",
    retryLabel: "Retry the account read",
  },
```

`src/app/api/account-read/__tests__/route.test.ts`, current comment (~line 313):
```ts
    // Not `scrape_failed`: the client reads that as "TikTok didn't let us load your posts".
```
New:
```ts
    // Not `scrape_failed`: the client reads that as "We couldn’t load your posts".
```

Then: `grep -rn "didn’t let us load\|didn't let us load" src` — Expected: no output.

- [ ] **Step 4: Run test to verify it passes**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/net/__tests__/run-failure.test.ts src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx src/app/api/account-read/__tests__/route.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/net/run-failure.ts src/lib/net/__tests__/run-failure.test.ts src/components/app/home/__tests__/composer-stop-retry.flag-on.test.tsx src/app/api/account-read/__tests__/route.test.ts
git commit -m "fix(account-read): the failure copy no longer names TikTok

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 31: An Instagram reel's speech reaches the build as a transcript (`qwen3-asr-flash`)

Owner ruling 2026-12-07: an Instagram build hears speech the SAME way a TikTok build does: as transcript text handed
to the deaf watch model (TikTok's text comes from its free native subtitles; Instagram has none). The text comes from
DashScope's speech-to-text model `qwen3-asr-flash` (a 4th model next to the three ruled on 2026-12-06, approved by the
owner for this). Measured 2026-12-07: one call on a 13 s reel's `audioUrl` → HTTP 200 in 3.3 s,
`choices[0].message.content` = "Hey, hey, stop! Here you go. He kicked my butt.", `annotations[0]` =
`{ type: "audio_info", language: "en", emotion: "happy" }`, `usage.seconds` = 13. Price $0.000035 per second
(~$0.01 per Instagram build). DashScope fetched the Instagram CDN audio URL itself.

Runs after Tasks 6 (reel remap) and 21 (watch takes `platform`).

**Files:**
- Modify: `src/lib/scraping/types.ts` (`VideoData`: add `audioUrl?`, next to `mediaUrl?`)
- Modify: `src/lib/scraping/instagram.ts` (`igReelSchema` + `remapInstagramReel`, from Task 6)
- Modify: `src/lib/engine/qwen/client.ts:3` (export `DASHSCOPE_ENDPOINT`), and add `QWEN_ASR_MODEL` after `QWEN_WATCH_MODEL` (~line 153)
- Create: `src/lib/engine/qwen/transcribe.ts`
- Modify: `src/lib/audience/enrich-signature.ts` (`EnrichDeps`, the transcript block in `enrichSignature`, the `spoken` line in `watchHostedVideo`)
- Test: `src/lib/engine/qwen/__tests__/transcribe.test.ts` (create), `src/lib/scraping/__tests__/instagram.test.ts` (append), `src/lib/audience/__tests__/enrich-signature.watch-media.test.ts` (append)

**Interfaces:**
- Consumes: `remapInstagramReel` (Task 6); `EnrichInput.platform`, `watchVideo(mp4Url, ctx, transcript?, platform?)`, `makeInput(videos, platform?)` and `makeVideo(i, mediaUrl)` test helpers (Task 21).
- Produces:
  - `VideoData.audioUrl?: string` — the reel's audio track (Instagram only).
  - `QWEN_ASR_MODEL` (`process.env.QWEN_ASR_MODEL ?? "qwen3-asr-flash"`), `DASHSCOPE_ENDPOINT` exported.
  - `transcribeAudio(url: string, opts?: { signal?: AbortSignal }): Promise<{ text: string; language: string | null; seconds: number | null } | null>` — null on any failure (never throws).
  - `MAX_ASR_SECONDS = 180` (exported from `transcribe.ts`): a reel longer than this is not transcribed.
  - `EnrichDeps.transcribe?: (audioUrl: string) => Promise<string | null>`.

- [ ] **Step 1: Write the failing tests**

`src/lib/engine/qwen/__tests__/transcribe.test.ts` (create):

```ts
/**
 * transcribeAudio — the one DashScope speech-to-text call (spec 2026-12-07 §2-A, owner ruling: Instagram speech
 * reaches the build as text, like TikTok's subtitles). `fetch` is replaced at the DashScope boundary only; the
 * response body is the one measured live on 2026-12-07.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { transcribeAudio, MAX_ASR_SECONDS } from "../transcribe";

const AUDIO = "https://scontent-fra3-1.cdninstagram.com/o1/v/t2/f2/m78/DgkqUK1xkF0.m4a?oe=6B18B1F4";
const LIVE_BODY = {
  choices: [{
    message: {
      role: "assistant",
      content: "Hey, hey, stop! Here you go. He kicked my butt.",
      annotations: [{ emotion: "happy", language: "en", type: "audio_info" }],
    },
  }],
  usage: { prompt_tokens: 329, completion_tokens: 22, seconds: 13, total_tokens: 351 },
};

let calls: Array<{ url: string; body: unknown; auth: string | null }> = [];
beforeEach(() => {
  calls = [];
  vi.stubEnv("DASHSCOPE_API_KEY", "sk-test");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function stubFetch(res: () => Response | Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)), auth: new Headers(init?.headers).get("authorization") });
    return res();
  }));
}

describe("transcribeAudio", () => {
  it("sends the audio URL to qwen3-asr-flash and returns the text, language and seconds", async () => {
    stubFetch(() => new Response(JSON.stringify(LIVE_BODY), { status: 200 }));
    const out = await transcribeAudio(AUDIO);
    expect(out).toEqual({ text: "Hey, hey, stop! Here you go. He kicked my butt.", language: "en", seconds: 13 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions");
    expect(calls[0]!.auth).toBe("Bearer sk-test");
    expect(calls[0]!.body).toEqual({
      model: "qwen3-asr-flash",
      messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: AUDIO } }] }],
      stream: false,
    });
  });

  it("returns null on an HTTP error, an empty transcript, a thrown fetch, or a non-https URL", async () => {
    stubFetch(() => new Response("{}", { status: 400 }));
    expect(await transcribeAudio(AUDIO)).toBeNull();
    stubFetch(() => new Response(JSON.stringify({ choices: [{ message: { content: "  " } }] }), { status: 200 }));
    expect(await transcribeAudio(AUDIO)).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("socket hang up"); }));
    expect(await transcribeAudio(AUDIO)).toBeNull();
    calls = [];
    stubFetch(() => new Response(JSON.stringify(LIVE_BODY), { status: 200 }));
    expect(await transcribeAudio("http://example.com/a.m4a")).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it("caps reels at three minutes", () => {
    expect(MAX_ASR_SECONDS).toBe(180);
  });
});
```

`src/lib/scraping/__tests__/instagram.test.ts`, append:

```ts
describe("remapInstagramReel keeps the reel's audio track for transcription (Task 31)", () => {
  it("copies audioUrl when the item has one, and omits it when it does not", () => {
    const base = {
      type: "Video", shortCode: "DgkqUK1xkF0", timestamp: "2026-12-05T16:02:17.000Z", videoPlayCount: 10628594,
    };
    const withAudio = remapInstagramReel({ ...base, audioUrl: "https://scontent-fra3-1.cdninstagram.com/a.m4a" });
    expect(withAudio?.audioUrl).toBe("https://scontent-fra3-1.cdninstagram.com/a.m4a");
    expect(remapInstagramReel(base)).not.toHaveProperty("audioUrl");
  });
});
```

`src/lib/audience/__tests__/enrich-signature.watch-media.test.ts`, append (uses Task 21's `makeInput`, `makeVideo`, `otherStages`, and the file's `watchVideo` recorder; read the file first and use its exact helper names):

```ts
describe("an Instagram reel's speech reaches the watch as a transcript (Task 31)", () => {
  const IG = "https://scontent-fco2-1.cdninstagram.com/v/t16/Dgh9RgKBJN2.mp4?oe=6B18B1F4";
  const AUDIO = "https://scontent-fco2-1.cdninstagram.com/o1/v/t2/Dgh9RgKBJN2.m4a?oe=6B18B1F4";

  it("transcribes an Instagram reel with no subtitles and hands the text to the watch and the synthesis", async () => {
    const transcribed: string[] = [];
    const seen: Array<string | null | undefined> = [];
    const video = { ...makeVideo(0, IG), audioUrl: AUDIO, durationSeconds: 19 };
    await enrichSignature(makeInput([video], "instagram"), {
      ...otherStages,
      transcribe: async (url: string) => { transcribed.push(url); return "Hey, hey, stop!"; },
      watchVideo: async (_mp4: string, _ctx: string, transcript?: string | null) => { seen.push(transcript); return null; },
    });
    expect(transcribed).toEqual([AUDIO]);
    expect(seen).toEqual(["Hey, hey, stop!"]);
  });

  it("never transcribes a TikTok video (subtitles stay the only route) nor a reel longer than three minutes", async () => {
    const transcribed: string[] = [];
    const transcribe = async (url: string) => { transcribed.push(url); return "x"; };
    const tiktok = { ...makeVideo(0, "https://api.apify.com/v2/key-value-stores/s/records/a.mp4"), audioUrl: AUDIO };
    await enrichSignature(makeInput([tiktok], "tiktok"), { ...otherStages, transcribe });
    const long = { ...makeVideo(1, IG), audioUrl: AUDIO, durationSeconds: 181 };
    await enrichSignature(makeInput([long], "instagram"), { ...otherStages, transcribe });
    expect(transcribed).toEqual([]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/qwen/__tests__/transcribe.test.ts src/lib/scraping/__tests__/instagram.test.ts src/lib/audience/__tests__/enrich-signature.watch-media.test.ts`
Expected: FAIL — `Failed to resolve import "../transcribe"`; `expected undefined to be "https://scontent-fra3-1…a.m4a"`; `expected [] to deeply equal [ "https://…Dgh9RgKBJN2.m4a…" ]`.

- [ ] **Step 3: Write minimal implementation**

`src/lib/scraping/types.ts`, in `VideoData`, directly after the `mediaUrl?: string;` member (and its doc comment):
```ts
  /**
   * The post's audio track (Instagram reels only, the actor's `audioUrl`). The input to speech-to-text when the
   * platform publishes no subtitles (spec 2026-12-07, Task 31). Signed CDN URL, short-lived.
   */
  audioUrl?: string;
```

`src/lib/scraping/instagram.ts`: in `igReelSchema`, after `displayUrl: z.string().nullish(),` add
```ts
  audioUrl: z.string().nullish(),
```
and in `remapInstagramReel`'s returned object, after `...(r.videoUrl ? { mediaUrl: r.videoUrl } : {}),` add
```ts
    ...(r.audioUrl?.startsWith("https://") ? { audioUrl: r.audioUrl } : {}),
```

`src/lib/engine/qwen/client.ts` line 3, current:
```ts
const DASHSCOPE_ENDPOINT = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
```
New:
```ts
export const DASHSCOPE_ENDPOINT = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
```
and directly after the `export const QWEN_WATCH_MODEL …` line add:
```ts
// SPEECH-TO-TEXT for the bake (owner 2026-12-07): Instagram publishes no subtitles, so a reel's speech is
// transcribed from its audio track and handed to the deaf watch as TEXT, the same channel TikTok's free native
// subtitles use. $0.000035 per second (~$0.01 per Instagram build). Rollback: QWEN_ASR_MODEL=<another asr id>.
export const QWEN_ASR_MODEL       = process.env.QWEN_ASR_MODEL       ?? "qwen3-asr-flash";
```

`src/lib/engine/qwen/transcribe.ts` (create):
```ts
/**
 * transcribeAudio — one speech-to-text call on DashScope (`QWEN_ASR_MODEL`, default qwen3-asr-flash).
 *
 * Why it exists: the bake's watch model is deaf, and a TikTok post's speech reaches it as TEXT from TikTok's
 * free native subtitles. Instagram publishes none, so an Instagram reel's audio track is transcribed here and the
 * text takes the same slot (spec 2026-12-07 §2-A, owner ruling). Request and response shape measured live
 * 2026-12-07: `input_audio.data` is a public URL that DashScope fetches itself; the transcript is
 * `choices[0].message.content`; `annotations[0].language` names the language; `usage.seconds` is what is billed.
 *
 * Never throws: a transcript is an enrichment, so every failure is null and the reel is watched visually, exactly
 * like a TikTok post with no subtitles.
 */
import { createLogger } from "@/lib/logger";
import { DASHSCOPE_ENDPOINT, QWEN_ASR_MODEL } from "./client";

const log = createLogger({ module: "qwen-asr" });

/** Reels longer than this are not transcribed (the flash ASR model is for short audio). */
export const MAX_ASR_SECONDS = 180;
const ASR_TIMEOUT_MS = 30_000;
const USD_PER_SECOND = 0.000035;

export interface Transcript {
  text: string;
  language: string | null;
  seconds: number | null;
}

export async function transcribeAudio(
  url: string,
  opts: { signal?: AbortSignal } = {},
): Promise<Transcript | null> {
  if (!url.startsWith("https://")) return null;
  const apiKey = process.env.DASHSCOPE_API_KEY;
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ASR_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const res = await fetch(`${DASHSCOPE_ENDPOINT}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: QWEN_ASR_MODEL,
        messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: url } }] }],
        stream: false,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      log.warn("asr failed", { status: res.status });
      return null;
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: unknown; annotations?: Array<{ language?: unknown }> } }>;
      usage?: { seconds?: unknown };
    };
    const message = json.choices?.[0]?.message;
    const text = typeof message?.content === "string" ? message.content.trim() : "";
    if (!text) return null;
    const language = typeof message?.annotations?.[0]?.language === "string" ? message.annotations[0].language : null;
    const seconds = typeof json.usage?.seconds === "number" ? json.usage.seconds : null;
    log.info("asr ok", { model: QWEN_ASR_MODEL, seconds, cost_cents: seconds === null ? null : seconds * USD_PER_SECOND * 100 });
    return { text, language, seconds };
  } catch (err) {
    log.warn("asr threw", { error: err instanceof Error ? err.message : String(err) });
    return null;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
}
```
(If `@/lib/logger` exports a different factory name, use the one `enrich-signature.ts` imports — read its import block.)

`src/lib/audience/enrich-signature.ts`:

1. Imports: add `import { transcribeAudio, MAX_ASR_SECONDS } from "@/lib/engine/qwen/transcribe";`
2. `EnrichDeps`, after the `fetchSubtitle?` member:
```ts
  /**
   * Speech-to-text on a post's audio track → plain text (default: `transcribeAudio`, qwen3-asr-flash). Used only
   * for an Instagram reel, which has no subtitles (owner 2026-12-07); a TikTok post never reaches it.
   */
  transcribe?: (audioUrl: string) => Promise<string | null>;
```
3. In `enrichSignature`, next to `const fetchSubtitle = deps.fetchSubtitle ?? defaultFetchSubtitle;`:
```ts
  const transcribe = deps.transcribe ?? (async (u: string) => (await transcribeAudio(u))?.text ?? null);
```
4. Directly after the `await Promise.all(transcriptTargets.map(...))` block that fills `transcripts` from subtitles:
```ts
  // ── Instagram: no subtitles exist, so the audio track is transcribed (owner 2026-12-07) ──
  // Same map, same consumers (the watch and the synthesis payload): the text takes the slot TikTok's native
  // subtitles fill. Only for an Instagram run, only for a reel with an audio track and no transcript yet, and only
  // up to MAX_ASR_SECONDS. A failure is null → the reel is watched visually, as a TikTok post with no subtitles is.
  if (input.platform === "instagram") {
    const asrTargets = top
      .filter((v) => v.audioUrl && !transcripts.has(v.platformVideoId) && v.durationSeconds <= MAX_ASR_SECONDS)
      .slice(0, MAX_TRANSCRIPTS);
    await Promise.all(
      asrTargets.map(async (v) => {
        const text = v.audioUrl ? await transcribe(v.audioUrl) : null;
        if (text) transcripts.set(v.platformVideoId, text);
      }),
    );
  }
```
5. In `watchHostedVideo` (after Task 21 it takes `platform`), the `spoken` lines, current:
```ts
  const spoken = transcript?.trim()
    ? `\nWhat is said (native subtitles): ${transcript.trim()}`
    : `\nNo subtitles were published for this post — judge "audio" as unknown, not as silence.`;
```
New (TikTok text byte-identical):
```ts
  const spoken = transcript?.trim()
    ? platform === "instagram"
      ? `\nWhat is said (transcribed from the audio): ${transcript.trim()}`
      : `\nWhat is said (native subtitles): ${transcript.trim()}`
    : platform === "instagram"
      ? `\nNo speech could be transcribed for this reel — judge "audio" as unknown, not as silence.`
      : `\nNo subtitles were published for this post — judge "audio" as unknown, not as silence.`;
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/qwen/__tests__/transcribe.test.ts src/lib/scraping/__tests__/instagram.test.ts src/lib/audience/__tests__/`
Expected: PASS (the TikTok enrich tests unchanged: no `transcribe` call on a TikTok run).
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scraping/types.ts src/lib/scraping/instagram.ts src/lib/engine/qwen/client.ts src/lib/engine/qwen/transcribe.ts src/lib/audience/enrich-signature.ts src/lib/engine/qwen/__tests__/transcribe.test.ts src/lib/scraping/__tests__/instagram.test.ts src/lib/audience/__tests__/enrich-signature.watch-media.test.ts
git commit -m "feat(audience): an Instagram reel's speech reaches the build as a transcript

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 40: The platform frame and the run's platform (`platform-frame.ts`)

**Files:**
- Create: `src/lib/engine/platform-frame.ts`
- Test: `src/lib/engine/__tests__/platform-frame.test.ts`

**Interfaces:**
- Consumes: `VideoPlatform` from `@/lib/platform/video-link` (Part A, Task 1).
- Produces:
  - `PLATFORM_FRAME: Record<VideoPlatform, { feed: string; video: string }>` — `{ tiktok: { feed: "TikTok", video: "TikTok" }, instagram: { feed: "Instagram Reels", video: "Instagram Reel" } }`
  - `oneVideo(platform: VideoPlatform): string` — `"TikTok video"` / `"Instagram Reel"`
  - `withArticle(name: string): string` — `"a TikTok"` / `"an Instagram Reels"`
  - `interface RunPlatformInput { input_mode: "text" | "tiktok_url" | "video_url" | "video_upload"; linkPlatform: VideoPlatform | null; requested: VideoPlatform | null | undefined; audiencePlatform: string | null | undefined }`
  - `resolveRunPlatform(input: RunPlatformInput): VideoPlatform`

Precedence (owner + funnel session, 2026-12-07): a link run is always the link's platform and any
`platform` sent is ignored; an upload is the `platform` sent, else the audience's platform when it is
`"instagram"`, else TikTok; text is TikTok.

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/engine/__tests__/platform-frame.test.ts
import { describe, expect, it } from "vitest";
import {
  PLATFORM_FRAME,
  oneVideo,
  resolveRunPlatform,
  withArticle,
  type RunPlatformInput,
} from "../platform-frame";

describe("PLATFORM_FRAME — the words a prompt uses for where the video is watched", () => {
  it("TikTok keeps the exact words the prompts always used", () => {
    expect(PLATFORM_FRAME.tiktok).toEqual({ feed: "TikTok", video: "TikTok" });
    expect(oneVideo("tiktok")).toBe("TikTok video");
    expect(withArticle(PLATFORM_FRAME.tiktok.feed)).toBe("a TikTok");
  });

  it("Instagram is the Reels feed, and one video is a Reel", () => {
    expect(PLATFORM_FRAME.instagram).toEqual({ feed: "Instagram Reels", video: "Instagram Reel" });
    expect(oneVideo("instagram")).toBe("Instagram Reel");
    expect(withArticle(PLATFORM_FRAME.instagram.feed)).toBe("an Instagram Reels");
  });
});

describe("resolveRunPlatform — which platform a run is", () => {
  const cases: Array<[string, RunPlatformInput, "tiktok" | "instagram"]> = [
    ["an Instagram link is Instagram, whatever was asked", { input_mode: "video_url", linkPlatform: "instagram", requested: "tiktok", audiencePlatform: "tiktok" }, "instagram"],
    ["a TikTok link is TikTok, whatever was asked", { input_mode: "video_url", linkPlatform: "tiktok", requested: "instagram", audiencePlatform: "instagram" }, "tiktok"],
    ["an older client's tiktok_url holding an Instagram link is Instagram", { input_mode: "tiktok_url", linkPlatform: "instagram", requested: null, audiencePlatform: null }, "instagram"],
    ["an older client's TikTok link on an Instagram audience is TikTok", { input_mode: "tiktok_url", linkPlatform: "tiktok", requested: undefined, audiencePlatform: "instagram" }, "tiktok"],
    ["a link that did not parse is TikTok", { input_mode: "video_url", linkPlatform: null, requested: "instagram", audiencePlatform: "instagram" }, "tiktok"],
    ["an upload sent as Instagram is Instagram", { input_mode: "video_upload", linkPlatform: null, requested: "instagram", audiencePlatform: "tiktok" }, "instagram"],
    ["an upload sent as TikTok is TikTok, even on an Instagram audience", { input_mode: "video_upload", linkPlatform: null, requested: "tiktok", audiencePlatform: "instagram" }, "tiktok"],
    ["an upload with nothing sent takes an Instagram audience's platform", { input_mode: "video_upload", linkPlatform: null, requested: undefined, audiencePlatform: "instagram" }, "instagram"],
    ["an upload on a TikTok audience is TikTok", { input_mode: "video_upload", linkPlatform: null, requested: undefined, audiencePlatform: "tiktok" }, "tiktok"],
    ["an upload on a custom audience is TikTok", { input_mode: "video_upload", linkPlatform: null, requested: null, audiencePlatform: "custom" }, "tiktok"],
    ["an upload on a YouTube audience is TikTok", { input_mode: "video_upload", linkPlatform: null, requested: null, audiencePlatform: "youtube" }, "tiktok"],
    ["an upload on General (no audience) is TikTok", { input_mode: "video_upload", linkPlatform: null, requested: null, audiencePlatform: null }, "tiktok"],
    ["text is TikTok, whatever was asked or pinned", { input_mode: "text", linkPlatform: null, requested: "instagram", audiencePlatform: "instagram" }, "tiktok"],
  ];

  it.each(cases)("%s", (_what, input, expected) => {
    expect(resolveRunPlatform(input)).toBe(expected);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/platform-frame.test.ts`
Expected: FAIL with `Failed to resolve import "../platform-frame"` (or "Cannot find module").

- [ ] **Step 3: Write minimal implementation**

```ts
// src/lib/engine/platform-frame.ts
/**
 * platform-frame.ts — the words a prompt uses for the platform a video is watched on, and which
 * platform a run is (spec 2026-12-07 §2-D).
 *
 * TikTok renders exactly the words the prompts always used, so a TikTok run's prompts stay
 * byte-identical (guard: __tests__/platform-prompts.test.ts). Instagram renders "Instagram Reels"
 * for the feed and "Instagram Reel" for one video. Only the NAME changes: the viewer model (hook
 * window, what counts as a stop) is the same for both — a real Instagram behaviour model is its own
 * spec, after parity ships.
 */
import type { VideoPlatform } from "@/lib/platform/video-link";

export const PLATFORM_FRAME: Record<VideoPlatform, { feed: string; video: string }> = {
  tiktok: { feed: "TikTok", video: "TikTok" },
  instagram: { feed: "Instagram Reels", video: "Instagram Reel" },
};

/** One video, as a noun: "TikTok video" (the prompts' words) / "Instagram Reel" (a Reel is a video). */
export function oneVideo(platform: VideoPlatform): string {
  return platform === "tiktok" ? `${PLATFORM_FRAME.tiktok.video} video` : PLATFORM_FRAME[platform].video;
}

/** The indefinite article that reads right before a name: "a TikTok", "an Instagram Reels". */
export function withArticle(name: string): string {
  return /^[aeiou]/i.test(name) ? `an ${name}` : `a ${name}`;
}

export interface RunPlatformInput {
  input_mode: "text" | "tiktok_url" | "video_url" | "video_upload";
  /** The parsed link's platform (`parseVideoLink(link)?.platform`); null without a parsable link. */
  linkPlatform: VideoPlatform | null;
  /** `platform` as the request sent it. Honoured for an upload only. */
  requested: VideoPlatform | null | undefined;
  /** `audiences.platform` of the audience the run is tested on (tiktok | instagram | youtube | custom). */
  audiencePlatform: string | null | undefined;
}

/**
 * The run's platform. A link is always its own platform (anything sent is ignored); an upload is
 * what the client sent, else its audience's platform when that is Instagram; text and everything
 * else is TikTok.
 */
export function resolveRunPlatform(input: RunPlatformInput): VideoPlatform {
  switch (input.input_mode) {
    case "video_url":
    case "tiktok_url":
      return input.linkPlatform ?? "tiktok";
    case "video_upload":
      if (input.requested) return input.requested;
      return input.audiencePlatform === "instagram" ? "instagram" : "tiktok";
    case "text":
      return "tiktok";
  }
}
```

- [ ] **Step 4: Run test to verify it passes**
Run: (same) — Expected: PASS (15 tests). Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/platform-frame.ts src/lib/engine/__tests__/platform-frame.test.ts
git commit -m "feat(engine): platform frame words and the run platform resolver

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 41: The TikTok prompt guard — capture today's prompts before any prompt edit

**Files:**
- Create: `src/lib/engine/__tests__/platform-prompts.test.ts`
- Create (by the capture run, not by hand): `src/lib/engine/__tests__/fixtures/tiktok-prompts/*.txt` (11 files)

**Interfaces:**
- Consumes: `analyzeVideoWithOmni` (`qwen/omni-analysis.ts`), `runModalitySplit` (`qwen/split/run.ts`),
  `COHERENCE_SYSTEM_PROMPT` (`qwen/split/prompts.ts`), `runPredictionPipeline` (`pipeline.ts`),
  `resetCircuitBreaker` (`deepseek.ts`), `runFold` (`wave3/fold.ts`), `selectPersonaSlots` (`wave3/persona-registry.ts`) — all as they are on `main` today, except `pipeline.ts`, whose link-branch download Part A's Tasks 2–3 changed (no prompt text).
- Produces (used by Tasks 42, 43, 46): in `platform-prompts.test.ts` the helpers `answerEverything()`,
  `firstCall(match, what)`, `systemOf`, `userOf`, `fixture(name)`, `expectOnlySwap(actual, name, from, to)`,
  the predicates `isUnifiedOmni`, `isVideoLeg`, `isAudioLeg`, `isTextAnalysis`, `isApollo`, `isFold`,
  the constants `VIDEO_URL`, `HINTS`, `TEXT_INPUT`, `FOLD_SLOTS`, `FOLD_SEGMENTS`, `ONE_PLAY`, and the map
  `TIKTOK_PHRASE: Record<string, string>` (fixture name → the one TikTok phrase an Instagram run swaps).

Why: spec §2-D — "a test renders every one of those prompts for TikTok and asserts it is byte-identical
to the pre-change text (fixtures captured before the change). TikTok scores cannot move." The prompts are
read where they leave the app (the DashScope client is the only model boundary replaced), so the guard
covers what is SENT, including the inline strings at `omni-analysis.ts:399`, `split/run.ts:176,192` and
`pipeline.ts:692-693`, which no builder exports today.

Sites guarded (11 fixtures) and the decision for each site named in the spec:

| Site | Fixture | Decision |
|---|---|---|
| `qwen/omni-analysis.ts:145` | `omni-unified-system` | viewing context → parametrize (Task 42) |
| `qwen/omni-analysis.ts:399` | `omni-unified-user` | viewing context → parametrize (Task 42) |
| `qwen/split/prompts.ts:23` (`SENSOR_FRAME`, used by 3 prompts) | `split-video-system`, `split-audio-system`, `split-coherence-system` | viewing context → parametrize (Task 42) |
| `qwen/split/run.ts:176,192` (not in the spec's list, same sentence as omni:399) | `split-video-user`, `split-audio-user` | viewing context → parametrize (Task 42) |
| `apollo-core.ts:237` | `apollo-system` | viewing context → parametrize (Task 43) |
| `wave3/fold-prompts.ts:36` | `fold-system` | viewing context → parametrize (Task 43) |
| `pipeline.ts:692-693` | `text-analysis-system`, `text-analysis-user` | viewing context → parametrize (Task 43) |
| `wave3/persona-prompts.ts:39,52,60` | — | LEFT: `buildPersonaSystemPrompt` has no caller in `src` (the 10-pass it served was deleted in Phase 4 Plan 05; `grep -rn "buildPersonaSystemPrompt" src --include=*.ts \| grep -v __tests__` shows only its own definition). No run sends it. |
| `flash/flash-prompts.ts:169,334,466,610` | — | LEFT, moved to PR4 (owner decision 2026-12-07): the text SIM (ideas/hooks/script/react/simulate runners), not reached from `/api/analyze`; no Test run sends them. |
| `packs/socials.ts:64` | — | LEFT: `populations.description` is a descriptor; no prompt reads it (`grep -rn "populations\." src` → only two tests). |
| `apollo-core.ts:204` (§4.1 "**TikTok** — 10–20s…") | inside `apollo-system` | LEFT: knowledge (one of three per-platform calibrations, IG Reels has its own line) — naming the platform at :237 is what lets Apollo pick the IG line. |

- [ ] **Step 1: Write the failing test**

Before writing anything, prove no prompt has moved yet on this branch:

```bash
git fetch origin && git diff --quiet origin/main -- src/lib/engine/qwen src/lib/engine/apollo-core.ts src/lib/engine/wave3/fold-prompts.ts src/lib/engine/wave3/fold.ts src/lib/engine/deepseek.ts && echo UNCHANGED
git diff -U0 origin/main -- src/lib/engine/pipeline.ts | grep -cE '^[-+][^-+].*(TikTok|content analyst)'
```
The first must print `UNCHANGED`; the second must print `0`. `pipeline.ts` is NOT unchanged on this branch — Part A's
Tasks 2–3 rewrote the link branch's download lines (`fetchVideoMedia`, `download_failed`) — so it is checked for
prompt text only: none of Part A's lines names TikTok or the analyst. If either check fails, STOP and report the diff
to the plan author: fixtures captured on a moved prompt would lock the move in.

```ts
// src/lib/engine/__tests__/platform-prompts.test.ts
/**
 * Platform prompts — TikTok runs stay byte-identical; Instagram runs name Instagram Reels
 * (spec 2026-12-07 §2-D).
 *
 * Every prompt that names TikTok as the place a video is watched is rendered here the way the app
 * SENDS it, and compared byte for byte with the text captured BEFORE the Instagram change
 * (fixtures/tiktok-prompts/*.txt). TikTok scores cannot move if TikTok prompts cannot move.
 *
 * Replaced only at the boundaries this test cannot run: DashScope (openai), ffmpeg + the audio
 * bucket for the split's audio track, and Supabase for the pipeline's reads. Every model call gets
 * an answer its caller rejects, so each caller makes its first call and the FIRST call of each kind
 * is the one compared. Apollo's call is aborted instead: Apollo waits 1 s and 3 s before retrying a
 * bad answer, and an aborted call is not retried.
 *
 * The fixtures are captured ONCE, on a tree with no prompt edit, and never regenerated:
 *   CAPTURE_TIKTOK_PROMPTS=1 NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/platform-prompts.test.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

const { mockCreate } = vi.hoisted(() => {
  // The unified omni read runs only with the modality split off. The split's legs are rendered by
  // calling runModalitySplit directly, which does not read this flag.
  process.env.ENGINE_AUDIO_SPLIT = "false";
  process.env.DASHSCOPE_API_KEY = "test-key";
  return { mockCreate: vi.fn() };
});

vi.mock("openai", () => {
  const MockOpenAI = vi.fn(function (this: Record<string, unknown>) {
    this.chat = { completions: { create: mockCreate } };
  });
  return { default: MockOpenAI };
});
vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() })),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn() }));
// ffmpeg + the private audio bucket: the split's I/O. A parked track is all the legs need to be called.
vi.mock("@/lib/engine/qwen/split/audio-track", () => ({
  extractAudioTrack: vi.fn(async () => Buffer.from("not really an mp3")),
  parkAudioAndSign: vi.fn(async () => ({ path: "split/guard.mp3", signedUrl: "https://supabase.test/audio/guard.mp3" })),
  dropParkedAudio: vi.fn(),
}));
// Supabase: the pipeline's creator-context read finds nothing (cold start).
vi.mock("@/lib/supabase/service", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gt", "gte", "is", "not", "or", "in", "order", "limit", "maybeSingle", "single"]) {
    chain[m] = () => chain;
  }
  chain.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
  return {
    createServiceClient: () => ({
      from: () => chain,
      rpc: async () => ({ error: null }),
      storage: { from: () => ({}) },
    }),
  };
});

import { analyzeVideoWithOmni } from "@/lib/engine/qwen/omni-analysis";
import { runModalitySplit } from "@/lib/engine/qwen/split/run";
import { COHERENCE_SYSTEM_PROMPT } from "@/lib/engine/qwen/split/prompts";
import { runPredictionPipeline } from "@/lib/engine/pipeline";
import { resetCircuitBreaker } from "@/lib/engine/deepseek";
import { runFold } from "@/lib/engine/wave3/fold";
import { selectPersonaSlots } from "@/lib/engine/wave3/persona-registry";

// ── inputs (fixed: the fixtures were rendered from exactly these) ─────────────────────────────
const FIXTURES = join(__dirname, "fixtures", "tiktok-prompts");
const CAPTURE = process.env.CAPTURE_TIKTOK_PROMPTS === "1";
const VIDEO_URL = "https://supabase.test/videos/guard.mp4";
const HINTS = { niche: "fitness", content_type: "tutorial" };
const TEXT_INPUT = {
  input_mode: "text" as const,
  content_text: "Three gym mistakes every beginner makes in their first month",
  content_type: "video" as const,
  mode: "score" as const,
};
const FOLD_SLOTS = selectPersonaSlots("vlog", "comedy");
const FOLD_SEGMENTS = [
  { idx: 0, t_start: 0, t_end: 3, is_hook_zone: true, visual_event: "a", audio_event: "" },
  { idx: 1, t_start: 3, t_end: 8, is_hook_zone: false, visual_event: "b", audio_event: "" },
];
const ONE_PLAY = [{ seed: 7, temperature: 0 }];
const APOLLO_HEAD = "# Apollo Knowledge Core";

/** Where each guarded prompt names TikTok as the place the video is watched: the one phrase an Instagram run swaps. */
const TIKTOK_PHRASE: Record<string, string> = {
  "omni-unified-system": "You are an expert TikTok content analyst",
  "omni-unified-user": "Analyze this TikTok video and return",
  "split-video-system": "You are an expert TikTok content analyst",
  "split-video-user": "Watch this TikTok video and return",
  "split-audio-system": "You are an expert TikTok content analyst",
  "split-audio-user": "Listen to this TikTok audio track",
  "split-coherence-system": "You are an expert TikTok content analyst",
  "apollo-system": "for one TikTok video (JSON below)",
  "fold-system": "You are simulating TEN TikTok viewers",
  "text-analysis-system": "You are a TikTok content analyst.",
  "text-analysis-user": "Analyze this TikTok content:",
};

// ── reading what was sent ─────────────────────────────────────────────────────────────────────
type Part = { type: string; text?: string };
type Sent = { model?: string; messages: Array<{ role: string; content: string | Part[] }> };

const sent = (): Sent[] => mockCreate.mock.calls.map((call) => call[0] as Sent);
const textOf = (content: string | Part[] | undefined): string =>
  typeof content === "string"
    ? content
    : (content ?? []).filter((p) => p.type === "text").map((p) => p.text ?? "").join("");
const systemOf = (s: Sent): string => textOf(s.messages.find((m) => m.role === "system")?.content);
const userOf = (s: Sent): string => textOf(s.messages.find((m) => m.role === "user")?.content);
const watchesVideo = (s: Sent): boolean => {
  const user = s.messages.find((m) => m.role === "user")?.content;
  return Array.isArray(user) && user.some((p) => p.type === "video_url");
};

const isUnifiedOmni = (s: Sent) => watchesVideo(s) && userOf(s).startsWith("Analyze this ");
const isVideoLeg = (s: Sent) => userOf(s).startsWith("Watch this ");
const isAudioLeg = (s: Sent) => userOf(s).startsWith("Listen to this ");
const isTextAnalysis = (s: Sent) => systemOf(s).includes(" content analyst. Analyze the provided content");
const isApollo = (s: Sent) => systemOf(s).startsWith(APOLLO_HEAD);
const isFold = (s: Sent) => systemOf(s).startsWith("You are simulating TEN ");

function firstCall(match: (s: Sent) => boolean, what: string): Sent {
  const hit = sent().find(match);
  if (!hit) throw new Error(`no DashScope call for ${what}`);
  return hit;
}

/** Every model call gets an answer its caller rejects; Apollo's is aborted (no 1 s + 3 s retry wait). */
function answerEverything(): void {
  resetCircuitBreaker();
  mockCreate.mockReset();
  mockCreate.mockImplementation(async (params: Sent) => {
    if (systemOf(params).startsWith(APOLLO_HEAD)) {
      const aborted = new Error("aborted by the prompt guard");
      aborted.name = "AbortError";
      throw aborted;
    }
    return { choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
  });
}

const fixture = (name: string): string => readFileSync(join(FIXTURES, `${name}.txt`), "utf8");

/** The TikTok text holds `from` once, and `actual` is that text with only `from` swapped for `to`. */
function expectOnlySwap(actual: string, name: string, from: string, to: string): void {
  const tiktok = fixture(name);
  expect(tiktok.split(from), `${name} holds "${from}" once`).toHaveLength(2);
  expect(actual, name).toBe(tiktok.replace(from, to));
}

/** Every guarded prompt of a TikTok run, called with NO platform (what every caller did before the change). */
async function renderTikTokPrompts(): Promise<Record<string, string>> {
  answerEverything();
  await analyzeVideoWithOmni(VIDEO_URL, { ...HINTS });
  await runModalitySplit(VIDEO_URL, { ...HINTS });
  await runPredictionPipeline({ ...TEXT_INPUT });
  await runFold(FOLD_SLOTS, FOLD_SEGMENTS as never, "hook", [], null, undefined, undefined, ONE_PLAY).catch(() => undefined);

  const unified = firstCall(isUnifiedOmni, "the unified omni read");
  const videoLeg = firstCall(isVideoLeg, "the split's video leg");
  const audioLeg = firstCall(isAudioLeg, "the split's audio leg");
  const textAnalysis = firstCall(isTextAnalysis, "the text analysis");
  return {
    "omni-unified-system": systemOf(unified),
    "omni-unified-user": userOf(unified),
    "split-video-system": systemOf(videoLeg),
    "split-video-user": userOf(videoLeg),
    "split-audio-system": systemOf(audioLeg),
    "split-audio-user": userOf(audioLeg),
    "split-coherence-system": COHERENCE_SYSTEM_PROMPT,
    "apollo-system": systemOf(firstCall(isApollo, "Apollo")),
    "fold-system": systemOf(firstCall(isFold, "the fold")),
    "text-analysis-system": systemOf(textAnalysis),
    "text-analysis-user": userOf(textAnalysis),
  };
}

describe("TikTok prompts are byte-identical to the text captured before the Instagram change", () => {
  it("every guarded prompt, as sent, equals its fixture", async () => {
    const rendered = await renderTikTokPrompts();
    expect(Object.keys(rendered).sort()).toEqual(Object.keys(TIKTOK_PHRASE).sort());
    if (CAPTURE) {
      mkdirSync(FIXTURES, { recursive: true });
      for (const [name, text] of Object.entries(rendered)) writeFileSync(join(FIXTURES, `${name}.txt`), text, "utf8");
      return;
    }
    for (const [name, text] of Object.entries(rendered)) expect(text, name).toBe(fixture(name));
  }, 30_000);

  it.each(Object.entries(TIKTOK_PHRASE))("%s names TikTok once, at the phrase an Instagram run swaps", (name, phrase) => {
    if (CAPTURE) return;
    expect(fixture(name).split(phrase)).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/platform-prompts.test.ts`
Expected: FAIL with `ENOENT: no such file or directory, open '…/fixtures/tiktok-prompts/omni-unified-system.txt'` (no fixture yet). If it fails with `no DashScope call for …` instead, a predicate does not match today's text: fix the predicate in the test (never a prompt) and re-run.

- [ ] **Step 3: Capture the fixtures (the "implementation" of a guard)**

Run: `CAPTURE_TIKTOK_PROMPTS=1 NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/platform-prompts.test.ts`
Expected: PASS. Then check what was written:

```bash
ls src/lib/engine/__tests__/fixtures/tiktok-prompts/ | wc -l   # 11
grep -c "TikTok" src/lib/engine/__tests__/fixtures/tiktok-prompts/*.txt   # every file ≥ 1
head -c 120 src/lib/engine/__tests__/fixtures/tiktok-prompts/fold-system.txt   # "You are simulating TEN TikTok viewers watching a video. …"
```

- [ ] **Step 4: Run test to verify it passes**
Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/platform-prompts.test.ts` (no capture flag) — Expected: PASS (12 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/__tests__/platform-prompts.test.ts src/lib/engine/__tests__/fixtures/tiktok-prompts
git commit -m "test(engine): capture every TikTok prompt as sent, before the Instagram change

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 42: Perception prompts name the platform (omni unified read + the modality split)

**Files:**
- Modify: `src/lib/engine/qwen/omni-analysis.ts:38-42, 139-145, 351-354, 399`
- Modify: `src/lib/engine/qwen/split/prompts.ts:15-26, 32-33, 110-111, 179-193`
- Modify: `src/lib/engine/qwen/split/run.ts:43-46, 160-209, 336`
- Test: `src/lib/engine/__tests__/platform-prompts.test.ts`

**Interfaces:**
- Consumes: `PLATFORM_FRAME`, `oneVideo` (Task 40); `VideoPlatform` (Part A); the Task 41 helpers.
- Produces:
  - `OmniAnalysisOptions.platform?: VideoPlatform` (default TikTok) — `analyzeVideoWithOmni(url, { …, platform })`
  - `SplitOptions.platform?: VideoPlatform`
  - `buildVideoLegSystemPrompt(platform: VideoPlatform = "tiktok")`, `buildAudioLegSystemPrompt(platform: VideoPlatform = "tiktok")`
  - `coherenceSystemPrompt(platform: VideoPlatform = "tiktok"): string`; `COHERENCE_SYSTEM_PROMPT` stays (= the TikTok one)

- [ ] **Step 1: Write the failing test**

In `src/lib/engine/__tests__/platform-prompts.test.ts`:

Replace the import line
```ts
import { COHERENCE_SYSTEM_PROMPT } from "@/lib/engine/qwen/split/prompts";
```
with
```ts
import { COHERENCE_SYSTEM_PROMPT, coherenceSystemPrompt } from "@/lib/engine/qwen/split/prompts";
import type { VideoPlatform } from "@/lib/platform/video-link";
```

Add after the `TIKTOK_PHRASE` map:
```ts
/** The Instagram phrase for each guarded prompt: "Instagram Reels" for the feed, "Instagram Reel" for one video. */
const INSTAGRAM_PHRASE: Record<string, string> = {
  "omni-unified-system": "You are an expert Instagram Reels content analyst",
  "omni-unified-user": "Analyze this Instagram Reel and return",
  "split-video-system": "You are an expert Instagram Reels content analyst",
  "split-video-user": "Watch this Instagram Reel and return",
  "split-audio-system": "You are an expert Instagram Reels content analyst",
  "split-audio-user": "Listen to this Instagram Reel audio track",
  "split-coherence-system": "You are an expert Instagram Reels content analyst",
  "apollo-system": "for one Instagram Reel (JSON below)",
  "fold-system": "You are simulating TEN Instagram Reels viewers",
  "text-analysis-system": "You are an Instagram Reels content analyst.",
  "text-analysis-user": "Analyze this Instagram Reels content:",
};
```

Append at the end of the file:
```ts
/** The perception prompts (omni's unified read and the split's three) of a run on `platform`, as sent. */
async function renderPerception(platform: VideoPlatform): Promise<Record<string, string>> {
  answerEverything();
  await analyzeVideoWithOmni(VIDEO_URL, { ...HINTS, platform });
  await runModalitySplit(VIDEO_URL, { ...HINTS, platform });
  const unified = firstCall(isUnifiedOmni, "the unified omni read");
  const videoLeg = firstCall(isVideoLeg, "the split's video leg");
  const audioLeg = firstCall(isAudioLeg, "the split's audio leg");
  return {
    "omni-unified-system": systemOf(unified),
    "omni-unified-user": userOf(unified),
    "split-video-system": systemOf(videoLeg),
    "split-video-user": userOf(videoLeg),
    "split-audio-system": systemOf(audioLeg),
    "split-audio-user": userOf(audioLeg),
    "split-coherence-system": coherenceSystemPrompt(platform),
  };
}

describe("perception prompts name the run's platform", () => {
  it("platform 'tiktok' sends exactly the TikTok fixtures", async () => {
    for (const [name, text] of Object.entries(await renderPerception("tiktok"))) expect(text, name).toBe(fixture(name));
    expect(coherenceSystemPrompt()).toBe(fixture("split-coherence-system"));
  });

  it("platform 'instagram' swaps the platform phrase and nothing else", async () => {
    for (const [name, text] of Object.entries(await renderPerception("instagram"))) {
      expectOnlySwap(text, name, TIKTOK_PHRASE[name]!, INSTAGRAM_PHRASE[name]!);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/platform-prompts.test.ts`
Expected: FAIL — `TypeError: coherenceSystemPrompt is not a function` in both new tests (the Task 41 tests still pass).

- [ ] **Step 3: Write minimal implementation**

⚠️ In every template literal below, only the line shown changes. The lines inside the template stay byte-for-byte (do not re-indent them when a `const` becomes a function body). The guard proves it.

**`src/lib/engine/qwen/omni-analysis.ts`**

After the import block (after line 23, `import { audioMixViolation, blankAudioMix } from "./audio-mix";`) add:
```ts
import { oneVideo, PLATFORM_FRAME } from "../platform-frame";
import type { VideoPlatform } from "@/lib/platform/video-link";
```

Lines 38-42, current:
```ts
export interface OmniAnalysisOptions {
  niche?:        string;
  content_type?: string;
  onEvent?:      StageEventCallback;
}
```
New:
```ts
export interface OmniAnalysisOptions {
  niche?:        string;
  content_type?: string;
  onEvent?:      StageEventCallback;
  /** The platform the video is watched on (spec 2026-12-07 §2-D). Absent = TikTok, byte-identical. */
  platform?:     VideoPlatform;
}
```

Lines 139-145, current:
```ts
// T3.4 (2026-06-07): the niche/content-type hints were interpolated INTO this system
// prompt, busting the DashScope omni prefix-cache once per niche/content-type combo (the
// system prefix is the cache key; any per-request variance = a fresh miss). They moved to
// the VOLATILE user message (buildUserHints) so the system prefix is byte-stable across all
// runs. `opts` is accepted (signature compat) but no longer read here.
export function buildSystemPrompt(_opts: OmniAnalysisOptions = {}): string {
  return `You are an expert TikTok content analyst operating as a pure PERCEPTION sensor. Watch the provided video and return a single JSON object describing WHAT YOU PERCEIVE — the objective sensor reading. You do NOT grade, score holistically, or give improvement advice; a separate expert judge interprets your perception. All scores are 0-10 unless noted otherwise and are PERCEPTUAL measurements (e.g. how loud/clear/fast), not quality verdicts.
```
New:
```ts
// T3.4 (2026-06-07): the niche/content-type hints were interpolated INTO this system
// prompt, busting the DashScope omni prefix-cache once per niche/content-type combo (the
// system prefix is the cache key; any per-request variance = a fresh miss). They moved to
// the VOLATILE user message (buildUserHints). The one value read here is `opts.platform`: it
// names the feed (TikTok / Instagram Reels), so the prefix is byte-stable PER PLATFORM.
export function buildSystemPrompt(opts: OmniAnalysisOptions = {}): string {
  return `You are an expert ${PLATFORM_FRAME[opts.platform ?? "tiktok"].feed} content analyst operating as a pure PERCEPTION sensor. Watch the provided video and return a single JSON object describing WHAT YOU PERCEIVE — the objective sensor reading. You do NOT grade, score holistically, or give improvement advice; a separate expert judge interprets your perception. All scores are 0-10 unless noted otherwise and are PERCEPTUAL measurements (e.g. how loud/clear/fast), not quality verdicts.
```

Lines 351-354, current:
```ts
    const split = await runModalitySplit(videoUrl, {
      niche: opts.niche,
      content_type: opts.content_type,
    });
```
New:
```ts
    const split = await runModalitySplit(videoUrl, {
      niche: opts.niche,
      content_type: opts.content_type,
      platform: opts.platform,
    });
```

Line 399, current:
```ts
                  text: `Analyze this TikTok video and return the JSON object as specified.${buildUserHints(opts)}`,
```
New:
```ts
                  text: `Analyze this ${oneVideo(opts.platform ?? "tiktok")} and return the JSON object as specified.${buildUserHints(opts)}`,
```

**`src/lib/engine/qwen/split/prompts.ts`**

Lines 15-17 (header comment), current:
```ts
 * Both system prompts are byte-stable (no per-request interpolation) so the DashScope prefix
 * cache keeps hitting — the same reason T3.4 moved the niche hints out of the omni system
 * prompt and into the volatile user message.
```
New:
```ts
 * Every system prompt is byte-stable PER PLATFORM (the only interpolation is the platform's feed
 * name, spec 2026-12-07 §2-D) so the DashScope prefix cache keeps hitting — the same reason T3.4
 * moved the niche hints out of the omni system prompt and into the volatile user message.
```

After line 18 (` */`, the end of the header comment) add:
```ts

import { PLATFORM_FRAME } from "../../platform-frame";
import type { VideoPlatform } from "@/lib/platform/video-link";
```

Lines 20-26, current:
```ts
/** Shared preamble — the perception-sensor framing, kept identical to the unified read so the
 *  substrate Apollo reasons over does not shift in tone across the flag. */
const SENSOR_FRAME =
  "You are an expert TikTok content analyst operating as a pure PERCEPTION sensor. You do NOT " +
  "grade, score holistically, or give improvement advice; a separate expert judge interprets " +
  "your perception. All scores are 0-10 unless noted otherwise and are PERCEPTUAL measurements " +
  "(e.g. how loud/clear/fast), not quality verdicts.";
```
New:
```ts
/** Shared preamble — the perception-sensor framing, kept identical to the unified read so the
 *  substrate Apollo reasons over does not shift in tone across the flag. Names the platform's feed. */
function sensorFrame(platform: VideoPlatform): string {
  return (
    `You are an expert ${PLATFORM_FRAME[platform].feed} content analyst operating as a pure PERCEPTION sensor. You do NOT ` +
    "grade, score holistically, or give improvement advice; a separate expert judge interprets " +
    "your perception. All scores are 0-10 unless noted otherwise and are PERCEPTUAL measurements " +
    "(e.g. how loud/clear/fast), not quality verdicts."
  );
}
```

Lines 32-33, current:
```ts
export function buildVideoLegSystemPrompt(): string {
  return `${SENSOR_FRAME}
```
New:
```ts
export function buildVideoLegSystemPrompt(platform: VideoPlatform = "tiktok"): string {
  return `${sensorFrame(platform)}
```

Lines 110-111, current:
```ts
export function buildAudioLegSystemPrompt(): string {
  return `${SENSOR_FRAME}
```
New:
```ts
export function buildAudioLegSystemPrompt(platform: VideoPlatform = "tiktok"): string {
  return `${sensorFrame(platform)}
```

Lines 179-180, current:
```ts
export const COHERENCE_SYSTEM_PROMPT =
  `${SENSOR_FRAME}
```
New:
```ts
export function coherenceSystemPrompt(platform: VideoPlatform = "tiktok"): string {
  return `${sensorFrame(platform)}
```

Line 193, current (the last line of the coherence template):
```ts
Judge ONLY from the descriptions given. If the audio side reports silence or music-only, score how well that suits the footage rather than penalising the absence of speech.`;
```
New:
```ts
Judge ONLY from the descriptions given. If the audio side reports silence or music-only, score how well that suits the footage rather than penalising the absence of speech.`;
}

/** The TikTok coherence prompt as a constant — what every caller used before the platform existed. */
export const COHERENCE_SYSTEM_PROMPT = coherenceSystemPrompt("tiktok");
```

**`src/lib/engine/qwen/split/run.ts`**

Lines 43-46, current:
```ts
import {
  buildAudioLegSystemPrompt, buildCoherenceUserMessage, buildSplitUserHints,
  buildVideoLegSystemPrompt, COHERENCE_SYSTEM_PROMPT,
} from "./prompts";
```
New:
```ts
import {
  buildAudioLegSystemPrompt, buildCoherenceUserMessage, buildSplitUserHints,
  buildVideoLegSystemPrompt, coherenceSystemPrompt,
} from "./prompts";
import { oneVideo, PLATFORM_FRAME } from "../../platform-frame";
import type { VideoPlatform } from "@/lib/platform/video-link";
```

Lines 160-163, current:
```ts
export interface SplitOptions {
  niche?: string;
  content_type?: string;
}
```
New:
```ts
export interface SplitOptions {
  niche?: string;
  content_type?: string;
  /** The platform the video is watched on (spec 2026-12-07 §2-D). Absent = TikTok, byte-identical. */
  platform?: VideoPlatform;
}
```

In `runVideoLeg` (lines 169-182), current:
```ts
    systemPrompt: buildVideoLegSystemPrompt(),
    userContent: [
      { type: "video_url", video_url: { url: videoUrl } },
      { type: "text", text: `Watch this TikTok video and return the JSON object as specified.${buildSplitUserHints(opts)}` },
    ],
```
New:
```ts
    systemPrompt: buildVideoLegSystemPrompt(opts.platform),
    userContent: [
      { type: "video_url", video_url: { url: videoUrl } },
      { type: "text", text: `Watch this ${oneVideo(opts.platform ?? "tiktok")} and return the JSON object as specified.${buildSplitUserHints(opts)}` },
    ],
```

In `runAudioLeg` (lines 184-199), current:
```ts
    systemPrompt: buildAudioLegSystemPrompt(),
    userContent: [
      // The shape the spike proved on qwen3.5-omni-flash: `input_audio` carrying a signed URL.
      { type: "input_audio", input_audio: { data: audioUrl, format: "mp3" } },
      { type: "text", text: `Listen to this TikTok audio track and return the JSON object as specified.${buildSplitUserHints(opts)}` },
    ],
```
New:
```ts
    systemPrompt: buildAudioLegSystemPrompt(opts.platform),
    userContent: [
      // The shape the spike proved on qwen3.5-omni-flash: `input_audio` carrying a signed URL.
      { type: "input_audio", input_audio: { data: audioUrl, format: "mp3" } },
      { type: "text", text: `Listen to this ${PLATFORM_FRAME[opts.platform ?? "tiktok"].video} audio track and return the JSON object as specified.${buildSplitUserHints(opts)}` },
    ],
```

Lines 201-205, current:
```ts
function runCoherence(video: VideoLegResult, audio: AudioLegResult) {
  return callLeg({
    label: "coherence",
    model: QWEN_REASONING_MODEL,
    systemPrompt: COHERENCE_SYSTEM_PROMPT,
```
New:
```ts
function runCoherence(video: VideoLegResult, audio: AudioLegResult, platform: VideoPlatform | undefined) {
  return callLeg({
    label: "coherence",
    model: QWEN_REASONING_MODEL,
    systemPrompt: coherenceSystemPrompt(platform),
```

Line 336, current:
```ts
    const coherenceOut = await runCoherence(videoOut.data, audio);
```
New:
```ts
    const coherenceOut = await runCoherence(videoOut.data, audio, opts.platform);
```

- [ ] **Step 4: Run test to verify it passes**
Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/platform-prompts.test.ts src/lib/engine/__tests__/omni-analysis-verbatim.test.ts src/lib/engine/__tests__/omni-analysis-critical-field-retry.test.ts src/lib/engine/qwen/split/__tests__/merge.test.ts` — Expected: PASS (the Task 41 guard is still green: TikTok text did not move).
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/qwen/omni-analysis.ts src/lib/engine/qwen/split/prompts.ts src/lib/engine/qwen/split/run.ts src/lib/engine/__tests__/platform-prompts.test.ts
git commit -m "feat(engine): perception prompts name Instagram Reels on an Instagram run

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 43: Reasoning prompts name the platform (Apollo, the fold, the text analysis)

**Files:**
- Create: `src/lib/engine/text-analysis-prompt.ts`
- Modify: `src/lib/engine/apollo-core.ts:235, 237, 248, 256`
- Modify: `src/lib/engine/deepseek.ts:13, 480-500, 555`
- Modify: `src/lib/engine/wave3/fold-prompts.ts:22-25, 36, 140`
- Modify: `src/lib/engine/wave3/fold.ts:32-38, 533-547, 561`
- Modify: `src/lib/engine/pipeline.ts:696-699` (691-694 on main; Part A's Task 3 added 5 lines above)
- Test: `src/lib/engine/__tests__/platform-prompts.test.ts`

**Interfaces:**
- Consumes: `PLATFORM_FRAME`, `oneVideo`, `withArticle` (Task 40); Task 41/42 test helpers and `INSTAGRAM_PHRASE`.
- Produces:
  - `apolloSystemPrompt(platform: VideoPlatform = "tiktok"): string` (`APOLLO_SYSTEM_PROMPT` and `APOLLO_INSTRUCTION` stay, = TikTok)
  - `DeepSeekInput.platform?: VideoPlatform`
  - `foldSystemPrompt(platform: VideoPlatform = "tiktok"): string` (`STABLE_FOLD_SYSTEM_PROMPT` stays, = TikTok)
  - `runFold(slots, segments, verbatim, emotionArc, videoUrl, onStageEvent?, audienceRepaint?, plays?, platform: VideoPlatform = "tiktok")`
  - `textAnalysisMessages(contentText: string | undefined, platform?: VideoPlatform): [{ role: "system"; content: string }, { role: "user"; content: string }]`

Left as it is, on purpose: the archetype definitions embedded in the fold prompt (`wave3/persona-registry.ts:104-120, 268, 474, 547` — "You scroll TikTok…", "~30% of TikTok FYP") stay TikTok-worded on an Instagram run. Rewriting how each viewer behaves on Reels is the Instagram behaviour model the spec rules out of scope (owner decision, 2026-12-07); only the fold's opening sentence names the feed, and the fold returns numbers only, so none of those words reaches the creator.

- [ ] **Step 1: Write the failing test**

In `src/lib/engine/__tests__/platform-prompts.test.ts`, replace the import line
```ts
import { resetCircuitBreaker } from "@/lib/engine/deepseek";
```
with
```ts
import { reasonWithDeepSeek, resetCircuitBreaker } from "@/lib/engine/deepseek";
import { apolloSystemPrompt } from "@/lib/engine/apollo-core";
import { foldSystemPrompt } from "@/lib/engine/wave3/fold-prompts";
import { textAnalysisMessages } from "@/lib/engine/text-analysis-prompt";
import type { AnalysisInput } from "@/lib/engine/types";
import { makeGeminiAnalysis, makeRuleScoreResult, makeTrendEnrichment } from "./factories";
```

Append at the end of the file:
```ts
/** The reasoning prompts (Apollo, the fold, the text analysis) of a run on `platform`, as sent. */
async function renderReasoning(platform: VideoPlatform): Promise<Record<string, string>> {
  answerEverything();
  await reasonWithDeepSeek({
    input: { ...TEXT_INPUT } as AnalysisInput,
    gemini_analysis: makeGeminiAnalysis(),
    rule_result: makeRuleScoreResult(),
    trend_enrichment: makeTrendEnrichment(),
    platform,
  });
  await runFold(FOLD_SLOTS, FOLD_SEGMENTS as never, "hook", [], null, undefined, undefined, ONE_PLAY, platform).catch(() => undefined);
  const [system, user] = textAnalysisMessages(TEXT_INPUT.content_text, platform);
  return {
    "apollo-system": systemOf(firstCall(isApollo, "Apollo")),
    "fold-system": systemOf(firstCall(isFold, "the fold")),
    "text-analysis-system": system.content,
    "text-analysis-user": user.content,
  };
}

describe("reasoning prompts name the run's platform", () => {
  it("platform 'tiktok' sends exactly the TikTok fixtures, and so does no platform", async () => {
    for (const [name, text] of Object.entries(await renderReasoning("tiktok"))) expect(text, name).toBe(fixture(name));
    expect(apolloSystemPrompt()).toBe(fixture("apollo-system"));
    expect(foldSystemPrompt()).toBe(fixture("fold-system"));
    const [system, user] = textAnalysisMessages(TEXT_INPUT.content_text);
    expect(system.content).toBe(fixture("text-analysis-system"));
    expect(user.content).toBe(fixture("text-analysis-user"));
  });

  it("platform 'instagram' swaps the platform phrase and nothing else", async () => {
    for (const [name, text] of Object.entries(await renderReasoning("instagram"))) {
      expectOnlySwap(text, name, TIKTOK_PHRASE[name]!, INSTAGRAM_PHRASE[name]!);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/platform-prompts.test.ts`
Expected: FAIL with `Failed to resolve import "@/lib/engine/text-analysis-prompt"`.

- [ ] **Step 3: Write minimal implementation**

⚠️ Same rule as Task 42: only the lines shown change; template contents are not re-indented.

**Create `src/lib/engine/text-analysis-prompt.ts`:**
```ts
/**
 * The text analysis of a run with no video to watch (text mode, or a link whose video could not be
 * read): the five craft factors from the words alone. Lifted verbatim from pipeline.ts so the
 * platform can be named (spec 2026-12-07 §2-D); the TikTok messages are byte-identical to the
 * inline ones they replace (guard: __tests__/platform-prompts.test.ts).
 */
import type { VideoPlatform } from "@/lib/platform/video-link";
import { PLATFORM_FRAME, withArticle } from "./platform-frame";

export function textAnalysisMessages(
  contentText: string | undefined,
  platform: VideoPlatform = "tiktok",
): [{ role: "system"; content: string }, { role: "user"; content: string }] {
  const feed = PLATFORM_FRAME[platform].feed;
  return [
    { role: "system", content: `You are ${withArticle(feed)} content analyst. Analyze the provided content and return a JSON object with fields: factors (array of 5 with name, score 0-10, rationale, improvement_tip), overall_impression (string), content_summary (string). Factor names must be exactly: Scroll-Stop Power, Completion Pull, Rewatch Potential, Share Trigger, Emotional Charge.` },
    { role: "user", content: `Analyze this ${feed} content:\n\n${contentText ?? "(no text provided)"}` },
  ];
}
```

**`src/lib/engine/pipeline.ts`** — add to the imports (after line 20, `import { normalizeInput } from "./normalize";`):
```ts
import { textAnalysisMessages } from "./text-analysis-prompt";
```
Lines 696-699, current:
```ts
          messages: [
            { role: "system", content: "You are a TikTok content analyst. Analyze the provided content and return a JSON object with fields: factors (array of 5 with name, score 0-10, rationale, improvement_tip), overall_impression (string), content_summary (string). Factor names must be exactly: Scroll-Stop Power, Completion Pull, Rewatch Potential, Share Trigger, Emotional Charge." },
            { role: "user",   content: `Analyze this TikTok content:\n\n${validated.content_text ?? "(no text provided)"}` },
          ],
```
New (Task 46 adds the platform argument):
```ts
          messages: textAnalysisMessages(validated.content_text),
```

**`src/lib/engine/apollo-core.ts`** — the file has no imports today. After the file's header comment (the ` */` that closes it, before line 36 `// KNOWLEDGE_CORE — the full distilled brain…`) add:
```ts
import { oneVideo } from "./platform-frame";
import type { VideoPlatform } from "@/lib/platform/video-link";
```
Line 235, current:
```ts
export const APOLLO_INSTRUCTION = `You are Apollo, the expert short-form content assessor defined by the Knowledge Core above. It is your ONLY rubric — do not invent criteria outside it.
```
New:
```ts
function apolloInstruction(oneVideoNoun: string): string {
  return `You are Apollo, the expert short-form content assessor defined by the Knowledge Core above. It is your ONLY rubric — do not invent criteria outside it.
```
Line 237, current:
```ts
You are handed the structured SENSOR signals for one TikTok video (JSON below), produced by a multimodal model that watched it. Using strictly the Knowledge Core frameworks, produce your assessment:
```
New:
```ts
You are handed the structured SENSOR signals for one ${oneVideoNoun} (JSON below), produced by a multimodal model that watched it. Using strictly the Knowledge Core frameworks, produce your assessment:
```
Line 248 (the template's last line) ends with `Be specific and concrete.\`;` — keep the line and add after it:
```ts
}

/** The TikTok instruction — what every caller used before the platform existed. */
export const APOLLO_INSTRUCTION = apolloInstruction(oneVideo("tiktok"));
```
After line 256 (`export const APOLLO_SYSTEM_PROMPT = \`${KNOWLEDGE_CORE}\n\n---\n\n${APOLLO_INSTRUCTION}\`;`) add:
```ts

const INSTAGRAM_APOLLO_SYSTEM_PROMPT = `${KNOWLEDGE_CORE}\n\n---\n\n${apolloInstruction(oneVideo("instagram"))}`;

/**
 * The Apollo system prefix for the run's platform — byte-stable per platform; the TikTok one IS
 * APOLLO_SYSTEM_PROMPT. Only "one TikTok video" changes: §4.1 already calibrates IG Reels on its own
 * line, and naming the platform is what lets Apollo score against it (spec 2026-12-07 §2-D).
 */
export function apolloSystemPrompt(platform: VideoPlatform = "tiktok"): string {
  return platform === "instagram" ? INSTAGRAM_APOLLO_SYSTEM_PROMPT : APOLLO_SYSTEM_PROMPT;
}
```

**`src/lib/engine/deepseek.ts`**

Line 13, current:
```ts
import { APOLLO_SYSTEM_PROMPT, PRESENT_SECTIONS } from "./apollo-core";
```
New:
```ts
import { apolloSystemPrompt, PRESENT_SECTIONS } from "./apollo-core";
import type { VideoPlatform } from "@/lib/platform/video-link";
```
In `interface DeepSeekInput` (lines 480-500), after the `videoUrl?: string | null;` member add:
```ts
  /** The platform the video is watched on (spec 2026-12-07 §2-D). Absent = TikTok, byte-identical. */
  platform?: VideoPlatform;
```
Line 555, current:
```ts
            { role: "system", content: APOLLO_SYSTEM_PROMPT }, // byte-stable knowledge core
```
New:
```ts
            { role: "system", content: apolloSystemPrompt(context.platform) }, // byte-stable per platform
```
Run `grep -n "APOLLO_SYSTEM_PROMPT" src/lib/engine/deepseek.ts` — only comment lines may remain.

**`src/lib/engine/wave3/fold-prompts.ts`**

After line 25 (`import type { SegmentGrid, EmotionArcPoint } from "../types";`) add:
```ts
import { PLATFORM_FRAME } from "../platform-frame";
import type { VideoPlatform } from "@/lib/platform/video-link";
```
Line 36, current:
```ts
export const STABLE_FOLD_SYSTEM_PROMPT = `You are simulating TEN TikTok viewers watching a video. Each viewer is one PERSONA SLOT listed in the user message; every slot is one of the archetypes defined below. An archetype can fill two slots or none.
```
New:
```ts
// The opening sentence names the platform's feed (spec 2026-12-07 §2-D); everything after it is the
// same for every platform. One build per platform at module load: byte-stable per platform (D-17).
function buildFoldSystemPrompt(feed: string): string {
  return `You are simulating TEN ${feed} viewers watching a video. Each viewer is one PERSONA SLOT listed in the user message; every slot is one of the archetypes defined below. An archetype can fill two slots or none.
```
Line 140, current:
```ts
- Output strict JSON only — no markdown, no code fences, no explanatory text`;
```
New:
```ts
- Output strict JSON only — no markdown, no code fences, no explanatory text`;
}

/** The TikTok fold prompt — what every caller used before the platform existed. */
export const STABLE_FOLD_SYSTEM_PROMPT = buildFoldSystemPrompt(PLATFORM_FRAME.tiktok.feed);
const INSTAGRAM_FOLD_SYSTEM_PROMPT = buildFoldSystemPrompt(PLATFORM_FRAME.instagram.feed);

/** The fold's system prompt for the run's platform. */
export function foldSystemPrompt(platform: VideoPlatform = "tiktok"): string {
  return platform === "instagram" ? INSTAGRAM_FOLD_SYSTEM_PROMPT : STABLE_FOLD_SYSTEM_PROMPT;
}
```

**`src/lib/engine/wave3/fold.ts`**

Lines 32-38, current:
```ts
import {
  STABLE_FOLD_SYSTEM_PROMPT,
  buildFoldUserContent,
  FoldResponseSchema,
  coerceFoldResponse,
  type FoldResponse,
} from "./fold-prompts";
```
New:
```ts
import {
  foldSystemPrompt,
  buildFoldUserContent,
  FoldResponseSchema,
  coerceFoldResponse,
  type FoldResponse,
} from "./fold-prompts";
import type { VideoPlatform } from "@/lib/platform/video-link";
```
Lines 545-547, current:
```ts
  // The plays to make. Callers leave it out; the measuring script passes its own to compare plans.
  plays: FoldPlay[] = foldPlays(),
): Promise<Wave3FoldOutcome> {
```
New:
```ts
  // The plays to make. Callers leave it out; the measuring script passes its own to compare plans.
  plays: FoldPlay[] = foldPlays(),
  // The platform the viewers watch on (spec 2026-12-07 §2-D): names the feed in the system prompt.
  platform: VideoPlatform = "tiktok",
): Promise<Wave3FoldOutcome> {
```
Line 561, current:
```ts
    { role: "system", content: STABLE_FOLD_SYSTEM_PROMPT }, // byte-stable cache prefix (D-17)
```
New:
```ts
    { role: "system", content: foldSystemPrompt(platform) }, // byte-stable cache prefix per platform (D-17)
```

- [ ] **Step 4: Run test to verify it passes**
Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/platform-prompts.test.ts src/lib/engine/__tests__/apollo-core.test.ts src/lib/engine/__tests__/deepseek.test.ts src/lib/engine/wave3/__tests__/fold-slot-contract.test.ts src/lib/engine/__tests__/pipeline.test.ts` — Expected: PASS (the Task 41 guard still green).
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/text-analysis-prompt.ts src/lib/engine/apollo-core.ts src/lib/engine/deepseek.ts src/lib/engine/wave3/fold-prompts.ts src/lib/engine/wave3/fold.ts src/lib/engine/pipeline.ts src/lib/engine/__tests__/platform-prompts.test.ts
git commit -m "feat(engine): Apollo, the fold and the text analysis name Instagram Reels on an Instagram run

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 44: `input_mode: "video_url"` and `platform` in the engine input, the hooks, and migration M2

**Files:**
- Create: `supabase/migrations/20261207120100_analysis_input_mode_video_url.sql`
- Modify: `src/lib/engine/types.ts:160-207, 218-220, 447`
- Modify: `src/lib/engine/normalize.ts:34, 47-55`
- Modify: `src/lib/engine/domain-pack.ts:51`
- Modify: `src/lib/engine/packs/socials.ts:74`
- Modify: `src/hooks/queries/use-analyze.ts:39-42`
- Modify: `src/hooks/queries/use-analysis-stream.ts:65-68`
- Test: `src/lib/engine/__tests__/analysis-input-schema.test.ts`, `src/lib/engine/__tests__/normalize.test.ts`, `src/lib/engine/__tests__/socials-pack.test.ts:54-60`

**Interfaces:**
- Consumes: `parseVideoLink` (Part A, Task 1).
- Produces:
  - `AnalysisInput.input_mode: "text" | "tiktok_url" | "video_url" | "video_upload"`, `AnalysisInput.video_url?: string`, `AnalysisInput.platform?: "tiktok" | "instagram"`
  - `ContentPayload.input_mode` and `PredictionResult.input_mode` = `AnalysisInput["input_mode"]`; `ContentPayload.video_url` = the link for both link modes
  - `AnalysisStreamInput` / `useAnalyze` input accept `input_mode: "video_url"`, `video_url?: string`, `platform?: "tiktok" | "instagram"`
  - DB: `analysis_results_input_mode_check` allows `'video_url'` (M2, applied by the owner)

- [ ] **Step 1: Write the failing test**

Append to `src/lib/engine/__tests__/analysis-input-schema.test.ts`:
```ts
describe("AnalysisInputSchema — video_url (spec 2026-12-07 §2-C)", () => {
  const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";

  it("accepts an Instagram reel link", () => {
    const result = AnalysisInputSchema.parse({ input_mode: "video_url", video_url: REEL, content_type: "video" });
    expect(result.input_mode).toBe("video_url");
    expect(result.video_url).toBe(REEL);
  });

  it("accepts a TikTok video link", () => {
    const result = AnalysisInputSchema.parse({
      input_mode: "video_url",
      video_url: "https://www.tiktok.com/@creator/video/1234567890",
      content_type: "video",
    });
    expect(result.input_mode).toBe("video_url");
  });

  it("refuses video_url mode with no link", () => {
    expect(() => AnalysisInputSchema.parse({ input_mode: "video_url", content_type: "video" })).toThrow(
      "Required field missing for selected input_mode",
    );
  });

  it("refuses a link that is not TikTok or Instagram", () => {
    expect(() =>
      AnalysisInputSchema.parse({
        input_mode: "video_url",
        video_url: "https://www.youtube.com/shorts/dQw4w9WgXcQ",
        content_type: "video",
      }),
    ).toThrow("Paste a TikTok or Instagram video link.");
  });

  it("still accepts tiktok_url from older clients", () => {
    const result = AnalysisInputSchema.parse({
      input_mode: "tiktok_url",
      tiktok_url: "https://www.tiktok.com/@creator/video/1234567890",
      content_type: "video",
    });
    expect(result.input_mode).toBe("tiktok_url");
  });

  it("takes an optional platform of tiktok or instagram, nothing else", () => {
    const upload = { input_mode: "video_upload", video_storage_path: "user-abc/clip.mp4", content_type: "video" };
    expect(AnalysisInputSchema.parse({ ...upload, platform: "instagram" }).platform).toBe("instagram");
    expect(AnalysisInputSchema.parse(upload).platform).toBeUndefined();
    expect(() => AnalysisInputSchema.parse({ ...upload, platform: "youtube" })).toThrow();
  });
});
```

Append inside `describe("normalizeInput — input modes", …)` in `src/lib/engine/__tests__/normalize.test.ts` (after the `"handles tiktok_url mode"` case):
```ts
  it("handles video_url mode: the link is the payload's video_url", () => {
    const result = normalizeInput({
      input_mode: "video_url",
      video_url: "https://www.instagram.com/reel/DgkqUK1xkF0/",
      content_type: "video",
    } as AnalysisInput);

    expect(result.input_mode).toBe("video_url");
    expect(result.video_url).toBe("https://www.instagram.com/reel/DgkqUK1xkF0/");
    expect(result.video_storage_path).toBeNull();
  });
```

In `src/lib/engine/__tests__/socials-pack.test.ts:54-60`, current:
```ts
  it("stimulusTypes deep-equals the input_mode enum", () => {
    expect(SOCIALS_PACK.stimulusTypes).toEqual([
      "text",
      "tiktok_url",
      "video_upload",
    ]);
  });
```
New:
```ts
  it("stimulusTypes deep-equals the input_mode enum", () => {
    expect(SOCIALS_PACK.stimulusTypes).toEqual([
      "text",
      "tiktok_url",
      "video_url",
      "video_upload",
    ]);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/analysis-input-schema.test.ts src/lib/engine/__tests__/normalize.test.ts src/lib/engine/__tests__/socials-pack.test.ts`
Expected: FAIL — the video_url cases throw `Invalid option: expected one of "text"|"tiktok_url"|"video_upload"` (or zod's invalid-enum wording), the normalize case gets `video_url: null`, and the pack case shows the missing `"video_url"`.

- [ ] **Step 3: Write minimal implementation**

**`src/lib/engine/types.ts`** — add to the imports at the top of the file:
```ts
import { parseVideoLink } from "@/lib/platform/video-link";
```
Lines 163-173, current:
```ts
export const AnalysisInputSchema = z
  .object({
    // Input mode discriminator
    input_mode: z.enum(["text", "tiktok_url", "video_upload"]),

    // Text content (required for text mode, optional for URL/video as caption)
    content_text: z.string().max(10000).optional(),

    // TikTok URL (required for tiktok_url mode)
    tiktok_url: z.string().url().optional(),
```
New:
```ts
export const AnalysisInputSchema = z
  .object({
    // Input mode discriminator. `video_url` is a TikTok OR Instagram video link (spec 2026-12-07
    // §2-C); `tiktok_url` stays for older clients and runs the same branch.
    input_mode: z.enum(["text", "tiktok_url", "video_url", "video_upload"]),

    // Text content (required for text mode, optional for URL/video as caption)
    content_text: z.string().max(10000).optional(),

    // TikTok URL (required for tiktok_url mode)
    tiktok_url: z.string().url().optional(),

    // TikTok or Instagram video link (required for video_url mode; must parse — parseVideoLink).
    video_url: z.string().url().optional(),

    // The platform an UPLOAD is watched on. Ignored for a link (the link's own platform wins) and
    // for text (TikTok). Absent: the tested audience's platform when it is Instagram, else TikTok.
    platform: z.enum(["tiktok", "instagram"]).optional(),
```
Lines 195-203, current:
```ts
  .refine(
    (data) => {
      if (data.input_mode === "text") return !!data.content_text;
      if (data.input_mode === "tiktok_url") return !!data.tiktok_url;
      if (data.input_mode === "video_upload") return !!data.video_storage_path;
      return false;
    },
    { message: "Required field missing for selected input_mode" }
  )
```
New:
```ts
  .refine(
    (data) => {
      if (data.input_mode === "text") return !!data.content_text;
      if (data.input_mode === "tiktok_url") return !!data.tiktok_url;
      if (data.input_mode === "video_url") return !!data.video_url;
      if (data.input_mode === "video_upload") return !!data.video_storage_path;
      return false;
    },
    { message: "Required field missing for selected input_mode" }
  )
  .refine(
    (data) => data.input_mode !== "video_url" || !data.video_url || parseVideoLink(data.video_url) !== null,
    { message: "Paste a TikTok or Instagram video link." }
  )
```
Lines 218-220, current:
```ts
  input_mode: "text" | "tiktok_url" | "video_upload";
  video_url: string | null; // ONLY populated for tiktok_url mode (the actual TikTok URL). null for text + video_upload modes. NEVER aliased to a Supabase storage key (Phase 4 GAP-04-01 fix — Option A).
  video_storage_path: string | null; // Phase 4 gap-closure: Supabase Storage object key for video_upload mode (e.g., "user-abc/video.mp4"). null for text + tiktok_url modes.
```
New:
```ts
  input_mode: AnalysisInput["input_mode"];
  video_url: string | null; // ONLY populated for the link modes (tiktok_url / video_url: the TikTok or Instagram link as sent). null for text + video_upload modes. NEVER aliased to a Supabase storage key (Phase 4 GAP-04-01 fix — Option A).
  video_storage_path: string | null; // Phase 4 gap-closure: Supabase Storage object key for video_upload mode (e.g., "user-abc/video.mp4"). null for text + the link modes.
```
Line 447, current:
```ts
  input_mode: "text" | "tiktok_url" | "video_upload";
```
New:
```ts
  input_mode: AnalysisInput["input_mode"];
```

**`src/lib/engine/normalize.ts`** — line 34, current:
```ts
 * For tiktok_url mode: content_text is caption/script (optional), video_url set to TikTok URL.
```
New:
```ts
 * For the link modes (tiktok_url / video_url): content_text is caption/script (optional), video_url set to the link.
```
Lines 47-55, current:
```ts
    // Phase 4 GAP-04-01 fix (Option A — eliminate alias at source):
    //   - tiktok_url mode: input.tiktok_url (proper URL — used by Apify scrape, etc.)
    //   - video_upload mode: null (the detector reads video_storage_path explicitly; aliasing
    //     the storage key into video_url is what caused fetch(payload.video_url) to throw
    //     TypeError in production)
    //   - text mode: null
    video_url: input.tiktok_url ?? null,
```
New:
```ts
    // Phase 4 GAP-04-01 fix (Option A — eliminate alias at source):
    //   - video_url / tiktok_url mode: the link (proper URL — used by Apify scrape, etc.)
    //   - video_upload mode: null (the detector reads video_storage_path explicitly; aliasing
    //     the storage key into video_url is what caused fetch(payload.video_url) to throw
    //     TypeError in production)
    //   - text mode: null
    video_url: input.video_url ?? input.tiktok_url ?? null,
```

**`src/lib/engine/domain-pack.ts:51`**, current:
```ts
export type StimulusType = "text" | "tiktok_url" | "video_upload" | "file_text" | "image";
```
New:
```ts
export type StimulusType = "text" | "tiktok_url" | "video_url" | "video_upload" | "file_text" | "image";
```

**`src/lib/engine/packs/socials.ts:74`**, current:
```ts
  stimulusTypes: ["text", "tiktok_url", "video_upload"] as const,
```
New:
```ts
  stimulusTypes: ["text", "tiktok_url", "video_url", "video_upload"] as const,
```

**`src/hooks/queries/use-analyze.ts:39-42`**, current:
```ts
      input_mode: "text" | "tiktok_url" | "video_upload";
      content_text?: string;
      content_type: string;
      tiktok_url?: string;
```
New:
```ts
      input_mode: "text" | "tiktok_url" | "video_url" | "video_upload";
      content_text?: string;
      content_type: string;
      tiktok_url?: string;
      video_url?: string;
      platform?: "tiktok" | "instagram";
```

**`src/hooks/queries/use-analysis-stream.ts:65-68`**, current:
```ts
  input_mode: "text" | "tiktok_url" | "video_upload";
  content_text?: string;
  content_type: string;
  tiktok_url?: string;
```
New:
```ts
  input_mode: "text" | "tiktok_url" | "video_url" | "video_upload";
  content_text?: string;
  content_type: string;
  tiktok_url?: string;
  /** A TikTok or Instagram video link (input_mode "video_url"). */
  video_url?: string;
  /** The platform an upload is watched on; the server ignores it for a link. */
  platform?: "tiktok" | "instagram";
```

**Create `supabase/migrations/20261207120100_analysis_input_mode_video_url.sql`:**
```sql
-- =========================================================================
-- analysis_results.input_mode gains 'video_url' (spec 2026-12-07 §2-C, migration M2).
--
-- A Test by link now sends { input_mode: 'video_url', video_url } for TikTok AND Instagram links.
-- 'tiktok_url' stays allowed: older clients still send it, and prod rows carry it.
-- Without this, every video_url run's placeholder INSERT and its final write are refused by the
-- CHECK — and supabase-js RETURNS that error instead of throwing, so the run stores nothing.
--
-- Apply in the Supabase SQL editor (the owner), BEFORE the PR that sends video_url merges.
-- Never `supabase db push` here: the migration ledger has drifted.
--
-- Before (read-only): every existing value must already be in the new list —
--   select input_mode, count(*) from public.analysis_results group by 1 order by 1;
-- After (read-only):
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'analysis_results_input_mode_check';
-- Expected: CHECK ((input_mode = ANY (ARRAY['text'::text, 'tiktok_url'::text, 'video_upload'::text, 'video_url'::text])))
-- =========================================================================

ALTER TABLE public.analysis_results
  DROP CONSTRAINT analysis_results_input_mode_check,
  ADD CONSTRAINT analysis_results_input_mode_check
    CHECK (input_mode IN ('text', 'tiktok_url', 'video_upload', 'video_url'));
```
Do NOT apply it yourself. Hand the file to the owner with the "Before" query first; once the owner has applied it,
run (or have the owner run) the "After" query and paste its output into the PR description. The PR must not merge
before this output is in it.

- [ ] **Step 4: Run test to verify it passes**
Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/analysis-input-schema.test.ts src/lib/engine/__tests__/normalize.test.ts src/lib/engine/__tests__/socials-pack.test.ts src/lib/engine/__tests__/pack-seam-smoke.test.ts` — Expected: PASS.
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/types.ts src/lib/engine/normalize.ts src/lib/engine/domain-pack.ts src/lib/engine/packs/socials.ts src/hooks/queries/use-analyze.ts src/hooks/queries/use-analysis-stream.ts supabase/migrations/20261207120100_analysis_input_mode_video_url.sql src/lib/engine/__tests__/analysis-input-schema.test.ts src/lib/engine/__tests__/normalize.test.ts src/lib/engine/__tests__/socials-pack.test.ts
git commit -m "feat(engine): video_url input mode and an upload platform; migration M2

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 45: The prediction cache — a `video_url` run by its canonical link, an Instagram upload keyed apart

**Files:**
- Modify: `src/lib/engine/cache/prediction-cache.ts:1-6, 24-53`
- Test: `src/lib/engine/__tests__/prediction-cache.test.ts`

**Interfaces:**
- Consumes: `parseVideoLink(raw).canonicalUrl` (Part A); `AnalysisInput.video_url` (Task 44); `VideoPlatform` (Part A).
- Produces: `computeContentHash(input: AnalysisInput, videoBuffer?: Buffer, runPlatform?: VideoPlatform): string`
  - `video_url` → sha256 of the canonical URL (+ `::mode=remix` for remix);
  - `video_upload` with `runPlatform === "instagram"` → the path (or buffer) + `::platform=instagram` (+ `::mode=remix`), owner decision 2026-12-07: the same file read as an Instagram Reel is a different Reading;
  - `tiktok_url`, text, and every upload that is not Instagram: byte-identical to today (Task 48 passes `runPlatform` from the route).

- [ ] **Step 1: Write the failing test**

In `src/lib/engine/__tests__/prediction-cache.test.ts` add to the imports:
```ts
import { createHash } from "node:crypto";
```
and append:
```ts
describe("computeContentHash — video_url hashes the canonical link (spec 2026-12-07 §2-C)", () => {
  const sha = (s: string) => createHash("sha256").update(s).digest("hex");

  it("every form of one reel hashes as its canonical link", () => {
    const forms = [
      "https://www.instagram.com/reel/DgkqUK1xkF0/",
      "https://www.instagram.com/reels/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==",
      "https://instagram.com/p/DgkqUK1xkF0/",
      "  https://www.instagram.com/zachking/reel/DgkqUK1xkF0/  ",
    ];
    for (const video_url of forms) {
      const input = { input_mode: "video_url", video_url, content_type: "video", mode: "score" } as AnalysisInput;
      expect(computeContentHash(input), video_url).toBe(sha("https://www.instagram.com/reel/DgkqUK1xkF0/"));
    }
  });

  it("a remix of the same reel hashes apart from its score", () => {
    const base = { input_mode: "video_url", video_url: "https://www.instagram.com/reel/DgkqUK1xkF0/", content_type: "video" };
    const score = computeContentHash({ ...base, mode: "score" } as AnalysisInput);
    const remix = computeContentHash({ ...base, mode: "remix" } as AnalysisInput);
    expect(remix).not.toBe(score);
    expect(remix).toBe(sha("https://www.instagram.com/reel/DgkqUK1xkF0/::mode=remix"));
  });

  it("tiktok_url hashing is unchanged: the trimmed link as sent, never canonicalised", () => {
    const sent = " https://www.tiktok.com/@creator/video/1234567890?lang=en ";
    const input = { input_mode: "tiktok_url", tiktok_url: sent, content_type: "video", mode: "score" } as AnalysisInput;
    expect(computeContentHash(input)).toBe(sha(sent.trim()));
  });
});

describe("computeContentHash — an upload run as an Instagram Reel is keyed apart (spec 2026-12-07 §2-D)", () => {
  const sha = (s: string) => createHash("sha256").update(s).digest("hex");
  const upload = (mode: "score" | "remix" = "score") =>
    ({ input_mode: "video_upload", video_storage_path: "user-1/clip.mp4", content_type: "video", mode }) as AnalysisInput;

  it("Instagram appends ::platform=instagram to the upload's key", () => {
    expect(computeContentHash(upload(), undefined, "instagram")).toBe(sha("user-1/clip.mp4::platform=instagram"));
  });

  it("TikTok, and no platform at all, keep today's key byte for byte", () => {
    expect(computeContentHash(upload(), undefined, "tiktok")).toBe(sha("user-1/clip.mp4"));
    expect(computeContentHash(upload())).toBe(sha("user-1/clip.mp4"));
  });

  it("the remix segment still comes last", () => {
    expect(computeContentHash(upload("remix"), undefined, "instagram")).toBe(
      sha("user-1/clip.mp4::platform=instagram::mode=remix"),
    );
    expect(computeContentHash(upload("remix"), undefined, "tiktok")).toBe(sha("user-1/clip.mp4::mode=remix"));
  });

  it("a buffer-keyed upload takes the same suffix", () => {
    const buf = Buffer.from("same-bytes");
    const plain = createHash("sha256").update(buf).digest("hex");
    const instagram = createHash("sha256").update(buf).update("::platform=instagram").digest("hex");
    expect(computeContentHash(upload(), buf, "tiktok")).toBe(plain);
    expect(computeContentHash(upload(), buf, "instagram")).toBe(instagram);
  });

  it("links and text ignore it: a link's platform is already in its URL, text is always TikTok", () => {
    const reel = { input_mode: "video_url", video_url: "https://www.instagram.com/reel/DgkqUK1xkF0/", content_type: "video", mode: "score" } as AnalysisInput;
    const text = { input_mode: "text", content_text: "hello world", content_type: "video", mode: "score" } as AnalysisInput;
    expect(computeContentHash(reel, undefined, "instagram")).toBe(computeContentHash(reel));
    expect(computeContentHash(text, undefined, "instagram")).toBe(computeContentHash(text));
  });
});
```
(The existing `score-path-stability` fixture `8a17705c…` for `tiktok_url` must stay green too.)

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/prediction-cache.test.ts`
Expected: FAIL — the video_url cases hash the empty `content_text` (they fall through to the text branch), so they all equal `sha("")`; the Instagram upload cases equal the plain upload key (the third argument is ignored).

- [ ] **Step 3: Write minimal implementation**

Add to the imports of `src/lib/engine/cache/prediction-cache.ts` (after line 6):
```ts
import { parseVideoLink, type VideoPlatform } from "@/lib/platform/video-link";
```
Lines 24-42, current:
```ts
/**
 * Deterministic SHA-256 of the input. Per CONTEXT D-10:
 * - video_upload mode → hash of buffer bytes
 * - tiktok_url mode → hash of trimmed URL string
 * - text mode → hash of trimmed content_text
 * Uses node:crypto built-in (zero deps, hardware-accelerated per RESEARCH standard stack).
 */
export function computeContentHash(input: AnalysisInput, videoBuffer?: Buffer): string {
  const h = createHash("sha256");
  if (input.input_mode === "video_upload") {
    if (videoBuffer) {
      h.update(videoBuffer);
    } else if (input.video_storage_path) {
      // No buffer in new signed-URL path — hash the storage path instead.
      h.update(input.video_storage_path.trim());
    }
    // D-14: fold mode segment ONLY for remix so score hashes stay byte-identical (strategy 5a).
    if (input.mode === "remix") h.update("::mode=remix");
    return h.digest("hex");
  }
```
New:
```ts
/**
 * Deterministic SHA-256 of the input. Per CONTEXT D-10:
 * - video_upload mode → hash of buffer bytes (or the storage path); `::platform=instagram` when the run
 *   reads it as an Instagram Reel (spec 2026-12-07 §2-D) — TikTok uploads keep their keys
 * - tiktok_url mode → hash of trimmed URL string (unchanged: older rows keep their keys)
 * - video_url mode → hash of the link's canonical URL (parseVideoLink), so `/reels/`, `/p/`, `?igsh=`
 *   and a username prefix of one reel are one cache entry (spec 2026-12-07 §2-C)
 * - text mode → hash of trimmed content_text
 * Uses node:crypto built-in (zero deps, hardware-accelerated per RESEARCH standard stack).
 *
 * `runPlatform` is the run's platform (resolveRunPlatform); only an upload reads it — a link's platform
 * is already in its URL, and text is always TikTok.
 */
export function computeContentHash(input: AnalysisInput, videoBuffer?: Buffer, runPlatform?: VideoPlatform): string {
  const h = createHash("sha256");
  if (input.input_mode === "video_upload") {
    if (videoBuffer) {
      h.update(videoBuffer);
    } else if (input.video_storage_path) {
      // No buffer in new signed-URL path — hash the storage path instead.
      h.update(input.video_storage_path.trim());
    }
    // The same file read as an Instagram Reel is a different Reading: keyed apart. Nothing is
    // appended for TikTok, so every existing upload key stays byte-identical.
    if (runPlatform === "instagram") h.update("::platform=instagram");
    // D-14: fold mode segment ONLY for remix so score hashes stay byte-identical (strategy 5a).
    if (input.mode === "remix") h.update("::mode=remix");
    return h.digest("hex");
  }
```
After the `tiktok_url` block (the `}` closing `if (input.input_mode === "tiktok_url" && input.tiktok_url) {`, line 48) add:
```ts
  if (input.input_mode === "video_url" && input.video_url) {
    const link = input.video_url.trim();
    h.update(parseVideoLink(link)?.canonicalUrl ?? link);
    // D-14: fold mode segment ONLY for remix so score hashes stay byte-identical (strategy 5a).
    if (input.mode === "remix") h.update("::mode=remix");
    return h.digest("hex");
  }
```

- [ ] **Step 4: Run test to verify it passes**
Run: (same) — Expected: PASS (including the existing `8a17705c…` fixture). Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors (the route still calls `computeContentHash(validated)`; Task 48 adds the platform).

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/cache/prediction-cache.ts src/lib/engine/__tests__/prediction-cache.test.ts
git commit -m "feat(engine): cache a video_url run under its canonical link, an Instagram upload apart

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 46: The pipeline — one link branch for both platforms, and the platform threaded into every prompt

**Files:**
- Modify: `src/lib/engine/pipeline.ts:34-36, 236-241, 428 (insert before), 480-598, 640-643, 697, 798-817, 876-885` (line numbers as the file stands after Part A's Tasks 2–3 and Task 43)
- Test: `src/lib/engine/__tests__/video-link-branch.test.ts` (create)

**Interfaces:**
- Consumes: `parseVideoLink` (Part A, Task 1); `fetchVideoMedia(url, init?)` (Part A, Task 2 — Bearer token only to `*.apify.com`; Task 2
  already swapped this branch and `engine/remix/resolve-and-rehost.ts` onto it and deleted `fetch-apify-media.ts`, so this
  task only keeps the call); dispatching `ApifyScrapingProvider.resolveVideoUrl(url)` returning `ResolvedVideo` (+ optional
  `platform`) (Part A, Tasks 7–8); `IngestError` kind `"download_failed"` (Part A, Task 3 — the branch already throws it on a
  refused download; this task keeps that and names the link and platform); `resolveRunPlatform` (Task 40);
  `analyzeVideoWithOmni(…, { platform })` (Task 42); `textAnalysisMessages`, `reasonWithDeepSeek({ platform })`,
  `runFold(…, platform)` (Task 43); `AnalysisInput.video_url/platform` (Task 44).
- Produces: `SourceReceipt.platform: VideoPlatform` (in `variants.source`); kept re-host path `${userId}/${platform}-${requestId}.mp4`
  (TikTok unchanged: `${userId}/tiktok-${requestId}.mp4`); a refused download is an `IngestError("download_failed")`
  logged with its HTTP status. What a failed link read does to the run is Task 47's (it ENDS the run); this task keeps
  today's catch, only re-labelled `"<input_mode> resolve/re-host unavailable [<kind>]: …"` (byte-identical for `tiktok_url`).

The run platform is resolved HERE, not in the route: the pipeline already receives `validated` and
`opts.audience` (the route passes `audience: activeAudience` on both the JSON and SSE branches), so one call to
`resolveRunPlatform` covers every caller with no new route plumbing.

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/engine/__tests__/video-link-branch.test.ts
/**
 * The pipeline's link branch, for both link fields and both platforms, and the run platform for an
 * upload and for text (spec 2026-12-07 §2-C/D).
 *
 * The real pipeline, the real link parser, the real fetchVideoMedia. Replaced only at the boundaries
 * this test cannot run: the Apify resolver (ApifyScrapingProvider), the CDN / Apify download (fetch),
 * Supabase (storage + the receipt RPC) and DashScope (openai). Apollo's call is aborted (no retry wait).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCreate, mockResolve, mockFetch, mockUpload, mockSign, mockRemove, mockRpc } = vi.hoisted(() => {
  process.env.ENGINE_AUDIO_SPLIT = "false"; // the unified omni read — no ffmpeg in this test
  process.env.DASHSCOPE_API_KEY = "test-key";
  process.env.APIFY_TOKEN = "test-apify-token";
  return {
    mockCreate: vi.fn(),
    mockResolve: vi.fn(),
    mockFetch: vi.fn(),
    mockUpload: vi.fn(),
    mockSign: vi.fn(),
    mockRemove: vi.fn(),
    mockRpc: vi.fn(),
  };
});

vi.mock("openai", () => {
  const MockOpenAI = vi.fn(function (this: Record<string, unknown>) {
    this.chat = { completions: { create: mockCreate } };
  });
  return { default: MockOpenAI };
});
vi.mock("@/lib/logger", () => ({
  createLogger: vi.fn(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn() })),
}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn() }));
vi.mock("@/lib/scraping/apify-provider", () => ({
  ApifyScrapingProvider: vi.fn(function (this: Record<string, unknown>) {
    this.resolveVideoUrl = mockResolve;
  }),
}));
vi.mock("@/lib/supabase/service", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gt", "gte", "is", "not", "or", "in", "order", "limit", "maybeSingle", "single"]) {
    chain[m] = () => chain;
  }
  chain.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
  return {
    createServiceClient: () => ({
      from: () => chain,
      rpc: mockRpc,
      storage: { from: () => ({ upload: mockUpload, createSignedUrl: mockSign, remove: mockRemove }) },
    }),
  };
});

import { runPredictionPipeline } from "../pipeline";
import { resetCircuitBreaker } from "../deepseek";
import { GENERAL_AUDIENCE } from "@/lib/audience/audience-repo";
import type { Audience } from "@/lib/audience/audience-types";

const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";
const REEL_CANONICAL = "https://www.instagram.com/reel/DgkqUK1xkF0/";
const CDN_MP4 = "https://scontent-lhr8-1.cdninstagram.com/o1/v/t16/f2/m86/clip.mp4?efg=x&oh=y";
const IG_COVER = "https://scontent-lhr8-1.cdninstagram.com/v/t51/cover.jpg";
const TIKTOK = "https://www.tiktok.com/@isi_comedy1/video/7645695501630737697";
const APIFY_MP4 = "https://api.apify.com/v2/key-value-stores/store123/records/video-test.mp4?signature=abc";
const IG_AUDIENCE: Audience = { ...GENERAL_AUDIENCE, id: "aud-ig", is_general: false, platform: "instagram" };

type Sent = { messages: Array<{ role: string; content: unknown }> };
const systemPrompts = (): string[] =>
  mockCreate.mock.calls.map((call) => {
    const system = (call[0] as Sent).messages.find((m) => m.role === "system")?.content;
    return typeof system === "string" ? system : "";
  });
const omniSystem = () => systemPrompts().find((s) => s.includes("content analyst operating as a pure PERCEPTION sensor")) ?? "";
const apolloSystem = () => systemPrompts().find((s) => s.startsWith("# Apollo Knowledge Core")) ?? "";
const textSystem = () => systemPrompts().find((s) => s.includes(" content analyst. Analyze the provided content")) ?? "";
const authorizationOf = (call: unknown[]) => new Headers((call[1] as RequestInit | undefined)?.headers).get("authorization");

beforeEach(() => {
  vi.clearAllMocks();
  resetCircuitBreaker();
  vi.stubGlobal("fetch", mockFetch);
  mockFetch.mockResolvedValue({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(1024) });
  mockUpload.mockResolvedValue({ error: null });
  mockRemove.mockResolvedValue({ error: null });
  mockSign.mockResolvedValue({ data: { signedUrl: "https://supabase.test/signed/clip.mp4" }, error: null });
  mockRpc.mockResolvedValue({ error: null });
  mockCreate.mockImplementation(async (params: Sent) => {
    const system = params.messages.find((m) => m.role === "system")?.content;
    if (typeof system === "string" && system.startsWith("# Apollo Knowledge Core")) {
      const aborted = new Error("aborted by the test");
      aborted.name = "AbortError";
      throw aborted;
    }
    return { choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 1, completion_tokens: 1 } };
  });
});

describe("a video_url run on an Instagram reel", () => {
  beforeEach(() => {
    mockResolve.mockResolvedValue({
      mp4Url: CDN_MP4,
      durationSeconds: 21,
      coverUrl: IG_COVER,
      handle: "zachking",
      views: 1_250_000,
      videoUrl: REEL_CANONICAL,
      platform: "instagram",
    });
  });
  const run = () =>
    runPredictionPipeline(
      { input_mode: "video_url", video_url: REEL, content_type: "video", mode: "score" },
      { requestId: "req-1", userId: "user-1", analysisId: "an-1" },
    );

  it("resolves the link as sent, and downloads from the CDN without the Apify token", async () => {
    await run();
    expect(mockResolve).toHaveBeenCalledWith(REEL);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0]![0]).toBe(CDN_MP4);
    expect(authorizationOf(mockFetch.mock.calls[0]!)).toBeNull();
  });

  it("keeps the video at the owner's instagram- path and returns it", async () => {
    const result = await run();
    expect(mockUpload).toHaveBeenCalledWith("user-1/instagram-req-1.mp4", expect.any(ArrayBuffer), {
      contentType: "video/mp4",
      upsert: true,
    });
    expect(result.video_storage_path).toBe("user-1/instagram-req-1.mp4");
  });

  it("publishes a source receipt that names the platform", async () => {
    await run();
    await vi.waitFor(() => expect(mockRpc).toHaveBeenCalled());
    expect(mockRpc).toHaveBeenCalledWith("patch_analysis_variants", {
      p_id: "an-1",
      p_patch: {
        source: { cover_url: IG_COVER, handle: "zachking", views: 1_250_000, video_url: REEL_CANONICAL, platform: "instagram" },
      },
    });
  });

  it("watches it as an Instagram Reel: omni and Apollo name Instagram, never TikTok", async () => {
    await run();
    expect(omniSystem()).toContain("You are an expert Instagram Reels content analyst");
    expect(omniSystem()).not.toContain("TikTok content analyst");
    expect(apolloSystem()).toContain("for one Instagram Reel (JSON below)");
  });

});

describe("a tiktok_url run (older clients) runs as before", () => {
  it("TikTok path, TikTok prompts, the Apify token on the Apify download, receipt says tiktok", async () => {
    mockResolve.mockResolvedValue({
      mp4Url: APIFY_MP4,
      durationSeconds: 17,
      coverUrl: "https://p16-sign.tiktokcdn.com/cover.jpg",
      handle: "isi_comedy1",
      views: 900,
      videoUrl: TIKTOK,
      platform: "tiktok",
    });
    const result = await runPredictionPipeline(
      { input_mode: "tiktok_url", tiktok_url: TIKTOK, content_type: "video", mode: "score" },
      { requestId: "req-1", userId: "user-1", analysisId: "an-1" },
    );
    expect(mockResolve).toHaveBeenCalledWith(TIKTOK);
    expect(authorizationOf(mockFetch.mock.calls[0]!)).toBe("Bearer test-apify-token");
    expect(result.video_storage_path).toBe("user-1/tiktok-req-1.mp4");
    expect(omniSystem()).toContain("You are an expert TikTok content analyst");
    await vi.waitFor(() => expect(mockRpc).toHaveBeenCalled());
    const patch = mockRpc.mock.calls[0]![1] as { p_patch: { source: { platform: string } } };
    expect(patch.p_patch.source.platform).toBe("tiktok");
  });
});

describe("an upload runs on its sent platform, else its audience's", () => {
  const upload = {
    input_mode: "video_upload" as const,
    video_storage_path: "user-1/clip.mp4",
    content_type: "video" as const,
    mode: "score" as const,
  };

  it("an Instagram audience frames it as an Instagram Reel", async () => {
    await runPredictionPipeline(upload, { requestId: "req-1", audience: IG_AUDIENCE });
    expect(omniSystem()).toContain("You are an expert Instagram Reels content analyst");
  });

  it("a sent platform wins over the audience", async () => {
    await runPredictionPipeline({ ...upload, platform: "tiktok" }, { requestId: "req-1", audience: IG_AUDIENCE });
    expect(omniSystem()).toContain("You are an expert TikTok content analyst");
  });

  it("General is TikTok", async () => {
    await runPredictionPipeline(upload, { requestId: "req-1", audience: GENERAL_AUDIENCE });
    expect(omniSystem()).toContain("You are an expert TikTok content analyst");
  });
});

describe("text is TikTok", () => {
  it("even on an Instagram audience", async () => {
    await runPredictionPipeline(
      { input_mode: "text", content_text: "Three gym mistakes every beginner makes", content_type: "video", mode: "score" },
      { requestId: "req-1", audience: IG_AUDIENCE },
    );
    expect(textSystem()).toContain("You are a TikTok content analyst.");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/video-link-branch.test.ts`
Expected: FAIL — the Instagram cases: `mockResolve` never called (the branch only reads `tiktok_url`), the upload/text Instagram cases see `"You are an expert TikTok content analyst"`.

- [ ] **Step 3: Write minimal implementation**

**`src/lib/engine/pipeline.ts`**

Lines 34-36 (Part A's Task 2 already swapped `fetchApifyMedia` for `fetchVideoMedia` here), current:
```ts
import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";
import { fetchVideoMedia } from "@/lib/scraping/fetch-video-media";
import { IngestError } from "@/lib/scraping/types";
```
New:
```ts
import { ApifyScrapingProvider } from "@/lib/scraping/apify-provider";
import { fetchVideoMedia } from "@/lib/scraping/fetch-video-media";
import { IngestError } from "@/lib/scraping/types";
import { parseVideoLink, type VideoPlatform } from "@/lib/platform/video-link";
import { resolveRunPlatform } from "./platform-frame";
```

Lines 236-241 (`SourceReceipt`), current:
```ts
export interface SourceReceipt {
  cover_url: string | null;
  handle: string | null;
  views: number | null;
  video_url: string | null;
}
```
New:
```ts
export interface SourceReceipt {
  cover_url: string | null;
  handle: string | null;
  views: number | null;
  video_url: string | null;
  /** Where the post lives (spec 2026-12-07 §2-C) — the link's platform. */
  platform: VideoPlatform;
}
```

Insert BEFORE the comment block that starts at line 428 (`  // -------------------------------------------------------` / `  // Single service client for this pipeline run`):
```ts
  // -------------------------------------------------------
  // The run's platform (spec 2026-12-07 §2-D): a link's own platform (`video_url`, or an older
  // client's `tiktok_url`, which may hold an Instagram link too); an upload's sent platform, else
  // its audience's when that is Instagram; text TikTok (resolveRunPlatform). It names the feed in
  // every prompt below; a TikTok run's prompts are byte-identical (platform-prompts.test.ts).
  // -------------------------------------------------------
  const linkUrl =
    validated.input_mode === "video_url"
      ? validated.video_url
      : validated.input_mode === "tiktok_url"
        ? validated.tiktok_url
        : undefined;
  const platform: VideoPlatform = resolveRunPlatform({
    input_mode: validated.input_mode,
    linkPlatform: parseVideoLink(linkUrl)?.platform ?? null,
    requested: validated.platform,
    audiencePlatform: opts?.audience?.platform,
  });
  log.info("Run platform", { input_mode: validated.input_mode, platform });

```

Replace lines 480-598 — the block that starts
```ts
  // -------------------------------------------------------
  // Plan 03 (INGEST-01 hard gate) — tiktok_url Omni branch (ADDITIVE else-if).
```
and ends with the `}` that closes `if (validated.input_mode === "tiktok_url" && validated.tiktok_url) {` (the line right
before `  // DERIVE-AND-DROP: delete rehostPath unconditionally …`). Part A already changed two things inside it, and the
new block keeps both: the download is `fetchVideoMedia(resolved.mp4Url)` (Task 2), and a refused download throws
`IngestError("download_failed", …)` after a `log.warn` (Task 3; here it names the link and the platform). Replace it with:
```ts
  // -------------------------------------------------------
  // The link branch — ONE branch for both link fields (spec 2026-12-07 §2-C): `video_url` (TikTok or
  // Instagram) and `tiktok_url` (older clients). Plan 03 (INGEST-01 hard gate), unchanged in shape.
  //
  // Strategy: Option B (Supabase re-host with derive-and-drop) — spike §8. The resolved mp4 is a
  // private api.apify.com KV record (TikTok) or a signed Instagram CDN link that expires in ~1.5 days.
  // Download it server-side (fetchVideoMedia sends the Apify token to Apify hosts ONLY — never to
  // Instagram's CDN, never in a URL handed to DashScope), re-host to the videos bucket, mint a
  // short-TTL signed URL, feed that to Omni, then delete the temp object in finally (derive-and-drop).
  //
  // Latency: resolve(25-50s) + download(~3-10MB) + upload + sign + Omni(35s) ≈ 70-100s <<
  //   maxDuration=300s (spike §5) — runs INLINE, no async split needed.
  //
  // Threat T-01-07 / pitfall C4: non-owned media must never persist past the request.
  //   Without an owner id the temp object is deleted unconditionally (dropRehostTemp).
  // -------------------------------------------------------
  let rehostPath: string | null = null;
  // reading-ux 2026-06-15 (S1 tiktok-half): the re-host path we KEEP + surface to the row
  // (set only after a full re-host success when an owner userId is available). Stays null
  // for the legacy derive-and-drop path so dropRehostTemp still cleans it up.
  let persistedVideoPath: string | null = null;
  const ownerId = opts?.userId;
  if (linkUrl) {
    try {
      // Step 1: Resolve the link. ApifyScrapingProvider.resolveVideoUrl dispatches on the link's
      // platform (TikTok → clockworks, Instagram → the reel actor); the mp4Url is SSRF-validated.
      const resolver = new ApifyScrapingProvider();
      const resolved = await resolver.resolveVideoUrl(linkUrl);

      // Step 1b: publish the SOURCE RECEIPT — the first honest evidence of the run: the post's cover,
      // author, view count and platform, seconds in. Fire-and-forget like the filmstrip trigger: a UX
      // affordance that must never add latency to — or fail — the engine run.
      if (opts?.analysisId) {
        void publishSourceReceipt(supabase, opts.analysisId, {
          cover_url: resolved.coverUrl ?? null,
          handle: resolved.handle ?? null,
          views: resolved.views ?? null,
          video_url: resolved.videoUrl ?? linkUrl,
          platform,
        });
      }

      // Step 2: Download the mp4 SERVER-SIDE, right after the resolve (Instagram's signed links
      // expire). The DAILY_LIMITS/429 check in route.ts runs BEFORE the pipeline and is mode-agnostic —
      // it is the cost-exhaustion guard for link requests (T-01-05).
      const fetchResp = await fetchVideoMedia(resolved.mp4Url);
      if (!fetchResp.ok) {
        log.warn("video download failed", {
          platform,
          status: fetchResp.status,
          host: new URL(resolved.mp4Url).hostname,
        });
        throw new IngestError("download_failed", linkUrl, new Error(`mp4 download failed: HTTP ${fetchResp.status}`));
      }
      const mp4Bytes = await fetchResp.arrayBuffer();

      // Step 3: Re-host bytes to the videos bucket. requestId keeps concurrent requests apart. With an
      // owner userId the path is owner-prefixed so `/api/videos/sign` can mint a playable URL on
      // permalink reload, and it is KEPT on success; without one, the legacy remix-temp drop path.
      // The platform prefixes the name: TikTok keeps `tiktok-`, Instagram is `instagram-`.
      rehostPath = ownerId
        ? `${ownerId}/${platform}-${requestId}.mp4`
        : `remix-temp/${requestId}.mp4`;
      const { error: uploadError } = await supabase
        .storage
        .from("videos")
        .upload(rehostPath, mp4Bytes, { contentType: "video/mp4", upsert: true });
      if (uploadError) {
        throw new Error(`re-host upload failed: ${uploadError.message}`);
      }

      // Step 4: Mint a short-lived signed URL (1 hour, mirrors the video_upload path) — the URL fed
      // to analyzeVideoWithOmni.
      const { data: signedData, error: signedError } = await supabase
        .storage
        .from("videos")
        .createSignedUrl(rehostPath, 3600);
      if (signedError || !signedData?.signedUrl) {
        throw new Error(
          `re-host signed URL failed: ${signedError?.message ?? "no URL returned"}`,
        );
      }

      // Step 5: the same variable the video gate below reads.
      signedVideoUrl = signedData.signedUrl;

      // reading-ux S1 (2026-06-15): re-host fully succeeded (upload + signed URL). With an owner
      // userId the object lives at an owner-prefixed, signable path — KEEP it and surface it to the
      // row so the retention scrubber replays it on reload.
      if (ownerId) persistedVideoPath = rehostPath;
    } catch (error) {
      // On IngestError or any re-host failure: push a warning and leave signedVideoUrl null
      // (graceful — the text branch fires, on the link's platform; the pipeline does NOT crash).
      const kind =
        error instanceof IngestError
          ? `[${error.kind}]`
          : "";
      warnings.push(
        `${validated.input_mode} resolve/re-host unavailable${kind ? " " + kind : ""}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      // If upload succeeded before the error, rehostPath is still set — cleaned in finally below.
    }
  }
```

Lines 640-643, current:
```ts
      const omniOut = await analyzeVideoWithOmni(signedVideoUrl, {
        niche: validated.niche ?? creatorContext.niche ?? undefined,
        onEvent: onStageEvent,
      });
```
New:
```ts
      const omniOut = await analyzeVideoWithOmni(signedVideoUrl, {
        niche: validated.niche ?? creatorContext.niche ?? undefined,
        onEvent: onStageEvent,
        platform,
      });
```

The text analysis line from Task 43, current:
```ts
          messages: textAnalysisMessages(validated.content_text),
```
New:
```ts
          messages: textAnalysisMessages(validated.content_text, platform),
```

In the `reasonWithDeepSeek({ … })` call (lines 798-817), current last member:
```ts
          videoUrl: signedVideoUrl,
        });
```
New:
```ts
          videoUrl: signedVideoUrl,
          platform,
        });
```

Lines 876-885, current:
```ts
      foldOutcome = await runFold(
        foldSlots,
        omniSegments,
        verbatimText,
        emotionArc,
        signedVideoUrl, // sighted/deaf fold: qwen3.7-flash watches the video; audio via Wave 0 audio_event
        onStageEvent,
        foldAudienceRepaint,
        opts?.foldPlays,
      );
```
New:
```ts
      foldOutcome = await runFold(
        foldSlots,
        omniSegments,
        verbatimText,
        emotionArc,
        signedVideoUrl, // sighted/deaf fold: qwen3.7-flash watches the video; audio via Wave 0 audio_event
        onStageEvent,
        foldAudienceRepaint,
        opts?.foldPlays,
        platform,
      );
```

`src/lib/engine/remix/resolve-and-rehost.ts` is NOT edited here: Part A's Task 2 already moved its download onto
`fetchVideoMedia`, and Task 3 made its refused download `download_failed`. Confirm nothing still calls the old helper:

`grep -rn "fetchApifyMedia\|fetch-apify-media" src` — Expected: one line only, the history note inside
`src/lib/scraping/fetch-video-media.ts` (Part A's Task 2 deleted `fetch-apify-media.ts` and its test).

- [ ] **Step 4: Run test to verify it passes**
Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/video-link-branch.test.ts src/lib/engine/__tests__/tiktok-url-branch.test.ts src/app/api/analyze/__tests__/derive-and-drop.test.ts src/lib/engine/__tests__/pipeline.test.ts src/lib/engine/__tests__/platform-prompts.test.ts` — Expected: PASS (the existing TikTok suites prove the old field still runs: `user-dd/tiktok-dd-test-req.mp4`, a `tiktok_url resolve/re-host unavailable` warning on a failed resolve, and Part A's RED-04 still finds `[download_failed]` in the warnings — Task 47 then turns that warning into the end of the run).
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/pipeline.ts src/lib/engine/__tests__/video-link-branch.test.ts
git commit -m "feat(engine): one link branch for TikTok and Instagram, the run platform in every prompt

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 47: A link whose video cannot be read ends the run — no text-only fallback (TikTok and Instagram)

**Files:**
- Create: `src/lib/engine/link-read-error.ts`
- Modify: `src/lib/engine/pipeline.ts` — the link branch written in Task 46 (its `let ownerId` line, its `catch`) and the line after `dropRehostTemp`
- Test: `src/lib/engine/__tests__/video-link-branch.test.ts` (append), `src/lib/engine/__tests__/tiktok-url-branch.test.ts:400-415` (RED-02) and `:417-430` (RED-04, added by Part A's Task 3), `src/app/api/analyze/__tests__/derive-and-drop.test.ts` (DD-04)

**Interfaces:**
- Consumes: `IngestError` / `IngestErrorKind` incl. `"download_failed"` and `"upstream_limit"` (Part A); the Task 46 link branch.
- Produces: `class LinkReadError extends Error { readonly name: "LinkReadError"; readonly kind: IngestErrorKind | null; readonly platform: VideoPlatform; cause?: unknown }`.
  In both link modes (`video_url` and `tiktok_url`) `runPredictionPipeline` now REJECTS with a `LinkReadError` when the resolve,
  the download, the re-host upload or the signing fails (`kind` = the `IngestError` kind, `null` for a failure that is not an
  ingest error). Nothing after it runs: no omni read, no text analysis, no Apollo, no fold. A half-made re-host is deleted.

Owner decision, 2026-12-07: a link run whose video could not be read must FAIL, unbilled. It must never fall back to a
text-only Reading of an empty caption, which is what happens today: the warning is pushed, the text analysis runs on
"(no text provided)", and the route bills it as a Reading. This applies to TikTok links too; it changes today's TikTok
behaviour on purpose. The route turns the error into the spec §4 copy and leaves the bill unwritten (Task 49).

- [ ] **Step 1: Write the failing test**

Append to `src/lib/engine/__tests__/video-link-branch.test.ts` (and add `import { IngestError } from "@/lib/scraping/types";` to its imports):
```ts
describe("a link whose video cannot be read ENDS the run (spec 2026-12-07 §4) — TikTok and Instagram alike", () => {
  const resolvedReel = {
    mp4Url: CDN_MP4,
    durationSeconds: 21,
    coverUrl: IG_COVER,
    handle: "zachking",
    views: 1_250_000,
    videoUrl: REEL_CANONICAL,
    platform: "instagram",
  };
  const reelRun = () =>
    runPredictionPipeline(
      { input_mode: "video_url", video_url: REEL, content_type: "video", mode: "score" },
      { requestId: "req-1", userId: "user-1", analysisId: "an-1" },
    );

  it("a refused CDN download: download_failed, nothing uploaded, nothing read", async () => {
    mockResolve.mockResolvedValue(resolvedReel);
    mockFetch.mockResolvedValue({ ok: false, status: 403, arrayBuffer: async () => new ArrayBuffer(0) });
    await expect(reelRun()).rejects.toMatchObject({ name: "LinkReadError", kind: "download_failed", platform: "instagram" });
    expect(mockUpload).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled(); // no omni read, no text-only fallback, no Apollo
  });

  it.each([["not_found"], ["no_media_url"], ["upstream_limit"], ["scrape_failed"]] as const)(
    "a resolver refusal (%s) ends the run with that kind, before any download",
    async (kind) => {
      mockResolve.mockRejectedValue(new IngestError(kind, REEL));
      await expect(reelRun()).rejects.toMatchObject({ name: "LinkReadError", kind, platform: "instagram" });
      expect(mockFetch).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
    },
  );

  it("a TikTok link fails the same way — no text-only Reading of an empty caption", async () => {
    mockResolve.mockRejectedValue(new IngestError("not_found", TIKTOK));
    await expect(
      runPredictionPipeline(
        { input_mode: "tiktok_url", tiktok_url: TIKTOK, content_type: "video", mode: "score" },
        { requestId: "req-1", userId: "user-1" },
      ),
    ).rejects.toMatchObject({ name: "LinkReadError", kind: "not_found", platform: "tiktok" });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("a re-host that uploaded but could not be signed ends the run (kind null) and drops the upload", async () => {
    mockResolve.mockResolvedValue(resolvedReel);
    mockSign.mockResolvedValue({ data: null, error: { message: "sign failed" } });
    await expect(reelRun()).rejects.toMatchObject({ name: "LinkReadError", kind: null, platform: "instagram" });
    expect(mockRemove).toHaveBeenCalledWith(["user-1/instagram-req-1.mp4"]);
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
```

`src/lib/engine/__tests__/tiktok-url-branch.test.ts:400-415`, current:
```ts
  it("RED-02: resolveVideoUrl IngestError degrades gracefully (warning added, pipeline does NOT crash)", async () => {
    mockResolveState.shouldReject = true;
    mockResolveState.rejectError = new IngestError("not_found", tiktokInput.tiktok_url);

    const result = await runPredictionPipeline(tiktokInput);

    // Pipeline must complete (no throw)
    expect(result).not.toBeNull();
    expect(result.requestId).toBe("tiktok-test-req");

    // A warning must be recorded describing the resolver failure
    const hasResolverWarning = result.warnings.some(
      (w) => w.toLowerCase().includes("ingest") || w.toLowerCase().includes("resolve") || w.toLowerCase().includes("tiktok"),
    );
    expect(hasResolverWarning).toBe(true);
  });
```
New:
```ts
  it("RED-02: a resolveVideoUrl IngestError ENDS the run (spec 2026-12-07 §4) — no text-only fallback", async () => {
    mockResolveState.shouldReject = true;
    mockResolveState.rejectError = new IngestError("not_found", tiktokInput.tiktok_url);

    await expect(runPredictionPipeline(tiktokInput)).rejects.toMatchObject({
      name: "LinkReadError",
      kind: "not_found",
      platform: "tiktok",
    });
    // Nothing after the link ran: no omni read, no text analysis, no Apollo.
    expect(mockDeepSeekCreate).not.toHaveBeenCalled();
  });
```

`src/lib/engine/__tests__/tiktok-url-branch.test.ts:417-430` — the `RED-04` case Part A's Task 3 inserted (it pinned "the run
completes", which this task reverses on purpose), current:
```ts
  it("RED-04: an mp4 download that answers 403 is recorded as download_failed, and the run completes", async () => {
    mockFetch.mockImplementation(async (url: unknown) =>
      String(url).includes("api.apify.com")
        ? { ok: false, status: 403, arrayBuffer: async () => new ArrayBuffer(0) }
        : mockFetchResponse,
    );

    const result = await runPredictionPipeline(tiktokInput);

    expect(result.requestId).toBe("tiktok-test-req");
    expect(result.warnings.some((w) => w.includes("[download_failed]"))).toBe(true);
    expect(mockStorageUpload).not.toHaveBeenCalled();
  });
```
New:
```ts
  it("RED-04: an mp4 download that answers 403 ENDS the run as download_failed (spec 2026-12-07 §4), nothing uploaded", async () => {
    mockFetch.mockImplementation(async (url: unknown) =>
      String(url).includes("api.apify.com")
        ? { ok: false, status: 403, arrayBuffer: async () => new ArrayBuffer(0) }
        : mockFetchResponse,
    );

    await expect(runPredictionPipeline(tiktokInput)).rejects.toMatchObject({
      name: "LinkReadError",
      kind: "download_failed",
      platform: "tiktok",
    });
    expect(mockStorageUpload).not.toHaveBeenCalled();
    // Nothing after the link ran: no omni read, no text analysis, no Apollo.
    expect(mockDeepSeekCreate).not.toHaveBeenCalled();
  });
```

`src/app/api/analyze/__tests__/derive-and-drop.test.ts`, the `DD-04` case, current:
```ts
  it("DD-04: re-host signed-URL failure with userId drops the orphan and surfaces null", async () => {
    mockCreateSignedUrl.mockResolvedValueOnce({ data: null, error: { message: "sign failed" } });
    const result = await runPredictionPipeline(tiktokInput, { userId: "user-dd" });

    // Re-host did not fully succeed → nothing surfaced
    expect(result.video_storage_path).toBeNull();
    // The orphaned upload (owner-prefixed path) is cleaned up
    expect(mockStorageRemove).toHaveBeenCalledTimes(1);
    const [paths] = mockStorageRemove.mock.calls[0] as [string[]];
    expect(paths[0]).toBe("user-dd/tiktok-dd-test-req.mp4");
  });
```
New:
```ts
  it("DD-04: re-host signed-URL failure ends the run (spec 2026-12-07 §4) and drops the orphan", async () => {
    mockCreateSignedUrl.mockResolvedValueOnce({ data: null, error: { message: "sign failed" } });
    await expect(runPredictionPipeline(tiktokInput, { userId: "user-dd" })).rejects.toMatchObject({
      name: "LinkReadError",
      kind: null,
    });

    // The orphaned upload (owner-prefixed path) is cleaned up
    expect(mockStorageRemove).toHaveBeenCalledTimes(1);
    const [paths] = mockStorageRemove.mock.calls[0] as [string[]];
    expect(paths[0]).toBe("user-dd/tiktok-dd-test-req.mp4");
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/video-link-branch.test.ts src/lib/engine/__tests__/tiktok-url-branch.test.ts src/app/api/analyze/__tests__/derive-and-drop.test.ts`
Expected: FAIL — `promise resolved "{ payload: …, warnings: [ 'video_url resolve/re-host unavailable [download_failed]: …' ] … }" instead of rejecting`; the text analysis was called (`mockCreate` called). RED-02, RED-04 and DD-04 fail the same way (`promise resolved … instead of rejecting`).

- [ ] **Step 3: Write minimal implementation**

**Create `src/lib/engine/link-read-error.ts`:**
```ts
/**
 * A video link whose video could not be read (spec 2026-12-07 §4, owner decision 2026-12-07).
 *
 * Thrown by the pipeline in BOTH link modes (`video_url`, `tiktok_url`) when the resolve, the
 * download, the re-host upload or the signing fails. The run ends there: a link run used to fall back
 * to a text-only Reading of the (usually empty) caption, and the route billed it like a real one.
 *
 * `kind` is the ingest kind the creator is told about (not_found / no_media_url / download_failed /
 * upstream_limit get their own words, anything else the generic Test failure); null when the failure
 * was not an ingest error (a storage write or sign that failed). `platform` is the link's.
 */
import type { IngestErrorKind } from "@/lib/scraping/types";
import type { VideoPlatform } from "@/lib/platform/video-link";

export class LinkReadError extends Error {
  readonly kind: IngestErrorKind | null;
  readonly platform: VideoPlatform;

  constructor(kind: IngestErrorKind | null, platform: VideoPlatform, cause?: unknown) {
    super(`video link could not be read${kind ? ` [${kind}]` : ""}`);
    this.name = "LinkReadError";
    this.kind = kind;
    this.platform = platform;
    if (cause !== undefined) this.cause = cause;
  }
}
```

**`src/lib/engine/pipeline.ts`** — add to the imports:
```ts
import { LinkReadError } from "./link-read-error";
```
In the link branch Task 46 wrote, current:
```ts
  const ownerId = opts?.userId;
  if (linkUrl) {
```
New:
```ts
  const ownerId = opts?.userId;
  // Set when the link's video could not be read; thrown once the half-made re-host is dropped (below).
  let linkFailure: LinkReadError | null = null;
  if (linkUrl) {
```
Its `catch`, current (Task 46):
```ts
    } catch (error) {
      // On IngestError or any re-host failure: push a warning and leave signedVideoUrl null
      // (graceful — the text branch fires, on the link's platform; the pipeline does NOT crash).
      const kind =
        error instanceof IngestError
          ? `[${error.kind}]`
          : "";
      warnings.push(
        `${validated.input_mode} resolve/re-host unavailable${kind ? " " + kind : ""}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      // If upload succeeded before the error, rehostPath is still set — cleaned in finally below.
    }
  }
```
New:
```ts
    } catch (error) {
      // Spec 2026-12-07 §4 (owner, 2026-12-07): a link whose video cannot be read ENDS the run, for
      // TikTok and Instagram alike. It used to go on as a text-only Reading of the (usually empty)
      // caption, billed like a real one. Recorded here and thrown below, once a half-made re-host
      // (rehostPath set, never kept) is dropped. The kind names what the creator is told (route).
      linkFailure = new LinkReadError(error instanceof IngestError ? error.kind : null, platform, error);
    }
  }
```
Right after the `dropRehostTemp` arrow function — after these closing lines, which are unique in the file:
```ts
          path: pathToDelete,
        });
      });
  };
```
— add:
```ts

  // The link's video could not be read (above): drop any half-made re-host and end the run here.
  // Nothing downstream runs — no omni read, no text analysis, no Apollo, no fold — and nothing is
  // billed: the route writes the bill only for a delivered result.
  if (linkFailure) {
    dropRehostTemp();
    log.warn("link read failed — run ended", {
      platform,
      kind: linkFailure.kind,
      error: linkFailure.cause instanceof Error ? linkFailure.cause.message : String(linkFailure.cause),
    });
    throw linkFailure;
  }
```

- [ ] **Step 4: Run test to verify it passes**
Run: (same as Step 2), then `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/__tests__/pipeline.test.ts src/lib/engine/__tests__/platform-prompts.test.ts` — Expected: PASS.
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/engine/link-read-error.ts src/lib/engine/pipeline.ts src/lib/engine/__tests__/video-link-branch.test.ts src/lib/engine/__tests__/tiktok-url-branch.test.ts src/app/api/analyze/__tests__/derive-and-drop.test.ts
git commit -m "fix(engine): an unreadable video link ends the run instead of a billed text-only Reading

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 48: `POST /api/analyze` accepts TikTok and Instagram links, and keys an Instagram upload apart

**Files:**
- Modify: `src/app/api/analyze/route.ts:14, 311, 480-490, 585-594, 712-715`
- Test: `src/app/api/analyze/__tests__/route.test.ts` (append)

**Interfaces:**
- Consumes: `parseVideoLink` (Part A); `AnalysisInputSchema` with `video_url` / `platform` (Task 44);
  `resolveRunPlatform` (Task 40); `computeContentHash(input, videoBuffer?, runPlatform?)` (Task 45).
- Produces: the cache key of an upload whose run platform is Instagram carries `::platform=instagram` (Task 45); the
  platform is resolved from the audience pinned at the MODE-01 guard (the same pin the R1′b load reads for the pipeline,
  which resolves the same platform for its prompts). TikTok keys are unchanged.
- Produces: 400 `{ error: "Paste a TikTok or Instagram video link." }` for a link that does not parse, in both link modes;
  `video_url` runs reach the engine; the placeholder row (`route.ts:1025-1030`) stores `input_mode: "video_url"` with
  `has_video: false` — the same as `tiktok_url` today (no code change at `:1030`: its expression already treats every
  non-upload mode alike, and the final write takes `has_video` from the aggregator, `input_mode !== "text"`);
  `buildInsertRow`'s `input_mode: finalResult.input_mode` (`:807`) carries `"video_url"` through `normalize` (Task 44),
  no code change there.

- [ ] **Step 1: Write the failing test**

Append to `src/app/api/analyze/__tests__/route.test.ts`:
```ts
// =====================================================
// Spec 2026-12-07 §2-C — Test by a TikTok or Instagram link
// =====================================================

describe("POST /api/analyze — a TikTok or Instagram video link", () => {
  const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";

  it.each([
    ["video_url", "video_url", "https://www.youtube.com/shorts/dQw4w9WgXcQ"],
    ["video_url", "video_url", "https://example.com/?next=https://www.tiktok.com/@a/video/1"],
    ["tiktok_url", "tiktok_url", "https://tiktok.com.example.org/@creator/video/1"],
  ])("%s holding a link that is not TikTok or Instagram: 400 with the copy, nothing analysed", async (mode, field, link) => {
    const res = await POST(makeRequest({ input_mode: mode, [field]: link, content_type: "video" }, { Accept: "application/json" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Paste a TikTok or Instagram video link." });
    expect(runPredictionPipeline).not.toHaveBeenCalled();
  });

  it("an Instagram reel runs, and its row is a video_url row like a tiktok_url one", async () => {
    const res = await POST(makeRequest({ input_mode: "video_url", video_url: REEL, content_type: "video" }, { Accept: "text/event-stream" }));
    await readSSEPayload(res);
    expect(runPredictionPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ input_mode: "video_url", video_url: REEL }),
      expect.anything(),
    );
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({ input_mode: "video_url", has_video: false, engine_version: "pending" }),
    );
  });

  it("an older client's tiktok_url still runs", async () => {
    const link = "https://www.tiktok.com/@creator/video/7460113355847362834";
    const res = await POST(makeRequest({ input_mode: "tiktok_url", tiktok_url: link, content_type: "video" }, { Accept: "application/json" }));
    expect(res.status).toBe(200);
    expect(runPredictionPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ input_mode: "tiktok_url", tiktok_url: link }),
      expect.anything(),
    );
  });

  it("an upload sent with platform 'instagram' reaches the engine with it", async () => {
    const res = await POST(
      makeRequest(
        { input_mode: "video_upload", video_storage_path: "user-1/clip.mp4", content_type: "video", platform: "instagram" },
        { Accept: "application/json" },
      ),
    );
    expect(res.status).toBe(200);
    expect(runPredictionPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ input_mode: "video_upload", platform: "instagram" }),
      expect.anything(),
    );
  });
});

describe("POST /api/analyze — the cache key carries an upload's Instagram platform (spec 2026-12-07 §2-D)", () => {
  const upload = { input_mode: "video_upload", video_storage_path: "user-1/clip.mp4", content_type: "video" };

  /** The caller's thread is pinned to a social audience read from an account on `platform`. */
  const pinAudience = async (platform: string) => {
    mockOpenThread.mockResolvedValue({ id: "thread-1", active_audience_id: "aud-own" });
    const { createClient } = await import("@/lib/supabase/server");
    (createClient as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      auth: {
        getUser: () => Promise.resolve({ data: { user: { id: "user-1" } }, error: null }),
      },
      from: vi.fn((table: string) => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            single: vi.fn(() =>
              table === "audiences"
                ? Promise.resolve({
                    data: { id: "aud-own", user_id: "user-1", name: "@me", mode: "socials", platform },
                    error: null,
                  })
                : Promise.resolve({ data: { virtuna_tier: "pro" }, error: null })
            ),
            maybeSingle: vi.fn(() =>
              Promise.resolve({ data: { storage_retention_opted_in: false }, error: null })
            ),
          })),
        })),
      })),
    });
  };

  it("an upload on an Instagram audience is hashed as Instagram", async () => {
    await pinAudience("instagram");
    await POST(makeRequest(upload, { Accept: "application/json" }));
    expect(computeContentHash).toHaveBeenCalledWith(expect.objectContaining({ input_mode: "video_upload" }), undefined, "instagram");
  });

  it("an upload sent as Instagram is hashed as Instagram, on no pinned audience", async () => {
    await POST(makeRequest({ ...upload, platform: "instagram" }, { Accept: "application/json" }));
    expect(computeContentHash).toHaveBeenCalledWith(expect.objectContaining({ input_mode: "video_upload" }), undefined, "instagram");
  });

  it("an upload on a TikTok audience, or on none, keeps the TikTok key", async () => {
    await pinAudience("tiktok");
    await POST(makeRequest(upload, { Accept: "application/json" }));
    expect(computeContentHash).toHaveBeenLastCalledWith(expect.objectContaining({ input_mode: "video_upload" }), undefined, "tiktok");
    mockOpenThread.mockRejectedValue(new Error("no open thread in this test"));
    await POST(makeRequest(upload, { Accept: "application/json" }));
    expect(computeContentHash).toHaveBeenLastCalledWith(expect.objectContaining({ input_mode: "video_upload" }), undefined, "tiktok");
  });
});
```
and add `computeContentHash` to the existing import from `@/lib/engine/cache/prediction-cache` at the top of the file
(it is already mocked there as `vi.fn(() => "fake-hash-abc123")`).

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/analyze/__tests__/route.test.ts`
Expected: FAIL — the `video_url` + YouTube case answers Zod's 400 with the refine message instead of `{ error: "Paste a TikTok or Instagram video link." }` exactly; the `tiktok_url` look-alike answers `"Invalid TikTok URL. Must be a tiktok.com link."`; `computeContentHash` is called with one argument only.

- [ ] **Step 3: Write minimal implementation**

`src/app/api/analyze/route.ts` line 14, current:
```ts
import { TIKTOK_URL_PATTERN } from "@/lib/tiktok-url";
```
New:
```ts
import { parseVideoLink } from "@/lib/platform/video-link";
```

Lines 480-490, current:
```ts
    // TikTok URL format validation — WR-01: shared trust-boundary regex
    // (src/lib/tiktok-url.ts), byte-identical to the client composer check so
    // the two cannot drift (the client previously carried a looser /i flag).
    if (body.input_mode === "tiktok_url" && body.tiktok_url) {
      if (!TIKTOK_URL_PATTERN.test(body.tiktok_url)) {
        return Response.json(
          { error: "Invalid TikTok URL. Must be a tiktok.com link." },
          { status: 400 }
        );
      }
    }
```
New:
```ts
    // Video link validation — both link modes (spec 2026-12-07 §2-C): `video_url` (TikTok or
    // Instagram) and `tiktok_url` (older clients). WR-01: the shared parser
    // (src/lib/platform/video-link.ts) is the one every client checks with, so the composer and
    // this trust boundary cannot drift.
    const videoLink =
      body.input_mode === "video_url" ? body.video_url : body.input_mode === "tiktok_url" ? body.tiktok_url : undefined;
    if (videoLink) {
      if (typeof videoLink !== "string" || parseVideoLink(videoLink) === null) {
        return Response.json(
          { error: "Paste a TikTok or Instagram video link." },
          { status: 400 }
        );
      }
    }
```

Line 311 (the dormant remix decode branch — no client sends `mode: "remix"` here today), current:
```ts
    validated.tiktok_url!,
```
New:
```ts
    (validated.video_url ?? validated.tiktok_url)!,
```

Add to the imports (next to the `parseVideoLink` import):
```ts
import { resolveRunPlatform } from "@/lib/engine/platform-frame";
```

Lines 585-594 (the MODE-01 guard), current:
```ts
    let audienceRefusal: Response | null = null;
    try {
      const pinnedThread = await createOpenThreadLazy(user.id);
      const pinnedId =
        (pinnedThread as typeof pinnedThread & { active_audience_id?: string | null })
          .active_audience_id ?? null;
      if (pinnedId) {
        const pinned = await getAudience(supabase, pinnedId);
        audienceRefusal = requireSocialsAudience(pinned, "test");
      }
```
New:
```ts
    let audienceRefusal: Response | null = null;
    // The audience the run is tested on, as pinned now. Its platform decides an upload's run platform,
    // which the cache key carries (spec 2026-12-07 §2-D). The R1′b load below reads the same pin for
    // the pipeline, which resolves the same platform for its prompts.
    let pinnedAudience: Audience | null = null;
    try {
      const pinnedThread = await createOpenThreadLazy(user.id);
      const pinnedId =
        (pinnedThread as typeof pinnedThread & { active_audience_id?: string | null })
          .active_audience_id ?? null;
      if (pinnedId) {
        const pinned = await getAudience(supabase, pinnedId);
        pinnedAudience = pinned;
        audienceRefusal = requireSocialsAudience(pinned, "test");
      }
```

Lines 712-715, current:
```ts
    // CONTEXT D-10 — content hash. Route does not hold the video buffer (Gemini
    // downloads it inside the pipeline); for video_upload mode hash falls back to
    // the trimmed content_text via computeContentHash's fallback branch.
    const contentHash = computeContentHash(validated);
```
New:
```ts
    // CONTEXT D-10 — content hash. Route does not hold the video buffer (Gemini
    // downloads it inside the pipeline); for video_upload mode the storage path is hashed.
    // An upload read as an Instagram Reel is keyed apart (`::platform=instagram`, spec
    // 2026-12-07 §2-D); a link's platform is already in its URL; TikTok keys are unchanged.
    const runPlatform = resolveRunPlatform({
      input_mode: validated.input_mode,
      linkPlatform: parseVideoLink(validated.video_url ?? validated.tiktok_url)?.platform ?? null,
      requested: validated.platform,
      audiencePlatform: pinnedAudience?.platform,
    });
    const contentHash = computeContentHash(validated, undefined, runPlatform);
```

- [ ] **Step 4: Run test to verify it passes**
Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/analyze/__tests__` — Expected: PASS (all seven files).
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/analyze/route.ts src/app/api/analyze/__tests__/route.test.ts
git commit -m "feat(analyze): accept TikTok and Instagram video links, key an Instagram upload apart

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 49: The unreadable link reaches the creator in the spec §4 words, and is never billed

**Files:**
- Modify: `src/lib/net/run-failure.ts:23-32, 38-48, 157, 225-243` (causes, sentinels, copy; line numbers after Part A's Task 4) + two new exports
- Modify: `src/lib/engine/link-read-error.ts` (add `linkReadErrorBody`)
- Modify: `src/app/api/analyze/route.ts` — the JSON-branch `catch (pipelineError)` (line 925 after Task 48) and the SSE-branch `catch (error)` (~line 1357 after Task 48)
- Modify: `src/hooks/queries/use-analysis-stream.ts:29, 302-305` (298-301 on main; Task 44 added 4 lines above)
- Modify: `src/components/thread/input-request-block.tsx:848-851` (`testErrorCopy`)
- Test: `src/lib/net/__tests__/run-failure.test.ts` (append), `src/app/api/analyze/__tests__/route.test.ts` (append + a `reading_events` spy), `src/hooks/queries/__tests__/use-analysis-stream-link-failure.test.tsx` (create), `src/components/app/home/__tests__/composer-test-run-cause.test.tsx` (append), `src/components/thread/__tests__/input-request-block.test.tsx` (append)

**Interfaces:**
- Consumes: `LinkReadError` (Task 47); `IngestErrorKind` (Part A, Task 3); from `src/lib/net/run-failure.ts` (Part A, Task 4): the
  causes `"upstreamLimit"` and `"downloadFailed"` with their sentinels (`maven:run-failure/upstream-limit`,
  `maven:run-failure/download-failed`) and `CAUSE_COPY` entries, and `UPSTREAM_LIMIT_MESSAGE` = "Attila can't read videos right now.
  Nothing was charged." / `DOWNLOAD_FAILED_MESSAGE` = "Couldn't read the video. Nothing was charged." — REUSED here for
  `upstream_limit` and `download_failed`, never redefined.
- Produces:
  - `RunFailureCause` gains `"reelUnavailable" | "videoUnavailable" | "reelIsPhoto" | "postIsPhoto"` (the reel/video unavailable
    and photo-post sentences, which Part A does not define), each with a sentinel and its copy
  - `linkReadFailureCause(kind: string | null, platform: "tiktok" | "instagram"): RunFailureCause | null` — `download_failed` →
    Part A's `"downloadFailed"`, `upstream_limit` → Part A's `"upstreamLimit"`
  - `isRunFailureCause(x: unknown): x is RunFailureCause`
  - `linkReadErrorBody(err: LinkReadError): { error: string; cause: RunFailureCause | null }`, and `LINK_READ_GENERIC`
  - wire: SSE `event: error` `{ error: <sentence>, cause: <RunFailureCause | null> }`; JSON branch 422 with the same body
  - `useAnalysisStream().error` = the cause's sentinel when the frame names a known cause (else the message, as today)

How a run is billed (read for this task): the ONLY bill is `recordUsage(...)` → one `reading_events` row, written inside
the success branches of `/api/analyze` after the result row is persisted ("BILL THE READING — here, and not at the
placeholder INSERT"). The daily `usage_tracking` count and `increment_creator_analysis_count` are written there too. The
credit gate (`getCreditQuotaVerdict`) only reads; the reconnect stream (`/api/analyze/[id]/stream`) reads the row and
writes nothing. So a run that throws out of the pipeline is already unbilled, and this task proves it for the new
`LinkReadError` (TikTok and Instagram) with a spy on the `reading_events` insert. The SSE placeholder row stays behind on a
failed run, as it does for every failed run today (unchanged).

How a failure reaches the creator: the route's SSE `error` frame → `use-analysis-stream` `dispatch("error")` → `error`
state → the composer's Test failure turn (`composer.tsx:4370`, `runFailureCauseOf` + `runErrorCopy`: a named cause
overrules the "A private, deleted or region-locked post will do that." guess) and the thread field's `testErrorCopy`.
Until now the hook copied the frame's raw message into `error`, so no server cause could ever be named.

Copy (spec §4, split at its first full stop like `unsupportedLink`). The four new sentences use typographic apostrophes
like the older `CAUSE_COPY` entries; the two Part A already added (`upstreamLimit`, `downloadFailed`) keep Part A's words
exactly (straight apostrophes, as the spec and `UPSTREAM_LIMIT_MESSAGE` / `DOWNLOAD_FAILED_MESSAGE` write them). Instagram
says "reel"; a TikTok link takes the same sentence with "video", because "reel" is wrong on TikTok:

| kind | Instagram | TikTok |
|---|---|---|
| `not_found` | "We couldn’t open that reel." / "It may be private or deleted. Nothing was charged." | "We couldn’t open that video." / same body |
| `no_media_url` | "That post is a photo." / "Paste a reel link. Nothing was charged." | "That post is a photo." / "Paste a video link. Nothing was charged." |
| `download_failed` | Part A's `downloadFailed`: "Couldn't read the video." / "Nothing was charged." | same |
| `upstream_limit` | Part A's `upstreamLimit`: "Attila can't read videos right now." / "Nothing was charged." | same |
| `scrape_failed`, anything else, `null` | no cause: the composer's generic Test failure copy; the frame's text is `LINK_READ_GENERIC` "Couldn’t finish that read. Nothing was charged." | same |

- [ ] **Step 1: Write the failing test**

**`src/lib/net/__tests__/run-failure.test.ts`** — the import from `@/lib/net/run-failure` (lines 10-18 after Part A's Task 4), current:
```ts
import {
  classifyRunFailure,
  DOWNLOAD_FAILED_MESSAGE,
  isAbort,
  resolveRunError,
  runErrorCopy,
  RUN_FAILURE_SENTINEL,
  UPSTREAM_LIMIT_MESSAGE,
} from "@/lib/net/run-failure";
```
New:
```ts
import {
  classifyRunFailure,
  DOWNLOAD_FAILED_MESSAGE,
  isAbort,
  isRunFailureCause,
  linkReadFailureCause,
  resolveRunError,
  runErrorCopy,
  RUN_FAILURE_SENTINEL,
  UPSTREAM_LIMIT_MESSAGE,
} from "@/lib/net/run-failure";
```
and append:
```ts
describe("a video link whose video could not be read (spec 2026-12-07 §4)", () => {
  it.each([
    ["not_found", "instagram", "reelUnavailable", "We couldn’t open that reel.", "It may be private or deleted. Nothing was charged."],
    ["not_found", "tiktok", "videoUnavailable", "We couldn’t open that video.", "It may be private or deleted. Nothing was charged."],
    ["no_media_url", "instagram", "reelIsPhoto", "That post is a photo.", "Paste a reel link. Nothing was charged."],
    ["no_media_url", "tiktok", "postIsPhoto", "That post is a photo.", "Paste a video link. Nothing was charged."],
    // Part A's two causes (Task 4), reused: the same words the build routes send.
    ["download_failed", "instagram", "downloadFailed", "Couldn't read the video.", "Nothing was charged."],
    ["download_failed", "tiktok", "downloadFailed", "Couldn't read the video.", "Nothing was charged."],
    ["upstream_limit", "instagram", "upstreamLimit", "Attila can't read videos right now.", "Nothing was charged."],
    ["upstream_limit", "tiktok", "upstreamLimit", "Attila can't read videos right now.", "Nothing was charged."],
  ] as const)("%s on %s is %s, in the spec's words", (kind, platform, cause, headline, body) => {
    expect(linkReadFailureCause(kind, platform)).toBe(cause);
    const copy = runErrorCopy(RUN_FAILURE_SENTINEL[cause], "test");
    expect(copy.headline).toBe(headline);
    expect(copy.body).toBe(body);
  });

  it("a refused download and the usage cap read exactly as Part A's sentences", () => {
    const sentence = (cause: "downloadFailed" | "upstreamLimit") => {
      const copy = runErrorCopy(RUN_FAILURE_SENTINEL[cause], "test");
      return `${copy.headline} ${copy.body}`;
    };
    expect(sentence(linkReadFailureCause("download_failed", "instagram") as "downloadFailed")).toBe(DOWNLOAD_FAILED_MESSAGE);
    expect(sentence(linkReadFailureCause("upstream_limit", "tiktok") as "upstreamLimit")).toBe(UPSTREAM_LIMIT_MESSAGE);
  });

  it.each([["scrape_failed"], ["empty_dataset"], ["ssrf_rejected"], [null]] as const)(
    "%s names no cause, so the Test keeps its generic failure copy",
    (kind) => {
      expect(linkReadFailureCause(kind, "instagram")).toBeNull();
      expect(linkReadFailureCause(kind, "tiktok")).toBeNull();
    },
  );

  it("isRunFailureCause knows the causes and nothing else", () => {
    expect(isRunFailureCause("reelUnavailable")).toBe(true);
    expect(isRunFailureCause("session")).toBe(true);
    expect(isRunFailureCause("toString")).toBe(false);
    expect(isRunFailureCause("somethingNew")).toBe(false);
    expect(isRunFailureCause(undefined)).toBe(false);
    expect(isRunFailureCause(null)).toBe(false);
  });
});
```

**`src/app/api/analyze/__tests__/route.test.ts`** — next to `const mockInsert = …` (line 85) add:
```ts
// The bill: one reading_events row per DELIVERED Reading (lib/billing/record-usage.ts).
const mockLedgerInsert = vi.fn(() => Promise.resolve({ error: null }));
```
In the top-level `vi.mock("@/lib/supabase/service", …)` factory, just before its `return {};` (line 135), add:
```ts
      if (table === "reading_events") {
        return { insert: mockLedgerInsert };
      }
```
Add to the imports:
```ts
import { LinkReadError } from "@/lib/engine/link-read-error";
import type { IngestErrorKind } from "@/lib/scraping/types";
import type { VideoPlatform } from "@/lib/platform/video-link";
```
and append:
```ts
describe("POST /api/analyze — a link whose video cannot be read ends unbilled (spec 2026-12-07 §4)", () => {
  const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";
  const linkRun = (accept: string) =>
    POST(makeRequest({ input_mode: "video_url", video_url: REEL, content_type: "video" }, { Accept: accept }));
  const failWith = (kind: IngestErrorKind | null, platform: VideoPlatform) =>
    (runPredictionPipeline as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new LinkReadError(kind, platform, new Error("upstream said no")),
    );

  it("CONTROL: a delivered link run writes exactly one ledger row — the spy is live", async () => {
    await readSSEPayload(await linkRun("text/event-stream"));
    expect(mockLedgerInsert).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["not_found", "instagram", "reelUnavailable", "We couldn’t open that reel. It may be private or deleted. Nothing was charged."],
    ["no_media_url", "instagram", "reelIsPhoto", "That post is a photo. Paste a reel link. Nothing was charged."],
    ["download_failed", "instagram", "downloadFailed", "Couldn't read the video. Nothing was charged."],
    ["upstream_limit", "instagram", "upstreamLimit", "Attila can't read videos right now. Nothing was charged."],
    ["not_found", "tiktok", "videoUnavailable", "We couldn’t open that video. It may be private or deleted. Nothing was charged."],
    ["scrape_failed", "tiktok", null, "Couldn’t finish that read. Nothing was charged."],
    [null, "instagram", null, "Couldn’t finish that read. Nothing was charged."],
  ] as const)("%s on %s: one error frame naming %s, no result, no bill", async (kind, platform, cause, sentence) => {
    failWith(kind, platform);
    const payload = await readSSEPayload(await linkRun("text/event-stream"));
    expect(payload).toContain(`event: error\ndata: ${JSON.stringify({ error: sentence, cause })}\n\n`);
    expect(payload).not.toContain("event: complete");
    expect(aggregateScores).not.toHaveBeenCalled();
    expect(mockLedgerInsert).not.toHaveBeenCalled(); // no reading_events row: nothing charged
    expect(mockUpsert).not.toHaveBeenCalled(); // no result row, no daily usage count
    expect(populatePredictionCache).not.toHaveBeenCalled();
  });

  it("the JSON branch answers 422 with the same body, and bills nothing", async () => {
    failWith("not_found", "instagram");
    const res = await linkRun("application/json");
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({
      error: "We couldn’t open that reel. It may be private or deleted. Nothing was charged.",
      cause: "reelUnavailable",
    });
    expect(mockLedgerInsert).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });
});
```

**Create `src/hooks/queries/__tests__/use-analysis-stream-link-failure.test.tsx`:**
```tsx
/** @vitest-environment happy-dom */
/**
 * A video link that could not be read (spec 2026-12-07 §4) reaches the glass as its CAUSE.
 *
 * The route ends the run with one `error` frame `{ error, cause }`. The hook used to copy the raw
 * message into `error`, so the composer's Test turn could never name a cause and always fell back to
 * "A private, deleted or region-locked post will do that." `fetch` is the only stand-in (a real I/O
 * boundary); the hook's frame parser, its dispatch and run-failure.ts run for real.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

import { useAnalysisStream, type AnalysisStreamInput } from "@/hooks/queries/use-analysis-stream";
import { RUN_FAILURE_SENTINEL, runErrorCopy } from "@/lib/net/run-failure";
import { encodeSSE } from "@/test/fixtures/stage-events";

vi.mock("next/navigation", () => ({ useParams: () => ({}) }));

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return React.createElement(QueryClientProvider, { client: qc }, children);
}

const INPUT: AnalysisStreamInput = {
  input_mode: "video_url",
  content_type: "video",
  video_url: "https://www.instagram.com/reel/DgkqUK1xkF0/",
};

function respondWithFrames(frames: string[]) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    start(controller) {
      for (const f of frames) controller.enqueue(encoder.encode(f));
      controller.close();
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } })),
  );
}

async function runAndSettle(start: (i: AnalysisStreamInput) => Promise<void>) {
  await act(async () => {
    await start(INPUT).catch(() => {});
  });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("an error frame from a link whose video could not be read", () => {
  it("keeps the cause as its sentinel, so the failed turn reads the spec's words", async () => {
    respondWithFrames([
      encodeSSE("started", { id: "an-1" }),
      encodeSSE("error", {
        error: "We couldn’t open that reel. It may be private or deleted. Nothing was charged.",
        cause: "reelUnavailable",
      }),
    ]);
    const { result } = renderHook(() => useAnalysisStream(), { wrapper });
    await runAndSettle(result.current.start);

    expect(result.current.phase).toBe("error");
    expect(result.current.error).toBe(RUN_FAILURE_SENTINEL.reelUnavailable);
    const copy = runErrorCopy(result.current.error, "test");
    expect(`${copy.headline} ${copy.body}`).toBe(
      "We couldn’t open that reel. It may be private or deleted. Nothing was charged.",
    );
  });

  it("a frame with no cause keeps its message, as before", async () => {
    respondWithFrames([
      encodeSSE("started", { id: "an-1" }),
      encodeSSE("error", { error: "Couldn’t finish that read. Nothing was charged.", cause: null }),
    ]);
    const { result } = renderHook(() => useAnalysisStream(), { wrapper });
    await runAndSettle(result.current.start);

    expect(result.current.error).toBe("Couldn’t finish that read. Nothing was charged.");
  });

  it("a cause this client does not know is not trusted: the message stands", async () => {
    respondWithFrames([encodeSSE("error", { error: "Something new went wrong.", cause: "somethingNew" })]);
    const { result } = renderHook(() => useAnalysisStream(), { wrapper });
    await runAndSettle(result.current.start);

    expect(result.current.error).toBe("Something new went wrong.");
  });
});
```

**`src/components/app/home/__tests__/composer-test-run-cause.test.tsx`** — append:
```tsx
/**
 * Spec 2026-12-07 §4: the run ended because the link's video could not be read. The cause is named
 * (the route's error frame → use-analysis-stream), so the turn says what happened in the spec's words
 * and never adds the region-lock guess.
 */
describe('the Test run ended because the link’s video could not be read', () => {
  it('a private or deleted reel says so, and nothing more', async () => {
    streamState = { phase: 'error', error: RUN_FAILURE_SENTINEL.reelUnavailable, quotaError: null };
    landFromFunnel();
    renderWithClient(<Composer />);

    await waitFor(() => expect(screen.getByText('We couldn’t open that reel.')).toBeTruthy());
    expect(screen.getByText('It may be private or deleted. Nothing was charged.')).toBeTruthy();
    expect(screen.queryByText(ACCUSES_THE_POST)).toBeNull();
  });

  it('a reading cap says videos cannot be read right now, and that nothing was charged', async () => {
    streamState = { phase: 'error', error: RUN_FAILURE_SENTINEL.upstreamLimit, quotaError: null };
    landFromFunnel();
    renderWithClient(<Composer />);

    await waitFor(() => expect(screen.getByText("Attila can't read videos right now.")).toBeTruthy());
    expect(screen.getByText('Nothing was charged.')).toBeTruthy();
    expect(screen.queryByText(ACCUSES_THE_POST)).toBeNull();
  });
});
```

**`src/components/thread/__tests__/input-request-block.test.tsx`** — append inside the Test field's describe:
```tsx
  it("a run that ended on an unreadable link shows the cause's words, never the sentinel", () => {
    analysisState.phase = "error";
    analysisState.error = RUN_FAILURE_SENTINEL.reelIsPhoto;
    renderField(TEST);
    expect(screen.getByRole("alert").textContent).toBe("That post is a photo. Paste a reel link. Nothing was charged.");
    expect(document.body.textContent).not.toContain("maven:run-failure");
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/net/__tests__/run-failure.test.ts src/app/api/analyze/__tests__/route.test.ts src/hooks/queries/__tests__/use-analysis-stream-link-failure.test.tsx src/components/thread/__tests__/input-request-block.test.tsx`
and on its own: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/composer-test-run-cause.test.tsx`
Expected: FAIL — `linkReadFailureCause is not a function`; the route's error frame is `{"error":"video link could not be read [not_found]"}` with no cause and the JSON branch answers 500; the hook's `error` is the raw message; `RUN_FAILURE_SENTINEL.reelUnavailable` is `undefined`, so the composer shows the generic copy and the thread field shows nothing named. The two CONTROL / no-bill expectations already pass: billing is on delivery today. That is the point of the CONTROL — it proves the spy can see a bill.

- [ ] **Step 3: Write minimal implementation**

**`src/lib/net/run-failure.ts`**

Lines 23-32 (as Part A's Task 4 left them), current:
```ts
export type RunFailureCause =
  | "offline"
  | "session"
  | "accountScrape"
  | "sourceUnavailable"
  | "sourceNotFound"
  | "noResults"
  | "unsupportedLink"
  | "upstreamLimit"
  | "downloadFailed";
```
New:
```ts
export type RunFailureCause =
  | "offline"
  | "session"
  | "accountScrape"
  | "sourceUnavailable"
  | "sourceNotFound"
  | "noResults"
  | "unsupportedLink"
  | "upstreamLimit"
  | "downloadFailed"
  // A video link whose video could not be read (spec 2026-12-07 §4) — named by the analyze route. A refused
  // download and the usage cap reuse `downloadFailed` / `upstreamLimit` above (Part A).
  | "reelUnavailable"
  | "videoUnavailable"
  | "reelIsPhoto"
  | "postIsPhoto";
```
Lines 38-48 (`RUN_FAILURE_SENTINEL`), after the `downloadFailed: "maven:run-failure/download-failed",` line (line 47, Part A) add:
```ts
  reelUnavailable: "maven:run-failure/reel-unavailable",
  videoUnavailable: "maven:run-failure/video-unavailable",
  reelIsPhoto: "maven:run-failure/reel-is-photo",
  postIsPhoto: "maven:run-failure/post-is-photo",
```
After `export function classifyRunFailure(…) { … }` (its closing `}` is line 157 after Part A's Task 4) add:
```ts

/** Is `x` one of this module's causes? A cause the client does not know is never trusted. */
export function isRunFailureCause(x: unknown): x is RunFailureCause {
  return typeof x === "string" && Object.prototype.hasOwnProperty.call(RUN_FAILURE_SENTINEL, x);
}

/**
 * The cause a video link that could not be read names (spec 2026-12-07 §4), by the ingest kind
 * (lib/scraping/types IngestErrorKind) and the link's platform. Instagram says "reel", TikTok "video".
 * A refused download and the usage cap are the causes the build routes already name (`downloadFailed`,
 * `upstreamLimit`). `scrape_failed`, every other kind, and a failure that was not an ingest error (null)
 * name NO cause: the Test keeps its generic failure copy.
 */
export function linkReadFailureCause(kind: string | null, platform: "tiktok" | "instagram"): RunFailureCause | null {
  switch (kind) {
    case "not_found":
      return platform === "instagram" ? "reelUnavailable" : "videoUnavailable";
    case "no_media_url":
      return platform === "instagram" ? "reelIsPhoto" : "postIsPhoto";
    case "download_failed":
      return "downloadFailed";
    case "upstream_limit":
      return "upstreamLimit";
    default:
      return null;
  }
}
```
In `CAUSE_COPY`, after the `downloadFailed: { … },` entry Part A's Task 4 added (lines 238-242, the last entry before the
closing `};`) add:
```ts
  // Spec 2026-12-07 §4 — a video link whose video could not be read. The analyze route ended the
  // run unbilled (it bills only a delivered result). The spec's sentence, split at its first full
  // stop; Instagram says "reel", a TikTok link the same sentence with "video". A refused download
  // and the usage cap use `downloadFailed` / `upstreamLimit` above.
  reelUnavailable: {
    headline: "We couldn’t open that reel.",
    body: "It may be private or deleted. Nothing was charged.",
    retryLabel: "Retry the video test",
  },
  videoUnavailable: {
    headline: "We couldn’t open that video.",
    body: "It may be private or deleted. Nothing was charged.",
    retryLabel: "Retry the video test",
  },
  reelIsPhoto: {
    headline: "That post is a photo.",
    body: "Paste a reel link. Nothing was charged.",
    retryLabel: "Retry the video test",
  },
  postIsPhoto: {
    headline: "That post is a photo.",
    body: "Paste a video link. Nothing was charged.",
    retryLabel: "Retry the video test",
  },
```

**`src/lib/engine/link-read-error.ts`** — add to its imports:
```ts
import {
  linkReadFailureCause,
  runErrorCopy,
  RUN_FAILURE_SENTINEL,
  type RunFailureCause,
} from "@/lib/net/run-failure";
```
and append:
```ts

/** What the run's failure says when no cause has its own words (scrape_failed, a storage failure). */
export const LINK_READ_GENERIC = "Couldn’t finish that read. Nothing was charged.";

/**
 * The SSE `error` frame (and the JSON 422 body) for a link whose video could not be read: the
 * creator's sentence, and the cause the client draws its copy from (run-failure.ts).
 */
export function linkReadErrorBody(err: LinkReadError): { error: string; cause: RunFailureCause | null } {
  const cause = linkReadFailureCause(err.kind, err.platform);
  if (!cause) return { error: LINK_READ_GENERIC, cause: null };
  const copy = runErrorCopy(RUN_FAILURE_SENTINEL[cause], "test");
  return { error: `${copy.headline} ${copy.body}`, cause };
}
```

**`src/app/api/analyze/route.ts`** — add to the imports:
```ts
import { LinkReadError, linkReadErrorBody } from "@/lib/engine/link-read-error";
```
The JSON-branch catch, current:
```ts
      } catch (pipelineError) {
        // Phase 3 (260528-nsb): cleanup orphan on JSON-branch pipeline throw.
        await cleanupOrphanUpload(service, validated, user.id, retentionOptedIn, log);
        const message =
          pipelineError instanceof Error ? pipelineError.message : "Pipeline failed";
        log.error("Pipeline error (json)", { error: message });
        return Response.json({ error: message }, { status: 500 });
      }
```
New:
```ts
      } catch (pipelineError) {
        // Phase 3 (260528-nsb): cleanup orphan on JSON-branch pipeline throw.
        await cleanupOrphanUpload(service, validated, user.id, retentionOptedIn, log);
        const message =
          pipelineError instanceof Error ? pipelineError.message : "Pipeline failed";
        log.error("Pipeline error (json)", { error: message });
        // Spec 2026-12-07 §4: the link's video could not be read. The creator's words and the cause;
        // unbilled — recordUsage below is only reached by a delivered result.
        if (pipelineError instanceof LinkReadError) {
          return Response.json(linkReadErrorBody(pipelineError), { status: 422 });
        }
        return Response.json({ error: message }, { status: 500 });
      }
```
The SSE-branch catch, current:
```ts
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Pipeline failed";
          log.error("Pipeline error", { error: message });
          send("error", { error: message });
```
New:
```ts
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Pipeline failed";
          log.error("Pipeline error", { error: message });
          // Spec 2026-12-07 §4: a link whose video could not be read is told in the creator's words,
          // with its cause for the client's copy (run-failure.ts). Unbilled: the bill above is written
          // only for a delivered result, and this run delivered none.
          send("error", error instanceof LinkReadError ? linkReadErrorBody(error) : { error: message });
```

**`src/hooks/queries/use-analysis-stream.ts`** — line 29, current:
```ts
import { resolveRunError } from "@/lib/net/run-failure";
```
New:
```ts
import { isRunFailureCause, resolveRunError, RUN_FAILURE_SENTINEL } from "@/lib/net/run-failure";
```
Lines 302-305 (298-301 on main; Task 44 added 4 lines above), current:
```ts
    } else if (eventType === "error") {
      const msg = (data as { error?: string }).error ?? "Unknown error";
      setError(msg);
      setPhase("error");
    }
```
New:
```ts
    } else if (eventType === "error") {
      const body = data as { error?: string; cause?: unknown };
      const msg = body.error ?? "Unknown error";
      // A named cause (spec 2026-12-07 §4: a video link that could not be read) reaches the glass as
      // its sentinel, so the failed turn draws that cause's copy (run-failure.ts) instead of a guess.
      setError(isRunFailureCause(body.cause) ? RUN_FAILURE_SENTINEL[body.cause] : msg);
      setPhase("error");
    }
```

**`src/components/thread/input-request-block.tsx:848-851`**, current:
```tsx
/** Map an analysis stream error to a plain sentence (the raw message is usually already human). */
function testErrorCopy(error: string): string {
  return error || 'Something went wrong testing that video — try again.';
}
```
New:
```tsx
/** Map an analysis stream error to a plain sentence: a named cause in its own words (run-failure.ts),
 *  else the raw message, which is usually already human. A sentinel never reaches the glass. */
function testErrorCopy(error: string): string {
  if (runFailureCauseOf(error)) {
    const copy = runErrorCopy(error, 'test');
    return `${copy.headline} ${copy.body}`;
  }
  return error || 'Something went wrong testing that video — try again.';
}
```
(`runErrorCopy` and `runFailureCauseOf` are already imported on line 41.)

- [ ] **Step 4: Run test to verify it passes**
Run: the two commands of Step 2 — Expected: PASS. Then the neighbours that read the same module:
`NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/hooks/queries/__tests__ src/app/api/analyze/__tests__ src/lib/engine/__tests__/video-link-branch.test.ts` — Expected: PASS.
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors (`CAUSE_COPY` is a `Record<RunFailureCause, Copy>`: a missing entry fails here).

- [ ] **Step 5: Commit**

```bash
git add src/lib/net/run-failure.ts src/lib/engine/link-read-error.ts src/app/api/analyze/route.ts src/hooks/queries/use-analysis-stream.ts src/components/thread/input-request-block.tsx src/lib/net/__tests__/run-failure.test.ts src/app/api/analyze/__tests__/route.test.ts src/hooks/queries/__tests__/use-analysis-stream-link-failure.test.tsx src/components/app/home/__tests__/composer-test-run-cause.test.tsx src/components/thread/__tests__/input-request-block.test.tsx
git commit -m "feat(analyze): an unreadable video link says why in the spec's words, unbilled

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 50: A `video_url` result plays back like a `tiktok_url` one

**Files:**
- Modify: `src/lib/result/video-model.ts:23-27`
- Modify: `src/components/board/audience/use-uploaded-video-source.ts:8-18, 40-46`
- Modify: `src/components/app/test-history-item.tsx:14` (comment only — see below)
- Test: `src/lib/result/__tests__/video-model.test.ts:370-378`, `src/components/board/audience/__tests__/use-uploaded-video-source.test.tsx`

**Interfaces:**
- Consumes: rows with `input_mode: "video_url"` and `video_storage_path: "<user>/instagram-<req>.mp4"` (Task 46).
- Produces: `videoStateOf(row).model.videoPath` and `useUploadedVideoSource(…)` sign the stored path for `video_url` rows.

`test-history-item.tsx:40` shows a thumbnail for `video_upload` only; `tiktok_url` is not there, so treating
`video_url` like `tiktok_url` needs no logic change — only the documented union on line 14.

- [ ] **Step 1: Write the failing test**

In `src/lib/result/__tests__/video-model.test.ts`, inside `"offers the stored video only for an uploaded or linked video"`, after
```ts
    expect(path({ input_mode: "tiktok_url", video_storage_path: "u1/b.mp4" })).toBe("u1/b.mp4");
```
add
```ts
    expect(path({ input_mode: "video_url", video_storage_path: "u1/instagram-r1.mp4" })).toBe("u1/instagram-r1.mp4");
```

Append to `describe('useUploadedVideoSource', …)` in `src/components/board/audience/__tests__/use-uploaded-video-source.test.tsx`:
```tsx
  it('signs a re-hosted video_url path on reload (a TikTok or Instagram link run)', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ url: 'https://signed/reel.mp4' }),
    });
    vi.stubGlobal('fetch', fetchSpy);

    const { result } = renderHook(() =>
      useUploadedVideoSource(
        rowResult({ input_mode: 'video_url', video_storage_path: 'user-1/instagram-abc.mp4' }),
        null,
      ),
    );

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.src).toBe('https://signed/reel.mp4');
    expect(fetchSpy).toHaveBeenCalledWith('/api/videos/sign?path=user-1%2Finstagram-abc.mp4');
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/result/__tests__/video-model.test.ts src/components/board/audience/__tests__/use-uploaded-video-source.test.tsx`
Expected: FAIL — `expected null to be 'u1/instagram-r1.mp4'`, and the hook stays `idle` (`expected 'idle' to be 'ready'`).

- [ ] **Step 3: Write minimal implementation**

`src/lib/result/video-model.ts:23-27`, current:
```ts
/** Only an uploaded or linked video has a file the app can sign and play. */
function videoPathOf(row: ResultRow): string | null {
  const playable = row.input_mode === "video_upload" || row.input_mode === "tiktok_url";
  return playable && row.video_storage_path ? row.video_storage_path : null;
}
```
New:
```ts
/** Only an uploaded or linked video (TikTok or Instagram) has a file the app can sign and play. */
function videoPathOf(row: ResultRow): string | null {
  const playable =
    row.input_mode === "video_upload" || row.input_mode === "tiktok_url" || row.input_mode === "video_url";
  return playable && row.video_storage_path ? row.video_storage_path : null;
}
```

`src/components/board/audience/use-uploaded-video-source.ts:8-11`, current:
```ts
 * Real video is surfaced for BOTH uploaded videos AND tiktok_url analyses
 * (reading-ux S1 2026-06-15, Option A): uploads persist the owner's file, and
 * tiktok_url runs re-host the real mp4 into an owner-prefixed Storage path that
 * `/api/videos/sign` can mint a URL for. Text mode has no video.
```
New:
```ts
 * Real video is surfaced for BOTH uploaded videos AND link analyses — `tiktok_url`
 * and `video_url` (TikTok or Instagram) (reading-ux S1 2026-06-15, Option A): uploads
 * persist the owner's file, and link runs re-host the real mp4 into an owner-prefixed
 * Storage path that `/api/videos/sign` can mint a URL for. Text mode has no video.
```
Line 17, current:
```ts
 *      is `input_mode === 'video_upload'` OR `'tiktok_url'` with a
```
New:
```ts
 *      is `input_mode === 'video_upload'`, `'tiktok_url'` or `'video_url'` with a
```
Lines 40-46, current:
```ts
  // reading-ux S1 (2026-06-15): both video_upload and tiktok_url persist an
  // owner-prefixed, signable video_storage_path. Either mode resolves a real source.
  const path =
    (carrier?.input_mode === 'video_upload' || carrier?.input_mode === 'tiktok_url') &&
    carrier.video_storage_path
      ? carrier.video_storage_path
      : null;
```
New:
```ts
  // reading-ux S1 (2026-06-15): video_upload and both link modes persist an
  // owner-prefixed, signable video_storage_path. Each resolves a real source.
  const path =
    (carrier?.input_mode === 'video_upload' ||
      carrier?.input_mode === 'tiktok_url' ||
      carrier?.input_mode === 'video_url') &&
    carrier.video_storage_path
      ? carrier.video_storage_path
      : null;
```

`src/components/app/test-history-item.tsx:14`, current:
```ts
  inputMode?: string;      // "text" | "tiktok_url" | "video_upload"
```
New:
```ts
  inputMode?: string;      // "text" | "tiktok_url" | "video_url" | "video_upload"
```

- [ ] **Step 4: Run test to verify it passes**
Run: (same) — Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/result/video-model.ts src/components/board/audience/use-uploaded-video-source.ts src/components/app/test-history-item.tsx src/lib/result/__tests__/video-model.test.ts src/components/board/audience/__tests__/use-uploaded-video-source.test.tsx
git commit -m "feat(result): a video_url run plays back like a tiktok_url run

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 51: The link checks outside the screens — thread field prefill, "Test on my viewers"

**Files:**
- Modify: `src/lib/tools/skill-capabilities.ts:62-79, 163-173`
- Modify: `src/lib/tools/chat-agent-loop.ts:56, 119-138`
- Modify: `src/lib/thread-next/test-from.ts:1-8, 19-28`
- Modify: `src/lib/discover-next/remix.ts:5, 22-25`
- Test: `src/lib/tools/__tests__/chat-agent-loop.test.ts`, `src/lib/thread-next/__tests__/test-from.test.ts`, `src/lib/discover-next/__tests__/remix.test.ts`

**Interfaces:**
- Consumes: `parseVideoLink` (Part A).
- Produces:
  - `SkillCapability.prefill?: "text" | "url" | "video-url" | "tiktok-url"`; `SKILL_CAPABILITIES.test.prefill = "video-url"`
  - `leaveTestFrom({ url, platform })` accepts a TikTok or Instagram link whose platform matches `platform`
  - `testOffered(platform, videoUrl)` true for a TikTok or Instagram video link of that platform (`REMIX_PLATFORMS` and `remixOffered` unchanged — Remix stays TikTok until PR2)

- [ ] **Step 1: Write the failing test**

Append to the `request_input` cases in `src/lib/tools/__tests__/chat-agent-loop.test.ts` (after `"request_input(test) carries a pasted TikTok link through as the field's prefill"`):
```ts
  it("request_input(test) carries a pasted Instagram reel link through as the field's prefill", async () => {
    const reel = "https://www.instagram.com/reel/DgkqUK1xkF0/";
    const stream = mockStream([
      [toolName(0, "c1", "request_input"), toolArgs(0, `{"action": "test", "value": "${reel}"}`)],
      [textChunk("Testing that one.")],
    ]);

    const res = await runChatAgentStream(baseInput(), DEPS(stream, { skills: [mkSkill("generate_ideas")] }));

    expect(res.uiBlocks[0]).toMatchObject({
      type: "input-request",
      props: { kind: "upload", action: "test", prefill: reel },
    });
  });

  it("request_input(test) DROPS a YouTube link (the field would reject it)", async () => {
    const stream = mockStream([
      [toolName(0, "c1", "request_input"), toolArgs(0, '{"action": "test", "value": "https://www.youtube.com/shorts/dQw4w9WgXcQ"}')],
      [textChunk("Drop the video.")],
    ]);

    const res = await runChatAgentStream(baseInput(), DEPS(stream, { skills: [mkSkill("generate_ideas")] }));

    expect((res.uiBlocks[0] as { props: { prefill?: string } }).props.prefill).toBeUndefined();
  });

  it("the request_input tool tells the model the Test takes a TikTok or Instagram link", () => {
    expect(REQUEST_INPUT_TOOL.function.description).toContain("a real video FILE or a TikTok or Instagram video link");
  });
```
and add `REQUEST_INPUT_TOOL` to the existing import from `@/lib/tools/chat-agent-loop` at the top of the file.

In `src/lib/thread-next/__tests__/test-from.test.ts`, the case at lines 18-24, current:
```ts
  it("not TikTok, or not a TikTok link: nothing left, and an earlier hand-off is dropped", () => {
    leaveTestFrom({ url: LINK, platform: "tiktok" }, 1000);
    expect(leaveTestFrom({ url: "https://www.instagram.com/reel/abc/", platform: "instagram" }, 1000)).toBe(false);
    expect(takeTestFrom(1000)).toBeNull();
    expect(leaveTestFrom({ url: "not a link", platform: "tiktok" })).toBe(false);
    expect(leaveTestFrom({ url: null, platform: "tiktok" })).toBe(false);
  });
```
New:
```ts
  it("an Instagram reel is left and taken once (spec 2026-12-07 §2-C)", () => {
    const reel = "https://www.instagram.com/reel/DgkqUK1xkF0/";
    expect(leaveTestFrom({ url: reel, platform: "Instagram" }, 1000)).toBe(true);
    expect(takeTestFrom(2000)).toEqual({ url: reel });
  });

  it("not a video link, or a link of another platform: nothing left, and an earlier hand-off is dropped", () => {
    leaveTestFrom({ url: LINK, platform: "tiktok" }, 1000);
    expect(leaveTestFrom({ url: "https://www.youtube.com/shorts/dQw4w9WgXcQ", platform: "youtube" }, 1000)).toBe(false);
    expect(takeTestFrom(1000)).toBeNull();
    expect(leaveTestFrom({ url: LINK, platform: "instagram" })).toBe(false);
    expect(leaveTestFrom({ url: "not a link", platform: "tiktok" })).toBe(false);
    expect(leaveTestFrom({ url: null, platform: "tiktok" })).toBe(false);
  });
```

In `src/lib/discover-next/__tests__/remix.test.ts`, the `"not elsewhere"` case of `describe("testOffered", …)` (line 61-65), current:
```ts
  it("not elsewhere", () => {
    expect(testOffered("instagram", "https://www.instagram.com/reel/x/")).toBe(false);
    expect(testOffered("tiktok", null)).toBe(false);
    expect(testOffered("tiktok", "https://example.com/v")).toBe(false);
  });
```
New:
```ts
  it("on an Instagram reel too (spec 2026-12-07 §2-C), its own platform's link only", () => {
    expect(testOffered("instagram", "https://www.instagram.com/reel/DgkqUK1xkF0/")).toBe(true);
    expect(testOffered("Instagram", "https://www.instagram.com/p/DgkqUK1xkF0/")).toBe(true);
    expect(testOffered("instagram", "https://www.tiktok.com/@a/video/1")).toBe(false);
  });
  it("not elsewhere", () => {
    expect(testOffered("youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe(false);
    expect(testOffered("tiktok", null)).toBe(false);
    expect(testOffered("tiktok", "https://example.com/v")).toBe(false);
  });
```
(`REMIX_PLATFORMS` and its `["tiktok"]` test stay as they are — Remix is PR2.)

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/chat-agent-loop.test.ts src/lib/thread-next/__tests__/test-from.test.ts src/lib/discover-next/__tests__/remix.test.ts`
Expected: FAIL — the reel prefill is `undefined`, the tool description lacks the phrase, `leaveTestFrom` for the reel returns `false`, `testOffered("instagram", …)` returns `false`.

- [ ] **Step 3: Write minimal implementation**

**`src/lib/tools/skill-capabilities.ts`**

Lines 70-79, current:
```ts
   *   "url"        — any http(s) URL. Remix's field is seeded with the link as pasted. Remix
   *                  itself reads TikTok video links only: its route refuses any other link,
   *                  with a plain reason, before anything is spent (REMIX_UNSUPPORTED_LINK).
   *   "tiktok-url" — a TikTok video URL, the only thing /test's field will accept.
   *
   * The shape is CHECKED at the loop's tool-arg boundary (chat-agent-loop.ts): a value that does
   * not match is DROPPED and the field renders empty, so the model can never seed a field with a
   * value we already know that field will reject. (Remix's "url" is looser than its route: a
   * non-TikTok link can still be seeded, and costs a tap and the refusal above, never a run.)
   */
  prefill?: "text" | "url" | "tiktok-url";
```
New:
```ts
   *   "url"        — any http(s) URL. Remix's field is seeded with the link as pasted. Remix
   *                  itself reads TikTok video links only: its route refuses any other link,
   *                  with a plain reason, before anything is spent (REMIX_UNSUPPORTED_LINK).
   *   "video-url"  — a TikTok or Instagram video link (parseVideoLink): what /test's field accepts.
   *   "tiktok-url" — a TikTok video link only. Still accepted as a shape; no capability declares it now.
   *
   * The shape is CHECKED at the loop's tool-arg boundary (chat-agent-loop.ts): a value that does
   * not match is DROPPED and the field renders empty, so the model can never seed a field with a
   * value we already know that field will reject. (Remix's "url" is looser than its route: a
   * non-TikTok link can still be seeded, and costs a tap and the refusal above, never a run.)
   */
  prefill?: "text" | "url" | "video-url" | "tiktok-url";
```

Lines 163-173 (`test`), current:
```ts
  test: {
    kind: "upload",
    label: "Drop the video (or paste its link) and I'll test it against your audience.",
    cardAction: "Test a video →",
    placeholder: "https://tiktok.com/…",
    // A pasted TikTok link is the ONE thing this field can be seeded with — a file drop obviously
    // cannot be. Anything that is not a TikTok URL is dropped, because the field itself rejects it.
    prefill: "tiktok-url",
    when:
      "the creator wants to TEST a real, FINISHED video they already have — score how it will perform or how their audience will react to the actual clip (\"test this video\", \"how will this do\", \"score my video\", \"rate this clip\"). This runs the full frame-by-frame video analysis, so it needs a real video FILE or a TikTok URL — never text. Pass the TikTok link as `value` when they already pasted one",
  },
```
New:
```ts
  test: {
    kind: "upload",
    label: "Drop the video (or paste its link) and I'll test it against your audience.",
    cardAction: "Test a video →",
    placeholder: "https://…",
    // A pasted TikTok or Instagram link is the ONE thing this field can be seeded with — a file drop
    // cannot be. Anything that is not such a link is dropped, because the field itself rejects it.
    prefill: "video-url",
    when:
      "the creator wants to TEST a real, FINISHED video they already have — score how it will perform or how their audience will react to the actual clip (\"test this video\", \"how will this do\", \"score my video\", \"rate this clip\"). This runs the full frame-by-frame video analysis, so it needs a real video FILE or a TikTok or Instagram video link — never text. Pass the link as `value` when they already pasted one",
  },
```

**`src/lib/tools/chat-agent-loop.ts`**

Line 56, current:
```ts
import { TIKTOK_URL_PATTERN } from "@/lib/tiktok-url";
```
New:
```ts
import { parseVideoLink } from "@/lib/platform/video-link";
```
Lines 119-138, current:
```ts
 * The URL shapes matter because a pasted link is exactly what a creator should not have to type
 * twice: `remix` is seeded with the link as pasted (Remix reads TikTok video links only — its route
 * refuses any other link before anything is spent), `test` takes only a TikTok
 * URL (the same TIKTOK_URL_PATTERN its field validates against, so client and loop can't disagree).
 */
function resolvePrefill(shape: SkillCapability["prefill"], raw: unknown): string | undefined {
  if (!shape) return undefined;
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().slice(0, PREFILL_CAP);
  if (value.length === 0) return undefined;
  switch (shape) {
    case "text":
      return value;
    case "url":
      return /^https?:\/\/\S+$/.test(value) ? value : undefined;
    case "tiktok-url":
      return TIKTOK_URL_PATTERN.test(value) ? value : undefined;
  }
}
```
New:
```ts
 * The URL shapes matter because a pasted link is exactly what a creator should not have to type
 * twice: `remix` is seeded with the link as pasted (Remix reads TikTok video links only — its route
 * refuses any other link before anything is spent), `test` takes a TikTok or Instagram video link
 * (parseVideoLink, the parser its field validates with, so client and loop can't disagree).
 */
function resolvePrefill(shape: SkillCapability["prefill"], raw: unknown): string | undefined {
  if (!shape) return undefined;
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().slice(0, PREFILL_CAP);
  if (value.length === 0) return undefined;
  switch (shape) {
    case "text":
      return value;
    case "url":
      return /^https?:\/\/\S+$/.test(value) ? value : undefined;
    case "video-url":
      return parseVideoLink(value) !== null ? value : undefined;
    case "tiktok-url":
      return parseVideoLink(value)?.platform === "tiktok" ? value : undefined;
  }
}
```

**`src/lib/thread-next/test-from.ts`** — lines 1-8, current:
```ts
/**
 * test-from.ts — "Test on my viewers" from a library video's page (funnel spec 3.3, screen 9): the page
 * leaves the video's TikTok link here and opens a new chat; Home's composer takes it on that blank chat
 * and runs its own Test on the link (`input_mode: "tiktok_url"`), on the creator's audience, as if they
 * had picked Test, pasted the link and pressed send. The same shape as `remix-from.ts`: module memory,
 * never an address (a link must not start a paid run), taken once, within a minute of the press. No React.
 */
import { TIKTOK_URL_PATTERN } from "@/lib/tiktok-url";
```
New:
```ts
/**
 * test-from.ts — "Test on my viewers" from a library video's page (funnel spec 3.3, screen 9): the page
 * leaves the video's TikTok or Instagram link here and opens a new chat; Home's composer takes it on that
 * blank chat and runs its own Test on the link (`input_mode: "video_url"`), on the creator's audience, as
 * if they had picked Test, pasted the link and pressed send. The same shape as `remix-from.ts`: module
 * memory, never an address (a link must not start a paid run), taken once, within a minute of the press.
 * No React.
 */
import { parseVideoLink } from "@/lib/platform/video-link";
```
Lines 19-28, current:
```ts
export function leaveTestFrom(request: { url: string | null; platform: string | null }, now: number = Date.now()): boolean {
  const url = (request.url ?? "").trim();
  const platform = (request.platform ?? "").trim().toLowerCase();
  if (platform !== "tiktok" || !TIKTOK_URL_PATTERN.test(url)) {
    left = null;
    return false;
  }
  left = { url, at: now };
  return true;
}
```
New:
```ts
export function leaveTestFrom(request: { url: string | null; platform: string | null }, now: number = Date.now()): boolean {
  const url = (request.url ?? "").trim();
  const platform = (request.platform ?? "").trim().toLowerCase();
  const link = parseVideoLink(url);
  if (link === null || link.platform !== platform) {
    left = null;
    return false;
  }
  left = { url, at: now };
  return true;
}
```

**`src/lib/discover-next/remix.ts`** — line 5, current:
```ts
import { TIKTOK_URL_PATTERN } from "@/lib/tiktok-url";
```
New:
```ts
import { parseVideoLink } from "@/lib/platform/video-link";
```
Lines 22-25, current:
```ts
/** "Test on my viewers" (funnel spec 3.3): a TikTok video whose link the Test's link mode reads. */
export function testOffered(platform: string | null | undefined, videoUrl: string | null | undefined): boolean {
  return (platform ?? "").trim().toLowerCase() === "tiktok" && TIKTOK_URL_PATTERN.test((videoUrl ?? "").trim());
}
```
New:
```ts
/** "Test on my viewers" (funnel spec 3.3): a TikTok or Instagram video whose link the Test's link mode
 *  reads, of the video's own platform (spec 2026-12-07 §2-C). Remix stays TikTok-only (REMIX_PLATFORMS). */
export function testOffered(platform: string | null | undefined, videoUrl: string | null | undefined): boolean {
  const link = parseVideoLink((videoUrl ?? "").trim());
  return link !== null && link.platform === (platform ?? "").trim().toLowerCase();
}
```

- [ ] **Step 4: Run test to verify it passes**
Run: (same as Step 2) — Expected: PASS. The existing `testOffered("TikTok", " https://vm.tiktok.com/x/ ")` case must stay green: it relies on Part A's parser accepting a `vm.tiktok.com` shortlink (spec §1.1); if it fails, report it against Part A's parser rather than loosening this check.
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/tools/skill-capabilities.ts src/lib/tools/chat-agent-loop.ts src/lib/thread-next/test-from.ts src/lib/discover-next/remix.ts src/lib/tools/__tests__/chat-agent-loop.test.ts src/lib/thread-next/__tests__/test-from.test.ts src/lib/discover-next/__tests__/remix.test.ts
git commit -m "feat(test): the thread field and Test on my viewers take Instagram links

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 52: The Home composer sends `video_url` (and an upload's Instagram platform)

**Files:**
- Modify: `src/components/app/home/composer.tsx` — lines quoted below (208-213, 249-252, 1402-1406, 1450, 3176-3184, 3205, 3220-3226, 3234, 3283-3285, 3766-3768, 3779, 4744, 4904-4908, 5011-5013, 4982 + 4991, 5106)
- Test: `src/components/app/home/__tests__/composer.test.tsx`, `composer-next-field.flag-on.test.tsx`, `composer-test-run-error.test.tsx`, `composer-test-from.flag-on.test.tsx`

**Interfaces:**
- Consumes: `parseVideoLink` (Part A); `AnalysisStreamInput.video_url / platform` (Task 44); `takeTestFrom` accepting Instagram (Task 51).
- Produces: every composer Test link send is `{ input_mode: "video_url", content_type: "video", video_url }`; an upload send adds
  `platform: "instagram"` when the composer's run platform (`platform`, the v8 lens or `runPlatform(...)` from `src/lib/run-platform.ts`) is `"instagram"`, and nothing otherwise.

Copy (spec §2-C): placeholder `"Paste a TikTok or Instagram link or drop a video…"`; error
`"Paste a TikTok or Instagram video link, or upload the file."`. Remix copy is untouched (PR2).

- [ ] **Step 1: Write the failing test**

`src/components/app/home/__tests__/composer.test.tsx`:

Line 108, current:
```tsx
const D21 = 'Attila reads TikTok videos for now';
```
New:
```tsx
const D21 = 'Paste a TikTok or Instagram video link, or upload the file.';
```
Lines 169-172, current:
```tsx
function urlInput(): HTMLInputElement {
  // The single URL/text input — match by its empty-state placeholder.
  return screen.getByPlaceholderText(/paste a tiktok link/i) as HTMLInputElement;
}
```
New:
```tsx
function urlInput(): HTMLInputElement {
  // The single URL/text input — match by its empty-state placeholder.
  return screen.getByPlaceholderText(/paste a tiktok or instagram link/i) as HTMLInputElement;
}
```
In `describe('Composer — TikTok URL validation (D-21)', …)`: rename the describe to `'Composer — video link validation (D-21, spec 2026-12-07 §2-C)'`; the case `'rejects a non-TikTok URL with the exact D-21 copy and keeps submit disabled'` keeps its body (the YouTube link, the new `D21`) and is renamed `'rejects a YouTube link with the TikTok-or-Instagram copy and keeps submit disabled'`. Replace the case at lines 222-230, current:
```tsx
  it('rejects an Instagram URL (TikTok-only — ContentForm allowed IG, the slim composer must not)', () => {
    renderWithClient(<Composer />);
    selectSkillBySlash('test');
    fireEvent.change(urlInput(), {
      target: { value: 'https://www.instagram.com/reel/abc/' },
    });
    expect(screen.getByText(new RegExp(D21, 'i'))).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
  });
```
New:
```tsx
  it('accepts an Instagram reel link and runs it as a video link', async () => {
    renderWithClient(<Composer />);
    selectSkillBySlash('test');
    const reel = 'https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==';
    fireEvent.change(urlInput(), { target: { value: reel } });
    expect(screen.queryByText(D21)).toBeNull();
    expect(submitButton()).not.toBeDisabled();
    fireEvent.click(submitButton());
    await waitFor(() =>
      expect(start).toHaveBeenCalledWith(
        expect.objectContaining({ input_mode: 'video_url', content_type: 'video', video_url: reel }),
      ),
    );
  });
```

`src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx`:
- Line 309, current `    expect(text()).toHaveAttribute("aria-label", "Paste a TikTok link");` → new `    expect(text()).toHaveAttribute("aria-label", "Paste a TikTok or Instagram link");`
- Lines 323, 1272 and 1528: `toMatchObject({ input_mode: "tiktok_url", tiktok_url: link })` → `toMatchObject({ input_mode: "video_url", video_url: link })` (keep each line's `requests("/api/analyze")[n]` index as it is).
- Lines 810-819, current:
```tsx
  it("no TikTok-link error while a video is staged", async () => {
    await renderComposer();
    fireEvent.change(inField().getByLabelText("Choose a video file"), { target: { files: [clip()] } });
    fireEvent.change(text(), { target: { value: "my caption idea" } });
    expect(field().textContent).not.toContain("Attila reads TikTok videos");
    expect(text()).not.toHaveAttribute("aria-invalid");
    // Without the video the same text is still refused, as today.
    fireEvent.click(inField().getByRole("button", { name: "Remove video" }));
    expect(field().textContent).toContain("Attila reads TikTok videos");
    expect(text()).toHaveAttribute("aria-invalid", "true");
  });
```
New:
```tsx
  it("no link error while a video is staged", async () => {
    await renderComposer();
    fireEvent.change(inField().getByLabelText("Choose a video file"), { target: { files: [clip()] } });
    fireEvent.change(text(), { target: { value: "my caption idea" } });
    expect(field().textContent).not.toContain("Paste a TikTok or Instagram video link");
    expect(text()).not.toHaveAttribute("aria-invalid");
    // Without the video the same text is still refused, as today.
    fireEvent.click(inField().getByRole("button", { name: "Remove video" }));
    expect(field().textContent).toContain("Paste a TikTok or Instagram video link, or upload the file.");
    expect(text()).toHaveAttribute("aria-invalid", "true");
  });
```
- Append at the end of the file:
```tsx
describe("Instagram (spec 2026-12-07 §2-C)", () => {
  const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA==";
  const LENS = "maven:v8:platform-lens";

  it("an Instagram reel link runs the video read as a video link", async () => {
    await renderComposer();
    await pickSkill("Simulate");
    fireEvent.change(text(), { target: { value: REEL } });
    expect(send()).not.toBeDisabled();
    expect(text()).not.toHaveAttribute("aria-invalid");
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/analyze")).toHaveLength(1));
    const body = bodyOf(requests("/api/analyze")[0]!);
    expect(body).toMatchObject({ input_mode: "video_url", content_type: "video", video_url: REEL });
    expect(body).not.toHaveProperty("tiktok_url");
  });

  it("a YouTube link is refused with the TikTok-or-Instagram copy", async () => {
    await renderComposer();
    await pickSkill("Simulate");
    fireEvent.change(text(), { target: { value: "https://www.youtube.com/shorts/dQw4w9WgXcQ" } });
    expect(field().textContent).toContain("Paste a TikTok or Instagram video link, or upload the file.");
    expect(send()).toBeDisabled();
  });

  it("an upload on the Instagram lens tells the server it is an Instagram video", async () => {
    window.localStorage.setItem(LENS, "instagram");
    try {
      await renderComposer();
      fireEvent.change(inField().getByLabelText("Choose a video file"), { target: { files: [clip()] } });
      await waitFor(() => expect(send()).not.toBeDisabled());
      fireEvent.click(send());
      await waitFor(() => expect(requests("/api/analyze")).toHaveLength(1));
      expect(bodyOf(requests("/api/analyze")[0]!)).toMatchObject({ input_mode: "video_upload", platform: "instagram" });
    } finally {
      window.localStorage.removeItem(LENS);
    }
  });

  it("an upload on the TikTok lens sends no platform (the server keeps the audience's)", async () => {
    await renderComposer();
    fireEvent.change(inField().getByLabelText("Choose a video file"), { target: { files: [clip()] } });
    await waitFor(() => expect(send()).not.toBeDisabled());
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/analyze")).toHaveLength(1));
    expect(bodyOf(requests("/api/analyze")[0]!)).not.toHaveProperty("platform");
  });
});
```

`src/components/app/home/__tests__/composer-test-run-error.test.tsx:189`, current:
```tsx
      expect.objectContaining({ input_mode: 'tiktok_url', tiktok_url: TIKTOK_URL }),
```
New:
```tsx
      expect.objectContaining({ input_mode: 'video_url', video_url: TIKTOK_URL }),
```

`src/components/app/home/__tests__/composer-test-from.flag-on.test.tsx:120`, current:
```tsx
    expect(testRequests()[0]!.body).toMatchObject({ input_mode: "tiktok_url", content_type: "video", tiktok_url: LINK });
```
New:
```tsx
    expect(testRequests()[0]!.body).toMatchObject({ input_mode: "video_url", content_type: "video", video_url: LINK });
```
and add inside `describe("a Test left by a video's page, on a blank new chat", …)`:
```tsx
  it("an Instagram reel left by its page runs ONE Test, as a video link", async () => {
    const reel = "https://www.instagram.com/reel/DgkqUK1xkF0/";
    leaveTestFrom({ url: reel, platform: "instagram" });
    await land(<Composer />);
    await waitFor(() => expect(testRequests()).toHaveLength(1));
    await settle(150);
    expect(testRequests()).toHaveLength(1);
    expect(testRequests()[0]!.body).toMatchObject({ input_mode: "video_url", content_type: "video", video_url: reel });
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run each file on its own (the composer suites flake under full-suite load — memory `suite-flakes-scraping-omni`):
`NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/composer.test.tsx`
`NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx`
`NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/composer-test-run-error.test.tsx src/components/app/home/__tests__/composer-test-from.flag-on.test.tsx`
Expected: FAIL — `Unable to find an element with the placeholder text of: /paste a tiktok or instagram link/i`; bodies still `input_mode: "tiktok_url"`; the reel is refused with the old copy; the upload body has no `platform`.

- [ ] **Step 3: Write minimal implementation** (all in `src/components/app/home/composer.tsx`)

Lines 208-213, current:
```tsx
// TikTok-only client check (D-21, WR-01). The pattern is the SHARED trust-
// boundary regex (src/lib/tiktok-url.ts) imported by BOTH the composer and the
// server /api/analyze route, so the fast UX reject can never drift from the
// server check. ContentForm's SOCIAL_URL_PATTERN ALSO allows Instagram — the
// slim composer must NOT (TikTok-only for v1).
import { TIKTOK_URL_PATTERN } from "@/lib/tiktok-url";
```
New:
```tsx
// Video link client check (D-21, WR-01): a TikTok or Instagram video link (spec 2026-12-07 §2-C).
// parseVideoLink is the SHARED parser imported by BOTH the composer and the server /api/analyze
// route, so the fast UX reject can never drift from the server check.
import { parseVideoLink } from "@/lib/platform/video-link";
```

Lines 249-252, current:
```tsx
const PLACEHOLDER_EMPTY = "Paste a TikTok link or drop a video…";
const PLACEHOLDER_ACTIVE = "Ask about this simulation…";
const ERROR_NON_TIKTOK =
  "Attila reads TikTok videos for now. Paste a TikTok link or upload the file.";
```
New:
```tsx
const PLACEHOLDER_EMPTY = "Paste a TikTok or Instagram link or drop a video…";
const PLACEHOLDER_ACTIVE = "Ask about this simulation…";
const ERROR_NOT_A_VIDEO_LINK =
  "Paste a TikTok or Instagram video link, or upload the file.";
```
Then replace every remaining `ERROR_NON_TIKTOK` in the file with `ERROR_NOT_A_VIDEO_LINK` (lines 4907 and 5106: `grep -n "ERROR_NON_TIKTOK" src/components/app/home/composer.tsx` must end empty).

Lines 1402-1406, current:
```tsx
  // URL validity: empty is "neutral" (no error, just disabled); non-empty +
  // non-TikTok shows the D-21 reject; a valid TikTok URL enables submit.
  const trimmedUrl = url.trim();
  const hasUrl = trimmedUrl.length > 0;
  const isValidTikTok = hasUrl && TIKTOK_URL_PATTERN.test(trimmedUrl);
  const showUrlError = hasUrl && !isValidTikTok && activeTool === "test";
```
New:
```tsx
  // URL validity: empty is "neutral" (no error, just disabled); non-empty + not a TikTok or
  // Instagram video link shows the D-21 reject; a valid link enables submit.
  const trimmedUrl = url.trim();
  const hasUrl = trimmedUrl.length > 0;
  const isValidVideoLink = hasUrl && parseVideoLink(trimmedUrl) !== null;
  const showUrlError = hasUrl && !isValidVideoLink && activeTool === "test";
```
Then replace every remaining `isValidTikTok` in the file with `isValidVideoLink` (lines 1450, 3205 and the deps array at 3234: `grep -n "isValidTikTok" src/components/app/home/composer.tsx` must end empty).

Lines 3178-3184 (the upload send in `handleSubmit`), current:
```tsx
        await stream
          .start({
            input_mode: "video_upload",
            content_type: "video",
            video_storage_path: path,
            ...runTags(),
          })
```
New:
```tsx
        await stream
          .start({
            input_mode: "video_upload",
            content_type: "video",
            video_storage_path: path,
            // The run platform (spec 2026-12-07 §2-D): only Instagram is sent; otherwise the server
            // keeps the tested audience's platform (TikTok for anything but Instagram).
            ...(platform === "instagram" ? { platform: "instagram" as const } : {}),
            ...runTags(),
          })
```

Lines 3220-3226 (the link send), current:
```tsx
      await stream
        .start({
          input_mode: "tiktok_url",
          content_type: "video",
          tiktok_url: trimmedUrl,
          ...runTags(),
        })
```
New:
```tsx
      await stream
        .start({
          input_mode: "video_url",
          content_type: "video",
          video_url: trimmedUrl,
          ...runTags(),
        })
```

Lines 3283-3285 (the seed inlet), current:
```tsx
          : tool === "test"
            ? (!!seedParam && TIKTOK_URL_PATTERN.test(seedParam.trim())) || !!stagedUpload
            : false;
```
New:
```tsx
          : tool === "test"
            ? (!!seedParam && parseVideoLink(seedParam.trim()) !== null) || !!stagedUpload
            : false;
```
(The comment above it, "Test runs headless from a valid TikTok URL", → "Test runs headless from a valid TikTok or Instagram link".)

Lines 3766-3768 (`runBroughtVideo`), current:
```tsx
              ...(storagePath
                ? { input_mode: "video_upload" as const, content_type: "video", video_storage_path: storagePath }
                : { input_mode: "tiktok_url" as const, content_type: "video", tiktok_url: url }),
```
New:
```tsx
              ...(storagePath
                ? {
                    input_mode: "video_upload" as const,
                    content_type: "video",
                    video_storage_path: storagePath,
                    ...(platform === "instagram" ? { platform: "instagram" as const } : {}),
                  }
                : { input_mode: "video_url" as const, content_type: "video", video_url: url }),
```
Line 3779, current:
```tsx
    [ensureThreadForSend, stream],
```
New:
```tsx
    [ensureThreadForSend, stream, platform],
```

Line 4744 (legacy aria-label), current:
```tsx
                            : "Paste a TikTok link"
```
New:
```tsx
                            : "Paste a TikTok or Instagram link"
```
Line 4982 (comment), current:
```tsx
                // Explore and Your account had no name of their own and read "Paste a TikTok link".
```
New:
```tsx
                // Explore and Your account had no name of their own and read the Test's link label.
```
Line 4991 (new-look aria-label), current:
```tsx
                  : "Paste a TikTok link";
```
New:
```tsx
                  : "Paste a TikTok or Instagram link";
```

Lines 4904-4908, current:
```tsx
        {/* Errors — non-TikTok URL (D-21), Test tool only. Upload-type errors are surfaced by VideoUpload. */}
        {showUrlError && (
          <p className="mt-2 px-1 text-sm text-error" role="alert">
            {ERROR_NON_TIKTOK}
          </p>
        )}
```
New:
```tsx
        {/* Errors — not a TikTok or Instagram video link (D-21), Test tool only. Upload-type errors are surfaced by VideoUpload. */}
        {showUrlError && (
          <p className="mt-2 px-1 text-sm text-error" role="alert">
            {ERROR_NOT_A_VIDEO_LINK}
          </p>
        )}
```
Lines 5011-5012 (comment), current:
```tsx
    // With a video staged the text is not the link to read (the file wins, `handleSubmit`), so a
    // non-TikTok text is no error there.
```
New:
```tsx
    // With a video staged the text is not the link to read (the file wins, `handleSubmit`), so a
    // text that is not a video link is no error there.
```

Last: `grep -n "tiktok_url\|TIKTOK_URL_PATTERN\|ERROR_NON_TIKTOK\|isValidTikTok" src/components/app/home/composer.tsx` — Expected: no output.

- [ ] **Step 4: Run test to verify it passes**
Run: the three commands of Step 2 — Expected: PASS. Then `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/app/home/__tests__/composer-test-run-cause.test.tsx src/components/app/home/__tests__/composer-launch.flag-on.test.tsx` — Expected: PASS.
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/components/app/home/composer.tsx src/components/app/home/__tests__/composer.test.tsx src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx src/components/app/home/__tests__/composer-test-run-error.test.tsx src/components/app/home/__tests__/composer-test-from.flag-on.test.tsx
git commit -m "feat(composer): test TikTok and Instagram links as video_url, send an upload's Instagram platform

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 53: The thread field, the offer hero and the simulate intake take Instagram links; `tiktok-url.ts` is deleted

**Files:**
- Modify: `src/components/thread/input-request-block.tsx:39, 621, 637-639, 654-655, 664, 766-771, 830, 841`
- Modify: `src/components/offer/hero-entry.tsx:32, 98-104`
- Modify: `src/components/audience-lens/v2/SimulateIntake.tsx:29, 247-251, 285, 345-346, 376`
- Modify: `src/app/api/tools/remix/run/route.ts:51, 140-149`
- Delete: `src/lib/tiktok-url.ts`
- Test: `src/components/thread/__tests__/input-request-block.test.tsx`, `src/components/audience-lens/v2/__tests__/AmbientSimulate.cold.test.tsx`, `src/components/audience-lens/v2/__tests__/sim-door.test.tsx:403`, `src/app/api/tools/remix/run/__tests__/route.tiktok-only.test.ts` (unchanged, must stay green)

**Interfaces:**
- Consumes: `parseVideoLink` (Part A); `AnalysisStreamInput.video_url` (Task 44).
- Produces: the thread Test field sends `{ input_mode: "video_url", content_type: "video", video_url }`; the hero and the intake accept TikTok and Instagram links; Remix's gate is `parseVideoLink(url)?.platform === "tiktok"` (still TikTok-only, PR2 opens it); `src/lib/tiktok-url.ts` has no importer and is gone.

Copy for a refused link on these three surfaces: `"Paste a TikTok or Instagram video link."` (spec §4).

- [ ] **Step 1: Write the failing test**

`src/components/thread/__tests__/input-request-block.test.tsx` (the `TEST` fixture's own `placeholder: "https://tiktok.com/…"` stays: it is a persisted block's props):
- Line 309: describe name → `"Test field (kind: upload — a video file OR a TikTok or Instagram link)"`.
- Lines 316-327, current:
```tsx
  it("a TikTok URL submit runs the full analyze pipeline with tiktok_url mode", () => {
    renderField(TEST);
    fireEvent.change(screen.getByPlaceholderText("https://tiktok.com/…"), {
      target: { value: "https://tiktok.com/@x/video/1" },
    });
    fireEvent.click(screen.getByText("Test it →"));
    expect(analysisState.start).toHaveBeenCalledWith({
      input_mode: "tiktok_url",
      content_type: "video",
      tiktok_url: "https://tiktok.com/@x/video/1",
      run_nonce: expect.any(String), // the run's own nonce: one card per run
    });
  });
```
New:
```tsx
  it("a TikTok link submit runs the full analyze pipeline as a video link", () => {
    renderField(TEST);
    fireEvent.change(screen.getByPlaceholderText("https://tiktok.com/…"), {
      target: { value: "https://tiktok.com/@x/video/1" },
    });
    fireEvent.click(screen.getByText("Test it →"));
    expect(analysisState.start).toHaveBeenCalledWith({
      input_mode: "video_url",
      content_type: "video",
      video_url: "https://tiktok.com/@x/video/1",
      run_nonce: expect.any(String), // the run's own nonce: one card per run
    });
  });

  it("an Instagram reel link submit runs the full analyze pipeline as a video link", () => {
    renderField(TEST);
    fireEvent.change(screen.getByPlaceholderText("https://tiktok.com/…"), {
      target: { value: "https://www.instagram.com/reel/DgkqUK1xkF0/" },
    });
    fireEvent.click(screen.getByText("Test it →"));
    expect(analysisState.start).toHaveBeenCalledWith({
      input_mode: "video_url",
      content_type: "video",
      video_url: "https://www.instagram.com/reel/DgkqUK1xkF0/",
      run_nonce: expect.any(String),
    });
  });
```
- In the prefill case (lines 329-344), the expected start body `input_mode: "tiktok_url", … tiktok_url: "https://tiktok.com/@x/video/7"` → `input_mode: "video_url", … video_url: "https://tiktok.com/@x/video/7"`.
- Line 352, current `    expect(screen.getByRole("alert").textContent).toMatch(/tiktok video url/i);` → new `    expect(screen.getByRole("alert").textContent).toBe("Paste a TikTok or Instagram video link.");`

`src/components/audience-lens/v2/__tests__/AmbientSimulate.cold.test.tsx`:
- Lines 69, 93, 100: `"Paste a TikTok link"` → `"Paste a TikTok or Instagram link"`.
- Line 75, current `    expect(screen.getByText(/doesn't look like a TikTok video URL/)).toBeTruthy();` → new `    expect(screen.getByText("Paste a TikTok or Instagram video link.")).toBeTruthy();`
- Add after the `"arms a pasted link, and rejects a URL the server would reject"` case:
```tsx
  it("arms a pasted Instagram reel link (spec 2026-12-07 §2-C)", () => {
    openDoor("Test a real video");
    fireEvent.change(screen.getByLabelText("Paste a TikTok or Instagram link"), {
      target: { value: "https://www.instagram.com/reel/DgkqUK1xkF0/" },
    });
    fireEvent.click(screen.getByText("Continue →"));
    expect(screen.getByTestId("ambient-simulate").dataset.phase).toBe("arm");
    expect(screen.getByText("https://www.instagram.com/reel/DgkqUK1xkF0/")).toBeTruthy();
  });
```

`src/components/audience-lens/v2/__tests__/sim-door.test.tsx:403`: `screen.getByLabelText("Paste a TikTok link")` → `screen.getByLabelText("Paste a TikTok or Instagram link")`.

- [ ] **Step 2: Run test to verify it fails**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread/__tests__/input-request-block.test.tsx src/components/audience-lens/v2/__tests__/AmbientSimulate.cold.test.tsx src/components/audience-lens/v2/__tests__/sim-door.test.tsx`
Expected: FAIL — the field still sends `input_mode: "tiktok_url"` and refuses the reel; `Unable to find a label with the text of: Paste a TikTok or Instagram link`.

- [ ] **Step 3: Write minimal implementation**

**`src/components/thread/input-request-block.tsx`**
- Line 39, current `import { TIKTOK_URL_PATTERN } from '@/lib/tiktok-url';` → new `import { parseVideoLink } from '@/lib/platform/video-link';`
- Line 621, current `// ── Test (kind: upload — a real video file OR a TikTok URL) ──────────────────────` → new `// ── Test (kind: upload — a real video file OR a TikTok or Instagram link) ────────`
- Lines 637-639, current:
```tsx
  // A pasted TikTok link is the only seedable half of this field (a file drop cannot be), and the
  // loop already checked it against the same TIKTOK_URL_PATTERN validated below — so a prefill
  // arrives valid and `canSubmit` is true on first render. The tap is still the creator's.
```
New:
```tsx
  // A pasted TikTok or Instagram link is the only seedable half of this field (a file drop cannot be),
  // and the loop already checked it with the same parseVideoLink validated below — so a prefill
  // arrives valid and `canSubmit` is true on first render. The tap is still the creator's.
```
- Lines 654-655, current:
```tsx
  const isValidTikTok = trimmedUrl.length > 0 && TIKTOK_URL_PATTERN.test(trimmedUrl);
  const urlError = trimmedUrl.length > 0 && !isValidTikTok;
```
New:
```tsx
  const isValidVideoLink = trimmedUrl.length > 0 && parseVideoLink(trimmedUrl) !== null;
  const urlError = trimmedUrl.length > 0 && !isValidVideoLink;
```
- Line 664, current `  const canSubmit = (!!file || isValidTikTok) && !busy;` → new `  const canSubmit = (!!file || isValidVideoLink) && !busy;`
- Lines 766-771, current:
```tsx
    await start({
      input_mode: 'tiktok_url',
      content_type: 'video',
      tiktok_url: trimmedUrl,
      ...chat,
    }).catch(() => {
```
New:
```tsx
    await start({
      input_mode: 'video_url',
      content_type: 'video',
      video_url: trimmedUrl,
      ...chat,
    }).catch(() => {
```
- Line 830, current `                  placeholder={placeholder ?? 'https://tiktok.com/…'}` → new `                  placeholder={placeholder ?? 'https://…'}`
- Line 841, current:
```tsx
      {urlError && !file && <ErrorLine text="That doesn't look like a TikTok video URL." />}
```
New:
```tsx
      {urlError && !file && <ErrorLine text="Paste a TikTok or Instagram video link." />}
```

**`src/components/offer/hero-entry.tsx`**
- Line 32, current `import { TIKTOK_URL_PATTERN } from "@/lib/tiktok-url";` → new `import { parseVideoLink } from "@/lib/platform/video-link";`
- Lines 98-104, current:
```tsx
    // A Test run needs a real TikTok URL to run headless — mirrors the server regex at
    // /api/analyze and the thread's own check, so the visitor learns here rather than after
    // a navigation. Every other verb takes free text.
    if (launchVerb === "Test" && !TIKTOK_URL_PATTERN.test(input.trim())) {
      setError("That doesn't look like a TikTok link. Paste a TikTok URL, or drop the video file.");
      return;
    }
```
New:
```tsx
    // A Test run needs a real TikTok or Instagram video link to run headless — the same parser
    // /api/analyze and the thread check with, so the visitor learns here rather than after a
    // navigation. Every other verb takes free text.
    if (launchVerb === "Test" && parseVideoLink(input.trim()) === null) {
      setError("Paste a TikTok or Instagram video link.");
      return;
    }
```

**`src/components/audience-lens/v2/SimulateIntake.tsx`**
- Line 29, current `import { TIKTOK_URL_PATTERN } from "@/lib/tiktok-url";` → new `import { parseVideoLink } from "@/lib/platform/video-link";`
- Lines 248-251 (module comment), current:
```tsx
 * same drop zone `input-request-block` and the composer mount, and the link is validated with
 * `TIKTOK_URL_PATTERN` — the one regex the /api/analyze trust boundary uses, so a URL this step
 * accepts is a URL the server accepts (they drifted once, case-sensitivity, and the client
 * enabled a submit the server then 400'd).
```
New:
```tsx
 * same drop zone `input-request-block` and the composer mount, and the link is validated with
 * `parseVideoLink` — the one parser the /api/analyze trust boundary uses (TikTok or Instagram), so
 * a link this step accepts is a link the server accepts (they drifted once, case-sensitivity, and
 * the client enabled a submit the server then 400'd).
```
- Line 285, current `  const validUrl = trimmedUrl.length > 0 && TIKTOK_URL_PATTERN.test(trimmedUrl);` → new `  const validUrl = trimmedUrl.length > 0 && parseVideoLink(trimmedUrl) !== null;`
- Lines 345-346, current:
```tsx
                  placeholder="https://tiktok.com/…"
                  aria-label="Paste a TikTok link"
```
New:
```tsx
                  placeholder="https://…"
                  aria-label="Paste a TikTok or Instagram link"
```
- Line 376, current `            That doesn&apos;t look like a TikTok video URL.` → new `            Paste a TikTok or Instagram video link.`

**`src/app/api/tools/remix/run/route.ts`** (Remix stays TikTok-only in PR1; only the import moves):
- Line 51, current `import { isTikTokHost } from "@/lib/tiktok-url";` → new `import { parseVideoLink } from "@/lib/platform/video-link";`
- Lines 140-149, current:
```ts
  // ── (4b) TikTok links only — refused BEFORE anything is spent ────────────────
  // The source is fetched with the TikTok scraper whatever link it is handed (resolveAndRehost),
  // so a public Instagram or YouTube link spent a rationed Apify run to come back with nothing.
  // A plain 400 here costs nothing: no profile read, no thread, no run, no bill. `platform` is
  // the run's TARGET (the audience's grounding), not the source's, so it cannot stand in for
  // this check. A HOST check, wider than /api/analyze's format gate: the app's own short links
  // (vt.tiktok.com, m.tiktok.com) resolved before this gate existed and must keep resolving.
  if (!isTikTokHost(tiktokUrl)) {
    return Response.json(REMIX_UNSUPPORTED_LINK, { status: 400 });
  }
```
New:
```ts
  // ── (4b) TikTok links only — refused BEFORE anything is spent ────────────────
  // Remix reads TikTok sources until PR2 of spec 2026-12-07 opens Instagram. A plain 400 here costs
  // nothing: no profile read, no thread, no run, no bill. `platform` is the run's TARGET (the
  // audience's grounding), not the source's, so it cannot stand in for this check. The shared
  // parser keeps the app's own short links (vt.tiktok.com, vm.tiktok.com, m.tiktok.com) resolving.
  if (parseVideoLink(tiktokUrl)?.platform !== "tiktok") {
    return Response.json(REMIX_UNSUPPORTED_LINK, { status: 400 });
  }
```

**Delete `src/lib/tiktok-url.ts`** — first prove it has no importer:
```bash
grep -rn "lib/tiktok-url\|TIKTOK_URL_PATTERN\|isTikTokUrl\b\|from \"@/lib/tiktok-url\"\|from '@/lib/tiktok-url'" src | grep -v "^src/lib/tiktok-url.ts"
```
Expected: only `src/components/app/tiktok-url-input.tsx`'s OWN local `const TIKTOK_URL_PATTERN =` (a legacy component with its own regex, not an importer). Then:
```bash
git rm src/lib/tiktok-url.ts
```

- [ ] **Step 4: Run test to verify it passes**
Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/components/thread/__tests__/input-request-block.test.tsx src/components/audience-lens/v2/__tests__/AmbientSimulate.cold.test.tsx src/components/audience-lens/v2/__tests__/sim-door.test.tsx src/app/api/tools/remix/run/__tests__/route.tiktok-only.test.ts` — Expected: PASS. `route.tiktok-only.test.ts` is unchanged: its `vt.tiktok.com/ZSabc123/`, `m.tiktok.com/v/….html` and spaced `vm.tiktok.com/ZMabc123/` cases must reach the resolver. If one is refused, the gap is in Part A's parser (spec PR2 requires "TikTok incl. vt/m shortlinks"): report it, do not loosen this gate.
Then `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: no errors (no import of the deleted file anywhere).
Then the full suite: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run` — Expected: green apart from the known pre-existing flake families (memory `suite-flakes-scraping-omni`); re-run any composer-*.tsx failure alone before calling it a flake.

- [ ] **Step 5: Commit**

```bash
git add src/components/thread/input-request-block.tsx src/components/offer/hero-entry.tsx src/components/audience-lens/v2/SimulateIntake.tsx src/app/api/tools/remix/run/route.ts src/components/thread/__tests__/input-request-block.test.tsx src/components/audience-lens/v2/__tests__/AmbientSimulate.cold.test.tsx src/components/audience-lens/v2/__tests__/sim-door.test.tsx
git commit -m "feat(test): Instagram links in the thread field, the hero and the simulate intake; drop tiktok-url.ts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 54: The owner-approved paid check (2 Instagram reels) and the composer browser check — MANUAL

**Files:**
- Create: `scripts/instagram-reels-check.mjs`
- Create: `scripts/instagram-composer-check.mjs`
- Output (gitignored, never committed): `.scratch/ig-reels-check.json`, `.scratch/ig-check/*.png`

**Interfaces:**
- Consumes: everything in Tasks 40-53 and Parts A/B, deployed nowhere yet: this runs on a LOCAL prod build against the shared Supabase project (dev and prod share it), with M2 applied.
- Produces: a PASS/FAIL report for the spec §2-D paid check, pasted into the PR description, and 4 + 2×2 screenshots.

This task SPENDS MONEY. Do not start it without the owner's explicit yes in chat for exactly this: "2 Instagram Tests
(~$0.004 Apify each + the engine), on the e2e account". The cap is 2 runs, ever; the script enforces it.

- [ ] **Step 1: Preconditions (no spend)**

1. M2 is applied: the "After" query of Task 44 returns the four-value CHECK. If not: stop.
2. Supabase project `virtuna-v1.1` is not paused (memory `vercel-git-disconnected`: check `list_projects`).
3. Ask the owner which Apify account `APIFY_TOKEN` in `~/virtuna-v1.1/.env.local` points at and that it has headroom
   (memory `apify-free-plan-hard-limit`: a capped account answers 402/403, which Part A now reports as `upstream_limit`).
4. Port free: `lsof -ti:3017 -sTCP:LISTEN` prints nothing (never `kill` by pattern or without `-sTCP:LISTEN`).

- [ ] **Step 2: Write the two scripts**

```js
// scripts/instagram-reels-check.mjs
/**
 * instagram-reels-check.mjs — the owner-approved paid check before PR1 merges (spec 2026-12-07 §2-D).
 *
 * Two Instagram reels from the library (outlier_teardowns, platform 'instagram', two different
 * creators), ONE Test each through POST /api/analyze as { input_mode: "video_url", video_url }.
 *
 * HARD CAP: 2 runs, ever. The ledger (.scratch/ig-reels-check.json) records a run BEFORE its request
 * leaves, so a crash, a failure or a re-invocation still counts, and a third run is refused. No retry:
 * the first failure stops the check — a failure is the finding, reported as it is.
 *
 *   node scripts/instagram-reels-check.mjs <base-url> <auth-state.json> --owner-approved
 *
 * Environment: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (reads only: picks the reels,
 * reads the two result rows). <auth-state.json> is what scripts/mint-auth-state.mjs writes.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const CAP = 2;
const LEDGER = ".scratch/ig-reels-check.json";
const [base, authPath] = process.argv.slice(2);
if (!base || !authPath || !process.argv.includes("--owner-approved")) {
  console.error("usage: node scripts/instagram-reels-check.mjs <base-url> <auth-state.json> --owner-approved");
  process.exit(2);
}
mkdirSync(".scratch", { recursive: true });
const ledger = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, "utf8")) : { runs: [] };
const save = () => writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("MISSING: NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY in the environment");
  process.exit(2);
}
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
const cookie = JSON.parse(readFileSync(authPath, "utf8"))
  .cookies.map((c) => `${c.name}=${c.value}`)
  .join("; ");

/** The SSE frames of one run (the stream closes when the run ends). */
async function readEvents(res) {
  const text = await res.text();
  return text
    .split("\n\n")
    .filter((frame) => frame.trim())
    .map((frame) => {
      const event = /^event: (.+)$/m.exec(frame)?.[1] ?? "message";
      const raw = /^data: (.*)$/m.exec(frame)?.[1] ?? "null";
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
        data = raw;
      }
      return { event, data };
    });
}

// ── the runs (skipped entirely once the ledger is full) ───────────────────────────────────────
const left = CAP - ledger.runs.length;
if (left <= 0) {
  console.log(`Ledger full (${ledger.runs.length}/${CAP}): no new run. Reporting the runs already made.`);
} else {
  const { data: rows, error } = await db
    .from("outlier_teardowns")
    .select("id, video_url, creator_handle, views")
    .eq("platform", "instagram")
    .not("video_url", "is", null)
    .order("views", { ascending: false, nullsFirst: false })
    .limit(40);
  if (error) {
    console.error("library read failed:", error.message);
    process.exit(1);
  }
  const ran = new Set(ledger.runs.map((r) => r.teardown_id));
  const creators = new Set(ledger.runs.map((r) => r.creator_handle));
  const picks = [];
  for (const r of rows ?? []) {
    if (picks.length >= left) break;
    if (ran.has(r.id) || creators.has(r.creator_handle)) continue;
    if (!/instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:reel|reels|p|tv)\//.test(r.video_url)) continue;
    creators.add(r.creator_handle);
    picks.push(r);
  }

  for (const pick of picks) {
    const entry = {
      teardown_id: pick.id,
      creator_handle: pick.creator_handle,
      video_url: pick.video_url,
      started_at: new Date().toISOString(),
      analysis_id: null,
      outcome: "started",
    };
    ledger.runs.push(entry);
    save(); // counted before the request leaves
    console.log(`\n▶ ${pick.video_url}  (@${pick.creator_handle})`);
    const res = await fetch(`${base}/api/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream", Cookie: cookie },
      body: JSON.stringify({ input_mode: "video_url", content_type: "video", video_url: pick.video_url }),
    });
    if (!res.ok) {
      entry.outcome = `http_${res.status}`;
      entry.detail = (await res.text()).slice(0, 400);
      save();
      console.error(`✗ HTTP ${res.status}: ${entry.detail}`);
      break;
    }
    const events = await readEvents(res);
    entry.analysis_id = events.find((e) => e.event === "started")?.data?.id ?? null;
    const failed = events.find((e) => e.event === "error");
    entry.outcome = failed
      ? `error: ${JSON.stringify(failed.data).slice(0, 300)}`
      : events.some((e) => e.event === "complete")
        ? "complete"
        : "no_complete";
    save();
    console.log(`  ${entry.outcome}  id=${entry.analysis_id}`);
    if (entry.outcome !== "complete") break;
  }
}

// ── the report: spec §2-D pass criteria, per run ──────────────────────────────────────────────
const TIKTOK = /tiktok(?!"\s*:)/gi; // a word in prose, not a JSON key like watermark_detected.tiktok
const INSTAGRAM = /instagram|\breels?\b/gi;
let allPass = ledger.runs.length === CAP;
for (const entry of ledger.runs) {
  console.log(`\n■ ${entry.video_url}  →  ${entry.outcome}`);
  if (!entry.analysis_id) {
    allPass = false;
    continue;
  }
  const { data: row, error } = await db
    .from("analysis_results")
    .select(
      "id, user_id, input_mode, overall_score, engine_version, video_storage_path, warnings, reasoning, factors, suggestions, personas, counterfactuals, hook_decomposition, variants, cost_cents",
    )
    .eq("id", entry.analysis_id)
    .single();
  if (error || !row) {
    console.error(`  ✗ row not readable: ${error?.message}`);
    allPass = false;
    continue;
  }
  const v = row.variants ?? {};
  const prose = JSON.stringify({
    reasoning: row.reasoning,
    factors: row.factors,
    suggestions: row.suggestions,
    personas: row.personas,
    counterfactuals: row.counterfactuals,
    apollo: v.apollo,
    craft: v.craft,
    hero: v.hero,
  });
  const tiktokHits = [...prose.matchAll(TIKTOK)].map((m) => prose.slice(Math.max(0, m.index - 70), m.index + 70));
  const watermarkTikTok = row.hook_decomposition?.watermark_detected?.tiktok === true;
  const checks = {
    "1 completed (complete event, score written)":
      entry.outcome === "complete" && row.engine_version !== "pending" && row.overall_score !== null,
    "2 stored as video_url": row.input_mode === "video_url",
    "3 the reel itself was watched (re-hosted, no resolve warning)":
      (row.video_storage_path ?? "").startsWith(`${row.user_id}/instagram-`) &&
      !(row.warnings ?? []).some((w) => w.includes("resolve/re-host unavailable")),
    "4 receipt says instagram": v.source?.platform === "instagram",
    "5 score in range 0-100":
      typeof row.overall_score === "number" && row.overall_score >= 0 && row.overall_score <= 100,
    "6 an audience was simulated": Array.isArray(row.personas) && row.personas.length > 0,
    "7 never TikTok (a detected TikTok watermark may be named)":
      tiktokHits.length === 0 || (watermarkTikTok && tiktokHits.every((h) => /watermark|cross-?post/i.test(h))),
  };
  for (const [name, ok] of Object.entries(checks)) console.log(`  ${ok ? "✓" : "✗"} ${name}`);
  for (const hit of tiktokHits) console.log(`    TikTok in: …${hit}…`);
  console.log(`  Instagram/Reels mentions in the generated text: ${(prose.match(INSTAGRAM) ?? []).length}`);
  console.log(`  score ${row.overall_score} · engine ${row.engine_version} · cost ${row.cost_cents}¢`);
  console.log(`  open: ${base}/simulation/${row.id}`);
  if (Object.values(checks).some((ok) => !ok)) allPass = false;
}
console.log(`\n${allPass ? "PASS" : "FAIL"} — ${ledger.runs.length}/${CAP} runs in ${LEDGER}`);
process.exit(allPass ? 0 : 1);
```

```js
// scripts/instagram-composer-check.mjs
/**
 * instagram-composer-check.mjs — the composer takes an Instagram link, and the paid runs' result
 * pages render (spec 2026-12-07 §5, browser check). A PROD build only (`next build && next start`).
 * One browser context per viewport, opened at that size (resizing a loaded page does not give the
 * phone UI): phone 390 and desktop 1440. It SENDS NOTHING: links are typed, the field is read, send is
 * never pressed.
 *
 *   node scripts/instagram-composer-check.mjs <base-url> <auth-state.json> <out-dir> [<analysis-id>,<analysis-id>]
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const [base, authPath, outDir, idsArg] = process.argv.slice(2);
if (!base || !authPath || !outDir) {
  console.error("usage: node scripts/instagram-composer-check.mjs <base-url> <auth-state.json> <out-dir> [id1,id2]");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";
const YOUTUBE = "https://www.youtube.com/shorts/dQw4w9WgXcQ";
const ERROR = "Paste a TikTok or Instagram video link, or upload the file.";
const ids = (idsArg ?? "").split(",").filter(Boolean);
const host = new URL(base).hostname;
const storageState = JSON.parse(readFileSync(authPath, "utf8"));
// A blank new chat: the Home field (cookie, not localStorage — memory signed-in-verification-recipe).
storageState.cookies.push({
  name: "maven_active_thread", value: "__new__", domain: host, path: "/",
  expires: -1, httpOnly: false, secure: false, sameSite: "Lax",
});
const SHOT = { animations: "disabled", caret: "hide" };
const results = [];

for (const vp of [
  { name: "phone-390", width: 390, height: 844, mobile: true },
  { name: "desktop-1440", width: 1440, height: 900, mobile: false },
]) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 2,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    storageState,
  });
  const page = await context.newPage();
  await page.goto(`${base}/home`, { waitUntil: "domcontentloaded" });
  const field = page.getByTestId("thread-field");
  await field.waitFor({ timeout: 60_000 });
  await field.locator("button[data-field-skills]").click();
  await page.getByRole("dialog", { name: "Skills" }).getByRole("button", { name: "Simulate", exact: true }).click();
  const box = field.getByRole("textbox");
  const send = field.locator('button[type="submit"]');
  const clip = async () => {
    const b = await field.boundingBox();
    return { x: 0, y: Math.max(0, b.y - 24), width: vp.width, height: Math.min(vp.height - Math.max(0, b.y - 24), b.height + 48) };
  };

  await box.fill(REEL);
  const igAccepted =
    (await send.isEnabled()) &&
    !(await field.textContent()).includes(ERROR) &&
    (await box.getAttribute("aria-invalid")) !== "true";
  await page.screenshot({ ...SHOT, path: `${outDir}/${vp.name}-instagram.png`, clip: await clip() });

  await box.fill(YOUTUBE);
  const ytRefused = (await send.isDisabled()) && (await field.textContent()).includes(ERROR);
  await page.screenshot({ ...SHOT, path: `${outDir}/${vp.name}-youtube.png`, clip: await clip() });
  await box.fill(""); // leave nothing armed
  results.push({ viewport: vp.name, igAccepted, ytRefused });

  for (const id of ids) {
    await page.goto(`${base}/simulation/${id}`, { waitUntil: "domcontentloaded" });
    const score = page.locator('[data-part="score-number"]').first();
    await score.waitFor({ timeout: 60_000 }).catch(() => undefined);
    await page.waitForTimeout(8_000); // the signed video and the frames load
    const probe = await page.evaluate(`(() => {
      const main = document.querySelector("main");
      const video = document.querySelector("video");
      const score = document.querySelector('[data-part="score-number"]');
      return {
        score: score ? score.textContent.trim() : null,
        videoReady: video ? video.readyState : -1,
        tiktokInMain: main ? /tiktok/i.test(main.innerText) : null,
      };
    })()`);
    await page.screenshot({ ...SHOT, path: `${outDir}/${vp.name}-result-${id}.png` });
    results.push({ viewport: vp.name, result: id, ...probe });
  }
  await browser.close();
}
console.log(JSON.stringify(results, null, 2));
const ok = results.every((r) =>
  "igAccepted" in r
    ? r.igAccepted && r.ytRefused
    : r.score !== null && Number(r.score) >= 0 && Number(r.score) <= 100 && r.videoReady >= 1 && r.tiktokInMain === false,
);
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
```

- [ ] **Step 3: Build, start, sign in (no spend)**

```bash
# from the worktree; the env is SOURCED from trunk (memory signed-in-verification-recipe)
set -a; . ~/virtuna-v1.1/.env.local; set +a; export NEXT_PUBLIC_NEW_LOOK=true
node node_modules/next/dist/bin/next build
node node_modules/next/dist/bin/next start -p 3017 &   # stop it the moment Step 5 is done
# the session: mint-auth-state.mjs reads .env.local from its cwd, so run it from trunk; E2E
# credentials per memory e2e-auth-state-is-dead (pass E2E_USER_EMAIL / E2E_USER_PASSWORD inline if trunk lacks them)
(cd ~/virtuna-v1.1 && node "$OLDPWD/scripts/mint-auth-state.mjs" http://localhost:3017)
```
If `next build` fails with "next/font/google queries have exactly one entry": `rm -rf .next` and build again (memory).

- [ ] **Step 4: The paid check — only after the owner's yes in chat**

```bash
set -a; . ~/virtuna-v1.1/.env.local; set +a
node scripts/instagram-reels-check.mjs http://localhost:3017 ~/virtuna-v1.1/.scratch/auth-state.json --owner-approved
```
PASS (spec §2-D: "both complete, every section renders, the score is in range and the text says Instagram, never TikTok"):
the script prints `PASS` with all 7 checks ✓ on BOTH runs, AND Step 5 passes for both result pages. "Says Instagram"
is proven by the prompts (Tasks 42-43 unit tests: every prompt of the run named Instagram Reels); the model's output
may name no platform at all, so the script reports the Instagram/Reels mention count instead of failing on zero.
Any ✗, an `http_4xx/5xx`, an `error:` outcome, `upstream_limit` or `download_failed` = FAIL: report the script's full
output verbatim to the owner. Never re-run to "get a pass": the ledger refuses a third run, and a fix + re-check is a new
owner approval (delete `.scratch/ig-reels-check.json` only when the owner says so).

- [ ] **Step 5: The browser check (no spend)**

```bash
node scripts/instagram-composer-check.mjs http://localhost:3017 ~/virtuna-v1.1/.scratch/auth-state.json .scratch/ig-check <id1>,<id2>
```
(`<id1>,<id2>` = the two `analysis_id`s in `.scratch/ig-reels-check.json`.) Expected: `PASS`. Then LOOK at every PNG in
`.scratch/ig-check/` (open each with the Read tool): phone and desktop — the Instagram link sits in the Simulate field with
no error and an enabled send; the YouTube link shows "Paste a TikTok or Instagram video link, or upload the file.";
each result page shows the reel's frames in the player, the Score card with a number /100, the audience ring, the
four engagement figures and the moment line. A probe can pass while a section is visually broken (memory
`overflow-check-false-pass`): the screenshots decide.

Then stop the server: `lsof -ti:3017 -sTCP:LISTEN | xargs kill` (only the LISTEN process — read `ps -p <pid>` first).

- [ ] **Step 6: Report, clean up (owner-confirmed), record**

1. Paste into the PR description: the M2 "After" query output, the full output of both scripts, and the PNGs.
2. Ask the owner: "Delete the 2 check rows and their 2 re-hosted videos now? This cannot be undone." Only on yes:
```sql
-- Supabase SQL editor (the owner), ids from .scratch/ig-reels-check.json
delete from public.analysis_results where id in ('<id1>', '<id2>');
```
and remove `videos/<user_id>/instagram-<…>.mp4` (the two `video_storage_path`s the script printed) in the Storage UI.
3. Nothing to commit from this step except the two scripts:
```bash
git add scripts/instagram-reels-check.mjs scripts/instagram-composer-check.mjs
git commit -m "chore(scripts): the capped Instagram Reels paid check and the composer browser check

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

---

## Decisions recorded while planning (2026-12-07)

- Thin Instagram account → `{ fallback: "general", reason: "thin" }` directly; TikTok's thin path (TikTok niche
  search) is unchanged and never used for Instagram.
- The run platform is resolved in the pipeline (`resolveRunPlatform`), which already gets the input and the audience.
- A failed link read ends the run unbilled on BOTH platforms (TikTok used to fall back to a charged text-only
  Reading). On a TikTok link the §4 sentences say "video" where Instagram's say "reel".
- An Instagram upload's cache key ends in `::platform=instagram`; TikTok keys unchanged.
- Flash (text-simulation) prompts move to PR4; the fold's archetype wording ("scroll TikTok") is the behaviour model,
  out of scope.
- `classifyApifyError` already existed (12-06, `quota` / `provider_unavailable`); Task 3 renames it
  `apifyClientErrorKind`, moves the failure-kind module to `apify-errors.ts`, and adds the single-video kinds
  `upstream_limit` and `download_failed`. `connected-accounts/connect` and `outcomes/signature` keep their cap copy.
- A reel's `author` carries the handle with fans/heart/videoCount 0 (every reader treats 0 as unknown).
- `.instagram.com` is NOT added to `isAllowedPostUrl` in PR1 (Instagram links are checked by `parseVideoLink`;
  "Posted it?" is PR4).
- Account read depth: 30 reels (~$0.08), parity with TikTok's 30-post read.
- Instagram covers draw cross-origin during a build (measured: `CORP: cross-origin`, `ACAO: *`).
- The account-read failure copy becomes platform-neutral (Task 30).
- New copy invented by the plan: "Your Instagram handle", "Where you post" (chip group's accessible name).
- Files deleted by this plan, CONFIRMED by the owner 2026-12-07: `src/lib/scraping/fetch-apify-media.ts` + its test
  (Task 2, zero importers left), `src/lib/tiktok-url.ts` (Task 53, zero importers left).
- Instagram speech (owner 2026-12-07): transcribed from each reel's audio by `qwen3-asr-flash` and handed to the deaf
  watch as text, the same channel as TikTok's subtitles (Task 31). Not omni.
- Known nit: Part A's two reused messages use straight apostrophes (as the spec writes them); the older `CAUSE_COPY`
  sentences use typographic ones. Left as is.

## Spec coverage

### Shared layer (Tasks 1–8)
- §1.1 `parseVideoLink` / `parseHandle` / `PLATFORM_LABEL` / `VideoPlatform` / `VideoLink` / `HandleRef`, exact-or-subdomain hosts, https/http only, Instagram canonical `/reel/{code}/`, TikTok shortlinks with id null, Instagram handle rule, TikTok `HANDLE_PATTERN` → Task 1 (replacing the `TIKTOK_URL_PATTERN`/`isTikTokHost` sites is Part C)
- §1.2 `IG_REEL_ACTOR`, `remapInstagramReel` (all field mappings; null for non-Video / no shortCode / no timestamp / no play count), `scrapeInstagramReels` (newest first), hard deadline on every call, no paid add-ons → Task 6
- §1.2 `scrapeInstagramBundle` (parallel actors, pinned removed via `skipPinnedPosts` + backstop, `subCoverage: "none"`, `onPartial` profile then reels, default limit 12), `resolveInstagramVideo` (`username:[canonicalUrl]`, `resultsLimit:1`) → Task 7
- §1.3 `VideoData.shares/saves: number | null` + every compile fix (TikTok values unchanged) → Task 5; `account_posts` NOT NULL dropped (migration M1 file + owner SQL + verification query, generated types) → Task 5; `heartCount` stays 0 for Instagram (`remapInstagramProfile` moved unchanged) → Task 7
- §1.4 `SSRF_ALLOWLIST_SUFFIXES` + `.cdninstagram.com`, `.fbcdn.net` (HTTPS, labelled subdomain, private-IP check unchanged) → Task 7 (`media-hosts.ts`); `MP4_HOST_SUFFIXES` (enrich-signature.ts, the watch's own list) → Part B Task 21, the only task that changes it; `fetchVideoMedia` (token to Apify hosts only, `init` passthrough) replacing every `fetchApifyMedia` call site → Task 2
- §1.5 dispatch: `resolveVideoUrl`, `scrapeProfileBundle(…, { platform })`, `scrapeSinglePostMetrics` (+ `scrapeInstagramPostMetrics`) → Task 8 (single-reel metrics function itself → Task 7); `ResolvedVideo.platform?` → Task 7
- §4 `IngestErrorKind` `upstream_limit` + `download_failed`, `classifyApifyError`, wired into both TikTok single-video catch sites and the two download sites → Task 3; Instagram reel `not_found` / `no_media_url` / `ssrf_rejected` / `upstream_limit` / `scrape_failed` → Task 7; private/missing Instagram account → `not_found_or_private` with the `[apify:not_found_or_private]` marker → Task 7 (its user copy is Part B); user copy for the cap and a failed download → Task 4
- §5 unit tests on real inputs: link/handle table → Task 1; `fetchVideoMedia` never sends the token off Apify → Task 2; remap + bundle sort on the probe items (11 → 9 unpinned, newest first, shares/saves null, `Image` and no-`timestamp` rejected) → Tasks 6-7; mocks only at the Apify client / `fetch` / Supabase storage boundaries → all tasks
- Migration M1 → Task 5

### PR1 build + latest post (Tasks 20–30)
- §2-A calibration guard refuses only YouTube, with the spec's corrected copy "YouTube can't be read into an audience yet." → Task 20
- §2-A `scrapeBundle` called with the input's platform → Task 20
- §2-A thin Instagram → `{ fallback: "general", reason: "thin" }` → Task 20
- §1.4 / §2-A `MP4_HOST_SUFFIXES` + `.cdninstagram.com`, `.fbcdn.net` (labelled subdomain only) → Task 21
- §1.4 watch download through `fetchVideoMedia` (token to Apify only), file re-hosted right after the run → Task 21
- §2-A `WATCH_SYSTEM` names the platform, TikTok byte-identical (guard test) → Task 21
- §2-A top-video ranking on views, likes, comments when shares/saves are null → Task 22
- §1.3 / §2-A synthesis payload handles null shares/saves (no "0% saves") → Task 22
- §2-A reveal draws no save/share rate for Instagram → Task 22
- §2-A route: another creator's avatar step allows Instagram → Task 23
- §1.3 / §2-A `account_posts` rows: platform instagram, shortcode, real `posted_at`, `is_pinned`, rehosted `cover_url`, null shares/saves → Task 23
- §4 private/missing Instagram account copy (build route) → Task 23
- §2-B `getLatestPost` (newest unpinned on the connected account; URL rules) → Task 24
- §2-B `GET /api/account-posts/latest` (200/404/400/401) → Task 25
- §2-A `BuildRequest.platform` `"tiktok" | "instagram"`; own-door handle via `parseHandle`; "another creator" stays TikTok → Task 26
- §2-A Read again uses the audience's own platform → Task 26
- §2-A "Likes" figure stays TikTok-only (already true; pinned by an existing test) → Task 26
- §2-A `/audience/new` TikTok / Instagram chips, default from the connected account, copy "Your TikTok or Instagram account" → Task 27
- §5 browser check on a prod build, phone 390 + desk 1440 → Task 27 (Step 6)
- §2-A account read scrapes with the personal audience's platform (bundle) → Task 28
- §2-A audience drift cron works once the guard is gone → Task 20 (no cron change; it calls `calibrateFromScrape` with the audience's platform)
- §5 paid live check: one Instagram build on the e2e account, rows removed afterwards → Task 29

### PR1 Test by link + engine (Tasks 40–54)
- §2-C `AnalysisInputSchema` `video_url` + refine (`parseVideoLink` non-null), `tiktok_url` still accepted, `ContentPayload` / `PredictionResult.input_mode`, `domain-pack.ts:51`, `packs/socials.ts:74`, `use-analyze.ts:39`, `use-analysis-stream.ts:65` → Task 44
- Coordinator addendum: optional `platform` in the schema; precedence in `resolveRunPlatform` with a table test → Task 40 (function + table), Task 44 (schema field), Task 46 (pipeline resolves it, settled 2026-12-07), Task 52 (the composer sends it on an upload)
- Migration M2 file + exact SQL + verification query, owner-applied → Task 44
- §2-C route gate with `parseVideoLink` for both link modes, 400 copy "Paste a TikTok or Instagram video link." → Task 48
- §2-C placeholder row `has_video` (`route.ts:1030`) and `buildInsertRow` input_mode (`:807`) → Task 48 (verified, no code change needed; a test asserts the row)
- §2-C pipeline one branch for both link modes, platform from the parsed link, `publishSourceReceipt` + `platform`, download via the dispatching resolver → Task 46 (`fetchVideoMedia` itself, in this branch and in `resolve-and-rehost.ts`, is Part A's Task 2)
- §2-C prediction cache: `video_url` hashes the canonical URL, `tiktok_url` unchanged (both tested) → Task 45
- Decision Q6: an upload whose run platform is Instagram appends `::platform=instagram` to its key, TikTok keys unchanged (both tested) → Task 45 (hash), Task 48 (route passes the platform)
- §2-C playback/history: `video-model.ts:25`, `use-uploaded-video-source.ts:43`, `test-history-item.tsx:40` → Task 50
- §2-C clients: composer (placeholder, error, link send, seed auto-run, brought video) → Task 52; thread input field + `request_input` prefill `"video-url"` (`"tiktok-url"` kept) + tool description → Task 51 (loop + capabilities) and Task 53 (field); offer hero entry, simulate intake → Task 53; Discover "Test on my viewers" (`testOffered`, `test-from.ts`) → Task 51; `tiktok-url.ts` deleted with zero importers (including the remix route's `isTikTokHost`; Remix stays TikTok-only) → Task 53
- §2-D platform threaded route → pipeline → prompt builders; an upload uses its sent platform, else `activeAudience.platform` (Instagram only); text TikTok → Tasks 40, 46
- §2-D prompt sites: `omni-analysis.ts:145,399`, `split/prompts.ts:23` (+ `split/run.ts:176,192`) → Task 42; `apollo-core.ts:237`, `wave3/fold-prompts.ts:36`, `pipeline.ts:692-693` → Task 43; the fold's archetype definitions stay TikTok-worded, as a behaviour model is out of scope (decision Q2, noted in Task 43); `wave3/persona-prompts.ts:39,52,60` (no caller) and `packs/socials.ts:64` (descriptor, read by no prompt) are left, with reasons in Task 41's table. `flash/flash-prompts.ts` moved to PR4 (decision Q1), so it is not in PR1.
- §2-D byte-identical guard: fixtures captured before any prompt edit, and the TikTok rendering asserted equal afterwards → Task 41 (capture + guard), re-run green in Tasks 42, 43, 46, 47
- Decision Q5 / §4: in both link modes a failed resolve, download or re-host FAILS the run (TikTok too), with no text-only fallback → Task 47. The kinds map to the §4 copy (`not_found`, `no_media_url` → Task 49's new causes; `download_failed`, `upstream_limit` → Part A's `downloadFailed` / `upstreamLimit` from Task 4, reused; `scrape_failed` and the rest get the generic copy). The copy reaches the client (SSE `error` frame with `cause` → `use-analysis-stream` → `run-failure.ts` → the composer turn and the thread field). A test proves a failed link run writes no `reading_events` row and no result or usage row → Task 49
- §4 "Paste a TikTok or Instagram video link." (server 400 + clients) → Tasks 48, 51, 52, 53; `download_failed` logged with the HTTP status → Part A's Task 3, kept (with the link's platform) in Task 46
- §2-D paid check (2 library reels, hard cap of 2, pass criteria) + §5 browser check of the composer with an Instagram link on a prod build at 390 and 1440 → Task 54

---

## Before opening PR1

- [ ] `git fetch && git rev-list --count HEAD..origin/main` → 0 (rebase on main first if not; re-run everything after).
- [ ] `node node_modules/typescript/bin/tsc --noEmit -p .` → exit 0.
- [ ] `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run` → no new failures (the
  suite has pre-existing flakes, memory `suite-flakes-scraping-omni`: for each red test, check whether it can reach
  this diff; re-run it alone).
- [ ] `rm -rf .next && node node_modules/next/dist/bin/next build` → exit 0.
- [ ] The owner has applied M1 and M2 in the SQL editor (verification queries from Tasks 5 and 44 return the new
  definitions).
- [ ] The paid checks (Tasks 29 and 54) were run with the owner's yes and passed; their numbers go in the PR body.
- [ ] Open the PR (`gh pr create`), body: what changed, the paid-check numbers, the screenshots, "M1 + M2 applied",
  and "first Instagram Test on prod verifies the Instagram CDN download from Vercel dub1 (spec §5 risk)". Never merge
  without the owner's word.
- [ ] Tell the funnel-redesign session (sidebar "Attila funnel redesign continuation") the PR link: its cards 8–9 call
  `POST /api/audiences/calibrate` with `platform:"instagram"`, `GET /api/account-posts/latest`, and
  `POST /api/analyze` with `video_url`.

## After PR1 merges (first prod use)

- [ ] On prod, one Instagram Test by link (owner-approved, the e2e account). If the result fails with
  `download_failed`, read the logged HTTP status: a 403 from the Instagram CDN means Vercel's IPs are refused; stop
  and ask the owner about the actor's download add-on (~$0.20 per Test, spec §5).

## PR2–PR4 outline (each gets its own plan with superpowers:writing-plans when the previous PR merges)

Spec Section 3 is the source of truth; this outline only keeps the order and the touch points.

**PR2 — Remix and "Test on my viewers" from Instagram**
- `src/app/api/tools/remix/run/route.ts:147`: gate with `parseVideoLink`; `REMIX_UNSUPPORTED_LINK` copy
  "Remix works with TikTok and Instagram links." (`src/lib/tools/skill-capabilities.ts:91-94`).
- `src/lib/engine/remix/resolve-and-rehost.ts`: unchanged call; verify it works through the dispatching resolver and
  `fetchVideoMedia` (test with the probe fixture).
- Remix grounding line reads the SOURCE platform via `parseSourceUrl` (`src/lib/tools/runners/remix-runner.ts:210`).
- `src/lib/discover-next/remix.ts` `REMIX_PLATFORMS` adds instagram; composer hand-off from Discover
  (`composer.tsx:3322`); tool description copy (`skill-capabilities.ts:99,107`).
- Test card grounding: `src/lib/tools/test-card.ts:176` grounds on the run's platform, not hard-coded `"tiktok"`.
- Paid check: one Instagram remix from the library.

**PR3 — Follow, watchlist, live pull for Instagram**
- Migration M3: `competitor_profiles.platform` + unique `(platform, tiktok_handle)` + column comment;
  `competitor_videos.platform`.
- `src/app/api/channels/ingest/route.ts:28` enum; `src/lib/channels/ingest.ts:117` → `scrapeProfileBundle(..., { platform })`;
  `src/hooks/queries/use-channels.ts:119`.
- Watchlist reads/links: `src/lib/discover/watchlist-reads.ts:138-201`, `src/app/api/channels/watchlist/route.ts:45-50`,
  `src/lib/discover/creator-read.ts:55`, `src/lib/discover-next/watchlist.ts:52-69`, `watchlist-row.tsx:235-240`,
  `creator-menu.tsx:104-109`, copy `discover-words.ts:119-122`.
- Live pull: `src/lib/discover/classify-input.ts`, `src/app/api/discover/route.ts:96-102`, `src/lib/discover-next/pull.ts:68,121,184`,
  `pull-offer.tsx`, `saved-ref.ts:23-24` (`{platform}:{id}`, old `tiktok:` still read).
- `/audience/new` "another creator" door: TikTok/Instagram choice.
- Home "Track": `src/components/app/home/use-outlier-grid-actions.ts:67-73` sends the tile's platform.
- Paid check: one Instagram follow.

**PR4 — the rest**
- "Posted it?": `src/lib/posted/posted.ts:102,122-136` + migration M4 (`piece_posts` CHECK adds instagram).
- Editor style reference: `src/lib/edit/style/reference.ts:46-50`, `src/app/api/edit/references/route.ts:46`.
- Settings: `src/app/api/profile/route.ts:19,169,175` accepts `instagram_handle`.
- `src/app/api/cron/refresh-account-snapshots/route.ts:72-98`: Instagram branch writes reels + pillars.
- Text simulation: `src/lib/engine/flash/flash-prompts.ts:169,334,466,610` take `PLATFORM_FRAME`, threaded from the
  runners' `platform` into `runFlashTextMode*` (`src/lib/tools/runners/*`, `src/app/api/tools/react/route.ts`);
  TikTok byte-identical with the same guard pattern as Task 41.
- Landing hero placeholder `embedded-composer.tsx:41` ("Paste a TikTok link…"): hand to the landing session; it is
  rebuilding the page in `~/virtuna-hero-steal`.
- Grounding live scrape for Instagram: probe `apify/instagram-scraper` `searchType:"user"` first (one run, owner
  yes); if it finds niche creators, `src/lib/grounding/gather-for-run.ts:130`, `orchestrator.ts:214,277,349`,
  `extract.ts:46`; if not, drop the item and record why.

## Found while building PR1 (2026-12-08) — carry into the next plans

**PR3 additions:** readers of `shares`/`saves` the type checker cannot see, which reject or mis-show a null once
Instagram videos reach them: `src/lib/tools/blocks.ts:661-662` (`OutlierGridBlockSchema` requires numbers),
`src/lib/tools/runners/explore-runner.ts:215`, `src/app/api/tools/explore/route.ts:168`,
`src/app/(app)/feed/discover/discover-client.tsx:48`, `src/components/discover/outlier-tile.tsx:49,390`.

**PR4 additions:** `src/lib/posted/read-posts.ts:78-85` (`numbersOf`) treats a null count as a failed read.

**Follow-ups (not tied to a PR):**
- ~~Bake watch on Instagram: 2 of 5 watched~~ → PR #684. The 2 failed uploads never reached Supabase: the check's own
  network (~1-3 Mbit/s up), not Instagram, size or the CDN. Uploads now log cause/bytes/elapsed and retry once on a
  dropped connection; the re-run (2026-12-08) watched 5/5, every watch 23-40 s, the 60 s one included.
- ~~`mp4_download_failed` logs `String(err)` only~~ → PR #684 logs `cause` (undici's reason).
- Storage refuses anything over 50 MiB (project cap, measured 2026-12-08), while `VIDEO_MAX_BYTES` is 200 MB.
- The fold's archetype text (`persona-registry.ts:104-114`, "scroll TikTok", "TikTok FYP") and Apollo's §4.1 platform
  table still name TikTok on Instagram runs: the Instagram behaviour model, its own spec.
- `docs/MODEL-POLICY.md`: add `QWEN_ASR_MODEL` (`qwen3-asr-flash`, owner-approved 2026-12-07 for Instagram speech).
- Text-simulation prompts (`flash-prompts.ts`) for Instagram creators: already listed under PR4.
