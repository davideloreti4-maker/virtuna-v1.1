/** @vitest-environment happy-dom */

/**
 * ScriptAnswer — the script card (spec §4.3), rendered for real from the drawing's script
 * (`SCRIPT_AI`). Times and the total come from the beats' free-text timings through the real
 * `timingStart` / `timingEnd` / `clockLabel`; a timing that does not parse shows no time.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import type { GaugeState } from "../answer-gauge";
import { ScriptAnswer, scriptMeta, scriptText } from "../script-answer";
import { IDEA_SHEET_PROVEN, RUN_SOURCE, SCRIPT_AI, SCRIPT_FILMED, SCRIPT_ONE_SOURCE, SCRIPT_PLANNED, script } from "./fixtures/answers";

afterEach(cleanup);

const empty: GaugeState = { kind: "empty" };
const beats = () => Array.from(document.querySelectorAll<HTMLElement>('[data-part="beat"]'));

describe("ScriptAnswer", () => {
  it("header 'Script' with the total from the last beat's end; each beat its start", () => {
    render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: empty }} />);
    expect(screen.getByText("Script")).toBeInTheDocument();
    expect(screen.getByText("0:24")).toBeInTheDocument();
    const rows = beats();
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.querySelector('[data-part="time"]')?.textContent)).toEqual(["0:00", "0:03", "0:08", "0:14", "0:20"]);
    expect(rows[0]).toHaveTextContent("I fed 10 million viral videos into an AI to simulate your exact audience.");
    expect(rows[4]).toHaveTextContent("Comment “sim” and I’ll run your video next.");
  });

  it("shows no times and no total when the timings do not parse", () => {
    const block = script([
      { content: "Open on the empty fridge.", timing: "soon" },
      { content: "Then the five-dollar fix.", timing: "after that" },
    ]);
    render(<ScriptAnswer block={block} opener={{ state: empty }} />);
    expect(screen.getByText("Script")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d:\d\d/);
    expect(beats()).toHaveLength(2);
    for (const row of beats()) expect(row.querySelector('[data-part="time"]')?.textContent ?? "").toBe("");
  });

  it("a beat that parses keeps its time; no total when the last one does not", () => {
    const block = script([
      { content: "Open on the empty fridge.", timing: "0–3s" },
      { content: "Then the five-dollar fix.", timing: "the rest" },
    ]);
    render(<ScriptAnswer block={block} opener={{ state: empty }} />);
    expect(beats().map((r) => r.querySelector('[data-part="time"]')?.textContent ?? "")).toEqual(["0:00", ""]);
    expect(screen.queryByText("0:03")).toBeNull();
  });

  it("the opening's test: a labelled pill 'Test the opening', no cost shown, named after the opening, calls onSimulate", () => {
    const onSimulate = vi.fn();
    render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: empty, onSimulate }} />);
    const pill = screen.getByRole("button", { name: /^Test the opening: I fed 10 million viral videos/ });
    expect(pill).toHaveTextContent(/^Test the opening$/);
    expect(pill).not.toHaveTextContent(/credit/i);
    expect(pill).not.toHaveAccessibleDescription();
    // Under the opening beat.
    expect(beats()[0]!.contains(pill)).toBe(true);
    fireEvent.click(pill);
    expect(onSimulate).toHaveBeenCalledTimes(1);
  });

  it("the opening tested: its number as a chip and 'would stop to watch'", () => {
    render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: { kind: "done", value: 41 } }} />);
    expect(screen.getByRole("img", { name: "41% would stop to watch" })).toHaveTextContent(/^41%$/);
    expect(screen.getByText("would stop to watch")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Test the opening/ })).toBeNull();
  });

  it("the opening waiting, then testing: 'Waiting', then 'Testing' over the thin bar; no control", () => {
    const { rerender } = render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: { kind: "waiting" } }} />);
    expect(beats()[0]!).toHaveTextContent("Waiting");
    rerender(<ScriptAnswer block={SCRIPT_AI} opener={{ state: { kind: "running" } }} />);
    expect(within(beats()[0]!).getByText("Testing")).toBeInTheDocument();
    expect(beats()[0]!.querySelector('[data-part="test-bar"]')).not.toBeNull();
    expect(screen.queryByRole("button", { name: /^Test the opening/ })).toBeNull();
  });

  it("the opening failed: 'Couldn't test' and the pill again, which it describes", () => {
    const onSimulate = vi.fn();
    render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: empty, failed: true, onSimulate }} />);
    const pill = screen.getByRole("button", { name: /^Test the opening: / });
    expect(pill).toHaveAccessibleDescription("Couldn't test");
    fireEvent.click(pill);
    expect(onSimulate).toHaveBeenCalledTimes(1);
  });

  // Controller amendment G (3): one box under the opening beat whatever its state, so the beat below
  // never jumps. Structure only; the drawn height is measured in the browser pass (Task 12).
  it("the opening's test keeps one 40-tall box across pill, Waiting, Testing, the number and its link, and a failure", () => {
    const box = () => beats()[0]!.querySelector<HTMLElement>('[data-part="opening-test"]')!;
    const { rerender } = render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: empty, onSimulate: () => {} }} />);
    const first = box();
    const states: Array<[string, React.ComponentProps<typeof ScriptAnswer>["opener"]]> = [
      ["pill", { state: empty, onSimulate: () => {} }],
      ["waiting", { state: { kind: "waiting" } }],
      ["testing", { state: { kind: "running" } }],
      ["number", { state: { kind: "done", value: 41 } }],
      ["number, linked", { state: { kind: "done", value: 41 }, href: "/simulation/hook/t/k?as=opening" }],
      ["failed", { state: empty, failed: true, onSimulate: () => {} }],
    ];
    for (const [name, opener] of states) {
      rerender(<ScriptAnswer block={SCRIPT_AI} opener={opener} />);
      // The same element every time, a fixed 40 with its content centred in it, 4 under.
      expect(box(), name).toBe(first);
      expect(box(), name).toHaveClass("flex", "h-10", "items-center", "mb-1");
      expect(box().className, name).not.toMatch(/(^|\s)(min-h|max-h|h-auto)/);
      expect(box().children, name).toHaveLength(1);
    }
  });

  it("Copy takes the whole script as plain text, a blank line between beats, no times; a check and 'Copied' for a moment", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    try {
      render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: empty }} />);
      const button = screen.getByRole("button", { name: "Copy script" });
      expect(document.querySelector('[data-part="copied-mark"]')).toBeNull();
      await act(async () => {
        fireEvent.click(button);
      });
      expect(writeText).toHaveBeenCalledTimes(1);
      const copied = writeText.mock.calls[0]![0];
      expect(copied).toBe(scriptText(SCRIPT_AI.props.beats));
      expect(copied.split("\n\n")).toHaveLength(5);
      expect(copied.startsWith("I fed 10 million viral videos into an AI to simulate your exact audience.")).toBe(true);
      expect(copied).not.toMatch(/0:0\d/);
      expect(screen.getByRole("status")).toHaveTextContent("Copied");
      expect(document.querySelector('[data-part="copied-mark"]')).toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    }
  });

  it("scriptText drops empty beats and trims each", () => {
    expect(scriptText([{ content: "  One. " }, { content: "   " }, { content: "Two." }])).toBe("One.\n\nTwo.");
    expect(scriptText([])).toBe("");
  });

  it("a script with no words has no Copy", () => {
    render(<ScriptAnswer block={script([{ content: "  ", timing: "0-3s" }])} opener={{ state: empty }} />);
    expect(screen.queryByRole("button", { name: "Copy script" })).toBeNull();
  });

  it("'Add your take' is free and calls onAddTake", () => {
    const onAddTake = vi.fn();
    render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: empty }} onAddTake={onAddTake} />);
    const button = screen.getByRole("button", { name: "Add your take" });
    expect(button).not.toHaveTextContent(/credit/);
    fireEvent.click(button);
    expect(onAddTake).toHaveBeenCalledTimes(1);
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <ScriptAnswer block={SCRIPT_AI} opener={{ state: empty, onSimulate: () => {} }} onAddTake={() => {}} />,
    );
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });

  it("a simulated opening with its page links there (step 2)", () => {
    render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: { kind: "done", value: 41 }, href: "/simulation/hook/t/k?as=opening" }} />);
    // Named by the words it shows first (WCAG 2.5.3, controller ruling 2026-12-07); nothing describes it.
    const link = screen.getByRole("link", { name: /^41% would stop to watch: open the result for I fed 10 million/ });
    expect(link).toHaveAttribute("href", "/simulation/hook/t/k?as=opening");
    expect(link).not.toHaveAccessibleDescription();
  });
});

// Controller amendment G (2): the card says what lands under its opening, in ONE polite region of its
// own, mounted in every state; never what was already there when the card was drawn.
describe("ScriptAnswer — the opening's news", () => {
  const news = () => document.querySelectorAll<HTMLElement>('[data-part="opening-news"]');
  const draw = (opener: React.ComponentProps<typeof ScriptAnswer>["opener"]) => <ScriptAnswer block={SCRIPT_AI} opener={opener} />;

  it("one polite, atomic, visually hidden region in every state", () => {
    const { rerender, container } = render(draw({ state: empty }));
    for (const opener of [
      { state: empty },
      { state: { kind: "waiting" } as GaugeState },
      { state: { kind: "running" } as GaugeState },
      { state: { kind: "done", value: 41 } as GaugeState },
      { state: { kind: "done", value: 41 } as GaugeState, href: "/simulation/hook/t/k?as=opening" },
      { state: empty, failed: true },
    ]) {
      rerender(draw(opener));
      expect(container.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
      expect(news()).toHaveLength(1);
      expect(news()[0]).toHaveAttribute("aria-live", "polite");
      expect(news()[0]).toHaveAttribute("aria-atomic", "true");
      expect(news()[0]).toHaveClass("sr-only");
    }
  });

  it("silent on its first render, even with a number already there (or a failure)", () => {
    render(draw({ state: { kind: "done", value: 41 } }));
    expect(news()[0]).toBeEmptyDOMElement();
    cleanup();
    render(draw({ state: empty, failed: true }));
    expect(news()[0]).toBeEmptyDOMElement();
  });

  it("a result landing: 'The opening: 41% would stop to watch'; the queue moving on says nothing", () => {
    const { rerender } = render(draw({ state: empty }));
    rerender(draw({ state: { kind: "waiting" } }));
    expect(news()[0]).toBeEmptyDOMElement();
    rerender(draw({ state: { kind: "running" } }));
    expect(news()[0]).toBeEmptyDOMElement();
    rerender(draw({ state: { kind: "done", value: 41 } }));
    expect(news()[0]).toHaveTextContent(/^The opening: 41% would stop to watch$/);
    // Its result page arriving changes nothing it says.
    rerender(draw({ state: { kind: "done", value: 41 }, href: "/simulation/hook/t/k?as=opening" }));
    expect(news()[0]).toHaveTextContent(/^The opening: 41% would stop to watch$/);
  });

  it("a failure: 'The opening: couldn't test'", () => {
    const { rerender } = render(draw({ state: { kind: "running" } }));
    rerender(draw({ state: empty, failed: true }));
    expect(news()[0]).toHaveTextContent(/^The opening: couldn't test$/);
  });

  it("a failure, then a retry: cleared as it starts, so the same words are said again; then its number", () => {
    const { rerender } = render(draw({ state: { kind: "running" } }));
    rerender(draw({ state: empty, failed: true }));
    expect(news()[0]).toHaveTextContent(/^The opening: couldn't test$/);
    rerender(draw({ state: { kind: "waiting" } }));
    expect(news()[0]).toBeEmptyDOMElement();
    rerender(draw({ state: { kind: "running" } }));
    rerender(draw({ state: empty, failed: true }));
    expect(news()[0]).toHaveTextContent(/^The opening: couldn't test$/);
    rerender(draw({ state: { kind: "running" } }));
    expect(news()[0]).toBeEmptyDOMElement();
    rerender(draw({ state: { kind: "done", value: 38 } }));
    expect(news()[0]).toHaveTextContent(/^The opening: 38% would stop to watch$/);
  });
});

// Thread depth §3.1: each beat's name above its words.
describe("ScriptAnswer — the beats named", () => {
  const nameOf = (row: HTMLElement) => row.querySelector<HTMLElement>('[data-part="beat-name"]');
  const wordsOf = (row: HTMLElement) => row.querySelector<HTMLElement>("p:not([data-part])")!;

  it("a name above every beat, as sent; 'CTA' reads 'Call to action'", () => {
    render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: empty }} />);
    const rows = beats();
    expect(rows.map((r) => nameOf(r)?.textContent)).toEqual(["Hook", "Setup", "Turn", "Payoff", "Call to action"]);
    expect(screen.queryByText("CTA")).toBeNull();
    for (const row of rows) {
      const name = nameOf(row)!;
      // Above the beat's words, in the same column.
      expect(name.compareDocumentPosition(wordsOf(row)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(name.parentElement).toBe(wordsOf(row).parentElement);
    }
  });

  it("the name 12 / 16 at 640 in the secondary ink, 1 under; the 6 above the words moves above it", () => {
    render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: empty }} />);
    for (const [i, row] of beats().entries()) {
      expect(nameOf(row)).toHaveClass("text-label", "leading-4", "font-[640]", "text-foreground-secondary", "pt-1.5", "pb-px");
      const words = wordsOf(row);
      expect(words).not.toHaveClass("pt-1.5");
      // Under the words as today: the opening's 2 (then its slot), the others' 8.
      expect(words).toHaveClass(i === 0 ? "pb-0.5" : "pb-2");
    }
  });

  it("an empty label draws no name and the beat is as today", () => {
    const block = script([
      { label: "  ", content: "Open on the empty fridge.", timing: "0–3s" },
      { label: "Payoff", content: "Then the five-dollar fix.", timing: "3–8s" },
    ]);
    render(<ScriptAnswer block={block} opener={{ state: empty }} />);
    const [first, second] = beats();
    expect(nameOf(first!)).toBeNull();
    expect(wordsOf(first!)).toHaveClass("pt-1.5", "pb-0.5");
    expect(nameOf(second!)).toHaveTextContent("Payoff");
  });

  it("Copy still copies the words only: no names", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    try {
      render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: empty }} />);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Copy script" }));
      });
      const copied = writeText.mock.calls[0]![0];
      expect(copied).toBe(SCRIPT_AI.props.beats.map((b) => b.content).join("\n\n"));
      for (const name of ["Hook", "Setup", "Turn", "Payoff", "Call to action", "CTA"]) expect(copied).not.toContain(name);
    } finally {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    }
  });
});

// Loading audit, card gaps (2026-12-06): the script's format and topic, the video it is built on, and
// each beat's reason, which the new card dropped. Real component, real fixtures.
describe("ScriptAnswer — what it is and why each beat works", () => {
  const draw = (block = SCRIPT_AI) => render(<ScriptAnswer block={block} opener={{ state: empty }} />);

  it("'Format · topic' under the header; either alone; none without both", () => {
    expect(scriptMeta({ format: " Talking head ", topic: "Studying" })).toBe("Talking head · Studying");
    expect(scriptMeta({ format: null, topic: "Studying" })).toBe("Studying");
    expect(scriptMeta({ format: "", topic: undefined })).toBeNull();
    const { container } = draw(script(undefined, { format: "Talking head", topic: "Studying" }));
    expect(container.querySelector('[data-part="script-meta"]')).toHaveTextContent("Talking head · Studying");
    cleanup();
    const bare = draw(script());
    expect(bare.container.querySelector('[data-part="script-meta"]')).toBeNull();
  });

  it("the video it is built on: the compact strip under the meta, ONE button that opens the preview", () => {
    const { container } = draw(script(undefined, { format: "Talking head", topic: "Studying", proof: IDEA_SHEET_PROVEN.props.proof }));
    const meta = container.querySelector<HTMLElement>('[data-part="script-meta"]')!;
    expect(meta).toHaveTextContent("Talking head · Studying");
    const strip = within(meta).getByRole("button", { name: "Built on @study.with.nia" });
    expect(strip).toHaveAttribute("aria-haspopup", "dialog");
    expect(strip.querySelector('[data-part="cover"]')).toHaveClass("h-11", "w-8");
    expect(strip).toHaveTextContent("@study.with.nia · 8.2× their followers · 412K views");
    expect(container.querySelector('[data-part="script-proof"]')).toBeNull();
  });

  // Final review V5: the strip sat 2 inside the card's edges on each side (the meta block's px-0.5), narrower
  // than the beats' dividers and "Add your take"; and the block's -mt-1 left ~7 above the strip, ~21 under it.
  it("the strip spans the card's width, as the dividers and the primary do; only the meta's words are inset", () => {
    const { container } = draw(script(undefined, { format: "Talking head", topic: "Studying", proof: IDEA_SHEET_PROVEN.props.proof }));
    const meta = container.querySelector<HTMLElement>('[data-part="script-meta"]')!;
    const strip = within(meta).getByRole("button", { name: "Built on @study.with.nia" });
    // Between the strip and the card (whose own padding the dividers and the primary share), nothing insets it.
    const card = container.querySelector('[data-answer="card"]')!;
    for (let el: HTMLElement | null = strip; el && el !== card; el = el.parentElement) {
      expect(el.className).not.toMatch(/(^|\s)(px|pl|pr|mx|ml|mr)-/);
    }
    expect(within(meta).getByText("Talking head · Studying")).toHaveClass("px-0.5");
  });

  it("a strip alone: no pull-up over it; a meta line alone keeps its own", () => {
    const withStrip = draw(SCRIPT_ONE_SOURCE);
    expect(withStrip.container.querySelector('[data-part="script-meta"]')).not.toHaveClass("-mt-1");
    cleanup();
    const metaOnly = draw(script(undefined, { format: "Talking head", topic: "Studying" }));
    expect(metaOnly.container.querySelector('[data-part="script-meta"]')).toHaveClass("-mt-1");
  });

  // Parked from the final review: the pull-up went with the strip's absence, so a script with a meta line
  // AND a strip drew its line 4 lower than a script with the line alone. The pull-up is the line's.
  it("a meta line over a strip keeps its pull-up: the line sits where it sits without the strip", () => {
    const both = draw(script(undefined, { format: "Talking head", topic: "Studying", proof: RUN_SOURCE }));
    const meta = both.container.querySelector<HTMLElement>('[data-part="script-meta"]')!;
    expect(within(meta).getByRole("button", { name: "Built on @mealprep.daily" })).toBeInTheDocument();
    expect(within(meta).getByText("Talking head · Studying")).toBeInTheDocument();
    expect(meta).toHaveClass("-mt-1");
  });

  it("on the run's video: their opening in quotes on the strip's second line", () => {
    draw(SCRIPT_ONE_SOURCE);
    expect(screen.getByRole("button", { name: "Built on @mealprep.daily" })).toHaveTextContent("“Stop meal prepping on Sundays. Do this instead.”");
  });

  it("each beat's reason is shut by default and opens in place, under its words", () => {
    const { container } = draw(script([
      { label: "Hook", content: "First words.", timing: "0–3s", retentionMarker: "Opens on a question the viewer wants answered." },
      { label: "Payoff", content: "Last words.", timing: "3–8s", retentionMarker: "  " },
    ]));
    const toggle = screen.getByRole("button", { name: "Why each beat works" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(container.querySelectorAll('[data-part="beat-why"]')).toHaveLength(0);
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Hide why each beat works" })).toHaveAttribute("aria-expanded", "true");
    const reasons = [...container.querySelectorAll('[data-part="beat-why"]')].map((p) => p.textContent);
    // A blank reason draws nothing.
    expect(reasons).toEqual(["Opens on a question the viewer wants answered."]);
    // Under its own beat's words.
    expect(reasons.length && container.querySelectorAll('[data-part="beat"]')[0]!.textContent).toContain("Opens on a question");
  });

  it("no beat with a reason: no toggle", () => {
    draw(script([{ label: "Hook", content: "First words.", timing: "0–3s", retentionMarker: "" }]));
    expect(screen.queryByRole("button", { name: /why each beat works/i })).toBeNull();
  });

  it("has no axe violations, open", async () => {
    const { container } = draw(script(undefined, { format: "Talking head", topic: "Studying", proof: IDEA_SHEET_PROVEN.props.proof }));
    fireEvent.click(screen.getByRole("button", { name: "Why each beat works" }));
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

// Thread depth §3.2: "How to film it", one tap away. Real Radix layers; the one stand-in is matchMedia.
describe("ScriptAnswer — How to film it", () => {
  function viewport(wide: boolean) {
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
  }
  afterEach(() => vi.restoreAllMocks());

  const filmButton = () => screen.queryByRole("button", { name: "How to film it" });
  const take = () => screen.getByRole("button", { name: "Add your take" });
  const card = (block: typeof SCRIPT_AI) => render(<ScriptAnswer block={block} opener={{ state: empty }} onAddTake={() => {}} />);
  const rowsOf = (dialog: HTMLElement, kind: "film-beat") => [...dialog.querySelectorAll<HTMLElement>(`[data-sheet="${kind}"]`)];
  const text = (row: HTMLElement, selector: string) => row.querySelector(selector)?.textContent ?? null;
  /** The shoot's rows as [name, value] (design pass 2026-12-10: a list of names and values under "The shoot"). */
  const planOf = (dialog: HTMLElement) =>
    [...dialog.querySelectorAll('section[data-sheet="film-plan"] dt')].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent ?? null]);

  it("a script with neither cues nor a plan has no button: the footer holds 'Add your take' alone", () => {
    card(SCRIPT_AI);
    expect(filmButton()).toBeNull();
    expect(take().parentElement!.children).toHaveLength(1);
  });

  it.each([
    ["a cue only", script([{ label: "Hook", content: "Open on the fridge.", timing: "0–3s", filming: "Close-up on the door." }])],
    ["a plan only", SCRIPT_PLANNED],
    ["cues and a plan", SCRIPT_FILMED],
  ])("with %s: the button under 'Add your take', in the same landing block, with the film icon", (_, block) => {
    card(block);
    const button = filmButton()!;
    expect(take().compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.closest(".land")).toBe(take().closest(".land"));
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(button).toHaveTextContent(/^How to film it$/);
  });

  it("its look: full width, 40 tall, 14 / 570 in the secondary ink, no fill; the sunken fill and the ink on hover and press; 6 above", () => {
    card(SCRIPT_FILMED);
    const button = filmButton()!;
    expect(button).toHaveClass(
      "w-full",
      "h-10",
      "mt-1.5",
      "text-reading",
      "font-[570]",
      "text-foreground-secondary",
      "hover:bg-surface-sunken",
      "active:bg-surface-sunken",
      "hover:text-foreground",
      "active:text-foreground",
    );
    // No fill at rest, and no ring of its own: the look's focus ring.
    expect(button.className.split(/\s+/).filter((c) => /^bg-/.test(c))).toEqual([]);
    expect(button.className).not.toMatch(/outline-none|focus-visible:/);
  });

  // Fix round 1 (seen at 1440 wide): from md the primary is as wide as its content at the card's start,
  // so a full-width quiet button under it sat centred across the card, far from it.
  it("on a phone under the primary, full width, 6 above; from md on the primary's row, right of it, 8 apart, its own width", () => {
    card(SCRIPT_FILMED);
    const button = filmButton()!;
    const row = button.parentElement!;
    // One row holding the two, a row from md only: a plain block on a phone.
    expect(take().parentElement).toBe(row);
    expect([...row.children]).toEqual([take(), button]);
    expect(row.className.split(/\s+/).sort()).toEqual(["md:flex", "md:gap-2", "md:items-center"]);
    // The row sits in the card's footer, which keeps its margins above the primary.
    expect(row.parentElement).toHaveClass("mt-2", "md:mt-5");
    // The phone, as built.
    expect(button).toHaveClass("mt-1.5", "w-full", "h-10", "justify-center");
    // From md: no top margin, as wide as its words with 14 each side, never squeezed; centred on the
    // primary by the row.
    expect(button).toHaveClass("md:mt-0", "md:w-auto", "md:px-3.5", "md:shrink-0");
  });

  it("the primary is the same with and without the quiet button: its classes, and the footer around it", () => {
    card(SCRIPT_AI);
    const alone = take();
    const classes = alone.className;
    // Without the quiet button the primary is the footer's only child, as before this step.
    expect(alone.parentElement).toHaveClass("mt-2", "md:mt-5");
    expect(alone.parentElement!.children).toHaveLength(1);
    cleanup();
    card(SCRIPT_FILMED);
    expect(take().className).toBe(classes);
    expect(take().parentElement!.parentElement).toHaveClass("mt-2", "md:mt-5");
  });

  it("says whether its sheet is open: aria-expanded false, true while open, false again after", async () => {
    card(SCRIPT_FILMED);
    const button = filmButton()!;
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: "How to film it" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it.each([
    ["phone", false],
    ["desktop", true],
  ] as const)(
    "on the %s: pressing it opens 'How to film it': the beats with a cue (name, span, cue), then the plan in order; closing returns the focus",
    async (_view, wide) => {
      viewport(wide);
      card(SCRIPT_FILMED);
      const button = filmButton()!;
      fireEvent.click(button);
      const dialog = await screen.findByRole("dialog", { name: "How to film it" });
      const beatRows = rowsOf(dialog, "film-beat");
      // Only the beats that have a cue: Hook, Turn and the CTA (Setup and Payoff have none).
      expect(beatRows.map((r) => text(r, "h4"))).toEqual(["Hook", "Turn", "Call to action"]);
      expect(beatRows.map((r) => text(r, '[data-part="film-span"]'))).toEqual(["0 to 3 s", "8 to 14 s", "20 to 24 s"]);
      expect(beatRows.map((r) => text(r, "p"))).toEqual(
        SCRIPT_FILMED.props.beats.filter((b) => b.filming).map((b) => b.filming),
      );
      const plan = SCRIPT_FILMED.props.production!;
      expect(planOf(dialog)).toEqual([
        ["Shots", plan.shots],
        ["On screen", plan.onScreenText],
        ["Setup", plan.setup],
        ["Edit", plan.edit],
      ]);
      expect(beatRows.at(-1)!.compareDocumentPosition(dialog.querySelector('section[data-sheet="film-plan"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // Nothing in it costs anything: no button of its own; the heading's Copy plan, and the shell's Close (a phone's ✕ in
      // the bar, before the content; a desk's for a screen reader, after it).
      expect(within(dialog).getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(
        wide ? ["Copy plan", "Close"] : ["Close", "Copy plan"],
      );

      fireEvent.keyDown(dialog, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(document.activeElement).toBe(button);
    },
  );

  it("a plan without an edit has no 'Edit' row; a script with no cue has no beat rows", async () => {
    card(SCRIPT_PLANNED);
    fireEvent.click(filmButton()!);
    const dialog = await screen.findByRole("dialog", { name: "How to film it" });
    expect(rowsOf(dialog, "film-beat")).toHaveLength(0);
    expect(planOf(dialog).map(([name]) => name)).toEqual(["Shots", "On screen", "Setup"]);
  });

  it("cues without a plan: the beat rows alone", async () => {
    card(script([{ label: "CTA", content: "Follow for part two.", timing: "soon", filming: "Point at the follow button." }]));
    fireEvent.click(filmButton()!);
    const dialog = await screen.findByRole("dialog", { name: "How to film it" });
    const [row] = rowsOf(dialog, "film-beat");
    expect(text(row!, "h4")).toBe("Call to action");
    // A timing that cannot be read: no span.
    expect(row!.querySelector('[data-part="film-span"]')).toBeNull();
    expect(text(row!, "p")).toBe("Point at the follow button.");
    expect(dialog.querySelector('[data-sheet="film-plan"]')).toBeNull();
  });

  it("has no axe violations with the button", async () => {
    const { container } = render(
      <ScriptAnswer block={SCRIPT_FILMED} opener={{ state: empty, onSimulate: () => {} }} onAddTake={() => {}} />,
    );
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

// Thread feel §4.3: inside a landing the beats come in one after another, the button after the last.
describe("ScriptAnswer — its places in a landing", () => {
  const iOf = (el: Element | null) => (el as HTMLElement | null)?.style.getPropertyValue("--i") ?? null;

  it("each beat is `land` at its index, the button the next", () => {
    const { container } = render(<ScriptAnswer block={SCRIPT_AI} opener={{ state: empty }} onAddTake={() => {}} />);
    expect(container.querySelector('[data-answer="card"]')).not.toHaveClass("land");
    for (const beat of beats()) expect(beat).toHaveClass("land");
    expect(beats().map(iOf)).toEqual(["0", "1", "2", "3", "4"]);
    expect(iOf(screen.getByRole("button", { name: "Add your take" }).closest(".land"))).toBe("5");
  });
});

// Final review F1: "Test the opening" leaves with the test; focus goes to the opening's slot, a place that
// stays through Waiting, Testing and the number, and never later after a press the queue refused.
describe("ScriptAnswer — focus when the opening's pill leaves", () => {
  function Queued({ refuses = false, before }: { refuses?: boolean; before?: () => void }) {
    const [state, setState] = useState<GaugeState>(empty);
    return (
      <>
        <button type="button">Elsewhere</button>
        <button type="button" onClick={() => setState({ kind: "running" })}>
          Start from outside
        </button>
        <button type="button" onClick={() => setState({ kind: "done", value: 41 })}>
          Land it
        </button>
        <ScriptAnswer
          block={SCRIPT_AI}
          opener={{
            state,
            href: state.kind === "done" ? "/simulation/hook/t/k?as=opening" : null,
            onSimulate: () => {
              before?.();
              if (!refuses) setState({ kind: "running" });
            },
          }}
        />
      </>
    );
  }
  const slot = () => document.querySelector<HTMLElement>('[data-part="opening-test"]')!;
  const pill = () => screen.getByRole("button", { name: /^Test the opening: / });

  it("the pill leaves: focus is on the opening's slot, unringed, and stays there when the result's link lands", () => {
    render(<Queued />);
    const p = pill();
    p.focus();
    fireEvent.click(p);
    expect(p.isConnected).toBe(false);
    expect(document.activeElement).toBe(slot());
    expect(slot()).toHaveAttribute("tabindex", "-1");
    expect(slot().style.outline).toMatch(/^none/);
    fireEvent.click(screen.getByRole("button", { name: "Land it" }));
    expect(within(slot()).getByRole("link", { name: /^41% would stop to watch: open the result for / })).toBeInTheDocument();
    expect(document.activeElement).toBe(slot());
  });

  it("a press the queue refuses: focus stays on the pill; later, nothing takes it", () => {
    render(<Queued refuses />);
    const p = pill();
    p.focus();
    fireEvent.click(p);
    expect(document.activeElement).toBe(p);
    p.blur();
    fireEvent.click(screen.getByRole("button", { name: "Start from outside" }));
    expect(screen.queryByRole("button", { name: /^Test the opening: / })).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it("focus already moved elsewhere before the pill left: it is not taken back", () => {
    render(<Queued before={() => screen.getByRole("button", { name: "Elsewhere" }).focus()} />);
    const p = pill();
    p.focus();
    fireEvent.click(p);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Elsewhere" }));
  });
});
