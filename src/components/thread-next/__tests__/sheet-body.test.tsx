/** @vitest-environment happy-dom */
/**
 * The sheet's bodies (spec §3; skills UI spec 2026-12-07 §2.2): a hook's and an idea's, from the drawing's
 * fixtures: Built on, Your audience in its states, then the why. Real parts throughout; the stand-ins are
 * matchMedia (the sheet's width) and the settle clock.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { textResultOf } from "@/lib/result/text-result";
import { AnswerSheet, settleClock } from "../answer-sheet";
import { HookSheetBody, IdeaSheetBody, type SheetGauge } from "../sheet-body";
import { HOOK_1_POPULATION, IDEA_SHEET, MEAL_PREP_HOOKS, RUN_SOURCE, hook, proof } from "./fixtures/answers";

/** The sheet's width: a desk opens the video in a new tab, a phone in the app. */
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

const realNow = settleClock.now;
beforeEach(() => {
  let t = 0;
  settleClock.now = () => (t += 1000);
  viewport(true);
});
afterEach(() => {
  settleClock.now = realNow;
  cleanup();
  vi.restoreAllMocks();
});

const HOOK = MEAL_PREP_HOOKS[0]!.props;
const gauge = (over: Partial<SheetGauge> = {}): SheetGauge => ({
  state: { kind: "empty" },
  failed: false,
  text: HOOK.hookLine,
  href: null,
  onSimulate: vi.fn(),
  ...over,
});
const h3s = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);

/** An element's stacking order, read off its `z-[…]` class with the tokens' values (globals.css: backdrop 300, modal 400). */
function zOf(el: Element): number {
  const raw = [...el.classList].find((c) => c.startsWith("z-["));
  if (!raw) throw new Error(`no z-[…] class on ${el.outerHTML.slice(0, 80)}`);
  const expr = raw
    .slice(3, -1)
    .replace(/var\(--z-modal-backdrop\)/g, "300")
    .replace(/var\(--z-modal\)/g, "400")
    .replace(/^calc\((.*)\)$/, "$1");
  const m = /^(\d+)(?:([+-])(\d+))?$/.exec(expr);
  if (!m) throw new Error(`cannot read ${raw}`);
  return Number(m[1]) + (m[2] ? (m[2] === "+" ? 1 : -1) * Number(m[3]) : 0);
}

describe("HookSheetBody", () => {
  it("built on, your audience, visual, why it works, then the one primary", () => {
    const onScript = vi.fn();
    render(<HookSheetBody hook={HOOK} gauge={gauge()} onScript={onScript} />);
    expect(h3s()).toEqual(["Built on", "Your audience", "Visual", "Why it works"]);
    // Attila's pick: the writer's plain reason, not its working note (was: the `mechanism`).
    expect(screen.getByText("Everyone has wasted money on food, so you want the cheap fix.")).toBeInTheDocument();
    expect(screen.queryByText(/wellness culture/)).toBeNull();
    expect(screen.getByText("Sad grey food next to textbooks")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Script this one" }));
    expect(onScript).toHaveBeenCalledTimes(1);
  });

  it("shows none of the old card's extras", () => {
    const loud = hook("A hook with every extra on its card", {
      fraction: "7/10 stop",
      band: "Strong",
      scrollQuote: "too slow, scrolled",
      rank: 2,
      seedHook: "A different seed line",
      channel: "spoken",
    }).props;
    render(<HookSheetBody hook={loud} gauge={gauge({ text: loud.hookLine })} />);
    for (const gone of ["7/10 stop", "Strong", "too slow, scrolled", "A different seed line", "spoken", "#2"]) {
      expect(screen.queryByText(gone)).toBeNull();
    }
    expect(screen.queryByText(/Made for/)).toBeNull();
  });

  it("'More' opens the rest of why it works in place", () => {
    const long = hook("A hook", { mechanism: "It names a cost. Then it pays it back in the first second." }).props;
    render(<HookSheetBody hook={long} gauge={gauge({ text: "A hook" })} />);
    const more = screen.getByRole("button", { name: "More" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/Then it pays it back/)).toBeNull();
    fireEvent.click(more);
    expect(screen.getByText("It names a cost. Then it pays it back in the first second.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });

  it("a why-it-works that is one long sentence is folded at a whole word, and More opens all of it", () => {
    const long =
      "The contrarian prediction error contradicts the mundane expectation of 'meal prep' by introducing an absurd, high-production spectacle (a cooking robot), leveraging the cross-niche curiosity viewer's attraction to scale and weirdness before pivoting to the actual student context.";
    // A hook without a reason (an older pack): its `mechanism`, folded. (HOOK has a reason since Attila's pick.)
    render(<HookSheetBody hook={{ ...HOOK, why: undefined, mechanism: long }} gauge={gauge()} />);
    const section = screen.getByRole("heading", { level: 3, name: "Why it works" }).parentElement!;
    expect(section).not.toHaveTextContent("student context");
    expect(section.textContent).toMatch(/…\s*More$/);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(section).toHaveTextContent("before pivoting to the actual student context.");
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });

  it("no visual and no proof: those sections are not drawn; one sentence has no More", () => {
    const bare = hook("A bare hook").props;
    render(<HookSheetBody hook={bare} gauge={gauge({ text: "A bare hook" })} />);
    expect(h3s()).toEqual(["Your audience", "Why it works"]);
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });

  // Attila's pick (spec 2026-11-25-maven-pick-design.md §3.2): a usable reason is shown whole, as a sentence.
  it("a usable reason is shown whole, as a sentence, with no More, and the mechanism is not shown", () => {
    // 124 characters: longer than a fold's lead (120), so a fold would have cut it.
    const why = "you see someone admit they wasted forty dollars, and you want to know what they did instead before you make the same mistake";
    const long = "The contrarian prediction error contradicts the mundane expectation of meal prep. It goes on about the viewer.";
    const withWhy = hook("A hook", { why, mechanism: long }).props;
    render(<HookSheetBody hook={withWhy} gauge={gauge({ text: "A hook" })} />);
    const section = screen.getByRole("heading", { level: 3, name: "Why it works" }).parentElement!;
    expect(section).toHaveTextContent(/^Why it works\s*You see someone admit .* the same mistake\.$/);
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    expect(screen.queryByText(/prediction error/)).toBeNull();
  });

  it("a reason that is not usable (two lines, or past 140 characters): today's folded mechanism", () => {
    const mechanism = "It names a cost. Then it pays it back in the first second.";
    // 143 characters of real words, so only the length rules it out (fix round 1: a reason needs three words).
    for (const why of ["It names a cost.\nThen it pays.", "abc ".repeat(36).trim(), "   "]) {
      const { unmount } = render(<HookSheetBody hook={hook("A hook", { why, mechanism }).props} gauge={gauge({ text: "A hook" })} />);
      const section = screen.getByRole("heading", { level: 3, name: "Why it works" }).parentElement!;
      expect(section).toHaveTextContent(/^Why it works\s*It names a cost\.\s*More$/);
      expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
      unmount();
    }
  });

  // Fix round 1 (review I1, M4): junk or the hook itself is no reason; a dash is shown as a comma.
  it("a reason that is junk, a web address or the hook itself: today's folded mechanism", () => {
    const mechanism = "It names a cost. Then it pays it back in the first second.";
    const line = "Stop buying protein powder. Do this instead.";
    for (const why of [".", "n/a", "ok.", "https://example.com/v/1", "stop buying protein powder. do this instead"]) {
      const { unmount } = render(<HookSheetBody hook={hook(line, { why, mechanism }).props} gauge={gauge({ text: line })} />);
      const section = screen.getByRole("heading", { level: 3, name: "Why it works" }).parentElement!;
      expect(section, why).toHaveTextContent(/^Why it works\s*It names a cost\.\s*More$/);
      unmount();
    }
  });

  it("a dash in a reason is shown as a comma and a space", () => {
    render(<HookSheetBody hook={hook("A hook", { why: "It names a cost — then it pays it back" }).props} gauge={gauge({ text: "A hook" })} />);
    const section = screen.getByRole("heading", { level: 3, name: "Why it works" }).parentElement!;
    expect(section).toHaveTextContent(/^Why it works\s*It names a cost, then it pays it back\.$/);
  });

  it("a proof without a video: the row, neither a link nor a button", () => {
    const quiet = hook("A hook with a quiet proof", { proof: proof({ handle: "nia.tests", views: 1200 }) }).props;
    render(<HookSheetBody hook={quiet} gauge={gauge({ text: quiet.hookLine })} />);
    expect(screen.getByText("@nia.tests")).toBeInTheDocument();
    const built = document.querySelector('[data-sheet="built-on"]')!;
    expect(built.tagName).toBe("DIV");
  });
});

describe("Built on (spec 2026-12-07 §2.2)", () => {
  /** The run's video on TikTok: the shared fixture's address is a path on this site (controller ruling C). */
  const TIKTOK_RUN_SOURCE = { ...RUN_SOURCE, videoUrl: "https://www.tiktok.com/@mealprep.daily/video/7400000000000000001" };

  it("on a desk: a link to the video in a new tab", () => {
    render(<HookSheetBody hook={HOOK} gauge={gauge()} />);
    const link = screen.getByRole("link", { name: "Built on @dij.arc, 50× their followers · 21K views. Opens the video in a new tab" });
    expect(link).toHaveAttribute("href", "/clips/dij-arc");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("on a phone: a button that opens the video in the app (the Home carousel's preview, no Remix)", () => {
    vi.restoreAllMocks();
    viewport(false);
    render(<HookSheetBody hook={{ ...HOOK, proof: TIKTOK_RUN_SOURCE }} gauge={gauge()} />);
    const built = screen.getByRole("button", { name: "Built on @mealprep.daily, 14× their followers · 2.1M views. Opens the video" });
    expect(built).toHaveAttribute("aria-haspopup", "dialog");
    expect(built).toHaveAccessibleDescription("Their opening: “Stop meal prepping on Sundays. Do this instead.”");
    fireEvent.click(built);
    const preview = screen.getByRole("dialog", { name: "“Stop meal prepping on Sundays. Do this instead.”" });
    expect(within(preview).getByRole("link", { name: /Open on TikTok/ })).toHaveAttribute("href", TIKTOK_RUN_SOURCE.videoUrl);
    expect(within(preview).queryByRole("button", { name: /Remix/ })).toBeNull();
  });

  // Final review V1: on a phone the preview is a second bottom sheet over the detail sheet. Every sheet's scrim
  // sat at --z-modal-backdrop and its content at --z-modal, so the preview's scrim painted UNDER the detail
  // sheet: nothing was dimmed and the two read as one sheet. The nested one now stands a layer above.
  it("on a phone the preview opens as a layer over the detail sheet: its scrim above the sheet, its content above its scrim", async () => {
    vi.restoreAllMocks();
    viewport(false);
    render(
      <AnswerSheet open onOpenChange={() => {}} title={HOOK.hookLine}>
        <HookSheetBody hook={{ ...HOOK, proof: TIKTOK_RUN_SOURCE }} gauge={gauge()} />
      </AnswerSheet>,
    );
    const sheet = screen.getByRole("dialog", { name: HOOK.hookLine });
    const built = within(sheet).getByRole("button", { name: /^Built on @mealprep\.daily/ });
    fireEvent.click(built);
    const preview = screen.getByRole("dialog", { name: "“Stop meal prepping on Sundays. Do this instead.”" });
    const scrims = [...document.querySelectorAll<HTMLElement>('[data-slot="sheet-overlay"]')];
    expect(scrims).toHaveLength(2);
    const [sheetScrim, previewScrim] = scrims as [HTMLElement, HTMLElement];
    // The detail sheet as before.
    expect(zOf(sheetScrim)).toBe(300);
    expect(zOf(sheet)).toBe(400);
    // The preview: its scrim dims the detail sheet, its content stands on its scrim.
    expect(zOf(previewScrim)).toBeGreaterThan(zOf(sheet));
    expect(zOf(preview)).toBeGreaterThan(zOf(previewScrim));
    // Escape closes the preview alone; focus goes back to Built on, in the sheet still open.
    fireEvent.keyDown(preview, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "“Stop meal prepping on Sundays. Do this instead.”" })).toBeNull());
    expect(sheet).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: HOOK.hookLine })).toBe(sheet);
    expect(document.activeElement).toBe(built);
  });

  it("their opening, in their words: shown only when the source carries one", () => {
    const { unmount } = render(<HookSheetBody hook={{ ...HOOK, proof: RUN_SOURCE }} gauge={gauge()} />);
    expect(document.querySelector('[data-part="their-opening"]')).toHaveTextContent("Their opening: “Stop meal prepping on Sundays. Do this instead.”");
    unmount();
    render(<HookSheetBody hook={HOOK} gauge={gauge()} />);
    expect(document.querySelector('[data-part="their-opening"]')).toBeNull();
  });
});

// Final review V5: the sections' px-0.5 made the Built on box and "Test on your audience" 2 narrower on each
// side than the dividers and "Script this one". The boxes now meet the dividers' edges; only words are inset.
describe("the sheet's boxes line up with its dividers", () => {
  /** A box inside a section inset 2 (px-0.5) that steps back out to the section's edges, where its divider is. */
  function expectFlushWithDivider(box: HTMLElement) {
    const section = box.closest("section")!;
    expect(section).toHaveClass("border-t", "px-0.5");
    expect(box).toHaveClass("-mx-0.5", "w-[calc(100%+4px)]");
    expect(box).not.toHaveClass("w-full");
  }

  it("Built on, in each of its forms (a link on a desk, a button on a phone, a plain row)", () => {
    const { unmount } = render(<HookSheetBody hook={HOOK} gauge={gauge()} />);
    expectFlushWithDivider(document.querySelector<HTMLElement>('[data-sheet="built-on"]')!);
    unmount();
    vi.restoreAllMocks();
    viewport(false);
    const phone = render(<HookSheetBody hook={HOOK} gauge={gauge()} />);
    expect(document.querySelector('[data-sheet="built-on"]')!.tagName).toBe("BUTTON");
    expectFlushWithDivider(document.querySelector<HTMLElement>('[data-sheet="built-on"]')!);
    phone.unmount();
    render(<HookSheetBody hook={{ ...HOOK, proof: proof({ handle: "plain.row" }) }} gauge={gauge()} />);
    expect(document.querySelector('[data-sheet="built-on"]')!.tagName).toBe("DIV");
    expectFlushWithDivider(document.querySelector<HTMLElement>('[data-sheet="built-on"]')!);
  });

  it("Test on your audience", () => {
    render(<HookSheetBody hook={HOOK} gauge={gauge()} />);
    expectFlushWithDivider(screen.getByRole("button", { name: "Test on your audience" }));
  });
});

describe("Your audience, in the sheet", () => {
  it("not tested: 'Test on your audience' fires the queue", () => {
    const onSimulate = vi.fn();
    render(<HookSheetBody hook={HOOK} gauge={gauge({ onSimulate })} />);
    fireEvent.click(screen.getByRole("button", { name: "Test on your audience" }));
    expect(onSimulate).toHaveBeenCalledTimes(1);
  });

  it("tested: the number, the groups, and Full breakdown to the result page", () => {
    const result = textResultOf(HOOK_1_POPULATION)!;
    render(<HookSheetBody hook={HOOK} gauge={gauge({ state: { kind: "done", value: result.value }, result, href: "/simulation/hook/t/k" })} />);
    expect(document.querySelector('[data-part="audience-number"]')).toHaveTextContent("30% would stop to watch");
    expect(screen.getByText("Stop most")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Full breakdown" })).toHaveAttribute("href", "/simulation/hook/t/k");
  });

  it("running: the ring and 'Testing'; the loading work's words when it hands them over", () => {
    const { rerender } = render(<HookSheetBody hook={HOOK} gauge={gauge({ state: { kind: "running" } })} />);
    expect(document.querySelector('[data-audience="running-ring"]')).not.toBeNull();
    expect(document.querySelector('[data-part="audience-status"]')).toHaveTextContent(/^Testing$/);
    rerender(<HookSheetBody hook={HOOK} gauge={gauge({ state: { kind: "running" }, statusWords: "Your viewers are watching" })} />);
    expect(document.querySelector('[data-part="audience-status"]')).toHaveTextContent(/^Your viewers are watching$/);
  });
});

describe("IdeaSheetBody", () => {
  it("the topic, the take whole, why it works, why it fits folded, the format, then the primary", () => {
    const onScript = vi.fn();
    const idea = IDEA_SHEET.props;
    render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} onScript={onScript} />);
    expect(h3s()).toEqual(["Your audience", "Topic", "The take", "Why it works", "Why it fits", "Format"]);
    expect(screen.getByText("Studying")).toBeInTheDocument();
    expect(screen.getByText(idea.take)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Why it works" }).closest("section")).toHaveTextContent("Turns a habit into a question.");
    expect(screen.getByText(/^Your audience saves study advice that admits a habit was wrong\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
    // "on-screen" is kept on one line (`keepHyphens`), so the text spans two nodes: read the section whole.
    expect(screen.getByRole("heading", { level: 3, name: "Format" }).closest("section")).toHaveTextContent(
      "Talking head with an on-screen timer",
    );
    fireEvent.click(screen.getByRole("button", { name: "Script this one" }));
    expect(onScript).toHaveBeenCalledTimes(1);
  });

  it("the runner's grounding line (\"Because: …\" and audience tags) is not a reason to read: no Why it fits", () => {
    const idea = { ...IDEA_SHEET.props, whyItFits: "Because: your tiktok audience — warm-leaning · connector · skeptic · scanner" };
    render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} />);
    expect(h3s()).toEqual(["Your audience", "Topic", "The take", "Why it works", "Format"]);
    expect(screen.queryByText(/warm-leaning/)).toBeNull();
  });

  it("the runner's thin-profile line is not a reason either", () => {
    const idea = { ...IDEA_SHEET.props, whyItFits: "Based on TikTok baselines — add your profile for tailored ideas" };
    render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} />);
    expect(h3s()).toEqual(["Your audience", "Topic", "The take", "Why it works", "Format"]);
    expect(screen.queryByText(/baselines/)).toBeNull();
  });

  it("no take, no format: those sections are not drawn", () => {
    const idea = { ...IDEA_SHEET.props, take: "", format: null };
    render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} />);
    expect(h3s()).toEqual(["Your audience", "Topic", "Why it works", "Why it fits"]);
  });

  it("no topic, no mechanism: those sections are not drawn either", () => {
    const idea = { ...IDEA_SHEET.props, topic: "  ", mechanism: "" };
    render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} />);
    expect(h3s()).toEqual(["Your audience", "The take", "Why it fits", "Format"]);
  });
});
