/** @vitest-environment happy-dom */

/**
 * RemixAnswer — the remix card (spec §4.4; design pass 2026-12-10), rendered for real from the
 * drawing's sample (`REMIX_CAMERA`). The original is the run's source strip (`SourceStrip`, real, with
 * its in-app preview); the format line comes from the real `formatSteps`; several remixes are one card
 * with a pager. The one stand-in is the clipboard (an I/O edge).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { useState } from "react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
// The remix page's switch off for the whole file, whatever the shell exports (review M1): a card without the
// `remixPage` prop is today's card here; the pointer's tests turn it on by the prop.
vi.mock("@/lib/flags/remix-page", () => ({ REMIX_PAGE_ENABLED: false }));

import { REMIX_PAGE_ENABLED } from "@/lib/flags/remix-page";
import { sourceStatsOf } from "@/lib/thread-next/run-source";

import type { GaugeState } from "../answer-gauge";
import { settleClock } from "../answer-sheet";
import { ExpandIcon, VideoIcon } from "../answer-icons";
import { RemixAnswer, remixLands } from "../remix-answer";
import { BLUEPRINT_ANSWER, BLUEPRINT_ANSWER_SAID, REMIX_CAMERA, REMIX_COVER_ONLY, REMIX_DECODED, REMIX_FILMED, proof, remix } from "./fixtures/answers";

// A sheet takes no click in its first moment (its own test is in answer-sheet.test.tsx); here its clock
// jumps a second at every read, so a press at once counts.
beforeEach(() => {
  let tick = 0;
  settleClock.now = () => (tick += 1000);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  settleClock.now = () => performance.now();
});

const empty = (): { state: GaugeState } => ({ state: { kind: "empty" } });
/** The source strip: one button named after the original's handle. */
const strip = (handle = "lacapture") => screen.getByRole("button", { name: `Built on @${handle}` });
/**
 * The source row's stats line, read whole: since the 2026-12-10 source row each part ("10× their average",
 * "154K views") is its own element, so the line breaks only between parts; the words are the same.
 */
const statsLine = (text: string) => screen.getByText((_, el) => el?.getAttribute("data-part") === "source-stats" && el.textContent === text);
/** The borrowed format's line as a screen reader would read it, its hidden words included. */
const formatLine = () => document.querySelector<HTMLElement>('[data-part="format"]');

const THREE = [
  remix("The $5 lunch that got me through finals", { proof: proof({ handle: "dij.arc", views: 21000 }) }),
  remix("Nobody tells you the cheapest protein is in the freezer aisle", {
    formatBorrowed: "Cold open → List → Payoff",
    proof: proof({ handle: "nia.tests", views: 1_200_000, multiplier: 3, baselineLabel: "their usual views" }),
  }),
  remix("I ate on $20 a week for a month", { proof: proof({ handle: "lacapture", views: 154000 }) }),
];

describe("RemixAnswer — one remix", () => {
  it("the source strip: '@handle' and '{multiplier}× {basis} · {views} views'", () => {
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    expect(within(strip()).getByText("@lacapture")).toBeInTheDocument();
    expect(within(strip()).getByText((_, el) => el?.getAttribute("data-part") === "source-stats" && el.textContent === "10× their average · 154K views")).toBeInTheDocument();
  });

  // Design pass 2026-12-10: the original is the run's source strip, as on the hook pack and the script.
  it("the original: ONE button named 'Built on @handle', its stats as its description; it opens the video in the app, it is no link", () => {
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    expect(strip()).toHaveAttribute("data-part", "source-strip");
    expect(strip()).toHaveAttribute("aria-haspopup", "dialog");
    expect(strip()).toHaveAccessibleDescription(/^10× their average · 154K views/);
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(strip());
    expect(screen.getByRole("dialog", { name: "Video by @lacapture" })).toBeInTheDocument();
  });

  it("the header: 'Remix', and at its right Copy hook then the page's Save, above the original; nothing under the buttons", () => {
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} onScript={() => {}} save={() => <button type="button" aria-label="Save" />} />);
    const actions = document.querySelector<HTMLElement>('[data-part="hook-actions"]')!;
    expect(within(actions).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Copy hook", "Save"]);
    const header = actions.parentElement!.parentElement!;
    expect(header.firstElementChild).toHaveTextContent(/^Remix$/);
    expect(header.compareDocumentPosition(strip()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(actions.compareDocumentPosition(screen.getByRole("button", { name: /^Script it/ })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("no Save given: Copy hook alone in the header", () => {
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    const actions = document.querySelector<HTMLElement>('[data-part="hook-actions"]')!;
    expect(within(actions).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Copy hook"]);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  // Fix round 1 (3): the stored `baselineLabel` is never printed (the runners write "vs their usual
  // views", and spec §3.3 bans "usual"). It is read for its meaning only.
  it.each([
    ["vs their usual views", "10× their average · 154K views"],
    ["their average", "10× their average · 154K views"],
    ["vs median views", "10× their average · 154K views"],
    ["Typical reach", "10× their average · 154K views"],
    ["vs followers", "10× their followers · 154K views"],
    ["their followers", "10× their followers · 154K views"],
    // Owner 2026-12-04: a multiple against the niche is never printed — views only.
    ["vs the niche", "154K views"],
    [null, "10× · 154K views"],
  ] as const)("a stored basis %j reads as \"%s\"", (baselineLabel, line) => {
    const r = remix("A hook", { proof: proof({ handle: "lacapture", views: 154000, multiplier: 10.4, baselineLabel }) });
    render(<RemixAnswer items={[r]} hookOf={empty} />);
    expect(statsLine(line)).toBeInTheDocument();
    expect(screen.queryByText(/usual|median|typical|vs /i)).toBeNull();
  });

  // Owner 2026-12-08 (Q4): the source row prints its stats the way the source strip does (`sourceStatsOf`).
  it.each([
    ["under 3×: no multiple, the views alone", { multiplier: 2.4, views: 154_000 }, "154K views"],
    ["from 100×: '100×+'", { multiplier: 250, views: 3_600_000 }, "100×+ their average · 3.6M views"],
    ["a stored 0 is no count: the multiple alone, never '0 views'", { multiplier: 12, views: 0 }, "12× their average"],
  ])("its stats the source strip's way, %s", (_, numbers, expected) => {
    const r = remix("A hook", { proof: proof({ handle: "lacapture", baselineLabel: "their average", ...numbers }) });
    render(<RemixAnswer items={[r]} hookOf={empty} />);
    expect(statsLine(expected)).toBeInTheDocument();
    expect(screen.queryByText(/0 views/)).toBeNull();
  });

  it("without a multiplier the views alone", () => {
    render(<RemixAnswer items={[THREE[0]!]} hookOf={empty} />);
    expect(screen.getByText("@dij.arc")).toBeInTheDocument();
    expect(screen.getByText("21K views")).toBeInTheDocument();
    expect(screen.queryByText(/×/)).toBeNull();
  });

  it("the adapted hook in quotes, its slot named after it, the format under the original's stats", () => {
    const onSimulate = vi.fn();
    const hookOf = vi.fn(() => ({ state: { kind: "empty" } as GaugeState, onSimulate }));
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={hookOf} />);
    expect(screen.getByText("“I’m gonna show y’all how you can fake a $10M camera move”")).toBeInTheDocument();
    expect(hookOf).toHaveBeenCalledWith(REMIX_CAMERA.props.adaptedHook);
    const slot = screen.getByRole("button", { name: /^Test the hook: I’m gonna show y’all/ });
    expect(slot).toHaveTextContent("Test the hook");
    expect(slot).not.toHaveTextContent(/credit/i);
    fireEvent.click(slot);
    expect(onSimulate).toHaveBeenCalledTimes(1);
    expect(strip().contains(formatLine())).toBe(true);
    expect(formatLine()).toHaveTextContent(/^Format: Visual Hook, then Concept, then Tools, then Footage$/);
  });

  it("the format: one line of its steps, a chevron after each but the last; 'Format: ' and ', then ' for a screen reader only", () => {
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    const line = formatLine()!;
    const steps = [...line.children].filter((el) => !el.classList.contains("sr-only"));
    expect(steps.map((step) => step.firstElementChild!.textContent)).toEqual(["Visual Hook", "Concept", "Tools", "Footage"]);
    expect(steps.map((step) => step.querySelectorAll('svg[aria-hidden="true"]').length)).toEqual([1, 1, 1, 0]);
    expect([...line.querySelectorAll(".sr-only")].map((el) => el.textContent)).toEqual(["Format: ", ", then ", ", then ", ", then "]);
    // The numbered grid is gone: no list of steps.
    expect(screen.queryByRole("list")).toBeNull();
  });

  // The strip is ONE button named "Built on @handle": a screen reader reads a button by its name and its
  // description, never what is drawn inside it. The format line's hidden words ("Format: ", ", then ")
  // are written for a screen reader, so the strip's description has to carry them for it to hear them.
  it("the format reaches a screen reader with the strip: the strip's description carries it, after the stats", () => {
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    const described = strip().getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id));
    expect(described.map((el) => el?.contains(formatLine()) ?? false)).toEqual([false, true]);
    // The text as computed here: happy-dom pads the chevron (an inline svg) with spaces a browser does not.
    expect(strip()).toHaveAccessibleDescription(/^10× their average · 154K views Format: Visual Hook\s*, then Concept\s*, then Tools\s*, then Footage$/);
  });

  // The strip quotes the original's own opening when it has one (as on the hook pack and the script), so
  // the format leaves the strip; it is never lost: it takes its line under the slot.
  it("an original with its own spoken opening: the strip quotes it, and the format sits under the slot", () => {
    const { container } = render(
      <RemixAnswer items={[remix("A hook", { proof: proof({ handle: "a", views: 1000, spokenHook: "Stop meal prepping on Sundays." }) })]} hookOf={empty} />,
    );
    expect(strip("a")).toHaveAccessibleDescription("1K views “Stop meal prepping on Sundays.”");
    expect(strip("a").contains(formatLine())).toBe(false);
    expect(formatLine()).toHaveTextContent(/^Format: Talking head, then Demo, then Payoff$/);
    const slot = container.querySelector('[data-part="hook-test"]')!;
    expect(slot.compareDocumentPosition(formatLine()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("no receipt but a cover: the plain row, its cover and 'Original video', the format under it; no strip, no invented handle", () => {
    const { container } = render(<RemixAnswer items={[REMIX_COVER_ONLY]} hookOf={empty} />);
    expect(screen.queryByRole("button", { name: /^Built on/ })).toBeNull();
    expect(container.querySelector('[data-part="cover"] img')).toHaveAttribute("src", "/covers/c9.jpg");
    expect(screen.queryByText(/^@/)).toBeNull();
    expect(formatLine()).toHaveTextContent(/^Format: Talking head, then Demo, then Payoff$/);
    expect(screen.getByText("Original video").parentElement!.contains(formatLine())).toBe(true);
  });

  it("no original at all: the format under the slot, on a line of its own; nothing borrowed: no format line", () => {
    const { container, unmount } = render(<RemixAnswer items={[remix("Plain")]} hookOf={empty} onScript={() => {}} />);
    expect(container.querySelector('[data-part="cover"]')).toBeNull();
    expect(formatLine()).toHaveTextContent(/^Format: Talking head, then Demo, then Payoff$/);
    const slot = container.querySelector('[data-part="hook-test"]')!;
    expect(slot.compareDocumentPosition(formatLine()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(formatLine()!.compareDocumentPosition(screen.getByRole("button", { name: /^Script it/ })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    render(<RemixAnswer items={[remix("Plain", { formatBorrowed: "" })]} hookOf={empty} />);
    expect(formatLine()).toBeNull();
    cleanup();
    render(<RemixAnswer items={[remix("A", { formatBorrowed: "", proof: proof({ handle: "a", views: 1000 }) })]} hookOf={empty} />);
    expect(strip("a")).toBeInTheDocument();
    expect(formatLine()).toBeNull();
  });

  it("the hook simulated: its number and 'would stop to watch'", () => {
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state: { kind: "done", value: 52 } })} />);
    expect(screen.getByRole("img", { name: "52% would stop to watch" })).toBeInTheDocument();
    expect(screen.queryByText("Test the hook")).toBeNull();
  });

  it("'Script it' shows no cost and passes the adapted hook", () => {
    const onScript = vi.fn();
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} onScript={onScript} />);
    const button = screen.getByRole("button", { name: /^Script it/ });
    expect(button).toHaveAccessibleName("Script it");
    expect(button).not.toHaveTextContent(/credit/i);
    fireEvent.click(button);
    expect(onScript).toHaveBeenCalledWith(REMIX_CAMERA.props.adaptedHook);
  });

  it("the cover: the receipt's, else the card's, in the strip; a cover that fails leaves a plain tile", () => {
    const { container, unmount } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    const img = strip().querySelector<HTMLImageElement>('[data-part="cover"] img');
    expect(img).toHaveAttribute("src", "/covers/c9.jpg");
    fireEvent.error(img!);
    expect(container.querySelector('[data-part="cover"] img')).toBeNull();
    expect(strip().querySelector('[data-part="cover"]')).toBeInTheDocument();
    unmount();
    // An older block: the receipt without a cover, the card's own beside it.
    render(<RemixAnswer items={[remix("A", { coverUrl: "/covers/c3.jpg", proof: proof({ handle: "a", views: 1000 }) })]} hookOf={empty} />);
    expect(strip("a").querySelector('[data-part="cover"] img')).toHaveAttribute("src", "/covers/c3.jpg");
  });

  it("one remix has no pager", () => {
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    expect(screen.queryByRole("button", { name: "Previous" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.queryByRole("region", { name: /Remix 1 of/ })).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} onScript={() => {}} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });

  it("a tested remix hook with its page links there (step 2), named as the thread's other result links (F2)", () => {
    render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state: { kind: "done", value: 33 }, href: "/simulation/hook/t/k" })} />);
    const link = screen.getByRole("link", { name: `33% would stop to watch: open the result for ${REMIX_CAMERA.props.adaptedHook}` });
    expect(link).toHaveAttribute("href", "/simulation/hook/t/k");
    expect(link).not.toHaveAccessibleDescription();
  });
});

// Owner 2026-12-08 (Q4): the hook's test is the script's opening slot (`TestStatus`, variant "slot"):
// the pill, Waiting, Testing over its bar, the number, "Couldn't test" before the pill after a failure.
describe("RemixAnswer — the hook's test, the script's slot", () => {
  const HOOK = REMIX_CAMERA.props.adaptedHook;
  const slot = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-part="hook-test"]')!;

  it("not tested: the pill 'Test the hook', named after the hook, as the script's 'Test the opening'", () => {
    const onSimulate = vi.fn();
    const { container } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state: { kind: "empty" }, onSimulate })} />);
    const pill = within(slot(container)).getByRole("button", { name: `Test the hook: ${HOOK}` });
    expect(pill).toHaveAttribute("data-gauge", "empty");
    expect(pill).toHaveTextContent(/^Test the hook$/);
    expect(pill).not.toHaveAccessibleDescription();
    fireEvent.click(pill);
    expect(onSimulate).toHaveBeenCalledTimes(1);
  });

  it("queued: 'Waiting', not a control", () => {
    const { container } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state: { kind: "waiting" } })} />);
    expect(slot(container)).toHaveTextContent(/^Waiting$/);
    expect(slot(container).querySelector('[data-gauge="waiting"]')).not.toBeNull();
    expect(within(slot(container)).queryByRole("button")).toBeNull();
  });

  it("running: 'Testing' over its bar, never 'Simulating', not a control", () => {
    const { container } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state: { kind: "running" } })} />);
    expect(slot(container)).toHaveTextContent(/^Testing$/);
    expect(slot(container).querySelector('[data-gauge="running"] [data-part="test-bar"]')).not.toBeNull();
    expect(within(slot(container)).queryByRole("button")).toBeNull();
    expect(container.textContent).not.toMatch(/Simulat/);
    expect(container.querySelector('[aria-label*="Simulat"]')).toBeNull();
  });

  it("done, no page (its key not known, or a test in the thread still waits): the number chip and 'would stop to watch', no link", () => {
    const { container } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state: { kind: "done", value: 41 }, href: null })} />);
    const chip = within(slot(container)).getByRole("img", { name: "41% would stop to watch" });
    expect(chip).toHaveAttribute("data-gauge", "done");
    expect(chip).toHaveAttribute("data-value", "41");
    expect(chip).toHaveTextContent(/^41%$/);
    expect(slot(container)).toHaveTextContent(/^41%would stop to watch$/);
    expect(within(slot(container)).queryByRole("link")).toBeNull();
  });

  it("done with its page: ONE link, the chip and its words, named number first; the probe's attributes on the chip", () => {
    const { container } = render(
      <RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state: { kind: "done", value: 41 }, href: "/simulation/hook/t/k" })} />,
    );
    const link = within(slot(container)).getByRole("link", { name: `41% would stop to watch: open the result for ${HOOK}` });
    expect(link).toHaveAttribute("href", "/simulation/hook/t/k");
    expect(link).toHaveTextContent("would stop to watch");
    expect(link.querySelector('[data-gauge="done"][data-value="41"]')).not.toBeNull();
  });

  it("failed: 'Couldn't test' before the pill, describing it", () => {
    const { container } = render(
      <RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state: { kind: "empty" }, failed: true, onSimulate: () => {} })} />,
    );
    const pill = within(slot(container)).getByRole("button", { name: `Test the hook: ${HOOK}` });
    expect(pill).toHaveAccessibleDescription("Couldn't test");
    expect(slot(container).textContent).toBe("Couldn't testTest the hook");
  });

  it("without a handler the pill is drawn disabled", () => {
    const { container } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    expect(within(slot(container)).getByRole("button", { name: `Test the hook: ${HOOK}` })).toBeDisabled();
  });

  it("40 tall in every state, so the steps below never jump", () => {
    const { container, rerender } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    const box = slot(container);
    expect(box.className.split(/\s+/)).toEqual(expect.arrayContaining(["h-10", "flex", "items-center"]));
    for (const state of [{ kind: "waiting" }, { kind: "running" }, { kind: "done", value: 41 }] as GaugeState[]) {
      rerender(<RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state })} />);
      expect(slot(container)).toBe(box);
    }
  });

  // Final review F1, as the script's opening: the pill leaves as its test starts; focus goes to the box.
  it("the pressed pill leaves with its test: focus goes to the slot's box, never the page", () => {
    function Live() {
      const [state, setState] = useState<GaugeState>({ kind: "empty" });
      return <RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state, onSimulate: () => setState({ kind: "running" }) })} />;
    }
    const { container } = render(<Live />);
    const pill = within(slot(container)).getByRole("button", { name: /^Test the hook: / });
    pill.focus();
    fireEvent.click(pill);
    expect(pill.isConnected).toBe(false);
    expect(document.activeElement).toBe(slot(container));
    expect(slot(container)).toHaveAttribute("tabindex", "-1");
  });
});

// As the script's opening says its own (`useLandedNews`): what lands in the hook's slot is said once, in the
// card's own polite region; a page flip is not news.
describe("RemixAnswer — the hook's news", () => {
  const news = () => document.querySelectorAll<HTMLElement>('[data-part="hook-news"]');
  const draw = (hook: { state: GaugeState; failed?: boolean; href?: string | null }, items = [REMIX_CAMERA]) => (
    <RemixAnswer items={items} hookOf={() => hook} />
  );

  it("one polite, atomic, visually hidden region in every state, one per card even with a pager", () => {
    const { rerender, container } = render(draw({ state: { kind: "empty" } }));
    for (const hook of [
      { state: { kind: "empty" } as GaugeState },
      { state: { kind: "waiting" } as GaugeState },
      { state: { kind: "running" } as GaugeState },
      { state: { kind: "done", value: 41 } as GaugeState },
      { state: { kind: "done", value: 41 } as GaugeState, href: "/simulation/hook/t/k" },
      { state: { kind: "empty" } as GaugeState, failed: true },
    ]) {
      rerender(draw(hook));
      expect(container.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
      expect(news()).toHaveLength(1);
      expect(news()[0]).toHaveAttribute("aria-live", "polite");
      expect(news()[0]).toHaveAttribute("aria-atomic", "true");
      expect(news()[0]).toHaveClass("sr-only");
    }
    rerender(draw({ state: { kind: "empty" } }, THREE));
    expect(container.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
  });

  it("silent on its first render, even with a number already there (or a failure)", () => {
    render(draw({ state: { kind: "done", value: 41 } }));
    expect(news()[0]).toBeEmptyDOMElement();
    cleanup();
    render(draw({ state: { kind: "empty" }, failed: true }));
    expect(news()[0]).toBeEmptyDOMElement();
  });

  it("a result landing: 'The hook: 41% would stop to watch'; the queue moving on and its page arriving say nothing more", () => {
    const { rerender } = render(draw({ state: { kind: "empty" } }));
    rerender(draw({ state: { kind: "waiting" } }));
    expect(news()[0]).toBeEmptyDOMElement();
    rerender(draw({ state: { kind: "running" } }));
    expect(news()[0]).toBeEmptyDOMElement();
    rerender(draw({ state: { kind: "done", value: 41 } }));
    expect(news()[0]).toHaveTextContent(/^The hook: 41% would stop to watch$/);
    rerender(draw({ state: { kind: "done", value: 41 }, href: "/simulation/hook/t/k" }));
    expect(news()[0]).toHaveTextContent(/^The hook: 41% would stop to watch$/);
  });

  it("a failure: 'The hook: couldn't test', as the script's opening says it", () => {
    const { rerender } = render(draw({ state: { kind: "running" } }));
    rerender(draw({ state: { kind: "empty" }, failed: true }));
    expect(news()[0]).toHaveTextContent(/^The hook: couldn't test$/);
  });

  it("a page flip says nothing: the next page's region starts from its own state, tested or not", () => {
    // Page 2's hook is tested already; pages 1 and 3 are not.
    const tested = THREE[1]!.props.adaptedHook;
    const hookOf = (text: string): { state: GaugeState } => ({ state: text === tested ? { kind: "done", value: 52 } : { kind: "empty" } });
    render(<RemixAnswer items={THREE} hookOf={hookOf} />);
    expect(news()[0]).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("img", { name: "52% would stop to watch" })).toBeInTheDocument();
    expect(news()[0]).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(news()[0]).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(news()[0]).toBeEmptyDOMElement();
  });

  it("news on one page is not carried to the next: a flip clears it", () => {
    function Live() {
      const [state, setState] = useState<GaugeState>({ kind: "running" });
      return (
        <>
          <button type="button" onClick={() => setState({ kind: "done", value: 41 })}>
            land
          </button>
          <RemixAnswer items={THREE} hookOf={(text) => ({ state: text === THREE[0]!.props.adaptedHook ? state : { kind: "empty" } })} />
        </>
      );
    }
    render(<Live />);
    fireEvent.click(screen.getByRole("button", { name: "land" }));
    expect(news()[0]).toHaveTextContent(/^The hook: 41% would stop to watch$/);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(news()[0]).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(news()[0]).toBeEmptyDOMElement();
  });
});

describe("RemixAnswer — several remixes", () => {
  it("one card with a pager: named 'Remix N of 3', Previous and Next move it", () => {
    render(<RemixAnswer items={THREE} hookOf={empty} />);
    expect(screen.getByRole("region", { name: "Remix 1 of 3" })).toBeInTheDocument();
    expect(screen.getByText("“The $5 lunch that got me through finals”")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("region", { name: "Remix 2 of 3" })).toBeInTheDocument();
    expect(screen.getByText("“Nobody tells you the cheapest protein is in the freezer aisle”")).toBeInTheDocument();
    expect(within(strip("nia.tests")).getByText("@nia.tests")).toBeInTheDocument();
    // The stored basis said "usual"; the card never prints it (spec §3.3): it reads "their average".
    expect(statsLine("3× their average · 1.2M views")).toBeInTheDocument();
    expect(screen.queryByText(/usual/)).toBeNull();
    expect(strip("nia.tests").contains(formatLine())).toBe(true);
    expect(formatLine()).toHaveTextContent(/^Format: Cold open, then List, then Payoff$/);

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("region", { name: "Remix 3 of 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByRole("region", { name: "Remix 2 of 3" })).toBeInTheDocument();
  });

  it("the header follows the page: Copy hook takes the page's hook, Save is the page's", () => {
    const writeText = vi.fn((_text: string) => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const save = vi.fn((_item: unknown, index: number) => <button type="button" aria-label="Save" data-page={index} />);
    render(<RemixAnswer items={THREE} hookOf={empty} save={save} />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Copy hook" }));
    expect(writeText).toHaveBeenCalledWith(THREE[1]!.props.adaptedHook);
    expect(save).toHaveBeenLastCalledWith(THREE[1], 1);
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute("data-page", "1");
  });

  it("'Script it' and the slot follow the current page", () => {
    const onScript = vi.fn();
    const hookOf = vi.fn(() => ({ state: { kind: "empty" } as GaugeState }));
    render(<RemixAnswer items={THREE} hookOf={hookOf} onScript={onScript} />);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(hookOf).toHaveBeenLastCalledWith(THREE[1]!.props.adaptedHook);
    expect(screen.getByRole("button", { name: /^Test the hook: Nobody tells you/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Script it/ }));
    expect(onScript).toHaveBeenCalledWith(THREE[1]!.props.adaptedHook);
  });

  it("under ten the multiplier keeps one decimal; from ten it is whole; views from 100K drop theirs", () => {
    const item = (multiplier: number, views: number) => remix("A hook", { proof: proof({ handle: "x", multiplier, baselineLabel: "their average", views }) });
    const { rerender } = render(<RemixAnswer items={[item(5.24, 21000)]} hookOf={empty} />);
    expect(statsLine("5.2× their average · 21K views")).toBeInTheDocument();
    rerender(<RemixAnswer items={[item(40.2, 849100)]} hookOf={empty} />);
    expect(statsLine("40× their average · 849K views")).toBeInTheDocument();
    rerender(<RemixAnswer items={[item(9.96, 1_540_000)]} hookOf={empty} />);
    expect(statsLine("10× their average · 1.5M views")).toBeInTheDocument();
    rerender(<RemixAnswer items={[item(12, 99_940)]} hookOf={empty} />);
    expect(statsLine("12× their average · 99.9K views")).toBeInTheDocument();
  });

  it("the pager says what it pages, in words, and follows the page; the words are hidden from a screen reader (the section is named)", () => {
    const { container } = render(<RemixAnswer items={THREE} hookOf={empty} />);
    const label = () => container.querySelector('[data-part="pager-label"]')!;
    expect(label()).toHaveTextContent("Remix 1 of 3");
    expect(label()).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector('[data-part="dot"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(label()).toHaveTextContent("Remix 2 of 3");
    expect(screen.getByRole("region", { name: "Remix 2 of 3" })).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(<RemixAnswer items={THREE} hookOf={empty} onScript={() => {}} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

// Thread feel §4.3: inside a landing the source (with its format), the headline, the slot and the button
// come in in that order; the header is there at once.
describe("RemixAnswer — its places in a landing", () => {
  const iOf = (el: Element | null) => (el as HTMLElement | null)?.style.getPropertyValue("--i") ?? null;
  const headline = () => screen.getByText(/fake a \$10M camera move/);

  it("source 0 (its format with it), headline 1, slot 2, button 3; the header takes no place", () => {
    const { container } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} onScript={() => {}} />);
    expect(container.querySelector('[data-answer="card"]')).not.toHaveClass("land");
    expect(screen.getByRole("button", { name: "Copy hook" }).closest(".land")).toBeNull();
    expect(iOf(strip().closest(".land"))).toBe("0");
    expect(formatLine()!.closest(".land")).toBe(strip().closest(".land"));
    expect(iOf(headline().closest(".land"))).toBe("1");
    expect(iOf(screen.getByRole("button", { name: /^Test the hook: / }).closest(".land"))).toBe("2");
    expect(iOf(screen.getByRole("button", { name: /^Script it/ }).closest(".land"))).toBe("3");
  });

  it("a cover-only row takes the source's place too", () => {
    const { container } = render(<RemixAnswer items={[REMIX_COVER_ONLY]} hookOf={empty} onScript={() => {}} />);
    expect(iOf(container.querySelector('[data-part="cover"]')!.closest(".land"))).toBe("0");
    expect(iOf(screen.getByRole("button", { name: /^Script it/ }).closest(".land"))).toBe("3");
  });

  it("without a source the rest move up, and the format lands with the slot", () => {
    const { unmount } = render(<RemixAnswer items={[remix("A hook with nothing borrowed", { formatBorrowed: "" })]} hookOf={empty} onScript={() => {}} />);
    expect(iOf(screen.getByText(/A hook with nothing borrowed/).closest(".land"))).toBe("0");
    expect(iOf(screen.getByRole("button", { name: /^Test the hook: / }).closest(".land"))).toBe("1");
    expect(iOf(screen.getByRole("button", { name: /^Script it/ }).closest(".land"))).toBe("2");
    unmount();
    render(<RemixAnswer items={[remix("A hook with a format")]} hookOf={empty} onScript={() => {}} />);
    expect(iOf(formatLine()!.closest(".land"))).toBe("1");
    expect(iOf(screen.getByRole("button", { name: /^Script it/ }).closest(".land"))).toBe("2");
  });

  it("the slot's place is one element whether the hook is simulated or not, so its number is not landed again", () => {
    const { rerender } = render(<RemixAnswer items={[REMIX_CAMERA]} hookOf={empty} />);
    const place = screen.getByRole("button", { name: /^Test the hook: / }).closest(".land");
    rerender(<RemixAnswer items={[REMIX_CAMERA]} hookOf={() => ({ state: { kind: "done", value: 52 }, href: "/dev/answers?state=p7" })} />);
    expect(screen.getByRole("link", { name: /^52% would stop to watch: open the result for / }).closest(".land")).toBe(place);
  });

  it("several remixes: the pager after the button", () => {
    render(<RemixAnswer items={THREE} hookOf={empty} onScript={() => {}} />);
    expect(iOf(screen.getByRole("button", { name: /^Script it/ }).closest(".land"))).toBe("3");
    expect(iOf(screen.getByRole("button", { name: "Next" }).closest(".land"))).toBe("4");
  });
});

// Thread depth, second part §4: "How to film it" on a remix. Real Radix layers; the read is handed in
// (`loadBeats`), so a test answers it when it wants to.
describe("RemixAnswer — How to film it", () => {
  const filmButton = () => screen.queryByRole("button", { name: "How to film it" });
  const scriptIt = () => screen.getByRole("button", { name: /^Script it/ });
  const dialog = () => screen.findByRole("dialog", { name: "How to film it" });
  const kinds = (d: HTMLElement) =>
    [...d.querySelectorAll<HTMLElement>("[data-sheet^='film-'], [data-part='film-ghost']")].map((r) => r.getAttribute("data-sheet") ?? "ghost");
  const beatNames = (d: HTMLElement) => [...d.querySelectorAll('[data-sheet="film-remix-beat"] h4')].map((h) => h.textContent);
  /** The first beat's "Yours". */
  const firstYours = (d: HTMLElement) => d.querySelector('[data-sheet="film-remix-beat"] [data-fact="yours"]');
  const close = async (d: HTMLElement) => {
    fireEvent.keyDown(d, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  };

  function deferred() {
    let resolve!: (value: unknown) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<unknown>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  const card = (
    items: Parameters<typeof RemixAnswer>[0]["items"],
    loadBeats: (blueprintId: string) => Promise<unknown> = vi.fn(() => Promise.resolve<unknown>(BLUEPRINT_ANSWER)),
  ) => {
    render(<RemixAnswer items={items} hookOf={empty} onScript={() => {}} loadBeats={loadBeats} />);
    return loadBeats;
  };

  it.each([
    ["a decode and a plan", REMIX_FILMED],
    ["a decode only", REMIX_DECODED],
    ["a plan only", remix("x", { production: REMIX_FILMED.props.production })],
  ])("with %s: the button, named and marked as the script card's", (_, block) => {
    card([block]);
    const button = filmButton()!;
    expect(button).toHaveTextContent(/^How to film it$/);
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it("with neither a decode nor a plan (a blueprint alone counts for nothing): no button, 'Script it' alone", () => {
    card([REMIX_CAMERA]);
    expect(filmButton()).toBeNull();
    cleanup();
    card([remix("x", { blueprintId: "bp-fixture-01" })]);
    expect(filmButton()).toBeNull();
    expect(scriptIt().parentElement!.children).toHaveLength(1);
  });

  it("sits with 'Script it' as the script card's sits with 'Add your take', and lands with it", () => {
    card([REMIX_FILMED]);
    const button = filmButton()!;
    const row = button.parentElement!;
    expect([...row.children]).toEqual([scriptIt(), button]);
    // One row at every size since the 2026-12-10 redesign (the primary is its words' width on a phone too).
    expect(row.className.split(/\s+/).sort()).toEqual(["flex", "flex-wrap", "gap-2", "items-center"]);
    expect(button).toHaveClass("h-10", "px-3.5", "shrink-0");
    expect(button.closest(".land")).toBe(scriptIt().closest(".land"));
    expect(button.closest<HTMLElement>(".land")!.style.getPropertyValue("--i")).toBe("3");
    expect(row.parentElement).toHaveClass("mt-3", "md:mt-4");
  });

  it("says whether its sheet is open; closing it hands the focus back to it", async () => {
    card([REMIX_FILMED]);
    const button = filmButton()!;
    fireEvent.click(button);
    const d = await dialog();
    expect(button).toHaveAttribute("aria-expanded", "true");
    await close(d);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(document.activeElement).toBe(button);
  });

  it("the sheet carries the card's original: 'Why the original worked' opens on its strip", async () => {
    card([REMIX_FILMED]);
    fireEvent.click(filmButton()!);
    const d = await dialog();
    const why = d.querySelector<HTMLElement>('[data-sheet="film-why"]')!;
    expect(within(why).getByRole("button", { name: "Built on @creator_one" })).toBeInTheDocument();
    cleanup();
    // No receipt on the card: none in the sheet.
    card([REMIX_DECODED]);
    fireEvent.click(filmButton()!);
    expect(within((await dialog()).querySelector<HTMLElement>('[data-sheet="film-why"]')!).queryByRole("button", { name: /^Built on/ })).toBeNull();
  });

  it("a read with the original's words and stills: their line beside yours, the still in its tile", async () => {
    card([REMIX_FILMED], vi.fn(() => Promise.resolve<unknown>(BLUEPRINT_ANSWER_SAID)));
    fireEvent.click(filmButton()!);
    const d = await dialog();
    await waitFor(() => expect(beatNames(d)).toEqual(["Hook", "Setup", "Turn", "Close"]));
    const hook = d.querySelector('[data-sheet="film-remix-beat"]')!;
    expect(hook.querySelector('[data-fact="theirs"]')).toHaveTextContent("“Jake, if you scroll past this, I’m eating your leftover pizza.”");
    expect(hook.querySelector('[data-fact="yours"]')).toHaveTextContent("“Sam, if you skip this, I’m eating your last ramen.”");
    expect(hook.querySelector('[data-part="beat-frame"] img')).toHaveAttribute("src", "/frames/bp-fixture-01/0.jpg");
  });

  it("a page without a blueprint: the sheet is why and the plan, and nothing is read", async () => {
    const loadBeats = card([REMIX_DECODED]);
    fireEvent.click(filmButton()!);
    const d = await dialog();
    expect(kinds(d)).toEqual(["film-why"]);
    expect(loadBeats).not.toHaveBeenCalled();
  });

  it("with one: read once, on the first open, with its id; ghost rows and busy while it runs; the beats after; a second open reads nothing", async () => {
    const read = deferred();
    const loadBeats = vi.fn(() => read.promise);
    card([REMIX_FILMED], loadBeats);
    expect(loadBeats).not.toHaveBeenCalled();
    fireEvent.click(filmButton()!);
    let d = await dialog();
    expect(loadBeats).toHaveBeenCalledTimes(1);
    expect(loadBeats).toHaveBeenCalledWith("bp-fixture-01");
    expect(kinds(d)).toEqual(["film-why", "film-beats", "ghost", "ghost", "film-plan"]);
    expect(d.querySelector('[data-sheet="film-why"]')!.parentElement).toHaveAttribute("aria-busy", "true");

    await act(async () => read.resolve(BLUEPRINT_ANSWER));
    expect(beatNames(d)).toEqual(["Hook", "Setup", "Turn", "Close"]);
    expect(d.querySelector("[aria-busy]")).toBeNull();

    await close(d);
    fireEvent.click(filmButton()!);
    d = await dialog();
    expect(beatNames(d)).toEqual(["Hook", "Setup", "Turn", "Close"]);
    expect(loadBeats).toHaveBeenCalledTimes(1);
  });

  it("the variant: blueprintVariant 1 is the second script; absent is the first", async () => {
    card([{ ...REMIX_FILMED, props: { ...REMIX_FILMED.props, blueprintVariant: undefined } }]);
    fireEvent.click(filmButton()!);
    const d = await dialog();
    await waitFor(() => expect(beatNames(d)).toEqual(["Hook", "Setup"]));
    expect(firstYours(d)).toHaveTextContent("“Variant zero opens here.”");
  });

  it.each<[string, () => Promise<unknown>]>([
    ["a timing that could not be read", () => Promise.resolve({ ...BLUEPRINT_ANSWER, blueprint: { ...BLUEPRINT_ANSWER.blueprint, from_fixed_buckets: true } })],
    ["an empty variant", () => Promise.resolve({ ...BLUEPRINT_ANSWER, script: [[], []] })],
    ["a read that fails", () => Promise.reject(new Error("offline"))],
    ["an answer that is not an object", () => Promise.resolve("Not found")],
    ["a reader that throws at once", () => {
      throw new Error("no network");
    }],
  ])("%s: no beat rows, no message, nothing thrown, the rest of the sheet intact", async (_, read) => {
    card([REMIX_FILMED], vi.fn(read));
    fireEvent.click(filmButton()!);
    const d = await dialog();
    await waitFor(() => expect(d.querySelector("[aria-busy]")).toBeNull());
    expect(kinds(d)).toEqual(["film-why", "film-plan"]);
  });

  it("page 2 of a run: its button, its sheet and its read", async () => {
    const second = remix("Page two's hook", {
      sourceDecode: { ...REMIX_FILMED.props.sourceDecode!, hookPattern: "Page two opens on the receipt." },
      blueprintId: "bp-fixture-02",
      blueprintVariant: 0,
    });
    const loadBeats = card([REMIX_FILMED, second]);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(filmButton()!);
    const d = await dialog();
    expect(loadBeats).toHaveBeenCalledTimes(1);
    expect(loadBeats).toHaveBeenCalledWith("bp-fixture-02");
    expect(d.querySelector('[data-sheet="film-why"] p')).toHaveTextContent("Page two opens on the receipt.");
    await waitFor(() => expect(beatNames(d)).toEqual(["Hook", "Setup"]));
    // Its own plan: none.
    expect(d.querySelectorAll('[data-sheet="film-plan"]')).toHaveLength(0);
  });

  // Fix round 2 (review I1): this test must fail when the guard that drops a late answer is removed
  // (`if (!mounted.current) return` in `RemixFoot`). Without it the late answer would be kept for page
  // 1, its sheet would show those rows and would not read again. The same guard is the only one for an
  // unmount, which leaves nothing to observe (the card's memory goes with it), so that case has no test
  // of its own.
  it("an answer that comes after the page changed is dropped: back on page 1 the sheet reads again and shows only that read", async () => {
    const late = deferred();
    const again = { ...BLUEPRINT_ANSWER, script: [[], [{ index: 0, spoken: "The second read's hook.", on_screen_text: "", shot: "" }]] };
    const loadBeats = vi
      .fn<(id: string) => Promise<unknown>>()
      .mockImplementationOnce(() => late.promise)
      .mockImplementation((id) => Promise.resolve(id === "bp-fixture-01" ? again : { ...BLUEPRINT_ANSWER, script: [[], []] }));
    const second = remix("Page two's hook", { sourceDecode: REMIX_DECODED.props.sourceDecode, blueprintId: "bp-fixture-02" });
    card([REMIX_FILMED, second], loadBeats);
    fireEvent.click(filmButton()!);
    await close(await dialog());
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await act(async () => late.resolve(BLUEPRINT_ANSWER));

    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    fireEvent.click(filmButton()!);
    const d = await dialog();
    expect(loadBeats).toHaveBeenCalledTimes(2);
    expect(loadBeats).toHaveBeenLastCalledWith("bp-fixture-01");
    await waitFor(() => expect(d.querySelector("[aria-busy]")).toBeNull());
    expect(beatNames(d)).toEqual(["Hook"]);
    expect(firstYours(d)).toHaveTextContent("“The second read's hook.”");
  });

  // Fix round 2 (review M1).
  it("open, close and open again while the read runs: one read, and the second open still shows the ghosts", async () => {
    const read = deferred();
    const loadBeats = vi.fn(() => read.promise);
    card([REMIX_FILMED], loadBeats);
    fireEvent.click(filmButton()!);
    await close(await dialog());
    fireEvent.click(filmButton()!);
    const d = await dialog();
    expect(loadBeats).toHaveBeenCalledTimes(1);
    expect(d.querySelectorAll('[data-part="film-ghost"]')).toHaveLength(2);
    await act(async () => read.resolve(BLUEPRINT_ANSWER));
    expect(beatNames(d)).toEqual(["Hook", "Setup", "Turn", "Close"]);
  });

  it("back on a page whose read has answered: no second read, its rows at once", async () => {
    const second = remix("Page two's hook", { sourceDecode: REMIX_DECODED.props.sourceDecode, blueprintId: "bp-fixture-02" });
    const loadBeats = card([REMIX_FILMED, second]);
    fireEvent.click(filmButton()!);
    let d = await dialog();
    await waitFor(() => expect(beatNames(d)).toEqual(["Hook", "Setup", "Turn", "Close"]));
    await close(d);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    fireEvent.click(filmButton()!);
    d = await dialog();
    expect(beatNames(d)).toEqual(["Hook", "Setup", "Turn", "Close"]);
    expect(d.querySelectorAll('[data-part="film-ghost"]')).toHaveLength(0);
    expect(loadBeats).toHaveBeenCalledTimes(1);
  });

  // Fix round 2 (review M5): what a read found is kept for its blueprint and variant, not for a place in the pager.
  it("a page replaced in place by another remix: its own read, not the rows of the one before", async () => {
    const loadBeats = vi.fn((id: string) => Promise.resolve(id === "bp-fixture-01" ? BLUEPRINT_ANSWER : { ...BLUEPRINT_ANSWER, script: [[{ index: 0, spoken: "The new remix's hook.", on_screen_text: "", shot: "" }]] }));
    const { rerender } = render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} loadBeats={loadBeats} />);
    fireEvent.click(filmButton()!);
    let d = await dialog();
    await waitFor(() => expect(beatNames(d)).toEqual(["Hook", "Setup", "Turn", "Close"]));
    await close(d);
    const other = remix("Another hook", { sourceDecode: REMIX_DECODED.props.sourceDecode, blueprintId: "bp-fixture-03" });
    rerender(<RemixAnswer items={[other]} hookOf={empty} loadBeats={loadBeats} />);
    fireEvent.click(filmButton()!);
    d = await dialog();
    expect(loadBeats).toHaveBeenLastCalledWith("bp-fixture-03");
    await waitFor(() => expect(beatNames(d)).toEqual(["Hook"]));
    expect(firstYours(d)).toHaveTextContent("“The new remix's hook.”");
  });

  // Fix round 2 (review M6, the spec's new wording): a read that failed is tried again on the next open;
  // one that answered, with beats or without, is not.
  it("a read that failed is tried again the next time the sheet opens, and its rows show then", async () => {
    const loadBeats = vi
      .fn<(id: string) => Promise<unknown>>()
      .mockImplementationOnce(() => Promise.reject(new Error("offline")))
      .mockImplementation(() => Promise.resolve(BLUEPRINT_ANSWER));
    card([REMIX_FILMED], loadBeats);
    fireEvent.click(filmButton()!);
    let d = await dialog();
    await waitFor(() => expect(d.querySelector("[aria-busy]")).toBeNull());
    expect(beatNames(d)).toEqual([]);
    await close(d);
    fireEvent.click(filmButton()!);
    d = await dialog();
    expect(loadBeats).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(beatNames(d)).toEqual(["Hook", "Setup", "Turn", "Close"]));
  });

  it("a reader that throws at once is a failed read too: tried again on the next open", async () => {
    const loadBeats = vi
      .fn<(id: string) => Promise<unknown>>()
      .mockImplementationOnce(() => {
        throw new Error("no network");
      })
      .mockImplementation(() => Promise.resolve(BLUEPRINT_ANSWER));
    card([REMIX_FILMED], loadBeats);
    fireEvent.click(filmButton()!);
    await close(await dialog());
    fireEvent.click(filmButton()!);
    const d = await dialog();
    expect(loadBeats).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(beatNames(d)).toEqual(["Hook", "Setup", "Turn", "Close"]));
  });

  it.each<[string, unknown]>([
    ["with no beats for its variant", { ...BLUEPRINT_ANSWER, script: [[], []] }],
    ["with a timing that could not be read", { ...BLUEPRINT_ANSWER, blueprint: { ...BLUEPRINT_ANSWER.blueprint, from_fixed_buckets: true } }],
    ["with something that is not an answer", "Not found"],
  ])("a read that answered %s is not tried again", async (_, answer) => {
    const loadBeats = vi.fn(() => Promise.resolve(answer));
    card([REMIX_FILMED], loadBeats);
    fireEvent.click(filmButton()!);
    let d = await dialog();
    await waitFor(() => expect(d.querySelector("[aria-busy]")).toBeNull());
    await close(d);
    fireEvent.click(filmButton()!);
    d = await dialog();
    expect(d.querySelectorAll('[data-part="film-ghost"]')).toHaveLength(0);
    expect(beatNames(d)).toEqual([]);
    expect(loadBeats).toHaveBeenCalledTimes(1);
  });

  it("has no axe violations with the button", async () => {
    const { container } = render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} onScript={() => {}} loadBeats={() => Promise.resolve(BLUEPRINT_ANSWER)} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

// Remix page plan, Task 7 (spec 2026-12-11 §1; controller's addendum): with the remix page on, a remix that has
// its blueprint is a pointer to its page (`/remix/<blueprintId>?v=<n>`); everything else is today's card.
describe("RemixAnswer — the pointer to its page", () => {
  /** A run's three versions on one blueprint, as a run writes them; the first carries no variant (read as 0). */
  const RUN = THREE.map((t, i) => ({ ...t, props: { ...t.props, blueprintId: "bp-run-0001", ...(i > 0 ? { blueprintVariant: i } : {}) } }));
  /** The pointer's Open, by its name's visible word ("Open remix of @handle"). */
  const open = () => screen.getByRole("link", { name: /^Open\b/ });
  const scriptIt = () => screen.getByRole("button", { name: "Script it" });
  /** What a card offers and says: its controls by role and name, in order, and its text. */
  const outline = (container: HTMLElement) => ({
    controls: [...container.querySelectorAll<HTMLElement>("button, a[href], [role]")].map(
      (el) => `${el.getAttribute("role") ?? (el.tagName === "A" ? "link" : "button")}: ${el.getAttribute("aria-label") ?? el.textContent?.trim() ?? ""}`,
    ),
    text: container.textContent,
  });

  it("the flag off: a remix with its blueprint is today's card, its test, Script it as the primary and How to film it", () => {
    const { container } = render(
      <RemixAnswer items={[REMIX_FILMED]} hookOf={empty} onScript={() => {}} save={() => <button type="button" aria-label="Save" />} remixPage={false} />,
    );
    expect(screen.queryByRole("link", { name: /^Open\b/ })).toBeNull();
    expect(scriptIt()).toHaveClass("bg-action");
    expect(screen.getByRole("button", { name: "How to film it" })).toBeInTheDocument();
    expect(outline(container)).toMatchInlineSnapshot(`
      {
        "controls": [
          "button: Copy hook",
          "status: ",
          "button: Save",
          "button: Built on @creator_one",
          "button: Test the hook: Sam, if you skip this meal prep, I’m eating your last ramen",
          "button: Script it",
          "button: How to film it",
        ],
        "text": "Remix@creator_one · 854K viewsFormat: A dare, then The reveal, then The recipe“Sam, if you skip this meal prep, I’m eating your last ramen”Test the hookScript itHow to film it",
      }
    `);
  });

  it("the flag off, several remixes on one blueprint: today's card with its pager", () => {
    const { container } = render(<RemixAnswer items={RUN} hookOf={empty} onScript={() => {}} remixPage={false} />);
    expect(screen.queryByRole("link", { name: /^Open\b/ })).toBeNull();
    expect(outline(container)).toMatchInlineSnapshot(`
      {
        "controls": [
          "button: Copy hook",
          "status: ",
          "button: Built on @dij.arc",
          "button: Test the hook: The $5 lunch that got me through finals",
          "button: Script it",
          "button: Previous",
          "button: Next",
        ],
        "text": "Remix@dij.arc · 21K viewsFormat: Talking head, then Demo, then Payoff“The $5 lunch that got me through finals”Test the hookScript itRemix 1 of 3",
      }
    `);
  });

  it("without the prop the card follows the remix page's switch (off here, mocked above: today's card)", () => {
    render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} onScript={() => {}} />);
    expect(screen.queryByRole("link", { name: /^Open\b/ }) !== null).toBe(REMIX_PAGE_ENABLED);
    expect(screen.queryByRole("button", { name: "How to film it" }) !== null).toBe(!REMIX_PAGE_ENABLED);
  });

  it.each([
    ["no blueprint, a receipt", REMIX_CAMERA],
    ["no blueprint, a decode", REMIX_DECODED],
    ["no blueprint, a cover only", REMIX_COVER_ONLY],
  ])("the flag on and %s: exactly today's card", (_, block) => {
    const off = render(<RemixAnswer items={[block]} hookOf={empty} onScript={() => {}} remixPage={false} />);
    const before = off.container.innerHTML;
    off.unmount();
    const { container } = render(<RemixAnswer items={[block]} hookOf={empty} onScript={() => {}} remixPage />);
    // The ids React makes differ from one render to the next; nothing else may.
    const plain = (html: string) => html.replace(/ (id|aria-describedby|aria-labelledby|aria-controls)="[^"]*"/g, "");
    expect(plain(container.innerHTML)).toBe(plain(before));
    expect(screen.queryByRole("link", { name: /^Open\b/ })).toBeNull();
    expect(scriptIt()).toHaveClass("bg-action");
  });

  it("the flag on: 'Remix of @handle' heads it; the original's still, its views once, this version's line; Open, then Script it", () => {
    const onScript = vi.fn();
    const { container } = render(
      <RemixAnswer items={[REMIX_FILMED]} hookOf={empty} onScript={onScript} save={() => <button type="button" aria-label="Save" />} remixPage />,
    );
    const header = document.querySelector<HTMLElement>('[data-part="hook-actions"]')!.parentElement!.parentElement!;
    expect(header.firstElementChild).toHaveTextContent(/^Remix of @creator_one$/);
    expect(container.querySelector('[data-part="cover"] img')).toHaveAttribute("src", "/covers/c8.jpg");
    expect(screen.getAllByText(/views/)).toHaveLength(1);
    expect(screen.getByText("854K views")).toBeInTheDocument();
    expect(screen.getByText("“Sam, if you skip this meal prep, I’m eating your last ramen”")).toBeInTheDocument();
    // Open: a real link (a modifier opens it in a new tab), in the ink, first.
    expect(open().tagName).toBe("A");
    expect(open()).toHaveAttribute("href", "/remix/bp-fixture-01?v=1");
    expect(open()).toHaveClass("bg-action");
    expect(open()).toHaveTextContent(/^Open$/);
    expect(scriptIt()).not.toHaveClass("bg-action");
    expect(open().compareDocumentPosition(scriptIt()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(scriptIt());
    expect(onScript).toHaveBeenCalledWith(REMIX_FILMED.props.adaptedHook);
    // Copy hook and the page's Save stay in the header.
    expect(within(header).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Copy hook", "Save"]);
  });

  // Fix round 1 (owner rule: no arrows in buttons): the expand glyph's two diagonal arrows are gone from Open.
  it("Open's icon is the video page's mark, no arrows: VideoIcon at Script it's size and stroke, never Expand", () => {
    render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} onScript={() => {}} remixPage />);
    const iconOf = (el: Element) => el.querySelector('[data-part="action-icon"] svg')!;
    const video = render(<VideoIcon size={20} />).container.querySelector("svg")!;
    const expand = render(<ExpandIcon size={20} />).container.querySelector("svg")!;
    expect(iconOf(open()).innerHTML).toBe(video.innerHTML);
    expect(iconOf(open()).innerHTML).not.toBe(expand.innerHTML);
    expect(iconOf(open()).innerHTML).not.toBe(iconOf(scriptIt()).innerHTML);
    for (const attr of ["width", "height", "stroke-width"]) expect(iconOf(open()).getAttribute(attr)).toBe(iconOf(scriptIt()).getAttribute(attr));
  });

  // Fix round 1 (review M5): a screen reader's list of links says which remix each Open opens; the visible word
  // stays "Open" and starts the name (label in name).
  it("Open is named for the remix it opens: 'Open remix of @handle', 'Open remix' with no receipt; it shows 'Open'", () => {
    const { unmount } = render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} remixPage />);
    expect(screen.getByRole("link", { name: "Open remix of @creator_one" })).toHaveTextContent(/^Open$/);
    unmount();
    render(<RemixAnswer items={[remix("Plain", { blueprintId: "bp-plain-01" })]} hookOf={empty} remixPage />);
    expect(screen.getByRole("link", { name: "Open remix" })).toHaveTextContent(/^Open$/);
  });

  it("the flag on: no How to film it, no strip, no format, nothing that opens a sheet, a panel or a dialog", () => {
    const { container } = render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} onScript={() => {}} remixPage />);
    expect(screen.queryByRole("button", { name: "How to film it" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Built on/ })).toBeNull();
    expect(container.querySelector('[data-part="format"]')).toBeNull();
    expect(container.querySelector("[aria-haspopup]")).toBeNull();
    expect(screen.getAllByRole("link")).toEqual([open()]);
    expect(screen.queryByText(/[→›—]/)).toBeNull();
  });

  it("the views alone, never the multiple", () => {
    render(<RemixAnswer items={[{ ...REMIX_CAMERA, props: { ...REMIX_CAMERA.props, blueprintId: "bp-camera-01" } }]} hookOf={empty} remixPage />);
    expect(screen.getByText("154K views")).toBeInTheDocument();
    expect(screen.queryByText(/×/)).toBeNull();
    expect(open()).toHaveAttribute("href", "/remix/bp-camera-01?v=0");
  });

  it("no receipt: 'Remix' heads it and no views; a cover of its own is the still; without one no still", () => {
    const { container, unmount } = render(
      <RemixAnswer items={[{ ...REMIX_COVER_ONLY, props: { ...REMIX_COVER_ONLY.props, blueprintId: "bp-cover-01" } }]} hookOf={empty} remixPage />,
    );
    const header = document.querySelector<HTMLElement>('[data-part="hook-actions"]')!.parentElement!.parentElement!;
    expect(header.firstElementChild).toHaveTextContent(/^Remix$/);
    expect(screen.queryByText(/views/)).toBeNull();
    expect(container.querySelector('[data-part="cover"] img')).toHaveAttribute("src", "/covers/c9.jpg");
    expect(open()).toHaveAttribute("href", "/remix/bp-cover-01?v=0");
    unmount();
    const bare = render(<RemixAnswer items={[remix("Plain", { blueprintId: "bp-plain-01" })]} hookOf={empty} remixPage />);
    expect(bare.container.querySelector('[data-part="cover"]')).toBeNull();
    expect(screen.getByText("“Plain”")).toBeInTheDocument();
    expect(open()).toHaveAttribute("href", "/remix/bp-plain-01?v=0");
  });

  it("the still is the source row's: a cover that fails leaves its plain tile", () => {
    const { container } = render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} remixPage />);
    fireEvent.error(container.querySelector('[data-part="cover"] img')!);
    expect(container.querySelector('[data-part="cover"] img')).toBeNull();
    expect(container.querySelector('[data-part="cover"]')).toBeInTheDocument();
  });

  it("the pager stays: each page's Open carries its version, Script it its hook, Copy hook and Save follow", () => {
    const onScript = vi.fn();
    const save = vi.fn((_item: unknown, index: number) => <button type="button" aria-label="Save" data-page={index} />);
    render(<RemixAnswer items={RUN} hookOf={empty} onScript={onScript} save={save} remixPage />);
    const hrefs: (string | null)[] = [];
    const names: string[] = [];
    for (let page = 0; page < 3; page++) {
      expect(screen.getByRole("region", { name: `Remix ${page + 1} of 3` })).toBeInTheDocument();
      hrefs.push(open().getAttribute("href"));
      names.push(open().getAttribute("aria-label") ?? "");
      fireEvent.click(scriptIt());
      expect(onScript).toHaveBeenLastCalledWith(RUN[page]!.props.adaptedHook);
      expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute("data-page", String(page));
      if (page < 2) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    }
    expect(hrefs).toEqual(["/remix/bp-run-0001?v=0", "/remix/bp-run-0001?v=1", "/remix/bp-run-0001?v=2"]);
    expect(names).toEqual(["Open remix of @dij.arc", "Open remix of @nia.tests", "Open remix of @lacapture"]);
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(open()).toHaveAttribute("href", "/remix/bp-run-0001?v=1");
  });

  it("without Script it given, Script it is drawn disabled; Open still opens", () => {
    render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} remixPage />);
    expect(scriptIt()).toBeDisabled();
    expect(open()).toHaveAttribute("href", "/remix/bp-fixture-01?v=1");
  });

  it("its places in a landing: the still and the line 0, the slot 1, the actions 2, the pager 3; the header takes none", () => {
    const iOf = (el: Element | null) => (el as HTMLElement | null)?.style.getPropertyValue("--i") ?? null;
    const { unmount } = render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} onScript={() => {}} remixPage />);
    expect(screen.getByRole("button", { name: "Copy hook" }).closest(".land")).toBeNull();
    expect(iOf(screen.getByText(/I’m eating your last ramen/).closest(".land"))).toBe("0");
    expect(iOf(document.querySelector('[data-part="cover"]')!.closest(".land"))).toBe("0");
    expect(iOf(screen.getByRole("button", { name: /^Test the hook: / }).closest(".land"))).toBe("1");
    expect(iOf(open().closest(".land"))).toBe("2");
    expect(scriptIt().closest(".land")).toBe(open().closest(".land"));
    unmount();
    render(<RemixAnswer items={RUN} hookOf={empty} onScript={() => {}} remixPage />);
    expect(iOf(screen.getByRole("button", { name: "Next" }).closest(".land"))).toBe("3");
  });

  it("remixLands: the pointer's last place for the thread's chips; today's card keeps its own", () => {
    expect(remixLands(REMIX_FILMED, false, true).last).toBe(2);
    expect(remixLands(REMIX_FILMED, true, true).last).toBe(3);
    expect(remixLands(REMIX_FILMED, false, false).last).toBe(3);
    expect(remixLands(REMIX_FILMED, true, false).last).toBe(4);
    // No blueprint: today's card whatever the switch.
    expect(remixLands(REMIX_CAMERA, false, true).last).toBe(3);
    // Without the switch given, the build's.
    expect(remixLands(REMIX_FILMED, false).last).toBe(REMIX_PAGE_ENABLED ? 2 : 3);
  });

  it("has no axe violations, one version and three, waiting and tested", async () => {
    const one = render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} onScript={() => {}} remixPage />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(one.container)).toHaveNoViolations();
    one.unmount();
    const three = render(<RemixAnswer items={RUN} hookOf={empty} onScript={() => {}} remixPage />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(three.container)).toHaveNoViolations();
    three.unmount();
    const busy = render(
      <RemixAnswer items={[REMIX_FILMED]} hookOf={() => ({ state: { kind: "done", value: 41 }, href: "/simulation/hook/t/k" })} onScript={() => {}} remixPage busy />,
    );
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(busy.container)).toHaveNoViolations();
  });

  // Polish round 1 (owner 2026-12-11 eve): the hook's test is back on the pointer, under its line, exactly
  // today's slot (`HookTest`, fed by the same `hookOf`).
  describe("its hook's test", () => {
    const HOOK = REMIX_FILMED.props.adaptedHook;
    const slot = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-part="hook-test"]')!;

    it("'Test the hook' under the line, before the actions, in today's box; a tap tests this hook", () => {
      const onSimulate = vi.fn();
      const hookOf = vi.fn((_text: string) => ({ state: { kind: "empty" } as GaugeState, onSimulate }));
      const today = render(<RemixAnswer items={[REMIX_FILMED]} hookOf={hookOf} onScript={() => {}} remixPage={false} />);
      const todaysBox = slot(today.container).className;
      today.unmount();
      hookOf.mockClear();

      const { container } = render(<RemixAnswer items={[REMIX_FILMED]} hookOf={hookOf} onScript={() => {}} remixPage />);
      expect(hookOf).toHaveBeenCalledWith(HOOK);
      expect(slot(container).className).toBe(todaysBox);
      const pill = within(slot(container)).getByRole("button", { name: `Test the hook: ${HOOK}` });
      expect(pill).toHaveTextContent(/^Test the hook$/);
      const line = screen.getByText(`“${HOOK}”`);
      expect(line.compareDocumentPosition(slot(container)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(slot(container).compareDocumentPosition(open()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // The actions row stays: Open (the ink), then Script it.
      expect(open()).toHaveClass("bg-action");
      expect(open().compareDocumentPosition(scriptIt()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      fireEvent.click(pill);
      expect(onSimulate).toHaveBeenCalledTimes(1);
      // Its one polite region, as today's card.
      expect(container.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
      expect(container.querySelector('[data-part="hook-news"]')).toBeEmptyDOMElement();
    });

    it("a tested hook: ONE link to its result, named number first, as today's card; no page yet: the chip, no link", () => {
      const { container, rerender } = render(
        <RemixAnswer items={[REMIX_FILMED]} hookOf={() => ({ state: { kind: "done", value: 41 }, href: "/simulation/hook/t/k" })} remixPage />,
      );
      const link = within(slot(container)).getByRole("link", { name: `41% would stop to watch: open the result for ${HOOK}` });
      expect(link).toHaveAttribute("href", "/simulation/hook/t/k");
      expect(screen.queryByRole("button", { name: /^Test the hook/ })).toBeNull();
      expect(screen.getAllByRole("link")).toEqual([link, open()]);
      rerender(<RemixAnswer items={[REMIX_FILMED]} hookOf={() => ({ state: { kind: "done", value: 41 }, href: null })} remixPage />);
      expect(within(slot(container)).getByRole("img", { name: "41% would stop to watch" })).toBeInTheDocument();
      expect(within(slot(container)).queryByRole("link")).toBeNull();
    });

    it("a failed test: 'Couldn't test' before the pill, as today's card", () => {
      const { container } = render(
        <RemixAnswer items={[REMIX_FILMED]} hookOf={() => ({ state: { kind: "empty" }, failed: true, onSimulate: () => {} })} remixPage />,
      );
      expect(within(slot(container)).getByRole("button", { name: `Test the hook: ${HOOK}` })).toHaveAccessibleDescription("Couldn't test");
    });

    it("the pager: each page's slot tests its own hook; a flip to a page already tested says nothing", () => {
      const tested = RUN[1]!.props.adaptedHook;
      const fired: string[] = [];
      const hookOf = (text: string) => ({
        state: (text === tested ? { kind: "done", value: 52 } : { kind: "empty" }) as GaugeState,
        onSimulate: () => fired.push(text),
      });
      const { container } = render(<RemixAnswer items={RUN} hookOf={hookOf} remixPage />);
      fireEvent.click(within(slot(container)).getByRole("button", { name: `Test the hook: ${RUN[0]!.props.adaptedHook}` }));
      expect(fired).toEqual([RUN[0]!.props.adaptedHook]);
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(within(slot(container)).getByRole("img", { name: "52% would stop to watch" })).toBeInTheDocument();
      expect(container.querySelector('[data-part="hook-news"]')).toBeEmptyDOMElement();
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      fireEvent.click(within(slot(container)).getByRole("button", { name: `Test the hook: ${RUN[2]!.props.adaptedHook}` }));
      expect(fired).toEqual([RUN[0]!.props.adaptedHook, RUN[2]!.props.adaptedHook]);
    });
  });

  // Polish round 1 (final review I2): leaving the thread drops every test in it, so Open waits while one runs,
  // as the thread's result links do (owner 2026-12-08): drawn as an action with nowhere to go, disabled.
  describe("Open while a test runs in the thread (busy)", () => {
    it("busy: Open is no link but a disabled button, still 'Open' on it and named for its remix, first in the row", () => {
      render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} onScript={() => {}} remixPage busy />);
      expect(screen.queryByRole("link", { name: /^Open\b/ })).toBeNull();
      const waiting = screen.getByRole("button", { name: "Open remix of @creator_one" });
      expect(waiting.tagName).toBe("BUTTON");
      expect(waiting).toBeDisabled();
      expect(waiting).not.toHaveAttribute("href");
      expect(waiting).toHaveTextContent(/^Open$/);
      expect(waiting).toHaveClass("bg-action");
      expect(waiting.compareDocumentPosition(scriptIt()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // Script it does not leave the thread: it stays a control.
      expect(scriptIt()).toBeEnabled();
    });

    it("no receipt: 'Open remix' while it waits too", () => {
      render(<RemixAnswer items={[remix("Plain", { blueprintId: "bp-plain-01" })]} hookOf={empty} remixPage busy />);
      expect(screen.getByRole("button", { name: "Open remix" })).toBeDisabled();
    });

    it("not busy, or busy no more: the link to its page", () => {
      const { rerender } = render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} remixPage busy />);
      expect(screen.queryByRole("link", { name: /^Open\b/ })).toBeNull();
      rerender(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} remixPage busy={false} />);
      expect(open().tagName).toBe("A");
      expect(open()).toHaveAttribute("href", "/remix/bp-fixture-01?v=1");
      expect(open()).toHaveAccessibleName("Open remix of @creator_one");
      cleanup();
      render(<RemixAnswer items={[REMIX_FILMED]} hookOf={empty} remixPage />);
      expect(open()).toHaveAttribute("href", "/remix/bp-fixture-01?v=1");
    });

    it.each([
      ["the flag off", REMIX_FILMED, false],
      ["no blueprint", REMIX_CAMERA, true],
    ] as const)("%s: busy leaves today's card exactly as it is", (_, block, remixPage) => {
      const plain = (html: string) => html.replace(/ (id|aria-describedby|aria-labelledby|aria-controls)="[^"]*"/g, "");
      const idle = render(<RemixAnswer items={[block]} hookOf={empty} onScript={() => {}} remixPage={remixPage} />);
      const before = plain(idle.container.innerHTML);
      idle.unmount();
      const { container } = render(<RemixAnswer items={[block]} hookOf={empty} onScript={() => {}} remixPage={remixPage} busy />);
      expect(plain(container.innerHTML)).toBe(before);
    });
  });
});

// The proof's stats line, shared by a hook's sheet, the remix card and the composed card (`sourceStatsOf`;
// D4, owner 2026-12-08: the composed card's own `proofStats` is gone). Owner 2026-12-04: a multiple
// against the niche (the batch a video was scraped with) is never printed.
describe("sourceStatsOf, the remix card's line", () => {
  it("names the basis it can: their average, their followers", () => {
    expect(sourceStatsOf(proof({ handle: "a", multiplier: 10, views: 154_000, baselineLabel: "vs their usual views" }))).toBe("10× their average · 154K views");
    expect(sourceStatsOf(proof({ handle: "a", multiplier: 73.77, views: 3_600_000, baselineLabel: "vs followers" }))).toBe("74× their followers · 3.6M views");
  });

  it("a niche baseline: views only", () => {
    expect(sourceStatsOf(proof({ handle: "a", multiplier: 2594, views: 21_000, baselineLabel: "vs niche" }))).toBe("21K views");
  });

  it("a niche baseline and no views: nothing", () => {
    expect(sourceStatsOf(proof({ handle: "a", multiplier: 12, views: null, baselineLabel: "vs niche" }))).toBeNull();
  });
});
