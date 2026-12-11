/**
 * first-run-types.ts — the read model of GET /api/funnel/first-run (spec part 2, "Home reads"), shared by the server
 * (first-run-read.ts) and the browser (the provider, the view). Types only: no server code reaches the browser.
 */
import type { BuildKind, BuildStatus } from "./builds";

export interface FirstRunBuild {
  id: string;
  kind: BuildKind;
  status: BuildStatus;
  /** Steps done, 0 to 3. */
  step: number;
  videosRead: number;
  avatarUrl: string | null;
  displayName: string | null;
  /** The latest post's cover once the build has read it (our storage copy once the posts are archived). */
  coverUrl: string | null;
  audienceId: string | null;
  handle: string | null;
  /** Queued or running again after a failure of ours ("Still building…"). */
  retrying: boolean;
}

export type FirstTestStatus = "waiting" | "ready" | "running" | "done" | "failed";

export interface FirstRunTest {
  status: FirstTestStatus;
  /** What the first Test played: the latest post (a link) or an uploaded video; null before it started. */
  subject: "latest" | "upload" | null;
  resultId: string | null;
  /** The result page's sentence (`verdictOf`). */
  headline: string | null;
  /** "watch to the end", 0 to 100 (`headlineOf`). */
  completion: number | null;
  /** The latest post's views as the build read them; null for an upload. */
  views: number | null;
  postedAt: string | null;
}

export interface FirstRunEmail {
  address: string | null;
  confirmed: boolean;
  /** Supabase holds it as `new_email` (the code went out). */
  pending: boolean;
}

export interface FirstRunData {
  plan: boolean;
  goal: "grow" | "sell";
  platform: "tiktok" | "instagram" | null;
  handle: string | null;
  noAccount: boolean;
  build: FirstRunBuild | null;
  test: FirstRunTest;
  email: FirstRunEmail;
}

export interface FirstRunRead {
  userId: string;
  /** Null: Home is the usual Home. */
  firstRun: FirstRunData | null;
  /** The quiet "Confirm your email" line, once the first run is over and the email is not confirmed. */
  confirm: { email: string } | null;
}

export type FirstRunAction =
  | { action: "test_started" }
  /** The first Test's run answered with its stored result's id (`runFirstTest`): that result is the first one. */
  | { action: "test_done"; resultId: string }
  | { action: "test_failed" }
  | { action: "result_seen" }
  | { action: "retry" }
  | { action: "niche"; description: string }
  | { action: "account"; platform: "tiktok" | "instagram"; handle: string };
