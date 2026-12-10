"use client";

import { BackIcon } from "@/components/shell/icons";
import { IconButton } from "@/components/ui/icon-button";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import { cn } from "@/lib/utils";

const W = V3_WORDS.header;

/** The app's round Back, "2 quick questions" and three segments (goal, account, locked). */
export function V3Header({ onBack, filled }: { onBack: () => void; filled: 1 | 2 | 3 }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-3.5">
      <IconButton aria-label={W.back} onClick={onBack}>
        <BackIcon aria-hidden />
      </IconButton>
      <div className="flex flex-1 flex-col gap-1.5">
        <span className="text-meta font-[560] text-foreground-secondary">{W.label}</span>
        <div
          role="progressbar"
          aria-label={W.label}
          aria-valuemin={1}
          aria-valuemax={3}
          aria-valuenow={filled}
          className="grid grid-cols-3 gap-1.5"
        >
          {[1, 2, 3].map((i) => (
            <span key={i} data-segment={i <= filled ? "on" : "off"} className={cn("h-1 rounded-full", i <= filled ? "bg-action" : "bg-track")} />
          ))}
        </div>
      </div>
    </header>
  );
}
