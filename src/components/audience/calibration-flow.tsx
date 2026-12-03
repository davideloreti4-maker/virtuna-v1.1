"use client";

/**
 * CalibrationFlow — SSE calibration UX.
 * Personal path: @handle input → POST /api/audiences/calibrate (SSE).
 * Target path: describe textarea → POST /api/audiences/calibrate (SSE).
 *
 * SSE events: status / fallback / error / done (07-03 contract).
 * Honesty spine: fallback = warning-toned notice, NEVER fabricates personas.
 * On done → calls onDone(audience).
 */

import { useState, useRef, useEffect } from "react";
import type { Audience } from "@/lib/audience/audience-types";
import type { RevealData, CalibrationEvidence } from "@/lib/audience/calibration";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AudienceReveal } from "./audience-reveal";
import { ConstellationMark } from "@/components/brand/constellation-mark";
import { CalibrationProgress } from "./calibration-progress";
import type { StageState } from "@/components/thread/progress-checklist";
import { calibrationVocabulary } from "@/lib/audience/calibration-stages";
import { reportSession401 } from "@/lib/auth/session-expired";
import { reportCredit402 } from "@/lib/billing/credit-wall";
import { READING_CARD } from "@/components/reading/reading-section";
import { cn } from "@/lib/utils";
import { WarningCircle } from "@phosphor-icons/react";

interface CalibrationFlowProps {
  audience: Audience;
  onDone: (calibrated: Audience) => void;
  /** Called when the creator chooses to skip calibration and use General. */
  onSkip: () => void;
  /** Prefill the @handle (from the "Calibrate from" source picker / connect deep-link). */
  prefillHandle?: string;
  /** Prefill the target-path description (onboarding's describe door). */
  prefillDescription?: string;
  /** Platform to calibrate against, overriding the audience's (source-picker selection). */
  prefillPlatform?: Audience["platform"];
  /**
   * Skip the idle form and calibrate on mount. For callers that ALREADY asked for the handle or
   * the description and must not ask twice — /welcome, where this component is the second step of
   * onboarding rather than a form in its own right. The caller owns the input; we own the wait.
   *
   * Terminal states are unaffected: error still offers Retry (which drops to the idle form, now
   * prefilled) and every exit still runs through onDone/onSkip.
   */
  autoStart?: boolean;
  /**
   * A second way out of a run that produced no audience, offered next to General.
   *
   * "Continue with General" is a fine ending for someone who already has a working product and
   * was topping it up. It is a bad ending for a NEW account, because General is precisely the
   * uncalibrated state where every card renders "Not tested yet" — the failure path quietly
   * delivers the inert product that onboarding exists to prevent.
   *
   * And the most likely first-run failure is the one with an obvious remedy: `isThin` is
   * "no follower tier AND fewer than 10 videos" (calibration.ts:204), which is a description of a
   * brand-new creator. Their account cannot be read yet, but they can absolutely describe who
   * they are making for — so the other door is offered rather than withheld.
   *
   * When present it takes the PRIMARY slot and General steps down to secondary: recovering is
   * the better outcome, and the buttons should say so.
   */
  secondaryAction?: { label: string; onClick: () => void };
  /**
   * Content to render underneath the spine FOR THE DURATION OF THE WAIT, and only then.
   *
   * The wait is a measured ~128s of nothing the creator can act on. /welcome spends part of it on
   * the three grounding questions the scrape cannot answer (`WaitQuestions`); the other two
   * callers — `audience-form` and `audience-detail` — pass nothing and are unchanged.
   *
   * This is a SLOT, not a feature, and the distinction is load-bearing: onboarding belongs to one
   * of three callers, so what goes here is the caller's decision and only the placement is ours.
   *
   * ⚠️ It is dropped on every terminal phase. `done` is the reveal the wait was spent to earn, and
   * error/fallback are asking for a decision — neither wants a form competing with it. It also
   * means anything mounted here must persist as it goes: `onDone` can fire mid-keystroke.
   */
  duringWait?: React.ReactNode;
  className?: string;
}

type Phase =
  | "idle"
  | "streaming"
  | "fallback"
  | "error"
  | "done";

export function CalibrationFlow({ audience, onDone, onSkip, prefillHandle, prefillDescription, prefillPlatform, autoStart, secondaryAction, duringWait, className }: CalibrationFlowProps) {
  const isPersonal = audience.type === "personal";

  // This component sends a handle on the personal path and a description on the target one — so
  // `isPersonal` IS "has a handle" here, and the plan it draws matches the names the route emits.
  const { plan: calibrationPlan } = calibrationVocabulary(isPersonal);

  const [handle, setHandle] = useState(prefillHandle ?? "");
  const [description, setDescription] = useState(prefillDescription ?? "");
  const [phase, setPhase] = useState<Phase>("idle");
  const [statusMsg, setStatusMsg] = useState("");
  const [fallbackMsg, setFallbackMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [calibratedAudience, setCalibratedAudience] = useState<Audience | null>(null);
  const [revealData, setRevealData] = useState<RevealData | null>(null);
  const [evidence, setEvidence] = useState<CalibrationEvidence | null>(null);
  const [stages, setStages] = useState<StageState[]>([]);
  const readerRef = useRef<ReadableStreamDefaultReader<string> | null>(null);
  const autoStartedRef = useRef(false);

  // autoStart: fire the run once, on mount, for a caller that already collected the input.
  //
  // ⚠️ The ref guard is not defensive tidiness — calibration is a REAL Apify scrape on a metered
  // account, and dev StrictMode invokes this effect twice. The ref survives that double-invoke
  // (same component instance, same ref object), so the second pass is a no-op. Without it every
  // dev visit to /welcome would spend two scrapes instead of one.
  useEffect(() => {
    if (!autoStart || autoStartedRef.current) return;
    autoStartedRef.current = true;
    void startCalibration();
    // Mount-only by design: re-running on a prop change would start a second scrape.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startCalibration() {
    setPhase("streaming");
    setStatusMsg(isPersonal ? "Reading your followers…" : "Analysing your description…");
    setFallbackMsg("");
    setErrorMsg("");
    // A retry must not inherit the previous attempt's spine, or the new run opens with steps
    // already marked done.
    setStages([]);

    const body = isPersonal
      ? {
          handle: handle.replace(/^@/, ""),
          type: "personal",
          platform: prefillPlatform ?? audience.platform,
          goalIntent: audience.goal_intent ?? "grow",
          name: audience.name,
        }
      : {
          description: description.trim(),
          type: "target",
          platform: prefillPlatform ?? audience.platform,
          goalIntent: audience.goal_intent ?? "grow",
          name: audience.name,
        };

    try {
      const res = await fetch("/api/audiences/calibrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, audienceId: audience.id }),
      });

      if (!res.ok || !res.body) {
        // An expired session (the app's session dialog) or the free audience build spent (a 402 with
        // the credit wall's body): that dialog or the wall is the answer, not a failed read of the
        // account. Back to the form, prefilled, with no error.
        if (
          (!res.ok && reportSession401(res.status)) ||
          (res.status === 402 && reportCredit402(402, await res.json().catch(() => null)))
        ) {
          setPhase("idle");
          return;
        }
        setPhase("error");
        setErrorMsg("Calibration failed. Check the handle and try again.");
        return;
      }

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      readerRef.current = reader;

      let buffer = "";
      // Track the SSE event name from `event:` lines — the route emits proper
      // `event: <name>\ndata: <json>` frames (it does NOT put a `type` field in data),
      // so the event name MUST come from the event line (was the stuck-on-streaming bug).
      let currentEvent = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;

        // Parse SSE lines
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (line.startsWith("event: ")) {
            currentEvent = line.slice(7).trim();
            continue;
          }
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim();
          if (!raw || raw === "[DONE]") continue;

          let parsed: {
            type?: string;
            message?: string;
            reason?: string;
            retry?: boolean;
            audience?: Audience;
            reveal?: RevealData;
            name?: string;
            status?: StageState['status'];
          } & Partial<CalibrationEvidence>;
          try {
            parsed = JSON.parse(raw) as typeof parsed;
          } catch {
            continue;
          }

          // Tolerate both: prefer the SSE event name, fall back to a `type` field.
          const evt = currentEvent || parsed.type;
          currentEvent = ""; // consumed

          switch (evt) {
            case "status":
              setStatusMsg(parsed.message ?? "");
              break;
            case "stage":
              // 4d — the SAME three phases the status line already carried, now as spine rows.
              // Last-write-wins per name, order preserved, so a repeated frame cannot duplicate
              // a row and a `done` cannot be overwritten by a stale `active`.
              if (parsed.name && parsed.status) {
                const { name, status } = parsed;
                setStages((prev) => {
                  const i = prev.findIndex((s) => s.name === name);
                  if (i === -1) return [...prev, { name, status }];
                  const next = [...prev];
                  next[i] = { name, status };
                  return next;
                });
              }
              break;
            case "evidence":
              // The account we actually pulled + the posts we are about to watch. Arrives
              // seconds in; the audience it produces takes ~2 more minutes.
              if (parsed.handle) {
                setEvidence({
                  handle: parsed.handle,
                  displayName: parsed.displayName ?? parsed.handle,
                  avatarUrl: parsed.avatarUrl ?? "",
                  followerCount: parsed.followerCount ?? 0,
                  heartCount: parsed.heartCount ?? 0,
                  videoCount: parsed.videoCount ?? 0,
                  videos: parsed.videos ?? [],
                });
              }
              break;
            case "fallback":
              setPhase("fallback");
              setFallbackMsg(parsed.message ?? "");
              return;
            case "error":
              setPhase("error");
              setErrorMsg(parsed.message ?? "Calibration failed. Check the handle and try again.");
              return;
            case "done":
              if (parsed.audience) {
                // Show the reveal showcase (§P.5) and WAIT — onDone (which navigates
                // away) fires only when the user confirms via "Use this audience".
                setCalibratedAudience(parsed.audience);
                setRevealData(parsed.reveal ?? null);
                setPhase("done");
              }
              return;
          }
        }
      }
    } catch {
      setPhase("error");
      setErrorMsg("Calibration failed. Check the handle and try again.");
    }
  }

  // Idle / form state
  if (phase === "idle") {
    return (
      <div className={cn("flex flex-col gap-6", className)}>
        <div>
          <h2 className="text-xl font-semibold text-foreground">Calibrate audience</h2>
          <p className="mt-1 text-sm text-foreground-secondary">
            {isPersonal
              ? "Attila reads your public follower data to shape who reacts in your Reads."
              : "Describe your target audience so Attila can build who reacts in your Reads."}
          </p>
        </div>

        {isPersonal ? (
          <div className="flex flex-col gap-1.5">
            <label className="text-sm text-foreground-secondary" htmlFor="cal-handle">
              Your @handle
            </label>
            <Input
              id="cal-handle"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@yourhandle"
            />
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <label className="text-sm text-foreground-secondary" htmlFor="cal-desc">
              Describe your audience
            </label>
            <textarea
              id="cal-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Small business owners aged 25–45 interested in productivity tools…"
              rows={4}
              className={cn(
                "w-full rounded-lg border border-white/[0.05] bg-white/[0.05] px-3 py-2.5 text-sm text-foreground",
                "placeholder:text-foreground-muted/60 resize-none",
                "focus:outline-none focus:ring-2 focus:ring-white/10 focus:border-white/[0.1]",
              )}
            />
          </div>
        )}

        <div className="flex gap-3 justify-end">
          <Button type="button" variant="secondary" onClick={onSkip}>
            Skip — use General
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => void startCalibration()}
            disabled={isPersonal ? !handle.trim() : !description.trim()}
          >
            Calibrate audience
          </Button>
        </div>
      </div>
    );
  }

  // Streaming / progress state.
  //
  // Calibration runs ~2 minutes (the live @zachking run was 128s) and used to show a mark and
  // one line of text for ALL of it. But the scrape returns within seconds, holding the creator's
  // avatar, follower count and every video cover — the strongest available proof that the work is
  // real. So the moment it lands, the wait stops being a spinner and becomes the account itself,
  // with the posts we are about to watch appearing underneath it.
  if (phase === "streaming") {
    // Before the scrape returns there is no account to draw, so the mark carries the wait
    // alongside the plan — /welcome is an onboarding screen with nothing else on it, and an
    // unbranded spine on an empty page reads as a stall.
    if (!evidence) {
      return (
        <div className={cn("flex flex-col items-center gap-5 py-12", className)}>
          <ConstellationMark width={72} className="opacity-80" />
          <div className="w-full max-w-[420px]">
            <CalibrationProgress
              evidence={null}
              stages={stages}
              plan={calibrationPlan}
              statusMsg={statusMsg}
            />
          </div>
          {/* The pre-evidence branch is the FIRST stretch of the wait, before the account lands —
              the emptiest part of the screen and the one most worth spending. */}
          {duringWait && <WaitSlot className="max-w-[420px]">{duringWait}</WaitSlot>}
        </div>
      );
    }

    return (
      <div className={cn("flex flex-col gap-6 py-8", className)} data-testid="calibration-evidence">
        <CalibrationProgress
          evidence={evidence}
          stages={stages}
          plan={calibrationPlan}
          statusMsg={statusMsg}
          platformLabel={(prefillPlatform ?? audience.platform ?? "tiktok").toUpperCase()}
        />
        {duringWait && <WaitSlot>{duringWait}</WaitSlot>}
      </div>
    );
  }

  // Fallback: thin data — warning-toned, NEVER error/coral, NEVER fabricated (D-06)
  if (phase === "fallback") {
    const handleForMsg = isPersonal ? `@${handle.replace(/^@/, "")}` : audience.name;
    return (
      <div className={cn("flex flex-col gap-4", className)}>
        <div className={cn(READING_CARD, "border-warning/20 bg-warning/5 px-5 py-4 flex gap-3")}>
          <WarningCircle
            weight="fill"
            className="shrink-0 w-5 h-5 mt-0.5"
            style={{ color: "var(--color-warning)" }}
          />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold" style={{ color: "var(--color-warning)" }}>
              {"Couldn't read enough yet"}
            </p>
            <p className="text-sm text-foreground-secondary mt-1">
              {fallbackMsg ||
                `We couldn't read enough from ${handleForMsg} to calibrate a personal audience, so Attila is using General for now. Try again when your account has more public activity.`}
            </p>
          </div>
        </div>
        <div className="flex gap-3 justify-end">
          <Button
            type="button"
            variant={secondaryAction ? "secondary" : "primary"}
            onClick={onSkip}
          >
            Continue with General
          </Button>
          {secondaryAction && (
            <Button type="button" variant="primary" onClick={secondaryAction.onClick}>
              {secondaryAction.label}
            </Button>
          )}
        </div>
      </div>
    );
  }

  // Error: scrape/network failure — distinct from fallback
  if (phase === "error") {
    return (
      <div className={cn("flex flex-col gap-4", className)}>
        <div className={cn(READING_CARD, "border-error/20 bg-error/5 px-5 py-4")}>
          <p className="text-sm font-semibold text-error">Calibration failed</p>
          <p className="text-sm text-foreground-secondary mt-1">
            {errorMsg}
          </p>
        </div>
        <div className="flex flex-wrap gap-3 justify-end">
          <Button type="button" variant="secondary" onClick={onSkip}>
            Use General instead
          </Button>
          {secondaryAction && (
            <Button type="button" variant="secondary" onClick={secondaryAction.onClick}>
              {secondaryAction.label}
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              setPhase("idle");
              setErrorMsg("");
            }}
          >
            Retry
          </Button>
        </div>
      </div>
    );
  }

  // Done: the "it's real" reveal showcase (§P.5) — real account + derived audience.
  if (phase === "done" && calibratedAudience) {
    return (
      <div className={cn("flex flex-col gap-4", className)}>
        <AudienceReveal
          audience={calibratedAudience}
          reveal={revealData}
          onUse={() => onDone(calibratedAudience)}
        />
      </div>
    );
  }

  return null;
}

// The account header and the cover grid that stood here are now CalibrationProgress's, shared
// with /audience/new. This file keeps what is genuinely its own: the idle form, the fallback and
// error terminals, and the done reveal.

/**
 * The `duringWait` slot's frame — a hairline rule and the width the spine uses, so the caller's
 * content reads as part of the wait rather than a second card stacked on it. The `data-slot`
 * attribute is what the slot's tests assert absence against for the callers that pass nothing.
 */
function WaitSlot({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="during-wait"
      className={cn("w-full border-t border-white/[0.06] pt-5", className)}
    >
      {children}
    </div>
  );
}
