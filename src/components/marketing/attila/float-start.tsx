"use client";

import { useEffect, useState } from "react";

import { StartLink } from "./start-link";

/** What the floating button never sits on: a main button, the hero's window (the app) and the price cards (a number). */
const COVERS = "[data-start-main], [data-film-window], [data-price-card]";
/** It waits until the page has scrolled this far (prototype page.js: `scrollY > 200`). */
const FROM = 200;

/**
 * The action bar on phones (the page's action across its width, landing.module.css .float): shown only past the first
 * 200 px while none of COVERS is on screen; `display: none` from 960 px. The server renders it hidden and `inert` (out of the
 * tab order and the accessibility tree), so nothing flashes before the page runs; its look keys on the attribute.
 */
export function FloatStart() {
  const [on, setOn] = useState(false);

  useEffect(() => {
    const inView = new Set<Element>();
    let heard = false; // until the observer's first report nothing is known to be off screen
    const update = () => {
      if (heard) setOn(inView.size === 0 && window.scrollY > FROM);
    };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) inView.add(e.target);
        else inView.delete(e.target);
      }
      heard = true;
      update();
    });
    document.querySelectorAll(COVERS).forEach((n) => io.observe(n));
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", update);
    };
  }, []);

  return <StartLink variant="float" data-float-start="" inert={!on} />;
}
