"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, Info } from "lucide-react";

import { login } from "@/app/(onboarding)/login/actions";
import { isInAppBrowserClient } from "@/lib/auth/in-app-browser";
import { safeNext } from "@/lib/auth/safe-next";

import { AuthCard, AuthError, AuthHeading, Field, FootLink, GoogleButton, Notice, OrRule, PrimaryButton, TextAction } from "./auth-parts";
import {
  CODE_INSTEAD,
  DELETED,
  EMAIL,
  EMAIL_PLACEHOLDER,
  EXPIRED,
  FORGOT_LINK,
  LOGIN_LINE,
  LOGIN_TITLE,
  NO_ACCOUNT,
  PASSWORD,
  PASSWORD_INSTEAD,
  SIGN_IN,
  SIGN_UP,
} from "./auth-words";
import { EmailCodeForm } from "./email-code-form";

export interface LoginNextProps {
  error?: string;
  expired?: boolean;
  next?: string;
  message?: string;
  deleted?: boolean;
}

/**
 * Sign in, new look. Google first where Google accepts it, as every sign-in page a visitor knows puts
 * it; inside a TikTok/Instagram webview Google refuses (`disallowed_useragent`), so there the button
 * is not drawn and the emailed code is the only door, as before. The password stays one tap away for
 * accounts that have one.
 *
 * The card holds ONE email form at a time: the emailed code, or the password. Opening the password
 * swaps the form (it used to add a second Email field and a second main button under the first), and
 * the email typed in one is carried to the other. A refused password stays on the password form
 * (`PasswordForm`).
 */
export function LoginNext({ error, expired, next, message, deleted }: LoginNextProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"code" | "password">("code");
  const [email, setEmail] = useState("");
  // While a code is out the card holds that one step: Google and the password step aside.
  const [codeOut, setCodeOut] = useState(false);

  // Resolved after mount: `navigator` does not exist on the server, and drawing Google there and
  // removing it would flash a control Google will refuse.
  const [inAppBrowser, setInAppBrowser] = useState<boolean | null>(null);
  useEffect(() => setInAppBrowser(isInAppBrowserClient()), []);

  return (
    <>
      <AuthHeading title={LOGIN_TITLE} line={LOGIN_LINE} />
      <AuthCard>
        {deleted && <Notice>{DELETED}</Notice>}
        {message && <Notice icon={<Info aria-hidden="true" />}>{message}</Notice>}
        {expired && <Notice icon={<Clock aria-hidden="true" />}>{EXPIRED}</Notice>}

        {inAppBrowser === false && !codeOut && (
          <>
            <GoogleButton next={next} />
            <OrRule />
          </>
        )}

        {mode === "code" ? (
          <>
            <EmailCodeForm
              initialEmail={email}
              onEmailChange={setEmail}
              onStageChange={(stage) => setCodeOut(stage === "code")}
              onAuthenticated={() => {
                // `next` comes from the address: only a path on this site is opened (CR-01).
                router.replace(safeNext(next));
                router.refresh();
              }}
            />
            {error && (
              <div className="mt-3">
                <AuthError>{error}</AuthError>
              </div>
            )}
          </>
        ) : (
          <PasswordForm next={next} email={email} onEmailChange={setEmail} />
        )}

        {!codeOut && (
          <div className="mt-4 text-center">
            {mode === "code" ? (
              <TextAction onClick={() => setMode("password")}>{PASSWORD_INSTEAD}</TextAction>
            ) : (
              <TextAction onClick={() => setMode("code")}>{CODE_INSTEAD}</TextAction>
            )}
          </div>
        )}
      </AuthCard>
      <FootLink lead={NO_ACCOUNT} href="/signup" label={SIGN_UP} />
    </>
  );
}

/**
 * Email and password. The refusal belongs to this form: `login` hands the reason back (new look), so
 * the page stays, the typed email stays, React empties the password, and the cursor goes back to it.
 * Going back to the code form unmounts this one and leaves the refusal behind.
 */
function PasswordForm({ next, email, onEmailChange }: { next?: string; email: string; onEmailChange: (email: string) => void }) {
  // It only opens on the visitor's tap (the page opens on the code form), so taking the cursor is
  // never a page-load grab. It goes where the typing continues: the password when an email is there.
  const [startAt] = useState(() => (email.trim() ? "password" : "email"));
  const [refusal, formAction, isPending] = useActionState(login, null);
  const passwordRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (refusal?.error) passwordRef.current?.focus();
  }, [refusal]);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="next" value={next || "/home"} />
      <Field
        label={EMAIL}
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        placeholder={EMAIL_PLACEHOLDER}
        required
        value={email}
        onChange={(e) => onEmailChange(e.target.value)}
        autoFocus={startAt === "email"}
      />
      <Field
        ref={passwordRef}
        label={PASSWORD}
        name="password"
        type="password"
        autoComplete="current-password"
        required
        autoFocus={startAt === "password"}
      />
      <div className="text-right">
        <Link href="/forgot-password" className="rounded-md text-meta font-[560] text-foreground-secondary hover:text-foreground">
          {FORGOT_LINK}
        </Link>
      </div>
      {refusal?.error && <AuthError>{refusal.error}</AuthError>}
      <PrimaryButton type="submit" loading={isPending}>
        {SIGN_IN}
      </PrimaryButton>
    </form>
  );
}
