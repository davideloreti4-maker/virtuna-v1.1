import { Fragment, type CSSProperties } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { Check } from "./price/check";
import { Compare } from "./price/compare";
import { Cost } from "./price/cost";
import { Pieces } from "./price/pieces";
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
 *   5 the credits behind it, and one way to spend them, each count over its name
 *   6 the button           7 this plan's terms in one line ("$1 today, then $49 a month. Cancel anytime.")
 *   8 what is included: the whole list on the first card, "Everything in <the card before>, plus:" on the next.
 * The highlighted plan stands a tone above the others with a brighter edge and the page's one light button; the others'
 * buttons stand back. No colour. Row 7 is not the trial track the owner removed (a Today / then / cancel box): it is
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
      <div className={p.spend}>
        <p>{a.credits}</p>
        {a.mix.length > 0 && (
          <div className={p.mix} data-mix="">
            <p>{a.mixTitle}</p>
            <ul>
              {a.mix.map((part) => (
                <li key={part.what}>
                  <b>{part.count}</b> <span>{part.what}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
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
      <div className={p.inc}>
        <p className={p.incH}>{card.includedTitle}</p>
        <ul className={p.list}>
          {card.included.map((line) => (
            <li key={line}>
              <Check />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

/**
 * What the dollar buys: the trial's own contents, each line over its note, on hairlines (a ruled row from 1024 px).
 * The terms are not repeated here: the line above says them once.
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
 * The offer: the title (what the dollar tests) and the trial terms (once), what the dollar buys, then the plan cards:
 * Creator, Pro and Studio while pricing offers them, cheapest first, and the year once pricing has it; on a phone one
 * at a time, picked by `PlanPick`. Under the cards: the line that setting up is free, three pieces of the app, the
 * compare table folded away (one tap to open: a phone visitor deciding on a dollar does not need three screens of
 * rows; owner 2026-12-06; on a phone it shows the picked plan's column), what hiring the same costs beside the Attila
 * piece that does each job, and the reminder once it is real. `words` is `priceWords()` on the page; a test hands in
 * the billing values to draw the year.
 */
export function Price({ words }: { words?: PriceWords } = {}) {
  const w = words ?? priceWords();
  const ids = w.plans.map((c) => c.id);
  return (
    <section id="price" className={styles.sec} aria-labelledby="attila-price" data-plan={firstPick(ids)}>
      <p className={styles.label}>{WORDS.labels.offer}</p>
      <h2 id="attila-price" className={cn(styles.h2, p.title)}>
        {w.offerTitle}
      </h2>
      <p className={p.terms}>{w.trialLine}</p>

      <Stack words={w} />

      <PlanPick ids={ids} names={w.plans.map((c) => c.name)} />
      <div className={p.plans} style={{ "--n": w.plans.length } as CSSProperties} data-many={w.plans.length > 3 ? "" : undefined}>
        {w.plans.map((card) => (
          <Card key={card.id} card={card} />
        ))}
      </div>
      <p className={p.free}>{w.underCards}</p>

      <Pieces />

      <details className={p.more}>
        <summary>
          {WORDS.offer.compare.open}
          <i aria-hidden="true" />
        </summary>
        <Compare compare={w.compare} />
      </details>

      <Cost last={w.costLast} />

      {w.reminder && (
        <p className={p.reminder}>
          <b>{w.reminder.title}</b> {w.reminder.line}
        </p>
      )}
    </section>
  );
}
