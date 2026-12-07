/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { TRIAL } from "@/lib/pricing";
import { AttilaLanding } from "../landing";
import styles from "../landing.module.css";
import { LEDGER, SMALLEST } from "../ledger-data";
import { LEDGER_SHOWN } from "../ledger";
import { LOGOS } from "../logos";
import { priceWords } from "../price-words";
import { Questions } from "../questions";
import { count, SCALE, short } from "../scale";
import { WORDS } from "../words";

/** The page's one action says the price. */
const START = `Start for ${TRIAL.price}`;

afterEach(cleanup);

describe("AttilaLanding", () => {
  it("leads with the headline in two tones, and says under the hero's action what the dollar buys", () => {
    render(<AttilaLanding />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(`${WORDS.hero.title} ${WORDS.hero.titleEnd}`);
    expect(h1.querySelector("span")).toHaveTextContent(WORDS.hero.titleEnd);
    const hero = h1.closest("section")!;
    // the page's first line, over the headline: the dataset's count, from scale.ts (the owner's figure)
    const first = hero.querySelector("p")!;
    expect(first.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(first.textContent).toContain(`${count(SCALE.dataset)} ${WORDS.hero.stat.dataset}`);
    expect(count(SCALE.dataset)).toBe("10,283,914");
    // what Attila is: the footer says it beside the lockup
    expect(within(screen.getByRole("contentinfo")).getByText(WORDS.brand.line)).toBeInTheDocument();
    // no rating and no proof block while proof-data.ts holds only open slots
    expect(hero.textContent).not.toMatch(/reviews|Placeholder/);
    expect(hero.textContent).toContain(priceWords().actionTerms);
    expect(hero.textContent).not.toMatch(/cheat code|Free to set up/);
  });

  it("starts from the hero and the close with a plain form to /start that carries the handle", () => {
    render(<AttilaLanding />);
    const forms = [...document.querySelectorAll<HTMLFormElement>("form[data-handle-start]")];
    expect(forms).toHaveLength(2); // hero, close (the plan cards name their plan: price.test.tsx)
    for (const form of forms) {
      // a GET form: it works before any script, and /start reads ?handle=
      expect(form.getAttribute("action")).toBe("/start");
      expect(form.method).toBe("get");
      const field = within(form).getByRole("textbox", { name: WORDS.handle.label });
      expect(field).toHaveAttribute("name", "handle");
      expect(field).not.toBeRequired(); // optional: an empty field starts the same setup
      expect(within(form).getByRole("button", { name: START })).toHaveAttribute("type", "submit");
    }
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("link", { name: START })).toHaveAttribute("href", "/start");
    // the plan cards say the same words and start their own plan
    const cards = within(document.getElementById("price")!).getAllByRole("article");
    expect(cards.length).toBeGreaterThanOrEqual(2);
    for (const card of cards) {
      expect(within(card).getByRole("link").getAttribute("href")).toMatch(/^\/start\?plan=(starter|pro|studio)(&cycle=annual)?$/);
    }
  });

  it("has a target for each header anchor", () => {
    const { container } = render(<AttilaLanding />);
    for (const { href } of WORDS.header.nav) expect(container.querySelector(href)).not.toBeNull();
  });

  it("shows no proof while there is no real proof", () => {
    render(<AttilaLanding />);
    expect(document.getElementById("proof")).toBeNull();
    expect(document.getElementById("founder")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Sample data|Maya Ortiz|1\.9K|Placeholder|Creator name|Founder name/);
  });

  it("states the library's size from one place, once, at the ledger (the hero's line is the whole dataset)", () => {
    render(<AttilaLanding />);
    const band = document.getElementById("why")!;
    expect(document.getElementById("library")!.textContent).toContain(WORDS.ledger.library(count(SCALE.videos), short(SCALE.views)));
    // one scale at the top of the page: the band under the hero no longer repeats counts
    expect(band.textContent).not.toContain(count(SCALE.videos));
    // the offer says the same counts, not its own
    expect(document.getElementById("price")!.textContent).toContain(count(SCALE.videos));
    // the logo wall: the live cells only (logos.ts), each under its small word; no open slot reaches a visitor
    const cells = [...band.querySelectorAll("ul li[data-kind]")];
    expect(cells.map((li) => li.querySelector("span")!.textContent)).toEqual(LOGOS.filter((c) => c.live).map((c) => c.name));
    expect(cells.map((li) => li.querySelector("small")!.textContent)).toEqual(LOGOS.filter((c) => c.live).map((c) => WORDS.wall[c.kind]));
    // Claude and ChatGPT are on the wall as coming, and nowhere as something Attila is built on
    for (const name of ["Claude", "ChatGPT"]) {
      const cell = cells.find((li) => li.querySelector("span")!.textContent === name)!;
      expect(cell.querySelector("small")!.textContent).toBe("Coming soon");
      expect(cell.querySelector("svg")).toBeNull();
    }
    expect(document.body.textContent).not.toMatch(/OpenAI|Anthropic|DeepSeek|Placeholder/);
  });

  it("shows the top real posts from the library, each with its numbers and the way to check it", () => {
    render(<AttilaLanding />);
    const ledger = document.getElementById("library")!;
    const rows = within(ledger).getAllByRole("listitem");
    expect(LEDGER_SHOWN).toBe(3);
    expect(rows).toHaveLength(LEDGER_SHOWN);
    LEDGER.slice(0, LEDGER_SHOWN).forEach((post, i) => {
      const row = within(rows[i]!);
      expect(rows[i]!.textContent).toContain(post.hook);
      expect(row.getByText(count(post.followers))).toBeInTheDocument();
      // the multiple is worked out from the two counts, rounded down
      expect(row.getByText(`${count(Math.floor(post.views / post.followers))}×`)).toBeInTheDocument();
      const link = row.getByRole("link");
      expect(link).toHaveAttribute("href", post.url);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("rel")).toContain("noopener");
    });
    // nobody is named in the page's words or shown as a user
    for (const post of LEDGER) {
      const handle = /@([^/]+)/.exec(post.url)![1]!;
      expect(document.body.textContent).not.toContain(handle);
    }
    expect(ledger.textContent).toContain("no connection to Attila");
  });

  it("is cut to the length of the references: no method section, no app pieces or cost panels under the price", () => {
    render(<AttilaLanding />);
    expect(document.getElementById("method")).toBeNull();
    const price = document.getElementById("price")!;
    expect(price.querySelector("[class*=pieces], [class*=cost], .ax-screen")).toBeNull();
    // what it cannot do is still said, where a visitor asks
    expect(document.getElementById("questions")!.textContent).toContain("It can’t tell you how many views you’ll get. Nobody can.");
  });

  it("shows the four chapters and none of the retired tiles", () => {
    render(<AttilaLanding />);
    for (const c of WORDS.platform.chapters) expect(screen.getAllByText(c.title).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/Edit the take|Keep score/);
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

describe("Questions", () => {
  it("lists the six questions closed at rest, each with its round toggle", () => {
    const { container } = render(<Questions />);
    const rows = [...container.querySelectorAll("details")];
    const p = priceWords();
    expect(rows.map((d) => d.querySelector("summary")!.textContent)).toEqual([
      ...WORDS.questions.first.map((it) => it.q),
      p.afterTrialQuestion,
      WORDS.questions.small.q,
      ...WORDS.questions.items.map((it) => it.q),
    ]);
    // it opens on what happens when they tap, and never promises views
    expect(rows[0]!.querySelector("summary")!.textContent).toBe("What happens when I tap Start?");
    expect(container.textContent).toContain("It can’t tell you how many views you’ll get.");
    expect(rows).toHaveLength(6);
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
      ["Platform", "#platform"],
      ["Pricing", "#price"],
      ["Questions", "#questions"],
      [WORDS.header.signIn, signIn.getAttribute("href")],
    ]);
    for (const a of links.slice(0, 3)) expect(container.querySelector(a.getAttribute("href")!)).not.toBeNull();
    expect(foot.getByText("© 2026 Attila Labs")).toBeInTheDocument();
    expect(foot.queryByRole("link", { name: /Impressum|Imprint|Privacy|Terms/i })).toBeNull();
  });
});
