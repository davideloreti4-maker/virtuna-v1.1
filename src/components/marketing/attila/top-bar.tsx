import { DatasetCount } from "./count-up";
import styles from "./landing.module.css";
import { priceWords } from "./price-words";
import { StartLink } from "./start-link";
import { WORDS } from "./words";

/**
 * The bar over the header (owner 2026-12-09: "undeniable trust and conversion booster"; then "in the red color", the
 * figure counting up "like it used to be in the hero headline"; a red fill read "weird", so the bar is dark and the
 * figure wears the headline's coral): one line, the owner's dataset live
 * (count-up.tsx: the server writes the counted figure, the page counts up to the figure now and adds a video at the
 * dataset's rate) and the page's action with the product named ("Try Attila for $1"). The action is the page's own
 * start link (start-link.tsx): /start, the hero's @ field with the funnel on, "Open Attila" signed in, and its click
 * counted as `landing_start` where "bar". The link stretches over the whole bar, so any tap on it starts; its name
 * stays the action's words.
 *
 * Outside the header (the header holds no action: owner 2026-12-08) and above it: it scrolls away and the header stays
 * sticky. Not a main button (`data-start-main`), so the floating bar on phones does not wait on it. No close button.
 */
export function TopBar() {
  return (
    <aside aria-label={WORDS.bar.label} className={styles.bar} data-top-bar="">
      <p className={styles.barIn}>
        <span className={styles.barProof}>
          <DatasetCount /> {WORDS.bar.after}
        </span>
        <span className={styles.barDot} aria-hidden="true">
          ·
        </span>
        <StartLink variant="bar" label={priceWords().barAction} />
      </p>
    </aside>
  );
}
