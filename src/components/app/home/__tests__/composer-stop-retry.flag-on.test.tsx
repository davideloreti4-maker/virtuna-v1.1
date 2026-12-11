/** @vitest-environment happy-dom */
/**
 * Stop and Retry on the live turn, under the new look.
 *
 * Stop: pressing Stop while the run is still "Thinking" (no word, stage or card yet) took the
 * creator's own message off the screen. The live turn is the only thing that draws that message,
 * and a stream with nothing in it no longer counted as a run. A stopped run is still a run: its
 * message stays, as it does for a run stopped mid-answer. A run that starts after it replaces it.
 *
 * Retry: a failed turn's Retry sent an empty ask (`start("", platform)`): a different run, with no
 * intent, and for a remix no link at all. It now sends the request the failed run sent.
 *
 * The real composer and its real stream hooks. Stand-ins only for the network (`fetch`, answered
 * with SSE bodies the test writes), the router and the storage client.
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
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({ error: null }) }) },
  }),
}));

import { Composer } from "../composer";
import { useBoardStore } from "@/stores/board-store";
import { forgetRunsEndedHere, runEndedHere } from "@/lib/thread-next/runs-ended-here";
import { forgetLeftRuns, leaveRun } from "@/lib/thread-next/left-runs";
import type { RunStep } from "@/lib/tools/run-steps";
import { forgetResumesSent } from "@/lib/thread-next/resumes-sent";
import { StrictMode } from "react";
import { ACCOUNT_READ_FULL, IDEAS_4, hook, md, profileRead, runHeader, video } from "@/components/thread-next/__tests__/fixtures/answers";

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
const refused = () => ({ ok: false, status: 500, json: async () => ({ error: "boom" }) }) as unknown as Response;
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
// Picking a skill as main's composer does (rebuild 2026-11-26: no pills), the helpers of
// composer-next-field.flag-on.test.tsx: Skills, then its row in the menu; the picked tag names it.
/** The picked skill's name as the tag names it ("Hooks", "Account"), or null in chat. */
const picked = () =>
  field().querySelector('[data-part="picked-skill"]')?.querySelector("button[data-field-skills]")?.getAttribute("aria-label") ?? null;
/** Opens the skill menu from the field and returns it. */
const openSkills = async () => {
  fireEvent.click(field().querySelector<HTMLButtonElement>("button[data-field-skills]")!);
  return screen.findByRole("dialog", { name: "Skills" });
};
/** Picks a skill: Skills, then its row in the menu (the menu closes). */
const pickSkill = async (name: string | RegExp) => {
  const menu = await openSkills();
  fireEvent.click(within(menu).getByRole("button", { name }));
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Skills" })).toBeNull());
};
/** Picks a skill unless it is already the picked one. */
const ensurePicked = async (name: string) => {
  await waitFor(() => expect(field().querySelector("button[data-field-skills]")).not.toBeNull());
  if (picked() !== name) await pickSkill(name);
  expect(picked()).toBe(name);
};
/** The creator's message in its bubble (a new chat's header also shows it, as the chat's name). */
const bubble = (t: string) => screen.getByText(t, { selector: "p" });
const threadText = () => screen.getByTestId("composer-thread-region").textContent ?? "";
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });

async function renderComposer() {
  renderWithClient(<Composer />);
  await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.queryByText("Opening thread…")).toBeNull());
  await screen.findByTestId("next-field-dock");
}

/** Send `ask` (with `skill`'s pill, or chat), wait for Stop, press it, wait for it to go. */
async function sendAndStop(ask: string, skill?: string) {
  if (skill) await ensurePicked(skill);
  fireEvent.change(text(), { target: { value: ask } });
  fireEvent.click(send());
  const stop = await waitFor(() => inField().getByRole("button", { name: "Stop the run" }));
  // Still "Thinking": nothing has arrived.
  expect(bubble(ask)).toBeInTheDocument();
  fireEvent.click(stop);
  await waitFor(() => expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull());
  await settle();
}

describe("Stop while the run is still thinking", () => {
  it("a chat ask: the creator's message stays, with no wait line, no error and no empty answer", async () => {
    streams["/api/tools/chat"] = (signal) => sse(signal, [], true);
    await renderComposer();
    await sendAndStop("what should I post this week?");

    expect(requests("/api/tools/chat")[0]!.init?.signal?.aborted).toBe(true);
    expect(screen.getByText("what should I post this week?")).toBeInTheDocument();
    expect(screen.queryByText("Thinking")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    // The earlier exchange is untouched, and the field is back to rest: send, not Stop.
    expect(screen.getByText("First answer.")).toBeInTheDocument();
    expect(send()).toHaveAttribute("aria-label", "Send message");
  });

  it("a hooks ask: the creator's message stays", async () => {
    streams["/api/tools/hooks"] = (signal) => sse(signal, [], true);
    await renderComposer();
    await sendAndStop("gym myths", "Hooks");

    expect(screen.getByText("gym myths")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("the next run replaces it: once that run is in the thread, its ask shows once", async () => {
    streams["/api/tools/chat"] = (signal) => sse(signal, [], true);
    // The hooks run finishes and closes; the thread then holds its ask and its answer. Its answer
    // comes after a beat, as over a network: the run is seen running before it ends.
    streams["/api/tools/hooks"] = (signal) => {
      threadFixture = {
        ...historyThread(),
        messages: [...historyThread().messages, msg("u2", "user", "meal prep"), msg("m2", "assistant", "Three hooks.")],
      };
      return sse(signal, [["stage", { name: "Ran your audience", status: "done" }], ["done", {}]], false, 30);
    };
    await renderComposer();
    await sendAndStop("what should I post this week?");

    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    expect(await screen.findByText("Three hooks.")).toBeInTheDocument();
    await settle();

    expect(screen.getAllByText("meal prep")).toHaveLength(1);
  });
});

describe("in a new chat (no history), the stopped or failed first run is the thread", () => {
  // The page takes the thread layout from `onThreadChange`. Drawing the live turn while the page
  // still has the Home layout grew the page without end in the app (the thread's room under the
  // sent turn is sized from a container that grows with it).
  async function renderNewChat() {
    threadFixture = { threadId: "t1", messages: [] };
    const onThreadChange = vi.fn();
    renderWithClient(<Composer onThreadChange={onThreadChange} />);
    await screen.findByTestId("home-next");
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(0));
    await settle();
    expect(onThreadChange).toHaveBeenLastCalledWith(false);
    return onThreadChange;
  }

  it("Stop before any word: the thread layout stays, with the creator's message", async () => {
    streams["/api/tools/chat"] = (signal) => sse(signal, [], true);
    const onThreadChange = await renderNewChat();
    await sendAndStop("what time of day should I post on tiktok?");

    expect(onThreadChange).toHaveBeenLastCalledWith(true);
    expect(bubble("what time of day should I post on tiktok?")).toBeInTheDocument();
    expect(screen.queryByTestId("home-next")).toBeNull();
  });

  it("a first run that fails: the thread layout stays, with the message and its Retry", async () => {
    streams["/api/tools/chat"] = () => refused();
    const onThreadChange = await renderNewChat();
    fireEvent.change(text(), { target: { value: "what time of day should I post on tiktok?" } });
    fireEvent.click(send());
    expect(await screen.findByRole("button", { name: /retry/i })).toBeInTheDocument();
    await settle();

    expect(onThreadChange).toHaveBeenLastCalledWith(true);
    expect(bubble("what time of day should I post on tiktok?")).toBeInTheDocument();
  });
});

describe("Retry on a failed run sends the request the run sent", () => {
  it("hooks: the same ask, platform and intent", async () => {
    const id = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
    audiencesFixture = {
      audiences: [
        { id, name: "@dij.arc", mode: "socials", is_general: false, is_preset: false, platform: "tiktok", goal_label: null, goal_intent: "sell", personas: [], source_account_id: "acct-1" },
      ],
      lastAudienceId: id,
    };
    streams["/api/tools/hooks"] = (signal, n) => (n === 1 ? refused() : sse(signal, [], true));
    await renderComposer();
    await waitFor(() => expect(requests("/api/audiences").length).toBeGreaterThan(0));
    await settle();

    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    fireEvent.click(await screen.findByRole("button", { name: /retry/i }));

    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(2));
    const [first, again] = requests("/api/tools/hooks").map(bodyOf);
    expect(first).toEqual({ ask: "meal prep", platform: "tiktok", intent: "sell" });
    expect(again).toEqual(first);
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });

  it("remix: the same link", async () => {
    streams["/api/tools/remix/run"] = (signal, n) => (n === 1 ? refused() : sse(signal, [], true));
    await renderComposer();
    await ensurePicked("Remix");
    fireEvent.change(text(), { target: { value: "https://www.tiktok.com/@a/video/123" } });
    fireEvent.click(send());
    fireEvent.click(await screen.findByRole("button", { name: /retry/i }));

    await waitFor(() => expect(requests("/api/tools/remix/run")).toHaveLength(2));
    const [first, again] = requests("/api/tools/remix/run").map(bodyOf);
    expect(first!.url).toBe("https://www.tiktok.com/@a/video/123");
    expect(again).toEqual(first);
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });

  // The question a remix or explore send stored names its run (spec 2026-12-07 §3.3b). Its Retry stores
  // no new question: it starts the stored one's run again (`retry`), before the request goes out again,
  // so the Retry's steps are kept on that question and a reload waits on the Retry (plan decision 8).
  it.each([
    ["remix", "Remix", "/api/tools/remix/run", "https://www.tiktok.com/@a/video/123"],
    ["explore", /^Explore/, "/api/tools/explore", "app promo"],
  ] as const)("%s: the Retry starts the stored question's run again (its words, its skill, `retry`), then sends the request", async (skill, pick, route, ask) => {
    streams[route] = (signal, n) => (n === 1 ? refused() : sse(signal, [], true));
    await renderComposer();
    if (typeof pick === "string") await ensurePicked(pick);
    else await pickSkill(pick);
    fireEvent.change(text(), { target: { value: ask } });
    fireEvent.click(send());
    fireEvent.click(await screen.findByRole("button", { name: /retry/i }));

    await waitFor(() => expect(requests(route)).toHaveLength(2));
    expect(requests("/api/threads/user-turn").map(bodyOf)).toEqual([
      { text: ask, skill },
      { text: ask, skill, retry: true },
    ]);
    const order = (c: Call) => calls.indexOf(c);
    expect(order(requests("/api/threads/user-turn")[1]!)).toBeLessThan(order(requests(route)[1]!));
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });

  it("explore run from its own Search (no question stored): its Retry restarts no question, not even an earlier one", async () => {
    streams["/api/tools/explore"] = (signal, n) => (n <= 2 ? refused() : sse(signal, [], true));
    await renderComposer();
    await pickSkill(/^Explore/);
    // A field send stores its question; it fails.
    fireEvent.change(text(), { target: { value: "app promo" } });
    fireEvent.click(send());
    await screen.findByRole("button", { name: /retry/i });
    // Then a run from Explore's own Search, which stores none; it fails too, and is retried.
    if (!/^Explore/.test(picked() ?? "")) await pickSkill(/^Explore/);
    fireEvent.click(await screen.findByRole("button", { name: "Search" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Run Explore" }).find((b) => b.getAttribute("type") !== "submit")!);
    await waitFor(() => expect(requests("/api/tools/explore")).toHaveLength(2));
    fireEvent.click(await screen.findByRole("button", { name: /retry/i }));

    await waitFor(() => expect(requests("/api/tools/explore")).toHaveLength(3));
    expect(requests("/api/threads/user-turn").map(bodyOf)).toEqual([{ text: "app promo", skill: "explore" }]);
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });

  it("chat: the same ask (Retry used to send nothing)", async () => {
    streams["/api/tools/chat"] = (signal, n) => (n === 1 ? refused() : sse(signal, [], true));
    await renderComposer();
    fireEvent.change(text(), { target: { value: "what should I post this week?" } });
    fireEvent.click(send());
    fireEvent.click(await screen.findByRole("button", { name: /retry/i }));

    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(2));
    const [first, again] = requests("/api/tools/chat").map(bodyOf);
    expect(first!.ask).toBe("what should I post this week?");
    // The same request, as a new turn: every send carries its own turn id.
    expect({ ...again, turnId: null }).toEqual({ ...first, turnId: null });
    expect(again!.turnId).not.toBe(first!.turnId);
    expect(again).not.toHaveProperty("resumeOf");
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });

  it("a run the chat dispatched and the route cut off: the chat again, continuing that turn, not the skill's own route with an empty ask", async () => {
    streams["/api/tools/chat"] = (signal, n) =>
      n === 1
        ? sse(signal, [["dispatch", { skill: "ideas" }], ["error", { message: "The answer was cut off.", resumable: true }]], false)
        : sse(signal, [], true);
    await renderComposer();
    fireEvent.change(text(), { target: { value: "give me ideas for leg day" } });
    fireEvent.click(send());
    fireEvent.click(await screen.findByRole("button", { name: /retry/i }));

    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(2));
    expect(requests("/api/tools/ideas")).toHaveLength(0);
    const [first, again] = requests("/api/tools/chat").map(bodyOf);
    expect(again).toEqual({ ask: first!.ask, platform: first!.platform, turnId: expect.any(String), resumeOf: first!.turnId });
    expect(again!.turnId).not.toBe(first!.turnId);
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });

  it("an error the route did not save as cut off (no `resumable`): the failure box, and its Retry asks again as asked (Minor 2)", async () => {
    streams["/api/tools/chat"] = (signal, n) =>
      n === 1 ? sse(signal, [["error", { message: "The answer was cut off." }]], false) : sse(signal, [], true);
    await renderComposer();
    fireEvent.change(text(), { target: { value: "what should I post this week?" } });
    fireEvent.click(send());
    const retry = await screen.findByRole("button", { name: /retry/i });
    expect(screen.queryByRole("button", { name: "Retry the rest" })).toBeNull();
    fireEvent.click(retry);

    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(2));
    const [first, again] = requests("/api/tools/chat").map(bodyOf);
    expect({ ...again, turnId: null }).toEqual({ ...first, turnId: null });
    expect(again).not.toHaveProperty("resumeOf");
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });
});

describe("a chat answer the route cut off (turn durability §4.5)", () => {
  const ASK = "how often should I post on tiktok?";
  const PARTIAL = "Post three times a week, and keep";
  const REST = "the same hour each day.";
  const CUT = "5b0c3a7e-2d4f-4e1a-9b8c-7d6e5f4a3b2c";
  /** The cut-off turn as the route saved it: the ask, the words that streamed, the status row. */
  const withCutOffTurn = (turnId: string) => ({
    ...historyThread(),
    messages: [
      ...historyThread().messages,
      msg("u2", "user", ASK),
      msg("m2", "assistant", PARTIAL),
      { id: "s2", thread_id: "t1", role: "assistant", blocks: [{ type: "turn-status", props: { status: "cut-off", turnId } }], created_at: at },
    ],
  });
  const retryTheRest = () => screen.queryByRole("button", { name: "Retry the rest" });

  it("on the live turn: the line under its words, and Retry the rest reads the thread, then continues the turn; the ask is drawn once and the words stay", async () => {
    streams["/api/tools/chat"] = (signal, n) =>
      n === 1
        ? sse(signal, [["token", { delta: PARTIAL }], ["error", { message: "The answer was cut off.", resumable: true }]], false)
        : sse(signal, [["token", { delta: REST }]], true);
    await renderComposer();
    fireEvent.change(text(), { target: { value: ASK } });
    fireEvent.click(send());
    expect(await screen.findByText("The answer was cut off.")).toBeInTheDocument();
    expect(threadText()).toContain(PARTIAL);
    expect(screen.queryByText(/Couldn’t finish that run/)).toBeNull();

    // The route saved the turn before it sent the line.
    const first = bodyOf(requests("/api/tools/chat")[0]!);
    threadFixture = withCutOffTurn(first.turnId as string);
    const readsBefore = requests("/api/threads/open").length;
    fireEvent.click(retryTheRest()!);

    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(2));
    // The thread was read before the resume went: the cut-off turn is in history, not in the live slot.
    const resumeAt = calls.indexOf(requests("/api/tools/chat")[1]!);
    expect(calls.slice(0, resumeAt).filter((c) => c.url.includes("/api/threads/open")).length).toBeGreaterThan(readsBefore);
    expect(bodyOf(requests("/api/tools/chat")[1]!)).toEqual({ ask: ASK, platform: "tiktok", turnId: expect.any(String), resumeOf: first.turnId });

    await waitFor(() => expect(threadText()).toContain(REST));
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(threadText()).toContain(PARTIAL);
    expect(screen.getAllByText("The answer was cut off.")).toHaveLength(1);
    expect(retryTheRest()).toBeNull();
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });

  it("on a reloaded turn: Retry the rest continues it with no second bubble, and the button goes", async () => {
    threadFixture = withCutOffTurn(CUT);
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: REST }]], true);
    await renderComposer();
    expect(threadText()).toContain(PARTIAL);
    fireEvent.click(await waitFor(() => retryTheRest()!));

    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    expect(bodyOf(requests("/api/tools/chat")[0]!)).toEqual({ ask: ASK, platform: "tiktok", turnId: expect.any(String), resumeOf: CUT });
    await waitFor(() => expect(threadText()).toContain(REST));
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(retryTheRest()).toBeNull();

    // Stopped while it continues: the server hears of it before the request goes.
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
    await waitFor(() => expect(requests("/api/tools/chat")[0]!.init?.signal?.aborted).toBe(true));
    expect(stops.map((s) => JSON.parse(String(s.init?.body)))).toEqual([{ turnId: bodyOf(requests("/api/tools/chat")[0]!).turnId }]);
    await settle();
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
  });

  it("a stopped Retry the rest stays on screen until a read brings the row its Stop saved; then its words are drawn once", async () => {
    threadFixture = withCutOffTurn(CUT);
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: REST }]], true);
    await renderComposer();
    fireEvent.click(await waitFor(() => retryTheRest()!));
    await waitFor(() => expect(threadText()).toContain(REST));
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
    await waitFor(() => expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull());
    await settle();
    const resumeTurn = bodyOf(requests("/api/tools/chat")[0]!).turnId as string;
    const evidenceRead = async (answer: string) => {
      fireEvent.change(evidenceInput(), { target: { files: [new File(["me: hi"], "chat.txt", { type: "text/plain" })] } });
      fireEvent.click(send());
      expect(await screen.findByText(answer)).toBeInTheDocument();
      await settle();
    };
    const restDrawn = () => threadText().split(REST).length - 1;

    // A read that does not hold the resume's rows yet: the stopped words stay, once.
    const before = withCutOffTurn(CUT);
    threadFixture = { ...before, messages: [...before.messages, msg("m3", "assistant", "Read your chat.")] };
    await evidenceRead("Read your chat.");
    expect(restDrawn()).toBe(1);

    // The route's rows for the stopped resume: the marker, its words, its Stop.
    const turnStatus = (id: string, s: string, turnId: string) => ({ id, thread_id: "t1", role: "assistant", blocks: [{ type: "turn-status", props: { status: s, turnId } }], created_at: at });
    threadFixture = {
      ...before,
      messages: [...before.messages, turnStatus("r2", "resumed", CUT), msg("m4", "assistant", REST), turnStatus("s4", "stopped", resumeTurn), msg("m5", "assistant", "Read it again.")],
    };
    await evidenceRead("Read it again.");
    expect(restDrawn()).toBe(1);
    expect(screen.getByText("Stopped")).toBeInTheDocument();
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
  });

  it("a resume the route refuses (409): no error, the thread is read again, and the turn offers no Retry the rest", async () => {
    threadFixture = withCutOffTurn(CUT);
    streams["/api/tools/chat"] = () => ({ ok: false, status: 409, json: async () => ({ error: "nothing to resume" }) }) as unknown as Response;
    await renderComposer();
    const readsBefore = requests("/api/threads/open").length;
    fireEvent.click(await waitFor(() => retryTheRest()!));

    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(readsBefore));
    await settle();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(retryTheRest()).toBeNull();
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(threadText()).toContain(PARTIAL);
    expect(send()).toHaveAttribute("aria-label", "Send message");
  });

  // ── Fix round 1: last turn only (owner 2026-12-07) ──

  it("a cut-off turn with a newer question after it offers no Retry the rest", async () => {
    const cut = withCutOffTurn(CUT);
    threadFixture = { ...cut, messages: [...cut.messages, msg("u3", "user", "what about captions?"), msg("m3", "assistant", "Keep them short.")] };
    await renderComposer();
    expect(await screen.findByText("Keep them short.")).toBeInTheDocument();
    expect(screen.getByText("The answer was cut off.")).toBeInTheDocument();
    expect(retryTheRest()).toBeNull();
  });

  it("the last cut-off turn offers it, but not while a run is in flight under it", async () => {
    threadFixture = withCutOffTurn(CUT);
    streams["/api/tools/chat"] = (signal) => sse(signal, [], true);
    await renderComposer();
    expect(await waitFor(() => retryTheRest()!)).toBeInTheDocument();
    fireEvent.change(text(), { target: { value: "what about captions?" } });
    fireEvent.click(send());
    await waitFor(() => expect(inField().getByRole("button", { name: "Stop the run" })).toBeInTheDocument());
    expect(retryTheRest()).toBeNull();
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });

  it("a read of the thread while the cut-off answer is live brings the turn in: drawn once, its Retry the rest from history", async () => {
    streams["/api/tools/chat"] = (signal) =>
      sse(signal, [["token", { delta: PARTIAL }], ["error", { message: "The answer was cut off.", resumable: true }]], false);
    await renderComposer();
    fireEvent.change(text(), { target: { value: ASK } });
    fireEvent.click(send());
    expect(await screen.findByText("The answer was cut off.")).toBeInTheDocument();
    const turnId = bodyOf(requests("/api/tools/chat")[0]!).turnId as string;

    // An evidence read: the route stores its card, the composer reads the thread again.
    const cut = withCutOffTurn(turnId);
    threadFixture = { ...cut, messages: [...cut.messages, msg("m3", "assistant", "Read your chat.")] };
    fireEvent.change(evidenceInput(), { target: { files: [new File(["me: hi"], "chat.txt", { type: "text/plain" })] } });
    fireEvent.click(send());
    expect(await screen.findByText("Read your chat.")).toBeInTheDocument();
    await settle();

    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(threadText().split(PARTIAL).length - 1).toBe(1);
    expect(screen.getAllByText("The answer was cut off.")).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Retry the rest" })).toHaveLength(1);
  });

  it("two taps on the live Retry the rest while the read is out (past the double-tap window): one resume", async () => {
    streams["/api/tools/chat"] = (signal, n) =>
      n === 1
        ? sse(signal, [["token", { delta: PARTIAL }], ["error", { message: "The answer was cut off.", resumable: true }]], false)
        : sse(signal, [["token", { delta: REST }]], true);
    await renderComposer();
    fireEvent.change(text(), { target: { value: ASK } });
    fireEvent.click(send());
    expect(await screen.findByText("The answer was cut off.")).toBeInTheDocument();
    threadFixture = withCutOffTurn(bodyOf(requests("/api/tools/chat")[0]!).turnId as string);
    // The read the resume waits for answers only when the test says so.
    let answerRead: () => void = () => {};
    const gate = new Promise<void>((r) => (answerRead = r));
    streams["/api/threads/open"] = () => gate.then(() => json(threadFixture)) as unknown as Response;
    const realNow = Date.now.bind(Date);
    let skew = 0;
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + skew);

    fireEvent.click(retryTheRest()!);
    skew = 5_000; // well past the 1.5 s double-tap guard
    fireEvent.click(retryTheRest()!);
    await act(async () => answerRead());
    await waitFor(() => expect(threadText()).toContain(REST));
    await settle();
    expect(requests("/api/tools/chat")).toHaveLength(2);
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });
});

describe("a stopped run gives the live turn up for good", () => {
  const STOPPED = "what should I post this week?";
  const WORDS = "Post the gym myth one";
  /** The ask the chat route stored before its answer was stopped, as the thread holds it. */
  const withStoppedAsk = (...more: ReturnType<typeof msg>[]) => ({
    ...historyThread(),
    messages: [...historyThread().messages, msg("u2", "user", STOPPED), ...more],
  });

  it("stopped after some words, then another run: once that run is in the thread, the stopped words do not come back under its ask, and the stopped ask shows once", async () => {
    streams["/api/tools/chat"] = (signal) => sse(signal, [["token", { delta: WORDS }]], true);
    streams["/api/tools/hooks"] = (signal) => {
      threadFixture = withStoppedAsk(msg("u3", "user", "meal prep"), msg("m3", "assistant", "Three hooks."));
      return sse(signal, [["stage", { name: "Ran your audience", status: "done" }], ["done", {}]], false, 30);
    };
    await renderComposer();
    fireEvent.change(text(), { target: { value: STOPPED } });
    fireEvent.click(send());
    // The words stream in word by word, so they are read off the thread's text.
    await waitFor(() => expect(threadText()).toContain(WORDS));
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
    await waitFor(() => expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull());
    await settle();
    expect(bubble(STOPPED)).toBeInTheDocument();
    expect(threadText()).toContain(WORDS);

    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    expect(await screen.findByText("Three hooks.")).toBeInTheDocument();
    await settle();

    expect(screen.getAllByText("meal prep", { selector: "p" })).toHaveLength(1);
    expect(screen.getAllByText(STOPPED, { selector: "p" })).toHaveLength(1);
    expect(threadText()).not.toContain(WORDS);
  });

  it("a read of the thread that brings the stopped ask in (a profile read): the ask is drawn once", async () => {
    streams["/api/tools/chat"] = (signal) => sse(signal, [], true);
    await renderComposer();
    await sendAndStop(STOPPED);
    expect(screen.getAllByText(STOPPED, { selector: "p" })).toHaveLength(1);

    // An evidence read: the route stores its card, the composer reads the thread again.
    threadFixture = withStoppedAsk(msg("m3", "assistant", "Read your chat."));
    fireEvent.change(evidenceInput(), { target: { files: [new File(["me: hi"], "chat.txt", { type: "text/plain" })] } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/profile")).toHaveLength(1));
    expect(await screen.findByText("Read your chat.")).toBeInTheDocument();
    await settle();

    expect(screen.getAllByText(STOPPED, { selector: "p" })).toHaveLength(1);
  });

  it("…while a read that does not bring it in (the same words asked earlier) leaves the stopped turn on screen", async () => {
    streams["/api/tools/chat"] = (signal) => sse(signal, [], true);
    await renderComposer();
    // The same words as the thread's earlier ask: that turn is not this one.
    fireEvent.change(text(), { target: { value: "first ask" } });
    fireEvent.click(send());
    fireEvent.click(await waitFor(() => inField().getByRole("button", { name: "Stop the run" })));
    await waitFor(() => expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull());
    await settle();
    expect(screen.getAllByText("first ask", { selector: "p" })).toHaveLength(2);

    threadFixture = { ...historyThread(), messages: [...historyThread().messages, msg("m3", "assistant", "Read your chat.")] };
    fireEvent.change(evidenceInput(), { target: { files: [new File(["me: hi"], "chat.txt", { type: "text/plain" })] } });
    fireEvent.click(send());
    expect(await screen.findByText("Read your chat.")).toBeInTheDocument();
    await settle();

    expect(screen.getAllByText("first ask", { selector: "p" })).toHaveLength(2);
  });
});

describe("the account read has a message of its own: \"Read my account\"", () => {
  it("while it reads: its own message once, the thread's earlier ask once (not again over the read); Stop keeps the message", async () => {
    streams["/api/account-read"] = (signal) => sse(signal, [], true);
    await renderComposer();
    await pickSkill(/^Read my account/);
    await waitFor(() => expect(send()).toHaveAttribute("aria-label", "Read my account"));
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/account-read")).toHaveLength(1));
    await waitFor(() => expect(threadText()).toContain("Reading your account"));

    expect(screen.getAllByText("first ask", { selector: "p" })).toHaveLength(1);
    expect(screen.getAllByText("Read my account", { selector: "p" })).toHaveLength(1);
    // The route stores it with the read, once the read is in; the client stores nothing.
    expect(requests("/api/threads/user-turn")).toHaveLength(0);

    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
    await waitFor(() => expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull());
    await settle();
    expect(threadText()).not.toContain("Reading your account");
    expect(screen.getAllByText("first ask", { selector: "p" })).toHaveLength(1);
    expect(screen.getAllByText("Read my account", { selector: "p" })).toHaveLength(1);
    expect(screen.getByText("First answer.")).toBeInTheDocument();
  });
});

describe("a failed run refused again at once is the newest run, though its stream already held a failure", () => {
  it("hooks fails, script fails, hooks is sent again and refused at once: the Retry on screen is the hooks run's", async () => {
    streams["/api/tools/hooks"] = (_signal, n) => (n < 3 ? refused() : sse(_signal, [], true));
    streams["/api/tools/script"] = () => refused();
    await renderComposer();
    const sendWith = async (skill: string, ask: string, path: string, count: number) => {
      await ensurePicked(skill);
      fireEvent.change(text(), { target: { value: ask } });
      fireEvent.click(send());
      await waitFor(() => expect(requests(path)).toHaveLength(count));
      expect(await screen.findByRole("button", { name: /retry/i })).toBeInTheDocument();
      await settle();
    };
    await sendWith("Hooks", "meal prep", "/api/tools/hooks", 1);
    await sendWith("Script", "desk stretches", "/api/tools/script", 1);
    await sendWith("Hooks", "meal prep again", "/api/tools/hooks", 2);

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(3));
    expect(requests("/api/tools/script")).toHaveLength(1);
    expect(bodyOf(requests("/api/tools/hooks")[2]!).ask).toBe("meal prep again");
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });
});

describe("a failed run gives the live turn up once another run starts", () => {
  it("a failed hooks run, then a chat: once the chat is in the thread, the failed run's Retry does not come back under the chat's ask", async () => {
    streams["/api/tools/hooks"] = () => refused();
    streams["/api/tools/chat"] = (signal) => {
      threadFixture = {
        ...historyThread(),
        messages: [
          ...historyThread().messages,
          msg("u2", "user", "meal prep"),
          msg("u3", "user", "what should I post this week?"),
          msg("m3", "assistant", "Post the gym myth one."),
        ],
      };
      return sse(signal, [["token", { delta: "Post the gym myth one." }], ["done", {}]], false, 30);
    };
    await renderComposer();
    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    expect(await screen.findByRole("button", { name: /retry/i })).toBeInTheDocument();

    fireEvent.change(text(), { target: { value: "what should I post this week?" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(1));
    await settle();
    await settle();

    expect(screen.getAllByText("what should I post this week?", { selector: "p" })).toHaveLength(1);
    expect(screen.getAllByText("meal prep", { selector: "p" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("the account read is stored in the chat, as a run's answer is", () => {
  /** What the route stores with `persist`: one assistant row, the run's header and the read. */
  /** What the route stores for a delivered read: its message, then the run's header and the read. */
  const storedRead = { id: "m2", thread_id: "t1", role: "assistant", blocks: [{ type: "run-header", props: { skill: "account" } }, ACCOUNT_READ_FULL], created_at: at };
  // Plus any message the client stored itself (`/api/threads/user-turn`), as the server would hold it.
  const withRead = (...more: ReturnType<typeof msg>[]) => ({
    ...historyThread(),
    messages: [
      ...historyThread().messages,
      ...requests("/api/threads/user-turn").map((c, i) => msg(`ut${i}`, "user", String(bodyOf(c).text))),
      msg("u2", "user", "Read my account"),
      storedRead,
      ...more,
    ],
  });
  /** The turn before it keeps its answer, and the read's message is drawn once. */
  const expectTurnsIntact = () => {
    expect(screen.getByText("First answer.")).toBeInTheDocument();
    expect(screen.getAllByText("Read my account", { selector: "p" })).toHaveLength(1);
    expect(screen.getAllByText("first ask", { selector: "p" })).toHaveLength(1);
  };
  /** How many times the read is drawn (its follower count is on its card once). */
  const readsDrawn = () => threadText().split("12.4K followers").length - 1;
  const accountBodies = () => requests("/api/account-read").map(bodyOf);

  async function readFromField() {
    await pickSkill(/^Read my account/);
    await waitFor(() => expect(send()).toHaveAttribute("aria-label", "Read my account"));
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/account-read")).toHaveLength(1));
  }

  it("a read from the field asks the route to store it, folds into the thread once in, and is there after a reload", async () => {
    streams["/api/account-read"] = (signal) => {
      threadFixture = withRead();
      return sse(signal, [["done", { block: ACCOUNT_READ_FULL }]], false, 30);
    };
    await renderComposer();
    await readFromField();
    expect(accountBodies()[0]).toEqual({ persist: true });
    const opens = requests("/api/threads/open").length;
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(opens));
    await settle();
    expect(readsDrawn()).toBe(1);
    expectTurnsIntact();

    // A reload: the read comes back from the thread, under its own message.
    cleanup();
    await renderComposer();
    await settle();
    expect(readsDrawn()).toBe(1);
    expectTurnsIntact();
  });

  it("a chip under it: the read keeps its place above the chip's turn, drawn once", async () => {
    streams["/api/account-read"] = (signal) => {
      threadFixture = withRead();
      return sse(signal, [["done", { block: ACCOUNT_READ_FULL }]], false, 30);
    };
    streams["/api/tools/chat"] = (signal) => {
      const ask = String(bodyOf(requests("/api/tools/chat").at(-1)!).ask);
      threadFixture = withRead(msg("u3", "user", ask), msg("m3", "assistant", "Your hooks are the weakest part."));
      return sse(signal, [["token", { delta: "Your hooks are the weakest part." }], ["done", {}]], false, 30);
    };
    await renderComposer();
    await readFromField();
    await waitFor(() => expect(readsDrawn()).toBe(1));
    // Folded: the thread read again and the read in it. The chip is then the persisted turn's.
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(1));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /^Follow up: / }));
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    const ask = String(bodyOf(requests("/api/tools/chat")[0]!).ask);
    // The answer's turn is swapped for its stored copy at the fold, so it is read off the text.
    await waitFor(() => expect(threadText()).toContain("Your hooks are the weakest part."));
    await settle();
    await settle();

    expect(readsDrawn()).toBe(1);
    expect(screen.getAllByText(ask, { selector: "p" })).toHaveLength(1);
    expectTurnsIntact();
    // The read comes before the chip's ask, where it was.
    const all = threadText();
    expect(all.indexOf("12.4K followers")).toBeLessThan(all.indexOf(ask));
  });

  it("Retry on a failed read asks the route to store it too", async () => {
    streams["/api/account-read"] = (signal, n) => (n === 1 ? refused() : sse(signal, [], true));
    await renderComposer();
    await readFromField();
    fireEvent.click(await screen.findByRole("button", { name: /retry/i }));
    await waitFor(() => expect(requests("/api/account-read")).toHaveLength(2));
    expect(accountBodies()).toEqual([{ persist: true }, { persist: true }]);
    // Its message is the route's to store, with a delivered read: nothing from the client.
    expect(requests("/api/threads/user-turn")).toHaveLength(0);
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });

  it("a scrape TikTok refused: the turn says so, and does not blame the handle", async () => {
    streams["/api/account-read"] = (signal) =>
      sse(signal, [["error", { message: "Couldn't read your account just now. Try again in a few minutes.", cause: "scrape_failed", retry: true }]], false);
    await renderComposer();
    await readFromField();
    expect(await screen.findByText("Couldn’t read your account just now.")).toBeInTheDocument();
    expect(screen.getByText(/We couldn’t load your posts this time/)).toBeInTheDocument();
    expect(threadText()).not.toMatch(/check the handle/i);
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("leaving the chat while it reads lets the read run on (not aborted): nothing of it lands in the next chat", async () => {
    // As over a network: the body errors once its request is aborted; else the read lands after a beat.
    streams["/api/account-read"] = (signal) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          signal?.addEventListener("abort", () => controller.error(new DOMException("The operation was aborted.", "AbortError")));
          setTimeout(() => {
            if (signal?.aborted) return;
            controller.enqueue(new TextEncoder().encode(`event: done\ndata: ${JSON.stringify({ block: ACCOUNT_READ_FULL })}\n\n`));
            controller.close();
          }, 150);
        },
      });
      return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
    };
    await renderComposer();
    await readFromField();
    await waitFor(() => expect(threadText()).toContain("Reading your account"));

    threadFixture = { threadId: "t2", messages: [msg("u9", "user", "another chat"), msg("m9", "assistant", "Another answer.")], simSeals: {} };
    act(() => useBoardStore.getState().switchThread());
    expect(await screen.findByText("Another answer.")).toBeInTheDocument();
    expect(requests("/api/account-read")[0]!.init?.signal?.aborted).toBe(false);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 250));
    });
    expect(readsDrawn()).toBe(0);
    expect(screen.queryByText("Read my account", { selector: "p" })).toBeNull();
  });

  it("a failed read: its message and the error with Retry live; after a reload nothing of it (nothing was stored)", async () => {
    streams["/api/account-read"] = (signal) =>
      sse(signal, [["error", { message: "Couldn't read your account. Check your handle is public and try again." }]], false);
    await renderComposer();
    await readFromField();
    expect(await screen.findByRole("button", { name: /retry/i })).toBeInTheDocument();
    expect(screen.getAllByText("Read my account", { selector: "p" })).toHaveLength(1);
    expect(requests("/api/threads/user-turn")).toHaveLength(0);

    cleanup();
    await renderComposer();
    await settle();
    expect(screen.queryByText("Read my account", { selector: "p" })).toBeNull();
    expect(screen.getByText("First answer.")).toBeInTheDocument();
  });
});

describe("leaving a chat while a run streams: the run does not follow into the next chat", () => {
  /** A stream the test writes to; its body errors once its request is aborted, as over a network. */
  function writable() {
    let ctrl: ReadableStreamDefaultController<Uint8Array> | null = null;
    let signal: AbortSignal | null | undefined;
    const respond = (sig: AbortSignal | null | undefined) => {
      signal = sig;
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          ctrl = c;
          sig?.addEventListener("abort", () => c.error(new DOMException("The operation was aborted.", "AbortError")));
        },
      });
      return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
    };
    const push = async (event: string, data: unknown) => {
      // A request the switch aborted gets no more frames, as over a network.
      if (!signal?.aborted) ctrl?.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
    };
    return { respond, push, aborted: () => !!signal?.aborted };
  }
  const nextChat = () => ({ threadId: "t2", messages: [msg("u9", "user", "another chat"), msg("m9", "assistant", "Another answer.")], simSeals: {} });
  const switchAway = async () => {
    threadFixture = nextChat();
    act(() => useBoardStore.getState().switchThread());
    expect(await screen.findByText("Another answer.")).toBeInTheDocument();
  };

  it("a hooks run: its request is NOT aborted (it runs on, to be stored), and its later cards and closing line are not in the next chat", async () => {
    const run = writable();
    streams["/api/tools/hooks"] = (signal) => run.respond(signal);
    await renderComposer();
    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(1));
    await run.push("stage", { name: "Generating", status: "active" });

    await switchAway();
    expect(run.aborted()).toBe(false);
    await run.push("stage", { name: "Generating", status: "done" });
    await run.push("content", { blocks: [{ props: { hookLine: "Late hook from the old chat", rank: 1, scrollQuote: "x" } }] });
    await run.push("followup", { text: "Late closing line." });
    await settle();

    expect(threadText()).not.toContain("Late hook from the old chat");
    expect(threadText()).not.toContain("Late closing line.");
    expect(threadText()).not.toContain("meal prep");
    expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();
  });

  it("a chat run: its request is NOT aborted, and its later words are not in the next chat", async () => {
    const run = writable();
    streams["/api/tools/chat"] = (signal) => run.respond(signal);
    await renderComposer();
    fireEvent.change(text(), { target: { value: "what should I post this week?" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    await run.push("token", { delta: "Post the " });

    await switchAway();
    expect(run.aborted()).toBe(false);
    await run.push("token", { delta: "gym myth one." });
    await run.push("done", {});
    await settle();

    expect(threadText()).not.toContain("gym myth");
    expect(threadText()).not.toContain("what should I post this week?");
    expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();
  });

  it("Stop still ends a run: the creator's own", async () => {
    const run = writable();
    streams["/api/tools/hooks"] = (signal) => run.respond(signal);
    await renderComposer();
    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(1));
    fireEvent.click(await waitFor(() => inField().getByRole("button", { name: "Stop the run" })));
    await settle();
    expect(run.aborted()).toBe(true);
  });

  it("the left run's late frames do not reach the next chat's own run either", async () => {
    // Leave mid-run, start a run in the next chat, then the left run's frames arrive.
    const left = writable();
    const next = writable();
    streams["/api/tools/hooks"] = (signal, n) => (n === 1 ? left.respond(signal) : next.respond(signal));
    await renderComposer();
    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(1));
    await switchAway();
    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "gym myths" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(2));
    await next.push("stage", { name: "Generating", status: "active" });

    await left.push("stage", { name: "Generating", status: "done" });
    await left.push("content", { blocks: [{ props: { hookLine: "Late hook from the old chat", rank: 1, scrollQuote: "x" } }] });
    await left.push("done", {});
    await settle();

    expect(left.aborted()).toBe(false);
    expect(threadText()).not.toContain("Late hook from the old chat");
    // The next chat's own run is still running, untouched by the old one's end.
    expect(inField().getByRole("button", { name: "Stop the run" })).toBeInTheDocument();
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });
});


describe("the evidence read is its own turn in the chat", () => {
  it("after the read and after a reload: the previous turn keeps its answer, and the read's message is drawn once", async () => {
    // What the route stores for a delivered read: its message, then the card.
    const stored = () => ({
      ...historyThread(),
      messages: [
        ...historyThread().messages,
        msg("u2", "user", "Read this evidence"),
        { id: "m2", thread_id: "t1", role: "assistant", blocks: [profileRead()], created_at: at },
      ],
    });
    await renderComposer();
    threadFixture = stored();
    fireEvent.change(evidenceInput(), { target: { files: [new File(["me: hi"], "chat.txt", { type: "text/plain" })] } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/profile")).toHaveLength(1));
    await waitFor(() => expect(screen.getAllByText("Read this evidence", { selector: "p" })).toHaveLength(1));
    await settle();
    expect(screen.getByText("First answer.")).toBeInTheDocument();
    expect(screen.getAllByText("first ask", { selector: "p" })).toHaveLength(1);

    cleanup();
    await renderComposer();
    await settle();
    expect(screen.getByText("First answer.")).toBeInTheDocument();
    expect(screen.getAllByText("Read this evidence", { selector: "p" })).toHaveLength(1);
  });
});

describe("the chat list follows a chat left mid-run", () => {
  const lists = () => requests("/api/threads/list").length;

  it("is read again when the creator leaves the chat, and again when the left run's request ends", async () => {
    let end: () => void = () => {};
    streams["/api/tools/hooks"] = (signal) => {
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          end = () => c.close();
          signal?.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")));
        },
      });
      return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
    };
    await renderComposer();
    await waitFor(() => expect(lists()).toBeGreaterThan(0));
    await settle();
    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(1));
    await settle();
    const beforeLeaving = lists();

    threadFixture = { threadId: "t2", messages: [msg("u9", "user", "another chat"), msg("m9", "assistant", "Another answer.")], simSeals: {} };
    act(() => useBoardStore.getState().switchThread());
    expect(await screen.findByText("Another answer.")).toBeInTheDocument();
    await waitFor(() => expect(lists()).toBeGreaterThan(beforeLeaving));
    await settle();
    const afterLeaving = lists();

    await act(async () => {
      end();
      await new Promise((r) => setTimeout(r, 30));
    });
    await waitFor(() => expect(lists()).toBeGreaterThan(afterLeaving));
  });
});

describe("a chat reopened while its run still goes on, on the server", () => {
  const ASK = "hooks about meal prep";
  const asked = (ago: number) => ({
    id: "u2",
    thread_id: "t1",
    role: "user" as const,
    blocks: [{ type: "markdown", props: { text: ASK } }],
    created_at: new Date(Date.now() - ago).toISOString(),
  });
  const waiting = () => threadText().includes("Thinking");

  it('a question stored with no run on it (before runs were kept) waits on "Thinking", reads the chat again until the answer is in, then draws it once', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(3_000)] };
      await renderComposer();
      await waitFor(() => expect(waiting()).toBe(true));
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
      const reads = requests("/api/threads/open").length;

      // Not stored yet at the next read: still waiting.
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(reads));
      expect(waiting()).toBe(true);

      // The route stores the answer; the next read brings it in.
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(9_000), msg("m2", "assistant", "Three hooks for busy students.")] };
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(threadText()).toContain("Three hooks for busy students."));
      expect(waiting()).toBe(false);
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
      expect(screen.getAllByText("first ask", { selector: "p" })).toHaveLength(1);
      expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();

      // Once in, the chat is not read again.
      const after = requests("/api/threads/open").length;
      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });
      expect(requests("/api/threads/open").length).toBe(after);
    } finally {
      vi.useRealTimers();
    }
  });

  beforeEach(() => {
    forgetRunsEndedHere();
    forgetLeftRuns();
  });

  it("an old question with no answer shows no wait: the question alone, as before (the window is 2 min)", async () => {
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(2 * 60_000 + 5_000)] };
    await renderComposer();
    await settle();
    expect(waiting()).toBe(false);
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();
  });

  // A simulation takes 1 to 4 min (its route's limit is 300 s), so a simulation turn waits longer.
  const askedWith = (textAsked: string, ago: number) => ({ ...asked(ago), blocks: [{ type: "markdown", props: { text: textAsked } }] });

  it.each([
    ["a dropped video", "take.mp4"],
    ["a video link", "https://www.tiktok.com/@creator/video/7300000000000000000"],
  ])("a simulation turn (%s) 3 min old still shows the wait, and fills in when the card is stored", async (_kind, turn) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedWith(turn, 3 * 60_000)] };
      await renderComposer();
      await waitFor(() => expect(waiting()).toBe(true));

      // The server stores the card; the next read brings it in.
      threadFixture = {
        ...historyThread(),
        messages: [...historyThread().messages, askedWith(turn, 3 * 60_000 + 3_000), msg("m2", "assistant", "Your video holds people to the end.")],
      };
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(threadText()).toContain("Your video holds people to the end."));
      expect(waiting()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a simulation turn past 5 min: the question alone", async () => {
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedWith("take.mp4", 5 * 60_000 + 5_000)] };
    await renderComposer();
    await settle();
    expect(waiting()).toBe(false);
  });

  it("a chat turn 3 min old does not wait (its window stays 2 min)", async () => {
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(3 * 60_000)] };
    await renderComposer();
    await settle();
    expect(waiting()).toBe(false);
  });

  it("a wait whose answer never comes ends at its limit: the question alone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(110_000)] };
      await renderComposer();
      await waitFor(() => expect(waiting()).toBe(true));
      await act(async () => {
        vi.advanceTimersByTime(15_000);
      });
      await waitFor(() => expect(waiting()).toBe(false));
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
      expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("never holds the field: a send ends the wait (the question back in history, once) and goes on", async () => {
    streams["/api/tools/chat"] = (signal) => sse(signal, [], true);
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(3_000)] };
    await renderComposer();
    await waitFor(() => expect(waiting()).toBe(true));
    expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();
    expect(send()).toHaveAttribute("aria-label", "Send message");

    fireEvent.change(text(), { target: { value: "and one more thing" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    await settle();
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(screen.getAllByText("and one more thing", { selector: "p" })).toHaveLength(1);
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
  });

  it("a run this tab stopped: back in its chat, no wait for it, and the field sends", async () => {
    streams["/api/tools/chat"] = (signal) => sse(signal, [], true);
    await renderComposer();
    await sendAndStop(ASK);

    threadFixture = { threadId: "t2", messages: [msg("u9", "user", "another chat"), msg("m9", "assistant", "Another answer.")], simSeals: {} };
    act(() => useBoardStore.getState().switchThread());
    expect(await screen.findByText("Another answer.")).toBeInTheDocument();
    // Back: the route had stored the stopped ask, with no answer after it.
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(4_000)] };
    act(() => useBoardStore.getState().switchThread());
    expect(await screen.findByText("First answer.")).toBeInTheDocument();
    await settle();
    expect(waiting()).toBe(false);
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(send()).toHaveAttribute("aria-label", "Send message");
  });

  it("a read that answers with another chat is not put on screen: the wait goes on until its own chat answers", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(3_000)] };
      await renderComposer();
      await waitFor(() => expect(waiting()).toBe(true));
      // The pointer moved meanwhile (another tab): the read names another chat.
      threadFixture = { threadId: "t2", messages: [msg("u9", "user", "another chat"), msg("m9", "assistant", "Another answer.")], simSeals: {} };
      const reads = requests("/api/threads/open").length;
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(reads));
      await settle();
      expect(threadText()).not.toContain("Another answer.");
      expect(waiting()).toBe(true);

      threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(9_000), msg("m2", "assistant", "Three hooks for busy students.")] };
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(threadText()).toContain("Three hooks for busy students."));
      expect(waiting()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("under StrictMode, a wait that ends at its limit puts the question back once", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(110_000)] };
      renderWithClient(
        <StrictMode>
          <Composer />
        </StrictMode>,
      );
      await screen.findByTestId("next-field-dock");
      await waitFor(() => expect(waiting()).toBe(true));
      await act(async () => {
        vi.advanceTimersByTime(15_000);
      });
      await waitFor(() => expect(waiting()).toBe(false));
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  // The run kept on the question row as it goes (spec 2026-12-07 §4, fix B).
  const STEPS_SO_FAR = [
    { id: "find", words: "Looked through proven videos", status: "done" },
    { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } },
    { id: "write", words: "Writing hooks on its shape", status: "active" },
  ];
  const STEPS_DONE = STEPS_SO_FAR.map((s) => (s.id === "write" ? { ...s, words: "Wrote hooks on its shape", status: "done" } : s));
  const STEPS_FAILED = STEPS_SO_FAR.map((s) => (s.id === "write" ? { ...s, status: "failed" } : s));
  const askedRun = (ago: number, run: Record<string, unknown> = {}) => ({
    ...asked(ago),
    run: { skill: "hooks", startedAt: new Date(Date.now() - ago).toISOString(), steps: STEPS_SO_FAR, ...run },
  });
  const stepRows = () => [...document.querySelectorAll<HTMLElement>('[data-part="run-step"]')];
  /** The run's clock beside its working step (spec §9: "42s", counted from the run's own start), or null. */
  const stepNote = () => document.querySelector('[data-part="step-note"]')?.textContent ?? null;
  /** The working row's words before the first step (spec §9: "Thinking" on a run with a plan), or null. */
  const workingWords = () => document.querySelector('[data-part="run-working"] [data-part="step-words"]')?.textContent ?? null;
  /** The run's plan, dim, before its steps are reached (spec §9). */
  const plannedText = () => [...document.querySelectorAll('[data-part="run-step-planned"]')].map((r) => r.textContent ?? "").join(" | ");
  /** The hooks route's stream, held open: `push` a frame, `end` it. */
  function heldHooks() {
    const held = { push: (_e: string, _d: unknown) => {}, end: () => {} };
    streams["/api/tools/hooks"] = () => {
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          held.push = (event, data) => c.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
          held.end = () => c.close();
        },
      });
      return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
    };
    return held;
  }

  it("a question whose run is kept on it: the run's steps under it, followed at each read, then folded to one line above the answer", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedRun(3_000)] };
      await renderComposer();
      await waitFor(() => expect(threadText()).toContain("Picked the video to build on"));
      expect(waiting()).toBe(false);
      expect(stepNote()).toMatch(/^\d+s$/);
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);

      // The next read: the writing is done.
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedRun(6_000, { steps: STEPS_DONE })] };
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(threadText()).toContain("Wrote hooks on its shape"));

      // The route stores the answer with its steps, then marks the run done; the next read brings it in, the
      // steps folded.
      threadFixture = {
        ...historyThread(),
        messages: [...historyThread().messages, askedRun(9_000, { steps: STEPS_DONE, ended: "done" }), { ...msg("m2", "assistant", "Three hooks for busy students."), steps: STEPS_DONE }],
      };
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(threadText()).toContain("Three hooks for busy students."));
      expect(screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" })).toHaveAttribute("aria-expanded", "false");
      expect(threadText()).not.toContain("Wrote hooks on its shape");
      expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a run kept as failed (owner §0.5): no wait; the steps it reached, open, the cross where it stopped", async () => {
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedRun(3_000, { steps: STEPS_FAILED, ended: "failed" })] };
    await renderComposer();
    await settle();
    expect(waiting()).toBe(false);
    expect(stepRows().map((r) => r.dataset.status)).toEqual(["done", "done", "failed"]);
    expect(screen.getByRole("button", { name: "Hide earlier steps" })).toHaveAttribute("aria-expanded", "true");
    expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
  });

  it("a run that fails while the chat waits on it: the next read ends the wait and draws its steps with the cross", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedRun(3_000)] };
      await renderComposer();
      await waitFor(() => expect(threadText()).toContain("Writing hooks on its shape"));
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, askedRun(6_000, { steps: STEPS_FAILED, ended: "failed" })] };
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(stepRows().map((r) => r.dataset.status)).toEqual(["done", "done", "failed"]));
      expect(stepNote()).toBeNull();
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a Retry re-stamps the run: a question stored 3 min ago whose run began 5 s ago still waits, in its own words", async () => {
    threadFixture = {
      ...historyThread(),
      messages: [...historyThread().messages, { ...asked(3 * 60_000), run: { skill: "hooks", startedAt: new Date(Date.now() - 5_000).toISOString(), steps: [] } }],
    };
    await renderComposer();
    // The wait (its working row, before the first step) under the hooks run's own plan, not an unnamed chat's.
    await waitFor(() => expect(workingWords()).toBe("Thinking"));
    expect(plannedText()).toContain("Writing hooks");
  });

  // Final review (C11): a clock for a run 0 s or 3 s old cannot tell the run's own start from the moment
  // the wait was drawn. A run 45 s old can: its clock reads 45 s at once (spec §9, the clock).
  it("a stored run that began 45 s ago shows 45 s on its first render (its own start, not the question's or the reload's)", async () => {
    // The question is 3 min old (a Retry re-stamped the run): only the run's own start puts it inside the window.
    threadFixture = {
      ...historyThread(),
      messages: [...historyThread().messages, { ...asked(3 * 60_000), run: { skill: "hooks", startedAt: new Date(Date.now() - 45_000).toISOString(), steps: STEPS_SO_FAR } }],
    };
    await renderComposer();
    await waitFor(() => expect(threadText()).toContain("Writing hooks on its shape"));
    expect(stepNote()).toMatch(/^4\ds$/);
  });

  it("a left run that began 45 s ago shows 45 s on its first render (the left run's start, not the question's)", async () => {
    // This tab holds the run (let go 45 s into it); the question row was stored just now, with no run on it.
    const sink = leaveRun({ threadId: "t1", skill: "hooks", startedAt: Date.now() - 45_000, steps: STEPS_SO_FAR as RunStep[] });
    try {
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, asked(0)] };
      await renderComposer();
      await waitFor(() => expect(threadText()).toContain("Writing hooks on its shape"));
      expect(stepNote()).toMatch(/^4\ds$/);
    } finally {
      sink.end();
    }
  });

  it("a video test reopened mid-run draws its running card, not \"Thinking\"", async () => {
    threadFixture = {
      ...historyThread(),
      messages: [
        ...historyThread().messages,
        { ...askedWith("take.mp4", 60_000), run: { skill: "test", startedAt: new Date(Date.now() - 60_000).toISOString(), steps: [], analysisId: "an-1" } },
      ],
    };
    await renderComposer();
    expect(await screen.findByRole("link", { name: /Watch it run/ })).toBeInTheDocument();
    expect(waiting()).toBe(false);
  });

  it("left for another chat mid-run and back in this tab: the steps it reached while away (fix A)", async () => {
    const run = heldHooks();
    await renderComposer();
    await settle();
    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(1));
    await act(async () => {
      run.push("run-step", { id: "find", words: "Looking through proven videos", status: "active" });
    });
    await waitFor(() => expect(threadText()).toContain("Looking through proven videos"));

    // Leave for another chat; the run goes on and reaches two more steps while away.
    threadFixture = { threadId: "t2", messages: [msg("u9", "user", "another chat"), msg("m9", "assistant", "Another answer.")], simSeals: {} };
    act(() => useBoardStore.getState().switchThread());
    expect(await screen.findByText("Another answer.")).toBeInTheDocument();
    await act(async () => {
      run.push("run-step", { id: "find", words: "Looked through proven videos", status: "done" });
      run.push("run-step", { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } });
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(threadText()).not.toContain("Picked the video to build on");

    // Back: the question is stored with no answer yet, and no run on its row — only this tab holds the steps.
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, { ...msg("u2", "user", "meal prep"), created_at: new Date().toISOString() }] };
    act(() => useBoardStore.getState().switchThread());
    await waitFor(() => expect(threadText()).toContain("Picked the video to build on"));
    expect(threadText()).toContain("Looked through proven videos");
    expect(threadText()).not.toContain("Thinking");

    await act(async () => {
      run.end();
      await new Promise((r) => setTimeout(r, 20));
    });
  });

  it("left /home mid-run (the composer unmounts) and back: the steps it reached while away (fix A)", async () => {
    const run = heldHooks();
    const first = renderWithClient(<Composer />);
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(0));
    await screen.findByTestId("next-field-dock");
    await settle();
    await ensurePicked("Hooks");
    fireEvent.change(text(), { target: { value: "meal prep" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(1));
    await act(async () => {
      run.push("run-step", { id: "find", words: "Looking through proven videos", status: "active" });
    });
    await waitFor(() => expect(threadText()).toContain("Looking through proven videos"));

    // Off /home: the composer unmounts; its run goes on and reaches two more steps.
    first.unmount();
    await act(async () => {
      run.push("run-step", { id: "find", words: "Looked through proven videos", status: "done" });
      run.push("run-step", { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } });
      await new Promise((r) => setTimeout(r, 20));
    });

    // Back on /home: a new composer reads the chat (the question stored, no answer, no run on its row).
    threadFixture = { ...historyThread(), messages: [...historyThread().messages, { ...msg("u2", "user", "meal prep"), created_at: new Date().toISOString() }] };
    await renderComposer();
    await waitFor(() => expect(threadText()).toContain("Picked the video to build on"));
    expect(threadText()).not.toContain("Thinking");

    await act(async () => {
      run.end();
      await new Promise((r) => setTimeout(r, 20));
    });
  });

  it("a left run whose request ends while its chat waits on it: the wait keeps the steps it reached (never \"Thinking\", never the question row's older steps) until the answer is in", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const run = heldHooks();
      await renderComposer();
      await settle();
      await ensurePicked("Hooks");
      fireEvent.change(text(), { target: { value: "meal prep" } });
      fireEvent.click(send());
      await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(1));
      await act(async () => {
        run.push("run-step", { id: "find", words: "Looking through proven videos", status: "active" });
      });
      await waitFor(() => expect(threadText()).toContain("Looking through proven videos"));

      // Leave for another chat; the run reaches two more steps while away.
      threadFixture = { threadId: "t2", messages: [msg("u9", "user", "another chat"), msg("m9", "assistant", "Another answer.")], simSeals: {} };
      act(() => useBoardStore.getState().switchThread());
      expect(await screen.findByText("Another answer.")).toBeInTheDocument();
      await act(async () => {
        run.push("run-step", { id: "find", words: "Looked through proven videos", status: "done" });
        run.push("run-step", { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } });
        await new Promise((r) => setTimeout(r, 20));
      });

      // Back: the question row keeps an older copy of the run (its first step still going); this tab's is fresher.
      const question = {
        ...msg("u2", "user", "meal prep"),
        created_at: new Date().toISOString(),
        run: { skill: "hooks", startedAt: new Date().toISOString(), steps: [{ id: "find", words: "Looking through proven videos", status: "active" }] },
      };
      threadFixture = { ...historyThread(), messages: [...historyThread().messages, question] };
      act(() => useBoardStore.getState().switchThread());
      await waitFor(() => expect(threadText()).toContain("Picked the video to build on"));

      // Its request ends (the left run goes); the read it forces still finds only the question.
      const reads = requests("/api/threads/open").length;
      await act(async () => {
        run.end();
        await new Promise((r) => setTimeout(r, 20));
      });
      await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(reads));
      await settle();
      expect(threadText()).toContain("Picked the video to build on");
      expect(threadText()).toContain("Looked through proven videos");
      expect(threadText()).not.toContain("Looking through proven videos");
      expect(threadText()).not.toContain("Thinking");

      // The answer is stored and the run marked done: the next read brings it in, its steps folded above it.
      const done = [
        { id: "find", words: "Looked through proven videos", status: "done" },
        { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } },
        { id: "write", words: "Wrote hooks on its shape", status: "done" },
      ];
      threadFixture = {
        ...historyThread(),
        messages: [...historyThread().messages, { ...question, run: { ...question.run, steps: done, ended: "done" } }, { ...msg("m2", "assistant", "Three hooks for busy students."), steps: done }],
      };
      await act(async () => {
        vi.advanceTimersByTime(3_100);
      });
      await waitFor(() => expect(threadText()).toContain("Three hooks for busy students."));
      expect(screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" })).toHaveAttribute("aria-expanded", "false");
      expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

// Live sample 2026-12-08 (rootcause D1, D2). A chat turn stores one row per run it dispatched (its cards),
// then its words, and its steps go on the LAST row; the question's run says `ended: "done"` once every
// row is stored. The reopened wait used to start only on a question with nothing after it and to end at
// the first answer row: the list vanished with the first cards, and the later rows never came in. It had
// no Stop either. Now, on a question whose stored run has not ended, it waits past its answer rows, draws
// the cards stored so far under the open list, and a chat turn (its `turnId` kept on the question) can
// be stopped from it.
describe("a reopened run that stores several rows (live sample D1, D2)", () => {
  const ASK = "ideas about studying";
  const TURN = "5b0c3a7e-2d4f-4e1a-9b8c-7d6e5f4a3b2c";
  const STEPS_SO_FAR = [
    { id: "find", words: "Looked through proven videos", status: "done" },
    { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } },
    { id: "write", words: "Writing ideas in its format", status: "active" },
  ];
  const STEPS_DONE = STEPS_SO_FAR.map((s) => (s.id === "write" ? { ...s, words: "Wrote ideas in its format", status: "done" } : s));
  const TITLES = IDEAS_4.map((b) => b.props.title);
  const question = (ago: number, run: Record<string, unknown> | null = {}) => ({
    id: "u2",
    thread_id: "t1",
    role: "user" as const,
    blocks: [{ type: "markdown", props: { text: ASK } }],
    created_at: new Date(Date.now() - ago).toISOString(),
    ...(run ? { run: { skill: "ideas", startedAt: new Date(Date.now() - ago).toISOString(), steps: STEPS_SO_FAR, turnId: TURN, ...run } } : {}),
  });
  const row = (id: string, blocks: unknown[], extra: Record<string, unknown> = {}) => ({ id, thread_id: "t1", role: "assistant" as const, blocks, created_at: at, ...extra });
  /** The chat's first ideas run, stored: its stamp and two cards. */
  const firstCards = () => row("m2", [runHeader("ideas"), ...IDEAS_4.slice(0, 2)]);
  /** A second ideas run in the same turn (t3 ran ideas twice). */
  const secondCards = () => row("m3", [runHeader("ideas"), ...IDEAS_4.slice(2)]);
  /** The chat's words, the turn's last row: its steps on it. */
  const words = () => row("m4", [md("The second one is the one to film.", "chat-agent")], { steps: STEPS_DONE });
  const thread = (...rows: unknown[]) => ({ ...historyThread(), messages: [...historyThread().messages, ...rows] });
  const stepRows = () => [...document.querySelectorAll<HTMLElement>('[data-part="run-step"]')];
  const statuses = () => stepRows().map((r) => r.dataset.status);
  const drawn = (t: string) => threadText().split(t).length - 1;
  const stopButton = () => inField().queryByRole("button", { name: "Stop the run" });
  const folded = () => screen.queryByRole("button", { name: "Built on @nia.makes · 3 steps" });
  const nextRead = async () => {
    const reads = requests("/api/threads/open").length;
    await act(async () => {
      vi.advanceTimersByTime(3_100);
    });
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(reads));
    await settle();
  };

  beforeEach(() => {
    forgetRunsEndedHere();
    forgetLeftRuns();
  });

  it("an answer row stored while its run goes on: the chat waits on it, the stored cards under the open list", async () => {
    threadFixture = thread(question(60_000), firstCards());
    await renderComposer();
    await waitFor(() => expect(statuses()).toEqual(["done", "done", "active"]));
    expect(drawn(TITLES[0]!)).toBe(1);
    expect(drawn(TITLES[1]!)).toBe(1);
    expect(folded()).toBeNull();
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(screen.getAllByText("first ask", { selector: "p" })).toHaveLength(1);
  });

  it("reads on until the run says it is done: each read brings its steps and the rows stored so far, then it folds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = thread(question(60_000), firstCards());
      await renderComposer();
      await waitFor(() => expect(statuses()).toEqual(["done", "done", "active"]));

      // A second run's cards are stored.
      threadFixture = thread(question(63_000), firstCards(), secondCards());
      await nextRead();
      await waitFor(() => expect(drawn(TITLES[3]!)).toBe(1));
      expect(drawn(TITLES[0]!)).toBe(1);
      expect(statuses()).toEqual(["done", "done", "active"]);

      // The words are stored, the run not marked done yet: still the live turn, its list still open.
      threadFixture = thread(question(66_000, { steps: STEPS_DONE }), firstCards(), secondCards(), words());
      await nextRead();
      await waitFor(() => expect(statuses()).toEqual(["done", "done", "done"]));
      expect(folded()).toBeNull();
      expect(drawn(TITLES[0]!)).toBe(1);
      expect(drawn(TITLES[3]!)).toBe(1);

      // Done: the thread goes on screen as stored, the list folded to its line above the answer.
      threadFixture = thread(question(69_000, { steps: STEPS_DONE, ended: "done" }), firstCards(), secondCards(), words());
      await nextRead();
      await waitFor(() => expect(folded()).toHaveAttribute("aria-expanded", "false"));
      expect(stepRows()).toHaveLength(0);
      for (const title of TITLES) expect(drawn(title)).toBe(1);
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
      expect(stopButton()).toBeNull();

      // Once in, the chat is not read again.
      const after = requests("/api/threads/open").length;
      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });
      expect(requests("/api/threads/open").length).toBe(after);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a newer question in a read ends the wait: the thread goes on screen as read", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = thread(question(60_000), firstCards());
      await renderComposer();
      await waitFor(() => expect(statuses()).toEqual(["done", "done", "active"]));

      // Asked again on another device: a newer question, answered.
      threadFixture = thread(question(63_000), firstCards(), { ...msg("u3", "user", "and one more"), created_at: new Date().toISOString() }, msg("m5", "assistant", "One more answer."));
      await nextRead();
      await waitFor(() => expect(threadText()).toContain("One more answer."));
      expect(statuses()).not.toContain("active");
      expect(drawn(TITLES[0]!)).toBe(1);
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
      expect(screen.getAllByText("and one more", { selector: "p" })).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a stored run waits for 5 min, answer rows or not (it ends itself; the window is the safety net)", async () => {
    threadFixture = thread(question(4 * 60_000), firstCards());
    await renderComposer();
    await waitFor(() => expect(statuses()).toEqual(["done", "done", "active"]));
  });

  it("a stored run past 5 min does not wait: the rows as stored", async () => {
    threadFixture = thread(question(5 * 60_000 + 5_000), firstCards());
    await renderComposer();
    await waitFor(() => expect(drawn(TITLES[0]!)).toBe(1));
    await settle();
    expect(stepRows()).toHaveLength(0);
    expect(stopButton()).toBeNull();
  });

  it("no run on the question (the legacy rule): an answer after it means no wait", async () => {
    threadFixture = thread(question(3_000, null), firstCards());
    await renderComposer();
    await waitFor(() => expect(drawn(TITLES[0]!)).toBe(1));
    await settle();
    expect(threadText()).not.toContain("Thinking");
    expect(stepRows()).toHaveLength(0);
    expect(stopButton()).toBeNull();
  });

  it("a video test (its route never marks it done) waits only until its card is stored", async () => {
    threadFixture = thread(
      { ...question(60_000, { skill: "test", steps: [], analysisId: "an-1", turnId: undefined }), blocks: [{ type: "markdown", props: { text: "take.mp4" } }] },
      row("m2", [video("an-1")]),
    );
    await renderComposer();
    await settle();
    expect(screen.queryByRole("link", { name: /Watch it run/ })).toBeNull();
    expect(threadText()).not.toContain("Thinking");
    expect(stopButton()).toBeNull();
  });

  it("a chat turn reopened mid-run holds the field (D2): Stop, and a send waits as during any live run", async () => {
    threadFixture = thread(question(30_000));
    await renderComposer();
    await waitFor(() => expect(statuses()).toEqual(["done", "done", "active"]));
    expect(stopButton()).not.toBeNull();
    fireEvent.change(text(), { target: { value: "and one more thing" } });
    fireEvent.keyDown(text(), { key: "Enter" });
    await settle();
    expect(requests("/api/tools/chat")).toHaveLength(0);
    expect(stopButton()).not.toBeNull();
  });

  it("Stop on it tells the server by its turn id, crosses the working step, and reads on until the server stores the end", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = thread(question(30_000), firstCards());
      await renderComposer();
      await waitFor(() => expect(statuses()).toEqual(["done", "done", "active"]));

      fireEvent.click(stopButton()!);
      await waitFor(() => expect(stops).toHaveLength(1));
      expect(bodyOf(stops[0]!)).toEqual({ turnId: TURN });
      await waitFor(() => expect(stopButton()).toBeNull());
      expect(statuses()).toEqual(["done", "done", "failed"]);
      expect(drawn(TITLES[0]!)).toBe(1);
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
      expect(runEndedHere("t1", ASK)).toBe(true);

      // The server has not stored the end yet: the stopped turn stays as it is.
      await nextRead();
      expect(statuses()).toEqual(["done", "done", "failed"]);
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);

      // It has: the turn as stored, with its stopped row; drawn once, and the chat is not read again.
      const stoppedSteps = STEPS_SO_FAR.map((s) => (s.status === "active" ? { ...s, status: "failed" } : s));
      threadFixture = thread(
        question(36_000, { steps: stoppedSteps, ended: "failed" }),
        firstCards(),
        row("s2", [{ type: "turn-status", props: { status: "stopped", turnId: TURN } }], { steps: stoppedSteps }),
      );
      await nextRead();
      // In history now: no live region; its steps open, the cross where it stopped.
      await waitFor(() => expect(document.querySelector('[data-part="run-live"]')).toBeNull());
      expect(statuses()).toEqual(["done", "done", "failed"]);
      expect(threadText()).toContain("Stopped");
      expect(drawn(TITLES[0]!)).toBe(1);
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
      expect(send()).toHaveAttribute("aria-label", "Send message");
      const after = requests("/api/threads/open").length;
      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });
      expect(requests("/api/threads/open").length).toBe(after);
    } finally {
      vi.useRealTimers();
    }
  });

  it("Stop on it, and the server never stores the end: after a few reads the turn goes into history as stored", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      threadFixture = thread(question(30_000), firstCards());
      await renderComposer();
      await waitFor(() => expect(statuses()).toEqual(["done", "done", "active"]));
      fireEvent.click(stopButton()!);
      await waitFor(() => expect(stopButton()).toBeNull());

      // Four reads find it still going: the stopped turn stays. The fifth gives up on the end.
      for (let i = 0; i < 4; i += 1) await nextRead();
      expect(statuses()).toEqual(["done", "done", "failed"]);
      await nextRead();
      await waitFor(() => expect(stepRows()).toHaveLength(0));
      expect(drawn(TITLES[0]!)).toBe(1);
      expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
      const after = requests("/api/threads/open").length;
      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });
      expect(requests("/api/threads/open").length).toBe(after);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a run with no turn id (a skill called directly: the server cannot stop it) never holds the field", async () => {
    threadFixture = thread(question(30_000, { skill: "hooks", turnId: undefined }));
    await renderComposer();
    await waitFor(() => expect(statuses()).toEqual(["done", "done", "active"]));
    expect(stopButton()).toBeNull();
    expect(send()).toHaveAttribute("aria-label", "Send message");
  });

  it("left in-app mid-run, its first answer row stored while away, then back: the left run's steps over the stored cards, on to the end (fix A)", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const HOOK = "Nobody tells you the freezer aisle is the cheapest protein";
      const held = { push: (_e: string, _d: unknown) => {}, end: () => {} };
      streams["/api/tools/hooks"] = () => {
        const encoder = new TextEncoder();
        const body = new ReadableStream<Uint8Array>({
          start(c) {
            held.push = (event, data) => c.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
            held.end = () => c.close();
          },
        });
        return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
      };
      await renderComposer();
      await settle();
      await ensurePicked("Hooks");
      fireEvent.change(text(), { target: { value: "meal prep" } });
      fireEvent.click(send());
      await waitFor(() => expect(requests("/api/tools/hooks")).toHaveLength(1));
      await act(async () => {
        held.push("run-step", { id: "find", words: "Looking through proven videos", status: "active" });
      });
      await waitFor(() => expect(threadText()).toContain("Looking through proven videos"));

      // Leave for another chat; the run reaches two more steps while away, and stores its cards.
      threadFixture = { threadId: "t2", messages: [msg("u9", "user", "another chat"), msg("m9", "assistant", "Another answer.")], simSeals: {} };
      act(() => useBoardStore.getState().switchThread());
      expect(await screen.findByText("Another answer.")).toBeInTheDocument();
      await act(async () => {
        held.push("run-step", { id: "find", words: "Looked through proven videos", status: "done" });
        held.push("run-step", { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } });
        held.push("run-step", { id: "write", words: "Writing hooks on its shape", status: "active" });
        await new Promise((r) => setTimeout(r, 20));
      });

      // Back: the question row keeps an older copy of the run; its cards row is stored, its closing line not yet.
      const hooksQuestion = (ago: number, run: Record<string, unknown> = {}) => ({
        ...msg("u2", "user", "meal prep"),
        created_at: new Date(Date.now() - ago).toISOString(),
        run: { skill: "hooks", startedAt: new Date(Date.now() - ago).toISOString(), steps: [{ id: "find", words: "Looking through proven videos", status: "active" }], ...run },
      });
      const cards = row("m2", [runHeader("hooks"), hook(HOOK)]);
      threadFixture = thread(hooksQuestion(20_000), cards);
      act(() => useBoardStore.getState().switchThread());
      await waitFor(() => expect(threadText()).toContain("Picked the video to build on"));
      expect(drawn(HOOK)).toBe(1);
      expect(statuses()).toEqual(["done", "done", "active"]);
      expect(threadText()).not.toContain("Looking through proven videos");
      expect(threadText()).not.toContain("Thinking");

      // Its request ends (the left run goes); the read it forces finds the run not marked done yet.
      const reads = requests("/api/threads/open").length;
      await act(async () => {
        held.end();
        await new Promise((r) => setTimeout(r, 20));
      });
      await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(reads));
      await settle();
      expect(threadText()).toContain("Picked the video to build on");
      expect(threadText()).not.toContain("Looking through proven videos");
      expect(drawn(HOOK)).toBe(1);

      // Done: the closing line and the steps stored; the list folds above the answer.
      const done = [
        { id: "find", words: "Looked through proven videos", status: "done" },
        { id: "source", words: "Picked the video to build on", status: "done", evidence: { source: { handle: "nia.makes", metric: "2.1M views" } } },
        { id: "write", words: "Wrote hooks on its shape", status: "done" },
      ];
      threadFixture = thread(hooksQuestion(26_000, { steps: done, ended: "done" }), cards, row("m3", [md("The first one is the strongest.")], { steps: done }));
      await nextRead();
      await waitFor(() => expect(screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" })).toHaveAttribute("aria-expanded", "false"));
      expect(drawn(HOOK)).toBe(1);
      expect(screen.getAllByText("meal prep", { selector: "p" })).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

// Measured live (2026-12-07, a cold `next dev`, the e2e user): an ask sent 2 s after the field showed,
// while the chat's history was still loading. When the load landed, its restore put the chat's LAST
// SAVED question on the live turn, so the run's bubble read the previous question (drawn twice) and
// the new one was gone, until the run folded. A warm server answered before the send and hid it. Any
// slow load does it: a cold start, a long chat, a phone on a slow network.
describe("a send made while the chat's history is still loading", () => {
  const ASK = "what should I post this week?";
  /** Holds the first read of the open chat until the returned release is called; later reads answer at once. */
  function holdFirstRead(): () => void {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const answer = global.fetch;
    let first = true;
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await answer(input, init);
      if (first && String(input).includes("/api/threads/open")) {
        first = false;
        await gate;
      }
      return res;
    }) as typeof fetch;
    return () => release();
  }
  async function sendBeforeHistory() {
    streams["/api/tools/chat"] = (signal) => sse(signal, [], true);
    const release = holdFirstRead();
    // The field is there while the chat still reads "Opening thread…".
    renderWithClient(<Composer />);
    await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(0));
    await screen.findByTestId("next-field-dock");
    expect(screen.getByText("Opening thread…")).toBeInTheDocument();
    fireEvent.change(text(), { target: { value: ASK } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    expect(bubble(ASK)).toBeInTheDocument();
    await act(async () => release());
    await waitFor(() => expect(screen.getByText("First answer.")).toBeInTheDocument());
    await settle();
  }

  it("the run's bubble keeps the new ask: the history's last question is not put on it", async () => {
    await sendBeforeHistory();

    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(screen.getAllByText("first ask", { selector: "p" })).toHaveLength(1);
    // Still the run's turn, under the history.
    const stop = inField().getByRole("button", { name: "Stop the run" });
    const bubbles = [...screen.getByTestId("composer-thread-region").querySelectorAll("p")].map((p) => p.textContent);
    expect(bubbles.indexOf(ASK)).toBeGreaterThan(bubbles.indexOf("First answer."));
    fireEvent.click(stop);
  });

  it("a read that already holds the new ask (its route stored it first): drawn once, and no wait of a reopened chat after Stop", async () => {
    threadFixture = {
      ...historyThread(),
      messages: [...historyThread().messages, { ...msg("u2", "user", ASK), created_at: new Date(Date.now() - 1_000).toISOString() }],
    };
    await sendBeforeHistory();

    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    fireEvent.click(inField().getByRole("button", { name: "Stop the run" }));
    await waitFor(() => expect(inField().queryByRole("button", { name: "Stop the run" })).toBeNull());
    await settle();
    expect(threadText()).not.toContain("Thinking");
    expect(screen.getAllByText(ASK, { selector: "p" })).toHaveLength(1);
    expect(screen.getAllByText("first ask", { selector: "p" })).toHaveLength(1);
  });
});


describe("the run's steps (spec 2026-12-07 §3)", () => {
  /** A stream the test writes into: `push` a frame, `end` it. */
  function heldStream() {
    const encoder = new TextEncoder();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    return {
      response: { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response,
      push: (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)),
      end: () => controller.close(),
    };
  }
  const SEARCHING = { id: "tool:1:0", words: "Searching the web", status: "active", evidence: { query: "best time to post on TikTok" } };
  const SEARCHED = { ...SEARCHING, words: "Searched the web", status: "done" };
  const READ = { id: "tool:1:0:read", words: "Read these pages", status: "done", evidence: { pages: ["later.com"] } };

  it("a chat that searches the web shows its steps as they come, then folds them to one line above the answer, and the reload keeps it", async () => {
    const run = heldStream();
    streams["/api/tools/chat"] = () => run.response;
    await renderComposer();
    fireEvent.change(text(), { target: { value: "when should I post this week?" } });
    fireEvent.click(send());
    await waitFor(() => expect(requests("/api/tools/chat")).toHaveLength(1));
    await settle();
    expect(threadText()).toContain("Thinking");

    // The live line first (chat step progress), then the checkpoint the recorder derived from it.
    await act(async () => {
      run.push("step", { id: "1:0", kind: "web", status: "active", detail: "best time to post on TikTok" });
    });
    await waitFor(() => expect(threadText()).toContain("Searching the web: best time to post on TikTok"));
    await act(async () => {
      run.push("run-step", SEARCHING);
    });
    await waitFor(() => expect(document.querySelectorAll('[data-part="run-step"]')).toHaveLength(1));
    expect(threadText()).not.toContain("Thinking");

    await act(async () => {
      run.push("step", { id: "1:0", kind: "web", status: "done" });
      run.push("run-step", SEARCHED);
      run.push("run-step", READ);
      run.push("token", { delta: "Weekday mornings." });
    });
    await waitFor(() => expect(threadText()).toContain("Weekday mornings."));
    // The stream is still open: the list stays open above the words (spec §9, live sample D3).
    expect(document.querySelectorAll('[data-part="run-step"]')).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Searched the web · 2 steps" })).toBeNull();

    // The route stores the answer with its steps; the fold reads them back.
    threadFixture = {
      ...historyThread(),
      messages: [...historyThread().messages, msg("u2", "user", "when should I post this week?"), { ...msg("m2", "assistant", "Weekday mornings."), steps: [SEARCHED, READ] }],
    };
    await act(async () => {
      run.push("done", {});
      run.end();
    });
    await settle();
    await waitFor(() => expect(screen.getByRole("button", { name: "Searched the web · 2 steps" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Searched the web · 2 steps" }));
    expect(threadText()).toContain("Read these pages");
  });
});
