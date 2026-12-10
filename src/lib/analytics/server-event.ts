import "server-only";

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { FunnelEvent } from "./funnel-events";

/**
 * A funnel event the server records (no browser involved). Never throws: analytics never fails a webhook.
 *
 * `origin` is "server", not a host: there is no beacon request whose Host header `POST /api/funnel` would read, and
 * NULL already means "recorded before 2026-08-13, unknown". A traffic query that keeps only the production host must
 * also keep `origin = 'server'`, or `trial_started` reads as zero. It is also the provenance: `POST /api/funnel`
 * accepts every `FUNNEL_EVENTS` name, so a browser can send a `trial_started` too, but its row carries a host. Count the
 * server's events with `origin = 'server'`.
 */
export async function recordServerEvent(
  db: SupabaseClient,
  e: { event: FunnelEvent; sessionId: string | null; userId: string; payload?: Record<string, unknown> },
): Promise<void> {
  try {
    const { error } = await db.from("funnel_events").insert({
      event: e.event,
      session_id: e.sessionId ?? randomUUID(),
      user_id: e.userId,
      payload: e.payload ?? {},
      origin: "server",
      path: null,
    });
    if (error) console.error("[funnel] server event not recorded", e.event, error.message);
  } catch (err) {
    console.error("[funnel] server event not recorded", e.event, err);
  }
}
