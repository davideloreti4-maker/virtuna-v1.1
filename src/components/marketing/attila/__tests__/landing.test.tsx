/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { TRIAL } from "@/lib/pricing";
import { COVERS } from "../cover-row-data";
import { AttilaLanding } from "../landing";
import styles from "../landing.module.css";
import { handleOf, LEDGER, SMALLEST } from "../ledger-data";
import { priceWords } from "../price-words";
import { Questions } from "../questions";
import { count, SCALE, short, spoken } from "../scale";
import { WORDS } from "../words";

/** The page's one action says the price. */
const START = `Try Attila for ${TRIAL.price}`;

afterEach(cleanup);

describe("AttilaLanding", () => {
  it("holds the phone window (the test story) beside the film, and the main button after the example's label", () => {
    const { container } = render(<AttilaLanding />);
    const hero = container.querySelector('section[aria-labelledby="attila-hero"]')!;
    expect(hero.querySelector("[data-story-window]")).not.toBeNull();
    expect(hero.querySelector("[data-film-window]")).not.toBeNull();
    const note = container.querySelector("#why p")!;
    expect(note.textContent).toBe(WORDS.hero.example);
    // one button in the hero (owner 2026-12-08): nothing under the window's label
    expect(note.nextElementSibling).toBeNull();
    expect(container.querySelector("#why a")).toBeNull();
  });

  it("leads with the pill, the live count you can steal, the goal in grey, a real post opened by TikTok's icon, the covers", () => {
    render(<AttilaLanding />);
    const h1 = screen.getByRole("heading", { level: 1 });
    // the headline as a reader hears it: the dataset's counted figure (scale.ts, the owner's), what it is, the goal
    expect(h1).toHaveAccessibleName(`${count(SCALE.dataset)} ${WORDS.hero.title} ${WORDS.hero.titleEnd}`);
    expect(count(SCALE.dataset)).toBe("10,283,914");
    // (compared as written: the matcher folds the no-break space that keeps "1M views" on one line)
    expect(h1.querySelector(":scope > span")!.textContent).toBe(WORDS.hero.titleEnd);
    const hero = h1.closest("section")!;
    // the pill over the headline: the twist, one tap from the window that shows it
    // (its viewers are scale.ts's, the test's size, never typed)
    const pill = within(hero).getByRole("link", { name: `${WORDS.hero.pill.tag} ${WORDS.hero.pill.text(count(SCALE.viewersPerTest))}` });
    expect(pill).toHaveAccessibleName("New Test your video on 1,000 audience clones");
    expect(pill).toHaveAttribute("href", "#clone");
    // the light round its hairline: a rect tracing the border, its length normalised to 100 so one dash laps it at an
    // even speed (owner 2026-12-07); hidden from readers, no title
    const lap = pill.querySelector('svg[aria-hidden="true"] > rect[pathLength="100"]');
    expect(lap).not.toBeNull();
    // its corner radius as an attribute too: Safari before 17.4 ignores the CSS `rx` (the CSS still wins elsewhere)
    expect(lap).toHaveAttribute("rx", "13.5");
    expect(lap!.closest("svg")!.querySelector("title")).toBeNull();
    expect(pill.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(hero.querySelector("#clone")).toHaveTextContent(WORDS.hero.clone.title);
    // the line: TikTok's icon, then the ledger's first row as counted, its creator's @ in the full tone (owner
    // 2026-12-07), then steal and make it yours; it ends there
    const story = LEDGER[0]!;
    const line = WORDS.hero.sub.line(handleOf(story), count(story.followers), spoken(story.views));
    // (the handle is its own element, so the line is found by the <p>'s whole text)
    const sub = within(hero).getByText((_, el) => el?.tagName === "P" && el.textContent === line);
    expect(sub.textContent).toBe(line);
    expect(sub.textContent).toBe(
      "@paula.eatss had 767 followers when one video hit 3.8 million views. Stop guessing. Steal what already works and make it yours.",
    );
    expect(within(sub).getByRole("img", { name: WORDS.hero.platform })).toBeInTheDocument();
    // the handle stands in its own element (the full tone), not a link
    const who = within(sub).getByText("@paula.eatss");
    expect(who.tagName).toBe("B");
    expect(who.closest("a")).toBeNull();
    // the covers row: the six real posts in order, then its words; no handle anywhere in it
    const row = hero.querySelector<HTMLElement>("[data-covers]")!;
    expect([...row.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual(COVERS.map((c) => c.img));
    // not preloaded (React auto-preloads the first server-rendered images unless low priority or lazy): the thumbnails
    // must not compete with the render-blocking CSS; not lazy either, they are in the first screen
    for (const img of row.querySelectorAll("img")) {
      expect(img).toHaveAttribute("fetchpriority", "low");
      expect(img).not.toHaveAttribute("loading", "lazy");
    }
    expect(row.textContent).toBe(WORDS.hero.covers.line(short(SCALE.views)));
    expect(row.textContent).toBe("41.7B views generated by creators");
    expect(row.textContent).not.toMatch(/@\w/);
    // gone (owner 2026-12-07): the views chips, the terms line under the button, the three figures
    expect(hero.textContent).not.toContain("Views on real posts in the library");
    expect(hero.textContent).not.toMatch(/free|before you pay|no card/i);
    expect(hero.querySelector("[data-hero-figures]")).toBeNull();
    // the window's caption: what the visitor does with the clone (the dataset is the headline's)
    expect(hero.textContent).toContain(WORDS.hero.clone.line);
    // what Attila is: the footer says it beside the lockup
    expect(within(screen.getByRole("contentinfo")).getByText(WORDS.brand.line)).toBeInTheDocument();
    // no rating and no proof block while proof-data.ts holds only open slots
    expect(hero.textContent).not.toMatch(/Placeholder/);
    // the first proof stands right under the button (owner 2026-12-08: proof in the first screen); in a preview it is the
    // mock rating, marked (proof.test.tsx: production draws none until it is real)
    const trust = hero.querySelector("[data-trust]")!;
    expect(trust.previousElementSibling!.matches("a[data-start-main]") || trust.previousElementSibling!.matches("a")).toBe(true);
  });

  it("starts from every section with the same plain link: the hero, sections 1 and 2, the offer (its plan), the close (the button alone)", () => {
    render(<AttilaLanding />);
    const hero = screen.getByRole("heading", { level: 1 }).closest("section")!;
    // the hero: one button to /start, no field in a phone's first screen (owner 2026-12-07); beside it (wide only) the
    // way down to the app's story under the hero
    expect(hero.querySelector("form")).toBeNull();
    expect(within(hero).getByRole("link", { name: START })).toHaveAttribute("href", "/start");
    expect(within(hero).getByRole("link", { name: WORDS.hero.demo })).toHaveAttribute("href", "#steal");
    // no handle field anywhere yet: the close is the button alone (owner 2026-12-08; funnel v2 brings the field)
    expect(document.querySelector("form[data-handle-start]")).toBeNull();
    for (const id of ["steal", "viewers"]) {
      const link = within(document.getElementById(id)!).getByRole("link", { name: START });
      expect(link).toHaveAttribute("href", "/start");
      expect(link).toHaveAttribute("data-start-main");
    }
    const close = screen.getByRole("heading", { name: new RegExp(`^${WORDS.close.title}`) }).closest("section")!;
    const closeLinks = within(close).getAllByRole("link");
    expect(closeLinks).toHaveLength(1);
    expect(closeLinks[0]).toHaveTextContent(START);
    expect(closeLinks[0]).toHaveAttribute("href", "/start");
    // the close says three short lines and nothing under its button
    expect(close.textContent).toBe(`${WORDS.close.title} ${WORDS.close.titleEnd(TRIAL.price).join(" ")}${START}`);
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("link", { name: START })).toHaveAttribute("href", "/start");
    // the offer: one button, for the plan picked (Pro first)
    expect(within(document.querySelector("[data-offer-card]")!).getByRole("link")).toHaveAttribute("href", "/start?plan=pro");
  });

  it("has a target for each header anchor", () => {
    const { container } = render(<AttilaLanding />);
    for (const { href } of WORDS.header.nav) expect(container.querySelector(href)).not.toBeNull();
  });

  it("runs, under the hero band, results (proof first), the steal story, the 1,000 viewers, their videos, the offer, the founder, the questions, the close", () => {
    render(<AttilaLanding />);
    const ids = [...document.querySelectorAll("main section[id]")].map((s) => s.id);
    expect(ids).toEqual(["why", "results", "steal", "viewers", "voices", "price", "founder", "questions"]);
    // the two app windows, drawn empty by the server (their screens come in the browser when near) and labelled
    for (const w of document.querySelectorAll("[data-app-window]")) {
      expect(w).toHaveAttribute("role", "img");
      expect(w.getAttribute("aria-label")!.length).toBeGreaterThan(40);
      expect(w.children).toHaveLength(0);
    }
    expect([...document.querySelectorAll("[data-app-window]")].map((w) => w.getAttribute("data-app-window"))).toEqual(["steal", "viewers"]);
  });

  it("names one real creator, the ledger's first row, once, in the hero's line; the small-account answer is the ledger's", () => {
    render(<AttilaLanding />);
    expect(document.body.textContent!.split(handleOf(LEDGER[0]!).slice(1))).toHaveLength(2);
    expect(document.querySelector("section[aria-labelledby='attila-hero'] p")!.textContent).toContain(handleOf(LEDGER[0]!));
    for (const post of LEDGER.slice(1)) expect(document.body.textContent).not.toContain(handleOf(post).slice(1));
  });

  it("is cut: no tour, no band cards, no logo wall, no method, no cost panels; nothing announced as coming; no vendor named", () => {
    render(<AttilaLanding />);
    for (const gone of ["platform", "method", "library", "proof", "receipts"]) expect(document.getElementById(gone)).toBeNull();
    const band = document.getElementById("why")!;
    expect(band.querySelector("[data-band], ul")).toBeNull();
    expect(band.textContent).toBe(WORDS.hero.example);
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
