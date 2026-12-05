/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { TRIAL } from "@/lib/pricing";
import { AttilaLanding } from "../landing";
import styles from "../landing.module.css";
import { priceWords } from "../price-words";
import { Questions } from "../questions";
import { WORDS } from "../words";

afterEach(cleanup);

describe("AttilaLanding", () => {
  it("leads with the headline and no line above it or under the hero button", () => {
    render(<AttilaLanding />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent(WORDS.hero.title);
    const hero = h1.closest("section")!;
    expect(hero.textContent).not.toMatch(/cheat code|Free to set up/);
  });

  it("sends every main button to /start as a plain link", () => {
    render(<AttilaLanding />);
    const starts = screen.getAllByRole("link", { name: WORDS.action.start });
    expect(starts.length).toBeGreaterThanOrEqual(2); // hero, close (the plan cards name their plan: price.test.tsx)
    for (const a of starts) expect(a).toHaveAttribute("href", "/start");
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("link", { name: `Start for ${TRIAL.price}` })).toHaveAttribute("href", "/start");
    // the plan cards say the same words and start their own plan
    const cards = within(document.getElementById("price")!).getAllByRole("article");
    expect(cards.length).toBeGreaterThanOrEqual(2);
    for (const card of cards) {
      expect(within(card).getByRole("link").getAttribute("href")).toMatch(/^\/start\?plan=(starter|pro)(&cycle=annual)?$/);
    }
  });

  it("has a target for each header anchor", () => {
    const { container } = render(<AttilaLanding />);
    for (const { href } of WORDS.header.nav) expect(container.querySelector(href)).not.toBeNull();
  });

  it("shows no proof while there is no real proof", () => {
    render(<AttilaLanding />);
    expect(screen.queryByRole("heading", { name: WORDS.proof.title })).toBeNull();
    expect(document.body.textContent).not.toMatch(/Sample data|Maya Ortiz|1\.9K/);
  });

  it("shows the six chapters and none of the retired tiles", () => {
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
  it("opens the first question at rest, the others closed, each with its round toggle", () => {
    const { container } = render(<Questions />);
    const rows = [...container.querySelectorAll("details")];
    const p = priceWords();
    expect(rows.map((d) => d.querySelector("summary")!.textContent)).toEqual([
      ...WORDS.questions.items.map((it) => it.q),
      p.afterTrialQuestion,
    ]);
    expect(rows.map((d) => d.open)).toEqual([true, false, false, false, false]);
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
