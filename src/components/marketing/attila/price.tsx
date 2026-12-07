import { Fragment, type CSSProperties } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { Compare } from "./price/compare";
import { PlanPick } from "./price/plan-pick";
import p from "./price.module.css";
import { firstPick, priceWords, type PlanCard, type PriceWords } from "./price-words";
import { StartLink } from "./start-link";
import { WORDS } from "./words";

/** The note under the price; the yearly amount in bold ("**$399** billed today"). */
function Billing({ card: { billing, billingAmount } }: { card: PlanCard }) {
  const bold = billingAmount && billing.startsWith(billingAmount) ? billingAmount : "";
  return (
    <p className={p.billing}>
      {bold && <b>{bold}</b>}
      {billing.slice(bold.length)}
    </p>
  );
}

/**
 * One plan. Its rows line up across the cards from 1024 px (subgrid), top to bottom:
 *   1 the name, who it is for, and its chip ("Best value", or the year's saving)
 *   2 the price            3 when it bills
 *   4 WHAT THE PLAN GIVES, in the creator's unit: "50 videos tested a month" ("Unlimited" for a plan with no count)
 *   5 the button           6 this plan's terms in one line ("$1 today, then $49 a month. Cancel anytime.")
 * The credits behind a plan and what it includes are the compare table's (folded under the cards): a card says only
 * what a visitor picks on.
 * The highlighted plan stands a tone above the others with a brighter edge and the page's one light button; the others'
 * buttons stand back. No colour. Row 6 is not the trial track the owner removed (a Today / then / cancel box): it is
 * one line, and it is why a card can be read without the line above the cards.
 */
function Card({ card }: { card: PlanCard }) {
  const { allowance: a } = card;
  return (
    <article className={cn(p.plan, card.ink && p.ink)} data-card={card.id} data-price-card="">
      <div className={p.head}>
        <h3>{card.name}</h3>
        {card.badge && <span className={p.tab}>{card.badge}</span>}
        {card.saving && <span className={p.save}>{card.saving}</span>}
        <p>{card.tagline}</p>
      </div>
      <p className={p.price}>
        <b>{card.price}</b>
        <span>
          {card.per}
          {card.struck && <s>{card.struck}</s>}
        </span>
      </p>
      <Billing card={card} />
      <p className={p.allow} data-allowance="">
        <b>{a.figure}</b> <span>{a.unit}</span>
      </p>
      <StartLink
        variant={card.ink ? "cream" : card.annual ? "line" : "ink"}
        plan={card.plan}
        annual={card.annual}
        label={card.action}
        className={cn(p.btn, !card.ink && !card.annual && p.quiet)}
      />
      {/* a sentence a span: where the line is too long for the card it breaks between the sentences, not inside one */}
      <p className={p.under} data-terms="">
        {card.terms.split(/(?<=\.)\s/).map((sentence, i) => (
          <Fragment key={sentence}>
            {i > 0 && " "}
            <span>{sentence}</span>
          </Fragment>
        ))}
      </p>
    </article>
  );
}

/**
 * What the dollar buys: the trial's own contents, each line over its note, on hairlines (a ruled row from 1024 px).
 * The terms are said by the hero's line, each card's line and the questions ("What happens after 3 days?").
 */
function Stack({ words: { stack } }: { words: PriceWords }) {
  return (
    <div className={p.stack}>
      <h3>{stack.title}</h3>
      <ul style={{ "--n": stack.rows.length } as CSSProperties}>
        {stack.rows.map((row) => (
          <li key={row.what}>
            <b>{row.what}</b> <span>{row.note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * What the same help costs elsewhere, then Attila's price for it: four ruled rows, words only, the last one ours (the
 * anchor before the cards). The prices are words.ts's ranges; the last is pricing's trial (`priceWords().costLast`).
 */
function Anchor({ last }: { last: string }) {
  const rows = WORDS.offer.cost;
  return (
    <div className={p.anchor}>
      <h3>{WORDS.offer.costTitle}</h3>
      <ul>
        {rows.map((row) => (
          <li key={row.what} data-ours={row.price === null || undefined}>
            <span>{row.price === null ? WORDS.offer.costLastName : row.what}</span>{" "}
            <b>{row.price ?? last}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The offer: the title (what the dollar tests), what the dollar buys, what the same help costs elsewhere, then the plan cards:
 * Creator, Pro and Studio while pricing offers them, cheapest first, and the year once pricing has it; on a phone one
 * at a time, picked by `PlanPick`. Under the cards: the line that setting up is free and the
 * compare table folded away (one tap to open: a phone visitor deciding on a dollar does not need three screens of
 * rows; owner 2026-12-06; on a phone it shows the picked plan's column), and the reminder once it is real. `words` is `priceWords()` on the page; a test hands in
 * the billing values to draw the year.
 */
export function Price({ words }: { words?: PriceWords } = {}) {
  const w = words ?? priceWords();
  const ids = w.plans.map((c) => c.id);
  return (
    <section id="price" className={styles.sec} aria-labelledby="attila-price" data-plan={firstPick(ids)}>
      <h2 id="attila-price" className={cn(styles.h2, p.title)}>
        {w.offerTitle}
      </h2>

      <Stack words={w} />
      <Anchor last={w.costLast} />

      <PlanPick ids={ids} names={w.plans.map((c) => c.name)} />
      <div className={p.plans} style={{ "--n": w.plans.length } as CSSProperties} data-many={w.plans.length > 3 ? "" : undefined}>
        {w.plans.map((card) => (
          <Card key={card.id} card={card} />
        ))}
      </div>
      <p className={p.free}>{w.underCards}</p>

      <details className={p.more}>
        <summary>
          {WORDS.offer.compare.open}
          <i aria-hidden="true" />
        </summary>
        <Compare compare={w.compare} />
      </details>

      {w.reminder && (
        <p className={p.reminder}>
          <b>{w.reminder.title}</b> {w.reminder.line}
        </p>
      )}
    </section>
  );
}
