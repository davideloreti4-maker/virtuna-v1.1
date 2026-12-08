"use client";

import { useEffect } from "react";

import { SearchIcon } from "@/components/library-next/library-icons";
import { FilterIcon, UpMark } from "@/components/discover-next/discover-icons";
import { BackIcon, ComposeIcon, MenuIcon } from "@/components/shell/icons";
import { BookmarkIcon, ExternalIcon } from "@/components/thread-next/answer-icons";
import { LoopIcon } from "@/components/thread-next/field-icons";

import st from "../hero/story.module.css";
import { Field, RemixCard, Said } from "../platform/panels/chat";
import { timesLabel, viewsLabel } from "../platform/panel-kit";
import { provenPic, SAMPLE, type Proven } from "../sample";
import s from "./steal.module.css";
import { BRIEF, SCORE } from "./steal-script";

/** The app's own words on these screens (lib/discover-next/discover-words.ts, thread-next/remix-answer.tsx). */
export const APP = {
  discover: "Discover",
  tabs: ["Outliers", "Collections", "Watchlist"],
  search: "Search outliers or a @handle",
  video: "Video",
  their: "their average",
  test: "Test on my viewers",
  remix: "Remix this",
  sheet: "What do you want to make from this?",
  go: "Remix",
} as const;

/** The four videos in Discover's first two rows; she taps the last one, the video the remix card is made from. */
const byImg = (img: string) => SAMPLE.proven.find((p) => p.img === img)!;
export const GRID: readonly Proven[] = [byImg("c2"), byImg("c8"), byImg("c11"), SAMPLE.proven[0]!];
const PICKED = SAMPLE.proven[0]!;
/** Her first turn in the chat the remix opens: the video's link, as a TikTok link reads (video-next.tsx hands it on). */
export const LINK = `https://www.tiktok.com/${SAMPLE.proven[0]!.by}/video/7441093355829`;
/** The chat's title, as the app names a remix chat: its card's headline. */
const TITLE = SAMPLE.remix.hook;

/** A proven video as Discover's grid draws it (discover-next/video-card.tsx): the cover, the shade, "▲ 34×", the
    line in two lines, "@handle · 2.3M". */
function Card({ v, picked = false }: { v: Proven; picked?: boolean }) {
  return (
    <span className={s.card} data-steal-card={picked ? "" : undefined}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small cover in a drawn window; lazy, low priority */}
      <img src={provenPic(v.img)} alt="" loading="lazy" decoding="async" fetchPriority="low" />
      <i className={s.shade} />
      <span className={s.badge}>
        <UpMark />
        {timesLabel(v.times)}
      </span>
      <span className={s.foot}>
        <b>{v.title}</b>
        <span>
          <span className={s.by}>{v.by}</span> · {viewsLabel(v.views)}
        </span>
      </span>
    </span>
  );
}

/**
 * The window's four screens, drawn in the browser only once the window comes near (steal-player.tsx): nobody sees them
 * at first paint. Every one is the app's own: Discover, the video's page with its sheet, then the chat the remix opens,
 * with the remix card (the tour's own part, platform/panels/chat.tsx). The engine (steal-engine.ts) moves them.
 * `onReady` tells the player they are in the page.
 */
export default function StealScreens({ onReady }: { onReady?: () => void }) {
  useEffect(() => {
    onReady?.();
  }, [onReady]);
  return (
    <div className={s.fade} data-sx="all">
      {/* Discover, Outliers */}
      <div className={s.screen} data-sx="disc">
        <div className={s.scroll} data-sx="grid">
          <div className={s.dhead}>
            <span className={st.btn}>
              <MenuIcon aria-hidden />
            </span>
            <b>{APP.discover}</b>
          </div>
          <div className={s.tabs}>
            {APP.tabs.map((tab, i) => (
              <span key={tab} data-on={i === 0 ? "" : undefined}>
                {tab}
              </span>
            ))}
          </div>
          <div className={s.search}>
            <SearchIcon aria-hidden />
            <span>{APP.search}</span>
            <FilterIcon aria-hidden />
          </div>
          <div className={s.grid}>
            {GRID.map((v) => (
              <Card key={v.img} v={v} picked={v === PICKED} />
            ))}
          </div>
        </div>
      </div>

      {/* the video's page, pushed over Discover */}
      <div className={s.screen} data-sx="video">
        <div className={st.band}>
          <span className={st.btn}>
            <BackIcon aria-hidden />
          </span>
          <span className={st.title}>
            <b>{APP.video}</b>
          </span>
          <span />
        </div>
        <div className={s.vpage} data-sx="vscroll">
          <div className={s.cover}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the page's cover in a drawn window */}
            <img src={provenPic(PICKED.img)} alt="" loading="lazy" decoding="async" fetchPriority="low" />
            <i className={s.shade} />
            <span className={s.cbtns}>
              <span>
                <BookmarkIcon aria-hidden />
              </span>
              <span>
                <ExternalIcon aria-hidden />
              </span>
            </span>
            <span className={s.cwords}>
              <span className={s.times}>
                <UpMark />
                {`${timesLabel(PICKED.times)} ${APP.their}`}
              </span>
              <b>{PICKED.title}</b>
              <span>{`${PICKED.by} · ${viewsLabel(PICKED.views)} views`}</span>
            </span>
          </div>
        </div>
        <div className={s.dock}>
          <span className={s.primary}>{APP.test}</span>
          <span className={s.second} data-sx="remix">
            <LoopIcon aria-hidden />
            {APP.remix}
          </span>
        </div>
      </div>

      {/* the sheet over the video's page */}
      <i className={s.scrim} data-sx="scrim" />
      <div className={s.sheet} data-sx="sheet">
        <i className={s.grab} />
        <p className={s.ask}>{APP.sheet}</p>
        <p className={s.field}>
          <span data-sx="typed">{BRIEF}</span>
          <i data-sx="caret" />
        </p>
        <span className={s.primary} data-sx="go">
          {APP.go}
        </span>
      </div>

      {/* the new chat the remix opens: her link, then the remix card */}
      <div className={s.screen} data-sx="chat">
        <div className={s.zoom} data-sx="zoom">
          <div className={st.band}>
            <span className={st.btn}>
              <MenuIcon aria-hidden />
            </span>
            <span className={st.title} data-sx="title">
              <b>{TITLE}</b>
            </span>
            <span className={st.btn}>
              <ComposeIcon aria-hidden />
            </span>
          </div>
          <div className="ax-thread">
            <div className="ax-view">
              <div className="ax-col" data-sx="col">
                <div data-sx="link">
                  <Said>{LINK}</Said>
                </div>
                <div className="ax-turn" data-sx="card">
                  <RemixCard hook={SCORE} />
                </div>
              </div>
            </div>
            <Field />
          </div>
        </div>
      </div>
    </div>
  );
}

