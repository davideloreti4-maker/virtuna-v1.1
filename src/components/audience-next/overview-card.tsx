"use client";

import Link from "next/link";
import { useId } from "react";

import { CheckIcon } from "@/components/thread-next/answer-icons";
import type { OverviewCard as OverviewCardModel, Standout } from "@/lib/audience-next/overview-model";
import { AUDIENCE_STRINGS, fewerGroup, moreGroup, versusWord } from "@/lib/audience-next/audience-words";

import { Face, PlatformLine } from "./face";
import { MiniRing } from "./mini-ring";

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

function Arrow({ up }: { up: boolean }) {
  return (
    <svg aria-hidden width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="mr-1.5 inline-block shrink-0 -translate-y-px">
      {up ? <path d="M7 17 17 7M9 7h8v8" /> : <path d="M7 7l10 10M17 9v8H9" />}
    </svg>
  );
}

function Gap({ words, s, up }: { words: string; s: Standout; up: boolean }) {
  return (
    <p className="flex items-baseline justify-between gap-3">
      <span className="flex min-w-0 items-baseline truncate text-foreground">
        <Arrow up={up} />
        {words}
      </span>
      <span className="shrink-0 tabular-nums text-foreground-secondary">{versusWord(s.mine, s.general)}</span>
    </p>
  );
}

export function OverviewCard({ card }: { card: OverviewCardModel }) {
  const id = useId();
  const { standouts } = card;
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
        {card.arcs.length > 0 && <MiniRing arcs={card.arcs} />}
      </div>
      <div id={`${id}-about`} className="mt-3 flex flex-col gap-1.5 text-meta">
        {standouts.kind === "none" && <p className="text-foreground-secondary">{S.noGroupsYet}</p>}
        {standouts.kind === "close" && <p className="text-foreground-secondary">{S.closeToGeneral}</p>}
        {standouts.kind === "gaps" && standouts.more && <Gap words={moreGroup(standouts.more.name)} s={standouts.more} up />}
        {standouts.kind === "gaps" && standouts.fewer && <Gap words={fewerGroup(standouts.fewer.name)} s={standouts.fewer} up={false} />}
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
