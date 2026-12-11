/**
 * The JSON `GET /api/remix/blueprint/[id]` answers with (`src/app/api/remix/blueprint/[id]/route.ts`), and the one
 * server read that builds it (`readBlueprintAnswer`), shared with `GET /api/remix/page/[id]`.
 *
 * `blueprint` is the row's jsonb as stored: only `beats` is relied on; the rest may be missing on an old row.
 * `frames` and `clips` are keyed by each beat's OWN `index` (beats can be non-contiguous), `scrubFrames` by the
 * scrub grid index (0..SCRUB_FRAME_COUNT-1). All three are sparse, `{}` when signing failed.
 *
 * SERVER ONLY past the type: `readBlueprintAnswer` reaches storage. `page-model.ts` (browser-safe) imports the
 * type alone, with `import type`, which the bundler erases; keep it that way. `import "server-only"` makes a value
 * import from client code fail the build instead of shipping.
 */
import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { SourceBlueprint } from "@/lib/engine/remix/blueprint";
import { signAnalysisFrames, signScrubFrames } from "@/lib/engine/filmstrip/storage";
import { createLogger } from "@/lib/logger";
import { getBlueprint } from "./blueprint-repo";
import { signClips } from "./clip-storage";
import type { ScriptLine } from "./merge-beats";

const log = createLogger({ module: "remix.blueprint-answer" });

/** nanoid(12) shape, matching analysis ids and the block schema's own `blueprintId` regex. */
export const BLUEPRINT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/u;

export interface BlueprintAnswer {
  /** One entry per ranked version, in the order the run emitted its cards. */
  script: ScriptLine[][];
  blueprint: Pick<SourceBlueprint, "beats"> & Partial<Omit<SourceBlueprint, "beats">>;
  frames: Record<number, string>;
  scrubFrames: Record<number, string>;
  clips: Record<number, string>;
  /** The source post's URL (`source_video_id`); null when the row has none. */
  sourceUrl: string | null;
}

/** What a server caller gets: the answer, plus the row's thread for finding the run's cards. Never sent as is. */
export interface BlueprintRead {
  answer: BlueprintAnswer;
  /** The thread the run was posted in; null on rows written before the column was filled. */
  threadId: string | null;
}

/**
 * One user's blueprint, its media signed fresh. `service` is the SERVICE client.
 *
 * Returns null ONLY when there is no such row for this user (a 404). Throws on every read fault, the
 * `getBlueprint` contract: an unapplied migration must stay loud (a 500), never fold into "no row".
 */
export async function readBlueprintAnswer(
  service: SupabaseClient,
  userId: string,
  id: string,
): Promise<BlueprintRead | null> {
  // Ownership is enforced INSIDE the query (id AND user_id), not by RLS — the service client
  // bypasses RLS entirely. A valid id belonging to someone else comes back null, i.e. a 404.
  const row = await getBlueprint(service, id, userId);
  if (!row) return null;

  // PHASE 3 — the beat frames, RE-SIGNED on every read.
  //
  // `uploadFrameAndGetSignedUrl` mints a 30-day URL at write time and that URL is deliberately not
  // persisted anywhere: a card rendered on day 31 would carry a dead <img>, and a card shared in a
  // thread would carry a live credential. `signAnalysisFrames` lists the prefix and signs fresh —
  // its first argument is a path prefix, not an analyses FK, so a `blueprintId` is a valid key.
  //
  // Ownership is already settled above: `getBlueprint` matched id AND user_id, so reaching this
  // line means this user owns this prefix. The service client below inherits that scoping and
  // never widens it.
  //
  // Degrades to `{}` on any storage fault — the sheet then renders exactly the phase-1 text rows,
  // which is a complete product. A frame list is an enhancement and is never worth a 500.
  //
  // `scrubFrames` is the SOURCE VIEWER's strip — an even time grid under `<id>/scrub/`, a separate
  // keyspace from the beat frames above (see `SCRUB_PREFIX`). Signed in parallel because they are
  // two independent listings of the same bucket and the sheet needs both before it can render.
  //
  // `clips` (phase 4) rides the same contract: signed fresh on every read from the paths the row
  // carries, {} on any fault — a missing clip drops the stage back to its still. `?? []` because
  // the jsonb column predates its readers: a row cached from an older SELECT has no field at all.
  let frames: Record<number, string> = {};
  let scrubFrames: Record<number, string> = {};
  let clips: Record<number, string> = {};
  try {
    [frames, scrubFrames, clips] = await Promise.all([
      signAnalysisFrames(id),
      signScrubFrames(id),
      signClips(row.clip_uris ?? []),
    ]);
  } catch (err) {
    log.warn("frames could not be signed — serving the text sheet", {
      blueprintId: id,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Only the fields the sheet renders. The row also carries `user_id` and `thread_id`, which no
  // client needs and neither should cross the wire: `thread_id` goes back BESIDE the answer, for
  // the server caller alone.
  //
  // `sourceUrl` is `source_video_id` — despite the name it holds the source POST URL
  // (`sourcePostUrl ?? url`, remix-runner.ts:516), already selected by BLUEPRINT_COLUMNS, so this
  // needs no schema change. The viewer derives the embed platform from it rather than from the
  // request's `platform` flag, which is hardcoded "tiktok" on every launch while 63% of the corpus
  // is Instagram. A public post URL, returned to the row's owner — ownership was settled above by
  // `getBlueprint` matching id AND user_id, and this widens nothing.
  return {
    answer: {
      script: row.script,
      blueprint: row.blueprint,
      frames,
      scrubFrames,
      clips,
      sourceUrl: row.source_video_id ?? null,
    },
    threadId: row.thread_id ?? null,
  };
}
