/**
 * library-prefetch.test.ts — the library search the chat route starts beside the router (CHAT_LIBRARY_PREFETCH,
 * Task 15): its query, its never-rejecting start and its capped wait. The search's own I/O (`executeCorpusSearch`)
 * is passed in, as the route passes the real one.
 */
import { describe, expect, it, vi } from "vitest";
import {
  PREFETCH_QUERY_CAP,
  prefetchQuery,
  sourcesAsk,
  startLibraryPrefetch,
  waitForPrefetch,
} from "@/lib/tools/router/library-prefetch";
import { isChatLibraryPrefetchEnabled } from "@/lib/tools/router/flags";
import type { executeCorpusSearch } from "@/lib/grounding/corpus-tool";

type Search = typeof executeCorpusSearch;
const hit = (rows: number) =>
  ({
    content: JSON.stringify({ query: "q", count: rows, results: [] }),
    examples: [],
    citable: [],
    record: { round: 0, query: "q", axis: "topical", rows, warrant: rows > 0 ? "topical" : "none", grounded: rows > 0 },
  }) as unknown as Awaited<ReturnType<Search>>;

describe("prefetchQuery", () => {
  it("is the ask, then the niche", () => {
    expect(prefetchQuery({ ask: "how do I get more saves on my carousels?", niche: "home espresso" })).toBe(
      "how do I get more saves on my carousels? home espresso",
    );
  });

  it("a question of eight words or more takes no earlier ask", () => {
    expect(
      prefetchQuery({ ask: "what keeps people watching past the third second?", previousAsk: "how long should a reel be?", niche: "pottery" }),
    ).toBe("what keeps people watching past the third second? pottery");
  });

  it("a short follow-up takes the previous ask, then the niche", () => {
    expect(prefetchQuery({ ask: "and for instagram?", previousAsk: "how long should a reel be?", niche: "pottery" })).toBe(
      "and for instagram? how long should a reel be? pottery",
    );
  });

  // Ruling (fix round 2): a short ask borrows the previous ask only when it reads as a question.
  it("a short ask that reads as a question borrows the previous ask", () => {
    const borrow = (ask: string) => prefetchQuery({ ask, previousAsk: "how long should a reel be?", niche: null });
    for (const ask of [
      "reels too?",
      "does that change for tutorials",
      "why though",
      "and for instagram",
      "what about the first three seconds",
      "how about carousels",
      "same for reels",
      "for tutorials",
    ]) {
      expect(borrow(ask)).toBe(`${ask} how long should a reel be?`);
    }
  });

  it("a short ask that is not a question never borrows it", () => {
    for (const ask of ["thanks", "ok cool", "nice", "Thanks!", "great, got it", "forgot to say thanks"]) {
      expect(prefetchQuery({ ask, previousAsk: "how long should a reel be?", niche: "pottery" })).toBe(`${ask} pottery`);
    }
  });

  it("a short follow-up with no earlier ask is the ask and the niche", () => {
    expect(prefetchQuery({ ask: "and for instagram?", previousAsk: null, niche: "pottery" })).toBe("and for instagram? pottery");
    expect(prefetchQuery({ ask: "and for instagram?", previousAsk: "  ", niche: null })).toBe("and for instagram?");
  });

  it("is one line, capped at 300 characters", () => {
    const q = prefetchQuery({ ask: "why\n\nthis?", previousAsk: "x ".repeat(400), niche: "pottery" });
    expect(q.length).toBeLessThanOrEqual(PREFETCH_QUERY_CAP);
    expect(PREFETCH_QUERY_CAP).toBe(300);
    expect(q.startsWith("why this? x x")).toBe(true);
    expect(q).not.toMatch(/\s{2,}|\n|\s$/);
  });
});

describe("sourcesAsk", () => {
  it("is the ask alone, on one line, capped like the query", () => {
    expect(sourcesAsk("  and for\n instagram?  ")).toBe("and for instagram?");
    expect(sourcesAsk("x ".repeat(400)).length).toBeLessThanOrEqual(PREFETCH_QUERY_CAP);
  });
});

describe("startLibraryPrefetch", () => {
  it("runs one search on the query, without row ids, and times it", async () => {
    const search = vi.fn<Search>(async () => hit(5));
    const out = await startLibraryPrefetch("why do people rewatch pottery", "tiktok", search);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0]![0]).toEqual({ query: "why do people rewatch pottery" });
    expect(search.mock.calls[0]![1]).toBe("tiktok");
    expect(search.mock.calls[0]![4]).toEqual({ includeRowIds: false });
    expect(out?.search.record.rows).toBe(5);
    expect(typeof out?.searchMs).toBe("number");
  });

  it("never rejects: a throw (sync or async) is null", async () => {
    await expect(startLibraryPrefetch("q", "tiktok", (() => { throw new Error("boom"); }) as unknown as Search)).resolves.toBeNull();
    await expect(startLibraryPrefetch("q", "tiktok", vi.fn<Search>(async () => { throw new Error("boom"); }))).resolves.toBeNull();
  });
});

describe("waitForPrefetch", () => {
  it("returns a search that is already back", async () => {
    const p = startLibraryPrefetch("q", "tiktok", vi.fn<Search>(async () => hit(3)));
    await p;
    const out = await waitForPrefetch(p, 1000);
    expect(out.late).toBe(false);
    expect(out.hit?.search.record.rows).toBe(3);
  });

  it("gives up at the cap: a slower search is late", async () => {
    vi.useFakeTimers();
    try {
      const never = new Promise<null>(() => {});
      const waiting = waitForPrefetch(never, 1000);
      await vi.advanceTimersByTimeAsync(1000);
      const out = await waiting;
      expect(out).toMatchObject({ hit: null, late: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it("a cap already spent waits for nothing", async () => {
    const out = await waitForPrefetch(new Promise<null>(() => {}), -50);
    expect(out).toMatchObject({ hit: null, late: true });
    expect(out.waitedMs).toBeLessThan(50);
  });
});

describe("CHAT_LIBRARY_PREFETCH", () => {
  it("is on only when set to on", () => {
    vi.stubEnv("CHAT_LIBRARY_PREFETCH", "on");
    expect(isChatLibraryPrefetchEnabled()).toBe(true);
    vi.stubEnv("CHAT_LIBRARY_PREFETCH", "true");
    expect(isChatLibraryPrefetchEnabled()).toBe(false);
    vi.stubEnv("CHAT_LIBRARY_PREFETCH", "");
    expect(isChatLibraryPrefetchEnabled()).toBe(false);
    vi.unstubAllEnvs();
  });
});
