# Handoff — engine program (2026-12-10)

Read this, then the project memory file `proven-video-engine-2026-12-10.md` (owner rulings, verbatim).
Worktree `~/virtuna-engine-v2`, branch `claude/engine-part2` (cut from main `e596fc184`, the 1a-ii squash merge). `.env.local` is
present there (the owner copied it); never open, print or copy it.

## The program (owner-approved 2026-12-10)

| Part | What | Spec | State |
|---|---|---|---|
| 1a-i | Model registry, guard, cache metering, retry, dead Gemini/DeepSeek removed | `docs/superpowers/specs/2026-12-10-three-models-design.md` | **MERGED + LIVE** (#736, `e4c1d6f7d`) |
| 1a-ii | Group A moves to the three models, explicit thinking flags | same, §3.3 Group A; plan `docs/superpowers/plans/2026-12-10-part1a-ii-group-a-moves.md` | **MERGED** (#739 squash, `e596fc184`, 2026-12-10 16:29 UTC; prod deploy check owed) — 10 of 12 roles on 3.8-flash; `chat.anonymous` + `grounding.extract` held on 3.7-flash; report `docs/engine/GROUP-A-MOVE-REPORT.md` |
| 2 | Router owns skill choice, Claude-style ask-back panel, Apify tools (free plan, capped) | `…-router-askback-tools-design.md` | **NEXT — write the plan** |
| 3 | Lock maps, pick by transferability, Qwen writes + code measures the copy | `…-proven-video-engine-design.md` | after 2 |
| 4 | Chat proof on every claim + CHAT v2 prompt | same | after 3 |
| 1b | Group B (scoring) moves, one owner-approved 5-input sample per group | three-models §3.3 Group B | beside 3 |
| 5 | Memory across chats | own spec, not written | after 4 |

Only models allowed: `qwen4-max`, `qwen3.8-flash`, `qwen3.8-omni-flash` (+ `text-embedding-v3`, + `qwen3-asr-flash`
until its 5-reel test). Everything is named in `src/lib/engine/qwen/roles.ts`; `MODEL-POLICY.md` explains the
`QWEN_ROLE_<ROLE>` override.

## Part 1a-ii outcome (2026-12-10) — merged, owner rulings applied

Report: `docs/engine/GROUP-A-MOVE-REPORT.md`. Owner (12-10): "go with your recommendation" →
1. **Merged** as a squash (#739, `e596fc184`).
2. **`chat.anonymous` stays on `qwen3.7-flash` for now**: there are no real users yet. It moves to `qwen3.8-flash` inside Part 4,
   with an anonymous "answer in prose, never lists" directive, and must be re-measured with the 5 strategy asks and
   `scripts/live-chat-anon.mjs`. Today's 3.8-flash lists get blanked by the guard (11 holes in 5 answers).
3. **Persona chat stays closed to anonymous visitors.** Follow-up (small, before real funnel traffic): run the artefact
   guard inside the persona path (`runChatPipeline`), so visitors keep the viewer's voice; then let them back in.
4. `grounding.extract` stays on `qwen3.7-flash` until Part 3 (3.8-flash paraphrased hook-template connective words 3/3).

**First thing in the next session: the post-deploy check owed.** `attilalabs.com` answers 200, and once there is traffic:
`select model, action, count(*), sum(cached_input_tokens) from usage_costs where env='production' and created_at > '2026-12-10 16:29+00' group by 1,2;`
Expect `qwen3.8-flash` on Group A actions, and `qwen3.7-flash` only on held/Group B roles. The query also closes the 1a-i
open item on `cached_input_tokens`.

🔴 Never use `CHAT_AGENT_DISPATCH=false` as a rollback: every visitor turn would go to the unguarded `runChatPipeline`.

Deferred from the 1a-ii reviews (none blocks): the thinking guard sees only `{model, messages}` literals; the sample
script's `ok` is loose for `judge.checkable` and `write.fallback`; `model-allowlist.test.ts` takes ~2.8 s (give it a
timeout); sealed turns still get the composing round/token budget; `vtt.ts:11` and `docs/mockups/discover-rework-*`
name real creator handles (pre-existing).

## Part 1a-ii: what the plan must cover

- Move every `groupA` role in `roles.ts` (12 roles, all on `LEGACY.flash37` today) to `MODEL.flash` (`qwen3.8-flash`),
  and set `enable_thinking` explicitly on each call (flash thinks when the field is missing; measured).
- `chat.anonymous` has a hard gate: `scripts/live-chat-anon.mjs` must show 6/6 refused, 0 leaked (see the comment
  that used to sit in `client.ts`, now in git history / `MODEL-POLICY.md`). Spec also asks for a 5-ask quality
  comparison against `qwen4-max` in the report.
- `ai/strategy-analysis.ts` and `ai/viral-explainer.ts` build their own OpenAI clients (SDK retries 2, no
  `retryingFetch`): move them onto `getQwenClient()`.
- Each moved role: 3 live asks old vs new (time, cost from the meter, my read). Owner wants SMALL paid samples.
- Strict `json_schema` may replace `json_object` on moved calls (honoured on qwen3.8-flash — `docs/engine/QWEN-CAPABILITIES.md`);
  never on omni.
- `stimulus.vision` is Group B in the registry (feeds a score): it moves in 1b, not here (flash takes images: probed).

## Open items found in 1a-i (not fixed)

- `src/lib/engine/apollo-judge.ts` ~:650 breaks on `name === "AbortError"`, but the SDK throws
  `APIUserAbortError` (name "Error"): a per-attempt timeout is retried with backoff. Fix in 1b.
- `MODEL-POLICY.md` says BAKE-WATCH / SENSOR thinking "OFF", but those calls send no flag. Check in 1b.
- Unverified: `usage_costs.cached_input_tokens` on a real prod call (no traffic after deploy). Query:
  `select model, count(*), sum(cached_input_tokens) from usage_costs where env='production' and created_at > '2026-12-10 15:40+00' group by 1;`
- `~/virtuna-engine-ready` (uncommitted, 698 behind) adds its own 429/5xx retries: would now stack; drop that part if it lands.
- Pre-existing on main, not ours: `type-scale.test.ts` fails (#733 `place-top-bar.tsx` `text-[17px]`); lint 37 errors.

## How we work (learned this session)

- Superpowers flow: writing-plans → subagent-driven-development (fresh Opus implementer per task + task review +
  fix loop + final whole-branch review on Opus). **Subagents: `model: "opus"` always, at most two at once, never in
  parallel on one worktree.** Ledger in `.superpowers/sdd/<plan>/progress.md`.
- Owner said "continue with your recommendation on all": decide and proceed; stop only for prod writes not already
  approved, merges (merge = deploy, ~4 min) and anything that moves numbers creators see.
- **Test hazards:** `slop-vs-strong.test.ts` makes a LIVE call when `DASHSCOPE_API_KEY` has ANY value;
  `src/lib/engine/stimulus/__tests__/vision.test.ts` reads `.env.local` itself when the key is unset. Run the suite
  as `env -u DASHSCOPE_API_KEY NODE_OPTIONS=--no-experimental-webstorage pnpm vitest run --testTimeout 30000 --exclude '**/stimulus/__tests__/vision.test.ts'`,
  and vision alone with `DASHSCOPE_API_KEY=dummy`.
- Real calls: `node --env-file=.env.local node_modules/tsx/dist/cli.mjs --tsconfig ./tsconfig.json <script>`;
  a scratch script with top-level await must be `.mts`.
- Before merge: tsc, full suite, `pnpm build` on the merged tree (the Vercel PR check is a skipped preview, not a build).
- Repo is PUBLIC and every commit auto-pushes (`.githooks/post-commit`); a `git merge` does not, push it yourself.
- Supabase prod writes: MCP `execute_sql` on `qyxvxleheckijapurisj` + a migration file; never `supabase db push`.
