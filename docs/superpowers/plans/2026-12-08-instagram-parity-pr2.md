# Instagram Parity PR2 (Remix and "Test on my viewers" from Instagram) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A creator can Remix any of the 333 Instagram reels in the library (and any Instagram reel link they paste), exactly as they Remix a TikTok, and the Remix reads the reel as an Instagram Reel.

**Architecture:** PR1 (#679) built the whole shared layer: `parseVideoLink`, the dispatching `resolveVideoUrl` (TikTok → clockworks, Instagram → `apify/instagram-reel-scraper`), `fetchVideoMedia` (Apify token to Apify hosts only) and the "Instagram Reels" prompt frame. PR2 opens the doors that still say TikTok: the Remix route's gate becomes `parseVideoLink`, Discover's `REMIX_PLATFORMS` adds Instagram (which also opens the composer's hand-off), the Remix runner tells omni the SOURCE's platform, and the copy says TikTok or Instagram.

**Tech Stack:** Next.js 15 route handlers, TypeScript, Vitest (+ happy-dom for components), Apify client, Supabase storage, raw Playwright for the browser check, `tsx` for the paid-check script.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-12-07-instagram-parity-design.md` §3 "PR2" (owner-approved). Errors: §4. Testing: §5.
- TikTok prompts stay byte-identical. Guard: `src/lib/engine/__tests__/platform-prompts.test.ts` (it already proves `analyzeVideoWithOmni(url, { platform: "tiktok" })` sends exactly the TikTok fixtures). Never re-record a fixture.
- Instagram runs name "Instagram Reels" (feed) / "Instagram Reel" (one video): `PLATFORM_FRAME` in `src/lib/engine/platform-frame.ts`. Only the name changes.
- The run's `platform` sent to `/api/tools/remix/run` is the run's TARGET (the creator's audience), never the source's. The source's platform comes from the source link.
- Mocks only at I/O boundaries (Apify client, `fetch`, Supabase, model calls). Never mock the unit under test (`~/.claude/CLAUDE.md` "Tests").
- No accent colour anywhere in this PR (CLAUDE.md "Accent dosage"). New-look code only; legacy screens are not restyled.
- Paid runs: ONE Instagram remix, owner-approved first, Apify free account ($5/month cap). No paid Apify add-ons.
- Commands: `node node_modules/<bin>` (memory `npx-wrapper-eats-output`); vitest with `NODE_OPTIONS=--no-experimental-webstorage`; never `pkill -f vitest`; anything over ~2 minutes in the background.
- Git: every commit auto-pushes (`.githooks/post-commit`). Commit format `type(scope): description`, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Read refs with `git rev-parse`, never `git log --oneline`. Never merge the PR.
- Sub-agents: `model: "opus"` on every spawn (memory `opus-subagents-only`).

---

## Found while planning (2026-12-08) — read before Task 2 and Task 6

Two of the spec's PR2 lines act on values that change nothing today. Measured by reading the code at `e06e7a6cd`:

1. **"Remix's grounding line reads the SOURCE platform."** The line is dead. `remix-runner.ts:210-211` computes
   `buildAudienceGroundingLine(audience, platform, profileRow)` and then `void groundingLine;` — it has reached no prompt
   and no card since `216df9894` (2026-06-21). The request's `platform` feeds nothing else in a remix run. So memory
   `corpus-is-majority-instagram`'s "every Instagram remix is grounded as TikTok" is no longer true of the grounding.
   What DOES name a platform in a remix run is omni's perception call, `analyzeVideoWithOmni(signedUrl)` (`:288`), which
   gets no `platform` and so reads every source as "an expert TikTok content analyst … Analyze this TikTok video". The
   live equivalent of the spec's line is to hand omni the source's platform: **Task 2**. The dead line is left as it is.
2. **"The Test card's fixes ground on the run's platform" (`test-card.ts:176`).** `executeCorpusSearch(…, "tiktok", …)`
   passes the platform to `retrieveCachedExamples`, which filters on it only when `config.filterPlatform` is true, and both
   configs the card uses have `filterPlatform: false` (`corpus-tool.ts:226` topical, `retrieve.ts:121` hooks/structural;
   owner call 2026-07-17, "cross-platform read-back"). The card's queries carry no platform facet. So the platform
   argument changes no row the card cites. **Task 6** threads the true platform anyway; it runs only if the owner keeps
   it (decision D2).

Also found:

3. **Home's remix row is gated twice.** `src/app/api/surfaces/outlier-picks/route.ts:35` reads `.eq("platform", "tiktok")`
   and `isPickable` calls `remixOffered`. Adding Instagram to `REMIX_PLATFORMS` alone changes nothing on Home; the preview
   also hard-codes the TikTok logo and "Open on TikTok" (`remix-carousel.tsx:266,279`). **Task 5**, decision D1.
4. **`remixOffered` checks only that the link is a web address**, while the route's new gate is `parseVideoLink`. Left
   so, an `instagram` row holding a TikTok link (the test pool builds exactly that, `outlier-picks.test.ts:141`) would be
   offered a Remix of the wrong video. Task 3 makes `remixOffered` match `testOffered` and the route: a video link of the
   video's own platform. Prod has no row that this hides: all 333 Instagram rows are `/reel/{code}/` links and all 323
   TikTok rows are `/@h/video/{id}` links (read-only query, 2026-12-08).
5. **Remix's prefill shape is `"url"` only because its route was wider than any shape** (`skill-capabilities.ts:66-79`).
   With the route on `parseVideoLink`, the `"video-url"` shape is exactly what the route reads: Task 4 switches Remix to
   it, so the model can never seed Remix's field with a link the route will refuse.
6. The library's Instagram rows are all `https://www.instagram.com/reel/{code}/` (333 of 333), `status` mostly
   extracted/watched; Discover's video page is `/feed/video/{uuid}` (`src/app/(app)/feed/video/[id]/page.tsx`).

## Decisions for the owner (asked with this plan)

**Owner answers, 2026-12-08:** plan approved; **D1 = yes** (Task 5 runs, Instagram in Home's row); **D2 = drop** (Task 6 is
skipped; the finding goes in the spec, Task 7 Step 7); the paid check is approved, ONE run (Task 7 Step 6).

- **D1 — Home's daily remix row takes Instagram reels too?** Recommended: yes (Task 5). No: Task 5 is skipped and the
  route keeps `.eq("platform", "tiktok")`; only its comment changes (Task 5, "If D1 = no").
- **D2 — Thread the run's platform into the Test card's fix search, though it changes no output today?** Recommended:
  drop (skip Task 6) and record the finding in the spec. Keep: run Task 6.
- **Paid check:** one Instagram remix from the library, by script, no sign-in, nothing saved (Task 7, Step 6).

## File map

| File | Change | Task |
|---|---|---|
| `src/app/api/tools/remix/run/route.ts` | gate `parseVideoLink`; hand the canonical link to the runner | 1 |
| `src/lib/tools/skill-capabilities.ts` | `REMIX_UNSUPPORTED_LINK` copy | 1 |
| `src/lib/net/run-failure.ts` | `unsupportedLink` copy | 1 |
| `src/lib/platform/video-link.ts` | delete `isTikTokHost` (no importer left) | 1 |
| `src/hooks/queries/use-remix-stream.ts`, `src/components/thread/input-request-block.tsx` | comments only | 1 |
| `src/app/api/tools/remix/run/__tests__/route.tiktok-only.test.ts` → `route.link-gate.test.ts` | renamed, rewritten | 1 |
| `src/components/thread/__tests__/input-request-block.test.tsx`, `src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx` | copy | 1 |
| `src/lib/tools/runners/remix-runner.ts` | omni gets the source's platform | 2 |
| `src/lib/engine/remix/resolve-and-rehost.ts` | param + comments say "source", no behaviour change | 2 |
| `src/lib/tools/runners/__tests__/remix-runner.test.ts` | source-platform tests | 2 |
| `src/lib/engine/remix/__tests__/resolve-and-rehost.instagram.test.ts` | new: a reel through the real resolver | 2 |
| `src/lib/discover-next/remix.ts` | `REMIX_PLATFORMS` + instagram; `remixOffered` reads the link; `remixReadsPlatform` | 3 |
| `src/components/discover-next/video-screen.tsx` | the quiet line only for a platform Remix does not read | 3 |
| `src/lib/discover-next/discover-words.ts` | `remixLimit` copy | 3 |
| `src/components/app/home/composer.tsx` | hand-off comment; remix placeholder + 2 aria-labels | 3, 4 |
| `src/lib/discover-next/__tests__/remix.test.ts`, `src/lib/discover-next/__tests__/discover-words.test.ts`, `src/components/discover-next/__tests__/video-next.test.tsx`, `src/components/app/home/__tests__/composer-remix-from.flag-on.test.tsx` | flipped to Instagram-reads | 3 |
| `src/lib/tools/skill-capabilities.ts`, `src/lib/tools/chat-agent-loop.ts` | Remix label / when / prefill `video-url`; comment | 4 |
| `src/components/thread-next/field-copy.ts`, `src/components/home-next/skill-chips.tsx` | placeholders, hints | 4 |
| `src/lib/tools/__tests__/chat-agent-loop.test.ts`, `src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx` | copy + prefill | 4 |
| `src/app/api/surfaces/outlier-picks/route.ts`, `src/lib/surfaces/outlier-picks.ts`, `src/components/home-next/remix-carousel.tsx` (+ their tests) | Home row takes Instagram (D1) | 5 |
| `src/lib/tools/test-card.ts`, `src/app/api/analyze/route.ts` (+ `test-card.test.ts`) | run platform into the fix search (D2 keep only) | 6 |
| `scripts/instagram-remix-check.ts` | new: the paid check | 7 |
| `docs/superpowers/specs/2026-12-07-instagram-parity-design.md` | PR2 section: what was found | 7 |

Not touched: `src/app/(app)/dev/home/dev-home.tsx`, `src/app/(app)/dev/field/dev-field.tsx` (dev galleries with their own
copies), the landing hero (`embedded-composer.tsx`, PR4 hands it to the landing session), `/api/analyze`'s remix decode
mode (`runDecodeStream`, `analyze/route.ts:295`; already reads Instagram links through PR1's gate, TikTok-framed omni —
follow-up), Remix's resolve-error copy per kind (follow-up, below).

---

### Task 1: The Remix route reads TikTok and Instagram video links

**Files:**
- Modify: `src/app/api/tools/remix/run/route.ts:51,62-66,136-149,216-218`
- Modify: `src/lib/tools/skill-capabilities.ts:84-95`
- Modify: `src/lib/net/run-failure.ts:157-160,272-280`
- Modify: `src/lib/platform/video-link.ts` (delete `isTikTokHost`, its doc block, lines ~172-190)
- Modify (comments only): `src/hooks/queries/use-remix-stream.ts:290`, `src/components/thread/input-request-block.tsx:370-383`
- Rename + rewrite: `src/app/api/tools/remix/run/__tests__/route.tiktok-only.test.ts` → `route.link-gate.test.ts`
- Modify tests: `src/components/thread/__tests__/input-request-block.test.tsx:150-174`, `src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx:1100`

**Interfaces:**
- Consumes: `parseVideoLink(raw): VideoLink | null` (`src/lib/platform/video-link.ts`), `VideoLink.canonicalUrl`.
- Produces: the route hands `runRemixPipeline` `url = parseVideoLink(raw).canonicalUrl` (TikTok `/@h/video/{id}` and
  shortlinks unchanged; Instagram always `https://www.instagram.com/reel/{code}/`). `REMIX_UNSUPPORTED_LINK.message` =
  `"Remix works with TikTok and Instagram links. Paste a TikTok or Instagram video link."`.

- [ ] **Step 1: Rename the gate test and rewrite it (failing first)**

```bash
git mv src/app/api/tools/remix/run/__tests__/route.tiktok-only.test.ts src/app/api/tools/remix/run/__tests__/route.link-gate.test.ts
```

In `route.link-gate.test.ts`, replace the header comment (lines 1-12) with:

```ts
/**
 * route.link-gate.test.ts — Remix reads TikTok and Instagram video links, and refuses anything else BEFORE
 * spending anything (spec 2026-12-07 §3 PR2).
 *
 * The source is fetched by the scraper of the link's own platform (`resolveAndRehost` → the dispatching
 * `resolveVideoUrl`: TikTok → clockworks, Instagram → the reel actor). A YouTube link, a profile, a photo page or
 * text would spend a rationed Apify run to come back with nothing, so the route refuses it with a plain 400. The gate is
 * `parseVideoLink`, the parser /api/analyze uses, so the two cannot drift.
 *
 * The runner is the REAL one here (route.test.ts mocks it). Only the paid boundary is replaced:
 * the resolver. So "the resolver was never called" means the route stopped the run itself, not
 * that a mocked runner never reached it.
 */
```

Keep the mocks and helpers (lines 13-78) as they are. Replace the whole `describe(...)` block (line 82 to the end) with:

```ts
describe("POST /api/tools/remix/run — TikTok and Instagram video links only", () => {
  it.each([
    ["a YouTube short", "https://www.youtube.com/shorts/dQw4w9WgXcQ"],
    ["a TikTok profile (not a video)", "https://www.tiktok.com/@creator"],
    ["an Instagram profile (not a video)", "https://www.instagram.com/zachking/"],
    ["a link that only mentions TikTok", "https://example.com/?next=https://www.tiktok.com/@a/video/1"],
    ["text that is not a link", "that viral gym video everyone is copying"],
  ])("%s gets a 400 with the plain reason, and nothing is fetched, saved or billed", async (_what, url) => {
    const { POST } = await import("@/app/api/tools/remix/run/route");
    const res = await POST(post({ url }));

    expect(res.status).toBe(400);
    expect(res.headers.get("Content-Type")).not.toContain("text/event-stream");
    expect(await res.json()).toEqual({
      error: REMIX_UNSUPPORTED_LINK.error,
      message: "Remix works with TikTok and Instagram links. Paste a TikTok or Instagram video link.",
    });

    // Nothing was spent: the resolver (the Apify run) never started.
    expect(mockResolveAndRehost).not.toHaveBeenCalled();
    // And nothing was written: no thread opened, no message saved, no credit taken.
    const { createOpenThreadLazy } = await import("@/lib/threads/threads");
    const { insertMessage } = await import("@/lib/threads/messages");
    expect(createOpenThreadLazy).not.toHaveBeenCalled();
    expect(insertMessage).not.toHaveBeenCalled();
    expect(mockLedgerInsert).not.toHaveBeenCalled();
  });

  it("THE CONTROL: a TikTok link still reaches the resolver (the mock is live)", async () => {
    const { POST } = await import("@/app/api/tools/remix/run/route");
    const res = await POST(post({ url: "https://www.tiktok.com/@creator/video/7301234567890123456" }));

    expect(res.status).toBe(200);
    const body = await drain(res);

    expect(mockResolveAndRehost).toHaveBeenCalledTimes(1);
    expect(mockResolveAndRehost.mock.calls[0]![0]).toBe(
      "https://www.tiktok.com/@creator/video/7301234567890123456",
    );
    expect(body).toContain("resolve_failed"); // the mocked fetch failed; nothing was billed
    expect(mockLedgerInsert).not.toHaveBeenCalled();
  });

  it.each([
    ["a reel link", "https://www.instagram.com/reel/DgkqUK1xkF0/"],
    ["a share link (its query dropped)", "https://www.instagram.com/reel/DgkqUK1xkF0/?igsh=MWQ1ZGUxMzBkMA=="],
    ["a post link under a username", "https://www.instagram.com/zachking/p/DgkqUK1xkF0/"],
  ])("an Instagram %s reaches the resolver as the canonical reel link", async (_what, url) => {
    const { POST } = await import("@/app/api/tools/remix/run/route");
    const res = await POST(post({ url }));

    expect(res.status).toBe(200);
    const body = await drain(res);
    expect(mockResolveAndRehost).toHaveBeenCalledTimes(1);
    expect(mockResolveAndRehost.mock.calls[0]![0]).toBe("https://www.instagram.com/reel/DgkqUK1xkF0/");
    expect(body).toContain("resolve_failed"); // the mocked fetch failed; nothing was billed
    expect(mockLedgerInsert).not.toHaveBeenCalled();
  });

  it.each(["https://vt.tiktok.com/ZSabc123/", "https://m.tiktok.com/v/7301234567890123456.html"])(
    "the app's own short link %s is a TikTok link and reaches the resolver",
    async (url) => {
      const { POST } = await import("@/app/api/tools/remix/run/route");
      const res = await POST(post({ url }));

      expect(res.status).toBe(200);
      await drain(res);
      expect(mockResolveAndRehost).toHaveBeenCalledTimes(1);
      expect(mockResolveAndRehost.mock.calls[0]![0]).toBe(url);
    },
  );

  it.each(["https://tiktok.com.example.org/@creator/video/1", "https://www.instagram.com.evil.io/reel/DgkqUK1xkF0/"])(
    "a look-alike host (%s) is not a TikTok or Instagram link",
    async (url) => {
      const { POST } = await import("@/app/api/tools/remix/run/route");
      const res = await POST(post({ url }));

      expect(res.status).toBe(400);
      expect(mockResolveAndRehost).not.toHaveBeenCalled();
    },
  );

  it("a link with stray spaces around it is still accepted", async () => {
    const { POST } = await import("@/app/api/tools/remix/run/route");
    const res = await POST(post({ url: "  https://vm.tiktok.com/ZMabc123/  " }));

    expect(res.status).toBe(200);
    await drain(res);
    expect(mockResolveAndRehost).toHaveBeenCalledTimes(1);
    // The link that was checked is the link that is fetched.
    expect(mockResolveAndRehost.mock.calls[0]![0]).toBe("https://vm.tiktok.com/ZMabc123/");
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/remix/run/__tests__/route.link-gate.test.ts`
Expected: FAIL — the 400 message is still the TikTok one; the three Instagram cases answer 400; the TikTok profile answers 200.

- [ ] **Step 3: Gate the route on `parseVideoLink`**

In `src/app/api/tools/remix/run/route.ts`:

Replace line 51 `import { isTikTokHost } from "@/lib/platform/video-link";` with
`import { parseVideoLink } from "@/lib/platform/video-link";`.

Replace the schema comment (lines 62-64):

```ts
// url: must be a non-empty string here; the route then requires a TikTok or Instagram video link
//      (step 4b) before anything runs (SSRF validation is inside resolveAndRehost)
// platform: optional, defaults to tiktok — the run's TARGET platform, never the source's
```

Replace lines 137-149 (from `const tiktokUrl = rawUrl.trim();` through the closing `}` of the `isTikTokHost` check) with:

```ts
  // ── (4b) TikTok and Instagram video links only — refused BEFORE anything is spent ────────
  // The source is fetched by the scraper of the link's own platform (resolveAndRehost → the
  // dispatching resolveVideoUrl: TikTok → clockworks, Instagram → the reel actor). Anything else
  // (YouTube, a profile, a photo page, text) would spend a rationed Apify run to come back with
  // nothing, so it gets a plain 400 here: no profile read, no thread, no run, no bill. The same
  // parser as /api/analyze's gate (parseVideoLink), so the two cannot drift; it keeps the app's
  // own short links (vm./vt./m.tiktok.com, /t/) and reads an Instagram share link as its reel.
  // `platform` is the run's TARGET (the audience's grounding), not the source's, so it cannot
  // stand in for this check.
  const sourceLink = parseVideoLink(rawUrl);
  if (!sourceLink) {
    return Response.json(REMIX_UNSUPPORTED_LINK, { status: 400 });
  }
  // The link handed to the scraper: https, no query (an Instagram link is always /reel/{code}/).
  const sourceUrl = sourceLink.canonicalUrl;
```

In the `runRemixPipeline({...})` call (line ~217), replace `url: tiktokUrl,` with `url: sourceUrl,`. Then
`grep -n tiktokUrl src/app/api/tools/remix/run/route.ts` must print nothing.

- [ ] **Step 4: The refusal's copy**

In `src/lib/tools/skill-capabilities.ts`, replace lines 84-95 (the doc comment and `REMIX_UNSUPPORTED_LINK`) with:

```ts
/**
 * What /api/tools/remix/run answers (400) for a link Remix cannot read. Remix fetches its source
 * with the scraper of the link's own platform, TikTok or Instagram (spec 2026-12-07 §3 PR2); any
 * other link (YouTube, a profile, a photo page) used to spend a rationed run and come back with
 * nothing. The route refuses it before any spend, and the in-thread field shows this same
 * sentence (input-request-block.tsx) — one copy, so the two cannot drift.
 */
export const REMIX_UNSUPPORTED_LINK = {
  error: "unsupported_link",
  message: "Remix works with TikTok and Instagram links. Paste a TikTok or Instagram video link.",
} as const;
```

In `src/lib/net/run-failure.ts`, replace the doc comment at lines 157-160 with:

```ts
/**
 * Remix refused a link that is not a TikTok or Instagram video (the route's 400,
 * `REMIX_UNSUPPORTED_LINK` in lib/tools/skill-capabilities.ts), before anything ran. Flagged by the
 * stream hook. It is about what was pasted, and nothing of ours failed.
 */
```

and the `unsupportedLink` entry (lines ~273-280) with:

```ts
  // Remix's refusal of a link that is not a TikTok or Instagram video. Headline and body are the
  // route's own sentence (`REMIX_UNSUPPORTED_LINK.message`), split at its full stop: the turn draws
  // copy, never a raw message, and without this cause it drew "The generation or SIM-1 pass dropped
  // out" for a run that never started. `run-failure.test.ts` holds the two to the route's constant.
  unsupportedLink: {
    headline: "Remix works with TikTok and Instagram links.",
    body: "Paste a TikTok or Instagram video link. Nothing was charged.",
    retryLabel: "Retry",
  },
```

Comments only: in `src/hooks/queries/use-remix-stream.ts:290` change "The route's refusal of a link that is not TikTok" to
"The route's refusal of a link that is not a TikTok or Instagram video"; in
`src/components/thread/input-request-block.tsx` change "the non-TikTok refusal" (line ~371) to "the refusal of a link
Remix cannot read", and the case comment (lines ~380-381) to:

```ts
    // The route's refusal of a link that is not a TikTok or Instagram video (nothing was spent). A
    // YouTube link is not a link we "couldn't open" — it is one Remix does not read yet.
```

- [ ] **Step 5: Delete `isTikTokHost`**

Run `grep -rn "isTikTokHost" src` — it must list only `src/lib/platform/video-link.ts` (the definition) after Step 3.
(`src/lib/discover/classify-input.ts` has its own private `isTikTokHost(host)`; leave it.) Delete the exported function
and its doc block (`/** True when \`url\` is an http(s) link on TikTok itself … */ export function isTikTokHost(…) {…}`)
from `src/lib/platform/video-link.ts`. Re-run the grep: only `classify-input.ts` may remain.

- [ ] **Step 6: The copy tests**

`src/components/thread/__tests__/input-request-block.test.tsx`: in the test at line ~151 rename it to
`"the route's refusal of a link Remix cannot read shows its own sentence, and the field stays to retry"` and change the
expected text to `"Remix works with TikTok and Instagram links. Paste a TikTok or Instagram video link."`; at line ~173
change the `toContain(...)` string to the same sentence.

`src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx:1100`: change the remix row to

```ts
    ["remix", RUN_FAILURE_SENTINEL.unsupportedLink, "Remix works with TikTok and Instagram links.", /Paste a TikTok or Instagram video link\./],
```

- [ ] **Step 7: Run the tests and the type check**

Run:
```bash
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/app/api/tools/remix src/lib/net/__tests__/run-failure.test.ts src/hooks/queries/__tests__/stream-route-refusals.test.ts src/components/thread/__tests__/input-request-block.test.tsx src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx src/lib/platform
node node_modules/typescript/bin/tsc --noEmit -p .
```
Expected: all PASS (including `route.test.ts`, whose runner is mocked: if one of its cases posts a link `parseVideoLink`
rejects, change that link to `https://www.tiktok.com/@creator/video/7301234567890123456` and say so in the report);
tsc exit 0.

- [ ] **Step 8: Commit**

```bash
git add -A src/app/api/tools/remix src/lib/tools/skill-capabilities.ts src/lib/net/run-failure.ts src/lib/platform/video-link.ts src/hooks/queries/use-remix-stream.ts src/components/thread/input-request-block.tsx src/components/thread/__tests__/input-request-block.test.tsx src/components/thread-next/__tests__/thread-turn-next.flag-on.test.tsx
git commit -m "feat(remix): the route reads TikTok and Instagram video links (parseVideoLink), refuses the rest before spend

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Remix reads an Instagram reel as an Instagram Reel

**Files:**
- Modify: `src/lib/tools/runners/remix-runner.ts:41,73-76,192-211,288`
- Modify: `src/lib/engine/remix/resolve-and-rehost.ts` (param name and comments only)
- Test: `src/lib/tools/runners/__tests__/remix-runner.test.ts`
- Create: `src/lib/engine/remix/__tests__/resolve-and-rehost.instagram.test.ts`

**Interfaces:**
- Consumes: `parseVideoLink`, `type VideoPlatform` (`src/lib/platform/video-link.ts`); `analyzeVideoWithOmni(url, opts: OmniAnalysisOptions)` with `opts.platform?: VideoPlatform` (`src/lib/engine/qwen/omni-analysis.ts:40-45`); probe fixture `src/lib/scraping/__tests__/fixtures/instagram-reels.json` (`run2_single_reel.items`, one real reel, shortcode `DgkqUK1xkF0`, owner `zachking`, mp4 on `scontent-fra3-1.cdninstagram.com`); `IG_REEL_ACTOR` (`src/lib/scraping/instagram.ts`).
- Produces: `runRemixPipeline` calls `analyzeVideoWithOmni(signedUrl, { platform: sourcePlatform })` where
  `sourcePlatform = parseVideoLink(input.url)?.platform ?? "tiktok"`. `resolveAndRehost(sourceUrl, requestId)` keeps its
  signature (first param renamed only).

- [ ] **Step 1: Write the failing runner tests**

Append to `src/lib/tools/runners/__tests__/remix-runner.test.ts`:

```ts
// ─── The source's own platform (spec 2026-12-07 §3 PR2) ───────────────────────

describe("runRemixPipeline — omni reads the source on its own platform", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCleanup.mockResolvedValue(undefined);
    mockCutBeatClips.mockResolvedValue({ files: [], dispose: vi.fn() });
    mockUploadBeatClips.mockResolvedValue([]);
  });

  it("an Instagram reel is read as an Instagram Reel, whatever the run's target", async () => {
    setupHappyPath();
    const { runRemixPipeline } = await import("@/lib/tools/runners/remix-runner");
    await runRemixPipeline({
      ...baseInput,
      url: "https://www.instagram.com/reel/DgkqUK1xkF0/",
      platform: "tiktok",
      profileRow: makeProfileRow(),
    });
    expect(mockAnalyzeVideoWithOmni).toHaveBeenCalledWith(
      "https://supabase.example.com/videos/remix-temp/req-abc.mp4",
      { platform: "instagram" },
    );
  });

  it("a TikTok video is read as TikTok, also when the run's target is Instagram", async () => {
    setupHappyPath();
    const { runRemixPipeline } = await import("@/lib/tools/runners/remix-runner");
    await runRemixPipeline({
      ...baseInput,
      url: "https://www.tiktok.com/@creator/video/7301234567890123456",
      platform: "instagram",
      profileRow: makeProfileRow(),
    });
    expect(mockAnalyzeVideoWithOmni).toHaveBeenCalledWith(
      "https://supabase.example.com/videos/remix-temp/req-abc.mp4",
      { platform: "tiktok" },
    );
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/runners/__tests__/remix-runner.test.ts`
Expected: the two new tests FAIL (omni is called with one argument); every other test PASSES.

- [ ] **Step 3: Hand omni the source's platform**

In `src/lib/tools/runners/remix-runner.ts`, add to the imports (beside the omni import, line ~41):

```ts
import { parseVideoLink, type VideoPlatform } from "@/lib/platform/video-link";
```

Change the input docs (lines 73-76):

```ts
  /** The source video's link, TikTok or Instagram, as the route checked it (`parseVideoLink`). */
  url: string;
  /** The run's TARGET platform (the creator's audience), never the source's. */
  platform: "tiktok" | "instagram" | "youtube";
```

and the JSDoc `@param input.url` line (~194) to `@param input.url  The source video's link (TikTok or Instagram)`.

Right after `const { line: groundingLine } = buildAudienceGroundingLine(audience, platform, profileRow);` and its
`void groundingLine;` (lines 210-211), add:

```ts

  // The SOURCE's platform, read from its link (the route refused anything else): an Instagram reel is
  // perceived as one — omni's prompt names "Instagram Reels", as a Test of the same reel does (spec
  // 2026-12-07 §2-D, §3 PR2). Not `platform`: that is the run's TARGET, the creator's audience. A TikTok
  // source sends omni exactly the prompt it always did (platform-prompts.test.ts).
  const sourcePlatform: VideoPlatform = parseVideoLink(url)?.platform ?? "tiktok";
```

Replace line ~288 `const omni = await analyzeVideoWithOmni(signedUrl);` with:

```ts
    const omni = await analyzeVideoWithOmni(signedUrl, { platform: sourcePlatform });
```

- [ ] **Step 4: Run the runner tests and the TikTok prompt guard**

Run:
```bash
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/runners src/lib/engine/__tests__/platform-prompts.test.ts
```
Expected: all PASS (the guard's "platform 'tiktok' sends exactly the TikTok fixtures" is the proof that a TikTok
source's remix prompt did not move).

- [ ] **Step 5: Pin the Instagram fetch through the real resolver**

Create `src/lib/engine/remix/__tests__/resolve-and-rehost.instagram.test.ts`:

```ts
/** @vitest-environment node */

/**
 * Remix's fetch of an Instagram reel (spec 2026-12-07 §3 PR2): `resolveAndRehost` hands the link to the
 * dispatching resolver, which reads it with the reel actor, and the mp4 is downloaded from Instagram's CDN
 * WITHOUT the Apify token (fetch-video-media.ts) and re-hosted at the temp path. The provider, instagram.ts and
 * fetchVideoMedia run for real on the probe's real reel; the Apify client, `fetch` and the storage bucket are
 * the I/O boundaries and are stood in for.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import probe from "@/lib/scraping/__tests__/fixtures/instagram-reels.json";

const fake = vi.hoisted(() => ({
  items: [] as unknown[],
  calls: [] as Array<{ actorId: string; input: Record<string, unknown> }>,
  uploads: [] as string[],
}));

vi.mock("apify-client", () => {
  class ApifyClient {
    actor(actorId: string) {
      return {
        call: async (input: Record<string, unknown>) => {
          fake.calls.push({ actorId, input });
          return { defaultDatasetId: "ds-ig", status: "SUCCEEDED" };
        },
      };
    }
    dataset() {
      return { listItems: async () => ({ items: fake.items }) };
    }
  }
  return { ApifyClient };
});

vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    storage: {
      from: () => ({
        upload: async (path: string) => {
          fake.uploads.push(path);
          return { error: null };
        },
        createSignedUrl: async () => ({ data: { signedUrl: "https://proj.supabase.co/signed.mp4" }, error: null }),
        remove: async () => ({ error: null }),
      }),
    },
  }),
}));

import { resolveAndRehost } from "../resolve-and-rehost";
import { IG_REEL_ACTOR } from "@/lib/scraping/instagram";
import { IngestError } from "@/lib/scraping/types";

const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";

beforeEach(() => {
  vi.stubEnv("APIFY_TOKEN", "apify_api_test_token");
  fake.items = probe.run2_single_reel.items;
  fake.calls.length = 0;
  fake.uploads.length = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("resolveAndRehost — an Instagram reel", () => {
  it("is read by the reel actor, downloaded from Instagram's CDN with no Apify token, and re-hosted at the temp path", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("mp4-bytes", { status: 200 }));

    const result = await resolveAndRehost(REEL, "req-ig");

    expect(fake.calls).toEqual([{ actorId: IG_REEL_ACTOR, input: { username: [REEL], resultsLimit: 1 } }]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [target, init] = fetchSpy.mock.calls[0]!;
    expect(new URL(String(target)).hostname).toBe("scontent-fra3-1.cdninstagram.com");
    expect(new Headers((init as RequestInit | undefined)?.headers).get("authorization")).toBeNull();
    expect(fake.uploads).toEqual(["remix-temp/req-ig.mp4"]);
    expect(result).toMatchObject({ signedUrl: "https://proj.supabase.co/signed.mp4", handle: "zachking", sourceUrl: REEL });
  });

  it("a photo post is no_media_url: nothing is downloaded or uploaded", async () => {
    fake.items = [{ ...(probe.run2_single_reel.items[0] as Record<string, unknown>), type: "Image" }];
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    const err = await resolveAndRehost(REEL, "req-photo").then(
      () => null,
      (e: unknown) => e,
    );

    expect(err).toBeInstanceOf(IngestError);
    expect((err as IngestError).kind).toBe("no_media_url");
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(fake.uploads).toEqual([]);
  });
});
```

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/remix/__tests__/resolve-and-rehost.instagram.test.ts`
Expected: PASS (PR1 built this path; the test pins it for Remix). If `fetchVideoMedia` passes the URL as a `Request`
object rather than a string, read the host from `(target as Request).url` instead and say so in the report. If it FAILS
for another reason, stop and report: that is a PR1 defect, not something to patch around here.

- [ ] **Step 6: Say "source", not "TikTok", in `resolve-and-rehost.ts`**

No behaviour change. Rename the first parameter `tiktokUrl` → `sourceUrl` everywhere in the file (signature, the
`resolver.resolveVideoUrl(...)` call, the three `IngestError(...)` calls). Update the comments: the usage example
(`resolveAndRehost(tiktokUrl, requestId)` → `resolveAndRehost(sourceUrl, requestId)`); the `coverUrl` doc "An ephemeral
TikTok-CDN image" → "An ephemeral image on the platform's CDN"; the `handle` doc "(resolveVideoUrl → clockworks
`authorMeta.name`, `playCount`, `webVideoUrl`)" → "(resolveVideoUrl: clockworks' author and play count on TikTok, the reel
actor's owner and plays on Instagram)"; the function doc "Resolves a TikTok URL" → "Resolves a TikTok or Instagram video
link", "with the Apify token (token NEVER leaves server)" → "(the Apify token goes to Apify hosts only,
fetch-video-media.ts)", and `@param tiktokUrl - The TikTok URL to resolve and re-host` →
`@param sourceUrl - The TikTok or Instagram video link to resolve and re-host`.
Then `grep -n tiktok src/lib/engine/remix/resolve-and-rehost.ts` may print only line 4 ("inline tiktok_url hop", history).

- [ ] **Step 7: Run and commit**

Run:
```bash
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/engine/remix src/lib/tools/runners src/app/api/tools/remix src/lib/engine/__tests__/platform-prompts.test.ts
node node_modules/typescript/bin/tsc --noEmit -p .
```
Expected: all PASS, tsc exit 0.

```bash
git add src/lib/tools/runners/remix-runner.ts src/lib/tools/runners/__tests__/remix-runner.test.ts src/lib/engine/remix/resolve-and-rehost.ts src/lib/engine/remix/__tests__/resolve-and-rehost.instagram.test.ts
git commit -m "feat(remix): omni reads an Instagram source as an Instagram Reel; the reel fetch pinned through the real resolver

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Discover offers Remix on Instagram reels, and Home's composer runs it

**Files:**
- Modify: `src/lib/discover-next/remix.ts` (whole file, 37 lines)
- Modify: `src/components/discover-next/video-screen.tsx:18,366-369`
- Modify: `src/lib/discover-next/discover-words.ts:81`
- Modify: `src/components/app/home/composer.tsx:3472-3480` (comment only)
- Test: `src/lib/discover-next/__tests__/remix.test.ts`, `src/lib/discover-next/__tests__/discover-words.test.ts:101`,
  `src/components/discover-next/__tests__/video-next.test.tsx`, `src/components/app/home/__tests__/composer-remix-from.flag-on.test.tsx:157-163`

**Interfaces:**
- Consumes: `parseVideoLink` (`src/lib/platform/video-link.ts`).
- Produces (`src/lib/discover-next/remix.ts`):
  - `REMIX_PLATFORMS: ReadonlySet<string>` = `{"tiktok", "instagram"}`
  - `remixReadsPlatform(platform: string | null | undefined): boolean` — the platform (any case, trimmed) is in `REMIX_PLATFORMS`
  - `remixOffered(platform, videoUrl): boolean` — `remixReadsPlatform(platform)` AND `parseVideoLink(videoUrl)?.platform` equals that platform
  - `testOffered`, `REMIX_BRIEF_MAX` unchanged.
  Callers that pick these up with no change of their own: `composer.tsx:3489` (`REMIX_PLATFORMS.has(request.platform)`),
  `pulled-sheet.tsx:64`, `outlier-picks.ts:90`.

- [ ] **Step 1: Write the failing pure tests**

In `src/lib/discover-next/__tests__/remix.test.ts` replace the `describe("REMIX_PLATFORMS", …)` and
`describe("remixOffered", …)` blocks with:

```ts
describe("REMIX_PLATFORMS", () => {
  it("holds TikTok and Instagram: the remix route reads each with its own scraper (spec 2026-12-07 §3 PR2)", () => {
    expect([...REMIX_PLATFORMS]).toEqual(["tiktok", "instagram"]);
  });

  it("remixReadsPlatform: in any case, YouTube and others not", () => {
    expect(remixReadsPlatform("TikTok")).toBe(true);
    expect(remixReadsPlatform(" instagram ")).toBe(true);
    expect(remixReadsPlatform("youtube")).toBe(false);
    expect(remixReadsPlatform(null)).toBe(false);
  });
});

describe("remixOffered", () => {
  it("a TikTok video with its TikTok link", () => {
    expect(remixOffered("tiktok", "https://www.tiktok.com/@jay.makes/video/7301234567890123456")).toBe(true);
    expect(remixOffered("TikTok", " https://vm.tiktok.com/ZMabc123/ ")).toBe(true);
  });

  it("an Instagram reel with its Instagram link (the library's 333 are all /reel/)", () => {
    expect(remixOffered("instagram", "https://www.instagram.com/reel/DgkqUK1xkF0/")).toBe(true);
    expect(remixOffered("Instagram", "https://www.instagram.com/p/DgkqUK1xkF0/")).toBe(true);
  });

  it("a link of another platform than the video's: not offered (it would remix another video)", () => {
    expect(remixOffered("instagram", "https://www.tiktok.com/@jay.makes/video/7301234567890123456")).toBe(false);
    expect(remixOffered("tiktok", "https://www.instagram.com/reel/DgkqUK1xkF0/")).toBe(false);
  });

  it("YouTube and others: not offered", () => {
    expect(remixOffered("youtube", "https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe(false);
    expect(remixOffered("vimeo", "https://vimeo.com/1")).toBe(false);
    expect(remixOffered(null, "https://www.tiktok.com/@jay.makes/video/7301234567890123456")).toBe(false);
  });

  it("no link the route reads: not offered", () => {
    expect(remixOffered("tiktok", null)).toBe(false);
    expect(remixOffered("tiktok", "")).toBe(false);
    expect(remixOffered("tiktok", "javascript:alert(1)")).toBe(false);
    expect(remixOffered("tiktok", "not a link")).toBe(false);
    expect(remixOffered("tiktok", "https://www.tiktok.com/@jay.makes")).toBe(false);
  });
});
```

and add `remixReadsPlatform` to the import from `"../remix"`.

In `src/lib/discover-next/__tests__/discover-words.test.ts:101` change the expected `remixLimit` to
`"Remix works with TikTok and Instagram videos for now."`.

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/discover-next`
Expected: FAIL (set is `["tiktok"]`, `remixReadsPlatform` does not exist, Instagram not offered, the words).

- [ ] **Step 2: `remix.ts`**

Replace the top of `src/lib/discover-next/remix.ts` (the imports through `remixOffered`, lines 1-20) with:

```ts
/**
 * Remix and "Test on my viewers": where each is offered. Pure.
 */

import { parseVideoLink } from "@/lib/platform/video-link";

/**
 * The platforms a library video may be remixed from: TikTok and Instagram (spec 2026-12-07 §3 PR2). The
 * remix route reads the source with the scraper of the link's own platform (`resolveVideoUrl` dispatches:
 * TikTok → clockworks, Instagram → the reel actor) and refuses any other link (`parseVideoLink`). YouTube
 * stays out. The route's `platform` is the run's target, for the audience, not the source's.
 */
export const REMIX_PLATFORMS: ReadonlySet<string> = new Set(["tiktok", "instagram"]);

/** Is this (stored, any case) platform one Remix reads? */
export function remixReadsPlatform(platform: string | null | undefined): boolean {
  return REMIX_PLATFORMS.has((platform ?? "").trim().toLowerCase());
}

/** Remix is offered on a video of such a platform whose link the remix route reads: a TikTok or Instagram
 *  video link of the video's own platform (`parseVideoLink`, the route's gate), as `testOffered` below. */
export function remixOffered(platform: string | null | undefined, videoUrl: string | null | undefined): boolean {
  const link = parseVideoLink((videoUrl ?? "").trim());
  return remixReadsPlatform(platform) && link !== null && link.platform === (platform ?? "").trim().toLowerCase();
}
```

In the `testOffered` doc comment, replace "Remix stays TikTok-only (REMIX_PLATFORMS)." with "Remix reads the same two (REMIX_PLATFORMS)."
`webAddress` is no longer imported here; `video-screen.tsx` imports its own.

In `src/lib/discover-next/discover-words.ts:81`: `remixLimit: "Remix works with TikTok and Instagram videos for now.",`

- [ ] **Step 3: The quiet line only for a platform Remix does not read**

In `src/components/discover-next/video-screen.tsx`, add `remixReadsPlatform` to the import on line 18
(`import { remixOffered, remixReadsPlatform, testOffered } from "@/lib/discover-next/remix";`) and replace lines 367-369:

```ts
  // A video with an original link on a platform Remix does not read (YouTube, another): one quiet line where
  // the button would be, so the missing button is explained. No link at all, or a TikTok or Instagram video
  // whose link the route cannot read: nothing there.
  const remixLimited = !remixReadsPlatform(video.platform) && webAddress(video.videoUrl) !== null;
```

- [ ] **Step 4: The screen and hand-off tests**

In `src/components/discover-next/__tests__/video-next.test.tsx`:

1. Line 153: `const REMIX_LIMIT = "Remix works with TikTok and Instagram videos for now.";` and add below it
   `const IG_REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";`.
2. Replace the test at line ~510 (`"a platform Remix does not work on (Instagram, YouTube: …)"`) with:

```ts
  it("a platform Remix does not read (YouTube, another): one quiet line in its place, no button; Save and the watch link stay", () => {
    for (const platform of ["youtube", "vimeo"]) {
      const view = renderVideo({ video: { ...VIDEO, platform } });
      expect(mainButton(), platform).toBeNull();
      expect(screen.getByText(REMIX_LIMIT), platform).toBeInTheDocument();
      expect(saveButton(), platform).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /^Watch/ }), platform).toBeInTheDocument();
      view.unmount();
    }
  });

  it("an Instagram reel: the button, and no line (spec 2026-12-07 §3 PR2)", () => {
    renderVideo({ video: { ...VIDEO, platform: "instagram", videoUrl: IG_REEL } });
    expect(mainButton()).toBeInTheDocument();
    expect(screen.queryByText(REMIX_LIMIT)).toBeNull();
  });

  it("an Instagram reel's Remix leaves the reel, its platform and the brief for a new chat", async () => {
    renderVideo({ video: { ...VIDEO, platform: "instagram", videoUrl: IG_REEL } });
    await openRemix();
    fireEvent.click(screen.getByRole("button", { name: "Remix" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/home"));
    expect(takeRemixFrom()).toEqual({ url: IG_REEL, platform: "instagram", brief: null });
  });
```

3. Replace `"a link Test cannot read (not TikTok's own): Remix alone, the ink button as before"` (line ~545) with:

```ts
  it("a link neither can read (not a TikTok video link): no Test, no Remix, and no line", () => {
    renderVideo({ video: { ...VIDEO, videoUrl: "https://videos.example/nia.cooks/1" } });
    expect(testButton()).toBeNull();
    expect(mainButton()).toBeNull();
    expect(screen.queryByText(REMIX_LIMIT)).toBeNull();
  });
```

4. Replace `"another platform: no Test either"` (line ~557) with:

```ts
  it("an Instagram reel: Test on my viewers first, the ink button, and Remix this second", () => {
    renderVideo({ video: { ...VIDEO, platform: "instagram", videoUrl: IG_REEL } });
    const test = testButton()!;
    const remix = mainButton()!;
    expect(test.compareDocumentPosition(remix) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(isInk(test)).toBe(true);
    expect(isInk(remix)).toBe(false);
  });

  it("YouTube: neither action", () => {
    renderVideo({ video: { ...VIDEO, platform: "youtube", videoUrl: "https://www.youtube.com/shorts/dQw4w9WgXcQ" } });
    expect(testButton()).toBeNull();
    expect(mainButton()).toBeNull();
  });
```

(`openRemix`, `router`, `takeRemixFrom`, `testButton`, `isInk` already exist in this file; if `testButton`/`isInk` are
scoped to their `describe`, put the two new tests of item 4 inside that same `describe`.)

In `src/components/app/home/__tests__/composer-remix-from.flag-on.test.tsx` replace the test at lines 157-163 with:

```ts
  it("an Instagram reel left by Discover: ONE remix request with the reel's link (spec 2026-12-07 §3 PR2)", async () => {
    const reel = "https://www.instagram.com/reel/DgkqUK1xkF0/";
    leaveRemixFrom({ url: reel, platform: "instagram" });
    await land(<Composer />);
    await waitFor(() => expect(remixRequests()).toHaveLength(1));
    await settle(150);
    expect(remixRequests()).toHaveLength(1);
    // The source is the reel; `platform` stays the composer's run target, as for a TikTok remix.
    expect(remixRequests()[0]!.body).toMatchObject({ url: reel, platform: "tiktok" });
    expect(takeRemixFrom()).toBeNull();
  });

  it("a video of a platform Remix does not read (a YouTube link): taken, nothing sent", async () => {
    leaveRemixFrom({ url: "https://www.youtube.com/shorts/dQw4w9WgXcQ", platform: "youtube" });
    await land(<Composer />);
    await settle(150);
    expect(remixRequests()).toEqual([]);
    expect(takeRemixFrom()).toBeNull();
  });
```

In `src/components/app/home/composer.tsx`, in the comment block above `remixFromRef` (lines ~3472-3480), replace
"A video the engine cannot read (it fetches TikTok links only) runs nothing." with "A video of a platform Remix does not
read (`REMIX_PLATFORMS`: TikTok and Instagram) runs nothing."

- [ ] **Step 5: Run everything that reads `remixOffered` / `REMIX_PLATFORMS`**

Run:
```bash
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/discover-next src/components/discover-next src/components/app/home/__tests__/composer-remix-from.flag-on.test.tsx src/components/app/home/__tests__/composer-remix-from.flag-off.test.tsx src/lib/surfaces src/app/api/surfaces
node node_modules/typescript/bin/tsc --noEmit -p .
```
Expected: all PASS. `src/lib/surfaces/__tests__/outlier-picks.test.ts` must still pass here: its Instagram cases use
`/reel/x` (not a shortcode) or a TikTok link on an `instagram` row, and `remixOffered` now refuses both. If it fails,
report it; Task 5 owns that file.

- [ ] **Step 6: Commit**

```bash
git add src/lib/discover-next src/components/discover-next src/components/app/home/composer.tsx src/components/app/home/__tests__/composer-remix-from.flag-on.test.tsx
git commit -m "feat(discover): Remix on the library's Instagram reels; the composer runs Discover's hand-off for them

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Chat and the field say TikTok or Instagram; Remix's prefill is a video link

**Files:**
- Modify: `src/lib/tools/skill-capabilities.ts:66-79,97-109`
- Modify: `src/lib/tools/chat-agent-loop.ts:124-127` (comment)
- Modify: `src/components/thread-next/field-copy.ts:20`
- Modify: `src/components/home-next/skill-chips.tsx:148-149`
- Modify: `src/components/app/home/composer.tsx:292,4966,5206`
- Test: `src/lib/tools/__tests__/chat-agent-loop.test.ts:597-628`, `src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx:814`

**Interfaces:**
- Consumes: the `"video-url"` prefill shape, already validated by `parseVideoLink` in `resolvePrefill` (`chat-agent-loop.ts:129-145`).
- Produces: `SKILL_CAPABILITIES.remix` = `{ kind: "link", label: "Paste a TikTok or Instagram video link and I'll adapt it for your audience.", prefill: "video-url", when: "… Remix reads TikTok and Instagram video links (not YouTube) — pass the link as \`value\` when they already gave one, otherwise omit it and the field asks" }`. New-look Remix placeholder `"Paste a TikTok or Instagram link"`.

- [ ] **Step 1: Failing tests**

In `src/lib/tools/__tests__/chat-agent-loop.test.ts`, replace the test `"request_input(remix) carries a pasted link through as the field's prefill"` (line ~601) with:

```ts
  it("the request_input tool tells the model Remix reads TikTok and Instagram links", () => {
    expect(REQUEST_INPUT_TOOL.function.description).toContain("Remix reads TikTok and Instagram video links (not YouTube)");
  });

  it("request_input(remix) carries a pasted Instagram reel through as the field's prefill", async () => {
    const stream = mockStream([
      [
        toolName(0, "c1", "request_input"),
        toolArgs(0, '{"action": "remix", "value": "https://www.instagram.com/reel/DgkqUK1xkF0/"}'),
      ],
      [textChunk("Adapting that one.")],
    ]);

    const res = await runChatAgentStream(baseInput(), DEPS(stream, { skills: [mkSkill("generate_ideas")] }));

    // Remix's field takes what its route reads: a TikTok or Instagram video link (parseVideoLink).
    expect(res.uiBlocks[0]).toMatchObject({
      type: "input-request",
      props: { kind: "link", action: "remix", prefill: "https://www.instagram.com/reel/DgkqUK1xkF0/" },
    });
  });

  it("request_input(remix) DROPS a link its route would refuse (YouTube)", async () => {
    const stream = mockStream([
      [toolName(0, "c1", "request_input"), toolArgs(0, '{"action": "remix", "value": "https://www.youtube.com/shorts/dQw4w9WgXcQ"}')],
      [textChunk("Paste the link.")],
    ]);

    const res = await runChatAgentStream(baseInput(), DEPS(stream, { skills: [mkSkill("generate_ideas")] }));

    expect((res.uiBlocks[0] as { props: { prefill?: string } }).props.prefill).toBeUndefined();
  });
```

(keep the existing `"request_input(remix) DROPS a prefill that is not a URL"` test.)

In `src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx:814`: `["Remix", "Paste a TikTok or Instagram link"],`.

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/chat-agent-loop.test.ts src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx`
Expected: FAIL on the description, the YouTube prefill (kept today: `"url"` shape) and the placeholder.

- [ ] **Step 2: The capability**

In `src/lib/tools/skill-capabilities.ts`, replace the `"url"` and `"video-url"` bullets of the `prefill` doc (lines 69-72) with:

```ts
   *   "url"        — any http(s) URL. Still accepted as a shape; no capability declares it now (Remix
   *                  took it while its route was wider than any shape; it now reads "video-url").
   *   "video-url"  — a TikTok or Instagram video link (parseVideoLink): what /test's field accepts and
   *                  what Remix's route reads.
```

and the last sentence of that doc block ("(Remix's "url" is looser than its route: a non-TikTok link can still be
seeded, and costs a tap and the refusal above, never a run.)") with "(Remix's field takes exactly what its route reads.)".

Replace the `remix` entry (lines 97-109) with:

```ts
  remix: {
    kind: "link",
    label: "Paste a TikTok or Instagram video link and I'll adapt it for your audience.",
    cardAction: "Adapt a video →",
    placeholder: "https://…",
    // A creator who PASTED a link and asked to remix it should not have to paste it again — the
    // field opens holding the link they already gave, one tap from running. Only a link the route
    // reads (parseVideoLink): anything else is dropped and the field asks.
    prefill: "video-url",
    when:
      "the creator wants to REMIX / adapt / recreate a specific trending or competitor video. " +
      "Remix reads TikTok and Instagram video links (not YouTube) — " +
      "pass the link as `value` when they already gave one, otherwise omit it and the field asks",
  },
```

In `src/lib/tools/chat-agent-loop.ts` (lines ~124-127) replace the comment sentence with:

```ts
 * twice: `remix` and `test` are seeded with a TikTok or Instagram video link only (parseVideoLink, the
 * parser both routes gate with, so client, loop and route can't disagree).
```

- [ ] **Step 3: The field's words**

- `src/components/thread-next/field-copy.ts:20`: `remix: "Paste a TikTok or Instagram link",`
- `src/components/home-next/skill-chips.tsx:148-149`:
  `test: "Or paste a TikTok or Instagram link below.",` and `remix: "Or paste a TikTok or Instagram link below.",`
- `src/components/app/home/composer.tsx:292`:
  `remix: "Paste a TikTok or Instagram URL — I'll decode why it worked, then rebuild it as yours…",`
- `src/components/app/home/composer.tsx:4966` and `:5206`: `"Paste a TikTok or Instagram URL to decode and remix"`

Then `grep -rn "skill-chips" src --include=*.test.tsx -l`: if a test file covers `HINT_BY_SKILL`, add an assertion that
the remix and test hints read `"Or paste a TikTok or Instagram link below."`; if none does, say so in the report.

- [ ] **Step 4: Run and commit**

Run:
```bash
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools src/components/app/home src/components/home-next src/components/thread-next src/components/thread src/app/api/tools/chat
node node_modules/typescript/bin/tsc --noEmit -p .
```
Expected: all PASS, tsc exit 0. (The placeholder's one-line fit on a 393 phone is checked in the browser, Task 7 Step 5.)

```bash
git add src/lib/tools/skill-capabilities.ts src/lib/tools/chat-agent-loop.ts src/lib/tools/__tests__/chat-agent-loop.test.ts src/components/thread-next/field-copy.ts src/components/home-next/skill-chips.tsx src/components/app/home/composer.tsx src/components/app/home/__tests__/composer-next-field.flag-on.test.tsx
git commit -m "feat(remix): chat and the field say TikTok or Instagram; Remix's prefill is a video link its route reads

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Home's daily remix row takes Instagram reels (decision D1)

**If D1 = no:** only change the comment above the query in `src/app/api/surfaces/outlier-picks/route.ts:30-31` to
"`// … TikTok only: Home's row stays TikTok (owner 2026-12-08); Remix itself reads TikTok and Instagram.`", change the
reason text `"Instagram (Remix fetches TikTok only)"` in `src/lib/surfaces/__tests__/outlier-picks.test.ts:62` to
`"an Instagram row whose link is not a reel"`, run `src/lib/surfaces src/app/api/surfaces`, commit
`chore(home): the remix row stays TikTok, said where it is read`, and skip the rest of this task.

**Files:**
- Modify: `src/app/api/surfaces/outlier-picks/route.ts:30-36`
- Modify: `src/lib/surfaces/outlier-picks.ts:1-23` (header), `:43` (doc)
- Modify: `src/components/home-next/remix-carousel.tsx:41,216-219,266,279`
- Test: `src/app/api/surfaces/outlier-picks/__tests__/outlier-picks-route.test.ts:20-31,110`, `src/lib/surfaces/__tests__/outlier-picks.test.ts:60-63`, `src/components/home-next/__tests__/remix-carousel.test.tsx`

**Interfaces:**
- Consumes: `REMIX_PLATFORMS`, `remixOffered` (Task 3); `PLATFORM_LABEL`, `type VideoPlatform` (`src/lib/platform/video-link.ts`); `PlatformLogo` (`src/components/brand/platform-logo.tsx`, `platform: "tiktok" | "instagram" | "youtube"`); `CardVideo.platform: string | null` (`src/lib/discover-next/hub-data.ts:25`).
- Produces: `GET /api/surfaces/outlier-picks` reads rows of every `REMIX_PLATFORMS` platform; the preview's link reads "Open on Instagram" with the Instagram logo for an Instagram pick.

- [ ] **Step 1: Failing tests**

`src/lib/surfaces/__tests__/outlier-picks.test.ts`: in the `it.each` of not-pickable rows replace the Instagram row (line 62) with
`["an Instagram row whose link is not a reel", { platform: "instagram", video_url: "https://www.instagram.com/reel/x" }],`
and `["a YouTube row", { platform: "youtube", video_url: "https://www.youtube.com/shorts/dQw4w9WgXcQ" }],`, and add after
the first `it` of `describe("isPickable", …)`:

```ts
  it("an Instagram reel with the same bar (spec 2026-12-07 §3 PR2: Remix reads Instagram)", () => {
    expect(isPickable(row({ platform: "instagram", video_url: "https://www.instagram.com/reel/DgkqUK1xkF0/" }))).toBe(true);
  });
```

`src/app/api/surfaces/outlier-picks/__tests__/outlier-picks-route.test.ts`: the corpus mock's `in` ends the chain
(it returns a bare Promise), and the route will now call `in` twice. Replace the mock's `in` (line ~27) with one that
returns a Promise carrying the chain's methods:

```ts
        in: (col: string, v: unknown) => (
          query.filters.push([col, v]),
          Object.assign(Promise.resolve({ data: corpusRows, error: null }), chain)
        ),
```

and the expectation at line ~110 with:

```ts
      { table: "outlier_teardowns", filters: [["platform", ["tiktok", "instagram"]], ["status", ["extracted", "watched"]]] },
```

`src/components/home-next/__tests__/remix-carousel.test.tsx`: add to `describe("the preview", …)`:

```ts
    it("an Instagram pick links out to Instagram, with Instagram's mark", () => {
      const reel = "https://www.instagram.com/reel/DgkqUK1xkF0/";
      render(
        <RemixCarousel
          drops={[{ contentId: "ig-1", videoUrl: reel, card: card({ id: "ig-1", spokenHook: "Stop meal prepping on Sundays", platform: "instagram", handle: "mealprep.daily", views: 880_000 }) }]}
          status="ready"
          onRemix={vi.fn()}
        />,
      );
      const sheet = open("Stop meal prepping on Sundays");
      const original = within(sheet).getByRole("link", { name: /Open on Instagram/ });
      expect(original).toHaveAttribute("href", reel);
      expect(within(sheet).queryByRole("link", { name: /Open on TikTok/ })).toBeNull();
    });
```

(If the drop shape or `card(...)` helper in that file needs more fields to render the preview, copy them from the
file's own `DROPS[0]`; say so in the report.)

Run: `NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/surfaces src/app/api/surfaces src/components/home-next/__tests__/remix-carousel.test.tsx`
Expected: FAIL on the route filter and "Open on Instagram" (the `isPickable` Instagram case already PASSES after Task 3).

- [ ] **Step 2: The route reads both platforms**

In `src/app/api/surfaces/outlier-picks/route.ts`, add `import { REMIX_PLATFORMS } from "@/lib/discover-next/remix";`
and replace lines 30-36 with:

```ts
  // The rows the corpus reads serve (`match_shared_teardowns`: extracted or watched), of every platform
  // Remix reads (TikTok and Instagram, spec 2026-12-07 §3 PR2).
  const { data, error } = await getCorpusClient()
    .from("outlier_teardowns")
    .select(PICK_COLUMNS)
    .in("platform", [...REMIX_PLATFORMS])
    .in("status", ["extracted", "watched"]);
```

In `src/lib/surfaces/outlier-picks.ts`, in the header replace the paragraph "Only rows Remix can take: the Remix route
fetches the source with the TikTok scraper, so a card is a TikTok video with a link (`remixOffered`)." with "Only rows
Remix can take: a TikTok or Instagram video whose link the Remix route reads (`remixOffered`)." Leave the dated counts in
the header as they are (they are history). At line 43 change the `videoUrl` doc to
`/** The original post: Remix's input, and "Open on TikTok" / "Open on Instagram". */`.

- [ ] **Step 3: The preview says the pick's own platform**

In `src/components/home-next/remix-carousel.tsx`, add `import { PLATFORM_LABEL, type VideoPlatform } from "@/lib/platform/video-link";`.
In `RemixPreview`, after `const handle = handleOf(card.handle);`, add:

```ts
  // The pick's own platform (the row reads TikTok and Instagram): its mark and where its link goes.
  const source: VideoPlatform = (card.platform ?? "").trim().toLowerCase() === "instagram" ? "instagram" : "tiktok";
```

Replace `<PlatformLogo platform="tiktok" size={14} />` with `<PlatformLogo platform={source} size={14} />` and the link
text `Open on TikTok` with `Open on {PLATFORM_LABEL[source]}`. Update the two comments (line 41 "and the original on
TikTok as a link" → "and the original on its platform as a link"; lines 216-219 "the original on TikTok as a link" →
"the original on TikTok or Instagram as a link").

- [ ] **Step 4: Run and commit**

Run:
```bash
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/surfaces src/app/api/surfaces src/components/home-next src/components/app/home
node node_modules/typescript/bin/tsc --noEmit -p .
```
Expected: all PASS, tsc exit 0.

```bash
git add src/app/api/surfaces/outlier-picks src/lib/surfaces src/components/home-next/remix-carousel.tsx src/components/home-next/__tests__/remix-carousel.test.tsx
git commit -m "feat(home): the daily remix row takes Instagram reels; the preview links out to the pick's own platform

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: The Test card's fix search names the run's platform (decision D2 = keep ONLY)

Skip this task entirely if D2 = drop. It changes no row the card cites today (see "Found while planning", 2).

**Files:**
- Modify: `src/lib/tools/test-card.ts:31-36,98-105,176`
- Modify: `src/app/api/analyze/route.ts:702`
- Test: `src/lib/tools/__tests__/test-card.test.ts`

**Interfaces:**
- Consumes: `type VideoPlatform`; the analyze route's `runPlatform` (`analyze/route.ts:725`, resolved before the cache lookup and before any `addCardToRunChat` call).
- Produces: `addTestCardToThread(args: { …; platform?: VideoPlatform | null })`; `export function testRunPlatform(row: unknown, given?: VideoPlatform | null): VideoPlatform`.

- [ ] **Step 1: Failing tests** — in `src/lib/tools/__tests__/test-card.test.ts` add (using the file's `ROW`, `userClient`, `corpusSearch` and the call shape its other tests use for `addTestCardToThread`):

```ts
describe("the fix search names the run's platform", () => {
  it("the analyze route's own platform wins (an Instagram upload)", async () => {
    await addTestCardToThread({ ...ARGS, supabase: userClient(ROW), platform: "instagram" });
    expect(corpusSearch.mock.calls.every((c) => c[1] === "instagram")).toBe(true);
  });
  it("else the source receipt's (a link run on Instagram)", async () => {
    await addTestCardToThread({ ...ARGS, supabase: userClient({ ...ROW, variants: { ...ROW.variants, source: { handle: "chef", platform: "instagram" } } }) });
    expect(corpusSearch.mock.calls.every((c) => c[1] === "instagram")).toBe(true);
  });
  it("else TikTok, as before", async () => {
    await addTestCardToThread({ ...ARGS, supabase: userClient(ROW) });
    expect(corpusSearch.mock.calls.length).toBeGreaterThan(0);
    expect(corpusSearch.mock.calls.every((c) => c[1] === "tiktok")).toBe(true);
  });
});
```

`ARGS` = the `{ userId, analysisId, thread, runNonce }` the file's existing tests pass (name the constant after reading them).
Run the file: FAIL (no `platform` arg; always `"tiktok"`).

- [ ] **Step 2: Implement** — in `test-card.ts` import `type VideoPlatform` from `@/lib/platform/video-link`, add:

```ts
/**
 * The run's platform, for its fix search: the analyze route's own (it resolved it, `resolveRunPlatform`),
 * else the source receipt's (a link run), else TikTok. The reference search reads every platform today
 * (`referenceConfig`: filterPlatform false, owner call 2026-07-17), so this names the run truly and changes
 * no row returned; it is here so a platform-aware read gets the right one.
 */
export function testRunPlatform(row: unknown, given?: VideoPlatform | null): VideoPlatform {
  if (given) return given;
  const p = (row as { variants?: { source?: { platform?: unknown } | null } | null }).variants?.source?.platform;
  return p === "instagram" ? "instagram" : "tiktok";
}
```

add `platform?: VideoPlatform | null;` to `addTestCardToThread`'s args (with a one-line doc: "The run's platform when the
caller resolved it (`/api/analyze`); the seal route has none."), read it in the destructuring, compute
`const runPlatform = testRunPlatform(row, platform);` after the row is read, and pass `runPlatform` instead of `"tiktok"`
at line 176. In `src/app/api/analyze/route.ts:702` add `platform: runPlatform` to the `addTestCardToThread({...})` call
(check with `grep -n "addCardToRunChat(" src/app/api/analyze/route.ts` that every call comes after `const runPlatform`).

- [ ] **Step 3: Run and commit**

```bash
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run src/lib/tools/__tests__/test-card.test.ts src/app/api/analyze src/app/api/tools/test
node node_modules/typescript/bin/tsc --noEmit -p .
git add src/lib/tools/test-card.ts src/lib/tools/__tests__/test-card.test.ts src/app/api/analyze/route.ts
git commit -m "feat(test): the Test card's fix search names the run's platform

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Verify, the paid check, the spec note, the PR

Run by the controller (this session), not a sub-agent, except Step 6's script, which a sub-agent may write.

- [ ] **Step 1: Up to date with main**

```bash
git fetch origin && git rev-list --count HEAD..origin/main
```
If > 0: `git merge --no-edit origin/main` (never rebase: the branch is pushed), re-run Steps 2-4 after.

- [ ] **Step 2: Type check**

Run: `node node_modules/typescript/bin/tsc --noEmit -p .` — Expected: exit 0.

- [ ] **Step 3: The suite, compared to its base**

The base suite was run at `e06e7a6cd` before any change (JSON in the session scratchpad, `baseline.json`): **21,194
tests, 0 failed, 0 failed files** (2026-12-08). Run the branch:

```bash
NODE_OPTIONS=--no-experimental-webstorage node node_modules/vitest/vitest.mjs run --reporter=json --outputFile=<scratchpad>/branch.json
```

(background; ~5-10 min). Compare the failing test names of the two JSONs (`testResults[].assertionResults[]` with
`status === "failed"`, keyed `file › fullName`). Expected: no test fails on the branch that passed at the base. For each
new red test: does it import or render anything this diff touched? If not, re-run it alone (memory
`suite-flakes-scraping-omni`); report both runs.

- [ ] **Step 4: Production build**

```bash
set -a; . ~/virtuna-v1.1/.env.local; set +a; export NEXT_PUBLIC_NEW_LOOK=true
rm -rf .next && node node_modules/next/dist/bin/next build
```
Expected: exit 0. (Run in the background; capture the tail.)

- [ ] **Step 5: Browser check on the prod build — phone 390×844 and desktop 1440×900, one browser context each**

1. `lsof -ti:3017 -sTCP:LISTEN` must print nothing; start `node node_modules/next/dist/bin/next start -p 3017` (env as
   Step 4) in the background.
2. Signed-in state: from trunk (it reads `.env.local` from its cwd): `cd ~/virtuna-v1.1 && node <worktree>/scripts/mint-auth-state.mjs http://localhost:3017`
   (writes trunk `.scratch/auth-state.json`, a real session: never commit it).
3. One Instagram library row's id, read-only:
   `select id from outlier_teardowns where platform = 'instagram' and status in ('extracted','watched') order by views desc nulls last limit 1;`
4. A raw Playwright script in the scratchpad (`animations: 'disabled'`, `caret: 'hide'`, `waitUntil: 'domcontentloaded'`
   plus an explicit wait for the element; memory `screenshot-viewport-must-be-native`), per viewport:
   - `/feed/video/<id>`: the buttons "Test on my viewers" and "Remix this" are present, no element `[data-part="remix-limit"]`;
     screenshot clipped to the actions. **Never press Remix or Test** (each starts a paid run for the e2e account).
   - `/home`: pick the Remix skill; the field's placeholder reads "Paste a TikTok or Instagram link" and fits on ONE line
     at 390 (the textarea's `scrollHeight` ≤ one computed `line-height` + padding, or a hidden span with the same font
     measures ≤ the field's content width); screenshot clipped to the field. If it wraps at 390, change
     `field-copy.ts`'s remix placeholder to "Paste a video link", update `composer-next-field.flag-on.test.tsx:814`,
     commit, re-check.
   - If D1 = yes and today's six (`GET /api/surfaces/outlier-picks`) hold an Instagram pick: open its preview, assert the
     link "Open on Instagram"; screenshot. If no Instagram pick today, say so (the unit test is the proof).
5. Stop the server (`lsof -ti:3017 -sTCP:LISTEN | xargs kill`, after reading `ps` for that pid; memory
   `lsof-port-matches-clients`) the moment the checks end.

- [ ] **Step 6: The paid check — ONE Instagram remix from the library (owner yes first; hard cap 1)**

Create `scripts/instagram-remix-check.ts`:

```ts
/**
 * instagram-remix-check.ts — ONE real Remix of an Instagram reel from the library, through the real runner
 * (spec 2026-12-07 §3 PR2, §5 "PR2 one Instagram remix"). No sign-in, no route, no bill: the runner is called
 * directly with the General audience and no creator profile, as a creator with an empty You would get it.
 *
 * Spends: one Apify reel run (~$0.0036 at the free tier's prices) + one omni read, one decode and one adapt on
 * DashScope. Writes: the temp mp4 (`videos/remix-temp/<requestId>.mp4`, deleted by the runner) and, on success,
 * beat frames (`filmstrips/<blueprintId>/…`) and clips (`clips/<blueprintId>/…`), which this script REMOVES
 * after reporting. No database row is written (the route persists the blueprint; this script does not).
 *
 * Usage (env from trunk, printed nowhere):
 *   set -a; . ~/virtuna-v1.1/.env.local; set +a
 *   node node_modules/tsx/dist/cli.mjs scripts/instagram-remix-check.ts [--id <outlier_teardowns uuid>]
 * Without --id: the most-viewed Instagram row with status extracted/watched.
 */
import { createClient } from "@supabase/supabase-js";
import { runRemixPipeline } from "@/lib/tools/runners/remix-runner";
import { GENERAL_AUDIENCE } from "@/lib/audience/audience-repo";
import { parseVideoLink } from "@/lib/platform/video-link";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}

async function listAll(db: ReturnType<typeof createClient>, bucket: string, prefix: string): Promise<string[]> {
  const out: string[] = [];
  const { data } = await db.storage.from(bucket).list(prefix, { limit: 1000 });
  for (const entry of data ?? []) {
    const path = `${prefix}/${entry.name}`;
    if (entry.id === null) out.push(...(await listAll(db, bucket, path))); // a folder
    else out.push(path);
  }
  return out;
}

async function main(): Promise<void> {
  const idArg = process.argv.indexOf("--id");
  const db = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

  let query = db.from("outlier_teardowns").select("id, video_url, creator_handle, views").eq("platform", "instagram");
  query = idArg > 0 ? query.eq("id", process.argv[idArg + 1]!) : query.in("status", ["extracted", "watched"]).order("views", { ascending: false, nullsFirst: false });
  const { data: rows, error } = await query.limit(1);
  if (error || !rows?.[0]) throw new Error(`no Instagram row: ${error?.message ?? "none"}`);
  const row = rows[0] as { id: string; video_url: string; creator_handle: string | null; views: number | null };
  const link = parseVideoLink(row.video_url);
  if (link?.platform !== "instagram") throw new Error(`row ${row.id} is not an Instagram video link`);
  console.log(`row ${row.id} @${row.creator_handle} views=${row.views} ${link.canonicalUrl}`);

  const requestId = `ig-remix-check-${Date.now()}`;
  const t0 = Date.now();
  const stages: string[] = [];
  const result = await runRemixPipeline({
    url: link.canonicalUrl,
    platform: "tiktok",
    profileRow: null,
    requestId,
    audience: GENERAL_AUDIENCE,
    brief: null,
    onStage: (name, status) => stages.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${name} ${status}`),
    onEvidence: (e) => console.log("evidence", JSON.stringify(e).slice(0, 300)),
  });
  const seconds = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(stages.join("\n"));
  console.log(`error=${result.error ?? "none"} cards=${result.blocks.length} seconds=${seconds}`);
  for (const w of result.warnings) console.log("warning", w);
  for (const b of result.blocks) {
    console.log(`card: "${b.props.adaptedHook}" source=${b.props.proof?.handle ?? "-"} ${b.props.proof?.videoUrl ?? "-"}`);
  }
  const bp = result.blueprint;
  console.log(`blueprint=${bp?.id ?? "none"} beats=${bp?.payload.beats.length ?? 0} clips=${bp?.clipPaths.length ?? 0}`);

  // Leave nothing behind: the temp mp4 must be gone; frames and clips of this blueprint are removed.
  const temp = await db.storage.from("videos").list("remix-temp", { search: requestId });
  console.log(`temp mp4 left: ${(temp.data ?? []).length}`);
  if (bp?.id) {
    for (const bucket of ["filmstrips", "clips"]) {
      const paths = await listAll(db, bucket, bp.id);
      if (paths.length) await db.storage.from(bucket).remove(paths);
      const after = await listAll(db, bucket, bp.id);
      console.log(`${bucket}: removed ${paths.length}, left ${after.length}`);
    }
  }
  const pass =
    !result.error &&
    result.blocks.length > 0 &&
    result.blocks.every((b) => !b.props.proof || b.props.proof.videoUrl === link.canonicalUrl);
  console.log(pass ? "PASS" : "FAIL");
  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
```

Names used, as read on 2026-12-08: card `props.adaptedHook` and `props.proof` (`HookProof`: `handle`, `videoUrl`;
`blocks.ts:536`, `remix-runner.ts:499`); `result.blueprint` = `{ id, payload: SourceBlueprint, script, sourceVideoId,
clipPaths }` (`remix-runner.ts:139-154`); `pin` is optional. If `SourceBlueprint` has no `beats` array, print
`Object.keys(bp.payload)` instead and say so. A dry import check costs nothing: `node node_modules/tsx/dist/cli.mjs -e 'import("./scripts/instagram-remix-check.ts")'` must not
fail on an import (it will fail on the missing env, which is fine). Then, ONLY after the owner's yes, run it once:

```bash
set -a; . ~/virtuna-v1.1/.env.local; set +a
node node_modules/tsx/dist/cli.mjs scripts/instagram-remix-check.ts 2>&1 | tee <scratchpad>/ig-remix-check.log
```

(background; a remix takes ~2-3 min). Pass = exit 0: no error, ≥ 1 card, each card's source receipt is the reel's
canonical link, temp mp4 gone, frames/clips removed (left 0). A `download_failed` or `upstream_limit` is NOT retried:
report it with the log line (host, status). Commit the script:

```bash
git add scripts/instagram-remix-check.ts
git commit -m "test(remix): the one-run Instagram remix check (no sign-in, nothing kept)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 7: The spec says what was found**

In `docs/superpowers/specs/2026-12-07-instagram-parity-design.md` §3 "PR2", under the existing bullets, add:

```markdown
- Found while planning PR2 (2026-12-08): the remix grounding line has been computed and discarded (`void groundingLine`)
  since 2026-06-21, so it grounds nothing; the platform a remix names is omni's perception prompt, which now gets the
  SOURCE's platform (`parseVideoLink` of the source link). The Test card's fix search ignores the platform it is given
  (`filterPlatform: false`, owner call 2026-07-17); <D2: "it now names the run's platform anyway" | "left as is, by
  owner decision">. Home's daily remix row <D1: "reads Instagram reels too" | "stays TikTok, by owner decision">.
  Plan: `docs/superpowers/plans/2026-12-08-instagram-parity-pr2.md`.
```

(write the D1/D2 halves as decided). Commit: `docs(spec): instagram parity PR2 — what planning found`.

- [ ] **Step 8: Open the PR (never merge)**

`git fetch origin && git rev-list --count HEAD..origin/main` → 0 (else Step 1 again). Then
`gh pr create --base main --title "feat: Instagram parity PR2 — Remix and Test on my viewers from Instagram"` with a body:
what changed (per task), the two "found while planning" facts, D1/D2 as decided, tsc / suite-vs-base / build results,
the browser screenshots' findings, the paid check's numbers (row, seconds, cards, stages, cleanup), what is NOT in it
(follow-ups below), and "🤖 Generated with [Claude Code](https://claude.com/claude-code)". Then `ccd_pr` `get_status` /
`bind_pr`, read CI, offer Auto-fix. Never merge without the owner's word.

---

## Spec coverage (§3 PR2)

- Route gate `parseVideoLink` (TikTok incl. vt/m shortlinks, Instagram), copy "Remix works with TikTok and Instagram links." → Task 1
- `resolve-and-rehost.ts` unchanged call, works through the dispatching resolver + `fetchVideoMedia` (probe fixture) → Task 2 Step 5
- Remix grounding reads the SOURCE platform from the source link; request `platform` stays the target → Task 2 (on omni: the grounding line is dead, "Found while planning" 1)
- Discover `REMIX_PLATFORMS` includes Instagram (333 library reels get Remix); composer hand-off accepts them → Task 3
- Test card grounds on the run's platform → Task 6 (D2) — a no-op today, "Found while planning" 2
- `skill-capabilities.ts` tool description + copy say TikTok or Instagram → Task 4 (+ Task 1 for `REMIX_UNSUPPORTED_LINK`)
- "Test on my viewers" for Instagram: shipped in PR1 (`testOffered`, `test-from.ts`); PR2 checks it in the browser on an Instagram library video → Task 7 Step 5, and the hint copy → Task 4
- §5 browser check (Discover Remix / Test on an Instagram video, prod build, 390 + 1440) → Task 7 Step 5
- Paid check: one Instagram remix from the library → Task 7 Step 6

## Follow-ups (not in PR2)

- Remix's resolve errors all read "Couldn't open that link — check it's a public video URL" (`input-request-block.tsx:384`,
  the runner returns `resolve_failed` for every kind): a photo post, the Apify cap (`upstream_limit`) and an Instagram CDN
  refusal (`download_failed`) deserve the §4 sentences, as the Test got in PR1.
- `/api/analyze`'s remix decode mode (`runDecodeStream`) reads Instagram links but frames omni as TikTok.
- The dead `groundingLine` in `remix-runner.ts:210-211` can be deleted (it has grounded nothing since 2026-06-21).
- Dev galleries (`/dev/home`, `/dev/field`) keep TikTok-only copies of the remix field.
- Memory `corpus-is-majority-instagram`: its "every Instagram remix is grounded as TikTok" is stale (update after merge).
