/** @vitest-environment happy-dom */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Founder } from "../founder";
import { AttilaLanding } from "../landing";
import { COVERS, COVERS_COUNTED } from "../cover-row-data";
import { Formats } from "../formats";
import { handleOf } from "../ledger-data";
import { FOUNDER, RATING, RESULTS, VOICES, type ResultEntry } from "../proof-data";
import { mockAllowed, mockProofLive, shown } from "../proof-gate";
import { Results, titleDays } from "../results";
import { Trust } from "../trust";
import { Voices } from "../voices";
import { short } from "../scale";
import { WORDS } from "../words";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const MOCKS = [...RATING, ...RESULTS, ...VOICES, ...FOUNDER].filter((e) => e.mock);
/** Every word of a mock entry a visitor could read: names, handles, quotes, results. */
const mockWords = [
  ...RESULTS.filter((e) => e.mock).flatMap((e) => [e.name, e.handle, e.after]),
  ...VOICES.filter((e) => e.mock).flatMap((e) => [e.handle, e.quote, e.result]),
  ...FOUNDER.filter((e) => e.mock).flatMap((e) => [e.name, e.quote]),
  ...RATING.filter((e) => e.mock).map((e) => `${e.count} reviews`),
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

  it("production with the switch on (today, until launch): every mock is drawn, and every one carries its visible Example tag", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("LANDING_MOCK_PROOF", "");
    expect(mockAllowed()).toBe(true);
    const { container } = render(<AttilaLanding />);
    for (const id of ["results", "voices", "founder"]) expect(document.getElementById(id)).not.toBeNull();
    // the review pill is off the page for now (owner 2026-12-08), whatever the switch says
    expect(container.querySelector("[data-trust]")).toBeNull();
    // one mark per mock card, each with its tag in view, not hidden
    const marked = [...container.querySelectorAll<HTMLElement>("[data-mock]")];
    expect(marked.length).toBe(MOCKS.length - RATING.length);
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
    // the strip of real posts is real data, not proof: it stays, and nothing in it says mock
    expect(container.querySelector("[data-formats]")).not.toBeNull();
    const text = container.textContent!;
    for (const w of mockWords) expect(text, w).not.toContain(w);
    // no mark either ("Example account" under the app windows is the example account's own label, not a mark)
    expect([...container.querySelectorAll("i")].filter((i) => i.textContent === WORDS.trust.mock)).toEqual([]);
    expect(container.innerHTML).not.toContain("/landing/mock/");
  });

  it("on a preview and in a local build, draws every mock, each one marked Example, whatever the switch says", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("LANDING_MOCK_PROOF", "off");
    const { container } = render(<AttilaLanding />);
    for (const id of ["results", "voices", "founder"]) expect(document.getElementById(id)).not.toBeNull();
    expect(container.querySelector("[data-trust]")).toBeNull();
    const marked = [...container.querySelectorAll("[data-mock]")];
    expect(marked.length).toBe(MOCKS.length - RATING.length);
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
    const see = screen.getByRole("link", { name: /See the account/ });
    expect(see).toHaveAttribute("href", real.url);
    expect(see).toHaveAttribute("target", "_blank");
    expect(see.getAttribute("rel")).toContain("noopener");
    expect(shown([real, ...RESULTS], false)).toEqual([real]);
  });

  it("draws nothing for a section with no entry a visitor may see", () => {
    const { container } = render(
      <>
        <Results allowMock={false} />
        <Voices allowMock={false} />
        <Founder allowMock={false} />
        <Trust allowMock={false} />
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

describe("the review pill (trust.tsx), off the page for now", () => {
  it("still draws its entry, marked Example, where it is placed: ready to return with a real rating", () => {
    const { container } = render(<Trust allowMock />);
    expect(container.querySelector("[data-trust][data-mock]")).not.toBeNull();
    expect(within(container).getByText(WORDS.trust.mock)).toBeInTheDocument();
  });
});

describe("the mock entries", () => {
  it("carry the mark 'Example', a word a visitor reads as not real", () => {
    expect(WORDS.trust.mock).toBe("Example");
  });

  it("name no real person and no real review platform: first names and an initial, no source beside the mock rating", () => {
    const people = [...RESULTS, ...FOUNDER].filter((e) => e.mock).map((e) => e.name);
    for (const n of people) expect(n, n).toMatch(/^[A-Z][a-z]+ [A-Z]\.$/);
    for (const r of RATING.filter((e) => e.mock)) {
      expect(r.source).toBeUndefined();
      expect(r.url).toBeNull();
      for (const f of r.faces) expect(f.initials).toMatch(/^[A-Z]{2}$/);
    }
    // no review site, store or brand anywhere in a mock's words (a creator's posting platform, TikTok or Instagram, is
    // the post's own place, not a review source)
    const said = JSON.stringify([...RATING, ...RESULTS, ...VOICES, ...FOUNDER].filter((e) => e.mock));
    expect(said).not.toMatch(/Trustpilot|Google|Whop|G2\b|Capterra|Product ?Hunt|Yelp|App ?Store|Play Store|Amazon|Reddit|Facebook|Shopify/i);
  });

  it("can be no real account: every mock handle holds a hyphen, which neither TikTok nor Instagram allows", () => {
    const handles = [...RESULTS, ...VOICES].filter((e) => e.mock).map((e) => e.handle);
    handles.push(...FOUNDER.filter((e) => e.mock).flatMap((e) => e.posts.map((p) => p.handle)));
    for (const h of handles) expect(h).toMatch(/^@[a-z.]+(-[a-z.]+)+$/);
  });

  it("show no face: initials in grey, generated placeholder media from /landing/mock/ only", () => {
    for (const e of RESULTS.filter((r) => r.mock)) expect(e.face).toBeUndefined();
    for (const e of RATING.filter((r) => r.mock)) for (const f of e.faces) expect(f.src).toBeUndefined();
    for (const e of FOUNDER.filter((r) => r.mock)) expect(e.photo).toBeUndefined();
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
    // an example has no account to open: no link on a mock card (its url is "#")
    expect(first.queryByRole("link")).toBeNull();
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

describe("formats that blew up (the strip under the hero's button): real posts, not proof", () => {
  it("draws the library's six real posts: each cover opens its post, with its views as counted and its creator's @ from its link", () => {
    render(<Formats />);
    expect(screen.getByText(WORDS.formats.title)).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(COVERS.length);
    COVERS.forEach((c, i) => {
      const handle = handleOf(c);
      expect(handle).toMatch(/^@[\w.]+$/);
      // the @ is read from the link, never typed: it is the link's own first path segment
      expect(c.url.split("/")[3]).toBe(handle);
      expect(links[i]).toHaveAttribute("href", c.url);
      expect(links[i]).toHaveAttribute("target", "_blank");
      expect(links[i]!.getAttribute("rel")).toContain("noopener");
      expect(links[i]!.textContent).toBe(`${short(c.views)}${handle}`);
      expect(links[i]).toHaveAccessibleName(WORDS.formats.see(handle, short(c.views)));
    });
    // views as counted, shown rounded down: never more than the count
    for (const c of COVERS) expect(Number(short(c.views).replace("M", "")) * 1e6).toBeLessThanOrEqual(c.views);
    // where they come from, and that their creators are not Attila's users
    expect(screen.getByText(WORDS.formats.note(COVERS_COUNTED))).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\bMock\b|\bExample\b|remix method|using Attila/i);
  });

  it("loads every cover lazily, at low priority, small: the headline stays the largest paint", () => {
    render(<Formats />);
    for (const img of document.querySelectorAll("[data-formats] img")) {
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("fetchpriority", "low");
      expect(Number(img.getAttribute("width"))).toBeLessThanOrEqual(120);
    }
  });

  it("stands under the hero's button and its trust line, above the window's caption, in production as well", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("LANDING_MOCK_PROOF", "off");
    render(<AttilaLanding />);
    const strip = document.querySelector("[data-formats]")!;
    expect(strip.previousElementSibling!.querySelector("a[data-start-main]")).not.toBeNull();
    expect(strip.nextElementSibling!.id).toBe("clone");
    // the six posts once on the page: the old covers row is gone
    for (const c of COVERS) expect(document.querySelectorAll(`img[src="${c.img}"]`)).toHaveLength(1);
  });
});
