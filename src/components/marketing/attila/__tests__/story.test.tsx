/** @vitest-environment happy-dom */
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SENTENCE } from "../hero/film-data";
import { Story, storyLabel } from "../hero/story";
import StoryChat from "../hero/story-chat";
import { createStory } from "../hero/story-engine";
import { STORY, STORY_END, storyAt } from "../hero/story-script";
import { ASK, P1, P2 } from "../platform/panels/strategist-words";

describe("the hero's window on phones", () => {
  it("is drawn whole by the server at the hold: the result page, her video, 670 still watching, the line and the moment lit", () => {
    const { container } = render(<Story />);
    const win = container.querySelector<HTMLElement>("[data-story-window]")!;
    expect(win.getAttribute("role")).toBe("img");
    expect(win.getAttribute("aria-label")).toBe(storyLabel());
    const s1 = win.querySelector("[data-story-s1]")!;
    expect(s1.textContent).not.toContain("Video · 0:29"); // no top bar (owner 2026-12-08)
    expect(win.querySelector("[data-story-count]")!.textContent).toBe("670");
    expect(s1.textContent).toContain("of 1,000 still watching");
    expect(s1.textContent).toContain(SENTENCE);
    /* the named scene lit on the line, the moment not dimmed, the playhead's readout put away (the clip is held) */
    const plot = win.querySelector("[data-story-plot]")!;
    expect(plot.hasAttribute("data-lit")).toBe(true);
    expect(plot.hasAttribute("data-play")).toBe(false);
    expect(win.querySelector("[data-story-moment]")!.hasAttribute("data-dim")).toBe(false);
    /* the tile's still is the clip at the scene the hold is in (0:02), not its first frame */
    expect(win.querySelector("[data-story-tile] img")!.getAttribute("src")).toBe("/landing/clip-f2.webp");
    expect(s1.querySelectorAll("img").length).toBeGreaterThanOrEqual(2);
    expect(win.querySelector("[data-story-clip]")!.tagName).toBe("VIDEO");
    expect(win.querySelector("[data-story-clip]")!.getAttribute("src")).toBeNull();
  });

  it("leaves the chat's thread to the browser, with no top bar over either screen (owner 2026-12-08)", () => {
    const { container } = render(<Story />);
    const s2 = container.querySelector("[data-story-s2]")!;
    expect(container.textContent).not.toContain("My last video");
    expect(container.textContent).not.toContain("For @nia-preps-daily");
    expect(container.querySelector("[data-story-back]")).toBeNull();
    expect(s2.querySelector("[data-story-thread]")!.childElementCount).toBe(0);
  });

  it("draws the chat with the app's own parts: her tile, the video card, her question, the answer, the field", () => {
    const { container: s2 } = render(<StoryChat />);
    expect(s2.querySelector(".ax-tile")).not.toBeNull();
    expect(s2.querySelector(".ax-card .ax-say")!.textContent).toBe("A third leave by 0:03.");
    expect(s2.querySelector('.ax-part[data-k="ask"]')!.textContent).toBe(ASK);
    expect(s2.querySelector("[data-story-p1]")!.textContent).toBe(P1);
    expect(s2.querySelector("[data-story-p2]")!.textContent).toBe(P2);
    expect([...s2.querySelectorAll(".ax-chips span")].map((c) => c.textContent)).toEqual(["Give me ideas", "Write hooks", "Draft a script"]);
    expect(s2.querySelector(".ax-field > p")!.textContent).toBe("Reply…");
  });

  it("tells the whole story to a screen reader, and hides the moving parts", () => {
    expect(storyLabel()).toContain("670");
    expect(storyLabel()).toContain(P2);
    const { container } = render(<Story />);
    expect(container.querySelector("[data-story-fade]")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("has no link, no button and no field a visitor could reach inside the picture", () => {
    const { container } = render(<Story />);
    const win = container.querySelector("[data-story-window]")!;
    expect(win.querySelectorAll("a, button, input, textarea, [tabindex]")).toHaveLength(0);
  });
});

/* The chat's pictures (her video's tile, the card's) come over the network; the browser's side of that boundary is
   img.decode(), resolved or refused by hand here. Screen 2 must never slide in on an empty tile (owner: the window is
   never empty), so the thread loads them at once and tells the player it is ready only once they are in. */
describe("the chat's pictures, before the story may start", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });
  /* every decode() asked of a picture, by picture (next/image asks too, from its own load handler): a picture arrives
     when all of them settle */
  const holdDecode = () => {
    const asked = new Map<HTMLImageElement, { resolve: () => void; reject: (e: Error) => void }[]>();
    vi.spyOn(HTMLImageElement.prototype, "decode").mockImplementation(function (this: HTMLImageElement) {
      return new Promise<void>((resolve, reject) => void asked.set(this, [...(asked.get(this) ?? []), { resolve, reject }]));
    });
    const pics = () => [...asked.keys()];
    const arrive = (img: HTMLImageElement) => asked.get(img)!.forEach((p) => p.resolve());
    const fail = (img: HTMLImageElement) => asked.get(img)!.forEach((p) => p.reject(new Error("EncodingError")));
    return { pics, arrive, fail };
  };

  it("fetches them at once, not lazily: the thread is off to the side until it slides in, so a lazy picture would wait for it", () => {
    const { container } = render(<StoryChat />);
    const imgs = [...container.querySelectorAll("img")];
    expect(imgs).toHaveLength(2);
    for (const img of imgs) expect(img.getAttribute("loading")).toBe("eager");
  });

  it("fetches them first: at Low priority the 12 kB poster waited for the 599 kB clip to finish (attilalabs.com, 2026-12-08)", () => {
    const { container } = render(<StoryChat />);
    for (const img of container.querySelectorAll("img")) expect(img.getAttribute("fetchpriority")).toBe("high");
  });

  it("says it is ready only once both pictures are decoded", async () => {
    const d = holdDecode();
    const onReady = vi.fn();
    render(<StoryChat onReady={onReady} />);
    await act(async () => {});
    const [tile, card] = d.pics();
    expect(d.pics()).toHaveLength(2);
    expect(onReady).not.toHaveBeenCalled();
    await act(async () => d.arrive(tile!));
    expect(onReady).not.toHaveBeenCalled();
    await act(async () => d.arrive(card!));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("goes on when a picture fails: a broken picture never holds the story", async () => {
    const d = holdDecode();
    const onReady = vi.fn();
    render(<StoryChat onReady={onReady} />);
    await act(async () => {});
    const [tile, card] = d.pics();
    await act(async () => {
      d.arrive(tile!);
      d.fail(card!);
    });
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("starts anyway after 4 s when a picture never arrives, and only once", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const d = holdDecode();
    const onReady = vi.fn();
    render(<StoryChat onReady={onReady} />);
    await act(async () => void vi.advanceTimersByTime(3900));
    expect(onReady).not.toHaveBeenCalled();
    await act(async () => void vi.advanceTimersByTime(200));
    expect(onReady).toHaveBeenCalledTimes(1);
    /* the pictures arriving later change nothing */
    await act(async () => d.pics().forEach(d.arrive));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("says nothing once it is gone", async () => {
    const d = holdDecode();
    const onReady = vi.fn();
    const { unmount } = render(<StoryChat onReady={onReady} />);
    await act(async () => {});
    const pics = d.pics();
    unmount();
    await act(async () => pics.forEach(d.arrive));
    expect(onReady).not.toHaveBeenCalled();
  });

  it("leaves the tour's chat as it was: the shared parts' pictures stay lazy by default", async () => {
    const { SaidVideo, VideoCard } = await import("../platform/panels/chat");
    const { container } = render(
      <>
        <SaidVideo />
        <VideoCard />
      </>,
    );
    const imgs = [...container.querySelectorAll("img")];
    expect(imgs).toHaveLength(2);
    for (const img of imgs) {
      expect(img.getAttribute("loading")).toBe("lazy");
      expect(img.hasAttribute("fetchpriority")).toBe(false);
    }
  });
});

describe("the phone window's engine", () => {
  let win: HTMLElement;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    const { container } = render(<Story />);
    win = container.querySelector<HTMLElement>("[data-story-window]")!;
    /* the thread, as story-player.tsx draws it once the window comes near */
    render(<StoryChat />, { container: win.querySelector<HTMLElement>("[data-story-thread]")! });
  });
  afterEach(() => vi.useRealTimers());

  const read = () => ({
    count: win.querySelector("[data-story-count]")!.textContent,
    readout: win.querySelector("[data-story-readout]")!.textContent,
    s1: win.querySelector<HTMLElement>("[data-story-s1]")!.style.transform,
    s2: win.querySelector<HTMLElement>("[data-story-s2]")!.style.transform,
    field: win.querySelector(".ax-field > p")!.textContent,
    asked: win.querySelector('.ax-part[data-k="ask"]')!.classList.contains("in"),
    answered: win.querySelector('.ax-part[data-k="answer"]')!.classList.contains("in"),
    p2: win.querySelector("[data-story-p2]")!.textContent,
    chips: !win.querySelector<HTMLElement>(".ax-tail")!.hidden,
  });

  it("stands at the server's frame when made: the hold, the chat cleared", () => {
    const st = createStory(win, { reduced: false });
    expect(read()).toMatchObject({ count: "670", s1: "translateX(0%)", s2: "translateX(-100%)", field: "Reply…", asked: false, answered: false, chips: false });
    expect(win.querySelector("[data-story-plot]")!.hasAttribute("data-lit")).toBe(true);
    st.destroy();
    expect(read().count).toBe("670");
  });

  it("writes any moment of the story to the markup", () => {
    const st = createStory(win, { reduced: false });
    st.apply(storyAt(STORY.start));
    expect(read()).toMatchObject({ count: "995", s1: "translateX(0%)", s2: "translateX(-100%)", field: "Reply…", asked: false, answered: false, chips: false });
    st.apply(storyAt(3.3));
    expect(read().count).toBe("670");
    st.apply(storyAt(4.7));
    expect(read()).toMatchObject({ s1: "translateX(100%)", s2: "translateX(0%)", field: "Why did they scroll at 0:03?" });
    st.apply(storyAt(6.9));
    expect(read()).toMatchObject({ asked: true, answered: true, p2: "Open on the finished meals, and say hello after.", chips: true });
    st.destroy();
  });

  it("runs its own clock from 0:01.5 while it plays, holds it while paused, and starts there again", () => {
    const st = createStory(win, { reduced: false });
    st.restart();
    expect(win.dataset.t).toBe("1.50");
    expect(read().count).toBe("995");
    st.play();
    act(() => vi.advanceTimersByTime(2000));
    expect(Number(win.dataset.t)).toBeGreaterThan(3.3);
    expect(read().count).toBe("670");
    st.pause();
    const held = win.dataset.t;
    act(() => vi.advanceTimersByTime(2000));
    expect(win.dataset.t).toBe(held);
    st.restart();
    expect(win.dataset.t).toBe("1.50");
    expect(read().count).toBe("995");
    st.destroy();
  });

  it("comes round to 0:01.5 at the end of a loop, not to 0:00", () => {
    const st = createStory(win, { reduced: false });
    st.restart();
    st.play();
    act(() => vi.advanceTimersByTime((STORY.loop - STORY.start + 0.2) * 1000));
    expect(Number(win.dataset.t)).toBeGreaterThanOrEqual(STORY.start);
    expect(Number(win.dataset.t)).toBeLessThan(STORY.start + 0.5);
    /* a moment past 0:01.5: the count still in the 990s, before the drop; the chat cleared */
    expect(read().count).toMatch(/^99\d$/);
    expect(read()).toMatchObject({ asked: false, chips: false });
    st.destroy();
  });

  it("holds the last frame for reduced motion: the chat with the fix", () => {
    const st = createStory(win, { reduced: true });
    st.finalFrame();
    expect(read()).toMatchObject({ s2: "translateX(0%)", asked: true, p2: STORY_END.p2, chips: true });
    st.destroy();
  });

  it("fetches the clip only when asked to get ready", () => {
    const st = createStory(win, { reduced: false });
    const clip = win.querySelector<HTMLVideoElement>("[data-story-clip]")!;
    expect(clip.getAttribute("src")).toBeNull();
    st.preload();
    expect(clip.getAttribute("src")).toBe("/landing/creator.mp4");
    st.destroy();
  });
});
