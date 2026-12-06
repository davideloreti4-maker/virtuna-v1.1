/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { StrictMode, useEffect, useLayoutEffect } from "react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/feed" }));

import { stillReading } from "@/lib/audience-next/audience-words";
import { buildRequestOf, type BuildRequest } from "@/lib/audience-next/build-request";
import { CURRENT_AUDIENCE_HREF } from "@/lib/guide/guide-steps";
import { renderWithClient } from "@/test/render-with-client";
import { GuideBuildProvider, useGuideBuild } from "../guide-build-provider";

let guide: Record<string, unknown>;
let builds: unknown[];
/** What each build answers, in order: "done" | "failed" | "thin" | "spent" (the 402) | "held" (open until
 *  `release`) | "lost" (the connection drops on this side: the stream throws, the server says nothing). */
let answers: Array<"done" | "failed" | "thin" | "spent" | "held" | "lost">;
let defaults: unknown[];
/** Ends a "held" build with `done`. */
let release: (() => void) | null;

const enc = new TextEncoder();
const DONE_FRAME = `event: done\ndata: ${JSON.stringify({ audience: { id: "aud-1" } })}\n\n`;
function sse(kind: "done" | "failed" | "thin"): Response {
  const frame = kind === "done" ? DONE_FRAME : kind === "thin" ? `event: fallback\ndata: {"reason":"thin"}\n\n` : `event: error\ndata: {"message":"Calibration failed."}\n\n`;
  return new Response(new ReadableStream({ start: (c) => (c.enqueue(enc.encode(frame)), c.close()) }), { status: 200 });
}
function held(): Response {
  return new Response(
    new ReadableStream({
      start: (c) => {
        release = () => {
          c.enqueue(enc.encode(DONE_FRAME));
          c.close();
        };
      },
    }),
    { status: 200 },
  );
}
function lost(): Response {
  return new Response(new ReadableStream({ start: (c) => c.error(new TypeError("network connection was lost")) }), { status: 200 });
}
/** `GET /api/audiences`: General first, then the creator's rows oldest first (as the route lists them). */
const GENERAL_ROW = { id: "general", is_general: true, is_preset: false, signature: null };
const OLDER_ROW = { id: "aud-older", is_general: false, is_preset: false, signature: { v: 1 } };
const OWN_ROW = { id: "aud-own", is_general: false, is_preset: false, signature: { v: 1 } };
const SPENT = { error: "credit_quota_exceeded", message: "$1 unlocks the whole platform", tier: "free", used: 0, limit: 0, inTrial: false, reason: "trial_required", cost: 0 };

beforeEach(() => {
  push.mockReset();
  builds = [];
  defaults = [];
  answers = ["done"];
  release = null;
  guide = { step: 1, dismissed: false, niche: "budget meals for students", nicheSource: "typed", tiktokHandle: "nia.cooks", platforms: ["tiktok"], goal: null, displayName: null, hasAudience: false, searchWords: "budget meals for students" };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/guide") return new Response(JSON.stringify(guide), { status: 200 });
      if (url === "/api/audiences/calibrate") {
        builds.push(JSON.parse(String(init?.body)));
        const answer = answers.shift() ?? "failed";
        if (answer === "spent") return new Response(JSON.stringify(SPENT), { status: 402 });
        if (answer === "held") return held();
        if (answer === "lost") return lost();
        return sse(answer);
      }
      if (url === "/api/audiences") return new Response(JSON.stringify({ audiences: [GENERAL_ROW, OLDER_ROW, OWN_ROW] }), { status: 200 });
      if (url === "/api/settings/last-audience") {
        defaults.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: 204 });
      }
      return new Response("{}", { status: 200 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OWN = buildRequestOf("own", "nia.cooks")!;

/** The building screen's part: it hands the provider the held request (or a form's), as `NewAudienceNext` does. */
function Probe({ request, watching = false }: { request: BuildRequest | null; watching?: boolean }) {
  const b = useGuideBuild();
  const { start, watch } = b;
  useEffect(() => {
    watch(watching);
  }, [watch, watching]);
  return (
    <>
      <button type="button" onClick={() => start(request)}>
        start
      </button>
      <p data-testid="probe">{`${b.outcome}|${b.notice ?? ""}`}</p>
    </>
  );
}

const probe = () => screen.getByTestId("probe").textContent;
const go = async (request: BuildRequest | null, watching = false) => {
  renderWithClient(<GuideBuildProvider><Probe request={request} watching={watching} /></GuideBuildProvider>);
  await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith("/api/guide"));
  fireEvent.click(screen.getByRole("button", { name: "start" }));
};

/** Each commit's `outcome:phase`, as the guided building screen would draw it. */
let commits: string[];
/** Mounted with the provider (the first visit: `/start` leads into the shell), it starts the held read from
 *  its own layout effect, as part 1's guided `NewAudienceNext` does. No ref guard: the provider's own rule
 *  must keep a second start from sending anything. */
function OnMount({ request }: { request: BuildRequest }) {
  const b = useGuideBuild();
  useLayoutEffect(() => {
    commits.push(`${b.outcome}:${b.state?.phase ?? "form"}`);
  });
  const { start } = b;
  useLayoutEffect(() => {
    start(request);
  }, [start, request]);
  return <p data-testid="probe">{`${b.outcome}|${b.notice ?? ""}`}</p>;
}

describe("GuideBuildProvider", () => {
  it("nothing is built until the building screen hands it a read", async () => {
    renderWithClient(<GuideBuildProvider><Probe request={OWN} /></GuideBuildProvider>);
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(builds).toEqual([]);
    expect(probe()).toBe("idle|");
  });

  it("runs the read it is handed, makes it the default, and toasts when ready (the creator is elsewhere)", async () => {
    await go(OWN);
    await waitFor(() => expect(probe()).toBe("ready|"));
    expect(builds).toEqual([OWN]);
    expect(defaults).toEqual([{ audienceId: "aud-1" }]);
    expect(await screen.findByText("Your 1,000 viewers are ready.")).toBeTruthy();
  });

  it("the ready toast's Open goes to Audience and closes the toast", async () => {
    await go(OWN);
    expect(await screen.findByText("Your 1,000 viewers are ready.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(push).toHaveBeenCalledWith(CURRENT_AUDIENCE_HREF);
    await waitFor(() => expect(screen.queryByText("Your 1,000 viewers are ready.")).toBeNull());
  });

  it("the ready toast closes by itself after the app's usual toast time", async () => {
    await go(OWN);
    expect(await screen.findByText("Your 1,000 viewers are ready.")).toBeTruthy();
    await act(() => new Promise((r) => setTimeout(r, 4_000)));
    expect(screen.getByText("Your 1,000 viewers are ready.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("Your 1,000 viewers are ready.")).toBeNull(), { timeout: 3_000 });
  }, 15_000);

  it("no toast while the building screen watches (it opens Audience itself)", async () => {
    await go(OWN, true);
    await waitFor(() => expect(probe()).toBe("ready|"));
    expect(screen.queryByText("Your 1,000 viewers are ready.")).toBeNull();
  });

  it("a failure is retried once; a second failure falls back to their words, said in one line", async () => {
    answers = ["failed", "failed", "done"];
    await go(OWN);
    await waitFor(() => expect(probe()).toBe("ready|We couldn't read @nia.cooks, so your viewers are built from your words."));
    expect(builds.map((b) => ("handle" in (b as object) ? "account" : "words"))).toEqual(["account", "account", "words"]);
  });

  it("their words get their own retry: the tries count from one again", async () => {
    answers = ["failed", "failed", "failed", "done"];
    await go(OWN);
    await waitFor(() => expect(probe()).toBe("ready|We couldn't read @nia.cooks, so your viewers are built from your words."));
    expect(builds.map((b) => ("handle" in (b as object) ? "account" : "words"))).toEqual(["account", "account", "words", "words"]);
  });

  it("a thin account and no words: general viewers, said in one line, no retry", async () => {
    guide = { ...guide, niche: null };
    answers = ["thin"];
    await go(OWN);
    await waitFor(() => expect(probe()).toBe("general|We couldn't read @nia.cooks. Your viewers start as a general audience for now."));
    expect(builds).toHaveLength(1);
  });

  it("nothing to build (start(null)): general viewers, nothing sent", async () => {
    await go(null);
    await waitFor(() => expect(probe()).toMatch(/^general\|/));
    expect(builds).toEqual([]);
  });

  it("a second start while one runs sends nothing more", async () => {
    await go(OWN);
    fireEvent.click(screen.getByRole("button", { name: "start" }));
    await waitFor(() => expect(probe()).toBe("ready|"));
    expect(builds).toHaveLength(1);
  });

  it("the free build is spent (402): back to idle, so the pill clears and a later start is sent", async () => {
    answers = ["spent", "done"];
    await go(OWN);
    await waitFor(() => expect(builds).toHaveLength(1));
    await waitFor(() => expect(probe()).toBe("idle|"));
    fireEvent.click(screen.getByRole("button", { name: "start" }));
    await waitFor(() => expect(probe()).toBe("ready|"));
    expect(builds).toEqual([OWN, OWN]);
  });

  it("the same read started again after it is ready sends nothing, and the ready read stays shown", async () => {
    function Phase() {
      return <p data-testid="phase">{useGuideBuild().state?.phase ?? "form"}</p>;
    }
    renderWithClient(<GuideBuildProvider><Probe request={OWN} /><Phase /></GuideBuildProvider>);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith("/api/guide"));
    fireEvent.click(screen.getByRole("button", { name: "start" }));
    await waitFor(() => expect(probe()).toBe("ready|"));
    fireEvent.click(screen.getByRole("button", { name: "start" }));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(builds).toEqual([OWN]);
    expect(probe()).toBe("ready|");
    expect(screen.getByTestId("phase").textContent).toBe("done");
  });

  it("unmounted while a read runs: nothing is set after, nothing is logged", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    answers = ["held"];
    const { unmount } = renderWithClient(<GuideBuildProvider><Probe request={OWN} /></GuideBuildProvider>);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith("/api/guide"));
    fireEvent.click(screen.getByRole("button", { name: "start" }));
    await waitFor(() => expect(builds).toHaveLength(1));
    unmount();
    release?.();
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(errors).not.toHaveBeenCalled();
    expect(defaults).toEqual([{ audienceId: "aud-1" }]);
    errors.mockRestore();
  });

  describe("the connection drops on this side (the phone put the browser away); the server may still be reading", () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    const guideReads = () => (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(([u]) => String(u) === "/api/guide").length;
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    it("not sent again; once the guide's read says the audience is made: ready, made the default, toasted", async () => {
      answers = ["lost"];
      await go(OWN);
      await waitFor(() => expect(builds).toHaveLength(1));
      await wait(1_000);
      expect(probe()).toBe("running|");
      const before = guideReads();
      await wait(10_000);
      expect(guideReads()).toBe(before + 1);
      expect(probe()).toBe("running|");
      guide = { ...guide, hasAudience: true };
      await wait(10_000);
      await waitFor(() => expect(probe()).toBe("ready|"));
      expect(builds).toEqual([OWN]);
      await waitFor(() => expect(defaults).toEqual([{ audienceId: "aud-own" }]));
      expect(await screen.findByText("Your 1,000 viewers are ready.")).toBeTruthy();
    });

    it("never made within about two minutes: back to idle with the still-reading line, no wall, one read sent", async () => {
      answers = ["lost", "done"];
      await go(OWN);
      await waitFor(() => expect(builds).toHaveLength(1));
      await wait(110_000);
      expect(probe()).toBe("running|");
      await wait(15_000);
      await waitFor(() => expect(probe()).toBe("idle|"));
      expect(screen.getByText(stillReading("nia.cooks"))).toBeTruthy();
      expect(builds).toEqual([OWN]);
      expect(defaults).toEqual([]);
      const reads = guideReads();
      await wait(60_000);
      expect(guideReads()).toBe(reads);
      expect(builds).toEqual([OWN]);
    });

    it("the provider's own retry refused (402) when the audience was made meanwhile: ready, not left at the wall", async () => {
      answers = ["failed", "spent"];
      await go(OWN);
      guide = { ...guide, hasAudience: true };
      await waitFor(() => expect(probe()).toBe("ready|"));
      expect(builds).toEqual([OWN, OWN]);
      await waitFor(() => expect(defaults).toEqual([{ audienceId: "aud-own" }]));
    });

    it("the provider's own retry refused (402) and no audience: back to idle", async () => {
      answers = ["failed", "spent"];
      await go(OWN);
      await waitFor(() => expect(builds).toHaveLength(2));
      await waitFor(() => expect(probe()).toBe("idle|"));
      expect(defaults).toEqual([]);
    });
  });

  describe.each([
    ["", false],
    [" (Strict Mode)", true],
  ])("started from a child's layout effect on mount%s", (_, strict) => {
    it("shows the running read from the first commit after the start, and sends one read", async () => {
      commits = [];
      answers = ["held"];
      const tree = <GuideBuildProvider><OnMount request={OWN} /></GuideBuildProvider>;
      renderWithClient(strict ? <StrictMode>{tree}</StrictMode> : tree);
      // The commits before the start draw the form (nothing held yet); every one after it, the running read.
      const first = commits.findIndex((c) => c !== "idle:form");
      expect(first).toBeGreaterThan(0);
      expect(commits.slice(first)).toEqual(commits.slice(first).map(() => "running:running"));
      await waitFor(() => expect(builds).toHaveLength(1));
      expect(commits).not.toContain("running:form");
      release?.();
      await waitFor(() => expect(probe()).toBe("ready|"));
      expect(builds).toEqual([OWN]);
    });
  });
});
