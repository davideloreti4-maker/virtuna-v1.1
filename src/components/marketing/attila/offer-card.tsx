import { cn } from "@/lib/utils";

import type { OfferCardWords } from "./price-words";
import x from "./sections.module.css";
import { StartLink } from "./start-link";

const CHECK = (
  <svg className={x.check} viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3.5 8.4 6.6 11.4 12.6 4.8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * The offer's plan cards (offer.tsx; owner 2026-12-08: "the standard for SaaS", to convert the TikTok and Instagram
 * traffic). One card per monthly plan, cheapest first, stacked on a phone and side by side from 1024 px. Each card is
 * whole on its own, as Claude's, ChatGPT's and Opus Clip's are: its name ("Best value" on the one pricing marks), who it
 * is for, its monthly price with its usage as a multiple of Creator's (Claude's 1× / 5× / 20×, price-words.ts
 * USAGE_MULTIPLE), its own $1 button for that plan, and the terms under the button (what is paid today and after the
 * trial). The marked plan's card is lit and its button filled; the others are outlined. Under the cards, once, what
 * every plan includes. Every price is pricing's (price-words.ts `card`). No state: the server draws it.
 */
export function OfferCard({ card }: { card: OfferCardWords }) {
  return (
    <div className={x.offer} data-price-card="" data-offer-card="">
      <ul className={x.plans}>
        {card.plans.map((p) => (
          <li key={p.id} className={cn(x.plan, p.lead && x.lead)} data-plan-card={p.id}>
            <h3 className={x.pName}>
              {p.name}
              {p.badge ? <em>{p.badge}</em> : null}
            </h3>
            <p className={x.pWho}>{p.who}</p>
            <p className={x.pPrice}>
              <b>{p.price}</b>
              <span>{p.per}</span>
              <strong>{p.usage}</strong>
            </p>
            <StartLink variant={p.lead ? "ink" : "line"} plan={p.id} label={p.action} className={x.pGo} />
            <p className={x.pTerms}>{p.terms}</p>
          </li>
        ))}
      </ul>
      <div className={x.incl}>
        <h3 className={x.inclT}>{card.includedTitle}</h3>
        <ul>
          {card.included.map((g) => (
            <li key={g}>
              {CHECK}
              {g}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
