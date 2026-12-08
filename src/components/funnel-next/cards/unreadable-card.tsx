"use client";

import { useId, useState, type FormEvent } from "react";

import { FIELD_BOX, FIELD_INPUT } from "@/components/start/start-parts";
import { Button } from "@/components/ui/button";
import { readHandle, type FunnelHandle } from "@/lib/funnel-next/handle";
import { INSTAGRAM_IN_FUNNEL } from "@/lib/funnel-next/platforms";
import type { FunnelPlatform } from "@/lib/funnel-next/step";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";

import { CardTitle } from "./card-title";

const w = FUNNEL_WORDS.unreadable;

/** Their own handle could not be read (private, unknown, no posts, too few): one sentence, then a creator's @.
 *  The failed read made no audience, so the free build is still theirs (spec §1, §3). The field is /start's
 *  handle field (FIELD_BOX + FIELD_INPUT, its "@"), with the creator field's own words. */
export function UnreadableCard({ handle, platform, onCreator }: { handle: string; platform: FunnelPlatform; onCreator(ref: FunnelHandle): void }) {
  const id = useId();
  const lineId = `${id}-line`;
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const go = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const ref = readHandle(value, platform);
    if (!ref || (ref.platform === "instagram" && !INSTAGRAM_IN_FUNNEL)) return setInvalid(true);
    onCreator(ref);
  };
  return (
    <form className="flex flex-col gap-4" onSubmit={go} noValidate>
      {/* An alert: the focused title (the next step) does not say why the build stopped; this line does. */}
      <p role="alert" className="text-[17px] font-[600] text-foreground">
        {w.lead(handle)}
      </p>
      <CardTitle>{w.offer}</CardTitle>
      <label htmlFor={id} className="sr-only">
        {w.field.label}
      </label>
      <div className={FIELD_BOX}>
        <span aria-hidden className="text-[17px] text-foreground-muted">
          @
        </span>
        <input
          id={id}
          className={FIELD_INPUT}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder={w.field.placeholder}
          value={value}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? lineId : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setInvalid(false);
          }}
        />
      </div>
      <Button type="submit" variant="primary" size="lg" disabled={value.trim().length === 0}>
        {w.go}
      </Button>
      {invalid && (
        <p id={lineId} role="alert" className="text-ui text-foreground-secondary">
          {w.field.invalid}
        </p>
      )}
    </form>
  );
}
