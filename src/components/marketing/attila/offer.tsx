import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { OfferCard } from "./offer-card";
import { priceWords, type PriceWords } from "./price-words";
import x from "./sections.module.css";
import { WORDS } from "./words";

/**
 * The offer (owner 2026-12-08): the promise, then the price in the quiet grey ("Know before you post. Start for $1."),
 * then the plans: HeyGen's pill bar over Opus Clip's cards, each with its own $1 button, its terms and what it gets
 * (offer-card.tsx). No ladder, no strike-through, no countdown, no counts of tests or credits. `words` is `priceWords()` on the page; a test
 * hands in other pricing.
 */
export function Offer({ words }: { words?: PriceWords } = {}) {
  const w = words ?? priceWords();
  return (
    <section id="price" className={cn(x.osec)} aria-labelledby="attila-price">
      <div className={x.oIn}>
        <h2 id="attila-price" className={cn(styles.h2, x.oh)}>
          {w.offerTitle} <span className={styles.dim}>{w.offerTitleEnd}</span>
        </h2>
        <p className={cn(styles.lede, styles.wide, x.oLede)}>{WORDS.offer.lede}</p>
        <OfferCard card={w.card} />
      </div>
    </section>
  );
}
