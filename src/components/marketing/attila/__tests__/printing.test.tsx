/** @vitest-environment happy-dom */
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { axe } from "vitest-axe";

import { COVERS } from "../cover-row-data";
import { handleOf } from "../ledger-data";
import { Printing } from "../printing";
import { FORMATS } from "../printing-data";
import { short } from "../scale";
import { WORDS } from "../words";

afterEach(cleanup);

const PUBLIC = join(process.cwd(), "public");
const tabs = () => screen.getAllByRole("tab");
const shownPanel = () => screen.getByRole("tabpanel");

describe("these formats are printing views (owner 2026-12-08, in place of their videos)", () => {
  it("says it in two tones, then the library's four formats as tabs, each with its views as counted", () => {
    render(<Printing />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("These formats are printing views. Steal any of them.");
    expect(screen.getByRole("tablist")).toHaveAccessibleName(WORDS.printing.tabs);
    expect(tabs().map((t) => t.textContent)).toEqual(FORMATS.map((f) => `${f.name} ${short(f.views)} views`));
    expect(tabs().map((t) => t.textContent)).toEqual([
      "Tutorials 27.2M views",
      "Listicles 9.7M views",
      "Problem → solution 4.3M views",
      "Skits 3.6M views",
    ]);
  });

  it("opens on the first format: its total and three of its posts, each opening the post, its views and its creator's @ from its link", () => {
    render(<Printing />);
    expect(tabs()[0]).toHaveAttribute("aria-selected", "true");
    const panel = shownPanel();
    expect(panel).toHaveAccessibleName("Tutorials 27.2M views");
    expect(panel.querySelector("p")!.textContent).toBe("27.2M views on 21 posts in the library");
    const links = within(panel).getAllByRole("link");
    expect(links).toHaveLength(3);
    FORMATS[0]!.top.forEach((p, i) => {
      const handle = handleOf(p);
      expect(p.url.split("/")[3]).toBe(handle);
      expect(links[i]).toHaveAttribute("href", p.url);
      expect(links[i]).toHaveAttribute("target", "_blank");
      expect(links[i]!.getAttribute("rel")).toContain("noopener");
      expect(links[i]).toHaveAccessibleName(WORDS.formats.see(handle, short(p.views)));
      expect(links[i]!.textContent).toBe(`${short(p.views)}${handle}`);
    });
    // its covers lazy and low priority, below the first screen
    for (const img of panel.querySelectorAll("img")) {
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("fetchpriority", "low");
    }
    // the other three are drawn too, hidden
    expect(document.querySelectorAll('[role="tabpanel"][hidden]')).toHaveLength(FORMATS.length - 1);
  });

  it("switches on a tap, and with the arrow keys, wrapping, taking the focus along (a tab list)", () => {
    render(<Printing />);
    fireEvent.click(tabs()[3]!);
    expect(tabs()[3]).toHaveAttribute("aria-selected", "true");
    expect(shownPanel()).toHaveAttribute("data-format", "skit");
    expect(shownPanel().querySelector("p")!.textContent).toBe("3.6M views on 6 posts in the library");
    act(() => tabs()[3]!.focus());
    fireEvent.keyDown(tabs()[3]!, { key: "ArrowRight" });
    expect(tabs()[0]).toHaveAttribute("aria-selected", "true");
    expect(document.activeElement).toBe(tabs()[0]);
    fireEvent.keyDown(tabs()[0]!, { key: "ArrowLeft" });
    expect(shownPanel()).toHaveAttribute("data-format", "skit");
    // one tab in the tab order: the one picked
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, -1, -1, 0]);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Printing />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up (the repo's other axe tests say the same)
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("the formats' data (printing-data.ts): real, counted, and no post shown twice", () => {
  it("holds real TikTok posts, each a format's own, its views never above its format's sum", () => {
    for (const f of FORMATS) {
      expect(f.top).toHaveLength(3);
      expect(f.posts).toBeGreaterThanOrEqual(f.top.length);
      expect(f.top.reduce((n, p) => n + p.views, 0)).toBeLessThanOrEqual(f.views);
      for (const p of f.top) expect(p.url).toMatch(/^https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/\d+$/);
      // best first
      expect(f.top.map((p) => p.views)).toEqual([...f.top.map((p) => p.views)].sort((a, b) => b - a));
    }
    // most posts first
    expect(FORMATS.map((f) => f.posts)).toEqual([...FORMATS.map((f) => f.posts)].sort((a, b) => b - a));
  });

  it("never repeats a post from the hero's strip, nor one of its own", () => {
    const urls = FORMATS.flatMap((f) => f.top.map((p) => p.url));
    expect(new Set(urls).size).toBe(urls.length);
    for (const c of COVERS) expect(urls).not.toContain(c.url);
  });

  it("serves each cover from public/landing/fmt as a small webp", () => {
    for (const f of FORMATS) {
      for (const p of f.top) {
        expect(p.img).toMatch(/^\/landing\/fmt\/[tlps][1-3]\.webp$/);
        const file = `${PUBLIC}${p.img}`;
        expect(statSync(file).size).toBeLessThan(32_000);
        expect(readFileSync(file).subarray(8, 12).toString("ascii")).toBe("WEBP");
      }
    }
  });
});
