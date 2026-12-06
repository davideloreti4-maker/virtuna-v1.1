import { Skeleton } from "@/components/ui/skeleton";
import { PageShell } from "@/components/surfaces/surface-header";
import { OverviewScreen } from "@/components/audience-next/overview-screen";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

/**
 * /audience route loading skeleton.
 *
 * Mirrors AudiencePage → AudienceManager's shell (header + zone-framed borderless
 * rows) inside the same `max-w-[880px]` wrapper, so navigation shows a
 * shape-matched skeleton with no shift when the client tree hydrates. Uses the
 * shared Skeleton primitive (warm shimmer + reduced-motion guard). The new look shows the overview's outline.
 */
export default function AudienceLoading() {
  // New look: the overview's own outline, so the page that replaces it is the same screen.
  if (NEW_LOOK_ENABLED) return <OverviewScreen state={{ kind: "loading" }} />;
  return (
    <PageShell>
      {/* Header — heading left, the two actions right */}
      <div className="mb-6 flex items-center justify-between gap-4">
        <Skeleton className="h-7 w-36 rounded" />
        <div className="flex shrink-0 items-center gap-2">
          <Skeleton className="h-8 w-20 rounded-lg" />
          <Skeleton className="h-8 w-28 rounded-lg" />
        </div>
      </div>

      {/* Zone-framed rows (mirrors AudienceListSkeleton) */}
      <div className="rounded-2xl bg-white/[0.02] px-2 pb-2 pt-3">
        <div className="mb-1.5 px-3.5">
          <Skeleton className="h-2.5 w-16 rounded" />
        </div>
        <div className="flex flex-col divide-y divide-white/[0.045]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-4 px-3.5 py-4">
              <Skeleton className="h-4 w-32 flex-1 rounded" />
              <Skeleton className="h-3 w-40 rounded" />
              <Skeleton className="h-[7px] w-28 rounded" />
            </div>
          ))}
        </div>
      </div>
    </PageShell>
  );
}
