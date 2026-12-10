/** @vitest-environment happy-dom */
/**
 * AudienceScreen, rendered for real: the dev preview's fixtures (made-up audiences through the real model),
 * the real parts, the real shell store. The handlers are spies. Stood in for: the build-time flag (on), and
 * what happy-dom does not compute: the description's layout measures (`scrollHeight`, `clientHeight`) and an
 * image's load state (`complete`, `naturalWidth`).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import { DEV_NOW, DEV_PAGES } from "@/app/(app)/dev/audience/fixtures";
import { audiencePageOf, splitFirst, type AudiencePage } from "@/lib/audience-next/audience-model";
import type { SignaturePersona } from "@/lib/audience/audience-types";
import { MenuButton } from "@/components/shell/menu-button";
import { useShellStore } from "@/stores/shell-store";

import { AudienceNextLoading, AudienceScreen, type AudienceScreenProps } from "../audience-screen";

/** A line's text with its non-breaking spaces read as spaces (`PlatformLine` keeps each part on one line). */
const spaced = (text: string | null): string | null => text?.replace(/\u00a0/g, " ") ?? null;
import { Face } from "../face";

afterEach(() => {
  cleanup();
  useShellStore.setState({ pushedTitle: "" });
});

const OWN = DEV_PAGES.own.page;

/** The own page, its read's groups changed first (the real model counts them again). */
function withGroups(change: (groups: SignaturePersona[]) => SignaturePersona[]): AudiencePage {
  const input = DEV_PAGES.own.input;
  const signature = input.audience.signature!;
  const audience = { ...input.audience, signature: { ...signature, audience: { ...signature.audience, personas: change(signature.audience.personas) } } };
  return audiencePageOf({ ...input, audience }, DEV_NOW);
}

/** A class list holds every one of these classes. */
const hasClasses = (el: Element, ...names: string[]) => names.every((n) => el.classList.contains(n));

function props(over: Partial<AudienceScreenProps> = {}): AudienceScreenProps {
  return {
    state: { kind: "audience", page: OWN },
    pushed: false,
    focus: null,
    onPickGroup: vi.fn(),
    onTry: vi.fn(),
    onIdeas: vi.fn(),
    onRetry: vi.fn(),
    ...over,
  };
}

const showing = (page: AudiencePage, over: Partial<AudienceScreenProps> = {}) =>
  render(<AudienceScreen {...props({ state: { kind: "audience", page }, ...over })} />);

const block = (name: string) => document.querySelector<HTMLElement>(`[data-block="${name}"]`);
const blockNames = () => Array.from(document.querySelectorAll("[data-block]")).map((b) => b.getAttribute("data-block"));
const groupRows = () => Array.from(document.querySelectorAll<HTMLButtonElement>("[data-group-row]"));
/** A click as a pointer gives it: the control takes the focus first. */
const press = (el: HTMLElement) => {
  el.focus();
  fireEvent.click(el);
};

describe("AudienceScreen: an audience, what it shows", () => {
  it("own: the ring and its caption, where it came from, the figures, the buttons, the groups, the texts, the videos", () => {
    showing(OWN);
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Audience"]);

    // The ring leads, full size, the read's first sentence under it (spec 2026-12-07, 1).
    const ring = block("ring")!;
    expect(ring.querySelectorAll("[data-wedge]")).toHaveLength(10);
    expect(ring.querySelector("[data-ring-scaled]")).toBeNull();
    expect(ring.querySelector('[data-part="caption"]')!.textContent).toBe(splitFirst(OWN.summary)!.first);
    expect(screen.queryByText(OWN.summary!)).toBeNull(); // never the whole summary

    // Where it came from, not the name again: the name is not the title (2026-12-05).
    const identity = within(block("identity")!);
    expect(identity.getByRole("heading", { level: 2 })).toHaveTextContent(/^Your account$/);
    expect(identity.queryByText("@nia.tests")).toBeNull();
    expect(spaced(identity.getByText(/read 14 Aug/).textContent)).toBe("TikTok · read 14 Aug · 12 videos");

    // The figures: the tiles, under the identity, and nowhere else.
    const figures = block("figures")!;
    expect(Array.from(figures.querySelectorAll("dt")).map((d) => d.textContent)).toEqual(["Followers", "Likes", "Posts", "Usual views"]);
    expect(Array.from(figures.querySelectorAll("dd")).map((d) => d.textContent)).toEqual(OWN.figures.map((f) => f.value));
    expect(document.querySelectorAll("dl")).toHaveLength(1);
    expect(document.body.textContent!.match(/Followers/g)).toHaveLength(1);

    expect(within(block("actions")!).getAllByRole("button").map((b) => b.textContent)).toEqual(["Try a video on them", "Ideas for them"]);
    expect(screen.queryByRole("button", { name: "Use for new chats" })).toBeNull();

    const groups = within(block("groups")!);
    expect(groups.getByRole("heading", { name: "Who they are" })).toBeTruthy();
    expect(groups.getByText("share of your viewers")).toBeTruthy();
    expect(block("groups")!.querySelector("[data-wedge]")).toBeNull(); // the ring is the page's, not the card's
    const first = OWN.groups[0]!;
    expect(groupRows()[0]!.textContent).toContain(first.name);
    expect(groupRows()[0]!.textContent).toContain(`“${first.line}”`);
    expect(groupRows()[0]!.textContent).toContain(`${first.percent}%`);

    // The texts: each its first sentence and More; then the interests.
    const texts = within(block("texts")!);
    expect(texts.getAllByRole("heading").map((h) => h.textContent)).toEqual(["What works with them", "What falls flat", "Interests"]);
    expect(texts.getByText(OWN.texts.works!.first, { exact: false })).toBeTruthy();
    expect(texts.queryByText(OWN.texts.works!.rest!, { exact: false })).toBeNull();
    expect(texts.getAllByRole("button", { name: "More" })).toHaveLength(2);
    expect(texts.getByRole("list", { name: "Interests" }).textContent).toContain(OWN.interests[0]!);

    const videos = within(block("videos")!);
    expect(videos.getByRole("heading", { name: "Your videos Attila read" })).toBeTruthy();
    // No count beside the heading, shown or said: the archive can hold more than one read's posts, so its
    // number disagrees with the source line's "12 videos". No figures under it either: they are the tiles.
    expect(videos.getByRole("heading", { name: "Your videos Attila read" }).parentElement!.textContent).toBe("Your videos Attila read");
    expect(videos.queryByText(/^\d+( read)?$/)).toBeNull();
    const rows = videos.getAllByRole("listitem").filter((li) => li.hasAttribute("data-video"));
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toContain(OWN.videos!.rows[0]!.text);
    expect(within(rows[0]!).getByText("259K views")).toBeTruthy();
    expect(rows[0]!.textContent).toContain("20× your usual");
    expect(videos.getByRole("list", { name: "What you post about" }).textContent).toContain("Budget meal prep · 6");
    expect(videos.queryAllByRole("button")).toHaveLength(0); // the topics are chips, not buttons
  });

  it("an identity with nothing known about it: the title alone", () => {
    showing({ ...OWN, source: { ...OWN.source, line: "" }, isDefault: false });
    const title = within(block("identity")!).getByRole("heading", { name: "Your account" });
    expect(title.nextElementSibling).toBeNull();
    expect(block("identity")!.querySelectorAll("p")).toHaveLength(0);
  });

  it("a read video's text (up to 160 characters) is cut at two lines", () => {
    const long = "A made-up caption that goes on and on about a week of cheap dinners, the shopping list, the pans, the boxes and the fridge, until it runs out";
    showing({ ...OWN, videos: { ...OWN.videos!, rows: [{ ...OWN.videos!.rows[0]!, text: long }] } });
    const text = within(block("videos")!).getByText(long);
    expect(text.className).toMatch(/\bline-clamp-2\b/);
  });

  it("the figures: one row of as many tiles as figures; four go two by two in a body under 360", () => {
    showing(OWN);
    expect(block("figures")!.querySelector("dl")!.className).toMatch(/(^|\s)grid-cols-2(\s|$)/);
    expect(block("figures")!.querySelector("dl")!.className).toContain("@min-[360px]:grid-cols-4");
    // 16 in, as the cards' words; 8 only where four share a row in a body from 360 to 480 ("Usual views").
    const tile = block("figures")!.querySelector("dl > div")!.classList;
    expect(tile.contains("px-4")).toBe(true);
    expect(tile.contains("@min-[360px]:@max-[480px]:px-2")).toBe(true);
    cleanup();
    showing(DEV_PAGES.few.page);
    expect(block("figures")!.querySelector("dl")!.className).toMatch(/(^|\s)grid-cols-3(\s|$)/);
  });

  it("the blocks follow the phone's order, each a direct child of the body", () => {
    showing(OWN);
    expect(blockNames()).toEqual(["ring", "identity", "figures", "actions", "groups", "texts", "videos"]);
    const body = block("ring")!.parentElement!;
    expect(Array.from(body.children).map((c) => c.getAttribute("data-block"))).toEqual(blockNames());
  });

  it("another creator: titled Another creator, their line, their viewers; no figures and no videos when none were read", () => {
    const page = DEV_PAGES.other.page;
    showing(page);
    expect(within(block("identity")!).getByRole("heading", { level: 2 })).toHaveTextContent(/^Another creator$/);
    expect(page.source.line.startsWith("TikTok")).toBe(true);
    expect(screen.getByText("share of their viewers")).toBeTruthy();
    expect(blockNames()).toEqual(["ring", "identity", "actions", "groups", "texts"]);
  });

  it("described: titled Described by you (More has the name), the description; the viewers", () => {
    const page = DEV_PAGES.described.page;
    showing(page);
    const identity = within(block("identity")!);
    expect(identity.queryByText("Busy parents who meal-prep")).toBeNull();
    expect(identity.getByRole("heading", { level: 2 })).toHaveTextContent(/^Described by you$/);
    expect(identity.getByText(page.source.description!)).toBeTruthy();
    expect(screen.getByText("share of the viewers")).toBeTruthy();
    expect(block("figures")).toBeNull();
    expect(block("videos")).toBeNull();
  });

  it("few: no Usual views, and the read videos carry no multiple", () => {
    const page = DEV_PAGES.few.page;
    showing(page);
    expect(Array.from(block("figures")!.querySelectorAll("dt")).map((d) => d.textContent)).toEqual(["Followers", "Likes", "Posts"]);
    expect(block("videos")!.textContent).not.toMatch(/usual/);
    expect(block("videos")!.querySelectorAll("[data-video]")).toHaveLength(2);
    expect(within(block("videos")!).queryByText("2")).toBeNull(); // no count beside the heading
  });

  it("bare: a block with nothing to show is not drawn; the rows have no line", () => {
    showing(DEV_PAGES.bare.page);
    expect(blockNames()).toEqual(["ring", "identity", "actions", "groups"]);
    expect(block("ring")!.querySelector('[data-part="caption"]')).toBeNull();
    expect(groupRows()[0]!.textContent).not.toMatch(/[“”]/);
  });

  it("a thin read is no read: no caption, no texts, no interests (the model empties them)", () => {
    const input = DEV_PAGES.own.input;
    const thin = audiencePageOf({ ...input, audience: { ...input.audience, calibration: { source: "description", handle: "nia.tests" }, goal_label: null } }, DEV_NOW);
    expect(thin.thin).toBe(true);
    showing(thin);
    expect(block("ring")!.querySelector('[data-part="caption"]')).toBeNull();
    expect(block("texts")).toBeNull();
    expect(within(block("actions")!).queryByRole("button", { name: "Ideas for them" })).toBeNull();
    expect(blockNames()).toEqual(["ring", "identity", "actions", "groups"]);
  });

  it("an audience with no groups: the pale ring, no groups card", () => {
    showing({ ...OWN, wedges: [], groups: [] });
    expect(blockNames()).not.toContain("groups");
    const ring = block("ring")!;
    expect(ring.querySelectorAll("[data-wedge]")).toHaveLength(10);
    expect(Array.from(ring.querySelectorAll("[data-wedge]")).every((w) => w.getAttribute("data-look") === "pale")).toBe(true);
    expect(ring.querySelectorAll("text")).toHaveLength(0);
  });

  it("the multiple's tone: green above the usual, coral below it, none around it", () => {
    const posts = [30_000, 10_000, 4_000].map((views, i) => ({ post_id: `p${i}`, caption: `Made-up post ${i}`, views, is_pinned: false }));
    const page = audiencePageOf({ ...DEV_PAGES.own.input, posts }, DEV_NOW);
    expect(page.videos!.rows.map((r) => r.times!.tone)).toEqual(["above", "around", "below"]);
    showing(page);
    const multiples = Array.from(block("videos")!.querySelectorAll<HTMLElement>("[data-times]"));
    expect(multiples.map((m) => m.textContent)).toEqual(page.videos!.rows.map((r) => r.times!.words));
    expect(multiples[0]!.className).toMatch(/\btext-above\b/);
    expect(multiples[1]!.className).not.toMatch(/\btext-above\b|\btext-below-text\b/);
    expect(multiples[2]!.className).toMatch(/\btext-below-text\b/);
  });
});

describe("AudienceScreen: the title", () => {
  it("on a phone the h1 is 24 (the opener and More share its row)", () => {
    showing(OWN);
    const title = screen.getByRole("heading", { level: 1 });
    expect(title).toHaveClass("max-md:text-2xl");
    expect(title).not.toHaveClass("max-[374px]:text-2xl");
  });

  it("pushed: the shell's title is the audience's name, and the page's h1 is for a desk only", () => {
    const page = DEV_PAGES["not-default"].page;
    showing(page, { pushed: true });
    expect(useShellStore.getState().pushedTitle).toBe(page.name);
    // The whole header row is for a desk: the phone has the shell's pushed header.
    expect(screen.getByRole("heading", { level: 1 }).closest("header")!.className).toMatch(/\bmax-md:hidden\b/);
  });

  it("not pushed: no shell title, the place's top bar names it on a phone, the h1 there for the outline", () => {
    const { container } = showing(OWN);
    expect(useShellStore.getState().pushedTitle).toBe("");
    // Owner 2026-12-10 (the Claude app's top bar): the bar names the place; the page's heading is unseen on a
    // phone, not gone, and the page starts under the bar (the band is not taken back any more).
    const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
    expect(header.className).not.toMatch(/\bmax-md:hidden\b/);
    expect(header).toHaveClass("max-md:sr-only");
    expect(container.querySelector("[data-place-bar]")).toHaveTextContent("Audience");
    expect((container.firstElementChild as HTMLElement).className).not.toMatch(/mobile-nav-band/);
  });

  it("pushed: the phone's band is not taken back (the shell's pushed header sits there)", () => {
    const { container } = showing(OWN, { pushed: true });
    expect((container.firstElementChild as HTMLElement).className).not.toMatch(/mobile-nav-band/);
  });

  it("the name goes on the way out", () => {
    const { unmount } = showing(OWN, { pushed: true });
    unmount();
    expect(useShellStore.getState().pushedTitle).toBe("");
  });

  it("More is at the identity row's right, not in the header", () => {
    showing(OWN, { menu: <button type="button">dots</button> });
    const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
    expect(within(header).queryAllByRole("button")).toEqual([]);
    const identity = block("identity")!;
    const dots = within(identity).getByRole("button", { name: "dots" });
    expect(dots.nextElementSibling).toBeNull(); // the row's last
  });
});

describe("AudienceScreen: the drawer's opener", () => {
  // As a container passes it: the top bar's menu button (owner 2026-12-10).
  const OPENER = <MenuButton variant="lines" />;
  const slot = () => document.querySelector<HTMLElement>('[data-part="opener"]');
  // The face the drawer's frame publishes, for the loading frame (it passes the opener without one).
  afterEach(() => useShellStore.setState({ drawerOpen: false, accountFace: null }));

  /** The phone's top bar: the opener's slot first, the place's name after it; the page's h1 after the bar. */
  function expectOpenerBeforeHeading() {
    const opener = screen.getByRole("button", { name: "Open menu" });
    const part = slot()!;
    expect(part.contains(opener)).toBe(true);
    const bar = part.closest<HTMLElement>("[data-place-bar]")!;
    expect(bar).toHaveClass("md:hidden");
    expect(bar).toHaveTextContent("Audience");
    const heading = screen.getByRole("heading", { level: 1, name: "Audience" });
    expect(bar.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }

  it("the opener comes before the heading on /audience", () => {
    showing(OWN, { opener: OPENER, menu: <button type="button">dots</button> });
    expectOpenerBeforeHeading();
    // More is the identity row's, not the header's nor the bar's.
    const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
    expect(within(header).queryAllByRole("button")).toEqual([]);
    expect(within(slot()!.closest<HTMLElement>("[data-place-bar]")!).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Open menu"]);
    expect(within(block("identity")!).getByRole("button", { name: "dots" })).toBeTruthy();
    // Not a slot of an audience: none yet, a failed read and the outline carry it too.
    for (const state of [{ kind: "none" }, { kind: "failed" }, { kind: "loading" }] as const) {
      cleanup();
      render(<AudienceScreen {...props({ state, opener: OPENER })} />);
      expectOpenerBeforeHeading();
    }
  });

  it("a pushed audience draws no opener, even when one is given", () => {
    showing(DEV_PAGES["not-default"].page, { opener: OPENER, pushed: true, menu: <button type="button">dots</button> });
    expect(slot()).toBeNull();
    expect(screen.queryByRole("button", { name: "Open menu" })).toBeNull();
    cleanup();
    // Pushed with nothing at the right: still no row on the phone, and no opener in it.
    render(<AudienceScreen {...props({ state: { kind: "none" }, pushed: true, opener: OPENER })} />);
    expect(slot()).toBeNull();
    expect(document.querySelector("header")).toHaveClass("max-md:hidden");
  });

  it("AudienceNextLoading draws the opener on /audience, not when pushed", () => {
    useShellStore.setState({ accountFace: { picture: null, initials: "NL" } });
    render(<AudienceNextLoading pushed={false} />);
    expectOpenerBeforeHeading();
    cleanup();
    render(<AudienceNextLoading pushed />);
    expect(slot()).toBeNull();
    expect(screen.queryByRole("button", { name: "Open menu" })).toBeNull();
  });
});

describe("AudienceScreen: the groups", () => {
  it("four rows, then All 10, which opens the other six and puts the focus on the fifth row", () => {
    showing(OWN);
    expect(groupRows().map((r) => r.getAttribute("data-group-row"))).toEqual(OWN.groups.slice(0, 4).map((g) => g.group));
    const all = screen.getByRole("button", { name: "All 10" });
    expect(all.getAttribute("aria-expanded")).toBe("false");
    press(all);
    expect(groupRows().map((r) => r.getAttribute("data-group-row"))).toEqual(OWN.groups.map((g) => g.group));
    expect(screen.queryByRole("button", { name: "All 10" })).toBeNull();
    expect(document.activeElement).toBe(groupRows()[4]);
  });

  it("a row opens its group's sheet: onPickGroup with the group and the row's button", () => {
    const onPickGroup = vi.fn();
    showing(OWN, { onPickGroup });
    const row = groupRows()[1]!;
    expect(row.getAttribute("aria-haspopup")).toBe("dialog");
    press(row);
    expect(onPickGroup).toHaveBeenCalledTimes(1);
    expect(onPickGroup).toHaveBeenCalledWith(OWN.groups[1]!.group, row);
  });

  it("a wedge's tap area opens it too, with no row to return to", () => {
    const onPickGroup = vi.fn();
    showing(OWN, { onPickGroup });
    fireEvent.click(document.querySelector(`[data-wedge-area="${OWN.groups[6]!.group}"]`)!);
    expect(onPickGroup).toHaveBeenCalledWith(OWN.groups[6]!.group, null);
  });

  it("the focused group's wedge stays; the ring names it", () => {
    const focus = OWN.groups[2]!;
    showing(OWN, { focus: focus.group });
    const ring = block("ring")!;
    expect(ring.querySelectorAll("[data-dimmed]")).toHaveLength(9);
    expect(ring.querySelector("[data-ring-centre]")!.textContent).toContain(focus.name);
  });
});

describe("AudienceScreen: the texts", () => {
  it("a text's More shows the rest in place and moves the focus to it", () => {
    showing(OWN);
    const texts = within(block("texts")!);
    press(texts.getAllByRole("button", { name: "More" })[0]!);
    const rest = texts.getByText(OWN.texts.works!.rest!);
    expect(document.activeElement).toBe(rest);
    expect(texts.getAllByRole("button", { name: "More" })).toHaveLength(1);
    expect(texts.queryByText(OWN.texts.flat!.rest!)).toBeNull();
  });

  it("a missing text is left out; with both texts and the interests missing, no card", () => {
    showing({ ...OWN, texts: { works: { first: "Short and plain.", rest: null }, flat: null }, interests: [] });
    const texts = within(block("texts")!);
    expect(texts.getByRole("heading", { name: "What works with them" })).toBeTruthy();
    expect(texts.queryByRole("heading", { name: "What falls flat" })).toBeNull();
    expect(texts.queryByRole("heading", { name: "Interests" })).toBeNull();
    expect(texts.queryByRole("button", { name: "More" })).toBeNull();
    cleanup();
    showing({ ...OWN, texts: { works: null, flat: null }, interests: [] });
    expect(block("texts")).toBeNull();
  });

  it("interests alone still get the card: chips, cut on the chip, never breaking the row", () => {
    const long = `Made-up interest ${"x".repeat(40)}`;
    showing({ ...OWN, texts: { works: null, flat: null }, interests: ["Magic", long] });
    const list = within(block("texts")!).getByRole("list", { name: "Interests" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Magic", long]);
    expect(within(list).getByText(long)).toHaveClass("truncate");
    expect(hasClasses(within(list).getByText(long).closest("li")!, "max-w-full", "min-w-0")).toBe(true);
  });
});

describe("AudienceScreen: the description", () => {
  /** The description's box, as a browser would measure it: `full` tall inside a box `shown` tall. */
  function measured(full: number, shown: number) {
    const scroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
    const client = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => full });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => shown });
    return () => {
      if (scroll) Object.defineProperty(HTMLElement.prototype, "scrollHeight", scroll);
      if (client) Object.defineProperty(HTMLElement.prototype, "clientHeight", client);
    };
  }

  it("cut at three lines: More unclamps it in place and takes the focus to it", () => {
    const restore = measured(120, 60);
    try {
      const page = DEV_PAGES.described.page;
      showing(page);
      const source = within(block("identity")!);
      const text = source.getByText(page.source.description!);
      expect(text.className).toMatch(/\bline-clamp-3\b/);
      press(source.getByRole("button", { name: "More" }));
      expect(text.className).not.toMatch(/\bline-clamp-3\b/);
      expect(source.queryByRole("button", { name: "More" })).toBeNull();
      expect(document.activeElement).toBe(text);
    } finally {
      restore();
    }
  });

  it("not cut: no More", () => {
    const restore = measured(60, 60);
    try {
      showing(DEV_PAGES.described.page);
      expect(within(block("identity")!).queryByRole("button", { name: "More" })).toBeNull();
    } finally {
      restore();
    }
  });
});

describe("AudienceScreen: the buttons", () => {
  it("the main button first, Ideas beside it; no Use for new chats on the page, default or not", () => {
    showing(DEV_PAGES["not-default"].page, { pushed: true });
    const tryVideo = screen.getByRole("button", { name: /Try a video on them/ });
    const ideas = screen.getByRole("button", { name: "Ideas for them" });
    expect(tryVideo.compareDocumentPosition(ideas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(block("actions")!).getAllByRole("button")).toEqual([tryVideo, ideas]);
    // One row that wraps: side by side when both fit, each the row's full width when not (a 320 phone).
    expect(block("actions")!.firstElementChild).toHaveClass("flex", "flex-wrap", "gap-2");
    for (const button of [tryVideo, ideas]) expect(button).toHaveClass("grow", "basis-auto");
    expect(screen.queryByRole("button", { name: "Use for new chats" })).toBeNull();
  });

  it("each button calls its handler once", () => {
    const onTry = vi.fn();
    const onIdeas = vi.fn();
    showing(DEV_PAGES["not-default"].page, { onTry, onIdeas });
    press(screen.getByRole("button", { name: /Try a video on them/ }));
    press(screen.getByRole("button", { name: "Ideas for them" }));
    expect(onTry).toHaveBeenCalledTimes(1);
    expect(onIdeas).toHaveBeenCalledTimes(1);
  });

  it("not while busy names it: busy, and a press does nothing", () => {
    const onTry = vi.fn();
    const onIdeas = vi.fn();
    const { rerender } = showing(DEV_PAGES["not-default"].page, { onTry, onIdeas, busy: "try" });
    const tryVideo = screen.getByRole("button", { name: /Try a video on them/ });
    expect(tryVideo.getAttribute("aria-busy")).toBe("true");
    press(tryVideo);
    expect(onTry).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(tryVideo); // still in the tab order: the focus is not dropped

    rerender(
      <AudienceScreen
        {...props({ state: { kind: "audience", page: DEV_PAGES["not-default"].page }, onTry, onIdeas, busy: "ideas" })}
      />,
    );
    const ideas = screen.getByRole("button", { name: "Ideas for them" });
    expect(ideas.getAttribute("aria-busy")).toBe("true");
    expect(tryVideo.getAttribute("aria-busy")).toBeNull();
    press(ideas);
    expect(onIdeas).not.toHaveBeenCalled();
  });

  it("Read again: the identity row's button, only when given, the audience can be read again, and its read is old", () => {
    const onReadAgain = vi.fn();
    expect(OWN.read!.stale).toBe(true);
    showing(OWN, { onReadAgain });
    const again = within(block("identity")!).getByRole("button", { name: "Read again" });
    press(again);
    expect(onReadAgain).toHaveBeenCalledTimes(1);
    expect(onReadAgain).toHaveBeenCalledWith(again);
    cleanup();
    showing(OWN);
    expect(screen.queryByRole("button", { name: "Read again" })).toBeNull();
    cleanup();
    showing(DEV_PAGES.described.page, { onReadAgain });
    expect(screen.queryByRole("button", { name: "Read again" })).toBeNull();
  });
});

describe("ring-first: what the page says (spec 2026-12-07)", () => {
  it("the caption is the read's first sentence, at most three lines, under the ring; none without a summary", () => {
    showing({ ...OWN, summary: "A made-up crowd that rewards a payoff. They stay for the twist." });
    const caption = block("ring")!.querySelector<HTMLElement>('[data-part="caption"]')!;
    expect(caption.textContent).toBe("A made-up crowd that rewards a payoff.");
    expect(hasClasses(caption, "line-clamp-3", "text-balance", "text-center", "break-words")).toBe(true);
    // Under the ring, in the same card.
    const ringBox = block("ring")!.querySelector("[data-ring]")!;
    expect(ringBox.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    cleanup();
    showing({ ...OWN, summary: null });
    expect(block("ring")!.querySelector('[data-part="caption"]')).toBeNull();
  });

  it("no Ideas without what works; no Use for new chats on the page (it is in More)", () => {
    showing({ ...OWN, ideasPrompt: null });
    expect(within(block("actions")!).queryByRole("button", { name: "Ideas for them" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Use for new chats" })).toBeNull();
  });

  it("the identity row: the title, its line, Used for new chats when the default, and Read again only when stale", () => {
    const onReadAgain = vi.fn();
    showing({ ...OWN, read: { words: "Read 4 months ago", stale: true }, isDefault: true }, { onReadAgain });
    const row = block("identity")!;
    expect(within(row).getByRole("heading", { level: 2 })).toHaveTextContent(/^Your account$/);
    expect(spaced(row.textContent)).toContain("TikTok · read 14 Aug · 12 videos");
    expect(row.textContent).toContain("Used for new chats");
    press(within(row).getByRole("button", { name: "Read again" }));
    expect(onReadAgain).toHaveBeenCalledTimes(1);
    cleanup();
    showing({ ...OWN, read: { words: "Read 3 days ago", stale: false }, isDefault: false }, { onReadAgain });
    expect(within(block("identity")!).queryByRole("button", { name: "Read again" })).toBeNull();
    expect(block("identity")!.textContent).not.toContain("Used for new chats");
  });

  it("Read again sits in the text column under the line, not beside the face (a narrow phone keeps the line wide)", () => {
    showing({ ...OWN, isDefault: false }, { onReadAgain: vi.fn(), menu: <button type="button">dots</button> });
    const identity = block("identity")!;
    const again = within(identity).getByRole("button", { name: "Read again" });
    const title = within(identity).getByRole("heading", { level: 2 });
    expect(again.parentElement).toBe(title.parentElement);
    expect(hasClasses(again, "tap-44", "mt-2", "self-start")).toBe(true);
    // The row: the face, the column, More; top-aligned, one layout at every width.
    const row = title.parentElement!.parentElement!;
    expect(row).toHaveClass("items-start");
    expect(row.children).toHaveLength(3);
    expect(row.lastElementChild!.textContent).toBe("dots");
    // The tab order: Read again, then More.
    expect(within(identity).getAllByRole("button").map((b) => b.textContent)).toEqual(["Read again", "dots"]);
  });
});

describe("AudienceScreen: no audience yet, failure, loading, building", () => {
  it("none: the pale ring with nothing in the middle, the invitation, its two links; no menu", () => {
    render(
      <AudienceScreen
        {...props({ state: { kind: "none" } })}
        menu={<button type="button">dots</button>}
      />,
    );
    const ring = block("ring")!;
    expect(Array.from(ring.querySelectorAll("[data-wedge]")).every((w) => w.getAttribute("data-look") === "pale")).toBe(true);
    expect(ring.querySelectorAll("text")).toHaveLength(0);
    expect(screen.getByText("These are general viewers")).toBeTruthy();
    expect(
      screen.getByText("Read your TikTok or Instagram account and Attila simulates for the people who watch you. About two minutes, free."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Build my audience" }).getAttribute("href")).toBe("/audience/new?door=connect");
    expect(screen.getByRole("link", { name: "Describe one instead" }).getAttribute("href")).toBe("/audience/new?door=describe");
    expect(screen.queryByRole("button", { name: "dots" })).toBeNull();
    expect(useShellStore.getState().pushedTitle).toBe("");
  });

  it("none, pushed (/audience/general): the shell's title is Audience", () => {
    render(<AudienceScreen {...props({ state: { kind: "none" }, pushed: true })} />);
    expect(useShellStore.getState().pushedTitle).toBe("Audience");
  });

  it("failed: the heading, an alert, and Try again", () => {
    const onRetry = vi.fn();
    render(<AudienceScreen {...props({ state: { kind: "failed" }, onRetry })} menu={<button type="button">dots</button>} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Audience");
    expect(screen.getByRole("alert").textContent).toBe("Couldn't load your audience.");
    press(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "dots" })).toBeNull();
  });

  it("loading: busy, a line for screen readers, the heading; no menu", () => {
    const { container } = render(
      <AudienceScreen {...props({ state: { kind: "loading" } })} menu={<span>dots</span>} />,
    );
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Loading your audience");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Audience");
    expect(screen.queryByText("dots")).toBeNull();
  });

  it("AudienceNextLoading renders the loading state, pushed or not", () => {
    render(<AudienceNextLoading pushed />);
    expect(screen.getByRole("status").textContent).toBe("Loading your audience");
    expect(useShellStore.getState().pushedTitle).toBe("Audience");
    expect(screen.getByRole("heading", { level: 1 }).closest("header")!.className).toMatch(/\bmax-md:hidden\b/);
    cleanup();
    render(<AudienceNextLoading pushed={false} />);
    expect(useShellStore.getState().pushedTitle).toBe("");
  });

  it("building replaces the body; the header stays", () => {
    showing(OWN, { building: <p>Reading the account</p> });
    expect(screen.getByText("Reading the account")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Audience");
    expect(blockNames()).toEqual([]);
  });
});

describe("Face", () => {
  it("the initial; a picture over it, which removes itself when it fails to load", () => {
    const { container, rerender } = render(<Face face={{ initial: "N", picture: null }} size={40} />);
    expect(container.textContent).toBe("N");
    expect(container.querySelector("img")).toBeNull();
    rerender(<Face face={{ initial: "N", picture: "https://example.com/a.jpg" }} size={40} />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("");
    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe("N");
    rerender(<Face face={{ initial: "N", picture: "https://example.com/b.jpg" }} size={40} />);
    expect(container.querySelector("img")).not.toBeNull(); // a new address is tried
  });

  it("the identity row shows the audience's initial", () => {
    showing(OWN);
    expect(block("identity")!.querySelector("[data-face]")!.textContent).toBe("N");
  });

  it("a face with a platform carries its badge on the corner, outside the round clip; one with none carries none", () => {
    const { container, rerender } = render(<Face face={{ initial: "N", picture: null, platform: "instagram" }} size={40} />);
    const badge = container.querySelector("[data-platform-badge]")!;
    expect(badge.getAttribute("data-platform-badge")).toBe("instagram");
    expect(badge.closest("[data-face]")).toBeNull(); // not inside the clipped disc
    expect(container.querySelector("[data-face]")!.textContent).toBe("N");
    rerender(<Face face={{ initial: "N", picture: null, platform: null }} size={40} />);
    expect(container.querySelector("[data-platform-badge]")).toBeNull();
  });

  it("the identity row: the platform's badge on the face, and its mark right before the platform's name in the line", () => {
    showing(OWN);
    const identity = block("identity")!;
    expect(identity.querySelector("[data-platform-badge]")!.getAttribute("data-platform-badge")).toBe("tiktok");
    const line = within(identity).getByText(/read 14 Aug/);
    const logo = line.querySelector("[data-platform-logo]")!;
    expect(logo.getAttribute("data-platform-logo")).toBe("tiktok");
    expect(spaced(logo.nextSibling!.textContent)).toBe("TikTok · read 14 Aug · 12 videos");
  });

  it("the line breaks only between its parts, the dot kept with the part before it (seen live 2026-12-04: \"read 25\" / \"Nov\")", () => {
    showing({ ...OWN, source: { ...OWN.source, line: "TikTok · 1.2M followers · read 14 Aug" } });
    const line = within(block("identity")!).getByText(/1\.2M/);
    const text = line.querySelector("[data-platform-logo]")!.nextSibling!.textContent!;
    // The ordinary spaces are the only places a line may break.
    expect(text.split(" ")).toEqual(["TikTok\u00a0·", "1.2M\u00a0followers\u00a0·", "read\u00a014\u00a0Aug"]);
  });

  it("another creator's line: the mark sits before the platform's name, mid-line", () => {
    const other = { ...OWN, face: { ...OWN.face, platform: "tiktok" as const }, source: { ...OWN.source, line: "Another creator · TikTok · 8 videos" } };
    showing(other);
    const line = within(block("identity")!).getByText(/8 videos/);
    const logo = line.querySelector("[data-platform-logo]")!;
    expect(spaced(logo.previousSibling!.textContent)).toBe("Another creator · ");
    expect(spaced(logo.nextSibling!.textContent)).toBe("TikTok · 8 videos");
  });
});

describe("VideosCard: covers", () => {
  const COVER = "https://proj.supabase.co/storage/v1/object/public/covers/account/tiktok/1.jpg";
  /** The cover's small copy (`coverThumbUrl`): what a tile asks for first. */
  const SMALL = "https://proj.supabase.co/storage/v1/object/public/covers/thumbs/account/tiktok/1.webp";
  const withCovers = (covers: (string | null)[]): AudiencePage => ({
    ...OWN,
    videos: { ...OWN.videos!, rows: OWN.videos!.rows.map((r, i) => ({ ...r, cover: covers[i] ?? null })) },
  });
  const thumbs = () => Array.from(block("videos")!.querySelectorAll<HTMLElement>("[data-video] [data-thumb]"));

  it("each row leads with a 9:16 tile; a stored cover is drawn in it as its small copy, without a referrer", () => {
    showing(withCovers([COVER, null, null]));
    const tiles = thumbs();
    expect(tiles).toHaveLength(3);
    const img = tiles[0]!.querySelector("img")!;
    expect(img.getAttribute("src")).toBe(SMALL);
    expect(img.getAttribute("alt")).toBe("");
    expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(hasClasses(tiles[0]!, "h-[58px]", "w-[44px]", "rounded-lg")).toBe(true);
    // No cover: the blank tile alone, so the captions stay aligned.
    expect(tiles[1]!.querySelector("img")).toBeNull();
  });

  it("a small copy that fails gives way to the original; an original that fails leaves the blank tile, never a broken image", () => {
    showing(withCovers([COVER]));
    const tile = thumbs()[0]!;
    fireEvent.error(tile.querySelector("img")!);
    expect(tile.querySelector("img")!.getAttribute("src")).toBe(COVER);
    fireEvent.error(tile.querySelector("img")!);
    expect(tile.querySelector("img")).toBeNull();
    expect(thumbs()).toHaveLength(3);
  });

  // 2026-12-04: no account read had stored a cover yet, so every card led with three blank boxes.
  it("with no cover on the card: no tiles, the captions start at the row's edge", () => {
    showing(withCovers([null, null, null]));
    expect(thumbs()).toEqual([]);
    const rows = Array.from(block("videos")!.querySelectorAll<HTMLElement>("[data-video]"));
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.firstElementChild!.tagName === "P")).toBe(true);
  });
});

describe("AudienceScreen: fewer groups, missing parts, long words", () => {
  it("two topics alike (a creator can name two the same) both show, with no clash of keys", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const topics = ["Meal prep · 2", "Meal prep · 2"];
    showing({ ...OWN, videos: { ...OWN.videos!, topics } });
    const list = within(block("videos")!).getByRole("list", { name: "What you post about" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(errors.mock.calls.some((c) => String(c[0]).includes("same key"))).toBe(false);
    errors.mockRestore();
  });

  it("four groups: four rows, no All", () => {
    showing(withGroups((g) => g.slice(0, 4)));
    expect(groupRows()).toHaveLength(4);
    expect(screen.queryByRole("button", { name: /^All \d+$/ })).toBeNull();
  });

  it("seven groups: four rows, then All 7, which opens the other three", () => {
    showing(withGroups((g) => g.slice(0, 7)));
    expect(groupRows()).toHaveLength(4);
    press(screen.getByRole("button", { name: "All 7" }));
    expect(groupRows()).toHaveLength(7);
    expect(document.activeElement).toBe(groupRows()[4]);
  });

  it("a group with no line beside one with a line", () => {
    const page = withGroups((g) => g.map((p, i) => (i === 1 ? { ...p, blurb: "" } : p)));
    expect(page.groups[1]!.line).toBeNull();
    showing(page);
    expect(groupRows()[0]!.textContent).toMatch(/“.+”/);
    expect(groupRows()[1]!.textContent).not.toMatch(/[“”]/);
    expect(groupRows()[1]!.textContent).toContain(page.groups[1]!.name);
  });

  it("no first text: only What falls flat", () => {
    showing({ ...OWN, texts: { works: null, flat: OWN.texts.flat }, interests: [] });
    const texts = within(block("texts")!);
    expect(texts.getAllByRole("heading").map((h) => h.textContent)).toEqual(["What falls flat"]);
    expect(texts.getByText(OWN.texts.flat!.first, { exact: false })).toBeTruthy();
  });

  it("a long handle wraps onto two lines at most, as the pushed title and inside the identity row", () => {
    const handle = `@${"made.up.handle.".repeat(4)}end`;
    showing({ ...OWN, name: handle, source: { ...OWN.source, title: handle } }, { pushed: true });
    const h1 = screen.getByRole("heading", { level: 1, name: handle });
    expect(hasClasses(h1, "line-clamp-2", "break-words")).toBe(true);
    expect(h1.classList.contains("truncate")).toBe(false);
    const title = within(block("identity")!).getByRole("heading", { level: 2, name: handle });
    expect(hasClasses(title, "line-clamp-2", "break-words")).toBe(true);
    expect(title.parentElement!.classList.contains("min-w-0")).toBe(true);
  });

  it("a long group line and a long group name break inside the row", () => {
    const long = `${"Averyveryverylongwordwithoutanyspace".repeat(3)} and more`;
    showing({ ...OWN, groups: OWN.groups.map((g, i) => (i === 0 ? { ...g, line: long } : g)) });
    const line = within(groupRows()[0]!).getByText(`“${long}”`);
    expect(line.classList.contains("break-words")).toBe(true);
    expect(line.parentElement!.classList.contains("min-w-0")).toBe(true);
    expect(within(groupRows()[0]!).getByText(OWN.groups[0]!.name).classList.contains("break-words")).toBe(true);
  });

  it("a long caption is cut at two lines and breaks inside the row", () => {
    const long = "Averyveryverylongcaptionwordwithoutanyspaceatallthatgoesonandon and a few more words after it";
    showing({ ...OWN, videos: { ...OWN.videos!, rows: [{ ...OWN.videos!.rows[0]!, text: long }] } });
    expect(hasClasses(within(block("videos")!).getByText(long), "line-clamp-2", "break-words", "min-w-0")).toBe(true);
  });

  it("a long topic is cut on its chip and never breaks its row", () => {
    const topic = `Made-up topic ${"x".repeat(46)}`;
    expect(topic.length).toBe(60);
    showing({ ...OWN, videos: { ...OWN.videos!, topics: [topic] } });
    const text = within(block("videos")!).getByText(topic);
    expect(text.classList.contains("truncate")).toBe(true);
    expect(hasClasses(text.closest("li")!, "max-w-full", "min-w-0")).toBe(true);
  });

  it("an opened description breaks a long word inside the card", () => {
    showing(DEV_PAGES.described.page);
    expect(within(block("identity")!).getByText(DEV_PAGES.described.page.source.description!).classList.contains("break-words")).toBe(true);
  });
});

describe("AudienceScreen: what a screen reader hears", () => {
  it("the ring says its total; the pale ring says nothing", () => {
    showing(OWN);
    const total = within(block("ring")!).getByText("1,000 viewers");
    expect(total.className).toMatch(/\bsr-only\b/);
    cleanup();
    render(<AudienceScreen {...props({ state: { kind: "none" } })} />);
    expect(within(block("ring")!).queryByText("1,000 viewers")).toBeNull();
  });

  it("each More says it opens something closed, as All 10 does", () => {
    const restore = (() => {
      const scroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
      Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => 999 });
      return () => {
        if (scroll) Object.defineProperty(HTMLElement.prototype, "scrollHeight", scroll);
      };
    })();
    try {
      showing(DEV_PAGES.described.page);
      const mores = screen.getAllByRole("button", { name: "More" });
      expect(mores).toHaveLength(3); // the description's and the two texts'
      for (const more of mores) expect(more.getAttribute("aria-expanded")).toBe("false");
    } finally {
      restore();
    }
  });
});

describe("Face: a picture that failed before the page woke up", () => {
  /** An image's load state, as the browser would report it. */
  function loaded(complete: boolean, naturalWidth: number) {
    const c = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    const w = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "naturalWidth");
    Object.defineProperty(HTMLImageElement.prototype, "complete", { configurable: true, get: () => complete });
    Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => naturalWidth });
    return () => {
      if (c) Object.defineProperty(HTMLImageElement.prototype, "complete", c);
      else delete (HTMLImageElement.prototype as { complete?: boolean }).complete;
      if (w) Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", w);
      else delete (HTMLImageElement.prototype as { naturalWidth?: number }).naturalWidth;
    };
  }

  it.each([
    ["finished and broken: the initial shows", true, 0, false],
    ["finished and drawn: the picture stays", true, 120, true],
    ["still loading: the picture stays, its own error decides", false, 0, true],
  ])("%s", (_name, complete, width, kept) => {
    const restore = loaded(complete, width);
    try {
      const { container } = render(<Face face={{ initial: "N", picture: "https://example.com/a.jpg" }} size={40} />);
      expect(container.querySelector("img") !== null).toBe(kept);
      expect(container.textContent).toBe("N");
    } finally {
      restore();
    }
  });
});

describe("AudienceScreen: axe", () => {
  it.each([
    ["own", () => showing(OWN, { onReadAgain: vi.fn() })],
    ["a read with interests", () => showing({ ...OWN, summary: "A made-up crowd.", interests: ["Magic", "AI art"] }, { onReadAgain: vi.fn() })],
    ["described", () => showing(DEV_PAGES.described.page)],
    ["none", () => render(<AudienceScreen {...props({ state: { kind: "none" } })} />)],
    ["failed", () => render(<AudienceScreen {...props({ state: { kind: "failed" } })} />)],
  ])("finds nothing in %s", async (_name, draw) => {
    const { container } = draw();
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });

  it("finds nothing with every group open", async () => {
    const { container } = showing(OWN);
    press(screen.getByRole("button", { name: "All 10" }));
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("locked: the funnel's reveal (spec 2026-12-07 handle-first, §1 screen 5)", () => {
  const PAYMENT_FAILED = "The payment didn't go through. Nothing was charged.";
  const lock = (over: Partial<{ action: string; notice: string | null }> = {}) => ({
    action: "Your latest post, played to them — $1",
    notice: null,
    onUnlock: vi.fn(),
    ...over,
  });

  it("the ring, its caption and the identity stay sharp; the figures, groups, texts and videos are blurred inline and inert", () => {
    showing(OWN, { locked: lock() });
    for (const name of ["ring", "identity"]) {
      expect(block(name)!.style.filter).toBe("");
      expect(block(name)!.hasAttribute("inert")).toBe(false);
    }
    expect(block("ring")!.querySelector('[data-part="caption"]')!.textContent).toBe(splitFirst(OWN.summary)!.first);
    for (const name of ["figures", "groups", "texts", "videos"]) {
      const el = block(name)!;
      // Inline, never a class: the build's CSS pipeline strips filter effects from classes.
      expect(el.style.filter).toBe("blur(8px)");
      expect(el.className).not.toMatch(/blur/);
      expect(el.hasAttribute("inert")).toBe(true);
      expect(el.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("a creator's audience, locked, is titled \"@creator's audience\" (the page's heading and the phone's pushed header)", () => {
    const other = DEV_PAGES.other.page;
    expect(other.kind).toBe("other");
    const title = `@${other.handle}'s audience`;
    for (const locked of [lock(), "pending" as const]) {
      showing(other, { locked, pushed: true });
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
      expect(useShellStore.getState().pushedTitle).toBe(title);
      cleanup();
    }
    // unlocked: its name, as always
    showing(other, { locked: null, pushed: true });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(other.name);
    expect(useShellStore.getState().pushedTitle).toBe(other.name);
  });
  it("their own audience, locked, keeps its name as the title", () => {
    showing(OWN, { locked: lock(), pushed: true });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(OWN.name);
    expect(useShellStore.getState().pushedTitle).toBe(OWN.name);
  });
  it("one locked card under the ring opens the checkout; no main buttons, no More, no Read again", () => {
    const l = lock();
    showing(OWN, { locked: l, menu: <button type="button">More</button>, onReadAgain: vi.fn() });
    expect(block("actions")).toBeNull();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Read again" })).toBeNull();
    const ring = within(block("ring")!);
    expect(ring.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(ring.getByRole("button", { name: l.action }));
    expect(l.onUnlock).toHaveBeenCalledTimes(1);
    // Under the ring and its caption, in the same card.
    const card = block("ring")!.querySelector("[data-locked-card]")!;
    const caption = block("ring")!.querySelector('[data-part="caption"]')!;
    expect(caption.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("the locked card's action takes the focus as it mounts, a primary button, never an accent", () => {
    const l = lock();
    showing(OWN, { locked: l });
    const unlock = screen.getByRole("button", { name: l.action });
    expect(document.activeElement).toBe(unlock);
    expect(hasClasses(unlock, "bg-action", "text-action-foreground")).toBe(true);
    expect(unlock.className).not.toMatch(/accent|coral/);
  });

  it("a wedge opens no sheet while locked (the groups are what the dollar unlocks)", () => {
    const onPickGroup = vi.fn();
    showing(OWN, { locked: lock(), onPickGroup });
    fireEvent.click(document.querySelector(`[data-wedge-area="${OWN.groups[0]!.group}"]`)!);
    expect(onPickGroup).not.toHaveBeenCalled();
  });

  it("a payment that did not go through: one sentence on the card, in a live region that was there before it", async () => {
    showing(OWN, { locked: lock({ notice: PAYMENT_FAILED }) });
    const region = block("ring")!.querySelector('[data-locked-card] [role="status"]')!;
    expect(region.textContent).toBe("");
    expect(await within(block("ring")!).findByText(PAYMENT_FAILED)).toBe(region);
    expect(screen.getAllByText(PAYMENT_FAILED)).toHaveLength(1);
  });

  it("no notice: the live region is there, empty and unseen", () => {
    showing(OWN, { locked: lock() });
    const region = block("ring")!.querySelector('[data-locked-card] [role="status"]')!;
    expect(region.textContent).toBe("");
    expect(region.className).toBe("sr-only");
  });

  it("the creator path's words and a page with few parts: the lock blurs only what is drawn", () => {
    const l = lock({ action: "Test your first video on them — $1" });
    showing(DEV_PAGES.other.page, { locked: l });
    expect(within(block("ring")!).getByRole("button", { name: l.action })).toBeTruthy();
    for (const el of document.querySelectorAll<HTMLElement>("[data-block]")) {
      const blurred = ["figures", "groups", "texts", "videos"].includes(el.getAttribute("data-block")!);
      expect(el.style.filter).toBe(blurred ? "blur(8px)" : "");
    }
  });

  it("pending (the server's first frame for a funnel visitor): blurred and inert from the first byte, no card yet", () => {
    showing(OWN, { locked: "pending", menu: <button type="button">More</button>, onReadAgain: vi.fn() });
    for (const name of ["figures", "groups", "texts", "videos"]) {
      expect(block(name)!.style.filter).toBe("blur(8px)");
      expect(block(name)!.hasAttribute("inert")).toBe(true);
    }
    expect(block("ring")!.style.filter).toBe("");
    expect(block("ring")!.querySelector("[data-locked-card]")).toBeNull();
    expect(within(block("ring")!).queryAllByRole("button")).toHaveLength(0);
    expect(block("actions")).toBeNull();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Read again" })).toBeNull();
  });

  it("the page drawn again with a new lock of the same kind (the flow's every render): the ring is not drawn again", () => {
    const l = lock();
    const p = props({ state: { kind: "audience", page: OWN }, locked: l });
    const { rerender } = render(<AudienceScreen {...p} />);
    const wedge = document.querySelector(`[data-wedge-area="${OWN.groups[0]!.group}"]`)!;
    // React keeps a node's current props on it: a new object means its component rendered again.
    const propsOf = (el: Element) => (el as unknown as Record<string, unknown>)[Object.keys(el).find((k) => k.startsWith("__reactProps$"))!];
    const before = propsOf(wedge);
    rerender(<AudienceScreen {...p} locked={{ ...l }} />);
    expect(propsOf(wedge)).toBe(before);
    // Unlocking is a change the ring does take (a wedge opens its sheet again).
    rerender(<AudienceScreen {...p} locked={null} />);
    expect(propsOf(wedge)).not.toBe(before);
  });

  it("axe finds nothing on the locked page", async () => {
    const { container } = showing(OWN, { locked: lock({ notice: PAYMENT_FAILED }) });
    await within(block("ring")!).findByText(PAYMENT_FAILED);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});
