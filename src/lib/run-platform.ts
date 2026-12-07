/**
 * run-platform.ts — the platform a run is written for.
 *
 * The audience's own platform when it names one (an account's audience carries the platform it was
 * read from), else the first platform the creator picked at /start (`creator_profiles.target_platforms`),
 * else TikTok. Before this the second step did not exist: a creator who picked Instagram and ran on
 * the General audience (which names no platform) had every run written for TikTok.
 */
export type RunPlatform = "tiktok" | "instagram" | "youtube";

const RUN_PLATFORMS: readonly string[] = ["tiktok", "instagram", "youtube"];

function isRunPlatform(value: unknown): value is RunPlatform {
  return typeof value === "string" && RUN_PLATFORMS.includes(value);
}

export function runPlatform(
  audiencePlatform: string | null | undefined,
  profilePlatforms?: readonly string[] | null,
): RunPlatform {
  if (isRunPlatform(audiencePlatform)) return audiencePlatform;
  return profilePlatforms?.find(isRunPlatform) ?? "tiktok";
}
