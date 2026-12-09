# HANDOFF 2026-12-07 — engine review, day 2: four PRs open, chat piece 1 built, piece 2 next

Continues `docs/HANDOFF-2026-12-06-engine-review.md` (read its §1 rulings and §4 findings too). Worktree of
this session: `~/virtuna-v1.1/.claude/worktrees/attila-engine-review-113295`. Nothing below is merged.

## 0. Start the next session with this

```text
Continue the Attila engine review. Read docs/HANDOFF-2026-12-07-engine-review.md first, then
docs/HANDOFF-2026-12-06-engine-review.md §1 (rulings) and §4 (open findings).

Four PRs are open and unmerged: #650 (chat thinking off), #652 (non-scoring calls to the three
models), #655 (prompt rewrite), #664 (chat turn durability: every turn saved, Stop stops the server).
#650 and #664 conflict on two lines of src/lib/tools/chat-agent-loop.ts: resolve in whichever merges
second (keep `thinking` from #650 and the `deps.signal` argument from #664).

Do next, in order:
1. When I say #664 is merged and deployed, run its three production checks (handoff §2).
2. Design chat piece 2 — progress while it searches, reads a page or composes a card — with the
   superpowers brainstorming flow: one question at a time, then a spec in docs/superpowers/specs.
   Research is in handoff §3. Then plan and build it like piece 1 (Opus sub-agents, task reviews).
3. Then pieces 3–5 in the same way: regenerate / edit, a rolling thread summary, memory from chats
   with a receipt.

Rulings that stand: three models only (qwen4-max, qwen3.8-flash, qwen3.8-omni-flash); the bar is
Claude, ChatGPT and Perplexity; Opus for every sub-agent; small paid samples, agreed first; ask before
architecture work. Ask me before moving any call that changes a score creators see (handoff §4).

Local traps: start dev with LIVE_SCRAPE_DEFAULT=false ENGINE_GUESS_PIN=false and APIFY_TOKEN unset.
Signed-in local runs: mint a session with the scripts in handoff §5.
```

## 1. What shipped as PRs today (all open)

| PR | Branch | What | Evidence |
|---|---|---|---|
| #650 | `claude/chat-thinking-off` | chat `enable_thinking` false unless `CHAT_THINKING=true` | comparison asks carded 6/6 off vs 5/6 on (prod, 2026-12-06); first text 6.3 s → 1.9 s (raw call) |
| #652 | `claude/engine-model-move` | synthesis → qwen4-max; audience watch → qwen3.8-omni-flash (prompt now LISTENS); distill, pillars, 4 closing lines, edit agent, remix decode → qwen3.8-flash via `QWEN_UTILITY_MODEL` (`src/lib/engine/qwen/models.ts`); `enable_thinking:false` everywhere it was missing (web lookups 10.2 → 7.7 s) | live: distill 1.4 s, decode 6.6 s, watch 8.1 s with audio heard |
| #655 | `claude/prompt-rewrite` | corpus `<!-- -->` notes stripped at compile (`scripts/regen-kc.ts`), chat slice rewritten, base mechanism rule reconciled with the chat voice rule, remix adapt/revise follow the 1:1 ruling, decode reads segment words, `[PLACEHOLDER]` persona tags gone, count-hint gives ideas 4 (was 5 → ideas ran twice, 186 s, double billed) | live sample: zero theory terms; remix "My best friend is John" → "…is Kyle" |
| #664 | `claude/turn-durability-spec` | chat turn durability (below) | 4,851 tests, build ok, live Stop/leave/cut-off/resume checks |

## 2. #664 — chat turn durability (piece 1 of 5)

Spec `docs/superpowers/specs/2026-12-07-chat-turn-durability-design.md` (owner rulings in §2 and §4.5), plan
`docs/superpowers/plans/2026-12-07-chat-turn-durability.md`. Rules: Stop keeps what was seen and the server
stops; a paid run at Stop is uncharged; leaving finishes in the background; an error keeps what landed and
offers **Retry the rest**. Owner rulings during the build: **last turn only** (Retry the rest only while the
cut-off turn is the thread's last; server 409 after a newer question), **words only if cards landed** (a resume
after cards binds no paid skill).

**Production checks owed right after #664 deploys** (Vercel `supportsCancellation` only acts on Vercel; Git
previews are skipped by `ignoreCommand`; memory `vercel-request-signal-is-opt-in`):
1. Stop mid-answer → a reload shows the partial text and "Stopped".
2. Stop during a hooks run → no new `reading_events` row for that turn.
3. Close the tab mid-turn → the full turn is saved.

Known and accepted: the 2 s Stop watch costs ~30 Upstash reads per minute of a running turn; Retry the rest
after a reload sends no tapped chip (chips aren't stored); a Stop saves ~100 ms of words beyond what the
screen drew; a words-only resume has no web search; a left turn's rows can still land after a newer question
(pre-existing; fix = anchor `created_at` to the turn start).

## 3. Piece 2 research — progress while it works (verified 2026-12-07)

- Frames today: `meta`, `predispatch`, `dispatch`, `stage`/`evidence` (skill runners only), `token`, `block`,
  `credit-wall`, `revised`, `warning`, `done`, `error`. **No frame** marks a corpus search, a web lookup
  (9–45 s, silent) or a composed card starting/ending; a corpus-references block arrives only after the search.
- New look: "Thinking" before the first token; a mid-turn tool round shows nothing new; when a composed card
  arrives the turn flips back to "Thinking" and hides the streamed text until the end (`answer-in.ts`);
  `warning` frames are never drawn.
- Measured: composed-card turns 52–78 s to first text on some asks; a typed hooks ask ~70 s (the run happens
  before any prose).
- Rules: monochrome, at most one accent; no pipeline counts in loading copy; evidence honesty
  (`src/lib/tools/evidence.ts`). Blueprint Lane 5 item 3:
  `git show lane/chat-parity:docs/HANDOFF-2026-08-21-chat-parity-execution.md`.
- The rest of the chat gap (pieces 3–5): no regenerate / edit / thumbs (Copy exists); `threads` has no summary
  column, the prior-turn window is a silent `.slice(-20)`; nothing writes from chat to `creator_profiles`.

## 4. Waiting on the owner

- **Score-moving model moves, held:** text panel + predict panel (Simulate / Read / Predict bands), characterize
  (sealed stop %), the audio leg ("Audio hook" / "First words" + Apollo's prompt), the fold, Apollo, the video
  leg, and the simulation prompts' "TikTok" framing (every persona line). Each needs an `ENGINE_VERSION` bump.
- From 2026-12-06: SQL cleanup of below-average rows in `outlier_teardowns`; rotate the Apify token (batch 1
  stopped sending it to DashScope).

## 5. Tools left on disk (gitignored, in this session's worktree)

`~/virtuna-v1.1/.claude/worktrees/attila-engine-review-113295/.scratch/`:
- `engine-review-2/mint-session.ts` — signed-in storageState for the e2e user by magic link (no password);
  `card-rate.ts`, `skills-sample.ts`, `remix-sample.ts`, `moved-calls.ts`, `web-thinking.ts` — the probes above.
- `turn-durability/live-turn.ts` (SSE client: stop at first token / after dispatch / leave / full; `RESUME_OF`),
  `read-turn.ts` (rows by derived id + `reading_events` count), `shot.ts` (raw Playwright screenshots).
- `model-probe-2026-12-06/` — the budget-guarded model probes from day 1.
Copy them out before removing that worktree.
