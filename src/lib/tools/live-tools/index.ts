// src/lib/tools/live-tools/index.ts
/**
 * The chat's live tools (spec 2026-12-10-router-askback-tools §5): the one door the chat loop calls. Each call runs in a
 * usage scope tagged with the tool's name. A tool's free `check` answers first (bad arguments, a cached refusal, a
 * library hit) without a slot; anything else claims the platform's daily cap (`cap.ts`, fails closed), so a paused day
 * runs nothing and the model is handed the sentence to tell the creator. An ok answer is marked delivered, so its spend
 * counts on the creator's weekly meter (spec §5); a failed one never does.
 */
import { markDelivered } from "@/lib/billing/cost-ledger";
import { withUsageAction } from "@/lib/billing/usage-context";
import { keepAlive } from "@/lib/server/keep-alive";
import { claimLiveCall, type CapClaim } from "@/lib/tools/live-tools/cap";
import * as findVideos from "@/lib/tools/live-tools/find-videos";
import * as readCreator from "@/lib/tools/live-tools/read-creator";
import * as readVideo from "@/lib/tools/live-tools/read-video";

export type LiveToolName = "read_video" | "find_videos" | "read_creator";

export type LiveToolResult =
  | { ok: true; result: Record<string, unknown>; blocks?: unknown[] }
  | { ok: false; error: string; tell_the_creator?: string };

export interface LiveToolContext {
  platform: "tiktok" | "instagram" | "youtube";
  niche: string | null;
  signal?: AbortSignal;
}

export type LiveToolRunner = (name: LiveToolName, args: Record<string, unknown>, ctx: LiveToolContext) => Promise<LiveToolResult>;

/**
 * One tool module (read-video.ts, find-videos.ts, read-creator.ts). `check` runs before the cap is claimed: a result
 * from it is the answer and no slot is spent (null: go on and claim). `run` does the work that spends.
 */
export interface LiveTool {
  check?: (args: Record<string, unknown>, ctx: LiveToolContext) => LiveToolResult | null | Promise<LiveToolResult | null>;
  run: (args: Record<string, unknown>, ctx: LiveToolContext) => Promise<LiveToolResult>;
}

const TOOLS: Readonly<Record<LiveToolName, LiveTool>> = {
  read_video: readVideo,
  find_videos: findVideos,
  read_creator: readCreator,
};

/** What a call on a paused day answers: the 21st call of the UTC day, or a counter that could not be read. */
const PAUSED = {
  ok: false,
  error: "live search is paused for today",
  tell_the_creator: "Live search is paused for today. It opens again tomorrow.",
} as const satisfies LiveToolResult;

/** The runner, with the cap and the tool modules injectable for tests. Production uses `runLiveTool`. */
export function createLiveToolRunner(
  deps: { claim?: () => Promise<CapClaim>; tools?: Partial<Record<LiveToolName, LiveTool>> } = {},
): LiveToolRunner {
  const claim = deps.claim ?? claimLiveCall;
  return (name, args, ctx) => {
    const tool = deps.tools?.[name] ?? TOOLS[name];
    return withUsageAction(name, async () => {
      // A check's answer spends no slot; anything else claims one first.
      let result = await tool.check?.(args, ctx);
      if (!result) result = (await claim()) === "paused" ? { ...PAUSED } : await tool.run(args, ctx);
      // Inside the tool's own scope, so only its rows are marked; from the turn's scope it would mark the chat's too.
      if (result.ok) keepAlive(markDelivered(name));
      return result;
    });
  };
}

export const runLiveTool: LiveToolRunner = createLiveToolRunner();
