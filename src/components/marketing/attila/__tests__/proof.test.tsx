/** @vitest-environment happy-dom */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Founder } from "../founder";
import { AttilaLanding } from "../landing";
import { COVERS } from "../cover-row-data";
import { Formats } from "../formats";
import { handleOf } from "../ledger-data";
import { FOUNDER, RATING, RESULTS, VOICES, type ResultEntry } from "../proof-data";
import { mockAllowed, mockProofLive, shown } from "../proof-gate";
import { Results } from "../results";
import { Trust } from "../trust";
import { Voices } from "../voices";
import { setPaused } from "../pause";
import { SCALE, short } from "../scale";
import { WORDS } from "../words";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const MOCKS = [...RATING, ...RESULTS, ...VOICES, ...FOUNDER].filter((e) => e.mock);
/** Every word of a mock entry a visitor could read: names, handles, quotes, results. */
const mockWords = [
  ...RESULTS.filter((e) => e.mock).flatMap((e) => [e.name, e.handle, `${e.tested.views} views`]),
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
  it("draw one card per creator as a pair (VolumeReel's): the video posted on a guess beside the one tested first, each its views, large; then who", () => {
    render(<Results allowMock />);
    const h2 = screen.getByRole("heading", { level: 2 });
    // the angle (owner 2026-12-08): a few hundred views, then millions; the difference named, the test
    expect(h2).toHaveTextContent("Same creator. Only one was tested first.");
    const cards = screen.getAllByRole("listitem", { name: new RegExp(`of ${RESULTS.length}$`) });
    expect(cards).toHaveLength(RESULTS.length);
    RESULTS.forEach((e, i) => {
      const card = cards[i]!;
      const panes = [...card.querySelectorAll("figure")];
      // two tall cards: which video in a chip, its views at the foot
      expect(panes.map((f) => f.getAttribute("data-which"))).toEqual(["guessed", "tested"]);
      expect(panes[0]!.querySelector("figcaption")).toHaveTextContent(WORDS.results.guessed);
      expect(panes[1]!.querySelector("figcaption")).toHaveTextContent(WORDS.results.tested);
      expect(panes[0]!.querySelector("p")!.textContent).toBe(`${e.guessed.views} ${WORDS.results.views}`);
      expect(panes[1]!.querySelector("p")!.textContent).toBe(`${e.tested.views} ${WORDS.results.views}`);
      // a mock has no footage: a drawn stand-in, named for a reader as the video it stands for
      expect(within(card).getByRole("img", { name: WORDS.results.video(e.handle, WORDS.results.tested, e.tested.views) })).toBeInTheDocument();
      expect(card.querySelector("img")).toBeNull();
      // then who, once: the platform's mark, the name, the Example tag
      const who = card.lastElementChild!;
      expect(within(who as HTMLElement).getByText(e.name)).toBeInTheDocument();
      expect(within(who as HTMLElement).getByRole("img", { name: e.platform })).toBeInTheDocument();
      expect(who.textContent).toContain(WORDS.trust.mock);
      // an example has no account to open: no link on a mock card (its url is "#")
      expect(within(card).queryByRole("link")).toBeNull();
    });
  });

  it("are a few hundred views beside millions, and every mock shows no face and no footage", () => {
    for (const e of RESULTS) {
      expect(e.guessed.views).toMatch(/^\d{2,3}$/);
      expect(e.tested.views).toMatch(/^\d+(\.\d)?M$/);
      if (e.mock) expect([e.face, e.guessed.poster, e.guessed.video, e.tested.poster, e.tested.video]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    }
  });

  it("draw a real entry's own posts and its account link", () => {
    const real = { ...RESULTS[0]!, mock: undefined, guessed: { views: "212", poster: "/landing/real-a.webp" }, tested: { views: "1.8M", poster: "/landing/real-b.webp" }, url: "https://example.com/real" };
    render(<Results entries={[real]} allowMock={false} />);
    const imgs = [...document.querySelectorAll<HTMLImageElement>("#results figure img")];
    expect(imgs.map((i) => i.getAttribute("src"))).toEqual(["/landing/real-a.webp", "/landing/real-b.webp"]);
    for (const i of imgs) expect(i).toHaveAttribute("loading", "lazy");
    expect(screen.getByRole("link", { name: /See the account/ })).toHaveAttribute("href", real.url);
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

describe("the moving strip under the hero's button: real posts, not proof", () => {
  it("is headed by the library's counted views, then draws its six real posts: each opens its post, with its views and its creator's @ from its link", () => {
    render(<Formats />);
    // the figure is scale.ts's (summed views of the library, counted), never typed (owner 2026-12-08)
    const title = document.getElementById("attila-formats")!;
    expect(title).toHaveTextContent(`${short(SCALE.views)} ${WORDS.formats.title}`);
    expect(title.querySelector("b")).toHaveTextContent(short(SCALE.views));
    // the loop's second copy is hidden from readers and the keyboard: the posts are said once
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
    const copy = [...document.querySelectorAll("[data-formats] li[aria-hidden]")];
    expect(copy).toHaveLength(COVERS.length);
    for (const li of copy) expect(li.querySelector("a")).toHaveAttribute("tabindex", "-1");
    // views as counted, shown rounded down: never more than the count
    for (const c of COVERS) expect(Number(short(c.views).replace("M", "")) * 1e6).toBeLessThanOrEqual(c.views);
    // nothing under the strip (owner 2026-12-08), and nothing calls them Attila's users
    expect(document.querySelector("[data-formats]")!.lastElementChild!.tagName).not.toBe("P");
    expect(document.body.textContent).not.toMatch(/\bMock\b|\bExample\b|remix method|using Attila/i);
  });

  it("fetches nothing heavy at first paint: stills lazy and low priority, clips with no source, muted, inline, looping", () => {
    render(<Formats />);
    for (const img of document.querySelectorAll("[data-formats] img")) {
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("fetchpriority", "low");
      expect(Number(img.getAttribute("width"))).toBeLessThanOrEqual(136);
    }
    const clips = [...document.querySelectorAll<HTMLVideoElement>("[data-formats] video")];
    expect(clips).toHaveLength(COVERS.filter((c) => c.video).length * 2);
    for (const v of clips) {
      expect(v.getAttribute("src")).toBeNull();
      expect(v.dataset.src).toMatch(/^\/landing\/fv\d\.mp4$/);
      expect(v.muted).toBe(true);
      expect(v).toHaveAttribute("playsinline");
      expect(v).toHaveAttribute("loop");
      expect(v).toHaveAttribute("preload", "none");
    }
  });

  it("gives a clip its source and plays it once it is on screen, pauses it when it leaves, and plays none under the page's pause", () => {
    const watched: Element[] = [];
    let report: IntersectionObserverCallback = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: IntersectionObserverCallback) {
          report = cb;
        }
        observe(el: Element) {
          watched.push(el);
        }
        unobserve() {}
        disconnect() {}
        takeRecords() {
          return [];
        }
      },
    );
    const played: string[] = [];
    const paused: string[] = [];
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
      played.push(this.getAttribute("src") ?? "");
      return Promise.resolve();
    });
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
      paused.push(this.dataset.src ?? "");
    });
    try {
      render(<Formats />);
      // the page has loaded (happy-dom: readyState complete), so every clip is watched
      const clips = [...document.querySelectorAll<HTMLVideoElement>("[data-formats] video")];
      expect(watched).toEqual(clips);
      const first = clips[0]!;
      act(() => report([{ target: first, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
      expect(first.getAttribute("src")).toBe(COVERS[0]!.video);
      expect(played).toEqual([COVERS[0]!.video]);
      act(() => report([{ target: first, isIntersecting: false } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
      expect(paused).toContain(COVERS[0]!.video);
      // the page's pause holds every clip, and nothing is watched while it holds
      watched.length = 0;
      act(() => setPaused(true));
      expect(watched).toEqual([]);
      expect(paused.filter((x) => x === COVERS[1]!.video).length).toBeGreaterThan(0);
    } finally {
      act(() => setPaused(false));
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("stands under the hero's button, last in the hero, in production as well", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("LANDING_MOCK_PROOF", "off");
    render(<AttilaLanding />);
    const strip = document.querySelector("[data-formats]")!;
    expect(strip.previousElementSibling!.querySelector("a[data-start-main]")).not.toBeNull();
    // the hero ends on it; the simulation is a section of its own after it (owner 2026-12-08)
    expect(strip.nextElementSibling).toBeNull();
    expect(strip.closest("section")!.nextElementSibling!.id).toBe("clone");
    // each post once where readers see it (the loop's second copy is hidden)
    for (const c of COVERS) expect(document.querySelectorAll(`li:not([aria-hidden]) img[src="${c.img}"]`)).toHaveLength(1);
  });
});
