"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

import type { OfferCardWords } from "./price-words";
import x from "./sections.module.css";
import { StartLink } from "./start-link";

const CHECK = (
  <svg className={x.check} viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3.5 8.4 6.6 11.4 12.6 4.8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** The track's scroll that centres `card` in it. */
const leftOf = (track: HTMLElement, card: HTMLElement) => card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2;
const cardOf = (track: HTMLElement, id: string) => track.querySelector<HTMLElement>(`[data-plan-card="${id}"]`);

/**
 * The offer's plans (owner 2026-12-08: HeyGen's pill bar, Opus Clip's card). On a phone a pill per plan sits over a row
 * of cards you swipe, one centred with its neighbours' edges showing; it starts on the plan pricing marks (Pro). A pill
 * glides its card to the centre, and a swipe moves the pills. From 1024 px the three cards stand side by side and the
 * pills go. Each card: its name ("Best value" when pricing marks it), who it is for, its price, its own $1 button with
 * "Cancel anytime" inside, the terms under it, then what it gets, its usage first, in bold.
 */
export function OfferCard({ card }: { card: OfferCardWords }) {
  /** price-words.ts marks exactly one plan the lead: pricing's highlighted one, else Pro, else the first */
  const lead = card.plans.find((p) => p.lead)?.id ?? "";
  const [on, setOn] = useState(lead);
  const track = useRef<HTMLUListElement>(null);
  /** the plan a pill sent the track to: the pills follow the swipe again once it is there, or a finger takes over */
  const aim = useRef<string | null>(null);

  useEffect(() => {
    const t = track.current;
    if (!t) return;
    const first = cardOf(t, lead);
    if (first) t.scrollLeft = leftOf(t, first);
    let frame = 0;
    const read = () => {
      frame = 0;
      const mid = t.scrollLeft + t.clientWidth / 2;
      const cards = [...t.children] as HTMLElement[];
      if (!cards.length) return;
      const near = cards.reduce((a, b) =>
        Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid) < Math.abs(a.offsetLeft + a.offsetWidth / 2 - mid) ? b : a,
      );
      const id = near.dataset.planCard;
      if (!id) return;
      if (aim.current !== null) {
        if (id === aim.current) aim.current = null;
        return;
      }
      setOn(id);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    const free = () => {
      aim.current = null;
    };
    t.addEventListener("scroll", onScroll, { passive: true });
    t.addEventListener("pointerdown", free, { passive: true });
    t.addEventListener("wheel", free, { passive: true });
    return () => {
      t.removeEventListener("scroll", onScroll);
      t.removeEventListener("pointerdown", free);
      t.removeEventListener("wheel", free);
      cancelAnimationFrame(frame);
    };
  }, [lead]);

  const pick = (id: string) => {
    setOn(id);
    const t = track.current;
    const c = t && cardOf(t, id);
    if (!t || !c) return;
    const left = leftOf(t, c);
    if (Math.abs(t.scrollLeft - left) < 2) return;
    aim.current = id;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    t.scrollTo({ left, behavior: still ? "auto" : "smooth" });
  };

  return (
    <div className={x.offer} data-price-card="" data-offer-card="">
      <div className={x.pills} role="group" aria-label={card.pick}>
        {card.plans.map((p) => (
          <button key={p.id} type="button" className={x.pill} aria-pressed={on === p.id} onClick={() => pick(p.id)}>
            {p.name}
          </button>
        ))}
      </div>
      <ul ref={track} className={x.plans}>
        {card.plans.map((p) => (
          <li key={p.id} className={cn(x.plan, p.lead && x.lead)} data-plan-card={p.id}>
            <div className={x.pHead}>
              <h3 className={x.pName}>{p.name}</h3>
              {p.badge ? <em className={x.pBadge}>{p.badge}</em> : null}
            </div>
            <p className={x.pWho}>{p.who}</p>
            <p className={x.pPrice}>
              <b>{p.price}</b>
              <span>{p.per}</span>
            </p>
            <StartLink variant="ink" plan={p.id} label={p.action} sub={p.sub} className={x.pGo} />
            <p className={x.pTerms}>{p.terms}</p>
            <ul className={x.pList}>
              <li>
                {CHECK}
                <span>
                  <b>{p.usage.figure}</b> {p.usage.what}
                </span>
              </li>
              {p.gets.map((g) => (
                <li key={g}>
                  {CHECK}
                  <span>{g}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
