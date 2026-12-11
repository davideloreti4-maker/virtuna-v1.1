import type { RunFailureCause } from "@/lib/net/run-failure";
import { setActiveThreadCookie } from "@/lib/threads/active-thread-cookie";

import type { FunnelPlatform } from "./step";

/**
 * The first Test (spec §1 screen 7): in a thread whose active audience is the funnel's, made the open thread (the
 * active-thread cookie), because /api/analyze takes its audience from the open thread (`createOpenThreadLazy`: the
 * cookie's thread, else the newest open one; analyze route ~586-594). The result is found by the facts
 * (`latestResult`), not here. Card 3's goal already shaped the audience at its build.
 */
export type FirstTestInput = { kind: "link"; url: string } | { kind: "upload"; storagePath: string; platform: FunnelPlatform };

/**
 * How a first Test ended without a result.
 * - `failed`: the server answered with a failure, or the Test was never sent (its thread could not be made or
 *   pinned, answer or none): nothing runs.
 * - `untestable`: 422 with a cause that is the link's own for good (a photo post, a video deleted or private): the
 *   same link would fail the same way. A 422 with any other cause, or none, is `failed`: Try again sends it again
 *   (a link run that cannot read its video is unbilled, analyze route ~936-940).
 * - `unknown`: the Test was sent and no answer came (the request died: a lost connection, a phone that suspended the
 *   page), or a gateway's 502 / 504 (the route itself never answers either). Analyze has no `supportsCancellation`:
 *   it runs on and saves its result, so the page waits for it in the facts.
 */
export type FirstTestFailure = "failed" | "untestable" | "unknown";

export class FirstTestError extends Error {
  constructor(
    readonly failure: FirstTestFailure,
    readonly status: number | null,
    options?: { cause?: unknown },
  ) {
    super(`first Test ${failure}${status === null ? "" : ` (${status})`}`, options);
    this.name = "FirstTestError";
  }
}

/** The thread a first Test runs in: the kept one (Try again), and who keeps a thread made here. */
export interface FirstTestThread {
  id?: string;
  made?(id: string): void;
}

const JSON_HEADERS = { "Content-Type": "application/json" } as const;
/** Answers from Vercel's edge, never from the analyze route: the function may still be running. */
const GATEWAY = new Set([502, 504]);
/** The 422 causes (`linkReadFailureCause`, run-failure.ts) that do not pass: `no_media_url` (a photo post) and
 *  `not_found` (deleted or private), on either platform. The usage cap, a download or storage failure and an
 *  unnamed cause pass. */
const LINK_NEVER_READS: ReadonlySet<RunFailureCause> = new Set<RunFailureCause>(["postIsPhoto", "reelIsPhoto", "videoUnavailable", "reelUnavailable"]);

/** Their newest post's link (Instagram parity PR1's route); null when the account has none (its 404 `no_posts`).
 *  Any other answer (another 404, a refusal, a failed read, a 200 without a link) throws. */
export async function latestPostUrl(platform: FunnelPlatform, fetcher: typeof fetch = fetch): Promise<string | null> {
  const res = await fetcher(`/api/account-posts/latest?platform=${platform}`, { cache: "no-store" });
  if (res.status === 404) {
    const { error } = ((await res.json().catch(() => null)) ?? {}) as { error?: unknown };
    if (error === "no_posts") return null;
    throw new Error("latest 404 (not no_posts)");
  }
  if (!res.ok) throw new Error(`latest ${res.status}`);
  const { url } = (await res.json()) as { url?: unknown };
  if (typeof url !== "string" || !url) throw new Error("latest: no url");
  return url;
}

/**
 * Runs the first Test; throws a `FirstTestError` when it ends without a result. Answers the stored result's id
 * (analyze's JSON answer carries it, fresh or from the cache), or null when the answer names none (its row was not
 * stored, or the body could not be read): the run succeeded, with nothing to name it by.
 */
export async function runFirstTest(
  audienceId: string,
  input: FirstTestInput,
  fetcher: typeof fetch = fetch,
  thread: FirstTestThread = {},
): Promise<string | null> {
  /** A request before the Test is sent: any failure, an answer or none, means nothing runs. */
  const before = async (url: string, init: RequestInit): Promise<Response> => {
    try {
      return await fetcher(url, init);
    } catch (e) {
      throw new FirstTestError("failed", null, { cause: e });
    }
  };
  const pin = (id: string) =>
    before(`/api/threads/${id}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ active_audience_id: audienceId }) });

  let threadId: string | null = null;
  if (thread.id) {
    // Try again: the kept thread, pinned again; gone (404), a new one.
    const pinned = await pin(thread.id);
    if (pinned.ok) threadId = thread.id;
    else if (pinned.status !== 404) throw new FirstTestError("failed", pinned.status);
  }
  if (threadId === null) {
    const made = await before("/api/threads/new", { method: "POST", headers: JSON_HEADERS, body: "{}" });
    if (!made.ok) throw new FirstTestError("failed", made.status);
    const { threadId: id } = (await made.json()) as { threadId?: unknown };
    if (typeof id !== "string" || !id) throw new FirstTestError("failed", made.status);
    thread.made?.(id);
    const pinned = await pin(id);
    if (!pinned.ok) throw new FirstTestError("failed", pinned.status);
    threadId = id;
  }
  // The open thread is the one analyze takes its audience from (a kept pointer to another thread would win).
  setActiveThreadCookie(threadId);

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
  let tested: Response;
  try {
    tested = await fetcher("/api/analyze", { method: "POST", headers: { ...JSON_HEADERS, Accept: "application/json" }, body: JSON.stringify(body) });
  } catch (e) {
    throw new FirstTestError("unknown", null, { cause: e });
  }
  if (tested.ok) {
    const { id } = ((await tested.json().catch(() => null)) ?? {}) as { id?: unknown };
    return typeof id === "string" && id ? id : null;
  }
  if (GATEWAY.has(tested.status)) throw new FirstTestError("unknown", tested.status);
  if (tested.status === 422) {
    const { cause } = ((await tested.json().catch(() => null)) ?? {}) as { cause?: unknown };
    const never = typeof cause === "string" && LINK_NEVER_READS.has(cause as RunFailureCause);
    throw new FirstTestError(never ? "untestable" : "failed", 422, { cause });
  }
  throw new FirstTestError("failed", tested.status);
}
