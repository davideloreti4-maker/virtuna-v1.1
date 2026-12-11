/** @vitest-environment happy-dom */
/**
 * The current audience (plan 2026-12-11, Task 2), under the new look (NEW_LOOK_ENABLED, with
 * AMBIENT_V2 and CONCEPT_V8 on, as the dev server runs):
 *   - an open chat's audience control names the chat's OWN pinned audience (`activeAudienceId` on
 *     `/api/threads/open`), whichever of the open-thread read and the audiences list lands first;
 *   - a chat with no pin, Home and a new chat name the creator's last-used audience;
 *   - a pick persists the last-used audience, and once that PUT settles the faces (the profile entry)
 *     and the You page's entries are read again.
 *
 * Everything here is the real composer, the real field and the real `useProfile` / `useYou` hooks.
 * Stand-ins only for what cannot run in a test: the network (`fetch`, answered per URL), the router
 * and the storage client.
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
import { useProfile } from "@/hooks/queries/use-profile";
import { useYou } from "@/hooks/queries/use-you";
import {
  ACTIVE_THREAD_COOKIE,
  NEW_THREAD_SENTINEL,
  clearActiveThreadCookie,
  setActiveThreadCookie,
} from "@/lib/threads/active-thread-cookie";
import { useBoardStore } from "@/stores/board-store";
import { useShellStore } from "@/stores/shell-store";

// ── the creator's audiences ──────────────────────────────────────────────────
const COOKS = "3f2a7c1e-5b6d-4e8f-9a0b-1c2d3e4f5a6b"; // pinned on the chat
const TESTS = "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"; // the last-used one
const LIFTS = "9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e"; // a third, pinned on another chat

const ownAudience = (id: string, name: string) => ({
  id,
  name,
  mode: "socials",
  is_general: false,
  is_preset: false,
  platform: "tiktok",
  goal_label: null,
  goal_intent: null,
  personas: [],
  source_account_id: `acct-${name}`,
});
const AUDIENCES = {
  audiences: [ownAudience(COOKS, "@nia.cooks"), ownAudience(TESTS, "@nia.tests"), ownAudience(LIFTS, "@nia.lifts")],
  lastAudienceId: TESTS,
};

/** One settled exchange in chat `id`, pinned to `pin` (null: no pin), as `/api/threads/open` returns it. */
function chat(id: string, pin: string | null, answer = "Start with the mirror shot.") {
  const at = "2026-12-11T00:00:00.000Z";
  return {
    threadId: id,
    messages: [
      { id: `${id}-u`, thread_id: id, role: "user", blocks: [{ type: "markdown", props: { text: "What should I film first?" } }], created_at: at },
      { id: `${id}-a`, thread_id: id, role: "assistant", blocks: [{ type: "markdown", props: { text: answer } }], created_at: at },
    ],
    simSeals: {},
    activeAudienceId: pin,
  };
}

// ── the network ──────────────────────────────────────────────────────────────
type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];
let threadFixture: unknown = { messages: [] };
/** While set, the request answers only once it settles (the test picks the order). */
let openGate: Promise<void> | null = null;
let audiencesGate: Promise<void> | null = null;
let lastAudienceGate: Promise<void> | null = null;

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

function installFetch() {
  calls = [];
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes("/api/threads/open")) {
      const answer = threadFixture; // as the server read it when the request arrived
      if (openGate) await openGate;
      return json(answer);
    }
    if (url.includes("/api/audiences")) {
      if (audiencesGate) await audiencesGate;
      return json(AUDIENCES);
    }
    if (url.includes("/api/settings/last-audience")) {
      if (lastAudienceGate) await lastAudienceGate;
      return json({ ok: true });
    }
    if (url.includes("/api/threads/list")) return json({ threads: [] });
    if (url.includes("/api/threads/library")) return json({ chats: [], next: null });
    if (url.includes("/api/tracked-accounts")) return json({ accounts: [] });
    if (url.includes("/api/saved")) return json({ items: [] });
    if (url.includes("/api/surfaces/drops")) return json({ drops: [] });
    if (url.includes("/api/surfaces/outlier-picks")) return json({ picks: [] });
    return json({});
  }) as typeof fetch;
}
const requests = (path: string) => calls.filter((c) => c.url.includes(path));
const bodyOf = (c: Call) => JSON.parse(String(c.init?.body ?? "{}")) as Record<string, unknown>;

// ── the page ─────────────────────────────────────────────────────────────────
const inField = () => within(screen.getByTestId("thread-field"));
/** The field's audience control, named for the audience it shows. */
const audienceControl = () => inField().getByRole("button", { name: /^Audience: / });
const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

/** The faces and the You page as the shell mounts them beside the composer: their real hooks. */
function Faces() {
  useProfile();
  useYou();
  return null;
}

/** The composer (and the faces' entries), once the open-thread read has gone out. */
async function renderComposer() {
  renderWithClient(
    <>
      <Composer />
      <Faces />
    </>,
  );
  await screen.findByTestId("thread-field");
  await waitFor(() => expect(requests("/api/threads/open").length).toBeGreaterThan(0));
}

/** Opens chat `id` as the shell does from the sidebar or Library. */
function openChat(id: string) {
  act(() => {
    setActiveThreadCookie(id);
    useBoardStore.getState().setActiveThreadId(id);
    useBoardStore.getState().switchThread();
  });
}

/** Picks an audience from the field's control, as a creator does. */
async function pickAudience(name: string) {
  fireEvent.click(audienceControl());
  const sheet = await screen.findByRole("dialog", { name: "Audience" });
  fireEvent.click(within(sheet).getByRole("button", { name }));
}

beforeEach(() => {
  cleanup();
  threadFixture = { messages: [] };
  openGate = null;
  audiencesGate = null;
  lastAudienceGate = null;
  useShellStore.setState({ fieldFocusSignal: 0, threadBack: null, threadTitleHint: null, libraryScroll: null });
  useBoardStore.setState({ activeThreadId: null });
  installFetch();
  // No pointer: the server opens the creator's newest chat (the fixture).
  clearActiveThreadCookie();
});

afterEach(() => {
  cleanup();
  document.cookie = `${ACTIVE_THREAD_COOKIE}=; path=/; max-age=0`;
  vi.restoreAllMocks();
});

describe("an open chat shows its own pinned audience", () => {
  it("the open-thread read lands first, then the audiences list (last-used @nia.tests): the chat's @nia.cooks", async () => {
    threadFixture = chat("t1", COOKS);
    const list = deferred();
    audiencesGate = list.promise;
    await renderComposer();
    expect(await screen.findByText("Start with the mirror shot.")).toBeInTheDocument();

    await act(async () => list.resolve());
    await waitFor(() => expect(requests("/api/audiences").length).toBeGreaterThan(0));
    await settle();

    expect(audienceControl()).toHaveAccessibleName("Audience: @nia.cooks");
  });

  it("the audiences list lands first (the pill shows last-used), then the open-thread read: the chat's @nia.cooks", async () => {
    threadFixture = chat("t1", COOKS);
    const open = deferred();
    openGate = open.promise;
    await renderComposer();
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.tests"));

    await act(async () => open.resolve());
    expect(await screen.findByText("Start with the mirror shot.")).toBeInTheDocument();
    await settle();

    expect(audienceControl()).toHaveAccessibleName("Audience: @nia.cooks");
  });

  it.each([
    ["the open-thread read first", "open"],
    ["the audiences list first", "list"],
  ] as const)("a chat with no pin shows the last-used audience (%s)", async (_label, first) => {
    threadFixture = chat("t1", null);
    const open = deferred();
    const list = deferred();
    openGate = open.promise;
    audiencesGate = list.promise;
    await renderComposer();

    await act(async () => (first === "open" ? open : list).resolve());
    await settle();
    await act(async () => (first === "open" ? list : open).resolve());
    expect(await screen.findByText("Start with the mirror shot.")).toBeInTheDocument();
    await settle();

    expect(audienceControl()).toHaveAccessibleName("Audience: @nia.tests");
  });

  it("switching chats follows each chat: its pin, else last-used; a new chat shows last-used", async () => {
    threadFixture = chat("t1", COOKS);
    await renderComposer();
    expect(await screen.findByText("Start with the mirror shot.")).toBeInTheDocument();
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.cooks"));

    threadFixture = chat("t2", LIFTS, "Film the gym first.");
    openChat("t2");
    expect(await screen.findByText("Film the gym first.")).toBeInTheDocument();
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.lifts"));

    threadFixture = chat("t3", null, "Film the kitchen first.");
    openChat("t3");
    expect(await screen.findByText("Film the kitchen first.")).toBeInTheDocument();
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.tests"));

    // A new chat (Home): no chat, so the last-used audience.
    threadFixture = chat("t1", COOKS);
    openChat("t1");
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.cooks"));
    threadFixture = { messages: [] };
    openChat(NEW_THREAD_SENTINEL);
    await waitFor(() => expect(screen.getByTestId("composer-shell")).toHaveAttribute("data-layout", "home"));
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.tests"));
  });

  it("a pick in a chat pins it and becomes last-used, and later chat switches still follow each chat", async () => {
    threadFixture = chat("t1", null);
    await renderComposer();
    expect(await screen.findByText("Start with the mirror shot.")).toBeInTheDocument();
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.tests"));

    await pickAudience("@nia.lifts");
    await waitFor(() => expect(requests("/api/settings/last-audience")).toHaveLength(1));
    expect(bodyOf(requests("/api/settings/last-audience")[0]!)).toEqual({ audienceId: LIFTS });
    await waitFor(() => expect(requests("/api/threads/t1").filter((c) => c.init?.method === "PATCH")).toHaveLength(1));
    expect(bodyOf(requests("/api/threads/t1").find((c) => c.init?.method === "PATCH")!)).toEqual({ active_audience_id: LIFTS });

    // After a pick, a chat pinned to another audience still shows its own.
    threadFixture = chat("t2", COOKS, "Film the gym first.");
    openChat("t2");
    expect(await screen.findByText("Film the gym first.")).toBeInTheDocument();
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.cooks"));

    // A chat with no pin shows the new last-used: the pick.
    threadFixture = chat("t3", null, "Film the kitchen first.");
    openChat("t3");
    expect(await screen.findByText("Film the kitchen first.")).toBeInTheDocument();
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.lifts"));
  });

  it("a pick made while a chat's read is out wins over that read's pin", async () => {
    threadFixture = chat("t1", COOKS);
    const open = deferred();
    openGate = open.promise;
    await renderComposer();
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.tests"));

    await pickAudience("@nia.lifts");
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.lifts"));
    await act(async () => open.resolve());
    expect(await screen.findByText("Start with the mirror shot.")).toBeInTheDocument();
    await settle();

    expect(audienceControl()).toHaveAccessibleName("Audience: @nia.lifts");
  });
});

describe("a pick refreshes the faces", () => {
  it("the PUT goes out, and once it settles the profile and the You page are read again", async () => {
    threadFixture = chat("t1", COOKS);
    await renderComposer();
    expect(await screen.findByText("Start with the mirror shot.")).toBeInTheDocument();
    await waitFor(() => expect(audienceControl()).toHaveAccessibleName("Audience: @nia.cooks"));
    await waitFor(() => expect(requests("/api/profile").length).toBeGreaterThan(0));
    await waitFor(() => expect(requests("/api/you").length).toBeGreaterThan(0));
    await settle();
    const profileReads = requests("/api/profile").length;
    const youReads = requests("/api/you").length;

    const put = deferred();
    lastAudienceGate = put.promise;
    await pickAudience("@nia.tests");
    await waitFor(() => expect(requests("/api/settings/last-audience")).toHaveLength(1));
    expect(requests("/api/settings/last-audience")[0]!.init?.method).toBe("PUT");
    expect(bodyOf(requests("/api/settings/last-audience")[0]!)).toEqual({ audienceId: TESTS });

    // Not before the PUT settles: the server's current account is still the old one.
    await settle(50);
    expect(requests("/api/profile")).toHaveLength(profileReads);
    expect(requests("/api/you")).toHaveLength(youReads);

    await act(async () => put.resolve());
    await waitFor(() => expect(requests("/api/profile")).toHaveLength(profileReads + 1));
    await waitFor(() => expect(requests("/api/you")).toHaveLength(youReads + 1));
    expect(audienceControl()).toHaveAccessibleName("Audience: @nia.tests");
  });
});
