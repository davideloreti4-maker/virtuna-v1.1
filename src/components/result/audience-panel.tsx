"use client";

import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { audienceLayoutFor, type AudienceLayout } from "@/lib/result/audience-layout";
import { sceneEndShareAt } from "@/lib/result/curve";
import { timecode } from "@/lib/result/format";
import { groupSections, groupsAt, groupWord } from "@/lib/result/group-state";
import { ringDots, wedgeLooks, wedgesOf } from "@/lib/result/ring-layout";
import type { GroupRow, GroupStatus, VideoModel } from "@/lib/result/types";
import { cn } from "@/lib/utils";
import { AudienceRing } from "./audience-ring";
import { usePlayhead } from "./playhead";
import { STAGE } from "./stage";
import { WatchTimeCard } from "./watch-numbers";

/**
 * The Audience panel (spec §5 "Audience"; the mock's `lens`, RUN branches, with `rrows`), the result's
 * first tab (owner 2026-12-07). The ring of the ten groups with the share still watching in its centre
 * and a legend under it (stayed and left, with their shares), then the groups as rows under "Left"
 * (earliest first), "Stayed" ("Watching" while the playhead moves) and "Not in this run". A row has
 * its dot, its name, how far into the clip the group watched (a thin meter) and when it left.
 * Everything is counted by weight; a row carries no percentage and no count.
 *
 * Coral, the app's one accent (owner 2026-12-07), marks the viewers who have gone: in the ring, the
 * legend, the rows' dots, meters and words; strongest for the groups that left in the scene the
 * sentence names, the scene the line and the strip mark in coral too. Ink is who stays.
 *
 * Stacked (the phone, and any column too narrow for both): the ring in its card (inner radius 74,
 * outer 158) with the legend under it, the rows in a card under that, the caption under them. Side by side (the desktop
 * column): the ring (56 / 124) and the rows, 1 : 1.15, 16 apart; the caption closes the rows'
 * card. Which one, and how large the ring is drawn, follows the panel's own width
 * (`audienceLayoutFor`), so a tablet or a narrow window never cuts the ring off.
 */

const PHONE_RING = { r1: 74, R: 158 } as const;
const DESKTOP_RING = { r1: 56, R: 124 } as const;
/** The app's phone / desktop line (`useIsMobile`). */
const DESKTOP_MIN = 768;

/**
 * The layout for the panel's width, measured before the first paint and followed as it changes.
 * Until a width is known (and where none can be measured) the window decides, as the page does.
 */
function usePanelLayout(): [React.RefObject<HTMLDivElement | null>, AudienceLayout] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [windowIsPhone] = useState(() => typeof window === "undefined" || window.innerWidth < DESKTOP_MIN);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setWidth(el.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const layout = useMemo(
    () => (width == null ? { stacked: windowIsPhone, ringScale: 1 } : audienceLayoutFor(width)),
    [width, windowIsPhone],
  );
  return [ref, layout];
}

/** The centre of the ring: the share still watching. Drawn in SVG, where its sizes are the mock's. */
const RingCentre = memo(function RingCentre({ value, label, box }: { value: number; label: string; box: number }) {
  const h = box / 2;
  return (
    <svg
      data-ring-centre=""
      width={box}
      height={box}
      viewBox={`${-h} ${-h} ${box} ${box}`}
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-visible"
    >
      <text y={-1} textAnchor="middle" fontSize={42} letterSpacing="-0.05em" className="fill-foreground font-bold tabular-nums">
        {value}
        <tspan dx={1} fontSize={20} fontWeight={560} letterSpacing="-0.02em" className="fill-foreground-muted">
          %
        </tspan>
      </text>
      <text y={31} textAnchor="middle" fontSize={13} className="fill-foreground-secondary font-[430] tabular-nums">
        {label}
      </text>
    </svg>
  );
});

type RowLook = GroupStatus | "named";

interface RowItem {
  group: string;
  name: string;
  word: string;
  look: RowLook;
  heavy: boolean;
  /** How far into the clip the group watched (its last viewer's exit, or the playhead), 0 to 1, in hundredths. */
  watched: number;
}

function rowItem(row: GroupRow, t: number, clipS: number): RowItem {
  // A group with no viewer in the run has the status "absent" (`groupsAt`).
  const look: RowLook = row.status === "left" && row.named ? "named" : row.status;
  const until = Math.min(t, row.leftBy ?? clipS);
  const watched = !row.present || clipS <= 0 ? 0 : Math.round((until / clipS) * 100) / 100;
  return { group: row.group, name: row.name, word: groupWord(row, t, clipS), look, heavy: row.heavy, watched };
}

/** Gone: the rows whose meter the Audience panel paints coral. A group only partly gone ("Some left")
 *  keeps an ink meter: its meter runs to the end with the viewers who stayed. */
const GONE_LOOKS: ReadonlySet<RowLook> = new Set(["left", "named"]);

/** A row's dot: ink while watching, half ink half coral while leaving, coral once gone (stronger
 *  for the scene the sentence names), an outline when the group is not in the run. */
const DOT: Record<RowLook, string> = {
  watching: "bg-foreground",
  leaving: "bg-[linear-gradient(90deg,var(--color-foreground)_50%,var(--color-below)_50%)]",
  left: "bg-below opacity-60",
  named: "bg-below",
  absent: "shadow-[inset_0_0_0_1.2px_color-mix(in_srgb,var(--color-foreground)_35%,transparent)]",
};

const WORD: Record<RowLook, string> = {
  watching: "text-foreground",
  leaving: "text-foreground",
  left: "text-below-text",
  named: "text-below-text",
  absent: "text-foreground-muted",
};

interface Section {
  heading: string;
  /** Quiet: the groups that are not in the run. */
  quiet?: boolean;
  rows: RowItem[];
}

/**
 * How far a group watched: a thin track the clip's length under its name, filled to where its last
 * viewer left (or to the playhead while the video plays): ink for a group still there, coral for one
 * that has gone (coral). Decorative: the row's words say when they left.
 */
function Watched({ row }: { row: RowItem }) {
  return (
    <span aria-hidden="true" data-part="watched" className="mt-1 block h-[3px] overflow-hidden rounded-full bg-track">
      <span
        data-fill
        className={cn(
          "block h-full rounded-full motion-safe:transition-[width] motion-safe:duration-300",
          GONE_LOOKS.has(row.look) ? "bg-below" : "bg-foreground/45",
        )}
        style={{ width: `${row.watched * 100}%` }}
      />
    </span>
  );
}

/** The rows, phone or desktop. Renders again only when a row's words, look or watched length change. */
const GroupList = memo(
  function GroupList({ sections, phone }: { sections: Section[]; sig: string; phone: boolean }) {
    const idBase = useId();
    return (
      <>
        {sections.map((section, s) => {
          const headingId = `${idBase}-${s}`;
          return (
            <div key={section.heading} data-section={section.heading}>
              <h3
                id={headingId}
                className={cn(
                  "flex items-center gap-1.5 text-label font-[560]",
                  section.quiet ? "text-foreground-muted" : "text-foreground-secondary",
                  phone ? "pb-1.5 pt-4" : cn("pb-1", s === 0 ? "pt-0" : "pt-3"),
                )}
              >
                {section.heading}
              </h3>
              <ul aria-labelledby={headingId} className={phone ? "divide-y divide-border" : undefined}>
                {section.rows.map((row) => (
                  <li
                    key={row.group}
                    data-group={row.group}
                    data-look={row.look}
                    className={cn("flex items-center", phone ? "h-12 gap-3" : "h-[34px] gap-2.5")}
                  >
                    <span className={cn("flex shrink-0 items-center justify-center", phone ? "size-[9px]" : "size-2")}>
                      <span
                        data-dot={row.heavy ? "heavy" : "light"}
                        className={cn("size-full rounded-full", DOT[row.look], !row.heavy && "scale-[0.55]")}
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        data-name=""
                        className={cn(
                          "block truncate",
                          row.look === "absent" ? "text-foreground-muted" : "text-foreground",
                          phone ? "text-ui font-[560] leading-5" : "text-meta font-[430] leading-4",
                        )}
                      >
                        {row.name}
                      </span>
                      {row.look !== "absent" && <Watched row={row} />}
                    </span>
                    {/* A group not in the run: its heading says so; its row says nothing more. */}
                    {row.look !== "absent" && (
                      <span
                        data-word=""
                        className={cn(
                          "shrink-0 whitespace-nowrap pl-1 text-right text-meta font-[560] tabular-nums",
                          WORD[row.look],
                        )}
                      >
                        {row.word}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </>
    );
  },
  (prev, next) => prev.sig === next.sig && prev.phone === next.phone,
);

/**
 * Under the ring: who it shows, in its own colours. Stayed (ink) and left (coral) with their shares
 * of the audience, at the playhead while the video plays ("watching", "gone"); an outline for the
 * groups that are not in the run, when there are any.
 */
function RingLegend({ stayed, playing, absent }: { stayed: number; playing: boolean; absent: boolean }) {
  const gone = 100 - stayed;
  return (
    <p data-result="ring-legend" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-meta tabular-nums">
      <span className="flex items-center gap-1.5 text-foreground">
        <i aria-hidden="true" className="block size-2 rounded-full bg-foreground" />
        <span className="font-[560]">{stayed}%</span>
        <span className="text-foreground-secondary">{playing ? "watching" : "stayed"}</span>
      </span>
      <span className="flex items-center gap-1.5">
        <i aria-hidden="true" className="block size-2 rounded-full bg-below" />
        <span className="font-[560] text-below-text">{gone}%</span>
        <span className="text-foreground-secondary">{playing ? "gone" : "left"}</span>
      </span>
      {absent && (
        <span className="flex items-center gap-1.5 text-foreground-muted">
          <i aria-hidden="true" className="block size-2 rounded-full shadow-[inset_0_0_0_1.2px_currentColor]" />
          not in this run
        </span>
      )}
    </p>
  );
}

/**
 * Most runs have one viewer per group; some have a group twice or three times and another missing.
 * From engine 3.29.0 each viewer stands for a cohort of 100 people like them.
 */
const captionOf = ({ viewers, grouped }: VideoModel["audience"]) =>
  grouped
    ? "Each simulated viewer stands for 100 people like them."
    : new Set(viewers.map((v) => v.group)).size === viewers.length
      ? "One simulated viewer per group."
      : "One to three simulated viewers per group.";

export function AudiencePanel({ model }: { model: VideoModel }) {
  const { audience, verdict, clipS, headline } = model;
  const { t } = usePlayhead();
  const [panelRef, { stacked: phone, ringScale }] = usePanelLayout();
  const atEnd = t >= clipS;

  // The ring's layout depends on the groups' weights only: once per run and size.
  const layout = useMemo(
    () => ringDots(wedgesOf(groupsAt(audience, verdict, clipS)), phone ? PHONE_RING : DESKTOP_RING),
    [audience, verdict, clipS, phone],
  );

  // Every frame while playing: ten rows, cheap. What they feed renders only on a change.
  const groups = groupsAt(audience, verdict, t);
  const looks = wedgeLooks(groups, layout);

  const { left, stayed, absent } = groupSections(groups);
  const item = (row: GroupRow) => rowItem(row, t, clipS);
  const sections: Section[] = [];
  if (left.length) sections.push({ heading: "Left", rows: left.map(item) });
  if (stayed.length) sections.push({ heading: atEnd ? "Stayed" : "Watching", rows: stayed.map(item) });
  // The groups that are not in the run close the list, under a quiet heading of their own.
  if (absent.length) sections.push({ heading: "Not in this run", quiet: true, rows: absent.map(item) });
  const sig = sections
    .map((s) => `${s.heading}:${s.rows.map((r) => `${r.group}=${r.look}/${r.word}/${r.watched}`).join(",")}`)
    .join("|");

  const at = sceneEndShareAt(audience, t);
  const share = atEnd ? { pct: headline.value, label: "stayed" } : { pct: at.pct, label: `watching · ${timecode(at.at)}` };
  // The legend says what the ring and the rows show at this moment: at rest the headline, while
  // playing the weight still watching now (the centre's stored scene-end share carries its own time).
  const total = groups.reduce((sum, g) => sum + g.weight, 0);
  const watchingNow = total > 0 ? Math.round((groups.reduce((sum, g) => sum + g.weight * g.lit, 0) / total) * 100) : 100;
  const legendShare = atEnd ? headline.value : watchingNow;

  const ring = (
    <div
      data-result="ring"
      className="relative shrink-0"
      style={{
        width: layout.size,
        height: layout.size,
        transform: ringScale < 1 ? `scale(${ringScale})` : undefined,
      }}
    >
      <AudienceRing layout={layout} looks={looks} tone="coral" />
      <RingCentre value={share.pct} label={share.label} box={2 * (phone ? PHONE_RING.r1 : DESKTOP_RING.r1) - 28} />
    </div>
  );

  const legend = <RingLegend stayed={legendShare} playing={!atEnd} absent={absent.length > 0} />;

  // Watch time first (TikTok Studio's numbers, owner 2026-12-07), then who left.
  const withWatchTime = (body: React.ReactNode) => (
    <div className="flex flex-col gap-2.5 md:gap-4">
      <WatchTimeCard model={model} />
      {body}
    </div>
  );

  if (phone) {
    return withWatchTime(
      <div ref={panelRef} data-result="audience" className="flex flex-col gap-2.5">
        <Card
          data-result="audience-ring"
          className={cn("flex flex-col items-center justify-center gap-3 overflow-hidden px-0 pb-5 pt-4", STAGE)}
        >
          {ring}
          {legend}
        </Card>
        <Card data-result="audience-rows" className="px-5 pb-2 pt-0">
          <GroupList sections={sections} sig={sig} phone />
        </Card>
        <p data-result="audience-caption" className="px-1 text-label font-[430] text-foreground-secondary">
          {captionOf(audience)}
        </p>
      </div>,
    );
  }

  return withWatchTime(
    <div ref={panelRef} data-result="audience" className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-4">
      <Card
        data-result="audience-ring"
        className={cn("flex min-h-[372px] flex-col items-center justify-center gap-4 overflow-hidden px-2 py-5", STAGE)}
      >
        {ring}
        {legend}
      </Card>
      <Card data-result="audience-rows" className="flex flex-col px-6 pb-[18px] pt-5">
        <GroupList sections={sections} sig={sig} phone={false} />
        <p data-result="audience-caption" className="mt-auto pt-3 text-label font-[430] text-foreground-secondary">
          {captionOf(audience)}
        </p>
      </Card>
    </div>,
  );
}
