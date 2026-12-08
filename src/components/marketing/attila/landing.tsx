import { Close } from "./close";
import { FieldRoom } from "./field-room";
import { FloatStart } from "./float-start";
import { Footer } from "./footer";
import { Founder } from "./founder";
import { GridAlign } from "./grid-align";
import { Header } from "./header";
import { Hero } from "./hero";
import styles from "./landing.module.css";
import { LandingView } from "./landing-view";
import { Offer } from "./offer";
import { PausedAttr } from "./pause-control";
import { Questions } from "./questions";
import { Remixers } from "./remixers";
import { Results } from "./results";
import { Steal } from "./steal/steal";
import { Viewers } from "./viewers";

/**
 * The Attila landing at / (new look). Order (owner 2026-12-08: "review the page sections and order and maximize for
 * conversion"), each feature beside its proof: the hero and its audience test (#clone), who the 1,000 viewers are (the
 * same audience, told once, together), creators' results (the proof that testing first wins), the steal story in the
 * app's own screens, creators remixing (the proof stealing works), the founder (trust before the ask), the offer, the
 * questions that answer it ("What happens after 3 days?") and the close with the footer.
 *
 * All proof (rating, remix strip, results, videos, founder) is proof-data.ts's and passes proof-gate.ts: a mock entry
 * is always drawn with its MOCK tag (in production only while the gate's switch is on), and a proof section with no
 * entry to draw is not on the page. Every section is a server component; the app
 * windows' screens, the offer's plan rows, a video's tap, the results' dots, the action links, the grid alignment, the
 * `landing_view` beat, the pause and the floating action on phones (last, so it paints over the page) run in the browser.
 */
export function AttilaLanding() {
  return (
    <div data-landing="attila" className={styles.root}>
      {/* first: marks <html> while the funnel is on, before the hero is drawn (field-room.tsx) */}
      <FieldRoom />
      <Header />
      <main>
        <Hero />
        <Viewers />
        <Results />
        <Steal />
        <Remixers />
        <Founder />
        <Offer />
        <div className={styles.page}>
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
