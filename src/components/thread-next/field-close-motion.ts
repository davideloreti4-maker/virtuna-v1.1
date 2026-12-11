/**
 * The phone's field closing into its pill, in motion (handoff 2026-12-11, item 1: "an animated
 * collapse, not a timing change").
 *
 * Measured before, in iOS 26.2 Safari (iPhone 17 Pro, a chat at its end): CLOSE_AFTER_MS after the focus
 * left, the field went from the open card (96 tall) to the pill (52) in one frame, and in the next frame
 * the chat dropped 44 to follow it. Now the card goes there in FIELD_CLOSE_MS: its top comes down by the
 * difference and its sides come in, the text's line glides from its own row into the pill's, and the
 * Skills and audience pills fade where they were. The composer moves the chat's room with the card
 * frame by frame (`onCloseMotion`, composer.tsx).
 *
 * The layout is the closed one from the first frame; only the card's top padding and side margins are
 * animated back from the open card's (the row sits at the card's foot, so the + and send stay where
 * they are, coming in with the sides), plus one transform for the text and a fade for each pill. From
 * md up the closed field is the open one, so nothing changes shape and nothing moves.
 */

/** As long as the field took to ride the keyboard down (globals.css), on the same even curve. */
export const FIELD_CLOSE_MS = 240;
export const FIELD_CLOSE_EASING = "cubic-bezier(0.35, 0, 0.45, 1)";
/** The pills are gone in the first half, before the text's line reaches their place. */
export const FIELD_PILLS_FADE_MS = 120;

/** A part of the field, placed against the field's outer element (its left, and up from its foot). */
export interface PartBox {
  left: number;
  fromBottom: number;
  width: number;
  height: number;
}

/** The field's card and parts, as drawn while open (read after every commit while it is open). */
export interface FieldShape {
  height: number;
  left: number;
  width: number;
  text: PartBox | null;
  pills: Array<PartBox & { el: HTMLElement }>;
}

/** The card's own values once closed (its computed style), which the motion animates back to. */
export interface ClosedStyle {
  paddingTop: number;
  marginLeft: number;
  marginRight: number;
}

export interface CloseMotionPlan {
  card: Keyframe[];
  text: Keyframe[] | null;
}

const px = (n: number) => `${Math.round(n * 100) / 100}px`;

/**
 * The keyframes that take the card from its open shape to its closed one, or null when the shape did not
 * change (from md up) or the open one is not a taller card around the same foot.
 *
 * The card's top padding starts larger by the height it loses and its side margins smaller by the width
 * it loses, so its first frame is the open card's box. The text's transform starts where its line was, less
 * what the card's left side will move it by itself (the margin, on the same curve), so on every frame it is
 * on the straight line between its two places.
 */
export function planFieldClose(from: FieldShape, to: FieldShape, closed: ClosedStyle): CloseMotionPlan | null {
  const lost = from.height - to.height;
  const inLeft = to.left - from.left;
  const inRight = from.left + from.width - (to.left + to.width);
  if (lost < 1 && Math.abs(inLeft) < 1 && Math.abs(inRight) < 1) return null;
  if (lost < 0) return null;
  const card: Keyframe[] = [
    { paddingTop: px(closed.paddingTop + lost), marginLeft: px(closed.marginLeft - inLeft), marginRight: px(closed.marginRight - inRight) },
    { paddingTop: px(closed.paddingTop), marginLeft: px(closed.marginLeft), marginRight: px(closed.marginRight) },
  ];
  let text: Keyframe[] | null = null;
  if (from.text && to.text) {
    const dx = from.text.left - (to.text.left - inLeft);
    const dy = to.text.fromBottom - from.text.fromBottom;
    if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
      text = [{ transform: `translate(${px(dx)}, ${px(dy)})` }, { transform: "none" }];
    }
  }
  return { card, text };
}

/** The phone's layout (`max-md`), the only one where the closed field is not the open one. */
export function onPhone(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(max-width: 767.98px)").matches;
}

/** The field as drawn now, against its outer element. Null without one. */
export function readFieldShape(form: HTMLElement): FieldShape | null {
  const outer = form.parentElement;
  if (!outer) return null;
  const o = outer.getBoundingClientRect();
  const f = form.getBoundingClientRect();
  const box = (el: Element): PartBox => {
    const r = el.getBoundingClientRect();
    return { left: r.left - o.left, fromBottom: o.bottom - r.bottom, width: r.width, height: r.height };
  };
  const text = form.querySelector("textarea");
  const pills: FieldShape["pills"] = [];
  for (const el of form.querySelectorAll<HTMLElement>("[data-open-only] > *")) {
    const b = box(el);
    if (b.width > 0 && b.height > 0) pills.push({ ...b, el });
  }
  return { height: f.height, left: f.left - o.left, width: f.width, text: text ? box(text) : null, pills };
}

/**
 * Runs the close from `from` (the open field's last shape) to the field as it is now (closed). Returns the
 * animations started (empty when nothing moves: no Web Animations, reduced motion, or no change of shape).
 * The pills' copies go into `ghosts` (an inert layer over the field's outer element) and are removed
 * when they have faded.
 */
export function runFieldClose(form: HTMLElement, from: FieldShape, ghosts: HTMLElement | null): Animation[] {
  if (typeof form.animate !== "function") return [];
  if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return [];
  const to = readFieldShape(form);
  if (!to) return [];
  const cs = window.getComputedStyle(form);
  const plan = planFieldClose(from, to, {
    paddingTop: parseFloat(cs.paddingTop) || 0,
    marginLeft: parseFloat(cs.marginLeft) || 0,
    marginRight: parseFloat(cs.marginRight) || 0,
  });
  if (!plan) return [];
  const timing: KeyframeAnimationOptions = { duration: FIELD_CLOSE_MS, easing: FIELD_CLOSE_EASING };
  const running = [form.animate(plan.card, timing)];
  const text = form.querySelector("textarea");
  if (plan.text && text) running.push(text.animate(plan.text, timing));
  if (ghosts) {
    for (const pill of from.pills) {
      // A copy where the pill was: the pill itself is hidden with the closed row from the first frame.
      const copy = pill.el.cloneNode(true) as HTMLElement;
      copy.removeAttribute("id");
      for (const n of copy.querySelectorAll("[id]")) n.removeAttribute("id");
      // Its own width, not the measured one: a label that just fits (a handle) is cut short ("@zachki…")
      // by a width rounded a hair under it. Capped at the measured one, so a pill the row cut stays cut.
      Object.assign(copy.style, {
        position: "absolute",
        left: px(pill.left),
        bottom: px(pill.fromBottom),
        width: "max-content",
        maxWidth: px(pill.width + 1),
        height: px(pill.height),
        margin: "0",
      });
      ghosts.appendChild(copy);
      const fade = copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FIELD_PILLS_FADE_MS, easing: "ease-out", fill: "forwards" });
      const drop = () => copy.remove();
      fade.finished.then(drop, drop);
      running.push(fade);
    }
  }
  return running;
}
