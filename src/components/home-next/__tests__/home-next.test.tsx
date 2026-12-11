/** @vitest-environment happy-dom */

/**
 * HomeNext — Home with its real data: the profile, the chat list and Library's summary of the
 * chats through react-query, the real thread actions (the active-thread cookie, the board store,
 * the shell's back marker) and the real sidebar stores. Stand-ins only at the edges: `fetch`, the
 * router, `matchMedia`, the build's flag, and the clock for `recentRows`.
 */

import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { ToastProvider } from "@/components/ui/toast";
import type { ThreadSummary } from "@/hooks/queries";
import { useArchiveThread } from "@/hooks/queries/use-threads";
import type { LibraryChat, LibraryPage, LibrarySummary } from "@/lib/library/library-page";
import { queryKeys } from "@/lib/queries/query-keys";
import { clearActiveThreadCookie, getActiveThreadCookie } from "@/lib/threads/active-thread-cookie";
import { THREAD_TITLE_MAX } from "@/lib/threads/title";
import { useBoardStore } from "@/stores/board-store";
import { useShellStore } from "@/stores/shell-store";
import { useSidebarStore } from "@/stores/sidebar-store";

vi.setConfig({ testTimeout: 20_000 });

// Home is the new look's: a video's result is at /simulation/{id}.
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

// One object, as the real App Router returns.
const router = { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() };
vi.mock("next/navigation", () => ({
  usePathname: () => "/home",
  useRouter: () => router,
}));

import { HOME_RECENT_LIMIT, HomeNext, recentRows, summaryAgrees } from "../home-next";

const NOW = new Date("2026-11-23T10:00:00Z").getTime();
const HOUR = 3_600_000;

const thread = (id: string, title: string | null, hoursAgo = 2): ThreadSummary => ({
  id,
  title,
  updated_at: new Date(NOW - hoursAgo * HOUR).toISOString(),
  created_at: new Date(NOW - 48 * HOUR).toISOString(),
  pinned_at: null,
});

const NONE: LibrarySummary["counts"] = { hooks: 0, ideas: 0, scripts: 0, remixes: 0, videos: 0, texts: 0 };

/** A chat as Library's endpoint lists it (a plain chat unless told otherwise). */
function libraryChat(id: string, title: string | null, updatedAt: string, summary: Partial<LibrarySummary> = {}): LibraryChat {
  return {
    id,
    title,
    updatedAt,
    pinned: false,
    summary: { counts: NONE, lead: "chat", stage: "chat", sim: null, frame: null, videoPath: null, posted: null, ...summary },
  };
}

/** A chat of Library's list as the sidebar's short list holds it. */
const listed = (chat: LibraryChat): ThreadSummary => ({
  id: chat.id,
  title: chat.title,
  updated_at: chat.updatedAt,
  created_at: chat.updatedAt,
  pinned_at: null,
});

/** The screen on a phone (no media query matches). */
function stubMatchMedia() {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Every request Home made, by path and query. */
const requested = () => vi.mocked(fetch).mock.calls.map(([input]) => String(input));
const libraryRequests = () => requested().filter((url) => url.startsWith("/api/threads/library"));

function renderHomeNext(
  over: Partial<ComponentProps<typeof HomeNext>> = {},
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const onPickSkill = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <HomeNext field={<div data-testid="slot" />} activeSkill={null} onPickSkill={onPickSkill} onClearSkill={vi.fn()} onFill={vi.fn()} onUpload={vi.fn()} {...over} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { onPickSkill, qc };
}

describe("recentRows", () => {
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("leaves untitled chats out and takes the three last written to", () => {
    const rows = recentRows([
      thread("a", null),
      thread("b", "Meal prep for busy students"),
      thread("c", ""),
      thread("d", "Fake a $10M camera move", 24),
      thread("e", "  "),
      thread("f", "Morning routine, no cuts", 72),
      thread("g", "Ideas for next week", 96),
    ]);
    expect(HOME_RECENT_LIMIT).toBe(3);
    expect(rows.map((row) => row.id)).toEqual(["b", "d", "f"]);
  });

  it("is by last message, not the sidebar's order: an old pinned chat does not lead", () => {
    // The list arrives pinned first (the sidebar's order).
    const pinned = { ...thread("p", "Pinned in the summer", 118 * 24), pinned_at: new Date(NOW - 100 * 24 * HOUR).toISOString() };
    const rows = recentRows([pinned, thread("x", "Three days ago", 72), thread("y", "Today", 1), thread("z", "Yesterday", 26)]);
    expect(rows.map((row) => row.id)).toEqual(["y", "z", "x"]);
  });

  it("past a week a chat shows its date, with the year once it is not this one", () => {
    const rows = recentRows([thread("a", "Last month", 30 * 24), thread("b", "Last year", 400 * 24), thread("c", "Six days", 6 * 24)]);
    expect(rows.map((row) => row.when)).toEqual(["6d ago", "Oct 24", "Oct 19, 2025"]);
  });

  it("says when each was last written to", () => {
    const rows = recentRows([thread("b", "Meal prep", 2), thread("d", "Camera move", 24), thread("f", "Routine", 72)]);
    expect(rows.map((row) => row.when)).toEqual(["2h ago", "1d ago", "3d ago"]);
  });

  it("shows a title as the headers do: trimmed, and a cap-long one cut at a word", () => {
    const long = `${"word ".repeat(20)}`.slice(0, THREAD_TITLE_MAX);
    const rows = recentRows([thread("a", "  Meal prep  "), thread("b", long)]);
    expect(rows[0]!.title).toBe("Meal prep");
    expect(rows[1]!.title.endsWith("…")).toBe(true);
    expect(rows[1]!.title.length).toBeLessThanOrEqual(THREAD_TITLE_MAX);
  });

  it("is empty while the list is not loaded", () => {
    expect(recentRows(undefined)).toEqual([]);
  });
});

describe("summaryAgrees: does Library's summary still say what the sidebar's list says?", () => {
  const iso = (hoursAgo: number) => new Date(NOW - hoursAgo * HOUR).toISOString();
  const a = libraryChat("a", "Meal prep", iso(1));
  const b = libraryChat("b", null, iso(2), { lead: "video" });
  const c = libraryChat("c", "Camera move", iso(3));

  it("with no list to hold it to, it agrees", () => {
    expect(summaryAgrees([a, b, c], undefined)).toBe(true);
  });

  it("the same chats, times and titles agree, whatever order the list is in", () => {
    expect(summaryAgrees([a, b, c], [c, a, b].map(listed))).toBe(true);
  });

  it("a chat renamed since does not", () => {
    expect(summaryAgrees([a, b, c], [{ ...listed(a), title: "Meal prep, week 2" }, listed(b), listed(c)])).toBe(false);
  });

  it("an untitled chat the list has since named (its read-repair) still agrees: Library names it for what it holds", () => {
    expect(summaryAgrees([a, b, c], [listed(a), { ...listed(b), title: "What should I film first?" }, listed(c)])).toBe(true);
  });

  it("a chat written to since, or gone from the list, does not", () => {
    expect(summaryAgrees([a, b, c], [{ ...listed(a), updated_at: iso(0.1) }, listed(b), listed(c)])).toBe(false);
    expect(summaryAgrees([a, b, c], [listed(b), listed(c)])).toBe(false);
  });

  it("a titled chat newer than the oldest shown and not shown does not; an older one, or an untitled one, may be missing", () => {
    expect(summaryAgrees([a, b, c], [...[a, b, c].map(listed), thread("n", "New since", 0.5)])).toBe(false);
    expect(summaryAgrees([a, b, c], [...[a, b, c].map(listed), thread("o", "Older", 30)])).toBe(true);
    expect(summaryAgrees([a, b, c], [...[a, b, c].map(listed), thread("u", null, 0.5)])).toBe(true);
  });

  it("an empty first page agrees only with a list that has no titled chat", () => {
    expect(summaryAgrees([], [thread("u", null, 1)])).toBe(true);
    expect(summaryAgrees([], [thread("t", "Meal prep", 1)])).toBe(false);
  });
});

describe("HomeNext", () => {
  const THREADS = [thread("t1", "Meal prep for busy students", 2), thread("t2", "Fake a $10M camera move", 24)];
  // Library's summary of the same two chats (plain chats).
  const LIBRARY: LibraryPage = { chats: THREADS.map((t) => libraryChat(t.id, t.title, t.updated_at)), next: null };

  beforeEach(() => {
    stubMatchMedia();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/profile")) {
          return new Response(JSON.stringify({ name: "Nia Long", avatar: null, email: "x" }), { status: 200 });
        }
        if (url.endsWith("/api/threads/list")) {
          return new Response(JSON.stringify({ threads: THREADS }), { status: 200 });
        }
        if (url.endsWith("/api/threads/library")) return json(LIBRARY);
        return new Response("{}", { status: 404 });
      }),
    );
    router.push.mockReset();
    clearActiveThreadCookie();
    useBoardStore.setState({ activeThreadId: null });
    // The sidebar open, as on a wide window where the creator never chose.
    useSidebarStore.setState({ isCollapsed: false });
    useShellStore.setState({ autoRail: false });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const renderHome = renderHomeNext;

  it("every skill is in the card, by stage, at every width: no More chip (owner 2026-12-05)", async () => {
    renderHome();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    const steps = within(screen.getByRole("group", { name: "Stage" })).getAllByRole("button");
    expect(steps.map((b) => b.getAttribute("aria-label"))).toEqual(["Find what works", "Plan a video", "Before you post"]);
    for (const name of ["Explore", "Remix", "My account"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
    await screen.findByRole("button", { name: "Meal prep for busy students" });
  });

  it("a failing profile request shows the nameless greeting after the first attempt, not after every retry (B6)", async () => {
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) =>
      String(input).endsWith("/api/profile") ? new Response("{}", { status: 500 }) : base(input, init),
    );
    // Retries on, a minute apart: the query stays pending for minutes, as in the app.
    const qc = new QueryClient({ defaultOptions: { queries: { retry: 3, retryDelay: 60_000 } } });
    renderHome({}, qc);
    const heading = screen.getByRole("heading", { level: 1 });
    await waitFor(() => expect(heading).toHaveTextContent(/^Good (morning|afternoon|evening)\.$/));
    expect(heading).not.toHaveAttribute("aria-busy");
    // Still retrying: the greeting did not wait for the query to give up.
    expect(qc.getQueryState(queryKeys.profile.current())?.status).toBe("pending");
  });

  const recentSection = () => screen.getByRole("heading", { name: "Recent" }).closest("section");

  it("holds the heading until the profile has answered: no nameless greeting", async () => {
    let answer!: (response: Response) => void;
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (input, init) =>
      String(input).endsWith("/api/profile") ? new Promise<Response>((resolve) => (answer = resolve)) : base(input, init),
    );
    renderHome();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveAttribute("aria-busy", "true");
    expect(heading.textContent?.trim()).toBe("");
    await waitFor(() => expect(answer).toBeTypeOf("function"));
    answer(new Response(JSON.stringify({ name: "Nia Long", avatar: null, email: "x" }), { status: 200 }));
    await waitFor(() => expect(heading).toHaveTextContent(/^Good (morning|afternoon|evening), Nia\.$/));
    expect(heading).not.toHaveAttribute("aria-busy");
  });

  it("Home's top bar carries the menu at its left and New chat at its right (owner 2026-12-10, the Claude app)", async () => {
    useShellStore.setState({ drawerOpen: false, accountFace: { picture: null, initials: "NL" } });
    onTestFinished(() => useShellStore.setState({ drawerOpen: false, accountFace: null }));
    renderHome();
    const opener = screen.getByRole("button", { name: "Open menu" });
    expect(opener).toHaveAttribute("aria-expanded", "false");
    // First in the phone's top bar; New chat last; no link to You is left on Home.
    const bar = opener.closest<HTMLElement>("[data-place-bar]")!;
    const buttons = bar.querySelectorAll("button");
    expect(buttons[0]).toBe(opener);
    expect(buttons[buttons.length - 1]).toHaveAccessibleName("New chat");
    expect(screen.queryByRole("link", { name: "You" })).toBeNull();
    fireEvent.click(opener);
    expect(useShellStore.getState().drawerOpen).toBe(true);
    expect(opener).toHaveAttribute("aria-expanded", "true");
    await screen.findByRole("button", { name: "Meal prep for busy students" });
  });

  it("greets the creator by first name and lists their chats", async () => {
    renderHome();
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Good (morning|afternoon|evening), Nia\.$/),
    );
    expect(await screen.findByRole("button", { name: "Meal prep for busy students" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fake a $10M camera move" })).toBeInTheDocument();
  });

  it("a chat row opens that chat (the real openThread: the cookie points at it)", async () => {
    renderHome();
    fireEvent.click(await screen.findByRole("button", { name: "Fake a $10M camera move" }));
    expect(getActiveThreadCookie()).toBe("t2");
    expect(useBoardStore.getState().activeThreadId).toBe("t2");
    expect(router.push).toHaveBeenCalledWith("/home");
  });

  it("shows no balance, and a card picks its skill", async () => {
    const { onPickSkill } = renderHome();
    expect(screen.queryByText(/credits?$/)).toBeNull();
    // A phone: Hooks is a row in the card's second step.
    fireEvent.click(within(screen.getByRole("group", { name: "Stage" })).getByRole("button", { name: "Plan a video" }));
    fireEvent.click(screen.getByRole("button", { name: "Hooks" }));
    expect(onPickSkill).toHaveBeenCalledWith("hooks");
    await screen.findByRole("button", { name: "Meal prep for busy students" });
  });

  it("with the sidebar open, Recent is the phone's only (the sidebar lists the same chats)", async () => {
    renderHome();
    await screen.findByRole("button", { name: "Meal prep for busy students" });
    expect(recentSection()).toHaveClass("md:hidden");
  });

  it("with the sidebar as the rail, Recent shows on desktop too", async () => {
    useSidebarStore.setState({ isCollapsed: true });
    renderHome();
    await screen.findByRole("button", { name: "Meal prep for busy students" });
    expect(recentSection()).not.toHaveClass("md:hidden");
  });

  it("the narrow-window rail counts as the rail", async () => {
    useShellStore.setState({ autoRail: true });
    renderHome();
    await screen.findByRole("button", { name: "Meal prep for busy students" });
    expect(recentSection()).not.toHaveClass("md:hidden");
  });
});

describe("HomeNext — no earned line (owner 2026-12-10: \"remove the earned line\")", () => {
  beforeEach(() => {
    stubMatchMedia();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/profile")) return json({ name: "Nia Long", avatar: null, email: "x" });
        if (url.endsWith("/api/threads/list")) return json({ threads: [] });
        if (url.startsWith("/api/threads/library")) return json({ chats: [], next: null });
        if (url === "/api/earn") return json({ link: "x", code: "x", name: "Nia", joined: 0, whop: null });
        return json({}, 404);
      }),
    );
    useSidebarStore.setState({ isCollapsed: false });
    useShellStore.setState({ autoRail: false });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not ask Earn and draws no line under the greeting", async () => {
    renderHomeNext();
    await screen.findByRole("heading", { level: 1, name: /Nia/ });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(requested().filter((url) => url.startsWith("/api/earn"))).toEqual([]);
    expect(document.querySelector('[data-part="money"], [data-part="identity"]')).toBeNull();
    expect(screen.queryByText(/earned/)).toBeNull();
  });
});

describe("HomeNext — the stats line (plan 2026-12-11-home-stats-line)", () => {
  const STATS = {
    accountId: "acct-1",
    platform: "tiktok",
    handle: "nia.tests",
    followers: 12_400,
    avgViews: 38_000,
    engagement: 0.061,
    countedOn: "2026-12-11",
    stale: false,
  };
  const ACCOUNT = { platform: "tiktok", handle: "nia.tests", displayName: "Nia Tests", avatar: null };
  let statsAnswers: unknown[];
  /** The profile's current account, in turn (the last one kept), as the audience picks change it. */
  let accounts: unknown[];
  let profileHeld: Promise<void> | null;
  let statsHeld: Promise<void> | null;
  let refreshAnswer: () => Response;

  beforeEach(() => {
    stubMatchMedia();
    localStorage.clear();
    statsAnswers = [];
    accounts = [ACCOUNT];
    profileHeld = null;
    statsHeld = null;
    refreshAnswer = () => json({ refreshed: true, stats: { ...STATS, stale: false } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/profile")) {
          if (profileHeld) await profileHeld;
          return json({ name: "Nia Long", avatar: null, email: "x", account: accounts.length > 1 ? accounts.shift() : accounts[0] });
        }
        if (url.endsWith("/api/threads/list")) return json({ threads: [] });
        if (url.startsWith("/api/threads/library")) return json({ chats: [], next: null });
        if (url === "/api/account-stats/refresh" && init?.method === "POST") return refreshAnswer();
        if (url === "/api/account-stats") {
          if (statsHeld) await statsHeld;
          // The queued answers in turn, the last one kept; none queued: STATS.
          return json({ stats: statsAnswers.length === 0 ? STATS : statsAnswers.length > 1 ? statsAnswers.shift() : statsAnswers[0] });
        }
        return json({}, 404);
      }),
    );
    useSidebarStore.setState({ isCollapsed: false });
    useShellStore.setState({ autoRail: false });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const statsRequests = () => requested().filter((url) => url === "/api/account-stats");
  const refreshCalls = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url) === "/api/account-stats/refresh");
  const settle = () => act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));
  const line = () => document.querySelector<HTMLElement>('[data-part="stats"]');

  it("the figures with the picture and the greeting, by default, from one read", async () => {
    renderHomeNext();
    await waitFor(() => expect(line()?.textContent).toContain("12.4K"));
    const shown = line()!;
    // The page's header: the picture, the greeting, the figures (the phone draws the picture and the figures in a row).
    const profile = shown.parentElement!;
    expect(profile).toHaveAttribute("data-part", "profile");
    expect([...profile.children].map((c) => c.getAttribute("data-part"))).toEqual(["face", "head", "stats"]);
    expect(shown.previousElementSibling).toContainElement(screen.getByRole("heading", { level: 1 }));
    expect([...shown.querySelectorAll("dd")].map((d) => d.textContent)).toEqual(["12.4K", "38K", "6.1%"]);
    expect([...shown.querySelectorAll("dt")].map((d) => d.textContent)).toEqual(["Followers", "Avg views", "Engagement"]);
    await settle();
    expect(statsRequests()).toEqual(["/api/account-stats"]);
    expect(refreshCalls()).toEqual([]); // fresh figures: nothing read again
  });

  it("no line to draw (no account, no snapshot): Home as before, nothing under the greeting", async () => {
    statsAnswers = [null];
    renderHomeNext();
    await waitFor(() => expect(statsRequests()).toHaveLength(1));
    await settle();
    expect(line()).toBeNull();
    // Today's Home: the picture above the greeting, each its own part of the page.
    const head = screen.getByRole("heading", { level: 1 }).parentElement!;
    expect(head.parentElement).toHaveAttribute("data-part", "page");
    expect(head.previousElementSibling).toHaveAttribute("data-part", "face");
    expect(head.nextElementSibling).toHaveAttribute("data-part", "skill-guide");
    expect(document.querySelector('[data-part="profile"]')).toBeNull();
  });

  it("a failed read: no line", async () => {
    vi.mocked(fetch).mockImplementation(async (input) =>
      String(input) === "/api/account-stats" ? json({ error: "server_error" }, 500) : json({ name: "Nia Long", avatar: null, email: "x", account: ACCOUNT }),
    );
    renderHomeNext();
    await waitFor(() => expect(statsRequests()).toHaveLength(1));
    await settle();
    expect(line()).toBeNull();
  });

  it("while an account's figures are on their way, the row holds its place unseen, so nothing moves when they land", async () => {
    let release!: () => void;
    statsHeld = new Promise<void>((resolve) => (release = resolve));
    renderHomeNext();
    await waitFor(() => expect(line()).toHaveAttribute("data-pending"));
    expect(line()).toHaveClass("invisible");
    release();
    await waitFor(() => expect(line()).not.toHaveAttribute("data-pending"));
    expect(line()).not.toHaveClass("invisible");
    expect(line()!.textContent).toContain("12.4K");
  });

  it("no account on the profile: no held row while the figures are asked for", async () => {
    let release!: () => void;
    statsHeld = new Promise<void>((resolve) => (release = resolve));
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/profile")) return json({ name: "Nia Long", avatar: null, email: "x", account: null });
      if (url === "/api/account-stats") {
        await statsHeld;
        return json({ stats: null });
      }
      return json({ threads: [], chats: [], next: null });
    });
    renderHomeNext();
    await screen.findByRole("heading", { level: 1, name: /Nia/ });
    await settle();
    expect(line()).toBeNull();
    release();
  });

  it("an audience pick (the profile key invalidated) redraws the line with the new account's figures", async () => {
    statsAnswers = [STATS, { ...STATS, accountId: "acct-2", platform: "youtube", followers: 820, avgViews: null, engagement: null }];
    accounts = [ACCOUNT, { ...ACCOUNT, platform: "youtube" }];
    const { qc } = renderHomeNext();
    await waitFor(() => expect(line()?.textContent).toContain("12.4K"));
    await act(() => qc.invalidateQueries({ queryKey: queryKeys.profile.current() }));
    await waitFor(() => expect(line()?.textContent).toContain("820"));
    expect([...line()!.querySelectorAll("dt")].map((d) => d.textContent)).toEqual(["Subscribers"]);
  });

  it("stale figures show at once, the account is read again once in the background, then the new figures", async () => {
    statsAnswers = [{ ...STATS, stale: true, countedOn: "2026-12-01" }, { ...STATS, followers: 13_100 }];
    renderHomeNext();
    // The stored figures, not waiting for the read.
    await waitFor(() => expect(line()?.textContent).toContain("12.4K"));
    await waitFor(() => expect(line()?.textContent).toContain("13.1K"));
    expect(refreshCalls()).toHaveLength(1);
    const [, init] = refreshCalls()[0]!;
    expect(init).toMatchObject({ method: "POST", headers: { "Content-Type": "application/json" } });
    // The profile was read again too (the picture may have come with the refresh).
    expect(requested().filter((url) => url.endsWith("/api/profile"))).toHaveLength(2);
  });

  it("right after a pick, the old account's figures never stand under the new picture: the row holds until both agree", async () => {
    const NEW = { ...ACCOUNT, handle: "nia.cooks", platform: "instagram" };
    statsAnswers = [STATS, { ...STATS, accountId: "acct-2", handle: "nia.cooks", platform: "instagram", followers: 820 }];
    accounts = [ACCOUNT, NEW];
    const { qc } = renderHomeNext();
    await waitFor(() => expect(line()?.textContent).toContain("12.4K"));

    // The pick: the profile answers first (the new account); the figures are still the old account's, in the cache.
    let release!: () => void;
    statsHeld = new Promise<void>((resolve) => (release = resolve));
    await act(() => qc.invalidateQueries({ queryKey: queryKeys.profile.current(), refetchType: "none" }));
    await act(() => qc.refetchQueries({ queryKey: queryKeys.profile.current(), exact: true }));
    await waitFor(() => expect(line()).toHaveAttribute("data-pending"));
    expect(line()).toHaveClass("invisible");
    expect(line()!.textContent).not.toContain("12.4K");

    // The figures land for the same account: drawn.
    release();
    await act(() => qc.refetchQueries({ queryKey: [...queryKeys.profile.current(), "stats"] }));
    await waitFor(() => expect(line()?.textContent).toContain("820"));
    expect(line()).not.toHaveAttribute("data-pending");
  });

  it("once per account per day in this browser: Home shown again does not ask again", async () => {
    statsAnswers = [{ ...STATS, stale: true }];
    refreshAnswer = () => json({ refreshed: false, reason: "failed" });
    renderHomeNext();
    await waitFor(() => expect(refreshCalls()).toHaveLength(1));
    cleanup();
    renderHomeNext();
    await waitFor(() => expect(line()?.textContent).toContain("12.4K"));
    await settle();
    expect(refreshCalls()).toHaveLength(1);
  });

  it("the empty chat (New chat): no line and nothing asked", async () => {
    renderHomeNext({ mode: "chat" });
    await screen.findByRole("heading", { level: 1, name: "What are we making?" });
    await settle();
    expect(statsRequests()).toEqual([]);
    expect(line()).toBeNull();
  });
});

describe("HomeNext — Recent from Library's summary (Library plan, Task 7)", () => {
  // Times from the real clock, so the lines read "2h ago".
  const at = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();

  let A: LibraryChat;
  let B: LibraryChat;
  let C: LibraryChat;
  let D: LibraryChat;
  /** C again, written to 12 minutes ago (three hooks since its script). */
  let C2: LibraryChat;
  /** The sidebar's short list (`/api/threads/list`). */
  let threadList: ThreadSummary[];
  /**
   * What `/api/threads/library` answers, in turn; the last one again once the others are used. A
   * number is a status; a promise is an answer still on its way.
   */
  let libraryAnswers: Array<LibraryPage | number | Promise<LibraryPage | number>>;
  /** How long each answer of `/api/threads/library` takes, as over a network (ms). */
  let libraryDelay: number;

  beforeEach(() => {
    A = libraryChat("c-a", "Hook formats, the $400 test", at(2), {
      counts: { ...NONE, hooks: 3 },
      lead: "hooks",
      stage: "simulated",
      sim: { number: 66, measure: "stop", at: at(2), kind: "hooks", link: { type: "text", key: "k-a", as: "hook" } },
    });
    // Untitled: a video brought in and simulated.
    B = libraryChat("c-b", null, at(5), {
      counts: { ...NONE, videos: 1 },
      lead: "video",
      stage: "simulated",
      sim: { number: 38, measure: "end", at: at(5), kind: "video", link: { type: "video", analysisId: "a1" } },
      frame: "/frames/b.jpg",
    });
    C = libraryChat("c-c", "Morning routine, no cuts", at(24), { counts: { ...NONE, scripts: 1 }, lead: "script", stage: "draft" });
    D = libraryChat("c-d", "Ideas for next week", at(72));
    C2 = { ...C, updatedAt: at(0.2), summary: { ...C.summary, counts: { ...NONE, scripts: 1, hooks: 3 }, lead: "hooks" } };
    threadList = [A, B, C, D].map(listed);
    libraryAnswers = [{ chats: [A, B, C, D], next: "cursor-1" }];
    libraryDelay = 0;

    stubMatchMedia();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/profile")) return json({ name: "Nia Long", avatar: null, email: "x" });
        if (url.endsWith("/api/threads/list")) return json({ threads: threadList });
        if (url.startsWith("/api/threads/library")) {
          if (libraryDelay > 0) await new Promise((resolve) => setTimeout(resolve, libraryDelay));
          const answer = await (libraryAnswers.length > 1 ? libraryAnswers.shift()! : libraryAnswers[0]!);
          return typeof answer === "number" ? json({}, answer) : json(answer);
        }
        if (init?.method === "DELETE" && url.startsWith("/api/threads/")) return json({ success: true });
        return json({}, 404);
      }),
    );
    router.push.mockReset();
    clearActiveThreadCookie();
    useBoardStore.setState({ activeThreadId: null });
    useSidebarStore.setState({ isCollapsed: false });
    useShellStore.setState({ autoRail: false, threadBack: null, threadTitleHint: null, libraryScroll: null });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const section = () => screen.getByRole("heading", { name: "Recent" }).closest("section")!;
  const textOf = (ids: string | null) =>
    (ids ?? "")
      .split(" ")
      .filter(Boolean)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
  /** Recent's rows as a reader hears them: each row's name and description, in order. */
  const rows = () =>
    within(section())
      .getAllByRole("button")
      .map((button) => ({ name: textOf(button.getAttribute("aria-labelledby")), description: textOf(button.getAttribute("aria-describedby")) }));
  const names = () => rows().map((row) => row.name);
  const lines = () => rows().map((row) => row.description);
  const itemOf = (name: string) => screen.getByRole("button", { name }).closest("li")!;
  const settle = (ms = 50) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });

  it("Recent is the first page's first three chats, in its order, each as Library draws it", async () => {
    // The sidebar's list puts a pinned chat first; Recent follows the endpoint (last written to).
    threadList = [{ ...listed(D), pinned_at: at(100) }, ...[A, B, C].map(listed)];
    renderHomeNext();
    await waitFor(() => expect(names()).toEqual(["Hook formats, the $400 test", "Video simulation", "Morning routine, no cuts"]));
    expect(lines()).toEqual(["3 hooks · tested 2h ago", "Video · tested 5h ago", "Script · 1d ago"]);

    // Each tile: the mark of what the chat holds, or the video's picture.
    expect(itemOf("Hook formats, the $400 test").querySelector('[data-part="mark"]')).toHaveAttribute("data-kind", "hooks");
    expect(itemOf("Video simulation").querySelector('[data-part="thumb"] img')).toHaveAttribute("src", "/frames/b.jpg");
    expect(itemOf("Morning routine, no cuts").querySelector('[data-part="mark"]')).toHaveAttribute("data-kind", "script");

    // A gauge for each simulated chat, a link to its result; none for the draft.
    expect(screen.getByRole("link", { name: "66% would stop to watch: open the result for Hook formats, the $400 test" })).toHaveAttribute(
      "href",
      "/simulation/hook/c-a/k-a",
    );
    expect(screen.getByRole("link", { name: "38% watch to the end: open the result for Video simulation" })).toHaveAttribute("href", "/simulation/a1");
    expect(within(itemOf("Morning routine, no cuts")).queryByRole("link")).toBeNull();

    // One page, asked once: Home never pages further.
    await settle();
    expect(libraryRequests()).toEqual(["/api/threads/library"]);
  });

  // After posting (plan 2026-11-24-after-posting, Task 4): the same line as Library's row, through
  // the same row data; the gauge stays what Attila said; Home starts no read of a post.
  it("a posted chat's row says what the post did (Library's phone line), its mark on its own line in its tone's colour; the gauge is what Attila said; Home reads no post", async () => {
    const P = libraryChat("c-p", "Stop buying snacks, do this", at(1), {
      counts: { ...NONE, hooks: 5 },
      lead: "hooks",
      stage: "posted",
      sim: { number: 67, measure: "stop", at: at(100), kind: "hooks", link: { type: "text", key: "k-p", as: "hook" } },
      posted: {
        id: "post-c-p",
        threadId: "c-p",
        pieceKey: "k-p",
        said: { number: 67, measure: "stop" },
        state: "final",
        linkedAt: at(95),
        postedAt: at(96),
        finalAt: at(24),
        numbers: { views: 31_000, likes: 2_100, comments: 84, shares: 310, saves: 420 },
        usual: { ratio: 1.8, tone: "above" },
        handle: "nia.cooks",
        href: "https://www.tiktok.com/@nia.cooks/video/7301444403323456789",
        // Owed a read: Library would ask for one; Home never does.
        due: true,
      },
    });
    const R = libraryChat("c-r", "Lentils, three ways", at(1.5), {
      counts: { ...NONE, hooks: 2 },
      lead: "hooks",
      stage: "posted",
      sim: { number: 61, measure: "stop", at: at(100), kind: "hooks", link: { type: "text", key: "k-r", as: "hook" } },
      posted: { ...P.summary.posted!, id: "post-c-r", threadId: "c-r", state: "reading", postedAt: null, finalAt: null, numbers: null, usual: null, handle: null, href: null },
    });
    libraryAnswers = [{ chats: [P, R, A], next: null }];
    threadList = [P, R, A].map(listed);
    renderHomeNext();
    await waitFor(() => expect(names()).toEqual(["Stop buying snacks, do this", "Lentils, three ways", "Hook formats, the $400 test"]));
    // Library's phone line at every width (Home has no column), heard once (ruling 30).
    expect(screen.getByRole("button", { name: "Stop buying snacks, do this" })).toHaveAccessibleDescription("Posted 4d ago · 31K views 1.8× your usual");
    expect(screen.getByRole("button", { name: "Lentils, three ways" })).toHaveAccessibleDescription("Posted · reading the post");
    expect(screen.getByRole("button", { name: "Hook formats, the $400 test" })).toHaveAccessibleDescription("3 hooks · tested 2h ago");

    const item = itemOf("Stop buying snacks, do this");
    // No form that switches at 768: the phone's line is the only one.
    expect(item.querySelector('[data-part="phone-line"]')).not.toHaveClass("md:hidden");
    expect(item.querySelector('[data-part="desk-line"]')).toBeNull();
    // The numbers one unbroken piece; the mark on its own line, no separator before it, in its colour.
    const pieces = Array.from(item.querySelectorAll('[data-part="piece"]'));
    expect(pieces.map((piece) => piece.textContent?.replace(/·/g, "").trim())).toEqual(["Posted 4d ago", "31K views"]);
    for (const piece of pieces) expect(piece).toHaveClass("whitespace-nowrap");
    const usual = item.querySelector('[data-part="usual"]')!;
    expect(usual.textContent).toBe("1.8× your usual");
    expect(usual).toHaveClass("block", "whitespace-nowrap", "text-above");
    // The posted line may wrap; the others stay one line, cut.
    const lineOf = (name: string) => document.getElementById(screen.getByRole("button", { name }).getAttribute("aria-describedby")!)!;
    expect(lineOf("Stop buying snacks, do this")).not.toHaveClass("truncate");
    expect(lineOf("Hook formats, the $400 test")).toHaveClass("truncate");

    expect(screen.getByRole("link", { name: "67% would stop to watch: open the result for Stop buying snacks, do this" })).toHaveAccessibleDescription("");
    // Nothing else coloured, no menu.
    expect(section().querySelectorAll(".text-above, .text-below-text")).toHaveLength(1);
    expect(within(section()).queryByRole("button", { name: /^More/ })).toBeNull();
    await settle();
    expect(requested().filter((url) => url.startsWith("/api/posted"))).toEqual([]);
  });

  it("Recent is the three chats written to last, not the page's first three: old pinned chats heading the page do not show", async () => {
    // The endpoint lists pinned chats first, most recently pinned first.
    const summer = { ...libraryChat("c-p1", "Pinned in the summer", at(24 * 120)), pinned: true };
    const month = { ...libraryChat("c-p2", "Pinned last month", at(24 * 30)), pinned: true };
    libraryAnswers = [{ chats: [summer, month, A, B, C, D], next: "cursor-1" }];
    threadList = [summer, month, A, B, C, D].map((chat) => ({ ...listed(chat), pinned_at: chat.pinned ? at(1) : null }));
    renderHomeNext();
    await waitFor(() => expect(lines()).toEqual(["3 hooks · tested 2h ago", "Video · tested 5h ago", "Script · 1d ago"]));
    expect(names()).toEqual(["Hook formats, the $400 test", "Video simulation", "Morning routine, no cuts"]);
    await settle();
    expect(libraryRequests()).toEqual(["/api/threads/library"]);
  });

  it("a pinned chat written to lately is among them, in its place by last message", async () => {
    const lately = { ...C2, pinned: true };
    const summer = { ...libraryChat("c-p1", "Pinned in the summer", at(24 * 120)), pinned: true };
    libraryAnswers = [{ chats: [summer, lately, A, B, D], next: null }];
    threadList = [summer, lately, A, B, D].map(listed);
    renderHomeNext();
    await waitFor(() => expect(lines()).toEqual(["3 hooks · 12m ago", "3 hooks · tested 2h ago", "Video · tested 5h ago"]));
    expect(names()).toEqual(["Morning routine, no cuts", "Hook formats, the $400 test", "Video simulation"]);
  });

  it("while the summary is out, Recent is the list's titles and times; then each row grows its tile, line and gauge", async () => {
    let answer!: (page: LibraryPage) => void;
    libraryAnswers = [new Promise<LibraryPage>((resolve) => (answer = resolve))];
    renderHomeNext();
    await waitFor(() => expect(names()).toEqual(["Hook formats, the $400 test", "Morning routine, no cuts", "Ideas for next week"]));
    expect(lines()).toEqual(["2h ago", "1d ago", "3d ago"]);
    // Each row already in the summary row's shape: the plain chat mark, no picture.
    expect([...section().querySelectorAll('[data-part="mark"]')].map((mark) => mark.getAttribute("data-kind"))).toEqual(["chat", "chat", "chat"]);
    expect(section().querySelector('[data-part="thumb"]')).toBeNull();
    expect(screen.queryByRole("link", { name: /: open the result for / })).toBeNull();
    expect(libraryRequests()).toHaveLength(1);

    await act(async () => answer({ chats: [A, B, C, D], next: null }));
    await waitFor(() => expect(lines()).toEqual(["3 hooks · tested 2h ago", "Video · tested 5h ago", "Script · 1d ago"]));
    expect(names()).toEqual(["Hook formats, the $400 test", "Video simulation", "Morning routine, no cuts"]);
  });

  it("the summary landing on the same three chats keeps the rows: same order, same ids, same elements, same height (fix round 1)", async () => {
    let answer!: (page: LibraryPage) => void;
    libraryAnswers = [new Promise<LibraryPage>((resolve) => (answer = resolve))];
    threadList = [A, C, D].map(listed);
    renderHomeNext();
    await waitFor(() => expect(lines()).toEqual(["2h ago", "1d ago", "3d ago"]));
    const before = within(section()).getAllByRole("button");
    const ids = () => within(section()).getAllByRole("listitem").map((item) => item.getAttribute("data-chat"));
    const idsBefore = ids();
    expect(idsBefore).toEqual(["c-a", "c-c", "c-d"]);

    await act(async () => answer({ chats: [A, C, D], next: null }));
    await waitFor(() => expect(lines()).toEqual(["3 hooks · tested 2h ago", "Script · 1d ago", "Chat · 3d ago"]));
    const after = within(section()).getAllByRole("button");
    expect(ids()).toEqual(idsBefore);
    expect(after).toHaveLength(3);
    after.forEach((button, i) => {
      // The same element, not a new row drawn in its place, and the same height.
      expect(button).toBe(before[i]);
      expect(button).toHaveClass("min-h-[72px]");
    });
  });

  it("a Home load with the Library's pages in the cache asks for one page, never theirs (fix round 1)", async () => {
    // The Library was open before: its own entry holds three pages.
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["library", "chats", ""], {
      pages: [{ chats: [A, B, C], next: "cursor-1" }, { chats: [D], next: "cursor-2" }, { chats: [], next: null }],
      pageParams: [null, "cursor-1", "cursor-2"],
    });
    // Behind the list, so Home also asks once more.
    threadList = [listed(C2), ...[A, B, D].map(listed)];
    libraryAnswers = [{ chats: [A, B, C, D], next: "cursor-1" }];
    renderHomeNext({}, qc);
    await waitFor(() => expect(libraryRequests()).toHaveLength(2));
    await settle(100);
    expect(libraryRequests()).toEqual(["/api/threads/library", "/api/threads/library"]);
  });

  it.each([404, 500])("a %i from the summary is one request, no retry, and Home keeps the list's rows (fix round 1)", async (status) => {
    libraryAnswers = [status];
    // As the app's client: queries retry three times by default (here a millisecond apart).
    renderHomeNext({}, new QueryClient({ defaultOptions: { queries: { retry: 3, retryDelay: 1 } } }));
    await waitFor(() => expect(libraryRequests()).toHaveLength(1));
    await settle(100);
    expect(libraryRequests()).toHaveLength(1);
    expect(lines()).toEqual(["2h ago", "1d ago", "3d ago"]);
  });

  it("if the summary fails, Recent stays the list's titles and times, and Home says nothing of it", async () => {
    libraryAnswers = [500];
    renderHomeNext();
    await waitFor(() => expect(libraryRequests()).toHaveLength(1));
    await settle();
    expect(names()).toEqual(["Hook formats, the $400 test", "Morning routine, no cuts", "Ideas for next week"]);
    expect(lines()).toEqual(["2h ago", "1d ago", "3d ago"]);
    expect(screen.queryByText(/couldn't/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a tap opens the chat as Home always has: no way back to Library is left set", async () => {
    // Left over from a chat opened from Library earlier.
    useShellStore.setState({ threadBack: "/library" });
    renderHomeNext();
    fireEvent.click(await screen.findByRole("button", { name: "Video simulation" }));
    expect(getActiveThreadCookie()).toBe("c-b");
    expect(useBoardStore.getState().activeThreadId).toBe("c-b");
    expect(useShellStore.getState().threadBack).toBeNull();
    expect(router.push).toHaveBeenCalledWith("/home");
  });

  it("an untitled chat opened from its row keeps the row's name for its header; a titled one is handed none", async () => {
    renderHomeNext();
    fireEvent.click(await screen.findByRole("button", { name: "Video simulation" }));
    expect(useShellStore.getState().threadTitleHint).toEqual({ id: "c-b", title: "Video simulation" });
    fireEvent.click(screen.getByRole("button", { name: "Hook formats, the $400 test" }));
    expect(useShellStore.getState().threadTitleHint).toBeNull();
  });

  it("a tap marks Library's lists old (Recent's page and Library's) and reads nothing; Home shown again reads its page", async () => {
    const { qc } = renderHomeNext();
    await screen.findByRole("button", { name: "Video simulation" });
    await settle();
    // Library's pages, left in the cache by an earlier visit.
    qc.setQueryData(["library", "chats", ""], { pages: [{ chats: [A], next: null }], pageParams: [null] });
    const before = libraryRequests().length;
    fireEvent.click(screen.getByRole("button", { name: "Video simulation" }));
    const entries = qc.getQueryCache().findAll({ queryKey: ["library"] });
    expect(entries).toHaveLength(2);
    expect(entries.every((query) => query.isStale())).toBe(true);
    await settle();
    expect(libraryRequests()).toHaveLength(before);

    // Back on Home: its page is read again, the rows it had stay meanwhile.
    cleanup();
    let fresh!: (page: LibraryPage) => void;
    libraryAnswers = [new Promise<LibraryPage>((resolve) => (fresh = resolve))];
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <HomeNext field={<div data-testid="slot" />} activeSkill={null} onPickSkill={vi.fn()} onClearSkill={vi.fn()} onFill={vi.fn()} onUpload={vi.fn()} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(libraryRequests()).toHaveLength(before + 1));
    expect(names()).toEqual(["Hook formats, the $400 test", "Video simulation", "Morning routine, no cuts"]);
    await act(async () => fresh({ chats: [A, B, C, D], next: null }));
    expect(names()).toEqual(["Hook formats, the $400 test", "Video simulation", "Morning routine, no cuts"]);
  });

  it("a first page with fewer than three chats: those, and no other page is asked for", async () => {
    libraryAnswers = [{ chats: [A], next: "cursor-1" }];
    threadList = [A, C, D].map(listed);
    renderHomeNext();
    await waitFor(() => expect(lines()).toEqual(["3 hooks · tested 2h ago"]));
    await settle();
    expect(names()).toEqual(["Hook formats, the $400 test"]);
    expect(libraryRequests()).toEqual(["/api/threads/library"]);
  });

  it("behind the sidebar's list (a chat written to since), Recent is the list's own until the summary, asked again, agrees", async () => {
    let fresh!: (page: LibraryPage) => void;
    threadList = [listed(C2), ...[A, B, D].map(listed)];
    libraryAnswers = [{ chats: [A, B, C, D], next: null }, new Promise<LibraryPage>((resolve) => (fresh = resolve))];
    renderHomeNext();
    // Not the summary's old order and old line: the list's chats and times.
    await waitFor(() => expect(lines()).toEqual(["12m ago", "2h ago", "3d ago"]));
    expect(names()).toEqual(["Morning routine, no cuts", "Hook formats, the $400 test", "Ideas for next week"]);
    await waitFor(() => expect(libraryRequests()).toHaveLength(2));

    await act(async () => fresh({ chats: [C2, A, B, D], next: null }));
    await waitFor(() => expect(lines()).toEqual(["3 hooks · 12m ago", "3 hooks · tested 2h ago", "Video · tested 5h ago"]));
    expect(names()).toEqual(["Morning routine, no cuts", "Hook formats, the $400 test", "Video simulation"]);
  });

  it("a summary that stays behind is asked again once, not over and over; the list's rows stay", async () => {
    threadList = [listed(C2), ...[A, B, D].map(listed)];
    libraryAnswers = [{ chats: [A, B, C, D], next: null }];
    // Slow enough that each request is seen going out and coming back.
    libraryDelay = 15;
    renderHomeNext();
    await waitFor(() => expect(libraryRequests()).toHaveLength(2));
    await settle(250);
    expect(libraryRequests()).toHaveLength(2);
    expect(lines()).toEqual(["12m ago", "2h ago", "3d ago"]);
  });

  it("a chat deleted from the sidebar leaves Recent at once, and the summary is asked again", async () => {
    const { qc } = renderHomeNext();
    await screen.findByRole("button", { name: "Video simulation" });

    // The sidebar's own delete (its real hook), on the same cache.
    function Sidebar() {
      const archive = useArchiveThread();
      return (
        <button type="button" onClick={() => archive.mutate("c-a")}>
          Delete chat
        </button>
      );
    }
    render(
      <QueryClientProvider client={qc}>
        <Sidebar />
      </QueryClientProvider>,
    );
    threadList = [B, C, D].map(listed);
    libraryAnswers = [{ chats: [B, C, D], next: null }];
    fireEvent.click(screen.getByRole("button", { name: "Delete chat" }));

    await waitFor(() => expect(screen.queryByRole("button", { name: "Hook formats, the $400 test" })).toBeNull());
    await waitFor(() => expect(names()).toEqual(["Video simulation", "Morning routine, no cuts", "Ideas for next week"]));
    expect(lines()).toEqual(["Video · tested 5h ago", "Script · 1d ago", "Chat · 3d ago"]);
    expect(libraryRequests().length).toBeGreaterThanOrEqual(2);
  });
});
