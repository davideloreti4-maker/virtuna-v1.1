/**
 * /api/tools/script — Script generation SSE route (Plan 06-03, Task 2).
 *
 * POST — authenticate, generate ONE script via runScriptPipeline (opener-only Flash gate),
 *         stream content-first (beats+timing+retention face → opener band chip),
 *         persist to user's open thread stamped with KC_GEN_VERSION.
 *
 * ONE-CARD (D-02): returns exactly one script-card per run, not N ranked cards.
 * OPENER-ONLY GATE (D-01): Flash scores the opening beat only (honesty spine).
 *
 * Security mitigations (T-06-06 – T-06-10):
 *   - Auth enforced before any DB read or LLM work (T-06-06)
 *   - Session user_id only — never from body (T-06-08 / CR-01)
 *   - Server-side ask + anchor length cap (T-06-09 / WARNING-5)
 *   - assembleBundle injection fence wraps ask + anchor (T-06-07, inside runner call)
 *   - insertMessage re-validates all blocks at write boundary (D-14)
 *   - KC_GEN_VERSION stamp on every persisted message (D-10)
 *   - Qwen-only: getQwenClient / QWEN_UTILITY_MODEL (closing line) (T-04-08 posture)
 *   - Rate-limit deferred to v2 (same posture as Hooks — auth + ask-cap are v1 boundary)
 *
 * STREAMING PATTERN (mirrors hooks/route.ts posture):
 *   event: stage    — { name, status: "active"|"done" } — real pipeline phases (D-02)
 *   event: content  — script-card face (beats+timing+retention+openingBeatSeed+scrollQuote)
 *   event: score    — opener band chip (a beat later — content-first, Pitfall 5)
 *   event: done     — completion signal (S2: emitted BEFORE followup — off critical path)
 *   event: followup — { text } — model-authored observation (non-fatal); streamed AFTER
 *                     done so the chat turn never blocks run completion
 *
 * STAGES (real pipeline boundaries — NO fake timers, D-02):
 *   Generating         → active before runScriptPipeline; done after
 *   Self-judge         → wraps self-judge gate (coarse, route-level)
 *   Simulating your audience → wraps the opener Flash gate (coarse, same boundary)
 *
 * OPEN THREAD:
 *   Uses createOpenThreadLazy(userId): type:"open", reading_id:null.
 *   Script appends to same open thread as Ideas/Hooks.
 */

import { createClient } from "@/lib/supabase/server";
import { maybeMockSkillRun } from "@/lib/tools/mock/mock-sse";
import { createOpenThreadLazy, setThreadTitleIfEmpty } from "@/lib/threads/threads";
import { insertMessage, insertUserTurnUnlessRepeat, loadMessages } from "@/lib/threads/messages";
import { runHeaderBlock } from "@/lib/tools/run-header";
import { runScriptPipeline } from "@/lib/tools/runners/script-runner";
import { kcStamp } from "@/lib/kc/kc-stamp";
import { getQwenClient } from "@/lib/engine/qwen/client";
import { QWEN_UTILITY_MODEL } from "@/lib/engine/qwen/models";
import { KC_CHAT_SYSTEM_PROMPT } from "@/lib/kc/compiled";
import { withChatVoice, scriptClosingPrompt } from "@/lib/tools/chat-voice";
import { plainDashes } from "@/lib/tools/plain-dashes";
import { resolveThreadAudience } from "@/lib/audience/resolve-thread-audience";
import { requireSocialsAudience } from "@/lib/audience/require-socials-audience";
import { goalIntentToLens, parseIntentLens } from "@/lib/audience/intent-lens";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { billUsage, creditGate } from "@/lib/billing/credit-gate";
import { rateLimitGuard } from "@/lib/http/rate-limit";
import type { ScriptCardBlock } from "@/lib/tools/blocks";
import type { ProfileRow } from "@/lib/kc/profile-role-map";
import { resolveAllowScrape } from "@/lib/grounding/scrape-default";
import { sourceIdForAnchor } from "@/lib/grounding/anchor-source";
import { metered } from "@/lib/billing/usage-context";
import { createRunRecorder } from "@/lib/run-steps/recorder";
import { questionRunWriter } from "@/lib/run-steps/question-run";

// The writing calls think first on qwen4-max (creative.ts): about a minute a run, more in a chat turn.
export const maxDuration = 300;

// ── Cap constants ─────────────────────────────────────────────────────────────
const MAX_MESSAGE_LENGTH = 2000; // chars — WARNING-5: server-side, independent of client
const MAX_ANCHOR_LENGTH = 5000;  // anchor is a full hook line — allow more than a chat turn

// ── SSE headers ───────────────────────────────────────────────────────────────

function sseHeaders(): HeadersInit {
  return {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  };
}

// ── POST /api/tools/script ────────────────────────────────────────────────────

async function handlePost(request: Request): Promise<Response> {
  const supabase = await createClient();

  // ── (1) Auth gate (T-06-06): before ANY DB read or LLM work ──────────────
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // ── Layer 2 mock short-circuit (dev only) — replay fixtures, no engine call ──
  const mock = await maybeMockSkillRun("script", user.id);
  if (mock) return mock;

  // ── (1b) CSRF guard — Content-Type 415 + cross-origin 403 (WR-01) ─────────
  const guard = csrfGuard(request);
  if (guard) return guard;

  // ── Rate limit (HARDEN-01) — per user, per route; fail-open if unconfigured ──
  const limited = await rateLimitGuard(user.id, "script");
  if (limited) return limited;

  // ── Credit gate (BILLING) — priced admission BEFORE any engine spend ─────────
  const { refusal, verdict: creditVerdict } = await creditGate(supabase, user, "script");
  if (refusal) return refusal;

  // ── (2) Parse + validate body ─────────────────────────────────────────────
  let body: {
    ask?: unknown;
    platform?: unknown;
    anchor?: unknown;
    intent?: unknown;
    allowScrape?: unknown;
  } = {};
  try {
    body = await request.json();
  } catch {
    // Missing/malformed body is fine — ask defaults to empty
  }

  const rawAsk = typeof body.ask === "string" ? body.ask : "";
  const rawPlatform = typeof body.platform === "string" ? body.platform : "tiktok";
  const rawAnchor = typeof body.anchor === "string" ? body.anchor : undefined;
  // EXPLICIT-ONLY SPEND: the only field that can authorize a live Apify scrape. Default false —
  // a normal run never bills. Set true by the "Find new outliers" affordance (see gather-for-run
  // `allowScrape`). Coerced strictly to boolean; anything non-`true` is false.
  // `LIVE_SCRAPE_DEFAULT="true"` additionally authorizes it environment-wide, for testing the live
  // Apify → Qwen path without tapping the affordance on every send. Default OFF — see
  // `grounding/scrape-default.ts` for why that is a flag and not a changed default.
  const allowScrape = resolveAllowScrape(body.allowScrape);

  // SERVER-SIDE ASK CAP (WARNING-5): independent of client validation (T-06-09)
  if (rawAsk.length > MAX_MESSAGE_LENGTH) {
    return Response.json(
      { error: `ask must be at most ${MAX_MESSAGE_LENGTH} characters` },
      { status: 400 },
    );
  }

  // SERVER-SIDE ANCHOR CAP (WARNING-5): independent of client
  if (rawAnchor !== undefined && rawAnchor.length > MAX_ANCHOR_LENGTH) {
    return Response.json(
      { error: `anchor must be at most ${MAX_ANCHOR_LENGTH} characters` },
      { status: 400 },
    );
  }

  // Normalise platform to allowed enum values
  const platform = (
    ["tiktok", "instagram", "youtube"].includes(rawPlatform) ? rawPlatform : "tiktok"
  ) as "tiktok" | "instagram" | "youtube";

  // ── (3) user_id from session ONLY, never body (CR-01 / T-06-08) ──────────
  // user.id is from supabase.auth.getUser() — never from request body

  // ── (4) Load creator profile (cold-start safe) ────────────────────────────
  const { data: rawProfileRow } = await supabase
    .from("creator_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  const profileRow = rawProfileRow as unknown as ProfileRow | null;

  // ── (5) Get/create open thread ────────────────────────────────────────────
  const openThread = await createOpenThreadLazy(user.id);

  // ── (5a) Load active audience (08-04 / D-04 per-thread pin — shared helper) ──
  // thread.active_audience_id: NULL = General default; non-null = load under the session.
  // Falls back to General on a missing id or a load failure (non-fatal). Id is NEVER from
  // the request body — session/thread only (CR-01).
  const activeAudience = await resolveThreadAudience(supabase, openThread, user.id);

  // ── MODE-01 — the socials-skill guard (server half of the mode seam) ─────────
  // script is socials-shaped by construction. A `mode: 'general'` audience (a panel, a
  // named person) is not a crowd on a feed — refuse it rather than write feed content for it.
  // The composer already hides this skill for a general audience; this catches a stale
  // client, a restored thread, and any direct API call.
  {
    const refusal = requireSocialsAudience(activeAudience, "script");
    if (refusal) return refusal;
  }

  // ── (5b) Resolve per-run intent (GAP-C2 / §P.10) ──────────────────────────
  // Explicit composer override wins; else default from the audience's goal_intent (4→2 lens).
  // The runner gates this to undefined for General/no-audience (no-op, regression gate).
  const effectiveIntent = parseIntentLens(body.intent) ?? goalIntentToLens(activeAudience.goal_intent);

  // ── (5c) Persist the USER turn (Stage A, N-8) ─────────────────────────────
  // The "Write a script from #1" chip used to persist ONLY its assistant message; on
  // reload the grouping folded the script into the PREVIOUS turn — one merged turn, the
  // script's intro replacing the hooks', the chip click gone from history (the measured
  // N-8). The action is now a real user row, exactly as the chat route persists an ask.
  const userAction =
    rawAsk.trim() ||
    (rawAnchor
      ? `Write a script from "${rawAnchor.length > 80 ? `${rawAnchor.slice(0, 80).trimEnd()}…` : rawAnchor}"`
      : "Write a script");
  // Not stored again when it is already the thread's last message (a Retry of a failed run).
  // The question row also keeps the run's progress (spec 2026-12-07 §3.3b): a reload mid-run reads it.
  const question = await insertUserTurnUnlessRepeat(
    openThread.id,
    { type: "markdown", props: { text: userAction } },
    kcStamp().kcGenVersion,
  );

  // ── (5d) The carried line's own video (owner 2026-12-07) ─────────────────
  // A script written from a hook stays on the video that hook was built on, read from this
  // thread's cards: the client sends only the line, never an id it could forge. One read, only
  // when a line was carried. A failed read costs the pin, never the run: it picks its own source.
  const anchorSourceId = rawAnchor?.trim()
    ? await loadMessages(openThread.id).then(
        (messages) => sourceIdForAnchor(messages, rawAnchor),
        (err: unknown) => {
          console.warn(
            `[script] anchor source lookup failed (the run picks its own): ${err instanceof Error ? err.message : String(err)}`,
          );
          return null;
        },
      )
    : null;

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
      const recorder = createRunRecorder({ skill: "script", send: sendFrame, persist: questionRunWriter(question) });
      const send = recorder.send;

      try {
        // Stage events now stream from the REAL pipeline boundaries (Generating → Simulating
        // your audience) via onStage — the spine reflects genuine phase timing instead of a
        // single opaque await + a burst (D-02: real boundaries, no fake timers).
        const { blocks, warnings, scrapeAvailable } = await runScriptPipeline({
          ask: rawAsk,
          platform,
          profileRow: profileRow ?? null,
          anchor: rawAnchor,
          audience: activeAudience,
          intent: effectiveIntent,
          allowScrape,
          onStage: (name, status) => send("stage", { name, status }),
          // EVIDENCE frame — the real artifacts this run touched (the proven outliers it is
          // grounded on / the post it resolved), streamed while the pipeline is still working so
          // the loading spine shows the WORK, not just the step name. Additive: a client that
          // does not parse `evidence` is unaffected.
          onEvidence: (evidence) => send("evidence", evidence),
          // One proven video per run: the carried line's video, and the run's source as a receipt
          // (sent only once the card carries it). Additive: an old client ignores the frame.
          sourceId: anchorSourceId,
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

        // ── CONTENT event: script face FIRST (beats+timing+retention+openingBeatSeed+scrollQuote) ──
        // band/fraction deferred to score event (content-first — Pitfall 5 honesty timing)
        send("content", {
          blocks: blocks.map((b) => ({
            type: b.type,
            props: {
              beats: b.props.beats,             // per-beat `filming` cue rides along here (owner 2026-07-22)
              openingBeatSeed: b.props.openingBeatSeed,
              scrollQuote: b.props.scrollQuote,
              model: b.props.model,
              provenance: b.props.provenance,   // new call system: "projected" must ride the FACE — else the live card
                                                // reads "measured" and only self-corrects to "would stop / projected" after a reload.
              personas: b.props.personas,       // S3′: real per-persona reactions → named ambient Room cast (Task B)
              proof: b.props.proof,             // §11f: receipt streams WITH the face (mirrors hooks)
              grounded: b.props.grounded,       // §11f: the RUN had sources even if this card cited none — gates NoSourceNote
              population: b.props.population,    // Audience Sim v2 Stage 2: the N-individual projection → Population·1,000 Sheet (rides the face)
              // Ready-to-film card-level fields (owner 2026-07-22) — forwarded on the FACE so they
              // render live, not only after a reload from the persisted block. undefined → omitted.
              topic: b.props.topic,
              format: b.props.format,
              production: b.props.production,
              // band/fraction deferred to score event (content-first)
            },
          })),
        });

        // ── SCORE event: opener band chip (a beat after the face — content-first) ──
        for (const block of blocks as ScriptCardBlock[]) {
          send("score", {
            openingBeatSeed: block.props.openingBeatSeed,
            band: block.props.band,
            fraction: block.props.fraction,
            model: block.props.model,
          });
        }

        // ── PERSIST: blocks + KC_GEN_VERSION provenance stamp (D-10) ─────────
        if (blocks.length > 0) {
          await insertMessage(
            openThread.id,
            "assistant",
            [
              runHeaderBlock({
                skill: "script",
                audienceLabel: activeAudience?.name,
                platform,
                // The input hook the script was anchored on — the intro cites it verbatim.
                hookLine: rawAnchor,
              }),
              ...blocks,
            ],
            kcStamp().kcGenVersion,
            recorder.forAnswer(),
          );

          // Title the thread as the hooks route does: typed ask > the hook it was written from >
          // the script's opening line (the line the read-repair takes from a script card too).
          // Without this a chat started from Script stayed untitled. Write-once + best-effort —
          // never fails the run.
          await setThreadTitleIfEmpty(
            user.id,
            openThread.id,
            rawAsk.trim() || rawAnchor?.trim() || blocks[0]?.props.openingBeatSeed,
          );
        }

        // ── DONE (S2): emit BEFORE the follow-up turn ────────────────────────
        // Cards are scored + persisted — the run's critical path is complete. The
        // follow-up chat turn below used to block `done`, holding the SSE open and the
        // UI in "streaming" for the seconds the follow-up takes. Emit `done` now; the
        // follow-up streams in afterward (client read loop runs until the server closes).
                // BILL — on delivery only: the cards are persisted above; a run that died
        // never reaches this line, so it never charges.
        if (blocks.length > 0) {
          await billUsage({ userId: user.id, action: "script", tier: creditVerdict.tier });
        }

        send("done", { count: blocks.length });

        // ── FOLLOW-UP TURN (mirrors hooks/route.ts posture) — off critical path (S2) ──
        // One-shot Qwen call — model-authored observation referencing this script run.
        // Non-fatal: caught silently so script-card delivery never blocks on follow-up.
        if (blocks.length > 0) {
          try {
            const card = blocks[0];
            if (!card) throw new Error("no card");
            const followupPrompt = scriptClosingPrompt(
              card.props.beats.slice(0, 3).map((b) => ({ label: b.label, content: b.content.slice(0, 80) })),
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
              await insertMessage(
                openThread.id,
                "assistant",
                [{ type: "markdown", props: { text: followupText.trim() } }],
                kcStamp().kcGenVersion,
              );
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
          message: err instanceof Error ? err.message : "Script generation failed",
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
