import { describe, expect, it } from "vitest";

import * as DESK from "../desk-list";

const classes = (value: string) => value.split(/\s+/).filter(Boolean);

// Pure: the constants' text (no DOM). What lands on an element a phone also draws must be an `md:` form, so the
// phone stays pixel-identical; the tab line's box is the one phone form, and it draws nothing (`contents`).
describe("desk-list: Claude desktop's list frame (item 10)", () => {
  it("what lands on an element the phone draws too is md forms only", () => {
    const shared = {
      DESK_HEAD: DESK.DESK_HEAD,
      DESK_TITLE: DESK.DESK_TITLE,
      DESK_LINE: DESK.DESK_LINE,
      DESK_TABS: DESK.DESK_TABS,
      DESK_TAB: DESK.DESK_TAB,
      DESK_ACTIONS: DESK.DESK_ACTIONS,
      DESK_ON_TABS: DESK.DESK_ON_TABS,
    };
    for (const [name, value] of Object.entries(shared)) {
      expect(classes(value).filter((c) => !c.startsWith("md:") && c !== "max-md:contents"), name).toEqual([]);
    }
  });

  it("the title: 24 regular on 32, its tracking important (the unlayered h1 rule and the inline -0.035em lose)", () => {
    expect(classes(DESK.DESK_TITLE)).toEqual(["md:text-2xl", "md:font-normal", "md:leading-8", "md:tracking-[-0.01em]!"]);
  });

  it("a tab: the word alone, 15 regular in the ink; its line is ::before (a Chip's ::after is its touch area), shown by the ARIA state", () => {
    const tab = classes(DESK.DESK_TAB);
    expect(tab).toEqual(expect.arrayContaining(["md:text-ui", "md:font-normal!", "md:text-foreground", "md:bg-transparent", "md:shadow-none", "md:h-auto", "md:px-0"]));
    expect(tab).toEqual(expect.arrayContaining(["md:before:h-[1.5px]", "md:before:bg-foreground", "md:before:opacity-0", "md:aria-pressed:before:opacity-100", "md:aria-selected:before:opacity-100"]));
    expect(tab.some((c) => c.includes("after:"))).toBe(false);
  });

  it("the pills and the quiet button: 28 tall, radius 8, never the accent", () => {
    for (const value of [DESK.DESK_PILL, DESK.DESK_PILL_QUIET, DESK.DESK_QUIET]) {
      expect(classes(value)).toEqual(expect.arrayContaining(["h-7", "rounded-lg", "whitespace-nowrap", "text-reading", "font-[480]"]));
      expect(value).not.toMatch(/accent/);
    }
    expect(classes(DESK.DESK_PILL)).toEqual(expect.arrayContaining(["bg-action", "text-action-foreground", "px-2.5"]));
    expect(classes(DESK.DESK_PILL_QUIET)).toEqual(expect.arrayContaining(["bg-active", "text-foreground", "px-2.5"]));
    expect(classes(DESK.DESK_QUIET)).not.toContain("bg-active");
  });

  it("the pills and the quiet button take a 44 touch area on a tablet (`tap-44` owns their ::after, so none draws one)", () => {
    for (const value of [DESK.DESK_PILL, DESK.DESK_PILL_QUIET, DESK.DESK_QUIET]) {
      expect(classes(value)).toContain("tap-44");
      expect(classes(value).some((c) => c.includes("after:"))).toBe(false);
    }
  });

  it("the quiet button's words are the ink, as the rest of the tab line; it takes a fill only hovered or open", () => {
    const quiet = classes(DESK.DESK_QUIET);
    expect(quiet).toEqual(expect.arrayContaining(["text-foreground", "hover:bg-hover", "data-[state=open]:bg-hover"]));
    expect(quiet).not.toContain("text-foreground-secondary");
    expect(quiet.some((c) => c.startsWith("bg-"))).toBe(false);
  });

  it("the actions on a tab line rise 2 by a 4 margin under them (the tabs' underline room); the title line's do not", () => {
    expect(classes(DESK.DESK_ON_TABS)).toEqual(["md:mb-1"]);
    expect(classes(DESK.DESK_ACTIONS).some((c) => c.includes("mb-"))).toBe(false);
  });
});
