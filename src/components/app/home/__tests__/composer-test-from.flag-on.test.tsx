/** @vitest-environment happy-dom */
/**
 * "Test on my viewers" from a video's page lands on a new chat (new look): the page leaves the video's
 * TikTok or Instagram link in module memory (`leaveTestFrom`) and opens a new chat; Home's composer takes it once on
 * that blank chat and runs its own Test on the link, as if the creator had picked Test, pasted the link and
 * pressed send: ONE request to `/api/analyze`, as a link run. Under React's StrictMode too (`next dev`),
 * whose second run of the mount effects must neither lose the taken request nor run it twice.
 *
 * Never from an address. Nothing left: nothing sent. Not a blank new chat: nothing taken.
 *
 * The real composer. Stand-ins only for what cannot run here: the network (`fetch`), the router, the
 * storage client, and the flags (on, as the dev server runs).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { StrictMode, type ReactElement } from "react";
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
    storage: { from: () => ({ upload: vi.fn(), remove: async () => ({ error: null }) }) },
  }),
}));

import { Composer } from "../composer";
import { leaveTestFrom, takeTestFrom } from "@/lib/thread-next/test-from";
import { ACTIVE_THREAD_COOKIE, NEW_THREAD_SENTINEL } from "@/lib/threads/active-thread-cookie";
import { useBoardStore } from "@/stores/board-store";
import { useShellStore } from "@/stores/shell-store";

const LINK = "https://www.tiktok.com/@nia.tests/video/7300000000000000001";
const ANALYZE_ROUTE = "/api/analyze";

const OWN_AUDIENCE = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "@nia.tests",
  mode: "socials",
  is_general: false,
  is_preset: false,
  platform: "tiktok",
  goal_label: null,
  goal_intent: null,
  personas: [],
  source_account_id: "acct-nia",
};

type Call = { url: string; body: unknown };
let calls: Call[] = [];
/** What `/api/threads/open` answers: a blank new chat, or a chat. */
let openAnswer: unknown = { messages: [] };

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
/** The analyze route's stream: it answers and closes. */
const closedStream = () =>
  ({ ok: true, status: 200, body: new ReadableStream<Uint8Array>({ start: (c) => c.close() }), json: async () => ({}) }) as unknown as Response;

beforeEach(() => {
  calls = [];
  openAnswer = { messages: [] };
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
    if (url === ANALYZE_ROUTE) return closedStream();
    if (url.includes("/api/threads/open")) return json(openAnswer);
    if (url.includes("/api/threads/new")) return json({ threadId: "t-new" });
    if (url.includes("/api/threads/library")) return json({ chats: [], next: null });
    if (url.includes("/api/threads/list")) return json({ threads: [] });
    if (url.includes("/api/audiences")) return json({ audiences: [OWN_AUDIENCE], lastAudienceId: OWN_AUDIENCE.id });
    return json({});
  }) as typeof fetch;
  useShellStore.setState({ fieldFocusSignal: 0, threadBack: null, threadTitleHint: null, libraryScroll: null });
  // "Test on my viewers" (a new chat) before Home mounts: a new chat, no chat active, the board switched.
  useShellStore.getState().setThreadBack(null);
  document.cookie = `${ACTIVE_THREAD_COOKIE}=${NEW_THREAD_SENTINEL}; path=/`;
  useBoardStore.getState().setActiveThreadId(null);
  useBoardStore.getState().switchThread();
  window.history.replaceState({}, "", "/home");
});

afterEach(() => {
  cleanup();
  takeTestFrom(); // nothing left by one test reaches the next
  document.cookie = `${ACTIVE_THREAD_COOKIE}=; path=/; max-age=0`;
  window.history.replaceState({}, "", "/home");
  vi.restoreAllMocks();
});

const settle = (ms = 80) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

async function land(ui: ReactElement) {
  renderWithClient(ui);
  await screen.findByTestId("thread-field");
  await waitFor(() => expect(calls.some((c) => c.url.includes("/api/threads/open"))).toBe(true));
  await settle();
}

const testRequests = () => calls.filter((c) => c.url === ANALYZE_ROUTE);

describe("a Test left by a video's page, on a blank new chat", () => {
  it.each([
    ["a production build", false],
    ["the dev server (StrictMode)", true],
  ] as const)("%s: ONE Test on the link, as a link run", async (_where, strict) => {
    leaveTestFrom({ url: LINK, platform: "tiktok" });
    await land(strict ? <StrictMode><Composer /></StrictMode> : <Composer />);
    await waitFor(() => expect(testRequests()).toHaveLength(1));
    await settle(150);
    expect(testRequests()).toHaveLength(1);
    expect(testRequests()[0]!.body).toMatchObject({ input_mode: "video_url", content_type: "video", video_url: LINK });
    expect(takeTestFrom()).toBeNull();
  });

  it("an Instagram reel left by its page runs ONE Test, as a video link", async () => {
    const reel = "https://www.instagram.com/reel/DgkqUK1xkF0/";
    leaveTestFrom({ url: reel, platform: "instagram" });
    await land(<Composer />);
    await waitFor(() => expect(testRequests()).toHaveLength(1));
    await settle(150);
    expect(testRequests()).toHaveLength(1);
    expect(testRequests()[0]!.body).toMatchObject({ input_mode: "video_url", content_type: "video", video_url: reel });
  });

  it("once the Test's card is in, the link is gone from the field and a further send runs no second Test", async () => {
    // The run answers and completes; the card request answers with a card.
    const base = global.fetch;
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === ANALYZE_ROUTE) {
        calls.push({ url: ANALYZE_ROUTE, body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
        const frames = `event: started\ndata: {"id":"run-1"}\n\nevent: complete\ndata: {}\n\n`;
        const body = new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode(frames));
            c.close();
          },
        });
        return { ok: true, status: 200, body, json: async () => ({}) } as unknown as Response;
      }
      return base(input, init);
    }) as typeof fetch;
    leaveTestFrom({ url: LINK, platform: "tiktok" });
    await land(<Composer />);
    await waitFor(() => expect(calls.some((c) => c.url.includes("/api/tools/test/card"))).toBe(true));
    const field = screen.getByTestId("thread-field");
    const text = within(field).getByRole("textbox") as HTMLTextAreaElement;
    await waitFor(() => expect(text.value).toBe(""));
    const send = field.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(send).toBeDisabled();
    fireEvent.click(send);
    fireEvent.submit(send.closest("form")!);
    await settle(150);
    expect(testRequests()).toHaveLength(1);
  });

  it("nothing left: nothing sent", async () => {
    await land(<Composer />);
    await settle(150);
    expect(testRequests()).toEqual([]);
  });

  it("an address alone sends nothing", async () => {
    window.history.replaceState({}, "", `/home?test=${encodeURIComponent(LINK)}`);
    await land(<Composer />);
    await settle(150);
    expect(testRequests()).toEqual([]);
  });

  it("not a blank new chat: taken and dropped, nothing sent; a blank new chat after it sends nothing", async () => {
    document.cookie = `${ACTIVE_THREAD_COOKIE}=t1; path=/`;
    openAnswer = { threadId: "t1", messages: [], simSeals: {} };
    leaveTestFrom({ url: LINK, platform: "tiktok" });
    await land(<Composer />);
    await settle(150);
    expect(testRequests()).toEqual([]);
    // Within the hand-off's minute, a new chat: no Test nobody asked for (it was taken by the first read).
    cleanup();
    document.cookie = `${ACTIVE_THREAD_COOKIE}=${NEW_THREAD_SENTINEL}; path=/`;
    openAnswer = { messages: [] };
    await land(<Composer />);
    await settle(150);
    expect(testRequests()).toEqual([]);
  });
});
