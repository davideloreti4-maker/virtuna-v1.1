"use client";

import { useEffect } from "react";

/** The input types that bring up the on-screen keyboard. */
const NO_KEYBOARD = new Set(["button", "checkbox", "radio", "range", "submit", "reset", "file", "color", "image", "hidden"]);

function typingInto(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" && !NO_KEYBOARD.has((el as HTMLInputElement).type);
}

/** How much of the window the keyboard must take before it counts as up (the toolbar alone is less). */
const KEYBOARD_MIN = 120;

/** A finger that moved this far was scrolling, not tapping: the field is left to the browser. */
const TAP_SLOP = 10;
/** A touch held this long is a press (the text magnifier, a selection), not a tap. */
const TAP_MAX_MS = 500;

/** The marker on a docked field's place (the composer's dock): its text fields focus without the page moving. */
export const KEYBOARD_DOCK = "data-keyboard-dock";

/** Where the keyboard's cover on this screen is remembered (see `useKeyboardViewport`, round 5). */
const INSET_KEY = "maven-kb-inset";
/** The first guess at the keyboard's cover, as a share of the page's height, before it has been up once on
 *  this screen (the iPhone 17's in iOS 26.2 Safari: 337 of 714, measured). Safari's own number corrects it. */
const KEYBOARD_GUESS = 0.47;
/** How long a guessed keyboard may take to show up before the guess is taken back (a hardware keyboard). */
const KEYBOARD_WAIT_MS = 900;

function insetKey(): string {
  const el = document.documentElement;
  return `${INSET_KEY}:${screen.width}x${screen.height}:${el.clientWidth > el.clientHeight ? "l" : "p"}`;
}
function rememberedInset(): number | null {
  try {
    const v = Number(window.localStorage.getItem(insetKey()));
    return Number.isFinite(v) && v > KEYBOARD_MIN ? v : null;
  } catch {
    return null;
  }
}
function rememberInset(px: number): void {
  try {
    window.localStorage.setItem(insetKey(), String(px));
  } catch {
    // Storage blocked: the guess serves each time.
  }
}

/** iOS and iPadOS (which says it is a Mac, with a touch screen): the browsers that pan the page for their keyboard. */
function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** Whether `el` scrolls on this axis (its overflow lets it and it has more than it shows). */
function scrollsOn(el: HTMLElement, axis: "x" | "y"): boolean {
  const style = getComputedStyle(el);
  const overflow = axis === "y" ? style.overflowY : style.overflowX;
  if (overflow !== "auto" && overflow !== "scroll") return false;
  return axis === "y" ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1;
}

/** Whether a scroller from `target` up takes a finger moved by `delta` on `axis` (it has room that way). */
function scrollerTakes(target: EventTarget | null, axis: "x" | "y", delta: number): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (!(el instanceof HTMLElement) || !scrollsOn(el, axis)) continue;
    const at = axis === "y" ? el.scrollTop : el.scrollLeft;
    const room = axis === "y" ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
    // A finger moving up (delta < 0) shows what is further down: room below; moving down, room above.
    if (delta < 0 ? at < room - 1 : at > 0) return true;
  }
  return false;
}

/**
 * The dock a field sits in, as the keyboard meets it: "docked" (sticky, absolute or fixed at the screen's foot: it rises
 * with the keyboard and its field takes the focus where it is), "flow" (a dock in the page's flow, `position: static`:
 * Home's from md, item 10, mid-page; on an iPad it is no dock: Safari pans for its field as for any, and it never
 * rises), or null (no dock).
 */
function dockOf(el: Element | null): "docked" | "flow" | null {
  const dock = el?.closest(`[${KEYBOARD_DOCK}]`);
  if (!dock) return null;
  return getComputedStyle(dock).position === "static" ? "flow" : "docked";
}

/** The docked text field a touch began on, if it is one that is not in focus yet and takes typing. */
function dockedField(target: EventTarget | null): HTMLTextAreaElement | HTMLInputElement | null {
  if (!(target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement)) return null;
  if (!typingInto(target) || target.disabled || target.readOnly) return null;
  if (dockOf(target) !== "docked" || document.activeElement === target) return null;
  return target;
}

/**
 * The phone's keyboard, as the Claude app handles it (owner 2026-12-09: "make the composer sit above
 * the keyboard neatly like in the app"). iOS Safari does not resize the page for its keyboard: the
 * visual viewport shrinks and Safari scrolls the whole page up to show the field, so the header left
 * the screen and the field floated somewhere over the rest of the page (seen in the iOS 26.2
 * simulator). While a text field has the focus and the keyboard is up, this marks `<html>` with
 * `kb-open` and gives the visible part's offset as `--vv-top` (the header follows a pan by it,
 * globals.css) and what the keyboard covers as `--kb-inset` (round 4 below). Pinch zoom is left alone. Where the
 * browser resizes the page itself (Android Chrome) the gap never opens, so nothing changes there.
 *
 * Round 3 (owner 2026-12-10, "mobile in safari is still bugged out"; measured in the iOS 26.2
 * simulator): Safari's pan is animated where the page cannot follow it. It scrolls the page at once
 * but reports the visual viewport's offset only when its slide ends, about 300 ms later, so for that
 * long the frame stood where the old numbers put it: the page slid up out of the screen and came back.
 * A tap on a docked field (`data-keyboard-dock`, the composer's dock) therefore focuses it with
 * `preventScroll` from the touch itself: Safari then brings the keyboard up without panning at all
 * (offset and scroll stay 0). Any other field keeps Safari's own pan, which reveals it.
 *
 * Round 4 (owner 2026-12-10, his Claude app screenshots: "the keyboard is btw also see through"): the
 * page goes on under the field, Safari's bars and the keyboard, as the app's chat does under its glass
 * keyboard. So the frame keeps its height; `--kb-inset` says how much of the page's foot the keyboard
 * and Safari's bars cover, the docked field rises by it (`[data-keyboard-dock]`, globals.css) and the
 * scrolling content gets as much room at its end (`data-part="keyboard-room"`), so its last line can
 * still come up above the field.
 *
 * Round 5 (owner 2026-12-10, "page movement when opening and closing the keyboard is not smooth"; measured
 * in the iOS 26.2 simulator with a frame-by-frame film and a timing probe): Safari reports the keyboard
 * once, with its final size, when it is already ~60% up (and ~500 ms after it is down), never along the
 * way. Waiting for that left the field under the rising keyboard for a moment. And around the keyboard
 * Safari shows a still picture of the page: after a focus, until the keyboard starts (~200 ms in the
 * simulator; the page's second frame after the focus); after the focus leaves, for the keyboard's first
 * ~90 ms down. So a focus on a docked field raises the field in that second frame, as the keyboard starts,
 * by the keyboard's cover remembered from its last time up on this screen (a guess the first time;
 * Safari's number corrects it), on the keyboard's own measured curve; going down it starts at once, on a
 * curve that has it about where the keyboard's top is when the page shows again (globals.css).
 */
export function useKeyboardViewport(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let pending = 0;
    // The keyboard was up: once it is down, Safari leaves the page scrolled by what it scrolled for it
    // (the frame then sat higher, cut at the top, with a gap above the toolbar: seen in the simulator).
    // The app never scrolls the page itself (the frame does), so it goes back to the top.
    let settling = false;
    // Raised on a guess (round 5): the keyboard is on its way and Safari has not told its size yet.
    let guessed = false;
    let guessCheck = 0;
    let raiseFrame = 0;
    const clear = () => {
      root.classList.remove("kb-open");
      root.style.removeProperty("--vv-top");
      root.style.removeProperty("--kb-inset");
    };
    // `typing`: whether a text field has the focus; a focusout says so itself (what `activeElement` holds
    // while focus leaves differs between browsers).
    const apply = (typing = typingInto(document.activeElement)) => {
      if (pending) cancelAnimationFrame(pending);
      pending = 0;
      // Against the layout viewport: iOS Safari shrinks `innerHeight` with the keyboard (it follows
      // the visual viewport there), so only the root's client height still says how tall the page is.
      const layout = document.documentElement.clientHeight || window.innerHeight;
      const open = typing && vv.scale < 1.01 && layout - vv.height > KEYBOARD_MIN;
      if (open) {
        settling = true;
        guessed = false;
        root.style.setProperty("--vv-top", `${Math.round(vv.offsetTop)}px`);
        // The page's foot under the keyboard and Safari's bars (none of it when Safari panned the page).
        const inset = Math.max(0, Math.round(layout - vv.height - vv.offsetTop));
        // A field in a dock in the page's flow (Home's from md, mid-page on an iPad): Safari panned for it as for any
        // field, and its dock must not rise over the page (`[data-keyboard-dock]` rises by this, globals.css).
        root.style.setProperty("--kb-inset", `${dockOf(document.activeElement) === "flow" ? 0 : inset}px`);
        root.classList.add("kb-open");
        if (vv.offsetTop === 0) rememberInset(inset);
        return;
      }
      // Raised on a guess and still typing: the keyboard is on its way, its size not told yet.
      if (guessed && typing) return;
      guessed = false;
      cancelAnimationFrame(raiseFrame);
      raiseFrame = 0;
      if (root.classList.contains("kb-open")) clear();
      // While the keyboard slides away the events keep coming: put the page back each time until
      // it stays at the top with the whole window shown again.
      if (settling) {
        if (window.scrollY !== 0 || vv.offsetTop !== 0) window.scrollTo(0, 0);
        else if (layout - vv.height <= KEYBOARD_MIN) settling = false;
      }
    };
    // Once a frame: a pan fires many scroll events.
    const schedule = () => {
      if (!pending) pending = requestAnimationFrame(() => apply());
    };
    // The resize comes as the keyboard starts to move, with its final height: at once, so the frame's
    // foot starts moving with it and not a frame or more behind.
    const applyNow = () => apply();
    // Leaving the field (✓, a tap elsewhere) comes as the keyboard starts down, already a frame or two
    // into its slide: at once too, unless the focus is only moving to another field (that one's focusin
    // decides then, so the frame does not open and close in between).
    const onFocusOut = (e: FocusEvent) => {
      if (typingInto(e.relatedTarget as Element | null)) schedule();
      else apply(false);
    };
    const ios = isIOS();
    // A docked field takes the focus (round 5): on iOS the keyboard comes, so the field starts rising with it,
    // by the cover remembered for this screen (a guess the first time). Not when it is up already.
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      const layout = document.documentElement.clientHeight || window.innerHeight;
      if (
        ios &&
        !root.classList.contains("kb-open") &&
        target instanceof Element &&
        typingInto(target) &&
        dockOf(target) === "docked" &&
        layout - vv.height <= KEYBOARD_MIN
      ) {
        guessed = true;
        settling = true;
        const inset = rememberedInset() ?? Math.round(layout * KEYBOARD_GUESS);
        // The second frame: the first comes before Safari's still picture, the second as the keyboard starts.
        cancelAnimationFrame(raiseFrame);
        raiseFrame = requestAnimationFrame(() => {
          raiseFrame = requestAnimationFrame(() => {
            raiseFrame = 0;
            if (!guessed || root.classList.contains("kb-open")) return;
            root.style.setProperty("--vv-top", "0px");
            root.style.setProperty("--kb-inset", `${inset}px`);
            root.classList.add("kb-open");
          });
        });
        // No keyboard after all (a hardware one): the next look at the viewport takes the guess back.
        window.clearTimeout(guessCheck);
        guessCheck = window.setTimeout(() => {
          guessed = false;
          apply();
        }, KEYBOARD_WAIT_MS);
      }
      schedule();
    };
    vv.addEventListener("resize", applyNow);
    vv.addEventListener("scroll", schedule);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);

    // The tap on a docked field (iOS only): the browser's own focus would pan the page.
    let touch: { field: HTMLTextAreaElement | HTMLInputElement; x: number; y: number; at: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      const field = e.touches.length === 1 ? dockedField(e.target) : null;
      const point = e.touches[0];
      touch = field && point ? { field, x: point.clientX, y: point.clientY, at: e.timeStamp } : null;
    };
    const onTouchEnd = (e: TouchEvent) => {
      const began = touch;
      touch = null;
      const point = e.changedTouches[0];
      if (!began || !point || e.target !== began.field || dockedField(e.target) !== began.field) return;
      if (Math.hypot(point.clientX - began.x, point.clientY - began.y) > TAP_SLOP) return;
      if (e.timeStamp - began.at > TAP_MAX_MS) return;
      // Instead of the browser's focus (and the click after it): the same field, the page left where it is.
      e.preventDefault();
      const field = began.field;
      field.focus({ preventScroll: true });
      // The browser would have put the caret under the finger; at the end of what is there is the
      // nearest (a draft is continued, an empty field has only the one place).
      const end = field.value.length;
      try {
        field.setSelectionRange(end, end);
      } catch {
        // An input type without a selection (email, number): the browser's place stays.
      }
    };
    // Round 6 (owner 2026-12-11, "the composer or the page bugs out / moves around"; measured in the iOS 26.2
    // simulator): with the keyboard up the layout viewport is taller than what shows, and Safari lets a swipe scroll
    // the document itself by the keyboard's height (334 on Home). The band and the raised field were held in place
    // (`--vv-top`, `--kb-inset`) while the page between them slid up under the top bar. In the Claude app nothing
    // moves there. So while the keyboard is up, a swipe that no scroller under the finger takes (the thread with
    // room that way, a carousel sideways, the field's own text) is cancelled at its first move: the whole gesture
    // then stays with the page as it is. Decided once per gesture, so a scroller that reaches its end mid-swipe
    // just stops there.
    // Where the gesture's finger came down; null once the gesture is decided (or with more than one finger).
    let swipeFrom: { x: number; y: number } | null = null;
    const onSwipeStart = (e: TouchEvent) => {
      const point = e.touches[0];
      swipeFrom = e.touches.length === 1 && point ? { x: point.clientX, y: point.clientY } : null;
    };
    const onSwipeMove = (e: TouchEvent) => {
      if (!root.classList.contains("kb-open") || !swipeFrom) return;
      const point = e.touches[0];
      if (e.touches.length !== 1 || !point) return;
      const dx = point.clientX - swipeFrom.x;
      const dy = point.clientY - swipeFrom.y;
      if (dx === 0 && dy === 0) return;
      swipeFrom = null;
      const axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (!scrollerTakes(e.target, axis, axis === "x" ? dx : dy)) e.preventDefault();
    };
    if (ios) {
      document.addEventListener("touchstart", onTouchStart, { passive: true, capture: true });
      // Not passive: the browser's focus is cancelled here.
      document.addEventListener("touchend", onTouchEnd, { passive: false, capture: true });
      document.addEventListener("touchstart", onSwipeStart, { passive: true, capture: true });
      // Not passive: the page's own scroll is cancelled here.
      document.addEventListener("touchmove", onSwipeMove, { passive: false, capture: true });
    }

    return () => {
      vv.removeEventListener("resize", applyNow);
      vv.removeEventListener("scroll", schedule);
      document.removeEventListener("focusin", onFocusIn);
      window.clearTimeout(guessCheck);
      cancelAnimationFrame(raiseFrame);
      document.removeEventListener("focusout", onFocusOut);
      if (ios) {
        document.removeEventListener("touchstart", onTouchStart, { capture: true });
        document.removeEventListener("touchend", onTouchEnd, { capture: true });
        document.removeEventListener("touchstart", onSwipeStart, { capture: true });
        document.removeEventListener("touchmove", onSwipeMove, { capture: true });
      }
      if (pending) cancelAnimationFrame(pending);
      clear();
    };
  }, []);
}
