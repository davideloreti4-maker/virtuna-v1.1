/** @vitest-environment happy-dom */

/**
 * The actions the new look dropped without a written decision, and their return: a remix's Copy, its
 * way to the original (since the design pass of 2026-12-10 the run's source strip and its in-app
 * preview, which links the post) and Save; a script's and an account read's Save; the account's video links; an idea sheet's
 * "Built on" (was "Proven") and "Write hooks". Real cards, real sheet, real saved-items hooks; the stand-ins are the two
 * I/O edges: `fetch` (every call is recorded, none answered) and the clipboard.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { ThreadTurn, type ThreadTurnProps } from "@/components/thread/thread-turn";
import type { BlockOrigin } from "@/components/app/home/rehydrate-thread";
import { FollowupContext, type FollowupHandler } from "@/lib/followup-context";
import { HookWriteScriptContext, type OnWriteScriptFn } from "@/lib/hook-test-context";
import { ThreadIdContext } from "@/lib/save-provenance-context";
import { resetLanding } from "@/lib/thread-next/landing";

import { settleClock } from "../answer-sheet";
import type { GaugeState } from "../answer-gauge";
import { AccountAnswer } from "../account-answer";
import { RemixAnswer } from "../remix-answer";
import { CardSave } from "../sheet-actions";
import { IdeaSheetBody, type SheetGauge } from "../sheet-body";
import {
  ACCOUNT_READ_FULL,
  IDEAS_4,
  IDEA_SHEET,
  IDEA_SHEET_PROVEN,
  REMIX_CAMERA,
  REMIX_COVER_ONLY,
  SCRIPT_AI,
  proof,
  remix,
  runHeader,
} from "./fixtures/answers";

let posts: { url: string; body: Record<string, unknown> | null }[] = [];

beforeEach(() => {
  posts = [];
  resetLanding();
  // A sheet takes no click in its first moment; here the clock jumps a second at every read.
  let tick = 0;
  settleClock.now = () => (tick += 1000);
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "POST") posts.push({ url: String(url), body: init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null });
      return new Promise<Response>(() => {});
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  settleClock.now = () => performance.now();
});

const empty = () => ({ state: { kind: "empty" } as GaugeState });
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });

function renderTurn(props: ThreadTurnProps, opts: { followup?: FollowupHandler; writeScript?: OnWriteScriptFn; origins?: BlockOrigin[] } = {}) {
  return render(
    <QueryClientProvider client={client()}>
      <FollowupContext.Provider value={opts.followup}>
        <HookWriteScriptContext.Provider value={opts.writeScript ?? null}>
          <ThreadIdContext.Provider value="t1">
            <ThreadTurn {...props} blockOrigins={opts.origins} />
          </ThreadIdContext.Provider>
        </HookWriteScriptContext.Provider>
      </FollowupContext.Provider>
    </QueryClientProvider>,
  );
}

describe("the remix card", () => {
  it("Copy hook copies the adapted hook, and says Copied", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy hook" }));
    expect(writeText).toHaveBeenCalledWith(REMIX_CAMERA.props.adaptedHook);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Copied"));
  });

  // Design pass 2026-12-10: the card's original is the run's source strip. It opens the video in the app
  // (the Home carousel's preview, without Remix), and the preview links the post in a new tab.
  it("the source strip opens the original in the app; the preview offers the original post in a new tab", async () => {
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    expect(screen.queryByRole("link")).toBeNull();
    const strip = screen.getByRole("button", { name: "Built on @lacapture" });
    expect(strip).toHaveAttribute("aria-haspopup", "dialog");
    expect(strip).toHaveAccessibleDescription(/^10× their average · 154K views/);
    expect(strip).toHaveTextContent("@lacapture");
    fireEvent.click(strip);
    const preview = screen.getByRole("dialog", { name: "Video by @lacapture" });
    // A path on this site names no platform.
    const link = within(preview).getByRole("link", { name: /^Open the original/ });
    expect(link).toHaveAttribute("href", "/clips/lacapture");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveTextContent("(opens in a new tab)");
    expect(within(preview).getByText("154K")).toBeInTheDocument();
    // The run is already its remix: no Remix in its preview.
    expect(within(preview).queryByRole("button", { name: /Remix/ })).toBeNull();
    fireEvent.keyDown(preview, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(strip);
  });

  it("a receipt with no address: the strip still opens the preview, which has no link; an address that is not a web one is no link either", () => {
    render(<RemixAnswer items={[remix("A", { proof: proof({ handle: "a", views: 1000 }) })]} hookOf={empty} />);
    fireEvent.click(screen.getByRole("button", { name: "Built on @a" }));
    expect(screen.getByRole("dialog", { name: "Video by @a" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    render(<RemixAnswer items={[remix("A", { proof: proof({ handle: "a", videoUrl: "javascript:alert(1)" }) })]} hookOf={empty} />);
    fireEvent.click(screen.getByRole("button", { name: "Built on @a" }));
    expect(screen.getByRole("dialog", { name: "Video by @a" })).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("no receipt but a cover: the source row is still drawn, with the cover and no invented handle", () => {
    const { container } = render(<RemixAnswer items={[REMIX_COVER_ONLY]} hookOf={empty} />);
    expect(screen.getByText("Original video")).toBeInTheDocument();
    expect(container.querySelector('[data-part="cover"]')).not.toBeNull();
    expect(screen.queryByText(/^@/)).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("neither a receipt nor a cover: no source row", () => {
    const { container } = render(<RemixAnswer items={[remix("Plain")]} hookOf={empty} />);
    expect(container.querySelector('[data-part="cover"]')).toBeNull();
    expect(screen.queryByText("Original video")).toBeNull();
  });

  it("has no accessibility violations with the strip and the actions", async () => {
    const { container } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} save={() => <button type="button" aria-label="Save" />} />);
    expect((await axe(container)).violations).toEqual([]);
  });

  it("in the thread: Save saves a remix with the page's own origin, under the thread", async () => {
    const second = remix("Second remix");
    const origins: BlockOrigin[] = [
      { messageId: "m1", index: 0 },
      { messageId: "m1", index: 1 },
      { messageId: "m1", index: 2 },
    ];
    renderTurn({ userTurn: "Remix", blocks: [runHeader("remix"), REMIX_CAMERA, second] }, { origins });
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(save);
    await waitFor(() => expect(posts.find((p) => p.url === "/api/saved")).toBeTruthy());
    expect(posts.find((p) => p.url === "/api/saved")!.body).toMatchObject({
      item_type: "remix",
      ref_id: "m1:1",
      thread_id: "t1",
      title: REMIX_CAMERA.props.adaptedHook,
    });
    // The second page is its own block: its Save carries its own ref.
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts.filter((p) => p.url === "/api/saved")).toHaveLength(2));
    expect(posts.filter((p) => p.url === "/api/saved")[1]!.body).toMatchObject({ item_type: "remix", ref_id: "m1:2", title: "Second remix" });
  });
});

describe("the script card", () => {
  it("Save saves a script, titled by its opening line", async () => {
    renderTurn({ userTurn: "Script", blocks: [runHeader("script"), SCRIPT_AI] }, { origins: [{ messageId: "m1", index: 0 }, { messageId: "m1", index: 1 }] });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts.find((p) => p.url === "/api/saved")).toBeTruthy());
    expect(posts.find((p) => p.url === "/api/saved")!.body).toMatchObject({
      item_type: "script",
      ref_id: "m1:1",
      thread_id: "t1",
      title: SCRIPT_AI.props.openingBeatSeed,
    });
    // Copy script is still there beside it.
    expect(screen.getByRole("button", { name: "Copy script" })).toBeInTheDocument();
  });
});

/** The full read with every post's address replaced. */
const withVideoUrls = (url: (n: number) => string) => ({
  ...ACCOUNT_READ_FULL,
  props: { ...ACCOUNT_READ_FULL.props, analyzedVideos: ACCOUNT_READ_FULL.props.analyzedVideos!.map((v, i) => ({ ...v, videoUrl: url(i + 1) })) },
});

describe("the account read", () => {
  it("each 'What works' row links to its video in a new tab, named by its caption and views", () => {
    render(<AccountAnswer block={withVideoUrls((n) => `https://www.tiktok.com/@creator_one/video/${n}`)} />);
    const links = within(document.querySelector<HTMLElement>('[data-part="account-works"]')!).getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute("href", "https://www.tiktok.com/@creator_one/video/1");
    expect(links[0]).toHaveAttribute("target", "_blank");
    expect(links[0]).toHaveAttribute("rel", "noopener noreferrer");
    expect(links[0]).toHaveAccessibleName(/^How I meal prep a week for \$12, 854K views\. Opens the video in a new tab/);
  });

  it("a row whose video has no web address stays a plain row", () => {
    const block = withVideoUrls(() => "not a link");
    render(<AccountAnswer block={block} />);
    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(screen.getByText("How I meal prep a week for $12")).toBeInTheDocument();
  });

  it("Save saves a read, titled by its handle", async () => {
    renderTurn({ userTurn: "Read my account", blocks: [runHeader("account"), ACCOUNT_READ_FULL] }, { origins: [{ messageId: "m1", index: 0 }, { messageId: "m1", index: 1 }] });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts.find((p) => p.url === "/api/saved")).toBeTruthy());
    expect(posts.find((p) => p.url === "/api/saved")!.body).toMatchObject({
      item_type: "read",
      ref_id: "m1:1",
      title: "Account Read — @creator_one",
    });
  });
});

describe("a card's Save, outside any thread", () => {
  it("saves with no ref (a block with no identity), never a wrong one", async () => {
    render(
      <QueryClientProvider client={client()}>
        <CardSave itemType="remix" title="T" snapshot={{ a: 1 }} />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts[0]).toBeTruthy());
    expect(posts[0]!.body).toMatchObject({ item_type: "remix", ref_id: null, title: "T" });
  });
});

describe("an idea's sheet", () => {
  const gauge: SheetGauge = { state: { kind: "empty" }, failed: false, text: "t", href: null, onSimulate: vi.fn() };
  it("shows 'Built on' with the receipt's cover, handle, multiple and views, as a hook's sheet does", () => {
    render(<IdeaSheetBody idea={IDEA_SHEET_PROVEN.props} gauge={gauge} />);
    // No section labels since the 2026-12-10 redesign: Built on leads the body, its own line says it.
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
    const body = document.querySelector('[data-sheet="body"]')!;
    expect(body.firstElementChild).toHaveAttribute("data-sheet", "built-on");
    expect(body.firstElementChild).toHaveTextContent(/^Built on @study\.with\.nia/);
    expect(document.querySelector('[data-sheet="built-on"]')).toHaveAccessibleName(/^Built on @study\.with\.nia, 8\.2× their followers · 412K views\. Opens the video/);
  });

  it("a multiple against the niche is never shown: views only", () => {
    const niche = { ...IDEA_SHEET_PROVEN.props, proof: proof({ handle: "x", views: 412000, multiplier: 8.2, baselineLabel: "vs the niche" }) };
    render(<IdeaSheetBody idea={niche} gauge={gauge} />);
    expect(screen.getByText("412K views")).toBeInTheDocument();
    expect(screen.queryByText(/8\.2/)).toBeNull();
  });

  it("an idea with no receipt has no 'Built on'", () => {
    render(<IdeaSheetBody idea={IDEA_SHEET.props} gauge={gauge} />);
    expect(screen.queryByText("Built on")).toBeNull();
  });

  it("'Write hooks' is a quiet button beside the primary; with no handler it is disabled", () => {
    render(<IdeaSheetBody idea={IDEA_SHEET.props} gauge={gauge} />);
    expect(screen.getByRole("button", { name: "Write hooks" })).toBeDisabled();
    cleanup();
    const onHooks = vi.fn();
    render(<IdeaSheetBody idea={IDEA_SHEET.props} gauge={gauge} onHooks={onHooks} />);
    fireEvent.click(screen.getByRole("button", { name: "Write hooks" }));
    expect(onHooks).toHaveBeenCalledTimes(1);
  });

  // The idea is what the hooks develop (the run's anchor), never a pack of hooks to rewrite: sent as
  // `cards` it made the run rewrite one line (a pack of one) instead of writing the usual five.
  it("in the thread: 'Write hooks' sends 'Write hooks for idea N.' as a hooks follow-up with the idea as its anchor and no cards, and closes the sheet; a hook's sheet has none", async () => {
    const followup = vi.fn();
    const writeScript = vi.fn();
    const first = IDEAS_4[0]!.props;
    renderTurn({ userTurn: "ideas", blocks: [runHeader("ideas"), IDEAS_4[0]!, IDEAS_4[1]!] }, { followup, writeScript });
    const second = IDEAS_4[1]!.props;
    fireEvent.click(screen.getByRole("button", { name: (n) => n.startsWith(`Open: ${second.title.slice(0, 30)}`) }));
    const dialog = screen.getByRole("dialog", { name: second.title });
    fireEvent.click(within(dialog).getByRole("button", { name: "Write hooks" }));
    expect(followup).toHaveBeenCalledTimes(1);
    expect(second.angle).not.toBe("");
    expect(followup).toHaveBeenCalledWith("Write hooks for idea 2.", "hooks", {
      anchor: `${second.title} — ${second.angle}`,
    });
    expect(writeScript).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(first.title).not.toBe(second.title);
  });

  it("a double tap sends one", async () => {
    const followup = vi.fn();
    renderTurn({ userTurn: "ideas", blocks: [runHeader("ideas"), IDEAS_4[0]!] }, { followup });
    fireEvent.click(screen.getByRole("button", { name: (n) => n.startsWith(`Open: ${IDEAS_4[0]!.props.title.slice(0, 30)}`) }));
    const button = within(screen.getByRole("dialog")).getByRole("button", { name: "Write hooks" });
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(followup).toHaveBeenCalledTimes(1);
  });
});
