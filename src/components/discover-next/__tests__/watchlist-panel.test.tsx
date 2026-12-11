/** @vitest-environment happy-dom */
/**
 * The Watchlist chip (spec 3.5; drawing frame 5) inside the real hub (`DiscoverNext`): the real panel,
 * rows, row menus, the Follow field in the list, the app's own add and remove hooks over a real
 * QueryClient, and the app's real toasts. Stand-ins only at the edges: `fetch` (the add's two routes and
 * the remove route), the competitor action module (a server action, stubbed at its boundary), the router,
 * the address (`useSearchParams` following the History API, as Next does), `matchMedia` (a phone, or a
 * desk where a case says so), the page's clock where a test times a press, and the build-time flag.
 * Every handle and id is made up.
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { ToastProvider } from "@/components/ui/toast";
import { SESSION_EXPIRED_EVENT } from "@/lib/auth/session-expired";
import type { CardVideo, HubData } from "@/lib/discover-next/hub-data";
import type { WatchlistData, WatchlistSource } from "@/lib/discover/watchlist-reads";

vi.setConfig({ testTimeout: 20_000 });

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

const removeCompetitor = vi.hoisted(() => vi.fn<(id: string) => Promise<{ error?: string; success?: boolean }>>());
vi.mock("@/app/actions/competitors/remove", () => ({ removeCompetitor }));

const router = { push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), refresh: vi.fn() };

/** The address's parameters as Next keeps them: `useSearchParams` follows the History API. */
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let search = "";
  return {
    search: () => search,
    set(next: string) {
      if (next === search) return;
      search = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
});

vi.mock("next/navigation", async () => {
  const { useMemo, useSyncExternalStore } = await import("react");
  return {
    usePathname: () => "/feed",
    useRouter: () => router,
    useSearchParams: () => {
      const search = useSyncExternalStore(nav.subscribe, nav.search, nav.search);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
  };
});

import { takePull } from "@/lib/discover-next/pull-intent";
import { DiscoverNext } from "../discover-next";

const nativeReplaceState = window.history.replaceState.bind(window.history);
function setAddress(href: string) {
  nativeReplaceState(null, "", href);
  nav.set(new URL(href, "http://localhost").search);
}

function widthIs(view: "phone" | "desk") {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: view === "desk" && /min-width:\s*768px/.test(query),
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

// ─── Fixtures (made-up creators) ─────────────────────────────────────────────

function source(over: Partial<WatchlistSource>): WatchlistSource {
  return {
    key: "k",
    handle: "x",
    name: "x",
    avatarUrl: null,
    followerCount: null,
    outlierCount: 0,
    bestMultiplier: null,
    videosHeld: 0,
    newestPostAt: null,
    mergedFrom: null,
    held: false,
    profileHandle: null,
    trackedIds: [],
    competitorId: null,
    covers: [],
    provenCount: 0,
    ...over,
  };
}

// JAY and NIA are drawn as menus: the Remove cases run through a row's menu; a row with a profile is a
// link, below (KAI).
/** Followed and linked, on two platforms: three records. */
const JAY = source({
  key: "p-jay",
  handle: "jay.makes",
  name: "Jay Makes",
  avatarUrl: "https://store.example/jay.jpg",
  followerCount: 162_000_000,
  provenCount: 12,
  profileHandle: null,
  trackedIds: ["t-jay-tt", "t-jay-ig"],
  competitorId: "p-jay",
  covers: ["https://store.example/j1.jpg", "https://store.example/j2.jpg", "https://store.example/j3.jpg"],
});
/** Linked only. */
const NIA = source({ key: "p-nia", handle: "nia.cooks", name: "Nia in the kitchen", followerCount: 86_000_000, profileHandle: null, competitorId: "p-nia" });
/** Followed only. */
const DEV = source({ key: "dev.lifts", handle: "dev.lifts", name: "dev.lifts", trackedIds: ["t-dev"] });
/** Followed and linked, with a profile: the row is a link to their page. */
const KAI = source({
  key: "p-kai",
  handle: "kai.wanders",
  name: "kai.wanders",
  followerCount: 2_000_000,
  profileHandle: "kai.wanders",
  trackedIds: ["t-kai"],
  competitorId: "p-kai",
});

const WATCHLIST: WatchlistData = { sources: [JAY, NIA, DEV], latest: [], incomplete: false };
const NOBODY: WatchlistData = { sources: [], latest: [], incomplete: false };

function video(n: number): CardVideo {
  return {
    id: `v${n}`,
    coverUrl: null,
    handle: "jay.makes",
    spokenHook: `Line ${n}`,
    niche: "food",
    platform: "tiktok",
    views: 1_000_000 - n,
    postedAt: null,
    multiplier: 5,
    baselineLabel: "vs their average",
    proven: true,
    extreme: false,
    formats: [],
  };
}
const HUB: HubData = { videos: Array.from({ length: 60 }, (_, i) => video(i + 1)), collections: [] };
const OK = { corpus: false, watchlist: false };

// ─── The server ──────────────────────────────────────────────────────────────

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

/** How each request is answered; a test replaces one to hold or refuse it. */
let onUntrack: (id: string) => Promise<Response>;
let onIngest: (handle: string) => Promise<Response>;
/** The follow itself, after the account was read (the add's second call). */
let onTrack: () => Promise<Response>;

const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = new URL(String(input), "http://localhost");
  const method = init?.method ?? "GET";
  if (url.pathname === "/api/tracked-accounts" && method === "DELETE") return onUntrack(url.searchParams.get("id")!);
  if (url.pathname === "/api/tracked-accounts" && method === "POST") return onTrack();
  if (url.pathname === "/api/channels/ingest" && method === "POST") return onIngest((JSON.parse(String(init!.body)) as { handle: string }).handle);
  return json({}, 404);
});

const calls = (path: string, method: string) =>
  fetchMock.mock.calls
    .filter(([input, init]) => new URL(String(input), "http://localhost").pathname === path && (init?.method ?? "GET") === method)
    .map(([input, init]) => ({ url: new URL(String(input), "http://localhost"), body: init?.body ? (JSON.parse(String(init.body)) as unknown) : null }));
const untracked = () => calls("/api/tracked-accounts", "DELETE").map((c) => c.url.searchParams.get("id"));

// ─── Rendering ───────────────────────────────────────────────────────────────

function ui(watchlist: WatchlistData, failures = OK, client: QueryClient) {
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <main>
          <DiscoverNext hub={HUB} watchlist={watchlist} failures={failures} />
        </main>
      </ToastProvider>
    </QueryClientProvider>
  );
}

function renderChip({ watchlist = WATCHLIST, failures = OK, href = "/feed?tab=watchlist" }: { watchlist?: WatchlistData; failures?: typeof OK; href?: string } = {}) {
  setAddress(href);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const view = render(ui(watchlist, failures, client));
  return { ...view, again: (next: WatchlistData, nextFailures = OK) => view.rerender(ui(next, nextFailures, client)) };
}

const list = () => screen.getByRole("list", { name: "Watchlist" });
/** The rows' buttons by name, in order, the Follow row's own Follow last. */
const rowNames = () =>
  within(list())
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label") ?? document.getElementById(b.getAttribute("aria-labelledby") ?? "")?.textContent ?? b.textContent);
const rowOf = (handle: string) => screen.getByRole("button", { name: `@${handle}` });
/** A row with a profile: the link to the creator's page. */
const linkOf = (handle: string) => within(list()).getByRole("link", { name: `@${handle}` });
/** Follow a creator: the field in the list's last row (or in the empty state), and its Follow. */
const followField = () => screen.getByRole("textbox", { name: "Follow a creator" });
const followButton = () => screen.getByRole("button", { name: "Follow" });
/** The field's own form: its sentences, apart from the toasts (also alerts). */
const followForm = () => followField().closest("form")!;
const typeIn = (text: string) => fireEvent.change(followField(), { target: { value: text } });
const field = () => screen.getByRole("textbox", { name: "Search" });
const dialog = () => screen.getByRole("dialog");
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
const scraped = (handle: string) =>
  json({ status: "scraped", handle, profile: { handle, displayName: handle, avatarUrl: "", followerCount: 9, videoCount: 2 }, videosUpserted: 2 });

function clock() {
  vi.useFakeTimers({ toFake: ["performance"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

/** Opens a row's menu, asks Remove, waits past the guard, and confirms. */
function removeRow(handle: string) {
  const row = rowOf(handle);
  row.focus();
  fireEvent.click(row);
  fireEvent.click(within(dialog()).getByRole("button", { name: "Remove" }));
  vi.advanceTimersByTime(600);
  const rows = dialog().querySelectorAll('[data-part="menu-row"]');
  fireEvent.click(within(rows[rows.length - 1] as HTMLElement).getByRole("button", { name: "Remove" }));
}

beforeEach(() => {
  widthIs("phone");
  vi.spyOn(window.history, "replaceState").mockImplementation((data, unused, url) => {
    nativeReplaceState(data, unused, url);
    if (url != null) nav.set(new URL(String(url), "http://localhost").search);
  });
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockClear();
  for (const fn of Object.values(router)) fn.mockReset();
  removeCompetitor.mockReset();
  removeCompetitor.mockResolvedValue({ success: true });
  onUntrack = async () => json({ success: true });
  onTrack = async () => json({ ok: true }, 201);
  onIngest = async (handle) =>
    json({ status: "scraped", handle, profile: { handle, displayName: handle, avatarUrl: "", followerCount: 10, videoCount: 3 }, videosUpserted: 3 });
  // Nothing armed from an earlier test.
  takePull("");
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ─── The rows ────────────────────────────────────────────────────────────────

describe("Watchlist — the rows", () => {
  it("one card of rows in the read's order, each with its line, and the Follow row last: the field itself", () => {
    renderChip();
    expect(rowNames()).toEqual(["@jay.makes", "@nia.cooks", "@dev.lifts", "Follow"]);
    expect(rowOf("jay.makes")).toHaveAccessibleDescription("162M followers · 12 outliers");
    expect(rowOf("nia.cooks")).toHaveAccessibleDescription("86M followers");
    const items = within(list()).getAllByRole("listitem");
    expect(within(items.at(-1)!).getByRole("textbox", { name: "Follow a creator" })).toBe(followField());
    expect(within(items.at(-1)!).getByRole("button", { name: "Follow" })).toBe(followButton());
    expect(followField()).toHaveAttribute("placeholder", "Paste a @handle or link");
    expect(rowOf("jay.makes").querySelectorAll('[data-part="covers"] img')).toHaveLength(3);
    // No video grid, no filter on this chip.
    expect(screen.queryByRole("list", { name: "Outliers" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
  });

  it("the search narrows the rows by handle or name as it is typed; the Follow row stays", () => {
    renderChip();
    fireEvent.change(field(), { target: { value: "kitchen" } });
    expect(rowNames()).toEqual(["@nia.cooks", "Follow"]);
    fireEvent.change(field(), { target: { value: "@DEV" } });
    expect(rowNames()).toEqual(["@dev.lifts", "Follow"]);
  });

  it("two rows of one key (the read can repeat one): both shown, each with its own React key", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const twin = source({ key: "kai.wanders", handle: "kai.wanders", name: "kai.wanders" });
    renderChip({ watchlist: { sources: [twin, { ...twin }, NIA], latest: [], incomplete: false } });
    expect(rowNames()).toEqual(["@kai.wanders", "@kai.wanders", "@nia.cooks", "Follow"]);
    expect(errors.mock.calls.filter((call) => /same key/.test(String(call[0])))).toEqual([]);
  });

  it("a creator with a profile is a link to their page; one without keeps its menu", () => {
    renderChip({ watchlist: { ...WATCHLIST, sources: [DEV, KAI] } });
    const items = within(list()).getAllByRole("listitem");
    expect(within(items[1]!).getByRole("link", { name: "@kai.wanders" })).toBe(linkOf("kai.wanders"));
    expect(linkOf("kai.wanders")).toHaveAttribute("href", "/competitors/kai.wanders");
    expect(linkOf("kai.wanders")).toHaveAccessibleDescription("2M followers");
    expect(rowNames()).toEqual(["@dev.lifts", "Follow"]);
    // The link opens no menu (the browser would follow it; the test stays).
    linkOf("kai.wanders").addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(linkOf("kai.wanders"));
    expect(screen.queryByRole("dialog")).toBeNull();
    // The row without one still opens its menu.
    expect(rowOf("dev.lifts")).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(rowOf("dev.lifts"));
    expect(screen.getByRole("dialog", { name: "@dev.lifts" })).toBeInTheDocument();
  });

  it("a search no row holds: No creator matches that., and the Follow row", () => {
    renderChip();
    fireEvent.change(field(), { target: { value: "zzz" } });
    // The Follow row's own status (said only while Attila reads) is on the page too, empty.
    expect(screen.getAllByRole("status").filter((s) => s.textContent !== "")).toEqual([screen.getByText("No creator matches that.").closest("[role=status]")]);
    expect(rowNames()).toEqual(["Follow"]);
    expect(followField()).toBeInTheDocument();
  });
});

describe("Watchlist — nobody followed", () => {
  it("Nobody on your watchlist yet, the Follow field in place (no button to open one), and quietly the library's count", () => {
    renderChip({ watchlist: NOBODY });
    expect(screen.getByText("Nobody on your watchlist yet")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Watchlist" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Follow a creator" })).toBeNull();
    expect(followField()).toHaveValue("");
    expect(followField()).toHaveAttribute("placeholder", "Paste a @handle or link");
    expect(followButton()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "60 outliers are in the library" })).toBeInTheDocument();
  });

  it("the first follow happens in place: no dialog; done: the toast, the field cleared with the focus in it, the page read again", async () => {
    renderChip({ watchlist: NOBODY });
    followField().focus();
    typeIn("@ari.codes");
    fireEvent.submit(followForm());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(followForm()).getByRole("status")).toHaveTextContent("Reading @ari.codes");
    expect(await screen.findByText("Following @ari.codes")).toBeInTheDocument();
    await waitFor(() => expect(followField()).toHaveValue(""));
    expect(followField()).toHaveFocus();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("the quiet button opens Outliers, the whole library (no search, no filter)", () => {
    renderChip({ watchlist: NOBODY, href: "/feed?tab=watchlist&niche=food&q=zzz" });
    fireEvent.click(screen.getByRole("button", { name: "60 outliers are in the library" }));
    expect(window.location.pathname + window.location.search).toBe("/feed");
    expect(within(screen.getByRole("tablist", { name: "Discover" })).getByRole("tab", { name: "Outliers" })).toHaveAttribute("aria-selected", "true");
    expect(field()).toHaveValue("");
    expect(within(screen.getByRole("list", { name: "Outliers" })).getAllByRole("link")).toHaveLength(24);
  });

  it("the quiet button goes with the tab: the focus goes to the heading", () => {
    renderChip({ watchlist: NOBODY });
    const quiet = screen.getByRole("button", { name: "60 outliers are in the library" });
    quiet.focus();
    fireEvent.click(quiet);
    expect(screen.getByRole("heading", { level: 1, name: "Discover" })).toHaveFocus();
  });

  it("the first creator followed: the empty state goes, and the focus goes to the Follow field in the list", () => {
    const { again } = renderChip({ watchlist: NOBODY });
    followField().focus();
    again({ ...WATCHLIST, sources: [DEV] });
    expect(within(list()).getByRole("textbox", { name: "Follow a creator" })).toHaveFocus();
  });

  it("the library could not be read: no quiet button", () => {
    renderChip({ watchlist: NOBODY, failures: { corpus: true, watchlist: false } });
    expect(screen.getByText("Nobody on your watchlist yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /outliers? (are|is) in the library/ })).toBeNull();
  });
});

describe("Watchlist — the read failed", () => {
  it("its sentence and Try again, which reads the page again", () => {
    renderChip({ watchlist: NOBODY, failures: { corpus: false, watchlist: true } });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the watchlist.");
    expect(screen.queryByText("Nobody on your watchlist yet")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("a read that could not tell whom the creator follows is the failure too, never the rows it has", () => {
    renderChip({ watchlist: { ...WATCHLIST, incomplete: true } });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load the watchlist.");
    expect(screen.queryByRole("list", { name: "Watchlist" })).toBeNull();
  });

  it("once a retry reads it, the rows replace the notice and the focus goes to the first", () => {
    const { again } = renderChip({ watchlist: NOBODY, failures: { corpus: false, watchlist: true } });
    const button = screen.getByRole("button", { name: "Try again" });
    button.focus();
    fireEvent.click(button);
    again(WATCHLIST);
    expect(rowOf("jay.makes")).toHaveFocus();
  });

  it("once a retry reads it, a first row with a profile takes the focus on its link", () => {
    const { again } = renderChip({ watchlist: NOBODY, failures: { corpus: false, watchlist: true } });
    const button = screen.getByRole("button", { name: "Try again" });
    button.focus();
    fireEvent.click(button);
    again({ ...WATCHLIST, sources: [KAI, JAY, NIA] });
    expect(linkOf("kai.wanders")).toHaveFocus();
  });

  it("once a retry reads nobody followed, the focus goes to the Follow field (not to its waiting Follow)", () => {
    const { again } = renderChip({ watchlist: NOBODY, failures: { corpus: false, watchlist: true } });
    const button = screen.getByRole("button", { name: "Try again" });
    button.focus();
    fireEvent.click(button);
    again(NOBODY);
    expect(followField()).toHaveFocus();
  });
});

// ─── Remove ──────────────────────────────────────────────────────────────────

describe("Watchlist — Remove clears every record the row rests on", () => {
  beforeEach(() => clock());

  it("a followed-only row: its record, and no competitor link", async () => {
    renderChip();
    removeRow("dev.lifts");
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(untracked()).toEqual(["t-dev"]);
    expect(removeCompetitor).not.toHaveBeenCalled();
  });

  it("a linked-only row: the link, and no followed record", async () => {
    renderChip();
    removeRow("nia.cooks");
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(untracked()).toEqual([]);
    expect(removeCompetitor).toHaveBeenCalledTimes(1);
    expect(removeCompetitor).toHaveBeenCalledWith("p-nia");
  });

  it("a merged row: each followed spelling on every platform, and the link, side by side", async () => {
    const held = deferred<Response>();
    onUntrack = () => held.promise;
    renderChip();
    removeRow("jay.makes");
    // Both records and the link go out before any answer comes back.
    await waitFor(() => expect(untracked()).toEqual(["t-jay-tt", "t-jay-ig"]));
    expect(removeCompetitor).toHaveBeenCalledWith("p-jay");
    expect(router.refresh).not.toHaveBeenCalled();
    held.resolve(json({ success: true }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it("the row leaves at once, before any answer", async () => {
    const held = deferred<Response>();
    onUntrack = () => held.promise;
    renderChip();
    removeRow("dev.lifts");
    expect(rowNames()).toEqual(["@jay.makes", "@nia.cooks", "Follow"]);
    held.resolve(json({ success: true }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    expect(rowNames()).toEqual(["@jay.makes", "@nia.cooks", "Follow"]);
  });

  it("a refused record: the row comes back, a toast says so, and the page reads again", async () => {
    onUntrack = async (id) => (id === "t-jay-ig" ? json({ error: "no" }, 500) : json({ success: true }));
    renderChip();
    removeRow("jay.makes");
    expect(rowNames()).not.toContain("@jay.makes");
    expect(await screen.findByText("Couldn't remove @jay.makes.")).toBeInTheDocument();
    expect(rowNames()).toEqual(["@jay.makes", "@nia.cooks", "@dev.lifts", "Follow"]);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("a lapsed session: the app's sign-in dialog, no toast of ours; the row comes back and the page reads again", async () => {
    const session = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, session);
    onTestFinished(() => window.removeEventListener(SESSION_EXPIRED_EVENT, session));
    removeCompetitor.mockResolvedValue({ error: "Not authenticated" });
    renderChip();
    removeRow("nia.cooks");
    expect(rowNames()).not.toContain("@nia.cooks");
    await waitFor(() => expect(session).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(rowNames()).toContain("@nia.cooks"));
    expect(rowNames()).toEqual(["@jay.makes", "@nia.cooks", "@dev.lifts", "Follow"]);
    expect(screen.queryByText("Couldn't remove @nia.cooks.")).toBeNull();
    expect(screen.queryAllByRole("alert")).toEqual([]);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("a link the action refuses (an answer with an error) counts as refused", async () => {
    removeCompetitor.mockResolvedValue({ error: "Failed to remove competitor" });
    renderChip();
    removeRow("nia.cooks");
    expect(await screen.findByText("Couldn't remove @nia.cooks.")).toBeInTheDocument();
    expect(rowNames()).toContain("@nia.cooks");
  });

  it("the focus goes to the row now in its place", async () => {
    renderChip();
    removeRow("jay.makes");
    await settle();
    expect(rowOf("nia.cooks")).toHaveFocus();
  });

  it("the last row's focus goes to the row before", async () => {
    renderChip();
    removeRow("dev.lifts");
    await settle();
    expect(rowOf("nia.cooks")).toHaveFocus();
  });

  it("a removed row's focus goes to the link now in its place", async () => {
    renderChip({ watchlist: { ...WATCHLIST, sources: [DEV, KAI] } });
    removeRow("dev.lifts");
    await settle();
    expect(linkOf("kai.wanders")).toHaveFocus();
  });

  it("the last row's focus goes to the link before it", async () => {
    renderChip({ watchlist: { ...WATCHLIST, sources: [KAI, DEV] } });
    removeRow("dev.lifts");
    await settle();
    expect(linkOf("kai.wanders")).toHaveFocus();
  });

  it("a link above is counted: the focus goes to the row now in its place, not one further", async () => {
    renderChip({ watchlist: { ...WATCHLIST, sources: [KAI, DEV, JAY, NIA] } });
    removeRow("dev.lifts");
    await settle();
    expect(rowOf("jay.makes")).toHaveFocus();
  });

  it("the only row's focus goes to the Follow field", async () => {
    renderChip({ watchlist: { ...WATCHLIST, sources: [DEV] } });
    removeRow("dev.lifts");
    await settle();
    expect(followField()).toHaveFocus();
  });

  it("a row whose removal is still out stays off when the page is read again meanwhile", async () => {
    const held = deferred<Response>();
    onUntrack = () => held.promise;
    const { again } = renderChip();
    removeRow("dev.lifts");
    again({ ...WATCHLIST });
    expect(rowNames()).not.toContain("@dev.lifts");
    held.resolve(json({ success: true }));
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });

  it("once removed, a fresh read decides: a creator followed again shows", async () => {
    const { again } = renderChip();
    removeRow("dev.lifts");
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    again({ ...WATCHLIST, sources: [JAY, NIA] });
    expect(rowNames()).not.toContain("@dev.lifts");
    again({ ...WATCHLIST, sources: [JAY, NIA, DEV] });
    expect(rowNames()).toContain("@dev.lifts");
  });
});

// ─── Pull ────────────────────────────────────────────────────────────────────

describe("Watchlist — Pull their best videos", () => {
  it("arms the pull for @handle, then opens the pull page", async () => {
    renderChip();
    fireEvent.click(rowOf("jay.makes"));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Pull their best videos" }));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/feed/discover?input=%40jay.makes");
    expect(takePull("@jay.makes")).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// ─── Follow ──────────────────────────────────────────────────────────────────

// The field is in the list on both widths (no sheet, no dialog): the cases run on a phone and a desk.
describe.each(["phone", "desk"] as const)("Watchlist — Follow a creator, in the list (%s)", (view) => {
  beforeEach(() => widthIs(view));

  it("the Follow row is the field itself, 16 on a phone; Follow waits until the field holds text; nothing opens", () => {
    renderChip();
    expect(followField()).toHaveValue("");
    // 16 on a phone (iOS zooms into a field set smaller), 15 from 768.
    expect(followField()).toHaveClass("text-title", "md:text-ui");
    expect(followButton()).toHaveAttribute("type", "submit");
    expect(followButton()).toHaveAttribute("aria-disabled", "true");
    expect(followButton()).not.toBeDisabled();
    fireEvent.click(followButton());
    fireEvent.submit(followForm());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(followForm()).queryByRole("alert")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    typeIn("   ");
    expect(followButton()).toHaveAttribute("aria-disabled", "true");
    typeIn("@ari");
    expect(followButton()).not.toHaveAttribute("aria-disabled");
  });

  it("a text it cannot read: refused under the field (marked and described by it, the focus kept there); nothing sent", () => {
    renderChip();
    typeIn("meal prep");
    fireEvent.click(followButton());
    expect(within(followForm()).getByRole("alert")).toHaveTextContent("Paste a TikTok @handle or link.");
    expect(followField()).toHaveAttribute("aria-invalid", "true");
    expect(followField()).toHaveAccessibleDescription("Paste a TikTok @handle or link.");
    expect(followField()).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
    // Typing again takes the sentence away.
    typeIn("@ari");
    expect(within(followForm()).queryByRole("alert")).toBeNull();
    expect(followField()).not.toHaveAttribute("aria-invalid");
  });

  it("Enter in the field follows (the form's submit); a TikTok link is read as its handle", async () => {
    renderChip();
    typeIn("  https://www.tiktok.com/@Ari.Codes ");
    fireEvent.submit(followForm());
    expect(await screen.findByText("Following @ari.codes")).toBeInTheDocument();
    expect(calls("/api/channels/ingest", "POST").map((c) => c.body)).toEqual([{ handle: "ari.codes" }]);
  });

  it("reads the account, then follows it; while it runs: Reading @handle, the field read-only, Follow waiting, a second submit sends nothing; done: the field cleared with the focus in it, a toast, the page read again", async () => {
    const held = deferred<Response>();
    onIngest = () => held.promise;
    renderChip();
    typeIn("@ari.codes");
    // A press on Follow (a desk's browser puts the focus on it).
    followButton().focus();
    fireEvent.click(followButton());
    expect(within(followForm()).getByRole("status")).toHaveTextContent("Reading @ari.codes");
    expect(followField()).toHaveAttribute("readonly");
    expect(followField()).toHaveValue("@ari.codes");
    expect(followButton()).toHaveAttribute("aria-disabled", "true");
    expect(followButton()).toHaveAttribute("aria-busy", "true");
    expect(followButton()).not.toBeDisabled();
    fireEvent.click(followButton());
    fireEvent.submit(followForm());
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(calls("/api/channels/ingest", "POST")).toHaveLength(1));
    await settle();
    expect(calls("/api/channels/ingest", "POST")).toHaveLength(1);
    expect(calls("/api/channels/ingest", "POST")[0]!.body).toEqual({ handle: "ari.codes" });
    held.resolve(scraped("ari.codes"));
    expect(await screen.findByText("Following @ari.codes")).toBeInTheDocument();
    await waitFor(() => expect(followField()).toHaveValue(""));
    expect(followField()).not.toHaveAttribute("readonly");
    expect(followField()).toHaveFocus();
    expect(within(followForm()).getByRole("status")).toHaveTextContent("");
    expect(followButton()).toHaveAttribute("aria-disabled", "true");
    expect(calls("/api/tracked-accounts", "POST").map((c) => c.body)).toEqual([{ platform: "tiktok", handle: "ari.codes" }]);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("refused: the sentence under the row (it asks to check the handle), the field marked and editable, no toast, nothing read again; sent again, it follows", async () => {
    onIngest = async () => json({ message: "not found" }, 404);
    renderChip();
    typeIn("@ari.codes");
    fireEvent.click(followButton());
    const sentence = "Couldn't follow @ari.codes. Check the handle and try again.";
    expect(await within(followForm()).findByRole("alert")).toHaveTextContent(sentence);
    expect(followField()).toHaveAttribute("aria-invalid", "true");
    expect(followField()).toHaveAccessibleDescription(sentence);
    expect(followField()).not.toHaveAttribute("readonly");
    expect(followField()).toHaveValue("@ari.codes");
    expect(followButton()).not.toHaveAttribute("aria-disabled");
    expect(screen.queryByText("Following @ari.codes")).toBeNull();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(calls("/api/tracked-accounts", "POST")).toHaveLength(0);
    onIngest = async (handle) => scraped(handle);
    fireEvent.click(followButton());
    expect(await screen.findByText("Following @ari.codes")).toBeInTheDocument();
    expect(within(followForm()).queryByRole("alert")).toBeNull();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("the account was read but the follow itself refused: the sentence asks to try again, without blaming the handle", async () => {
    onTrack = async () => json({ error: "Failed to track account" }, 500);
    renderChip();
    typeIn("@ari.codes");
    fireEvent.click(followButton());
    expect(await within(followForm()).findByRole("alert")).toHaveTextContent("Couldn't follow @ari.codes. Try again.");
    expect(followField()).toHaveAccessibleDescription("Couldn't follow @ari.codes. Try again.");
    expect(screen.queryByText(/Check the handle/)).toBeNull();
    expect(calls("/api/channels/ingest", "POST")).toHaveLength(1);
    expect(screen.queryByText("Following @ari.codes")).toBeNull();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("Escape in the field clears its text and its sentence", async () => {
    onIngest = async () => json({ message: "not found" }, 404);
    renderChip();
    typeIn("meal prep");
    fireEvent.click(followButton());
    fireEvent.keyDown(followField(), { key: "Escape" });
    expect(followField()).toHaveValue("");
    expect(within(followForm()).queryByRole("alert")).toBeNull();
    // A refused follow's sentence too.
    typeIn("@ari.codes");
    fireEvent.click(followButton());
    expect(await within(followForm()).findByRole("alert")).toHaveTextContent("Couldn't follow @ari.codes.");
    fireEvent.keyDown(followField(), { key: "Escape" });
    expect(followField()).toHaveValue("");
    expect(within(followForm()).queryByRole("alert")).toBeNull();
    expect(followField()).not.toHaveAttribute("aria-invalid");
  });

  it.each([
    ["reading the account", () => (onIngest = async () => json({ error: "Unauthorized" }, 401))],
    ["following it", () => (onTrack = async () => json({ error: "Unauthorized" }, 401))],
  ])("a lapsed session while %s: the app's session dialog; no sentence, and the field keeps its text, ready to send again", async (_when, lapse) => {
    lapse();
    const raised = vi.fn();
    window.addEventListener("maven:session-expired", raised);
    onTestFinished(() => window.removeEventListener("maven:session-expired", raised));
    renderChip();
    typeIn("@ari.codes");
    fireEvent.click(followButton());
    await waitFor(() => expect(raised).toHaveBeenCalledTimes(1));
    await settle();
    expect(within(followForm()).queryByRole("alert")).toBeNull();
    expect(followField()).toHaveValue("@ari.codes");
    expect(followField()).not.toHaveAttribute("readonly");
    expect(followButton()).not.toHaveAttribute("aria-disabled");
    expect(within(followForm()).getByRole("status")).toHaveTextContent("");
    expect(screen.queryByText("Following @ari.codes")).toBeNull();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("a creator already followed: the add is the same, so Following, the field cleared, and the page read again", async () => {
    onIngest = async (handle) =>
      json({ status: "cached", handle, profile: { handle, displayName: "Jay Makes", avatarUrl: "", followerCount: 9, videoCount: 2 }, videosUpserted: 0 });
    renderChip();
    typeIn("@jay.makes");
    fireEvent.click(followButton());
    expect(await screen.findByText("Following @jay.makes")).toBeInTheDocument();
    await waitFor(() => expect(followField()).toHaveValue(""));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(rowNames()).toEqual(["@jay.makes", "@nia.cooks", "@dev.lifts", "Follow"]);
  });

  it("the chip leaves before the answer (Back while Attila reads): the toast and the read again still happen", async () => {
    const held = deferred<Response>();
    onIngest = () => held.promise;
    renderChip();
    typeIn("@ari.codes");
    fireEvent.click(followButton());
    await waitFor(() => expect(calls("/api/channels/ingest", "POST")).toHaveLength(1));
    // An address the screen did not write: the hub follows it, and the Watchlist chip (field and all) goes.
    act(() => setAddress("/feed"));
    expect(screen.queryByRole("list", { name: "Watchlist" })).toBeNull();
    held.resolve(scraped("ari.codes"));
    expect(await screen.findByText("Following @ari.codes")).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});
