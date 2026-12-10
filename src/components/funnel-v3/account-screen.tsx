"use client";

import { useId, useState } from "react";

import { FIELD_BOX, FIELD_INPUT, FieldError, StepTitle } from "@/components/start/start-parts";
import { Button } from "@/components/ui/button";
import { readHandle } from "@/lib/funnel-next/handle";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import { cn } from "@/lib/utils";

const W = V3_WORDS.account;
type Platform = "tiktok" | "instagram";

/**
 * What's your account? The TikTok / Instagram switch, the @ field and, once two characters read as a handle, the echo
 * card. A pasted profile link sets the switch (`readHandle`); a link that is not a profile says so under the field
 * once it was pasted or the field was left (a handle never holds a "/"). Nothing is fetched. Continue sits directly
 * under the field, so it stays above the phone keyboard (no `Push` on this screen), dimmed until the handle reads.
 *
 * `compact`: the same step inside a card on Home's first run (part 2): no step title (its h1, its line, its top
 * margin; the card names the step) and no growing to fill a screen.
 */
export function AccountScreen({
  handle: kept,
  platform: keptPlatform,
  onDone,
  onNoAccount,
  compact = false,
}: {
  handle?: string;
  platform?: Platform;
  onDone(a: { handle: string; platform: Platform }): void;
  onNoAccount(): void;
  compact?: boolean;
}) {
  const id = useId();
  const errorId = `${id}-e`;
  const [platform, setPlatform] = useState<Platform>(keptPlatform ?? "tiktok");
  const [raw, setRaw] = useState(kept ?? "");
  const [checked, setChecked] = useState(false);
  const read = raw.trim().length >= 2 ? readHandle(raw, platform) : null;
  const invalid = checked && read === null && raw.includes("/");
  const shown = read?.platform ?? platform;
  const label = shown === "instagram" ? W.instagram : W.tiktok;
  return (
    <form
      noValidate
      className={compact ? "flex flex-col" : "flex flex-1 flex-col"}
      onSubmit={(e) => {
        e.preventDefault();
        if (!read) return setChecked(true);
        onDone({ handle: read.handle, platform: read.platform ?? platform });
      }}
    >
      {!compact && <StepTitle title={W.title} line={W.line} />}
      <div role="radiogroup" className={cn("grid grid-cols-2 rounded-2xl bg-surface-sunken p-1", !compact && "mt-6")}>
        {(["tiktok", "instagram"] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={shown === p}
            onClick={() => setPlatform(p)}
            className={cn(
              "h-10 rounded-xl text-ui font-[560]",
              shown === p ? "bg-surface text-foreground shadow-[var(--shadow-rest)]" : "text-foreground-secondary",
            )}
          >
            {p === "tiktok" ? W.tiktok : W.instagram}
          </button>
        ))}
      </div>
      <label htmlFor={id} className="sr-only">
        {W.fieldLabel}
      </label>
      <div className={cn(FIELD_BOX, "mt-3")}>
        <span aria-hidden className="text-[17px] text-foreground-muted">
          @
        </span>
        <input
          id={id}
          className={FIELD_INPUT}
          value={raw}
          onChange={(e) => setRaw(e.target.value.replace(/^@+/, ""))}
          onPaste={() => setChecked(true)}
          onBlur={() => setChecked(true)}
          placeholder={W.placeholder}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
          maxLength={120}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? errorId : undefined}
        />
      </div>
      {invalid ? <FieldError id={errorId}>{W.invalid}</FieldError> : null}
      {read ? (
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-[var(--shadow-rest)]">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-ui font-[640] text-foreground">
            {read.handle[0]!.toUpperCase()}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-ui font-[640] text-foreground">@{read.handle}</span>
            <span className="text-meta text-foreground-secondary">{W.echo(label)}</span>
          </span>
        </div>
      ) : null}
      <p className="mt-3 text-meta text-foreground-secondary">{W.readOnly}</p>
      <Button type="submit" variant="primary" size="xl" className="mt-4 w-full" disabled={!read}>
        {W.continue}
      </Button>
      <button
        type="button"
        onClick={onNoAccount}
        className="mt-3 h-11 rounded-xl text-ui font-[560] text-foreground-secondary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--focus-ring)]"
      >
        {W.noAccount}
      </button>
    </form>
  );
}
