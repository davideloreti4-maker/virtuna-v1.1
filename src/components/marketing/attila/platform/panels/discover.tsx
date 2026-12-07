import Image from "next/image";

import { ChevronDownIcon, FilterIcon, UpMark } from "@/components/discover-next/discover-icons";
import { SearchIcon } from "@/components/library-next/library-icons";
import { cn } from "@/lib/utils";

import { type Proven, provenPic, SAMPLE } from "../../sample";
import app from "../app.module.css";
import { NAME, timesLabel, viewsLabel } from "../panel-kit";

/** Discover's own words (lib/discover-next/discover-words.ts): its three places, what the field searches on Outliers,
    the niche's name as the filter writes it (niches.ts), the order, the filter's Clear. */
export const DISCOVER = {
  title: "Discover",
  tabs: ["Outliers", "Collections", "Watchlist"],
  search: "Search outliers or a @handle",
  filter: "Filter",
  order: "Most viewed",
  niche: "Food",
  clear: "Clear",
  /** the line over a filtered grid: "Food · 8 videos" (discover-words.ts `filterLine`) */
  count: (names: readonly string[], n: number) => [...names, `${n.toLocaleString("en-US")} ${n === 1 ? "video" : "videos"}`].join(" · "),
} as const;

/**
 * A proven video as Discover's card draws it (discover-next/video-card.tsx): the cover, 2 by 3, the multiple at its top
 * left ("▲ 27×"), and at its foot the line said in it, two lines at most, over "@handle · 1.2M". No button on it: in
 * the app the card opens the video's page.
 */
export function VideoCard({ video, sizes }: { video: Proven; sizes: string }) {
  return (
    <span className="ax-vc">
      <Image src={provenPic(video.img)} alt="" fill sizes={sizes} />
      <i aria-hidden="true" />
      <span className="ax-badge">
        <UpMark />
        {timesLabel(video.times)}
      </span>
      <span className="ax-vf">
        <b>{video.title}</b>
        <span>
          <span>{video.by}</span>
          <span>{` · ${viewsLabel(video.views)}`}</span>
        </span>
      </span>
    </span>
  );
}

/**
 * What's blowing up in her niche: the app's Discover, on Outliers, filtered to her niche (discover-screen.tsx,
 * videos-panel.tsx). As in the app the page is still: the heading, the three places, the field, the line that counts
 * the grid, and the grid, as many columns as its own width takes (two, three from 560, four from 740). What does not
 * fit the frame is further down the page.
 */
export function DiscoverPanel() {
  const videos = SAMPLE.proven;
  return (
    <div className={cn(app.app, "ax-screen")} role="group" aria-label={`Discover in the app: proven videos in ${NAME}’s niche`}>
      <div className="ax-disc">
        <p className="ax-h1">{DISCOVER.title}</p>
        <div className="ax-tabs">
          {DISCOVER.tabs.map((tab, i) => (
            <span key={tab} className={i === 0 ? "on" : undefined}>
              {tab}
            </span>
          ))}
        </div>
        <div className="ax-find">
          <div className="ax-search">
            <SearchIcon size={17} aria-hidden />
            <span>{DISCOVER.search}</span>
            <i aria-hidden="true">
              <FilterIcon size={19} aria-hidden />
            </i>
          </div>
          <div className="ax-tools" aria-hidden="true">
            <span className="ax-chip">
              <FilterIcon size={17} aria-hidden />
              {DISCOVER.filter}
            </span>
            <span className="ax-chip">
              {DISCOVER.order}
              <ChevronDownIcon size={16} aria-hidden />
            </span>
          </div>
        </div>
        <div className="ax-count">
          <b>{DISCOVER.count([DISCOVER.niche], videos.length)}</b>
          <span>{DISCOVER.clear}</span>
          <em>{DISCOVER.order}</em>
        </div>
        <div className="ax-gridbox">
          <ul className="ax-grid">
            {videos.map((video) => (
              <li key={video.img}>
                <VideoCard video={video} sizes="(min-width: 1024px) 208px, 46vw" />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
