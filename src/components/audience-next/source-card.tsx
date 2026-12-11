"use client";

import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { flushSync } from "react-dom";

import type { ShellIconProps } from "@/components/shell/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { AudiencePage } from "@/lib/audience-next/audience-model";
import { AUDIENCE_STRINGS } from "@/lib/audience-next/audience-words";
import { cn } from "@/lib/utils";

import { Face, PlatformLine, unbroken } from "./face";

/**
 * Where the audience came from (spec 2026-11-25-audience 3.2.3; 2026-12-07-audience-ring-first, 2): the face,
 * a title that never repeats the audience's name the heading already shows ("Your account", "Another
 * creator", "Described by you"; the handle when the audience has a name of its own; two lines at most), its
 * line ("TikTok · read 14 Aug · 12 videos"; none when nothing is known) and, for the audience new chats use,
 * "Used for new chats". The followers are the figures' tiles, never here. A read past its age that can be
 * read again has "Read again" under those lines, when the screen is given a handler (the container asks
 * first); at the row's right the screen's More. A described audience shows its description under it, cut at
 * three lines; "More" (only when the text was cut) shows the rest in place and takes the focus to it.
 *
 * `ReadAgainIcon` stays here: the creator card draws it.
 */

const S = AUDIENCE_STRINGS;

/** Read again: an arrow round a circle, clockwise (the drawing's round button; 24×24, 1.75, as the shell's glyphs). */
export function ReadAgainIcon(props: ShellIconProps) {
  return (
    <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.35-5.45L19.5 8.6" />
      <path d="M19.5 4.1v4.5H15" />
    </svg>
  );
}

/** The focus lands on a text that is not a control: no ring (the app-wide outline is unlayered: inline). */
const NO_RING: CSSProperties = { outline: "none" };

function Description({ text, describedBy }: { text: string; describedBy: string }) {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);

  // Cut at three lines? Only the browser knows, after layout; again whenever the card's width changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open, text]);

  const more = () => {
    flushSync(() => setOpen(true));
    ref.current?.focus();
  };

  return (
    <>
      <p ref={ref} id={id} tabIndex={-1} style={NO_RING} className={cn("mt-2.5 break-words text-ui text-foreground-secondary", !open && "line-clamp-3")}>
        {text}
      </p>
      {!open && cut && (
        <button
          type="button"
          aria-expanded={false}
          aria-controls={id}
          aria-describedby={describedBy}
          onClick={more}
          className="tap-44 mt-1 self-start text-ui font-[620] text-foreground"
        >
          {S.more}
        </button>
      )}
    </>
  );
}

export function IdentityCard({
  page,
  menu,
  onReadAgain,
}: {
  page: AudiencePage;
  menu?: ReactNode;
  onReadAgain?: (from: HTMLElement) => void;
}) {
  const titleId = useId();
  const { title, line, description } = page.source;
  const stale = page.read?.stale === true && page.readAgain !== null && onReadAgain !== undefined;
  return (
    <Card className="flex flex-col px-4 py-3 max-md:px-5">
      {/* Top-aligned, one layout at every width: Read again sits under the lines, so on a 320 phone the
          line keeps the row's width (beside the face it left it ~42 px and broke "TikTok" mid-word). */}
      <div className="flex items-start gap-3">
        <Face face={page.face} size={40} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id={titleId} className="line-clamp-2 break-words text-title font-[650] text-foreground max-md:text-lead max-md:font-normal!">
            {title}
          </h2>
          {/* Nothing known about the source (no platform, date or count): no line. */}
          {line !== "" && (
            <p className="text-meta text-foreground-secondary tabular-nums">
              <PlatformLine line={unbroken(line)} platform={page.face.platform} />
            </p>
          )}
          {page.isDefault && <p className="text-meta text-foreground-secondary">{S.usedForNewChats}</p>}
          {stale && (
            <Button type="button" variant="secondary" size="sm" className="tap-44 mt-2 self-start" data-part="read-again" onClick={(e) => onReadAgain!(e.currentTarget)}>
              {S.readAgain}
            </Button>
          )}
        </div>
        {menu}
      </div>
      {description && <Description text={description} describedBy={titleId} />}
    </Card>
  );
}
