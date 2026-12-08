"use client";

import { useId, useState } from "react";

import { IconButton } from "@/components/ui/icon-button";
import { useCoverSource } from "@/lib/covers/use-cover-source";
import { composedCardOf, type Section } from "@/lib/thread-next/composed-card";
import { outboundUrl } from "@/lib/thread-next/outbound-url";
import { sourceStatsOf } from "@/lib/thread-next/run-source";
import type { ComposedCardBlock } from "@/lib/tools/composed-card-schema";
import type { HookProof } from "@/lib/tools/proof-schema";
import { cn, stripWrappingQuotes } from "@/lib/utils";

import { AnswerCard, CardHeader, PROSE, keepHyphens } from "./answer-card";
import { CheckIcon, CopyIcon, ExternalIcon } from "./answer-icons";
import { ShowAllToggle } from "./fallback-answer";
import { useCopyText } from "./sheet-actions";

/**
 * The composed card (owner 2026-12-06): the chat's own answer card, when the model answers with
 * `emit_card` (a comparison, a teardown, a brief…). It keeps the old card's order
 * (`composed-card-block.tsx`), as `composedCardOf` lays it out:
 *
 * - The header: the recipe's word ("Comparison") and Copy, which takes the title.
 * - The title: the deliverable, 16 / 21 at 640.
 * - The receipts: one row per real video, the cover 30 by 40, "@handle" over its numbers; a link to
 *   the video (a new tab) when it has one. As the account card's video rows. The numbers are the
 *   source strip's line (`sourceStatsOf`; owner 2026-12-08, D4): one video reads one way in a thread,
 *   the multiplier only from 3× ("100×+" from 100), no "0 views".
 * - The reason: one line in the secondary ink.
 * - The sections, each under a hairline as the account card's groups are: comparison columns (side by
 *   side from md, stacked on a phone), beats, a timeline, bullets, label and value rows, a quote,
 *   tags, figures, more receipts, a note.
 * - The old drawer: its sections fold behind "Show all" (`ShowAllToggle`), in place.
 * - No primary: nothing routes a card's forward step yet (the old card drew its actions disabled).
 *
 * In a landing (thread feel §4.3) the card comes in as one part, first, as the fallback card does.
 * Monochrome: there is no sanctioned accent on this card, so it has none.
 */

/** A section's frame: the hairline above it and its padding (the account card's group). */
const GROUP = "border-t border-border px-0.5 pb-3 pt-[11px]";

/** Text, in the ink. */
const TEXT = "text-pretty text-ui leading-[21px] text-foreground";

/** One real video: its cover, "@handle" and its numbers (`sourceStatsOf`); a link to it when it has an address. */
function ProofLine({ proof }: { proof: HookProof }) {
  const { src: shown, onError, readEarlyError } = useCoverSource(proof.coverUrl, { thumb: true });
  const handle = proof.handle.trim().replace(/^@+/, "");
  const stats = sourceStatsOf(proof);
  const href = outboundUrl(proof.videoUrl);
  const body = (
    <>
      <span data-part="composed-cover" className="block h-10 w-[30px] shrink-0 overflow-hidden rounded-sm bg-surface-sunken">
        {shown && (
          // eslint-disable-next-line @next/next/no-img-element -- a stored cover address (it can expire); next/image has nothing to optimise
          <img
            src={shown}
            alt=""
            onError={onError}
            // A server-drawn cover can fail before React listens: read once mounted
            // (`useCoverSource`), so it falls back to the empty box all the same.
            ref={readEarlyError}
            className="block size-full object-cover"
          />
        )}
      </span>
      <span className="block min-w-0 flex-1">
        <span className="block truncate text-ui font-[520] leading-[21px] text-foreground">@{handle}</span>
        {stats && <span className="block text-meta leading-[18px] text-foreground-secondary tabular-nums">{stats}</span>}
      </span>
      {href && <ExternalIcon size={16} aria-hidden className="shrink-0 text-foreground-muted" />}
    </>
  );
  return (
    <li>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          data-part="composed-proof"
          aria-label={`@${handle}${stats ? `, ${stats}` : ""}. Opens the video in a new tab`}
          className="-mx-1 flex items-center gap-[11px] rounded-lg px-1 transition-colors duration-150 hover:bg-surface-sunken"
        >
          {body}
        </a>
      ) : (
        <div data-part="composed-proof" className="flex items-center gap-[11px]">
          {body}
        </div>
      )}
    </li>
  );
}

function ProofList({ proofs }: { proofs: HookProof[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-[9px] p-0">
      {proofs.map((proof, i) => (
        <ProofLine key={`${proof.handle}-${i}`} proof={proof} />
      ))}
    </ul>
  );
}

/** Lines one under another, 6 apart (bullets, a column's points). */
function Lines({ items }: { items: string[] }) {
  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {items.map((item, i) => (
        <li key={i} className={TEXT}>
          {keepHyphens(item)}
        </li>
      ))}
    </ul>
  );
}

function SectionBody({ section }: { section: Section }) {
  switch (section.kind) {
    case "comparison":
      return (
        // Side by side from md, as many columns as the card has (2 or 3); stacked on a phone.
        <div
          data-part="composed-comparison"
          className={cn("flex flex-col gap-4 md:grid md:gap-x-6", section.columns.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2")}
        >
          {section.columns.map((column, i) => (
            <div key={i} className="min-w-0">
              <h3 className={cn("mb-1.5", TEXT, "font-[640]")}>{keepHyphens(column.title)}</h3>
              <Lines items={column.points} />
            </div>
          ))}
        </div>
      );
    case "beats":
      return (
        <dl className="m-0 flex flex-col gap-2.5">
          {section.items.map((item, i) => (
            <div key={i}>
              <dt className="mb-0.5 text-label font-[640] leading-4 text-foreground-secondary">{item.label}</dt>
              <dd className={cn("m-0", TEXT)}>{keepHyphens(item.text)}</dd>
            </div>
          ))}
        </dl>
      );
    case "script_timeline":
      return (
        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {section.lines.map((line, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-10 shrink-0 text-meta leading-[21px] text-foreground-secondary tabular-nums">{line.t}</span>
              <span className={cn("min-w-0 flex-1", TEXT)}>{keepHyphens(line.text)}</span>
            </li>
          ))}
        </ol>
      );
    case "bullets":
      return <Lines items={section.items} />;
    case "label_values":
      return (
        <dl className="m-0 flex flex-col gap-1.5">
          {section.rows.map((row, i) => (
            <div key={i} className="flex items-baseline justify-between gap-4">
              <dt className="text-meta leading-[21px] text-foreground-secondary">{row.label}</dt>
              <dd className={cn("m-0 min-w-0 text-right", TEXT)}>{row.value}</dd>
            </div>
          ))}
        </dl>
      );
    case "quote":
      return (
        <figure className="m-0">
          <blockquote className={cn("m-0 border-l-2 border-border pl-3", TEXT)}>
            &ldquo;{stripWrappingQuotes(section.text)}&rdquo;
          </blockquote>
          {section.attribution && (
            <figcaption className="mt-1 pl-3 text-meta leading-[18px] text-foreground-secondary">{section.attribution}</figcaption>
          )}
        </figure>
      );
    case "chips":
      return (
        <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {section.items.map((item, i) => (
            <li key={i} className="rounded-lg bg-surface-sunken px-2 py-1 text-meta leading-[18px] text-foreground-secondary">
              {item}
            </li>
          ))}
        </ul>
      );
    case "stats":
      return (
        <dl className="m-0 flex flex-wrap gap-x-6 gap-y-2">
          {section.stats.map((stat, i) => (
            <div key={i} className="flex flex-col-reverse">
              <dt className="text-meta leading-[18px] text-foreground-secondary">{stat.label}</dt>
              <dd className="m-0 text-title font-bold leading-[22px] text-foreground tabular-nums">{stat.value}</dd>
            </div>
          ))}
        </dl>
      );
    case "proofs":
      return <ProofList proofs={section.proofs} />;
    case "note":
      return <p className="m-0 text-pretty text-meta leading-[19px] text-foreground-secondary">{keepHyphens(section.text)}</p>;
  }
}

export function ComposedAnswer({ block }: { block: ComposedCardBlock }) {
  const card = composedCardOf(block.props);
  const { copied, copy } = useCopyText(card.title);
  const [open, setOpen] = useState(false);
  const moreId = useId();
  const folds = card.more.length > 0;

  return (
    <AnswerCard className={cn("land", folds && "pb-1 md:pb-1")}>
      <CardHeader
        left={<b className="block text-reading font-[640] leading-[21px] text-foreground">{card.label}</b>}
        right={
          card.title.length > 0 ? (
            <span className="flex items-center">
              {/* 32 on a 21 line: the negative margins keep the header's height as drawn. */}
              <IconButton surface="quiet" aria-label="Copy" onClick={copy} className="-my-1.5 -mr-1.5 h-8 w-8">
                {copied ? <CheckIcon aria-hidden data-part="copied-mark" /> : <CopyIcon aria-hidden />}
              </IconButton>
              <span role="status" className="sr-only">
                {copied ? "Copied" : ""}
              </span>
            </span>
          ) : null
        }
      />
      <div className={cn("px-0.5 pb-3", PROSE)}>
        <p data-part="composed-title" className="m-0 text-pretty text-title font-[640] leading-[21px] tracking-[-0.012em] text-foreground">
          {keepHyphens(card.title)}
        </p>
        {card.proofs.length > 0 && (
          <div data-part="composed-proofs" className="mt-3">
            <ProofList proofs={card.proofs} />
          </div>
        )}
        {card.why && (
          <p data-part="composed-why" className="m-0 mt-2.5 text-pretty text-ui leading-[21px] text-foreground-secondary">
            {keepHyphens(card.why)}
          </p>
        )}
      </div>
      {card.sections.map((section, i) => (
        <div key={i} data-part="composed-section" data-kind={section.kind} className={cn(GROUP, PROSE)}>
          <SectionBody section={section} />
        </div>
      ))}
      {folds && (
        <>
          <div id={moreId}>
            {open &&
              card.more.map((section, i) => (
                <div key={i} data-part="composed-more" data-kind={section.kind} className={cn(GROUP, PROSE)}>
                  <SectionBody section={section} />
                </div>
              ))}
          </div>
          <ShowAllToggle open={open} controls={moreId} onToggle={() => setOpen((o) => !o)} />
        </>
      )}
    </AnswerCard>
  );
}
