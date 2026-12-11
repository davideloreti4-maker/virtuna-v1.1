/**
 * The honesty core: what a run failure was, and what we are entitled to say about it.
 *
 * Runs in the default `node` environment, so `navigator` is installed per-test rather than
 * assumed — the classifier must also work where it does not exist at all (SSR).
 */

import { describe, it, expect, afterEach } from "vitest";

import {
  classifyRunFailure,
  DOWNLOAD_FAILED_MESSAGE,
  isAbort,
  isRunFailureCause,
  linkReadFailureCause,
  resolveRunError,
  runErrorCopy,
  RUN_FAILURE_SENTINEL,
  UPSTREAM_LIMIT_MESSAGE,
} from "@/lib/net/run-failure";
import { ApifyRunError } from "@/lib/scraping/apify-provider";
import { IngestError } from "@/lib/scraping/types";
import { REMIX_UNSUPPORTED_LINK } from "@/lib/tools/skill-capabilities";

const hadNavigator = "navigator" in globalThis;
const originalNavigator = hadNavigator ? globalThis.navigator : undefined;

function setOnLine(value: boolean) {
  Object.defineProperty(globalThis, "navigator", {
    value: { onLine: value },
    configurable: true,
    writable: true,
  });
}

afterEach(() => {
  if (hadNavigator) {
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      configurable: true,
      writable: true,
    });
  } else {
    delete (globalThis as { navigator?: unknown }).navigator;
  }
});

describe("classifyRunFailure", () => {
  it("calls a fetch TypeError OFFLINE only when the browser also says so", () => {
    setOnLine(false);
    expect(classifyRunFailure(new TypeError("Failed to fetch"))).toBe("offline");
  });

  it("does NOT call a TypeError offline while the browser reports a connection", () => {
    // CORS, DNS and an unreachable host all throw TypeError with navigator.onLine === true.
    // Saying "you're offline" there is a fabricated diagnosis, and the user acts on it.
    setOnLine(true);
    expect(classifyRunFailure(new TypeError("Failed to fetch"))).toBeNull();
  });

  it("never classifies an AbortError — that is the user tapping Stop, not a failure", () => {
    setOnLine(false);
    const abort = new DOMException("The operation was aborted.", "AbortError");
    expect(classifyRunFailure(abort)).toBeNull();
    expect(isAbort(abort)).toBe(true);
  });

  /**
   * Pins the PRECEDENCE, not just the common case. A real AbortError is a DOMException, so the
   * `instanceof TypeError` branch already misses it and the abort guard reads as redundant —
   * mutation-tested: deleting it left every other test green. It stops being redundant the
   * moment anyone widens the network check (matching on message text, say), and then an aborted
   * run offline would report "You're offline" for a run the USER cancelled. Name beats type.
   */
  it("an abort is never a network failure, even when it IS a TypeError", () => {
    setOnLine(false);
    const abortShapedTypeError = Object.assign(new TypeError("Failed to fetch"), {
      name: "AbortError",
    });
    expect(classifyRunFailure(abortShapedTypeError)).toBeNull();
  });

  it("classifies the session refusal by its flag, surviving module duplication", () => {
    setOnLine(true);
    expect(classifyRunFailure({ sessionExpired: true })).toBe("session");
  });

  it("returns null for an ordinary engine error", () => {
    setOnLine(true);
    expect(classifyRunFailure(new Error("Ideas request failed"))).toBeNull();
  });

  it("does not throw where `navigator` does not exist at all (SSR)", () => {
    delete (globalThis as { navigator?: unknown }).navigator;
    expect(() => classifyRunFailure(new TypeError("Failed to fetch"))).not.toThrow();
    expect(classifyRunFailure(new TypeError("Failed to fetch"))).toBeNull();
  });
});

/**
 * `resolveRunError` is the ENTIRE catch policy in one call, because eight stream hooks would
 * otherwise carry eight copies of it. Proving it once here is what lets the per-hook change be a
 * one-liner — and what stops the eight from drifting apart, which is invisible by construction:
 * a hook that quietly stops classifying just renders the generic copy again.
 */
describe("resolveRunError — the shared catch policy", () => {
  it("returns null for an abort, so the caller draws nothing at all", () => {
    setOnLine(false);
    const abort = new DOMException("The operation was aborted.", "AbortError");
    expect(resolveRunError(abort, "Ideas stream error")).toBeNull();
  });

  it("returns the offline sentinel when the cause is nameable", () => {
    setOnLine(false);
    expect(resolveRunError(new TypeError("Failed to fetch"), "Ideas stream error")).toBe(
      RUN_FAILURE_SENTINEL.offline,
    );
  });

  it("returns the session sentinel for a session refusal", () => {
    setOnLine(true);
    expect(resolveRunError({ sessionExpired: true }, "Ideas stream error")).toBe(
      RUN_FAILURE_SENTINEL.session,
    );
  });

  it("passes an ordinary Error's own message through untouched", () => {
    setOnLine(true);
    expect(resolveRunError(new Error("Refine request failed"), "fallback")).toBe(
      "Refine request failed",
    );
  });

  it("uses the caller's fallback for a non-Error throw", () => {
    setOnLine(true);
    expect(resolveRunError("just a string", "Explore stream error")).toBe("Explore stream error");
  });

  it("prefers the CAUSE over the error's own message — the message is the less specific truth", () => {
    setOnLine(false);
    // A real offline fetch rejects with TypeError("Failed to fetch"). Rendering that raw string
    // is technically honest and useless; the sentinel is what buys the real sentence.
    expect(resolveRunError(new TypeError("Failed to fetch"), "x")).toBe(
      RUN_FAILURE_SENTINEL.offline,
    );
  });
});

describe("runErrorCopy — cause beats skill", () => {
  it("an OFFLINE explore run does not blame the handle", () => {
    const copy = runErrorCopy(RUN_FAILURE_SENTINEL.offline, "explore");
    expect(copy.body).not.toMatch(/handle/i);
    expect(copy.headline).toMatch(/offline|connection/i);
  });

  it("an ONLINE explore failure keeps the skill's own copy", () => {
    const copy = runErrorCopy("some engine error", "explore");
    expect(copy.headline).toBe("Couldn’t reach that source.");
    expect(copy.body).toMatch(/handle or niche/i);
  });

  it("falls back to the generic copy for a skill with no override", () => {
    const copy = runErrorCopy("some engine error", "hooks");
    expect(copy.body).toMatch(/stopped before it finished/i);
  });

  it("the session sentinel outranks every skill's copy too", () => {
    const copy = runErrorCopy(RUN_FAILURE_SENTINEL.session, "account");
    expect(copy.body).not.toMatch(/handle/i);
    expect(copy.headline).toMatch(/session|signed out/i);
  });

  it("states nothing was charged for both causes — neither reached the engine", () => {
    for (const cause of ["offline", "session"] as const) {
      expect(runErrorCopy(RUN_FAILURE_SENTINEL[cause], "ideas").body).toMatch(
        /nothing was charged/i,
      );
    }
  });

  it("handles a null/undefined error without inventing a cause", () => {
    expect(runErrorCopy(null, "explore").body).toMatch(/handle or niche/i);
    expect(runErrorCopy(undefined, "hooks").body).toMatch(/stopped before it finished/i);
  });
});

describe("the account read's scrape failure — TikTok would not load the posts", () => {
  const scrapeFailure = () => Object.assign(new Error("Couldn't read your account just now."), { accountScrapeFailed: true });

  it("is classified by its flag, as the session refusal is", () => {
    expect(classifyRunFailure(scrapeFailure())).toBe("accountScrape");
    expect(resolveRunError(scrapeFailure(), "x")).toBe(RUN_FAILURE_SENTINEL.accountScrape);
  });

  it("says what happened, not that the handle is wrong (the handle is the creator's own, never typed here)", () => {
    const copy = runErrorCopy(RUN_FAILURE_SENTINEL.accountScrape, "account");
    expect(copy.headline).toBe("Couldn’t read your account just now.");
    expect(copy.body).toBe("We couldn’t load your posts this time. Try again in a few minutes. Nothing was charged.");
    expect(copy.body).not.toMatch(/handle/i);
    expect(copy.retryLabel).toBe("Retry the account read");
  });

  it("leaves the account read's other failures on its default copy", () => {
    expect(runErrorCopy("Account Read stream error", "account").headline).toBe("Couldn’t read that account.");
  });
});

/**
 * 2026-12-06 — every failed pull read "Check the handle and try again".
 *
 * The video source now says WHY a pull produced nothing (lib/scraping/apify-provider.ts), and only
 * one of its four reasons is about what the creator typed. The other three are ours: a usage cap,
 * a failed run, a run that did not finish in time. So does every failure nobody named.
 */
describe("only a source that was NOT FOUND may tell the creator to check the handle", () => {
  it("an explore failure with no named cause does not tell them to check anything", () => {
    const copy = runErrorCopy("Explore request failed", "explore");
    expect(copy.body).not.toMatch(/check/i);
    expect(copy.body).toMatch(/on our side/i);
    expect(copy.body).toMatch(/nothing was charged/i);
    expect(copy.body).toMatch(/try again/i);
  });

  it("an account-read failure with no named cause does not tell them to check anything", () => {
    const copy = runErrorCopy("Account Read stream error", "account");
    expect(copy.body).not.toMatch(/check/i);
    expect(copy.body).toMatch(/on our side/i);
    expect(copy.body).toMatch(/nothing was charged/i);
    expect(copy.body).toMatch(/try again/i);
  });

  it.each(["provider_unavailable", "timed_out"] as const)(
    "a %s failure the route forwarded is ours: no 'check the handle', and it says so",
    (kind) => {
      // The Explore route forwards `err.message`, so the real error's own text is what arrives.
      const forwarded = new Error(new ApifyRunError(kind, "Monthly usage hard limit exceeded").message);
      expect(classifyRunFailure(forwarded)).toBe("sourceUnavailable");
      const state = resolveRunError(forwarded, "Explore stream error");
      expect(state).toBe(RUN_FAILURE_SENTINEL.sourceUnavailable);
      for (const skill of ["explore", "account"]) {
        const copy = runErrorCopy(state, skill);
        expect(copy.body).not.toMatch(/check/i);
        expect(copy.body).toMatch(/on our side/i);
        expect(copy.body).toMatch(/nothing was charged/i);
        expect(copy.body).toMatch(/try again/i);
      }
    },
  );

  it("a source that was not found is the one cause that asks for the handle", () => {
    const forwarded = new Error(
      new ApifyRunError("not_found_or_private", "No profile data returned for handle: ghost").message,
    );
    expect(classifyRunFailure(forwarded)).toBe("sourceNotFound");
    const copy = runErrorCopy(resolveRunError(forwarded, "x"), "explore");
    expect(copy.body).toMatch(/check the handle/i);
    expect(copy.body).toMatch(/nothing was charged/i);
  });

  it("a hook can name either cause by flag, as the session refusal is named", () => {
    expect(classifyRunFailure({ sourceUnavailable: true })).toBe("sourceUnavailable");
    expect(classifyRunFailure({ sourceNotFound: true })).toBe("sourceNotFound");
  });

  it("never shows the creator the machine tag, the vendor's name, or the word 'scrape'", () => {
    for (const cause of ["sourceUnavailable", "sourceNotFound", "accountScrape", "upstreamLimit", "downloadFailed"] as const) {
      const copy = runErrorCopy(RUN_FAILURE_SENTINEL[cause], "explore");
      expect(`${copy.headline} ${copy.body} ${copy.retryLabel}`).not.toMatch(/apify|\[|scrape|track/i);
    }
    for (const skill of ["explore", "account"]) {
      const copy = runErrorCopy("x", skill);
      expect(`${copy.headline} ${copy.body} ${copy.retryLabel}`).not.toMatch(/apify|\[|scrape|track/i);
    }
  });

  it("an ordinary engine message is still not a source failure", () => {
    expect(classifyRunFailure(new Error("Ideas request failed"))).toBeNull();
  });
});

/**
 * An Explore search that finds nothing to show ends in an `error` frame (`cause: "no_results"`):
 * nothing is saved and nothing is billed. It is not a failure of the source and it is not ours, so
 * it must not fall through to Explore's "That's on our side" copy.
 */
describe("an empty search result is its own cause", () => {
  const empty = () => Object.assign(new Error("No standout videos found for “app promo”."), { noResults: true });

  it("is named by its flag", () => {
    expect(classifyRunFailure(empty())).toBe("noResults");
    expect(resolveRunError(empty(), "Explore stream error")).toBe(RUN_FAILURE_SENTINEL.noResults);
  });

  it("says nothing stood out — not that anything broke, and not to check a handle", () => {
    const copy = runErrorCopy(RUN_FAILURE_SENTINEL.noResults, "explore");
    expect(copy.headline).toBe("No standout videos found.");
    expect(copy.body).toBe(
      "Nothing in that search beat its creator’s usual numbers. Nothing was charged. Try a different search.",
    );
    expect(copy.retryLabel).toBe("Search again");
    expect(copy.body).not.toMatch(/on our side|check|handle/i);
  });
});

/**
 * Remix reads TikTok and Instagram video links, and its route refuses any other link before
 * anything runs (a 400 carrying `REMIX_UNSUPPORTED_LINK`). The turn draws copy by cause and never a
 * raw message, so without a cause of its own that refusal read "The generation or SIM-1 pass
 * dropped out".
 */
describe("a link Remix cannot read is its own cause", () => {
  const refused = () => Object.assign(new Error(REMIX_UNSUPPORTED_LINK.message), { unsupportedLink: true });

  it("is named by its flag", () => {
    expect(classifyRunFailure(refused())).toBe("unsupportedLink");
    expect(resolveRunError(refused(), "Remix stream error")).toBe(RUN_FAILURE_SENTINEL.unsupportedLink);
  });

  it("says the route's own sentence, and that nothing was charged", () => {
    const copy = runErrorCopy(RUN_FAILURE_SENTINEL.unsupportedLink, "remix");
    // One sentence in two places: the route's constant and this copy must not drift apart.
    expect(`${copy.headline} ${copy.body}`).toBe(`${REMIX_UNSUPPORTED_LINK.message} Nothing was charged.`);
    expect(`${copy.headline} ${copy.body}`).not.toMatch(/stopped before it finished|on our side|scrape|track/i);
  });

  it("an ordinary remix failure is not that refusal", () => {
    expect(classifyRunFailure(new Error("resolve_failed"))).toBeNull();
    expect(runErrorCopy("resolve_failed", "remix").body).toMatch(/stopped before it finished/i);
  });
});

/**
 * Spec 2026-12-07 §4: the usage cap and a video file that would not download each have their own
 * sentence. The cap is no one's handle or link, and it does not lift in a few minutes.
 */
describe("the usage cap and a failed download are their own causes", () => {
  const REEL = "https://www.instagram.com/reel/DgkqUK1xkF0/";

  it("a forwarded quota failure is the usage cap, not 'try again in a few minutes'", () => {
    const forwarded = new Error(new ApifyRunError("quota", "Monthly usage hard limit exceeded").message);
    expect(classifyRunFailure(forwarded)).toBe("upstreamLimit");
    const copy = runErrorCopy(resolveRunError(forwarded, "Explore stream error"), "explore");
    expect(`${copy.headline} ${copy.body}`).toBe(UPSTREAM_LIMIT_MESSAGE);
    expect(UPSTREAM_LIMIT_MESSAGE).toBe("Attila can't read videos right now. Nothing was charged.");
    expect(copy.body).not.toMatch(/check|handle|few minutes/i);
  });

  it("an IngestError's own message names either kind", () => {
    expect(classifyRunFailure(new Error(new IngestError("upstream_limit", REEL).message))).toBe("upstreamLimit");
    expect(classifyRunFailure(new Error(new IngestError("download_failed", REEL).message))).toBe("downloadFailed");
    expect(classifyRunFailure(new Error(new IngestError("not_found", REEL).message))).toBeNull();
  });

  it("a hook can name either by flag", () => {
    expect(classifyRunFailure({ upstreamLimit: true })).toBe("upstreamLimit");
    expect(classifyRunFailure({ downloadFailed: true })).toBe("downloadFailed");
  });

  it("a failed download says the spec's sentence", () => {
    const copy = runErrorCopy(RUN_FAILURE_SENTINEL.downloadFailed, "remix");
    expect(`${copy.headline} ${copy.body}`).toBe(DOWNLOAD_FAILED_MESSAGE);
    expect(DOWNLOAD_FAILED_MESSAGE).toBe("Couldn't read the video. Nothing was charged.");
  });
});

describe("a video link whose video could not be read (spec 2026-12-07 §4)", () => {
  it.each([
    ["not_found", "instagram", "reelUnavailable", "We couldn’t open that reel.", "It may be private or deleted. Nothing was charged."],
    ["not_found", "tiktok", "videoUnavailable", "We couldn’t open that video.", "It may be private or deleted. Nothing was charged."],
    ["no_media_url", "instagram", "reelIsPhoto", "That post is a photo.", "Paste a reel link. Nothing was charged."],
    ["no_media_url", "tiktok", "postIsPhoto", "That post is a photo.", "Paste a video link. Nothing was charged."],
    // Part A's two causes (Task 4), reused: the same words the build routes send.
    ["download_failed", "instagram", "downloadFailed", "Couldn't read the video.", "Nothing was charged."],
    ["download_failed", "tiktok", "downloadFailed", "Couldn't read the video.", "Nothing was charged."],
    ["upstream_limit", "instagram", "upstreamLimit", "Attila can't read videos right now.", "Nothing was charged."],
    ["upstream_limit", "tiktok", "upstreamLimit", "Attila can't read videos right now.", "Nothing was charged."],
  ] as const)("%s on %s is %s, in the spec's words", (kind, platform, cause, headline, body) => {
    expect(linkReadFailureCause(kind, platform)).toBe(cause);
    const copy = runErrorCopy(RUN_FAILURE_SENTINEL[cause], "test");
    expect(copy.headline).toBe(headline);
    expect(copy.body).toBe(body);
  });

  it("a refused download and the usage cap read exactly as Part A's sentences", () => {
    const sentence = (cause: "downloadFailed" | "upstreamLimit") => {
      const copy = runErrorCopy(RUN_FAILURE_SENTINEL[cause], "test");
      return `${copy.headline} ${copy.body}`;
    };
    expect(sentence(linkReadFailureCause("download_failed", "instagram") as "downloadFailed")).toBe(DOWNLOAD_FAILED_MESSAGE);
    expect(sentence(linkReadFailureCause("upstream_limit", "tiktok") as "upstreamLimit")).toBe(UPSTREAM_LIMIT_MESSAGE);
  });

  it.each([["scrape_failed"], ["empty_dataset"], ["ssrf_rejected"], [null]] as const)(
    "%s names no cause, so the Test keeps its generic failure copy",
    (kind) => {
      expect(linkReadFailureCause(kind, "instagram")).toBeNull();
      expect(linkReadFailureCause(kind, "tiktok")).toBeNull();
    },
  );

  it("isRunFailureCause knows the causes and nothing else", () => {
    expect(isRunFailureCause("reelUnavailable")).toBe(true);
    expect(isRunFailureCause("session")).toBe(true);
    expect(isRunFailureCause("toString")).toBe(false);
    expect(isRunFailureCause("somethingNew")).toBe(false);
    expect(isRunFailureCause(undefined)).toBe(false);
    expect(isRunFailureCause(null)).toBe(false);
  });
});
