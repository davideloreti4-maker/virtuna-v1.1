"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { PHONE_BAND } from "@/components/shell/band";
import { useIsMobileHydrated } from "@/hooks/useIsMobile";
import type { VideoModel } from "@/lib/result/types";
import { withFrames } from "@/lib/result/with-frames";
import { cn } from "@/lib/utils";
import { AudiencePanel } from "./audience-panel";
import { CompactPlayer } from "./compact-player";
import { Curve } from "./curve";
import { EngagementPanel } from "./engagement-panel";
import { PHONE_COLUMN, PHONE_TOP_PX, PLOT_PX, ResultFrame, WIDE_LINE_FALLBACK, WideFrame, type Viewport } from "./first-block";
import { Hero } from "./hero";
import { LAND, useLanding } from "./landing";
import { PanelSwitch, panelId, tabId, type PanelId } from "./panel-switch";
import { Player } from "./player";
import { ScoreCard } from "./score-card";
import { useContentWidth } from "./use-content-width";
import { useFileFrames } from "./use-file-frames";
import { ViewerCount } from "./viewer-count";

const PANEL_VIEWS: Record<PanelId, (props: { model: VideoModel }) => React.ReactNode> = {
  audience: AudiencePanel,
  engagement: EngagementPanel,
};

/**
 * Where a score link stops the tabs: on a phone 12 under the pinned compact player (measured
 * 2026-12-07 at 390 wide: its bottom edge stood 181 below the top; 192 since the band's room above its
 * buttons, 2026-12-10; 207 since the column's top went from 9 to 24, 2026-12-11), on desktop 32 under the top.
 */
const TABS_SCROLL_MARGIN = "scroll-mt-[219px] md:scroll-mt-8";

/** The line the first card has scrolled past when it is gone under the header. */
const PIN_LINE_PX = PHONE_BAND + PHONE_TOP_PX;

/** True once the element has scrolled up under the header (the scroll container is <main>). */
function useScrolledPast(ref: React.RefObject<HTMLElement | null>): boolean {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setPast(!entry.isIntersecting && entry.boundingClientRect.top < PIN_LINE_PX);
      },
      { rootMargin: `-${PIN_LINE_PX}px 0px 0px 0px` },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return past;
}

interface Parts {
  model: VideoModel;
  tabs: React.ReactNode;
  panel: React.ReactNode;
  /** Open a tab below and bring it into view (the score's group links). */
  onOpen: (panel: PanelId) => void;
  /** Directly under the first block ("After posting"), from the screen. */
  after?: React.ReactNode;
}

/**
 * Phone (the mock's `simP0`, RUN branch): one column, 20px sides (`PHONE_COLUMN`). The first card (`Hero`); the score's
 * card 18 below, with the sentence inside it (owner 2026-12-07: "score leads, tabs explain"); the switch
 * 20 below; the panel 10 below. Once the first card has scrolled under the header the compact player is
 * pinned there.
 */
function PhoneResult({ model, tabs, panel, after, onOpen }: Parts) {
  const heroRef = useRef<HTMLDivElement>(null);
  const scrolled = useScrolledPast(heroRef);
  // Landing: what lies under the first card comes in after it (opacity only, see landing.tsx).
  const rest = useLanding() ? LAND.rest : undefined;
  return (
    <div className={PHONE_COLUMN}>
      <div ref={heroRef}>
        <Hero model={model} />
      </div>
      {/* 12 under the first card; no room at all while it shows nothing (it renders nothing until read). */}
      {after !== undefined && <div className={cn("mt-3 empty:hidden", rest)}>{after}</div>}
      <div className={cn("mt-[18px]", rest)}>
        <ScoreCard model={model} onOpen={onOpen} />
      </div>
      <div className={cn("mt-5", rest)}>{tabs}</div>
      <div className={cn("mt-2.5", rest)}>{panel}</div>
      {scrolled && (
        // Pinned right under the header band, 12px under the header like the first card was. The ground
        // behind it (the room above it, and 12px below it) hides the content scrolling under it, as a header
        // would: without the band below, the next card ran straight into its bottom edge and the two read as
        // one overlapping stack (owner 2026-12-12: "make them 2 separate panels").
        <div
          className="fixed inset-x-0 z-[var(--z-sticky)] bg-background px-5 pb-3"
          style={{ top: `calc(env(safe-area-inset-top) + ${PHONE_BAND}px)`, paddingTop: PHONE_TOP_PX }}
        >
          <CompactPlayer model={model} />
        </div>
      )}
    </div>
  );
}

/**
 * Wide window (`WideFrame`): the video large at the left with the count under it; at the right the
 * first card holds the score, the sentence and the breakdown (owner 2026-12-07: "score leads, tabs
 * explain"), then "After posting", the line's card (plot 104, as wide as the card's inside), the switch
 * and the panel.
 */
function DesktopResult({ model, tabs, panel, after, onOpen }: Parts) {
  const [lineCard, lineWidth] = useContentWidth<HTMLDivElement>(WIDE_LINE_FALLBACK);
  const landing = useLanding();
  // Landing: the line's card was there while waiting; its line draws, the rest of the column comes in.
  const rest = landing ? LAND.rest : undefined;
  return (
    <WideFrame
      tile={<Player model={model} size="desktop" />}
      under={<ViewerCount audience={model.audience} />}
      first={<ScoreCard model={model} onOpen={onOpen} bare />}
      firstClassName={rest}
      after={after}
      afterClassName={rest}
      lineCardRef={lineCard}
      line={<Curve model={model} width={lineWidth} height={PLOT_PX.wide} strip enter={landing} />}
      restClassName={rest}
      rest={
        <>
          {tabs}
          {panel}
        </>
      }
    />
  );
}

/**
 * The video result: phone or desktop, the panel switch, and the chosen panel. `after` (the screen's
 * "After posting") stands under the first block: the first card on a phone, the sentence's card on a
 * wide window.
 */
export function VideoResult({
  model: stored,
  after,
  viewport,
}: {
  model: VideoModel;
  after?: React.ReactNode;
  /** The page's measurement of the window; measured here when it is drawn on its own. */
  viewport?: Viewport;
}) {
  // A scene without a stored frame gets a still from the creator's own file (`useFileFrames`).
  const stills = useFileFrames(stored);
  const model = useMemo(() => withFrames(stored, stills.frames, stills.coming), [stored, stills.frames, stills.coming]);
  const measured = useIsMobileHydrated();
  const { isMobile, hydrated } = viewport ?? measured;
  const [selected, setSelected] = useState<PanelId>("audience");
  const idBase = useId();
  const tabsRef = useRef<HTMLDivElement>(null);
  // A score group's link: its tab, brought up under the header (and, on a phone, under the pinned
  // player). The scroll waits for the new panel to be drawn: measured against the old one, a short
  // panel (Engagement) ends the page early and the tabs stop short.
  const scrollPending = useRef(false);
  const scrollToTabs = () => {
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    tabsRef.current?.scrollIntoView?.({ block: "start", behavior: reduce ? "auto" : "smooth" });
  };
  useEffect(() => {
    if (!scrollPending.current) return;
    scrollPending.current = false;
    scrollToTabs();
  }, [selected]);

  if (!hydrated) return <ResultFrame />;

  const onOpen = (panel: PanelId) => {
    if (panel === selected) return scrollToTabs();
    scrollPending.current = true;
    setSelected(panel);
  };

  const View = PANEL_VIEWS[selected];
  const tabs = (
    <div ref={tabsRef} data-part="tabs-anchor" className={TABS_SCROLL_MARGIN}>
      <PanelSwitch value={selected} onChange={setSelected} idBase={idBase} />
    </div>
  );
  const panel = (
    // A Tab stop of its own: a panel without controls can still be reached and read.
    // A container too: a panel lays itself out for the width it gets, not for the window's.
    <div
      role="tabpanel"
      tabIndex={0}
      id={panelId(idBase)}
      aria-labelledby={tabId(idBase, selected)}
      data-result="panel"
      className="@container"
    >
      <View model={model} />
    </div>
  );

  return isMobile ? (
    <PhoneResult model={model} tabs={tabs} panel={panel} after={after} onOpen={onOpen} />
  ) : (
    <DesktopResult model={model} tabs={tabs} panel={panel} after={after} onOpen={onOpen} />
  );
}
