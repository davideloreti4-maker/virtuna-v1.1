"use client";

import { BackIcon, ForwardIcon } from "@/components/shell/icons";

/** The pager's chevrons (the thread's remix pager), 36 drawn and 44 to the touch. */
const STEP =
  "tap-44 flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground-secondary motion-safe:transition-colors motion-safe:duration-150 hover:text-foreground focus-visible:text-foreground disabled:cursor-default disabled:opacity-35 disabled:hover:text-foreground-secondary";

/**
 * The main card's quiet version switch (spec §1 "Versions"): a run writes up to three versions of the remix, each
 * with its own lines and shots. "Version 2 of 3", then previous and next; the first and the last go no further.
 * Drawn only when a run has more than one version.
 */
export function VersionSwitch({ version, count, onChange }: { version: number; count: number; onChange: (version: number) => void }) {
  return (
    <div data-part="version-switch" className="-my-1 flex items-center">
      <span className="mr-1 text-meta font-medium text-foreground-secondary tabular-nums">
        Version {version + 1} of {count}
      </span>
      <button type="button" aria-label="Previous version" disabled={version <= 0} onClick={() => onChange(version - 1)} className={STEP}>
        <BackIcon size={18} strokeWidth={2.1} aria-hidden />
      </button>
      <button type="button" aria-label="Next version" disabled={version >= count - 1} onClick={() => onChange(version + 1)} className={STEP}>
        <ForwardIcon size={18} strokeWidth={2.1} aria-hidden />
      </button>
    </div>
  );
}
