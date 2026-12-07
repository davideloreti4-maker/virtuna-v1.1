"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { TextAction } from "@/components/auth-next/auth-parts";
import { FIELD_BOX, FIELD_INPUT } from "@/components/start/start-parts";
import { Button } from "@/components/ui/button";
import { isGoogleOAuthAvailable } from "@/lib/auth/in-app-browser";
import { OTP_LENGTH, sendOtp, verifyOtp } from "@/lib/auth/otp";
import { readAnswers } from "@/lib/funnel-next/answers";
import { sendClaimCode, verifyClaimCode } from "@/lib/funnel-next/claim-code";
import { clearLinkMark, linkFailedHere } from "@/lib/funnel-next/link-return";
import { reload } from "@/lib/funnel-next/navigate";
import { PLAN_MOVE_READY, RESTORE_RETRY, RESTORE_SAID, restorePlan } from "@/lib/funnel-next/restore";
import { FUNNEL_WORDS } from "@/lib/funnel-next/words";
import { browserStorage } from "@/lib/onboarding/browser-storage";
import { beginGoogleLink } from "@/lib/onboarding/claim-account";

import { CardTitle, focusOnMount } from "./card-title";

const w = FUNNEL_WORDS.account;

/** `code`: Supabase sent the email-change code (the user id stays). `taken-code`: the address has an account and a
 *  sign-in code went there (the plan move, only while `PLAN_MOVE_READY`). */
type Phase = "email" | "code" | "taken-code";
type Sent = { userId: string; email: string; phase: Exclude<Phase, "email"> };

/**
 * The code on its way, kept for this tab with the user it was sent for: the card mounts again while the buyer saves
 * (the pay-first build lands and the page moves to the audience; the creator path's upload comes between), and the code
 * already sent is still the one to type. Another user's entry (or one naming none) is not theirs: a new visitor never
 * opens at the code with someone else's address. Gone once saved, or on "Use a different email".
 */
const SENT_KEY = "attila.funnel.claim";

function readSent(userId: string): Sent | null {
  try {
    const raw = JSON.parse(browserStorage("session")?.getItem(SENT_KEY) ?? "null") as Partial<Sent> | null;
    if (
      raw &&
      raw.userId === userId &&
      typeof raw.email === "string" &&
      raw.email.includes("@") &&
      (raw.phase === "code" || raw.phase === "taken-code")
    ) {
      return { userId, email: raw.email, phase: raw.phase };
    }
  } catch {
    // An unreadable value is no code on its way.
  }
  return null;
}

function keepSent(sent: Sent | null): void {
  try {
    const store = browserStorage("session");
    if (sent) store?.setItem(SENT_KEY, JSON.stringify(sent));
    else store?.removeItem(SENT_KEY);
  } catch (e) {
    console.warn("[funnel] the code on its way not kept", e);
  }
}

/**
 * Card 7 (spec §1 screen 7, §3): "Save your account" over the running Test (or the pay-first build). An email code
 * keeps the anonymous user id (claim-code.ts). Google only outside TikTok's, Instagram's and Threads' in-app browsers
 * (Google refuses web views), read once mounted: unknown, it is not drawn. An email that already has an account: with
 * the plan move on, a sign-in code and the move (asked again ~30 s while a fresh grant lands); off, one sentence and
 * back to the email.
 *
 * Back from a Google link that failed or was cancelled (the callback's `link=failed`): one sentence, the focus in the
 * email field. Saved: the card waits while the flow reads the facts again (`onDone` answers whether they showed the
 * account); if they never do, one sentence and Continue, which loads the page again.
 *
 * Client-only: the flow draws it once the kept answers are read, so the code on its way and the address's mark are
 * read as it mounts.
 */
export function AccountCard({ userId, next, onDone }: { userId: string; next: string; onDone(notice?: string): Promise<boolean> }) {
  const id = useId();
  const emailId = `${id}-email`;
  const codeId = `${id}-code`;
  const lineId = `${id}-line`;
  const [linkFailed] = useState(linkFailedHere);
  const [kept] = useState(() => (linkFailed ? null : readSent(userId)));
  const [email, setEmail] = useState(kept?.email ?? "");
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<Phase>(kept?.phase ?? "email");
  const [busy, setBusy] = useState(false);
  // Saved: the card waits for the facts to say so (the flow reads them again); nothing to press twice.
  const [saved, setSaved] = useState(false);
  // Saved, and the facts never showed it: Continue loads the page again.
  const [stranded, setStranded] = useState(false);
  // The card's one sentence; `field`: it is about the field shown (aria-invalid).
  const [line, setLine] = useState<{ text: string; field: boolean } | null>(() => (linkFailed ? { text: w.googleFailed, field: false } : null));
  // Read after mount (`navigator` is the browser's): drawing Google on the server and removing it would flash a
  // control Google refuses. Unknown, it is not drawn.
  const [google, setGoogle] = useState<boolean | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the browser once mounted (login-next.tsx's way); a read in render would differ from the server's draw
  useEffect(() => setGoogle(isGoogleOAuthAvailable(navigator.userAgent)), []);

  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  // Back from a failed Google link: the mark leaves the address, and the email (the way left) takes the focus.
  useEffect(() => {
    if (!linkFailed) return;
    clearLinkMark();
    emailRef.current?.focus();
  }, [linkFailed]);
  // A phase the visitor moved to puts the focus in its field (the button pressed went with the last phase). The
  // card's first frame leaves it on the title.
  const focusedPhase = useRef(phase);
  useEffect(() => {
    if (focusedPhase.current === phase) return;
    focusedPhase.current = phase;
    (phase === "email" ? emailRef : codeRef).current?.focus();
  }, [phase]);

  const clean = () => email.trim().toLowerCase();
  const say = (text: string, field: boolean) => setLine({ text, field });

  const finish = async (notice?: string) => {
    keepSent(null);
    setSaved(true);
    if (await onDone(notice)) return;
    setStranded(true);
    say(w.savedStale, false);
  };

  /** A send that did not go: our words on the card, Supabase's in the log. */
  const notSent = (raw: string | undefined, field: boolean) => {
    console.error("[funnel] code not sent", raw);
    say(w.sendFailed, field);
  };

  const send = async () => {
    const from = phase;
    setBusy(true);
    setLine(null);
    let sent = false;
    const r = await sendClaimCode(email);
    if (r.ok) {
      sent = true;
      keepSent({ userId, email: clean(), phase: "code" });
      setPhase("code");
      setCode("");
    } else if (r.unavailable) say(w.unavailable, false);
    else if (r.taken && PLAN_MOVE_READY) {
      const s = await sendOtp(clean());
      if (s.ok) {
        sent = true;
        keepSent({ userId, email: clean(), phase: "taken-code" });
        setPhase("taken-code");
        setCode("");
        say(w.restoreTaken, false);
      } else notSent(s.error, from === "email");
    } else if (r.taken) {
      keepSent(null);
      setPhase("email");
      say(w.taken, true);
    } else notSent(r.error, from === "email");
    setBusy(false);
    // An error on the email step: back into the email field (the button pressed was disabled while it sent).
    if (!sent && from === "email") emailRef.current?.focus();
  };

  const save = async () => {
    setBusy(true);
    setLine(null);
    const wrong = () => {
      setBusy(false);
      say(w.failed, true);
      codeRef.current?.focus();
    };
    if (phase === "code") {
      const r = await verifyClaimCode(email, code);
      if (r.ok) await finish(undefined);
      else wrong();
      return;
    }
    // The plan move: signed in to the account the address has, by a code (`amr` otp, which the route accepts).
    const r = await verifyOtp(clean(), code);
    if (!r.ok) return wrong();
    const store = browserStorage("local");
    const paidHere = store ? readAnswers(store).paidAt !== undefined : false;
    const outcome = await restorePlan(fetch, paidHere ? RESTORE_RETRY : undefined);
    if (outcome === "verify-email") {
      setBusy(false);
      say(w.verifyEmail, false);
      return;
    }
    await finish(outcome === "moved" ? undefined : RESTORE_SAID[outcome]);
  };

  const linkGoogle = async () => {
    setBusy(true);
    setLine(null);
    const r = await beginGoogleLink(window.location.origin, next);
    // Linked: the browser is on its way to Google, and the card stays busy until the page goes.
    if (r.ok) return;
    console.error("[funnel] google link refused", r.error);
    setBusy(false);
    say(w.unavailable, false);
  };

  const otherEmail = () => {
    keepSent(null);
    setPhase("email");
    setCode("");
    setLine(null);
  };

  const locked = busy || saved;
  const canSend = !locked && email.includes("@");
  const canSave = !locked && code.length === OTP_LENGTH;
  const invalid = line?.field ? true : undefined;
  const describedBy = line ? lineId : undefined;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (phase === "email" ? canSend : canSave) void (phase === "email" ? send() : save());
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <CardTitle>{w.title}</CardTitle>
        <p className="mt-1 text-ui text-foreground-secondary">{w.lead}</p>
      </div>
      {stranded ? (
        <Button ref={focusOnMount} variant="primary" size="lg" onClick={reload}>
          {w.continue}
        </Button>
      ) : (
        <form noValidate className="flex flex-col gap-3" onSubmit={submit}>
          {phase === "email" ? (
            <>
              <label htmlFor={emailId} className="text-ui font-[560] text-foreground">
                {w.email}
              </label>
              <div className={FIELD_BOX}>
                <input
                  ref={emailRef}
                  id={emailId}
                  className={FIELD_INPUT}
                  type="email"
                  name="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  aria-invalid={invalid}
                  aria-describedby={describedBy}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setLine((l) => (l?.field ? null : l));
                  }}
                />
              </div>
              <Button type="submit" variant="primary" size="lg" disabled={!canSend}>
                {w.send}
              </Button>
              {google && (
                <Button type="button" variant="secondary" size="lg" disabled={locked} onClick={() => void linkGoogle()}>
                  {w.google}
                </Button>
              )}
            </>
          ) : (
            <>
              <label htmlFor={codeId} className="text-ui font-[560] text-foreground">
                {w.code}
              </label>
              <div className={FIELD_BOX}>
                {/* No maxLength: a pasted "419 207" would be cut before its digits are read. */}
                <input
                  ref={codeRef}
                  id={codeId}
                  className={`${FIELD_INPUT} tabular-nums`}
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern={`[0-9]{${OTP_LENGTH}}`}
                  value={code}
                  aria-invalid={invalid}
                  aria-describedby={describedBy}
                  onChange={(e) => {
                    setCode(e.target.value.replace(/\D/g, "").slice(0, OTP_LENGTH));
                    setLine((l) => (l?.field ? null : l));
                  }}
                />
              </div>
              <Button type="submit" variant="primary" size="lg" disabled={!canSave}>
                {w.save}
              </Button>
              <div className="flex items-center justify-between pt-1">
                <TextAction disabled={locked} onClick={() => void send()}>
                  {w.resend}
                </TextAction>
                <TextAction disabled={locked} onClick={otherEmail}>
                  {w.otherEmail}
                </TextAction>
              </div>
            </>
          )}
        </form>
      )}
      {/* Always in the card (a polite live region), empty when there is nothing to say. */}
      <p id={lineId} role="status" data-account-line="" className={line ? "text-ui text-foreground-secondary" : "sr-only"}>
        {line?.text ?? ""}
      </p>
    </div>
  );
}
