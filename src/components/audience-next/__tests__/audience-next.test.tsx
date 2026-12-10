/** @vitest-environment happy-dom */
/**
 * AudienceNext — the page's container (spec 2026-11-25-audience, 3.2 to 3.3 and 3.8), rendered for real: the screen
 * and its parts, a group's sheet, More, the real hooks through TanStack Query, the real toasts, the real
 * shell store; the pages are the dev preview's (made-up audiences through the real model). Stand-ins only
 * at the edges: `fetch` (a request can be held and answered later), the router (`push`, `refresh`), the
 * build-time flag (on), `matchMedia` (a phone), and where More's confirming button is pressed the page's
 * clock (`performance.now`: it waits 500 ms).
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { axe } from "vitest-axe";

vi.setConfig({ testTimeout: 20_000 });
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/audience" }));

import { DEV_NOW, DEV_PAGES } from "@/app/(app)/dev/audience/fixtures";
import { settleClock } from "@/components/thread-next/answer-sheet";
import { ToastProvider } from "@/components/ui/toast";
import { audiencePageOf, type AudiencePage } from "@/lib/audience-next/audience-model";
import {
  AUDIENCE_STRINGS as S,
  deleteQuestion,
  disconnectFailed,
  disconnectItem,
  disconnectQuestion,
  fromVideos,
  moreLabel,
  newChatsUse,
  readAgainLine,
  stillReading,
  thinWhy,
} from "@/lib/audience-next/audience-words";
import { readAgainRequestOf } from "@/lib/audience-next/build-request";
import { SESSION_EXPIRED_EVENT } from "@/lib/auth/session-expired";
import { NEW_THREAD_SENTINEL, clearActiveThreadCookie, getActiveThreadCookie, setActiveThreadCookie } from "@/lib/threads/active-thread-cookie";
import { useBoardStore } from "@/stores/board-store";
import { useShellStore } from "@/stores/shell-store";

import { AudienceNext, TRY_HREF, ideasHref, type AudienceNextRead } from "../audience-next";

// ─── The edges ───────────────────────────────────────────────────────────────

interface Call {
  method: string;
  url: string;
  body: unknown;
}
let calls: Call[];
/** Refused requests, by "METHOD url", with their status. */
let refuse: Map<string, number>;
/** Held requests, by "METHOD url": answered by `release`. */
let holding: Set<string>;
let waiting: Map<string, Array<() => void>>;

function answer(call: Call): Response {
  const status = refuse.get(`${call.method} ${call.url}`);
  if (status) return new Response(JSON.stringify({ error: "refused" }), { status });
  if (call.method === "DELETE") return new Response(null, { status: 204 });
  return new Response(JSON.stringify({ success: true }), { status: 200 });
}

const release = async (key: string) => {
  const next = waiting.get(key)?.shift();
  if (!next) throw new Error(`nothing held for ${key}`);
  await act(async () => next());
};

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

beforeEach(() => {
  calls = [];
  refuse = new Map();
  holding = new Set();
  waiting = new Map();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const call: Call = {
        method: init?.method ?? "GET",
        url: String(input),
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      };
      calls.push(call);
      const key = `${call.method} ${call.url}`;
      if (!holding.has(key)) return answer(call);
      return new Promise<Response>((resolve) => {
        const queue = waiting.get(key) ?? [];
        queue.push(() => resolve(answer(call)));
        waiting.set(key, queue);
      });
    }),
  );
  widthIs("phone");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  router.push.mockReset();
  router.refresh.mockReset();
  useShellStore.setState({ pushedTitle: "" });
});

// ─── The pages ───────────────────────────────────────────────────────────────

const OWN = DEV_PAGES.own.page;
const NOT_DEFAULT = DEV_PAGES["not-default"].page;
const DESCRIBED = DEV_PAGES.described.page;
const PUT_DEFAULT = "PUT /api/settings/last-audience";

const readOf = (page: AudiencePage, pushed = false): AudienceNextRead => ({ kind: "audience", pushed, page });

/** The described page as the server reads it once renamed (the real model, the stored name changed). */
function describedNamed(name: string): AudiencePage {
  const input = DEV_PAGES.described.input;
  return audiencePageOf({ ...input, audience: { ...input.audience, name } }, DEV_NOW);
}

function show(read: AudienceNextRead) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrap = (r: AudienceNextRead) => (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AudienceNext read={r} />
      </ToastProvider>
    </QueryClientProvider>
  );
  const view = render(wrap(read));
  /** A fresh read from the server, as `router.refresh()` brings it. */
  const refreshWith = (next: AudienceNextRead) => view.rerender(wrap(next));
  return { ...view, refreshWith };
}

// ─── Small readers ───────────────────────────────────────────────────────────

const block = (name: string) => document.querySelector<HTMLElement>(`[data-block="${name}"]`);
const groupRows = () => Array.from(document.querySelectorAll<HTMLButtonElement>("[data-group-row]"));
const dimmed = () => Array.from(document.querySelectorAll("[data-ring] [data-dimmed]")).map((w) => w.getAttribute("data-wedge"));
const centre = () => Array.from(document.querySelectorAll("[data-ring-centre] text")).map((t) => t.textContent);
const tryVideo = () => screen.getByRole("button", { name: S.tryVideo });
const ideas = () => screen.getByRole("button", { name: S.ideas });
const more = (name: string) => screen.getByRole("button", { name: moreLabel(name) });
/** The audience's name as the page shows it: More's label names it. */
const shownName = () => screen.getByRole("button", { name: new RegExp(`^${S.more}: `), hidden: true }).getAttribute("aria-label");
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));
/** A press as a pointer gives it: the control takes the focus first. */
const press = (el: HTMLElement) => {
  el.focus();
  fireEvent.click(el);
};
const openMore = (name: string) => press(more(name));
const menuItem = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name });
/** More's Use for new chats: More opened, its item pressed (the menu closes with the focus on More first). */
const useForNewChats = (name: string) => {
  openMore(name);
  fireEvent.click(menuItem(S.useForNewChats));
};
/** Whether More offers Use for new chats: opened, looked at, closed again (the focus back on More). */
async function offersUseForNewChats(name: string): Promise<boolean> {
  openMore(name);
  const offered = within(screen.getByRole("dialog")).queryByRole("button", { name: S.useForNewChats }) !== null;
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  return offered;
}
function clock() {
  vi.useFakeTimers({ toFake: ["performance"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

// ─── The drawer's opener ─────────────────────────────────────────────────────

describe("AudienceNext — the drawer's opener on the phone", () => {
  // The face the drawer's frame publishes (the shell mounts it; here it is set as it would be).
  beforeEach(() => useShellStore.setState({ drawerOpen: false, accountFace: { picture: null, initials: "NL" } }));
  afterEach(() => useShellStore.setState({ drawerOpen: false, accountFace: null }));

  it("/audience carries the opener; a pushed audience does not", async () => {
    show(readOf(OWN));
    // The phone's top bar (owner 2026-12-10, the Claude app's): the menu's glass button first, the place's name.
    const opener = screen.getByRole("button", { name: "Open menu" });
    const bar = opener.closest<HTMLElement>("[data-place-bar]")!;
    expect(bar).toHaveTextContent(S.title);
    expect(bar.compareDocumentPosition(screen.getByRole("heading", { level: 1, name: S.title })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(opener);
    expect(useShellStore.getState().drawerOpen).toBe(true);
    await settle();
    // The opener reads the shell's store only: nothing sent, nowhere pushed.
    expect(calls).toEqual([]);
    expect(router.push).not.toHaveBeenCalled();
    cleanup();

    show(readOf(NOT_DEFAULT, true));
    expect(screen.queryByRole("button", { name: "Open menu" })).toBeNull();
    expect(document.querySelector('[data-part="opener"]')).toBeNull();
  });
});

// ─── A group ─────────────────────────────────────────────────────────────────

describe("AudienceNext — a group's sheet", () => {
  it("a row opens the group's sheet and dims the other nine wedges; closing lights the ring again and gives the focus back to the row", async () => {
    show(readOf(OWN));
    const third = OWN.groups[2]!;
    const row = groupRows()[2]!;
    press(row);
    const sheet = await screen.findByRole("dialog", { name: third.name });
    expect(dimmed()).toHaveLength(9);
    expect(dimmed()).not.toContain(third.group);
    expect(centre()).toEqual([String(third.count), third.name]);
    expect(within(sheet).getByText(`“${third.line}”`)).toBeInTheDocument();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(dimmed()).toEqual([]);
    expect(centre()).toEqual([S.ringTotal, S.ringUnit]);
    await waitFor(() => expect(row).toHaveFocus());
  });

  it("a wedge opens it too; the focus then goes back to that group's row", async () => {
    show(readOf(OWN));
    const second = OWN.groups[1]!;
    fireEvent.click(document.querySelector(`[data-wedge-area="${second.group}"]`)!);
    await screen.findByRole("dialog", { name: second.name });
    expect(dimmed()).toHaveLength(9);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(groupRows()[1]).toHaveFocus());
  });

  it("a wedge whose row is not on screen (after the first four) opens the sheet; closing puts the focus on All 10, the way to that row (not on the page's top)", async () => {
    show(readOf(OWN));
    const ninth = OWN.groups[8]!;
    expect(groupRows()).toHaveLength(4);
    fireEvent.click(document.querySelector(`[data-wedge-area="${ninth.group}"]`)!);
    await screen.findByRole("dialog", { name: ninth.name });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await settle();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: `All ${OWN.groups.length}` }));
  });

  it("the sheet keeps its group while it leaves (its content does not empty in the exit)", async () => {
    const style = document.createElement("style");
    style.textContent = '[data-sheet][data-state="open"] { animation-name: enter; } [data-sheet][data-state="closed"] { animation-name: exit; }';
    document.head.append(style);
    onTestFinished(() => style.remove());
    show(readOf(OWN));
    const first = OWN.groups[0]!;
    press(groupRows()[0]!);
    await screen.findByRole("dialog", { name: first.name });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await settle();
    const closing = document.querySelector<HTMLElement>('[data-sheet="sheet"]');
    expect(closing).toHaveAttribute("data-state", "closed");
    expect(closing!.textContent).toContain(first.name);
    // The ring is lit again at once.
    expect(dimmed()).toEqual([]);
  });

  it("has no axe violations with the sheet open", async () => {
    show(readOf(OWN));
    press(groupRows()[0]!);
    const sheet = await screen.findByRole("dialog");
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(sheet)).toHaveNoViolations();
  });
});

// ─── Try, Ideas and "Use for new chats" ──────────────────────────────────────

describe("AudienceNext — Try a video on them", () => {
  it("with a chat open, the main button starts a new chat at the try address: the pointer is the new-chat sentinel, no chat is active", async () => {
    setActiveThreadCookie("t-open");
    useBoardStore.setState({ activeThreadId: "t-open" });
    onTestFinished(() => {
      clearActiveThreadCookie();
      useBoardStore.setState({ activeThreadId: null });
    });
    show(readOf(OWN));
    press(tryVideo());
    expect(getActiveThreadCookie()).toBe(NEW_THREAD_SENTINEL);
    expect(useBoardStore.getState().activeThreadId).toBeNull();
    expect(router.push).toHaveBeenCalledWith(TRY_HREF);
    cleanup();

    // Not the default yet: the same, once its write is answered.
    setActiveThreadCookie("t-open");
    useBoardStore.setState({ activeThreadId: "t-open" });
    show(readOf(NOT_DEFAULT, true));
    press(tryVideo());
    await waitFor(() => expect(router.push).toHaveBeenLastCalledWith(TRY_HREF));
    expect(getActiveThreadCookie()).toBe(NEW_THREAD_SENTINEL);
    expect(useBoardStore.getState().activeThreadId).toBeNull();
  });

  it("TRY_HREF is Home with Test picked: no seed, no run, no audience", () => {
    expect(TRY_HREF).toBe("/home?v=Test");
    const params = new URL(TRY_HREF, "https://maven.test").searchParams;
    expect([...params.keys()]).toEqual(["v"]);
  });

  it("the audience new chats use: straight to Home, nothing sent", () => {
    show(readOf(OWN));
    press(tryVideo());
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith("/home?v=Test");
    expect(calls).toEqual([]);
  });

  it("another audience: it is made the one new chats use first; Home only once the server said yes", async () => {
    holding.add(PUT_DEFAULT);
    show(readOf(NOT_DEFAULT, true));
    press(tryVideo());
    await waitFor(() => expect(calls).toEqual([{ method: "PUT", url: "/api/settings/last-audience", body: { audienceId: NOT_DEFAULT.id } }]));
    expect(router.push).not.toHaveBeenCalled();
    expect(tryVideo()).toHaveAttribute("aria-busy", "true");
    await release(PUT_DEFAULT);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/home?v=Test"));
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it("a second press while it waits sends nothing more, nor a press on Ideas or on More's Use for new chats", async () => {
    holding.add(PUT_DEFAULT);
    show(readOf(NOT_DEFAULT, true));
    press(tryVideo());
    press(tryVideo());
    fireEvent.click(tryVideo());
    press(ideas());
    useForNewChats(NOT_DEFAULT.name);
    await waitFor(() => expect(calls).toHaveLength(1));
    await settle();
    expect(calls).toHaveLength(1);
    await release(PUT_DEFAULT);
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    expect(router.push).toHaveBeenCalledWith(TRY_HREF);
    expect(calls).toHaveLength(1);
  });

  it("two presses before the page draws again (a double tap) send one request", async () => {
    holding.add(PUT_DEFAULT);
    show(readOf(NOT_DEFAULT, true));
    const button = tryVideo();
    act(() => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(calls).toHaveLength(1));
    await settle();
    expect(calls).toHaveLength(1);
    await release(PUT_DEFAULT);
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
  });

  it("refused: Couldn't switch the audience., and the page stays (nothing pushed, the button free again)", async () => {
    refuse.set(PUT_DEFAULT, 500);
    show(readOf(NOT_DEFAULT, true));
    press(tryVideo());
    expect(await screen.findByText(S.switchFailed)).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    expect(tryVideo()).not.toHaveAttribute("aria-busy");
  });
});

describe("AudienceNext — Ideas for them", () => {
  it("Ideas for them: makes it the default, then opens Make with the field pre-filled from what works", async () => {
    // A chat open, as Try's test: the sentinel below proves Ideas left it for a new chat (`newThreadAt`).
    setActiveThreadCookie("t-open");
    useBoardStore.setState({ activeThreadId: "t-open" });
    onTestFinished(() => {
      clearActiveThreadCookie();
      useBoardStore.setState({ activeThreadId: null });
    });
    holding.add(PUT_DEFAULT);
    show(readOf(NOT_DEFAULT, true));
    const href = ideasHref(NOT_DEFAULT.ideasPrompt!);
    press(ideas());
    await waitFor(() => expect(calls).toEqual([{ method: "PUT", url: "/api/settings/last-audience", body: { audienceId: NOT_DEFAULT.id } }]));
    // The default first: Home opens only once the server said yes.
    expect(router.push).not.toHaveBeenCalled();
    expect(ideas()).toHaveAttribute("aria-busy", "true");
    expect(tryVideo()).not.toHaveAttribute("aria-busy");
    await release(PUT_DEFAULT);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(href));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(getActiveThreadCookie()).toBe(NEW_THREAD_SENTINEL);
    expect(useBoardStore.getState().activeThreadId).toBeNull();
    const params = new URL(href, "http://x").searchParams;
    expect(params.get("v")).toBe("Make");
    expect(params.get("seed")).toBe(NOT_DEFAULT.ideasPrompt);
    // Never sent on its own, and no audience in the address (Home does not read it).
    expect(params.has("run")).toBe(false);
    expect(params.has("aud")).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("the audience new chats use: straight to Make, nothing sent", () => {
    show(readOf(OWN));
    press(ideas());
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith(ideasHref(OWN.ideasPrompt!));
    expect(calls).toEqual([]);
  });
});

describe("AudienceNext — Use for new chats (More's item)", () => {
  it("PUTs the audience, says New chats use @handle, reads the page again; the item leaves More at once and the focus stays on More", async () => {
    show(readOf(NOT_DEFAULT, true));
    expect(block("identity")).not.toHaveTextContent(S.usedForNewChats);
    useForNewChats(NOT_DEFAULT.name);
    // The menu closed with the focus on More before it acted.
    expect(more(NOT_DEFAULT.name)).toHaveFocus();
    expect(await screen.findByText(newChatsUse("@nia.tests"))).toBeInTheDocument();
    expect(calls).toEqual([{ method: "PUT", url: "/api/settings/last-audience", body: { audienceId: NOT_DEFAULT.id } }]);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
    expect(more(NOT_DEFAULT.name)).toHaveFocus();
    expect(block("identity")).toHaveTextContent(S.usedForNewChats);
    expect(await offersUseForNewChats(NOT_DEFAULT.name)).toBe(false);
    // Now the default, the main button goes straight to Home.
    press(tryVideo());
    expect(router.push).toHaveBeenCalledWith("/home?v=Test");
    expect(calls).toHaveLength(1);
  });

  it("the audience new chats use: More has no Use for new chats", async () => {
    show(readOf(OWN));
    expect(await offersUseForNewChats(OWN.name)).toBe(false);
  });

  it("the page shown as the default lasts until a new read: one that still says otherwise brings More's item back", async () => {
    const { refreshWith } = show(readOf(NOT_DEFAULT, true));
    useForNewChats(NOT_DEFAULT.name);
    expect(await screen.findByText(newChatsUse("@nia.tests"))).toBeInTheDocument();
    expect(await offersUseForNewChats(NOT_DEFAULT.name)).toBe(false);
    // The default was changed elsewhere meanwhile: the read again says this one is not it.
    refreshWith(readOf(NOT_DEFAULT, true));
    expect(await offersUseForNewChats(NOT_DEFAULT.name)).toBe(true);
  });

  it("while it waits: a second press sends nothing; the page's buttons are not shown busy", async () => {
    holding.add(PUT_DEFAULT);
    show(readOf(NOT_DEFAULT, true));
    useForNewChats(NOT_DEFAULT.name);
    await waitFor(() => expect(calls).toHaveLength(1));
    // The menu's path has no busy state on the page.
    expect(tryVideo()).not.toHaveAttribute("aria-busy");
    expect(ideas()).not.toHaveAttribute("aria-busy");
    useForNewChats(NOT_DEFAULT.name);
    await settle();
    expect(calls).toHaveLength(1);
    await release(PUT_DEFAULT);
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(calls).toHaveLength(1);
  });

  it("two presses before the page draws again (a double tap) send one request", async () => {
    holding.add(PUT_DEFAULT);
    show(readOf(NOT_DEFAULT, true));
    openMore(NOT_DEFAULT.name);
    const item = menuItem(S.useForNewChats);
    act(() => {
      item.click();
      item.click();
    });
    await waitFor(() => expect(calls).toHaveLength(1));
    await settle();
    expect(calls).toHaveLength(1);
    await release(PUT_DEFAULT);
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  });

  it("refused: Couldn't switch the audience.; nothing read again; More still offers it", async () => {
    refuse.set(PUT_DEFAULT, 500);
    show(readOf(NOT_DEFAULT, true));
    useForNewChats(NOT_DEFAULT.name);
    expect(await screen.findByText(S.switchFailed)).toBeInTheDocument();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(block("identity")).not.toHaveTextContent(S.usedForNewChats);
    expect(await offersUseForNewChats(NOT_DEFAULT.name)).toBe(true);
  });
});

// ─── More ────────────────────────────────────────────────────────────────────

describe("AudienceNext — More", () => {
  it("an audience has More in its identity row (not in the header); none yet and a failed read have none", () => {
    show(readOf(OWN));
    expect(within(block("identity")!).getByRole("button", { name: moreLabel(OWN.name) })).toBeInTheDocument();
    expect(within(document.querySelector("header")!).queryByRole("button", { name: moreLabel(OWN.name) })).toBeNull();
    cleanup();
    show({ kind: "none", pushed: false });
    expect(screen.queryByRole("button", { name: new RegExp(`^${S.more}:`) })).toBeNull();
    cleanup();
    show({ kind: "failed", pushed: false });
    expect(screen.queryByRole("button", { name: new RegExp(`^${S.more}:`) })).toBeNull();
  });

  it("has Read again for an account's audience (own or another creator's), none for a described one", () => {
    for (const page of [OWN, DEV_PAGES.other.page]) {
      show(readOf(page));
      openMore(page.name);
      expect(within(screen.getByRole("dialog")).getByRole("button", { name: S.readAgain })).toBeInTheDocument();
      cleanup();
    }
    show(readOf(DESCRIBED));
    openMore(DESCRIBED.name);
    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: S.readAgain })).toBeNull();
  });

  it("rename: the new name shows at once, the PATCH goes out, the page is read again, and the name stays once the page carries it", async () => {
    holding.add(`PATCH /api/audiences/${DESCRIBED.id}`);
    const { refreshWith } = show(readOf(DESCRIBED));
    openMore(DESCRIBED.name);
    fireEvent.click(menuItem(S.rename));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), { target: { value: "Night owls" } });
    fireEvent.click(menuItem(S.save));
    await settle();
    // The name is More's (the source card says where it came from, not the name, since 2026-12-05).
    const title = () => shownName();
    expect(title()).toBe(moreLabel("Night owls"));
    expect(more("Night owls")).toBeInTheDocument();
    expect(calls).toEqual([{ method: "PATCH", url: `/api/audiences/${DESCRIBED.id}`, body: { name: "Night owls" } }]);
    expect(router.refresh).not.toHaveBeenCalled();

    await release(`PATCH /api/audiences/${DESCRIBED.id}`);
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    expect(title()).toBe(moreLabel("Night owls"));
    // The refresh brings the page with the stored name: it stays.
    refreshWith(readOf(describedNamed("Night owls")));
    expect(title()).toBe(moreLabel("Night owls"));
    // And a later read with another name is shown as it is: the page's name is the server's again.
    refreshWith(readOf(describedNamed("Early birds")));
    expect(title()).toBe(moreLabel("Early birds"));
  });

  it("a pushed page's title follows the rename", async () => {
    show(readOf(NOT_DEFAULT, true));
    expect(useShellStore.getState().pushedTitle).toBe(NOT_DEFAULT.name);
    openMore(NOT_DEFAULT.name);
    fireEvent.click(menuItem(S.rename));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), { target: { value: "My kitchen crowd" } });
    fireEvent.click(menuItem(S.save));
    await settle();
    expect(useShellStore.getState().pushedTitle).toBe("My kitchen crowd");
  });

  it("a refused rename puts the old name back and says Couldn't rename that audience.", async () => {
    refuse.set(`PATCH /api/audiences/${DESCRIBED.id}`, 500);
    show(readOf(DESCRIBED));
    openMore(DESCRIBED.name);
    fireEvent.click(menuItem(S.rename));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), { target: { value: "Night owls" } });
    fireEvent.click(menuItem(S.save));
    expect(await screen.findByText(S.renameFailed)).toBeInTheDocument();
    expect(shownName()).toBe(moreLabel(DESCRIBED.name));
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("delete: DELETE the audience, then to /audience, read again", async () => {
    clock();
    show(readOf(DESCRIBED));
    openMore(DESCRIBED.name);
    fireEvent.click(menuItem(S.deleteAudience));
    expect(within(screen.getByRole("dialog")).getByText(deleteQuestion(DESCRIBED.name))).toBeInTheDocument();
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.delete));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/audience"));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([{ method: "DELETE", url: `/api/audiences/${DESCRIBED.id}`, body: null }]);
  });

  it("disconnect: the audience, then the account behind it; then to /audience, read again", async () => {
    clock();
    show(readOf(OWN));
    openMore(OWN.name);
    fireEvent.click(menuItem(disconnectItem("nia.tests")));
    expect(within(screen.getByRole("dialog")).getByText(disconnectQuestion("nia.tests"))).toBeInTheDocument();
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.disconnect));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/audience"));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    const removal = OWN.removal as Extract<AudiencePage["removal"], { kind: "disconnect" }>;
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`DELETE /api/audiences/${OWN.id}`, `DELETE /api/connected-accounts/${removal.accountId}`]);
  });

  it("a refused delete says Couldn't delete that audience., stays, and reads the page again", async () => {
    clock();
    refuse.set(`DELETE /api/audiences/${DESCRIBED.id}`, 500);
    show(readOf(DESCRIBED));
    openMore(DESCRIBED.name);
    fireEvent.click(menuItem(S.deleteAudience));
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.delete));
    expect(await screen.findByText(S.deleteFailed)).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("a refused disconnect says Couldn't disconnect @handle., stays, and reads the page again", async () => {
    clock();
    const removal = OWN.removal as Extract<AudiencePage["removal"], { kind: "disconnect" }>;
    refuse.set(`DELETE /api/connected-accounts/${removal.accountId}`, 500);
    show(readOf(OWN));
    openMore(OWN.name);
    fireEvent.click(menuItem(disconnectItem("nia.tests")));
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.disconnect));
    expect(await screen.findByText(disconnectFailed("nia.tests"))).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // The order stays the old screen's: the audience is deleted first, so a refused account leaves the
    // audience gone and the account connected (its disconnect is on You).
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`DELETE /api/audiences/${OWN.id}`, `DELETE /api/connected-accounts/${removal.accountId}`]);
  });

  it("after a remove, another audience shown on the same screen can be removed too", async () => {
    clock();
    const { refreshWith } = show(readOf(DESCRIBED));
    openMore(DESCRIBED.name);
    fireEvent.click(menuItem(S.deleteAudience));
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.delete));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/audience"));
    await settle();
    // `/audience` again, now showing the next audience on the same mounted screen.
    refreshWith(readOf(OWN));
    openMore(OWN.name);
    fireEvent.click(menuItem(disconnectItem("nia.tests")));
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.disconnect));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(2));
    const removal = OWN.removal as Extract<AudiencePage["removal"], { kind: "disconnect" }>;
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      `DELETE /api/audiences/${DESCRIBED.id}`,
      `DELETE /api/audiences/${OWN.id}`,
      `DELETE /api/connected-accounts/${removal.accountId}`,
    ]);
  });

  it("while a remove is out, Try, Ideas and More's Use for new chats send nothing and open nothing", async () => {
    clock();
    holding.add(`DELETE /api/audiences/${NOT_DEFAULT.id}`);
    show(readOf(NOT_DEFAULT, true));
    openMore(NOT_DEFAULT.name);
    fireEvent.click(menuItem(disconnectItem("nia.tests")));
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.disconnect));
    await waitFor(() => expect(calls).toHaveLength(1));
    await settle();
    press(tryVideo());
    press(ideas());
    useForNewChats(NOT_DEFAULT.name);
    await settle();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`DELETE /api/audiences/${NOT_DEFAULT.id}`]);
    expect(router.push).not.toHaveBeenCalled();
    await release(`DELETE /api/audiences/${NOT_DEFAULT.id}`);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/audience"));
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it("has no axe violations with More open", async () => {
    show(readOf(OWN));
    openMore(OWN.name);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(screen.getByRole("dialog"))).toHaveNoViolations();
  });
});

// ─── An expired session ──────────────────────────────────────────────────────

describe("AudienceNext — an expired session (a 401): the session dialog is the whole answer", () => {
  let raised: number;
  const count = () => {
    raised += 1;
  };
  beforeEach(() => {
    raised = 0;
    window.addEventListener(SESSION_EXPIRED_EVENT, count);
  });
  afterEach(() => window.removeEventListener(SESSION_EXPIRED_EVENT, count));

  const noToast = () => {
    for (const words of [S.renameFailed, S.switchFailed, S.deleteFailed, disconnectFailed("nia.tests")]) {
      expect(screen.queryByText(words)).toBeNull();
    }
  };

  it("rename: the old name comes back, and no refusal toast", async () => {
    refuse.set(`PATCH /api/audiences/${DESCRIBED.id}`, 401);
    show(readOf(DESCRIBED));
    openMore(DESCRIBED.name);
    fireEvent.click(menuItem(S.rename));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), { target: { value: "Night owls" } });
    fireEvent.click(menuItem(S.save));
    await waitFor(() => expect(raised).toBe(1));
    await waitFor(() => expect(shownName()).toBe(moreLabel(DESCRIBED.name)));
    await settle();
    noToast();
  });

  it("Use for new chats: no refusal toast; More still offers it", async () => {
    refuse.set(PUT_DEFAULT, 401);
    show(readOf(NOT_DEFAULT, true));
    useForNewChats(NOT_DEFAULT.name);
    await waitFor(() => expect(raised).toBe(1));
    await settle();
    noToast();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(await offersUseForNewChats(NOT_DEFAULT.name)).toBe(true);
  });

  it("Try a video on them: no refusal toast, Home does not open", async () => {
    refuse.set(PUT_DEFAULT, 401);
    show(readOf(NOT_DEFAULT, true));
    press(tryVideo());
    await waitFor(() => expect(raised).toBe(1));
    await settle();
    noToast();
    expect(router.push).not.toHaveBeenCalled();
    expect(tryVideo()).not.toHaveAttribute("aria-busy");
  });

  it("remove: no refusal toast; the page is read again", async () => {
    clock();
    refuse.set(`DELETE /api/audiences/${OWN.id}`, 401);
    show(readOf(OWN));
    openMore(OWN.name);
    fireEvent.click(menuItem(disconnectItem("nia.tests")));
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.disconnect));
    await waitFor(() => expect(raised).toBe(1));
    await settle();
    noToast();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

// ─── The other states ────────────────────────────────────────────────────────

describe("AudienceNext — none yet and a failed read", () => {
  it("failed: Try again reads the page again", () => {
    show({ kind: "failed", pushed: false });
    expect(screen.getByRole("alert")).toHaveTextContent(S.loadFailed);
    fireEvent.click(screen.getByRole("button", { name: S.tryAgain }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([]);
  });

  it("none yet: the invitation, with nothing sent", () => {
    show({ kind: "none", pushed: false });
    expect(screen.getByRole("heading", { name: S.noneTitle })).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it("pushed: the shell's title names the audience", () => {
    show(readOf(NOT_DEFAULT, true));
    expect(useShellStore.getState().pushedTitle).toBe(NOT_DEFAULT.name);
  });
});

// ─── The header and the identity row: More, no pill ──────────────────────────

describe("AudienceNext — the header", () => {
  /** A page as the server reads it. */
  const readWith = (name: keyof typeof DEV_PAGES, pushed = DEV_PAGES[name].pushed): Extract<AudienceNextRead, { kind: "audience" }> => ({
    kind: "audience",
    pushed,
    page: DEV_PAGES[name].page,
  });

  it("an audience has More in its identity row and no pill; none yet and a failed read have neither", () => {
    show(readWith("own"));
    expect(document.querySelector("[data-audience-pill]")).toBeNull();
    expect(within(block("identity")!).getByRole("button", { name: moreLabel(OWN.name) })).toBeInTheDocument();
    // The page's header holds no control; the phone's top bar the menu alone (owner 2026-12-10).
    const header = document.querySelector("header")!;
    expect(within(header).queryAllByRole("button")).toEqual([]);
    const bar = document.querySelector<HTMLElement>("[data-place-bar]")!;
    expect(within(bar).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Open menu"]);
    cleanup();
    show({ kind: "none", pushed: false });
    expect(document.querySelector("[data-audience-pill]")).toBeNull();
    expect(screen.queryByRole("button", { name: new RegExp(`^${S.more}: `) })).toBeNull();
    cleanup();
    show({ kind: "failed", pushed: false });
    expect(document.querySelector("[data-audience-pill]")).toBeNull();
    expect(screen.queryByRole("button", { name: new RegExp(`^${S.more}: `) })).toBeNull();
  });

  it("a rename shows in More and in the identity row's face at once", async () => {
    show(readWith("described"));
    openMore(DESCRIBED.name);
    fireEvent.click(menuItem(S.rename));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), { target: { value: "Night owls" } });
    fireEvent.click(menuItem(S.save));
    await settle();
    expect(shownName()).toBe(moreLabel("Night owls"));
    // The face's initial follows the new name.
    expect(block("identity")!.querySelector("[data-face]")).toHaveTextContent("N");
  });

  it("while a remove is out for the audience shown, Try a video on them sends nothing and goes nowhere", async () => {
    clock();
    holding.add(`DELETE /api/audiences/${DESCRIBED.id}`);
    show(readWith("described"));
    openMore(DESCRIBED.name);
    fireEvent.click(menuItem(S.deleteAudience));
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.delete));
    await waitFor(() => expect(calls).toHaveLength(1));
    press(tryVideo());
    await settle();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`DELETE /api/audiences/${DESCRIBED.id}`]);
    expect(router.push).not.toHaveBeenCalled();
    await release(`DELETE /api/audiences/${DESCRIBED.id}`);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/audience"));
  });
});

// ─── Read again ──────────────────────────────────────────────────────────────

describe("AudienceNext — Read again", () => {
  const CALIBRATE = "POST /api/audiences/calibrate";
  const OTHER = DEV_PAGES.other.page;
  const enc = new TextEncoder();

  /** The read's stream, written to as the route writes it. */
  function madeUpStream() {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    return {
      body,
      send: (event: string, data: unknown) => controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)),
      close: () => controller.close(),
    };
  }
  let stream: ReturnType<typeof madeUpStream>;
  /** The read's refusal, when a test wants one (a 401: the session is gone). */
  let calibrateStatus: number | null;
  let tick = 0;

  beforeEach(() => {
    stream = madeUpStream();
    calibrateStatus = null;
    // The read answers a stream; every other request goes to the edge above.
    const edge = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (`${init?.method ?? "GET"} ${String(input)}` !== CALIBRATE) return edge(input, init);
        calls.push({ method: "POST", url: String(input), body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
        if (calibrateStatus !== null) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: calibrateStatus });
        return { ok: true, status: 200, body: stream.body } as unknown as Response;
      }),
    );
    // The question's first moment takes no press; a test here is not about that moment.
    settleClock.now = () => (tick += 1000);
  });
  afterEach(async () => {
    settleClock.now = () => performance.now();
    // A read left open would stay on its way for the next test (the record outlives a page): end it.
    vi.useRealTimers();
    try {
      stream.close();
    } catch {
      // Already ended.
    }
    await settle();
  });

  /** The identity row's Read again: drawn only while the read is old (every made-up page's is, at DEV_NOW). */
  const identityAgain = () => within(block("identity")!).getByRole("button", { name: S.readAgain });
  /** OWN as the server reads it once read again: read today, so the identity row draws no Read again. */
  const readToday = (): AudiencePage => {
    const { input } = DEV_PAGES.own;
    return audiencePageOf(input, new Date(input.audience.signature!.provenance.scraped_at));
  };
  const question = () => screen.getByRole("dialog", { name: S.readAgain });
  const confirm = () => fireEvent.click(within(question()).getByRole("button", { name: S.readAgain }));
  const header = () => document.querySelector("header")!;
  const building = () => document.querySelector<HTMLElement>("[data-building]");
  /** A beforeunload as the browser fires it: true when the page asked to stay. */
  function leaving(): boolean {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }
  async function readAgain(page: AudiencePage = OWN) {
    const view = show(readOf(page));
    press(identityAgain());
    confirm();
    await settle();
    return view;
  }

  it("the identity row's Read again (an old read) asks first; Cancel closes it with the focus back on that button, nothing sent", async () => {
    show(readOf(OWN));
    const again = identityAgain();
    press(again);
    expect(within(question()).getByText(readAgainLine("nia.tests"))).toBeInTheDocument();
    fireEvent.click(within(question()).getByRole("button", { name: S.cancel }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(again).toHaveFocus());
    await settle();
    expect(calls).toEqual([]);
  });

  it("More's Read again asks the same; closing gives the focus back to More", async () => {
    show(readOf(OWN));
    openMore(OWN.name);
    fireEvent.click(menuItem(S.readAgain));
    expect(within(question()).getByText(readAgainLine("nia.tests"))).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(more(OWN.name)).toHaveFocus());
    expect(calls).toEqual([]);
  });

  it("another creator's audience is read again too; a described one has no Read again in its identity row", () => {
    show(readOf(OTHER));
    press(identityAgain());
    expect(within(question()).getByText(readAgainLine("leo.makes"))).toBeInTheDocument();
    cleanup();
    show(readOf(DESCRIBED));
    expect(within(block("identity")!).queryByRole("button", { name: S.readAgain })).toBeNull();
  });

  it("confirming reads the same audience again: the request carries its id, and nothing else is sent (no PUT)", async () => {
    await readAgain();
    expect(calls).toEqual([{ method: "POST", url: "/api/audiences/calibrate", body: readAgainRequestOf(OWN.readAgain!) }]);
    expect(calls[0]!.body).toMatchObject({ audienceId: OWN.id, handle: "nia.tests", type: "personal", platform: "tiktok" });
  });

  it("while it runs the building view stands in for the page: the title stays, no More; the view has the focus", async () => {
    await readAgain();
    expect(building()).toHaveAttribute("data-building", "running");
    expect(document.querySelector("[data-audience-body]")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: S.title })).toBeInTheDocument();
    expect(within(header()).queryAllByRole("button")).toEqual([]);
    expect(within(document.querySelector<HTMLElement>("[data-place-bar]")!).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Open menu"]);
    expect(screen.queryByRole("button", { name: moreLabel(OWN.name) })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: S.building })).toHaveFocus();
    // The audience's own face, and whose videos the evidence names.
    expect(building()!.querySelector("[data-face]")).toHaveTextContent(OWN.face.initial);
    stream.send("evidence", { handle: "nia.tests", avatarUrl: "", videos: [{ coverUrl: null, views: 1 }] });
    await settle();
    expect(building()!.querySelector("[data-evidence]")).toHaveTextContent(fromVideos("your"));
  });

  it("another creator's: the evidence is from their videos", async () => {
    await readAgain(OTHER);
    stream.send("evidence", { handle: "leo.makes", avatarUrl: "", videos: [{ coverUrl: null, views: 1 }] });
    await settle();
    expect(building()!.querySelector("[data-evidence]")).toHaveTextContent(fromVideos("their"));
  });

  it("asks to keep the page open while it runs; not once it is over", async () => {
    show(readOf(OWN));
    expect(leaving()).toBe(false);
    press(identityAgain());
    confirm();
    await settle();
    expect(leaving()).toBe(true);
    stream.send("fallback", { reason: "thin" });
    await settle();
    expect(leaving()).toBe(false);
  });

  it("done (once the stream closes): the page is read again; the view stays until the new read arrives (no old groups, no second Read again), then leaves with the focus on More (the new read is fresh: no Read again beside it); no PUT, no navigation", async () => {
    const { refreshWith } = await readAgain();
    stream.send("done", { audience: { id: OWN.id } });
    await settle();
    // Settling: the route still stores the figures and posts before it closes the stream.
    expect(router.refresh).not.toHaveBeenCalled();
    expect(building()).not.toBeNull();
    stream.close();
    await settle();
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // Waiting for the page read again: still the view, nothing to press.
    expect(building()).not.toBeNull();
    expect(document.querySelector("[data-audience-body]")).toBeNull();
    expect(screen.queryByRole("button", { name: S.readAgain })).toBeNull();
    expect(screen.queryByRole("button", { name: moreLabel(OWN.name) })).toBeNull();
    expect(within(header()).queryAllByRole("button")).toEqual([]);
    expect(within(document.querySelector<HTMLElement>("[data-place-bar]")!).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Open menu"]);
    expect(leaving()).toBe(false);

    const fresh = readToday();
    expect(fresh.read?.stale).toBe(false);
    refreshWith(readOf(fresh));
    await settle();
    expect(building()).toBeNull();
    expect(document.querySelector("[data-audience-body]")).not.toBeNull();
    expect(within(block("identity")!).queryByRole("button", { name: S.readAgain })).toBeNull();
    expect(within(block("identity")!).getByRole("button", { name: moreLabel(OWN.name) })).toHaveFocus();
    expect(within(header()).queryAllByRole("button")).toEqual([]);
    expect(within(document.querySelector<HTMLElement>("[data-place-bar]")!).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Open menu"]);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([CALIBRATE]);
  });

  it("done, and no new read within 8 seconds (the refresh was dropped): the page is asked for once more and the view gives way to it", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    show(readOf(OWN));
    press(identityAgain());
    confirm();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    stream.send("done", { audience: { id: OWN.id } });
    stream.close();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(building()).not.toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7_000);
    });
    expect(building()).not.toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(building()).toBeNull();
    expect(router.refresh).toHaveBeenCalledTimes(2);
    expect(identityAgain()).toHaveFocus();
  });

  it("an expired session (a 401): the app's session dialog is the whole answer; no sentence about the account, the page as it was, the focus on Read again; no PUT", async () => {
    let raised = 0;
    const count = () => {
      raised += 1;
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, count);
    onTestFinished(() => window.removeEventListener(SESSION_EXPIRED_EVENT, count));
    calibrateStatus = 401;
    await readAgain();
    expect(raised).toBe(1);
    expect(building()).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(S.accountNotFound)).toBeNull();
    expect(document.querySelector("[data-audience-body]")).not.toBeNull();
    expect(identityAgain()).toHaveFocus();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([CALIBRATE]);
    expect(leaving()).toBe(false);
  });

  it("leaving while it runs: nothing more is done from here (no refresh), and the page no longer asks to stay", async () => {
    const { unmount } = await readAgain();
    expect(leaving()).toBe(true);
    unmount();
    expect(leaving()).toBe(false);
    stream.send("done", { audience: { id: OWN.id } });
    stream.close();
    await settle();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("too little to read: the title, why, the groups stay as they were, and Close: back to the page with the focus on Read again", async () => {
    await readAgain();
    stream.send("fallback", { reason: "thin" });
    await settle();
    expect(screen.getByRole("heading", { level: 2, name: S.thinTitle })).toBeInTheDocument();
    expect(screen.getByText(thinWhy("nia.tests"))).toBeInTheDocument();
    expect(screen.getByText(S.keptAsWas)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: S.useGeneral })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: S.close }));
    expect(building()).toBeNull();
    await settle();
    expect(identityAgain()).toHaveFocus();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([CALIBRATE]);
  });

  it("failed: the sentence; Try again sends the same request again; Close goes back to the page", async () => {
    await readAgain();
    stream.send("error", { message: null });
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent(S.accountNotFound);
    stream = madeUpStream();
    fireEvent.click(screen.getByRole("button", { name: S.tryAgain }));
    await settle();
    expect(calls.map((c) => c.body)).toEqual([readAgainRequestOf(OWN.readAgain!), readAgainRequestOf(OWN.readAgain!)]);
    expect(building()).toHaveAttribute("data-building", "running");
    stream.send("error", { message: null });
    await settle();
    fireEvent.click(screen.getByRole("button", { name: S.close }));
    expect(building()).toBeNull();
    await settle();
    expect(identityAgain()).toHaveFocus();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it.each([
    [
      "done, and the new read is fresh: More (no Read again is drawn)",
      async (refreshWith: (next: AudienceNextRead) => void) => {
        stream.send("done", { audience: { id: OWN.id } });
        stream.close();
        await settle();
        refreshWith(readOf(readToday()));
      },
      () => more(OWN.name),
    ],
    [
      "done, and the read is still old: the identity row's Read again",
      async (refreshWith: (next: AudienceNextRead) => void) => {
        stream.send("done", { audience: { id: OWN.id } });
        stream.close();
        await settle();
        refreshWith(readOf(OWN));
      },
      () => identityAgain(),
    ],
    [
      "too little to read, then Close: the identity row's Read again",
      async () => {
        stream.send("fallback", { reason: "thin" });
        await settle();
        fireEvent.click(screen.getByRole("button", { name: S.close }));
      },
      () => identityAgain(),
    ],
  ])("once the view closes the focus is in the identity row, never on the page's body: %s", async (_how, end, target) => {
    const { refreshWith } = await readAgain();
    expect(building()).not.toBeNull();
    await end(refreshWith);
    await settle();
    expect(building()).toBeNull();
    expect(document.activeElement).not.toBe(document.body);
    expect(block("identity")!.contains(document.activeElement)).toBe(true);
    expect(target()).toHaveFocus();
  });

  it("while a remove is out for this audience, Read again does not open", async () => {
    clock();
    holding.add(`DELETE /api/audiences/${OWN.id}`);
    show(readOf(OWN));
    openMore(OWN.name);
    fireEvent.click(menuItem(disconnectItem("nia.tests")));
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.disconnect));
    await waitFor(() => expect(calls).toHaveLength(1));
    press(identityAgain());
    expect(screen.queryByRole("dialog", { name: S.readAgain })).toBeNull();
    await settle();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`DELETE /api/audiences/${OWN.id}`]);
  });

  it("while More's Use for new chats is out, Read again does not open", async () => {
    holding.add(PUT_DEFAULT);
    show(readOf(NOT_DEFAULT, true));
    useForNewChats(NOT_DEFAULT.name);
    await waitFor(() => expect(calls).toHaveLength(1));
    press(identityAgain());
    expect(screen.queryByRole("dialog", { name: S.readAgain })).toBeNull();
    await release(PUT_DEFAULT);
    await settle();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([PUT_DEFAULT]);
  });

  it("a read again of this audience still on its way from a visit the creator left: the question does not open, a toast says so, nothing is sent; when it ends, the page reads itself again", async () => {
    const first = await readAgain();
    first.unmount();
    show(readOf(OWN));
    press(identityAgain());
    expect(screen.queryByRole("dialog", { name: S.readAgain })).toBeNull();
    expect(await screen.findByText(stillReading("nia.tests"))).toBeInTheDocument();
    openMore(OWN.name);
    fireEvent.click(menuItem(S.readAgain));
    expect(screen.queryByRole("dialog", { name: S.readAgain })).toBeNull();
    await settle();
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([CALIBRATE]);
    expect(router.refresh).not.toHaveBeenCalled();
    stream.send("done", { audience: { id: OWN.id } });
    stream.close();
    await settle();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("a rename, then Read again before the page is read again: the read carries the new name (it writes it back)", async () => {
    holding.add(`PATCH /api/audiences/${OWN.id}`);
    show(readOf(OWN));
    openMore(OWN.name);
    fireEvent.click(menuItem(S.rename));
    fireEvent.change(within(screen.getByRole("dialog")).getByRole("textbox"), { target: { value: "Night owls" } });
    fireEvent.click(menuItem(S.save));
    await settle();
    press(identityAgain());
    confirm();
    await settle();
    const read = calls.find((c) => `${c.method} ${c.url}` === CALIBRATE)!;
    expect(read.body).toMatchObject({ name: "Night owls", audienceId: OWN.id });
    await release(`PATCH /api/audiences/${OWN.id}`);
  });

  it("has no axe violations with the question open, nor while it runs", async () => {
    show(readOf(OWN));
    press(identityAgain());
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(question())).toHaveNoViolations();
    confirm();
    await settle();
    stream.send("stage", { name: "Reading your followers", status: "active" });
    await settle();
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(document.body)).toHaveNoViolations();
  });
});

// ─── Answers that come late ──────────────────────────────────────────────────

describe("AudienceNext — answers that come late", () => {
  /** As the routes render it, inside providers that outlive the screen; `leave()` takes the screen away. */
  function showLeavable(read: AudienceNextRead) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const tree = (r: AudienceNextRead | null) => (
      <QueryClientProvider client={client}>
        <ToastProvider>{r ? <AudienceNext key={r.kind === "audience" ? r.page.id : r.kind} read={r} /> : <p>Elsewhere</p>}</ToastProvider>
      </QueryClientProvider>
    );
    const view = render(tree(read));
    return { ...view, land: (r: AudienceNextRead) => view.rerender(tree(r)), leave: () => view.rerender(tree(null)) };
  }
  it("Try a video on them on an audience not yet the default: once the PUT is answered the page counts it as the default; if Home never opens, a press opens it again with no second PUT, and the page answers", async () => {
    show(readOf(NOT_DEFAULT, true));
    press(tryVideo());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith(TRY_HREF));
    await settle();
    expect(tryVideo()).not.toHaveAttribute("aria-busy");
    expect(await offersUseForNewChats(NOT_DEFAULT.name)).toBe(false);
    press(tryVideo());
    expect(router.push).toHaveBeenCalledTimes(2);
    expect(router.push).toHaveBeenLastCalledWith(TRY_HREF);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });

  it("Try a video on them answered after the creator left: Home does not open", async () => {
    holding.add(PUT_DEFAULT);
    const { leave } = showLeavable(readOf(NOT_DEFAULT, true));
    press(tryVideo());
    await waitFor(() => expect(calls).toHaveLength(1));
    leave();
    await release(PUT_DEFAULT);
    await settle();
    expect(router.push).not.toHaveBeenCalled();
  });

  it("Use for new chats answered after the creator left: nothing is read again or focused; the toast still says it", async () => {
    holding.add(PUT_DEFAULT);
    const { leave } = showLeavable(readOf(NOT_DEFAULT, true));
    useForNewChats(NOT_DEFAULT.name);
    await waitFor(() => expect(calls).toHaveLength(1));
    leave();
    await release(PUT_DEFAULT);
    expect(await screen.findByText(newChatsUse("@nia.tests"))).toBeInTheDocument();
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("a remove answered after the creator left: they are not pulled back to /audience", async () => {
    clock();
    holding.add(`DELETE /api/audiences/${DESCRIBED.id}`);
    const { leave } = showLeavable(readOf(DESCRIBED));
    openMore(DESCRIBED.name);
    fireEvent.click(menuItem(S.deleteAudience));
    vi.advanceTimersByTime(600);
    fireEvent.click(menuItem(S.delete));
    await waitFor(() => expect(calls).toHaveLength(1));
    leave();
    await release(`DELETE /api/audiences/${DESCRIBED.id}`);
    await settle();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("AudienceNext — locked (the funnel's reveal)", () => {
  it("the screen draws the lock: the one card opens the checkout; no More, no Read again, no main buttons, nothing sent", () => {
    const onUnlock = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    expect(OWN.readAgain).not.toBeNull();
    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AudienceNext read={readOf(OWN, true)} locked={{ action: "Your latest post, played to them — $1", notice: null, onUnlock }} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("button", { name: new RegExp(`^${S.more}: `) })).toBeNull();
    expect(screen.queryByRole("button", { name: "Read again" })).toBeNull();
    expect(screen.queryByRole("button", { name: S.tryVideo })).toBeNull();
    fireEvent.click(within(block("ring")!).getByRole("button", { name: "Your latest post, played to them — $1" }));
    expect(onUnlock).toHaveBeenCalledTimes(1);
    expect(block("groups")!.hasAttribute("inert")).toBe(true);
    expect(calls).toEqual([]);
  });
});
