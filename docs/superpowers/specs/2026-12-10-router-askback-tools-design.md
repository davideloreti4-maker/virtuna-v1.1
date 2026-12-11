# Router, ask-back panel, and the chat's tools

Date: 2026-12-10 · Status: approved by the owner 2026-12-10 · Part 2 of the engine program
(Part 1: `2026-12-10-three-models-design.md`; Parts 3–4: `2026-12-10-proven-video-engine-design.md`)

## 1. Goal

- Typing a request runs the right skill, fast, every time; a question gets an answer, never a paid run.
- Attila can ask the creator back the way Claude does: a panel pops up with choices, one tap answers.
- The chat has the strongest tools we can give it, Apify included.

Owner (2026-12-10): "the autorouting is not working, so either fix it or turn it off" → fix it with a
router (recommended option picked). "Give qwen the ability to ask the user questions back the same
way claude does in the app, with questions that pop up as a panel." "Tool belt and chat model's
ability as high as possible (tool access like apify)."

## 2. Today

Auto routing (the default lane when no skill is armed) means the chat model itself decides, by calling
`generate_hooks` / `ideas` / `script` as tools, under a long directive ("DISPATCH EAGERLY", the
anonymous HARD LIMIT, "never claim a card exists"). Committing to a skill takes ~4.8 s
(`pre-router.ts` header), and a regex `pre-router` streams a guess (`predispatch`) that the model may
contradict. When it fails, the creator gets prose, a question back, or the wrong skill.

`request_input` exists: the model can ask for a missing value (text box, video drop, confirm button)
for a skill. There is no multiple-choice question.

Chat tools today: the generators, `search_corpus`, `emit_card`, `request_input`, `web_search`,
`read_page`. Context already wired: the creator profile (mostly empty in prod), the rolling thread
summary (#698, live), prior turns, cards on screen. Memory across chats ("memory with a receipt",
piece 5 of the chat plan) is NOT built: no table, no branch, no commit.

## 3. Router

One `qwen3.8-flash` call (thinking off, strict schema, fixed cached prefix) before the chat model runs,
in parallel with the evidence fetch (Part 4). Input: the message, the armed skill if any, attachments
(a video link present?), the last two turns (trimmed), the thread summary, the cards on screen (ids and
first lines), the last turns' evidence map (`v1`…`v6`, Part 4). Output:

```ts
interface Route {
  route: "chat" | "hooks" | "ideas" | "script" | "remix" | "test" | "account" | "explore";
  topic: string | null;
  count: number | null;
  source: string | null;        // "v2" (a video the chat cited) or a card id on screen
  anchor: string | null;        // a card line the run should build on
  also_answer: boolean;         // the message also asks a question to answer before the run
  missing: string[];            // what the skill needs and the message does not give
  confidence: number;           // 0..1
}
```

Rules, in code:

1. An armed skill (picked in the skills card or with `/`) always wins; the router only reads its
   topic, count and source.
2. A skill route with confidence 0.8 or more and nothing missing runs directly. `also_answer` adds
   a short chat answer (three sentences at most) while the run starts.
3. A skill route with something missing, or confidence 0.5 to 0.8: the ask-back panel (section 4),
   e.g. "Make hooks" / "Just answer", or "Hooks for which idea?" with the ideas on screen as options.
4. Below 0.5: chat.
5. Anonymous (no generators on the account): a skill route gets today's "making it needs a plan"
   answer; the free-content limit text stays on the chat model.
6. The `predispatch` frame now carries the router's real decision; the regex guess retires.
7. The router call fails or times out (2.5 s): an armed skill still runs (rule 1). With no cards on
   screen, an unmistakable ask with one explicit new subject runs (`certain-ask.ts`: "5 hooks about
   meal prep", never with a question mark, a question word, advice, a placeholder, a card reference
   or a second clause) and is logged `fallback: "certain"`. Any other ask the old guess reads as a
   skill gets the confirm panel; the rest is chat.

The chat model no longer has generator tools. Its prompt loses the dispatch rules (Part 4's CHAT v2
gets shorter). To move from talk to making, it ends with follow-up chips (`chat-followups.ts`), and a
tap goes through the router like any message.

**Check before it ships:** a labelled set of 40 or more real asks from prod messages (the e2e user
excluded), plus hand-written edge cases (questions about hooks, "make that one", mixed asks, other
languages). Bars: skill asks routed right 95% or more; questions sent to a paid run: zero; ask-back
panel on 15% of turns or fewer. Time: median router call under 1.2 s.

## 4. Ask-back panel

A new tool for the chat model, `ask_user`, also used by the router and by skills that need a choice:

```ts
interface AskUser {
  questions: Array<{               // 1 to 3
    question: string;              // a full question, ends with "?"
    header: string;                // 12 characters at most, the chip above it
    options: Array<{ label: string; description: string }>;  // 2 to 4
    multi: boolean;
  }>;
}
```

- The UI always adds "Other" with a text field. Each question stands alone (the panel may cover the
  thread).
- The loop emits an `ask` frame and stores the pending question on the turn record (it survives a
  reload, like `request_input`). The creator's answers come back as a structured reply; the loop replays
  the call and the answers as the tool result, so the model sees its own question and the choice.
- Rules in the prompt: ask only when the answer changes what happens next; never ask what the profile,
  the thread summary or the earlier turns already answer; one panel per turn at most; recommend an
  option by putting it first.
- `request_input` stays for typed values, video drops and the confirm button. A panel answer that
  completes a skill's missing value runs the skill.
- **The panel itself (UI):** Claude's own question panel is the reference (owner 12-10: the phone looks
  like the Claude iOS app, the desktop like the Claude desktop app). Built behind the same flag, with
  real captures on a phone and a desktop before it is called done. Other sessions own the rest of the
  UI; the thread's composer area is coordinated with them before the build starts.

## 5. Chat tools

| Tool | What it does | Cost | Status |
|---|---|---|---|
| `search_library` | the library with filters (today's `search_corpus`) | free | kept, renamed in the prompt only |
| `web_search`, `read_page` | facts that change, a link | small | kept |
| `emit_card` | composed cards (comparison, teardown) | free | kept; carries cited videos (Part 4) |
| `request_input` | typed value, video drop, confirm | free | kept |
| `ask_user` | the question panel | free | new |
| `read_video` | a link: transcript, beats, why it worked (remix's resolve + omni decode) | ~1 omni call | new; 30–90 s, said before it runs |
| `find_videos` | live search on TikTok and Instagram for proven videos on a subject; rows written to the library as scraped | Apify, ~$0.11 a call (measured 2026-08-14) | new; free plan, testing only |
| `read_creator` | a handle's recent posts, their usual, their outliers | Apify | new; free plan, testing only; needs a working TikTok profile actor (clockworks profile mode is broken upstream) |

Apify tools: one call per turn at most, counted in the creator's weekly usage budget (the USD meter),
never on an anonymous turn. **Owner 2026-12-10: stay on the $5 free plan, it is for testing.** So the
tools are built and tested on the free accounts, behind their flag, with a hard cap of 20 calls a day
across the platform (a counter in the database; the 21st call answers that live search is paused) so
testing cannot drain the month's $5 in an afternoon. The flag stays off in production until a paid plan.

## 6. Rollout and flags

- `CHAT_ROUTER` (`on`/unset): router + chat without generator tools + `ask_user`. Off = today.
- `CHAT_APIFY_TOOLS` (`on`/unset): binds `find_videos` and `read_creator`.
- The panel ships with `CHAT_ROUTER`.

## 7. Not in this part

Memory across chats (piece 5 of the chat plan): not built. **Owner 2026-12-10: "you decide".** Decided:
it becomes Part 5 of this program, right after Part 4, with its own short spec written then. Reasons:
it is part of the chat bar the owner set (Claude, ChatGPT, Perplexity remember), it plugs into the
post-turn slot piece 4 left for it, and it needs the router (Part 2) to know what is worth remembering;
building it before Parts 2–4 would mean writing memories from a chat that is about to change. Until
then the router and the chat read the context that exists (profile, thread summary, prior turns,
cards on screen).

## 8. Owner calls

None left open. Decided 2026-12-10: router (fix, not off), the ask-back panel, Apify tools on the free
plan for testing, memory across chats as Part 5.
