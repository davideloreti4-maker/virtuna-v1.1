import * as React from "react";

import { PlatformLogo, platformIdOf } from "@/components/brand/platform-logo";
import type { AccountStats } from "@/hooks/queries/use-account-stats";
import { formatCount } from "@/lib/account-metrics/account-metrics";
import { cn } from "@/lib/utils";

/**
 * Home's stats line (plan 2026-12-11-home-stats-line, Part A): the current account's followers, avg views and
 * engagement under the greeting, in three variants behind `?stats=a|b|c` for the owner to pick from (nothing shows
 * without the param). Monochrome, type through the role tokens only.
 *
 *   a  one quiet line: `@handle · 12.4K followers · 38K avg views · 6.1% engagement`
 *   b  three figures in a row, each number over its label, hairlines between
 *   c  the handle with its platform mark, then the figures as quiet pills
 *
 * Every variant is one row that never wraps (a and c clip at one line's height; a figure that does not fit is not
 * drawn rather than pushed onto a second line, so the phone's Home, one screen that does not scroll, never grows by
 * more than the row). A null figure is left out. YouTube counts subscribers.
 */

export type HomeStatsVariant = "a" | "b" | "c";

/** `?stats=` as a variant; anything else (absent, empty, unknown) is none: no line. */
export function statsVariantOf(value: string | null | undefined): HomeStatsVariant | null {
  return value === "a" || value === "b" || value === "c" ? value : null;
}

export interface StatFigure {
  key: "followers" | "avgViews" | "engagement";
  /** "12.4K", "38K", "6.1%". */
  value: string;
  /** Under the number (b): "Followers". */
  label: string;
  /** After the number in a line (a, c): "followers". */
  word: string;
}

const known = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);

/** 0.0613 → "6.1%", 0.05 → "5%". */
export function formatShare(share: number): string {
  return `${Math.round(share * 1000) / 10}%`;
}

/** The figures the line shows, in order, the null ones left out. */
export function statFigures(stats: AccountStats): StatFigure[] {
  const youtube = stats.platform === "youtube";
  const figures: StatFigure[] = [];
  if (known(stats.followers)) {
    figures.push({
      key: "followers",
      value: formatCount(stats.followers),
      label: youtube ? "Subscribers" : "Followers",
      word: youtube ? "subscribers" : "followers",
    });
  }
  if (known(stats.avgViews)) figures.push({ key: "avgViews", value: formatCount(stats.avgViews), label: "Avg views", word: "avg views" });
  if (known(stats.engagement)) figures.push({ key: "engagement", value: formatShare(stats.engagement), label: "Engagement", word: "engagement" });
  return figures;
}

/** A one-line row that clips what wraps: the items that do not fit on the first line are not drawn. */
const ONE_ROW = "flex flex-wrap justify-center overflow-hidden";

export function HomeStats({
  stats,
  variant,
  className,
}: {
  stats: AccountStats | null | undefined;
  variant: HomeStatsVariant | null;
  className?: string;
}): React.JSX.Element | null {
  if (!stats || !variant) return null;
  const figures = statFigures(stats);
  if (figures.length === 0) return null;
  const handle = `@${stats.handle}`;

  if (variant === "a") {
    // Read in order (the sr-only sentence); drawn right to left, the handle last in the DOM, so on a narrow phone it
    // is the part that wraps away and the figures stay (the picture above already says whose they are).
    const parts = [handle, ...figures.map((f) => `${f.value} ${f.word}`)];
    return (
      <p data-part="stats" data-variant="a" className={cn("text-center text-meta text-foreground-secondary", className)}>
        <span className="sr-only">{parts.join(", ")}</span>
        <span aria-hidden className={cn(ONE_ROW, "h-[18px] flex-row-reverse")}>
          {parts
            .map((part, i) => (
              <span key={i} data-stat-part={i === 0 ? "handle" : figures[i - 1]!.key} className="whitespace-nowrap">
                {part}
                {i < parts.length - 1 && <span className="px-1.5">·</span>}
              </span>
            ))
            .reverse()}
        </span>
      </p>
    );
  }

  if (variant === "b") {
    // Each figure a term (the label) and its value (the number), the number drawn on top.
    return (
      <dl data-part="stats" data-variant="b" className={cn("flex justify-center divide-x divide-border", className)}>
        {figures.map((f) => (
          <div key={f.key} data-stat={f.key} className="flex flex-col-reverse items-center px-4">
            <dt className="text-meta text-foreground-muted">{f.label}</dt>
            <dd className="text-ui font-medium text-foreground tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>
    );
  }

  // c: the handle with its platform's mark (in ink: the colour badge is the picture's), then a pill per figure; the
  // last pills give way first.
  const platform = platformIdOf(stats.platform);
  return (
    <p data-part="stats" data-variant="c" className={cn(ONE_ROW, "h-[22px] items-center gap-x-1.5", className)}>
      <span data-stat-part="handle" className="inline-flex items-center gap-1.5 whitespace-nowrap px-1 text-meta text-foreground">
        {platform && <PlatformLogo platform={platform} size={13} />}
        {handle}
      </span>
      {figures.map((f) => (
        <span
          key={f.key}
          data-stat={f.key}
          className="whitespace-nowrap rounded-full bg-surface-sunken px-2.5 py-0.5 text-meta text-foreground-secondary"
        >
          <span className="font-medium text-foreground tabular-nums">{f.value}</span> {f.word}
        </span>
      ))}
    </p>
  );
}
