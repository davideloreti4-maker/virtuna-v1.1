import type { CSSProperties, ReactNode } from "react";

import { MavenLogo } from "@/components/brand/maven-logo";
import { cn } from "@/lib/utils";

import { NAMED_END, shareWord, tcode } from "./hero/film-script";
import { HeroFilm } from "./hero/hero-film";
import h from "./hero/hero.module.css";
import { PauseControl } from "./pause-control";
import { SAMPLE } from "./sample";
import { StartLink } from "./start-link";
import { WORDS } from "./words";

/* ── the app's own screen for the example account: the sidebar and Home ──
   Its words are the app's (what the window shows), not the page's; the film types and moves them. The film opens on
   the result, so the server's frame is the sidebar as it stands then ("My last video" in Recent) with Home hidden:
   the result arrives with the app's own entrance once the film engine runs, and Home comes round in the loop. */
const FIRST = SAMPLE.creator.name.split(" ")[0] ?? SAMPLE.creator.name;
const INITIALS = SAMPLE.creator.name
  .split(" ")
  .map((w) => w[0])
  .join("");
const APP = {
  greeting: `Good evening, ${FIRST}.`,
  placeholder: "Ask anything, or pick a skill",
  audience: `Audience: ${SAMPLE.creator.handle}`,
  newChat: "New chat",
  newChatKey: "⌘N",
  nav: [
    ["home", "Home"],
    ["compass", "Discover"],
    ["users", "Audience"],
    ["folder", "Library"],
    ["you", "You"],
    ["gift", "Earn"],
  ],
  recentLabel: "Recent",
  libraryLabel: "Library",
  /** the chat the film opens; it joins Recent when it is sent */
  title: "My last video",
  recent: [
    ["meal prep for busy students", "50m ago"],
    ["5 hooks to sell my meal plan", "51m ago"],
    ["Why my last video flopped", "53m ago"],
  ],
  skills: [
    ["pulse", "Simulate", "See how your audience reacts"],
    ["pen", "Hooks", "Write scroll-stopping openings"],
    ["doc", "Script", "Write a full script, timed"],
    ["loop", "Remix", "Rebuild a proven video"],
  ],
  more: "More skills",
} as const;

/** The app's line icons (page.js `I`), 24 x 24. */
const I = {
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  send: <path d="M12 19V5.5M6 11l6-6 6 6" />,
  close: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  chev: <path d="m9.5 6 6 6-6 6" />,
  pulse: <path d="M3.5 12h3.6l2.2-4.6 4.2 9.2 2.2-4.6h4.8" />,
  pen: (
    <>
      <path d="M15.8 5.2a2.2 2.2 0 0 1 3.1 3.1L8.6 18.6l-4.1 1 1-4.1z" />
      <path d="m14.2 6.8 3.1 3.1" />
    </>
  ),
  doc: (
    <>
      <path d="M7 3.5h7l4.5 4.5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z" />
      <path d="M9 12.5h6M9 16h4" />
    </>
  ),
  loop: (
    <>
      <path d="M16.5 3.5 20 7l-3.5 3.5" />
      <path d="M4 11.5V10a3 3 0 0 1 3-3h13" />
      <path d="M7.5 20.5 4 17l3.5-3.5" />
      <path d="M20 12.5V14a3 3 0 0 1-3 3H4" />
    </>
  ),
  compose: (
    <>
      <path d="M11 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V13" />
      <path d="M17.6 3.9a1.9 1.9 0 0 1 2.7 2.7l-7.8 7.8-3.4.8.8-3.4z" />
    </>
  ),
  panel: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <path d="M9.5 5v14" />
    </>
  ),
  home: <path d="M4.5 10.2 12 4.2l7.5 6V19a1 1 0 0 1-1 1h-4.3v-5.2H9.8V20H5.5a1 1 0 0 1-1-1z" />,
  compass: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m15.2 8.8-1.9 4.5-4.5 1.9 1.9-4.5z" />
    </>
  ),
  users: (
    <>
      <circle cx="9.5" cy="8.6" r="3.2" />
      <path d="M3.8 19c.6-3.1 2.9-4.9 5.7-4.9s5.1 1.8 5.7 4.9" />
      <path d="M15.3 5.7a3.1 3.1 0 0 1 0 5.8M17.4 14.4c1.5.6 2.5 2.1 2.8 4.6" />
    </>
  ),
  folder: <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />,
  you: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="10" r="3" />
      <path d="M6.8 18.1c1.2-1.9 3-2.9 5.2-2.9s4 1 5.2 2.9" />
    </>
  ),
  gift: (
    <>
      <rect x="4" y="8.5" width="16" height="4" rx="1" />
      <path d="M5.5 12.5V19a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-6.5M12 8.5V20" />
      <path d="M12 8.5c-1-2.8-4.6-3.6-4.9-1.6-.2 1.3 2 1.6 4.9 1.6zm0 0c1-2.8 4.6-3.6 4.9-1.6.2 1.3-2 1.6-4.9 1.6z" />
    </>
  ),
} satisfies Record<string, ReactNode>;

function Ic({ g, sw = 1.75 }: { g: keyof typeof I; sw?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {I[g]}
    </svg>
  );
}

const at = (i: number) => ({ "--i": i }) as CSSProperties;

/* Without scripts the film never runs and the window would stay empty: Home at rest instead, the sidebar lit on Home
   (the window's frame before the film opened on the result), for no-JS visitors and link previews. The window's
   names are global (.fx-stage and the prototype's), so a plain style reaches them; --fx-pick is hero.module.css's. */
const NO_SCRIPT = [
  ".fx-stage .fx-a{visibility:visible!important}",
  ".fx-stage .fx-a .fx-in{opacity:1!important;transform:none!important}",
  ".fx-stage .hf-nh{background:var(--fx-pick)!important;color:var(--fx-ink)!important}",
  ".fx-stage .hf-rn{height:0!important;opacity:0!important}",
].join("");

/** The window's sidebar (page.js `side()`): the lockup, New chat, the six places, Recent, the account. Wide only. */
function Side() {
  return (
    <aside className="hf-side">
      <div className="hf-brand">
        <MavenLogo size={16} />
        <Ic g="panel" sw={1.6} />
      </div>
      <div className="hf-nc">
        <Ic g="compose" sw={1.9} />
        <b>{APP.newChat}</b>
        <kbd>{APP.newChatKey}</kbd>
      </div>
      <ul className="hf-nav">
        {APP.nav.map(([g, n], k) => (
          <li key={n} className={k === 0 ? "hf-nh" : undefined}>
            <Ic g={g} sw={1.7} />
            <span>{n}</span>
          </li>
        ))}
      </ul>
      <p className="hf-rl">{APP.recentLabel}</p>
      <ul className="hf-rec">
        <li className="hf-rn">
          <span>{APP.title}</span>
        </li>
        {APP.recent.map(([t]) => (
          <li key={t}>
            <span>{t}</span>
          </li>
        ))}
      </ul>
      <div className="hf-me">
        <i>{INITIALS}</i>
        <b>{SAMPLE.creator.name}</b>
      </div>
    </aside>
  );
}

/** Home (page.js `homeHtml()`): the greeting, the field, the four skills. Hidden until the loop comes round to it. */
function Home() {
  return (
    <div className="fx-scene fx-a" data-st="pre">
      <div className="fx-fit">
        <span className="fx-me fx-in" style={at(0)}>
          {INITIALS}
        </span>
        <p className="fx-hi fx-in" style={at(0)}>
          {APP.greeting}
        </p>
        <div className="fx-field fx-in" style={at(1)}>
          <span className="fx-fsh" />
          <span className="fx-ftop" />
          <span className="fx-pick">
            <span>{APP.skills[0][1]}</span>
            <span>
              <Ic g="close" sw={2.4} />
            </span>
          </span>
          <div className="fx-fin">
            <div className="fx-text">
              <span className="fx-ph">{APP.placeholder}</span>
              <span className="fx-typed">{SAMPLE.film.typed}</span>
              <span className="fx-cover" />
            </div>
            <div className="fx-row">
              <span className="fx-plus">
                <Ic g="plus" sw={2} />
              </span>
              <span className="fx-aud">
                {APP.audience}
                <Ic g="chev" sw={2.2} />
              </span>
              <span className="fx-send">
                <Ic g="send" sw={2.3} />
                <span>
                  <Ic g="send" sw={2.3} />
                </span>
              </span>
            </div>
          </div>
        </div>
        <ul className="fx-skills">
          {APP.skills.map(([g, n, l], k) => (
            <li key={n} className="fx-in" style={at(2 + k)}>
              <div className={k === 0 ? "fx-skill fx-hot" : "fx-skill"}>
                <span className="fx-ic">
                  <Ic g={g} />
                  <span>
                    <Ic g={g} />
                  </span>
                </span>
                <b>{n}</b>
                <span>{l}</span>
              </div>
            </li>
          ))}
        </ul>
        <div className="fx-more">
          <span className="fx-in" style={{ ...at(6), display: "block" }}>
            {APP.more}
          </span>
        </div>
        <div className="fx-recent">
          <div>
            <div className="fx-rh">
              <b>{APP.recentLabel}</b>
              <span>{APP.libraryLabel}</span>
            </div>
            <ul>
              {APP.recent.map(([t, w]) => (
                <li key={t}>
                  <b>{t}</b>
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The window's description for screen readers: what the film shows, from the example account's numbers. */
function filmLabel() {
  const end = Math.round((SAMPLE.curve.at(-1) ?? 0) * 1000);
  const early = shareWord(1 - (SAMPLE.curve[NAMED_END] ?? 0)).toLowerCase();
  const scores = SAMPLE.hooks.slice(0, 3).map((x) => x.score);
  return (
    `Attila at work on an example account’s last video: ${end} of 1,000 simulated viewers watched to the end and ` +
    `${early} left by ${tcode(NAMED_END)}. The Brain panel lights up at 0:07, the Audience panel shows who left, and in ` +
    `the chat Attila scores three new openings: ${scores.slice(0, -1).join(", ")} and ${scores.at(-1)}.`
  );
}

/**
 * The hero: the headline, the line under it, the action (no line above the headline, none under the button), then
 * the app's window as plain HTML (its sidebar and Home), so the first screen paints before any script.
 *
 * `HeroFilm` (client) moves it: `[data-film-window]` is the stage (page.js `.fx-stage`); inside it `.hf-view > .hf-win`
 * is the window the film engine scales and fills (page.js `WIN`), `.hf-main` holds the scenes, `.fx-a` is Home with the
 * prototype's class names (`.fx-typed`, `.fx-cover`, `.fx-fit`, …). The engine sets `hf-d` / `hf-p` and writes the
 * result and chat scenes itself; `.hs-tilt` is the tilt's frame; `[data-ink-half]` aligns the ink half. The pause
 * control (keyboard only) sits beside the window, after the button in the tab order; the film obeys it (hero-film.tsx).
 */
export function Hero() {
  return (
    <section className={h.hero} aria-labelledby="attila-hero">
      <HeroFilm />
      <noscript>
        <style>{NO_SCRIPT}</style>
      </noscript>
      <h1 id="attila-hero" className={h.h1}>
        {WORDS.hero.title}
      </h1>
      <p className={h.sub}>{WORDS.hero.sub}</p>
      <div className={h.go}>
        <StartLink variant="ink" />
      </div>
      <div className={h.hs} data-ink-half="">
        <PauseControl className={h.pzHero} />
        <div className={cn(h.tilt, "hs-tilt")}>
          <div className={cn(h.stage, "fx-stage")} data-film-window="" role="img" aria-label={filmLabel()}>
            <div className={h.body} aria-hidden="true" />
            <div className="hf-view" aria-hidden="true">
              <div className="hf-win hf-new">
                <Side />
                <div className="hf-main">
                  <Home />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
