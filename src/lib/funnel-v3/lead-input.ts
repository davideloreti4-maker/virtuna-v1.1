import { readHandle } from "@/lib/funnel-next/handle";

import { cleanEmail } from "./answers";

/** The `funnel_leads` columns one `POST /api/funnel/lead` may write (migration 20261210150000). */
export interface LeadPatch {
  goal?: "grow" | "sell";
  platform?: "tiktok" | "instagram";
  handle?: string | null;
  no_account?: boolean;
  email?: string;
  funnel_session_id?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The lead route's body: every key optional, each one valid or the whole body is refused. A handle is read by
 * `readHandle` (a profile link names its platform, over a picked one; a bare handle takes the picked platform, or
 * none); `noAccount: true` clears the handle and wins over one sent with it; a handle clears `no_account`.
 */
export function parseLeadPatch(body: unknown): { ok: true; patch: LeadPatch } | { ok: false; error: string } {
  if (!body || typeof body !== "object") return { ok: false, error: "body" };
  const b = body as Record<string, unknown>;
  const patch: LeadPatch = {};
  if (b.goal !== undefined) {
    if (b.goal !== "grow" && b.goal !== "sell") return { ok: false, error: "goal" };
    patch.goal = b.goal;
  }
  if (b.platform !== undefined) {
    if (b.platform !== "tiktok" && b.platform !== "instagram") return { ok: false, error: "platform" };
    patch.platform = b.platform;
  }
  if (b.noAccount === true) {
    patch.no_account = true;
    patch.handle = null;
  } else if (b.handle !== undefined) {
    const read = typeof b.handle === "string" ? readHandle(b.handle, patch.platform) : null;
    if (!read) return { ok: false, error: "handle" };
    patch.handle = read.handle;
    if (read.platform) patch.platform = read.platform;
    patch.no_account = false;
  }
  if (b.email !== undefined) {
    const email = cleanEmail(b.email);
    if (!email) return { ok: false, error: "email" };
    patch.email = email;
  }
  if (b.funnelSessionId !== undefined) {
    if (typeof b.funnelSessionId !== "string" || !UUID.test(b.funnelSessionId)) return { ok: false, error: "funnelSessionId" };
    patch.funnel_session_id = b.funnelSessionId;
  }
  return Object.keys(patch).length ? { ok: true, patch } : { ok: false, error: "empty" };
}
