/**
 * Put a downloaded video in the private `videos` bucket: the one step every re-host shares (the audience build's
 * watch, a link run, a remix), so a model provider can be handed a short-lived signed URL of our own copy.
 *
 * Retried ONCE when storage gave no answer at all: the connection failed under the upload (storage-js
 * `StorageUnknownError`, wrapping undici's `fetch failed`). The bytes are already in memory and the path is
 * upserted, so a second attempt costs one more upload. An answer from storage (a 400 for the 50 MiB project cap,
 * a 403) is final and is not retried.
 *
 * Why: the paid @garyvee build (2026-12-07) lost 2 of its 5 watches here, both `fetch failed`, both never
 * reaching Supabase's edge, while a 3.6 MB file in the same batch went through. Its log kept only "fetch
 * failed", so every failure is now logged with its cause, its size and how long it ran.
 */
import { createLogger, errorCause } from "@/lib/logger";

const log = createLogger({ module: "storage.rehost" });

/** The one bucket call this needs: supabase-js `storage.from("videos")`. */
export interface UploadBucket {
  upload(
    path: string,
    body: ArrayBuffer,
    options: { contentType: string; upsert: boolean },
  ): Promise<{ error: unknown }>;
}

/** Which re-host is uploading, for the log line. Never the path: an owner's path carries their user id. */
export type RehostKind = "bake-watch" | "link-run" | "remix";

const MAX_ATTEMPTS = 2;

/** The HTTP status storage answered with, or null when there was no answer (the network failed). */
function statusOf(error: unknown): number | null {
  const status = typeof error === "object" && error !== null ? (error as { status?: unknown }).status : undefined;
  return typeof status === "number" ? status : null;
}

function messageOf(error: unknown): string {
  const message = typeof error === "object" && error !== null ? (error as { message?: unknown }).message : undefined;
  return typeof message === "string" ? message : String(error);
}

/**
 * Upload `bytes` to `path` as video/mp4 (upsert). Resolves when stored; throws
 * `re-host upload failed: <storage's message> (<cause>)` otherwise, the original error as `cause`.
 */
export async function uploadRehost(
  bucket: UploadBucket,
  path: string,
  bytes: ArrayBuffer,
  kind: RehostKind,
): Promise<void> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const started = Date.now();
    let error: unknown;
    try {
      ({ error } = await bucket.upload(path, bytes, { contentType: "video/mp4", upsert: true }));
    } catch (thrown) {
      error = thrown;
    }
    if (!error) {
      if (attempt > 1) {
        log.info("rehost_upload_retry_ok", { kind, bytes: bytes.byteLength, attempt, elapsed_ms: Date.now() - started });
      }
      return;
    }
    const status = statusOf(error);
    const retrying = status === null && attempt < MAX_ATTEMPTS;
    log.warn("rehost_upload_failed", {
      kind,
      bytes: bytes.byteLength,
      attempt,
      elapsed_ms: Date.now() - started,
      status,
      error: messageOf(error),
      cause: errorCause(error),
      retrying,
    });
    lastError = error;
    if (!retrying) break;
  }
  const cause = errorCause(lastError);
  throw new Error(`re-host upload failed: ${messageOf(lastError)}${cause ? ` (${cause})` : ""}`, { cause: lastError });
}
