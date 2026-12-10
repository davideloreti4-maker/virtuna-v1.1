// src/lib/tools/live-tools/index.ts
/**
 * The chat's live tools (spec 2026-12-10-router-askback-tools §5): the one door the chat loop calls. A call claims the
 * platform's daily cap first (`cap.ts`, fails closed), so a paused day runs nothing and the model is handed the sentence
 * to tell the creator; a claimed call runs its tool tagged in the usage ledger with the tool's name.
 */
import { withUsageAction } from "@/lib/billing/usage-context";
import { claimLiveCall, type CapClaim } from "@/lib/tools/live-tools/cap";
import { run as runFindVideos } from "@/lib/tools/live-tools/find-videos";
import { run as runReadCreator } from "@/lib/tools/live-tools/read-creator";
import { run as runReadVideo } from "@/lib/tools/live-tools/read-video";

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

/** One tool module's entry point (read-video.ts, find-videos.ts, read-creator.ts). */
type LiveToolRun = (args: Record<string, unknown>, ctx: LiveToolContext) => Promise<LiveToolResult>;

const TOOLS: Readonly<Record<LiveToolName, LiveToolRun>> = {
  read_video: runReadVideo,
  find_videos: runFindVideos,
  read_creator: runReadCreator,
};

/** What a call on a paused day answers: the 21st call of the UTC day, or a counter that could not be read. */
const PAUSED = {
  ok: false,
  error: "live search is paused for today",
  tell_the_creator: "Live search is paused for today. It opens again tomorrow.",
} as const satisfies LiveToolResult;

/** The runner, with the cap and the tool modules injectable for tests. Production uses `runLiveTool`. */
export function createLiveToolRunner(
  deps: { claim?: () => Promise<CapClaim>; tools?: Partial<Record<LiveToolName, LiveToolRun>> } = {},
): LiveToolRunner {
  const claim = deps.claim ?? claimLiveCall;
  return async (name, args, ctx) => {
    if ((await claim()) === "paused") return { ...PAUSED };
    const tool = deps.tools?.[name] ?? TOOLS[name];
    return withUsageAction(name, () => tool(args, ctx));
  };
}

export const runLiveTool: LiveToolRunner = createLiveToolRunner();
