/** @vitest-environment node */

/**
 * The usage cap is `upstream_limit` whichever layer wrapped it. The two refusals are the measured
 * ones (memory apify-free-plan-hard-limit: 403 platform-feature-disabled "Monthly usage hard limit
 * exceeded" on 2026-08-01, 402 not-enough-usage-to-run-paid-actor on 2026-11-26). Pure unit.
 */
import { describe, expect, it } from "vitest";

import { ApifyRunError, apifyFailureKind, classifyApifyError } from "../apify-errors";
import { IngestError } from "../types";

const apiError = (statusCode: number, type: string, message: string) =>
  Object.assign(new Error(message), { name: "ApifyApiError", statusCode, type });
const HARD_LIMIT = () => apiError(403, "platform-feature-disabled", "Monthly usage hard limit exceeded");
const NOT_ENOUGH_USAGE = () =>
  apiError(
    402,
    "not-enough-usage-to-run-paid-actor",
    "Your remaining usage of $0.307117 this billing cycle isn't enough for this run.",
  );
const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";

describe("classifyApifyError — the usage cap is upstream_limit on any layer", () => {
  it("as the client throws it", () => {
    expect(classifyApifyError(HARD_LIMIT())).toBe("upstream_limit");
    expect(classifyApifyError(NOT_ENOUGH_USAGE())).toBe("upstream_limit");
  });

  it("after the provider typed it", () => {
    expect(classifyApifyError(new ApifyRunError("quota", "Monthly usage hard limit exceeded"))).toBe("upstream_limit");
  });

  it("when only the message survived", () => {
    const text = new ApifyRunError("quota", "Monthly usage hard limit exceeded").message;
    expect(classifyApifyError(text)).toBe("upstream_limit");
    expect(classifyApifyError(new Error(text))).toBe("upstream_limit");
  });

  it("through a cause", () => {
    expect(classifyApifyError(new IngestError("scrape_failed", REEL, NOT_ENOUGH_USAGE()))).toBe("upstream_limit");
  });

  it("everything else is scrape_failed", () => {
    expect(classifyApifyError(apiError(500, "internal-server-error", "boom"))).toBe("scrape_failed");
    expect(classifyApifyError(apiError(401, "user-or-token-not-found", "bad token"))).toBe("scrape_failed");
    expect(classifyApifyError(new TypeError("fetch failed"))).toBe("scrape_failed");
    expect(classifyApifyError(new ApifyRunError("timed_out", "no answer within 180s"))).toBe("scrape_failed");
    expect(classifyApifyError(new ApifyRunError("provider_unavailable", "Bad Gateway"))).toBe("scrape_failed");
    expect(classifyApifyError("not even an error")).toBe("scrape_failed");
    expect(classifyApifyError(undefined)).toBe("scrape_failed");
    expect(classifyApifyError(null)).toBe("scrape_failed");
  });
});

describe("apifyFailureKind — the two new IngestError kinds read back as ours", () => {
  it("upstream_limit is the quota, with or without its cause", () => {
    expect(apifyFailureKind(new IngestError("upstream_limit", REEL))).toBe("quota");
    expect(apifyFailureKind(new IngestError("upstream_limit", REEL, new ApifyRunError("quota", "x")))).toBe("quota");
  });

  it("download_failed is the provider's failure, never the link's", () => {
    const err = new IngestError("download_failed", REEL, new Error("mp4 download failed: HTTP 403"));
    expect(apifyFailureKind(err)).toBe("provider_unavailable");
  });

  it("the kinds about the link are unchanged", () => {
    expect(apifyFailureKind(new IngestError("not_found", REEL))).toBe("not_found_or_private");
    expect(apifyFailureKind(new IngestError("no_media_url", REEL))).toBe("not_found_or_private");
    expect(apifyFailureKind(new IngestError("scrape_failed", REEL))).toBe("provider_unavailable");
  });
});
