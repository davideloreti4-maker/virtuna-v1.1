/**
 * run-calibration.ts — the audience build's pipeline (spec 2026-12-10 part 2, "The pipeline moves out of the
 * route"): one scrape, the audience row, the account's posts, its snapshot and pillars, as `POST
 * /api/audiences/calibrate` ran them inside its stream until now.
 *
 * Two callers: the calibrate route (a user's session client; `onEvent` writes its SSE frames, unchanged) and the
 * build runner (the SERVICE client; `onEvent` writes progress to `audience_builds`). So every write here names
 * `userId` itself: never a session read (`createAudienceAs`, not `createAudience`) and never a read that only RLS
 * scopes (`listAudiencesOf`, not `listAudiences`).
 *
 * Events, in order, as the route has always streamed them: `status` + `stage` per phase as it begins, `evidence`
 * when the account is in hand, then one of `error`, `fallback`, or the last `stage` done + `done`. After `done`
 * the best-effort work (profile fill, snapshot, sync stamp, pillars) runs before this resolves.
 *
 * `onEvent` is synchronous and must not throw. A sink that throws anyway (or returns a promise that rejects) is
 * logged and dropped, never the build's outcome: a success reported as an error would cost a second paid scrape.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { audienceForAccount } from "@/components/audience/audience-display";
import { upsertAccountSnapshot } from "@/lib/account-metrics/account-metrics-repo";
import { upsertAccountPosts } from "@/lib/account-metrics/account-posts-repo";
import { createAudienceAs, listAudiencesOf, setAudienceAvatar, updateAudienceAs } from "@/lib/audience/audience-repo";
import type { Audience } from "@/lib/audience/audience-types";
import { calibrateFromScrape, type CalibrationEvidence, type CalibrationStage } from "@/lib/audience/calibration";
import { calibrationVocabulary } from "@/lib/audience/calibration-stages";
import { persistAccountAvatar } from "@/lib/connected-accounts/account-media";
import {
  getOrCreateConnectedAccount,
  touchAccountSynced,
  type ConnectedAccount,
} from "@/lib/connected-accounts/connected-accounts-repo";
import { clusterPillarsForAccount } from "@/lib/content-pillars/cluster";
import { fillProfileFromBuild } from "@/lib/guide/profile-from-build";
import { createLogger } from "@/lib/logger";
import { UPSTREAM_LIMIT_MESSAGE } from "@/lib/net/run-failure";
import { apifyFailureKind, type ApifyFailureKind } from "@/lib/scraping/apify-provider";
import { rehostAccountAvatar } from "@/lib/scraping/rehost-cover";
import type { ProfileBundle } from "@/lib/scraping/types";
import { createServiceClient } from "@/lib/supabase/service";

const log = createLogger({ module: "audience.calibrate" });

export interface CalibrationRequest {
  /** A7: the draft audience the form already created; calibration UPDATEs it instead of inserting a second one. */
  audienceId?: string;
  handle?: string;
  type: "personal" | "target";
  platform: "tiktok" | "instagram" | "youtube" | "custom";
  goalIntent: "grow" | "sell" | "authority" | "nurture";
  name: string;
  description?: string;
  /** false: a thin account is unreadable (the funnels), never the niche fallback. */
  nicheFallback?: boolean;
}

export type CalibrationEvent =
  | { event: "status"; data: { message: string } }
  | { event: "stage"; data: { name: string; status: "active" | "done" } }
  | { event: "evidence"; data: CalibrationEvidence }
  | { event: "fallback"; data: { reason: "thin"; message: string } }
  | { event: "error"; data: { message: string; retry: boolean; unreadable?: true } }
  | { event: "done"; data: { audience: Audience; reveal: unknown } };

export type CalibrationOutcome =
  | { kind: "done"; audience: Audience }
  | { kind: "thin" }
  | { kind: "error"; retry: boolean; unreadable: boolean };

/**
 * Stage → user-facing copy. Each fires as its phase BEGINS, so the message on screen is the work actually
 * happening (measured live, @zachking: scrape ~126s, watch+synthesize ~2s after it).
 */
const STAGE_COPY: Record<CalibrationStage, string> = {
  scraping: "Reading your followers…",
  watching: "Watching your videos…",
  synthesizing: "Building your audience profile…",
};

/** The same copy for a run with NO handle: a description, searched as a niche (`calibrationVocabulary`). */
const STAGE_COPY_DESCRIBED: Record<CalibrationStage, string> = {
  scraping: "Searching for videos in that niche…",
  watching: "Watching what performs there…",
  synthesizing: "Building your audience profile…",
};

/**
 * What the creator is told when the account or its videos could not be read. Only a pull that FINISHED and found
 * nothing (`not_found_or_private`) may ask them to check the handle; everything else is ours. "Nothing was charged"
 * is true on every path here: a failed read makes no audience.
 */
function loadFailureMessage(kind: ApifyFailureKind | null, handle: string | undefined, platform: string): string {
  if (kind === "quota") return UPSTREAM_LIMIT_MESSAGE;
  if (!handle) {
    return "Attila couldn't load videos for this niche right now. That's on our side, and nothing was charged. Try again in a few minutes.";
  }
  if (kind === "not_found_or_private") {
    return platform === "instagram"
      ? `We couldn't read @${handle} on Instagram. Check the account is public.`
      : "Calibration failed. Check the handle and try again.";
  }
  return "Attila couldn't load this account's videos right now. That's on our side, not your handle, and nothing was charged. Try again in a few minutes.";
}

/** Our storage copy of a scraped account picture, under `account/<platform>/<handle>`, or null. Never throws. */
async function rehostedPicture(rawUrl: string, platform: "tiktok" | "instagram", handle: string): Promise<string | null> {
  try {
    return await rehostAccountAvatar(createServiceClient(), rawUrl, platform, handle);
  } catch (e) {
    log.warn("audience avatar rehost failed", { err: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

/**
 * Run one audience build for `userId` on `db`, telling `onEvent` each step as it happens.
 *
 * @param onEvent called synchronously, in order, once per event; it must not throw. If it throws, or returns a
 *   promise that rejects, the failure is logged and the run goes on: a sink never changes the outcome.
 */
export async function runCalibration(
  db: SupabaseClient,
  userId: string,
  request: CalibrationRequest,
  onEvent: (e: CalibrationEvent) => void,
): Promise<CalibrationOutcome> {
  const { audienceId, handle, type, platform, goalIntent, name, description, nicheFallback } = request;
  // Name the phases after the job this run is actually doing (`handle` is what calibrateFromScrape branches on).
  const { names: stageNames, plan } = calibrationVocabulary(Boolean(handle));
  const stageCopy = handle ? STAGE_COPY : STAGE_COPY_DESCRIBED;
  // The ONE place the caller's sink is called: whatever it does, the outcome is this run's alone.
  const emit = (e: CalibrationEvent): void => {
    const sinkFailed = (err: unknown) =>
      log.warn("calibration event sink failed", { event: e.event, err: err instanceof Error ? err.message : String(err) });
    try {
      const returned: unknown = onEvent(e);
      // `(e) => void` also accepts an async sink: its rejection is caught here, never left unhandled.
      if (returned && typeof (returned as PromiseLike<unknown>).then === "function") {
        void Promise.resolve(returned).catch(sinkFailed);
      }
    } catch (err) {
      sinkFailed(err);
    }
  };
  const fail = (data: { message: string; retry: boolean; unreadable?: true }): CalibrationOutcome => {
    emit({ event: "error", data });
    return { kind: "error", retry: data.retry, unreadable: data.unreadable === true };
  };

  try {
    // The raw bundle from the ONE scrape: the posts archive reads it instead of a second Apify run (P4).
    const captured: { bundle: ProfileBundle | null } = { bundle: null };

    const calibrationResult = await calibrateFromScrape(
      { handle, type, platform, goalIntent, name, description, nicheFallback },
      {
        onStage: (stage) => {
          emit({ event: "status", data: { message: stageCopy[stage] } });
          // A phase beginning is the previous one's real end.
          const i = plan.indexOf(stageNames[stage]);
          if (i > 0) emit({ event: "stage", data: { name: plan[i - 1]!, status: "done" } });
          emit({ event: "stage", data: { name: stageNames[stage], status: "active" } });
        },
        // The account and the posts about to be watched, ~2 minutes before the audience they produce.
        onEvidence: (evidence) => emit({ event: "evidence", data: evidence }),
        onBundle: (bundle) => {
          captured.bundle = bundle;
        },
      },
    );

    if ("error" in calibrationResult) {
      // Nothing was scraped and the handle is fine: no retry loop that can never succeed.
      if (calibrationResult.error === "platform_unsupported") {
        return fail({ message: calibrationResult.message ?? "That platform can't be read into an audience yet.", retry: false });
      }
      // The account was read fine when synthesis failed: asking for the handle there would be a false accusation.
      const synthesisFailed = calibrationResult.error === "synthesis_failed";
      const kind = apifyFailureKind(calibrationResult.message);
      log.warn(`calibration returned ${calibrationResult.error}`, { detail: calibrationResult.message ?? null, kind });
      return fail({
        message: synthesisFailed
          ? `We read @${handle ?? name} fine — building the audience from it is what failed. Nothing is wrong with the handle; try again.`
          : loadFailureMessage(kind, handle, platform),
        retry: true,
        ...(!synthesisFailed && kind === "not_found_or_private" ? { unreadable: true as const } : {}),
      });
    }

    if ("fallback" in calibrationResult) {
      // The funnels (nicheFallback: false) read a thin account as unreadable, the same frame as a missing one.
      if (nicheFallback === false) {
        return fail({ message: `We couldn't read enough from @${handle ?? name} to build an audience from it.`, retry: true, unreadable: true });
      }
      emit({
        event: "fallback",
        data: {
          reason: "thin",
          message: `We couldn't read enough from @${handle ?? name} to calibrate a personal audience, so Attila is using General for now. Try again when your account has more public activity.`,
        },
      });
      return { kind: "thin" };
    }

    // ── Success: persist, then `done` ──────────────────────────────────────────
    const { audience: audienceInput, reveal } = calibrationResult;

    // The connected account this personal read came from. Best-effort: a failure never blocks the audience.
    let connectedAccount: ConnectedAccount | null = null;
    if (type === "personal" && platform !== "custom" && reveal?.profile) {
      try {
        connectedAccount = await getOrCreateConnectedAccount(db, {
          userId,
          platform,
          handle: reveal.profile.handle || handle || name,
          displayName: reveal.profile.displayName || reveal.profile.handle || handle || name,
        });
      } catch (e) {
        log.warn("connect account failed", { err: e instanceof Error ? e.message : String(e) });
      }
      if (connectedAccount) {
        try {
          await persistAccountAvatar(createServiceClient(), connectedAccount, reveal.profile.avatarUrl, db);
        } catch (e) {
          log.warn("account avatar persist failed", { err: e instanceof Error ? e.message : String(e) });
        }
      }
    }

    // Another creator's handle keeps its picture on the audience (spec 2026-12-06 §7); a thin read has none.
    const pictureHandle = reveal?.profile?.handle || handle;
    const picturePlatform = platform === "tiktok" || platform === "instagram" ? platform : null;
    const otherPicture =
      !connectedAccount && picturePlatform && reveal?.profile?.avatarUrl && pictureHandle
        ? rehostedPicture(reveal.profile.avatarUrl, picturePlatform, pictureHandle)
        : null;

    // One connection → ONE canonical audience: re-reading a synced handle updates the audience it manifests as.
    let canonicalId: string | undefined = audienceId;
    if (!canonicalId && type === "personal" && connectedAccount) {
      try {
        canonicalId = audienceForAccount(connectedAccount, await listAudiencesOf(db, userId))?.id;
      } catch (e) {
        log.warn("canonical audience lookup failed", { err: e instanceof Error ? e.message : String(e) });
      }
    }

    let persistedAudience: Audience;
    try {
      const withSource = connectedAccount ? { ...audienceInput, source_account_id: connectedAccount.id } : audienceInput;
      persistedAudience = canonicalId
        ? await updateAudienceAs(db, userId, canonicalId, withSource)
        : await createAudienceAs(db, userId, withSource);
    } catch (e) {
      log.error("audience persist failed", { canonicalId: canonicalId ?? null, err: e instanceof Error ? e.message : String(e) });
      return fail({
        message: "Attila read the account but couldn't save your audience. That's on our side, and nothing was charged. Try again in a few minutes.",
        retry: true,
      });
    }

    if (otherPicture) {
      const url = await otherPicture;
      if (url && (await setAudienceAvatar(db, persistedAudience.id, userId, url))) {
        persistedAudience = { ...persistedAudience, avatar_url: url };
      } else if (url) {
        log.warn("audience avatar write failed", { audienceId: persistedAudience.id });
      }
    }

    // The SAME videos the calibration watched, archived before `done` (the funnel's latest post reads them).
    let postsArchived = false;
    if (connectedAccount && captured.bundle) {
      try {
        await upsertAccountPosts(db, connectedAccount.id, userId, connectedAccount.platform, connectedAccount.handle, captured.bundle.videos);
        postsArchived = true;
      } catch (e) {
        log.warn("posts archive failed", { err: e instanceof Error ? e.message : String(e) });
      }
    }

    // The last phase lands before the run settles; nothing else fires after `synthesizing` begins.
    emit({ event: "stage", data: { name: plan[plan.length - 1]!, status: "done" } });
    emit({ event: "done", data: { audience: persistedAudience, reveal } });

    // ── Best-effort, after `done` ──────────────────────────────────────────────
    try {
      await fillProfileFromBuild(db, userId, {
        type,
        interestTags: audienceInput.signature?.audience.interest_tags ?? [],
        displayName: reveal?.profile?.displayName ?? null,
      });
    } catch (e) {
      log.warn("profile fill failed", { err: e instanceof Error ? e.message : String(e) });
    }

    if (connectedAccount && reveal?.profile) {
      try {
        await upsertAccountSnapshot(db, {
          accountId: connectedAccount.id,
          userId,
          platform: connectedAccount.platform,
          handle: connectedAccount.handle,
          followerCount: reveal.profile.followerCount,
          followingCount: null,
          heartCount: reveal.profile.heartCount,
          videoCount: reveal.profile.videoCount,
        });
      } catch (e) {
        log.warn("snapshot seed failed", { err: e instanceof Error ? e.message : String(e) });
      }
      // A successful scrape IS a sync.
      try {
        await touchAccountSynced(db, connectedAccount.id);
      } catch (e) {
        log.warn("sync stamp failed", { err: e instanceof Error ? e.message : String(e) });
      }
    }

    if (connectedAccount && postsArchived) {
      try {
        await clusterPillarsForAccount(db, userId, connectedAccount.id);
      } catch (e) {
        log.warn("pillar cluster failed", { err: e instanceof Error ? e.message : String(e) });
      }
    }

    return { kind: "done", audience: persistedAudience };
  } catch (err) {
    return fail({
      message:
        err instanceof Error
          ? err.message
          : "Something went wrong on our side while building your audience. Nothing was charged. Try again in a few minutes.",
      retry: true,
    });
  }
}
