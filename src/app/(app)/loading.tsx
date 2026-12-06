import { Skeleton } from "@/components/ui/skeleton";
import { NEW_LOOK_ENABLED } from "@/lib/flags/new-look";

export default function AppLoading() {
  // The new look: nothing. This is the legacy shape (a dashboard grid / the old home), and every
  // new-look screen draws its own placeholder the moment it mounts; drawing this first gave those
  // routes two loading looks in a row (loading audit 2026-12-05, L2).
  if (NEW_LOOK_ENABLED) return null;
  return (
    <div className="flex-1 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-48" />
        <div className="flex gap-3">
          <Skeleton className="h-9 w-28 rounded-lg" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
      </div>

      {/* Content grid */}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Skeleton key={i} className="h-48 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
