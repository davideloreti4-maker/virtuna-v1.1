"use client";

import * as React from "react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import type { ToolId } from "@/components/app/home/composer-controls";
import { AudienceIcon, PlusIcon } from "@/components/shell/icons";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { useVideoMeta } from "@/hooks/use-video-meta";
import { cn } from "@/lib/utils";
import { VIDEO_ACCEPT, formatLength, validateVideoFile } from "@/lib/video-file";

import { ChevronIcon, CloseIcon, DocIcon, SendIcon, SkillsIcon, StopIcon } from "./field-icons";
import { FIELD_CLOSE_MS, onPhone, readFieldShape, runFieldClose, type FieldShape } from "./field-close-motion";

/**
 * The message field (new look, spec 2026-11-20 §4.1-4.3; reference
 * `.scratch/next-look/part3/design/field.html`, `.f1-field`). Presentational: every value and
 * every request lives in the composer, which passes them in. The field owns only what never
 * leaves it: its textarea ref (focus), the video picker, and the message for a refused file.
 *
 * Rebuilt 2026-11-26 on the Claude app's composer: one solid card (radius 20, padding 12, the
 * card shadow, lifted while focused), the text alone on its first row at full width, and one
 * toolbar under it, the same on Home, New chat and in a thread (docked at the bottom on all three
 * since 2026-12-04):
 *
 *   row 1   the text, one line
 *   row 2   +  ·  Skills  ·  Audience: @handle  ·  send
 *
 * No skill pills (owner, 2026-11-26: "remove all the skills buttons … audience and skills shown").
 * The toolbar shows what the next send uses instead: Skills opens the skill menu (`onOpenMore`,
 * `MoreSheet`); once one is picked the same place is a soft tag, "Hooks · 1", with a cross that
 * puts back chat. The audience control names the audience the next run reads for and opens its
 * sheet. Controls are 32 tall at radius 8 (20 − 12, concentric): `+` outlined, send an ink square
 * (faded while off). On Home and New chat the skill chips above the field are a second way to pick a skill.
 *
 * For an account the editor is open to (plan 2026-11-24-editor-screens-a, Task 16) a video is simulated or edited: the
 * skill menu lists Edit beside Simulate, and a staged video shows the two as a choice above the text (`bar.videoSkill`). The caller may hand in the check a video passes to be staged (`validateVideo`:
 * the editor takes files Simulate does not) and a ref to the picker, to open it inside a tap of its own (`pickerRef`).
 */

/** What the toolbar shows besides + and send: the audience and the picked skill. */
export interface FieldBar {
  audience: { label: string; open: boolean; onOpen(): void };   // "Audience: {label}", opens the audience sheet
  /** The picked skill: a tag in Skills' place. `price` is not shown (owner 2026-12-09: no credits
   *  anywhere); kept so callers compile. */
  picked: { label: string; price: number | null } | null;
  onClearPicked(): void;                                        // the tag's cross, and Backspace in an empty text
  /** A video staged with the editor open (plan 2026-11-24-editor-screens-a): Simulate or Edit, a choice above the text.
   *  `simulate` false: Simulate cannot take this file (past its 200 MB). */
  videoSkill?: { picked: "test" | "edit"; simulate: boolean; onPick(id: "test" | "edit"): void } | null;
}

export interface ThreadFieldProps {
  value: string; onChange(value: string): void;
  onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>): void;
  onSubmit(e: React.FormEvent<HTMLFormElement>): void;                  // the form's submit; send is type="submit"
  tool: ToolId;
  /** Not read by the field since 2026-11-26 (picks come through the skill menu, the tag's cross and
   *  `bar.videoSkill`); optional so callers that still pass it compile. */
  onSelectTool?(tool: ToolId): void;
  /** Not shown since 2026-12-09 (owner: "remove credits everywhere"); kept so callers compile. */
  priceOf(tool: ToolId): number | null;
  canSend: boolean; busy: boolean; online: boolean;
  streaming: boolean; onStop(e: React.MouseEvent<HTMLButtonElement>): void;
  /** Thread feel §4.6: the answer is in while its stream is still open (billing, a closing line
   *  this look does not draw). The send arrow again, off until the stream closes. `streaming` wins. */
  finishing?: boolean;
  video: File | null; onVideoChange(file: File | null): void;          // + and a dropped video; remove = onVideoChange(null)
  evidence: File | null; onRemoveEvidence(): void;                     // the profile read's staged file, shown as a chip
  onDropFile(file: File): void;                                         // a dropped non-video file (the composer routes it to evidence)
  errors: Array<string | null>;                                         // shown under the field, nulls skipped
  /** Added in the final review: messages shown after the errors in the quiet secondary ink, not
   *  the error colour (the evidence's reject and run error, muted in the legacy box). */
  notes?: Array<string | null>;
  placeholder: string; ariaLabel: string; sendLabel: string;
  brief?: { hookLine: string } | null; onDismissBrief?(): void;         // only rendered while tool === "test"
  slashMenu?: React.ReactNode;                                          // rendered by the composer, anchored to anchorRef
  anchorRef?: React.Ref<HTMLDivElement>;                                // forwarded to the field's outer element
  onOpenMore(): void;                                                   // opens the skill menu
  /** The skill menu is open (the Skills control's `aria-expanded`; a tap on it while the menu is
   *  open only closes it). Required: the toggle depends on it. */
  moreOpen: boolean;
  /** The toolbar's audience and picked skill. */
  bar?: FieldBar | null;
  /** Added in review: the text is invalid (`aria-invalid`), e.g. a non-TikTok link for Simulate. */
  invalid?: boolean;
  /** The editor is open to this account (plan 2026-11-24-editor-screens-a). The menu lists Edit; kept for callers. */
  editOpen?: boolean;
  /** The video picker's input, for a caller that opens it inside its own tap (Home's Edit chip). */
  pickerRef?: React.RefObject<HTMLInputElement | null>;
  /** The check a picked or dropped video passes before it is staged; Simulate's (`validateVideoFile`) unless given. */
  validateVideo?(file: File): string | null;
  /** The phone's field has begun closing into its pill, in motion for `ms` (field-close-motion.ts): the
   *  composer moves the thread's room with it frame by frame. Stable across renders, please. */
  onCloseMotion?(ms: number): void;
}

/** The text grows with what is typed, up to eight lines (24 each, plus its 4 + 4 padding). */
const TEXT_MAX_HEIGHT = 8 * 24 + 8;

/** The card. From md up, claude.ai's: solid, radius 16 (`rounded-3xl` under the new look; the
 *  nearest step to claude.ai's 14), its own ring and soft fall (`--shadow-field`, Claude's values
 *  measured 2026-12-05: light an outer 12% ring, dark an inset 8% ring); focused, the fall deepens.
 *
 *  On a phone, the Claude app's composer (owner 2026-12-09, from screenshots of the iOS app): a
 *  glass card (`bg-glass` and the `GLASS` blur) with nothing under it, so the page passes under the
 *  field and shows through it, blurred. Radius 26, 8 at the sides and the foot, 10 over the text; the
 *  hairline or a fine rim, and no fall (`--shadow-field-float`). 96 tall with one line of text, as the app's.
 *  `!` where the desktop value is a `next:` one, which outranks a plain `max-md:`. */
const CARD =
  "rounded-3xl bg-float p-3 transition-shadow duration-200 " +
  "shadow-[var(--shadow-field)] focus-within:shadow-[var(--shadow-field-focus)] " +
  "max-md:rounded-[var(--radius-composer)]! max-md:bg-glass-field max-md:px-2 max-md:pb-2 max-md:pt-2.5 " +
  "max-md:shadow-[var(--shadow-field-float)]! max-md:focus-within:shadow-[var(--shadow-field-float)]!";

/** The card closed (`data-collapsed`), the Claude app's (owner 2026-12-10, measured on its screenshots): on a
 *  phone one row, 52 tall, a full pill 16 from the screen's sides (8 more than open), 8 inside; + · the
 *  text (14 after the +) · send; the Skills and audience pills only while open (`data-open-only`).
 *  The pill's ends are the open card's corners (`--radius-composer`, 26: half of 52), not a separate
 *  `rounded-full`, so the corners keep their size while the card closes (field-close-motion.ts). */
const CLOSED =
  "max-md:data-[collapsed]:flex max-md:data-[collapsed]:items-center max-md:data-[collapsed]:mx-2 max-md:data-[collapsed]:p-2 " +
  "max-md:data-[collapsed]:[&_[data-part=field-toolbar]]:contents max-md:data-[collapsed]:[&_[data-open-only]]:hidden " +
  "max-md:data-[collapsed]:[&_textarea]:order-2 max-md:data-[collapsed]:[&_textarea]:ml-2.5 max-md:data-[collapsed]:[&_textarea]:min-w-0 max-md:data-[collapsed]:[&_textarea]:flex-1 " +
  "max-md:data-[collapsed]:[&_[data-part=field-send]]:order-3";

/** How long after the focus leaves the field it closes (see `focused` in ThreadField). */
const CLOSE_AFTER_MS = 320;

/** The blur behind the phone's glass card. Light, as the Claude app's (owner 2026-12-10: "the blur is
 *  different"): the words under the field stay readable as shapes. Calibrated in iOS Safari against its
 *  screenshots: 2px left them legible, 6 and up (and the 24 it had) wiped them out. No saturation.
 *  Inline: Lightning CSS strips `backdrop-filter` from classes. From md up the card is solid, so it
 *  draws nothing there. */
const GLASS: React.CSSProperties = { backdropFilter: "blur(5px)", WebkitBackdropFilter: "blur(5px)" };

/** A 32-tall control on the toolbar (a square with `w-8`), radius 8. A ghost in both themes, as
 *  claude.ai's composer controls are: no edge, a tint when hovered or open, and the text and icon in
 *  full ink (claude.ai draws `+` and its toolbar at white .93, measured 2026-12-05; the secondary
 *  ink read as disabled next to the placeholder). The placeholder stays muted, as Claude's (.40). */
const SQUARE =
  "tap-44 inline-flex h-8 shrink-0 items-center justify-center rounded-md duration-150 " +
  "transition-[color,background-color,scale] motion-safe:active:scale-[0.96]";

/** On a phone a toolbar control is the Claude app's (owner 2026-12-09): 36 tall, round, on a soft
 *  tint of its own, white 15% (the app's #4f4f4f on its card; a circle for an icon, a pill for
 *  words, as the app's model picker). The one place
 *  the new look keeps pill buttons (the owner ruled them out elsewhere on 2026-12-04). */
// The Claude app's controls on its field: #404040 on the #303030 card (owner 2026-12-10, measured), the
// hover tint (white 7.5%); pressed or open they take the active one.
const PHONE_CONTROL = "max-md:h-9 max-md:rounded-full max-md:bg-hover";
const PHONE_CIRCLE = `${PHONE_CONTROL} max-md:w-9`;
const PHONE_PILL = `${PHONE_CONTROL} max-md:px-3.5`;

/** The video choice's two buttons (Simulate · Edit): 32 tall, radius 8, 14px. Unpressed, a ghost
 *  in the secondary ink; pressed, a soft tint, full ink at label weight. */
const TOOL_BASE =
  "tap-44 inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-md px-2 text-reading leading-none " +
  "duration-150 transition-[color,background-color,scale] motion-safe:active:scale-[0.97] " +
  "disabled:pointer-events-none disabled:opacity-40";
const toolClass = (selected: boolean) =>
  selected
    ? `${TOOL_BASE} bg-active font-[560] text-foreground`
    : `${TOOL_BASE} font-[480] text-foreground-secondary hover:bg-hover hover:text-foreground`;

/** The two things a staged video can be sent to, as the choice above the text lists them (`FieldBar.videoSkill`). */
const VIDEO_SKILLS = [
  { id: "test", label: "Simulate" },
  { id: "edit", label: "Edit" },
] as const;

/** A dropped file the field treats as a video (then checked by `validateVideo`). */
function looksLikeVideo(file: File): boolean {
  return file.type.startsWith("video/") || /\.(mp4|mov|webm|avi|mkv|m4v)$/i.test(file.name);
}


function VideoTile({ file, onRemove }: { file: File; onRemove: () => void }) {
  const { durationSec, thumbnail } = useVideoMeta(file);
  // Null for a length that is not a finite number (e.g. a browser-recorded webm): no length shown.
  const length = durationSec != null ? formatLength(durationSec) : null;
  return (
    // On a phone the Claude app's attachment: a larger tile, radius 16, its cross inside the corner.
    <div data-testid="field-video" className="flex pb-2.5 pt-1 max-md:pb-2 max-md:pt-0">
      <div className="relative h-[58px] w-11 shrink-0 max-md:h-20 max-md:w-[60px]">
        {thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element -- a frame drawn in the browser (data: URL); next/image has nothing to optimise
          <img
            src={thumbnail}
            alt={file.name}
            className="block h-[58px] w-11 rounded-xl object-cover shadow-[0_0_0_1px_var(--color-border)] max-md:h-20 max-md:w-[60px] max-md:rounded-2xl"
          />
        ) : (
          <div className="h-[58px] w-11 rounded-xl bg-surface-sunken shadow-[0_0_0_1px_var(--color-border)] max-md:h-20 max-md:w-[60px] max-md:rounded-2xl" />
        )}
        {length && (
          // The scrim token under a light figure in both themes: the action's own text in light
          // (white), the foreground in dark (the action's text is ink there).
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-6 rounded-b-xl max-md:rounded-b-2xl bg-linear-to-t from-scrim to-transparent pl-1.5 pt-1.5 text-caption font-[640] leading-4 tracking-normal text-action-foreground dark:text-foreground">
            {length}
          </span>
        )}
        {/* Positioned by a wrapper: on touch `.tap-44` sets `position: relative` from unlayered
            CSS, which would beat an `absolute` passed to the button itself. */}
        <span className="absolute -right-[7px] -top-[7px] max-md:right-1 max-md:top-1">
          <IconButton
            aria-label="Remove video"
            onClick={onRemove}
            className="h-[22px] w-[22px] rounded-full bg-action text-action-foreground shadow-[0_0_0_2px_var(--color-float)] [&_svg]:size-[11px] max-md:size-6! max-md:bg-scrim! max-md:text-action-foreground! max-md:shadow-none! max-md:dark:text-foreground!"
          >
            <CloseIcon strokeWidth={2.6} aria-hidden />
          </IconButton>
        </span>
      </div>
    </div>
  );
}

export function ThreadField({
  value,
  onChange,
  onKeyDown,
  onSubmit,
  tool,
  canSend,
  busy,
  online,
  streaming,
  onStop,
  finishing = false,
  video,
  onVideoChange,
  evidence,
  onRemoveEvidence,
  onDropFile,
  errors,
  notes = [],
  placeholder,
  ariaLabel,
  sendLabel,
  brief,
  onDismissBrief,
  slashMenu,
  anchorRef,
  onOpenMore,
  moreOpen,
  invalid,
  bar = null,
  pickerRef: givenPicker,
  validateVideo = validateVideoFile,
  onCloseMotion,
}: ThreadFieldProps): React.JSX.Element {
  const uid = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const ownPicker = useRef<HTMLInputElement>(null);
  const pickerRef = givenPicker ?? ownPicker;
  const plusRef = useRef<HTMLButtonElement>(null);
  // A refused file's message (wrong type, too large). The composer's own errors come in `errors`.
  const [pickError, setPickError] = useState<string | null>(null);
  // It belongs to the moment the file was refused: a change of skill (a menu pick, the tag's
  // cross, the composer's one-shot reset) clears it, as do typing and sending. Adjusted during
  // render, React's pattern for state that follows a prop, so a stale message never paints.
  const [pickTool, setPickTool] = useState(tool);
  if (pickTool !== tool) {
    setPickTool(tool);
    setPickError(null);
  }
  const [dragging, setDragging] = useState(false);
  // Counted, not read from `relatedTarget`: Safari sends none, and every child the drag crosses
  // fires its own enter and leave.
  const dragDepth = useRef(0);
  // The skill menu (or the audience popover) was open when this tap began: the open layer closes
  // on that pointerdown, and the click that follows must not open it again (a tap toggles it).
  const skillsWasOpen = useRef(false);
  const audienceWasOpen = useRef(false);

  // `preventScroll`: the field is docked and always in view; on iOS a plain focus lets Safari pan the
  // whole page for the keyboard (use-keyboard-viewport, owner 2026-12-10).
  const focusText = () => textRef.current?.focus({ preventScroll: true });

  // The text grows with its content. A DOM write, no state: measured before paint.
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = "auto";
    const needed = el.scrollHeight;
    el.style.height = needed > 0 ? `${Math.min(needed, TEXT_MAX_HEIGHT)}px` : "";
  }, [value]);

  // A skill picked (the menu, a skill chip) arrives as `bar.picked`: focus goes to the next step.
  // Simulate or Edit with no video: +, because the text would open the phone's keyboard.
  const pickedLabel = bar?.picked?.label ?? null;
  const lastPicked = useRef(pickedLabel);
  useEffect(() => {
    if (pickedLabel && pickedLabel !== lastPicked.current) {
      if ((tool === "test" || tool === "edit") && !video) plusRef.current?.focus();
      else textRef.current?.focus({ preventScroll: true });
    }
    lastPicked.current = pickedLabel;
  }, [pickedLabel, tool, video]);

  /** A picked or dropped video: checked here, so a refused file never reaches the composer. */
  const takeVideo = (file: File) => {
    const problem = validateVideo(file);
    setPickError(problem);
    if (!problem) onVideoChange(file);
  };

  const removeVideo = () => {
    setPickError(null);
    onVideoChange(null);
    focusText();
  };

  const sendEnabled = canSend && online && !busy && !finishing;
  // While a run finishes the arrow shows, off: never the spinner a busy send shows in its place.
  const sendBusy = busy && !finishing;
  const shown = (list: Array<string | null>) => list.filter((m): m is string => Boolean(m));
  const shownErrors = shown([pickError, ...errors]);
  const shownNotes = shown(notes);
  const hasMessages = shownErrors.length + shownNotes.length > 0;
  const errorsId = `${uid}-errors`;
  const pickedId = `${uid}-picked`;

  /** A pointer tap that began while the control's layer was open only closed it. A keyboard click
   *  (detail 0) never carries a stale flag. */
  const tapOnlyClosed = (wasOpen: React.RefObject<boolean>, e: React.MouseEvent) => {
    const closed = e.detail > 0 && wasOpen.current;
    wasOpen.current = false;
    return closed;
  };

  // Clicked inside the tap: iOS Safari drops a picker opened any later.
  const openPicker = () => pickerRef.current?.click();
  // Simulate or Edit picked and nothing staged: "+" is the only way on, so it says so.
  const addVideoPill = (tool === "test" || tool === "edit") && !video;
  // A video staged with the editor open: Simulate or Edit, a choice above the text. While it shows,
  // it is what the send does, so the toolbar's tag steps back to Skills.
  const videoChoice = video ? (bar?.videoSkill ?? null) : null;
  const picked = videoChoice ? null : (bar?.picked ?? null);

  // Closed, as the Claude app's field when nothing is in it (owner 2026-12-10, "make also the collapsed
  // state of it same as claude when closed"): on a phone, one row, a full pill, + · the text · send
  // (`data-collapsed`, the classes below; from md up nothing changes). Open while anything in the field
  // has the focus, and whenever it holds something: text, a file, a picked skill, a brief, a message, an
  // open menu. Leaving the field closes it a moment later, not at once: on a phone the text loses the
  // focus as a tap on Skills begins, and closing then would take Skills from under the finger.
  const [focused, setFocused] = useState(false);
  // Closing waits CLOSE_AFTER_MS: a tap on Skills blurs the text first, and on a phone the field is still
  // riding the keyboard down (200 ms, globals.css): it closes once it has landed, never on the way.
  const blurTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
  }, []);
  const collapsed =
    !focused &&
    value === "" &&
    !(tool === "test" && brief) &&
    !evidence &&
    !video &&
    !picked &&
    !addVideoPill &&
    !hasMessages &&
    !moreOpen &&
    !bar?.audience.open &&
    !dragging;
  // Closing is in motion on a phone (field-close-motion.ts, handoff 2026-12-11): the open field's shape is
  // read after every commit while it is open, and the commit that closes it animates from that shape to the
  // pill. Opening again stays at once (the keyboard's rise carries it), and stops a close on its way.
  // Only a phone's field changes shape when it closes, so only there is it read. And only while it holds
  // nothing but its text row and toolbar, empty: a commit that closes it and also takes a row away (an
  // error line, a video, a brief, the draft, cleared while the focus is elsewhere) closes it at once, as
  // before, rather than gliding over an empty band of glass.
  const formRef = useRef<HTMLFormElement>(null);
  const ghostsRef = useRef<HTMLDivElement>(null);
  const openShape = useRef<FieldShape | null>(null);
  const closing = useRef<Animation[]>([]);
  const wasCollapsed = useRef(collapsed);
  const onlyText =
    value === "" && !(tool === "test" && brief) && !evidence && !video && !videoChoice && !addVideoPill && !hasMessages;
  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const was = wasCollapsed.current;
    wasCollapsed.current = collapsed;
    if (was !== collapsed) {
      for (const a of closing.current) a.cancel();
      closing.current = [];
      ghostsRef.current?.replaceChildren();
      if (collapsed && openShape.current) {
        closing.current = runFieldClose(form, openShape.current, ghostsRef.current);
        if (closing.current.length > 0) onCloseMotion?.(FIELD_CLOSE_MS);
      }
    }
    // After a close on its way is stopped (above), so the shape read is the open field's own.
    openShape.current = !collapsed && onlyText && onPhone() ? readFieldShape(form) : null;
  });
  useEffect(
    () => () => {
      for (const a of closing.current) a.cancel();
    },
    [],
  );

  const onFieldFocus = () => {
    if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
    blurTimer.current = null;
    setFocused(true);
  };
  const onFieldBlur = (e: React.FocusEvent<HTMLFormElement>) => {
    const form = e.currentTarget;
    if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
    blurTimer.current = window.setTimeout(() => {
      blurTimer.current = null;
      if (!form.contains(document.activeElement)) setFocused(false);
    }, CLOSE_AFTER_MS);
  };

  // "+" is one button in both of its looks ("Add video" is the same node, widened), so a keyboard
  // user's focus on it survives the change when the picker stages a video.
  const plus = (
    <button
      ref={plusRef}
      type="button"
      aria-label="Add a video"
      onClick={openPicker}
      className={
        addVideoPill
          ? `${SQUARE} gap-1.5 bg-action pl-2 pr-3 text-meta font-[560] text-action-foreground hover:bg-action/90 max-md:h-9 max-md:rounded-full max-md:pl-3 max-md:pr-3.5`
          : `${SQUARE} w-8 text-foreground hover:bg-hover ${PHONE_CIRCLE}`
      }
    >
      <PlusIcon size={addVideoPill ? 15 : 18} strokeWidth={2} aria-hidden />
      {addVideoPill && "Add video"}
    </button>
  );

  // The skill menu's trigger props, on the Skills control and on the picked tag's label alike.
  const skillsTrigger = {
    type: "button" as const,
    "data-field-skills": "",
    "aria-haspopup": "dialog" as const,
    "aria-expanded": moreOpen,
    onPointerDown: () => {
      skillsWasOpen.current = moreOpen;
    },
    onClick: (e: React.MouseEvent) => {
      if (tapOnlyClosed(skillsWasOpen, e)) return;
      onOpenMore();
    },
  };

  const skills = picked ? (
    // The picked skill in Skills' place: a soft tag. Its label reopens the menu (to change it);
    // its cross puts back chat. Named for the skill alone; no price (owner 2026-12-09: no credits).
    <span
      data-part="picked-skill"
      // Never shrinks: the skill is what the send runs. The audience's handle
      // truncates instead when a phone's row is crowded.
      className="inline-flex h-8 shrink-0 items-center rounded-md bg-active text-foreground max-md:h-9 max-md:rounded-full"
    >
      <button
        {...skillsTrigger}
        aria-label={picked.label}
        className="tap-44 flex h-8 items-center whitespace-nowrap rounded-l-md pl-2.5 pr-1 text-reading font-[560] leading-none max-md:h-9 max-md:rounded-l-full max-md:pl-3.5"
      >
        <span>{picked.label}</span>
      </button>
      <button
        type="button"
        aria-label={`Remove ${picked.label}`}
        onClick={() => {
          setPickError(null);
          bar?.onClearPicked();
          focusText();
        }}
        className="tap-44 mr-1 flex size-6 shrink-0 items-center justify-center rounded-sm text-foreground-secondary transition-colors duration-150 hover:bg-active hover:text-foreground max-md:mr-1.5 max-md:rounded-full"
      >
        <CloseIcon size={13} strokeWidth={2.4} aria-hidden />
      </button>
      {/* Send's description too, so a keyboard user hears what the send spends. */}
      <span hidden id={pickedId}>
        {picked.label}
      </span>
    </span>
  ) : (
    <button
      {...skillsTrigger}
      aria-label="Skills"
      className={`${SQUARE} gap-1.5 px-2.5 text-reading font-[480] text-foreground hover:bg-hover aria-expanded:bg-active ${PHONE_PILL} max-md:aria-expanded:bg-active`}
    >
      <SkillsIcon size={16} strokeWidth={1.9} aria-hidden />
      Skills
    </button>
  );

  const audience = bar ? (
    <button
      type="button"
      aria-label={`Audience: ${bar.audience.label}`}
      aria-haspopup="dialog"
      aria-expanded={bar.audience.open}
      // As the skill menu's guard: on desktop the popover closes on this pointerdown, and the
      // click that follows must not open it again.
      onPointerDown={() => {
        audienceWasOpen.current = bar.audience.open;
      }}
      onClick={(e) => {
        if (tapOnlyClosed(audienceWasOpen, e)) return;
        bar.audience.onOpen();
      }}
      // A quiet text button, as the Claude app's model picker: no fill until hovered or open.
      className={`tap-44 inline-flex h-8 min-w-0 items-center gap-1.5 rounded-md px-2 text-reading font-[480] leading-none text-foreground transition-colors duration-150 hover:bg-hover aria-expanded:bg-active ${PHONE_PILL} max-md:aria-expanded:bg-active`}
    >
      {/* On a phone the pill is the name alone, as the Claude app's model picker (owner 2026-12-09:
          "the audience really simple"); the icon and the chevron from md up. */}
      <AudienceIcon size={16} strokeWidth={1.9} aria-hidden className="shrink-0 max-md:hidden" />
      {/* The handle is what matters: the prefix shows from 768 up only. On a phone whose row also
          holds "Add video" and the picked skill there is no room for a readable handle, so the
          icon stands alone there. The name keeps all of it. */}
      <span className={cn("min-w-0 truncate", addVideoPill && picked && "max-md:hidden")}>
        <span className="max-md:hidden">{"Audience: "}</span>
        {bar.audience.label}
      </span>
      <ChevronIcon size={13} strokeWidth={2.2} aria-hidden className="shrink-0 rotate-90 opacity-70 max-md:hidden" />
    </button>
  ) : null;

  const text = (
    <textarea
      ref={textRef}
      rows={1}
      value={value}
      onChange={(e) => {
        setPickError(null);
        onChange(e.target.value);
      }}
      onKeyDown={(e) => {
        // Backspace in an empty text lets the picked skill go, as the tag's cross does. A fresh
        // press only: a key held down to clear a long text must not take the skill with it.
        if (picked && e.key === "Backspace" && value === "" && !e.repeat) {
          e.preventDefault();
          bar?.onClearPicked();
          return;
        }
        onKeyDown(e);
      }}
      placeholder={placeholder}
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      aria-describedby={hasMessages ? errorsId : undefined}
      // Full width on its own row, inset 6 so the text starts just inside the toolbar's "+". On a
      // phone 17px, as the app's (never under 16: iOS Safari zooms into a smaller field), 12 in.
      className="block w-full resize-none bg-transparent px-1.5 py-1 text-title font-[430] leading-6 text-foreground placeholder:text-foreground-muted focus:outline-none max-md:px-1 max-md:text-lead max-md:placeholder:text-foreground/55"
    />
  );

  const send = (
    <Button
      data-part="field-send"
      // While a run streams this is Stop: a plain button whose click also cancels the
      // default action, because Stop ends the stream at once and the same node is a
      // submit again before the click's default action runs (composer.tsx, the second
      // billed run).
      type={streaming ? "button" : "submit"}
      variant="primary"
      size="sm"
      aria-label={streaming ? "Stop the run" : sendLabel}
      // The picked skill ("Hooks"), or the video choice's.
      aria-describedby={!streaming && (picked || videoChoice) ? pickedId : undefined}
      disabled={!streaming && !sendEnabled}
      loading={!streaming && sendBusy}
      onClick={
        streaming
          ? (e) => {
              e.preventDefault();
              onStop(e);
            }
          : undefined
      }
      className={cn(
        "tap-44 h-8 min-h-0 w-8 min-w-0 shrink-0 rounded-md p-0 next:rounded-md next:shadow-none",
        // Off: still the ink square, faded, so the eye finds the send whether or not it can fire
        // (the Claude app's way). Never the grey tint the other controls wear.
        "disabled:opacity-25 disabled:shadow-none next:disabled:opacity-25",
        // Phone (the Claude app's, owner 2026-12-09): a 36 circle. While a run streams it is Stop as
        // the app draws it: the square in full ink on the soft tint, not the ink fill.
        "max-md:size-9! max-md:rounded-full!",
        streaming && "max-md:bg-hover! max-md:text-foreground! max-md:hover:bg-active!",
      )}
    >
      {streaming ? <StopIcon aria-hidden /> : sendBusy ? null : <SendIcon size={17} strokeWidth={2.4} aria-hidden />}
    </Button>
  );

  return (
    <div ref={anchorRef} className="relative">
      {slashMenu}
      <form
        ref={formRef}
        data-testid="thread-field"
        data-dragging={dragging || undefined}
        data-collapsed={collapsed || undefined}
        onFocus={onFieldFocus}
        onBlur={onFieldBlur}
        onSubmit={(e) => {
          setPickError(null);
          onSubmit(e);
        }}
        onDragEnter={(e) => {
          if (!Array.from(e.dataTransfer?.types ?? []).includes("Files")) return;
          dragDepth.current += 1;
          setDragging(true);
        }}
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) e.preventDefault();
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          dragDepth.current = 0;
          setDragging(false);
          const files = Array.from(e.dataTransfer?.files ?? []);
          if (files.length === 0) return;
          e.preventDefault();
          // One attachment at a time: a drop that holds a video stages that video only (the first
          // one); without a video, the first other file goes to the composer (the profile read).
          // Anything else is ignored.
          const firstVideo = files.find(looksLikeVideo);
          if (firstVideo) {
            takeVideo(firstVideo);
            return;
          }
          setPickError(null);
          const firstOther = files[0];
          if (firstOther) onDropFile(firstOther);
        }}
        className={cn(CARD, CLOSED, dragging && "ring-2 ring-[color:var(--focus-ring)]")}
        style={GLASS}
      >
        {tool === "test" && brief && (
          <div data-testid="field-brief" className="flex items-start gap-2 px-1.5 pb-2">
            <div className="min-w-0 flex-1">
              <p className="text-meta text-foreground-secondary">Shoot this hook, then add the video</p>
              <p className="text-ui font-[560] text-foreground">&ldquo;{brief.hookLine}&rdquo;</p>
            </div>
            {onDismissBrief && (
              <IconButton
                surface="quiet"
                aria-label="Dismiss hook brief"
                onClick={() => {
                  onDismissBrief();
                  // With no video yet the next step is +, not the text (which would open the
                  // phone's keyboard).
                  if (video) focusText();
                  else plusRef.current?.focus();
                }}
                className="h-7 w-7 [&_svg]:size-[14px]"
              >
                <CloseIcon strokeWidth={2.2} aria-hidden />
              </IconButton>
            )}
          </div>
        )}

        {evidence && (
          <div data-testid="field-evidence" className="flex pb-2.5">
            <span className="inline-flex h-8 min-w-0 max-w-full items-center gap-1.5 rounded-md bg-surface-sunken pl-2.5 pr-1 text-meta font-[560] text-foreground">
              <DocIcon size={16} aria-hidden className="shrink-0 text-foreground-secondary" />
              <span className="min-w-0 truncate">{evidence.name}</span>
              <IconButton
                surface="quiet"
                aria-label="Remove attachment"
                onClick={() => {
                  onRemoveEvidence();
                  focusText();
                }}
                className="h-6 w-6 [&_svg]:size-[13px]"
              >
                <CloseIcon strokeWidth={2.2} aria-hidden />
              </IconButton>
            </span>
          </div>
        )}

        {video && <VideoTile file={video} onRemove={removeVideo} />}

        {videoChoice && (
          // What the staged video is sent to: the pressed one is what the send does. Each is named
          // for its skill alone; the pressed one's words are also send's
          // description. The video itself is let go by its tile's cross.
          <div role="group" aria-label="What to do with this video" className="flex gap-1.5 pb-2">
            {VIDEO_SKILLS.map(({ id, label }) => {
              const selected = videoChoice.picked === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={selected}
                  aria-label={label}
                  disabled={id === "test" && !videoChoice.simulate}
                  onClick={() => {
                    setPickError(null);
                    videoChoice.onPick(id);
                  }}
                  className={toolClass(selected)}
                >
                  <span id={selected ? pickedId : undefined}>
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Row 1: the text, alone and full width. */}
        {text}

        {/* Row 2, the toolbar: + · Skills (or the picked skill) · the audience · send. */}
        <div data-part="field-toolbar" className="mt-2.5 flex items-center gap-1.5 max-md:gap-2">
          {plus}
          {skills && <span data-open-only="" className="contents">{skills}</span>}
          {audience && <span data-open-only="" className="contents">{audience}</span>}
          <span data-open-only="" className="flex-1" />
          {send}
        </div>


        {hasMessages && (
          // In line with the text (its own `px-1.5`).
          <div id={errorsId} className="px-1.5 pt-2">
            {shownErrors.map((message, i) => (
              <p key={`e${i}-${message}`} role="alert" className="text-meta text-error">
                {message}
              </p>
            ))}
            {shownNotes.map((message, i) => (
              <p key={`n${i}-${message}`} role="alert" className="text-meta text-foreground-secondary">
                {message}
              </p>
            ))}
          </div>
        )}

        <input
          ref={pickerRef}
          type="file"
          accept={VIDEO_ACCEPT}
          aria-label="Choose a video file"
          tabIndex={-1}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            // Cleared, so picking the same file again still fires a change.
            e.target.value = "";
            if (file) takeVideo(file);
          }}
        />
      </form>
      {/* The Skills and audience pills' copies while the card closes (field-close-motion.ts): they fade
          where the pills were. Filled and emptied by the motion only, never by React. */}
      <div ref={ghostsRef} data-part="field-ghosts" aria-hidden inert className="pointer-events-none absolute inset-0 md:hidden" />
    </div>
  );
}
