"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useVideoMeta } from "@/hooks/use-video-meta";
import { isLinkTurn, isVideoFileName } from "@/lib/thread-next/turn-text";
import { cn } from "@/lib/utils";
import { formatLength } from "@/lib/video-file";

import { PencilIcon, VideoIcon } from "./answer-icons";

export { isVideoFileName } from "@/lib/thread-next/turn-text";

/**
 * Your message (new look, spec 2026-11-20 §4.4; reference
 * `.scratch/next-look/part3/design/field.html`, `.f1-bub` and `.f1-att`): a bubble at the
 * column's end edge, and the video it was about as a small tile above it.
 *
 * Geometry as drawn: the bubble at most 80% of the column, padding 10 / 15 / 11, text 15 / 21,
 * the sunken tint, corners 22 with the end-bottom one tucked to 6 (built 24 and 6: the radius
 * scale has no 22). The tile 52 × 70, radius 12, the hairline, 6 above the bubble.
 *
 * A video sent without words is stored as its file's name. That name is not a message: the turn
 * is then the tile alone, and the name stays in the turn for a screen reader only (review
 * 2026-11-23: a bubble reading "test-30s.mp4" under the tile).
 *
 * Rendered by `ThreadUserTurn` (`src/components/thread/thread-shell.tsx`) under the flag, which
 * keeps the turn's `<h2 className="sr-only">You</h2>` (the F-14 heading contract).
 */

/** The video a turn was about: a still for the tile, and its length ("0:29"). */
export interface UserTurnVideo {
  posterUrl?: string | null;
  durationLabel?: string | null;
}

/**
 * The video a reloaded turn was about. The user turn is persisted as plain text (the file name or
 * the link), so the turn's own `video-test-card` block is the only record of it: its first frame
 * and its length (`src/lib/tools/video-test-card.ts`). Neither → null, and no tile.
 */
export function videoOfTurn(blocks: readonly unknown[]): UserTurnVideo | null {
  for (const raw of blocks) {
    const b = raw as { type?: unknown; props?: { filmstrip?: unknown; durationLabel?: unknown } } | null;
    if (b?.type !== "video-test-card" || !b.props) continue;
    const first = Array.isArray(b.props.filmstrip) ? (b.props.filmstrip[0] as { keyframeUrl?: unknown } | undefined) : undefined;
    const posterUrl = typeof first?.keyframeUrl === "string" && first.keyframeUrl ? first.keyframeUrl : null;
    const durationLabel = typeof b.props.durationLabel === "string" && b.props.durationLabel ? b.props.durationLabel : null;
    return posterUrl || durationLabel ? { posterUrl, durationLabel } : null;
  }
  return null;
}

/**
 * The tile. The still is optional: a stored frame address can expire (the card's schema says so),
 * and a frame that fails to load leaves the tile with the video mark and its length, never a broken
 * image or an empty box. The failure is remembered per address, so a new address gets its own try.
 * `alone` (a turn that is only its video) drops the gap a bubble would follow.
 */
function VideoTile({ posterUrl, durationLabel, alone = false }: UserTurnVideo & { alone?: boolean }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showPicture = !!posterUrl && failedUrl !== posterUrl;
  return (
    <div
      role="img"
      aria-label={durationLabel ? `Video, ${durationLabel}` : "Video"}
      className={cn(
        "relative h-[70px] w-[52px] shrink-0 overflow-hidden rounded-lg bg-surface-sunken shadow-[0_0_0_1px_var(--color-border)]",
        !alone && "mb-1.5",
      )}
    >
      {showPicture ? (
        // eslint-disable-next-line @next/next/no-img-element -- a stored frame (or a frame drawn in the browser); next/image has nothing to optimise
        <img
          src={posterUrl}
          alt=""
          onError={() => setFailedUrl(posterUrl)}
          className="block size-full object-cover"
        />
      ) : (
        // No picture: the video mark, centred in the room above the length.
        <VideoIcon
          size={18}
          aria-hidden
          data-part="video-mark"
          className={cn("absolute inset-x-0 top-0 m-auto text-foreground-muted", durationLabel ? "bottom-5" : "bottom-0")}
        />
      )}
      {durationLabel && (
        <span
          className={
            showPicture
              ? // Over a picture: the field tile's scrim and light figure (`thread-field.tsx`).
                "pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-linear-to-t from-scrim to-transparent pl-1.5 pt-1.5 text-caption font-[640] leading-4 tracking-normal text-action-foreground dark:text-foreground"
              : // No picture: the length alone, in the secondary ink, no scrim.
                "pointer-events-none absolute inset-x-0 bottom-0 h-6 pl-1.5 pt-1.5 text-caption font-[640] leading-4 tracking-normal text-foreground-secondary"
          }
        >
          {durationLabel}
        </span>
      )}
    </div>
  );
}

/** The edit box's cap: the chat route's `MAX_MESSAGE_LENGTH`. */
const EDIT_MAX = 2000;

/**
 * The bubble and, when there is one, the video's tile above it. A tile needs a still or a length;
 * `fileTile` shows it before either is known (the live turn's staged file is a video already).
 * Never on a link turn. A turn whose text is only the video's file name is the tile alone.
 *
 * With `onEdit` (the thread's last turn, chat regenerate and edit §6.4): a quiet Edit beside the bubble, on
 * its start side (owner ruling 2026-12-07), shown on hover and focus with a fine pointer and always with a
 * coarse one; pressed, the bubble becomes a text box of its shape, with Cancel and Send.
 */
export function NextUserTurn({
  text,
  video,
  fileTile = false,
  onEdit,
}: {
  text: string;
  video?: UserTurnVideo | null;
  fileTile?: boolean;
  onEdit?: (text: string) => void;
}) {
  const hasTile = !isLinkTurn(text) && (fileTile || (!!video && (!!video.posterUrl || !!video.durationLabel)));
  const tileOnly = hasTile && isVideoFileName(text);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  // A turn that loses its edit (a question sent from the composer meanwhile, a Retry the rest on it) closes its
  // box and forgets the draft: no box whose Send would do nothing, and none that reopens by itself later.
  if (editing && !onEdit) {
    setEditing(false);
    setDraft(text);
  }
  const pencilRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // The box grows with its words, as the bubble did.
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [draft, editing]);
  // Opened: the caret at the end of the words.
  useEffect(() => {
    if (!editing) return;
    const el = boxRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);
  const cancel = () => {
    setEditing(false);
    setDraft(text);
    // The pencil is back on the next frame: the focus returns to it.
    requestAnimationFrame(() => pencilRef.current?.focus());
  };
  const send = () => {
    const t = draft.trim();
    if (!t) return;
    setEditing(false);
    onEdit?.(t);
  };
  return (
    // `-mb-0.5`: the thread column spaces its parts 14 apart, 16 from md (ThreadShell); the label
    // sits 12 under the bubble, 14 from md, as the answer-system drawing has it (`.ax-msgs` and
    // `.desk .thread` gaps). `mt-3.5` (not on the first turn): a later question sits 16 further down
    // than that rhythm (`.ax-t2`), 28 under the answer above on a phone and 30 from md.
    <div className="group/ask -mb-0.5 mt-3.5 flex flex-col items-end first:mt-0">
      <h2 className="sr-only">You</h2>
      {hasTile && <VideoTile posterUrl={video?.posterUrl} durationLabel={video?.durationLabel} alone={tileOnly} />}
      {editing ? (
        <div className="flex w-full flex-col items-end gap-2">
          <textarea
            ref={boxRef}
            aria-label="Edit your message"
            value={draft}
            maxLength={EDIT_MAX}
            rows={1}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // An input method's key: Esc closing its candidate list, or the Enter that ends a composition
              // (Safari fires it not composing, as the composer's key, 229). As `editor-field.tsx`.
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === "Escape") {
                e.preventDefault();
                cancel();
              } else if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            // The bubble's shape. 16 on the phone: iOS zooms the page into a field set smaller (as `fact-row.tsx`);
            // the bubble's 15 from 768.
            className="w-full resize-none rounded-3xl rounded-br-sm bg-surface-sunken px-[15px] pb-[11px] pt-2.5 text-title text-foreground outline-none md:text-ui"
          />
          <div className="flex gap-2">
            <Button variant="quiet" size="sm" onClick={cancel}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={send} disabled={!draft.trim()}>
              Send
            </Button>
          </div>
        </div>
      ) : tileOnly ? (
        // The file's name: in the turn for a screen reader, not painted.
        <p data-part="file-name" className="sr-only">
          {text}
        </p>
      ) : (
        // `break-words`: a pasted link is one unbroken word; without it the text ran out of the bubble
        // and was cut at the screen's edge (seen on a real Remix turn, 2026-11-25). `relative`: the Edit
        // pencil is placed against the bubble.
        <p className="relative max-w-[80%] whitespace-pre-wrap break-words text-pretty rounded-3xl rounded-br-sm bg-surface-sunken px-[15px] pb-[11px] pt-2.5 text-ui text-foreground">
          {text}
          {onEdit ? (
            // Beside the bubble, on its start side, in the room its 80% always leaves (owner ruling 2026-12-07,
            // spec §6.4): out of the flow, so the turn's spacing is the same with or without it (it comes and goes
            // with every send). `bottom-1`: centred on the last line (a one-line bubble's middle). 6 from the
            // bubble, so `tap-44`'s 44 on touch stays off it. A wrapper places it (`tap-44` sets the button's own
            // `position` on touch) and lets every press through; the pencil is inside the turn's box, so the
            // pointer stays on the question on its way from the bubble to it. No text in it: the bubble's words
            // are unchanged.
            <span className="pointer-events-none absolute bottom-1 right-full mr-1.5 flex">
              {/* From a fine pointer it waits for the question (hover or focus), hidden and not pressable while
                  hidden; on touch it is always there (the library row menu's rule, row-menu-layer.tsx). */}
              <IconButton
                ref={pencilRef}
                surface="quiet"
                aria-label="Edit"
                title="Edit"
                onClick={() => {
                  setDraft(text);
                  setEditing(true);
                }}
                className="pointer-events-auto h-[34px] w-[34px] rounded-lg text-foreground-muted pointer-fine:pointer-events-none pointer-fine:opacity-0 pointer-fine:group-hover/ask:pointer-events-auto pointer-fine:group-hover/ask:opacity-100 pointer-fine:group-focus-within/ask:pointer-events-auto pointer-fine:group-focus-within/ask:opacity-100"
              >
                <PencilIcon aria-hidden />
              </IconButton>
            </span>
          ) : null}
        </p>
      )}
    </div>
  );
}

/**
 * The live turn of a video simulation: the composer's staged file. Its tile shows at once, and
 * its still and length arrive as the browser reads them (`useVideoMeta`).
 */
export function NextUserTurnFromFile({ text, file }: { text: string; file: File }) {
  const { durationSec, thumbnail } = useVideoMeta(file);
  return (
    <NextUserTurn
      text={text}
      fileTile
      // formatLength is null for a length that is not finite (a browser-recorded webm): no length.
      video={{ posterUrl: thumbnail, durationLabel: durationSec != null ? formatLength(durationSec) : null }}
    />
  );
}
