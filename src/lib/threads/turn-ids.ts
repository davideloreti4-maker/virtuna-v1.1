/**
 * turn-ids.ts — a chat turn's id, and the ids of the rows it writes (turn durability spec §4.1).
 *
 * The client mints a turnId per send. Every assistant row of the turn gets an id DERIVED from it, so
 * a row written twice (a double exit, a retried write) is the same id and `insertMessageOnce` keeps
 * one. Parts: `run:<n>` (the n-th skill run's cards), `blocks`, `text`, `status`, and `resumed` (the
 * marker a "Retry the rest" appends, which is also what makes a second resume of one turn a 409).
 *
 * Name-based uuid in the RFC 4122 v5 layout: sha-1 of `turnId:part`, version and variant bits set.
 * Built here so no dependency is added.
 */
import { createHash } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function parseTurnId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const id = raw.trim().toLowerCase();
  return UUID.test(id) ? id : null;
}

export function deriveRowId(turnId: string, part: string): string {
  const b = createHash("sha1").update(`${turnId}:${part}`).digest().subarray(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x50; // version 5
  b[8] = (b[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
