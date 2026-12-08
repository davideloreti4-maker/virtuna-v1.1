import x from "../sections.module.css";
import type { OfferCardWords } from "../price-words";
import { WORDS } from "../words";

/**
 * The plans compared (folded under the offer card; clean-UX pass, owner 2026-12-08: the old table ran ~1,600 px of
 * rows that were mostly ticks every plan shares). Only what differs, a column per plan: the price, the videos tested,
 * the credits, the support. Then one line for what every plan has and one for what credits buy. Every figure is
 * pricing's (price-words.ts `card.table`).
 */
export function PlanTable({ card }: { card: OfferCardWords }) {
  const tw = WORDS.offer.card.table;
  return (
    <div className={x.ptab}>
      <table>
        <caption className={x.vh}>{tw.title}</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className={x.vh}>{tw.plan}</span>
            </th>
            {card.table.columns.map((c) => (
              <th key={c.id} scope="col" data-col={c.id}>
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {card.table.rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              {r.cells.map((cell, i) => (
                <td key={card.table.columns[i]!.id} data-col={card.table.columns[i]!.id}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>{card.every}</p>
      <p>{card.costs}</p>
    </div>
  );
}
