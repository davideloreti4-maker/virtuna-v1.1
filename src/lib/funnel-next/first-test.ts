import type { FunnelPlatform } from "./step";

/**
 * The first Test (spec §1 screen 7): in a new thread whose active audience is the funnel's, because /api/analyze
 * takes its audience from the most recently touched open thread (analyze route ~586-594, 880-890). The result is
 * found by the facts (`latestResult`), not here. Card 3's goal already shaped the audience at its build.
 */
export type FirstTestInput = { kind: "link"; url: string } | { kind: "upload"; storagePath: string; platform: FunnelPlatform };

const JSON_HEADERS = { "Content-Type": "application/json" } as const;

/** Their newest post's link (Instagram parity PR1's route); null when the account has none. Any other answer
 *  (a refusal, a failed read, a 200 without a link) throws. */
export async function latestPostUrl(platform: FunnelPlatform, fetcher: typeof fetch = fetch): Promise<string | null> {
  const res = await fetcher(`/api/account-posts/latest?platform=${platform}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`latest ${res.status}`);
  const { url } = (await res.json()) as { url?: unknown };
  if (typeof url !== "string" || !url) throw new Error("latest: no url");
  return url;
}

export async function runFirstTest(audienceId: string, input: FirstTestInput, fetcher: typeof fetch = fetch): Promise<void> {
  const made = await fetcher("/api/threads/new", { method: "POST", headers: JSON_HEADERS, body: "{}" });
  if (!made.ok) throw new Error(`thread ${made.status}`);
  const { threadId } = (await made.json()) as { threadId: string };

  const pinned = await fetcher(`/api/threads/${threadId}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ active_audience_id: audienceId }) });
  if (!pinned.ok) throw new Error(`pin ${pinned.status}`);

  const body =
    input.kind === "link"
      ? { input_mode: "video_url", video_url: input.url, content_type: "video", thread_id: threadId }
      : {
          input_mode: "video_upload",
          video_storage_path: input.storagePath,
          content_type: "video",
          thread_id: threadId,
          ...(input.platform === "instagram" ? { platform: "instagram" } : {}),
        };
  const tested = await fetcher("/api/analyze", { method: "POST", headers: { ...JSON_HEADERS, Accept: "application/json" }, body: JSON.stringify(body) });
  if (!tested.ok) throw new Error(`test ${tested.status}`);
}
