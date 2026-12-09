import { Close } from "./close";
import { FieldRoom } from "./field-room";
import { FloatStart } from "./float-start";
import { Footer } from "./footer";
import { GridAlign } from "./grid-align";
import { Header } from "./header";
import { Hero } from "./hero";
import styles from "./landing.module.css";
import { LandingView } from "./landing-view";
import { Offer } from "./offer";
import { PausedAttr } from "./pause-control";
import { Questions } from "./questions";
import { Remixers } from "./remixers";
import { Steal } from "./steal/steal";
import { TopBar } from "./top-bar";
import { Viewers } from "./viewers";

/**
 * The Attila landing at / (new look). Order (owner 2026-12-08: "review the page sections and order and maximize for
 * conversion"), each feature beside its proof: the hero and its audience test (#clone), who the 1,000 viewers are (the
 * same audience, told once, together), the steal story in the app's own screens, creators remixing (the proof stealing
 * works), the offer, the questions that answer it ("What happens after 3 days?") and the close with the footer.
 * Owner 2026-12-09: the results pair ("Same creator.", results.tsx) and the founder (founder.tsx) are off the page, and
 * a bar over the header (top-bar.tsx) says the dataset and the action.
 *
 * All proof (rating, remix strip, the hero's pair) passes proof-gate.ts: a mock entry is always drawn with its MOCK
 * tag (in production only while the gate's switch is on), and a proof section with no entry to draw is not on the
 * page. Every section is a server component; the app windows' screens, the offer's plan rows, a video's tap, the
 * action links, the grid alignment, the `landing_view` beat, the pause and the floating action on phones (last, so it
 * paints over the page) run in the browser.
 */
export function AttilaLanding() {
  return (
    <div data-landing="attila" className={styles.root}>
      {/* first: marks <html> while the funnel is on, before the hero is drawn (field-room.tsx) */}
      <FieldRoom />
      <TopBar />
      <Header />
      <main>
        <Hero />
        <Viewers />
        <Steal />
        <Remixers />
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
