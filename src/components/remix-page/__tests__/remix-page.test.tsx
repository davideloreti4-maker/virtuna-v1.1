/** @vitest-environment happy-dom */
/**
 * The remix page (spec §2, task 6) on the real @tom run: the model is built by the real `buildRemixPageModel` from
 * the prod row's fixture, and the page, its clock, its sheet and the result page's parts are real. Only the network
 * (`fetch`), Next's router and, on the phone, the scroll observer are stood in for.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.setConfig({ testTimeout: 20_000 });

// The flag is a build-time constant; this file is the flag-on build.
vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

const router = { push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/remix/tomRemixDev1" }));

import { settleClock } from "@/components/thread-next/answer-sheet";
import type { BlueprintBeat } from "@/lib/engine/remix/blueprint";
import type { BlueprintAnswer } from "@/lib/remix/blueprint-answer";
import type { ScriptLine } from "@/lib/remix/merge-beats";
import { buildRemixPageModel, type RemixPageModel } from "@/lib/remix/page-model";
import { TOM_ANSWER, TOM_BLUEPRINT_ID, tomCard } from "@/lib/remix/__tests__/fixtures/tom";
import { viewsLabel } from "@/lib/multiple-words";
import type { RemixCardBlock } from "@/lib/tools/blocks";
import { remixVersionText } from "@/lib/remix/version-text";
import { useShellStore } from "@/stores/shell-store";
import { DevRemix } from "@/app/(app)/dev/remix/dev-remix";
import { RemixPage, RemixPageView } from "../remix-page";

type Card = RemixCardBlock["props"];

/** A design value for the verdict (no run behind it), as the dev page's `?verdict=1`. */
const VERDICT = { provenance: "projected", mode: "end", yours: 47, original: 41 } as const;

function model({
  version,
  card = tomCard(2),
  answer = TOM_ANSWER,
  extra = {},
}: { version?: number; card?: Card; answer?: BlueprintAnswer; extra?: Record<string, unknown> } = {}): RemixPageModel {
  return buildRemixPageModel({ blueprintId: TOM_BLUEPRINT_ID, card: { ...card, ...extra } as Card, answer, version });
}

/** The @tom answer with the line at pre-merge position `at` changed in the given versions. */
const withLine = (at: number, patch: Record<string, unknown>, versions = [0, 1, 2]): BlueprintAnswer => ({
  ...TOM_ANSWER,
  script: TOM_ANSWER.script.map((lines, v) =>
    versions.includes(v) ? lines.map((l, i) => (i === at ? ({ ...l, ...patch } as ScriptLine) : l)) : lines),
});

const beat = (index: number, role: BlueprintBeat["role"], t_start: number, t_end: number, spoken: string | null, on_screen_text: string | null): BlueprintBeat => ({
  index, role, t_start, t_end, duration_s: t_end - t_start, spoken, spoken_span_s: null, on_screen_text,
  visual_event: `v${index}`, audio_event: `a${index}`, cuts: 1, weakness: null,
});

/** Three long beats: the middle one silent on both sides; the last one silent in yours, with nothing on screen. */
const SILENT: BlueprintAnswer = {
  blueprint: {
    duration_s: 12,
    beats: [beat(3, "hook", 0, 4, "Watch this.", "WATCH"), beat(7, "setup", 4, 8, null, "STEP ONE"), beat(9, "close", 8, 12, "Done.", null)],
  },
  script: [[
    { index: 3, spoken: "Look at this.", on_screen_text: "LOOK", shot: "shot 3" },
    { index: 7, spoken: "", on_screen_text: "YOUR STEP", shot: "shot 7" },
    { index: 9, spoken: "", on_screen_text: "", shot: "shot 9" },
  ]],
  frames: { 3: "/f/b3.jpg", 9: "/f/b9.jpg" },
  scrubFrames: {},
  clips: {},
  sourceUrl: null,
};

const realWidth = window.innerWidth;
const setWidth = (value: number) => Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value });

/** The page drawn on a fixed model, standing paused at `startAt` (0 unless given). */
function renderView(m: RemixPageModel, props: Partial<React.ComponentProps<typeof RemixPageView>> = {}) {
  return render(<RemixPageView model={m} startAt={0} {...props} />);
}

const rowsOf = (root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>("[data-beat]")];
const line = (row: HTMLElement, kind: string) => row.querySelector<HTMLElement>(`[data-line="${kind}"]`);
const tile = () => document.querySelector<HTMLElement>('[data-part="source-tile"]')!;
const videos = () => [...document.querySelectorAll("video")];
const tileStill = () => tile().querySelector<HTMLImageElement>('[data-part="tile-still"]');
const verdictCard = () => document.querySelector<HTMLElement>('[data-remix="verdict"]')!;

beforeEach(() => {
  setWidth(1440);
  for (const fn of Object.values(router)) fn.mockReset();
  useShellStore.setState({ pushedTitle: "" });
  // A sheet takes no click in its first moment; here its clock jumps a second at every read.
  let tick = 0;
  settleClock.now = () => (tick += 1000);
});

afterEach(() => {
  cleanup();
  setWidth(realWidth);
  vi.unstubAllGlobals();
  settleClock.now = () => performance.now();
});

describe("the rows (@tom, version 3)", () => {
  it("one row per beat: the name in ink, its times, @tom's line, yours, the shot", () => {
    const m = model();
    renderView(m);
    const rows = rowsOf();
    expect(rows.map((r) => r.querySelector('[data-part="beat-name"]')!.textContent)).toEqual(["Hook", "Turn", "Payoff", "Close"]);
    // Names of beats not under the playhead stay ink (variant C's grey names read as disabled).
    for (const row of rows) {
      const name = row.querySelector('[data-part="beat-name"]')!;
      expect(name).toHaveClass("text-foreground");
      expect(name).not.toHaveClass("text-foreground-secondary");
    }
    expect(within(rows[1]!).getByText("0:04–0:09")).toBeInTheDocument();
    expect(line(rows[1]!, "theirs")).toHaveTextContent("Let's see what he got. Damn. You needed those? Respect bro.");
    expect(line(rows[1]!, "yours")).toHaveTextContent("Damn. You needed those? Respect bro.");
    // One shot: the shot as written, no number.
    expect(line(rows[1]!, "shot")!.textContent).toBe(m.beats[1]!.shot);
    expect(line(rows[1]!, "shot")!.querySelector("li")).toBeNull();
    expect(within(rows[0]!).getByText("@tom")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("You")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("Shot")).toBeInTheDocument();
    // Your line is the 18 one.
    expect(line(rows[0]!, "yours")).toHaveClass("text-subhead");
  });

  it("the beat's name and its time on one line at the right (13, the grey); no time under the still", () => {
    renderView(model());
    const rows = rowsOf();
    rows.forEach((row, k) => {
      const name = row.querySelector<HTMLElement>('[data-part="beat-name"]')!;
      const time = row.querySelector<HTMLElement>('[data-part="beat-time"]')!;
      expect(time.textContent).toBe(["0:00–0:04", "0:04–0:09", "0:09–0:13", "0:13–0:19"][k]);
      expect(time.parentElement).toBe(name.parentElement);
      expect(name.parentElement).toHaveClass("flex", "items-baseline");
      expect(time).toHaveClass("text-meta", "text-foreground-secondary");
      // The still's column holds the still alone.
      const still = row.querySelector<HTMLElement>('[data-part="beat-still"]')!;
      expect(still.parentElement!.textContent).toBe("");
    });
  });

  it("a beat with several shots lists them 1. 2. 3. in the Shot cell, in the same type", () => {
    renderView(model());
    const shot = line(rowsOf()[0]!, "shot")!;
    // The hook folds three beats, so three set-ups.
    expect([...shot.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "1. Close-up: Chef holds up a single, ugly raw onion. Text overlay appears instantly.",
      "2. Close-up: Onion is tossed straight up, spinning rapidly.",
      "3. Low Angle: Onion rises against the ceiling lights. Red trajectory line follows it.",
    ]);
    expect(shot.tagName).toBe("OL");
    expect(shot).toHaveClass("text-ui", "text-foreground-secondary");
  });

  it("your changed words on the soft fill, the kept ones plain", () => {
    renderView(model());
    const marks = (row: HTMLElement) => [...line(row, "yours")!.querySelectorAll("mark")].map((m) => m.textContent);
    const rows = rowsOf();
    expect(marks(rows[0]!)).toEqual(["Go."]);
    expect(marks(rows[1]!)).toEqual([]);
    expect(marks(rows[3]!)).toEqual(["Whisk!"]);
    expect(line(rows[3]!, "yours")!.querySelector("mark")).toHaveClass("bg-active");
    expect(line(rows[3]!, "yours")).toHaveTextContent("Brand new Whisk! Let's go!");
  });

  it("'Same words' where your line is theirs word for word", () => {
    renderView(model({ answer: withLine(1, { spoken: "" }, [2]) }));
    const hook = rowsOf()[0]!;
    expect(line(hook, "theirs")).toHaveTextContent(/^Same words$/);
    expect(line(hook, "yours")).toHaveTextContent("If you catch it, you keep it.");
  });

  it("a beat's why when the run wrote one, nothing in its place when not", () => {
    const answer: BlueprintAnswer = {
      ...TOM_ANSWER,
      blueprint: { ...TOM_ANSWER.blueprint, beats: TOM_ANSWER.blueprint.beats.map((b) => (b.index === 3 ? { ...b, why: "The prize is a joke." } : b)) },
    };
    renderView(model({ answer }));
    const rows = rowsOf();
    expect(rows[1]!.querySelector('[data-part="beat-why"]')).toHaveTextContent("The prize is a joke.");
    expect(rows[0]!.querySelector('[data-part="beat-why"]')).toBeNull();
  });

  it("a Swap row only on a beat that swaps a thing", () => {
    renderView(model({ answer: withLine(3, { swap: ["Diapers", "A raw onion"] }, [2]) }));
    const rows = rowsOf();
    expect(line(rows[1]!, "swap")).toHaveTextContent("Diapers for a raw onion");
    expect(within(rows[1]!).getByText("Swap")).toBeInTheDocument();
    for (const k of [0, 2, 3]) {
      expect(line(rows[k]!, "swap")).toBeNull();
      expect(within(rows[k]!).queryByText("Swap")).toBeNull();
    }
  });

  it("a silent beat: its on-screen text stands in for the line; never an empty You line", () => {
    renderView(model({ card: tomCard(0), answer: SILENT }));
    const [, silent, last] = rowsOf();
    expect(line(silent!, "theirs")).toHaveTextContent("On screen: STEP ONE");
    expect(line(silent!, "yours")).toHaveTextContent("On screen: YOUR STEP");
    // Yours says nothing and shows nothing here: no You row at all.
    expect(line(last!, "yours")).toBeNull();
    expect(within(last!).queryByText("You")).toBeNull();
    expect(line(last!, "theirs")).toHaveTextContent("Done.");
    for (const row of rowsOf()) for (const el of row.querySelectorAll("[data-line]")) expect(el.textContent!.trim()).not.toBe("");
  });
});

describe("the main card's header", () => {
  it("'Beat by beat' over the rows when the run has no whole-video line; no 'Remixed for' without madeFor", () => {
    renderView(model());
    const card = document.querySelector<HTMLElement>('[data-remix="beats"]')!;
    expect(within(card).getByText("Beat by beat")).toBeInTheDocument();
    expect(within(card).queryByText("Why it went viral")).toBeNull();
    expect(within(card).queryByText(/Remixed for/)).toBeNull();
  });

  it("'Why it went viral', the whole-video line and who it was remixed for, when the run has them", () => {
    const card = tomCard(2);
    const whyPlain = "A cheap gift, then a real one: the second catch pays off the first.";
    renderView(model({ card: { ...card, sourceDecode: { ...card.sourceDecode!, whyPlain } }, extra: { madeFor: "Home cooks" } }));
    const main = document.querySelector<HTMLElement>('[data-remix="beats"]')!;
    expect(within(main).getByText("Why it went viral")).toBeInTheDocument();
    expect(within(main).getByText(whyPlain)).toHaveClass("text-heading");
    expect(within(main).getByText("Remixed for home cooks")).toBeInTheDocument();
  });
});

describe("the video card", () => {
  it("the views once, on @tom's original, and the post with sound in a new tab", () => {
    renderView(model());
    const caption = document.querySelector('[data-part="source-caption"]')!;
    expect(caption).toHaveTextContent("39.8M views on @tom's original");
    const link = screen.getByRole("link", { name: "Watch with sound" });
    expect(link).toHaveAttribute("href", "https://www.tiktok.com/@tom/video/7197844316943928577");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  /** The page reads the proof as the chat's pointer does (`sourceFiguresOf`: `shownViews`, then `viewsLabel`). */
  const withProof = (patch: Record<string, unknown>) => model({ card: { ...tomCard(2), proof: { ...tomCard(2).proof!, ...patch } } });
  const caption = () => document.querySelector<HTMLElement>('[data-part="source-caption"]')!;

  it("prints the views as the pointer does: 854K, never 854.3K", () => {
    renderView(withProof({ views: 854_321 }));
    expect(caption()).toHaveTextContent("854K views on @tom's original");
    expect(caption()).not.toHaveTextContent("854.3K");
  });

  it("prints 999,950 views as viewsLabel does, never '1000K'", () => {
    renderView(withProof({ views: 999_950 }));
    expect(caption()).toHaveTextContent(`${viewsLabel(999_950)} views on @tom's original`);
    expect(caption()).not.toHaveTextContent("1000K");
  });

  it("a stored 0 is no count: no '0 views' line, only whose original it is", () => {
    renderView(withProof({ views: 0 }));
    expect(caption()).toHaveTextContent("@tom's original");
    expect(caption()).not.toHaveTextContent(/\bviews\b/);
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("a handle stored with its @ is named once: 'Remix of @tom', never '@@tom'", () => {
    renderView(withProof({ handle: "@tom" }));
    expect(screen.getByRole("heading", { level: 1, name: "Remix of @tom" })).toBeInTheDocument();
    expect(caption()).toHaveTextContent("39.8M views on @tom's original");
    expect(document.body).not.toHaveTextContent("@@tom");
  });

  it("names the page 'Remix of @tom' in the header and the phone's pushed header", () => {
    renderView(model());
    expect(screen.getByRole("heading", { level: 1, name: "Remix of @tom" })).toBeInTheDocument();
    expect(useShellStore.getState().pushedTitle).toBe("Remix of @tom");
  });
});

describe("every number once", () => {
  it("the verdict's two numbers, the views and each beat's times appear once", () => {
    renderView(model({ extra: { verdict: VERDICT } }));
    expect(screen.getAllByText("47")).toHaveLength(1);
    expect(screen.getAllByText("41")).toHaveLength(1);
    expect(screen.getAllByText("39.8M")).toHaveLength(1);
    for (const span of ["0:00–0:04", "0:04–0:09", "0:09–0:13", "0:13–0:19"]) expect(screen.getAllByText(span)).toHaveLength(1);
    const card = verdictCard();
    expect(card).toHaveTextContent("Your audience");
    expect(card).toHaveTextContent("47 of 100 watch yours to the end");
    expect(card).toHaveTextContent("41 for @tom's original");
    expect(card).toHaveTextContent("Projected for your audience, before you film.");
  });

  it("a hook verdict says what it measured: who stops", () => {
    renderView(model({ extra: { verdict: { ...VERDICT, mode: "hook", yours: 78, original: 72 } } }));
    expect(verdictCard()).toHaveTextContent("78 of 100 stop for yours");
    expect(verdictCard()).toHaveTextContent("72 for @tom's original");
  });
});

describe("the verdict card's actions", () => {
  it("Film it is the one action, with or without a verdict (Script it lives on the chat's card)", () => {
    renderView(model());
    const card = verdictCard();
    expect(within(card).getAllByRole("button").map((b) => b.textContent)).toEqual(["Film it"]);
    expect(card.textContent).not.toMatch(/\d|audience/i);
    cleanup();
    renderView(model({ extra: { verdict: VERDICT } }), { onSeeAudience: () => {} });
    expect(within(verdictCard()).getAllByRole("button").map((b) => b.textContent)).toEqual(["See how your audience reacts", "Film it"]);
  });

  it("the dev page draws the same card: Film it only", () => {
    render(<DevRemix model={model()} startAt={0} query={{ t: null, verdict: false }} />);
    expect(within(verdictCard()).getAllByRole("button").map((b) => b.textContent)).toEqual(["Film it"]);
    expect(screen.queryByText("Script it")).toBeNull();
  });

  it("'See how your audience reacts' only with a verdict and somewhere to go", () => {
    const onSeeAudience = vi.fn();
    renderView(model({ extra: { verdict: VERDICT } }), { onSeeAudience });
    fireEvent.click(screen.getByRole("button", { name: "See how your audience reacts" }));
    expect(onSeeAudience).toHaveBeenCalled();
    cleanup();
    renderView(model({ extra: { verdict: VERDICT } }));
    expect(screen.queryByRole("button", { name: "See how your audience reacts" })).toBeNull();
  });

  it("Film it opens 'How to film it' with the card's shoot plan", async () => {
    renderView(model());
    fireEvent.click(screen.getByRole("button", { name: "Film it" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "How to film it" })).toBeInTheDocument();
    const facts = [...dialog.querySelectorAll("dt")].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    expect(facts).toEqual([
      ["Setup", "Bright, even lighting (ring light)."],
      ["Shots", "Chef stands in a bright, clean kitchen. First throw is a raw yellow onion. Second throw is a small velvet pouch."],
      ["On screen", "IF YOU CATCH IT"],
      ["Edit", "Fast cuts between the throw, the catch, and the reveal."],
    ]);
  });

  it("the sheet reads as the page: names 13 in the page's grey, values 15 in ink, no third grey", async () => {
    renderView(model());
    fireEvent.click(screen.getByRole("button", { name: "Film it" }));
    const dialog = await screen.findByRole("dialog");
    for (const dt of dialog.querySelectorAll("dt")) {
      expect(dt).toHaveClass("text-meta", "text-foreground-secondary", "whitespace-nowrap");
      expect(dt.nextElementSibling).toHaveClass("text-ui", "text-foreground");
    }
    expect(dialog.querySelectorAll(".text-foreground-muted, .text-label, .text-reading")).toHaveLength(0);
    // "On screen" whole on one line at 13: a name column of at least 4.5rem (72; it measures ~60).
    const column = /grid-cols-\[(\d+(?:\.\d+)?)rem_/.exec(dialog.querySelector("dl")!.className);
    expect(Number(column?.[1])).toBeGreaterThanOrEqual(4.5);
  });

  it("without a plan the sheet lists each beat's shot, never nothing", async () => {
    // Version 1 opened on version 3's card: the plan is that card's, so this version has none.
    const m = model({ version: 0 });
    expect(m.production).toBeNull();
    renderView(m);
    fireEvent.click(screen.getByRole("button", { name: "Film it" }));
    const dialog = await screen.findByRole("dialog");
    const facts = [...dialog.querySelectorAll("dt")].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);
    expect(facts).toEqual(m.beats.map((b) => [b.name, b.shot]));
    // The hook folds three beats: their three shots, each on its own line.
    const hook = dialog.querySelector("dd")!;
    expect(hook.textContent!.split("\n")).toHaveLength(3);
    expect(hook).toHaveClass("whitespace-pre-line");
  });

  it("Copy beside the sheet's heading takes this version as plain text, and says Copied", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const m = model();
    renderView(m);
    fireEvent.click(screen.getByRole("button", { name: "Film it" }));
    const dialog = await screen.findByRole("dialog");
    const copy = within(dialog).getByRole("button", { name: "Copy" });
    expect(dialog.querySelector('[data-sheet="heading-aside"]')).toContainElement(copy);
    fireEvent.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(remixVersionText(m)));
    expect(writeText.mock.calls[0]![0].startsWith("Remix of @tom, version 3\n\nHook  0:00–0:04\nSay: If you catch it, you keep it. Go.")).toBe(true);
    expect(await within(dialog).findByText("Copied")).toBeInTheDocument();
  });

  it("another version's sheet copies that version", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderView(model({ version: 0 }));
    fireEvent.click(screen.getByRole("button", { name: "Film it" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Copy" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0]![0]).toMatch(/^Remix of @tom, version 1\n/);
    expect(writeText.mock.calls[0]![0]).toContain("Say: Brand New Meal Plan! Let's go!");
  });
});

describe("the version switch", () => {
  it("'3 versions written for you', named 'Version 2 of 3', with previous and next; none with one version", () => {
    const onVersion = vi.fn();
    renderView(model({ version: 1, card: tomCard(1) }), { onVersion });
    const group = screen.getByRole("group", { name: "Version 2 of 3" });
    expect(within(group).getByText("3 versions written for you")).toHaveClass("text-meta", "text-foreground-secondary");
    expect(screen.queryByText("Version 2 of 3")).toBeNull();
    fireEvent.click(within(group).getByRole("button", { name: "Next version" }));
    expect(onVersion).toHaveBeenLastCalledWith(2);
    fireEvent.click(within(group).getByRole("button", { name: "Previous version" }));
    expect(onVersion).toHaveBeenLastCalledWith(0);
    cleanup();
    renderView(model({ card: tomCard(0), answer: SILENT }), { onVersion });
    expect(screen.queryByRole("group", { name: /^Version/ })).toBeNull();
    expect(screen.queryByText(/versions written for you/)).toBeNull();
  });

  it("the position as dots between the chevrons: the current one ink, the others the grey, 6 wide and 6 apart", () => {
    renderView(model({ version: 1, card: tomCard(1) }), { onVersion: () => {} });
    const group = screen.getByRole("group", { name: "Version 2 of 3" });
    const dots = [...group.querySelectorAll<HTMLElement>('[data-part="version-dot"]')];
    expect(dots).toHaveLength(3);
    expect(dots.map((d) => d.classList.contains("bg-foreground"))).toEqual([false, true, false]);
    expect(dots.map((d) => d.classList.contains("bg-foreground-secondary"))).toEqual([true, false, true]);
    for (const dot of dots) expect(dot).toHaveClass("size-1.5", "rounded-full");
    const row = dots[0]!.parentElement!;
    expect(row).toHaveClass("gap-1.5");
    expect(row).toHaveAttribute("aria-hidden", "true");
    // Between the chevrons.
    const [prev, next] = within(group).getAllByRole("button");
    expect(prev).toHaveAccessibleName("Previous version");
    expect(next).toHaveAccessibleName("Next version");
    expect(prev!.nextElementSibling).toBe(row);
    expect(row.nextElementSibling).toBe(next);
  });

  it("the first and the last version go no further", () => {
    renderView(model({ version: 0, card: tomCard(0) }), { onVersion: () => {} });
    expect(screen.getByRole("button", { name: "Previous version" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next version" })).toBeEnabled();
  });
});

describe("timing that was never read", () => {
  const FIXED: BlueprintAnswer = { ...TOM_ANSWER, blueprint: { ...TOM_ANSWER.blueprint, from_fixed_buckets: true } };

  it("no label over the line (it would say 'Beat by beat' above 'no beat-by-beat'), no version switch", () => {
    renderView(model({ answer: FIXED }), { onVersion: () => {} });
    const main = document.querySelector<HTMLElement>('[data-remix="beats"]')!;
    expect(within(main).queryByText("Beat by beat")).toBeNull();
    expect(within(main).queryByText("Why it went viral")).toBeNull();
    // Another version changes nothing here but the actions: no switch.
    expect(within(main).queryByRole("group", { name: /^Version/ })).toBeNull();
    expect(within(main).queryByText(/versions written for you/)).toBeNull();
    expect(within(main).queryByRole("button", { name: "Next version" })).toBeNull();
  });

  it("with the whole-video line, 'Why it went viral' over it, as on any remix", () => {
    const card = tomCard(2);
    const whyPlain = "A cheap gift, then a real one: the second catch pays off the first.";
    renderView(model({ answer: FIXED, card: { ...card, sourceDecode: { ...card.sourceDecode!, whyPlain } } }));
    const main = document.querySelector<HTMLElement>('[data-remix="beats"]')!;
    expect(within(main).getByText("Why it went viral")).toBeInTheDocument();
    expect(within(main).getByText(whyPlain)).toBeInTheDocument();
  });

  it("no rows: one plain line in their place, the video and the actions as usual", () => {
    const answer = FIXED;
    renderView(model({ answer }));
    expect(rowsOf()).toHaveLength(0);
    expect(screen.getByText("We couldn't read this video's timing, so there's no beat-by-beat for it.")).toBeInTheDocument();
    expect(tileStill()).toHaveAttribute("src", "/f/s0.jpg");
    expect(videos()).toHaveLength(0);
    expect(within(verdictCard()).getByRole("button", { name: "Film it" })).toBeInTheDocument();
  });
});

describe("the playhead: one clock leads", () => {
  it("the beat under it is marked: data-current on its row, the ink outline on its still", () => {
    renderView(model(), { startAt: 10 });
    const rows = rowsOf();
    expect(rows.map((r) => r.hasAttribute("data-current"))).toEqual([false, false, true, false]);
    expect(rows[2]!.querySelector('[data-part="beat-still"]')!.className).toContain("var(--color-foreground)");
    expect(rows[1]!.querySelector('[data-part="beat-still"]')!.className).not.toContain("var(--color-foreground)");
  });

  it("over a clip's window the tile shows that clip, from when it has a picture; the still under it", () => {
    renderView(model(), { startAt: 10 });
    expect(videos()).toHaveLength(1);
    const video = videos()[0]!;
    expect(video).toHaveAttribute("src", "/f/c4.mp4");
    expect(video.muted).toBe(true);
    expect(video).toHaveAttribute("playsinline");
    expect(video.style.opacity).toBe("0");
    expect(tileStill()).toHaveAttribute("src", "/f/s15.jpg");
    fireEvent.loadedData(video);
    expect(video.style.opacity).toBe("1");
  });

  it("between windows the still at the time, and the next clip loads behind it", () => {
    renderView(model(), { startAt: 8.5 });
    const video = videos()[0]!;
    expect(video).toHaveAttribute("src", "/f/c4.mp4");
    fireEvent.loadedData(video);
    expect(video.style.opacity).toBe("0");
    expect(tileStill()).toHaveAttribute("src", "/f/s12.jpg");
  });

  it("a clip that fails gives its window back to the stills", () => {
    renderView(model(), { startAt: 10 });
    fireEvent.error(videos()[0]!);
    // 10 s is now under no window: the still shows and the next clip (13 s) loads.
    expect(videos()[0]).toHaveAttribute("src", "/f/c5.mp4");
    expect(videos()[0]!.style.opacity).toBe("0");
    expect(tileStill()).toHaveAttribute("src", "/f/s15.jpg");
  });

  describe("a clip the browser refuses or pauses", () => {
    const refusal = () => Object.assign(new Error("The request is not allowed"), { name: "NotAllowedError" });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("play() refused: the window shows the stills, even once the clip has a picture", async () => {
      const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(refusal());
      renderView(model());
      fireEvent.click(rowsOf()[2]!); // Payoff, 9 s: the c4 window, playing
      const video = videos()[0]!;
      expect(video).toHaveAttribute("src", "/f/c4.mp4");
      await waitFor(() => expect(play).toHaveBeenCalled());
      await act(async () => {});
      fireEvent.loadedData(video);
      expect(video.style.opacity).toBe("0");
      expect(tileStill()).toHaveAttribute("src", expect.stringMatching(/^\/f\/s1[3-5]\.jpg$/));
    });

    it("paused by the browser while the clock plays: stills until the next window, which is asked to play again", async () => {
      const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
      renderView(model());
      fireEvent.click(rowsOf()[2]!);
      const video = videos()[0]!;
      fireEvent.loadedData(video);
      expect(video.style.opacity).toBe("1");
      fireEvent.pause(video); // not ours: the clock still plays
      expect(video.style.opacity).toBe("0");
      const asked = play.mock.calls.length;
      fireEvent.click(rowsOf()[3]!); // Close, 13 s: the next window
      expect(video).toHaveAttribute("src", "/f/c5.mp4");
      await waitFor(() => expect(play.mock.calls.length).toBeGreaterThan(asked));
      fireEvent.loadedData(video);
      expect(video.style.opacity).toBe("1");
    });

    it("a clip that plays to its natural end is not refused: its last frame stays", () => {
      vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
      renderView(model());
      fireEvent.click(rowsOf()[2]!);
      const video = videos()[0]!;
      fireEvent.loadedData(video);
      expect(video.style.opacity).toBe("1");
      // The browser pauses a clip that reached its end, with `ended` already true, while the clock still plays.
      Object.defineProperty(video, "ended", { configurable: true, value: true });
      fireEvent.pause(video);
      fireEvent(video, new Event("ended"));
      expect(video.style.opacity).toBe("1");
    });

    it("a tap on a row or its still inside a refused window asks play() again, inside the tap", async () => {
      const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValueOnce(refusal()).mockResolvedValue(undefined);
      renderView(model());
      fireEvent.click(rowsOf()[2]!); // Payoff, 9 s: the c4 window, refused
      const video = videos()[0]!;
      await waitFor(() => expect(play).toHaveBeenCalledTimes(1));
      await act(async () => {});
      fireEvent.loadedData(video);
      expect(video.style.opacity).toBe("0");
      // A tap is a user gesture: the moment iOS lets it play. Asked in the click itself, not after a render.
      fireEvent.click(line(rowsOf()[2]!, "yours")!);
      expect(play).toHaveBeenCalledTimes(2);
      fireEvent.click(screen.getByRole("button", { name: "Play from 0:09" }));
      expect(play).toHaveBeenCalledTimes(3);
      // It plays: the clip is the picture again.
      fireEvent.playing(video);
      expect(video.style.opacity).toBe("1");
    });

    it("paused by the page (the tile's Pause): the clip's paused frame stays", () => {
      vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
      renderView(model());
      fireEvent.click(rowsOf()[2]!);
      const video = videos()[0]!;
      fireEvent.loadedData(video);
      fireEvent.click(within(tile()).getByRole("button", { name: "Pause" }));
      fireEvent.pause(video);
      expect(video.style.opacity).toBe("1");
    });
  });

  it("no clips at all: stills only, still a whole page", () => {
    renderView(model({ answer: { ...TOM_ANSWER, clips: {} } }), { startAt: 10 });
    expect(videos()).toHaveLength(0);
    expect(tileStill()).toHaveAttribute("src", "/f/s15.jpg");
    expect(rowsOf()).toHaveLength(4);
  });

  it("a row plays from its beat", () => {
    renderView(model());
    expect(within(tile()).getByRole("button", { name: "Play" })).toBeInTheDocument();
    fireEvent.click(rowsOf()[2]!);
    expect(rowsOf()[2]).toHaveAttribute("data-current");
    expect(videos()[0]).toHaveAttribute("src", "/f/c4.mp4");
    expect(within(tile()).getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  describe("a row is not one big button", () => {
    afterEach(() => {
      window.getSelection()?.removeAllRanges();
    });
    const tilePlaying = () => within(tile()).queryByRole("button", { name: "Pause" }) !== null;

    it("the still is the row's button: 'Play from 0:09', the current outline on it; the text sits outside any button", () => {
      renderView(model(), { startAt: 10 });
      const rows = rowsOf();
      expect(rows.map((r) => r.tagName)).not.toContain("BUTTON");
      const buttons = rows.map((r) => [...r.querySelectorAll("button")]);
      expect(buttons.map((b) => b.map((x) => x.getAttribute("aria-label")))).toEqual([
        ["Play from 0:00"], ["Play from 0:04"], ["Play from 0:09"], ["Play from 0:13"],
      ]);
      const still = buttons[2]![0]!;
      expect(still).toHaveAttribute("data-part", "beat-still");
      expect(still.className).toContain("var(--color-foreground)");
      expect(still).toHaveAttribute("aria-current", "true");
      expect(buttons[1]![0]!).not.toHaveAttribute("aria-current");
      for (const row of rows) for (const el of row.querySelectorAll("[data-line], [data-part='beat-name']")) expect(el.closest("button")).toBeNull();
    });

    it("the still plays from its beat (the keyboard's way in)", () => {
      renderView(model());
      fireEvent.click(screen.getByRole("button", { name: "Play from 0:09" }));
      expect(rowsOf()[2]).toHaveAttribute("data-current");
      expect(tilePlaying()).toBe(true);
    });

    it("a click on the row's text plays from its beat", () => {
      renderView(model());
      fireEvent.click(line(rowsOf()[2]!, "yours")!);
      expect(rowsOf()[2]).toHaveAttribute("data-current");
      expect(tilePlaying()).toBe(true);
    });

    it("a click that ends a text selection in the row does not play", () => {
      renderView(model());
      const yours = line(rowsOf()[2]!, "yours")!;
      const range = document.createRange();
      range.selectNodeContents(yours);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
      fireEvent.click(yours);
      expect(rowsOf()[2]).not.toHaveAttribute("data-current");
      expect(tilePlaying()).toBe(false);
    });

    it("a selection in another row does not hold this one back", () => {
      renderView(model());
      const range = document.createRange();
      range.selectNodeContents(line(rowsOf()[0]!, "yours")!);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(range);
      fireEvent.click(line(rowsOf()[2]!, "yours")!);
      expect(rowsOf()[2]).toHaveAttribute("data-current");
      expect(tilePlaying()).toBe(true);
    });
  });

  it("a tap on the tile plays and pauses", () => {
    renderView(model());
    fireEvent.click(within(tile()).getByRole("button", { name: "Play" }));
    fireEvent.click(within(tile()).getByRole("button", { name: "Pause" }));
    expect(within(tile()).getByRole("button", { name: "Play" })).toBeInTheDocument();
  });

  it("plays muted from 0:00 on its own; not when the system asks for reduced motion", () => {
    render(<RemixPageView model={model()} />);
    expect(within(tile()).getByRole("button", { name: "Pause" })).toBeInTheDocument();
    cleanup();
    const real = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("reduce"), media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      render(<RemixPageView model={model()} />);
      expect(within(tile()).getByRole("button", { name: "Play" })).toBeInTheDocument();
    } finally {
      window.matchMedia = real;
    }
  });
});

describe("phone", () => {
  /** The scroll observer reports the video card gone under the header. */
  function scrolledPast() {
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private readonly cb: IntersectionObserverCallback) {}
        observe() {
          this.cb([{ isIntersecting: false, boundingClientRect: { top: -400 } } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
        }
        disconnect() {}
        unobserve() {}
      },
    );
  }

  it("once the video card is gone, the pinned player draws the tile's picture: never a second video", () => {
    setWidth(390);
    scrolledPast();
    renderView(model(), { startAt: 10 });
    const pinned = document.querySelector<HTMLElement>('[data-remix="pinned"]')!;
    expect(pinned).toHaveTextContent("Payoff");
    expect(videos()).toHaveLength(1);
    // The clip has no picture yet: the still at the time.
    expect(pinned.querySelector("img")).toHaveAttribute("src", "/f/s15.jpg");
    fireEvent.loadedData(videos()[0]!);
    expect(pinned.querySelector("canvas")).not.toBeNull();
  });

  it("the pinned player has no play mark over its picture, paused or playing; the beat and its progress stay", () => {
    setWidth(390);
    scrolledPast();
    renderView(model(), { startAt: 10 });
    const pinned = () => document.querySelector<HTMLElement>('[data-remix="pinned"]')!;
    expect(within(pinned()).getByRole("button", { name: "Play" })).toBeInTheDocument();
    expect(pinned().querySelector('[data-part="mark"]')).toBeNull();
    fireEvent.click(within(pinned()).getByRole("button", { name: "Play" }));
    expect(within(pinned()).getByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(pinned().querySelector('[data-part="mark"]')).toBeNull();
    expect(pinned()).toHaveTextContent("Payoff");
    expect(pinned().querySelector(".bg-track")).not.toBeNull();
  });

  it("no rows, no pinned player", () => {
    setWidth(390);
    scrolledPast();
    const answer: BlueprintAnswer = { ...TOM_ANSWER, blueprint: { ...TOM_ANSWER.blueprint, from_fixed_buckets: true } };
    renderView(model({ answer }));
    expect(document.querySelector('[data-remix="pinned"]')).toBeNull();
  });
});

describe("RemixPage: the model from the network", () => {
  /** `GET /api/remix/page/[id]?v=`: the run's card for the version asked, as the route reads it. */
  function stubRoute(status: (url: string, call: number) => number = () => 200) {
    let call = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const code = status(url, call++);
      if (code !== 200) return new Response(JSON.stringify({ error: "x" }), { status: code });
      const v = new URL(url, "http://app.test").searchParams.get("v");
      const version = v === null ? undefined : Number(v);
      const card = tomCard((version ?? 2) as 0 | 1 | 2);
      return new Response(JSON.stringify({ model: model({ version, card }) }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("asks for the version in the address, and for none when there is none", async () => {
    const fetchMock = stubRoute();
    render(<RemixPage blueprintId={TOM_BLUEPRINT_ID} initialVersion={null} />);
    await screen.findByRole("group", { name: "Version 3 of 3" });
    expect(String(fetchMock.mock.calls[0]![0])).toBe(`/api/remix/page/${TOM_BLUEPRINT_ID}`);
    cleanup();
    render(<RemixPage blueprintId={TOM_BLUEPRINT_ID} initialVersion={1} />);
    await screen.findByRole("group", { name: "Version 2 of 3" });
    expect(String(fetchMock.mock.calls[1]![0])).toBe(`/api/remix/page/${TOM_BLUEPRINT_ID}?v=1`);
  });

  it("the switch replaces ?v= (no history) and shows the other version's lines", async () => {
    const fetchMock = stubRoute();
    render(<RemixPage blueprintId={TOM_BLUEPRINT_ID} initialVersion={1} />);
    await screen.findByRole("group", { name: "Version 2 of 3" });
    expect(line(rowsOf()[3]!, "yours")).toHaveTextContent("Brand new Le Creuset! Let's go!");
    fireEvent.click(screen.getByRole("button", { name: "Next version" }));
    expect(router.replace).toHaveBeenCalledWith(`/remix/${TOM_BLUEPRINT_ID}?v=2`, { scroll: false });
    expect(router.push).not.toHaveBeenCalled();
    await screen.findByRole("group", { name: "Version 3 of 3" });
    expect(String(fetchMock.mock.calls.at(-1)![0])).toBe(`/api/remix/page/${TOM_BLUEPRINT_ID}?v=2`);
    expect(line(rowsOf()[3]!, "yours")).toHaveTextContent("Brand new Whisk! Let's go!");
  });

  it.each([400, 401, 404])("%i: 'This remix isn't available.' and the way Home", async (code) => {
    stubRoute(() => code);
    render(<RemixPage blueprintId={TOM_BLUEPRINT_ID} initialVersion={null} />);
    expect(await screen.findByText("This remix isn't available.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(router.push).toHaveBeenCalledWith("/home");
  });

  it("500: 'Couldn't load this remix.' and Try again, which reads it again", async () => {
    const fetchMock = stubRoute((_url, call) => (call === 0 ? 500 : 200));
    render(<RemixPage blueprintId={TOM_BLUEPRINT_ID} initialVersion={null} />);
    expect(await screen.findByText("Couldn't load this remix.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("group", { name: "Version 3 of 3" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Couldn't load this remix.")).toBeNull();
  });

  it("a network that fails is the same as a 500", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    render(<RemixPage blueprintId={TOM_BLUEPRINT_ID} initialVersion={null} />);
    expect(await screen.findByText("Couldn't load this remix.")).toBeInTheDocument();
  });

  it("the production page's verdict card: Film it only", async () => {
    stubRoute();
    render(<RemixPage blueprintId={TOM_BLUEPRINT_ID} initialVersion={null} />);
    await screen.findByRole("group", { name: "Version 3 of 3" });
    expect(within(verdictCard()).getAllByRole("button").map((b) => b.textContent)).toEqual(["Film it"]);
  });
});
