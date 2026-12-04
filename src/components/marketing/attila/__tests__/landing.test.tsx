/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { TRIAL } from "@/lib/pricing";
import { AttilaLanding } from "../landing";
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
