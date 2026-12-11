/** @vitest-environment happy-dom */
/**
 * /dev/answers draws each state of the answer-system drawing from the fixtures, inside the real
 * "Attila" turn, with the real pack. Nothing here sends anything.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/dev/answers",
  useSearchParams: () => new URLSearchParams(),
}));

import { DevAnswers } from "../dev-answers";

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute("data-theme");
});

describe("/dev/answers states", () => {
  it("p3: three hooks, not simulated", () => {
    render(<DevAnswers state="p3" skin="light" frames={null} />);
    expect(screen.getByRole("heading", { name: "Attila" })).toBeInTheDocument();
    expect(screen.getByText("3 hooks for a video about meal prep for busy students")).toBeInTheDocument();
    // The pack's header counts its rows until one is simulated (thread feel §4.7).
    expect(screen.getByText("3 hooks")).toBeInTheDocument();
    // No cost anywhere (owner 2026-11-27): not in the header, not on the primary.
    expect(screen.queryByText(/credit/i)).toBeNull();
    expect(screen.getByRole("button", { name: "Test all 3" })).not.toHaveTextContent(/credit/i);
    expect(screen.getByRole("button", { name: "Follow up: More hooks" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Open: / })).toHaveLength(3);
  });

  it("p4: the queue at 2 of 3", () => {
    render(<DevAnswers state="p4" skin="light" frames={null} />);
    // The header's words, the card's one progress indicator (owner 2026-12-10).
    expect(screen.getByText("Testing 2 of 3")).toHaveAttribute("data-part", "pack-status");
    // Hook 1 landed: its number as plain text, never a link (the result is in its sheet): the pack card holds no link.
    expect(screen.getByRole("img", { name: "30% would stop to watch" })).toBeInTheDocument();
    expect(within(document.querySelector<HTMLElement>('[data-answer="card"]')!).queryAllByRole("link")).toHaveLength(0);
    expect(document.querySelector('[data-gauge="running"] [data-part="test-bar"]')).not.toBeNull();
    expect(screen.queryByRole("button", { name: /Test all/ })).toBeNull();
  });

  it("p5: the seals' numbers, Best on hook 3, the sentence", () => {
    render(<DevAnswers state="p5" skin="light" frames={null} />);
    for (const n of [30, 22, 45]) expect(screen.getByRole("img", { name: `${n}% would stop to watch` })).toBeInTheDocument();
    // The pack card holds no link.
    expect(within(document.querySelector<HTMLElement>('[data-answer="card"]')!).queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByText("Best")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Script the best" })).not.toHaveTextContent(/credit/i);
    expect(screen.getByText("Hook 3 leads by 15 points.")).toBeInTheDocument();
  });

  it("p12: four ideas, not simulated", () => {
    render(<DevAnswers state="p12" skin="light" frames={null} />);
    expect(screen.getByText("4 ideas for next week")).toBeInTheDocument();
    expect(screen.getByText("4 ideas")).toBeInTheDocument();
    expect(screen.getByText("Short sessions stick better.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Test all 4" })).not.toHaveTextContent(/credit/i);
  });

  it("p8: the video run, uploading done, the clock and 'Watch it run'", () => {
    render(<DevAnswers state="p8" skin="light" frames={null} />);
    expect(screen.getByText("Simulate this")).toBeInTheDocument();
    expect(screen.getByText("of about a minute")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Watch it run" })).toHaveAttribute("href", "/simulation/fixture-middle");
  });

  it.each(["p9", "d3"] as const)("%s: the recorded run's result through videoStateOf", (state) => {
    render(<DevAnswers state={state} skin="light" frames={null} />);
    expect(screen.getByRole("img", { name: "46% watch to the end" })).toBeInTheDocument();
    expect(screen.getByText("Half leave by 0:17.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open simulation" })).toHaveAttribute("href", "/simulation/fixture-middle");
  });

  it("p9 with frames: the first scene's frame is the poster", () => {
    const { container } = render(<DevAnswers state="p9" skin="light" frames="/dev-frames" />);
    expect(container.querySelector('[data-part="thumb"] img')).toHaveAttribute("src", "/dev-frames/0.jpg");
  });

  it("p9b: the run still loading shows no number", () => {
    render(<DevAnswers state="p9b" skin="light" frames={null} />);
    expect(screen.queryByRole("img", { name: /%/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Open simulation" })).toBeInTheDocument();
  });

  it("p10: the script, its opening not simulated", () => {
    render(<DevAnswers state="p10" skin="light" frames={null} />);
    expect(screen.getByText("Script an AI simulation video")).toBeInTheDocument();
    expect(screen.getByText("0:24")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Test the opening: / })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add your take" })).toBeInTheDocument();
  });

  it("p10b: the opening simulated", () => {
    render(<DevAnswers state="p10b" skin="light" frames={null} />);
    expect(screen.getByRole("img", { name: /% would stop to watch$/ })).toBeInTheDocument();
  });

  it("p11: the remix", () => {
    render(<DevAnswers state="p11" skin="light" frames={null} />);
    expect(screen.getByText("Remix @lacapture’s video")).toBeInTheDocument();
    expect(document.querySelector('[data-part="source-stats"]')).toHaveTextContent(/^10× their average · 154K views$/);
    expect(screen.getByRole("button", { name: "Script it" })).not.toHaveTextContent(/credit/i);
  });

  it("p11b: three remixes on a pager", () => {
    render(<DevAnswers state="p11b" skin="light" frames={null} />);
    expect(screen.getByRole("region", { name: "Remix 1 of 3" })).toBeInTheDocument();
  });

  // The fallback card's look, on a composed card's lines (in a thread a composed card has its own card, p16).
  it("p13: the fallback card", () => {
    render(<DevAnswers state="p13" skin="light" frames={null} />);
    expect(screen.getByText("Compare my two hooks")).toBeInTheDocument();
    expect(screen.getByText("Two hooks compared")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show all" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Your account")).toBeNull();
  });

  it("p16: the composed comparison, its receipts, and the closing line under it", () => {
    render(<DevAnswers state="p16" skin="light" frames={null} />);
    expect(screen.getByText("Comparison")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Confession opening" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^@im_roy_lee, / })).toBeInTheDocument();
    expect(screen.getByText(/^The confession wins for your format/)).toBeInTheDocument();
  });

  it("p16b: a composed brief with its drawer folded", () => {
    render(<DevAnswers state="p16b" skin="dark" frames={null} />);
    expect(screen.getByText("Brief")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show all" })).toHaveAttribute("aria-expanded", "false");
  });

  it("p16c: one video, one reading: the remix card and the comparison both say '154K views'", () => {
    render(<DevAnswers state="p16c" skin="dark" frames={null} />);
    // The remix card's original is the run's source strip (design pass 2026-12-10): it opens the video in the app.
    expect(screen.getByRole("button", { name: "Built on @lacapture" })).toHaveAccessibleDescription(/^154K views\b/);
    expect(screen.getByRole("link", { name: "@lacapture, 154K views. Opens the video in a new tab" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "@ethantianyiqi, 100×+ their followers · 26.2M views. Opens the video in a new tab" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/2\.4×|2594|\b0 views/);
  });

  it("p7: the hook's result page from the drawing's numbers", () => {
    render(<DevAnswers state="p7" skin="light" frames={null} />);
    expect(screen.getByRole("heading", { level: 1, name: "Hook" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "30% would stop to watch" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Would stop, by group" })).toBeInTheDocument();
    expect(screen.getByText("Silent viewers")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Built on @dij\.arc/ })).toHaveAttribute("href", "/clips/dij-arc");
  });

  it("p7l: loading; p7n: not here", () => {
    const { unmount } = render(<DevAnswers state="p7l" skin="light" frames={null} />);
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    unmount();
    render(<DevAnswers state="p7n" skin="light" frames={null} />);
    expect(screen.getByText("This simulation isn't here.")).toBeInTheDocument();
  });

  it("p6: hook 1 opened, tested: its video, the number, the groups, Full breakdown to the page; Copy and Save by the heading", () => {
    render(<DevAnswers state="p6" skin="light" frames={null} />);
    const hook1 = "I spent $40 on meal prep and it tasted like regret. Here is the $5 version that actually keeps me alive during finals.";
    const dialog = screen.getByRole("dialog", { name: hook1 });
    expect(within(dialog).getByRole("link", { name: "Full breakdown" })).toHaveAttribute("href", "/dev/answers?state=p7");
    expect(dialog.querySelector('[data-part="audience-number"]')).toHaveTextContent("30% would stop to watch");
    expect(within(dialog).getByText("Stop most")).toBeInTheDocument();
    expect(dialog.querySelector('[data-sheet="built-on"]')).toHaveTextContent(/^Built on @dij\.arc/);
    // Tested: no Test any more; Script this one alone.
    expect(within(dialog).queryByRole("button", { name: "Test" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Copy" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save" })).toHaveAttribute("aria-pressed", "false");
    expect(within(dialog).getByRole("button", { name: "Script this one" })).toBeInTheDocument();
  });

  it("p6b: the same hook not tested: Script this one and the secondary Test, no cost shown", () => {
    render(<DevAnswers state="p6b" skin="light" frames={null} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Test" })).not.toHaveTextContent(/credit/i);
    expect(within(dialog).getByRole("button", { name: "Script this one" })).toBeInTheDocument();
  });

  it("p6i: an idea opened", () => {
    render(<DevAnswers state="p6i" skin="light" frames={null} />);
    const dialog = screen.getByRole("dialog", { name: "The Two-Hour Study Lie" });
    expect(dialog.querySelector('[data-sheet="take"]')).not.toBeNull();
    expect(dialog.querySelector('[data-sheet="format"]')).toHaveTextContent(/^Format: /);
    // The idea's third action, kept and quiet (reported, owner 2026-12-10).
    expect(within(dialog).getByRole("button", { name: "Write hooks" })).toBeInTheDocument();
  });

  it("p6: the page holds the sheet open itself, so Escape closes it", async () => {
    render(<DevAnswers state="p6" skin="light" frames={null} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("paints the asked skin on <html>", () => {
    render(<DevAnswers state="p5" skin="dark" frames={null} />);
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
  });
});

// Depth one tap away (thread depth §3), for looking at: nothing is sent.
describe("/dev/answers: depth", () => {
  const proven = () => [...document.querySelectorAll<HTMLElement>('[data-part="row-proof"]')];
  const names = () => [...document.querySelectorAll('[data-part="beat-name"]')].map((n) => n.textContent);

  it("p3: hook 1 shows the video it is built on, the other two nothing", () => {
    render(<DevAnswers state="p3" skin="light" frames={null} />);
    const rows = screen.getAllByRole("listitem");
    expect(proven()).toHaveLength(1);
    expect(within(rows[0]!).getByText("@dij.arc · 21K views")).toBeInTheDocument();
    expect(rows[0]!.querySelector('[data-part="row-proof"] img')).toHaveAttribute("src", "/covers/c8.jpg");
  });

  it("p3v: a cover and views, views without a cover, a cover without views", () => {
    render(<DevAnswers state="p3v" skin="light" frames={null} />);
    const [a, b, c] = proven();
    expect(a).toHaveTextContent(/^@dij\.arc · 21K views$/);
    expect(a!.querySelector("img")).not.toBeNull();
    expect(b).toHaveTextContent(/^@creator_one · 854K views$/);
    expect(b!.querySelector("img")).toBeNull();
    expect(c).toHaveTextContent(/^@creator_two$/);
    expect(c!.querySelector("img")).toHaveAttribute("src", "/covers/c9.jpg");
  });

  it("p10: today's script, its beats named, no 'How to film it'", () => {
    render(<DevAnswers state="p10" skin="light" frames={null} />);
    expect(names()).toEqual(["Hook", "Setup", "Turn", "Payoff", "Call to action"]);
    expect(screen.queryByRole("button", { name: "How to film it" })).toBeNull();
  });

  it("p10c: cues and a plan; pressing 'How to film it' opens the sheet, Escape closes it", async () => {
    render(<DevAnswers state="p10c" skin="light" frames={null} />);
    expect(names()).toHaveLength(5);
    const button = screen.getByRole("button", { name: "How to film it" });
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog", { name: "How to film it" });
    expect([...dialog.querySelectorAll("section[data-sheet] h3")].map((h) => h.textContent)).toEqual(["Beat by beat", "The shoot"]);
    expect([...dialog.querySelectorAll('[data-sheet="film-beat"] h4')].map((h) => h.textContent)).toEqual(["Hook", "Turn", "Call to action"]);
    expect([...dialog.querySelectorAll('[data-sheet="film-plan"] dt')].map((dt) => dt.textContent)).toEqual(["Shots", "On screen", "Setup", "Edit"]);
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(button);
  });

  it("p10p: a plan with no edit and no cues: the plan's three rows alone", async () => {
    render(<DevAnswers state="p10p" skin="light" frames={null} />);
    fireEvent.click(screen.getByRole("button", { name: "How to film it" }));
    const dialog = await screen.findByRole("dialog", { name: "How to film it" });
    expect(dialog.querySelectorAll('[data-sheet="film-beat"]')).toHaveLength(0);
    expect([...dialog.querySelectorAll("section[data-sheet] h3")].map((h) => h.textContent)).toEqual(["The shoot"]);
    expect([...dialog.querySelectorAll('[data-sheet="film-plan"] dt')].map((dt) => dt.textContent)).toEqual(["Shots", "On screen", "Setup"]);
  });
});

// A remix's "How to film it" (thread depth, second part §4), for looking at: the beats come from a
// fixed answer (`loadBeats`), so nothing is fetched.
describe("/dev/answers: a remix's How to film it", () => {
  const kinds = (d: HTMLElement) =>
    [...d.querySelectorAll<HTMLElement>("[data-sheet^='film-'], [data-part='film-ghost']")].map((r) => r.getAttribute("data-sheet") ?? "ghost");

  it("p11c: a decode, beats and a plan; the beats read from the fixed answer, ghost rows first; nothing fetched", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    try {
      render(<DevAnswers state="p11c" skin="light" frames={null} />);
      // The card's original, with a cover this site serves, and the format under its stats.
      const strip = screen.getByRole("button", { name: "Built on @creator_one" });
      expect(strip.querySelector('[data-part="cover"] img')).toHaveAttribute("src", "/landing/c8.webp");
      expect(strip.querySelector('[data-part="format"]')).toHaveTextContent(/^Format: A dare, then The reveal, then The recipe$/);
      const button = screen.getByRole("button", { name: "How to film it" });
      fireEvent.click(button);
      const dialog = await screen.findByRole("dialog", { name: "How to film it" });
      expect(kinds(dialog)).toEqual(["film-why", "film-beats", "ghost", "ghost", "film-plan"]);
      // The why opens on the original's strip; its decode is as long as a real run's: folded, one "More".
      expect(within(dialog.querySelector<HTMLElement>('[data-sheet="film-why"]')!).getByRole("button", { name: "Built on @creator_one" })).toBeInTheDocument();
      expect(within(dialog).getAllByRole("button", { name: "More" })).toHaveLength(1);
      await waitFor(() => expect(dialog.querySelector("[aria-busy]")).toBeNull(), { timeout: 5000 });
      const beats = [...dialog.querySelectorAll<HTMLElement>('[data-sheet="film-remix-beat"]')];
      expect(beats.map((b) => b.querySelector("h4")?.textContent)).toEqual(["Hook", "Setup", "Turn", "Close"]);
      // The read as a real one answers: their line beside yours, a still from the original at each beat.
      expect(beats.map((b) => b.querySelector('[data-fact="theirs"]')?.textContent)).toEqual([
        "“Jake, if you scroll past this, I’m eating your leftover pizza.”",
        "“Three ingredients. One pan. Ten minutes.”",
        "“Wait for it…”",
        "“Your move, Jake.”",
      ]);
      expect(beats.map((b) => b.querySelector('[data-part="beat-frame"] img')?.getAttribute("src"))).toEqual([
        "/landing/c8.webp",
        "/landing/c2.webp",
        "/landing/c4.webp",
        "/landing/c7.webp",
      ]);
      expect(kinds(dialog).at(-1)).toBe("film-plan");
      fireEvent.keyDown(dialog, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(document.activeElement).toBe(button);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("p11d: a decode only: the sheet is the why row alone", async () => {
    render(<DevAnswers state="p11d" skin="light" frames={null} />);
    fireEvent.click(screen.getByRole("button", { name: "How to film it" }));
    const dialog = await screen.findByRole("dialog", { name: "How to film it" });
    expect(kinds(dialog)).toEqual(["film-why"]);
    expect(within(dialog).queryByRole("button", { name: "More" })).toBeNull();
  });

  it("p11: today's remix has neither, so no button", () => {
    render(<DevAnswers state="p11" skin="light" frames={null} />);
    expect(screen.queryByRole("button", { name: "How to film it" })).toBeNull();
  });
});

// Remix page plan, Task 7: `remixPage=1` forces the remix page's switch on for this page, so p11, p11b and p11c
// draw the chat's pointer to each remix's page; without it they are today's cards whatever the build's switch.
describe("/dev/answers: the remix's pointer (remixPage=1)", () => {
  const open = () => screen.getByRole("link", { name: /^Open\b/ });

  it("p11: the camera remix points to its page", () => {
    render(<DevAnswers state="p11" skin="light" frames={null} remixPage />);
    expect(screen.getByText("Remix of @lacapture")).toBeInTheDocument();
    expect(screen.getByText("154K views")).toBeInTheDocument();
    expect(open()).toHaveAttribute("href", "/remix/bp-dev-camera?v=0");
    expect(open()).toHaveAccessibleName("Open remix of @lacapture");
    expect(screen.getByRole("button", { name: "Script it" })).toBeInTheDocument();
    // Polish round 1 (owner 2026-12-11): the hook's test is back on the pointer.
    expect(screen.getByRole("button", { name: /^Test the hook/ })).toBeInTheDocument();
  });

  it("p11b: three versions of one run, each page's Open its own version", () => {
    render(<DevAnswers state="p11b" skin="light" frames={null} remixPage />);
    const hrefs = [open().getAttribute("href")];
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    hrefs.push(open().getAttribute("href"));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    hrefs.push(open().getAttribute("href"));
    expect(hrefs).toEqual(["/remix/bp-dev-run1?v=0", "/remix/bp-dev-run1?v=1", "/remix/bp-dev-run1?v=2"]);
    expect(screen.getByRole("region", { name: "Remix 3 of 3" })).toBeInTheDocument();
  });

  it("p11c: its page's version, the still this site serves, and no How to film it", () => {
    const { container } = render(<DevAnswers state="p11c" skin="light" frames={null} remixPage />);
    expect(open()).toHaveAttribute("href", "/remix/bp-fixture-01?v=1");
    expect(screen.getByText("Remix of @creator_one")).toBeInTheDocument();
    expect(container.querySelector('[data-part="cover"] img')).toHaveAttribute("src", "/landing/c8.webp");
    expect(screen.queryByRole("button", { name: "How to film it" })).toBeNull();
  });

  it.each(["p11", "p11b", "p11c"] as const)("%s without it: today's card, no Open", (state) => {
    render(<DevAnswers state={state} skin="light" frames={null} />);
    expect(screen.queryByRole("link", { name: /^Open\b/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Script it" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Test the hook/ })).toBeInTheDocument();
  });
});

// The account read's own card (thread depth, second part §3), for looking at: nothing is sent.
describe("/dev/answers: the account read", () => {
  const part = (name: string) => document.querySelector<HTMLElement>(`[data-part="${name}"]`);

  it("p14: everything: who, what works, to fix, the habits, the button and the account's chip", () => {
    render(<DevAnswers state="p14" skin="light" frames={null} />);
    expect(screen.getByText("Read my account")).toBeInTheDocument();
    expect(part("account-who")).toHaveTextContent("@creator_one12.4K followers · 86 videos");
    expect(within(part("account-works")!).getAllByRole("listitem")).toHaveLength(2);
    expect(part("account-works")!.querySelectorAll('[data-part="account-cover"] img')).toHaveLength(2);
    expect(within(part("account-fix")!).getByText("The middle loses people. Tighten it and cut the dead air.")).toBeInTheDocument();
    expect(part("account-habits")).toHaveTextContent("21 of 30 videos are 30 s or shorter. Three videos open with “How I…”.");
    expect(part("account-avatar")!.querySelector("img")).toHaveAttribute("src", "/avatars/creator-one.jpg");
    // As in a thread (every handler here does nothing), so the button is not drawn disabled.
    expect(screen.getByRole("button", { name: "Ideas from what works" })).toBeEnabled();
    // No chip that starts an Ideas run under it (fix round 1): the card's button does.
    expect(screen.getByRole("button", { name: "Follow up: Where am I weakest?" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Follow up: Ideas that fit me" })).toBeNull();
  });

  it("p15: no fix, no covers, no picture", () => {
    render(<DevAnswers state="p15" skin="light" frames={null} />);
    expect(part("account-fix")).toBeNull();
    expect(screen.queryByText("To fix")).toBeNull();
    // No cover given: each tile shows the video mark (fix round 3, spec §3 point 2). Was (round 2): no tiles.
    expect(part("account-works")!.querySelectorAll('[data-part="account-cover"]')).toHaveLength(2);
    expect(part("account-works")!.querySelectorAll('[data-part="account-cover-mark"]')).toHaveLength(2);
    expect(part("account-works")!.querySelectorAll("img")).toHaveLength(0);
    expect(part("account-avatar")).toHaveTextContent(/^CR$/);
    expect(part("account-habits")).toHaveTextContent(/^18 of 30 videos are longer than 30 s\.$/);
    expect(screen.getByRole("button", { name: "Ideas from what works" })).toBeInTheDocument();
  });

  it("p14: pressing the button sends nothing", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    try {
      render(<DevAnswers state="p14" skin="light" frames={null} />);
      fireEvent.click(screen.getByRole("button", { name: "Ideas from what works" }));
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// The wait and the landing (spec 2026-12-07 §3), for looking at: nothing is sent.
describe("/dev/answers: the wait (the rail, spec §9)", () => {
  const steps = () => [...document.querySelectorAll<HTMLElement>('[data-part="run-step"]')];
  const wordsOf = () => steps().map((s) => s.querySelector('[data-part="step-words"]')!.textContent);
  const statusesOf = () => steps().map((s) => s.dataset.status);
  const plannedOf = () => [...document.querySelectorAll('[data-part="run-step-planned"] [data-part="step-words"]')].map((e) => e.textContent);
  const working = () => document.querySelector<HTMLElement>('[data-part="run-working"]');
  const outline = () => document.querySelector("[data-outline]");
  const cards = () => document.querySelectorAll('[data-answer="card"]');
  const clockOn = (row: HTMLElement) => row.querySelector('[data-part="step-note"]');

  it("w1: before any step, \"Thinking\" with the run's clock; no step, no card", () => {
    render(<DevAnswers state="w1" skin="light" frames={null} />);
    expect(screen.getByRole("heading", { name: "Attila" })).toBeInTheDocument();
    expect(working()!.querySelector('[data-part="step-words"]')).toHaveTextContent(/^Thinking$/);
    // The page opens 41 s into the run.
    expect(clockOn(working()!)).toHaveTextContent(/^4\d+s$/);
    expect(steps()).toHaveLength(0);
    expect(outline()).toBeNull();
    expect(cards()).toHaveLength(0);
  });

  it("w2: the find step working, its six slots empty, then the compared covers in them; the rest of the plan dim", () => {
    vi.useFakeTimers();
    try {
      render(<DevAnswers state="w2" skin="light" frames={null} />);
      expect(wordsOf()).toEqual(["Looking through proven videos"]);
      expect(statusesOf()).toEqual(["active"]);
      expect(plannedOf()).toEqual(["Picking the video to build on", "Writing hooks"]);
      expect(steps()[0]!.querySelectorAll('[data-part="step-slot"]')).toHaveLength(6);
      act(() => {
        vi.advanceTimersByTime(1_400);
      });
      expect(steps()[0]!.querySelectorAll('[data-part="step-slot"]')).toHaveLength(0);
      expect(steps()[0]!.querySelectorAll('[data-part="step-cover"] img')).toHaveLength(6);
    } finally {
      vi.useRealTimers();
    }
  });

  it("w3: found (all six covers), picked with its cover, writing on its shape with the clock", () => {
    render(<DevAnswers state="w3" skin="light" frames={null} />);
    expect(wordsOf()).toEqual(["Looked through proven videos", "Picked the video to build on", "Writing hooks on its shape"]);
    expect(statusesOf()).toEqual(["done", "done", "active"]);
    expect(steps()[0]!.querySelectorAll('[data-part="step-cover"] img')).toHaveLength(6);
    expect(steps()[1]!.querySelector('[data-part="step-chip-picture"] img')).not.toBeNull();
    expect(steps()[1]).toHaveTextContent("@study.with.nia · 2.1M views");
    expect(clockOn(steps()[2]!)).toHaveTextContent(/^\d+s$/);
    expect(document.querySelectorAll('[data-part="step-note"]')).toHaveLength(1);
    expect(plannedOf()).toEqual([]);
  });

  it("w4: a script from a hook is carried — found the hook's video, no covers, on the same video, on its beats", () => {
    render(<DevAnswers state="w4" skin="light" frames={null} />);
    expect(wordsOf()).toEqual(["Found the video it was built on", "Building on the same video", "Writing your script on its beats"]);
    expect(statusesOf()).toEqual(["done", "done", "active"]);
    expect(steps()[0]!.querySelector('[data-part="step-evidence"]')).toBeNull();
    expect(steps()[1]).toHaveTextContent("@study.with.nia · 2.1M views");
  });

  it("w5: the remix's post as its source chip, then working out why it worked over its frames, some still to come; reworking it dim", () => {
    render(<DevAnswers state="w5" skin="light" frames={null} />);
    expect(wordsOf()).toEqual(["Got the video", "Working out why it worked"]);
    expect(steps()[0]!.querySelector('[data-part="step-chip"]')).toHaveTextContent("@creator_one · 854K views");
    expect(steps()[1]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(3);
    expect(steps()[1]!.querySelectorAll('[data-part="step-slot"]')).toHaveLength(3);
    expect(plannedOf()).toEqual(["Reworking it for your audience"]);
  });

  it("w5p: the post's chip while the video is still being fetched, then the decode's six slots, then its frames landing", () => {
    vi.useFakeTimers();
    try {
      render(<DevAnswers state="w5p" skin="light" frames={null} />);
      expect(wordsOf()).toEqual(["Getting the video"]);
      expect(statusesOf()).toEqual(["active"]);
      expect(steps()[0]!.querySelector('[data-part="step-chip"]')).toHaveTextContent("@creator_one · 854K views");
      expect(plannedOf()).toEqual(["Working out why it worked", "Reworking it for your audience"]);
      act(() => {
        vi.advanceTimersByTime(1_600);
      });
      expect(wordsOf()).toEqual(["Got the video", "Working out why it worked"]);
      expect(steps()[1]!.querySelectorAll('[data-part="step-slot"]')).toHaveLength(6);
      act(() => {
        vi.advanceTimersByTime(4_000);
      });
      expect(steps()[1]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(6);
      expect(steps()[1]!.querySelectorAll('[data-part="step-slot"]')).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("w5f / w5o: an answered remix — \"Built on @creator_one · 3 steps\" above its card; w5o opens it: the chip, the frames, the check on the last", () => {
    const { unmount } = render(<DevAnswers state="w5f" skin="light" frames={null} />);
    expect(screen.getByRole("button", { name: "Built on @creator_one · 3 steps" })).toHaveAttribute("aria-expanded", "false");
    expect(steps()).toHaveLength(0);
    unmount();
    render(<DevAnswers state="w5o" skin="light" frames={null} />);
    expect(screen.getByRole("button", { name: "Hide earlier steps" })).toHaveAttribute("aria-expanded", "true");
    expect(wordsOf()).toEqual(["Got the video", "Worked out why it worked", "Reworked it for your audience"]);
    expect(steps()[0]!.querySelector('[data-part="step-chip"]')).toHaveTextContent("@creator_one");
    expect(steps()[1]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(6);
    expect(steps()[1]!.querySelectorAll('[data-part="step-slot"]')).toHaveLength(0);
    expect(steps()[2]!.querySelector('[data-part="step-check"]')).not.toBeNull();
  });

  it("w6: explore's first step; checking them dim", () => {
    render(<DevAnswers state="w6" skin="light" frames={null} />);
    expect(wordsOf()).toEqual(["Finding videos"]);
    expect(plannedOf()).toEqual(["Checking them against your audience"]);
    expect(cards()).toHaveLength(0);
  });

  it("w7: a chat that searched the web — its question under it, the pages by domain — then looks through proven videos; nothing planned", () => {
    render(<DevAnswers state="w7" skin="light" frames={null} />);
    expect(wordsOf()).toEqual(["Searched the web", "Read these pages", "Looking through proven videos"]);
    expect(steps()[0]!.querySelector('[data-part="step-query"]')).toHaveTextContent("best time to post on TikTok this week");
    expect([...steps()[1]!.querySelectorAll('[data-part="step-page"]')].map((p) => p.textContent)).toEqual(["later.com", "sproutsocial.com", "buffer.com", "digiday.com"]);
    expect(plannedOf()).toEqual([]);
  });

  it("wa / wap: the account read's two phases (one live dot); the profile picture once found, then the post covers once read", () => {
    const { unmount } = render(<DevAnswers state="wa" skin="light" frames={null} />);
    expect(statusesOf()).toEqual(["active", "active"]);
    expect(document.querySelectorAll(".bg-accent")).toHaveLength(1);
    unmount();
    vi.useFakeTimers();
    try {
      render(<DevAnswers state="wap" skin="light" frames={null} />);
      expect(wordsOf()).toEqual(["Found your profile", "Reading your recent posts"]);
      expect(steps()[0]).toHaveTextContent("@nia.makes · 48K followers");
      expect(steps()[1]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(0);
      act(() => {
        vi.advanceTimersByTime(900);
      });
      expect(wordsOf()).toEqual(["Found your profile", "Read your recent posts"]);
      expect(statusesOf()).toEqual(["done", "done"]);
      expect(steps()[1]!.querySelectorAll('[data-part="step-cover"] img')).toHaveLength(6);
    } finally {
      vi.useRealTimers();
    }
  });

  it("wt: a video test's frames fill the filmstrip's slots one after another (PR B's shape)", () => {
    vi.useFakeTimers();
    try {
      render(<DevAnswers state="wt" skin="light" frames={null} />);
      expect(wordsOf()).toEqual(["Got your video", "Watching it frame by frame"]);
      expect(steps()[1]!.querySelectorAll('[data-part="step-slot"]')).toHaveLength(9);
      act(() => {
        vi.advanceTimersByTime(3_500);
      });
      expect(steps()[1]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(5);
      expect(steps()[1]!.querySelectorAll('[data-part="step-slot"]')).toHaveLength(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it("wl: starts as w3, then the p3 pack lands with its steps folded to one line above it; nothing is sent", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    vi.useFakeTimers();
    try {
      render(<DevAnswers state="wl" skin="light" frames={null} />);
      expect(statusesOf()).toEqual(["done", "done", "active"]);
      expect(document.querySelector("[data-thread-landing]")).toBeNull();
      act(() => {
        vi.advanceTimersByTime(2_499);
      });
      expect(steps()).toHaveLength(3);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(steps()).toHaveLength(0);
      expect(outline()).toBeNull();
      const line = screen.getByRole("button", { name: "Built on @study.with.nia · 3 steps" });
      const group = document.querySelector<HTMLElement>("[data-thread-landing]")!;
      expect(line.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(group.style.getPropertyValue("--landed")).toBe("0ms");
      expect(screen.getByText("3 hooks")).toBeInTheDocument();
      const rows = [...group.querySelectorAll<HTMLElement>("li")];
      expect(rows.map((r) => r.style.getPropertyValue("--i"))).toEqual(["0", "1", "2"]);
      expect(screen.getByRole("button", { name: /^Test all 3/ }).closest<HTMLElement>(".land")!.style.getPropertyValue("--i")).toBe("3");
      expect(screen.getByTestId("followup-row").closest<HTMLElement>(".land")!.style.getPropertyValue("--i")).toBe("6");
      // Attila's pick comes in after the button and before the chips.
      expect(document.querySelector<HTMLElement>('[data-part="pack-pick"]')!.style.getPropertyValue("--i")).toBe("4");
      fireEvent.click(line);
      expect(screen.getByRole("button", { name: "Hide earlier steps" })).toHaveAttribute("aria-expanded", "true");
      expect(wordsOf()).toEqual(["Looked through proven videos", "Picked the video to build on", "Wrote hooks on its shape"]);
      fireEvent.click(screen.getByRole("button", { name: /^Test all 3/ }));
      fireEvent.click(screen.getByRole("button", { name: "Follow up: More hooks" }));
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("wc / wo: an answered chat — one line, \"Searched the web · 2 steps\", above the answer; wo opens it (\"Hide earlier steps\", the check on the last)", () => {
    const { unmount } = render(<DevAnswers state="wc" skin="light" frames={null} />);
    expect(screen.getByRole("button", { name: "Searched the web · 2 steps" })).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector(".md")).toHaveTextContent("Weekday mornings");
    expect(steps()).toHaveLength(0);
    unmount();
    render(<DevAnswers state="wo" skin="light" frames={null} />);
    expect(screen.getByRole("button", { name: "Hide earlier steps" })).toHaveAttribute("aria-expanded", "true");
    expect(steps()).toHaveLength(2);
    expect(steps()[1]!.querySelector('[data-part="step-check"]')).not.toBeNull();
  });

  it("wf: a run that stopped while writing, reopened: open, the cross where it stopped, no check, no live dot", () => {
    render(<DevAnswers state="wf" skin="light" frames={null} />);
    expect(statusesOf()).toEqual(["done", "done", "failed"]);
    expect(document.querySelector('[data-part="step-check"]')).toBeNull();
    expect(document.querySelector(".bg-accent")).toBeNull();
  });

  it.each(["w1", "w2", "w3", "w4", "w5", "w5p", "w5f", "w5o", "w6", "w7", "wa", "wap", "wt", "wl", "wc", "wo", "wf"] as const)(
    "%s: coral only as the one live dot, and no count of what was pulled",
    (state) => {
      const { container } = render(<DevAnswers state={state} skin="dark" frames={null} />);
      const coral = [...container.querySelectorAll("*")].filter((el) => /accent|coral/.test(el.getAttribute("class") ?? ""));
      expect(coral.length).toBeLessThanOrEqual(1);
      for (const el of coral) expect(el.getAttribute("data-part")).toBe("step-node");
      expect(container.textContent).not.toMatch(/\b\d+\s+(videos|pages|outliers|posts|sources)\b/i);
    },
  );
});

// Attila's pick (spec 2026-11-25-maven-pick-design.md §3), for looking at: the line under the pack before
// the numbers, the measured line after, none without reasons; the plain reason in the hook's sheet.
describe("/dev/answers: Attila's pick", () => {
  const pick = () => document.querySelector<HTMLElement>('[data-part="pack-pick"]');
  const LINE = "Attila would post hook 1. Everyone has wasted money on food, so you want the cheap fix.";

  it("p3: the pack with reasons, not simulated: the line under the card", () => {
    render(<DevAnswers state="p3" skin="light" frames={null} />);
    expect(pick()).toHaveTextContent(LINE);
    expect(screen.queryByText(/leads by/)).toBeNull();
  });

  it("p4: one row simulated, the line stays", () => {
    render(<DevAnswers state="p4" skin="light" frames={null} />);
    expect(pick()).toHaveTextContent(LINE);
  });

  it("p5: the same pack fully simulated: the measured line, no pick", () => {
    render(<DevAnswers state="p5" skin="light" frames={null} />);
    expect(pick()).toBeNull();
    expect(screen.getByText("Hook 3 leads by 15 points.")).toBeInTheDocument();
  });

  it("p3n: a pack with no reasons (written before them): no line at all", () => {
    render(<DevAnswers state="p3n" skin="light" frames={null} />);
    expect(screen.getByText("3 hooks")).toBeInTheDocument();
    expect(pick()).toBeNull();
    expect(screen.queryByText(/Attila would post|leads by|is ahead by|a tie/)).toBeNull();
  });

  it("p6b: hook 1's sheet shows its plain reason whole under Why it works", () => {
    render(<DevAnswers state="p6b" skin="light" frames={null} />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Everyone has wasted money on food, so you want the cheap fix.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "More" })).toBeNull();
  });
});

// One proven video per run (spec 2026-12-07 §2), for looking at: nothing is sent.
describe("/dev/answers: one proven video per run", () => {
  const strip = () => screen.getByRole("button", { name: "Built on @mealprep.daily" });

  it("s3: '3 hooks', the source row under it, no control on a row (owner 2026-12-10), 'Pick' on hook 1, no row line", () => {
    render(<DevAnswers state="s3" skin="dark" frames={null} />);
    expect(strip()).toBeInTheDocument();
    expect(screen.getByText("3 hooks")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /^Test: / })).toHaveLength(0);
    expect(within(screen.getAllByRole("listitem")[0]!).getByText("Pick")).toBeInTheDocument();
    expect(document.querySelectorAll('[data-part="row-proof"]')).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Test all 3" })).toBeInTheDocument();
  });

  it("s4: 'Testing 2 of 3'; hook 1's number, hook 2 testing over its bar, hook 3 waiting", () => {
    render(<DevAnswers state="s4" skin="dark" frames={null} />);
    expect(screen.getByText("Testing 2 of 3")).toBeInTheDocument();
    const rows = screen.getAllByRole("listitem");
    expect(within(rows[0]!).getByRole("img", { name: "30% would stop to watch" })).toBeInTheDocument();
    // Hook 2 runs: its small bar; hook 3 waits: nothing drawn, its words not dimmed.
    expect(rows[1]!.querySelector('[data-part="row-status"] [data-part="test-bar"]')).not.toBeNull();
    expect(rows[2]!.querySelector('[data-part="row-status"]')!.textContent).toBe("");
    expect(within(rows[2]!).getByRole("button", { name: /^Open: / })).toHaveAccessibleDescription(/Waiting$/);
  });

  it("s5: every number, Best on hook 3, 'Script the best'", () => {
    render(<DevAnswers state="s5" skin="dark" frames={null} />);
    expect(within(screen.getAllByRole("listitem")[2]!).getByText("Best")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Script the best" })).toBeInTheDocument();
  });

  it("s5f: hook 2 couldn't test, said in its column; the retry is 'Test the rest'", () => {
    render(<DevAnswers state="s5f" skin="dark" frames={null} />);
    const row = screen.getAllByRole("listitem")[1]!;
    expect(within(row.querySelector<HTMLElement>('[data-part="row-status"]')!).getByText("Couldn't test")).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: /^Test: / })).toBeNull();
    expect(screen.getByRole("button", { name: "Test the rest" })).toBeInTheDocument();
  });

  it("s12: four ideas on one video's format: '4 ideas', the strip under it", () => {
    render(<DevAnswers state="s12" skin="dark" frames={null} />);
    expect(screen.getByText("4 ideas")).toBeInTheDocument();
    expect(strip()).toBeInTheDocument();
  });

  it("s6: the sheet on the run's video: Built on with their opening, then Script this one and Test", () => {
    render(<DevAnswers state="s6" skin="dark" frames={null} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector('[data-part="their-opening"]')).toHaveTextContent("Their opening: “Stop meal prepping on Sundays. Do this instead.”");
    expect(within(dialog).getByRole("button", { name: "Test" })).toBeInTheDocument();
  });

  it("p6r: the sheet while it runs: the ring and 'Testing'", () => {
    render(<DevAnswers state="p6r" skin="dark" frames={null} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector('[data-audience="running-ring"]')).not.toBeNull();
    expect(dialog.querySelector('[data-part="audience-status"]')).toHaveTextContent(/^Testing$/);
  });

  it("p6f: 'Couldn't test' and Test again, which it describes", () => {
    render(<DevAnswers state="p6f" skin="dark" frames={null} />);
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Test" })).toHaveAccessibleDescription("Couldn't test");
  });

  it("s10: the script's compact strip and 'Test the opening'; s10r: the opening testing", () => {
    const { unmount } = render(<DevAnswers state="s10" skin="dark" frames={null} />);
    // The ask a script run starts from, as p10's (final review F3; "Write the script for hook 1." was not one).
    expect(screen.getByText("Script an AI simulation video")).toBeInTheDocument();
    expect(screen.queryByText("Write the script for hook 1.")).toBeNull();
    expect(strip().querySelector('[data-part="cover"]')).toHaveClass("h-11", "w-8");
    expect(screen.getByRole("button", { name: /^Test the opening: / })).toBeInTheDocument();
    unmount();
    render(<DevAnswers state="s10r" skin="dark" frames={null} />);
    expect(screen.getByText("Script an AI simulation video")).toBeInTheDocument();
    expect(document.querySelector('[data-part="opening-test"]')).toHaveTextContent("Testing");
  });

  // RUN_SOURCE's address is a path on this site (Task 1 ruling), so its platform reads as unknown:
  // the preview's link is "Open the original", never "Open on TikTok".
  it("the strip's preview opens here and nothing is fetched", () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    try {
      render(<DevAnswers state="s3" skin="dark" frames={null} />);
      fireEvent.click(strip());
      expect(within(screen.getByRole("dialog")).getByRole("link", { name: /Open the original/ })).toBeInTheDocument();
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

// The remix hook's test in the script's slot (owner 2026-12-08), past p11's pill, for looking at: nothing is sent.
describe("/dev/answers: the remix hook's test", () => {
  const slot = () => document.querySelector<HTMLElement>('[data-part="hook-test"]')!;
  const HOOK = /^33% would stop to watch: open the result for I’m gonna show/;

  it("s11w: 'Waiting', not a control", () => {
    render(<DevAnswers state="s11w" skin="dark" frames={null} />);
    expect(screen.getByText("Remix @lacapture’s video")).toBeInTheDocument();
    expect(slot()).toHaveTextContent(/^Waiting$/);
    expect(within(slot()).queryByRole("button")).toBeNull();
  });

  it("s11r: 'Testing' over its bar, never 'Simulating'", () => {
    const { container } = render(<DevAnswers state="s11r" skin="dark" frames={null} />);
    expect(slot()).toHaveTextContent(/^Testing$/);
    expect(slot().querySelector('[data-part="test-bar"]')).not.toBeNull();
    expect(container.querySelector('[data-answer="card"]')!.textContent).not.toMatch(/Simulat/);
  });

  it("s11d: its number, one link to its page here, named number first", () => {
    render(<DevAnswers state="s11d" skin="dark" frames={null} />);
    expect(within(slot()).getByRole("link", { name: HOOK })).toHaveAttribute("href", "/dev/answers?state=p7");
    expect(within(slot()).getByRole("img", { name: "33% would stop to watch" })).toBeInTheDocument();
  });

  it("s11n: its number without a link (a test elsewhere in the thread still waits)", () => {
    render(<DevAnswers state="s11n" skin="dark" frames={null} />);
    expect(within(slot()).getByRole("img", { name: "33% would stop to watch" })).toBeInTheDocument();
    expect(within(slot()).queryByRole("link")).toBeNull();
  });

  it("s11f: 'Couldn't test' and the pill again", () => {
    render(<DevAnswers state="s11f" skin="dark" frames={null} />);
    expect(within(slot()).getByRole("button", { name: /^Test the hook: / })).toHaveAccessibleDescription("Couldn't test");
  });
});
