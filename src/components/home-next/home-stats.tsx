import * as React from "react";

import type { AccountStats } from "@/hooks/queries/use-account-stats";
import { formatCount } from "@/lib/account-metrics/account-metrics";
import { cn } from "@/lib/utils";

/**
 * Home's stats line (plan 2026-12-11-home-stats-line; the owner picked variant b of three on 2026-12-11): the current
 * account's followers, avg views and engagement under the greeting, each number over its label, hairlines between, no
 * card. Monochrome, type through the role tokens only (`text-ui` 21 over `text-meta` 18: the row is 39 tall; the phone
 * Home's room thresholds in `home-screen.tsx` count it). A null figure is left out; YouTube counts subscribers.
 *
 * While the figures of an account are on their way (`pending`), the row holds its place, unseen, so nothing on Home
 * moves when they land (as the greeting holds for the profile).
 */

export interface StatFigure {
  key: "followers" | "avgViews" | "engagement";
  /** "12.4K", "38K", "6.1%". */
  value: string;
  /** Under the number: "Followers". */
  label: string;
}

const known = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n);

/** 0.0613 → "6.1%", 0.05 → "5%". */
export function formatShare(share: number): string {
  return `${Math.round(share * 1000) / 10}%`;
}

/** The figures the line shows, in order, the null ones left out. */
export function statFigures(stats: AccountStats): StatFigure[] {
  const figures: StatFigure[] = [];
  if (known(stats.followers)) {
    figures.push({ key: "followers", value: formatCount(stats.followers), label: stats.platform === "youtube" ? "Subscribers" : "Followers" });
  }
  if (known(stats.avgViews)) figures.push({ key: "avgViews", value: formatCount(stats.avgViews), label: "Avg views" });
  if (known(stats.engagement)) figures.push({ key: "engagement", value: formatShare(stats.engagement), label: "Engagement" });
  return figures;
}

/** The row's place while the figures are on their way: one figure of blank lines, the same 39 tall. */
const HOLD: StatFigure[] = [{ key: "followers", value: " ", label: " " }];

export function HomeStats({
  stats,
  pending = false,
  className,
}: {
  stats: AccountStats | null | undefined;
  /** The figures are on their way: hold the row's place, unseen. */
  pending?: boolean;
  className?: string;
}): React.JSX.Element | null {
  const figures = stats ? statFigures(stats) : pending ? HOLD : [];
  if (figures.length === 0) return null;
  return (
    // Each figure a term (the label) and its value (the number), the number drawn on top.
    <dl
      data-part="stats"
      data-pending={stats ? undefined : ""}
      className={cn("flex justify-center divide-x divide-border", !stats && "invisible", className)}
    >
      {figures.map((f) => (
        <div key={f.key} data-stat={f.key} className="flex flex-col-reverse items-center px-4">
          <dt className="text-meta text-foreground-muted">{f.label}</dt>
          <dd className="text-ui font-medium text-foreground tabular-nums">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}
