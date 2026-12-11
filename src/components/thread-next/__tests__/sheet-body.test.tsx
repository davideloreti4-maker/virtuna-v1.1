/** @vitest-environment happy-dom */
/**
 * The sheet's bodies (spec §3; skills UI spec 2026-12-07 §2.2; redesigned with the owner 2026-12-10,
 * `.scratch/sc/SPEC.md` PR A rule 5): a hook's and an idea's, from the drawing's fixtures: Built on, the why
 * as a paragraph, the quiet facts, the test's result once there is one, then at most two actions. No section
 * labels, no hairlines. Real parts throughout; the stand-ins are matchMedia (the sheet's width, reduced
 * motion) and the settle clock.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { textResultOf } from "@/lib/result/text-result";
import type { GaugeState } from "../answer-gauge";
import { AnswerSheet, settleClock } from "../answer-sheet";
import { HookSheetBody, IdeaSheetBody, type SheetGauge } from "../sheet-body";
import { HOOK_1_POPULATION, IDEA_SHEET, MEAL_PREP_HOOKS, RUN_SOURCE, hook, proof } from "./fixtures/answers";

/** The sheet's width (Built on opens the video in the app at both since 2026-12-10). */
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
/** The body's blocks, top to bottom, by the part each one is. */
const blocks = () =>
  [...document.querySelector('[data-sheet="body"]')!.children].map((el) =>
    el.getAttribute("data-sheet") ?? (el.querySelector("[data-sheet]")?.getAttribute("data-sheet") ? "facts" : el.tagName),
  );
const part = (name: string) => document.querySelector<HTMLElement>(`[data-sheet="${name}"]`)!;
const testButton = () => screen.queryByRole("button", { name: "Test" });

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
  it("Built on, why it works as a paragraph, the visual as one muted line, then Script this one and Test", () => {
    const onScript = vi.fn();
    render(<HookSheetBody hook={HOOK} gauge={gauge()} onScript={onScript} />);
    // Not tested: no result block drawn (only its live region, in a box that takes no place).
    expect(blocks()).toEqual(["built-on", "why", "visual", "audience", "actions"]);
    expect(part("audience")).toHaveClass("contents");
    // Attila's pick: the writer's plain reason, not its working note (was: the `mechanism`).
    expect(part("why")).toHaveTextContent(/^Everyone has wasted money on food, so you want the cheap fix\.$/);
    expect(part("why")).toHaveClass("text-ui", "text-foreground");
    expect(screen.queryByText(/wellness culture/)).toBeNull();
    expect(part("visual")).toHaveTextContent(/^Visual: Sad grey food next to textbooks$/);
    expect(part("visual")).toHaveClass("text-foreground-secondary");
    fireEvent.click(screen.getByRole("button", { name: "Script this one" }));
    expect(onScript).toHaveBeenCalledTimes(1);
  });

  // Owner 2026-12-10 (finding 7): the sheets read like settings pages, a label and a hairline per section.
  it("no section labels and no hairlines: the blocks are 20 apart in one column", () => {
    render(<HookSheetBody hook={HOOK} gauge={gauge()} />);
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
    // "Built on" leads the row's own line now ("Built on @dij.arc"), never a label over it.
    for (const gone of ["Your audience", "Visual", "Why it works"]) expect(screen.queryByText(gone)).toBeNull();
    expect(part("built-on")).toHaveTextContent(/^Built on @dij\.arc/);
    const body = part("body");
    expect(body).toHaveClass("flex", "flex-col", "gap-5");
    const hairlines = [...body.querySelectorAll("*")].filter((el) => [...el.classList].some((c) => /^border-(t|b|y)$/.test(c)));
    expect(hairlines).toEqual([]);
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
    const section = part("why");
    expect(section).not.toHaveTextContent("student context");
    expect(section.textContent).toMatch(/…\s*More$/);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect(section).toHaveTextContent("before pivoting to the actual student context.");
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });

  it("no visual and no proof: those blocks are not drawn; one sentence has no More", () => {
    const bare = hook("A bare hook").props;
    render(<HookSheetBody hook={bare} gauge={gauge({ text: "A bare hook" })} />);
    expect(blocks()).toEqual(["why", "audience", "actions"]);
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });

  // Attila's pick (spec 2026-11-25-maven-pick-design.md §3.2): a usable reason is shown whole, as a sentence.
  it("a usable reason is shown whole, as a sentence, with no More, and the mechanism is not shown", () => {
    // 124 characters: longer than a fold's lead (120), so a fold would have cut it.
    const why = "you see someone admit they wasted forty dollars, and you want to know what they did instead before you make the same mistake";
    const long = "The contrarian prediction error contradicts the mundane expectation of meal prep. It goes on about the viewer.";
    const withWhy = hook("A hook", { why, mechanism: long }).props;
    render(<HookSheetBody hook={withWhy} gauge={gauge({ text: "A hook" })} />);
    expect(part("why")).toHaveTextContent(/^You see someone admit .* the same mistake\.$/);
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    expect(screen.queryByText(/prediction error/)).toBeNull();
  });

  it("a reason that is not usable (two lines, or past 140 characters): today's folded mechanism", () => {
    const mechanism = "It names a cost. Then it pays it back in the first second.";
    // 143 characters of real words, so only the length rules it out (fix round 1: a reason needs three words).
    for (const why of ["It names a cost.\nThen it pays.", "abc ".repeat(36).trim(), "   "]) {
      const { unmount } = render(<HookSheetBody hook={hook("A hook", { why, mechanism }).props} gauge={gauge({ text: "A hook" })} />);
      expect(part("why")).toHaveTextContent(/^It names a cost\.\s*More$/);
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
      expect(part("why"), why).toHaveTextContent(/^It names a cost\.\s*More$/);
      unmount();
    }
  });

  it("a dash in a reason is shown as a comma and a space", () => {
    render(<HookSheetBody hook={hook("A hook", { why: "It names a cost — then it pays it back" }).props} gauge={gauge({ text: "A hook" })} />);
    expect(part("why")).toHaveTextContent(/^It names a cost, then it pays it back\.$/);
  });

  it("a proof without a video: the row, neither a link nor a button, and no chevron", () => {
    const quiet = hook("A hook with a quiet proof", { proof: proof({ handle: "nia.tests", views: 1200 }) }).props;
    render(<HookSheetBody hook={quiet} gauge={gauge({ text: quiet.hookLine })} />);
    expect(screen.getByText("@nia.tests")).toBeInTheDocument();
    const built = document.querySelector('[data-sheet="built-on"]')!;
    expect(built.tagName).toBe("DIV");
    expect(built.querySelector("svg")).toBeNull();
  });
});

describe("Built on (spec 2026-12-07 §2.2; owner 2026-12-10)", () => {
  /** The run's video on TikTok: the shared fixture's address is a path on this site (controller ruling C). */
  const TIKTOK_RUN_SOURCE = { ...RUN_SOURCE, videoUrl: "https://www.tiktok.com/@mealprep.daily/video/7400000000000000001" };

  // PR A rule 5: Built on opens the in-app preview on a desk too (it opened a new tab there, with an
  // external-link icon, until 2026-12-10).
  it.each([
    ["a desk", true],
    ["a phone", false],
  ])("on %s: a button that opens the video in the app (the Home carousel's preview, no Remix); never a new tab", (_, wide) => {
    vi.restoreAllMocks();
    viewport(wide);
    render(<HookSheetBody hook={{ ...HOOK, proof: TIKTOK_RUN_SOURCE }} gauge={gauge()} />);
    expect(screen.queryByRole("link", { name: /^Built on/ })).toBeNull();
    const built = screen.getByRole("button", { name: "Built on @mealprep.daily, 14× their followers · 2.1M views. Opens the video" });
    expect(built).toHaveAttribute("aria-haspopup", "dialog");
    expect(built).toHaveAccessibleDescription("Their opening: “Stop meal prepping on Sundays. Do this instead.”");
    fireEvent.click(built);
    const preview = screen.getByRole("dialog", { name: "“Stop meal prepping on Sundays. Do this instead.”" });
    expect(within(preview).getByRole("link", { name: /Open on TikTok/ })).toHaveAttribute("href", TIKTOK_RUN_SOURCE.videoUrl);
    expect(within(preview).queryByRole("button", { name: /Remix/ })).toBeNull();
  });

  it("unboxed, as the card's source row: the 32 by 57 cover, 'Built on @handle', the stats, their opening whole, the chevron", () => {
    render(<HookSheetBody hook={{ ...HOOK, proof: RUN_SOURCE }} gauge={gauge()} />);
    const built = part("built-on");
    expect(built.className).not.toMatch(/(^|\s)(bg-|p-|px-|py-|pl-|pr-|shadow-|border)/);
    expect(built.querySelector('[data-part="cover"]')).toHaveClass("h-[57px]", "w-8", "rounded-sm");
    expect(built).toHaveTextContent(/^Built on @mealprep\.daily14× their followers · 2\.1M viewsTheir opening: “Stop meal prepping on Sundays\. Do this instead\.”$/);
    expect(within(built).getByText("@mealprep.daily")).toHaveClass("font-[560]", "text-foreground");
    expect(built.querySelector('[data-part="their-opening"]')!.className).not.toMatch(/truncate|line-clamp/);
    expect(built.lastElementChild!.tagName.toLowerCase()).toBe("svg");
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

describe("the test, in the sheet (owner 2026-12-10: at most two actions)", () => {
  it("not tested: 'Script this one' then the secondary 'Test', in one row; Test fires the queue", () => {
    const onSimulate = vi.fn();
    render(<HookSheetBody hook={HOOK} gauge={gauge({ onSimulate })} />);
    const script = screen.getByRole("button", { name: "Script this one" });
    const test = testButton()!;
    expect(script.parentElement).toBe(test.parentElement);
    expect([...script.parentElement!.children]).toEqual([script, test]);
    expect(script).toHaveClass("bg-action", "h-10");
    expect(test).toHaveClass("next:bg-surface-sunken", "h-10");
    expect(test).not.toHaveTextContent(/credit/i);
    // Retired: the full-width "Test on your audience" bar.
    expect(screen.queryByRole("button", { name: /Test on your audience/ })).toBeNull();
    fireEvent.click(test);
    expect(onSimulate).toHaveBeenCalledTimes(1);
  });

  it("no queue: Test is drawn disabled", () => {
    render(<HookSheetBody hook={HOOK} gauge={gauge({ onSimulate: undefined })} />);
    expect(testButton()).toBeDisabled();
  });

  it("waiting or running: the ring and its one line, and no Test (one is in flight); the loading work's words when handed over", () => {
    const { rerender } = render(<HookSheetBody hook={HOOK} gauge={gauge({ state: { kind: "waiting" } })} />);
    expect(document.querySelector('[data-part="audience-status"]')).toHaveTextContent(/^Waiting$/);
    expect(testButton()).toBeNull();
    rerender(<HookSheetBody hook={HOOK} gauge={gauge({ state: { kind: "running" } })} />);
    expect(document.querySelector('[data-audience="running-ring"]')).not.toBeNull();
    expect(document.querySelector('[data-part="audience-status"]')).toHaveTextContent(/^Testing$/);
    expect(testButton()).toBeNull();
    rerender(<HookSheetBody hook={HOOK} gauge={gauge({ state: { kind: "running" }, statusWords: "Your viewers are watching" })} />);
    expect(document.querySelector('[data-part="audience-status"]')).toHaveTextContent(/^Your viewers are watching$/);
    // The block sits between the facts and the actions, with no label.
    expect(blocks()).toEqual(["built-on", "why", "visual", "audience", "actions"]);
    expect(screen.queryByText("Your audience")).toBeNull();
  });

  it("tested: the number, the groups, Full breakdown to the result page; Test is gone, Script this one stays", () => {
    const result = textResultOf(HOOK_1_POPULATION)!;
    render(<HookSheetBody hook={HOOK} gauge={gauge({ state: { kind: "done", value: result.value }, result, href: "/simulation/hook/t/k" })} />);
    expect(document.querySelector('[data-part="audience-number"]')).toHaveTextContent("30% would stop to watch");
    expect(screen.getByText("Stop most")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Full breakdown" })).toHaveAttribute("href", "/simulation/hook/t/k");
    expect(testButton()).toBeNull();
    expect(screen.getByRole("button", { name: "Script this one" })).toBeInTheDocument();
  });

  it("failed: 'Couldn't test' in the result's place, and Test again (the retry), described by it", () => {
    render(<HookSheetBody hook={HOOK} gauge={gauge({ failed: true })} />);
    expect(within(part("audience")).getByText("Couldn't test")).toBeInTheDocument();
    expect(testButton()).toBeEnabled();
    expect(testButton()).toHaveAccessibleDescription("Couldn't test");
  });
});

// Final review F1 (moved here with the Test, 2026-12-10): pressing Test takes the button away with it; focus
// must not fall out of the sheet's content, and a press the queue refused must leave nothing behind.
describe("the sheet's Test: focus when it leaves", () => {
  function Queued({ refuses = false }: { refuses?: boolean }) {
    const [state, setState] = useState<GaugeState>({ kind: "empty" });
    return (
      <>
        <button type="button" onClick={() => setState({ kind: "running" })}>
          Start from the card
        </button>
        <HookSheetBody hook={HOOK} gauge={gauge({ state, onSimulate: () => !refuses && setState({ kind: "running" }) })} />
      </>
    );
  }

  it("the test starts: the button is gone, and focus is on the result block that took its place, unringed", () => {
    render(<Queued />);
    const test = testButton()!;
    test.focus();
    fireEvent.click(test);
    expect(test.isConnected).toBe(false);
    const block = screen.getByRole("region", { name: "Your audience" });
    expect(document.activeElement).toBe(block);
    expect(block.style.outline).toMatch(/^none/);
  });

  it("the queue refuses it: the button stays, and so does focus; later, a test started elsewhere does not take it", () => {
    render(<Queued refuses />);
    const test = testButton()!;
    test.focus();
    fireEvent.click(test);
    expect(document.activeElement).toBe(test);
    test.blur();
    fireEvent.click(screen.getByRole("button", { name: "Start from the card" }));
    expect(testButton()).toBeNull();
    expect(document.activeElement).not.toBe(screen.getByRole("region", { name: "Your audience" }));
  });
});

describe("IdeaSheetBody", () => {
  it("the take whole, why it works and why it fits folded, a paragraph each; Topic and Format as quiet lines; then the actions", () => {
    const onScript = vi.fn();
    const idea = IDEA_SHEET.props;
    render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} onScript={onScript} />);
    expect(blocks()).toEqual(["take", "why", "fits", "facts", "audience", "actions"]);
    expect(screen.queryAllByRole("heading")).toHaveLength(0);
    expect(part("take")).toHaveTextContent(idea.take);
    expect(part("why")).toHaveTextContent("Turns a habit into a question.");
    expect(part("fits")).toHaveTextContent(/^Your audience saves study advice that admits a habit was wrong\./);
    expect(screen.getByRole("button", { name: "More" })).toBeInTheDocument();
    expect(part("topic")).toHaveTextContent(/^Topic: Studying$/);
    // "on-screen" is kept on one line (`keepHyphens`), so the text spans two nodes: read the line whole.
    expect(part("format")).toHaveTextContent(/^Format: Talking head with an on-screen timer$/);
    fireEvent.click(screen.getByRole("button", { name: "Script this one" }));
    expect(onScript).toHaveBeenCalledTimes(1);
  });

  // PR A rule 5: at most two actions; the idea's third ("Write hooks", the pen) is kept reachable, quiet, under
  // them, and reported to the owner rather than dropped.
  it("Script this one and Test in the row; the quiet 'Write hooks' under them, still there once tested", () => {
    const onHooks = vi.fn();
    const idea = IDEA_SHEET.props;
    const { rerender } = render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} onHooks={onHooks} />);
    const row = screen.getByRole("button", { name: "Script this one" }).parentElement!;
    expect(within(row).getAllByRole("button").map((b) => b.textContent)).toEqual(["Script this one", "Test"]);
    const hooks = screen.getByRole("button", { name: "Write hooks" });
    expect(row.contains(hooks)).toBe(false);
    expect(hooks).not.toHaveClass("bg-action");
    expect(hooks.className).not.toMatch(/(^|\s)bg-/);
    fireEvent.click(hooks);
    expect(onHooks).toHaveBeenCalledTimes(1);
    rerender(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title, state: { kind: "done", value: 40 } })} onHooks={onHooks} />);
    expect(testButton()).toBeNull();
    expect(screen.getByRole("button", { name: "Write hooks" })).toBeEnabled();
  });

  it("the runner's grounding line (\"Because: …\" and audience tags) is not a reason to read: no Why it fits", () => {
    const idea = { ...IDEA_SHEET.props, whyItFits: "Because: your tiktok audience — warm-leaning · connector · skeptic · scanner" };
    render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} />);
    expect(blocks()).toEqual(["take", "why", "facts", "audience", "actions"]);
    expect(screen.queryByText(/warm-leaning/)).toBeNull();
  });

  it("the runner's thin-profile line is not a reason either", () => {
    const idea = { ...IDEA_SHEET.props, whyItFits: "Based on TikTok baselines — add your profile for tailored ideas" };
    render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} />);
    expect(blocks()).toEqual(["take", "why", "facts", "audience", "actions"]);
    expect(screen.queryByText(/baselines/)).toBeNull();
  });

  it("no take, no format: those are not drawn (Topic alone in the quiet lines)", () => {
    const idea = { ...IDEA_SHEET.props, take: "", format: null };
    render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} />);
    expect(blocks()).toEqual(["why", "fits", "facts", "audience", "actions"]);
    expect(document.querySelector('[data-sheet="format"]')).toBeNull();
  });

  it("no topic, no mechanism: those are not drawn either", () => {
    const idea = { ...IDEA_SHEET.props, topic: "  ", mechanism: "" };
    render(<IdeaSheetBody idea={idea} gauge={gauge({ text: idea.title })} />);
    expect(blocks()).toEqual(["take", "fits", "facts", "audience", "actions"]);
    expect(document.querySelector('[data-sheet="topic"]')).toBeNull();
  });
});
