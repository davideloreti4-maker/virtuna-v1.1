"use client";

import { useCallback, useEffect, useRef } from "react";

import { usePaused } from "../pause";
import { usePrefersReducedMotion, useInView } from "../use-in-view";
import { createAudienceDots } from "./audience-dots";
import { createFilm, type Film } from "./film-engine";
import h from "./hero.module.css";

/** The tilt's most, in degrees, at the top of the page. */
const MAX_TILT = 10;
const smooth = (x: number) => x * x * (3 - 2 * x);

/**
 * The window stands leaning back a little (rotateX about its top edge) and comes flat as it scrolls up to the middle of
 * the screen (the prototype's page.js 1148–1158, design pass 6). Transform only, on a frame; from 960 px wide only.
 */
function startTilt(tilt: HTMLElement) {
  const box = tilt.parentElement ?? tilt;
  let raf = 0;
  const set = () => {
    raf = 0;
    if (window.innerWidth < 960) {
      tilt.style.transform = "";
      return;
    }
    const r = box.getBoundingClientRect();
    const d = r.top + r.height / 2 - window.innerHeight / 2;
    const p = Math.max(0, Math.min(1, d / (window.innerHeight * 0.55)));
    tilt.style.transform = p > 0.002 ? `perspective(2200px) rotateX(${(MAX_TILT * smooth(p)).toFixed(3)}deg)` : "";
  };
  const ask = () => {
    if (!raf) raf = requestAnimationFrame(set);
  };
  window.addEventListener("scroll", ask, { passive: true });
  window.addEventListener("resize", ask);
  set();
  return () => {
    window.removeEventListener("scroll", ask);
    window.removeEventListener("resize", ask);
    if (raf) cancelAnimationFrame(raf);
    tilt.style.transform = "";
  };
}

/**
 * The hero film's client part, mounted inside the hero next to the server's first frame: the canvas of the audience
 * around the window, the film in the window (it plays only while the window is on screen and the page is not paused:
 * pause.ts), and the tilt. With reduced motion: the film's final frame, the dots at rest, no tilt.
 */
export function HeroFilm() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const filmRef = useRef<Film | null>(null);
  /* the window is the server's markup beside this canvas: found once, when the canvas mounts */
  const attach = useCallback((c: HTMLCanvasElement | null) => {
    canvasRef.current = c;
    stageRef.current = c?.parentElement?.querySelector<HTMLElement>("[data-film-window]") ?? null;
  }, []);
  const reduced = usePrefersReducedMotion();
  const inView = useInView(stageRef);
  const paused = usePaused();

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const film = createFilm(stage, { reduced });
    const dots = createAudienceDots(canvas, stage, film, { reduced });
    if (reduced) film.finalFrame();
    filmRef.current = film;
    const tilt = stage.closest<HTMLElement>(".hs-tilt");
    const stopTilt = !reduced && tilt ? startTilt(tilt) : () => {};
    return () => {
      stopTilt();
      dots.destroy();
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

  return <canvas ref={attach} className={h.hd} aria-hidden="true" />;
}
