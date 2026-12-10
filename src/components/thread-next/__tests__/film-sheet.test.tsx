/** @vitest-environment happy-dom */

/**
 * FilmSheet and RemixFilmSheet — "How to film it" (thread depth §3.2; second part §4; design pass
 * 2026-12-10), opened for real in the look's sheet from the filmed fixtures through the real
 * `filmNotesOf`, `remixFilmOf` and `remixBeatsOf`. The cards' side (the button, the read, the focus) is
 * in `script-answer.test.tsx` and `remix-answer.test.tsx`; here, the sections as filmed and the plan as
 * Copy takes it. The one stand-in is the clipboard (an I/O edge).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { filmNotesOf } from "@/lib/thread-next/film-notes";
import { foldLead } from "@/lib/thread-next/first-sentence";
import { remixBeatsOf, remixFilmOf, type RemixBeatRow, type RemixFilm } from "@/lib/thread-next/remix-film";
import type { HookProof } from "@/lib/tools/blocks";
import { settleClock } from "../answer-sheet";
import { FilmSheet, RemixFilmSheet, remixPlanText, scriptPlanText } from "../film-sheet";
import { BLUEPRINT_ANSWER, BLUEPRINT_ANSWER_SAID, REMIX_DECODED, REMIX_FILMED, SCRIPT_FILMED, SCRIPT_PLANNED, remix } from "./fixtures/answers";

// A sheet takes no click in its first moment (a double-tap's second tap; its own test is in
// answer-sheet.test.tsx). Here its clock jumps a second at every read, so a press at once counts.
let tick = 0;
beforeEach(() => {
  tick = 0;
  settleClock.now = () => (tick += 1000);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  settleClock.now = () => performance.now();
});

const NOTES = filmNotesOf(SCRIPT_FILMED.props)!;

/** The sheet's sections, beats and ghost rows, in order. */
const kinds = (dialog: HTMLElement) =>
  [...dialog.querySelectorAll<HTMLElement>("[data-sheet^='film-'], [data-part='film-ghost']")].map((r) => r.getAttribute("data-sheet") ?? "ghost");
const headings = (level: number) => screen.getAllByRole("heading", { level }).map((h) => h.textContent);
const section = (dialog: HTMLElement, kind: string) => dialog.querySelector<HTMLElement>(`section[data-sheet="${kind}"]`)!;
/** A list of names and values as [name, value]. */
const facts = (el: Element) => [...el.querySelectorAll("dt")].map((dt) => [dt.textContent, dt.nextElementSibling?.textContent]);

function stubClipboard() {
  const writeText = vi.fn((_text: string) => Promise.resolve());
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  return writeText;
}

/** Sections share one parent: a hairline over each, none over the first. */
function expectHairlines(sections: HTMLElement[]) {
  expect(new Set(sections.map((s) => s.parentElement)).size).toBe(1);
  expect(sections[0]!.parentElement!.firstElementChild).toBe(sections[0]);
  for (const s of sections) expect(s).toHaveClass("border-t", "border-border", "first:border-t-0");
}

describe("FilmSheet", () => {
  function open(notes = NOTES) {
    render(<FilmSheet notes={notes} open onOpenChange={() => {}} returnFocus={null} />);
    return screen.getByRole("dialog", { name: "How to film it" });
  }

  it("two sections, 'Beat by beat' then 'The shoot', each named by a heading under the sheet's title; a hairline over each but the first", () => {
    const dialog = open();
    expect(kinds(dialog)).toEqual(["film-beats", "film-beat", "film-beat", "film-beat", "film-plan"]);
    expect(screen.getByRole("heading", { level: 2, name: "How to film it" })).toBeInTheDocument();
    expect(headings(3)).toEqual(["Beat by beat", "The shoot"]);
    expectHairlines([...dialog.querySelectorAll<HTMLElement>("section[data-sheet]")]);
  });

  it("a beat: its name a heading (13 / 18 at 640) and its span in the muted ink on its baseline, then its cue; a hairline between beats", () => {
    const dialog = open();
    expect(headings(4)).toEqual(["Hook", "Turn", "Call to action"]);
    const beats = [...dialog.querySelectorAll<HTMLElement>('[data-sheet="film-beat"]')];
    expect(beats.map((b) => b.querySelector('[data-part="film-span"]')?.textContent)).toEqual(["0 to 3 s", "8 to 14 s", "20 to 24 s"]);
    expect(beats.map((b) => b.querySelector("p")?.textContent)).toEqual(NOTES.beats.map((b) => b.cue));
    const name = beats[0]!.querySelector("h4")!;
    expect(name).toHaveClass("text-meta", "leading-[18px]", "font-[640]", "text-foreground");
    expect(name.parentElement).toHaveClass("flex", "items-baseline", "gap-2");
    expect(beats[0]!.querySelector('[data-part="film-span"]')).toHaveClass("text-label", "leading-[18px]", "text-foreground-muted");
    expect(new Set(beats.map((b) => b.parentElement)).size).toBe(1);
    for (const b of beats) expect(b).toHaveClass("border-t", "first:border-t-0");
  });

  it("the shoot: each row's name beside its value, 'Text on screen' shown as 'On screen'", () => {
    const plan = section(open(), "film-plan");
    expect(facts(plan)).toEqual([
      ["Shots", NOTES.plan[0]!.text],
      ["On screen", NOTES.plan[1]!.text],
      ["Setup", NOTES.plan[2]!.text],
      ["Edit", NOTES.plan[3]!.text],
    ]);
    expect(plan.querySelectorAll('dd[data-fact="plan"]')).toHaveLength(4);
  });

  it("a plan and no cue: the shoot alone, no hairline over it", () => {
    const dialog = open(filmNotesOf(SCRIPT_PLANNED.props)!);
    expect(kinds(dialog)).toEqual(["film-plan"]);
    expect(headings(3)).toEqual(["The shoot"]);
    expect(facts(section(dialog, "film-plan")).map(([name]) => name)).toEqual(["Shots", "On screen", "Setup"]);
    expectHairlines([section(dialog, "film-plan")]);
  });

  it("Copy plan, beside the heading, takes the whole plan as text and says Copied", async () => {
    const writeText = stubClipboard();
    const dialog = open();
    fireEvent.click(within(dialog).getByRole("button", { name: "Copy plan" }));
    expect(writeText).toHaveBeenCalledWith(scriptPlanText(NOTES));
    await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent("Copied"));
  });

  it("has no axe violations", async () => {
    const dialog = open();
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(dialog)).toHaveNoViolations();
  });
});

describe("scriptPlanText, what Copy plan takes from a script's sheet", () => {
  it("each beat's name, span and cue, then the shoot, a blank line between", () => {
    expect(scriptPlanText(NOTES)).toBe(
      [
        "Hook (0 to 3 s)\nClose-up, handheld. Text on screen: 10 million videos. Flat, certain delivery.",
        "Turn (8 to 14 s)\nScreen recording of the drop-off, then cut straight back to your face.",
        "Call to action (20 to 24 s)\nLean into the camera with a half smile. Text on screen: comment sim.",
        [
          "Shots: One talking head at eye level and two screen recordings of the simulation.",
          "Text on screen: The number on the hook, the drop-off on the turn.",
          "Setup: Phone at eye level, window light on your face, the mic close.",
          "Edit: Hard cuts only, no zooms. Keep the one-take feel.",
        ].join("\n"),
      ].join("\n\n"),
    );
  });

  it("a beat with no name or span is its cue alone; no plan: no block for it; nothing: empty", () => {
    expect(scriptPlanText({ beats: [{ name: null, span: null, cue: "Just the cue." }, { name: "Hook", span: null, cue: "Cue." }], plan: [] })).toBe(
      "Just the cue.\n\nHook\nCue.",
    );
    expect(scriptPlanText({ beats: [{ name: null, span: "0 to 3 s", cue: "Cue." }], plan: [] })).toBe("(0 to 3 s)\nCue.");
    expect(scriptPlanText({ beats: [], plan: [] })).toBe("");
  });
});

// Thread depth, second part §4: a remix's sheet. Its rows through the real `remixFilmOf` and
// `remixBeatsOf`; the card's side (the button, the read, the focus) is in `remix-answer.test.tsx`.
describe("RemixFilmSheet", () => {
  const FILM = remixFilmOf(REMIX_FILMED.props)!;
  /** Variant 1 as the shared fixture reads it: yours only, nothing of theirs, no stills. */
  const BEATS = remixBeatsOf(BLUEPRINT_ANSWER, 1);
  /** The same with the original's words and three stills. */
  const SAID = remixBeatsOf(BLUEPRINT_ANSWER_SAID, 1);
  const DECODE = REMIX_FILMED.props.sourceDecode!;
  const SHORT = REMIX_DECODED.props.sourceDecode!;
  const SOURCE = REMIX_FILMED.props.proof!;

  function openRemix(beats: "pending" | readonly RemixBeatRow[], film: RemixFilm = FILM, source: HookProof | null = null) {
    render(<RemixFilmSheet film={film} beats={beats} source={source} open onOpenChange={() => {}} returnFocus={null} />);
    return screen.getByRole("dialog", { name: "How to film it" });
  }
  const why = (dialog: HTMLElement) => section(dialog, "film-why");
  const beatRows = (dialog: HTMLElement) => [...dialog.querySelectorAll<HTMLElement>('[data-sheet="film-remix-beat"]')];

  it("three sections: why the original worked, beat by beat, the shoot, each named by a heading; the beats' names under them", () => {
    const dialog = openRemix(BEATS);
    expect(kinds(dialog)).toEqual(["film-why", "film-beats", "film-remix-beat", "film-remix-beat", "film-remix-beat", "film-remix-beat", "film-plan"]);
    expect(headings(3)).toEqual(["Why the original worked", "Beat by beat", "The shoot"]);
    expect(headings(4)).toEqual(["Hook", "Setup", "Turn", "Close"]);
    expectHairlines([...dialog.querySelectorAll<HTMLElement>("section[data-sheet]")]);
  });

  it("why: the original's strip first (named as the run's source strip), then the reason", () => {
    const dialog = openRemix([], remixFilmOf(REMIX_DECODED.props)!, SOURCE);
    const strip = within(why(dialog)).getByRole("button", { name: "Built on @creator_one" });
    expect(strip).toHaveAttribute("aria-haspopup", "dialog");
    expect(strip).toHaveAccessibleDescription("854K views");
    const reason = why(dialog).querySelector("p")!;
    expect(reason).toHaveTextContent(SHORT.hookPattern);
    expect(strip.compareDocumentPosition(reason) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("no original given: no strip, the reason alone", () => {
    const dialog = openRemix([], remixFilmOf(REMIX_DECODED.props)!);
    expect(within(why(dialog)).queryByRole("button", { name: /^Built on/ })).toBeNull();
    expect(why(dialog).querySelector("p")).toHaveTextContent(SHORT.hookPattern);
  });

  it("the strip opens the video in the app, a layer above the sheet: Escape closes the preview alone", async () => {
    const dialog = openRemix([], remixFilmOf(REMIX_DECODED.props)!, SOURCE);
    fireEvent.click(within(why(dialog)).getByRole("button", { name: "Built on @creator_one" }));
    const preview = screen.getByRole("dialog", { name: "Video by @creator_one" });
    expect(preview.querySelector('[data-part="remix-preview"]')).not.toBeNull();
    // The run is already its remix: no Remix in the preview.
    expect(within(preview).queryByRole("button", { name: /Remix/ })).toBeNull();
    fireEvent.keyDown(preview, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Video by @creator_one" })).toBeNull());
    expect(screen.getByRole("dialog", { name: "How to film it" })).toBeInTheDocument();
  });

  it("why, short: the pattern in the ink, the turn under it in the secondary ink, no 'More'", () => {
    const dialog = openRemix([], remixFilmOf(REMIX_DECODED.props)!);
    const [pattern, turn] = [...why(dialog).querySelectorAll("p")];
    expect(pattern).toHaveTextContent(SHORT.hookPattern);
    expect(pattern!.parentElement).toHaveClass("text-foreground");
    expect(turn).toHaveTextContent(SHORT.theTurn);
    expect(turn).toHaveClass("text-reading", "leading-5", "text-foreground-secondary");
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });

  // Fix round 2 (spec §4 point 1): real runs write several long sentences here. The fold is the hook
  // sheet's own rule (`foldLead`). Design pass 2026-12-10: the turn waits behind the fold.
  it("why, long: the reason's lead and one 'More'; the turn hidden while folded; 'More' opens both whole and takes the focus", () => {
    const dialog = openRemix([]);
    const lead = foldLead(DECODE.hookPattern)!;
    expect(lead).not.toBe(DECODE.hookPattern);
    const paragraphs = () => [...why(dialog).querySelectorAll("p")];
    expect(paragraphs()).toHaveLength(1);
    expect(paragraphs()[0]).toHaveTextContent(`${lead} More`);
    expect(why(dialog).textContent).not.toContain(DECODE.theTurn);
    const more = within(why(dialog)).getByRole("button", { name: "More" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(screen.getAllByRole("button", { name: "More" })).toHaveLength(1);

    fireEvent.click(more);
    expect(paragraphs().map((p) => p.textContent)).toEqual([DECODE.hookPattern, DECODE.theTurn]);
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    expect(document.activeElement).toBe(paragraphs()[0]);
  });

  it("a long reason and a short turn: the turn waits behind the fold all the same", () => {
    const film = remixFilmOf(remix("x", { sourceDecode: { ...DECODE, theTurn: SHORT.theTurn } }).props)!;
    const dialog = openRemix([], film);
    expect(why(dialog).textContent).not.toContain(SHORT.theTurn);
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    expect([...why(dialog).querySelectorAll("p")].map((p) => p.textContent)).toEqual([DECODE.hookPattern, SHORT.theTurn]);
  });

  it("a short reason and a long turn: no fold, both whole", () => {
    const film = remixFilmOf(remix("x", { sourceDecode: { ...DECODE, hookPattern: SHORT.hookPattern } }).props)!;
    const dialog = openRemix([], film);
    expect([...why(dialog).querySelectorAll("p")].map((p) => p.textContent)).toEqual([SHORT.hookPattern, DECODE.theTurn]);
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });

  it("a beat: its name and span, then Theirs, Yours (the one line in the ink), Shot, On screen and Fix, as it has them", () => {
    const dialog = openRemix(SAID);
    const [hook, setup, turn, close] = beatRows(dialog);
    expect(beatRows(dialog).map((b) => b.querySelector('[data-part="film-span"]')?.textContent)).toEqual(["0 to 3 s", "3 to 9 s", "9 to 14 s", "20 to 24 s"]);
    expect(facts(hook!)).toEqual([
      ["Theirs", "“Jake, if you scroll past this, I’m eating your leftover pizza.”"],
      ["Yours", "“Sam, if you skip this, I’m eating your last ramen.”"],
      ["Shot", "Phone at arm’s length, walking into the kitchen."],
      ["On screen", "“Day 1 of 5”"],
    ]);
    expect(facts(setup!)).toEqual([
      ["Theirs", "“Three ingredients. One pan. Ten minutes.”"],
      ["Yours", "“Four dollars. One pot. Twenty minutes.”"],
      ["Shot", "Top-down on the counter, ingredients in a row."],
      ["On screen", "“$4”"],
      ["Fix", "Cut a second earlier than the original, its middle drags."],
    ]);
    // Their text on screen where they said nothing; no words of yours: no Yours.
    expect(facts(turn!)).toEqual([
      ["Theirs", "“Wait for it…”"],
      ["Shot", "Lift the lid on the steam."],
    ]);
    expect(facts(close!)).toEqual([
      ["Theirs", "“Your move, Jake.”"],
      ["Yours", "“Your move, Sam.”"],
    ]);
    expect([...setup!.querySelectorAll("dd")].map((dd) => dd.getAttribute("data-fact"))).toEqual(["theirs", "yours", "shot", "on-screen", "fix"]);
    const yours = setup!.querySelector('[data-fact="yours"]')!;
    expect(yours).toHaveClass("text-foreground");
    expect(yours).not.toHaveClass("text-foreground-secondary");
    for (const kind of ["theirs", "shot", "on-screen", "fix"]) expect(setup!.querySelector(`[data-fact="${kind}"]`)).toHaveClass("text-foreground-secondary");
  });

  it("a read with nothing of theirs: no Theirs row", () => {
    const [hook] = beatRows(openRemix(BEATS));
    expect(facts(hook!).map(([name]) => name)).toEqual(["Yours", "Shot", "On screen"]);
  });

  it("the stills: one tile per beat once the read cut any, the original's still in it, an empty tile where it cut none", () => {
    const dialog = openRemix(SAID);
    const tiles = beatRows(dialog).map((b) => b.querySelector<HTMLElement>('[data-part="beat-frame"]'));
    expect(tiles.every((t) => t !== null)).toBe(true);
    expect(tiles.map((t) => t!.querySelector("img")?.getAttribute("src") ?? null)).toEqual([
      "/frames/bp-fixture-01/0.jpg",
      "/frames/bp-fixture-01/1.jpg",
      null,
      "/frames/bp-fixture-01/4.jpg",
    ]);
    // A picture of what the row already says: nothing for a screen reader.
    for (const img of dialog.querySelectorAll('[data-part="beat-frame"] img')) expect(img).toHaveAttribute("alt", "");
  });

  it("a still that fails to load leaves its empty tile", () => {
    const dialog = openRemix(SAID);
    const img = beatRows(dialog)[0]!.querySelector<HTMLImageElement>('[data-part="beat-frame"] img')!;
    fireEvent.error(img);
    expect(img.style.display).toBe("none");
    expect(beatRows(dialog)[0]!.querySelector('[data-part="beat-frame"]')).toBeInTheDocument();
  });

  it("no stills at all: no tiles (a column of empty tiles reads as broken)", () => {
    const dialog = openRemix(BEATS);
    expect(dialog.querySelectorAll('[data-part="beat-frame"]')).toHaveLength(0);
  });

  it("a still at a broken address is none: no picture from it, and no tiles when it was the only kind", () => {
    const broken = { ...BLUEPRINT_ANSWER_SAID, frames: { "0": "javascript:alert(1)", "1": "//cdn.example.com/1.jpg", "4": "http://cdn.example.com/4.jpg" } };
    const dialog = openRemix(remixBeatsOf(broken, 1));
    expect(dialog.querySelectorAll('[data-part="beat-frame"]')).toHaveLength(0);
    expect(dialog.querySelector("img")).toBeNull();
    cleanup();
    const mixed = { ...BLUEPRINT_ANSWER_SAID, frames: { "0": "/frames/bp-fixture-01/0.jpg", "1": "javascript:alert(1)" } };
    const again = openRemix(remixBeatsOf(mixed, 1));
    expect([...again.querySelectorAll('[data-part="beat-frame"] img')].map((img) => img.getAttribute("src"))).toEqual(["/frames/bp-fixture-01/0.jpg"]);
    expect(again.querySelectorAll('[data-part="beat-frame"]')).toHaveLength(4);
  });

  it("while the beats are read: two ghost rows under 'Beat by beat', the sheet busy, Copy plan waiting; the rest already there", () => {
    const dialog = openRemix("pending");
    expect(kinds(dialog)).toEqual(["film-why", "film-beats", "ghost", "ghost", "film-plan"]);
    expect(section(dialog, "film-why").parentElement).toHaveAttribute("aria-busy", "true");
    const ghosts = [...dialog.querySelectorAll<HTMLElement>('[data-part="film-ghost"]')];
    for (const ghost of ghosts) {
      expect(ghost.closest('section[data-sheet="film-beats"]')).not.toBeNull();
      expect(ghost).toHaveAttribute("aria-hidden", "true");
      expect(ghost).toHaveClass("border-t", "first:border-t-0");
      expect(ghost.querySelectorAll(".ghost-bar").length).toBeGreaterThanOrEqual(2);
    }
    expect(within(dialog).getByRole("button", { name: "Copy plan" })).toBeDisabled();
  });

  it("no beats: no 'Beat by beat' and no message; nothing busy", () => {
    const dialog = openRemix([]);
    expect(kinds(dialog)).toEqual(["film-why", "film-plan"]);
    expect(dialog.querySelector("[aria-busy]")).toBeNull();
    expect(section(dialog, "film-why").parentElement!.textContent).not.toMatch(/timing|could not|couldn/i);
    expect(within(dialog).getByRole("button", { name: "Copy plan" })).toBeEnabled();
  });

  it("a decode only: the why alone; a plan only: the shoot alone, no hairline over it; a plan and the original: the strip alone under the why's name", () => {
    const { unmount } = render(<RemixFilmSheet film={remixFilmOf(REMIX_DECODED.props)!} beats={[]} open onOpenChange={() => {}} returnFocus={null} />);
    expect(kinds(screen.getByRole("dialog"))).toEqual(["film-why"]);
    unmount();
    const planOnly = remixFilmOf(remix("x", { production: REMIX_FILMED.props.production }).props)!;
    const dialog = openRemix([], planOnly);
    expect(kinds(dialog)).toEqual(["film-plan"]);
    expectHairlines([section(dialog, "film-plan")]);
    cleanup();
    const withSource = openRemix([], planOnly, SOURCE);
    expect(kinds(withSource)).toEqual(["film-why", "film-plan"]);
    expect(within(why(withSource)).getByRole("button", { name: "Built on @creator_one" })).toBeInTheDocument();
    expect(why(withSource).querySelector("p")).toBeNull();
  });

  it("Copy plan takes the whole plan as text: the original, each beat, the shoot", () => {
    const writeText = stubClipboard();
    const dialog = openRemix(SAID, FILM, SOURCE);
    fireEvent.click(within(dialog).getByRole("button", { name: "Copy plan" }));
    expect(writeText).toHaveBeenCalledWith(remixPlanText(FILM, SAID, SOURCE));
  });

  it("has no axe violations, read (with the original and its stills) and while reading", async () => {
    const dialog = openRemix(SAID, FILM, SOURCE);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(dialog)).toHaveNoViolations();
    cleanup();
    const busy = openRemix("pending");
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(busy)).toHaveNoViolations();
  });
});

describe("remixPlanText, what Copy plan takes from a remix's sheet", () => {
  const FILM = remixFilmOf(REMIX_FILMED.props)!;
  const SAID = remixBeatsOf(BLUEPRINT_ANSWER_SAID, 1);
  const SOURCE = REMIX_FILMED.props.proof!;
  const PLAN = [
    "Shots: Walk-in at arm's length, top-down on the counter, a close-up of the pot.",
    "Text on screen: $4. One pot. Twenty minutes.",
    "Setup: Phone on a stack of books by the window.",
    "Edit: Cut on every step, no music under the dare.",
  ].join("\n");

  it("the original and why it worked (the turn under it), each beat's rows in the sheet's order, then the shoot, a blank line between", () => {
    expect(remixPlanText(FILM, SAID, SOURCE)).toBe(
      [
        `Remix of @creator_one\n${REMIX_FILMED.props.sourceDecode!.hookPattern}\n${REMIX_FILMED.props.sourceDecode!.theTurn}`,
        [
          "Hook (0 to 3 s)",
          "Theirs: “Jake, if you scroll past this, I’m eating your leftover pizza.”",
          "Yours: “Sam, if you skip this, I’m eating your last ramen.”",
          "Shot: Phone at arm’s length, walking into the kitchen.",
          "On screen: “Day 1 of 5”",
        ].join("\n"),
        [
          "Setup (3 to 9 s)",
          "Theirs: “Three ingredients. One pan. Ten minutes.”",
          "Yours: “Four dollars. One pot. Twenty minutes.”",
          "Shot: Top-down on the counter, ingredients in a row.",
          "On screen: “$4”",
          "Fix: Cut a second earlier than the original, its middle drags.",
        ].join("\n"),
        "Turn (9 to 14 s)\nTheirs: “Wait for it…”\nShot: Lift the lid on the steam.",
        "Close (20 to 24 s)\nTheirs: “Your move, Jake.”\nYours: “Your move, Sam.”",
        PLAN,
      ].join("\n\n"),
    );
  });

  it("the original's address under its handle, trimmed; a stored '@' is not doubled", () => {
    const text = remixPlanText(FILM, [], { ...SOURCE, handle: "@creator_one", videoUrl: " /clips/creator-one " });
    expect(text.split("\n\n")[0]).toBe(
      `Remix of @creator_one\n/clips/creator-one\n${REMIX_FILMED.props.sourceDecode!.hookPattern}\n${REMIX_FILMED.props.sourceDecode!.theTurn}`,
    );
  });

  it("no original, no why and no beats: the shoot alone; nothing at all: empty", () => {
    expect(remixPlanText(remixFilmOf(remix("x", { production: REMIX_FILMED.props.production }).props)!, [], null)).toBe(PLAN);
    expect(remixPlanText({ why: null, plan: [], blueprintId: null, variant: 0 }, [], null)).toBe("");
  });

  it("a beat with no name or span opens on its first row", () => {
    const row: RemixBeatRow = { name: null, span: null, theirs: null, say: "Hi.", shot: null, onScreen: null, repair: null, frame: null };
    expect(remixPlanText({ why: null, plan: [], blueprintId: null, variant: 0 }, [row], null)).toBe("Yours: “Hi.”");
  });
});
