// src/components/thread-next/__tests__/run-steps.test.tsx
/** @vitest-environment happy-dom */
/**
 * RunSteps and StepsLine (loading steps spec 2026-12-07 §1, §9): a run's steps on the rail, each with
 * what it touched as chips at the old rail's size; one quiet line once the answer is in. Real
 * components; nothing is stood in for.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { RunSteps, StepsLine } from "../run-steps";
import type { RunStep } from "@/lib/tools/run-steps";

afterEach(cleanup);

const FOUND: RunStep = {
  id: "find",
  words: "Looked through proven videos",
  status: "done",
  evidence: { items: ["a", "b", "c"].map((x) => ({ kind: "video" as const, image: `https://cdn.example/${x}.jpg` })) },
};
const PICKED: RunStep = {
  id: "source",
  words: "Picked the video to build on",
  status: "done",
  evidence: { source: { handle: "nia.makes", image: "https://cdn.example/c.jpg", href: "https://www.tiktok.com/@nia.makes/video/1", metric: "2.1M views" } },
};
const WRITING: RunStep = { id: "write", words: "Writing hooks on its shape", status: "active" };
const SEARCHED: RunStep = { id: "tool:1:0", words: "Searched the web", status: "done", evidence: { query: "best time to post on TikTok" } };
const READ: RunStep = { id: "tool:1:0:read", words: "Read these pages", status: "done", evidence: { pages: ["later.com", "sproutsocial.com"] } };
const POST: RunStep = { id: "get", words: "Got the video", status: "done", evidence: { items: [{ kind: "video", image: "https://cdn.example/p.jpg", label: "creator_one", metric: "154K views", href: "https://www.tiktok.com/@creator_one/video/2" }] } };
const PROFILE: RunStep = { id: "profile", words: "Found your profile", status: "done", evidence: { items: [{ kind: "profile", image: "https://cdn.example/me.jpg", label: "nia.makes", metric: "48K followers" }] } };
const POSTS: RunStep = { id: "posts", words: "Reading your recent posts", status: "active", evidence: { items: [1, 2, 3, 4, 5, 6, 7].map((i) => ({ kind: "video" as const, image: `https://cdn.example/p${i}.jpg`, label: "nia.makes", metric: "1K views" })) } };
const FRAMES: RunStep = {
  id: "posts",
  words: "Read your recent posts",
  status: "done",
  evidence: { items: [{ kind: "frame", image: "https://cdn.example/f1.jpg", idx: 1 }, { kind: "frame", image: "https://cdn.example/f0.jpg", idx: 0 }] },
};
const FAILED: RunStep = { id: "write", words: "Writing hooks on its shape", status: "failed" };

const rows = () => [...document.querySelectorAll<HTMLElement>('[data-part="run-step"]')];
const words = (row: HTMLElement) => row.querySelector('[data-part="step-words"]')!.textContent;
const node = (row: HTMLElement) => row.querySelector<HTMLElement>('[data-part="step-node"]');

describe("RunSteps (the rail, spec §9)", () => {
  it("one row per step on the rail, in order; the step being worked on wears the coral dot, done steps a grey dot; a polite live region", () => {
    render(<RunSteps steps={[FOUND, PICKED, WRITING]} note="42s" />);
    expect(rows().map((r) => r.dataset.status)).toEqual(["done", "done", "active"]);
    expect(rows().map(words)).toEqual(["Looked through proven videos", "Picked the video to build on", "Writing hooks on its shape"]);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(node(rows()[2]!)!.className).toContain("bg-accent");
    expect(node(rows()[0]!)!.className).toContain("bg-foreground-muted");
    // The one accent on the list: the live dot (CLAUDE.md "Accent dosage": the single live-presence dot).
    expect(document.querySelectorAll(".bg-accent")).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent(/^Done: Looked through proven videos/);
    expect(rows()[2]).toHaveTextContent(/^Now: Writing hooks on its shape/);
  });

  // Final review (B8): the region reads only what changed, so a step whose status flips would be read as
  // its changed text alone ("Done"). Each step row is atomic: it is read whole, "Done: <words>".
  it("each step row is read whole when it changes (atomic), while the list reads only what changed", () => {
    const { rerender } = render(<RunSteps steps={[FOUND, WRITING]} note="3s" />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-atomic", "false");
    expect(rows().map((r) => r.getAttribute("aria-atomic"))).toEqual(["true", "true"]);
    rerender(<RunSteps steps={[FOUND, { ...WRITING, words: "Wrote hooks on its shape", status: "done" }]} />);
    expect(rows()[1]).toHaveAttribute("aria-atomic", "true");
    expect(rows()[1]).toHaveTextContent(/^Done: Wrote hooks on its shape$/);
  });

  it("the run's clock on the step being worked on only, right after its words", () => {
    render(<RunSteps steps={[FOUND, WRITING]} note="42s" />);
    expect(rows()[0]!.querySelector('[data-part="step-note"]')).toBeNull();
    expect(rows()[1]!.querySelector('[data-part="step-note"]')).toHaveTextContent(/^42s$/);
  });

  it("two steps working at once (the account read's phases): the first leads (coral, the clock); the other breathes as a ring", () => {
    render(
      <RunSteps
        steps={[
          { id: "profile", words: "Finding your profile", status: "active" },
          { id: "posts", words: "Reading your recent posts", status: "active" },
        ]}
        note="9s"
      />,
    );
    expect(document.querySelectorAll(".bg-accent")).toHaveLength(1);
    expect(node(rows()[0]!)!.className).toContain("bg-accent");
    expect(node(rows()[1]!)!.className).not.toContain("bg-accent");
    expect(node(rows()[1]!)!.className).toContain("animate-stage-breathe");
    expect(document.querySelectorAll('[data-part="step-note"]')).toHaveLength(1);
    expect(rows()[0]!.querySelector('[data-part="step-note"]')).toHaveTextContent("9s");
  });

  it("the compared videos: one strip of 9:16 covers, a sixth of the column each, at most 96 wide; pictures only", () => {
    render(<RunSteps steps={[FOUND]} note={null} />);
    const strip = rows()[0]!.querySelector<HTMLElement>('[data-part="step-covers"]')!;
    expect(strip.style.gridTemplateColumns).toBe("repeat(6, minmax(0, 96px))");
    const covers = [...strip.querySelectorAll<HTMLElement>('[data-part="step-cover"]')];
    expect(covers).toHaveLength(3);
    expect(covers[0]!.className).toContain("aspect-[9/16]");
    expect(rows()[0]).toHaveTextContent(/^Done: Looked through proven videos$/);
  });

  it("the slots a step will fill are drawn up front, outlined, and filled as its pictures land", () => {
    const looking: RunStep = { id: "find", words: "Looking through proven videos", status: "active", evidence: { slots: 6 } };
    const { rerender } = render(<RunSteps steps={[looking]} note={null} />);
    expect(rows()[0]!.querySelectorAll('[data-part="step-slot"]')).toHaveLength(6);
    expect(rows()[0]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(0);
    const two = ["a", "b"].map((x) => ({ kind: "video" as const, image: `https://cdn.example/${x}.jpg` }));
    rerender(<RunSteps steps={[{ ...looking, evidence: { slots: 6, items: two } }]} note={null} />);
    expect(rows()[0]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(2);
    expect(rows()[0]!.querySelectorAll('[data-part="step-slot"]')).toHaveLength(4);
  });

  it("a test's frames fill their own slots by index; more than six share the row (the old Test filmstrip)", () => {
    const frames: RunStep = {
      id: "watch",
      words: "Watching it frame by frame",
      status: "active",
      evidence: { slots: 9, items: [{ kind: "frame", image: "https://cdn.example/f2.jpg", idx: 2 }, { kind: "frame", image: "https://cdn.example/f0.jpg", idx: 0 }] },
    };
    render(<RunSteps steps={[frames]} note={null} />);
    const strip = rows()[0]!.querySelector<HTMLElement>('[data-part="step-covers"]')!;
    expect(strip.style.gridTemplateColumns).toBe("repeat(9, minmax(0, 96px))");
    const tiles = [...strip.children] as HTMLElement[];
    expect(tiles.map((t) => t.dataset.part)).toEqual(["step-cover", "step-slot", "step-cover", "step-slot", "step-slot", "step-slot", "step-slot", "step-slot", "step-slot"]);
    expect(tiles[0]!.querySelector("img")).toHaveAttribute("src", "https://cdn.example/f0.jpg");
    expect(tiles[2]!.querySelector("img")).toHaveAttribute("src", "https://cdn.example/f2.jpg");
  });

  it("the picked video: a large cover (72 × 128, 96 × 171 from md) beside its handle and its views, a link to the original in a new tab", () => {
    render(<RunSteps steps={[PICKED]} note={null} />);
    const chip = rows()[0]!.querySelector<HTMLElement>('[data-part="step-chip"]')!;
    expect(chip.dataset.kind).toBe("video");
    expect(chip).toHaveTextContent("@nia.makes · 2.1M views");
    const picture = chip.querySelector<HTMLElement>('[data-part="step-chip-picture"]')!;
    for (const c of ["h-32", "w-[72px]", "md:h-[171px]", "md:w-24", "rounded-lg"]) expect(picture.className).toContain(c);
    const link = chip.closest("a")!;
    expect(link).toHaveAttribute("href", "https://www.tiktok.com/@nia.makes/video/1");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("a source with an unsafe link is a chip, never a link", () => {
    render(<RunSteps steps={[{ ...PICKED, evidence: { source: { handle: "nia.makes", href: "javascript:alert(1)" } } }]} note={null} />);
    expect(rows()[0]!.querySelector("a")).toBeNull();
    expect(rows()[0]!.querySelector('[data-part="step-chip"]')).toHaveTextContent("@nia.makes");
  });

  it("one post (remix's) is a video chip; one profile a round 48 avatar chip", () => {
    const { unmount } = render(<RunSteps steps={[POST]} note={null} />);
    expect(rows()[0]!.querySelector('[data-part="step-chip"]')).toHaveTextContent("@creator_one · 154K views");
    expect(rows()[0]!.querySelector("a")).toHaveAttribute("href", "https://www.tiktok.com/@creator_one/video/2");
    unmount();
    render(<RunSteps steps={[PROFILE]} note={null} />);
    const chip = rows()[0]!.querySelector<HTMLElement>('[data-part="step-chip"]')!;
    expect(chip.dataset.kind).toBe("profile");
    expect(chip).toHaveTextContent("@nia.makes · 48K followers");
    const avatar = chip.querySelector<HTMLElement>('[data-part="step-chip-picture"]')!;
    expect(avatar.className).toContain("size-12");
    expect(avatar.className).toContain("rounded-full");
  });

  it("several posts are covers, every one the step carries; the account read's post covers (frames) in their order", () => {
    const { unmount } = render(<RunSteps steps={[POSTS]} note={null} />);
    expect(rows()[0]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(7);
    expect(rows()[0]!.querySelector('[data-part="step-chip"]')).toBeNull();
    unmount();
    render(<RunSteps steps={[FRAMES]} note={null} />);
    const imgs = [...rows()[0]!.querySelectorAll<HTMLImageElement>('[data-part="step-cover"] img')];
    expect(imgs.map((i) => i.getAttribute("src"))).toEqual(["https://cdn.example/f0.jpg", "https://cdn.example/f1.jpg"]);
  });

  it("a picture that fails to load becomes a plain tile and keeps its slot", () => {
    render(<RunSteps steps={[FOUND, PICKED]} note={null} />);
    const cover = rows()[0]!.querySelector<HTMLImageElement>('[data-part="step-cover"] img')!;
    fireEvent.error(cover);
    expect(rows()[0]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(3);
    expect(rows()[0]!.querySelectorAll('[data-part="step-cover"] img')).toHaveLength(2);
    const chipImg = rows()[1]!.querySelector<HTMLImageElement>('[data-part="step-chip-picture"] img')!;
    fireEvent.error(chipImg);
    expect(rows()[1]!.querySelector('[data-part="step-chip-picture"] img')).toBeNull();
    expect(rows()[1]!.querySelector('[data-part="step-chip-picture"]')).not.toBeNull();
  });

  it("a search's question is a dim line under its words; its pages by domain, each with the site's own icon on a light tile, fetched with no referrer; a failed icon shows the site's initial", () => {
    render(<RunSteps steps={[SEARCHED, READ]} note={null} />);
    expect(rows()[0]!.querySelector('[data-part="step-words"]')).toHaveTextContent(/^Searched the web$/);
    expect(rows()[0]!.querySelector('[data-part="step-query"]')).toHaveTextContent(/^best time to post on TikTok$/);
    const pages = [...rows()[1]!.querySelectorAll<HTMLElement>('[data-part="step-page"]')];
    expect(pages.map((p) => p.textContent)).toEqual(["later.com", "sproutsocial.com"]);
    const tile = pages[0]!.querySelector<HTMLElement>('[data-part="step-page-icon"]')!;
    expect(tile.className).toContain("bg-foreground");
    const icon = tile.querySelector("img")!;
    expect(icon.getAttribute("src")).toBe("https://later.com/favicon.ico");
    // The sites a creator searched are not told which page asked (decision 14).
    expect(icon.getAttribute("referrerpolicy")).toBe("no-referrer");
    fireEvent.error(icon);
    expect(tile.querySelector("img")).toBeNull();
    expect(tile).toHaveTextContent(/^l$/);
  });

  it("a page that is not a public site (an IP, localhost) is never drawn, so its icon is never asked for", () => {
    // The parser refuses these on the wire; a list handed in another way is refused here too.
    render(<RunSteps steps={[{ ...READ, evidence: { pages: ["192.168.1.1", "nas.localhost", "later.com"] } }]} note={null} />);
    const pages = [...rows()[0]!.querySelectorAll('[data-part="step-page"]')];
    expect(pages.map((p) => p.textContent)).toEqual(["later.com"]);
    expect([...document.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual(["https://later.com/favicon.ico"]);
  });

  it("a failed step reads as one, with a quiet cross; a list with no step working wears no accent", () => {
    const { container } = render(<RunSteps steps={[FOUND, PICKED, FAILED]} note={null} />);
    expect(rows()[2]).toHaveTextContent(/^Didn't finish: Writing hooks on its shape$/);
    expect(node(rows()[2]!)).toBeNull();
    for (const el of container.querySelectorAll("*")) expect(el.getAttribute("class") ?? "").not.toMatch(/accent|coral/);
  });

  it("on a fixed pipeline, the steps not reached yet follow dim, with hollow rings; they are not the run's steps", () => {
    render(<RunSteps steps={[{ id: "find", words: "Looking through proven videos", status: "active" }]} plan="hooks" note="3s" />);
    const planned = [...document.querySelectorAll<HTMLElement>('[data-part="run-step-planned"]')];
    expect(planned.map((r) => r.querySelector('[data-part="step-words"]')!.textContent)).toEqual(["Picking the video to build on", "Writing hooks"]);
    expect(planned.every((r) => r.dataset.status === "pending")).toBe(true);
    expect(planned[0]!.querySelector('[data-part="step-words"]')!.className).toContain("text-foreground-muted");
    expect(planned[0]!.querySelector<HTMLElement>('[data-part="step-node"]')!.className).not.toContain("bg-");
    expect(rows()).toHaveLength(1);
  });

  it("a working row says the run works when no step does: its words and the clock, the coral dot; with no words it is hidden from readers", () => {
    const { rerender } = render(<RunSteps steps={[]} working="Thinking" note="2s" />);
    const row = () => document.querySelector<HTMLElement>('[data-part="run-working"]')!;
    expect(row().querySelector('[data-part="step-words"]')).toHaveTextContent(/^Thinking$/);
    expect(row().querySelector('[data-part="step-note"]')).toHaveTextContent(/^2s$/);
    expect(row().querySelector(".bg-accent")).not.toBeNull();
    expect(row()).not.toHaveAttribute("aria-hidden");
    rerender(<RunSteps steps={[FOUND]} working="" note="2s" />);
    expect(row()).toHaveAttribute("aria-hidden", "true");
    // A step working says it itself: no working row beside it.
    rerender(<RunSteps steps={[FOUND, WRITING]} working="" note="2s" />);
    expect(document.querySelector('[data-part="run-working"]')).toBeNull();
  });

  it("not live (a list reopened after the answer): no live region", () => {
    render(<RunSteps steps={[FOUND]} note={null} live={false} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("StepsLine", () => {
  it("open from the start when asked (a stored list holding a failed step, decision 17): it reads \"Hide earlier steps\", no check on a stopped list", () => {
    render(<StepsLine steps={[FOUND, FAILED]} defaultOpen />);
    expect(screen.getByRole("button", { name: "Hide earlier steps" })).toHaveAttribute("aria-expanded", "true");
    expect(rows().map((r) => r.dataset.status)).toEqual(["done", "failed"]);
    expect(document.querySelector('[data-part="step-check"]')).toBeNull();
  });

  it("one quiet line, 'Built on @handle · N steps'; a tap opens the list in place (\"Hide earlier steps\", the check on the last step only), another folds it", () => {
    render(<StepsLine steps={[FOUND, PICKED, { ...WRITING, words: "Wrote hooks on its shape", status: "done" }]} />);
    const line = screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" });
    expect(line).toHaveAttribute("aria-expanded", "false");
    expect(rows()).toHaveLength(0);
    fireEvent.click(line);
    expect(line).toHaveAttribute("aria-expanded", "true");
    expect(line).toHaveTextContent(/^Hide earlier steps$/);
    expect(rows()).toHaveLength(3);
    expect(document.querySelectorAll('[data-part="step-check"]')).toHaveLength(1);
    expect(rows()[2]!.querySelector('[data-part="step-check"]')).not.toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    // A finished list plans nothing and wears no live dot.
    expect(document.querySelector(".bg-accent")).toBeNull();
    fireEvent.click(line);
    expect(rows()).toHaveLength(0);
  });

  it("a chat's line names its first step", () => {
    render(<StepsLine steps={[SEARCHED, READ]} />);
    expect(screen.getByRole("button", { name: "Searched the web · 2 steps" })).toBeInTheDocument();
  });

  it("no steps, no line", () => {
    const { container } = render(<StepsLine steps={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
