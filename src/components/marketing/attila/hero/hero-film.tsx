"use client";

import { useCallback, useEffect, useRef } from "react";

import { usePaused } from "../pause";
import { usePrefersReducedMotion, useInView } from "../use-in-view";
import { createFilm, type Film } from "./film-engine";

/**
 * The hero film's client part, mounted inside the hero next to the server's frame (the finished result): the film in the
 * window. It plays only while the window is on screen and the page is not paused (pause.ts). With reduced motion it
 * holds the server's frame: the result at rest, nothing moving. The window itself never moves: no tilt, no slide.
 */
export function HeroFilm() {
  const stageRef = useRef<HTMLElement | null>(null);
  const filmRef = useRef<Film | null>(null);
  /* the window is the server's markup beside this anchor: found once, when the anchor mounts */
  const attach = useCallback((a: HTMLSpanElement | null) => {
    stageRef.current = a?.parentElement?.querySelector<HTMLElement>("[data-film-window]") ?? null;
  }, []);
  const reduced = usePrefersReducedMotion();
  const inView = useInView(stageRef);
  const paused = usePaused();

  /* the window's scale (hero.module.css .hf-win reads --fx-s): the stage's width over the window's design width */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = () => {
      const design = parseFloat(getComputedStyle(stage).getPropertyValue("--fx-w"));
      if (stage.clientWidth > 0 && design > 0) stage.style.setProperty("--fx-s", (stage.clientWidth / design).toFixed(5));
    };
    fit();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    ro?.observe(stage);
    return () => ro?.disconnect();
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const film = createFilm(stage, { reduced });
    if (reduced) film.finalFrame();
    filmRef.current = film;
    return () => {
      film.destroy();
      filmRef.current = null;
    };
  }, [reduced]);

  useEffect(() => {
    const film = filmRef.current;
    if (!film || reduced) return;
    if (inView && !paused) film.play();
    else film.pause();
  }, [inView, reduced, paused]);

  return <span ref={attach} hidden data-film-anchor="" />;
}
