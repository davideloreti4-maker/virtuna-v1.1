/**
 * The phone field's close, planned (field-close-motion.ts). The shapes are the ones measured in iOS 26.2
 * Safari on an iPhone 17 Pro (402 wide), against the field's outer element: open, a card 96 tall across
 * the column (386); closed, the pill 52 tall, 8 in from each side (370), its text after the +.
 */
import { describe, expect, it } from "vitest";
import { planFieldClose, type FieldShape } from "../field-close-motion";

const open: FieldShape = {
  height: 96,
  left: 0,
  width: 386,
  text: { left: 4, fromBottom: 54, width: 378, height: 32 },
  pills: [],
};
const closed: FieldShape = {
  height: 52,
  left: 8,
  width: 370,
  text: { left: 62, fromBottom: 10, width: 264, height: 32 },
  pills: [],
};
const closedStyle = { paddingTop: 8, marginLeft: 8, marginRight: 8 };

/** Where the text is drawn at progress `p` (0..1, the same curve for every part), against the outer element. */
function textLeftAt(p: number, plan: NonNullable<ReturnType<typeof planFieldClose>>) {
  const margin = (v: Keyframe) => parseFloat(String(v.marginLeft));
  const marginNow = margin(plan.card[0]!) + (margin(plan.card[1]!) - margin(plan.card[0]!)) * p;
  // The closed layout, with the card's left side where the margin has it now.
  const layoutLeft = closed.text!.left - (closedStyle.marginLeft - marginNow);
  const dx = parseFloat(String(plan.text![0]!.transform).match(/translate\(([-\d.]+)px/)![1]!);
  return layoutLeft + dx * (1 - p);
}

describe("planFieldClose", () => {
  it("starts the closed card as the open card's box: 44 more on top, the 8 at each side given back", () => {
    const plan = planFieldClose(open, closed, closedStyle)!;
    expect(plan.card).toEqual([
      { paddingTop: "52px", marginLeft: "0px", marginRight: "0px" },
      { paddingTop: "8px", marginLeft: "8px", marginRight: "8px" },
    ]);
  });

  it("starts the text where its own row had it: up by the rows between, back by the + it now follows", () => {
    const plan = planFieldClose(open, closed, closedStyle)!;
    // 4 − (62 − 8): the card's own left side carries the other 8 on the same curve.
    expect(plan.text).toEqual([{ transform: "translate(-50px, -44px)" }, { transform: "none" }]);
  });

  it("keeps the text on the straight line between its two places on every frame", () => {
    const plan = planFieldClose(open, closed, closedStyle)!;
    for (const p of [0, 0.25, 0.5, 0.75, 1]) {
      expect(textLeftAt(p, plan)).toBeCloseTo(open.text!.left + (closed.text!.left - open.text!.left) * p, 6);
    }
  });

  it("does nothing where the closed field is the open one (from md up)", () => {
    expect(planFieldClose(open, open, { paddingTop: 12, marginLeft: 0, marginRight: 0 })).toBeNull();
  });

  it("does nothing when the closed field would be the taller one", () => {
    expect(planFieldClose(closed, open, closedStyle)).toBeNull();
  });

  it("moves the card without a text move when the text stays where it was", () => {
    const plan = planFieldClose(
      { ...open, text: { ...closed.text!, left: 54 } },
      closed,
      closedStyle,
    )!;
    expect(plan.card).toHaveLength(2);
    expect(plan.text).toBeNull();
  });
});
