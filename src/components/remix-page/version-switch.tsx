"use client";

import { BackIcon, ForwardIcon } from "@/components/shell/icons";
import { cn } from "@/lib/utils";

/** The pager's chevrons (the thread's remix pager), 36 drawn and 44 to the touch. */
const STEP =
  "tap-44 flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground-secondary motion-safe:transition-colors motion-safe:duration-150 hover:text-foreground focus-visible:text-foreground disabled:cursor-default disabled:opacity-35 disabled:hover:text-foreground-secondary";

/**
 * The main card's quiet version switch (spec §1 "Versions"; polish round 1, item 5): a run writes up to three versions
 * of the remix, each with its own lines and shots. "3 versions written for you", then previous, the position as small
 * dots (the current one in ink, the others the grey; 6 wide, 6 apart) and next; the first and the last go no further.
 * The dots are drawn, not read: the switch is named "Version 2 of 3". Drawn only when a run has more than one version.
 */
export function VersionSwitch({ version, count, onChange }: { version: number; count: number; onChange: (version: number) => void }) {
  return (
    <div data-part="version-switch" role="group" aria-label={`Version ${version + 1} of ${count}`} className="-my-1 flex items-center">
      <span className="mr-1 text-meta font-medium text-foreground-secondary">{count} versions written for you</span>
      <button type="button" aria-label="Previous version" disabled={version <= 0} onClick={() => onChange(version - 1)} className={STEP}>
        <BackIcon size={18} strokeWidth={2.1} aria-hidden />
      </button>
      <span aria-hidden="true" className="flex items-center gap-1.5">
        {Array.from({ length: count }, (_, i) => (
          <span key={i} data-part="version-dot" className={cn("size-1.5 rounded-full", i === version ? "bg-foreground" : "bg-foreground-secondary")} />
        ))}
      </span>
      <button type="button" aria-label="Next version" disabled={version >= count - 1} onClick={() => onChange(version + 1)} className={STEP}>
        <ForwardIcon size={18} strokeWidth={2.1} aria-hidden />
      </button>
    </div>
  );
}
