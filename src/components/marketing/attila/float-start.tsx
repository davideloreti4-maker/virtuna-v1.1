"use client";

import { useEffect, useState } from "react";

import { useFunnelOn } from "@/lib/funnel-next/use-funnel-on";

import { StartLink } from "./start-link";

/** What the floating button never sits on: a main button, the funnel's @ field (the whole form: the field, its button
    and the sign-in line under them), an app window (the hero's: the film, on phones the test story; sections 1 and 2's:
    `[data-app-window]`), the offer card (a number) and the footer (the page's end needs no room kept for the bar: the
    close's action stands just over it on any phone screen, so the bar is away there already). */
export const BLOCKERS = "[data-start-main], form[data-handle-field], [data-film-window], [data-story-window], [data-app-window], [data-price-card], footer";
/**
 * The action bar on phones (the page's action across its width, landing.module.css .float): shown whenever none of
 * BLOCKERS is on screen, from the first screen on (owner 2026-12-07: the traffic is TikTok's and Instagram's, and on a
 * phone the hero's headline fills the first screen, so the bar is the button there, as VolumeReel's is);
 * `display: none` from 960 px. The server renders it hidden and `inert` (out of the tab order and the accessibility
 * tree), so nothing flashes before the page runs; its look keys on the attribute.
 *
 * With the funnel on, the hero's and the close's @ fields (handle-field.tsx) take their buttons' place only once the page
 * knows the switch, a render after hydration (the server cannot read it): the bar finds its blockers again then, or it
 * would watch the buttons the fields replaced and sit over the fields.
 */
export function FloatStart() {
  const [on, setOn] = useState(false);
  const fields = useFunnelOn() === true;

  useEffect(() => {
    let live = true;
    const inView = new Set<Element>();
    // the observer reports every blocker once on start, so the bar is decided from its first report on
    const io = new IntersectionObserver((entries) => {
      if (!live) return; // a report queued before the blockers were found again
      for (const e of entries) {
        if (e.isIntersecting) inView.add(e.target);
        else inView.delete(e.target);
      }
      setOn(inView.size === 0);
    });
    document.querySelectorAll(BLOCKERS).forEach((n) => io.observe(n));
    return () => {
      live = false;
      io.disconnect();
    };
  }, [fields]);

  return <StartLink variant="float" data-float-start="" inert={!on} />;
}
