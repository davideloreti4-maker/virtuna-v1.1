"use client";

import Link from "next/link";
import { useId } from "react";

import { CheckIcon } from "@/components/thread-next/answer-icons";
import type { OverviewCard as OverviewCardModel } from "@/lib/audience-next/overview-model";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";

import { Face, PlatformLine } from "./face";

/**
 * One audience on the overview (spec 2026-12-05-audience-overview, 3.3): one link to its page, nothing inside
 * it a button. Named for the audience; its line, what stands out and "Used for new chats" describe it.
 *
 *   (N)  @nia.tests                         ( ◔ )
 *        TikTok · 12 videos read
 *   ↗ More Commenters                24% vs 10%
 *   ↘ Fewer Fast scrollers            6% vs 14%
 *   ─────────────────────────────────────────
 *   ✓ Used for new chats
 */

const S = AUDIENCE_STRINGS;

export const audienceHref = (id: string): string => `/audience/${id}`;

export function OverviewCard({ card }: { card: OverviewCardModel }) {
  const id = useId();
  const described = [card.line !== "" ? `${id}-line` : null, `${id}-about`, card.isDefault ? `${id}-used` : null].filter(Boolean).join(" ");
  return (
    <Link
      href={audienceHref(card.id)}
      aria-labelledby={`${id}-name`}
      aria-describedby={described}
      data-audience-card={card.id}
      className="flex h-full flex-col rounded-3xl bg-surface p-4 shadow-[var(--shadow-rest)] transition-shadow duration-150 hover:shadow-[var(--shadow-lift)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)]"
    >
      <div className="flex items-center gap-3">
        <Face face={card.face} size={36} />
        <div className="min-w-0 flex-1">
          <p id={`${id}-name`} className="truncate text-ui font-[560] text-foreground">
            {card.name}
          </p>
          {card.line !== "" && (
            <p id={`${id}-line`} className="truncate text-meta text-foreground-secondary">
              <PlatformLine line={card.line} platform={card.face.platform} />
            </p>
          )}
        </div>
      </div>
      <div id={`${id}-about`} className="mt-3 flex flex-col gap-1.5 text-meta">
        <p className="text-foreground-secondary">{card.summary ?? card.fallback ?? S.noGroupsYet}</p>
      </div>
      {card.isDefault && (
        <p id={`${id}-used`} className="mt-3 flex items-center gap-1.5 border-t border-border pt-2.5 text-meta text-foreground-secondary">
          <CheckIcon size={14} aria-hidden />
          {S.usedForNewChats}
        </p>
      )}
    </Link>
  );
}
