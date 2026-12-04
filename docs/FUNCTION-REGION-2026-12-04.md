# Function region: move Vercel functions from iad1 to dub1? (measured 2026-12-04)

**Recommendation: yes. Add `"regions": ["dub1"]` to `vercel.json`. Check the Upstash Redis region first.**

> **Outcome (2026-12-04): done in #615** (merged as `3022c385`; #613's one-round-trip Library loader
> shipped just before it). API responses carry `x-vercel-id: fra1::dub1::…`. The log query in section 6,
> run on the first traffic after the deploy: function calls now arrive at `DUB`, REST `origin_time` p50
> **29 ms** (p90 73 ms) and auth p50 **25 ms** (p90 37 ms), against `IAD` p50 312 ms and 310 ms in the hour
> before; no `IAD` traffic since. Still open: the Upstash Redis region (not checked), and the cost
> change once the Pro trial ends.

The functions run in `iad1` (Washington, D.C.), Vercel's default. The database, auth and storage
(Supabase project `qyxvxleheckijapurisj`) are in `eu-west-1` (Dublin). Supabase's own logs show that
every call from a production function spends about **0.3 s** in transit, and most routes make several
calls one after another. Moving the functions next to the database removes almost all of that. The other
services the server calls are either neutral to the move or off the hot paths.

No config is changed by this document. Merging a `vercel.json` change deploys to production (~4 min).

## 1. What was measured

### Every Supabase call from a production function costs ~0.3 s of transit

Source: Supabase API (edge) logs, 2026-12-03 20:25 → 2026-12-04 17:30 UTC, requests from server code (no
browser user agents), grouped by the Cloudflare location the request entered at.

- **`origin_time`**: Cloudflare's time to the database and back.
- **Supabase processing**: `x-envoy-upstream-service-time`, Supabase's own processing time.

| Entered at | Who that is | API | Requests | `origin_time` p50 / p90 | Supabase processing p50 | ≈ network |
|---|---|---|---|---|---|---|
| **IAD** | prod functions (iad1) | REST | 3,144 | **316 / 452 ms** | 11 ms | **~305 ms** |
| **IAD** | prod functions (iad1) | auth | 1,334 | **312 / 383 ms** | 5 ms | **~307 ms** |
| **IAD** | prod functions (iad1) | storage | 62 | 272 / 538 ms | — | — |
| FRA | the proxy (`src/proxy.ts`), run near the visitor | REST | 1,052 | 87 / 155 ms | 4 ms | ~83 ms |
| FRA | the proxy | auth | 1,250 | 90 / 126 ms | 4 ms | ~86 ms |
| ZRH | local and dev machines | REST | 4,176 | 41 / 127 ms | 6 ms | ~35 ms |
| ZRH | local and dev machines | auth | 1,625 | 38 / 103 ms | 4 ms | ~34 ms |

Every table read from IAD shows the same ~310 ms: `threads`, `messages`, `user_subscriptions`,
`creator_profiles`, `audiences`, `user_settings`, the `credits_used_since` RPC, and the rest.
`GET /auth/v1/user` (`getUser()`) alone ran 1,304 times from IAD in the window.

These figures also explain the speeds seen in the browser:

- **Sidebar list** (`/api/threads/list`): 2–3 calls in a row ≈ 0.6–0.9 s. Measured: 0.6 s.
- **Library first page** before PR #613: 4 calls in a row ≈ 1.26 s. Measured: 1.4 s warm.

### European visitors also cross the Atlantic before the first database call

| Request from here, through Vercel's `fra1` edge | TTFB |
|---|---|
| Static file served from the edge cache (`/favicon.ico`) | ~76 ms |
| Function in iad1 that does no database work (`/api/threads/library` signed out → 401) | 0.21–0.37 s |

### Where visitors are

Web Analytics isn't enabled, so this is indirect. The proxy runs at the edge location nearest the visitor,
and all of its production Supabase traffic in the window entered at FRA. The visitors are in Europe.

## 2. What it means per route

Each call made in a row saves about 316 − 40 ≈ **275 ms**, using the Zurich-entered traffic as the stand-in
for Dublin → Dublin. These are estimates, not measurements.

| Route / moment | Supabase calls in a row (from the code) | Now (iad1) | After (dub1, est.) |
|---|---|---|---|
| Any signed-in page render: `(app)/layout.tsx` `getUser()` | 1 + the page's own reads | ≥ 0.31 s | ≥ 0.04 s |
| Library first page, after PR #613 | 3 (auth, chats + what they hold, runs) | ≈ 0.95 s | ≈ 0.12 s |
| Sidebar list | 2–3 | ≈ 0.6–0.9 s | ≈ 0.1 s |
| Chat turn, before the response stream opens (`src/app/api/tools/chat/route.ts` 309–458) | at least 7: auth, profile, open thread, audience, messages, user-turn insert, title; the credit gate's reads follow | ≥ 2.2 s | ≈ 0.3 s |
| Browser → function leg for European visitors | 1 hop per request | ~0.13–0.29 s | ~0.02 s + function overhead |

The chat row is the one users feel most: it's time before the model is even called.

## 3. The other services the server calls

| Service | Used for | Where it runs | Effect of dub1 |
|---|---|---|---|
| Supabase (DB, auth, storage) | every route | eu-west-1, Dublin | **large gain**, ~275 ms per call |
| DashScope international (`dashscope-intl.aliyuncs.com`). Every LLM call goes here, including `src/lib/ai/gemini.ts` and `deepseek.ts` | chat, analysis, tools | Singapore (Alibaba 47.236.x / 47.245.x; ~210 ms TCP connect from Zurich) | ~neutral. Dublin and Virginia are about equally far from Singapore. Not measured from either region |
| Upstash Redis (`src/lib/http/rate-limit.ts`) | one rate-limit check per tool request (`/api/tools/*`, `/api/posted*`, `/api/earn*`) | **unknown**: check the Upstash console | If it's in the US, each tool request gains a transatlantic round trip. Then create the database in eu-west-1 (the free tier is enough) and swap the two env vars |
| Apify (`api.apify.com`) | sourcing, scraping, media fetch, webhooks | US | +~75 ms per API call, on flows that wait on actor runs anyway. Media bytes cross the Atlantic once either way (Apify → function → Supabase storage) |
| Whop (`api.whop.com`) | checkout, webhooks, settings plan state, nightly `sync-whop` cron | US | +~75 ms on settings and checkout only. Not on a hot path |
| TikTok / Instagram / YouTube CDNs | media fetch | global CDNs | neutral |
| Sentry | error reporting | per DSN | asynchronous, neutral |

## 4. Cost and plan

- **Unit price.** Fluid compute in dub1 costs 31% more per unit than iad1:

  | | dub1 | iad1 |
  |---|---|---|
  | Active CPU (per hour) | $0.168 | $0.128 |
  | Provisioned memory (per GB-hour) | $0.0139 | $0.0106 |

- **Wall time.** Memory is billed while a function waits on I/O. Database-bound routes get much shorter,
  which pays back part of the higher unit price. LLM-bound routes spend most of their time waiting on
  Singapore and won't get shorter.
- **The net bill change is not measured.** The billing API returned no plan data for this team. Compare the
  Usage tab for the week before and after.
- **Plan.** A single region works on every plan (Hobby can pick any one region; Pro can deploy to several).
  Several regions aren't needed here: the database lives in one place.

## 5. How to switch

1. **Recommended: `vercel.json`.** Add `"regions": ["dub1"]`. It's one line, reviewable and revertable, and
   it overrides the dashboard setting. It covers every function, including `src/app/api/analyze/route.ts`
   (whose `functions` entry sets only duration and memory) and the crons.
2. **Alternative: the dashboard.** Project → Settings → Functions → Function Region. It works, but leaves no
   trace in git.
3. **Not worth it here: per route.** `export const preferredRegion = "dub1"` or `functions` overrides. Almost
   every route reads Supabase, so there's nothing to keep in iad1.

Rollback is reverting the line (one deploy).

## 6. Verify after the switch

1. `curl -sI https://attilalabs.com/api/threads/library | grep x-vercel-id` should show `fra1::dub1::…`
   (today it shows `fra1::iad1::…`).
2. Re-run the log query below. Function traffic should now enter at a Dublin location (`DUB`) with an
   `origin_time` p50 around 30–50 ms, and IAD should disappear.
3. Re-time the Library page (1.4 s warm before PR #613) and the first token of a chat turn.

```sql
-- Supabase → Logs (or the MCP query_logs tool); default window: the last 24 h
select log_attributes['request.cf.colo'] as colo,
  multiIf(log_attributes['request.path'] like '/rest/%', 'rest',
          log_attributes['request.path'] like '/auth/%', 'auth',
          log_attributes['request.path'] like '/storage/%', 'storage', 'other') as api,
  count() as n,
  round(quantile(0.5)(toFloat64OrZero(log_attributes['response.origin_time']))) as origin_p50,
  round(quantile(0.9)(toFloat64OrZero(log_attributes['response.origin_time']))) as origin_p90,
  round(quantile(0.5)(toFloat64OrNull(log_attributes['response.headers.x_envoy_upstream_service_time']))) as service_p50
from logs
where source = 'edge_logs' and log_attributes['request.headers.user_agent'] not like '%Mozilla%'
group by colo, api order by n desc
```

## 7. What this did not measure

- **Latency from dub1 itself.** There's no way to run code there before switching. The ~35–40 ms comes from
  Zurich-entered traffic, standing in for Dublin → Dublin.
- **DashScope and Apify round trips from iad1 or dub1.** They were timed only from Zurich.
- **The Upstash region.**
- **Why a call from iad1 costs ~305 ms** instead of one ~75 ms transatlantic round trip. That fits a fresh
  connection from Cloudflare's IAD location to the Dublin origin on each request, but it's not verified.
  It doesn't change the recommendation either way.
