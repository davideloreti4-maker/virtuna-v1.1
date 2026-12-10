/** @vitest-environment happy-dom */
/**
 * The desktop side panel (owner 2026-12-10: "i want the side panel for desktop too"; spec PR P): a thread's
 * details dock beside the thread on a desk whose main area is 960 wide or more; narrower, the centred
 * dialog; on a phone, the bottom sheet. Real parts throughout (the panel, `AnswerSheet`, Radix, and for the
 * fold the real thread stream, turn, pack and sheet). Stand-ins only for what the test page cannot do: the
 * window's width (`matchMedia`), the main area's measured width (`getBoundingClientRect`), and the network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { PersistedThreadStream } from "@/components/thread/persisted-thread-stream";
import { anySheetOpen } from "@/lib/thread-next/open-sheets";
import { ORPHAN_MS, PANEL_WIDTH_KEY } from "@/lib/thread-next/side-panel";

import { AnswerSheet, settleClock } from "../answer-sheet";
import { SidePanel, SidePanelHost } from "../side-panel";
import { TextSimProvider } from "../text-sim";
import { MEAL_PREP_HOOKS, SCRIPT_FILMED, runHeader } from "./fixtures/answers";

// ─── Stand-ins: the window and the main area ─────────────────────────────────

let wide = true;
let mainWidth = 1192;

beforeEach(() => {
  wide = true;
  mainWidth = 1192;
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: wide && /min-width:\s*768px/.test(query),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: mainWidth,
        bottom: 800,
        width: mainWidth,
        height: 800,
        toJSON: () => ({}),
      }) as DOMRect,
  );
  window.localStorage.removeItem(PANEL_WIDTH_KEY);
  // A click right after a sheet opens counts (the settle window has its own test in answer-sheet.test.tsx).
  let tick = 0;
  settleClock.now = () => (tick += 1000);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  settleClock.now = () => performance.now();
});

/** The main area changes width (the window, or the sidebar collapsing): the panel measures it again. */
function resizeMain(width: number) {
  mainWidth = width;
  act(() => {
    window.dispatchEvent(new Event("resize"));
  });
}

// ─── A thread with two rows, each opening its own detail ─────────────────────

function Row({ title, nested = false }: { title: string; nested?: boolean }) {
  const [open, setOpen] = useState(false);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [preview, setPreview] = useState(false);
  return (
    <>
      <button ref={setButton} type="button" aria-expanded={open} onClick={() => setOpen(true)}>
        Open {title}
      </button>
      <AnswerSheet
        open={open}
        onOpenChange={setOpen}
        title={title}
        returnFocus={button}
        headingAside={
          <button type="button" aria-label="Copy">
            C
          </button>
        }
      >
        <p>About {title}</p>
        <button type="button">Inside {title}</button>
        {nested && (
          <>
            <button type="button" onClick={() => setPreview(true)}>
              Preview
            </button>
            <AnswerSheet open={preview} onOpenChange={setPreview} title="The video" nested>
              <p>Playing</p>
            </AnswerSheet>
          </>
        )}
      </AnswerSheet>
    </>
  );
}

/** In strict mode, as the app runs in development: every new part is mounted, unmounted and mounted again. */
function Thread({ signal = 0, rows = ["Hook one", "Hook two"], nested = false }: { signal?: number; rows?: string[]; nested?: boolean }) {
  return (
    <StrictMode>
      <SidePanelHost enabled closeOn={[signal]}>
        <div data-testid="row">
          <div data-testid="thread">
            {rows.map((title) => (
              <Row key={title} title={title} nested={nested} />
            ))}
            <button type="button">Elsewhere in the thread</button>
          </div>
          <SidePanel />
        </div>
      </SidePanelHost>
    </StrictMode>
  );
}

const panel = () => document.querySelector<HTMLElement>('[data-part="side-panel"]')!;
const docked = () => panel().querySelector<HTMLElement>('[data-sheet="panel"]');
const opener = (title: string) => screen.getByRole("button", { name: `Open ${title}` });

describe("the side panel: where a thread's detail opens", () => {
  it("a wide desk (main 1192): docked beside the thread, half its width, no scrim, not modal; the fold is not held", () => {
    render(<Thread />);
    fireEvent.click(opener("Hook one"));
    const region = screen.getByRole("region", { name: "Hook one" });
    expect(panel()).toContainElement(region);
    expect(panel()).toHaveAttribute("data-open");
    expect(panel().style.width).toBe("596px");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.querySelector('[data-sheet="scrim"]')).toBeNull();
    // Not modal: nothing in the thread is hidden from a screen reader or taken out of reach.
    expect(screen.getByRole("button", { name: "Elsewhere in the thread" })).toBeInTheDocument();
    expect(screen.getByTestId("thread").closest("[aria-hidden],[inert]")).toBeNull();
    // The heading takes the focus; the quiet actions and Close are in the panel's top row.
    expect(document.activeElement).toBe(within(region).getByRole("heading", { level: 2, name: "Hook one" }));
    const top = region.querySelector('[data-sheet="panel-top"]')!;
    expect(within(top as HTMLElement).getByRole("button", { name: "Copy" })).toBeInTheDocument();
    expect(within(top as HTMLElement).getByRole("button", { name: "Close" })).toBeInTheDocument();
    // A docked panel never makes the thread's fold wait (open-sheets.ts).
    expect(anySheetOpen()).toBe(false);
  });

  it("shut: 0 wide and out of reach", () => {
    render(<Thread />);
    expect(panel().style.width).toBe("0px");
    expect(panel()).toHaveAttribute("aria-hidden", "true");
    expect(panel().querySelector('[role="separator"]')).toHaveAttribute("tabindex", "-1");
    expect(docked()).toBeNull();
  });

  it("a narrower desk (main 959): the centred dialog, as before, and it holds the fold while open", () => {
    mainWidth = 959;
    render(<Thread />);
    fireEvent.click(opener("Hook one"));
    const dialog = screen.getByRole("dialog", { name: "Hook one" });
    expect(dialog).toHaveAttribute("data-sheet", "dialog");
    expect(docked()).toBeNull();
    expect(anySheetOpen()).toBe(true);
  });

  it("a phone: the bottom sheet, unchanged", () => {
    wide = false;
    mainWidth = 390;
    render(<Thread />);
    fireEvent.click(opener("Hook one"));
    expect(screen.getByRole("dialog", { name: "Hook one" })).toHaveAttribute("data-sheet", "sheet");
    expect(docked()).toBeNull();
  });

  it("collapsing the sidebar widens the main area past 960: an open dialog docks", () => {
    mainWidth = 900;
    render(<Thread />);
    fireEvent.click(opener("Hook one"));
    expect(screen.getByRole("dialog", { name: "Hook one" })).toBeInTheDocument();
    resizeMain(1136);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("region", { name: "Hook one" })).toBeInTheDocument();
    expect(opener("Hook one")).toHaveAttribute("aria-expanded", "true");
  });

  it("a sheet opened from inside the panel (nested, the Built-on preview) is the dialog above it", () => {
    render(<Thread rows={["Hook one"]} nested />);
    fireEvent.click(opener("Hook one"));
    fireEvent.click(within(screen.getByRole("region", { name: "Hook one" })).getByRole("button", { name: "Preview" }));
    expect(screen.getByRole("dialog", { name: "The video" })).toHaveAttribute("data-sheet", "dialog");
    expect(docked()).not.toBeNull();
  });

  it("outside a thread (no host): the dialog, as before", () => {
    render(
      <>
        <Row title="Hook one" />
      </>,
    );
    fireEvent.click(opener("Hook one"));
    expect(screen.getByRole("dialog", { name: "Hook one" })).toHaveAttribute("data-sheet", "dialog");
  });
});

describe("the side panel: behaviour", () => {
  it("a second detail replaces the first; the first's row is no longer open", () => {
    render(<Thread />);
    fireEvent.click(opener("Hook one"));
    fireEvent.click(opener("Hook two"));
    expect(panel().querySelectorAll('[data-sheet="panel"]')).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Hook two" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Hook one" })).toBeNull();
    expect(opener("Hook one")).toHaveAttribute("aria-expanded", "false");
    expect(opener("Hook two")).toHaveAttribute("aria-expanded", "true");
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2, name: "Hook two" }));
  });

  it("Escape with the focus in the panel closes it, and the focus goes back to the row", async () => {
    render(<Thread />);
    fireEvent.click(opener("Hook one"));
    const inside = within(screen.getByRole("region", { name: "Hook one" })).getByRole("button", { name: "Inside Hook one" });
    inside.focus();
    fireEvent.keyDown(inside, { key: "Escape" });
    expect(docked()).toBeNull();
    expect(document.activeElement).toBe(opener("Hook one"));
    await waitFor(() => expect(panel()).not.toHaveAttribute("data-open"));
  });

  it("Escape with the focus in the thread leaves it open (the panel is not a layer over the page)", () => {
    render(<Thread />);
    fireEvent.click(opener("Hook one"));
    const elsewhere = screen.getByRole("button", {
      name: "Elsewhere in the thread",
    });
    elsewhere.focus();
    fireEvent.keyDown(elsewhere, { key: "Escape" });
    expect(screen.getByRole("region", { name: "Hook one" })).toBeInTheDocument();
  });

  it("Close closes it, and the focus goes back to the row", () => {
    render(<Thread />);
    fireEvent.click(opener("Hook one"));
    const close = within(screen.getByRole("region", { name: "Hook one" })).getByRole("button", { name: "Close" });
    close.focus();
    fireEvent.click(close);
    expect(docked()).toBeNull();
    expect(opener("Hook one")).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(opener("Hook one"));
  });

  it("a thread switch (or a new chat) closes it", () => {
    const { rerender } = render(<Thread signal={0} />);
    fireEvent.click(opener("Hook one"));
    expect(docked()).not.toBeNull();
    rerender(<Thread signal={1} />);
    expect(docked()).toBeNull();
    expect(opener("Hook one")).toHaveAttribute("aria-expanded", "false");
  });

  it("its turn gone for good (nothing takes it up): the panel closes", async () => {
    const { rerender } = render(<Thread rows={["Hook one"]} />);
    fireEvent.click(opener("Hook one"));
    rerender(<Thread rows={[]} />);
    expect(docked()).toBeNull();
    await waitFor(() => expect(panel()).not.toHaveAttribute("data-open"), {
      timeout: ORPHAN_MS * 10,
    });
  });

  it("the hairline is a handle: arrows step the width, Home resets it to half, the width is kept", () => {
    render(<Thread />);
    fireEvent.click(opener("Hook one"));
    const handle = screen.getByRole("separator", { name: "Resize the panel" });
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(panel().style.width).toBe("612px");
    expect(window.localStorage.getItem(PANEL_WIDTH_KEY)).toBe("612");
    fireEvent.keyDown(handle, { key: "Home" });
    expect(panel().style.width).toBe("596px");
    expect(window.localStorage.getItem(PANEL_WIDTH_KEY)).toBeNull();
  });
});

// ─── The fold: the live turn gives way to its persisted copy with the panel open ───────────────

const ASK = "3 hooks for a video about meal prep for busy students";
const BLOCKS = [runHeader("hooks"), ...MEAL_PREP_HOOKS];
const HOOK_2 = MEAL_PREP_HOOKS[1]!.props.hookLine;

function Stream({ folded, blocks = BLOCKS, skill = "hooks" }: { folded: boolean; blocks?: unknown[]; skill?: "hooks" | "script" }) {
  const [qc] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <StrictMode>
      <QueryClientProvider client={qc}>
        <TextSimProvider seals={{}} onSealed={() => {}}>
          <SidePanelHost enabled>
            <div>
              <div data-testid="thread">
                <PersistedThreadStream
                  persistedTurns={folded ? [{ userTurn: ASK, blocks: blocks as never[] }] : []}
                  liveTurn={
                    folded
                      ? null
                      : {
                          userTurn: ASK,
                          blocks,
                          live: { skill, isStreaming: false, stages: [] },
                        }
                  }
                />
              </div>
              <SidePanel />
            </div>
          </SidePanelHost>
        </TextSimProvider>
      </QueryClientProvider>
    </StrictMode>
  );
}

describe("the side panel across the fold (spec PR P rule 6)", () => {
  beforeEach(() => {
    // The network: never answered (nothing here needs it).
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
  });

  it("a row's detail open on the live turn stays open, the same detail, when the turn folds into history; the fold is not held", () => {
    const { rerender } = render(<Stream folded={false} />);
    const live = screen.getByTestId("thread").querySelector("[data-send]");
    expect(live).not.toBeNull();
    fireEvent.click(
      screen.getByRole("button", {
        name: (name) => name.startsWith(`Open: ${HOOK_2.slice(0, 30)}`),
      }),
    );
    const before = screen.getByRole("region", { name: HOOK_2 });
    expect(anySheetOpen()).toBe(false);

    // The fold: the run's turn is in history and the live slot is empty, in one commit.
    rerender(<Stream folded />);
    expect(screen.getByTestId("thread").querySelector("[data-send]")).toBeNull();
    const after = screen.getByRole("region", { name: HOOK_2 });
    // The persisted copy's own sheet (a new element), bound to the persisted turn: its Copy and Save work.
    expect(after).not.toBe(before);
    expect(panel()).toHaveAttribute("data-open");
    expect(within(after).getByRole("button", { name: "Save" })).toBeInTheDocument();
    // The focus was in the panel (its heading): it is there again.
    expect(document.activeElement).toBe(within(after).getByRole("heading", { level: 2, name: HOOK_2 }));
    // Its row is the open one, and closing it works as usual.
    fireEvent.click(within(after).getByRole("button", { name: "Close" }));
    expect(docked()).toBeNull();
  });

  it("a script's How to film it open on the live turn stays open across the fold, without taking the focus it did not have", () => {
    const blocks = [runHeader("script"), SCRIPT_FILMED];
    const { rerender } = render(<Stream folded={false} blocks={blocks} skill="script" />);
    fireEvent.click(screen.getByRole("button", { name: "How to film it" }));
    expect(screen.getByRole("region", { name: "How to film it" })).toBeInTheDocument();
    // The creator went back to the thread (the focus left the panel).
    const elsewhere = screen.getAllByRole("button")[0]!;
    elsewhere.focus();
    rerender(<Stream folded blocks={blocks} skill="script" />);
    expect(screen.getByRole("region", { name: "How to film it" })).toBeInTheDocument();
    expect(document.activeElement).not.toBe(screen.getByRole("heading", { level: 2, name: "How to film it" }));
  });
});
