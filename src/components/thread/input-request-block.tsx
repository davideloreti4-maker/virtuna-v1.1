'use client';

/**
 * InputRequestBlockRenderer — the in-thread input affordance the chat agent surfaces when a skill
 * needs something the creator's sentence didn't supply (a video LINK to remix, a concept to read, a
 * niche to explore) or needs nothing typed at all (an account read).
 *
 * The agent calls request_input({ action }) → the chat loop emits an `input-request` block (kind +
 * copy from SKILL_CAPABILITIES) → this renders the matching field RIGHT IN THE THREAD. On submit it
 * runs the named action via that skill's OWN dedicated route (each keeps its budget — remix/account
 * are 300s Apify scrapes; the chat route has no extended budget), which persists the result card to
 * the open thread; then it asks the host to reload (InThreadInputContext.onComplete) so the card
 * appears in-place. No tool-switch, no navigation — the whole exchange stays in one thread.
 *
 * NO model-generated UI: the model only chose the action (+ an optional prefill it extracted from
 * what the creator already said — a niche, a concept, or the video link they pasted; shape-checked
 * against SKILL_CAPABILITIES at the loop boundary, and never enough to run anything on its own).
 * One sub-component per action, each calling exactly ONE stream hook unconditionally (React rules) —
 * the top-level renderer just picks which to mount from `block.props.action`.
 *
 * States (per field): idle → running (progress/spinner, field locked) → done (receipt; the real card
 * is now above via the reload) or error (inline message + the field unlocks to retry).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { reportCredit402 } from '@/lib/billing/credit-wall';
import { reportSession401, SESSION_EXPIRED_MESSAGE } from '@/lib/auth/session-expired';
import Link from 'next/link';
import { nanoid } from 'nanoid';
import type { InputRequestBlock } from '@/lib/tools/blocks';
import { usePlatform } from '@/lib/platform-context';
import { useInThreadInput } from '@/lib/in-thread-input-context';
import { useRemixStream } from '@/hooks/queries/use-remix-stream';
import { useExploreStream } from '@/hooks/queries/use-explore-stream';
import { useAccountReadStream } from '@/hooks/queries/use-account-read-stream';
import { useAnalysisStream } from '@/hooks/queries/use-analysis-stream';
import { VideoUpload } from '@/components/app/video-upload';
import { createClient } from '@/lib/supabase/client';
import { parseVideoLink } from '@/lib/platform/video-link';
import { REMIX_UNSUPPORTED_LINK } from '@/lib/tools/skill-capabilities';
import { runErrorCopy, runFailureCauseOf } from '@/lib/net/run-failure';
import { FieldWait } from './field-wait';
import { SKILL_RUN_META } from './run-capsule';
import { ACCOUNT_READ_PLAN } from '@/lib/account-read/account-read-stages';
import { CardPrimaryAction } from './card-primitives';
import { useTestRunStages } from './use-test-run-stages';
import { useTestRunEvidence } from './use-test-run-evidence';
import { resultHref } from '@/lib/result/href';
import { newRunNonce, runChatIdFromCookie } from '@/lib/threads/active-thread-cookie';

export interface InputRequestBlockRendererProps {
  block: InputRequestBlock;
}

// ── Shared presentation ────────────────────────────────────────────────────────

// The new look (`next:`) draws Claude's in-chat card, measured 2026-12-11: #202020 on the #191919
// page (foreground at 3%), no line, radius 12, padding 16. Under the new look `rounded-2xl` is 12
// (globals.css re-values the radius scale there; `rounded-xl` would read 10). Flag off: unchanged.
const SHELL_CLASS =
  'flex flex-col gap-3 rounded-xl border border-white/[0.06] bg-surface-sunken px-4 py-4 next:rounded-2xl next:border-0 next:bg-foreground/[0.03]';
/** The field: under the new look Claude's text field, foreground 5%, no line, radius 8, 36 tall. */
const INPUT_CLASS =
  'min-w-0 flex-1 rounded-md border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-body text-foreground placeholder:text-foreground-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/20 next:rounded-lg next:border-0 next:bg-foreground/[0.05] next:text-sm next:placeholder:text-foreground-muted max-md:text-lead!';
/** The field's label: under the new look Claude's card text, 14 in the full ink. */
const LABEL_CLASS = 'text-body font-medium text-foreground-secondary next:text-sm next:font-normal next:text-foreground';
/**
 * The field's button under the new look: the cream primary, 36 tall, radius 8. CardPrimaryAction is
 * shared (card-primitives.tsx) and keeps its own look everywhere else; these `next:` classes only
 * apply inside the new look, so flag off the button is the one it always was. A disabled button
 * does not react to hover, as the shared one does not.
 */
const FIELD_ACTION_NEXT =
  'next:rounded-lg next:border-0 next:bg-action next:px-3.5 next:text-sm next:font-[560] next:text-action-foreground next:hover:border-0 next:hover:bg-action/90 next:disabled:hover:bg-action';
/** The button beside a one-line field. */
const FIELD_ACTION = `shrink-0 ${FIELD_ACTION_NEXT}`;

/** The quiet receipt left in the field's place once the real card is in the thread above. */
function DoneReceipt({ text }: { text: string }) {
  return (
    <div
      className="rounded-xl border border-white/[0.06] bg-surface-sunken px-4 py-3 next:rounded-2xl next:border-0 next:bg-foreground/[0.03]"
      data-testid="input-request-done"
    >
      <p className="text-body text-foreground-muted next:text-sm">{text}</p>
    </div>
  );
}

function ErrorLine({ text }: { text: string }) {
  return (
    <p className="text-label" style={{ color: 'var(--color-error)' }} role="alert">
      {text}
    </p>
  );
}

/**
 * A one-row live capsule for a run whose route reports no stages (read = a single JSON POST,
 * account = one scrape call): the SAME spine row every other run shows — breathing node,
 * shimmering label, rotating honest sub-copy (STAGE_COPY_ROTATION) — with a plan of one.
 * Replaces the old bare <Spinner/> + static line, so every wait in the thread is one idiom.
 */
function SingleStageWait({ name, skill }: { name: string; skill: string }) {
  return (
    <div aria-live="polite" aria-atomic="false">
      <FieldWait skill={skill} stages={[{ name, status: 'active' }]} />
    </div>
  );
}

// ── Top-level switch ─────────────────────────────────────────────────────────────

export function InputRequestBlockRenderer({ block }: InputRequestBlockRendererProps) {
  switch (block.props.action) {
    case 'remix':
      return <RemixField block={block} />;
    case 'explore':
      return <ExploreField block={block} />;
    case 'read':
      return <ReadField block={block} />;
    case 'account':
      return <AccountField block={block} />;
    case 'test':
      return <UploadField block={block} />;
    case 'predict':
      return <PredictField block={block} />;
    case 'profile':
      return <ProfileField block={block} />;
    default:
      return null;
  }
}

// ── Predict (kind: text, scenario required) ──────────────────────────────────────
// Like Read, a single JSON POST that persists its card and returns { block }.
//
// ⚠️ It also needs an `audienceId`, and NOT any audience: the route 400s unless the row is
// `mode:"general"` AND not a person-marked SIM. GENERAL_AUDIENCE does NOT qualify — it is
// `mode:"socials"` (the locked default weight mix, not the domain; see the PITFALL 1 note in
// audience-repo.ts). `template-analyst` is the Analyst Panel: `mode:"general"`, virtual (resolved
// with no DB round-trip), and named by the route's own comment as the panel default. Defaulting to
// anything else here is a 400 the creator would read as "predict is broken".

function PredictField({ block }: InputRequestBlockRendererProps) {
  const { label, placeholder, prefill } = block.props;
  const { onComplete } = useInThreadInput();

  const [scenario, setScenario] = useState(prefill ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = useCallback(async () => {
    const trimmed = scenario.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: trimmed, audienceId: 'template-analyst' }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Prediction failed' }));
        // 401 first, and it returns: the line below reads the message straight off the response
        // body, and a 401 body is `{ error: "Unauthorized" }` — a slug, not a sentence.
        if (reportSession401(res.status)) {
          setError(SESSION_EXPIRED_MESSAGE);
          return;
        }
        reportCredit402(res.status, err); // wall dialog if it's the credit 402
        setError(
          (err as { message?: string; error?: string }).message ??
            (err as { error?: string }).error ??
            'Prediction failed',
        );
        return;
      }
      setDone(true);
      void onComplete();
    } catch {
      setError('Something went wrong. Try again.');
    } finally {
      setSubmitting(false);
    }
  }, [scenario, submitting, onComplete]);

  if (done) return <DoneReceipt text="Done. Your panel's forecast is in the thread above." />;

  return (
    <div className={SHELL_CLASS} data-testid="input-request">
      {!submitting && (
        <label htmlFor="in-thread-predict" className={LABEL_CLASS}>
          {label}
        </label>
      )}
      {submitting ? (
        <SingleStageWait skill="predict" name={SKILL_RUN_META.predict!.running} />
      ) : (
        <div className="flex flex-col gap-2">
          <textarea
            id="in-thread-predict"
            rows={3}
            value={scenario}
            onChange={(e) => setScenario(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={placeholder ?? 'Describe the outcome to predict…'}
            className={`${INPUT_CLASS} resize-none`}
          />
          <CardPrimaryAction onClick={() => void handleSubmit()} disabled={!scenario.trim()} className={`self-end ${FIELD_ACTION_NEXT}`}>
            Predict
          </CardPrimaryAction>
        </div>
      )}
      {error && <ErrorLine text={error} />}
    </div>
  );
}

// ── Profile (kind: text — pasted evidence) ───────────────────────────────────────
// The TEXT evidence kind of /api/tools/profile. The file kinds (file_text / image / video) keep
// their own shipped door in the composer's evidence drop, which stages a clip to storage first;
// this field deliberately covers only what a creator can paste into a conversation.

function ProfileField({ block }: InputRequestBlockRendererProps) {
  const { label, placeholder, prefill } = block.props;
  const { onComplete } = useInThreadInput();

  const [evidence, setEvidence] = useState(prefill ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = useCallback(async () => {
    const trimmed = evidence.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'text', text: trimmed }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Read failed' }));
        // 401 first, and it returns — see the note on the predict path above.
        if (reportSession401(res.status)) {
          setError(SESSION_EXPIRED_MESSAGE);
          return;
        }
        reportCredit402(res.status, err); // wall dialog if it's the credit 402
        setError(
          (err as { message?: string; error?: string }).message ??
            (err as { error?: string }).error ??
            'Read failed',
        );
        return;
      }
      setDone(true);
      void onComplete();
    } catch {
      setError('Something went wrong. Try again.');
    } finally {
      setSubmitting(false);
    }
  }, [evidence, submitting, onComplete]);

  if (done) return <DoneReceipt text="Done. The profile is in the thread above." />;

  return (
    <div className={SHELL_CLASS} data-testid="input-request">
      {!submitting && (
        <label htmlFor="in-thread-profile" className={LABEL_CLASS}>
          {label}
        </label>
      )}
      {submitting ? (
        <SingleStageWait skill="profile" name={SKILL_RUN_META.profile!.running} />
      ) : (
        <div className="flex flex-col gap-2">
          <textarea
            id="in-thread-profile"
            rows={4}
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={placeholder ?? 'Paste the evidence…'}
            className={`${INPUT_CLASS} resize-none`}
          />
          <CardPrimaryAction onClick={() => void handleSubmit()} disabled={!evidence.trim()} className={`self-end ${FIELD_ACTION_NEXT}`}>
            Read
          </CardPrimaryAction>
        </div>
      )}
      {error && <ErrorLine text={error} />}
    </div>
  );
}

// ── Remix (kind: link) ───────────────────────────────────────────────────────────

function RemixField({ block }: InputRequestBlockRendererProps) {
  const { label, placeholder, prefill, platform: blockPlatform } = block.props;
  const ctxPlatform = usePlatform();
  const platform = blockPlatform ?? ctxPlatform;
  const { onComplete } = useInThreadInput();

  const { start: remixStart, isStreaming, error, isDone, stages, evidence } = useRemixStream();
  // Seeded with the link the creator already pasted (validated by the loop as a TikTok or Instagram
  // video link, `parseVideoLink`) so the field opens one tap from running instead of asking for it a
  // second time. Still editable, and still requires the tap — a prefill never spends on its own.
  const [url, setUrl] = useState(prefill ?? '');
  const completeHandledRef = useRef(false);
  const done = isDone && !error;

  useEffect(() => {
    if (isDone && !error && !completeHandledRef.current) {
      completeHandledRef.current = true;
      void onComplete();
    }
  }, [isDone, error, onComplete]);

  const handleSubmit = useCallback(() => {
    const trimmed = url.trim();
    if (!trimmed || isStreaming) return;
    completeHandledRef.current = false;
    void remixStart(trimmed, platform);
  }, [url, isStreaming, remixStart, platform]);

  if (done) return <DoneReceipt text="Done. Your remix is in the thread above." />;

  return (
    <div className={SHELL_CLASS} data-testid="input-request">
      <label htmlFor="in-thread-link" className={LABEL_CLASS}>
        {isStreaming ? SKILL_RUN_META.remix!.running : label}
      </label>
      {isStreaming ? (
        <div aria-live="polite" aria-atomic="false">
          {/* Plan-seeded spine (the run-capsule grammar): the whole remix pipeline is visible
              from the first frame, live events overlay their real status. */}
          <FieldWait skill="remix" stages={stages} plan={SKILL_RUN_META.remix!.plan} evidence={evidence} />
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            id="in-thread-link"
            type="url"
            inputMode="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={placeholder ?? 'Paste a link…'}
            className={INPUT_CLASS}
          />
          <CardPrimaryAction onClick={handleSubmit} disabled={!url.trim()} className={FIELD_ACTION}>
            Adapt
          </CardPrimaryAction>
        </div>
      )}
      {error && <ErrorLine text={remixErrorCopy(error)} />}
    </div>
  );
}

/**
 * Map the remix SSE error codes to a plain sentence the creator can act on. A NAMED cause arrives
 * from the stream hook as a sentinel string (lib/net/run-failure.ts): the refusal of a link Remix
 * cannot read, offline, signed out. It reads as that cause's copy, as in the Explore field below.
 */
function remixErrorCopy(error: string): string {
  if (runFailureCauseOf(error)) {
    const copy = runErrorCopy(error, 'remix');
    return `${copy.headline} ${copy.body}`;
  }
  switch (error) {
    // The route's refusal of a link that is not a TikTok or Instagram video (nothing was spent). A
    // YouTube link is not a link we "couldn't open" — it is one Remix does not read yet.
    case REMIX_UNSUPPORTED_LINK.error:
      return REMIX_UNSUPPORTED_LINK.message;
    case 'resolve_failed':
      return "Couldn't open that link. Check it's a public video URL and try again.";
    case 'decode_failed':
      return "Couldn't read that video. Try a different one.";
    case 'adapt_failed':
      return "Couldn't adapt that one. Try again or use a different video.";
    default:
      return error || 'Something went wrong. Try again.';
  }
}

// ── Explore (kind: text, niche optional) ─────────────────────────────────────────

function ExploreField({ block }: InputRequestBlockRendererProps) {
  const { label, placeholder, prefill } = block.props;
  const { onComplete } = useInThreadInput();

  const { start: exploreStart, isStreaming, error, isDone, stages } = useExploreStream();
  const [niche, setNiche] = useState(prefill ?? '');
  const completeHandledRef = useRef(false);
  const done = isDone && !error;

  useEffect(() => {
    if (isDone && !error && !completeHandledRef.current) {
      completeHandledRef.current = true;
      void onComplete();
    }
  }, [isDone, error, onComplete]);

  const handleSubmit = useCallback(() => {
    if (isStreaming) return;
    completeHandledRef.current = false;
    // Empty niche is allowed — the route pulls the creator's own niche from their profile, or a
    // broad trending term when the profile names none (CR-01).
    void exploreStart({ niche: niche.trim() || undefined });
  }, [isStreaming, exploreStart, niche]);

  if (done) return <DoneReceipt text="Done. The outliers are in the thread above." />;

  return (
    <div className={SHELL_CLASS} data-testid="input-request">
      <label htmlFor="in-thread-explore" className={LABEL_CLASS}>
        {isStreaming ? SKILL_RUN_META.explore!.running : label}
      </label>
      {isStreaming ? (
        <div aria-live="polite" aria-atomic="false">
          {/* Plan-seeded spine (the run-capsule grammar). */}
          <FieldWait skill="explore" stages={stages} plan={SKILL_RUN_META.explore!.plan} />
        </div>
      ) : (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <input
            id="in-thread-explore"
            type="text"
            value={niche}
            onChange={(e) => setNiche(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={placeholder ?? 'fitness coaches, @creator'}
            className={INPUT_CLASS}
          />
          <CardPrimaryAction onClick={handleSubmit} className={FIELD_ACTION}>
            Scan
          </CardPrimaryAction>
        </div>
      )}
      {error && <ErrorLine text={exploreErrorCopy(error)} />}
    </div>
  );
}

/**
 * What an Explore failure says in this field. A failure nobody named shows the route's own
 * sentence as written. A NAMED cause arrives from the stream hook as a sentinel string
 * (lib/net/run-failure.ts) — an empty search, offline, signed out, the video source being down —
 * and reads as that cause's copy; printed raw it put "maven:run-failure/…" in front of the creator.
 */
function exploreErrorCopy(error: string): string {
  if (!runFailureCauseOf(error)) return error || 'Something went wrong. Try again.';
  const copy = runErrorCopy(error, 'explore');
  return `${copy.headline} ${copy.body}`;
}

// ── Read (kind: text, concept required) ──────────────────────────────────────────
// The concept Read route is a single JSON POST (not SSE): it returns { block } and persists it to the
// open thread. So this field runs a plain fetch + a spinner, then reloads on success.

function ReadField({ block }: InputRequestBlockRendererProps) {
  const { label, placeholder, prefill } = block.props;
  const { onComplete } = useInThreadInput();

  const [concept, setConcept] = useState(prefill ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = useCallback(async () => {
    const trimmed = concept.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/tools/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ concept: trimmed }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Read failed' }));
        // 401 first, and it returns — see the note on the predict path above.
        if (reportSession401(res.status)) {
          setError(SESSION_EXPIRED_MESSAGE);
          return;
        }
        reportCredit402(res.status, err); // wall dialog if it's the credit 402
        setError((err as { message?: string; error?: string }).message ?? (err as { error?: string }).error ?? 'Read failed');
        return;
      }
      setDone(true);
      void onComplete();
    } catch {
      setError('Something went wrong. Try again.');
    } finally {
      setSubmitting(false);
    }
  }, [concept, submitting, onComplete]);

  if (done) return <DoneReceipt text="Done. Your audience's take is in the thread above." />;

  return (
    <div className={SHELL_CLASS} data-testid="input-request">
      {/* While running the one-row capsule carries the job name — no stale question above it. */}
      {!submitting && (
        <label htmlFor="in-thread-read" className={LABEL_CLASS}>
          {label}
        </label>
      )}
      {submitting ? (
        // The read route is a single JSON POST (no stages) — the one-row capsule keeps the
        // wait in the same spine idiom as every other run.
        <SingleStageWait skill="read" name={SKILL_RUN_META.read!.running} />
      ) : (
        <div className="flex flex-col gap-2">
          <textarea
            id="in-thread-read"
            rows={3}
            value={concept}
            onChange={(e) => setConcept(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder={placeholder ?? 'Paste a hook, concept, or draft…'}
            className={`${INPUT_CLASS} resize-none`}
          />
          <CardPrimaryAction onClick={() => void handleSubmit()} disabled={!concept.trim()} className={`self-end ${FIELD_ACTION_NEXT}`}>
            Read
          </CardPrimaryAction>
        </div>
      )}
      {error && <ErrorLine text={error} />}
    </div>
  );
}

// ── Account (kind: none — a confirm-to-run button, no typed input) ────────────────
// The account read resolves the creator's own handle server-side and needs nothing typed. It is a
// paid Apify scrape, so it fires on the button TAP (a real gesture), never on render (D-05). We ask
// the route to persist (persist:true) so the reload surfaces the card in the chat view.

function AccountField({ block }: InputRequestBlockRendererProps) {
  const { label } = block.props;
  const { onComplete } = useInThreadInput();

  const { start, isStreaming, error, fallbackMessage, evidence, stages, block: resultBlock } =
    useAccountReadStream();
  const completeHandledRef = useRef(false);

  // Completion = a real block arrived (a thin-history fallback has no block → nothing to reload).
  // Derived, not stored — no setState in the effect (the effect only fires the one-shot reload).
  const done = !isStreaming && !!resultBlock && !error;
  useEffect(() => {
    if (done && !completeHandledRef.current) {
      completeHandledRef.current = true;
      void onComplete();
    }
  }, [done, onComplete]);

  const handleRun = useCallback(() => {
    if (isStreaming) return;
    completeHandledRef.current = false;
    void start({ persist: true });
  }, [isStreaming, start]);

  if (done) return <DoneReceipt text="Done. Your account read is in the thread above." />;

  return (
    <div className={SHELL_CLASS} data-testid="input-request">
      {!isStreaming && <p className={LABEL_CLASS}>{label}</p>}
      {isStreaming ? (
        // 4a — this used to be a ONE-ROW capsule on the premise that "the account read is one
        // scrape call (no stages)". It never was: it is two independent Apify runs, and both
        // halves carry exactly the evidence the finished card renders. Now the two real phases
        // drive the spine and the profile + covers appear under the running step, ~30s before
        // `done`. Falls back to the single row until the first stage frame lands.
        stages.length > 0 ? (
          <FieldWait
            skill="account"
            stages={stages}
            plan={ACCOUNT_READ_PLAN}
            evidence={evidence}
          />
        ) : (
          <SingleStageWait skill="account" name={SKILL_RUN_META.account!.running} />
        )
      ) : (
        <CardPrimaryAction onClick={handleRun} className={`self-start ${FIELD_ACTION_NEXT}`}>
          Read my account
        </CardPrimaryAction>
      )}
      {/* Thin-history fallback is a calm warning, not a hard error (SELF-02). */}
      {!error && fallbackMessage && (
        <p className="text-label text-foreground-muted" role="status">
          {fallbackMessage}
        </p>
      )}
      {error && <ErrorLine text={accountErrorCopy(error)} />}
    </div>
  );
}

/**
 * What an account-read failure says in this field. A failure nobody named shows the route's own
 * sentence as written. A NAMED cause arrives from the stream hook as a sentinel string
 * (lib/net/run-failure.ts): the usage cap (spec 2026-12-07 §4), a scrape TikTok refused, offline,
 * signed out. It reads as that cause's copy, as in the Explore field; printed raw it put
 * "maven:run-failure/…" in front of the creator.
 */
function accountErrorCopy(error: string): string {
  if (!runFailureCauseOf(error)) return error;
  const copy = runErrorCopy(error, 'account');
  return `${copy.headline} ${copy.body}`;
}

// ── Test (kind: upload — a real video file OR a TikTok or Instagram link) ────────
// The heaviest input. It runs the FULL /api/analyze Max video pipeline (its own 300s route,
// untouched) via useAnalysisStream; on completion it POSTs the analysisId to
// /api/tools/test/card, the thin adapter that turns the persisted row into the honest
// video-test-card and drops it in the open thread. The Test lands in-thread like every other
// skill — no navigate-out (owner: "all skills 1:1 in thread"). The full frame-by-frame page
// stays one door away, on the card. A run with no honest audience reaction (no per-persona
// results) degrades to that link-out rather than fabricating a crowd.

function UploadField({ block }: InputRequestBlockRendererProps) {
  const { label, placeholder, prefill } = block.props;
  const { onComplete } = useInThreadInput();

  const { start, phase, analysisId, error: streamError, quotaError } = useAnalysisStream();

  const [file, setFile] = useState<File | null>(null);
  // A pasted TikTok or Instagram link is the only seedable half of this field (a file drop cannot be),
  // and the loop already checked it with the same parseVideoLink validated below — so a prefill
  // arrives valid and `canSubmit` is true on first render. The tap is still the creator's.
  const [url, setUrl] = useState(prefill ?? '');
  const [staging, setStaging] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [carding, setCarding] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);
  const [degradedId, setDegradedId] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const cardHandledRef = useRef(false);
  /** The chat this run was started in: the server adds the card there, and the seal names it too. */
  const runChatRef = useRef<string | null>(null);
  /** This run's own nonce (one card per run, even for the same video again). */
  const runNonceRef = useRef<string | null>(null);

  const trimmedUrl = url.trim();
  const isValidVideoLink = trimmedUrl.length > 0 && parseVideoLink(trimmedUrl) !== null;
  const urlError = trimmedUrl.length > 0 && !isValidVideoLink;
  const analyzing = phase === 'analyzing' || phase === 'reconnecting' || phase === 'polling';
  const busy = staging || analyzing || carding;
  // The run-capsule spine for the busy stretch (unconditional hook call — React rules).
  const testStages = useTestRunStages({ analyzing, carding });
  // The SAME live signals the flagship /analyze skeleton draws its filmstrip from — the post the
  // scrape resolved, then the creator's own keyframes as the extractor cuts them. `busy` closes the
  // subscription the moment the run settles.
  const testEvidence = useTestRunEvidence(analysisId, busy);
  const canSubmit = (!!file || isValidVideoLink) && !busy;

  // When the analysis completes, turn the persisted row into an in-thread card. Fires once
  // (cardHandledRef) — a fresh submit resets it. Only reachable via our own start() at /home
  // (no urlAnalysisId there, so the hook never auto-completes off a permalink).
  useEffect(() => {
    if (phase !== 'complete' || !analysisId || cardHandledRef.current) return;
    cardHandledRef.current = true;
    void (async () => {
      setCarding(true);
      setCardError(null);
      try {
        const res = await fetch('/api/tools/test/card', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            analysisId,
            ...(runChatRef.current ? { threadId: runChatRef.current } : {}),
            ...(runNonceRef.current ? { runNonce: runNonceRef.current } : {}),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          block?: unknown;
          degraded?: string;
          error?: string;
        };
        if (!res.ok) {
          setCardError(
            data.error === 'analysis_not_ready'
              ? 'Still finishing the analysis. Try again in a moment.'
              : "Analyzed, but couldn't build the result card.",
          );
          setDegradedId(analysisId); // still let them open the full page
          return;
        }
        if (data.degraded) {
          // No honest audience reaction to card → point at the full breakdown instead.
          setDegradedId(analysisId);
          return;
        }
        setDone(true);
        void onComplete();
      } catch {
        setCardError("Analyzed, but couldn't build the result card.");
        setDegradedId(analysisId);
      } finally {
        setCarding(false);
      }
    })();
  }, [phase, analysisId, onComplete]);

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;
    cardHandledRef.current = false;
    runChatRef.current = runChatIdFromCookie();
    runNonceRef.current = newRunNonce();
    const chat = {
      ...(runChatRef.current ? { thread_id: runChatRef.current } : {}),
      run_nonce: runNonceRef.current,
    };
    setStageError(null);
    setCardError(null);
    setDegradedId(null);

    if (file) {
      // Stage the clip to Supabase storage (the proven composer path), then analyze the path.
      setStaging(true);
      try {
        const supabase = createClient();
        const { data: userData } = await supabase.auth.getUser();
        const userId = userData.user?.id;
        if (!userId) {
          setStageError('Your session expired. Sign in again.');
          return;
        }
        const ext = (file.name.split('.').pop() ?? 'mp4').toLowerCase();
        const path = `${userId}/${nanoid()}.${ext}`;
        const { error } = await supabase.storage.from('videos').upload(path, file, {
          contentType: file.type || 'video/mp4',
          upsert: false,
        });
        if (error) {
          setStageError("Couldn't upload that video. Try again.");
          return;
        }
        // No client-side cleanup on a later stream error: /api/analyze reads the path in a
        // background job, so deleting it here would race the server (mirrors the composer's
        // Test path — orphans are left to the server sweep).
        await start({
          input_mode: 'video_upload',
          content_type: 'video',
          video_storage_path: path,
          ...chat,
        }).catch(() => {
          /* phase → error owns the UI */
        });
      } finally {
        setStaging(false);
      }
      return;
    }

    await start({
      input_mode: 'video_url',
      content_type: 'video',
      video_url: trimmedUrl,
      ...chat,
    }).catch(() => {
      /* phase → error owns the UI */
    });
  }, [canSubmit, file, trimmedUrl, start]);

  if (done) return <DoneReceipt text="Done. Your result is in the thread above." />;

  // Analyzed but no in-thread card (degrade / card build failed) — the honest link-out.
  if (degradedId) {
    return (
      <div className={SHELL_CLASS} data-testid="input-request">
        {cardError && <ErrorLine text={cardError} />}
        <p className="text-body text-foreground-secondary">
          Your video is analyzed.
        </p>
        <Link
          href={resultHref(degradedId)}
          className="self-start text-body font-medium text-foreground-secondary transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)]"
        >
          See the full breakdown
        </Link>
      </div>
    );
  }

  return (
    <div className={SHELL_CLASS} data-testid="input-request">
      <p className={LABEL_CLASS}>
        {busy ? SKILL_RUN_META.test!.running : label}
      </p>
      {busy ? (
        // The full Max pipeline's wait (~2 min) as the SAME 3-step spine the /analyze page shows
        // (identical plan names), derived from real phase boundaries + elapsed floors — replaces
        // the single static spinner line this wait used to be.
        <div aria-live="polite" aria-atomic="false">
          <FieldWait skill="test" stages={testStages} plan={SKILL_RUN_META.test!.plan} evidence={testEvidence} />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <VideoUpload file={file} onFileSelect={setFile} bare />
          {!file && (
            <>
              <div className="flex items-center gap-2 text-caption uppercase tracking-[0.05em] text-foreground-muted">
                <span className="h-px flex-1 bg-white/[0.06]" />
                or paste a link
                <span className="h-px flex-1 bg-white/[0.06]" />
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  type="url"
                  inputMode="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSubmit();
                    }
                  }}
                  placeholder={placeholder ?? 'https://…'}
                  className={INPUT_CLASS}
                />
              </div>
            </>
          )}
          <CardPrimaryAction onClick={() => void handleSubmit()} disabled={!canSubmit} className={`self-end ${FIELD_ACTION_NEXT}`}>
            Test
          </CardPrimaryAction>
        </div>
      )}
      {urlError && !file && <ErrorLine text="Paste a TikTok or Instagram video link." />}
      {stageError && <ErrorLine text={stageError} />}
      {quotaError && <ErrorLine text={quotaError.message} />}
      {streamError && !quotaError && <ErrorLine text={testErrorCopy(streamError)} />}
    </div>
  );
}

/** Map an analysis stream error to a plain sentence: a named cause in its own words (run-failure.ts),
 *  else the raw message, which is usually already human. A sentinel never reaches the glass. */
function testErrorCopy(error: string): string {
  if (runFailureCauseOf(error)) {
    const copy = runErrorCopy(error, 'test');
    return `${copy.headline} ${copy.body}`;
  }
  return error || 'Something went wrong testing that video. Try again.';
}
