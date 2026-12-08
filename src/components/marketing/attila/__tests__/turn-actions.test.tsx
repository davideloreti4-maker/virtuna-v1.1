/** @vitest-environment happy-dom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import StoryChat from "../hero/story-chat";
import { HOOKS_ASK, SCRIPT_ASK } from "../platform/panels/chat";
import { RemixPanel } from "../platform/panels/remix";
import { StrategistPanel } from "../platform/panels/strategist";
import { ASK } from "../platform/panels/strategist-words";

afterEach(cleanup);

/* Since chat piece 3 (#680) the app's last turn carries its quiet actions: Copy · Try again under the answer
   (thread-next/turn-actions.tsx), and the Edit pencil beside the question's bubble, always there on touch
   (thread-next/user-turn.tsx). Try again and the pencil are offered on the thread's last turn only, when its question
   was typed (not a link) and every block is the chat's own (lib/thread-next/turn-ops.ts `isReplaceable`). */

const cls = (n: Element) => (n.getAttribute("class") ?? "").split(" ")[0];
/** The quiet actions under a turn, in order. */
const actionsOf = (part: Element) => [...part.querySelectorAll(".ax-ta > *")].map(cls);
/** Does her question carry the Edit pencil beside its bubble? */
const pencil = (part: Element) => part.querySelector(".ax-you > p > .ax-edit") !== null;

describe("the last turn's actions, as the app draws them", () => {
  it.each([
    ["the tour's strategist", () => render(<StrategistPanel active={false} reduced />).container],
    ["the hero's phone chat", () => render(<StoryChat />).container],
  ])("%s: Copy then Try again under the answer, before the chips; the Edit pencil beside her question", (_, draw) => {
    const c = draw();
    const ask = c.querySelector('.ax-part[data-k="ask"]')!;
    const answer = c.querySelector('.ax-part[data-k="answer"]')!;
    expect(actionsOf(answer)).toEqual(["ax-copy", "ax-retry"]);
    expect([...answer.querySelector(".ax-tail")!.children].map(cls)).toEqual(["ax-ta", "ax-chips", "ax-mk"]);
    expect(pencil(ask)).toBe(true);
    /* the pencil adds no words to her question */
    expect(ask.textContent).toBe(ASK);
  });

  it("remix: nothing on the link's turn; Try again (no Copy: a run's closing line takes none) and the pencil on each typed turn", () => {
    const c = render(<RemixPanel active={false} reduced />).container;
    const k = (key: string) => c.querySelector(`.ax-part[data-k="${key}"]`)!;
    expect(pencil(k("u0"))).toBe(false);
    expect(actionsOf(k("m1"))).toEqual([]);
    expect(pencil(k("u1"))).toBe(true);
    expect(k("u1").textContent).toBe(SCRIPT_ASK);
    expect(actionsOf(k("m2"))).toEqual(["ax-retry"]);
    expect(pencil(k("u2"))).toBe(true);
    expect(k("u2").textContent).toBe(HOOKS_ASK);
    expect(actionsOf(k("m3"))).toEqual(["ax-retry"]);
  });

  it("draws pictures, not controls: no button, no label, nothing to tab to", () => {
    const c = render(
      <>
        <StrategistPanel active={false} reduced />
        <StoryChat />
        <RemixPanel active={false} reduced />
      </>,
    ).container;
    for (const n of c.querySelectorAll(".ax-ta, .ax-ta *, .ax-edit, .ax-edit *")) {
      expect(n.tagName.toLowerCase()).not.toBe("button");
      expect(n.hasAttribute("tabindex")).toBe(false);
      expect(n.hasAttribute("aria-label")).toBe(false);
    }
    for (const svg of c.querySelectorAll(".ax-ta svg, .ax-edit svg")) expect(svg.getAttribute("aria-hidden")).toBe("true");
  });
});
