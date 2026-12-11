"use client";

import * as React from "react";
import { useId, useRef, useState } from "react";

import { ErrorLine } from "@/components/you-next/row-parts";
import { useAddPosted, type PostedPiece } from "@/hooks/queries/use-posted";
import { parsePostLink } from "@/lib/posted/posted";
import { POSTED_STRINGS } from "@/lib/posted/posted-words";

/**
 * "Posted it?" once (spec 2026-11-24-after-posting §3.1): the link field's rules and the request behind it, shared
 * by every place a link is added. The result page's card opens the field in place (`posted-ask.tsx`, sent from
 * `after-posting.tsx`); a Library row's menu opens it in the sheet (`posted-sheet.tsx`: on a phone the Claude app's
 * sheet, from 768 Claude desktop's small dialog). Each place draws its own field, button and Cancel; what they do
 * lives here.
 *
 * - Enter or the submit button sends it. An empty link, or one that is not a TikTok link (`parsePostLink`), says
 *   "That's not a TikTok link." under the field (tied to it), puts the focus back in the field and sends nothing.
 *   The server's refusals have their own words (`useAddPosted`), under the field the same way; the link stays.
 *   Typing in the field clears the words.
 * - While the request runs the button waits (`aria-disabled` and `aria-busy`, never `disabled`: the focus stays),
 *   the field is read-only and a second submit sends nothing. The way out (Cancel, Escape, a sheet's scrim) is the
 *   caller's, and waits too (`isSending`): an answer must have a field to land in.
 * - The field's state is mounted with the open form, so each opening starts empty.
 */

/** Sends the link; `refused` gets the words to show when the server says no. */
export type Send = (url: string, refused: (words: string) => void) => void;

export interface PostedSend {
  /** A request is out (what the render shows). */
  busy: boolean;
  /** A request is out as of the last submit, not the last render: what a way out checks. */
  isSending(): boolean;
  send: Send;
}

/**
 * The request: one at a time. `onAdded` runs once the piece's entry already holds the link (`useAddPosted` waits
 * for the page's observers), so the caller can close what held the field.
 */
export function usePostedSend(piece: PostedPiece, onAdded?: () => void): PostedSend {
  const add = useAddPosted();
  // Two submits can land before a render: `sending` is read at the submit, `busy` is what the render shows, set in
  // the same tap (the mutation's own state reaches the render a tick later).
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  const send: Send = (url, refused) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    add.mutate(
      { piece, url },
      {
        onSuccess: () => {
          sending.current = false;
          setBusy(false);
          onAdded?.();
        },
        onError: (error) => {
          sending.current = false;
          setBusy(false);
          refused(error.message);
        },
      },
    );
  };
  return { busy, isSending: () => sending.current, send };
}

export interface PostedField {
  /** Spread on the `<form>`. */
  form: { noValidate: true; onSubmit(event: React.FormEvent): void };
  /** Spread on the submit button. */
  submit: { type: "submit"; "aria-disabled"?: true; "aria-busy"?: true };
  /** For `PostedLinkInput` and `PostedFieldError`. */
  id: string;
  text: string;
  busy: boolean;
  error: string | null;
  errorId: string;
  onChange(event: React.ChangeEvent<HTMLInputElement>): void;
}

/**
 * The field's text, its check and its words. `fieldRef` is the caller's (it focuses the field on open) and goes on
 * `PostedLinkInput`: a refused link puts the focus back in it.
 */
export function usePostedField({
  busy,
  onSend,
  fieldRef,
}: {
  busy: boolean;
  onSend: Send;
  fieldRef: React.RefObject<HTMLInputElement | null>;
}): PostedField {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const errorId = `${id}-error`;

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const url = parsePostLink(text);
    if (url === null) {
      setError(POSTED_STRINGS.notTiktok);
      fieldRef.current?.focus();
      return;
    }
    setError(null);
    onSend(url, setError);
  };

  return {
    form: { noValidate: true, onSubmit },
    submit: { type: "submit", ...(busy ? { "aria-disabled": true, "aria-busy": true } : {}) },
    id: `${id}-link`,
    text,
    busy,
    error,
    errorId,
    onChange: (event) => {
      setText(event.target.value);
      if (error) setError(null);
    },
  };
}

/** The field, its attributes once, and its label (read aloud, not drawn: the placeholder shows what to paste). */
export function PostedLinkInput({
  field,
  inputRef,
  className,
}: {
  field: PostedField;
  inputRef: React.Ref<HTMLInputElement>;
  className: string;
}): React.JSX.Element {
  return (
    <>
      <label htmlFor={field.id} className="sr-only">
        {POSTED_STRINGS.field}
      </label>
      <input
        id={field.id}
        ref={inputRef}
        // Text with the URL keyboard: a `url` input rewrites its own value (it strips spaces and line breaks), so
        // what the field holds would not be what the creator sees or what is checked.
        type="text"
        inputMode="url"
        value={field.text}
        placeholder={POSTED_STRINGS.placeholder}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        readOnly={field.busy}
        aria-invalid={field.error ? true : undefined}
        aria-describedby={field.error ? field.errorId : undefined}
        onChange={field.onChange}
        className={className}
      />
    </>
  );
}

/** What is wrong with the link, under the field and tied to it; nothing when nothing is. */
export function PostedFieldError({ field }: { field: PostedField }): React.JSX.Element | null {
  return field.error ? <ErrorLine id={field.errorId}>{field.error}</ErrorLine> : null;
}
