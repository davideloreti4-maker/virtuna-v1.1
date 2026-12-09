/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { TRIAL } from "@/lib/pricing";
import { COVERS } from "../cover-row-data";
import { FLOP_TO_VIRAL } from "../flop-to-viral-data";
import { AttilaLanding } from "../landing";
import styles from "../landing.module.css";
import { handleOf, LEDGER, SMALLEST } from "../ledger-data";
import { priceWords } from "../price-words";
import { REMIXERS } from "../remixers-data";
import { Questions } from "../questions";
import { count, SCALE, spoken } from "../scale";
import { WORDS } from "../words";

/** The page's one action says the price. */
const START = `Try for ${TRIAL.price}`;

afterEach(cleanup);

describe("AttilaLanding", () => {
  it("gives the simulation a section of its own after the hero: its headline, its line, the phone story beside the film, the example's label", () => {
    const { container } = render(<AttilaLanding />);
    const hero = container.querySelector('section[aria-labelledby="attila-hero"]')!;
    // not in the hero any more (owner 2026-12-08: "a separate section same as the others")
    expect(hero.querySelector("[data-story-window], [data-film-window]")).toBeNull();
    const sim = hero.nextElementSibling!;
    expect(sim.id).toBe("clone");
    // one headline in two tones, as every section's: the caption is its grey half
    expect(within(sim as HTMLElement).getByRole("heading", { level: 2 })).toHaveTextContent(`${WORDS.hero.clone.title} ${WORDS.hero.clone.titleEnd}`);
    expect(sim.querySelector("[data-story-window]")).not.toBeNull();
    expect(sim.querySelector("[data-film-window]")).not.toBeNull();
    // no "Example account" under the window (owner 2026-12-08: removed), and no button in the section
    expect(sim.textContent).not.toMatch(/example account/i);
    expect(sim.querySelector("a")).toBeNull();
    expect(container.querySelector("#why")).toBeNull();
  });

  it("leads with the pill, the headline with \"go viral\" in the accent, its end in grey, a real post opened by TikTok's icon, the covers", () => {
    render(<AttilaLanding />);
    const h1 = screen.getByRole("heading", { level: 1 });
    // the headline as a reader hears it (owner 2026-12-09): one sentence; no live count in it any more
    expect(h1).toHaveAccessibleName(`${WORDS.hero.title} ${WORDS.hero.titleEnd}`);
    expect(h1).toHaveAccessibleName("Know if your video will go viral before you post it.");
    expect(h1.textContent).not.toContain(count(SCALE.dataset));
    // one block of text (its largest paint): the accent an inline <b> holding the title's end, the grey half a <span>
    // after a break
    expect(h1.querySelector(":scope > b")!.textContent).toBe(WORDS.hero.titleHot);
    expect(h1.querySelector(":scope > br")).not.toBeNull();
    expect(h1.querySelector(":scope > span")!.textContent).toBe(WORDS.hero.titleEnd);
    expect(h1.querySelectorAll("div, p")).toHaveLength(0);
    const hero = h1.closest("section")!;
    // the pill over the headline (owner 2026-12-08): the app's Audience glyph, "Simulate how your audience reacts to your
    // video" (the tail shows from 480 px), a cream arrow; one tap to the simulation's section
    const pill = within(hero).getByRole("link", { name: `${WORDS.hero.pill.lead} ${WORDS.hero.pill.tail}` });
    expect(pill).toHaveAccessibleName("Simulate how your audience reacts to your video");
    expect(pill).toHaveAttribute("href", "#clone");
    expect(pill.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pill.querySelector("b")).toHaveTextContent("Simulate how your audience reacts");
    // the ring, the arrow and the light round the hairline are drawn, never said; the light's rx is an attribute too
    // (Safari before 17.4 ignores the CSS rx)
    for (const svg of pill.querySelectorAll("svg")) expect(svg.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(pill.querySelector('rect[pathLength="100"]')).toHaveAttribute("rx", "16");
    // the pill opens the simulation's section, right after the hero
    expect(hero.nextElementSibling!.id).toBe("clone");
    // the line: TikTok's icon, then the ledger's first row as counted, its creator's @ in the full tone (owner
    // 2026-12-07); it ends there (clean-UX pass 2026-12-08: "Stop guessing. Steal…" cut, the close says it)
    const story = LEDGER[0]!;
    const line = WORDS.hero.sub.line(handleOf(story), count(story.followers), spoken(story.views));
    // (the handle is its own element, so the line is found by the <p>'s whole text)
    const sub = within(hero).getByText((_, el) => el?.tagName === "P" && el.textContent === line);
    expect(sub.textContent).toBe(line);
    expect(sub.textContent).toBe(
      "@paula.eatss had 767 followers when one video hit 3.8 million views.",
    );
    expect(within(sub).getByRole("img", { name: WORDS.hero.platform })).toBeInTheDocument();
    // the handle stands in its own element (the full tone), not a link
    const who = within(sub).getByText("@paula.eatss");
    expect(who.tagName).toBe("B");
    expect(who.closest("a")).toBeNull();
    // the old covers row is gone: its six posts are the strip under the button (formats.tsx), shown once
    expect(hero.querySelector("[data-covers]")).toBeNull();
    // (the moving strip holds the posts twice for its loop; the second copy is hidden from readers)
    expect(hero.querySelectorAll(`li:not([aria-hidden]) img[src="${COVERS[0]!.img}"]`)).toHaveLength(1);
    // gone (owner 2026-12-07): the views chips, the terms line under the button, the three figures
    expect(hero.textContent).not.toContain("Views on real posts in the library");
    expect(hero.textContent).not.toMatch(/free|before you pay|no card/i);
    expect(hero.querySelector("[data-hero-figures]")).toBeNull();
    // the window's caption: what the visitor does with the clone (the dataset is the headline's)
    expect(hero.nextElementSibling!.textContent).toContain(WORDS.hero.clone.titleEnd);
    // what Attila is: the footer says it beside the lockup
    expect(within(screen.getByRole("contentinfo")).getByText(WORDS.brand.line)).toBeInTheDocument();
    // no rating and no proof block while proof-data.ts holds only open slots
    expect(hero.textContent).not.toMatch(/Placeholder/);
    // no review pill under the button for now (owner 2026-12-08: "remove the review pill for now"); the pair (604 views
    // beside 2M, owner 2026-12-09) follows the button, the strip of real posts follows the pair
    expect(hero.querySelector("[data-trust]")).toBeNull();
    const pair = hero.querySelector("[data-vs]")!;
    expect(pair.previousElementSibling!.querySelector("a[data-start-main]")).not.toBeNull();
    expect(pair.nextElementSibling).toBe(hero.querySelector("[data-formats]"));
  });

  it("starts from the hero, the offer (its plan) and the close (the button alone), with the same plain link", () => {
    render(<AttilaLanding />);
    const hero = screen.getByRole("heading", { level: 1 }).closest("section")!;
    // the hero: one button to /start, no field in a phone's first screen (owner 2026-12-07); beside it (wide only) the
    // way down to the app's story under the hero
    expect(hero.querySelector("form")).toBeNull();
    expect(within(hero).getByRole("link", { name: START })).toHaveAttribute("href", "/start");
    expect(within(hero).getByRole("link", { name: WORDS.hero.demo })).toHaveAttribute("href", "#steal");
    // no handle field anywhere yet: the close is the button alone (owner 2026-12-08; funnel v2 brings the field)
    expect(document.querySelector("form[data-handle-start]")).toBeNull();
    // sections 1 and 2 carry no button of their own (owner 2026-12-08: "remove the cta button on steal what blew up and
    // your 1000 viewers")
    for (const id of ["steal", "viewers"]) expect(document.getElementById(id)!.querySelector('a[href^="/start"]')).toBeNull();
    const close = screen.getByRole("heading", { name: new RegExp(`^${WORDS.close.title}`) }).closest("section")!;
    const closeLinks = within(close).getAllByRole("link");
    expect(closeLinks).toHaveLength(1);
    expect(closeLinks[0]).toHaveTextContent(START);
    expect(closeLinks[0]).toHaveAttribute("href", "/start");
    // the close says three short lines and nothing under its button
    expect(close.textContent).toBe(`${WORDS.close.title} ${WORDS.close.titleEnd(TRIAL.price).join(" ")}${START}`);
    // the header has no action (owner 2026-12-08: "remove the try attila button from top nav")
    expect(screen.getByRole("banner").querySelector('a[href^="/start"]')).toBeNull();
    // the offer: a button per plan card, each to its own plan
    expect(within(document.querySelector<HTMLElement>("[data-offer-card]")!).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
      "/start?plan=starter",
      "/start?plan=pro",
      "/start?plan=studio",
    ]);
  });

  it("has a target for each header anchor", () => {
    const { container } = render(<AttilaLanding />);
    for (const { href } of WORDS.header.nav) expect(container.querySelector(href)).not.toBeNull();
  });

  it("runs each feature beside its proof (owner 2026-12-08: maximize for conversion): the simulation and the 1,000 viewers, results, the steal story and the remixers, the founder before the offer, the questions after it", () => {
    render(<AttilaLanding />);
    const ids = [...document.querySelectorAll("main section[id]")].map((s) => s.id);
    expect(ids).toEqual(["clone", "viewers", "results", "steal", "remixers", "founder", "price", "questions"]);
    // the two app windows, drawn empty by the server (their screens come in the browser when near) and labelled
    for (const w of document.querySelectorAll("[data-app-window]")) {
      expect(w).toHaveAttribute("role", "img");
      expect(w.getAttribute("aria-label")!.length).toBeGreaterThan(40);
      expect(w.children).toHaveLength(0);
    }
    expect([...document.querySelectorAll("[data-app-window]")].map((w) => w.getAttribute("data-app-window"))).toEqual(["viewers", "steal"]);
    // and no "Example account" under any window (owner 2026-12-08: removed)
    expect(document.querySelector("main")!.textContent).not.toMatch(/example account/i);
  });

  it("names real creators only where their own post stands: the hero's line (the ledger's first row), the strip and the remixers", () => {
    render(<AttilaLanding />);
    // the strip (owner 2026-12-08, "with @ and views"): each post's creator once, beside the post, read from its link
    const strip = document.querySelector<HTMLElement>("[data-formats]")!;
    // (the loop's second copy, hidden from readers, repeats them)
    const seen = [...strip.querySelectorAll("li:not([aria-hidden])")].map((li) => li.textContent).join(" ");
    for (const c of COVERS) expect(seen.split(handleOf(c))).toHaveLength(2);
    // the remixers (owner 2026-12-08): each post's creator beside it, read from its link
    const fmt = document.getElementById("remixers")!;
    for (const r of REMIXERS) for (const p of [r.original, r.remix]) expect(fmt.textContent!.split(handleOf(p))).toHaveLength(2);
    // outside the strip and the remixers, only the hero's line names anyone: the ledger's first row, once (owner 2026-12-07)
    const outside = document.body.textContent!.replace(strip.textContent!, "").replace(fmt.textContent!, "");
    expect(outside.split(handleOf(LEDGER[0]!).slice(1))).toHaveLength(2);
    expect(document.querySelector("section[aria-labelledby='attila-hero'] p")!.textContent).toContain(handleOf(LEDGER[0]!));
    for (const c of COVERS.filter((x) => x.url !== LEDGER[0]!.url)) expect(outside, handleOf(c)).not.toContain(handleOf(c).slice(1));
    for (const post of LEDGER.slice(1)) expect(outside).not.toContain(handleOf(post).slice(1));
    // the pair under the hero's button (owner 2026-12-09): her @ on each of her own two posts, read from its link, and
    // nowhere else on the page
    const pair = document.querySelector<HTMLElement>("[data-vs]")!;
    for (const run of [FLOP_TO_VIRAL.flop, FLOP_TO_VIRAL.hit]) {
      const card = within(pair).getByRole("region", { name: WORDS.flop.card(run.views) });
      expect(card.textContent!.split(handleOf(run))).toHaveLength(2);
    }
    expect(document.body.textContent!.replace(pair.textContent!, "")).not.toContain(handleOf(FLOP_TO_VIRAL.flop).slice(1));
  });

  it("is cut: no tour, no band cards, no logo wall, no method, no cost panels; nothing announced as coming; no vendor named", () => {
    render(<AttilaLanding />);
    for (const gone of ["platform", "method", "library", "proof", "receipts"]) expect(document.getElementById(gone)).toBeNull();
    // the band under the window is gone; its label stands under the window in the simulation's section
    expect(document.getElementById("why")).toBeNull();
    expect(document.querySelector("[data-band]")).toBeNull();
    expect(document.getElementById("price")!.querySelector("[class*=pieces], [class*=cost], .ax-screen")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Coming soon|OpenAI|Anthropic|DeepSeek|Placeholder|Edit the take|Keep score/);
    // what it cannot do is still said, where a visitor asks
    expect(document.getElementById("questions")!.textContent).toContain("It can’t tell you how many views you’ll get. Nobody can.");
  });

  it("states the trial pricing reads", () => {
    render(<AttilaLanding />);
    expect(document.body.textContent).toContain(`for ${TRIAL.days} days`);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<AttilaLanding />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up (the repo's other axe tests say the same)
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("handleOf", () => {
  it("reads a post's creator from its link: @ and the link's first path segment", () => {
    expect(LEDGER[0]!.url).toBe("https://www.tiktok.com/@paula.eatss/video/7696061059580300552");
    expect(handleOf(LEDGER[0]!)).toBe("@paula.eatss");
    // one @, whatever the link carries
    for (const post of LEDGER) expect(handleOf(post)).toMatch(/^@[^@/]+$/);
  });
});

describe("Questions", () => {
  it("lists the five questions closed at rest, each with its round toggle, the trial's first", () => {
    const { container } = render(<Questions />);
    const rows = [...container.querySelectorAll("details")];
    const p = priceWords();
    const q = WORDS.questions;
    expect(rows.map((d) => d.querySelector("summary")!.textContent)).toEqual([p.afterTrialQuestion, q.canItTell.q, q.stealing.q, q.small.q, q.instagram.q]);
    expect(rows[0]!.querySelector("summary")!.textContent).toBe("What happens after 3 days?");
    expect(rows[0]!.querySelector("p")!.textContent).toBe(p.afterTrialAnswer);
    expect(container.textContent).toContain("It can’t tell you how many views you’ll get.");
    expect(rows.every((d) => !d.open)).toBe(true);
    // the small-account answer quotes the ledger's smallest account, not a typed number
    expect(container.textContent).toContain(`${count(SMALLEST.followers)} followers`);
    for (const d of rows) {
      const toggles = d.querySelectorAll(`summary > .${styles.toggle}`);
      expect(toggles).toHaveLength(1);
      expect(toggles[0]).toHaveAttribute("aria-hidden", "true");
    }
  });

  /* happy-dom computes no layout or motion: the stylesheet's rules are the contract (as in pause.test.tsx) */
  it("opens the answer in 0.42 s with a fade, only where the browser can and the visitor allows it", () => {
    const css = readFileSync(join(process.cwd(), "src/components/marketing/attila/landing.module.css"), "utf8");
    /* the toggle is round and fills with the light action when open (the page is dark since 2026-12-05) */
    expect(/\.toggle\s*\{([^}]*)\}/.exec(css)?.[1]).toMatch(/border-radius:\s*50%/);
    expect(/details\[open\] \.toggle\s*\{([^}]*)\}/.exec(css)?.[1]).toMatch(/background:\s*var\(--action\)/);
    /* every transition sits inside the no-preference block; the open's motion also needs ::details-content and
       interpolate-size, so other browsers just open it */
    const motion = css.slice(css.indexOf("@media (prefers-reduced-motion: no-preference)"));
    expect(motion).toContain("@supports (interpolate-size: allow-keywords) and selector(::details-content)");
    expect(motion).toMatch(/interpolate-size:\s*allow-keywords/);
    expect(motion).toMatch(/details::details-content\s*\{[^}]*block-size:\s*0[^}]*opacity:\s*0/);
    expect(motion).toMatch(/details\[open\]::details-content\s*\{[^}]*block-size:\s*auto[^}]*0\.42s/);
    expect(css.slice(0, css.indexOf("@media (prefers-reduced-motion: no-preference)"))).not.toMatch(
      /\.(toggle|qaList)[^{]*\{[^}]*transition/,
    );
  });
});

describe("Footer", () => {
  it("links the page's three anchors and Sign in as the header does, then the ©; no legal pages yet", () => {
    const { container } = render(<AttilaLanding />);
    const foot = within(screen.getByRole("contentinfo"));
    const signIn = within(screen.getByRole("banner")).getByRole("link", { name: WORDS.header.signIn });
    const links = within(foot.getByRole("navigation", { name: WORDS.footer.navLabel })).getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Platform", "#steal"],
      ["Pricing", "#price"],
      ["Questions", "#questions"],
      [WORDS.header.signIn, signIn.getAttribute("href")],
    ]);
    for (const a of links.slice(0, 3)) expect(container.querySelector(a.getAttribute("href")!)).not.toBeNull();
    expect(foot.getByText("© 2026 Attila Labs")).toBeInTheDocument();
    expect(foot.queryByRole("link", { name: /Impressum|Imprint|Privacy|Terms/i })).toBeNull();
  });
});
