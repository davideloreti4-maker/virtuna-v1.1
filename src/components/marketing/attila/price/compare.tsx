import p from "../price.module.css";
import type { CompareCell, CompareRow, PriceWords } from "../price-words";
import { WORDS } from "../words";
import { Check } from "./check";
import { PlanPick } from "./plan-pick";

/** A plan's value: words as they are, true as a check ("Included"), false as a dash ("Not included"). */
function Value({ cell }: { cell: CompareCell }) {
  const { included, notIncluded } = WORDS.offer.compare;
  if (cell === true) return <Check label={included} />;
  if (cell === false)
    return (
      <span className={p.no} role="img" aria-label={notIncluded}>
        —
      </span>
    );
  return cell;
}

function Row({ row, ids }: { row: CompareRow; ids: readonly string[] }) {
  return (
    <tr>
      <th scope="row" data-col="label">
        {row.label}
      </th>
      {"all" in row ? (
        <td data-col="all" colSpan={ids.length}>
          {row.all}
        </td>
      ) : (
        row.cells.map((cell, i) => (
          <td key={ids[i]} data-col={ids[i]}>
            <Value cell={cell} />
          </td>
        ))
      )}
    </tr>
  );
}

/**
 * Compare plans (prototype d10/bottom, the table under the app pieces): one column per plan card with its name and
 * price, the rows in groups, each group opened by its title across the table. Pro's column tinted, the header row
 * sticky under the page's header. Below 1024 px a phone shows the label column and the plan on `#price[data-plan]`
 * alone (every cell says its column in `data-col`), picked by a second `PlanPick` that shares the cards' pick.
 */
export function Compare({ compare }: { compare: PriceWords["compare"] }) {
  const { title, pick, what } = WORDS.offer.compare;
  const ids = compare.columns.map((c) => c.id);
  return (
    <div className={p.compare}>
      <h3 className={p.compareTitle}>{title}</h3>
      <PlanPick ids={ids} names={compare.columns.map((c) => c.name)} label={pick} className={p.pickTable} />
      <table className={p.table}>
        <caption className={p.vh}>{title}</caption>
        <thead>
          <tr>
            <th scope="col" data-col="label">
              <span className={p.vh}>{what}</span>
            </th>
            {compare.columns.map((c) => (
              <th key={c.id} scope="col" data-col={c.id}>
                {c.name} <small>{c.price}</small>
              </th>
            ))}
          </tr>
        </thead>
        {compare.groups.map((g) => (
          <tbody key={g.title}>
            <tr className={p.group}>
              <th scope="rowgroup" colSpan={ids.length + 1} data-col="group">
                {g.title}
              </th>
            </tr>
            {g.rows.map((row) => (
              <Row key={row.label} row={row} ids={ids} />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
