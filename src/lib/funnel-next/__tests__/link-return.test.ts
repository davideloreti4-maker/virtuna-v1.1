import { describe, expect, it } from "vitest";

import { safeNext } from "@/lib/auth/safe-next";
import { googleLinkRedirectUrl } from "@/lib/onboarding/claim-account";

import { funnelLinkFailedPath } from "../link-return";

const ORIGIN = "https://attilalabs.com";

/**
 * The claim link and its failed return never use `safeNext` themselves: the claim link goes out through
 * `/auth/callback`, which runs `next` through `safeNext`, and the failed return is rebuilt from a funnel page's own
 * path after that. These pin the composition against the `//` and `/\` paths that escape to another host.
 */
describe("claim link and failed-link return: redirect validation", () => {
  const escapes = ["//evil.example/audience/a1?funnel=1", "/\\evil.example/audience/a1?funnel=1", "https://evil.example/audience/a1?funnel=1"];

  it.each(escapes)("a claim link's next of %s comes back from the callback as /home", (next) => {
    const callback = new URL(googleLinkRedirectUrl(ORIGIN, next));
    expect(callback.origin).toBe(ORIGIN);
    expect(callback.pathname).toBe("/auth/callback");
    expect(safeNext(callback.searchParams.get("next"), ORIGIN)).toBe("/home");
  });

  it.each(escapes)("a failed link's return for %s is not a funnel page (null), raw or after safeNext", (next) => {
    expect(funnelLinkFailedPath(next, ORIGIN)).toBeNull();
    expect(funnelLinkFailedPath(safeNext(next, ORIGIN), ORIGIN)).toBeNull();
  });

  it("a funnel page's failed return stays on the site, rebuilt from its path alone", () => {
    expect(funnelLinkFailedPath(safeNext("/audience/a1?funnel=1&status=paid", ORIGIN), ORIGIN)).toBe("/audience/a1?funnel=1&link=failed");
  });
});
