/**
 * backfill-cover-thumbs.ts — make the small copy (`thumbs/<key>.webp`) of every cover already in the
 * `covers` bucket that lacks one. Covers rehosted from now on get theirs at ingest
 * (`src/lib/scraping/rehost-cover.ts`); this does the ones stored before. Why the copy exists:
 * `src/lib/covers/thumb.ts`.
 *
 * Writes ONLY new objects under `thumbs/`. Never touches, moves or deletes an original. Safe to run
 * again: a cover that has its copy is skipped.
 *
 *   node_modules/.bin/tsx scripts/backfill-cover-thumbs.ts              # dry run: counts, writes nothing
 *   node_modules/.bin/tsx scripts/backfill-cover-thumbs.ts --apply      # make and store the copies
 *   ... --apply --limit 20                                                    # the first 20 only
 *
 * Needs .env.local: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY. Dev and prod share one Supabase
 * project, so this writes to production storage.
 */
import { config } from "dotenv";
import { resolve } from "path";
import { readFileSync } from "fs";
import { register } from "tsconfig-paths";

config({ path: resolve(__dirname, "../.env.local") });
const tsconfig = JSON.parse(readFileSync(resolve(__dirname, "../tsconfig.json"), "utf-8"));
register({ baseUrl: resolve(__dirname, ".."), paths: tsconfig.compilerOptions.paths });

/* eslint-disable @typescript-eslint/no-require-imports */
const { createClient } = require("@supabase/supabase-js") as typeof import("@supabase/supabase-js");
const { COVER_THUMB_PREFIX, coverThumbPath } = require("../src/lib/covers/thumb") as typeof import("../src/lib/covers/thumb");
const { makeCoverThumb } = require("../src/lib/scraping/cover-thumb") as typeof import("../src/lib/scraping/cover-thumb");
/* eslint-enable @typescript-eslint/no-require-imports */

const BUCKET = "covers";
const IMAGE = /\.(jpe?g|png|webp)$/i;
const CONCURRENCY = 4;

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const limitAt = args.indexOf("--limit");
const LIMIT = limitAt >= 0 ? Number(args[limitAt + 1]) : Infinity;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

/** Every object path under `prefix`, walking folders (a listed entry with no id is a folder). */
async function listAll(prefix: string): Promise<string[]> {
  const out: string[] = [];
  const page = 1000;
  for (let offset = 0; ; offset += page) {
    const { data, error } = await supabase.storage.from(BUCKET).list(prefix, { limit: page, offset });
    if (error) throw new Error(`list ${prefix || "/"}: ${error.message}`);
    for (const entry of data ?? []) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id === null) out.push(...(await listAll(path)));
      else out.push(path);
    }
    if (!data || data.length < page) return out;
  }
}

async function main(): Promise<void> {
  const all = await listAll("");
  const copies = new Set(all.filter((p) => p.startsWith(COVER_THUMB_PREFIX)));
  const originals = all.filter((p) => !p.startsWith(COVER_THUMB_PREFIX) && IMAGE.test(p));
  const missing = originals.filter((p) => !copies.has(coverThumbPath(p)));
  const todo = missing.slice(0, LIMIT);
  const other = all.length - copies.size - originals.length;

  console.log(`covers bucket: ${originals.length} covers, ${copies.size} small copies, ${other} other objects (left alone)`);
  console.log(`missing a small copy: ${missing.length}${todo.length < missing.length ? ` (this run: ${todo.length})` : ""}`);
  if (!APPLY) {
    console.log("dry run: nothing written. Pass --apply to make them.");
    return;
  }

  let made = 0;
  let before = 0;
  let after = 0;
  const failed: Array<{ path: string; error: string }> = [];
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const path = todo[next++]!;
      try {
        const { data, error } = await supabase.storage.from(BUCKET).download(path);
        if (error || !data) throw new Error(error?.message ?? "no body");
        const original = Buffer.from(await data.arrayBuffer());
        const thumb = await makeCoverThumb(original);
        const up = await supabase.storage.from(BUCKET).upload(coverThumbPath(path), thumb, {
          contentType: "image/webp",
          upsert: true,
          cacheControl: "31536000",
        });
        if (up.error) throw new Error(up.error.message);
        made++;
        before += original.byteLength;
        after += thumb.byteLength;
        if (made % 50 === 0) console.log(`  ${made}/${todo.length}`);
      } catch (err) {
        failed.push({ path, error: err instanceof Error ? err.message : String(err) });
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const kb = (n: number) => Math.round(n / 1024);
  console.log(`made ${made} small copies; ${failed.length} failed`);
  if (made > 0) console.log(`average: ${kb(before / made)} KB original -> ${kb(after / made)} KB copy`);
  for (const f of failed.slice(0, 20)) console.log(`  failed ${f.path}: ${f.error}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
