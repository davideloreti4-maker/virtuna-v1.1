"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useVideoUpload } from "@/hooks/use-video-upload";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { VIDEO_ACCEPT, VIDEO_MAX_BYTES } from "@/lib/video-file";

import { CardTitle } from "./card-title";

const w = FUNNEL_WORDS.upload;

/** The upload limit in words ("200 MB"): `VIDEO_MAX_BYTES`, the app's limit, the `videos` bucket's `file_size_limit`
 *  (209715200). */
const LIMIT = `${Math.round(VIDEO_MAX_BYTES / (1024 * 1024))} MB`;

/** Storage refused the file for its size: a 413 (over the bucket's limit, or the project's own upload cap, 50 MB on
 *  Supabase's Free plan), carried as the upload's cause, or Storage's words for it. */
function refusedForSize(e: unknown): boolean {
  const cause = (e as { cause?: { status?: unknown; statusCode?: unknown } } | null)?.cause;
  if (cause?.status === 413 || cause?.statusCode === "413") return true;
  return e instanceof Error && /exceeded the maximum allowed size|payload too large|entity too large/i.test(e.message);
}

/**
 * The creator path's first Test, and the own path's when the latest post is missing (spec §1, §3). The picker is the
 * app's own Test field's (thread-field.tsx): a hidden file input opened by the card's one ink button. A file over the
 * upload limit is not sent; Storage refusing one for its size says the same. The failure line is always in the card
 * (a live region added with its words may not be announced), empty until it speaks; the picker stays ready.
 */
export function UploadCard({ lead, userId, onUploaded }: { lead: string; userId: string; onUploaded(storagePath: string): void }) {
  const { upload } = useVideoUpload();
  const picker = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  // The failure line's words: the upload did not finish, or the file is too big.
  const [said, setSaid] = useState<string | null>(null);
  const pick = async (file: File | undefined) => {
    if (!file || busy) return;
    if (file.size > VIDEO_MAX_BYTES) return setSaid(w.tooBig(LIMIT));
    setBusy(true);
    setSaid(null);
    try {
      onUploaded(await upload(file, userId));
    } catch (e) {
      console.error("[funnel] upload failed", e);
      setSaid(refusedForSize(e) ? w.tooBig(LIMIT) : w.failed);
    } finally {
      setBusy(false);
    }
  };
  // The button was disabled while the upload ran, which drops its focus: after a failure it is the way on again.
  useEffect(() => {
    if (said && !busy) button.current?.focus();
  }, [said, busy]);
  return (
    <div className="flex flex-col gap-4">
      <CardTitle>{w.title}</CardTitle>
      <p className="text-ui text-foreground-secondary">{lead}</p>
      <Button ref={button} variant="primary" size="lg" disabled={busy} onClick={() => picker.current?.click()}>
        {busy ? w.uploading : w.pick}
      </Button>
      <p role="status" data-funnel-upload-failed="" className={said ? "text-ui text-foreground-secondary" : "sr-only"}>
        {said ?? ""}
      </p>
      <input
        ref={picker}
        type="file"
        accept={VIDEO_ACCEPT}
        aria-label={w.pick}
        tabIndex={-1}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Cleared, so picking the same file again (after a failed upload) still fires a change.
          e.target.value = "";
          void pick(file);
        }}
      />
    </div>
  );
}
