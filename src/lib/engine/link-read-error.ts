/**
 * A video link whose video could not be read (spec 2026-12-07 §4, owner decision 2026-12-07).
 *
 * Thrown by the pipeline in BOTH link modes (`video_url`, `tiktok_url`) when the resolve, the
 * download, the re-host upload or the signing fails. The run ends there: a link run used to fall back
 * to a text-only Reading of the (usually empty) caption, and the route billed it like a real one.
 *
 * `kind` is the ingest kind the creator is told about (not_found / no_media_url / download_failed /
 * upstream_limit get their own words, anything else the generic Test failure); null when the failure
 * was not an ingest error (a storage write or sign that failed). `platform` is the link's.
 */
import type { IngestErrorKind } from "@/lib/scraping/types";
import type { VideoPlatform } from "@/lib/platform/video-link";

export class LinkReadError extends Error {
  readonly kind: IngestErrorKind | null;
  readonly platform: VideoPlatform;

  constructor(kind: IngestErrorKind | null, platform: VideoPlatform, cause?: unknown) {
    super(`video link could not be read${kind ? ` [${kind}]` : ""}`);
    this.name = "LinkReadError";
    this.kind = kind;
    this.platform = platform;
    if (cause !== undefined) this.cause = cause;
  }
}
