/**
 * test-from.ts — "Test on my viewers" from a library video's page (funnel spec 3.3, screen 9): the page
 * leaves the video's TikTok or Instagram link here and opens a new chat; Home's composer takes it on that
 * blank chat and runs its own Test on the link (`input_mode: "video_url"`), on the creator's audience, as
 * if they had picked Test, pasted the link and pressed send. The same shape as `remix-from.ts`: module
 * memory, never an address (a link must not start a paid run), taken once, within a minute of the press.
 * No React.
 */
import { parseVideoLink } from "@/lib/platform/video-link";

export const TEST_FROM_MS = 60_000;
const CLOCK_AHEAD_MS = 1_000;

export interface TestFrom {
  url: string;
}

let left: (TestFrom & { at: number }) | null = null;

export function leaveTestFrom(request: { url: string | null; platform: string | null }, now: number = Date.now()): boolean {
  const url = (request.url ?? "").trim();
  const platform = (request.platform ?? "").trim().toLowerCase();
  const link = parseVideoLink(url);
  if (link === null || link.platform !== platform) {
    left = null;
    return false;
  }
  left = { url, at: now };
  return true;
}

export function takeTestFrom(now: number = Date.now()): TestFrom | null {
  const entry = left;
  left = null;
  if (entry === null) return null;
  if (entry.at > now + CLOCK_AHEAD_MS || now - entry.at > TEST_FROM_MS) return null;
  return { url: entry.url };
}
