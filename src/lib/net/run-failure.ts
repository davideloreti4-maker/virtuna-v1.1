/**
 * WHY A RUN FAILED, AND WHAT WE ARE ENTITLED TO SAY ABOUT IT.
 *
 * Two rules, both learned the expensive way:
 *
 * 1. CAUSE BEATS SKILL. `thread-turn.tsx` used to key its error copy by skill alone, so an
 *    Explore run that died offline said "Check the handle or niche" — accusing a handle that is
 *    fine. That is the same defect PR #449 fixed in calibrate, where the client overwrote three
 *    honest server reasons with "Account not found. Check the handle", an accusation the route's
 *    own comment notes "costs the creator another paid scrape to act on". A wrong diagnosis is
 *    not a smaller error than no diagnosis; it is the one the user spends money acting on.
 *
 * 2. NEVER DIAGNOSE WHAT YOU CANNOT SEE. A fetch TypeError is NOT proof of being offline — CORS,
 *    DNS and an unreachable host produce the identical error with the radio up. So the offline
 *    verdict requires `navigator.onLine === false` as corroboration. The converse is never used:
 *    `onLine === true` does not mean reachable (a captive portal reports online while dropping
 *    everything), so nothing here claims connectivity — only the negative is special-cased.
 *
 * The cause reaches the glass as a SENTINEL STRING because `live.error` is typed `string | null`
 * (thread-turn.tsx:106) — an Error object cannot survive that trip.
 */

import type { IngestErrorKind } from "@/lib/scraping/types";

export type RunFailureCause =
  | "offline"
  | "session"
  | "accountScrape"
  | "sourceUnavailable"
  | "sourceNotFound"
  | "noResults"
  | "unsupportedLink"
  | "upstreamLimit"
  | "downloadFailed"
  // A video link whose video could not be read (spec 2026-12-07 §4) — named by the analyze route. A refused
  // download and the usage cap reuse `downloadFailed` / `upstreamLimit` above (Part A).
  | "reelUnavailable"
  | "videoUnavailable"
  | "reelIsPhoto"
  | "postIsPhoto";

/**
 * What a hook writes into its `error` state. Namespaced so it can never collide with a real
 * engine message, and so a sentinel leaking to the glass is obvious rather than plausible.
 */
export const RUN_FAILURE_SENTINEL: Record<RunFailureCause, string> = {
  offline: "maven:run-failure/offline",
  session: "maven:run-failure/session",
  accountScrape: "maven:run-failure/account-scrape",
  sourceUnavailable: "maven:run-failure/source-unavailable",
  sourceNotFound: "maven:run-failure/source-not-found",
  noResults: "maven:run-failure/no-results",
  unsupportedLink: "maven:run-failure/unsupported-link",
  upstreamLimit: "maven:run-failure/upstream-limit",
  downloadFailed: "maven:run-failure/download-failed",
  reelUnavailable: "maven:run-failure/reel-unavailable",
  videoUnavailable: "maven:run-failure/video-unavailable",
  reelIsPhoto: "maven:run-failure/reel-is-photo",
  postIsPhoto: "maven:run-failure/post-is-photo",
};

/**
 * The two sentences of spec 2026-12-07 §4, for a server route that sends its own message (calibrate,
 * account read). `CAUSE_COPY` below draws the same words, split at the full stop.
 *   - the usage cap (`upstream_limit` / `[apify:quota]`): Apify refused to start, so nothing ran;
 *   - a video file that would not download (`download_failed`) after the post was found.
 */
export const UPSTREAM_LIMIT_MESSAGE = "Attila can't read videos right now. Nothing was charged.";
export const DOWNLOAD_FAILED_MESSAGE = "Couldn't read the video. Nothing was charged.";

/**
 * The chat's one line for a turn that broke (spec 2026-12-07-chat-turn-durability §4.5): the route's
 * `error` frame always carries it, and the chat stream writes it into its `error` whatever the frame
 * says, so a provider's raw message never reaches the glass. Not a sentinel: it is the copy itself,
 * and the new-look turn draws it as the cut-off line with "Retry the rest" (`CutOffLine`).
 */
export const CUT_OFF_LINE = "The answer was cut off.";

/** The user pressed Stop, or the component unmounted. Not a failure; it must draw nothing. */
export function isAbort(err: unknown): boolean {
  return !!err && typeof err === "object" && (err as { name?: unknown }).name === "AbortError";
}

/**
 * Identified by a FLAG rather than `instanceof`, so the check survives module duplication —
 * the same reason `isCreditWallRefusal` works this way.
 */
function isSessionRefusal(err: unknown): boolean {
  return (
    !!err && typeof err === "object" && (err as { sessionExpired?: unknown }).sessionExpired === true
  );
}

/**
 * The account read's route said the platform would not load the posts (`cause: "scrape_failed"`):
 * the scrape was refused or came back empty. Flagged by the stream hook, the same way as the session.
 */
function isAccountScrapeFailure(err: unknown): boolean {
  return (
    !!err && typeof err === "object" && (err as { accountScrapeFailed?: unknown }).accountScrapeFailed === true
  );
}

/**
 * WHY the videos could not be loaded, as the video source's own classification names it
 * (`ApifyRunError` in lib/scraping/apify-provider.ts writes `[apify:<kind>]` into its message, and
 * a route that forwards `err.message` — Explore does — carries it here intact). The pattern is
 * repeated rather than imported: that module is server-only and this one runs in the browser.
 * `run-failure.test.ts` builds a real `ApifyRunError` to keep the two in step.
 *
 * Only ONE kind is about what the creator typed: the run finished and found nothing. A usage cap, a
 * failed run and a run that did not finish in time are ours, and the copy for them must never send
 * the creator back to re-check a handle that is fine. The usage cap has its own cause
 * (`upstreamLimit`, spec 2026-12-07 §4), as does a video file that would not download
 * (`downloadFailed`, read off an `IngestError`'s message). A hook can also name any of the four with
 * a flag (`sourceUnavailable` / `sourceNotFound` / `upstreamLimit` / `downloadFailed`), the way the
 * session refusal is named.
 */
const SOURCE_KIND_TAG = /\[apify:(not_found_or_private|provider_unavailable|timed_out|quota)\]/;
/** `IngestError[<kind>]: <url>` — an IngestError's own message, for the two kinds with their own copy. */
const INGEST_KIND_TAG = /IngestError\[(upstream_limit|download_failed)\]/;

type SourceFailure = "sourceUnavailable" | "sourceNotFound" | "upstreamLimit" | "downloadFailed";

function sourceFailureOf(err: unknown): SourceFailure | null {
  if (!err || typeof err !== "object") return null;
  const e = err as {
    sourceUnavailable?: unknown;
    sourceNotFound?: unknown;
    upstreamLimit?: unknown;
    downloadFailed?: unknown;
    message?: unknown;
  };
  if (e.upstreamLimit === true) return "upstreamLimit";
  if (e.downloadFailed === true) return "downloadFailed";
  if (e.sourceNotFound === true) return "sourceNotFound";
  if (e.sourceUnavailable === true) return "sourceUnavailable";
  if (typeof e.message !== "string") return null;
  const ingest = INGEST_KIND_TAG.exec(e.message)?.[1];
  if (ingest) return ingest === "upstream_limit" ? "upstreamLimit" : "downloadFailed";
  const kind = SOURCE_KIND_TAG.exec(e.message)?.[1];
  if (!kind) return null;
  // The usage cap does not lift in a few minutes, so it is not "try again in a few minutes".
  if (kind === "quota") return "upstreamLimit";
  return kind === "not_found_or_private" ? "sourceNotFound" : "sourceUnavailable";
}

/**
 * An Explore search that found nothing to show (the route's `cause: "no_results"` frame). Flagged
 * by the stream hook. Not a failure of the source and not ours: the search ran and nothing in it
 * stood out.
 */
function isEmptyResult(err: unknown): boolean {
  return !!err && typeof err === "object" && (err as { noResults?: unknown }).noResults === true;
}

/**
 * Remix refused a link that is not a TikTok or Instagram video (the route's 400,
 * `REMIX_UNSUPPORTED_LINK` in lib/tools/skill-capabilities.ts), before anything ran. Flagged by the
 * stream hook. It is about what was pasted, and nothing of ours failed.
 */
function isUnsupportedLink(err: unknown): boolean {
  return !!err && typeof err === "object" && (err as { unsupportedLink?: unknown }).unsupportedLink === true;
}

export function classifyRunFailure(err: unknown): RunFailureCause | null {
  if (isAbort(err)) return null;
  if (isSessionRefusal(err)) return "session";
  if (isAccountScrapeFailure(err)) return "accountScrape";
  if (isEmptyResult(err)) return "noResults";
  if (isUnsupportedLink(err)) return "unsupportedLink";
  const source = sourceFailureOf(err);
  if (source) return source;

  const isNetworkTypeError = err instanceof TypeError;
  const browserSaysOffline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (isNetworkTypeError && browserSaysOffline) return "offline";

  return null;
}

/** Is `x` one of this module's causes? A cause the client does not know is never trusted. */
export function isRunFailureCause(x: unknown): x is RunFailureCause {
  return typeof x === "string" && Object.prototype.hasOwnProperty.call(RUN_FAILURE_SENTINEL, x);
}

/**
 * The cause a video link that could not be read names (spec 2026-12-07 §4), by the ingest kind
 * (lib/scraping/types IngestErrorKind) and the link's platform. Instagram says "reel", TikTok "video".
 * A refused download and the usage cap are the causes the build routes already name (`downloadFailed`,
 * `upstreamLimit`). `scrape_failed`, every other kind, and a failure that was not an ingest error (null)
 * name NO cause: the Test keeps its generic failure copy.
 */
export function linkReadFailureCause(kind: IngestErrorKind | null, platform: "tiktok" | "instagram"): RunFailureCause | null {
  switch (kind) {
    case "not_found":
      return platform === "instagram" ? "reelUnavailable" : "videoUnavailable";
    case "no_media_url":
      return platform === "instagram" ? "reelIsPhoto" : "postIsPhoto";
    case "download_failed":
      return "downloadFailed";
    case "upstream_limit":
      return "upstreamLimit";
    default:
      return null;
  }
}

/**
 * THE WHOLE CATCH POLICY, IN ONE CALL — what a stream hook should put in its `error` state.
 *
 * Returns `null` when the failure must draw NOTHING (an abort is the user's own Stop). Otherwise
 * returns the sentinel when the cause is nameable, and the error's own message when it is not.
 *
 * It exists because eight stream hooks would otherwise carry eight copies of the same four lines,
 * and eight copies drift. That drift is invisible by construction: a hook that quietly stops
 * classifying does not fail — it just renders the generic "dropped out" again, which is the exact
 * defect this module was written to remove.
 */
export function resolveRunError(err: unknown, fallback: string): string | null {
  if (isAbort(err)) return null;

  const cause = classifyRunFailure(err);
  if (cause) return RUN_FAILURE_SENTINEL[cause];

  return err instanceof Error ? err.message : fallback;
}

type Copy = { headline: string; body: string; retryLabel: string };

/** Cause copy — outranks every skill's copy, because the cause is the more specific truth. */
const CAUSE_COPY: Record<RunFailureCause, Copy> = {
  offline: {
    headline: "You’re offline.",
    body: "That run never left the device — nothing was charged. It’ll work once you’re back on.",
    retryLabel: "Retry once you’re back online",
  },
  session: {
    headline: "You’ve been signed out.",
    body: "Your session ended before that run started — nothing was charged. Sign in again to pick up where you left off.",
    retryLabel: "Retry after signing in",
  },
  // Named by the account read's route. Its skill copy below (then "Check the handle") blamed a
  // handle the creator never typed here (it is their own, from their audience) when TikTok blocked
  // the posts scrape or sent nothing back: measured live twice, 2026-11-26. The route keeps this
  // cause for exactly that case; a failure that is OURS arrives as `sourceUnavailable` or unnamed.
  accountScrape: {
    headline: "Couldn’t read your account just now.",
    // Platform-neutral since the account read also reads Instagram (spec 2026-12-07 §2-A).
    body: "We couldn’t load your posts this time. Try again in a few minutes. Nothing was charged.",
    retryLabel: "Retry the account read",
  },
  // A failed run, or a run that did not finish in time (the usage cap is `upstreamLimit`). Ours, so
  // it says so, and it asks for nothing but a retry: until 2026-12-06 every one of these read
  // "Check the handle".
  sourceUnavailable: {
    headline: "Couldn’t load the videos just now.",
    body: "That’s on our side, not your handle or link. Nothing was charged. Try again in a few minutes.",
    retryLabel: "Retry",
  },
  // The ONE cause that is about what was typed: the run finished and there was nothing to read.
  sourceNotFound: {
    headline: "Couldn’t find that account.",
    body: "Check the handle or link is right and the account is public, then try again. Nothing was charged.",
    retryLabel: "Retry",
  },
  // The search ran and nothing in it stood out. Nothing broke, so nothing here says it did.
  noResults: {
    headline: "No standout videos found.",
    body: "Nothing in that search beat its creator’s usual numbers. Nothing was charged. Try a different search.",
    retryLabel: "Search again",
  },
  // Remix's refusal of a link that is not a TikTok or Instagram video. Headline and body are the
  // route's own sentence (`REMIX_UNSUPPORTED_LINK.message`), split at its full stop: the turn draws
  // copy, never a raw message, and without this cause it drew "The generation or SIM-1 pass dropped
  // out" for a run that never started. `run-failure.test.ts` holds the two to the route's constant.
  unsupportedLink: {
    headline: "Remix works with TikTok and Instagram links.",
    body: "Paste a TikTok or Instagram video link. Nothing was charged.",
    retryLabel: "Retry",
  },
  // The usage cap (spec 2026-12-07 §4): Apify refused to start the run, so nothing ran. Ours, and
  // it does not lift in minutes, so the label does not promise a quick retry.
  upstreamLimit: {
    headline: "Attila can't read videos right now.",
    body: "Nothing was charged.",
    retryLabel: "Try again later",
  },
  // The post was found and its video file would not download (spec 2026-12-07 §4).
  downloadFailed: {
    headline: "Couldn't read the video.",
    body: "Nothing was charged.",
    retryLabel: "Retry",
  },
  // Spec 2026-12-07 §4 — a video link whose video could not be read. The analyze route ended the
  // run unbilled (it bills only a delivered result). The spec's sentence, split at its first full
  // stop; Instagram says "reel", a TikTok link the same sentence with "video". A refused download
  // and the usage cap use `downloadFailed` / `upstreamLimit` above.
  reelUnavailable: {
    headline: "We couldn’t open that reel.",
    body: "It may be private or deleted. Nothing was charged.",
    retryLabel: "Retry the video test",
  },
  videoUnavailable: {
    headline: "We couldn’t open that video.",
    body: "It may be private or deleted. Nothing was charged.",
    retryLabel: "Retry the video test",
  },
  reelIsPhoto: {
    headline: "That post is a photo.",
    body: "Paste a reel link. Nothing was charged.",
    retryLabel: "Retry the video test",
  },
  postIsPhoto: {
    headline: "That post is a photo.",
    body: "Paste a video link. Nothing was charged.",
    retryLabel: "Retry the video test",
  },
};

/**
 * Per-skill copy, for a failure NO cause was named for. The generative skills share the default;
 * these two fail on an EXTERNAL fetch, which the generic "the generation or SIM-1 pass dropped
 * out" would misdescribe.
 *
 * ⚠️ An unnamed failure is, by definition, one we cannot blame on the creator. Both bodies used to
 * say "Check the handle…", so a usage cap, a crashed run and our own errors all sent the creator
 * to re-enter a handle that was fine. "Check the handle" now belongs to `sourceNotFound` alone.
 */
const SKILL_COPY: Record<string, Copy> = {
  explore: {
    headline: "Couldn’t reach that source.",
    body: "We couldn’t load videos for that handle or niche just now. That’s on our side — nothing was charged. Try again in a few minutes.",
    retryLabel: "Retry the Explore pull",
  },
  account: {
    headline: "Couldn’t read that account.",
    body: "We couldn’t load its videos just now. That’s on our side — nothing was charged. Try again in a few minutes.",
    retryLabel: "Retry the account read",
  },
};

const DEFAULT_COPY: Copy = {
  headline: "Couldn’t finish that run.",
  body: "The generation or SIM-1 pass dropped out. Tap to retry — nothing was charged.",
  retryLabel: "Retry the run",
};

/**
 * Read the cause back OFF a hook's `error` state — the inverse of `resolveRunError`.
 *
 * `runErrorCopy` is enough for the surfaces that render nothing but this module's copy. The
 * BESPOKE surfaces need the question answered separately: the composer's Test turn owns skill copy
 * good enough to keep ("a private, deleted or region-locked post will do that" is the likeliest
 * truth for a /go visitor) and must show it whenever no cause was named — but must be overruled
 * the moment one is, because that same sentence accuses a file that is fine.
 *
 * Returns null for an unnamed failure, which is the common case and is not an error.
 */
export function runFailureCauseOf(
  error: string | null | undefined,
): RunFailureCause | null {
  for (const cause of Object.keys(RUN_FAILURE_SENTINEL) as RunFailureCause[]) {
    if (error === RUN_FAILURE_SENTINEL[cause]) return cause;
  }
  return null;
}

/** Cause first, skill second, default last. */
export function runErrorCopy(error: string | null | undefined, skill: string): Copy {
  const cause = runFailureCauseOf(error);
  if (cause) return CAUSE_COPY[cause];
  return SKILL_COPY[skill] ?? DEFAULT_COPY;
}
