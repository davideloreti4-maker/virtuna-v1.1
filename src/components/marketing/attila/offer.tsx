import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { OfferCard } from "./offer-card";
import { priceWords, type PriceWords } from "./price-words";
import x from "./sections.module.css";

/**
 * The offer (owner 2026-12-08): the promise, then the price in the quiet grey ("Know before you post. Start for $1."),
 * then one card that leads with the trial and holds the plans as rows, each with its usage (offer-card.tsx). No
 * ladder, no strike-through, no countdown, no counts of tests or credits. On a phone the headline and the card fit one
 * screen. `words` is `priceWords()` on the page; a test hands in other pricing.
 */
export function Offer({ words }: { words?: PriceWords } = {}) {
  const w = words ?? priceWords();
  return (
    <section id="price" className={cn(x.osec)} aria-labelledby="attila-price" data-plan={w.card.first}>
      <div className={x.oIn}>
        <h2 id="attila-price" className={cn(styles.h2, x.oh)}>
          {w.offerTitle} <span className={styles.dim}>{w.offerTitleEnd}</span>
        </h2>
        <OfferCard card={w.card} action={w.headerAction} />
      </div>
    </section>
  );
}
