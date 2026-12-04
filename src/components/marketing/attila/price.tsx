import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";
import { PlanPick } from "./price/plan-pick";
import p from "./price.module.css";
import { firstPick, priceWords, type PlanCard, type PriceWords } from "./price-words";
import { StartLink } from "./start-link";
import { WORDS } from "./words";

/** The included list's check (prototype d10/bottom `.ck`). */
function Check() {
  return (
    <svg
      className={p.ck}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

/** The note above the button; the yearly amount in bold ("**$399** billed today"). */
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
 * One plan (prototype d10/bottom `.plan`): its rows line up across the cards (name and badge, who it is for, price,
 * billing note, button, what is included). Pro in ink under its "Best value" tab; the year with its saving and the
 * month it replaces struck through. Nothing under the button: the trial terms are said once, above the cards.
 */
function Card({ card }: { card: PlanCard }) {
  return (
    <article className={cn(p.plan, card.ink && p.ink)} data-card={card.id} data-price-card="">
      {card.badge && <span className={p.tab}>{card.badge}</span>}
      <div className={p.head}>
        <h3>
          {card.name}
          {card.saving && <span className={p.save}>{card.saving}</span>}
        </h3>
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
      <StartLink
        variant={card.ink ? "cream" : card.annual ? "line" : "ink"}
        plan={card.plan}
        annual={card.annual}
        label={card.action}
        className={p.btn}
      />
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
 * The offer: the title and the trial terms (once), the plan cards (Creator, Pro, and the year once pricing has it; on a
 * phone one at a time, picked by `PlanPick`), the line under them, what hiring the same costs, and the reminder once it
 * is real. `words` is `priceWords()` on the page; a test hands in the billing values to draw the year.
 */
export function Price({ words }: { words?: PriceWords } = {}) {
  const w = words ?? priceWords();
  const { offer } = WORDS;
  const ids = w.plans.map((c) => c.id);
  return (
    <section id="price" className={styles.sec} aria-labelledby="attila-price" data-plan={firstPick(ids)}>
      <h2 id="attila-price" className={cn(styles.h2, p.title)}>
        {w.offerTitle}
      </h2>
      <p className={p.terms}>{w.trialLine}</p>

      <PlanPick ids={ids} names={w.plans.map((c) => c.name)} />
      <div className={p.plans} style={{ "--n": w.plans.length } as CSSProperties}>
        {w.plans.map((card) => (
          <Card key={card.id} card={card} />
        ))}
      </div>
      <p className={p.free}>{w.underCards}</p>

      <div className={p.pay}>
        <h3 id="attila-cost">{offer.costTitle}</h3>
        <div className={p.payT} role="table" aria-labelledby="attila-cost">
          {offer.cost.map((c) => (
            <div key={c.what} role="row">
              <span role="cell">{c.what}</span>
              <b role="cell">{c.price}</b>
            </div>
          ))}
          <div role="row" className={p.us}>
            <span role="cell">{offer.costLastName}</span>
            <b role="cell">{w.costLast}</b>
          </div>
        </div>
      </div>

      {w.reminder && (
        <p className={p.reminder}>
          <b>{w.reminder.title}</b> {w.reminder.line}
        </p>
      )}
    </section>
  );
}
