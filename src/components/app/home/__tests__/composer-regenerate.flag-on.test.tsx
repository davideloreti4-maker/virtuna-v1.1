/** @vitest-environment happy-dom */
/**
 * Try again, Edit and the version arrows on the last turn, under the new look (spec
 * 2026-12-07-chat-regenerate-edit §6.3–§6.6).
 *
 * A replacement is a chat send naming the version it replaces: the turn re-runs in place (the old version
 * not drawn while the new one streams, the question once), and comes back from history with every version
 * once its run folds or its Stop's row is read. A flip of the last turn's arrows is drawn at once, saved once
 * flips settle, and named by the next send.
 *
 * The real composer and its real stream hooks. Stand-ins only for the network (`fetch`, answered with SSE
 * bodies the test writes), the router and the storage client.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderWithClient } from "@/test/render-with-client";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("@/lib/flags/ambient-v2", () => ({ AMBIENT_V2_ENABLED: true }));
vi.mock("@/lib/flags/concept-v8", () => ({ CONCEPT_V8_ENABLED: true }));

vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  usePathname: () => "/home",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({ error: null }) }) },
  }),
}));

import { Composer } from "../composer";
import { forgetResumesSent } from "@/lib/thread-next/resumes-sent";

// ── the network ──────────────────────────────────────────────────────────────
type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];
/** Stop's call to the server (`/api/tools/chat/stop`), kept apart so a path's count is its runs. */
let stops: Call[] = [];
/** How a stream path answers, by path; a path with none set ends at once with no frames. */
let streams: Record<string, (signal: AbortSignal | null | undefined, n: number) => Response> = {};
let threadFixture: unknown;
let audiencesFixture: unknown = { audiences: [] };

const at = "2026-11-21T00:00:00.000Z";
const msg = (id: string, role: "user" | "assistant", text: string) => ({
  id,
  thread_id: "t1",
  role,
  blocks: [{ type: "markdown", props: { text } }],
  created_at: at,
});
/** One settled exchange: the open thread, so the field is docked under it. */
const historyThread = () => ({ threadId: "t1", messages: [msg("u1", "user", "first ask"), msg("m1", "assistant", "First answer.")], simSeals: {} });

/** An SSE body of these frames (after `delayMs`); held open until the request aborts, or closed after them. */
function sse(signal: AbortSignal | null | undefined, frames: Array<[string, unknown]>, hold: boolean, delayMs = 0): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      for (const [event, data] of frames) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      if (!hold) {
        controller.close();
        return;
      }
      signal?.addEventListener("abort", () => controller.error(new DOMException("The operation was aborted.", "AbortError")));
    },
  });
  return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
}
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

beforeEach(() => {
  cleanup();
  forgetResumesSent();
  calls = [];
  stops = [];
  streams = {};
  threadFixture = historyThread();
  audiencesFixture = { audiences: [] };
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/api/tools/chat/stop")) {
      stops.push({ url, init });
      return { ok: true, status: 204, json: async () => ({}) } as unknown as Response;
    }
    calls.push({ url, init });
    const entry = Object.entries(streams).find(([path]) => url.includes(path));
    if (entry) return entry[1](init?.signal, calls.filter((c) => c.url.includes(entry[0])).length);
    if (url.includes("/api/tools/")) return sse(init?.signal, [], false);
    if (url.includes("/api/threads/open")) return json(threadFixture);
    if (url.includes("/api/threads/new")) return json({ threadId: "t-new" });
    if (url.includes("/api/audiences")) return json(audiencesFixture);
    if (url.includes("/api/tracked-accounts")) return json({ accounts: [] });
    if (url.includes("/api/saved")) return json({ items: [] });
    if (url.includes("/api/surfaces/drops")) return json({ drops: [] });
    return json({});
  }) as typeof fetch;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => "blob:test/1");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const requests = (path: string) => calls.filter((c) => c.url.includes(path));
const bodyOf = (c: Call) => JSON.parse(String(c.init?.body ?? "{}")) as Record<string, unknown>;
const field = () => screen.getByTestId("thread-field");
const inField = () => within(field());
const text = () => inField().getByRole("textbox") as HTMLTextAreaElement;
const send = () => field().querySelector('button[type="submit"]') as HTMLButtonElement;
const evidenceInput = () => document.querySelector('input[type="file"][accept*=".txt"]') as HTMLInputElement;
const threadText = () => screen.getByTestId("composer-thread-region").textContent ?? "";
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });

async function renderComposer() {
  renderWithClient(<Composer />);
  await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.queryByText("Opening thread…")).toBeNull());
  await screen.findByTestId("next-field-dock");
}

// ── turns with versions ──────────────────────────────────────────────────────
const q = (id: string, words: string, replaces?: string) => ({
  id,
  thread_id: "t1",
  role: "user",
  blocks: [{ type: "markdown", props: replaces ? { text: words, replaces } : { text: words } }],
  created_at: at,
});
const a = (id: string, words: string) => ({ id, thread_id: "t1", role: "assistant", blocks: [{ type: "markdown", props: { text: words } }], created_at: at });
const ASK = "best time to post?";
/** One finished turn. */
const oneVersion = () => ({ threadId: "t1", messages: [q("q1", ASK), a("a1", "Evenings.")], simSeals: {} });
/** The turn after a Try again, as the open route sends it: the current question carries every version. */
const twoVersions = (current: 0 | 1 = 1) => {
  const v1 = [q("q1", ASK), a("a1", "Evenings.")];
  const v2 = [q("q2", ASK, "q1"), a("a2", "Mornings.")];
  const cur = current === 1 ? v2 : v1;
  return { threadId: "t1", messages: [{ ...cur[0]!, versions: { current, members: [v1, v2] } }, cur[1]!], simSeals: {} };
};
/** A stream the test drives frame by frame. */
function liveStream() {
  const encoder = new TextEncoder();
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (ctl = c) });
  return {
    response: { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response,
    send: (event: string, data: unknown) => ctl.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)),
    close: () => ctl.close(),
  };
}
const answerCount = (words: string) => threadText().split(words).length - 1;

describe("Try again on the last answer (chat regenerate and edit §6.3, §6.6)", () => {
  it("re-runs the turn in place: the old answer hidden while the new one streams, the question once; after the fold, 2 / 2", async () => {
    threadFixture = oneVersion();
    const s = liveStream();
    streams["/api/tools/chat"] = () => s.response;
    await renderComposer();
    await screen.findByText("Evenings.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    expect(bodyOf(requests("/api/tools/chat")[0]!)).toEqual({ ask: ASK, platform: "tiktok", turnId: expect.any(String), replaces: "q1" });
    await act(async () => s.send("token", { delta: "Mornings." }));
    await waitFor(() => expect(threadText()).toContain("Mornings."));
    expect(answerCount("Evenings.")).toBe(0);
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(screen.getByText("2 / 2")).toBeInTheDocument();
    // The live turn's arrows: n / n, both disabled (§6.6).
    expect(screen.getByRole("button", { name: "Previous version" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next version" })).toBeDisabled();

    threadFixture = twoVersions();
    await act(async () => {
      s.send("done", {});
      s.close();
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Previous version" })).toBeEnabled());
    expect(answerCount("Mornings.")).toBe(1);
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
  });

  it("a replacement the route refuses (409) is quiet: no error, the thread is read again", async () => {
    threadFixture = oneVersion();
    streams["/api/tools/chat"] = () => ({ ok: false, status: 409, json: async () => ({ error: "nothing to replace" }) }) as unknown as Response;
    await renderComposer();
    await screen.findByText("Evenings.");
    const reads = requests("/api/threads/open").length;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(reads));
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(answerCount("Evenings.")).toBe(1);
  });

  it("Stop during a replacement: once a read brings the row its Stop saved, the stopped version is drawn once, in place", async () => {
    threadFixture = oneVersion();
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: "Morn" }]], true);
    await renderComposer();
    await screen.findByText("Evenings.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(threadText()).toContain("Morn"));
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
    await waitFor(() => expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull());
    await settle();
    const turnId = bodyOf(requests("/api/tools/chat")[0]!).turnId as string;
    // The route's rows for the stopped version: its question, its words, its Stop (named by its turn id), and
    // the row of the read that brings them (an evidence drop, which reads the thread without a chat send).
    const v1 = [q("q1", ASK), a("a1", "Evenings.")];
    const v2 = [
      q("q2", ASK, "q1"),
      a("a2", "Morn"),
      { id: "s2", thread_id: "t1", role: "assistant", blocks: [{ type: "turn-status", props: { status: "stopped", turnId } }], created_at: at },
    ];
    threadFixture = {
      threadId: "t1",
      messages: [{ ...v2[0]!, versions: { current: 1, members: [v1, v2] } }, v2[1]!, v2[2]!, a("m9", "Read your chat.")],
      simSeals: {},
    };
    fireEvent.change(evidenceInput(), { target: { files: [new File(["me: hi"], "chat.txt", { type: "text/plain" })] } });
    fireEvent.click(send());
    expect(await screen.findByText("Read your chat.")).toBeInTheDocument();
    await settle();

    // In history now (its Stop's row): the live turn gave way, the turn shows its stopped version once.
    expect(screen.getByText("Stopped")).toBeInTheDocument();
    expect(answerCount("Morn")).toBe(1);
    expect(answerCount("Evenings.")).toBe(0);
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
  });

  it("a question typed under a stopped replacement names no version: the stopped one, stored newest, stays current", async () => {
    // Showing version 2 of 2. Its Try again stores version 3; the Stop leaves it live, unread, so the turns
    // still show version 2. Naming it (`chosen`) would make version 2 current under the new question.
    threadFixture = twoVersions(1);
    streams["/api/tools/chat"] = (signal, n) =>
      n === 1 ? sse(signal, [["token", { delta: "Noon" }]], true) : sse(signal, [["token", { delta: "Weekends too." }], ["done", {}]], false);
    await renderComposer();
    await screen.findByText("Mornings.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(threadText()).toContain("Noon"));
    expect(bodyOf(requests("/api/tools/chat")[0]!)).toMatchObject({ replaces: "q2" });
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
    await waitFor(() => expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull());
    await settle();

    fireEvent.change(text(), { target: { value: "and on weekends?" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(2));
    const body = bodyOf(requests("/api/tools/chat")[1]!);
    expect(body).toMatchObject({ ask: "and on weekends?" });
    expect(body).not.toHaveProperty("chosen");
    expect(body).not.toHaveProperty("replaces");
  });

  it("a replacement that never reached the route leaves the flip it cancelled to the next send", async () => {
    threadFixture = twoVersions(1);
    // Refused after a beat, as over a network: the run is seen running, then fails with its tail in the live
    // slot (an instant refusal is never drawn as a run).
    const refusedLate = () =>
      new Promise((r) => setTimeout(() => r({ ok: false, status: 500, json: async () => ({ error: "boom" }) }), 30)) as unknown as Response;
    streams["/api/tools/chat"] = (signal, n) =>
      n === 1 ? refusedLate() : sse(signal, [["token", { delta: "Weekends too." }], ["done", {}]], false);
    await renderComposer();
    await screen.findByText("Mornings.");
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(await screen.findByText("Evenings.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    // The failed replacement holds the live slot: the version it replaced is not drawn.
    await waitFor(() => expect(answerCount("Evenings.")).toBe(0));
    await waitFor(() => expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull());
    await settle();
    expect(answerCount("Evenings.")).toBe(0);

    fireEvent.change(text(), { target: { value: "and on weekends?" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(2));
    expect(bodyOf(requests("/api/tools/chat")[1]!)).toMatchObject({ ask: "and on weekends?", chosen: "q1" });
    expect(requests("/api/threads/t1/turn-choice")).toHaveLength(0);
  });
});

// final review 2026-12-08 (ledger item 64): the cut-off arm of a replacement, continued from the live turn.
describe("a cut-off Try again, continued", () => {
  it("Retry the rest from the live turn resumes the cut-off turn and replaces nothing; after the read the turn is drawn once", async () => {
    const PART = "Mornings, and";
    const REST = "weekends too.";
    threadFixture = oneVersion();
    streams["/api/tools/chat"] = (signal, n) =>
      n === 1
        ? sse(signal, [["token", { delta: PART }], ["error", { message: "The answer was cut off.", resumable: true }]], false)
        : sse(signal, [["token", { delta: REST }]], true);
    await renderComposer();
    await screen.findByText("Evenings.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("The answer was cut off.")).toBeInTheDocument();
    await settle();
    const first = bodyOf(requests("/api/tools/chat")[0]!);
    expect(first).toMatchObject({ replaces: "q1" });
    // The live turn holds it (the read after the cut-off did not name it yet).
    expect(answerCount("Evenings.")).toBe(0);
    expect(answerCount(PART)).toBe(1);

    // What the route stored: the new version, its words, its cut-off row, the current one.
    const v1 = [q("q1", ASK), a("a1", "Evenings.")];
    const v2 = [
      q("q2", ASK, "q1"),
      a("a2", PART),
      { id: "s2", thread_id: "t1", role: "assistant", blocks: [{ type: "turn-status", props: { status: "cut-off", turnId: first.turnId } }], created_at: at },
    ];
    threadFixture = { threadId: "t1", messages: [{ ...v2[0]!, versions: { current: 1, members: [v1, v2] } }, v2[1]!, v2[2]!], simSeals: {} };
    fireEvent.click(screen.getByRole("button", { name: "Retry the rest" }));
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(2));
    expect(bodyOf(requests("/api/tools/chat")[1]!)).toEqual({ ask: ASK, platform: "tiktok", turnId: expect.any(String), resumeOf: first.turnId });

    await waitFor(() => expect(threadText()).toContain(REST));
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(answerCount(PART)).toBe(1);
    expect(answerCount("Evenings.")).toBe(0);
    expect(screen.getAllByText("The answer was cut off.")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });
});

describe("Edit the last question (§6.4)", () => {
  it("the new words are posted with `replaces` and no skill", async () => {
    threadFixture = oneVersion();
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: "Saturdays." }], ["done", {}]], false);
    await renderComposer();
    await screen.findByText("Evenings.");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Edit your message" }), { target: { value: "best time on weekends?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    expect(bodyOf(requests("/api/tools/chat")[0]!)).toEqual({ ask: "best time on weekends?", platform: "tiktok", turnId: expect.any(String), replaces: "q1" });
  });
});

describe("the arrows on the last turn (§6.5)", () => {
  it("a flip is drawn at once, saved once it settles, and the next send carries it", async () => {
    threadFixture = twoVersions(1);
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: "Weekends too." }], ["done", {}]], false);
    await renderComposer();
    await screen.findByText("Mornings.");
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(await screen.findByText("Evenings.")).toBeInTheDocument();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    await waitFor(() => expect(requests("/api/threads/t1/turn-choice")).toHaveLength(1), { timeout: 2000 });
    expect(bodyOf(requests("/api/threads/t1/turn-choice")[0]!)).toEqual({ chosen: "q1", newest: "q2" });

    fireEvent.change(text(), { target: { value: "and on weekends?" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    expect(bodyOf(requests("/api/tools/chat")[0]!)).toMatchObject({ ask: "and on weekends?", chosen: "q1" });
  });

  // final review 2026-12-08 (I1): the flip is saved before anything the send stores, so a row the send writes
  // with no question of its own lands in the version on screen.
  it("a flip followed within 600 ms by a field send is saved before the send's request", async () => {
    threadFixture = twoVersions(1);
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: "Weekends too." }], ["done", {}]], false);
    await renderComposer();
    await screen.findByText("Mornings.");
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(await screen.findByText("Evenings.")).toBeInTheDocument();
    expect(requests("/api/threads/t1/turn-choice")).toHaveLength(0);

    fireEvent.change(text(), { target: { value: "and on weekends?" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    expect(requests("/api/threads/t1/turn-choice")).toHaveLength(1);
    expect(bodyOf(requests("/api/threads/t1/turn-choice")[0]!)).toEqual({ chosen: "q1", newest: "q2" });
    const at = (path: string) => calls.findIndex((c) => c.url.includes(path));
    expect(at("/api/threads/t1/turn-choice")).toBeLessThan(at("/api/tools/chat"));
    // Saved once: the settle timer does not send it again.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 800));
    });
    expect(requests("/api/threads/t1/turn-choice")).toHaveLength(1);
  });

  it("a flip followed within 600 ms by an evidence read is saved before the read's request", async () => {
    threadFixture = twoVersions(1);
    await renderComposer();
    await screen.findByText("Mornings.");
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(await screen.findByText("Evenings.")).toBeInTheDocument();
    fireEvent.change(evidenceInput(), { target: { files: [new File(["me: hi"], "chat.txt", { type: "text/plain" })] } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/profile")).toHaveLength(1));
    const at = (path: string) => calls.findIndex((c) => c.url.includes(path));
    expect(at("/api/threads/t1/turn-choice")).toBeGreaterThanOrEqual(0);
    expect(at("/api/threads/t1/turn-choice")).toBeLessThan(at("/api/tools/profile"));
  });

  // #680 follow-up: the flip names the newest version the screen held (not the one shown, not the one chosen),
  // so the route can refuse it once a newer version is stored.
  it("a flip names the turn's newest version as the screen holds it", async () => {
    const v1 = [q("q1", ASK), a("a1", "Evenings.")];
    const v2 = [q("q2", ASK, "q1"), a("a2", "Mornings.")];
    const v3 = [q("q3", ASK, "q1"), a("a3", "Noon.")];
    threadFixture = { threadId: "t1", messages: [{ ...v2[0]!, versions: { current: 1, members: [v1, v2, v3] } }, v2[1]!], simSeals: {} };
    await renderComposer();
    await screen.findByText("Mornings.");
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(await screen.findByText("Evenings.")).toBeInTheDocument();
    await waitFor(() => expect(requests("/api/threads/t1/turn-choice")).toHaveLength(1), { timeout: 2000 });
    expect(bodyOf(requests("/api/threads/t1/turn-choice")[0]!)).toEqual({ chosen: "q1", newest: "q3" });
  });

  it("the arrows are disabled while the field's own run is out (an evidence read)", async () => {
    threadFixture = twoVersions(1);
    let answer!: () => void;
    streams["/api/tools/profile"] = () =>
      new Promise((r) => void (answer = () => r(json({})))) as unknown as Response;
    await renderComposer();
    await screen.findByText("Mornings.");
    expect(screen.getByRole("button", { name: "Previous version" })).toBeEnabled();
    fireEvent.change(evidenceInput(), { target: { files: [new File(["me: hi"], "chat.txt", { type: "text/plain" })] } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/profile")).toHaveLength(1));
    expect(screen.getByRole("button", { name: "Previous version" })).toBeDisabled();
    await act(async () => answer());
    await waitFor(() => expect(screen.getByRole("button", { name: "Previous version" })).toBeEnabled());
  });

  it("a Try again sent while a flip still settles drops the flip: its own version becomes current, nothing saves the older one after it", async () => {
    threadFixture = twoVersions(1);
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: "Noon." }]], true);
    await renderComposer();
    await screen.findByText("Mornings.");
    fireEvent.click(screen.getByRole("button", { name: "Previous version" }));
    expect(await screen.findByText("Evenings.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    expect(bodyOf(requests("/api/tools/chat")[0]!)).toMatchObject({ replaces: "q1", chosen: "q1" });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 800));
    });
    expect(requests("/api/threads/t1/turn-choice")).toHaveLength(0);
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });
});

// final review 2026-12-08 (M3): no fold reads the thread for a stopped or cut-off run, so the composer reads it
// itself; once a read names the turn, the turn is in history and offers Try again (§7).
describe("a stopped or cut-off answer is read into history and offers Try again", () => {
  const NEXT_ASK = "and on weekends?";
  const turnStatusRow = (id: string, status: string, turnId: string) => ({
    id, thread_id: "t1", role: "assistant", blocks: [{ type: "turn-status", props: { status, turnId } }], created_at: at,
  });
  /** The thread as the route saved the run that ended early: its question, its words, its status row. */
  const withEndedTurn = (status: "stopped" | "cut-off", turnId: string, words: string) => ({
    threadId: "t1",
    messages: [...oneVersion().messages, q("q2", NEXT_ASK), a("a2", words), turnStatusRow("s2", status, turnId)],
    simSeals: {},
  });
  const chatTurnId = () => bodyOf(requests("/api/tools/chat")[0]!).turnId as string;

  it("a stopped chat turn: the read that brings its Stop's row hands it to history, drawn once, with Try again", async () => {
    threadFixture = oneVersion();
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: "Saturday mornings" }]], true);
    await renderComposer();
    await screen.findByText("Evenings.");
    fireEvent.change(text(), { target: { value: NEXT_ASK } });
    fireEvent.click(send());
    await waitFor(() => expect(threadText()).toContain("Saturday mornings"));
    // The route saves the turn as stopped once it hears the Stop.
    threadFixture = withEndedTurn("stopped", chatTurnId(), "Saturday mornings");
    const reads = requests("/api/threads/open").length;
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(reads));

    expect(await screen.findByText("Stopped")).toBeInTheDocument();
    await settle();
    expect(answerCount("Saturday mornings")).toBe(1);
    expect(screen.getAllByText(NEXT_ASK, { selector: "p" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(1);
  });

  it("a Stop whose rows land after the first read: read again until they are in", async () => {
    threadFixture = oneVersion();
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: "Saturday mornings" }]], true);
    await renderComposer();
    await screen.findByText("Evenings.");
    fireEvent.change(text(), { target: { value: NEXT_ASK } });
    fireEvent.click(send());
    await waitFor(() => expect(threadText()).toContain("Saturday mornings"));
    const reads = requests("/api/threads/open").length;
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
    await waitFor(() => expect(requests("/api/threads/open").length).toBe(reads + 1));
    await settle();
    // The first read held only the earlier turn: nothing handed over, the stopped words stay live.
    expect(screen.queryByText("Stopped")).toBeNull();
    expect(answerCount("Saturday mornings")).toBe(1);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();

    threadFixture = withEndedTurn("stopped", chatTurnId(), "Saturday mornings");
    expect(await screen.findByText("Stopped", undefined, { timeout: 2500 })).toBeInTheDocument();
    await settle();
    expect(requests("/api/threads/open").length).toBe(reads + 2);
    expect(answerCount("Saturday mornings")).toBe(1);
    expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(1);
  });

  it("a cut-off chat turn: the read hands it to history, drawn once, with Retry the rest and Try again", async () => {
    threadFixture = oneVersion();
    streams["/api/tools/chat"] = (signal) => {
      // The route saves the turn as cut off before it sends the line.
      threadFixture = withEndedTurn("cut-off", bodyOf(calls.at(-1)!).turnId as string, "Saturday mornings, and");
      return sse(signal, [["token", { delta: "Saturday mornings, and" }], ["error", { message: "The answer was cut off.", resumable: true }]], false);
    };
    await renderComposer();
    await screen.findByText("Evenings.");
    fireEvent.change(text(), { target: { value: NEXT_ASK } });
    fireEvent.click(send());
    // The live line gives way to history's once the read lands: wait for history's, not a node that goes.
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(1));
    await settle();
    expect(answerCount("Saturday mornings, and")).toBe(1);
    expect(screen.getAllByText("The answer was cut off.")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Retry the rest" })).toHaveLength(1);
    expect(screen.getAllByText(NEXT_ASK, { selector: "p" })).toHaveLength(1);
  });
});
