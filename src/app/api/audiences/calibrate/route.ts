/**
 * POST /api/audiences/calibrate — SSE calibration route (AUD-02).
 *
 * Streams staged status events over SSE so a 1-3 min Apify run never blocks the
 * request opaquely (Pitfall 4). The route mirrors /api/tools/ideas ReadableStream pattern.
 *
 * SSE event names (UI-SPEC §Calibration flow):
 *   event: status  — { message: string } — staged copy: "Reading your followers…" / "Building your audience profile…"
 *   event: fallback — { reason: 'thin', message: string } — honest notice (D-06 / warning-toned)
 *   event: error    — { message: string, retry: boolean, unreadable?: true } — scrape/network failure + retry
 *                     affordance signal; `unreadable` only when the account itself could not be read (missing or
 *                     private: `not_found_or_private`), on either platform
 *   event: done     — { audience: Audience } — persisted audience on success
 *
 * account_posts is written before `done`; read /api/account-posts/latest after `done`. (Pillar clustering, which
 * reads those posts, still runs after `done`.)
 *
 * Security (STRIDE T-07-01 – T-07-04):
 *  - Auth-first: getUser() before any DB read (CR-01 / T-07-03)
 *  - Zod validates { handle?, type, platform, goalIntent, name, description? } (T-07-01)
 *  - sanitizeText on handle/name/description before any use (T-07-04)
 *  - user_id from session only (T-07-03); createAudience re-enforces this
 *  - Generic error copy; never echo raw user input into error events (T-07-04)
 *  - maxDuration=300 for Apify latency headroom (Pitfall 4)
 */

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { persistAccountAvatar } from "@/lib/connected-accounts/account-media";
import { rehostAccountAvatar } from "@/lib/scraping/rehost-cover";
import {
  calibrateFromScrape,
  type CalibrationStage,
} from "@/lib/audience/calibration";
import {
  calibrationVocabulary,
} from "@/lib/audience/calibration-stages";
import { createAudience, updateAudience, listAudiences, setAudienceAvatar } from "@/lib/audience/audience-repo";
import { audienceForAccount } from "@/components/audience/audience-display";
import { upsertAccountSnapshot } from "@/lib/account-metrics/account-metrics-repo";
import { upsertAccountPosts } from "@/lib/account-metrics/account-posts-repo";
import { clusterPillarsForAccount } from "@/lib/content-pillars/cluster";
import {
  getOrCreateConnectedAccount,
  touchAccountSynced,
  type ConnectedAccount,
} from "@/lib/connected-accounts/connected-accounts-repo";
import type { ProfileBundle } from "@/lib/scraping/types";
import { apifyFailureKind, type ApifyFailureKind } from "@/lib/scraping/apify-provider";
import { UPSTREAM_LIMIT_MESSAGE } from "@/lib/net/run-failure";
import { createLogger } from "@/lib/logger";
import { freeBuildRefusal, payingNow } from "@/lib/billing/free-build";
import { clientIpOf } from "@/lib/funnel-next/client-ip";
import { PAY_FIRST_REFUSAL, spendFreeBuild } from "@/lib/funnel-next/ip-bucket";
import { funnelModeOf, funnelOnInRequest, funnelV3OnInRequest } from "@/lib/funnel-next/switch";
import { fillProfileFromBuild } from "@/lib/guide/profile-from-build";
import { metered, noteUsageUser } from "@/lib/billing/usage-context";

const log = createLogger({ module: "audience.calibrate" });

// Apify runs can take 1-3 minutes — allow max 300s for the serverless function.
export const maxDuration = 300;

// ─── Input validation ──────────────────────────────────────────────────────────

function sanitizeText(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\x00-\x1F\x7F]/g, "").trim();
}

/**
 * Stage → user-facing copy. Each fires as its phase BEGINS, so the message on screen is the
 * work actually happening. Measured live (@zachking): scrape ~126s, watch+synthesize ~2s of
 * wall clock after it — previously ALL of that sat under "Reading your followers…", and
 * "Building your audience profile…" appeared only once the profile was already built.
 */
const STAGE_COPY: Record<CalibrationStage, string> = {
  scraping: "Reading your followers…",
  watching: "Watching your videos…",
  synthesizing: "Building your audience profile…",
};

/**
 * The same copy for a run with NO handle — a description, searched as a niche. See
 * `calibrationVocabulary`: there is no account in that branch, so the account words are not a
 * softer phrasing of the truth, they are a different claim than the one the pipeline is making.
 */
const STAGE_COPY_DESCRIBED: Record<CalibrationStage, string> = {
  scraping: "Searching for videos in that niche…",
  watching: "Watching what performs there…",
  synthesizing: "Building your audience profile…",
};

/**
 * What the creator is told when the account or its videos could not be read.
 *
 * Only a pull that FINISHED and found nothing (`not_found_or_private`) may ask them to check the
 * handle. Everything else — the usage cap, a failed run, a run that did not finish in time, or a
 * failure nobody classified — is ours, and until 2026-12-06 all of it read "Check the handle and
 * try again": a wrong diagnosis the creator acts on by re-entering a handle that was fine.
 *
 * "Nothing was charged" is true on every path here: a build costs no credits, and a failed read
 * makes no audience, so the one free build is still theirs (lib/billing/free-build.ts).
 */
function loadFailureMessage(kind: ApifyFailureKind | null, handle: string | undefined, platform: string): string {
  // The usage cap (spec 2026-12-07 §4): nothing ran, and it is no one's handle.
  if (kind === "quota") return UPSTREAM_LIMIT_MESSAGE;
  if (!handle) {
    return "Attila couldn't load videos for this niche right now. That's on our side, and nothing was charged. Try again in a few minutes.";
  }
  if (kind === "not_found_or_private") {
    // Instagram's words name the account and the platform (spec 2026-12-07 §4): a private account is the
    // common cause there, and a creator may have typed their TikTok handle under Instagram.
    return platform === "instagram"
      ? `We couldn't read @${handle} on Instagram. Check the account is public.`
      : "Calibration failed. Check the handle and try again.";
  }
  return "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
}

/**
 * 4d, in one line: these three phases were always real and always honest — they were just emitted
 * as `status` MESSAGES, so a ~126s wait rendered as one plain line while every other wait in the
 * product rendered as the progress spine. Sending them as `stage` events too (names from the
 * shared module below) lets the calibration surface mount the same ProgressChecklist as
 * everything else. The `status` frames are kept exactly as they were: calibration-flow still falls
 * back to them, and dropping them would be a silent contract break for any other consumer.
 */

const CalibrateSchema = z.object({
  // A7: the draft audience the form already created. When present, calibration
  // UPDATEs this row instead of inserting a second one (no orphan dupe).
  audienceId: z.string().uuid().optional(),
  handle: z.string().max(50).transform(sanitizeText).optional(),
  type: z.enum(["personal", "target"]),
  platform: z.enum(["tiktok", "instagram", "youtube", "custom"]),
  goalIntent: z.enum(["grow", "sell", "authority", "nurture"]),
  name: z.string().min(1).max(80).transform(sanitizeText),
  description: z.string().max(500).transform(sanitizeText).optional(),
  nicheFallback: z.boolean().optional(),
});

// ─── SSE helpers (mirrors /api/tools/ideas pattern) ──────────────────────────

function sseHeaders(): HeadersInit {
  return {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  };
}

/**
 * Our storage copy of a scraped account picture, under `account/<platform>/<handle>` (the object an own account
 * with that handle would use), or null. Never throws (a missing service key included).
 */
async function rehostedPicture(rawUrl: string, platform: "tiktok" | "instagram", handle: string): Promise<string | null> {
  try {
    return await rehostAccountAvatar(createServiceClient(), rawUrl, platform, handle);
  } catch (e) {
    log.warn("audience avatar rehost failed", { err: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

// ─── POST /api/audiences/calibrate ────────────────────────────────────────────

async function handlePost(request: Request): Promise<Response> {
  const supabase = await createClient();

  // ── (1) Auth gate (CR-01 / T-07-03) ──────────────────────────────────────
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  // The free audience build is outside the meter but still logged against the user (spec rule 8).
  noteUsageUser(user.id, "calibrate");

  // ── (2) Parse + validate body ─────────────────────────────────────────────
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = CalibrateSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "invalid_calibration_input" }, { status: 400 });
  }

  const { audienceId, handle, type, platform, goalIntent, name, description, nicheFallback } = parsed.data;

  // ── (2b) One free build per account without trial or plan (funnel spec 3.3) ─
  const refusal = await freeBuildRefusal(supabase, user);
  if (refusal) return Response.json(refusal, { status: 402 });

  // ── (2c) The funnel's per-IP daily free builds (spec 2026-12-07 handle-first). A new anonymous session is a new
  //    user, so the per-user gate above cannot cap a visitor who clears their cookies. Only while either funnel is
  //    on for this browser (v2 answers off while v3 is on, so v3 is asked too: a funnel_v3 cookie is no way around
  //    the cap), and only before payment; every build started spends one, a failed read included (each is a
  //    scrape). Fails open, like rateLimitGuard.
  const cookieHeader = request.headers.get("cookie");
  if (
    (funnelOnInRequest(funnelModeOf(process.env.FUNNEL_V2), cookieHeader) || funnelV3OnInRequest(cookieHeader)) &&
    !(await payingNow(supabase, user.id)) &&
    (await spendFreeBuild(clientIpOf(request.headers))) === "over"
  ) {
    return Response.json(PAY_FIRST_REFUSAL, { status: 402 });
  }

  // Name the phases after the job this run is actually doing. `handle` is the same fact
  // calibrateFromScrape branches on, so the spine cannot drift from the pipeline.
  const { names: stageNames, plan } = calibrationVocabulary(Boolean(handle));
  const stageCopy = handle ? STAGE_COPY : STAGE_COPY_DESCRIBED;

  // ── (3) SSE stream ────────────────────────────────────────────────────────
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          /* stream cancelled — drop frame */
        }
      };

      try {
        // ── Staged status, driven by the pipeline itself (not guessed) ────
        // The stages are emitted by calibrateFromScrape/enrichSignature as each phase BEGINS —
        // the route awaits one opaque promise and cannot see those boundaries from out here.
        // The raw bundle from the ONE scrape — persistence (posts archive before `done`, pillars after)
        // reads this instead of running a second Apify scrape (P4).
        // Holder object: TS doesn't track assignments made inside the callback.
        const captured: { bundle: ProfileBundle | null } = { bundle: null };

        const calibrationResult = await calibrateFromScrape(
          { handle, type, platform, goalIntent, name, description, nicheFallback },
          {
            onStage: (stage) => {
              send("status", { message: stageCopy[stage] });
              // calibration's onStage fires only on a phase BEGINNING, so the previous phase's
              // completion is inferred from the next one starting — that is a real boundary the
              // pipeline crossed, not a guess. The clock stays honest either way: it only ever
              // times what it watched go active.
              const i = plan.indexOf(stageNames[stage]);
              if (i > 0) send("stage", { name: plan[i - 1], status: "done" });
              send("stage", { name: stageNames[stage], status: "active" });
            },
            // The account + the posts we're about to watch, the moment the scrape returns —
            // ~2 minutes before the audience they produce. A status line claims we are working;
            // the creator's own face and covers prove it.
            onEvidence: (evidence) => send("evidence", evidence),
            onBundle: (bundle) => {
              captured.bundle = bundle;
            },
          },
        );

        // ── Handle calibration outcomes ───────────────────────────────────

        if ("error" in calibrationResult) {
          // `platform_unsupported` is NOT a failed scrape — nothing was scraped, and the handle
          // is fine. Telling the user to "check the handle and try again" would send them round a
          // loop that can never succeed. Carry the domain's own message and do NOT offer retry.
          if (calibrationResult.error === "platform_unsupported") {
            send("error", {
              // Calibration always sends its own words; this is only a fallback, so it names no platform.
              message: calibrationResult.message ?? "That platform can't be read into an audience yet.",
              retry: false,
            });
            return;
          }
          // Scrape/network failure — distinct from thin fallback (UI-SPEC copy) AND from a
          // synthesis failure, where the account was read fine and our own model step is what
          // broke. Asking for the handle there is a false accusation that costs the creator
          // another paid scrape to act on.
          const synthesisFailed = calibrationResult.error === "synthesis_failed";
          // calibration.ts keeps only the error's text, so the kind is read back from it.
          const kind = apifyFailureKind(calibrationResult.message);
          log.warn(`calibration returned ${calibrationResult.error}`, {
            detail: calibrationResult.message ?? null,
            kind,
          });
          send("error", {
            message: synthesisFailed
              ? `We read @${handle ?? name} fine — building the audience from it is what failed. Nothing is wrong with the handle; try again.`
              : loadFailureMessage(kind, handle, platform),
            retry: true,
            // The account itself could not be read (missing or private), on either platform: the one failure a
            // client may answer with something other than "try again". A synthesis failure read the account
            // fine, so it never carries the flag, whatever its message holds.
            ...(!synthesisFailed && kind === "not_found_or_private" ? { unreadable: true } : {}),
          });
          return;
        }

        if ("fallback" in calibrationResult) {
          // The funnel (nicheFallback: false) reads a thin account as unreadable: the same frame as a missing or
          // private one (agreed with the Instagram parity session, 2026-12-07). Every other caller keeps `fallback`.
          if (nicheFallback === false) {
            send("error", {
              message: `We couldn't read enough from @${handle ?? name} to build an audience from it.`,
              retry: true,
              unreadable: true,
            });
            return;
          }
          // Honest thin-data fallback (D-06 / UI-SPEC §Calibration fallback copy)
          // Warning-toned, never error, never fabricated
          send("fallback", {
            reason: "thin",
            message:
              `We couldn't read enough from @${handle ?? name} to calibrate a personal audience, so Attila is using General for now. Try again when your account has more public activity.`,
          });
          return;
        }

        // ── Success path: persist + emit done ────────────────────────────
        const { audience: audienceInput, reveal } = calibrationResult;

        // Decouple connect from calibrate: a personal calibration from a real scrape
        // resolves (or creates) the CONNECTED ACCOUNT it read from — the first-class
        // (platform, handle) that owns the analytics series and grounds this audience.
        // Best-effort: a failure here never blocks calibration (platform narrows to a
        // scrapeable one inside the guard).
        let connectedAccount: ConnectedAccount | null = null;
        if (type === "personal" && platform !== "custom" && reveal?.profile) {
          try {
            connectedAccount = await getOrCreateConnectedAccount(supabase, {
              userId: user.id,
              platform,
              handle: reveal.profile.handle || handle || name,
              displayName:
                reveal.profile.displayName || reveal.profile.handle || handle || name,
            });
          } catch (e) {
            /* connect is best-effort — calibration proceeds without a linked account */
            log.warn("connect account failed", { err: e instanceof Error ? e.message : String(e) });
          }
          // Its profile picture, as our storage copy (owner 2026-11-26: the picture everywhere).
          // Best-effort and never thrown; the daily refresh fills it otherwise.
          if (connectedAccount) {
            try {
              await persistAccountAvatar(createServiceClient(), connectedAccount, reveal.profile.avatarUrl, supabase);
            } catch (e) {
              log.warn("account avatar persist failed", { err: e instanceof Error ? e.message : String(e) });
            }
          }
        }

        // Another creator's handle has no connected account to keep its picture on, so the audience keeps it
        // (spec 2026-12-06 §7): our copy under `account/<platform>/<handle>`, the object an own account with that
        // handle would use — TikTok or Instagram (spec 2026-12-07 §2-A). Rehosted while the row is written
        // below, stored after it in a write of its own. A thin read's profile is made up and carries no
        // picture, so it never gets one.
        const pictureHandle = reveal?.profile?.handle || handle;
        const picturePlatform = platform === "tiktok" || platform === "instagram" ? platform : null;
        const otherPicture =
          !connectedAccount && picturePlatform && reveal?.profile?.avatarUrl && pictureHandle
            ? rehostedPicture(reveal.profile.avatarUrl, picturePlatform, pictureHandle)
            : null;

        // user_id is injected from session inside the repo (CR-01).
        // A7: if the form already created a draft (audienceId), UPDATE it in place
        // so calibration enriches the existing row instead of leaving an orphan dupe.
        // Falls back to insert when no draft id is supplied (back-compat / API callers).
        // source_account_id links the audience to the account it calibrated from.
        // One connection → ONE canonical audience: re-connecting an already-synced
        // handle re-calibrates the audience that account manifests as (the same row
        // audienceForAccount resolves on the list), instead of stranding a duplicate
        // behind it. Best-effort — an unreadable list just falls through to insert.
        let canonicalId: string | undefined = audienceId;
        if (!canonicalId && type === "personal" && connectedAccount) {
          try {
            canonicalId = audienceForAccount(
              connectedAccount,
              await listAudiences(supabase),
            )?.id;
          } catch (e) {
            /* fall through to insert */
            log.warn("canonical audience lookup failed", { err: e instanceof Error ? e.message : String(e) });
          }
        }

        let persistedAudience;
        try {
          const withSource = connectedAccount
            ? { ...audienceInput, source_account_id: connectedAccount.id }
            : audienceInput;
          persistedAudience = canonicalId
            ? await updateAudience(supabase, canonicalId, withSource)
            : await createAudience(supabase, {
                ...withSource,
                user_id: user.id, // pre-fill for the repo validation step
              });
        } catch (e) {
          // The calibration succeeded but the row write didn't — say so in the log
          // (a silent catch here cost a live-verification run to diagnose, 2026-07-17).
          log.error("audience persist failed", {
            canonicalId: canonicalId ?? null,
            err: e instanceof Error ? e.message : String(e),
          });
          // The account was read and the audience was built; OUR write is what failed. The
          // handle has nothing to do with it.
          send("error", {
            message:
              "Attila read the account but couldn't save your audience. That's on our side, and nothing was charged. Try again in a few minutes.",
            retry: true,
          });
          return;
        }

        // Best-effort, like the account's own picture: a picture that cannot be kept leaves the row as it was
        // (an older picture stays; none: the initial), and never costs the creator the read.
        if (otherPicture) {
          const url = await otherPicture;
          if (url && (await setAudienceAvatar(supabase, persistedAudience.id, user.id, url))) {
            persistedAudience = { ...persistedAudience, avatar_url: url };
          } else if (url) {
            log.warn("audience avatar write failed", { audienceId: persistedAudience.id });
          }
        }

        // One-scrape unification (P4): archive the SAME videos the calibration just watched as account_posts (the
        // SOURCE zone's proof-of-scrape, the pillar input and the funnel's latest post). account_posts is written
        // before `done`; read /api/account-posts/latest after `done`. Best-effort: a failed write is logged and never
        // costs the creator the audience (the daily cron converges it).
        let postsArchived = false;
        if (connectedAccount && captured.bundle) {
          try {
            await upsertAccountPosts(
              supabase,
              connectedAccount.id,
              user.id,
              connectedAccount.platform,
              connectedAccount.handle,
              captured.bundle.videos,
            );
            postsArchived = true;
          } catch (e) {
            log.warn("posts archive failed", { err: e instanceof Error ? e.message : String(e) });
          }
        }

        // Land the final phase before the run settles. Without this the last row would sit
        // `active` forever — nothing else fires after `synthesizing` begins.
        send("stage", {
          name: plan[plan.length - 1],
          status: "done",
        });

        // reveal = the "it's real" showcase (§P.5): real scraped account + top posts.
        send("done", { audience: persistedAudience, reveal });

        // Best-effort: the niche ("let Attila work it out") and the name, from the creator's own account.
        try {
          await fillProfileFromBuild(supabase, user.id, {
            type,
            interestTags: audienceInput.signature?.audience.interest_tags ?? [],
            displayName: reveal?.profile?.displayName ?? null,
          });
        } catch (e) {
          log.warn("profile fill failed", { err: e instanceof Error ? e.message : String(e) });
        }

        // Best-effort: seed the first account_snapshots point (keyed to the connected
        // account) so the /start stat-row shows real point-in-time numbers immediately
        // (weekly deltas + sparklines then accumulate via the refresh-account-snapshots
        // cron). Only when the connect step above resolved an account; never blocks.
        if (connectedAccount && reveal?.profile) {
          try {
            await upsertAccountSnapshot(supabase, {
              accountId: connectedAccount.id,
              userId: user.id,
              platform: connectedAccount.platform,
              handle: connectedAccount.handle,
              followerCount: reveal.profile.followerCount,
              followingCount: null, // reveal omits it — the daily cron fills it
              heartCount: reveal.profile.heartCount,
              videoCount: reveal.profile.videoCount,
            });
          } catch (e) {
            /* snapshot capture is best-effort — calibration already succeeded */
            log.warn("snapshot seed failed", { err: e instanceof Error ? e.message : String(e) });
          }
          // A successful scrape IS a sync — without this the SYNC rail reads "Last —"
          // moments after calibrating (live-caught 2026-07-17). RLS-scoped fine here.
          try {
            await touchAccountSynced(supabase, connectedAccount.id);
          } catch (e) {
            log.warn("sync stamp failed", { err: e instanceof Error ? e.message : String(e) });
          }
        }

        // Cluster pillars from the posts archived above, so the detail page is lit at creation instead of waiting a
        // day for the refresh cron. Best-effort and post-`done`: the audience is already delivered; this work must
        // never cost the creator it.
        if (connectedAccount && postsArchived) {
          try {
            await clusterPillarsForAccount(supabase, user.id, connectedAccount.id);
          } catch (e) {
            /* pillars are best-effort — the daily cron converges them */
            log.warn("pillar cluster failed", { err: e instanceof Error ? e.message : String(e) });
          }
        }
      } catch (err) {
        send("error", {
          message:
            err instanceof Error
              ? err.message
              : "Something went wrong on our side while building your audience. Nothing was charged. Try again in a few minutes.",
          retry: true,
        });
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, { headers: sseHeaders() });
}

/** Every model call and scrape this request makes lands in the usage ledger (usage-context.ts). */
export const POST = metered(handlePost);
