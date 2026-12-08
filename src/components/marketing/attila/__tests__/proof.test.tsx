/** @vitest-environment happy-dom */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Founder } from "../founder";
import { AttilaLanding } from "../landing";
import { FOUNDER, RATING, REMIXERS, RESULTS, VOICES, type ResultEntry } from "../proof-data";
import { mockAllowed, mockProofLive, shown } from "../proof-gate";
import { Remixers } from "../remixers";
import { Results, titleDays } from "../results";
import { Trust } from "../trust";
import { Voices } from "../voices";
import { WORDS } from "../words";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const MOCKS = [...RATING, ...REMIXERS, ...RESULTS, ...VOICES, ...FOUNDER].filter((e) => e.mock);
/** Every word of a mock entry a visitor could read: names, handles, quotes, results. */
const mockWords = [
  ...RESULTS.filter((e) => e.mock).flatMap((e) => [e.name, e.handle, e.after]),
  ...VOICES.filter((e) => e.mock).flatMap((e) => [e.handle, e.quote, e.result]),
  ...FOUNDER.filter((e) => e.mock).flatMap((e) => [e.name, e.quote]),
  ...RATING.filter((e) => e.mock).map((e) => `${e.count} reviews`),
  ...REMIXERS.filter((e) => e.mock).map((e) => e.handle),
];

/** Every text node on the page that holds a mock entry's words: each must stand inside a marked mock ([data-mock]). */
function unmarkedMockWords(root: HTMLElement): string[] {
  const out: string[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent ?? "";
    for (const w of mockWords) if (text.includes(w) && !n.parentElement?.closest("[data-mock]")) out.push(w);
  }
  return out;
}

describe("the switch: mock proof on the live page, never unmarked", () => {
  it("decides by the deploy and the switch: always outside production; in production while LANDING_MOCK_PROOF is not off", () => {
    expect(mockProofLive(undefined)).toBe(true); // on by default (owner 2026-12-08: "ship with mock")
    expect(mockProofLive("off")).toBe(false);
    expect(mockAllowed("production", true)).toBe(true);
    expect(mockAllowed("production", false)).toBe(false);
    expect(mockAllowed("preview", false)).toBe(true);
    expect(mockAllowed(undefined, false)).toBe(true);
  });

  it("production with the switch on (today): every mock is drawn, and every one carries its visible MOCK tag", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("LANDING_MOCK_PROOF", "");
    expect(mockAllowed()).toBe(true);
    const { container } = render(<AttilaLanding />);
    for (const id of ["results", "voices", "founder"]) expect(document.getElementById(id)).not.toBeNull();
    expect(container.querySelector("[data-trust]")).not.toBeNull();
    expect(container.querySelector("[data-remixers]")).not.toBeNull();
    // one mark per card (the remix strip, quiet, marks its whole row once), each with its tag in view, not hidden
    const marked = [...container.querySelectorAll<HTMLElement>("[data-mock]")];
    expect(marked.length).toBe(MOCKS.length - REMIXERS.length + 1);
    for (const m of marked) {
      const tag = within(m).getByText(WORDS.trust.mock);
      expect(tag.closest("[aria-hidden='true'], [hidden]")).toBeNull();
    }
    // nothing fake stands outside a marked mock: no mock name, handle, quote, figure or picture
    expect(unmarkedMockWords(container)).toEqual([]);
    for (const img of container.querySelectorAll('img[src*="/landing/mock/"]')) expect(img.closest("[data-mock]")).not.toBeNull();
  });

  it("production with the switch off: no proof at all, and no mock word, tag or file", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("LANDING_MOCK_PROOF", "off");
    expect(mockAllowed()).toBe(false);
    const { container } = render(<AttilaLanding />);
    expect(container.querySelector("[data-mock]")).toBeNull();
    for (const id of ["results", "voices", "founder"]) expect(document.getElementById(id)).toBeNull();
    expect(container.querySelector("[data-trust]")).toBeNull();
    expect(container.querySelector("[data-remixers]")).toBeNull();
    const text = container.textContent!;
    for (const w of mockWords) expect(text, w).not.toContain(w);
    expect(text).not.toMatch(/\bMock\b/i);
    expect(container.innerHTML).not.toContain("/landing/mock/");
  });

  it("on a preview and in a local build, draws every mock, each one marked Mock, whatever the switch says", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("LANDING_MOCK_PROOF", "off");
    const { container } = render(<AttilaLanding />);
    for (const id of ["results", "voices", "founder"]) expect(document.getElementById(id)).not.toBeNull();
    expect(container.querySelector("[data-trust]")).not.toBeNull();
    expect(container.querySelector("[data-remixers]")).not.toBeNull();
    // one mark per card; the remix strip is quiet, so it carries one mark for its whole row
    const marked = [...container.querySelectorAll("[data-mock]")];
    expect(marked.length).toBe(MOCKS.length - REMIXERS.length + 1);
    for (const m of marked) expect(within(m as HTMLElement).getByText(WORDS.trust.mock)).toBeInTheDocument();
    vi.stubEnv("VERCEL_ENV", "");
    expect(mockAllowed()).toBe(true);
  });

  it("a real entry passes whatever the switch says; with mocks off it stands alone (swapping proof-data.ts is the whole change)", () => {
    const real: ResultEntry = { ...RESULTS[0]!, mock: undefined, name: "Real Person", handle: "@real.person", url: "https://example.com/real" };
    render(<Results entries={[real, ...RESULTS]} allowMock={false} />);
    expect(screen.getAllByRole("listitem", { name: /of 1$/ })).toHaveLength(1);
    expect(screen.getByText("Real Person")).toBeInTheDocument();
    expect(document.querySelector("[data-mock]")).toBeNull();
    expect(screen.getByRole("link", { name: /See the account/ })).toHaveAttribute("href", real.url);
    expect(shown([real, ...RESULTS], false)).toEqual([real]);
  });

  it("draws nothing for a section with no entry a visitor may see", () => {
    const { container } = render(
      <>
        <Results allowMock={false} />
        <Voices allowMock={false} />
        <Founder allowMock={false} />
        <Trust allowMock={false} />
        <Remixers allowMock={false} />
      </>,
    );
    expect(container.innerHTML).toBe("");
  });

  it("decides on the server only: no browser part reads the gate (a browser never sees VERCEL_ENV)", () => {
    const dir = join(process.cwd(), "src/components/marketing/attila");
    const clientFiles = readdirSync(dir, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f) && !f.includes("__tests__"))
      .filter((f) => readFileSync(join(dir, f), "utf8").startsWith('"use client"'));
    expect(clientFiles.length).toBeGreaterThan(5);
    for (const f of clientFiles) {
      const text = readFileSync(join(dir, f), "utf8");
      expect(text, f).not.toMatch(/proof-gate/);
      // a browser part may take the entries' types from the data file, never the entries
      for (const line of text.split("\n").filter((l) => /from "\.{1,2}\/proof-data"/.test(l))) expect(line, f).toMatch(/^import type /);
    }
    expect(readFileSync(join(dir, "proof-gate.ts"), "utf8").startsWith('import "server-only";')).toBe(true);
  });
});

describe("the mock entries", () => {
  it("can be no real account: every mock handle holds a hyphen, which neither TikTok nor Instagram allows", () => {
    const handles = [...REMIXERS, ...RESULTS, ...VOICES].filter((e) => e.mock).map((e) => e.handle);
    handles.push(...FOUNDER.filter((e) => e.mock).flatMap((e) => e.posts.map((p) => p.handle)));
    for (const h of handles) expect(h).toMatch(/^@[a-z.]+(-[a-z.]+)+$/);
  });

  it("show no face: initials in grey, generated placeholder media from /landing/mock/ only", () => {
    for (const e of RESULTS.filter((r) => r.mock)) expect(e.face).toBeUndefined();
    for (const e of RATING.filter((r) => r.mock)) for (const f of e.faces) expect(f.src).toBeUndefined();
    for (const e of FOUNDER.filter((r) => r.mock)) expect(e.photo).toBeUndefined();
    for (const e of REMIXERS.filter((r) => r.mock)) expect(e.poster).toMatch(/^\/landing\/mock\/[\w-]+\.webp$/);
    for (const e of VOICES.filter((r) => r.mock)) {
      expect(e.video).toMatch(/^\/landing\/mock\/[\w-]+\.mp4$/);
      expect(e.poster).toMatch(/^\/landing\/mock\/[\w-]+\.webp$/);
    }
  });
});

describe("results", () => {
  it("say the days in the title only when every card took that many", () => {
    const at = (days: number) => ({ ...RESULTS[0]!, days });
    expect(titleDays([at(30), at(30)])).toBe(30);
    expect(titleDays([at(30), at(45)])).toBeNull();
  });

  it("draw one card per creator: who, the change in one big figure, two dated shots, two figures, the account", () => {
    render(<Results allowMock />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(`${WORDS.results.title} ${WORDS.results.titleEnd(titleDays(RESULTS))}`);
    const cards = screen.getAllByRole("listitem", { name: new RegExp(`of ${RESULTS.length}$`) });
    expect(cards).toHaveLength(RESULTS.length);
    const first = within(cards[0]!);
    const e = RESULTS[0]!;
    expect(first.getByText(e.name)).toBeInTheDocument();
    expect(first.getByText(e.measure)).toBeInTheDocument();
    // before → after, the arrow said as "to"
    const big = cards[0]!.querySelector("p:nth-of-type(2)")!;
    expect(big.textContent!.replace(/\s+/g, " ")).toBe(`${e.before} ${e.after}`);
    expect(within(big as HTMLElement).getByRole("img", { name: "to" })).toBeInTheDocument();
    expect(first.getByText(`${WORDS.results.before} · ${e.beforeDate}`)).toBeInTheDocument();
    expect(first.getByRole("img", { name: WORDS.results.shot(e.handle, WORDS.results.after, e.afterDate) })).toBeInTheDocument();
    const see = first.getByRole("link", { name: /See the account/ });
    expect(see).toHaveAttribute("target", "_blank");
    expect(see.getAttribute("rel")).toContain("noopener");
  });
});

describe("their own videos", () => {
  it("fetch nothing before a tap: no source on the video, no preload; the poster is lazy", () => {
    const { container } = render(<Voices allowMock />);
    const videos = [...container.querySelectorAll("video")];
    expect(videos).toHaveLength(VOICES.length);
    for (const v of videos) {
      expect(v.getAttribute("src")).toBeNull();
      expect(v.querySelector("source")).toBeNull();
      expect(v).toHaveAttribute("preload", "none");
      expect(v).toHaveAttribute("playsinline");
    }
    for (const img of container.querySelectorAll("img")) {
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("fetchpriority", "low");
    }
  });
});

describe("a tap on a creator's video", () => {
  /* The media element is the browser's boundary (happy-dom plays nothing): play and pause are stubbed and fire the
     events a browser would. Everything else is the real card. */
  it("plays it right there, muted, on the first tap; turns the sound on with the second; pauses with the third", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
      return Promise.resolve();
    });
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event("pause"));
    });
    render(<Voices allowMock />);
    const e = VOICES[0]!;
    const card = document.querySelectorAll<HTMLElement>("[data-voice]")[0]!;
    const video = card.querySelector("video")!;
    const tap = () => within(card).getByRole("button").click();
    expect(within(card).getByRole("button")).toHaveAccessibleName(WORDS.voices.play(e.handle));
    await act(async () => tap());
    expect(video.getAttribute("src") ?? video.src).toContain(e.video);
    expect(video.muted).toBe(true);
    expect(play).toHaveBeenCalledTimes(1);
    expect(within(card).getByRole("button")).toHaveAccessibleName(WORDS.voices.sound);
    await act(async () => tap());
    expect(video.muted).toBe(false);
    expect(within(card).getByRole("button")).toHaveAttribute("aria-pressed", "true");
    await act(async () => tap());
    expect(pause).toHaveBeenCalled();
    expect(within(card).getByRole("button")).toHaveAccessibleName(WORDS.voices.play(e.handle));
    // the other cards fetched nothing
    for (const other of [...document.querySelectorAll("[data-voice] video")].slice(1)) expect(other.getAttribute("src")).toBeNull();
  });
});

describe("creators using the remix method (the strip under the hero's button)", () => {
  it("draws their viral videos in a row: each with its views and its @, nothing linking out, every cover lazy and low priority", () => {
    render(<Remixers allowMock />);
    expect(screen.getByText(WORDS.remixers.title)).toBeInTheDocument();
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(REMIXERS.length);
    expect(items[0]).toHaveAccessibleName(`${REMIXERS[0]!.handle}, ${WORDS.remixers.views(REMIXERS[0]!.views)}`);
    expect(items[0]!.textContent).toBe(`${REMIXERS[0]!.views}${REMIXERS[0]!.handle}`);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    for (const img of document.querySelectorAll("[data-remixers] img")) {
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("fetchpriority", "low");
      // small covers: the hero's headline stays the largest paint
      expect(Number(img.getAttribute("width"))).toBeLessThanOrEqual(120);
    }
  });

  it("stands right under the hero's button and its trust line, above the window's caption", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    render(<AttilaLanding />);
    const strip = document.querySelector("[data-remixers]")!;
    expect(strip.previousElementSibling!.querySelector("a[data-start-main]")).not.toBeNull();
    expect(strip.previousElementSibling!.querySelector("[data-trust]")).not.toBeNull();
    expect(strip.nextElementSibling!.id).toBe("clone");
  });
});
