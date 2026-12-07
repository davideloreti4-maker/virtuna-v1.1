import { Band } from "./band";
import { Close } from "./close";
import { FloatStart } from "./float-start";
import { Footer } from "./footer";
import { GridAlign } from "./grid-align";
import { Header } from "./header";
import { Hero } from "./hero";
import styles from "./landing.module.css";
import { LandingView } from "./landing-view";
import { Ledger } from "./ledger";
import { Method } from "./method";
import { PausedAttr } from "./pause-control";
import { Platform } from "./platform/platform";
import { Price } from "./price";
import { Founder, Proof, Receipts } from "./proof";
import { Questions } from "./questions";

/**
 * The Attila landing at / (new look). Paper, then the ink band under the hero's window (the library's counts, why
 * now), the platform, the ledger of real posts, how the simulation works, the founder and the creators' results (each
 * only once it is real: proof-data.ts), the offer,
 * the questions, and the ink close with the footer. Every section is a server component;
 * the action links (start-link.tsx), the grid alignment, the `landing_view` beat (landing-view.tsx), the pause
 * (pause-control.tsx: the keyboard-only controls and `PausedAttr`, which marks this root while paused) and the floating
 * action on phones (float-start.tsx, last so it paints over the page) are the only client parts so far.
 */
export function AttilaLanding() {
  return (
    <div data-landing="attila" className={styles.root}>
      <Header />
      <main>
        <Hero />
        <Band />
        <div className={styles.page}>
          <Platform />
          <Ledger />
          <Method />
          <Founder />
          <Proof />
          <Receipts />
          <Price />
          <Questions />
        </div>
        <Close />
      </main>
      <Footer />
      <GridAlign />
      <LandingView />
      <PausedAttr />
      <FloatStart />
    </div>
  );
}
