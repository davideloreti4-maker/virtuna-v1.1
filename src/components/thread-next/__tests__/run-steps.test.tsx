// src/components/thread-next/__tests__/run-steps.test.tsx
/** @vitest-environment happy-dom */
/**
 * RunSteps and StepsLine (loading steps spec 2026-12-07 §1): a run's steps as checkpoint lines, each with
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

describe("RunSteps", () => {
  it("one checkpoint line per step, in order; the working one carries the chat's working mark; a polite live region", () => {
    render(<RunSteps steps={[FOUND, PICKED, WRITING]} note="about 20 s" />);
    expect(rows().map((r) => r.dataset.status)).toEqual(["done", "done", "active"]);
    expect(rows().map(words)).toEqual(["Looked through proven videos", "Picked the video to build on", "Writing hooks on its shape"]);
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(rows()[2]!.querySelector('[data-part="audience-mark"]')).toHaveAttribute("data-state", "working");
    expect(rows()[0]!.querySelector('[data-part="audience-mark"]')).toBeNull();
    expect(rows()[0]).toHaveTextContent(/^Done: Looked through proven videos/);
    expect(rows()[2]).toHaveTextContent(/^Now: Writing hooks on its shape/);
  });

  // Final review (B8): the region reads only what changed, so a step whose status flips would be read as
  // its changed text alone ("Done"). Each step row is atomic: it is read whole, "Done: <words>".
  it("each step row is read whole when it changes (atomic), while the list reads only what changed", () => {
    const { rerender } = render(<RunSteps steps={[FOUND, WRITING]} note="about 20 s" />);
    expect(screen.getByRole("status")).toHaveAttribute("aria-atomic", "false");
    expect(rows().map((r) => r.getAttribute("aria-atomic"))).toEqual(["true", "true"]);
    rerender(<RunSteps steps={[FOUND, { ...WRITING, words: "Wrote hooks on its shape", status: "done" }]} />);
    expect(rows()[1]).toHaveAttribute("aria-atomic", "true");
    expect(rows()[1]).toHaveTextContent(/^Done: Wrote hooks on its shape$/);
  });

  it("the usual length on the step being worked on only", () => {
    render(<RunSteps steps={[FOUND, WRITING]} note="about 20 s" />);
    expect(rows()[0]!.querySelector('[data-part="step-note"]')).toBeNull();
    expect(rows()[1]!.querySelector('[data-part="step-note"]')).toHaveTextContent("about 20 s");
  });

  it("two steps working at once (the account read's phases): each carries the mark, the note on the later one", () => {
    render(
      <RunSteps
        steps={[
          { id: "profile", words: "Finding your profile", status: "active" },
          { id: "posts", words: "Reading your recent posts", status: "active" },
        ]}
        note="taking longer"
      />,
    );
    expect(document.querySelectorAll('[data-part="audience-mark"]')).toHaveLength(2);
    expect(document.querySelectorAll('[data-part="step-note"]')).toHaveLength(1);
    expect(rows()[1]!.querySelector('[data-part="step-note"]')).toHaveTextContent("taking longer");
  });

  it("the compared videos: a row of 28 × 50 covers, pictures only, no handle, no number", () => {
    render(<RunSteps steps={[FOUND]} note={null} />);
    const covers = [...rows()[0]!.querySelectorAll<HTMLElement>('[data-part="step-cover"]')];
    expect(covers).toHaveLength(3);
    expect(covers[0]!.className).toContain("h-[50px]");
    expect(covers[0]!.className).toContain("w-[28px]");
    expect(covers[0]!.className).toContain("rounded-xs");
    expect(rows()[0]).toHaveTextContent(/^Done: Looked through proven videos$/);
  });

  it("the picked video: a 36 × 64 chip with its handle and its views, a link to the original in a new tab", () => {
    render(<RunSteps steps={[PICKED]} note={null} />);
    const chip = rows()[0]!.querySelector<HTMLElement>('[data-part="step-chip"]')!;
    expect(chip.dataset.kind).toBe("video");
    expect(chip).toHaveTextContent("@nia.makes · 2.1M views");
    const picture = chip.querySelector<HTMLElement>('[data-part="step-chip-picture"]')!;
    expect(picture.className).toContain("h-16");
    expect(picture.className).toContain("w-9");
    expect(picture.className).toContain("rounded-sm");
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

  it("one post (remix's) is a video chip; one profile a round 28 avatar chip", () => {
    const { unmount } = render(<RunSteps steps={[POST]} note={null} />);
    expect(rows()[0]!.querySelector('[data-part="step-chip"]')).toHaveTextContent("@creator_one · 154K views");
    expect(rows()[0]!.querySelector("a")).toHaveAttribute("href", "https://www.tiktok.com/@creator_one/video/2");
    unmount();
    render(<RunSteps steps={[PROFILE]} note={null} />);
    const chip = rows()[0]!.querySelector<HTMLElement>('[data-part="step-chip"]')!;
    expect(chip.dataset.kind).toBe("profile");
    expect(chip).toHaveTextContent("@nia.makes · 48K followers");
    const avatar = chip.querySelector<HTMLElement>('[data-part="step-chip-picture"]')!;
    expect(avatar.className).toContain("size-7");
    expect(avatar.className).toContain("rounded-full");
  });

  it("several posts are covers, at most five; the account read's post covers (frames) are covers too, in their order", () => {
    const { unmount } = render(<RunSteps steps={[POSTS]} note={null} />);
    expect(rows()[0]!.querySelectorAll('[data-part="step-cover"]')).toHaveLength(5);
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

  it("a search's question after a colon, as the live line says it; its pages by domain, each with the site's own icon, fetched with no referrer", () => {
    render(<RunSteps steps={[SEARCHED, READ]} note={null} />);
    expect(rows()[0]).toHaveTextContent(/^Done: Searched the web: best time to post on TikTok$/);
    const pages = [...rows()[1]!.querySelectorAll('[data-part="step-page"]')];
    expect(pages.map((p) => p.textContent)).toEqual(["later.com", "sproutsocial.com"]);
    const icon = pages[0]!.querySelector("img")!;
    expect(icon.getAttribute("src")).toBe("https://later.com/favicon.ico");
    // The sites a creator searched are not told which page asked (decision 14).
    expect(icon.getAttribute("referrerpolicy")).toBe("no-referrer");
    fireEvent.error(icon);
    expect(pages[0]!.querySelector("img")).toBeNull();
  });

  it("a page that is not a public site (an IP, localhost) is never drawn, so its icon is never asked for", () => {
    // The parser refuses these on the wire; a list handed in another way is refused here too.
    render(<RunSteps steps={[{ ...READ, evidence: { pages: ["192.168.1.1", "nas.localhost", "later.com"] } }]} note={null} />);
    const pages = [...rows()[0]!.querySelectorAll('[data-part="step-page"]')];
    expect(pages.map((p) => p.textContent)).toEqual(["later.com"]);
    expect([...document.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual(["https://later.com/favicon.ico"]);
  });

  it("a failed step reads as one, and nothing is ever drawn in the accent", () => {
    const { container } = render(<RunSteps steps={[FOUND, PICKED, FAILED]} note={null} />);
    expect(rows()[2]).toHaveTextContent(/^Didn't finish: Writing hooks on its shape$/);
    for (const el of container.querySelectorAll("*")) expect(el.getAttribute("class") ?? "").not.toMatch(/accent|coral/);
  });

  it("not live (a list reopened after the answer): no live region", () => {
    render(<RunSteps steps={[FOUND]} note={null} live={false} />);
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("StepsLine", () => {
  it("open from the start when asked (a stored list holding a failed step, decision 17)", () => {
    render(<StepsLine steps={[FOUND, FAILED]} defaultOpen />);
    expect(screen.getByRole("button", { name: "Looked through proven videos · 2 steps" })).toHaveAttribute("aria-expanded", "true");
    expect(rows().map((r) => r.dataset.status)).toEqual(["done", "failed"]);
  });

  it("one quiet line, 'Built on @handle · N steps'; a tap opens the list in place, another folds it", () => {
    render(<StepsLine steps={[FOUND, PICKED, { ...WRITING, words: "Wrote hooks on its shape", status: "done" }]} />);
    const line = screen.getByRole("button", { name: "Built on @nia.makes · 3 steps" });
    expect(line).toHaveAttribute("aria-expanded", "false");
    expect(rows()).toHaveLength(0);
    fireEvent.click(line);
    expect(line).toHaveAttribute("aria-expanded", "true");
    expect(rows()).toHaveLength(3);
    expect(screen.queryByRole("status")).toBeNull();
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
