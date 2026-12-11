"use client";

import { InstagramLogo, TiktokLogo } from "@phosphor-icons/react";
import { useId, useState, type ClipboardEvent } from "react";

import { FIELD_BOX, FIELD_INPUT, FieldError, StepTitle } from "@/components/start/start-parts";
import { Button } from "@/components/ui/button";
import { readHandle } from "@/lib/funnel-next/handle";
import { V3_WORDS } from "@/lib/funnel-v3/words";
import { cn } from "@/lib/utils";

const W = V3_WORDS.account;
type Platform = "tiktok" | "instagram";
const PLATFORMS = [
  { id: "tiktok", label: W.tiktok, Logo: TiktokLogo },
  { id: "instagram", label: W.instagram, Logo: InstagramLogo },
] as const;

/**
 * What's your account? The TikTok / Instagram switch (each with its logo) and the @ field. A pasted profile link is
 * read as it lands (`readHandle`): the field shows its handle and the switch its site. A typed link sets the switch
 * too; a link that is not a profile says so under the field once it was pasted or the field was left (a handle never
 * holds a "/"). Nothing is fetched. Continue sits directly under the field, so it stays above the phone keyboard (no
 * `Push` on this screen), dimmed until the handle reads.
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

  /** A profile link pasted: its handle in the field, its site on the switch. Anything else pastes as it is. */
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    setChecked(true);
    const text = e.clipboardData?.getData("text") ?? "";
    const link = text.includes("/") ? readHandle(text, platform) : null;
    if (!link) return;
    e.preventDefault();
    setRaw(link.handle);
    setPlatform(link.platform);
  };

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
        {PLATFORMS.map(({ id: p, label, Logo }) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={shown === p}
            onClick={() => setPlatform(p)}
            className={cn(
              "flex h-10 items-center justify-center gap-2 rounded-xl text-ui font-[560]",
              shown === p ? "bg-surface text-foreground shadow-[var(--shadow-rest)]" : "text-foreground-secondary",
            )}
          >
            <Logo aria-hidden size={16} weight="fill" />
            {label}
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
          onPaste={paste}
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
