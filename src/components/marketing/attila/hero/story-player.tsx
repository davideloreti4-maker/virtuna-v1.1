"use client";

import { useCallback, useEffect, useRef } from "react";

import { usePaused } from "../pause";
import { usePrefersReducedMotion, useInView } from "../use-in-view";
import { createStory, type StoryHandle } from "./story-engine";

/**
 * Runs the hero's phone window (story.tsx) while it is on screen and the page is not paused (pause.ts). It starts from
 * 0:00 once the window comes up past 40% of the screen, and again each time it comes back after leaving, so a visitor
 * never joins halfway. The clip is fetched a screen ahead. With reduced motion it holds the last frame: the chat with
 * the fix. Mounted as the window's previous sibling; from 960 px the window is not displayed and nothing runs.
 */
export function StoryPlayer() {
  const winRef = useRef<HTMLElement | null>(null);
  const attach = useCallback((a: HTMLSpanElement | null) => {
    winRef.current = a?.parentElement?.querySelector<HTMLElement>("[data-story-window]") ?? null;
  }, []);
  const reduced = usePrefersReducedMotion();
  const inView = useInView(winRef, "0px 0px -40% 0px");
  const near = useInView(winRef, "100% 0px 100% 0px");
  const paused = usePaused();
  const storyRef = useRef<StoryHandle | null>(null);
  const wasOut = useRef(true);

  useEffect(() => {
    const win = winRef.current;
    if (!win) return;
    const st = createStory(win, { reduced });
    if (reduced) st.finalFrame();
    storyRef.current = st;
    wasOut.current = true;
    return () => {
      st.destroy();
      storyRef.current = null;
    };
  }, [reduced]);

  useEffect(() => {
    if (near && !reduced) storyRef.current?.preload();
  }, [near, reduced]);

  useEffect(() => {
    const st = storyRef.current;
    if (!st || reduced) return;
    if (inView && !paused) {
      if (wasOut.current) st.restart();
      wasOut.current = false;
      st.play();
    } else {
      st.pause();
      if (!inView) wasOut.current = true;
    }
  }, [inView, paused, reduced]);

  return <span ref={attach} hidden data-story-anchor="" />;
}
