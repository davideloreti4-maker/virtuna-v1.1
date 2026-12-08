/** @vitest-environment happy-dom */

/**
 * TextSimProvider — the thread's one place that runs text simulations (`POST /api/tools/react`,
 * 1 credit each). The provider is real; the network is the only stand-in (a `fetch` stub whose
 * every call waits until the test answers it, so "one at a time" is observable; like a browser's
 * fetch, it rejects with an AbortError when its signal aborts before it has answered).
 *
 * The harness holds the seal map the way the composer does (`setPersistedSimSeals((m) => ({ ...m,
 * [key]: seal }))`), so a result travels the real loop: provider → onSealed → seals → stateOf.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { CREDIT_WALL_EVENT } from "@/lib/billing/credit-wall";
import type { SimSeal } from "@/lib/threads/sim-seals";
import type { WireSimSealMap } from "@/lib/onboarding/verdict-seal";
import type { TextResultModel } from "@/lib/result/text-result";
import { TEXT_TEST_TIMEOUT_MS, TextSimProvider, useTextSim, type TextKind } from "../text-sim";
import { population, segmentsPopulation } from "./fixtures/answers";

// ─── The network stand-in ────────────────────────────────────────────────────

interface Call {
  url: string;
  method: string | undefined;
  body: Record<string, unknown>;
  headers: Headers;
  signal: AbortSignal | null | undefined;
  resolve: (r: Response) => void;
  reject: (e: unknown) => void;
}

let calls: Call[] = [];

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (url: string, init?: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")), { once: true });
          calls.push({
            url,
            method: init?.method,
            body: JSON.parse(String(init?.body ?? "null")) as Record<string, unknown>,
            headers: new Headers(init?.headers),
            signal: init?.signal,
            resolve,
            reject,
          });
        }),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** The `react` route's 200 body (`{ fraction, scrollQuote, personas, population, slice }`). */
const ok = (stopPct: number | null) => ({
  fraction: "7/10 stop",
  scrollQuote: "I would keep watching.",
  personas: [{ archetype: "builder", verdict: "stop", quote: "Tell me more." }],
  population: stopPct === null ? null : population(stopPct),
  slice: null,
});

/** Answer call `i` and let the provider's continuation run. */
async function answer(i: number, res: Response) {
  await act(async () => {
    calls[i]!.resolve(res);
  });
}

// ─── The harness ─────────────────────────────────────────────────────────────

const A = "I spent $40 on meal prep and it tasted like regret.";
const B = "Stop eating sad desk lunch: my 3-step fix for brain fog.";
const C = "I tried the viral 5-hour meal prep challenge so you don’t have to.";

function Rows({ texts, kind = "hook" }: { texts: readonly string[]; kind?: TextKind }) {
  const sim = useTextSim();
  if (!sim) return <p data-testid="no-provider">no provider</p>;
  const q = sim.progress(texts);
  return (
    <div>
      <ul>
        {texts.map((t, i) => {
          const s = sim.stateOf(t);
          return (
            <li key={i} data-testid={`row-${i}`}>
              {s.kind}
              {s.kind === "done" ? `:${s.value}` : ""}
              {sim.failed(t) ? " failed" : ""}
            </li>
          );
        })}
      </ul>
      <p data-testid="progress">{q ? `${q.done}/${q.total}` : "none"}</p>
      <p data-testid="busy">{sim.busy ? "busy" : "idle"}</p>
      <button type="button" onClick={() => sim.fireAll(texts.map((text) => ({ text, kind })))}>
        all
      </button>
      {texts.map((t, i) => (
        <button key={i} type="button" onClick={() => sim.fire(t, kind)}>
          {`fire ${i}`}
        </button>
      ))}
    </div>
  );
}

/** The composer's half: holds the map, merges every sealed result into it. */
function Harness({
  texts,
  initial = {},
  kind,
  onSealed,
  childKey = "live",
}: {
  texts: readonly string[];
  initial?: WireSimSealMap;
  kind?: TextKind;
  onSealed?: (key: string, seal: SimSeal) => void;
  childKey?: string;
}) {
  const [seals, setSeals] = useState<WireSimSealMap>(initial);
  return (
    <TextSimProvider
      seals={seals}
      onSealed={(key, seal) => {
        onSealed?.(key, seal);
        setSeals((m) => ({ ...m, [key]: seal }));
      }}
    >
      <Rows key={childKey} texts={texts} kind={kind} />
    </TextSimProvider>
  );
}

const row = (i: number) => screen.getByTestId(`row-${i}`).textContent;
const progress = () => screen.getByTestId("progress").textContent;
const busy = () => screen.getByTestId("busy").textContent;
const tap = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

/** Move the clock on by `ms` (under `vi.useFakeTimers`), letting what it sets off run. */
async function pass(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Let any stray continuation run, so "no second request" is not a timing accident. */
async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("useTextSim outside the provider", () => {
  it("is null (cards then render their gauges disabled)", () => {
    render(<Rows texts={[A]} />);
    expect(screen.getByTestId("no-provider")).toBeInTheDocument();
  });
});

describe("stateOf reads the seal map", () => {
  it("done = Math.round(population.stopPct); never pct; a seal without a population or a sealed wire seal is empty", () => {
    const initial: WireSimSealMap = {
      [A]: { pct: 70, band: "Strong", at: "2026-11-21T00:00:00Z", population: population(30.6) },
      [B]: { pct: 70, band: "Strong", at: "2026-11-21T00:00:00Z" },
      [C]: { sealed: true, at: "2026-11-21T00:00:00Z", video: { analysisId: "an-1", craftScore: null } },
    };
    render(<Harness texts={[A, B, C]} initial={initial} />);
    expect(row(0)).toBe("done:31");
    expect(row(1)).toBe("empty");
    expect(row(2)).toBe("empty");
    expect(progress()).toBe("none");
  });

  it("keys are trimmed: a padded text reads the same seal", () => {
    const initial: WireSimSealMap = {
      [A]: { pct: 0, band: null, at: "2026-11-21T00:00:00Z", population: population(22) },
    };
    render(<Harness texts={[`  ${A}\n`]} initial={initial} />);
    expect(row(0)).toBe("done:22");
  });
});

describe("the queue: one request at a time, FIFO", () => {
  it("runs A, then B, then C, each only after the previous one answered; progress 0/3 → 1/3 → 2/3 → none", async () => {
    const sealed: string[] = [];
    render(<Harness texts={[A, B, C]} onSealed={(key) => sealed.push(key)} />);
    tap("all");

    await settle();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("/api/tools/react");
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.body).toEqual({ text: A, pin: true, persist: true, framing: "hook" });
    expect([row(0), row(1), row(2)]).toEqual(["running", "waiting", "waiting"]);
    expect(progress()).toBe("0/3");

    await answer(0, json(200, ok(30.4)));
    await waitFor(() => expect(calls).toHaveLength(2));
    await settle();
    expect(calls).toHaveLength(2);
    expect(calls[1]!.body.text).toBe(B);
    expect([row(0), row(1), row(2)]).toEqual(["done:30", "running", "waiting"]);
    expect(progress()).toBe("1/3");

    await answer(1, json(200, ok(22)));
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(calls[2]!.body.text).toBe(C);
    expect([row(0), row(1), row(2)]).toEqual(["done:30", "done:22", "running"]);
    expect(progress()).toBe("2/3");

    await answer(2, json(200, ok(45)));
    await waitFor(() => expect(row(2)).toBe("done:45"));
    expect(progress()).toBe("none");
    expect(sealed).toEqual([A, B, C]);
    await settle();
    expect(calls).toHaveLength(3);
  });

  it("a single fire while a batch runs waits its turn, and gets its own 0/1 progress", async () => {
    render(<Harness texts={[A, B, C]} />);
    tap("fire 0");
    tap("fire 2");
    await settle();
    expect(calls).toHaveLength(1);
    expect([row(0), row(1), row(2)]).toEqual(["running", "empty", "waiting"]);
    // Two single fires in this pack: each is its own batch of one, and the pack sums them.
    expect(progress()).toBe("0/2");

    await answer(0, json(200, ok(30)));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]!.body.text).toBe(C);
    expect(progress()).toBe("1/2");
  });

  it("one fire on the last empty row shows 0/1 instead of losing the footer", async () => {
    const initial: WireSimSealMap = {
      [A]: { pct: 0, band: null, at: "2026-11-21T00:00:00Z", population: population(30) },
      [B]: { pct: 0, band: null, at: "2026-11-21T00:00:00Z", population: population(22) },
    };
    render(<Harness texts={[A, B, C]} initial={initial} />);
    tap("fire 2");
    await settle();
    expect(progress()).toBe("0/1");
    await answer(0, json(200, ok(45)));
    await waitFor(() => expect(row(2)).toBe("done:45"));
    expect(progress()).toBe("none");
  });

  it("fireAll enqueues only the not-done ones, in order (total counts them alone)", async () => {
    const initial: WireSimSealMap = {
      [B]: { pct: 0, band: null, at: "2026-11-21T00:00:00Z", population: population(22) },
    };
    render(<Harness texts={[A, B, C]} initial={initial} />);
    tap("all");
    await settle();
    expect(calls.map((c) => c.body.text)).toEqual([A]);
    expect(progress()).toBe("0/2");
    await answer(0, json(200, ok(30)));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]!.body.text).toBe(C);
    expect(progress()).toBe("1/2");
  });
});

describe("no second spend", () => {
  it("fire on a done key does nothing", async () => {
    const initial: WireSimSealMap = {
      [A]: { pct: 0, band: null, at: "2026-11-21T00:00:00Z", population: population(30) },
    };
    render(<Harness texts={[A]} initial={initial} />);
    tap("fire 0");
    tap("all");
    await settle();
    expect(calls).toHaveLength(0);
    expect(row(0)).toBe("done:30");
    expect(progress()).toBe("none");
  });

  it("fire on a running or queued key does nothing", async () => {
    render(<Harness texts={[A, B]} />);
    tap("fire 0");
    tap("fire 1");
    tap("fire 0");
    tap("fire 1");
    tap("all");
    await settle();
    expect(calls).toHaveLength(1);
    await answer(0, json(200, ok(30)));
    await waitFor(() => expect(calls).toHaveLength(2));
    await answer(1, json(200, ok(22)));
    await waitFor(() => expect(row(1)).toBe("done:22"));
    await settle();
    expect(calls.map((c) => c.body.text)).toEqual([A, B]);
  });

  it("duplicate texts share one state and one request", async () => {
    render(<Harness texts={[A, ` ${A} `, B]} />);
    tap("all");
    await settle();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body.text).toBe(A);
    expect([row(0), row(1), row(2)]).toEqual(["running", "running", "waiting"]);
    expect(progress()).toBe("0/2");
    await answer(0, json(200, ok(30)));
    await waitFor(() => expect(row(1)).toBe("done:30"));
    expect(row(0)).toBe("done:30");
  });

  it("an empty text is never sent", async () => {
    render(<Harness texts={["   "]} />);
    tap("fire 0");
    tap("all");
    await settle();
    expect(calls).toHaveLength(0);
    expect(row(0)).toBe("empty");
  });
});

describe("the request body is the legacy one per kind", () => {
  it.each<[TextKind, Record<string, unknown>]>([
    ["hook", { text: A, pin: true, persist: true, framing: "hook" }],
    ["idea", { text: A, pin: true, persist: true, framing: "idea" }],
    ["script", { text: A, pin: true, persist: true }],
    ["remix", { text: A, pin: true, persist: true }],
  ])("%s", async (kind, body) => {
    render(<Harness texts={[A]} kind={kind} />);
    tap("fire 0");
    await settle();
    expect(calls[0]!.body).toEqual(body);
  });
});

describe("the seal handed to the composer", () => {
  it("carries pct from the fraction, band null, an ISO time, and the population, personas and quote", async () => {
    const onSealed = vi.fn();
    render(<Harness texts={[A]} onSealed={onSealed} />);
    tap("fire 0");
    await settle();
    await answer(0, json(200, ok(30.4)));
    await waitFor(() => expect(onSealed).toHaveBeenCalledTimes(1));
    const [key, seal] = onSealed.mock.calls[0] as [string, SimSeal];
    expect(key).toBe(A);
    expect(seal).toEqual({
      pct: 70,
      band: null,
      at: expect.any(String),
      population: population(30.4),
      personas: ok(0).personas,
      scrollQuote: "I would keep watching.",
    });
    expect(new Date(seal.at).toISOString()).toBe(seal.at);
  });
});

describe("failures", () => {
  it("a 200 without a population is failed (billed, no number), seals nothing, and stops the queue without the wall", async () => {
    // The route answers `population: null` for every run on an audience with no population
    // signature, and bills each one: going on would pay for N rows that all say "Couldn't simulate".
    const onSealed = vi.fn();
    const walls: unknown[] = [];
    const onWall = (e: Event) => walls.push((e as CustomEvent).detail);
    window.addEventListener(CREDIT_WALL_EVENT, onWall);
    try {
      render(<Harness texts={[A, B, C]} onSealed={onSealed} />);
      tap("all");
      await settle();
      expect(progress()).toBe("0/3");
      await answer(0, json(200, ok(null)));
      await waitFor(() => expect(row(0)).toBe("empty failed"));
      await settle();
      expect(calls).toHaveLength(1);
      expect([row(1), row(2)]).toEqual(["empty", "empty"]);
      expect(progress()).toBe("none");
      expect(onSealed).not.toHaveBeenCalled();
      expect(walls).toEqual([]);
    } finally {
      window.removeEventListener(CREDIT_WALL_EVENT, onWall);
    }
  });

  it("another status or a network error is failed, and the queue goes on", async () => {
    render(<Harness texts={[A, B, C]} />);
    tap("all");
    await settle();
    await answer(0, json(502, { error: "reaction_failed" }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(row(0)).toBe("empty failed");
    await act(async () => {
      calls[1]!.reject(new TypeError("Failed to fetch"));
    });
    await waitFor(() => expect(calls).toHaveLength(3));
    expect(row(1)).toBe("empty failed");
    await answer(2, json(200, ok(45)));
    await waitFor(() => expect(row(2)).toBe("done:45"));
    expect(progress()).toBe("none");
  });

  it("a 402 raises the credit wall, marks that text failed and drops the rest of the queue", async () => {
    const walls: unknown[] = [];
    const onWall = (e: Event) => walls.push((e as CustomEvent).detail);
    window.addEventListener(CREDIT_WALL_EVENT, onWall);
    try {
      render(<Harness texts={[A, B, C]} />);
      tap("all");
      await settle();
      const quota = {
        error: "credit_quota_exceeded",
        message: "Your 50 trial credits are spent.",
        tier: "creator",
        used: 50,
        limit: 50,
        inTrial: true,
        reason: "allowance",
        cost: 1,
      };
      await answer(0, json(402, quota));
      await waitFor(() => expect(row(0)).toBe("empty failed"));
      expect(walls).toEqual([quota]);
      expect([row(1), row(2)]).toEqual(["empty", "empty"]);
      expect(progress()).toBe("none");
      await settle();
      expect(calls).toHaveLength(1);
    } finally {
      window.removeEventListener(CREDIT_WALL_EVENT, onWall);
    }
  });

  it("firing a failed text again clears the mark", async () => {
    render(<Harness texts={[A]} />);
    tap("fire 0");
    await settle();
    await answer(0, json(500, {}));
    await waitFor(() => expect(row(0)).toBe("empty failed"));
    tap("fire 0");
    await settle();
    expect(calls).toHaveLength(2);
    expect(row(0)).toBe("running");
    await answer(1, json(200, ok(30)));
    await waitFor(() => expect(row(0)).toBe("done:30"));
  });
});

// Owner 2026-12-08: every result link in the thread waits while any test is queued or running, because
// leaving the thread unmounts the provider and drops them all. `busy` is what the links read.
describe("busy: any text queued or running in the provider", () => {
  it("false while idle; true from the tap, while one runs and the others wait; false once the queue has drained", async () => {
    render(<Harness texts={[A, B]} />);
    expect(busy()).toBe("idle");
    tap("all");
    expect(busy()).toBe("busy");
    await settle();
    expect([row(0), row(1)]).toEqual(["running", "waiting"]);
    expect(busy()).toBe("busy");

    await answer(0, json(200, ok(30)));
    await waitFor(() => expect(row(1)).toBe("running"));
    expect(row(0)).toBe("done:30");
    expect(busy()).toBe("busy");

    await answer(1, json(200, ok(22)));
    await waitFor(() => expect(row(1)).toBe("done:22"));
    expect(busy()).toBe("idle");
  });

  it("a failure that lets the queue go on keeps it busy until the rest have run", async () => {
    render(<Harness texts={[A, B]} />);
    tap("all");
    await settle();
    await answer(0, json(500, {}));
    await waitFor(() => expect(row(1)).toBe("running"));
    expect(row(0)).toBe("empty failed");
    expect(busy()).toBe("busy");
    await answer(1, json(200, ok(22)));
    await waitFor(() => expect(busy()).toBe("idle"));
  });

  it("false after a stop that drops the queue (the 402 wall)", async () => {
    render(<Harness texts={[A, B, C]} />);
    tap("all");
    await settle();
    expect(busy()).toBe("busy");
    await answer(0, json(402, { error: "credit_quota_exceeded" }));
    await waitFor(() => expect(row(0)).toBe("empty failed"));
    expect([row(1), row(2)]).toEqual(["empty", "empty"]);
    expect(busy()).toBe("idle");
    await settle();
    expect(calls).toHaveLength(1);
  });

  it("false after a stop that drops the queue (a billed 200 with no number)", async () => {
    render(<Harness texts={[A, B]} />);
    tap("all");
    await settle();
    await answer(0, json(200, ok(null)));
    await waitFor(() => expect(row(0)).toBe("empty failed"));
    expect(row(1)).toBe("empty");
    expect(busy()).toBe("idle");
  });
});

// Follow-up to #691: a stalled request held every text-result link in the thread (they wait on
// `busy`) until the platform cut it. Past `TEXT_TEST_TIMEOUT_MS` it fails as a network error does.
describe("a request that stays open past the time limit", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is aborted at the limit and fails ('Couldn't test'); the queue goes on, and busy clears once it drains", async () => {
    render(<Harness texts={[A, B]} />);
    tap("all");
    await settle();
    expect(calls).toHaveLength(1);
    // A second short of the limit (the clock also moves with the test's own real time): still running.
    await pass(TEXT_TEST_TIMEOUT_MS - 1000);
    expect(calls[0]!.signal?.aborted).toBe(false);
    expect([row(0), row(1)]).toEqual(["running", "waiting"]);
    expect(busy()).toBe("busy");
    await pass(1000);
    expect(calls[0]!.signal?.aborted).toBe(true);
    await waitFor(() => expect(row(0)).toBe("empty failed"));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(row(1)).toBe("running");
    expect(busy()).toBe("busy");
    await answer(1, json(200, ok(45)));
    await waitFor(() => expect(row(1)).toBe("done:45"));
    expect(busy()).toBe("idle");
    expect(progress()).toBe("none");
  });

  it("is counted per request, from its own start: the next one gets the whole limit; an answered one is never cut after", async () => {
    render(<Harness texts={[A, B]} />);
    tap("all");
    await settle();
    await pass(60_000);
    await answer(0, json(200, ok(30)));
    await waitFor(() => expect(calls).toHaveLength(2));
    // 150 s after the batch began, 89 s after B's own start: B still runs.
    await pass(TEXT_TEST_TIMEOUT_MS - 1000);
    expect(calls[1]!.signal?.aborted).toBe(false);
    expect(row(1)).toBe("running");
    await pass(1000);
    await waitFor(() => expect(row(1)).toBe("empty failed"));
    expect(row(0)).toBe("done:30");
    expect(calls[0]!.signal?.aborted).toBe(false);
    expect(busy()).toBe("idle");
  });

  it("a JSON body cut by the limit is a failure, not a billed answer with no number: nothing is dropped", async () => {
    render(<Harness texts={[A, B]} />);
    tap("all");
    await settle();
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const stalled = new Response(
      new ReadableStream<Uint8Array>({
        start(c) {
          body = c;
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
    // As a browser's fetch does: an abort errors the body being read.
    calls[0]!.signal?.addEventListener("abort", () => body.error(new DOMException("The operation was aborted.", "AbortError")));
    await answer(0, stalled);
    await pass(TEXT_TEST_TIMEOUT_MS);
    await waitFor(() => expect(row(0)).toBe("empty failed"));
    // A "stop" (a billed 200 with no number) would have dropped B.
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(row(1)).toBe("running");
  });
});

describe("the state lives in the provider", () => {
  it("survives the turn's remount (live → persisted swap): the run in flight lands on the new turn", async () => {
    const { rerender } = render(<Harness texts={[A, B]} childKey="live" />);
    tap("all");
    await settle();
    expect(row(0)).toBe("running");
    rerender(<Harness texts={[A, B]} childKey="persisted" />);
    expect([row(0), row(1)]).toEqual(["running", "waiting"]);
    expect(progress()).toBe("0/2");
    await answer(0, json(200, ok(30)));
    await waitFor(() => expect(row(0)).toBe("done:30"));
    expect(row(1)).toBe("running");
  });

  it("unmounting the provider aborts the request in flight and sends nothing more", async () => {
    const onSealed = vi.fn();
    const { unmount } = render(<Harness texts={[A, B]} onSealed={onSealed} />);
    tap("all");
    await settle();
    expect(calls[0]!.signal?.aborted).toBe(false);
    unmount();
    expect(calls[0]!.signal?.aborted).toBe(true);
    calls[0]!.resolve(json(200, ok(30)));
    await settle();
    expect(calls).toHaveLength(1);
    expect(onSealed).not.toHaveBeenCalled();
  });
});

/** A streamed answer the test writes frame by frame. */
function sse() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  return {
    response: new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }),
    push: (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)),
    end: () => controller.close(),
    /** The connection resets: the next read rejects. (A no-op once the reader has cancelled.) */
    reset: () => {
      try {
        controller.error(new Error("connection reset"));
      } catch {
        /* already cancelled */
      }
    },
  };
}

// ─── A run that streams (spec 2026-12-07 §5) ──────────────────────────────

describe("a run that streams its phases", () => {
  function StepRows({ text }: { text: string }) {
    const sim = useTextSim()!;
    const steps = sim.stepsOf(text);
    return (
      <div>
        <p data-testid="state">{sim.stateOf(text).kind}</p>
        <p data-testid="failed">{String(sim.failed(text))}</p>
        <p data-testid="steps">{steps ? steps.map((s) => `${s.status}:${s.words}`).join("|") : "none"}</p>
        <button type="button" onClick={() => sim.fire(text, "hook")}>
          fire
        </button>
      </div>
    );
  }
  function StreamHarness({ text }: { text: string }) {
    const [seals, setSeals] = useState<WireSimSealMap>({});
    return (
      <TextSimProvider seals={seals} onSealed={(key, seal) => setSeals((m) => ({ ...m, [key]: seal }))}>
        <StepRows text={text} />
      </TextSimProvider>
    );
  }
  const steps = () => screen.getByTestId("steps").textContent;
  const state = () => screen.getByTestId("state").textContent;

  it("asks for the stream; the running text shows its steps as they land; the done frame seals it", async () => {
    render(<StreamHarness text={A} />);
    tap("fire");
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.headers.get("Accept")).toBe("text/event-stream");
    const s = sse();
    await answer(0, s.response);
    expect(steps()).toBe("");
    await act(async () => {
      s.push("run-step", { id: "build", words: "Building your audience", status: "active" });
    });
    await waitFor(() => expect(steps()).toBe("active:Building your audience"));
    await act(async () => {
      s.push("run-step", { id: "build", words: "Built your audience", status: "done" });
      s.push("run-step", { id: "watch", words: "Your viewers are watching", status: "active" });
    });
    await waitFor(() => expect(steps()).toBe("done:Built your audience|active:Your viewers are watching"));
    expect(state()).toBe("running");
    await act(async () => {
      s.push("done", ok(45));
      s.end();
    });
    await waitFor(() => expect(state()).toBe("done"));
    expect(steps()).toBe("none");
  });

  it("an error frame: the text failed, nothing sealed, no steps left", async () => {
    render(<StreamHarness text={A} />);
    tap("fire");
    await waitFor(() => expect(calls).toHaveLength(1));
    const s = sse();
    await answer(0, s.response);
    await act(async () => {
      s.push("run-step", { id: "watch", words: "Your viewers are watching", status: "failed" });
      s.push("error", { error: "reaction_failed", status: 502 });
      s.end();
    });
    await waitFor(() => expect(screen.getByTestId("failed").textContent).toBe("true"));
    expect(state()).toBe("empty");
    expect(steps()).toBe("none");
  });

  it("a connection reset after the done frame: the delivered (billed) result still seals", async () => {
    render(<StreamHarness text={A} />);
    tap("fire");
    await waitFor(() => expect(calls).toHaveLength(1));
    const s = sse();
    await answer(0, s.response);
    await act(async () => {
      s.push("run-step", { id: "count", words: "Counted who stops", status: "done" });
      s.push("done", ok(45));
    });
    // The reader has taken the done frame before the connection drops.
    await settle();
    await act(async () => {
      s.reset();
    });
    await waitFor(() => expect(state()).toBe("done"));
    expect(screen.getByTestId("failed").textContent).toBe("false");
    expect(steps()).toBe("none");
  });

  it("a JSON answer still seals as before", async () => {
    render(<StreamHarness text={A} />);
    tap("fire");
    await waitFor(() => expect(calls).toHaveLength(1));
    await answer(0, json(200, ok(45)));
    await waitFor(() => expect(state()).toBe("done"));
  });

  describe("at the time limit", () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("a stream that stalls mid-run fails at the limit: no steps left, nothing sealed", async () => {
      render(<StreamHarness text={A} />);
      tap("fire");
      await waitFor(() => expect(calls).toHaveLength(1));
      const s = sse();
      await answer(0, s.response);
      await act(async () => {
        s.push("run-step", { id: "watch", words: "Your viewers are watching", status: "active" });
      });
      await waitFor(() => expect(steps()).toBe("active:Your viewers are watching"));
      // The stub's body does not error on an abort the way a browser's does: the provider cancels it itself.
      await pass(TEXT_TEST_TIMEOUT_MS);
      await waitFor(() => expect(screen.getByTestId("failed").textContent).toBe("true"));
      expect(calls[0]!.signal?.aborted).toBe(true);
      expect(state()).toBe("empty");
      expect(steps()).toBe("none");
    });
  });
});

describe("resultOf: a text's groups, as the result page reads them (spec 2026-12-07 §2.2)", () => {
  function Groups({ text }: { text: string }) {
    const result = useTextSim()!.resultOf(text);
    return <p data-testid="groups">{result ? result.groups.map((g) => `${g.group}:${g.percent}`).join(",") || "none" : "null"}</p>;
  }
  const initial: WireSimSealMap = {
    [A]: { pct: 70, band: null, at: "2026-11-21T00:00:00Z", population: segmentsPopulation([["saver", 0.6, 50], ["lurker", 0.4, 20]]) },
    [B]: { pct: 70, band: null, at: "2026-11-21T00:00:00Z", population: population(30) },
    [C]: { sealed: true, at: "2026-11-21T00:00:00Z", video: { analysisId: "an-1", craftScore: null } },
  };
  const draw = (text: string) => (
    <TextSimProvider seals={initial} onSealed={() => {}}>
      <Groups text={text} />
    </TextSimProvider>
  );
  const groups = () => screen.getByTestId("groups").textContent;

  it("the seal's population by group; a number with no groups has none; no number, or a sealed wire seal, is null", () => {
    const { rerender } = render(draw(A));
    expect(groups()).toBe("saver:50,lurker:20");
    rerender(draw(B));
    expect(groups()).toBe("none");
    rerender(draw(C));
    expect(groups()).toBe("null");
    rerender(draw("A text never tested"));
    expect(groups()).toBe("null");
  });

  it("a test that lands in this visit: its groups come from the seal the composer merged", async () => {
    function Fire({ text }: { text: string }) {
      const sim = useTextSim()!;
      return (
        <button type="button" onClick={() => sim.fire(text, "hook")}>
          go
        </button>
      );
    }
    function Live() {
      const [seals, setSeals] = useState<WireSimSealMap>({});
      return (
        <TextSimProvider seals={seals} onSealed={(key, seal) => setSeals((m) => ({ ...m, [key]: seal }))}>
          <Groups text={A} />
          <Fire text={A} />
        </TextSimProvider>
      );
    }
    render(<Live />);
    expect(groups()).toBe("null");
    fireEvent.click(screen.getByRole("button", { name: "go" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    await answer(0, json(200, { ...ok(null), population: segmentsPopulation([["sharer", 1, 64]]) }));
    expect(groups()).toBe("sharer:64");
  });

  // Controller amendment F (Task 7b): the sheet's ring memoises its layout on the model, and a batch's
  // ticks re-render the sheet, so an unchanged seal must give back the very same model.
  it("built once per seal: the same seal gives the identical model across calls, queue ticks and another text's result; a new seal for the text gives a new one", async () => {
    const seen: (TextResultModel | null)[] = [];
    function Watch() {
      const sim = useTextSim()!;
      const result = sim.resultOf(A);
      seen.push(result);
      return (
        <>
          <p data-testid="same-call">{String(result === sim.resultOf(A))}</p>
          <Groups text={A} />
          <button type="button" onClick={() => sim.fire(B, "hook")}>
            test B
          </button>
        </>
      );
    }
    function Live() {
      const [seals, setSeals] = useState<WireSimSealMap>({ [A]: initial[A]! });
      return (
        <TextSimProvider seals={seals} onSealed={(key, seal) => setSeals((m) => ({ ...m, [key]: seal }))}>
          <Watch />
          <button
            type="button"
            onClick={() =>
              setSeals((m) => ({ ...m, [A]: { pct: 70, band: null, at: "2026-11-22T00:00:00Z", population: segmentsPopulation([["sharer", 1, 64]]) } }))
            }
          >
            reseal A
          </button>
        </TextSimProvider>
      );
    }
    render(<Live />);
    const first = seen[0]!;
    expect(first).not.toBeNull();
    expect(screen.getByTestId("same-call")).toHaveTextContent("true");
    // A queue tick (B waits, then runs): A's seal is unchanged.
    fireEvent.click(screen.getByRole("button", { name: "test B" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    // B's result lands: a new map, A's seal the same object.
    await answer(0, json(200, ok(22)));
    expect(seen.length).toBeGreaterThan(2);
    for (const r of seen) expect(r).toBe(first);
    // A new seal for A: a new model, read from it.
    fireEvent.click(screen.getByRole("button", { name: "reseal A" }));
    expect(seen[seen.length - 1]).not.toBe(first);
    expect(groups()).toBe("sharer:64");
  });
});
