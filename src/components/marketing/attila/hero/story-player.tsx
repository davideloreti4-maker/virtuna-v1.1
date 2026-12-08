"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { usePaused } from "../pause";
import { usePrefersReducedMotion, useInView } from "../use-in-view";
import { createStory, type StoryHandle } from "./story-engine";

/* the chat's thread: its own chunk, fetched when the window comes near */
const StoryChat = lazy(() => import("./story-chat"));

/**
 * Runs the hero's phone window (story.tsx) while it is on screen and the page is not paused (pause.ts). It starts from
 * its start point (the clip at 0:01.5, just before the drop) once the window comes up past 40% of the screen, and again
 * each time it comes back after leaving, so a visitor never joins halfway. A screen ahead it draws the chat's thread (story-chat.tsx, into the server's empty
 * `[data-story-thread]`) and fetches the clip; the engine starts once the thread is in. With reduced motion the thread
 * comes at once and the window holds the last frame: the chat with the fix. Mounted as the window's previous sibling;
 * from 960 px the window is not displayed, never comes near, and nothing loads or runs.
 */
export function StoryPlayer() {
  const winRef = useRef<HTMLElement | null>(null);
  const [thread, setThread] = useState<HTMLElement | null>(null);
  const attach = useCallback((a: HTMLSpanElement | null) => {
    winRef.current = a?.parentElement?.querySelector<HTMLElement>("[data-story-window]") ?? null;
    setThread(winRef.current?.querySelector<HTMLElement>("[data-story-thread]") ?? null);
  }, []);
  const reduced = usePrefersReducedMotion();
  const inView = useInView(winRef, "0px 0px -40% 0px");
  const near = useInView(winRef, "100% 0px 100% 0px");
  const paused = usePaused();
  const storyRef = useRef<StoryHandle | null>(null);
  const wasOut = useRef(true);
  /* the thread is drawn once the window comes near (or at once for reduced motion), and stays. A latch set while
     rendering, not in an effect: React renders again at once, before committing, so no extra commit runs first */
  const [chatOn, setChatOn] = useState(false);
  if (!chatOn && (near || (reduced && thread))) setChatOn(true);
  const [chatIn, setChatIn] = useState(false);
  const onReady = useCallback(() => setChatIn(true), []);

  useEffect(() => {
    const win = winRef.current;
    if (!win || !chatIn) return;
    const st = createStory(win, { reduced });
    if (reduced) st.finalFrame();
    storyRef.current = st;
    wasOut.current = true;
    return () => {
      st.destroy();
      storyRef.current = null;
    };
  }, [reduced, chatIn]);

  useEffect(() => {
    if (near && !reduced) storyRef.current?.preload();
  }, [near, reduced, chatIn]);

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
  }, [inView, paused, reduced, chatIn]);

  return (
    <>
      <span ref={attach} hidden data-story-anchor="" />
      {chatOn &&
        thread &&
        createPortal(
          <Suspense fallback={null}>
            <StoryChat onReady={onReady} />
          </Suspense>,
          thread,
        )}
    </>
  );
}
