import type { IntentLens } from "@/lib/audience/intent-lens";
import type { BuildRequest } from "@/lib/audience-next/build-request";
import { applyEvent, endOfStream, startBuild, type BuildState } from "@/lib/audience-next/build-state";
import { readBuildStream } from "@/lib/audience-next/build-stream";

import type { FunnelPlatform } from "./step";

/**
 * The funnel's build (spec 2026-12-07 handle-first, §1 screens 2–4): today's calibrate stream, started from the app
 * page after cards 2 and 3 (card 3's answer is its goal, owner ruling 2026-12-07), so the landing's navigation
 * cannot cut it. No niche stand-in for a thin account.
 */
export interface FunnelBuildRequest {
  handle: string;
  type: "personal" | "target";
  platform: FunnelPlatform;
  /** Card 3: "More views" → grow, "More sales" → sell. */
  goalIntent: IntentLens;
  name: string;
  nicheFallback: false;
}

export function funnelBuildRequest(handle: string, platform: FunnelPlatform, isOwn: boolean, goal: IntentLens): FunnelBuildRequest {
  return { handle, type: isOwn ? "personal" : "target", platform, goalIntent: goal, name: `@${handle}`, nicheFallback: false };
}

/** Card 4's account: what the stream's `evidence` frame says. */
export interface FunnelEvidence {
  handle: string;
  name: string | null;
  followers: number | null;
  picture: string | null;
  covers: string[];
}

export type FunnelBuildOutcome =
  | { kind: "made"; audienceId: string }
  | { kind: "unreadable" }
  /** The route's own failure: an error frame (its sentence, or null), or a refusal (`status`: 401 is a session gone,
   *  which the page makes again once before it shows the failure). */
  | { kind: "ours"; sentence: string | null; status?: number }
  | { kind: "pay-first" }
  | { kind: "lost" };

export interface FunnelBuildListener {
  state(s: BuildState): void;
  evidence(e: FunnelEvidence): void;
  /** The `done` frame was read: the audience exists (the route still stores the account's posts until it closes). */
  made(audienceId: string): void;
}

/** The building view's request: it reads only the handle and the step names. `BuildRequest` is TikTok-only until
 *  Instagram parity PR1 widens it (Task 17 passes the platform through). */
function shownRequest(r: FunnelBuildRequest): BuildRequest {
  return { handle: r.handle, type: r.type, platform: "tiktok", goalIntent: r.goalIntent, name: r.name };
}

/** The read's last state when no word came from the server (it may still be reading): failed, marked lost. */
function lostState(s: BuildState): BuildState {
  const last = endOfStream(s);
  return s.phase === "running" ? { ...last, lost: true } : last;
}

export async function runFunnelBuild(request: FunnelBuildRequest, on: FunnelBuildListener, fetcher: typeof fetch = fetch): Promise<FunnelBuildOutcome> {
  let s = startBuild(shownRequest(request));
  on.state(s);
  /** Every way out tells the listener the read's last state, so the card never shows a stale "running". */
  const end = (outcome: FunnelBuildOutcome, last: BuildState = endOfStream(s)): FunnelBuildOutcome => {
    on.state(last);
    return outcome;
  };
  let res: Response;
  try {
    res = await fetcher("/api/audiences/calibrate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch {
    return end({ kind: "lost" }, lostState(s));
  }
  // The pay-first card replaces the build: the listener gets the state before the start (as the app's own read goes
  // back to idle on a credit 402), never a failure whose sentence blames the handle.
  if (res.status === 402) return end({ kind: "pay-first" }, s);
  if (!res.ok) return end({ kind: "ours", sentence: null, status: res.status });
  if (!res.body) return end({ kind: "ours", sentence: null });

  let made: string | null = null;
  let unreadable = false;
  // An error frame is final (the route returns after every one), with or without a sentence: never lost.
  let failed = false;
  let sentence: string | null = null;
  try {
    for await (const e of readBuildStream(res.body)) {
      if (e.type === "evidence") on.evidence({ handle: e.handle, name: e.name, followers: e.followers, picture: e.picture, covers: e.covers });
      if (e.type === "fallback") unreadable = true;
      if (e.type === "error") {
        failed = true;
        unreadable = e.unreadable;
        sentence = e.message;
      }
      s = applyEvent(s, e);
      on.state(s);
      if (e.type === "done" && made === null) {
        made = e.audienceId;
        on.made(made);
      }
      // Too little to read, or failed: the outcome is known, so the read stops here (as the app's own read does). A
      // connection that breaks after it cannot turn it into "lost".
      if (s.phase === "thin" || s.phase === "failed") break;
    }
  } catch {
    return made ? end({ kind: "made", audienceId: made }) : end({ kind: "lost" }, lostState(s));
  }
  if (made) return end({ kind: "made", audienceId: made });
  if (unreadable) return end({ kind: "unreadable" });
  if (failed) return end({ kind: "ours", sentence });
  return end({ kind: "lost" }, lostState(s));
}
