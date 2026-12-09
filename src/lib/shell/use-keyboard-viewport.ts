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

/**
 * The phone's keyboard, as the Claude app handles it (owner 2026-12-09: "make the composer sit above
 * the keyboard neatly like in the app"). iOS Safari does not resize the page for its keyboard: the
 * visual viewport shrinks and Safari scrolls the whole page up to show the field, so the header left
 * the screen and the field floated somewhere over the rest of the page (seen in the iOS 26.2
 * simulator). While a text field has the focus and the keyboard is up, this marks `<html>` with
 * `kb-open` and gives the visible part's height and offset as `--vv-h` and `--vv-top`. The app frame
 * (`[data-app-frame]`, globals.css) then takes exactly that part: the header stays at its top and
 * the docked field sits at its foot, just above the keyboard. Pinch zoom is left alone. Where the
 * browser resizes the page itself (Android Chrome) the gap never opens, so nothing changes there.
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
    const clear = () => {
      root.classList.remove("kb-open");
      root.style.removeProperty("--vv-h");
      root.style.removeProperty("--vv-top");
    };
    const apply = () => {
      pending = 0;
      // Against the layout viewport: iOS Safari shrinks `innerHeight` with the keyboard (it follows
      // the visual viewport there), so only the root's client height still says how tall the page is.
      const layout = document.documentElement.clientHeight || window.innerHeight;
      const open = typingInto(document.activeElement) && vv.scale < 1.01 && layout - vv.height > KEYBOARD_MIN;
      if (open) {
        settling = true;
        root.style.setProperty("--vv-h", `${Math.round(vv.height)}px`);
        root.style.setProperty("--vv-top", `${Math.round(vv.offsetTop)}px`);
        root.classList.add("kb-open");
        return;
      }
      if (root.classList.contains("kb-open")) clear();
      // While the keyboard slides away the events keep coming: put the page back each time until
      // it stays at the top with the whole window shown again.
      if (settling) {
        if (window.scrollY !== 0 || vv.offsetTop !== 0) window.scrollTo(0, 0);
        else if (layout - vv.height <= KEYBOARD_MIN) settling = false;
      }
    };
    // Once a frame: the keyboard's slide fires many resize and scroll events.
    const schedule = () => {
      if (!pending) pending = requestAnimationFrame(apply);
    };
    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
    document.addEventListener("focusin", schedule);
    document.addEventListener("focusout", schedule);
    return () => {
      vv.removeEventListener("resize", schedule);
      vv.removeEventListener("scroll", schedule);
      document.removeEventListener("focusin", schedule);
      document.removeEventListener("focusout", schedule);
      if (pending) cancelAnimationFrame(pending);
      clear();
    };
  }, []);
}
