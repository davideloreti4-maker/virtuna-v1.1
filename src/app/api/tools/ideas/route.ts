/**
 * /api/tools/ideas — Ideas generation SSE route (Plan 03-03, Task 2; updated Plan 05-04, Task 2).
 *
 * POST — authenticate, assemble bundle, over-generate → SIM gate → ≤3 idea-card blocks,
 *         stream content-first (card faces WITH lead scroll-quote → per-card band chip),
 *         persist to user's open thread stamped with KC_GEN_VERSION.
 *
 * Security mitigations (T-03-07 – T-03-12):
 *   - Auth enforced before any DB read (T-03-07)
 *   - Session user_id only — never from body (T-03-08 / CR-01)
 *   - Server-side ask length cap + rolling rate limit (T-03-10 / WARNING-5)
 *   - assembleBundle injection fence wraps ask on the bundle (T-03-09)
 *   - runIdeasPipeline gated by band !== "Weak" (ENGINE-02 / T-03-11)
 *   - insertMessage re-validates all blocks at write boundary (T-03-11)
 *   - KC_GEN_VERSION stamp on every persisted message (T-03-12)
 *   - Qwen-only: getQwenClient / QWEN_UTILITY_MODEL (closing line) (T-03-12)
 *
 * STREAMING PATTERN (Plan 05-04 additions in CAPS):
 *   event: STAGE   — { name, status: "active"|"done" } — real pipeline phases (STUDIO-01/D-02)
 *   event: status  — "Generating ideas…" / "Scoring on your audience…"
 *   event: content — card faces WITH lead scroll-quote (WARNING-4: quote is on the face)
 *   event: score   — per-card band + fraction (band chip, a beat later)
 *   event: done    — signal completion (S2: emitted BEFORE followup — off critical path)
 *   event: FOLLOWUP — { text: string } — model-authored turn referencing this run (D-03);
 *                     streamed AFTER done so the chat turn never blocks run completion
 *
 * STAGES (real pipeline boundaries — NO fake timers, D-02):
 *   Generating          → active before runIdeasPipeline; done after
 *   Self-judge          → wraps the gate phase (coarse, route-level)
 *   Simulating your audience → wraps the Flash SIM gate (coarse, same boundary)
 *   (Ideas has no separate Ranking step — gated ideas are the output order)
 *
 * FOLLOW-UP TURN (D-03):
 *   After cards persist, a one-shot Qwen call generates a short observation referencing
 *   the ideas produced. Persisted as a second markdown message. Emitted via followup event.
 *
 * OPEN THREAD (RESEARCH Q3):
 *   Uses createOpenThreadLazy(userId): type:"open", reading_id:null.
 *   The ideas chain appends to this same thread (the "Develop →" anchor too).
 *
 * KC_GEN_VERSION (Plan 02 landing spot):
 *   insertMessage receives the validated blocks array + kcStamp().kcGenVersion. It
 *   stores the { kcGenVersion, blocks } JSONB wrapper; loadMessages unwraps it back
 *   to the blocks array on rehydration. No schema migration needed (JSONB column).
 */

import { createClient } from "@/lib/supabase/server";
import { maybeMockSkillRun } from "@/lib/tools/mock/mock-sse";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { billUsage, creditGate } from "@/lib/billing/credit-gate";
import { rateLimitGuard } from "@/lib/http/rate-limit";
import { createOpenThreadLazy, setThreadTitleIfEmpty } from "@/lib/threads/threads";
import { insertMessage, insertUserTurnUnlessRepeat } from "@/lib/threads/messages";
import { runHeaderBlock } from "@/lib/tools/run-header";
import { runIdeasPipeline } from "@/lib/tools/runners/ideas-runner";
import { kcStamp } from "@/lib/kc/kc-stamp";
import { getQwenClient } from "@/lib/engine/qwen/client";
import { QWEN_UTILITY_MODEL } from "@/lib/engine/qwen/models";
import { KC_CHAT_SYSTEM_PROMPT } from "@/lib/kc/compiled";
import { withChatVoice, ideasClosingPrompt } from "@/lib/tools/chat-voice";
import { plainDashes } from "@/lib/tools/plain-dashes";
import { resolveThreadAudience } from "@/lib/audience/resolve-thread-audience";
import { requireSocialsAudience } from "@/lib/audience/require-socials-audience";
import { goalIntentToLens, parseIntentLens } from "@/lib/audience/intent-lens";
import type { IdeaCardBlock } from "@/lib/tools/blocks";
import type { ProfileRow } from "@/lib/kc/profile-role-map";
import { resolveAllowScrape } from "@/lib/grounding/scrape-default";
import { metered } from "@/lib/billing/usage-context";
import { createRunRecorder } from "@/lib/run-steps/recorder";
import { questionRunWriter } from "@/lib/run-steps/question-run";

// The writing calls think first on qwen4-max (creative.ts): about a minute a run, more in a chat turn.
export const maxDuration = 300;

// ── Message cap constant ──────────────────────────────────────────────────────
const MAX_MESSAGE_LENGTH = 2000; // chars — WARNING-5: enforced server-side, independent of client

// ── SSE headers ───────────────────────────────────────────────────────────────

function sseHeaders(): HeadersInit {
  return {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  };
}

// ── POST /api/tools/ideas ──────────────────────────────────────────────────────

async function handlePost(request: Request): Promise<Response> {
  const supabase = await createClient();

  // ── (1) Auth gate (T-03-07) ───────────────────────────────────────────────
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── Layer 2 mock short-circuit (dev only) — replay fixtures, no engine call ──
  const mock = await maybeMockSkillRun("ideas", user.id);
  if (mock) return mock;

  // ── (1b) CSRF guard — Content-Type 415 + cross-origin 403 (WR-01 / E1) ────
  const guard = csrfGuard(request);
  if (guard) return guard;

  // ── Rate limit (HARDEN-01) — per user, per route; fail-open if unconfigured ──
  const limited = await rateLimitGuard(user.id, "ideas");
  if (limited) return limited;

  // ── Credit gate (BILLING) — priced admission BEFORE any engine spend ─────────
  const { refusal, verdict: creditVerdict } = await creditGate(supabase, user, "ideas");
  if (refusal) return refusal;

  // ── (2) Parse + validate body ─────────────────────────────────────────────
  let body: { ask?: unknown; platform?: unknown; intent?: unknown; allowScrape?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    // Missing/malformed body is fine — ask defaults to empty
  }

  const rawAsk = typeof body.ask === "string" ? body.ask : "";
  const rawPlatform = typeof body.platform === "string" ? body.platform : "tiktok";
  // EXPLICIT-ONLY SPEND: the only field that can authorize a live Apify scrape. Default false —
  // a normal run never bills. Set true by the "Find new outliers" affordance (see gather-for-run
  // `allowScrape`). Coerced strictly to boolean; anything non-`true` is false.
  // `LIVE_SCRAPE_DEFAULT="true"` additionally authorizes it environment-wide, for testing the live
  // Apify → Qwen path without tapping the affordance on every send. Default OFF — see
  // `grounding/scrape-default.ts` for why that is a flag and not a changed default.
  const allowScrape = resolveAllowScrape(body.allowScrape);

  // SERVER-SIDE ASK CAP (WARNING-5): independent of client validation
  if (rawAsk.length > MAX_MESSAGE_LENGTH) {
    return Response.json(
      { error: `ask must be at most ${MAX_MESSAGE_LENGTH} characters` },
      { status: 400 },
    );
  }

  // Normalise platform to allowed enum values
  const platform = (
    ["tiktok", "instagram", "youtube"].includes(rawPlatform) ? rawPlatform : "tiktok"
  ) as "tiktok" | "instagram" | "youtube";

  // ── (3) Rolling rate limit (T-03-10) ─────────────────────────────────────
  // Enforced durably at the auth gate above by rateLimitGuard(user.id, "ideas")
  // (Upstash sliding window; the heavier ideas pipeline gets a tighter cap).

  // ── (4) Load creator profile (cold-start safe — D-14) ────────────────────
  // Null profile is valid; runIdeasPipeline degrades gracefully.
  // The Supabase-generated type uses Json for JSONB columns (e.g. target_audience);
  // cast to ProfileRow since the runtime shape matches our interface. (Rule 1 fix)
  const { data: rawProfileRow } = await supabase
    .from("creator_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  const profileRow = rawProfileRow as unknown as ProfileRow | null;

  // ── (5) Get/create open thread ────────────────────────────────────────────
  const openThread = await createOpenThreadLazy(user.id);

  // ── (5a) Load active audience (07-04 / D-04 per-thread pin — shared helper) ──
  // thread.active_audience_id: NULL = General default; non-null = load under the session.
  // Resolves to General on a missing id or a load failure (graceful degradation — never blocks).
  const activeAudience = await resolveThreadAudience(supabase, openThread, user.id);

  // ── MODE-01 — the socials-skill guard (server half of the mode seam) ─────────
  // ideas is socials-shaped by construction. A `mode: 'general'` audience (a panel, a
  // named person) is not a crowd on a feed — refuse it rather than write feed content for it.
  // The composer already hides this skill for a general audience; this catches a stale
  // client, a restored thread, and any direct API call.
  {
    const refusal = requireSocialsAudience(activeAudience, "ideas");
    if (refusal) return refusal;
  }

  // ── (5b) Resolve per-run intent (GAP-C2 / §P.10) ──────────────────────────
  // Explicit composer override wins; else default from the audience's goal_intent (4→2 lens).
  // The runner gates this to undefined for General/no-audience (no-op, regression gate).
  const effectiveIntent = parseIntentLens(body.intent) ?? goalIntentToLens(activeAudience.goal_intent);

  // ── (5c) Persist the USER turn (Stage A, N-8) ─────────────────────────────
  // A pill-launched one-shot used to persist ONLY its assistant message; on reload the
  // turn grouping folded those cards into the PREVIOUS turn and the causal step vanished
  // from history. The action is now a real user row, as the chat route persists an ask.
  // Not stored again when it is already the thread's last message (a Retry of a failed run).
  const userAction = rawAsk.trim() || "Generate video ideas";
  // The question row also keeps the run's progress (spec 2026-12-07 §3.3b): a reload mid-run reads it.
  const question = await insertUserTurnUnlessRepeat(
    openThread.id,
    { type: "markdown", props: { text: userAction } },
    kcStamp().kcGenVersion,
  );

  // ── (6) SSE stream: run pipeline + emit events ────────────────────────────
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const sendFrame = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          /* stream cancelled — drop frame */
        }
      };
      // Every frame goes out as before; stage, source and error frames also become the run's steps
      // (`run-step` frames), kept on the question row as they happen (spec 2026-12-07 §3.3).
      const recorder = createRunRecorder({ skill: "ideas", send: sendFrame, persist: questionRunWriter(question) });
      const send = recorder.send;

      try {
        // Status event: "Generating ideas…" (legacy status for older clients)
        send("status", { message: "Generating ideas…" });

        // Stage events now stream from the REAL pipeline boundaries (Generating → Simulating
        // your audience → Ranking) via onStage — the spine reflects genuine phase timing instead
        // of a single opaque await + an end-of-run burst (D-02: real boundaries, no fake timers).
        const { blocks, warnings, scrapeAvailable } = await runIdeasPipeline({
          ask: rawAsk,
          platform,
          profileRow: profileRow ?? null,
          audience: activeAudience,
          intent: effectiveIntent,
          allowScrape,
          onStage: (name, status) => send("stage", { name, status }),
          // EVIDENCE frame — the real artifacts this run touched (the proven outliers it is
          // grounded on / the post it resolved), streamed while the pipeline is still working so
          // the loading spine shows the WORK, not just the step name. Additive: a client that
          // does not parse `evidence` is unaffected.
          onEvidence: (evidence) => send("evidence", evidence),
          // One proven video per run: its source as a receipt, sent only once the cards carry it.
          // Additive: an old client ignores the frame.
          onSource: (proof) => send("source", proof),
          // The find step's pictures (the videos the pick compared): the recorder only, never an evidence frame.
          onFind: (find) => recorder.found(find),
          // FLYWHEEL-02: pin the predicted vector for this run (text skill → no analysis).
          pin: { supabase, analysisId: null },
        });

        // A run that made nothing ended without its result, though no `error` frame says so (the runner
        // caught its writer's failure, or the writing came back empty): its working step gets the cross,
        // live and on the question row, and the stored run is ended (spec 2026-12-07 §3.3a.4). The frames
        // the old look reads (`warning`, `done {count:0}`) are unchanged.
        if (blocks.length === 0) recorder.fail();

        if (warnings.length > 0) {
          send("warning", { warnings });
        }

        // OUTLIERS OFFER: this run couldn't ground itself, but a live scrape could find proven
        // outliers on the subject. The server owns this call (grounding on, platform scrapable,
        // cache thin) so the client never guesses — it just renders "Find new outliers" when told.
        if (scrapeAvailable) {
          send("outliers", { available: true });
        }

        // Status event (legacy, for older clients). New Qwen call system (2026-07-22): there is no
        // separate "scoring" pass — the projected /10 rode the single generation call, and the cards
        // are now ranked off it. Say "Ranking ideas…", not the old "Scoring on your audience…" which
        // would claim a persona reaction that no longer runs on the generation path.
        send("status", { message: "Ranking ideas…" });

        // Content event: card faces WITH lead scroll-quote (D-04/WARNING-4)
        // The entire card block is emitted so the client renders the face immediately.
        // The band chip is a secondary signal — also in the block but highlighted via
        // the score event below for the "content-first" UX pattern (IDEAS-02).
        send("content", {
          blocks: blocks.map((b) => ({
            type: b.type,
            props: {
              title: b.props.title,
              angle: b.props.angle,
              whyItFits: b.props.whyItFits,
              mechanism: b.props.mechanism,
              seedHook: b.props.seedHook,
              needsTake: b.props.needsTake,
              topic: b.props.topic,
              take: b.props.take,
              format: b.props.format,
              scrollQuote: b.props.scrollQuote, // D-04 WARNING-4: on the face
              model: b.props.model,
              provenance: b.props.provenance,   // new call system: "projected" must ride the FACE — else the live card
                                                // reads "measured" and only self-corrects to "would react / projected" after a reload.
              personas: b.props.personas,       // S3′: real per-persona reactions → named ambient Room cast (Task B)
              proof: b.props.proof,             // §11f: receipt streams WITH the face (mirrors hooks)
              grounded: b.props.grounded,       // §11f: the RUN had sources even if this card cited none — gates NoSourceNote
              target: b.props.target,           // per-persona generation: WHO this idea was written for + how they reacted
              population: b.props.population,    // Audience Sim v2 Stage 2: the N-individual projection → Population·1,000 Sheet.
                                                // Same reload-only hazard as proof above — must ride the face, not just persist.
              // band/fraction deferred to score event
            },
          })),
        });

        // Per-card score events: band chip (a beat after the face — content-first, IDEAS-02)
        for (const block of blocks as IdeaCardBlock[]) {
          send("score", {
            seedHook: block.props.seedHook,
            band: block.props.band,
            fraction: block.props.fraction,
            model: block.props.model,
          });
        }

        // Persist: blocks array (canonical body) + KC_GEN_VERSION provenance stamp.
        // insertMessage validates each block and stores the { kcGenVersion, blocks }
        // wrapper; loadMessages unwraps it back to the array on rehydration (T-03-12).
        if (blocks.length > 0) {
          await insertMessage(
            openThread.id,
            "assistant",
            [runHeaderBlock({ skill: "ideas", audienceLabel: activeAudience?.name, platform }), ...blocks],
            kcStamp().kcGenVersion,
            recorder.forAnswer(),
          );

          // Title the thread as the hooks route does: typed ask > the top idea's title (ideas
          // come out in rank order, so the first is the top one). Without this a chat started
          // from Ideas stayed untitled. Write-once + best-effort — never fails the run.
          await setThreadTitleIfEmpty(user.id, openThread.id, rawAsk.trim() || blocks[0]?.props.title);
        }

        // ── DONE (S2): emit BEFORE the follow-up turn ────────────────────────
        // The cards are scored + persisted here — that's the run's critical path.
        // The follow-up chat turn (a streamed Qwen call below) used to block `done`,
        // keeping the client stream open and the UI in its "streaming" state for the
        // several seconds the follow-up takes. Emitting `done` now lets the client
        // unblock immediately; the follow-up streams in afterward on the still-open
        // SSE (the client read loop keeps consuming until the server closes it).
                // BILL — on delivery only: the cards are persisted above; a run that died
        // never reaches this line, so it never charges.
        if (blocks.length > 0) {
          await billUsage({ userId: user.id, action: "ideas", tier: creditVerdict.tier });
        }

        send("done", { count: blocks.length });

        // ── FOLLOW-UP TURN (D-03 / STUDIO-02) — off the critical path (S2) ───
        // Generate ONE short model-authored observation referencing this ideas run.
        // Uses KC_CHAT_SYSTEM_PROMPT (Numen co-pilot voice) + a compact run summary.
        // Persisted as a second message (markdown block) in the open thread.
        // Emitted via event: followup so the client renders it inline before reload.
        if (blocks.length > 0) {
          try {
            // The cards' own words, no numbers or bands to read back (chat-voice.ts).
            const followupPrompt = ideasClosingPrompt(
              blocks.length,
              blocks.slice(0, 3).map((b) => ({ title: b.props.title, angle: b.props.angle })),
            );

            const ai = getQwenClient();
            let followupText = "";
            const followupParams = {
              model: QWEN_UTILITY_MODEL,
              messages: [
                { role: "system" as const, content: withChatVoice(KC_CHAT_SYSTEM_PROMPT) },
                { role: "user" as const, content: followupPrompt },
              ],
              stream: true as const,
              temperature: 0.4,
              max_tokens: 2000, // safety ceiling: short follow-up, bound runaway
            };
            (followupParams as Record<string, unknown>).enable_thinking = false; // DashScope extension: thinking-off
            const followupStream = await ai.chat.completions.create(followupParams);
            for await (const chunk of followupStream) {
              followupText += chunk.choices[0]?.delta?.content ?? "";
            }

            // No dash reaches the thread (plain-dashes.ts): stored and sent as the same text.
            followupText = plainDashes(followupText);
            if (followupText.trim()) {
              // Persist as a second markdown message (THREAD-04 markdown path — no new block type)
              await insertMessage(
                openThread.id,
                "assistant",
                [{ type: "markdown", props: { text: followupText.trim() } }],
                kcStamp().kcGenVersion,
              );
              // Emit so client renders inline before reload
              send("followup", { text: followupText.trim() });
            }
          } catch {
            // Follow-up failure is non-fatal — don't error the whole run
          }
        }

        // The run is over, its answer rows all stored (the cards, then the closing line): the question's run
        // ends `done`, so a reopened wait stops here and not at the first row (live sample D1). A run that made
        // nothing already ended `failed`, which stands.
        recorder.end();
      } catch (err) {
        send("error", {
          message: err instanceof Error ? err.message : "Ideas generation failed",
        });
      } finally {
        await recorder.flush();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, { headers: sseHeaders() });
}

/** Every model call and scrape this request makes lands in the usage ledger (usage-context.ts). */
export const POST = metered(handlePost);
