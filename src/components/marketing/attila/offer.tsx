import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { OfferCard } from "./offer-card";
import { PlanTable } from "./price/plan-table";
import p from "./price.module.css";
import { priceWords, type PriceWords } from "./price-words";
import x from "./sections.module.css";
import { WORDS } from "./words";

/**
 * The offer (owner page sketch round 2, from Spotify's trial, Opus Clip's one featured plan and VolumeReel's one card):
 * the title says what the dollar tests ("Test 5 videos for $1."), then one card that leads with the trial and holds
 * the plans as rows (offer-card.tsx), and under it the plans compared, folded away (one tap; price/plan-table.tsx). No ladder, no
 * strike-through, no countdown. On a phone the headline and the card fit one screen. `words` is `priceWords()` on the
 * page; a test hands in other pricing.
 */
export function Offer({ words }: { words?: PriceWords } = {}) {
  const w = words ?? priceWords();
  return (
    <section id="price" className={cn(x.osec)} aria-labelledby="attila-price" data-plan={w.card.first}>
      <div className={x.oIn}>
        <h2 id="attila-price" className={cn(styles.h2, x.oh)}>
          {w.offerTitle}
        </h2>
        <OfferCard card={w.card} action={w.headerAction} />
        <details className={cn(p.more, x.more)}>
          <summary>
            {WORDS.offer.card.compare}
            <i aria-hidden="true" />
          </summary>
          <PlanTable card={w.card} />
        </details>
      </div>
    </section>
  );
}
