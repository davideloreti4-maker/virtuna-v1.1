/**
 * /api/guide — the guided first look's state (funnel spec 3.3).
 *   GET  → GuideRead
 *   POST { action: "reach", step: 1–5 } | { action: "dismiss" } | { action: "resume" } → 204
 * Auth first; the user id comes from the session only; RLS client.
 */
import { z } from "zod";

import { readGuide, reachStep, setGuideDismissed } from "@/lib/guide/guide-read";
import { csrfGuard } from "@/lib/http/csrf-guard";
import { createLogger } from "@/lib/logger";
import { createClient } from "@/lib/supabase/server";

const log = createLogger({ module: "guide" });

const PostSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reach"), step: z.number().int().min(1).max(5) }),
  z.object({ action: z.literal("dismiss") }),
  z.object({ action: z.literal("resume") }),
]);

export async function GET(): Promise<Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    return Response.json(await readGuide(supabase, user.id));
  } catch (e) {
    log.warn("guide read failed", { err: e instanceof Error ? e.message : String((e as { code?: unknown })?.code ?? e) });
    return Response.json({ error: "guide_read_failed" }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  const guard = csrfGuard(request);
  if (guard) return guard;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = PostSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: "invalid_guide_input" }, { status: 400 });

  try {
    const input = parsed.data;
    if (input.action === "reach") await reachStep(supabase, user.id, input.step as 1 | 2 | 3 | 4 | 5);
    else await setGuideDismissed(supabase, user.id, input.action === "dismiss");
    return new Response(null, { status: 204 });
  } catch (e) {
    log.warn("guide write failed", { err: e instanceof Error ? e.message : String(e) });
    return Response.json({ error: "guide_write_failed" }, { status: 500 });
  }
}
