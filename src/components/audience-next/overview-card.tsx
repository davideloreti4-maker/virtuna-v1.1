"use client";

import Link from "next/link";
import { useId } from "react";

import { CARD_HEAD, CARD_ROOM, LIST_LINE, LIST_NAME } from "@/components/shell/phone-list";
import { CheckIcon } from "@/components/thread-next/answer-icons";
import { cn } from "@/lib/utils";
import type { OverviewCard as OverviewCardModel } from "@/lib/audience-next/overview-model";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";

import { Face, PlatformLine } from "./face";

/**
 * One audience on the overview (spec 2026-12-06-audience-insight-first, section 5): one link to its page,
 * nothing inside it a button. Named for the audience; its line, the read and "Used for new chats" describe it.
 *
 *   (N)  @nia.tests                    Read 3 months ago
 *        TikTok
 *   A made-up crowd that rewards a payoff, and …        (2 lines)
 *   Visual effects · AI art · Magic                      (1 line)
 *   ✓ Used for new chats
 */

const S = AUDIENCE_STRINGS;

export const audienceHref = (id: string): string => `/audience/${id}`;

export function OverviewCard({ card }: { card: OverviewCardModel }) {
  const id = useId();
  const described = [card.line !== "" ? `${id}-line` : null, card.read !== null ? `${id}-read` : null, `${id}-about`, card.isDefault ? `${id}-used` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <Link
      href={audienceHref(card.id)}
      aria-labelledby={`${id}-name`}
      aria-describedby={described}
      data-audience-card={card.id}
      className={cn(
        "flex h-full flex-col rounded-3xl bg-surface p-4 shadow-[var(--shadow-rest)] max-md:rounded-[var(--radius-phone-card)] transition-shadow duration-150 hover:shadow-[var(--shadow-lift)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)]",
        // From 768 Claude desktop's project card (item 10): 12 corners, no rim, the hover a tint (white 7.5% over the
        // page) in place of the lifted rim. The fill stays the card's #1f1f1f (Claude's white 3% over #191919: #202020).
        "md:rounded-2xl md:shadow-none md:transition-colors md:hover:shadow-none md:hover:bg-hover",
        CARD_ROOM,
      )}
    >
      {/* On a phone the head of a card in Claude's Artifacts list (`shell/phone-list`). */}
      <div className={cn("flex items-start gap-3", CARD_HEAD)}>
        <Face face={card.face} size={40} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p id={`${id}-name`} className={cn("truncate text-ui font-[620] text-foreground", LIST_NAME)}>
              {card.name}
            </p>
            {card.read !== null && (
              <span id={`${id}-read`} className="shrink-0 text-meta text-foreground-secondary tabular-nums max-md:text-ui max-md:text-foreground/53">
                {card.read}
              </span>
            )}
          </div>
          {card.line !== "" && (
            <p id={`${id}-line`} className={cn("truncate text-meta text-foreground-secondary", LIST_LINE)}>
              <PlatformLine line={card.line} platform={card.face.platform} />
            </p>
          )}
        </div>
      </div>
      <div id={`${id}-about`} className="mt-3 flex flex-1 flex-col gap-2">
        {card.summary !== null ? (
          <p className="line-clamp-2 break-words text-ui text-foreground">{card.summary}</p>
        ) : (
          <p className="text-ui text-foreground-secondary">{card.fallback ?? S.noGroupsYet}</p>
        )}
        {card.interests.length > 0 && <p className="truncate text-meta text-foreground-secondary max-md:hidden">{card.interests.join(" · ")}</p>}
      </div>
      {card.isDefault && (
        <p id={`${id}-used`} className="mt-3 flex items-center gap-1.5 border-t border-border pt-2.5 text-meta text-foreground-secondary max-md:hidden">
          <CheckIcon size={14} aria-hidden />
          {S.usedForNewChats}
        </p>
      )}
    </Link>
  );
}
