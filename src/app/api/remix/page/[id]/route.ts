/**
 * GET /api/remix/page/[id]?v=<n> — the remix page's model (remix page spec §2, 2026-12-11).
 *
 *   200 — `{ model }`, from the user's blueprint row and the run's card for version n
 *   400 — an id not of the nanoid shape, or a `v` that is not a non-negative integer
 *   401 — signed out
 *   404 — no such blueprint FOR THIS USER, or its run has no (valid) remix card
 *   500 — a read threw (an unapplied `remix_blueprints` stays loud, as on `GET /api/remix/blueprint/[id]`)
 *
 * The JSON carries no user id, thread id or storage path; its media are signed URLs, signed on this read.
 */
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { createLogger } from "@/lib/logger";
import { BLUEPRINT_ID_RE } from "@/lib/remix/blueprint-answer";
import type { RemixPageModel } from "@/lib/remix/page-model";
import { readRemixPage } from "@/lib/remix/read-remix-page";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VERSION_RE = /^\d{1,4}$/u;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const log = createLogger({ module: "api.remix.page" });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!BLUEPRINT_ID_RE.test(id)) return Response.json({ error: "Bad id" }, { status: 400 });

  const v = new URL(request.url).searchParams.get("v");
  if (v !== null && !VERSION_RE.test(v)) return Response.json({ error: "Bad version" }, { status: 400 });

  let model: RemixPageModel | null;
  try {
    model = await readRemixPage({
      service: createServiceClient(),
      client: supabase,
      userId: user.id,
      blueprintId: id,
      version: v === null ? null : Number(v),
    });
  } catch (err) {
    Sentry.captureException(err, { tags: { route: "api.remix.page" } });
    log.error("remix page read failed", {
      blueprintId: id,
      error: err instanceof Error ? err.message : String(err),
    });
    return Response.json({ error: "Remix page read failed" }, { status: 500 });
  }

  if (!model) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ model });
}
