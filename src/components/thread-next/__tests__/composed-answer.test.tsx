/** @vitest-environment happy-dom */

/**
 * The composed card in the new look (owner 2026-12-06): the old card's order, every section kind
 * drawn, the drawer behind "Show all", Copy on the title, no primary, no accent.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";

vi.mock("@/lib/flags/new-look", () => ({ NEW_LOOK_ENABLED: true }));

import type { GaugeState } from "../answer-gauge";
import { ComposedAnswer } from "../composed-answer";
import { RemixAnswer } from "../remix-answer";
import { composed, composedBrief, composedComparison, proof, remix } from "./fixtures/answers";

afterEach(cleanup);

const parts = (name: string) => [...document.querySelectorAll<HTMLElement>(`[data-part="${name}"]`)];
const sectionKinds = () => parts("composed-section").map((el) => el.dataset.kind);

describe("ComposedAnswer, a comparison", () => {
  it("the recipe's word and Copy, the claim, the receipts, the reason, the columns, the note, in that order", () => {
    const { container } = render(<ComposedAnswer block={composedComparison()} />);
    expect(screen.getByText("Comparison")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    const order = ["composed-title", "composed-proofs", "composed-why", "composed-section"].map((name) => parts(name)[0]!);
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(sectionKinds()).toEqual(["comparison", "note"]);
    expect(container.querySelector("[data-answer=card]")).toHaveClass("land");
  });

  it("every point of every column, under its column's name", () => {
    render(<ComposedAnswer block={composedComparison()} />);
    const comparison = parts("composed-comparison")[0]!;
    const [confession, question] = within(comparison).getAllByRole("heading", { level: 3 });
    expect(confession).toHaveTextContent("Confession opening");
    expect(question).toHaveTextContent("Question opening");
    expect(within(comparison).getAllByRole("listitem")).toHaveLength(8);
    expect(within(comparison).getByText("Structure: pose the question, get a reaction, twist or escalate, payoff")).toBeInTheDocument();
  });

  it("a receipt with an address is a link to its video in a new tab; one without is not", () => {
    render(<ComposedAnswer block={composedComparison()} />);
    const proofs = parts("composed-proof");
    expect(proofs).toHaveLength(3);
    expect(proofs[0]).toHaveAttribute("href", "/clips/roy");
    expect(proofs[0]).toHaveAttribute("target", "_blank");
    expect(proofs[0]).toHaveAccessibleName("@im_roy_lee, 51× their average · 19.9M views. Opens the video in a new tab");
    expect(proofs[2]!.tagName).toBe("DIV");
    expect(proofs[2]).toHaveTextContent("@renshawjay");
  });

  it("draws no primary and no Show all when there is no drawer: Copy is its only button", () => {
    render(<ComposedAnswer block={composedComparison({ actions: ["explore"] })} />);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label") ?? b.textContent)).toEqual(["Copy"]);
  });

  it("has no axe violations", async () => {
    const { container } = render(<ComposedAnswer block={composedComparison()} />);
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("ComposedAnswer, a brief", () => {
  it("figures, beats, bullets, rows, a quote, tags and a note, in the old order", () => {
    render(<ComposedAnswer block={composedBrief()} />);
    expect(screen.getByText("Brief")).toBeInTheDocument();
    expect(sectionKinds()).toEqual(["stats", "beats", "bullets", "label_values", "quote", "chips", "note"]);
    expect(screen.getByText("50×")).toBeInTheDocument();
    expect(screen.getByText("21K")).toBeInTheDocument();
    // The component draws the marks: the model's own quotes come off, so they are not doubled.
    expect(screen.getByText("“I didn't believe it was $5 until the receipt.”")).toBeInTheDocument();
    expect(screen.getByText("@nia.tests")).toBeInTheDocument();
  });

  it("the drawer folds behind Show all, in place, and Show less folds it again", async () => {
    const { container } = render(<ComposedAnswer block={composedBrief()} />);
    const toggle = screen.getByRole("button", { name: "Show all" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(parts("composed-more")).toHaveLength(0);
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
    expect(parts("composed-more").map((el) => el.dataset.kind)).toEqual(["note", "label_values"]);
    expect(screen.getByText("Best day")).toBeInTheDocument();
    // @ts-expect-error -- vitest-axe matcher type augmentation not picked up
    expect(await axe(container)).toHaveNoViolations();
    fireEvent.click(screen.getByRole("button", { name: "Show less" }));
    expect(parts("composed-more")).toHaveLength(0);
  });
});

describe("ComposedAnswer, the timeline and the rest", () => {
  it("a script's lines with their times", () => {
    render(
      <ComposedAnswer
        block={composed({
          recipe: "script",
          body: [{ kind: "script_timeline", lines: [{ t: "0:00", text: "Open on the receipt." }, { t: "0:03", text: "Show the bowl." }] }],
        })}
      />,
    );
    expect(screen.getByText("Script")).toBeInTheDocument();
    expect(screen.getByText("0:03")).toBeInTheDocument();
    expect(screen.getByText("Show the bowl.")).toBeInTheDocument();
  });
});

describe("the file", () => {
  const src = readFileSync(join(__dirname, "..", "composed-answer.tsx"), "utf8");
  it("takes no accent and no legacy shadow utility", () => {
    expect(src).not.toMatch(/(text|bg|border|fill|stroke|ring|outline)-(accent|coral|signal)|#ff6363/i);
    expect(src).not.toMatch(/\bshadow-(float|rest|button)\b/);
  });
});

// D4 (owner 2026-12-08): one video, one reading. Before, a receipt printed its own `proofStats`, so the
// same video read "154K views" on the remix card and "2.4× their average · 154K views" on a composed
// receipt in the same thread.
describe("ComposedAnswer, one video one reading (D4)", () => {
  const empty = (): { state: GaugeState } => ({ state: { kind: "empty" } });
  const receiptLine = (handle: string) => {
    const row = parts("composed-proof").find((el) => el.textContent?.startsWith(`@${handle}`));
    return row?.textContent?.slice(`@${handle}`.length) ?? null;
  };

  it("a 2.4x video reads the same on the remix card's source strip and on a composed receipt in one thread", () => {
    const video = proof({ handle: "lacapture", videoUrl: "/clips/lac", multiplier: 2.4, baselineLabel: "vs their usual views", views: 154_000 });
    render(
      <div>
        <RemixAnswer items={[remix("I ate on $20 a week for a month", { proof: video })]} hookOf={empty} />
        <ComposedAnswer block={composedComparison({ receipts: { "row-a": video } })} />
      </div>,
    );
    const source = screen.getByRole("button", { name: "Built on @lacapture" });
    // "@handle · stats" on one line since the 2026-12-10 source row (the dot is drawn, hidden from the tree).
    expect(source).toHaveTextContent("@lacapture · 154K views");
    expect(source).toHaveAccessibleDescription(/^154K views\b/);
    expect(receiptLine("lacapture")).toBe("154K views");
    expect(parts("composed-proof")[0]).toHaveAccessibleName("@lacapture, 154K views. Opens the video in a new tab");
    expect(document.body.textContent).not.toMatch(/2\.4×/);
  });

  it("a receipt past 100x says '100×+', as the strip and the preview do; never the raw multiple", () => {
    render(<ComposedAnswer block={composedComparison({ receipts: { "row-a": proof({ handle: "a", multiplier: 2594, baselineLabel: "vs followers", views: 21_000 }) } })} />);
    expect(receiptLine("a")).toBe("100×+ their followers · 21K views");
    expect(document.body.textContent).not.toMatch(/2594/);
  });

  it("a stored 0 views is no count, and a lifetime-average multiple is never printed", () => {
    render(
      <ComposedAnswer
        block={composedComparison({
          receipts: {
            "row-a": proof({ handle: "a", multiplier: 12, baselineLabel: "vs followers", views: 0 }),
            "row-b": proof({ handle: "b", multiplier: 194.9, baselineLabel: "vs their lifetime average", views: 32_000 }),
            "row-c": proof({ handle: "c", multiplier: null, views: 0 }),
          },
        })}
      />,
    );
    expect(receiptLine("a")).toBe("12× their followers");
    expect(receiptLine("b")).toBe("32K views");
    expect(receiptLine("c")).toBe("");
    expect(document.body.textContent).not.toMatch(/\b0 views|195×|194\.9×/);
  });
});
