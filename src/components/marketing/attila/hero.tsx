import type { ReactNode } from "react";

import { MavenLogo } from "@/components/brand/maven-logo";
import { cn } from "@/lib/utils";

import { NAMED_END, shareWord, tcode } from "./hero/film-script";
import { FlopToViral } from "./flop-to-viral";
import { resultHtml } from "./hero/film-markup";
import { HeroFilm } from "./hero/hero-film";
import h from "./hero/hero.module.css";
import { Story } from "./hero/story";
import st from "./hero/story.module.css";
import { StoryPlayer } from "./hero/story-player";
import styles from "./landing.module.css";
import { handleOf, LEDGER } from "./ledger-data";
import { PauseControl } from "./pause-control";
import { Formats } from "./formats";
import { SAMPLE } from "./sample";
import { count, spoken } from "./scale";
import { HandleField } from "./handle-field";
import { WORDS } from "./words";

/* ── the app's own sidebar for the example account, as it stands on a result page (shell/side-nav.tsx, nav-config.ts) ──
   Its words are the app's (what the window shows), not the page's. On /simulation/[id] no place is lit and no chat in
   Recent is open, so no row is lit. */
const INITIALS = SAMPLE.creator.name
  .split(/\s+/)
  .map((w) => w[0])
  .join("")
  .slice(0, 2)
  .toUpperCase();
const APP = {
  newChat: "New chat",
  newChatKey: "⌘N",
  /** the four places in the sidebar's order (SIDE_NAV_ORDER), then Profile and Earn */
  nav: [
    ["home", "Home"],
    ["discover", "Discover"],
    ["audience", "Audience"],
    ["library", "Library"],
    ["profile", "Profile"],
    ["earn", "Earn"],
  ],
  recentLabel: "Recent",
  recent: ["My last video", "meal prep for busy students", "5 hooks to sell my meal plan", "Why my last video flopped"],
} as const;

/** The shell's own glyphs (shell/icons.tsx): 24 x 24, stroke 1.75, round caps and joins. */
const I = {
  home: <path d="M4.5 10.8 12 4.5l7.5 6.3V19a1 1 0 0 1-1 1h-4.2v-5.5h-4.6V20H5.5a1 1 0 0 1-1-1z" />,
  discover: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m15.2 8.8-1.9 4.5-4.5 1.9 1.9-4.5z" />
    </>
  ),
  audience: (
    <>
      <circle cx="9" cy="9" r="3.2" />
      <path d="M3.2 19c.5-3.2 2.9-5 5.8-5s5.3 1.8 5.8 5" />
      <path d="M15.5 6.1a3.2 3.2 0 0 1 0 5.8M17.8 14.6c1.7.7 2.7 2.2 3 4.4" />
    </>
  ),
  library: <path d="M3.5 7.5a2 2 0 0 1 2-2h3.8l2.2 2.3h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  profile: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="10" r="2.9" />
      <path d="M6.6 18.1c1.1-2.2 3-3.4 5.4-3.4s4.3 1.2 5.4 3.4" />
    </>
  ),
  earn: (
    <>
      <path d="M4.5 9h15v3.5h-15z" />
      <path d="M5.5 12.5V19a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-6.5M12 9v11" />
      <path d="M12 9C11 6.4 8.2 5.1 7.2 6.6 6.4 7.9 8 9 12 9zM12 9c1-2.6 3.8-3.9 4.8-2.4.8 1.3-.8 2.4-4.8 2.4z" />
    </>
  ),
} satisfies Record<string, ReactNode>;

function Ic({ g }: { g: keyof typeof I }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {I[g]}
    </svg>
  );
}

/* The sidebar's three filled glyphs, as the app draws them: the collapse button and New chat's plus are Phosphor's
   (SidebarSimple regular, Plus bold; a 256 box), the account's platform mark is the app's own TikTok glyph
   (brand/platform-logo.tsx; the example account is a TikTok one, as the page's handle field asks for). */
const FILLED = {
  collapse: ["0 0 256 256", "M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM40,56H80V200H40ZM216,200H96V56H216V200Z"],
  plus: ["0 0 256 256", "M228,128a12,12,0,0,1-12,12H140v76a12,12,0,0,1-24,0V140H40a12,12,0,0,1,0-24h76V40a12,12,0,0,1,24,0v76h76A12,12,0,0,1,228,128Z"],
  tiktok: [
    "0 0 24 24",
    "M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z",
  ],
} as const;

function Filled({ g }: { g: keyof typeof FILLED }) {
  return (
    <svg viewBox={FILLED[g][0]} fill="currentColor" aria-hidden="true">
      <path d={FILLED[g][1]} />
    </svg>
  );
}

/**
 * The window's sidebar (side-nav.tsx): the lockup and the collapse button; New chat, a row like the others
 * marked by an ink circle with a plus; the four places, Profile and Earn; Recent; the account under a divider (the
 * picture with the platform's mark at its corner, the name, the handle under it). No credits tag: it shows only for a
 * plan with a countable balance, and the film never shows credits.
 */
function Side() {
  return (
    <aside className="hf-side">
      <div className="hf-brand">
        <MavenLogo size={16} />
        <span>
          <Filled g="collapse" />
        </span>
      </div>
      <div className="hf-row hf-nc">
        <i>
          <Filled g="plus" />
        </i>
        <span>{APP.newChat}</span>
        <kbd>{APP.newChatKey}</kbd>
      </div>
      {APP.nav.map(([g, n]) => (
        <div key={n} className="hf-row">
          <Ic g={g} />
          <span>{n}</span>
        </div>
      ))}
      <p className="hf-rl">{APP.recentLabel}</p>
      {APP.recent.map((t) => (
        <div key={t} className="hf-row hf-th">
          <span>{t}</span>
        </div>
      ))}
      <div className="hf-me">
        <span className="hf-av">
          <i>{INITIALS}</i>
          <span>
            <Filled g="tiktok" />
          </span>
        </span>
        <span className="hf-who">
          <b>{SAMPLE.creator.name}</b>
          <span>{SAMPLE.creator.handle}</span>
        </span>
      </div>
    </aside>
  );
}

/** The window's description for screen readers: what the film shows, from the example account's numbers. */
function filmLabel() {
  const end = Math.round((SAMPLE.curve.at(-1) ?? 0) * 1000);
  const early = shareWord(1 - (SAMPLE.curve[NAMED_END] ?? 0)).toLowerCase();
  return (
    `Attila’s result for an example account’s last video: ${end} of 1,000 simulated viewers watched to the end and ` +
    `${early} left by ${tcode(NAMED_END)}. The video plays, and the count of viewers still watching follows it.`
  );
}

/** The app's result page for the example account, finished and at rest: the film's screen, written once here. */
const RESULT = { __html: resultHtml() } as const;

/** The proof story under the headline: the ledger's first row (the most views per follower), named by its creator's @. */
const STORY = LEDGER[0]!;

/**
 * TikTok's app icon, opening the line under the headline as VolumeReel's opens with Pingo AI's: the black square, the
 * note in white over its cyan and red offsets (the app's own TikTok glyph, FILLED.tiktok).
 */
function TikTokIcon() {
  const d = FILLED.tiktok[1];
  return (
    <span className={h.app} role="img" aria-label={WORDS.hero.platform}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={d} fill="#25F4EE" transform="translate(-0.7 -0.7)" />
        <path d={d} fill="#FE2C55" transform="translate(0.7 0.7)" />
        <path d={d} fill="#ffffff" />
      </svg>
    </span>
  );
}

/**
 * The hero, v2 (owner 2026-12-07; phone first, the traffic is TikTok's and Instagram's in-app browsers): the pill (owner
 * 2026-12-08: the app's Audience glyph, "Simulate how your audience reacts to your video", a cream arrow; it opens the
 * simulation's section under the hero), the headline (owner 2026-12-09: "Know if your video will go viral", "go viral"
 * in the accent; "before you post it." in the quiet grey), the line opened by TikTok's icon (a real post named by its
 * creator's @), the action (with "See how it works" beside it from 960 px), the pair under it (flop-to-viral.tsx: one
 * creator's 604-view post beside her 2M one, a mock marked Example), then the moving strip of real viral posts
 * (formats.tsx). The floating action (float-start.tsx) stands in for the button on a phone, as VolumeReel's bar does.
 *
 * Then the simulation, a section of its own (#clone, owner 2026-12-08): its headline and line, the app's window across
 * the line into the ink, the example's label under it. Under 960 px the window is the test story (hero/story.tsx): the
 * app's result page (its line, the scenes under it) plays her video to 0:03, then Back to her chat, where she asks why
 * and the answer ends on the fix. From 960 px the window is the film below.
 *
 * The window is plain HTML: its sidebar and its result page for the example account, finished and at rest (460 of
 * 1,000 watched to the end, the Audience tab open). The server paints that whole screen, so the window is never empty:
 * not before hydration, not without scripts, not with reduced motion.
 *
 * `HeroFilm` (client) moves it: `[data-film-window]` is the stage; inside it `.hf-view > .hf-win` is the window, drawn
 * in the app's design px and scaled to the stage by the stylesheet. `.hf-main.hf-d` is the window's result page
 * (film-markup.ts), beside the sidebar; the film engine drives it. The stage shows only from 960 px. The window stands
 * flat and still. `[data-ink-half]` aligns the ink half. The pause control (keyboard only) sits beside the window, after
 * the button in the tab order; the film obeys it (hero-film.tsx).
 */
export function Hero() {
  const w = WORDS.hero;
  return (
    <>
    <section className={h.hero} aria-labelledby="attila-hero">
      <a href="#clone" className={h.pill}>
        {/* the app's own Audience glyph (its sidebar's), in a round chip */}
        <span className={h.ring} aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            {I.audience}
          </svg>
        </span>
        <span className={h.pillW}>
          <b>{w.pill.lead}</b>
          <span className={h.pillTail}> {w.pill.tail}</span>
        </span>
        <span className={h.pillGo} aria-hidden="true">
          <svg viewBox="0 0 16 16">
            <path d="M3.5 8h8.5M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        {/* the light round the hairline: one dash laps this rect at an even speed (hero.module.css .lap). The rx
            attribute is for Safari before 17.4, which ignores the CSS rx; the CSS wins elsewhere. */}
        <svg className={h.lap} aria-hidden="true">
          <rect rx={16} pathLength={100} />
        </svg>
      </a>
      <h1 id="attila-hero" className={h.h1}>
        {/* the grey half starts its own line with a break, not as a block: the whole headline stays one block of text,
            so it is the page's largest paint (a block span is scored apart, and half the headline lost to the strip).
            "go viral", the title's end, in the accent (an inline <b>, not a block either) */}
        {w.title.slice(0, w.title.length - w.titleHot.length)}
        <b className={h.hot}>{w.titleHot}</b> <br />
        <span>{w.titleEnd}</span>
      </h1>
      <p className={h.sub}>
        <TikTokIcon />
        <b className={h.who}>{handleOf(STORY)}</b> {w.sub.after(count(STORY.followers), spoken(STORY.views))}
      </p>
      <div className={h.go}>
        <HandleField variant="ink" where="hero" />
        <a href="#steal" className={cn(styles.btn, styles.lineBtn, h.demo)}>
          {w.demo}
        </a>
        {/* the review pill (trust.tsx, its entry in proof-data.ts RATING) is off the page until there are real numbers
            (owner 2026-12-08: "remove the review pill for now") */}
      </div>
      {/* the pair under the button (owner 2026-12-09): 604 views beside 2M, Attila's read of each; a mock, so only where
          mocks are allowed, marked Example (flop-to-viral.tsx) */}
      <FlopToViral />
      <Formats />
    </section>
    {/* the simulation, a section of its own like the others (owner 2026-12-08: "move the simulation video and title
        into a separate section … rather than directly connected to hero"); the pill opens it */}
    <section id="clone" className={h.sim} aria-labelledby="attila-clone">
      <HeroFilm />
      <h2 id="attila-clone" className={cn(styles.h2, h.simH)}>
        {w.clone.title} <span className={styles.dim}>{w.clone.titleEnd}</span>
      </h2>
      <div className={h.hs} data-ink-half="">
        <PauseControl className={h.pzHero} />
        <div className={cn(h.stage, "fx-stage")} data-film-window="" role="img" aria-label={filmLabel()}>
          <div className={h.body} aria-hidden="true" />
          <div className="hf-view" aria-hidden="true">
            <div className="hf-win">
              <Side />
              <div className="hf-main hf-d" dangerouslySetInnerHTML={RESULT} />
            </div>
          </div>
        </div>
        {/* under 960 px the window is the test story: the result page, then the chat (hero/story.tsx) */}
        <div className={st.wrap}>
          <StoryPlayer />
          <Story />
        </div>
      </div>
    </section>
    </>
  );
}
