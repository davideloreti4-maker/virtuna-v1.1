/**
 * instagram-remix-check.ts — ONE real Remix of an Instagram reel from the library, through the real runner
 * (spec 2026-12-07 §3 PR2, §5 "PR2 one Instagram remix"). No sign-in, no route, no bill: the runner is called
 * directly with the General audience and no creator profile, as a creator with an empty You would get it.
 *
 * Spends: one Apify reel run (~$0.0036 at the free tier's prices) + one omni read, one decode and one adapt on
 * DashScope. Writes: the temp mp4 (`videos/remix-temp/<requestId>.mp4`, deleted by the runner) and, on success,
 * beat frames (`filmstrips/<blueprintId>/…`) and clips (`clips/<blueprintId>/…`), which this script REMOVES
 * after reporting. No database row is written (the route persists the blueprint; this script does not).
 *
 * Usage (env from trunk, printed nowhere):
 *   set -a; . ~/virtuna-v1.1/.env.local; set +a
 *   node node_modules/tsx/dist/cli.mjs scripts/instagram-remix-check.ts [--id <outlier_teardowns uuid>]
 * Without --id: the most-viewed Instagram row with status extracted/watched.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { runRemixPipeline } from "@/lib/tools/runners/remix-runner";
import { GENERAL_AUDIENCE } from "@/lib/audience/audience-repo";
import { parseVideoLink } from "@/lib/platform/video-link";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}

/** Every object path under `prefix` in `bucket`, folders walked. */
async function listAll(db: SupabaseClient, bucket: string, prefix: string): Promise<string[]> {
  const out: string[] = [];
  const { data } = await db.storage.from(bucket).list(prefix, { limit: 1000 });
  for (const entry of data ?? []) {
    const path = `${prefix}/${entry.name}`;
    if (entry.id === null) out.push(...(await listAll(db, bucket, path))); // a folder
    else out.push(path);
  }
  return out;
}

async function main(): Promise<void> {
  const idArg = process.argv.indexOf("--id");
  const db = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false },
  });

  let query = db.from("outlier_teardowns").select("id, video_url, creator_handle, views").eq("platform", "instagram");
  query =
    idArg > 0
      ? query.eq("id", process.argv[idArg + 1]!)
      : query.in("status", ["extracted", "watched"]).order("views", { ascending: false, nullsFirst: false });
  const { data: rows, error } = await query.limit(1);
  if (error || !rows?.[0]) throw new Error(`no Instagram row: ${error?.message ?? "none"}`);
  const row = rows[0] as { id: string; video_url: string; creator_handle: string | null; views: number | null };
  const link = parseVideoLink(row.video_url);
  if (link?.platform !== "instagram") throw new Error(`row ${row.id} is not an Instagram video link`);
  console.log(`row ${row.id} @${row.creator_handle} views=${row.views} ${link.canonicalUrl}`);

  const requestId = `ig-remix-check-${Date.now()}`;
  const t0 = Date.now();
  const stages: string[] = [];
  const result = await runRemixPipeline({
    url: link.canonicalUrl,
    platform: "tiktok",
    profileRow: null,
    requestId,
    audience: GENERAL_AUDIENCE,
    brief: null,
    onStage: (name, status) => stages.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${name} ${status}`),
    onEvidence: (e) => console.log("evidence", JSON.stringify(e).slice(0, 300)),
  });
  const seconds = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(stages.join("\n"));
  console.log(`error=${result.error ?? "none"} cards=${result.blocks.length} seconds=${seconds}`);
  for (const w of result.warnings) console.log("warning", w);
  for (const b of result.blocks) {
    console.log(`card: "${b.props.adaptedHook}" source=${b.props.proof?.handle ?? "-"} ${b.props.proof?.videoUrl ?? "-"}`);
  }
  const bp = result.blueprint;
  console.log(`blueprint=${bp?.id ?? "none"} beats=${bp?.payload.beats.length ?? 0} clips=${bp?.clipPaths.length ?? 0}`);

  // Leave nothing behind: the temp mp4 must be gone; frames and clips of this blueprint are removed.
  const temp = await db.storage.from("videos").list("remix-temp", { search: requestId });
  console.log(`temp mp4 left: ${(temp.data ?? []).length}`);
  if (bp?.id) {
    for (const bucket of ["filmstrips", "clips"]) {
      const paths = await listAll(db, bucket, bp.id);
      if (paths.length) await db.storage.from(bucket).remove(paths);
      const after = await listAll(db, bucket, bp.id);
      console.log(`${bucket}: removed ${paths.length}, left ${after.length}`);
    }
  }
  const pass =
    !result.error &&
    result.blocks.length > 0 &&
    result.blocks.every((b) => !b.props.proof || b.props.proof.videoUrl === link.canonicalUrl);
  console.log(pass ? "PASS" : "FAIL");
  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
