/** @vitest-environment happy-dom */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { SENTENCE } from "../hero/film-data";
import { Story, storyLabel } from "../hero/story";
import { ASK, P1, P2 } from "../platform/panels/strategist-words";

describe("the hero's window on phones", () => {
  it("is drawn whole by the server at 0:00: the result page, her video, the count, the line, the moment", () => {
    const { container } = render(<Story />);
    const win = container.querySelector<HTMLElement>("[data-story-window]")!;
    expect(win.getAttribute("role")).toBe("img");
    expect(win.getAttribute("aria-label")).toBe(storyLabel());
    const s1 = win.querySelector("[data-story-s1]")!;
    expect(s1.textContent).toContain("Video · 0:29");
    expect(win.querySelector("[data-story-count]")!.textContent).toBe("1,000");
    expect(s1.textContent).toContain("of 1,000 still watching");
    expect(s1.textContent).toContain(SENTENCE);
    expect(s1.querySelectorAll("img").length).toBeGreaterThanOrEqual(2);
    expect(win.querySelector("[data-story-clip]")!.tagName).toBe("VIDEO");
    expect(win.querySelector("[data-story-clip]")!.getAttribute("src")).toBeNull();
  });

  it("holds the chat with the app's own parts: her tile, the video card, her question, the answer, the field", () => {
    const { container } = render(<Story />);
    const s2 = container.querySelector("[data-story-s2]")!;
    expect(s2.textContent).toContain("My last video");
    expect(s2.textContent).toContain("For @nia-preps-daily");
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
