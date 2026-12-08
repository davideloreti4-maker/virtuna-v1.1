/**
 * apify-errors.ts — why an Apify call produced nothing usable, in the words each caller needs.
 *
 * Two vocabularies, one module:
 *   - `ApifyFailureKind`, carried as `[apify:<kind>]` in a message (2026-12-06): what the calibrate,
 *     account-read, connect and outcomes routes read back with `apifyFailureKind`.
 *   - `classifyApifyError` (2026-12-07, spec §4): the `IngestErrorKind` for a single-video pull that
 *     threw — `upstream_limit` when Apify refused because the account's usage is spent, else
 *     `scrape_failed`.
 *
 * Moved out of apify-provider.ts so the TikTok provider and the Instagram scraper (instagram.ts)
 * share it without importing each other. apify-provider.ts re-exports the names it always exported.
 */

// ── Why a pull produced nothing usable ────────────────────────────────────────
/**
 * `.call()` resolves after `waitSecs` WHATEVER state the run is in, and a refused run throws a
 * client error. Until 2026-12-06 nothing here looked at either: the monthly usage cap, a crashed
 * actor, a run still going when the wait ended and a genuinely private account all came out as
 * "No profile data returned for handle" (or as an empty list), and every route printed that as
 * "Check the handle and try again" — sending the creator to re-enter a correct handle.
 *
 * Only `not_found_or_private` is about what the creator typed. The other three are ours.
 */
export type ApifyFailureKind =
  /** The run SUCCEEDED and had nothing usable: no such account or post, or it is private. */
  | "not_found_or_private"
  /** The run FAILED / was ABORTED, the API answered an error, or the network dropped. */
  | "provider_unavailable"
  /** The run was still READY / RUNNING when the wait ended, or the platform timed it out. */
  | "timed_out"
  /** The usage cap: HTTP 402, or the platform's monthly hard-limit refusal. */
  | "quota";

const APIFY_FAILURE_KINDS: readonly string[] = [
  "not_found_or_private",
  "provider_unavailable",
  "timed_out",
  "quota",
];

/** `[apify:<kind>]` — how the kind rides in a message (see ApifyRunError). */
const KIND_TAG = /\[apify:([a-z_]+)\]/;

/** The usage cap in the API's own words: both measured refusals (see apifyClientErrorKind). */
const USAGE_CAP_WORDS = /usage hard limit|not-enough-usage|remaining usage/i;

function taggedKind(message: string): ApifyFailureKind | null {
  const kind = KIND_TAG.exec(message)?.[1];
  return kind && APIFY_FAILURE_KINDS.includes(kind) ? (kind as ApifyFailureKind) : null;
}

/**
 * A pull that produced nothing usable, with the reason. Thrown only where this provider already
 * threw (and where a failed run used to pass for an empty result); success returns are untouched.
 *
 * The kind is ALSO written into the message, because two callers this file does not own keep
 * only the text: calibration.ts and account-read.ts both return `{ error: "scrape_failed",
 * message: err.message }`. `apifyFailureKind` reads it back from either form.
 */
export class ApifyRunError extends Error {
  readonly kind: ApifyFailureKind;

  constructor(kind: ApifyFailureKind, message: string, cause?: unknown) {
    super(`${message} [apify:${kind}]`);
    this.name = "ApifyRunError";
    this.kind = kind;
    if (cause !== undefined) {
      this.cause = cause;
    }
  }
}

/**
 * Classify a finished `.call()` result. `usable` is how many items the caller could actually
 * use: anything usable is `ok` whatever the run's state (a run cut short that still wrote rows
 * keeps them). With nothing usable, the run's own status says whose failure it was. A run that
 * reports no status at all reads as SUCCEEDED — nothing in hand accuses the provider.
 */
export function classifyApifyRun(
  run: { status?: string } | null | undefined,
  usable: number,
): "ok" | ApifyFailureKind {
  if (usable > 0) return "ok";
  switch (run?.status) {
    case "FAILED":
    case "ABORTING":
    case "ABORTED":
      return "provider_unavailable";
    case "READY":
    case "RUNNING":
    case "TIMING-OUT":
    case "TIMED-OUT":
      return "timed_out";
    default:
      return "not_found_or_private";
  }
}

/**
 * Classify an error the Apify client threw. The usage cap arrives in two measured shapes: HTTP 402
 * `not-enough-usage-to-run-paid-actor` ("Your remaining usage … isn't enough for this run") and
 * HTTP 403 `platform-feature-disabled` ("Monthly usage hard limit exceeded"). Everything else — a
 * 5xx, a bad token, a dropped connection — is the provider being unavailable. A thrown error is
 * never the creator's mistake: a missing account is an empty dataset, not an exception.
 *
 * (Named `classifyApifyError` until 2026-12-07; that name now belongs to the IngestError answer below.)
 */
export function apifyClientErrorKind(err: unknown): ApifyFailureKind {
  const e = (err && typeof err === "object" ? err : {}) as {
    statusCode?: unknown;
    type?: unknown;
    message?: unknown;
  };
  const said = `${typeof e.type === "string" ? e.type : ""} ${typeof e.message === "string" ? e.message : ""}`;
  if (e.statusCode === 402 || USAGE_CAP_WORDS.test(said)) {
    return "quota";
  }
  return "provider_unavailable";
}

/**
 * The IngestError kind for a single-video pull whose actor call threw (spec 2026-12-07 §4):
 * `upstream_limit` when Apify refused to run because the account's usage is spent — the monthly hard
 * limit (403 `platform-feature-disabled`, "Monthly usage hard limit exceeded") or the pre-run
 * reservation (402 `not-enough-usage-to-run-paid-actor`) — and `scrape_failed` for anything else.
 *
 * It reads the raw client error, an `ApifyRunError` the provider already typed (its `kind`, or its
 * `[apify:quota]` tag when only the text survived), and the `cause` chain, so the answer does not
 * depend on which layer wrapped the error first. Both platforms' single-video pulls use it.
 */
export function classifyApifyError(err: unknown): "upstream_limit" | "scrape_failed" {
  return isUsageCap(err, 0) ? "upstream_limit" : "scrape_failed";
}

function isUsageCap(err: unknown, depth: number): boolean {
  if (depth > 4 || err === null || err === undefined) return false;
  if (typeof err === "string") return taggedKind(err) === "quota" || USAGE_CAP_WORDS.test(err);
  if (typeof err !== "object") return false;
  const e = err as { kind?: unknown; message?: unknown; cause?: unknown };
  if (e.kind === "quota" || e.kind === "upstream_limit") return true;
  if (apifyClientErrorKind(err) === "quota") return true;
  if (typeof e.message === "string" && taggedKind(e.message) === "quota") return true;
  return isUsageCap(e.cause, depth + 1);
}

/**
 * The kind behind a failed pull: from the error this provider threw, from an IngestError
 * (whose own `kind` is unchanged — the reason rides on its `cause`), or from a message that kept
 * only the text. `null` means this provider never classified it; a caller must then say nothing
 * about the handle.
 */
export function apifyFailureKind(err: unknown): ApifyFailureKind | null {
  if (typeof err === "string") return taggedKind(err);
  if (!err || typeof err !== "object") return null;
  const e = err as { name?: unknown; kind?: unknown; message?: unknown; cause?: unknown };
  const own = typeof e.message === "string" ? taggedKind(e.message) : null;
  if (own) return own;
  // Matched by name, not `instanceof`, so the check survives a duplicated module.
  if (e.name === "IngestError") {
    // `upstream_limit` is the usage cap; `scrape_failed` (the actor call threw) and `download_failed`
    // (the file would not download) are ours; every other kind is about the link itself (deleted,
    // private, not a video, not an allowed address) unless a cause says otherwise.
    const byKind: ApifyFailureKind =
      e.kind === "upstream_limit"
        ? "quota"
        : e.kind === "scrape_failed" || e.kind === "download_failed"
          ? "provider_unavailable"
          : "not_found_or_private";
    return apifyFailureKind(e.cause) ?? byKind;
  }
  return null;
}

/** A thrown client error, typed. The message is the API's own words; the token is never in it. */
export function asApifyRunError(cause: unknown): ApifyRunError {
  if (cause instanceof ApifyRunError) return cause;
  return new ApifyRunError(
    apifyClientErrorKind(cause),
    cause instanceof Error && cause.message ? cause.message : "Apify request failed",
    cause,
  );
}

/**
 * The error for a pull with nothing usable in it: `notFound` when the run succeeded (the account
 * or post is not there to read), the run's own state when it did not.
 */
export function nothingUsable(
  run: { status?: string } | null | undefined,
  notFound: string,
): ApifyRunError {
  return emptyDatasetCause(run) ?? new ApifyRunError("not_found_or_private", notFound);
}

/**
 * The cause to hang on an `empty_dataset` IngestError: nothing when the run succeeded (the old
 * shape — the link simply returned no rows), the run's own failure when it did not.
 */
export function emptyDatasetCause(run: { status?: string } | null | undefined): ApifyRunError | undefined {
  const kind = classifyApifyRun(run, 0);
  // `usable` is 0, so "ok" cannot come back; the first test only narrows the type.
  if (kind === "ok" || kind === "not_found_or_private") return undefined;
  return new ApifyRunError(kind, `Apify run status ${run?.status}: nothing to read`);
}
