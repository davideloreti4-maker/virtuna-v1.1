import { cn } from "@/lib/utils";

import { AppWindowPlayer, type WindowName } from "../app-window";
import styles from "../landing.module.css";
import app from "../platform/app.module.css";
import x from "../sections.module.css";
import { StartLink } from "../start-link";
import { WORDS } from "../words";

/**
 * A section built round one of the app's windows: the headline in two tones, the window (drawn empty by the server,
 * its screens drawn and played in the browser: app-window.tsx), its caption, and the $1 button (the floating bar hides
 * while the window is on screen, so the section carries its own). On a phone the window and its headline fit one
 * screen; from 1024 px the headline and the button stand left of the window.
 */
export function WindowSection({
  id, which, title, titleEnd, caption, label, ink = false,
}: { id: string; which: WindowName; title: string; titleEnd: string; caption: string; label: string; ink?: boolean }) {
  return (
    <section id={id} className={cn(x.wsec, ink && styles.ink)} data-ink={ink ? "" : undefined} aria-labelledby={`attila-${id}`}>
      <div className={x.wIn}>
        <h2 id={`attila-${id}`} className={cn(styles.h2, x.wh)}>
          {title} <span className={styles.dim}>{titleEnd}</span>
        </h2>
        <div className={x.wFig}>
          <AppWindowPlayer which={which} />
          <div className={cn(app.app, x.win)} data-app-window={which} role="img" aria-label={label} />
          <p className={x.cap}>{caption}</p>
        </div>
        <StartLink variant="ink" className={x.wGo} />
      </div>
    </section>
  );
}

/** Section 1: steal a video that blew up, make it yours, test it, in the app's own screens. */
export function Steal() {
  const w = WORDS.steal;
  return <WindowSection id="steal" which="steal" title={w.title} titleEnd={w.titleEnd} caption={w.caption} label={w.label} />;
}
