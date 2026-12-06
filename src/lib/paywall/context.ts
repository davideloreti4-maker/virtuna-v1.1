/** The paywall's words in the creator's terms (funnel spec 3.5), from the guide's read. Client-safe. */
import type { GuideRead } from "@/lib/guide/guide-read";
import { GOALS, type Goal, type Platform } from "@/lib/onboarding/answers";

import type { PaywallContext } from "./open";

const PLATFORMS: ReadonlySet<string> = new Set(["tiktok", "instagram"]);
/** The app's `primary_goal` set, as part 1 stores it (`GOALS` in `answers.ts`). */
const GOAL_SET: ReadonlySet<string> = new Set<string>(GOALS);

export function paywallContextOf(read: GuideRead | null): PaywallContext {
  if (!read) return {};
  const context: PaywallContext = {};
  if (read.niche) context.niche = read.niche;
  const platform = read.platforms.find((p) => PLATFORMS.has(p));
  if (platform) context.platform = platform as Platform;
  if (read.tiktokHandle) context.handle = read.tiktokHandle;
  if (read.goal && GOAL_SET.has(read.goal)) context.goal = read.goal as Goal;
  if (read.displayName) context.displayName = read.displayName;
  return context;
}
