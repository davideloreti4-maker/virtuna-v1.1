/**
 * POST /api/tools/remix/run reports its run as steps (spec 2026-12-07 §3.3) and keeps them on the
 * question the CLIENT stored (`/api/threads/user-turn` with `skill: "remix"`, owner §3.3a.2). A Retry
 * (`/api/threads/user-turn` with `retry`) starts that same question's run again, so the Retry's steps
 * land on it (plan decision 8). A run that ends with no card and no `error` frame is stored as failed.
 *
 * The routes, the recorder, the deriver and the message helpers are real; the database is the
 * in-memory store. The remix runner is stubbed: its I/O (Apify resolve + re-host, the Omni read,
 * ffmpeg, the adapt call) is too deep to stand in for at its edges. The stub reports the runner's own
 * stage boundaries as remix-runner.ts does (`onStage("Resolving" | "Decoding" | "Adapting", …)`; a
 * failed resolve returns before Resolving's `done`).
 */
import { describe, it, expect, vi, beforeEach, type Mock } from "vitest";
import type { RemixCardBlock } from "@/lib/tools/blocks";
import { fakeMessagesDb, type FakeMessagesDb } from "@/lib/threads/__tests__/fake-messages-db";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: vi.fn() }));
vi.mock("@/lib/threads/threads", () => ({ createOpenThreadLazy: vi.fn(), setThreadTitleIfEmpty: vi.fn().mockResolvedValue(false) }));
vi.mock("@/lib/tools/runners/remix-runner", () => ({ runRemixPipeline: vi.fn() }));
vi.mock("@/lib/kc/kc-stamp", () => ({ kcStamp: vi.fn(() => ({ kcGenVersion: "gen.1.0.0" })) }));
vi.mock("@/lib/http/csrf-guard", () => ({ csrfGuard: vi.fn(() => null) }));

import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { createOpenThreadLazy } from "@/lib/threads/threads";
import { runRemixPipeline } from "@/lib/tools/runners/remix-runner";
import { loadMessages } from "@/lib/threads/messages";
import { stepsSummary } from "@/lib/tools/run-steps";

const THREAD = "thread-remix";
const LINK = "https://www.tiktok.com/@maker/video/7300000000000000001";
let db: FakeMessagesDb;

function card(): RemixCardBlock {
  return {
    type: "remix-card",
    props: {
      adaptedHook: "The real reason beginners quit",
      angle: "Cold open",
      whoItsFor: "Beginner creators",
      formatBorrowed: "open-loop cold open",
      sourceDecode: { hookPattern: "A question", structure: "Open, three points, payoff", theTurn: "The pivot", emotionalBeat: "Competence" },
      band: "Strong",
      fraction: "7/10 stop",
      scrollQuote: "This made me stop.",
      model: "sim1-flash",
    },
  };
}

type Stage = (name: string, status: "active" | "done") => void;
/** The runner, through its stage boundaries: cards, a failed resolve, or an adapt that kept no card. */
function runner(outcome: "cards" | "resolve_failed" | "no_cards") {
  return async ({ onStage }: { onStage?: Stage }) => {
    onStage?.("Resolving", "active");
    if (outcome === "resolve_failed") return { blocks: [], warnings: ["Resolve failed: gone"], blueprint: null, error: "resolve_failed" };
    onStage?.("Resolving", "done");
    onStage?.("Decoding", "active");
    onStage?.("Decoding", "done");
    onStage?.("Adapting", "active");
    onStage?.("Adapting", "done");
    return { blocks: outcome === "cards" ? [card()] : [], warnings: [], blueprint: null };
  };
}

const json = { "Content-Type": "application/json" };
async function remix(): Promise<string> {
  const { POST } = await import("@/app/api/tools/remix/run/route");
  const res = await POST(new Request("http://localhost/api/tools/remix/run", { method: "POST", body: JSON.stringify({ url: LINK }), headers: json }));
  expect(res.status).toBe(200);
  return res.text();
}
async function userTurn(body: unknown): Promise<void> {
  const { POST } = await import("@/app/api/threads/user-turn/route");
  const res = await POST(new Request("http://localhost/api/threads/user-turn", { method: "POST", body: JSON.stringify(body), headers: json }));
  expect(res.status).toBe(200);
}
const frames = (raw: string, name: string) =>
  raw
    .split("\n\n")
    .filter((f) => f.startsWith(`event: ${name}\n`))
    .map((f) => JSON.parse(f.split("\ndata: ")[1]!) as Record<string, unknown>);

beforeEach(() => {
  vi.clearAllMocks();
  db = fakeMessagesDb();
  (createServiceClient as Mock).mockReturnValue(db.client);
  const noRow = () => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) });
  (createClient as Mock).mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) },
    from: vi.fn((table: string) => (table === "messages" ? db.client.from(table) : noRow())),
  });
  (createOpenThreadLazy as Mock).mockResolvedValue({ id: THREAD, user_id: "user-1", active_audience_id: null });
});

describe("POST /api/tools/remix/run — its steps, kept on the question the client stored", () => {
  it("getting, working out why, reworking: live as run-step frames, on the question, and on the answer", async () => {
    (runRemixPipeline as Mock).mockImplementation(runner("cards"));
    await userTurn({ text: LINK, skill: "remix" });

    const raw = await remix();

    expect(frames(raw, "run-step").map((s) => [s.id, s.status, s.words])).toEqual([
      ["get", "active", "Getting the video"],
      ["get", "done", "Got the video"],
      ["decode", "active", "Working out why it worked"],
      ["decode", "done", "Worked out why it worked"],
      ["adapt", "active", "Reworking it for your audience"],
      ["adapt", "done", "Reworked it for your audience"],
    ]);
    // The old look's frames are unchanged.
    expect(frames(raw, "stage")).toHaveLength(6);
    expect(frames(raw, "done")).toEqual([{ count: 1 }]);
    const [question, answer] = await loadMessages(THREAD);
    expect(question!.run!.steps.map((s) => s.status)).toEqual(["done", "done", "done"]);
    expect(question!.run!.ended).toBe("done");
    expect(answer!.steps!.map((s) => s.words)).toEqual(["Got the video", "Worked out why it worked", "Reworked it for your audience"]);
  });

  it("the post and the decode's frames reach the steps: the chip on get, the strip on decode, and the line built on the post", async () => {
    const FRAME = (idx: number) => ({ kind: "frame" as const, image: `https://proj.supabase.co/sign/filmstrips/bp/scrub/${idx}.jpg?token=t`, idx });
    (runRemixPipeline as Mock).mockImplementation(
      async ({ onStage, onEvidence, onFrames }: { onStage?: Stage; onEvidence?: (e: unknown) => void; onFrames?: (stage: string, f: unknown) => void }) => {
        onStage?.("Resolving", "active");
        onEvidence?.({ headline: "Reworking this video", items: [{ kind: "video", label: "maker", image: "https://p16.tiktokcdn-us.com/c.jpeg", metric: "6.2M views" }] });
        onStage?.("Resolving", "done");
        onStage?.("Decoding", "active");
        onFrames?.("Decoding", { items: [], slots: 6 });
        onFrames?.("Decoding", { items: [FRAME(0), FRAME(1)], slots: 6 });
        onStage?.("Decoding", "done");
        onStage?.("Adapting", "active");
        onStage?.("Adapting", "done");
        return { blocks: [card()], warnings: [], blueprint: null };
      },
    );
    await userTurn({ text: LINK, skill: "remix" });

    const raw = await remix();

    const decodeFrames = frames(raw, "run-step").filter((s) => s.id === "decode");
    expect(decodeFrames.map((s) => s.evidence)).toEqual([
      undefined,
      { slots: 6 },
      { items: [FRAME(0), FRAME(1)], slots: 6 },
      { items: [FRAME(0), FRAME(1)] },
    ]);
    // The old look's evidence frames: only the post, as before.
    expect(frames(raw, "evidence")).toHaveLength(1);
    const [question, answer] = await loadMessages(THREAD);
    expect(question!.run!.steps[0]!.evidence?.source?.handle).toBe("maker");
    expect(question!.run!.steps[1]!.evidence).toEqual({ items: [FRAME(0), FRAME(1)] });
    expect(stepsSummary(answer!.steps!)).toBe("Built on @maker · 3 steps");
  });

  it("a run that makes no card and sends no error: the last step is crossed in its working words, the question's run ends failed", async () => {
    (runRemixPipeline as Mock).mockImplementation(runner("no_cards"));
    await userTurn({ text: LINK, skill: "remix" });

    const raw = await remix();

    expect(frames(raw, "run-step").at(-1)).toMatchObject({ id: "adapt", status: "failed", words: "Reworking it for your audience" });
    expect(frames(raw, "error")).toEqual([]);
    expect(frames(raw, "done")).toEqual([{ count: 0 }]);
    const rows = await loadMessages(THREAD);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.run!.ended).toBe("failed");
  });
});

describe("POST /api/tools/remix/run — a failed run's Retry keeps its steps on the same question", () => {
  it("failed remix question → Retry → the same row gets a new start, no `ended`, and the Retry's steps land on it, ending `done`", async () => {
    // The send: the question, named for its run; the run fails at the resolve.
    (runRemixPipeline as Mock).mockImplementation(runner("resolve_failed"));
    await userTurn({ text: LINK, skill: "remix" });
    const [stored] = await loadMessages(THREAD);
    const failedRaw = await remix();
    expect(frames(failedRaw, "run-step").at(-1)).toMatchObject({ id: "get", status: "failed" });
    const [failed] = await loadMessages(THREAD);
    expect(failed!.run).toMatchObject({ startedAt: stored!.run!.startedAt, ended: "failed" });

    // Retry: the composer restarts the stored question's run, then replays the request.
    await new Promise((r) => setTimeout(r, 5));
    (runRemixPipeline as Mock).mockImplementation(runner("cards"));
    await userTurn({ text: LINK, skill: "remix", retry: true });
    await remix();

    const rows = await loadMessages(THREAD);
    expect(rows.map((r) => r.role)).toEqual(["user", "assistant"]);
    const [question, answer] = rows;
    expect(question!.id).toBe(stored!.id);
    expect(Date.parse(question!.run!.startedAt)).toBeGreaterThan(Date.parse(stored!.run!.startedAt));
    expect(question!.run!.ended).toBe("done");
    expect(question!.run!.steps.map((s) => [s.id, s.status])).toEqual([
      ["get", "done"],
      ["decode", "done"],
      ["adapt", "done"],
    ]);
    expect(answer!.steps).toHaveLength(3);
  });
});
