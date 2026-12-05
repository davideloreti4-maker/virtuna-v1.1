/**
 * /you, the old address of Profile (renamed 2026-12-05): under the new look it redirects to /profile, so
 * bookmarks and old links still land; with the flag off it never existed, and still does not.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

async function load(flag: boolean) {
  vi.resetModules();
  vi.doMock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: flag }));
  return (await import("../page")).default;
}

function thrown(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return String((error as { digest?: string }).digest ?? error);
  }
  return "nothing thrown";
}

afterEach(() => {
  vi.doUnmock("@/lib/flags/new-look");
  vi.resetModules();
});

describe("/you", () => {
  it("flag on: redirects to /profile", async () => {
    const Page = await load(true);
    expect(thrown(() => Page())).toMatch(/^NEXT_REDIRECT;[a-z]+;\/profile;/);
  });

  it("flag off: not found, as before", async () => {
    const Page = await load(false);
    expect(thrown(() => Page())).toMatch(/NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/);
  });
});
