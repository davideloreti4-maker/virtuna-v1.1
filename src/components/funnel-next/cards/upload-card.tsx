"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { useVideoUpload } from "@/hooks/use-video-upload";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { VIDEO_ACCEPT } from "@/lib/video-file";

import { CardTitle } from "./card-title";

const w = FUNNEL_WORDS.upload;

/**
 * The creator path's first Test, and the own path's when the latest post is missing (spec §1, §3). The picker is the
 * app's own Test field's (thread-field.tsx): a hidden file input opened by the card's one ink button. The failure
 * line is always in the card (a live region added with its words may not be announced), empty until it speaks.
 */
export function UploadCard({ lead, userId, onUploaded }: { lead: string; userId: string; onUploaded(storagePath: string): void }) {
  const { upload } = useVideoUpload();
  const picker = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pick = async (file: File | undefined) => {
    if (!file || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      onUploaded(await upload(file, userId));
    } catch (e) {
      console.error("[funnel] upload failed", e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  // The button was disabled while the upload ran, which drops its focus: after a failure it is the way on again.
  useEffect(() => {
    if (failed && !busy) button.current?.focus();
  }, [failed, busy]);
  return (
    <div className="flex flex-col gap-4">
      <CardTitle>{w.title}</CardTitle>
      <p className="text-ui text-foreground-secondary">{lead}</p>
      <Button ref={button} variant="primary" size="lg" disabled={busy} onClick={() => picker.current?.click()}>
        {busy ? w.uploading : w.pick}
      </Button>
      <p role="status" data-funnel-upload-failed="" className={failed ? "text-ui text-foreground-secondary" : "sr-only"}>
        {failed ? w.failed : ""}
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
