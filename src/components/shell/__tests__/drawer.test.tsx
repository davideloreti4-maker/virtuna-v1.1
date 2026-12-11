/** @vitest-environment happy-dom */

/**
 * The phone's drawer, rendered for real: the Radix dialog, the stores, `useThreadActions`, a real
 * QueryClient reading the chat list and the profile, and `useSubscription` reading the balance.
 * Stand-ins only at the edges: `fetch`, `next/navigation`, the browser Supabase client, the flag, and
 * the window's width (`innerWidth` with a `resize` event).
 *
 * The harness draws what the shell will draw around it: an opener (any element marked
 * `data-drawer-opener`) and the message field, which takes the cursor when `fieldFocusSignal`
 * moves, as the composer does.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { axe } from "vitest-axe";

const { router, signOut, nav } = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() },
  signOut: vi.fn(async () => ({ error: null })),
  nav: { pathname: "/home" },
}));

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => router,
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signOut } }) }));

import { ToastProvider } from "@/components/ui/toast";
import { queryKeys } from "@/lib/queries/query-keys";
import {
  NEW_THREAD_SENTINEL,
  clearActiveThreadCookie,
  getActiveThreadCookie,
  setActiveThreadCookie,
} from "@/lib/threads/active-thread-cookie";
import { forgetLeftRuns, leaveRun } from "@/lib/thread-next/left-runs";
import { useBoardStore } from "@/stores/board-store";
import { useShellStore } from "@/stores/shell-store";
import { useSidebarStore } from "@/stores/sidebar-store";
import { BAR_ROOM, PHONE_BAND } from "../band";
import { DRAWER_WIDTH, Drawer } from "../drawer";
import { useThreadActions } from "../use-thread-actions";

// ── The network ──────────────────────────────────────────────────────────────────────────────

interface Chat {
  id: string;
  title: string | null;
  updated_at: string;
  created_at: string;
  pinned_at: string | null;
}
const chat = (id: string, title: string | null): Chat => ({
  id,
  title,
  updated_at: "2026-11-24T10:00:00Z",
  created_at: "2026-11-24T09:00:00Z",
  pinned_at: null,
});
const HEADSET = chat("c-headset", "Hooks for the dream headset video");
const GHOSTS = chat("c-ghosts", "Remix: ghost factories");
const IDEAS = chat("c-ideas", "Ideas for next week");

const PRO = {
  tier: "pro",
  isTrial: false,
  usage: { used: 470, limit: 500, remaining: 30, enforced: false, inTrial: false, renewsAt: null, periodStart: null },
};
const NIA = { name: "Nia Long", email: "nia.tests@example.com", avatar: null as string | null };

/** What an endpoint answers: a body (200), a status with a body, or a promise the test resolves. */
type Answer = { status?: number; body: unknown } | { held: Promise<{ status?: number; body: unknown }> };
const answers: Record<"threads" | "profile" | "subscription", Answer> = {
  threads: { body: { threads: [] } },
  profile: { body: NIA },
  subscription: { body: PRO },
};

const toResponse = ({ status = 200, body }: { status?: number; body: unknown }) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fetchMock = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
  const path = new URL(String(input), "http://localhost").pathname;
  const key = path === "/api/threads/list" ? "threads" : path === "/api/profile" ? "profile" : path === "/api/subscription" ? "subscription" : null;
  if (!key) throw new Error(`unexpected request: ${path}`);
  const answer = answers[key];
  return "held" in answer ? toResponse(await answer.held) : toResponse(answer);
});
const requests = (path: string) =>
  fetchMock.mock.calls.filter(([input]) => new URL(String(input), "http://localhost").pathname === path).length;

/** A promise the test resolves when it wants the answer to arrive. */
function deferred() {
  let resolve!: (value: { status?: number; body: unknown }) => void;
  const held = new Promise<{ status?: number; body: unknown }>((r) => {
    resolve = r;
  });
  return { held, resolve };
}

// ── The harness ──────────────────────────────────────────────────────────────────────────────

function Harness() {
  const actions = useThreadActions();
  return (
    <>
      <button type="button" data-drawer-opener="" onClick={() => useShellStore.getState().openDrawer()}>
        open
      </button>
      <textarea aria-label="Message" />
      <Drawer actions={actions} />
    </>
  );
}

let client: QueryClient;
const tree = () => (
  <QueryClientProvider client={client}>
    <ToastProvider>
      <Harness />
    </ToastProvider>
  </QueryClientProvider>
);
const renderDrawer = () => render(tree());

// `hidden`: while the drawer is open the page behind it is hidden from a screen reader.
const opener = () => screen.getByRole("button", { name: "open", hidden: true });
const field = () => screen.getByRole("textbox", { name: "Message", hidden: true });
const dialog = () => screen.getByRole("dialog", { name: "Menu" });
const inDialog = () => within(dialog());
/** The account's picture at the drawer's foot: the button that opens the account menu. */
const accountButton = (name: string | RegExp = /^Account/) => within(dialog()).findByRole("button", { name });
/** The account menu, opened from the picture (Radix opens it on Enter, as on a pointer press). */
async function openAccountMenu(name: string | RegExp = /^Account/) {
  const button = await accountButton(name);
  fireEvent.keyDown(button, { key: "Enter" });
  await settle();
  return screen.getByRole("menu");
}

/** Let Radix's timers (its outside-pointer listener, its focus on close) and the queries settle. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

/** The creator taps the opener; the drawer opens and its first reads land. */
async function open() {
  opener().focus();
  fireEvent.click(opener());
  await settle();
  return dialog();
}

const setWidth = (value: number) =>
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value });
const realWidth = window.innerWidth;

/** next/link must not navigate here: the row's own click runs, the link's default is dropped. Dropped
 *  after React's handlers (on the window, bubbling), as next/link itself drops it after running the
 *  link's onClick: an account menu item (a link inside a Radix item) is selected only while the click
 *  is not yet prevented. */
const keepLinksHere = (event: MouseEvent) => {
  if ((event.target as Element | null)?.closest?.("a")) event.preventDefault();
};

let stopFieldFocus: () => void = () => {};

beforeEach(() => {
  setWidth(390);
  nav.pathname = "/home";
  answers.threads = { body: { threads: [HEADSET, GHOSTS, IDEAS] } };
  answers.profile = { body: NIA };
  answers.subscription = { body: PRO };
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  router.push.mockReset();
  router.back.mockReset();
  signOut.mockClear();
  clearActiveThreadCookie();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } });
  useShellStore.setState({ drawerOpen: false, accountFace: null, threadOpen: false });
  useShellStore.getState().setThreadBack(null);
  useBoardStore.setState({ activeThreadId: null });
  useSidebarStore.setState({ commandOpen: false });
  forgetLeftRuns();
  window.addEventListener("click", keepLinksHere);
  // The composer's rule: a bump of the signal puts the cursor in the field.
  stopFieldFocus = useShellStore.subscribe((state, prev) => {
    if (state.fieldFocusSignal !== prev.fieldFocusSignal) document.querySelector<HTMLElement>("textarea")?.focus();
  });
});

afterEach(() => {
  cleanup();
  stopFieldFocus();
  window.removeEventListener("click", keepLinksHere);
  vi.unstubAllGlobals();
  setWidth(realWidth);
});

// ── Opening and what it holds ────────────────────────────────────────────────────────────────

describe("Drawer: opening and what it holds", () => {
  it("opens from the store: a dialog named Menu, the focus on its title", async () => {
    renderDrawer();
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => useShellStore.getState().openDrawer());
    expect(dialog()).toBeInTheDocument();
    expect(document.activeElement).toBe(inDialog().getByRole("heading", { name: "Menu" }));
  });

  it("holds the rows in the Claude app's order (owner 2026-12-09)", async () => {
    renderDrawer();
    const panel = await open();
    const rows = within(panel);
    await rows.findByRole("list", { name: "Recent" });
    await accountButton("Account: Nia Long");
    // No dividers: the places, Recent and the foot are set apart by space, as in the reference.
    expect(panel.querySelectorAll('[data-part="hairline"]')).toHaveLength(0);

    const order = [
      rows.getByText("Attila"),
      rows.getByRole("button", { name: "Search chats" }),
      rows.getByRole("link", { name: "Home" }),
      rows.getByRole("link", { name: "Discover" }),
      rows.getByRole("link", { name: "Audience" }),
      rows.getByRole("link", { name: "Library" }),
      rows.getByText("Recent"),
      rows.getByRole("button", { name: HEADSET.title! }),
      rows.getByRole("button", { name: IDEAS.title! }),
      rows.getByRole("link", { name: "View all" }),
      rows.getByRole("button", { name: "Account: Nia Long" }),
      rows.getByRole("button", { name: "New chat" }),
      rows.getByRole("button", { name: "Close" }),
    ];
    order.slice(1).forEach((element, i) => {
      expect(order[i]!.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    // Profile, Earn, Settings and Log out are behind the picture, not rows of the panel.
    for (const name of ["Profile", "Earn", "Settings"]) expect(rows.queryByRole("link", { name })).toBeNull();
    expect(rows.queryByRole("button", { name: "Log out" })).toBeNull();
    // Attila is the brand, not a way anywhere.
    expect(rows.getByText("Attila").closest("a, button")).toBeNull();
    expect(rows.queryByRole("heading", { name: "Attila" })).toBeNull();
    // The dialog is the container: no second navigation landmark beside the sidebar's.
    expect(rows.queryByRole("navigation")).toBeNull();
  });

  it("its head is the page's band; the secondary words, the foot and the pill as the Claude app's menu (measured 2026-12-10)", async () => {
    renderDrawer();
    const panel = await open();
    const rows = within(panel);
    await rows.findByRole("list", { name: "Recent" });
    const classes = (element: Element) => element.className.split(/\s+/);
    // Search sits where the page's bar buttons are: the band's height, its row BAR_ROOM under the top, the
    // same glass button as the bars (no raised fill of its own).
    const head = panel.querySelector<HTMLElement>('[data-part="drawer-head"]')!;
    expect(head.style.height).toBe(`${PHONE_BAND}px`);
    expect(head.style.paddingTop).toBe(`${BAR_ROOM}px`);
    const search = within(head).getByRole("button", { name: "Search chats" });
    expect(classes(search)).toEqual(expect.arrayContaining(["size-11", "rounded-full"]));
    expect(classes(search)).not.toContain("bg-surface-elevated");
    // Recent and View all: the app's light warm grey, 80% of the ink, not the page's secondary.
    expect(classes(rows.getByText("Recent"))).toContain("text-foreground/80");
    expect(classes(rows.getByRole("link", { name: "View all" }))).toContain("text-foreground/80");
    // The foot 28 from the sides and the foot; the pill's words 15 medium.
    const pill = rows.getByRole("button", { name: "New chat" });
    expect(classes(pill.parentElement!)).toEqual(expect.arrayContaining(["px-7", "pb-7"]));
    expect(classes(pill)).toEqual(expect.arrayContaining(["text-ui", "font-[560]", "h-12"]));
  });

  it("draws the places as plain rows, the open chat lit, and New chat as the ink pill", async () => {
    useShellStore.setState({ threadOpen: true });
    useBoardStore.setState({ activeThreadId: GHOSTS.id });
    renderDrawer();
    const panel = await open();
    const rows = within(panel);
    const classes = (element: Element) => element.className.split(/\s+/);
    await rows.findByRole("list", { name: "Recent" });
    // The places: 50 tall, 17, no fill at rest (Home is current here and still has none).
    for (const name of ["Home", "Discover", "Audience", "Library"]) {
      const row = rows.getByRole("link", { name });
      expect(classes(row)).toEqual(expect.arrayContaining(["h-[50px]", "text-lead"]));
      expect(classes(row).filter((c) => /^bg-/.test(c))).toEqual([]);
    }
    // The open chat: a lit rounded row; the others are not lit.
    expect(classes(rows.getByRole("button", { name: GHOSTS.title! }))).toEqual(expect.arrayContaining(["bg-active", "rounded-2xl"]));
    expect(classes(rows.getByRole("button", { name: HEADSET.title! }))).not.toContain("bg-active");
    // New chat: our ink action as a pill (phone only; not the `next:` pill the button guard refuses).
    expect(classes(rows.getByRole("button", { name: "New chat" }))).toEqual(
      expect.arrayContaining(["rounded-full", "bg-action", "text-action-foreground"]),
    );
  });

  it.each([
    ["/home", "Home", null],
    ["/feed/video/v1", "Discover", null],
    ["/library", "Library", null],
    ["/audience/new", "Audience", null],
    ["/profile", null, "Profile"],
    ["/earn", null, "Earn"],
    ["/settings", null, "Settings"],
  ] as const)("marks the place the creator is on: %s", async (path, lit, litInAccount) => {
    nav.pathname = path;
    renderDrawer();
    const panel = await open();
    await within(panel).findByRole("list", { name: "Recent" });
    const current = panel.querySelectorAll('[aria-current="page"]');
    expect(Array.from(current, (element) => element.textContent)).toEqual(lit ? [lit] : []);
    // Profile, Earn and Settings are marked inside the account menu, where they are.
    const menu = await openAccountMenu();
    const currentInMenu = menu.querySelectorAll('[aria-current="page"]');
    expect(Array.from(currentInMenu, (element) => element.textContent)).toEqual(litInAccount ? [litInAccount] : []);
  });

  it("inside a chat whose row is listed, that row is lit and Home is not; a chat Recent does not list leaves Home lit", async () => {
    useShellStore.setState({ threadOpen: true });
    useBoardStore.setState({ activeThreadId: GHOSTS.id });
    const view = renderDrawer();
    let panel = await open();
    await within(panel).findByRole("list", { name: "Recent" });
    expect(within(panel).getByRole("button", { name: GHOSTS.title! })).toHaveAttribute("aria-current", "page");
    expect(within(panel).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    expect(panel.querySelectorAll('[aria-current="page"]')).toHaveLength(1);

    view.unmount();
    useBoardStore.setState({ activeThreadId: "c-not-listed" });
    renderDrawer();
    panel = await open();
    await within(panel).findByRole("list", { name: "Recent" });
    expect(within(panel).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    expect(panel.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });

  it("Recent: the newest always, then only named ones, six at most, in the list's order", async () => {
    answers.threads = {
      body: {
        threads: [
          chat("c1", null),
          HEADSET,
          chat("c3", null),
          GHOSTS,
          IDEAS,
          chat("c6", "   "),
          chat("c7", "Reacting to my first video"),
          chat("c8", "Ranking five ways to spend a bonus"),
          chat("c9", "Three openers for a cooking clip"),
        ],
      },
    };
    renderDrawer();
    const panel = await open();
    const list = await within(panel).findByRole("list", { name: "Recent" });
    expect(within(list).getAllByRole("button").map((row) => row.textContent)).toEqual([
      "New chat",
      HEADSET.title,
      GHOSTS.title,
      IDEAS.title,
      "Reacting to my first video",
      "Ranking five ways to spend a bonus",
    ]);
  });

  it.each([
    ["loads", () => ({ held: new Promise<never>(() => {}) })],
    ["is empty", () => ({ body: { threads: [] } })],
    ["failed", () => ({ status: 500, body: { error: "down" } })],
  ] as const)("no Recent label, rows or View all while the list %s", async (state, answer) => {
    answers.threads = answer();
    renderDrawer();
    const panel = await open();
    await accountButton("Account: Nia Long");
    if (state !== "loads") {
      await waitFor(() => expect(client.getQueryState(queryKeys.threads.list())?.status).toBe(state === "failed" ? "error" : "success"));
    } else {
      expect(client.getQueryState(queryKeys.threads.list())?.status).toBe("pending");
    }
    expect(within(panel).queryByText("Recent")).toBeNull();
    expect(within(panel).queryByRole("list")).toBeNull();
    expect(within(panel).queryByRole("link", { name: "View all" })).toBeNull();
  });

  it("a chat whose run goes on in the background shows a small spinner, gone when the run ends", async () => {
    renderDrawer();
    const panel = await open();
    const rows = within(panel);
    await rows.findByRole("list", { name: "Recent" });
    expect(panel.querySelector('[data-part="running"]')).toBeNull();

    let sink!: ReturnType<typeof leaveRun>;
    act(() => {
      sink = leaveRun({ threadId: GHOSTS.id, skill: "hooks", startedAt: Date.now(), steps: [] });
    });
    // Said as well as drawn: its name ends with "running".
    const row = rows.getByRole("button", { name: /^Remix: ghost factories\s*, running$/ });
    expect(row.querySelector('[data-part="running"]')).not.toBeNull();
    // One spinner: only that chat's run.
    expect(panel.querySelectorAll('[data-part="running"]')).toHaveLength(1);

    act(() => sink.end());
    expect(rows.getByRole("button", { name: GHOSTS.title! }).querySelector('[data-part="running"]')).toBeNull();
  });
});

// ── The account ──────────────────────────────────────────────────────────────────────────────

// Owner 2026-12-09: as the Claude app's account button, the account is its picture at the drawer's foot,
// and Profile, Earn, Settings and Log out are behind it, in a small menu.
describe("Drawer: the account", () => {
  // Found in the document: while the account menu is open (a modal layer) the drawer is hidden from
  // the accessibility tree, so `dialog()` does not find it then.
  const account = () => document.querySelector<HTMLElement>('[role="dialog"] [data-part="account"]')!;

  it("the account: its picture with the initials, named for the account, no balance (usage meter: no number in the chrome)", async () => {
    renderDrawer();
    await open();
    const button = await accountButton("Account: Nia Long");
    expect(button).toBe(account());
    await settle();
    expect(button).toHaveTextContent(/^NL$/);
    expect(dialog()).not.toHaveTextContent(/credit|% used/);
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("the picture opens the account menu: the name, then Profile, Earn, Settings and Log out", async () => {
    renderDrawer();
    await open();
    const menu = await openAccountMenu("Account: Nia Long");
    expect(account()).toHaveAttribute("aria-expanded", "true");
    expect(within(menu).getByText("Nia Long")).toBeInTheDocument();
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Profile", "Earn", "Settings", "Log out"]);
    expect(within(menu).getByRole("menuitem", { name: "Profile" })).toHaveAttribute("href", "/profile");
    expect(within(menu).getByRole("menuitem", { name: "Earn" })).toHaveAttribute("href", "/earn");
    expect(within(menu).getByRole("menuitem", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(menu).not.toHaveTextContent(/credit|% used/);
  });

  it("Escape closes the account menu only: the drawer stays open and the focus is back on the picture", async () => {
    renderDrawer();
    await open();
    await openAccountMenu();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await settle();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(useShellStore.getState().drawerOpen).toBe(true);
    expect(dialog()).toBeInTheDocument();
    expect(document.activeElement).toBe(account());
  });

  it("no name: the email and its letter", async () => {
    answers.profile = { body: { ...NIA, name: "  " } };
    renderDrawer();
    await open();
    const button = await accountButton("Account: nia.tests@example.com");
    expect(button).toHaveTextContent(/^N$/);
    const menu = await openAccountMenu();
    expect(within(menu).getByText("nia.tests@example.com")).toBeInTheDocument();
  });

  it("neither: Account and ?", async () => {
    answers.profile = { body: { ...NIA, name: "", email: "" } };
    renderDrawer();
    await open();
    await waitFor(() => expect(account()).toHaveTextContent(/^\?$/));
    expect(account()).toHaveAccessibleName("Account");
    const menu = await openAccountMenu("Account");
    expect(within(menu).getByText("Account")).toBeInTheDocument();
  });

  it("opening the drawer asks for no balance", async () => {
    renderDrawer();
    await open();
    await accountButton("Account: Nia Long");
    await settle();
    expect(requests("/api/subscription")).toBe(0);
  });

  it("a failed profile read: Account and ?", async () => {
    answers.profile = { status: 500, body: { error: "down" } };
    renderDrawer();
    await open();
    // Empty while the read is out, then the fallback once it has failed.
    await waitFor(() => expect(account()).toHaveTextContent(/^\?$/));
    expect(account()).toHaveAccessibleName("Account");
    expect(useShellStore.getState().accountFace).toEqual({ picture: null, initials: "?" });
  });

  it("publishes the face for the openers: empty while the first read is out, then NL", async () => {
    const profile = deferred();
    answers.profile = { held: profile.held };
    renderDrawer();
    await settle();
    expect(useShellStore.getState().accountFace).toEqual({ picture: null, initials: "" });

    await act(async () => profile.resolve({ body: { ...NIA, avatar: "/avatars/nia.png" } }));
    await waitFor(() => expect(useShellStore.getState().accountFace).toEqual({ picture: "/avatars/nia.png", initials: "NL" }));
    // Published from the frame: the drawer itself was never opened.
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// ── Each row ─────────────────────────────────────────────────────────────────────────────────

describe("Drawer: what each row does", () => {
  it.each([
    ["Home", "/home"],
    ["Discover", "/feed"],
    ["Library", "/library"],
    ["View all", "/library"],
  ] as const)(
    "a row that leads elsewhere closes it and leaves the focus where the new screen puts it: %s",
    async (name, href) => {
      nav.pathname = "/audience";
      renderDrawer();
      const panel = await open();
      const link = await within(panel).findByRole("link", { name });
      expect(link).toHaveAttribute("href", href);

      fireEvent.click(link);
      expect(useShellStore.getState().drawerOpen).toBe(false);
      await settle();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).not.toBe(opener());
    },
  );

  it.each([
    ["Profile", "/profile"],
    ["Earn", "/earn"],
    ["Settings", "/settings"],
  ] as const)(
    "an account menu item that leads elsewhere closes the menu and the drawer; the focus is not sent back: %s",
    async (name, href) => {
      nav.pathname = "/audience";
      renderDrawer();
      await open();
      const menu = await openAccountMenu();
      const item = within(menu).getByRole("menuitem", { name });
      expect(item).toHaveAttribute("href", href);

      fireEvent.click(item);
      expect(useShellStore.getState().drawerOpen).toBe(false);
      await settle();
      expect(screen.queryByRole("menu")).toBeNull();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).not.toBe(opener());
    },
  );

  it("an account menu item for where the creator is closes both, and the focus goes back to the opener", async () => {
    nav.pathname = "/settings";
    renderDrawer();
    await open();
    const menu = await openAccountMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Settings" }));
    expect(useShellStore.getState().drawerOpen).toBe(false);
    await settle();
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it("Search closes the drawer in the tap and opens the search over chats and places", async () => {
    renderDrawer();
    const panel = await open();
    fireEvent.click(within(panel).getByRole("button", { name: "Search chats" }));
    expect(useShellStore.getState().drawerOpen).toBe(false);
    expect(useSidebarStore.getState().commandOpen).toBe(true);
    await settle();
    expect(screen.queryByRole("dialog", { name: "Menu" })).toBeNull();
    // The palette takes the focus (its field): nothing sends it back to the opener.
    expect(document.activeElement).not.toBe(opener());
  });

  it("a row that leads where the creator is closes it and the focus goes back to the opener", async () => {
    nav.pathname = "/audience";
    renderDrawer();
    const panel = await open();
    fireEvent.click(within(panel).getByRole("link", { name: "Audience" }));
    expect(useShellStore.getState().drawerOpen).toBe(false);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it("New chat inside a chat starts the new chat in the tap and closes the drawer; the focus is not sent to the opener", async () => {
    setActiveThreadCookie(HEADSET.id);
    useShellStore.setState({ threadOpen: true });
    useBoardStore.setState({ activeThreadId: HEADSET.id });
    renderDrawer();
    const panel = await open();
    const signal = useShellStore.getState().fieldFocusSignal;

    fireEvent.click(within(panel).getByRole("button", { name: "New chat" }));
    // In the tap, not after the slide.
    expect(router.push).toHaveBeenCalledWith("/home");
    expect(useBoardStore.getState().activeThreadId).toBeNull();
    expect(useShellStore.getState().drawerOpen).toBe(false);

    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).not.toBe(opener());
    expect(document.activeElement).not.toBe(field());
    expect(useShellStore.getState().fieldFocusSignal).toBe(signal);
  });

  it("New chat on another place goes Home in the tap; the focus is not sent to the opener", async () => {
    nav.pathname = "/library";
    renderDrawer();
    const panel = await open();
    const signal = useShellStore.getState().fieldFocusSignal;

    fireEvent.click(within(panel).getByRole("button", { name: "New chat" }));
    expect(router.push).toHaveBeenCalledWith("/home");
    expect(useShellStore.getState().drawerOpen).toBe(false);
    await settle();
    expect(document.activeElement).not.toBe(opener());
    expect(useShellStore.getState().fieldFocusSignal).toBe(signal);
  });

  it("New chat on a blank Home: the cursor is in the field when the tap returns", async () => {
    renderDrawer();
    const panel = await open();
    const signal = useShellStore.getState().fieldFocusSignal;

    fireEvent.click(within(panel).getByRole("button", { name: "New chat" }));
    // In the tap: the drawer closed first, so its focus trap was off when the field took the cursor
    // (a phone raises its keyboard only for a focus inside the tap). Nothing is pushed.
    expect(document.activeElement).toBe(field());
    expect(useShellStore.getState().fieldFocusSignal).toBe(signal + 1);
    expect(useShellStore.getState().drawerOpen).toBe(false);
    expect(router.push).not.toHaveBeenCalled();

    // Once the panel has gone the cursor is still there, and nothing sent it twice.
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(field());
    expect(useShellStore.getState().fieldFocusSignal).toBe(signal + 1);
  });

  it("Home inside a chat leaves the chat for the blank Home", async () => {
    setActiveThreadCookie(HEADSET.id);
    useShellStore.setState({ threadOpen: true });
    useBoardStore.setState({ activeThreadId: HEADSET.id });
    renderDrawer();
    const panel = await open();
    const signal = useShellStore.getState().fieldFocusSignal;
    const home = within(panel).getByRole("link", { name: "Home" });
    // Still the link to Home.
    expect(home).toHaveAttribute("href", "/home");

    fireEvent.click(home);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/home");
    expect(useBoardStore.getState().activeThreadId).toBeNull();
    expect(getActiveThreadCookie()).toBe(NEW_THREAD_SENTINEL);
    expect(useShellStore.getState().drawerOpen).toBe(false);

    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).not.toBe(opener());
    // No cursor sent to the field, as the band's New chat does from a chat.
    expect(useShellStore.getState().fieldFocusSignal).toBe(signal);
  });

  it("a recent chat opens on Home with no way back to Library", async () => {
    nav.pathname = "/library";
    useShellStore.getState().setThreadBack("/library");
    renderDrawer();
    const panel = await open();
    fireEvent.click(await within(panel).findByRole("button", { name: IDEAS.title! }));

    expect(useShellStore.getState().threadBack).toBeNull();
    expect(useBoardStore.getState().activeThreadId).toBe(IDEAS.id);
    expect(getActiveThreadCookie()).toBe(IDEAS.id);
    expect(router.push).toHaveBeenCalledWith("/home");
    expect(useShellStore.getState().drawerOpen).toBe(false);
    await settle();
    expect(document.activeElement).not.toBe(opener());
  });

  it("the open chat's own row only closes: nothing is opened again, the focus goes back to the opener", async () => {
    setActiveThreadCookie(HEADSET.id);
    useShellStore.setState({ threadOpen: true });
    useBoardStore.setState({ activeThreadId: HEADSET.id });
    renderDrawer();
    const panel = await open();
    const signal = useBoardStore.getState().activeThreadSignal;

    fireEvent.click(await within(panel).findByRole("button", { name: HEADSET.title! }));
    expect(useShellStore.getState().drawerOpen).toBe(false);
    expect(useBoardStore.getState().activeThreadSignal).toBe(signal);
    expect(router.push).not.toHaveBeenCalled();
    await settle();
    expect(document.activeElement).toBe(opener());
  });

  it("Log out (in the account menu) signs out once and closes; nothing is pushed", async () => {
    renderDrawer();
    await open();
    const menu = await openAccountMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Log out" }));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(useShellStore.getState().drawerOpen).toBe(false);
    await settle();
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

// ── Closing ──────────────────────────────────────────────────────────────────────────────────

describe("Drawer: closing", () => {
  it("Escape closes it; the focus goes back to the opener", async () => {
    renderDrawer();
    await open();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(useShellStore.getState().drawerOpen).toBe(false);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it("with a second opener on the screen (a place's bar), the focus goes back to the one on the screen", async () => {
    renderDrawer();
    // A place's bar: the header's opener has scrolled above the screen, the bar's is at its top.
    const bar = document.createElement("button");
    bar.type = "button";
    bar.setAttribute("data-drawer-opener", "");
    bar.textContent = "bar open";
    bar.addEventListener("click", () => useShellStore.getState().openDrawer());
    document.body.appendChild(bar);
    const box = (top: number) => () => ({ top, bottom: top + 36, left: 20, right: 56, width: 36, height: 36, x: 20, y: top, toJSON() {} }) as DOMRect;
    opener().getBoundingClientRect = box(-300);
    bar.getBoundingClientRect = box(6);
    bar.focus();
    fireEvent.click(bar);
    await settle();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(bar);
    bar.remove();
  });

  it("a tap on the page beside it (the cover over it) closes it; the focus goes back to the opener", async () => {
    renderDrawer();
    await open();
    const cover = document.querySelector<HTMLElement>('[data-part="cover"]')!;
    expect(cover).not.toBeNull();
    // Clear: the page beside the menu shows as the shell draws it (a card), not under a dim.
    expect(cover.className.split(/\s+/).filter((name) => /^bg-/.test(name))).toEqual([]);
    fireEvent.pointerDown(cover);
    await settle();
    expect(useShellStore.getState().drawerOpen).toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it("Close is out of sight until focused, and closes it", async () => {
    renderDrawer();
    const panel = await open();
    const close = within(panel).getByRole("button", { name: "Close" });
    expect(close.className.split(/\s+/)).toEqual(expect.arrayContaining(["sr-only", "focus-visible:not-sr-only"]));
    fireEvent.click(close);
    expect(useShellStore.getState().drawerOpen).toBe(false);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener());
  });

  it("another route closes it, and the focus is not moved to an opener", async () => {
    nav.pathname = "/library";
    const view = renderDrawer();
    await open();
    nav.pathname = "/feed";
    view.rerender(tree());
    expect(useShellStore.getState().drawerOpen).toBe(false);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).not.toBe(opener());
  });

  it("the window reaching 768 closes it", async () => {
    renderDrawer();
    await open();
    await act(async () => {
      setWidth(1024);
      window.dispatchEvent(new Event("resize"));
    });
    expect(useShellStore.getState().drawerOpen).toBe(false);
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["/audience", "link", "Library"],
    ["/home", "button", "New chat"],
  ] as const)(
    "after a row led elsewhere (%s, %s), the next opening closed with Escape gives the focus back to the opener",
    async (path, role, name) => {
      nav.pathname = path;
      renderDrawer();
      let panel = await open();
      fireEvent.click(within(panel).getByRole(role, { name }));
      await settle();
      expect(screen.queryByRole("dialog")).toBeNull();

      panel = await open();
      expect(panel).toBeInTheDocument();
      fireEvent.keyDown(document.activeElement!, { key: "Escape" });
      await settle();
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(opener());
    },
  );

  it("the shell leaving with it open leaves nothing behind: closed, no face; mounted again, no dialog", async () => {
    const view = renderDrawer();
    await open();
    await waitFor(() => expect(useShellStore.getState().accountFace).toEqual({ picture: null, initials: "NL" }));

    view.unmount();
    expect(useShellStore.getState().drawerOpen).toBe(false);
    expect(useShellStore.getState().accountFace).toBeNull();

    renderDrawer();
    await settle();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("it does not open on a wide window", async () => {
    setWidth(1024);
    renderDrawer();
    await settle();
    await act(async () => useShellStore.getState().openDrawer());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(useShellStore.getState().drawerOpen).toBe(false);
  });
});

// ── While it is open ─────────────────────────────────────────────────────────────────────────

describe("Drawer: while it is open", () => {
  it("while it is open the page behind is hidden from a screen reader and does not scroll", async () => {
    renderDrawer();
    expect(opener().closest('[aria-hidden="true"]')).toBeNull();
    await open();
    expect(opener().closest('[aria-hidden="true"]')).not.toBeNull();
    expect(document.body).toHaveAttribute("data-scroll-locked");

    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await settle();
    expect(opener().closest('[aria-hidden="true"]')).toBeNull();
    expect(document.body).not.toHaveAttribute("data-scroll-locked");
  });

  it("slides only when motion is allowed, at the width the page moves aside by", async () => {
    renderDrawer();
    const panel = await open();
    const cover = document.querySelector<HTMLElement>('[data-part="cover"]')!;
    const moving = (element: HTMLElement) =>
      element.className.split(/\s+/).filter((name) => /animate-|slide-|fade-|duration-/.test(name));
    expect(moving(panel)).toEqual(
      expect.arrayContaining([
        "motion-safe:data-[state=open]:slide-in-from-left",
        "motion-safe:data-[state=closed]:slide-out-to-left",
      ]),
    );
    for (const name of [...moving(panel), ...moving(cover)]) expect(name.startsWith("motion-safe:")).toBe(true);
    // The Claude app's menu width (320 of 414); NextShell moves the page by the same value. (The
    // panel's inline width is dropped by happy-dom's style parser; the browser captures measure it.)
    expect(DRAWER_WIDTH).toBe("min(77vw, 320px)");
  });

  it("axe finds nothing with it open", async () => {
    renderDrawer();
    const panel = await open();
    await within(panel).findByRole("list", { name: "Recent" });
    await accountButton("Account: Nia Long");
    // The drawer on its own, every rule.
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(panel)).toHaveNoViolations();
    // And the whole page under it, but for one rule. A modal Radix layer hides the page behind it from
    // a screen reader (`aria-hidden`) and keeps two tabbable focus guards beside it, while its focus
    // trap keeps the focus inside: `aria-hidden-focus` cannot see the trap.
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(document.body, { rules: { "aria-hidden-focus": { enabled: false } } })).toHaveNoViolations();
  });

  it("axe finds nothing in the account menu", async () => {
    renderDrawer();
    await open();
    const menu = await openAccountMenu("Account: Nia Long");
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(menu)).toHaveNoViolations();
  });
});
