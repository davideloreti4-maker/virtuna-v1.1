import { cn } from "@/lib/utils";

import { AppWindowPlayer, type WindowName } from "../app-window";
import styles from "../landing.module.css";
import app from "../platform/app.module.css";
import x from "../sections.module.css";
import { WORDS } from "../words";

/**
 * A section built round one of the app's windows: the headline in two tones and the window (drawn empty by the server,
 * its screens drawn and played in the browser: app-window.tsx); no "Example account" under it (owner 2026-12-08:
 * removed). No button of its own (owner
 * 2026-12-08: "remove the cta button on steal what blew up and your 1000 viewers"). On a phone the window and its
 * headline fit one screen; from 1024 px the headline stands beside the window (left of it, or right with `flip`),
 * centred on it.
 */
export function WindowSection({
  id, which, title, titleEnd, lede, label, flip = false, ink = false,
}: {
  id: string;
  which: WindowName;
  title: string;
  titleEnd: string;
  lede: string;
  label: string;
  /** from 1024 px, the window at the left and the words at the right (owner 2026-12-11: the two windows on opposite
   *  sides, one right, one left) */
  flip?: boolean;
  ink?: boolean;
}) {
  return (
    <section id={id} className={cn(x.wsec, ink && styles.ink)} data-ink={ink ? "" : undefined} aria-labelledby={`attila-${id}`}>
      <div className={x.wIn} data-flip={flip ? "" : undefined}>
        {/* the headline and its line under it (owner 2026-12-11: "add some text back"), one block: over the window on a
            phone, beside it from 1024 px */}
        <div className={x.wText}>
          <h2 id={`attila-${id}`} className={cn(styles.h2, x.wh)}>
            {title} <span className={styles.dim}>{titleEnd}</span>
          </h2>
          <p className={styles.lede}>{lede}</p>
        </div>
        <div className={x.wFig}>
          <AppWindowPlayer which={which} />
          <div className={cn(app.app, x.win)} data-app-window={which} role="img" aria-label={label} />
        </div>
      </div>
    </section>
  );
}

/** Section 1: steal a video that blew up, make it yours, test it, in the app's own screens. */
export function Steal() {
  const w = WORDS.steal;
  // its window at the left from 1024 px: the viewers' stands at the right just above it (owner 2026-12-11)
  return <WindowSection id="steal" which="steal" title={w.title} titleEnd={w.titleEnd} lede={w.lede} label={w.label} flip />;
}
